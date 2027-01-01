import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { AgentRunner } from '@memberjunction/ai-agents';
import { AIEngine } from '@memberjunction/aiengine';
import { CompositeKey, type IMetadataProvider } from '@memberjunction/core';
import type { MJAIAgentStepEntity } from '@memberjunction/core-entities';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { HookRunAccess, OperationSupport, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import type { mjBizAppsCredentialingProgramVersionHookEntity } from '@mj-biz-apps/credentialing-entities';
import { HookActionSupport } from './HookActionSupport.js';
import { OwnProviderAction } from './OwnProviderAction.js';

/** Step types that pause the workflow until something outside it happens; only MemberJunction's dispatcher can hold them. */
const PAUSING_STEP_TYPES: ReadonlySet<MJAIAgentStepEntity['StepType']> = new Set<MJAIAgentStepEntity['StepType']>(['Human', 'Wait', 'External']);

/**
 * Action: `Credentialing: Run Workflow Agent`
 *
 * Runs the `Flow` agent (a customer workflow) a live hook run is bound to, and ends when the workflow ends, so
 * the hook's timeout and its result cover the workflow's own steps. The agent comes from the hook, never from a
 * parameter. A workflow with a step that pauses (see {@link NeedsDispatcher}) cannot be held here: it is handed
 * to the task-graph dispatcher and this action succeeds once it has started.
 */
@RegisterClass(BaseAction, 'Credentialing: Run Workflow Agent')
export class RunWorkflowAgentAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const hookRunID = HookActionSupport.RequiredStringParam(params, 'HookRunID', NOT_FOUND_REASON);
            const run = await HookRunAccess.RequireRunning(hookRunID, null, provider, caller);
            const hook = await provider.GetEntityObject<mjBizAppsCredentialingProgramVersionHookEntity>(
                CredentialingEntity.ProgramVersionHook,
                SystemUser.Get('Reading the workflow bound to a hook run'),
            );
            if (!(await hook.InnerLoad(CompositeKey.FromID(run.ProgramVersionHookID))) || hook.AgentID == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            await AIEngine.Instance.Config(false, caller, provider);
            const agent = AIEngine.Instance.Agents.find((a) => UUIDsEqual(a.ID, hook.AgentID));
            if (agent == null || !(await AIEngine.Instance.CanUserRunAgent(agent.ID, caller))) {
                OperationSupport.Refuse(`The automation account may not run the workflow of "${hook.Name}".`);
            }

            const payload = {
                HookRunID: run.ID,
                ApplicationID: run.ApplicationID,
                SubjectID: run.SubjectID,
                StageCode: HookActionSupport.OptionalStringParam(params, 'StageCode'),
            };
            const pauses = RunWorkflowAgentAction.NeedsDispatcher(AIEngine.Instance.GetAgentSteps(agent.ID, 'Active'));
            const result = await new AgentRunner(provider).RunAgent({
                agent,
                provider,
                contextUser: caller,
                conversationMessages: [{ role: 'user', content: `## Task: ${hook.Name}\n\n${JSON.stringify(payload, null, 2)}` }],
                payload,
                cancellationToken: params.AbortSignal,
                ...(pauses ? {} : { agentTypeParams: { executionMode: 'inRun' } }),
            });
            return {
                Success: result.success,
                ResultCode: result.success ? 'SUCCESS' : 'ERROR',
                Message: result.success
                    ? (result.agentRun?.Message ?? 'Workflow finished.')
                    : (result.agentRun?.ErrorMessage ?? `The workflow "${agent.Name}" failed.`),
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }

    /** Whether a workflow has a step only the task-graph dispatcher can run: one that pauses, or a loop that queues its items. */
    public static NeedsDispatcher(steps: readonly Pick<MJAIAgentStepEntity, 'StepType' | 'Configuration'>[]): boolean {
        return steps.some((s) => PAUSING_STEP_TYPES.has(s.StepType) || (s.StepType === 'ForEach' && RunWorkflowAgentAction.queuesItems(s.Configuration)));
    }

    private static queuesItems(configuration: string | null): boolean {
        if (configuration == null || configuration.trim() === '') {
            return false;
        }
        try {
            const parsed: unknown = JSON.parse(configuration);
            return typeof parsed === 'object' && parsed !== null && 'enqueue' in parsed && typeof parsed.enqueue === 'object' && parsed.enqueue !== null;
        } catch {
            return false; // MemberJunction reports an unreadable configuration itself when the step runs.
        }
    }
}
