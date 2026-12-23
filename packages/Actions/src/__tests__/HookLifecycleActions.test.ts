import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { StartHooksAction } from '../StartHooksAction.js';
import { FinishHookRunAction } from '../FinishHookRunAction.js';
import { HookRuns, type StartHooksExecutionContext } from '@mj-biz-apps/credentialing-core-entities-server';
import { TestUser } from './support/TestDoubles.js';

describe('StartHooks idempotency and ParentTaskID recovery', () => {
    const provider = new EntitiesOnlyProvider([]);
    const system = TestUser('SYS-1', 'sys@test.local');
    const auto = TestUser('AUTO-1', 'credentialing.automation@memberjunction.local', ['Credentialing Automation']);

    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('Start Hooks on a replayed trigger writes no second run and submits no second graph when ParentTaskID is set', async () => {
        const insertRun = vi.fn();
        const submitGraph = vi.fn();
        const adoptExisting = vi.fn();
        const setParentTask = vi.fn();
        const findRun = vi.fn(async () => ({
            ID: '11111111-1111-1111-1111-111111111111',
            ProgramVersionHookID: 'HOOK-1',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            Status: 'Running' as const,
            ParentTaskID: 'TASK-EXISTING',
        }));
        const recordID = '22222222-2222-2222-2222-222222222222';

        const ctx: StartHooksExecutionContext = {
            Provider: provider,
            SystemUser: system,
            AutomationUser: auto,
            LoadTarget: async () => ({ Kind: 'StageChange', StageChangeID: recordID, ApplicationID: 'APP-1', SubjectID: 'SUB-1', ProgramVersionID: 'VER-1', Stage: 'In Review' }),
            LoadVersionHooks: async () => [
                {
                    ID: 'HOOK-1',
                    Name: 'Gate Check',
                    StageCode: 'In Review',
                    HookPoint: 'Gate',
                    TargetKind: 'Action',
                    TargetID: 'ACT-1',
                    TargetName: 'Customer: Gate',
                    TargetIsActive: true,
                    TargetIsFlow: false,
                    IsBlocking: true,
                    TimeoutHours: null,
                    OnFailure: 'Hold',
                    Sequence: 1,
                },
            ],
            FindRunByTriggerKey: findRun,
            FindExistingParentTaskByWorkflowName: adoptExisting,
            InsertHookRunAndSupersedePrior: insertRun,
            SubmitHookGraph: submitGraph,
            SaveHookRunParentTaskID: setParentTask,
            FailHookRunAtSubmit: vi.fn(),
            CancelParentTasks: vi.fn(),
        };

        await HookRuns.ExecuteTrigger(ctx, { TriggerEntity: 'Application Stage Changes', RecordID: recordID, Point: 'On Enter' });

        expect(findRun).toHaveBeenCalledTimes(1);
        expect(insertRun).not.toHaveBeenCalled();
        expect(adoptExisting).not.toHaveBeenCalled();
        expect(submitGraph).not.toHaveBeenCalled();
        expect(setParentTask).not.toHaveBeenCalled();
    });

    it('a replay of a run with no ParentTaskID submits it when no graph row exists, or adopts existing graph row', async () => {
        const submitGraph = vi.fn(async () => ({ ParentTaskID: 'TASK-NEW' }));
        const setParentTask = vi.fn(async () => undefined);
        const recordID = '33333333-3333-3333-3333-333333333333';

        const baseCtx: StartHooksExecutionContext = {
            Provider: provider,
            SystemUser: system,
            AutomationUser: auto,
            LoadTarget: async () => ({ Kind: 'StageChange', StageChangeID: recordID, ApplicationID: 'APP-1', SubjectID: 'SUB-1', ProgramVersionID: 'VER-1', Stage: 'In Review' }),
            LoadVersionHooks: async () => [
                {
                    ID: 'HOOK-1',
                    Name: 'Gate Check',
                    StageCode: 'In Review',
                    HookPoint: 'Gate',
                    TargetKind: 'Action',
                    TargetID: 'ACT-1',
                    TargetName: 'Customer: Gate',
                    TargetIsActive: true,
                    TargetIsFlow: false,
                    IsBlocking: true,
                    TimeoutHours: null,
                    OnFailure: 'Hold',
                    Sequence: 1,
                },
            ],
            FindRunByTriggerKey: async () => ({
                ID: 'RUN-1',
                ProgramVersionHookID: 'HOOK-1',
                ApplicationID: 'APP-1',
                SubjectID: 'SUB-1',
                Status: 'Running',
                ParentTaskID: null,
            }),
            FindExistingParentTaskByWorkflowName: async () => null,
            InsertHookRunAndSupersedePrior: vi.fn(),
            SubmitHookGraph: submitGraph,
            SaveHookRunParentTaskID: setParentTask,
            FailHookRunAtSubmit: vi.fn(),
            CancelParentTasks: vi.fn(),
        };

        await HookRuns.ExecuteTrigger(baseCtx, { TriggerEntity: 'Application Stage Changes', RecordID: recordID, Point: 'On Enter' });
        expect(submitGraph).toHaveBeenCalledTimes(1);
        expect(setParentTask).toHaveBeenCalledWith('RUN-1', 'TASK-NEW');

        submitGraph.mockClear();
        setParentTask.mockClear();
        await HookRuns.ExecuteTrigger(
            {
                ...baseCtx,
                FindExistingParentTaskByWorkflowName: async () => 'TASK-ADOPTED',
            },
            { TriggerEntity: 'Application Stage Changes', RecordID: recordID, Point: 'On Enter' },
        );
        expect(submitGraph).not.toHaveBeenCalled();
        expect(setParentTask).toHaveBeenCalledWith('RUN-1', 'TASK-ADOPTED');
    });

    it('exports StartHooksAction and FinishHookRunAction action classes', () => {
        expect(StartHooksAction.AuthorizesCaller).toBe(true);
        expect(FinishHookRunAction.AuthorizesCaller).toBe(true);
    });
});
