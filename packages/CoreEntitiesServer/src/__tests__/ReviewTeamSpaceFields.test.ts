import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialingEntity, NOT_FOUND_REASON, OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { FAKE_PROVIDER, FakeLog, FakeSpaceRecord, type FakeUser } from './support/FakeSpaceRecord.js';

const TEAM_ID = 'A1000000-0000-0000-0000-000000000001';
const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const PANEL_ID = 'C1000000-0000-0000-0000-000000000001';
const OTHER_ID = '20000000-0000-0000-0000-000000000001';
const TYPE_IDS: Record<string, string> = {
    'desk-review-team': '11000000-0000-0000-0000-000000000001',
    'site-visit-team': '12000000-0000-0000-0000-000000000001',
    'oral-board': '13000000-0000-0000-0000-000000000001',
};
const CALLER: FakeUser = { ID: 'CA000000-0000-0000-0000-000000000001', Email: 'staff@example.test' };
const SYSTEM: FakeUser = { ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' };

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    Fields?: string[];
}

const db = {
    applicationReadable: true,
};

function viewResult(p: ViewParams): { Success: boolean; Results: object[]; ErrorMessage?: string } {
    switch (p.EntityName) {
        case 'MJ_BizApps_Collaboration: Space Types': {
            const codes = Object.keys(TYPE_IDS).filter((c) => p.ExtraFilter?.includes(`'${c}'`));
            return { Success: true, Results: codes.map((code) => ({ ID: TYPE_IDS[code], Code: code })) };
        }
        case CredentialingEntity.Application:
            if (!db.applicationReadable) {
                return { Success: true, Results: [] };
            }
            return { Success: true, Results: p.Fields?.includes('IsHistorical') ? [{ IsHistorical: false }] : [{ SubjectID: SUBJECT_ID }] };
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

vi.mock('@memberjunction/global', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/global')>();
    return { ...actual, RegisterClass: () => () => {} };
});

vi.mock('@memberjunction/core', () => {
    class BaseEntityResult {
        Errors: Array<{ Message: string }> = [];
        EndedAt: Date | null = null;
        constructor(public Success: boolean, public Message: string, public Type: string) {}
        get CompleteMessage(): string {
            return this.Message;
        }
    }
    class RemoteOperationError extends Error {
        constructor(public ResultCode: string, message: string) {
            super(message);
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
        BaseEntityResult,
        RemoteOperationError,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => work(),
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => {
    class SQLServerDataProvider extends fakeProviders.ProviderBase {}
    return { SQLServerDataProvider };
});

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => SYSTEM } },
}));

vi.mock('@mj-biz-apps/credentialing-entities', async () => {
    const { FakeSpaceRecordClass } = await import('./support/FakeSpaceRecord.js');
    return {
        mjBizAppsCredentialingReviewTeamEntity: FakeSpaceRecordClass(
            'MJ_BizApps_Credentialing: Review Teams',
            {
                ID: TEAM_ID,
                ApplicationID: APP_ID,
                SubjectID: null,
                Kind: 'Site Visit',
                Status: 'Active',
                Name: 'North visit',
                SpaceTypeID: null,
                OwnerID: null,
                ParentID: null,
                InheritsMembership: true,
                OrganizationID: null,
                ClosedAt: null,
            },
            CALLER,
        ),
    };
});

vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));
vi.mock('../collaboration/DatabaseCollaborationSyncData.js', () => ({ DatabaseCollaborationSyncData: class {} }));
vi.mock('../collaboration/ReviewPanelSpace.js', () => ({
    ReviewPanelSpace: {
        Ensure: vi.fn(async (applicationID: string, system: FakeUser) => {
            FakeLog.Steps.push(`panel of ${applicationID} as ${system.ID}`);
            return PANEL_ID;
        }),
    },
}));
const seatRemoval = vi.hoisted(() => ({ fail: null as Error | null }));
vi.mock('../collaboration/SpaceSeatRemoval.js', async () => {
    const { SpaceRecordDelete } = await import('../collaboration/SpaceRecordDelete.js');
    return {
        SpaceSeatRemoval: {
            RemoveAll: vi.fn(async (spaceID: string, system: FakeUser) => {
                FakeLog.Steps.push(`remove seats ${spaceID} as ${system.ID}${SpaceRecordDelete.IsDeleting(spaceID) ? ' in record delete' : ''}`);
                if (seatRemoval.fail != null) {
                    throw seatRemoval.fail;
                }
            }),
        },
    };
});
vi.mock('../collaboration/SpaceOwnerSeat.js', () => ({
    SpaceOwnerSeat: {
        Ensure: vi.fn(async (spaceID: string, system: FakeUser) => { FakeLog.Steps.push(`owner seat ${spaceID} as ${system.ID}`); }),
    },
}));
vi.mock('../collaboration/InitialReaderSeats.js', () => ({
    InitialReaderSeats: {
        Write: vi.fn(async (record: { ID: string }, system: FakeUser) => { FakeLog.Steps.push(`reader seats ${record.ID} as ${system.ID}`); }),
    },
}));

const { EntityInfo } = await import('@memberjunction/core');
const { OperationWrite } = await import('../guards/OperationWrite.js');
const { ReviewTeamEntityServer } = await import('../ReviewTeamEntityServer.js');
const { ReviewPanelSpace } = await import('../collaboration/ReviewPanelSpace.js');
const { InitialReaderSeats } = await import('../collaboration/InitialReaderSeats.js');
const { SpaceOwnerSeat } = await import('../collaboration/SpaceOwnerSeat.js');

const ENTITY_INFO = new EntityInfo();
type Team = InstanceType<typeof ReviewTeamEntityServer>;

function fake(entity: object): FakeSpaceRecord {
    if (!(entity instanceof FakeSpaceRecord)) {
        throw new Error('Expected an entity built over the fake record classes of this test.');
    }
    return entity;
}

function newTeam(kind: Team['Kind'] = 'Site Visit'): Team {
    const team = new ReviewTeamEntityServer(ENTITY_INFO);
    team.Kind = kind;
    return team;
}

function savedTeam(name = 'North visit'): Team {
    const team = newTeam('Site Visit');
    team.SubjectID = SUBJECT_ID;
    team.Name = name;
    team.SpaceTypeID = TYPE_IDS['site-visit-team'];
    team.OwnerID = SYSTEM.ID;
    team.ParentID = PANEL_ID;
    team.InheritsMembership = false;
    fake(team).MarkLoaded();
    return team;
}

async function saveInOperation(team: Team): Promise<void> {
    await OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Save(team));
}

describe('ReviewTeamEntityServer space columns', () => {
    beforeEach(() => {
        FakeLog.Steps = [];
        seatRemoval.fail = null;
        db.applicationReadable = true;
        vi.mocked(ReviewPanelSpace.Ensure).mockClear();
        vi.mocked(InitialReaderSeats.Write).mockClear();
        vi.mocked(SpaceOwnerSeat.Ensure).mockClear();
    });

    it('review team gets the type for its kind and parents under the panel', async () => {
        for (const kind of ['Desk Review', 'Site Visit', 'Oral Board'] as const) {
            const team = newTeam(kind);

            await saveInOperation(team);

            const code = kind === 'Desk Review' ? 'desk-review-team' : kind === 'Site Visit' ? 'site-visit-team' : 'oral-board';
            const [write] = fake(team).Writes;
            expect(write.Values).toMatchObject({
                SpaceTypeID: TYPE_IDS[code],
                ParentID: PANEL_ID,
                OwnerID: SYSTEM.ID,
                InheritsMembership: false,
                Name: 'North visit',
                SubjectID: SUBJECT_ID,
            });
            expect(write.ParentUserID).toBe(SYSTEM.ID);
            expect(write.ChildUserID).toBe(CALLER.ID);
            expect(fake(team).ISAParent.ContextCurrentUser).toBe(CALLER);
        }
        expect(ReviewPanelSpace.Ensure).toHaveBeenCalledWith(APP_ID, SYSTEM, FAKE_PROVIDER);
    });

    it('a new review team\'s staff seats are written in its creating transaction', async () => {
        const team = newTeam('Oral Board');

        await OperationWrite.Run(FAKE_PROVIDER, async (scope) => {
            await scope.Save(team);
            FakeLog.Steps.push('operation continues');
        });

        expect(FakeLog.Steps).toEqual([
            `panel of ${APP_ID} as ${SYSTEM.ID}`,
            'platform save',
            `owner seat ${TEAM_ID} as ${SYSTEM.ID}`,
            `reader seats ${TEAM_ID} as ${SYSTEM.ID}`,
            'operation continues',
        ]);
        expect(InitialReaderSeats.Write).toHaveBeenCalledWith(team, SYSTEM, FAKE_PROVIDER);
    });

    it('a new team with no name is named for its kind', async () => {
        const team = newTeam('Oral Board');
        team.Name = '  ';

        await saveInOperation(team);

        expect(fake(team).Writes[0].Values.Name).toBe('Oral Board');
    });

    it('kind change is ignored and the space type stays', async () => {
        const team = savedTeam();
        team.Kind = 'Oral Board';
        team.Status = 'Dissolved';

        await saveInOperation(team);

        const [write] = fake(team).Writes;
        expect(write.Dirty).toEqual(['Status']);
        expect(write.Values.Kind).toBe('Site Visit');
        expect(write.Values.SpaceTypeID).toBe(TYPE_IDS['site-visit-team']);
        expect(ReviewPanelSpace.Ensure).not.toHaveBeenCalled();
    });

    it('an update of a saved record sets no space column but an empty name', async () => {
        const team = savedTeam('');
        team.SpaceTypeID = OTHER_ID;
        team.OwnerID = OTHER_ID;
        team.ParentID = null;
        team.InheritsMembership = true;

        await saveInOperation(team);

        const [write] = fake(team).Writes;
        expect(write.Dirty).toEqual(['Name']);
        expect(write.Values.Name).toBe('Site Visit');
        expect(write.ParentUserID).toBe(SYSTEM.ID);
        expect(ReviewPanelSpace.Ensure).not.toHaveBeenCalled();
        expect(SpaceOwnerSeat.Ensure).not.toHaveBeenCalled();
        expect(InitialReaderSeats.Write).not.toHaveBeenCalled();
    });

    it('a save that closes a team space changes no other space column', async () => {
        const team = savedTeam('');
        team.ClosedAt = new Date('2026-12-04T10:00:00Z');

        await saveInOperation(team);

        expect(fake(team).Writes[0].Dirty).toEqual(['ClosedAt']);
    });

    it('panel is not created when the team save is refused', async () => {
        const direct = newTeam();
        expect(await direct.Save()).toBe(false);
        expect(direct.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);

        db.applicationReadable = false;
        const unreadable = newTeam();
        await expect(saveInOperation(unreadable)).rejects.toThrow(NOT_FOUND_REASON);

        expect(ReviewPanelSpace.Ensure).not.toHaveBeenCalled();
        expect(fake(direct).Writes).toHaveLength(0);
        expect(fake(unreadable).Writes).toHaveLength(0);
    });

    it('a failed panel ensure refuses the team save without writing it', async () => {
        vi.mocked(ReviewPanelSpace.Ensure).mockRejectedValueOnce(new Error('panel refused'));
        const team = newTeam();

        await expect(saveInOperation(team)).rejects.toThrow();
        expect(fake(team).Writes).toHaveLength(0);
    });

    it('a delete runs its space leg as the system user, inside the mark of its own record delete', async () => {
        const team = savedTeam();

        await OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Delete(team));

        expect(fake(team).Writes).toEqual([
            expect.objectContaining({ Kind: 'delete', ParentUserID: SYSTEM.ID, ChildUserID: CALLER.ID, InRecordDelete: true }),
        ]);
    });

    it('a delete removes its space\'s seats as the system user, inside the mark, before the record and its space go', async () => {
        const saved = savedTeam();

        await OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Delete(saved));

        expect(FakeLog.Steps).toEqual([`remove seats ${TEAM_ID} as ${SYSTEM.ID} in record delete`, 'platform delete']);
    });

    it('a failed seat removal refuses the delete and deletes nothing', async () => {
        seatRemoval.fail = new Error('seat delete refused');
        const saved = savedTeam();

        await expect(OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Delete(saved))).rejects.toThrow('seat delete refused');
        expect(fake(saved).Writes).toHaveLength(0);
    });
});

describe('ReviewTeamEntityServer values', () => {
    it('gives its own status, before and after a change, never its space\'s', () => {
        const team = savedTeam();
        team.Status = 'Dissolved';

        expect(team.GetAll(true).Status).toBe('Active');
        expect(team.GetAll().Status).toBe('Dissolved');
        expect(team.GetAll(false, true).Status).toBe('Dissolved');
    });

    it('gives no status when only changed fields are asked for and it is unchanged, or when it was not loaded', () => {
        const team = savedTeam();
        expect(team.GetAll(false, true)).not.toHaveProperty('Status');

        const status = fake(team).GetFieldByName('Status');
        expect(status).not.toBeNull();
        if (status != null) {
            status.NotLoaded = true;
        }
        expect(team.GetAll()).not.toHaveProperty('Status');
        expect(team.GetAll(true)).not.toHaveProperty('Status');
        expect(team.GetAll()).toHaveProperty('Name');
    });
});
