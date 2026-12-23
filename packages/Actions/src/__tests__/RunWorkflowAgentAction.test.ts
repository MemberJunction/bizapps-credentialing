import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunActionParams } from '@memberjunction/actions-base';
import { AgentRunner } from '@memberjunction/ai-agents';
import { AIEngine } from '@memberjunction/aiengine';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { HookRunAccess, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { mjBizAppsCredentialingHookRunEntity, mjBizAppsCredentialingProgramVersionHookEntity } from '@mj-biz-apps/credentialing-entities';
import { RunWorkflowAgentAction } from '../RunWorkflowAgentAction.js';
import { ActionParamsFor, LoadedEntity, TestUser } from './support/TestDoubles.js';

const RUN = '11111111-1111-4111-8111-111111111111';
const HOOK = '22222222-2222-4222-8222-222222222222';
const AGENT = '33333333-3333-4333-8333-333333333333';
const APPLICATION = '44444444-4444-4444-8444-444444444444';
const SUBJECT = '55555555-5555-4555-8555-555555555555';
const automation = TestUser('66666666-6666-4666-8666-666666666666', 'auto@example.test', ['Credentialing Automation']);

type Step = Parameters<typeof RunWorkflowAgentAction.NeedsDispatcher>[0][number];
const step = (StepType: Step['StepType'], Configuration: string | null = null): Step => ({ StepType, Configuration });

describe('RunWorkflowAgentAction', () => {
    const provider = new EntitiesOnlyProvider([]);
    let steps: Step[];
    let permitted: boolean;
    const runAgent = vi.fn();

    const params = (extra: string | null = null): RunActionParams =>
        ActionParamsFor(
            automation,
            [
                { Name: 'HookRunID', Type: 'Input', Value: RUN },
                { Name: 'StageCode', Type: 'Input', Value: 'In Review' },
                ...(extra == null ? [] : [{ Name: 'AgentID', Type: 'Input' as const, Value: extra }]),
            ],
            provider,
        );

    beforeEach(() => {
        steps = [step('Action')];
        permitted = true;
        runAgent.mockReset().mockResolvedValue({ success: true, agentRun: { Message: 'Done.' } });
        vi.spyOn(SystemUser, 'Get').mockReturnValue(TestUser('77777777-7777-4777-8777-777777777777', 'sys@example.test'));
        vi.spyOn(HookRunAccess, 'RequireRunning').mockResolvedValue(
            LoadedEntity(mjBizAppsCredentialingHookRunEntity, 'MJ_BizApps_Credentialing: Hook Runs', {
                ID: RUN,
                ProgramVersionHookID: HOOK,
                ApplicationID: APPLICATION,
                SubjectID: SUBJECT,
            }),
        );
        const hook = LoadedEntity(mjBizAppsCredentialingProgramVersionHookEntity, 'MJ_BizApps_Credentialing: Program Version Hooks', {
            ID: HOOK,
            Name: 'Residency workflow',
            AgentID: AGENT,
        });
        vi.spyOn(hook, 'InnerLoad').mockResolvedValue(true);
        vi.spyOn(provider, 'GetEntityObject').mockResolvedValue(hook);
        vi.spyOn(AIEngine.Instance, 'Config').mockResolvedValue(undefined);
        vi.spyOn(AIEngine.Instance, 'Agents', 'get').mockReturnValue([{ ID: AGENT, Name: 'Residency' }] as never);
        vi.spyOn(AIEngine.Instance, 'CanUserRunAgent').mockImplementation(async () => permitted);
        vi.spyOn(AIEngine.Instance, 'GetAgentSteps').mockImplementation(() => steps as never);
        vi.spyOn(AgentRunner.prototype, 'RunAgent').mockImplementation(runAgent);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("runs the hook's own workflow in place, as the caller, with the run's IDs as its payload", async () => {
        const result = await new RunWorkflowAgentAction().Run(params('99999999-9999-4999-8999-999999999999'));

        expect(result.Success).toBe(true);
        expect(runAgent).toHaveBeenCalledTimes(1);
        expect(runAgent.mock.calls[0][0]).toMatchObject({
            agent: { ID: AGENT },
            contextUser: automation,
            payload: { HookRunID: RUN, ApplicationID: APPLICATION, SubjectID: SUBJECT, StageCode: 'In Review' },
            agentTypeParams: { executionMode: 'inRun' },
        });
    });

    it('fails with the workflow error, so the hook run fails too', async () => {
        runAgent.mockResolvedValue({ success: false, agentRun: { ErrorMessage: 'Step 2 failed.' } });

        const result = await new RunWorkflowAgentAction().Run(params());

        expect(result.Success).toBe(false);
        expect(result.Message).toBe('Step 2 failed.');
    });

    it('leaves a workflow with a pausing step to the dispatcher', async () => {
        steps = [step('Action'), step('Human')];

        await new RunWorkflowAgentAction().Run(params());

        expect(runAgent.mock.calls[0][0]).not.toHaveProperty('agentTypeParams');
    });

    it('refuses an agent the automation account may not run', async () => {
        permitted = false;

        const result = await new RunWorkflowAgentAction().Run(params());

        expect(result.ResultCode).toBe('REFUSED');
        expect(runAgent).not.toHaveBeenCalled();
    });

    it('NeedsDispatcher is true only for pausing steps and loops that queue their items', () => {
        for (const type of ['Human', 'Wait', 'External'] as const) {
            expect(RunWorkflowAgentAction.NeedsDispatcher([step('Action'), step(type)])).toBe(true);
        }
        expect(RunWorkflowAgentAction.NeedsDispatcher([step('ForEach', '{"enqueue":{"topic":"x"}}')])).toBe(true);
        expect(RunWorkflowAgentAction.NeedsDispatcher([step('ForEach', '{}'), step('ForEach'), step('ForEach', 'not json'), step('Prompt')])).toBe(false);
        expect(RunWorkflowAgentAction.NeedsDispatcher([])).toBe(false);
    });
});
