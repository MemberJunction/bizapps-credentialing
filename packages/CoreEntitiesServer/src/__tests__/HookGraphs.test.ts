import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import { EntityInfo, RunView, UserInfo, type IMetadataProvider, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { DatabaseProviderStub, EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import {
    RegisterTaskGraphSubmitter,
    SuppressTaskGraphSubmission,
    TaskGraphSubmitter,
    type TaskGraphSpec,
} from '@memberjunction/ai-core-plus';
import { HookGraphs, type BuildHookGraphSpecInput } from '../hooks/HookGraphs.js';
import { DurableSteps, HookTriggers, type DurableEnqueueScope } from '../hooks/HookTriggers.js';

function makeHook(overrides: Partial<BuildHookGraphSpecInput> = {}): BuildHookGraphSpecInput {
    return {
        ID: 'HOOK-1',
        Name: 'Verify License',
        StageCode: 'In Review',
        HookPoint: 'Gate',
        TargetKind: 'Action',
        TargetID: 'ACT-1',
        TargetName: 'Customer: Verify License',
        TargetIsFlow: false,
        IsBlocking: true,
        TimeoutHours: null,
        OnFailure: 'Hold',
        Sequence: 10,
        ...overrides,
    };
}

describe('HookGraphs.BuildSpec', () => {
    it('puts the Action or Agent target before Finish Hook Run on both edges', () => {
        const actionSpec = HookGraphs.BuildSpec(makeHook({ TargetKind: 'Action', TargetName: 'Check License' }), {
            HookRunID: 'RUN-1',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            StageCode: 'In Review',
        });

        expect(actionSpec.workflowName).toBe('Credentialing hook run RUN-1');
        expect(actionSpec.reasoning).toContain('Verify License');
        expect(actionSpec.durable).toBe(true);
        expect(actionSpec.continuation).toBe('none');
        expect(actionSpec.failureSemantics).toBe('edges');
        expect(actionSpec.tasks).toHaveLength(3);

        const [target, completeNode, failedNode] = actionSpec.tasks;
        expect(target.kind).toBe('Action');
        expect(target.configuration).toEqual({ actionName: 'Check License' });
        expect(target.inputPayload).toEqual({
            HookRunID: 'RUN-1',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            StageCode: 'In Review',
        });

        expect(completeNode.kind).toBe('Action');
        expect(completeNode.configuration).toEqual({ actionName: 'Credentialing: Finish Hook Run' });
        expect(completeNode.dependsOn).toEqual([{ tempId: target.tempId, condition: 'succeeded === true' }]);
        expect(completeNode.inputPayload).toEqual({ HookRunID: 'RUN-1', Outcome: 'Complete' });

        expect(failedNode.kind).toBe('Action');
        expect(failedNode.configuration).toEqual({ actionName: 'Credentialing: Finish Hook Run' });
        expect(failedNode.dependsOn).toEqual([{ tempId: target.tempId, condition: 'failed === true' }]);
        expect(failedNode.inputPayload).toEqual({ HookRunID: 'RUN-1', Outcome: 'Failed' });

        const agentSpec = HookGraphs.BuildSpec(
            makeHook({ TargetKind: 'Agent', TargetName: 'Review Agent', Name: 'AI Triage' }),
            {
                HookRunID: 'RUN-2',
                ApplicationID: null,
                SubjectID: 'SUB-2',
                StageCode: null,
            },
        );
        expect(agentSpec.workflowName).toBe('Credentialing hook run RUN-2');
        expect(agentSpec.reasoning).toContain('AI Triage');
        expect(agentSpec.tasks[0].kind).toBe('Agent');
        expect(agentSpec.tasks[0].configuration).toEqual({ agentName: 'Review Agent' });
        expect(agentSpec.tasks[0].inputPayload).toEqual({
            HookRunID: 'RUN-2',
            ApplicationID: null,
            SubjectID: 'SUB-2',
            StageCode: null,
        });
    });

    it('runs a Flow agent target through Run Workflow Agent, keeping its timeout, so the run ends with the workflow', () => {
        const spec = HookGraphs.BuildSpec(makeHook({ TargetKind: 'Agent', TargetName: 'Residency Workflow', TargetIsFlow: true, TimeoutHours: 2 }), {
            HookRunID: 'RUN-1',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            StageCode: 'In Review',
        });
        expect(spec.tasks[0].kind).toBe('Action');
        expect(spec.tasks[0].configuration).toEqual({ actionName: 'Credentialing: Run Workflow Agent' });
        expect(spec.tasks[0].inputPayload).toEqual({ HookRunID: 'RUN-1', ApplicationID: 'APP-1', SubjectID: 'SUB-1', StageCode: 'In Review' });
        expect(spec.tasks[0].policy?.timeoutSeconds).toBe(2 * 3600);
    });

    it('sets policy.timeoutSeconds from TimeoutHours when specified', () => {
        const withTimeout = HookGraphs.BuildSpec(makeHook({ TimeoutHours: 4 }), {
            HookRunID: 'RUN-3',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            StageCode: 'Screening',
        });
        expect(withTimeout.tasks[0].policy?.timeoutSeconds).toBe(4 * 3600);

        const withoutTimeout = HookGraphs.BuildSpec(makeHook({ TimeoutHours: null }), {
            HookRunID: 'RUN-4',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            StageCode: 'Screening',
        });
        expect(withoutTimeout.tasks[0].policy?.timeoutSeconds).toBeUndefined();
    });
});

describe('HookGraphs.Submit', () => {
    beforeEach(() => {
        RegisterTaskGraphSubmitter(null);
        SuppressTaskGraphSubmission('No workflow dispatcher in test');
    });

    afterEach(() => {
        SuppressTaskGraphSubmission('');
        RegisterTaskGraphSubmitter(null);
    });

    it('refuses when no TaskGraphSubmitter is registered and never runs inline', async () => {
        const spec: TaskGraphSpec = HookGraphs.BuildSpec(makeHook(), {
            HookRunID: 'RUN-5',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            StageCode: 'In Review',
        });
        const principal = new UserInfo(null, { ID: 'AUTO-1', Email: 'auto@test.local', UserRoles: [] });
        const provider = new EntitiesOnlyProvider([]);

        await expect(HookGraphs.Submit(spec, principal, provider)).rejects.toThrow(
            'This server has no workflow dispatcher, so automations cannot run.',
        );
    });
});

describe('HookTriggers.Enqueue', () => {
    beforeEach(() => {
        HookTriggers.Seams.Submit = undefined;
        HookTriggers.Seams.SystemUser = undefined;
        SuppressTaskGraphSubmission('');
        RegisterTaskGraphSubmitter(null);
    });

    afterEach(() => {
        HookTriggers.Seams.Submit = undefined;
        HookTriggers.Seams.SystemUser = undefined;
        SuppressTaskGraphSubmission('');
        RegisterTaskGraphSubmitter(null);
    });

    it('submits a one-node durable graph for Credentialing: Start Hooks on scope.Provider', async () => {
        const submitCalls: Array<{ spec: TaskGraphSpec; provider: IMetadataProvider; userId: string }> = [];
        const sysUser = new UserInfo(null, { ID: 'SYS-1', Email: 'sys@test.local', UserRoles: [] });
        HookTriggers.Seams.SystemUser = () => sysUser;
        class FakeSubmitter extends TaskGraphSubmitter {
            public async Submit(req: { Spec: TaskGraphSpec; Provider: IMetadataProvider; ContextUser: UserInfo }) {
                submitCalls.push({ spec: req.Spec, provider: req.Provider, userId: req.ContextUser.ID });
                return { Success: true, ParentTaskID: 'TASK-PARENT-1' };
            }
        }
        RegisterTaskGraphSubmitter(new FakeSubmitter());

        const provider = new DatabaseProviderStub();
        const scope: DurableEnqueueScope = { Provider: provider };
        await HookTriggers.Enqueue(scope, {
            TriggerEntity: 'Application Stage Changes',
            RecordID: 'SC-1',
            Point: 'On Enter',
        });

        expect(submitCalls).toHaveLength(1);
        expect(submitCalls[0].provider).toBe(provider);
        expect(submitCalls[0].userId).toBe('SYS-1');
        expect(submitCalls[0].spec.durable).toBe(true);
        expect(submitCalls[0].spec.tasks).toHaveLength(1);
        expect(submitCalls[0].spec.tasks[0].configuration).toEqual({
            actionName: 'Credentialing: Start Hooks',
        });
        expect(submitCalls[0].spec.tasks[0].inputPayload).toEqual({
            TriggerEntity: 'Application Stage Changes',
            RecordID: 'SC-1',
            Point: 'On Enter',
        });
    });

    it('refuses when DatabaseProviderBase has no TaskGraphSubmitter registered', async () => {
        SuppressTaskGraphSubmission('No workflow dispatcher in test');
        const sysUser = new UserInfo(null, { ID: 'SYS-1', Email: 'sys@test.local', UserRoles: [] });
        HookTriggers.Seams.SystemUser = () => sysUser;
        const scope: DurableEnqueueScope = { Provider: new DatabaseProviderStub() };

        await expect(
            HookTriggers.Enqueue(scope, {
                TriggerEntity: 'Decisions',
                RecordID: 'DEC-1',
                Point: 'On Signed',
            }),
        ).rejects.toThrow('This server has no workflow dispatcher, so automations cannot run.');
    });
});

describe('DurableSteps.Enqueue', () => {
    beforeEach(() => {
        DurableSteps.Seams.Submit = undefined;
        DurableSteps.Seams.SystemUser = undefined;
        SuppressTaskGraphSubmission('');
        RegisterTaskGraphSubmitter(null);
    });

    afterEach(() => {
        DurableSteps.Seams.Submit = undefined;
        DurableSteps.Seams.SystemUser = undefined;
        SuppressTaskGraphSubmission('');
        RegisterTaskGraphSubmitter(null);
    });

    it('submits a one-node durable graph for any actionName and params on scope.Provider', async () => {
        const submitCalls: Array<{ spec: TaskGraphSpec; provider: IMetadataProvider; userId: string }> = [];
        const sysUser = new UserInfo(null, { ID: 'SYS-1', Email: 'sys@test.local', UserRoles: [] });
        DurableSteps.Seams.SystemUser = () => sysUser;
        class FakeSubmitter extends TaskGraphSubmitter {
            public async Submit(req: { Spec: TaskGraphSpec; Provider: IMetadataProvider; ContextUser: UserInfo }) {
                submitCalls.push({ spec: req.Spec, provider: req.Provider, userId: req.ContextUser.ID });
                return { Success: true, ParentTaskID: 'TASK-PARENT-99' };
            }
        }
        RegisterTaskGraphSubmitter(new FakeSubmitter());

        const provider = new DatabaseProviderStub();
        const scope: DurableEnqueueScope = { Provider: provider };
        const parentTaskId = await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
            ApplicationID: 'APP-42',
        });

        expect(parentTaskId).toBe('TASK-PARENT-99');
        expect(submitCalls).toHaveLength(1);
        expect(submitCalls[0].provider).toBe(provider);
        expect(submitCalls[0].userId).toBe('SYS-1');
        expect(submitCalls[0].spec.durable).toBe(true);
        expect(submitCalls[0].spec.continuation).toBe('none');
        expect(submitCalls[0].spec.tasks).toHaveLength(1);
        expect(submitCalls[0].spec.tasks[0].configuration).toEqual({
            actionName: 'Credentialing: Reconcile Team Spaces',
        });
        // A coalescing action's step is stamped with when it was enqueued; its workflow name leaves the stamp out.
        expect(submitCalls[0].spec.tasks[0].inputPayload).toEqual({
            ApplicationID: 'APP-42',
            EnqueuedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        });
        expect(submitCalls[0].spec.workflowName).toBe(DurableSteps.WorkflowName('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' }));
    });
});

describe('DurableSteps.IsSuperseded', () => {
    const sysUser = new UserInfo(null, { ID: 'SYS-1', Email: 'sys@test.local', UserRoles: [] });
    const tasksEntity = new EntityInfo({ Name: 'MJ: Tasks', SchemaName: '__mj', BaseView: 'vwTasks' });
    const provider = new EntitiesOnlyProvider([tasksEntity]);

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function stubRunView(result: Partial<RunViewResult<{ ID: string }>>): RunViewParams[] {
        const seen: RunViewParams[] = [];
        vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async (params: RunViewParams) => {
            seen.push(params);
            const answer: RunViewResult<{ ID: string }> = { Success: true, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage: '', UserViewRunID: '', ...result };
            return answer;
        });
        return seen;
    }

    it('looks for a queued, unclaimed step of the same durable workflow name', async () => {
        const seen = stubRunView({ Results: [] });
        const queued = await DurableSteps.IsSuperseded('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' }, provider, sysUser);

        expect(queued).toBe(false);
        expect(seen).toHaveLength(1);
        const filter = String(seen[0].ExtraFilter);
        expect(filter).toContain(`Name = N'${DurableSteps.WorkflowName('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' })}'`);
        expect(filter).toContain("Status = 'In Progress'");
        expect(filter).toContain("SELECT ParentID FROM [__mj].[vwTasks] WHERE ParentID IS NOT NULL AND ((Status = 'Pending' AND ClaimedBy IS NULL)))");
    });

    it('counts only a duplicate enqueued after this step, so of steps started in one pass the newest runs', async () => {
        const seen = stubRunView({ Results: [] });
        await DurableSteps.IsSuperseded('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' }, provider, sysUser, '2026-11-24T06:35:55.950Z');
        expect(String(seen[0].ExtraFilter)).toContain("JSON_VALUE(InputPayload, '$.EnqueuedAt') > '2026-11-24T06:35:55.950Z'");
    });

    it('with an enqueue time, also counts a newer step that is running and was claimed no earlier than this one', async () => {
        const seen = stubRunView({ Results: [] });
        await DurableSteps.IsSuperseded('Credentialing: Reconcile Organization Team Spaces', { AccreditingOrganizationID: 'ORG-1' }, provider, sysUser, '2026-11-26T06:35:57.221Z');
        const filter = String(seen[0].ExtraFilter);
        const name = DurableSteps.WorkflowName('Credentialing: Reconcile Organization Team Spaces', { AccreditingOrganizationID: 'ORG-1' });
        expect(filter).toContain("(Status = 'Pending' AND ClaimedBy IS NULL) OR (Status = 'In Progress' AND StartedAt >= (SELECT MIN(Mine.StartedAt) FROM [__mj].[vwTasks] Mine");
        expect(filter).toContain(`(SELECT ID FROM [__mj].[vwTasks] WHERE ParentID IS NULL AND Name = N'${name}')`);
        expect(filter).toContain("JSON_VALUE(Mine.InputPayload, '$.EnqueuedAt') = '2026-11-26T06:35:57.221Z'");
    });

    it('without an enqueue time (a direct call), counts only a queued duplicate', async () => {
        const seen = stubRunView({ Results: [] });
        await DurableSteps.IsSuperseded('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' }, provider, sysUser, null);
        expect(String(seen[0].ExtraFilter)).not.toContain("Status = 'In Progress' AND StartedAt");
    });

    it('reports a queued duplicate when one is found', async () => {
        stubRunView({ Results: [{ ID: 'PARENT-2' }] });
        await expect(DurableSteps.IsSuperseded('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' }, provider, sysUser)).resolves.toBe(true);
    });

    it('throws rather than reporting no duplicate when the read fails', async () => {
        stubRunView({ Success: false, ErrorMessage: 'boom' });
        await expect(DurableSteps.IsSuperseded('Credentialing: Reconcile Team Spaces', { ApplicationID: 'APP-42' }, provider, sysUser)).rejects.toThrow(/boom/);
    });

    it('names a step exactly as Enqueue does', () => {
        expect(DurableSteps.WorkflowName('Credentialing: Reconcile Organization Team Spaces', { AccreditingOrganizationID: 'ORG-1' }))
            .toBe('Credentialing durable Credentialing: Reconcile Organization Team Spaces AccreditingOrganizationID=ORG-1');
    });
});
