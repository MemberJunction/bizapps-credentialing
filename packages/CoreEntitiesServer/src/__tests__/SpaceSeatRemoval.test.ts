import { beforeEach, describe, expect, it, vi } from 'vitest';

const SPACE_ID = 'A0000000-0000-0000-0000-000000000001';
const SYSTEM = { ID: '5E000000-0000-0000-0000-000000000001' };
const STAFF = '51000000-0000-0000-0000-000000000001';
const CONTACT = 'C1000000-0000-0000-0000-000000000001';

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    ResultType?: string;
}

const state = vi.hoisted(() => ({
    deleted: [] as string[],
    refuse: null as string | null,
    views: [] as Array<{ Params: { EntityName: string; ExtraFilter?: string; ResultType?: string }; UserID: string }>,
    viewFails: false,
}));

/** A `MJ_BizApps_Collaboration: Space Members` row whose delete is recorded. */
class FakeSeat {
    public LatestResult: { CompleteMessage: string } | null = null;

    public constructor(public ID: string, public UserID: string) {}

    public async Delete(): Promise<boolean> {
        if (state.refuse != null && this.UserID === CONTACT) {
            this.LatestResult = { CompleteMessage: state.refuse };
            return false;
        }
        state.deleted.push(this.UserID);
        return true;
    }
}

const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => {
    class SQLServerDataProvider extends fakeProviders.ProviderBase {}
    return { SQLServerDataProvider };
});

vi.mock('@memberjunction/core', () => ({
    BaseRemotableOperation: class {},
    UserInfo: class {
        public constructor(_provider: object | null, init: { ID: string; Email: string }) {
            Object.assign(this, init);
        }
    },
    DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
    ProviderBase: fakeProviders.ProviderBase,
    RunView: {
        FromMetadataProvider: () => ({
            async RunView(p: ViewParams, user: { ID: string }) {
                state.views.push({ Params: p, UserID: user.ID });
                if (state.viewFails) {
                    return { Success: false, Results: [], ErrorMessage: 'view failed' };
                }
                // the system user's own seat comes first, as a database may return it
                return { Success: true, Results: [new FakeSeat('1', SYSTEM.ID), new FakeSeat('2', STAFF), new FakeSeat('3', CONTACT)] };
            },
        }),
    },
}));

const { UserInfo } = await import('@memberjunction/core');
const { FAKE_PROVIDER: PROVIDER } = await import('./support/FakeSpaceRecord.js');
const { SpaceSeatRemoval } = await import('../collaboration/SpaceSeatRemoval.js');
const SYSTEM_USER = new UserInfo(null, { ID: SYSTEM.ID, Email: 'system@example.test' });

describe('SpaceSeatRemoval', () => {
    beforeEach(() => {
        state.deleted = [];
        state.refuse = null;
        state.views = [];
        state.viewFails = false;
    });

    it('reads the seats of the space as the system user, bypassing the cache, and deletes every one, its own seat last', async () => {
        await SpaceSeatRemoval.RemoveAll(SPACE_ID, SYSTEM_USER, PROVIDER);

        expect(state.views).toEqual([
            {
                Params: expect.objectContaining({
                    EntityName: 'MJ_BizApps_Collaboration: Space Members',
                    ExtraFilter: `SpaceID = '${SPACE_ID}'`,
                    BypassCache: true,
                    ResultType: 'entity_object',
                }),
                UserID: SYSTEM.ID,
            },
        ]);
        expect(state.deleted).toEqual([STAFF, CONTACT, SYSTEM.ID]);
    });

    it('a refused seat delete throws its refusal and stops before the system user\'s seat', async () => {
        state.refuse = 'Seat change refused.';

        await expect(SpaceSeatRemoval.RemoveAll(SPACE_ID, SYSTEM_USER, PROVIDER)).rejects.toThrow('Seat change refused.');
        expect(state.deleted).toEqual([STAFF]);
    });

    it('a failed read throws and deletes nothing', async () => {
        state.viewFails = true;

        await expect(SpaceSeatRemoval.RemoveAll(SPACE_ID, SYSTEM_USER, PROVIDER)).rejects.toThrow('view failed');
        expect(state.deleted).toEqual([]);
    });
});
