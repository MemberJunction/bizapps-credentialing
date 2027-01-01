import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateReviewTeamInput, CreateReviewTeamOutput, TeamKind } from '@mj-biz-apps/credentialing-core';
import type { OperationWriteScope } from '../guards/OperationWrite.js';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const VERSION_ID = 'B1000000-0000-0000-0000-000000000001';
const SYSTEM = vi.hoisted(() => ({ ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' }));

const world = vi.hoisted(() => ({
    enqueued: [] as Array<{ Action: string; Params: Record<string, unknown> }>,
    saved: [] as string[],
    nextID: 1,
}));

vi.mock('@memberjunction/core', () => {
    const runView = {
        async RunView() {
            return { Success: true, Results: [] };
        },
        async RunViews(params: object[]) {
            return params.map(() => ({ Success: true, Results: [] }));
        },
    };
    return {
        BaseEntity: class {},
        BaseRemotableOperation: class {},
        EntityInfo: class {},
        UserInfo: class {
            public constructor(_provider: object | null, init: { ID: string; Email: string }) {
                Object.assign(this, init);
            }
        },
        ProviderBase: class {},
        DatabaseProviderBase: class {},
        LogError: vi.fn(),
        RunView: { FromMetadataProvider: () => runView },
    };
});
vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: class {} }));
vi.mock('../hooks/HookTriggers.js', () => ({
    DurableSteps: {
        Enqueue: async (_scope: object, action: string, params: Record<string, unknown>) => {
            world.enqueued.push({ Action: action, Params: params });
            return 'graph';
        },
    },
}));
vi.mock('../operations/OperationSupport.js', () => ({
    OperationSupport: {
        NewRecord: async (_provider: object, entityName: string) => ({ ID: `${entityName}#${world.nextID++}` }),
        HoldsRole: () => true,
        Refuse: (reason: string) => {
            throw new Error(reason);
        },
    },
}));
vi.mock('../operations/InvitationSupport.js', () => ({ InvitationSupport: { Read: async () => [[]] } }));
vi.mock('../operations/ResponseWorkspaceHelper.js', () => ({ RequireRule: () => undefined }));
vi.mock('../guards/AuthoringLock.js', () => ({ AuthoringLock: { ForSubject: async () => undefined, ForApplication: async () => undefined } }));
vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));
vi.mock('../guards/AppendOnly.js', () => ({ IMPORTED_RECORD_REASON: 'imported' }));
vi.mock('../stages/StagePlanLoader.js', () => ({ StagePlanLoader: { ForVersion: async () => ({ Enabled: new Set(['Site Visit']) }) } }));
vi.mock('../guards/ReviewAccess.js', () => ({
    ReviewAccess: {
        Application: async () => ({
            Application: { ID: APP_ID, IsHistorical: false, Status: 'In Review' },
            Subject: { ID: SUBJECT_ID },
            Version: { ID: VERSION_ID },
        }),
        Require: () => ({ Audience: 'Staff' }),
    },
}));

/** An operation write that records each save. */
function fakeScope(): OperationWriteScope {
    return {
        Provider: new SQLServerDataProvider(),
        async Save(): Promise<void> {
            world.saved.push('save');
        },
        async Delete(): Promise<void> {},
        CacheParentSubject(): void {},
    };
}

vi.mock('../guards/OperationWrite.js', () => ({
    OperationWrite: { Run: async <T>(_provider: object, work: (scope: OperationWriteScope) => Promise<T>) => work(fakeScope()) },
}));

const { UserInfo } = await import('@memberjunction/core');
const { SQLServerDataProvider } = await import('@memberjunction/sqlserver-dataprovider');
const { ApplicationCreation } = await import('../operations/ApplicationCreation.js');
const { CreateReviewTeamServerOperation } = await import('../operations/CreateReviewTeamServerOperation.js');

/** Runs the operation's unit of work directly. */
class CreateReviewTeamProbe extends CreateReviewTeamServerOperation {
    public Run(input: CreateReviewTeamInput): Promise<CreateReviewTeamOutput> {
        return this.InternalExecute(input, new SQLServerDataProvider(), new UserInfo(null, SYSTEM));
    }
}

beforeEach(() => {
    world.enqueued.length = 0;
    world.saved.length = 0;
});

describe('reconcile enqueued on creation', () => {
    it('a new Draft application enqueues the reconcile of its spaces', async () => {
        const application = await ApplicationCreation.CreateDraft(
            { SubjectID: SUBJECT_ID, ProgramVersionID: VERSION_ID },
            new SQLServerDataProvider(),
            new UserInfo(null, SYSTEM),
            fakeScope(),
        );

        expect(world.enqueued).toEqual([{ Action: 'Credentialing: Reconcile Team Spaces', Params: { ApplicationID: application.ID } }]);
    });

    it('every team kind enqueues the reconcile, Desk Review included', async () => {
        for (const kind of ['Desk Review', 'Site Visit'] as TeamKind[]) {
            world.enqueued.length = 0;
            await new CreateReviewTeamProbe().Run({ ApplicationID: APP_ID, Kind: kind, Name: 'Team' });
            expect(world.enqueued).toEqual([{ Action: 'Credentialing: Reconcile Team Spaces', Params: { ApplicationID: APP_ID } }]);
        }
    });
});
