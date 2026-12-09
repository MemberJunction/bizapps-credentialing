import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const TEAM_ID = 'A1000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const ACCREDITING_ORG_ID = 'E0000000-0000-0000-0000-000000000001';
const STAFF_A = '51000000-0000-0000-0000-000000000001';
const STAFF_B = '52000000-0000-0000-0000-000000000001';
const STAFF_AND_CONTACT = '53000000-0000-0000-0000-000000000001';
const CONTACT = 'C1000000-0000-0000-0000-000000000001';
const ROLE_IDS: Record<string, string> = {
    owner: '0A000000-0000-0000-0000-000000000001',
    member: '0B000000-0000-0000-0000-000000000001',
    'client-member': '0C000000-0000-0000-0000-000000000001',
};
const SYSTEM_ID = '5E000000-0000-0000-0000-000000000001';

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    Fields?: string[];
    ResultType?: string;
}

/** A seat row as written: its columns and the user it was saved as. */
interface WrittenSeat {
    SpaceID: string;
    UserID: string;
    SpaceRoleTypeID: string;
    Band: string;
    Status: string;
    SyncSource: string | null;
    SavedAs: string;
    New: boolean;
}

const seats = vi.hoisted(() => {
    /** A `MJ_BizApps_Collaboration: Space Members` row. */
    class FakeMember {
        public ID = '';
        public SpaceID = '';
        public UserID = '';
        public SpaceRoleTypeID = '';
        public Band = 'Team';
        public Status = 'Active';
        public SyncSource: string | null = null;
        public IsSaved = false;
        public LatestResult: { CompleteMessage: string } | null = null;

        public constructor(public ContextCurrentUser: { ID: string }) {}

        public NewRecord(): void {
            this.IsSaved = false;
        }

        public async Save(): Promise<boolean> {
            state.written.push({
                SpaceID: this.SpaceID,
                UserID: this.UserID,
                SpaceRoleTypeID: this.SpaceRoleTypeID,
                Band: this.Band,
                Status: this.Status,
                SyncSource: this.SyncSource,
                SavedAs: this.ContextCurrentUser.ID,
                New: !this.IsSaved,
            });
            this.IsSaved = true;
            return true;
        }
    }
    const state = {
        written: [] as Array<{
            SpaceID: string;
            UserID: string;
            SpaceRoleTypeID: string;
            Band: string;
            Status: string;
            SyncSource: string | null;
            SavedAs: string;
            New: boolean;
        }>,
        existing: [] as FakeMember[],
        reads: [] as string[],
        FakeMember,
    };
    return state;
});

function viewResult(p: ViewParams): { Success: boolean; Results: object[]; ErrorMessage?: string } {
    seats.reads.push(p.EntityName);
    switch (p.EntityName) {
        case CredentialingEntity.Subject:
            return { Success: true, Results: [{ ID: SUBJECT_ID, AccreditingOrganizationID: ACCREDITING_ORG_ID }] };
        case CredentialingEntity.OrganizationMembership:
            return {
                Success: true,
                Results: [{ UserID: STAFF_A }, { UserID: STAFF_B }, { UserID: STAFF_AND_CONTACT }, { UserID: SYSTEM_ID }, { UserID: STAFF_A.toLowerCase() }],
            };
        case CredentialingEntity.SubjectContact:
            return { Success: true, Results: [{ UserID: CONTACT }, { UserID: STAFF_AND_CONTACT.toLowerCase() }, { UserID: CONTACT }] };
        case 'MJ_BizApps_Collaboration: Space Role Types':
            return { Success: true, Results: Object.entries(ROLE_IDS).map(([Code, ID]) => ({ ID, Code })) };
        case 'MJ_BizApps_Collaboration: Space Members':
            return { Success: true, Results: seats.existing };
        default:
            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
    }
}

const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/core', () => {
    class UserInfo {
        public constructor(_provider: object | null, init: { ID: string; Email: string }) {
            Object.assign(this, init);
        }
    }
    const runView = {
        async RunView(p: ViewParams) {
            return viewResult(p);
        },
        async RunViews(params: ViewParams[]) {
            return params.map((p) => viewResult(p));
        },
    };
    return {
        BaseEntity: class {},
        BaseRemotableOperation: class {},
        EntityInfo: class {},
        UserInfo,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => {
    class SQLServerDataProvider extends fakeProviders.ProviderBase {
        public async GetEntityObject(entityName: string, user: { ID: string }): Promise<InstanceType<typeof seats.FakeMember>> {
            if (entityName !== 'MJ_BizApps_Collaboration: Space Members') {
                throw new Error(`unexpected entity object ${entityName}`);
            }
            return new seats.FakeMember(user);
        }
    }
    return { SQLServerDataProvider };
});

vi.mock('@mj-biz-apps/credentialing-entities', async () => {
    const { FakeSpaceRecordClass } = await import('./support/FakeSpaceRecord.js');
    const caller = { ID: 'CA000000-0000-0000-0000-000000000001', Email: 'staff@example.test' };
    return {
        mjBizAppsCredentialingApplicationEntity: FakeSpaceRecordClass('MJ_BizApps_Credentialing: Applications', { ID: APP_ID, SubjectID: SUBJECT_ID }, caller),
        mjBizAppsCredentialingReviewTeamEntity: FakeSpaceRecordClass(
            'MJ_BizApps_Credentialing: Review Teams',
            { ID: TEAM_ID, ApplicationID: APP_ID, SubjectID: SUBJECT_ID },
            caller,
        ),
    };
});

const { EntityInfo, UserInfo } = await import('@memberjunction/core');
const { mjBizAppsCredentialingApplicationEntity, mjBizAppsCredentialingReviewTeamEntity } = await import('@mj-biz-apps/credentialing-entities');
const { FAKE_PROVIDER } = await import('./support/FakeSpaceRecord.js');
const { InitialReaderSeats } = await import('../collaboration/InitialReaderSeats.js');
const { SpaceOwnerSeat } = await import('../collaboration/SpaceOwnerSeat.js');

const system = new UserInfo(null, { ID: SYSTEM_ID, Email: 'system@example.test' });
const ENTITY_INFO = new EntityInfo();

function seat(spaceID: string, userID: string, role: string, band: 'Team' | 'Shared'): WrittenSeat {
    return {
        SpaceID: spaceID,
        UserID: userID,
        SpaceRoleTypeID: ROLE_IDS[role],
        Band: band,
        Status: 'Active',
        SyncSource: 'credentialing',
        SavedAs: SYSTEM_ID,
        New: true,
    };
}

describe('InitialReaderSeats.Write', () => {
    beforeEach(() => {
        seats.written.length = 0;
        seats.existing.length = 0;
        seats.reads.length = 0;
    });

    it('seats an application\'s organization staff as members and its contacts in the shared band, as the system user', async () => {
        await InitialReaderSeats.Write(new mjBizAppsCredentialingApplicationEntity(ENTITY_INFO), system, FAKE_PROVIDER);

        expect(seats.written).toEqual([
            seat(APP_ID, STAFF_A, 'member', 'Team'),
            seat(APP_ID, STAFF_B, 'member', 'Team'),
            seat(APP_ID, STAFF_AND_CONTACT, 'member', 'Team'),
            seat(APP_ID, CONTACT, 'client-member', 'Shared'),
        ]);
    });

    it('seats a review team\'s organization staff only', async () => {
        await InitialReaderSeats.Write(new mjBizAppsCredentialingReviewTeamEntity(ENTITY_INFO), system, FAKE_PROVIDER);

        expect(seats.written).toEqual([
            seat(TEAM_ID, STAFF_A, 'member', 'Team'),
            seat(TEAM_ID, STAFF_B, 'member', 'Team'),
            seat(TEAM_ID, STAFF_AND_CONTACT, 'member', 'Team'),
        ]);
        expect(seats.reads).not.toContain(CredentialingEntity.SubjectContact);
    });
});

describe('SpaceOwnerSeat.Ensure', () => {
    beforeEach(() => {
        seats.written.length = 0;
        seats.existing.length = 0;
    });

    it('writes the system user\'s Active owner seat when it is missing', async () => {
        await SpaceOwnerSeat.Ensure(APP_ID, system, FAKE_PROVIDER);

        expect(seats.written).toEqual([{ ...seat(APP_ID, SYSTEM_ID, 'owner', 'Team'), SyncSource: null }]);
    });

    it('writes nothing when the Active owner seat is there', async () => {
        const present = new seats.FakeMember(system);
        Object.assign(present, { ID: 'seat-1', SpaceID: APP_ID, UserID: SYSTEM_ID, SpaceRoleTypeID: ROLE_IDS.owner, Status: 'Active', IsSaved: true });
        seats.existing.push(present);

        await SpaceOwnerSeat.Ensure(APP_ID, system, FAKE_PROVIDER);

        expect(seats.written).toEqual([]);
    });

    it('restores a removed or demoted seat to an Active owner', async () => {
        const removed = new seats.FakeMember(system);
        Object.assign(removed, { ID: 'seat-1', SpaceID: APP_ID, UserID: SYSTEM_ID, SpaceRoleTypeID: ROLE_IDS.member, Status: 'Removed', IsSaved: true });
        seats.existing.push(removed);

        await SpaceOwnerSeat.Ensure(APP_ID, system, FAKE_PROVIDER);

        expect(seats.written).toEqual([{ ...seat(APP_ID, SYSTEM_ID, 'owner', 'Team'), SyncSource: null, New: false }]);
    });
});
