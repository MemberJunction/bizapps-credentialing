import { describe, expect, it } from 'vitest';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import type { HumanTaskRaiseContext, HumanTaskWithdrawContext } from '@memberjunction/ai-core-plus';
import {
    CredentialingHumanTaskProvider,
    type CredentialingHumanTaskStore,
    type StaffTaskRecord,
} from '../hooks/CredentialingHumanTaskProvider.js';
import { IsSameStatusAlreadyCompletedRefusal } from '../hooks/StaffTasks.js';
import { UUIDsEqual } from '@memberjunction/global';

class MemoryHumanTaskStore implements CredentialingHumanTaskStore {
    public Applications = new Map<string, { ID: string; SubjectID: string }>();
    public Tasks = new Map<string, StaffTaskRecord>();
    private nextSeq = 1;

    public async FindApplication(applicationID: string): Promise<{ ID: string; SubjectID: string } | null> {
        return this.Applications.get(applicationID.toLowerCase()) ?? null;
    }

    public async FindByTaskGraphTaskID(taskGraphTaskID: string): Promise<StaffTaskRecord | null> {
        for (const task of this.Tasks.values()) {
            if (UUIDsEqual(task.TaskGraphTaskID, taskGraphTaskID)) {
                return task;
            }
        }
        return null;
    }

    public async CreateStaffTask(input: {
        ApplicationID: string;
        SubjectID: string;
        TaskGraphTaskID: string;
        Name: string;
        Instructions: string | null;
        DueAt: Date | null;
    }): Promise<StaffTaskRecord> {
        const existing = await this.FindByTaskGraphTaskID(input.TaskGraphTaskID);
        if (existing != null) {
            return existing;
        }
        const record: StaffTaskRecord = {
            ID: `STAFF-TASK-${this.nextSeq++}`,
            ApplicationID: input.ApplicationID,
            SubjectID: input.SubjectID,
            TaskGraphTaskID: input.TaskGraphTaskID,
            Name: input.Name,
            Instructions: input.Instructions,
            DueAt: input.DueAt,
            Status: 'Open',
            CompletedAt: null,
        };
        this.Tasks.set(record.ID, record);
        return record;
    }

    public async MarkWithdrawn(taskGraphTaskID: string): Promise<void> {
        const existing = await this.FindByTaskGraphTaskID(taskGraphTaskID);
        if (existing != null && existing.Status === 'Open') {
            existing.Status = 'Withdrawn';
            existing.CompletedAt = new Date();
        }
    }
}

const APP_ID = '11111111-1111-1111-1111-111111111111';
const SUBJ_ID = '22222222-2222-2222-2222-222222222222';
const TASK_ID = '33333333-3333-3333-3333-333333333333';

function raiseContext(
    overrides: Partial<HumanTaskRaiseContext> = {},
): HumanTaskRaiseContext {
    return {
        Subject: { Kind: 'WorkflowStep', TaskID: TASK_ID, ParentTaskID: '44444444-4444-4444-4444-444444444444' },
        Name: 'Confirm clinical hours',
        Instructions: 'Verify the supervisor signature.',
        AssignedUserID: null,
        OwnerUserID: null,
        DueAt: new Date('2026-12-01T00:00:00Z'),
        Payload: {},
        ProviderConfiguration: { ApplicationID: APP_ID },
        ContextUser: { ID: 'USER-1' } as UserInfo,
        Provider: {} as IMetadataProvider,
        ...overrides,
    };
}

describe('CredentialingHumanTaskProvider', () => {
    it('returns permanent-failure when ApplicationID is missing, invalid, or unknown', async () => {
        const store = new MemoryHumanTaskStore();
        const provider = new CredentialingHumanTaskProvider(store);

        const missing = await provider.RaiseTask(raiseContext({ ProviderConfiguration: {} }));
        expect(missing).toEqual({
            Outcome: 'permanent-failure',
            Message: 'A Credentialing step needs the application it is about.',
        });

        const invalid = await provider.RaiseTask(raiseContext({ ProviderConfiguration: { ApplicationID: 'not-a-uuid' } }));
        expect(invalid).toEqual({
            Outcome: 'permanent-failure',
            Message: 'A Credentialing step needs the application it is about.',
        });

        const unknown = await provider.RaiseTask(raiseContext());
        expect(unknown).toEqual({
            Outcome: 'permanent-failure',
            Message: 'A Credentialing step needs the application it is about.',
        });
        expect(store.Tasks.size).toBe(0);
    });

    it('creates a StaffTask on RaiseTask and returns the existing row on duplicate raises for the same TaskID', async () => {
        const store = new MemoryHumanTaskStore();
        store.Applications.set(APP_ID.toLowerCase(), { ID: APP_ID, SubjectID: SUBJ_ID });
        const provider = new CredentialingHumanTaskProvider(store);

        const first = await provider.RaiseTask(raiseContext());
        expect(first).toEqual({ Outcome: 'raised', ExternalReference: 'STAFF-TASK-1' });
        expect(store.Tasks.size).toBe(1);
        expect(store.Tasks.get('STAFF-TASK-1')?.Status).toBe('Open');
        expect(store.Tasks.get('STAFF-TASK-1')?.Name).toBe('Confirm clinical hours');

        const second = await provider.RaiseTask(raiseContext({ Name: 'Changed name' }));
        expect(second).toEqual({ Outcome: 'raised', ExternalReference: 'STAFF-TASK-1' });
        expect(store.Tasks.size).toBe(1);
    });

    it('WithdrawTask sets Status = Withdrawn on an Open staff task', async () => {
        const store = new MemoryHumanTaskStore();
        store.Applications.set(APP_ID.toLowerCase(), { ID: APP_ID, SubjectID: SUBJ_ID });
        const provider = new CredentialingHumanTaskProvider(store);

        await provider.RaiseTask(raiseContext());
        const withdrawCtx: HumanTaskWithdrawContext = {
            Subject: { Kind: 'WorkflowStep', TaskID: TASK_ID, ParentTaskID: '44444444-4444-4444-4444-444444444444' },
            Reason: 'expired',
            ExternalReference: 'STAFF-TASK-1',
            ContextUser: { ID: 'USER-1' } as UserInfo,
            Provider: {} as IMetadataProvider,
        };
        await provider.WithdrawTask(withdrawCtx);

        expect(store.Tasks.get('STAFF-TASK-1')?.Status).toBe('Withdrawn');
        expect(store.Tasks.get('STAFF-TASK-1')?.CompletedAt).toBeInstanceOf(Date);
    });
});

describe('CredentialingHumanTaskProvider with agent requests', () => {
    it('refuses to raise an agent request and leaves no staff task', async () => {
        const store = new MemoryHumanTaskStore();
        store.Applications.set(APP_ID.toLowerCase(), { ID: APP_ID, SubjectID: SUBJ_ID });
        const provider = new CredentialingHumanTaskProvider(store);

        const result = await provider.RaiseTask(
            raiseContext({ Subject: { Kind: 'AgentRequest', AgentRequestID: TASK_ID, AgentRunID: null } }),
        );
        expect(result).toEqual({
            Outcome: 'permanent-failure',
            Message: 'The Credentialing provider takes only workflow steps that name it, not agent requests.',
        });
        expect(store.Tasks.size).toBe(0);
    });

    it('ignores a withdraw for an agent request', async () => {
        const store = new MemoryHumanTaskStore();
        store.Applications.set(APP_ID.toLowerCase(), { ID: APP_ID, SubjectID: SUBJ_ID });
        const provider = new CredentialingHumanTaskProvider(store);
        await provider.RaiseTask(raiseContext());

        await provider.WithdrawTask({
            Subject: { Kind: 'AgentRequest', AgentRequestID: TASK_ID, AgentRunID: null },
            Reason: 'completed-elsewhere',
            ExternalReference: null,
            ContextUser: { ID: 'USER-1' } as UserInfo,
            Provider: {} as IMetadataProvider,
        });
        expect(store.Tasks.get('STAFF-TASK-1')?.Status).toBe('Open');
    });
});

describe('IsSameStatusAlreadyCompletedRefusal', () => {
    it('treats only an already-completed refusal matching the target status as idempotent success', () => {
        expect(
            IsSameStatusAlreadyCompletedRefusal(
                {
                    Success: false,
                    Completed: [],
                    Buffered: [],
                    Refused: [{ TaskID: TASK_ID, Reason: 'The step is already Complete.' }],
                },
                'Complete',
            ),
        ).toBe(true);

        expect(
            IsSameStatusAlreadyCompletedRefusal(
                {
                    Success: false,
                    Completed: [],
                    Buffered: [],
                    Refused: [{ TaskID: TASK_ID, Reason: 'The step is already Failed.' }],
                },
                'Failed',
            ),
        ).toBe(true);

        // Mismatched completion status
        expect(
            IsSameStatusAlreadyCompletedRefusal(
                {
                    Success: false,
                    Completed: [],
                    Buffered: [],
                    Refused: [{ TaskID: TASK_ID, Reason: 'The step is already Failed.' }],
                },
                'Complete',
            ),
        ).toBe(false);

        // Cancelled or other states
        expect(
            IsSameStatusAlreadyCompletedRefusal(
                {
                    Success: false,
                    Completed: [],
                    Buffered: [],
                    Refused: [{ TaskID: TASK_ID, Reason: 'The step is already Cancelled.' }],
                },
                'Complete',
            ),
        ).toBe(false);

        // Missing step
        expect(
            IsSameStatusAlreadyCompletedRefusal(
                {
                    Success: false,
                    Completed: [],
                    Buffered: [],
                    Refused: [],
                    ErrorMessage: 'No such step.',
                },
                'Complete',
            ),
        ).toBe(false);
    });
});
