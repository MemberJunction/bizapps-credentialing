import { type IMetadataProvider, LogError, type UserInfo } from '@memberjunction/core';
import { MJEnvironmentEntityExtended } from '@memberjunction/core-entities';
import {
    GetTaskGraphSubmitter,
    type TaskGraphSpec,
    type TaskGraphSpecNode,
    TaskNode,
} from '@memberjunction/ai-core-plus';
import { TaskGraphService } from '@memberjunction/task-graph';
import type { HookSpec } from '@mj-biz-apps/credentialing-core';

/** Refusal message used when no TaskGraphSubmitter is registered on the server. */
export const NO_WORKFLOW_DISPATCHER_REASON = 'This server has no workflow dispatcher, so automations cannot run.';

/** Hook specification augmented with the resolved target name for graph construction. */
export type BuildHookGraphSpecInput = HookSpec & {
    TargetName?: string;
    /** Whether the target is a `Flow` agent (a customer workflow). */
    TargetIsFlow: boolean;
};

/** Run identity and payload context passed to a hook target node. */
export interface BuildHookGraphRunInput {
    HookRunID: string;
    ApplicationID: string | null;
    SubjectID: string;
    StageCode: string | null;
}

/** Error thrown when `TaskGraphService.Submit` returns `{ Success: false }` (validation or target refusal). */
export class HookGraphSubmitRefusalError extends Error {
    public constructor(message: string) {
        super(message);
        this.name = 'HookGraphSubmitRefusalError';
    }
}

/**
 * Builds, submits, and cancels durable MemberJunction TaskGraph workflows for Credentialing hooks.
 */
export class HookGraphs {
    /** Canonical parent `MJ: Tasks.Name` for a hook run workflow. */
    public static WorkflowName(hookRunID: string): string {
        return `Credentialing hook run ${hookRunID}`;
    }

    /**
     * Constructs a two-or-three node durable workflow:
     *   target (Action or Agent) ─[succeeded === true]─> Finish Hook Run (Complete)
     *                            └[failed === true]────> Finish Hook Run (Failed)
     *
     * A Flow agent target runs through `Credentialing: Run Workflow Agent`. As an Agent node it would hand its
     * steps to a second graph and succeed at once, so the run would finish before the workflow had.
     */
    public static BuildSpec(hook: BuildHookGraphSpecInput, run: BuildHookGraphRunInput): TaskGraphSpec {
        const targetInput: Record<string, unknown> = {
            HookRunID: run.HookRunID,
            ApplicationID: run.ApplicationID,
            SubjectID: run.SubjectID,
            StageCode: run.StageCode,
        };
        const policy =
            hook.TimeoutHours != null && Number.isFinite(hook.TimeoutHours) && hook.TimeoutHours > 0
                ? { timeoutSeconds: hook.TimeoutHours * 3600 }
                : undefined;
        const targetName = (hook.TargetName ?? hook.TargetID).trim();

        const targetNode: TaskGraphSpecNode =
            hook.TargetKind === 'Agent' && !hook.TargetIsFlow
                ? TaskNode.Agent(
                      {
                          tempId: 'target',
                          name: hook.Name,
                          description: `Execute hook agent "${targetName}" for hook "${hook.Name}".`,
                          dependsOn: [],
                          inputPayload: targetInput,
                          ...(policy ? { policy } : {}),
                      },
                      { agentName: targetName },
                  )
                : TaskNode.Action(
                      {
                          tempId: 'target',
                          name: hook.Name,
                          description: `Execute hook ${hook.TargetIsFlow ? 'workflow' : 'action'} "${targetName}" for hook "${hook.Name}".`,
                          dependsOn: [],
                          inputPayload: targetInput,
                          ...(policy ? { policy } : {}),
                      },
                      { actionName: hook.TargetIsFlow ? 'Credentialing: Run Workflow Agent' : targetName },
                  );

        const finishComplete = TaskNode.Action(
            {
                tempId: 'finish_complete',
                name: 'Finish hook run',
                description: `Mark hook run ${run.HookRunID} Complete.`,
                dependsOn: [{ tempId: 'target', condition: 'succeeded === true' }],
                inputPayload: {
                    HookRunID: run.HookRunID,
                    Outcome: 'Complete',
                },
                policy: { retryCount: 2 },
            },
            { actionName: 'Credentialing: Finish Hook Run' },
        );

        const finishFailed = TaskNode.Action(
            {
                tempId: 'finish_failed',
                name: 'Finish failed hook run',
                description: `Mark hook run ${run.HookRunID} Failed and apply failure policy.`,
                dependsOn: [{ tempId: 'target', condition: 'failed === true' }],
                inputPayload: {
                    HookRunID: run.HookRunID,
                    Outcome: 'Failed',
                },
                policy: { retryCount: 2 },
            },
            { actionName: 'Credentialing: Finish Hook Run' },
        );

        return {
            workflowName: HookGraphs.WorkflowName(run.HookRunID),
            reasoning: `Credentialing hook: ${hook.Name}`,
            tasks: [targetNode, finishComplete, finishFailed],
            continuation: 'none',
            durable: true,
            failureSemantics: 'edges',
        };
    }

    /**
     * Persists a built workflow graph through `GetTaskGraphSubmitter()`. Refuses loudly when no
     * submitter is registered (never runs inline) and throws `HookGraphSubmitRefusalError` when
     * `TaskGraphService` refuses validation or target resolution.
     */
    public static async Submit(
        spec: TaskGraphSpec,
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<{ ParentTaskID: string }> {
        const submitter = GetTaskGraphSubmitter();
        if (submitter == null) {
            throw new Error(NO_WORKFLOW_DISPATCHER_REASON);
        }

        const outcome = await submitter.Submit({
            Spec: spec,
            EnvironmentID: MJEnvironmentEntityExtended.DefaultEnvironmentID,
            ContextUser: principal,
            Provider: provider,
        });
        if (!outcome.Success || !outcome.ParentTaskID) {
            throw new HookGraphSubmitRefusalError(
                outcome.ErrorMessage || `Could not submit workflow graph "${spec.workflowName}".`,
            );
        }
        return { ParentTaskID: outcome.ParentTaskID };
    }

    /** Cancels a running hook workflow graph through `TaskGraphService.Cancel`. */
    public static async Cancel(parentTaskID: string, provider: IMetadataProvider, user: UserInfo): Promise<void> {
        const result = await new TaskGraphService().Cancel(parentTaskID, {
            EnvironmentID: MJEnvironmentEntityExtended.DefaultEnvironmentID,
            ContextUser: user,
            Provider: provider,
        });
        if (!result.Success) {
            LogError(`[HookGraphs] Could not cancel parent task ${parentTaskID}: ${result.ErrorMessage ?? 'unknown error'}`);
        }
    }
}
