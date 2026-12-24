import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialingEntity, OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { FAKE_PROVIDER, FakeLog, FakeSpaceRecord, type FakeUser } from './support/FakeSpaceRecord.js';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const VERSION_ID = 'C0000000-0000-0000-0000-000000000001';
const PROGRAM_ID = 'D0000000-0000-0000-0000-000000000001';
const ACCREDITING_ORG_ID = 'E0000000-0000-0000-0000-000000000001';
const COMMON_ORG_ID = 'F0000000-0000-0000-0000-000000000001';
const APP_TYPE_ID = '10000000-0000-0000-0000-000000000001';
const OTHER_USER_ID = '20000000-0000-0000-0000-000000000001';
const CALLER: FakeUser = { ID: 'CA000000-0000-0000-0000-000000000001', Email: 'applicant@example.test' };
const SYSTEM: FakeUser = { ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' };
const SPACE_NAME = 'Northfield College — Institutional Accreditation';

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    Fields?: string[];
}

const db = {
    subjectReadable: true,
    readers: [] as string[],
};

function viewResult(p: ViewParams): { Success: boolean; Results: object[]; ErrorMessage?: string } {
    db.readers.push(p.EntityName);
    switch (p.EntityName) {
        case 'MJ_BizApps_Collaboration: Space Types':
            return { Success: true, Results: p.ExtraFilter?.includes(`'credential-application'`) ? [{ ID: APP_TYPE_ID, Code: 'credential-application' }] : [] };
        case CredentialingEntity.Subject:
            return { Success: true, Results: db.subjectReadable ? [{ ID: SUBJECT_ID, DisplayName: 'Northfield College', AccreditingOrganizationID: ACCREDITING_ORG_ID }] : [] };
        case CredentialingEntity.ProgramVersion:
            return { Success: true, Results: [{ ID: VERSION_ID, ProgramID: PROGRAM_ID }] };
        case CredentialingEntity.Program:
            return { Success: true, Results: [{ ID: PROGRAM_ID, Name: 'Institutional Accreditation' }] };
        case CredentialingEntity.AccreditingOrganization:
            return { Success: true, Results: [{ ID: ACCREDITING_ORG_ID, OrganizationID: COMMON_ORG_ID }] };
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
    class ValidationResult {
        Success = true;
        Errors: Array<{ Message: string }> = [];
    }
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
        ValidationResult,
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
        mjBizAppsCredentialingApplicationEntity: FakeSpaceRecordClass(
            'MJ_BizApps_Credentialing: Applications',
            {
                ID: APP_ID,
                SubjectID: SUBJECT_ID,
                ProgramVersionID: VERSION_ID,
                Status: 'Draft',
                IsHistorical: false,
                Kind: 'Initial',
                Name: '',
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
vi.mock('../stages/StagePlanLoader.js', () => ({ StagePlanLoader: { ForApplication: vi.fn() } }));
vi.mock('../collaboration/DatabaseCollaborationSyncData.js', () => ({ DatabaseCollaborationSyncData: class {} }));
vi.mock('../collaboration/ReviewPanelSpace.js', () => ({
    ReviewPanelSpace: { Ensure: vi.fn(async () => { throw new Error('An application never ensures a panel.'); }) },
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
const readerSeats = vi.hoisted(() => ({ fail: null as Error | null }));
vi.mock('../collaboration/InitialReaderSeats.js', () => ({
    InitialReaderSeats: {
        Write: vi.fn(async (record: { ID: string }, system: FakeUser) => {
            FakeLog.Steps.push(`reader seats ${record.ID} as ${system.ID}`);
            if (readerSeats.fail != null) {
                throw readerSeats.fail;
            }
        }),
    },
}));

const { EntityInfo } = await import('@memberjunction/core');
const { OperationWrite } = await import('../guards/OperationWrite.js');
const { ApplicationEntityServer } = await import('../ApplicationEntityServer.js');
const { InitialReaderSeats } = await import('../collaboration/InitialReaderSeats.js');
const { SpaceOwnerSeat } = await import('../collaboration/SpaceOwnerSeat.js');

const ENTITY_INFO = new EntityInfo();

function fake(entity: object): FakeSpaceRecord {
    if (!(entity instanceof FakeSpaceRecord)) {
        throw new Error('Expected an entity built over the fake record classes of this test.');
    }
    return entity;
}

function newApplication(): InstanceType<typeof ApplicationEntityServer> {
    return new ApplicationEntityServer(ENTITY_INFO);
}

/** A saved application, loaded with its space columns as a create left them. */
function savedApplication(name = SPACE_NAME): InstanceType<typeof ApplicationEntityServer> {
    const app = newApplication();
    app.Name = name;
    app.SpaceTypeID = APP_TYPE_ID;
    app.OwnerID = SYSTEM.ID;
    app.InheritsMembership = false;
    app.OrganizationID = COMMON_ORG_ID;
    fake(app).MarkLoaded();
    return app;
}

async function saveInOperation(app: InstanceType<typeof ApplicationEntityServer>): Promise<void> {
    await OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Save(app));
}

describe('ApplicationEntityServer space columns', () => {
    beforeEach(() => {
        FakeLog.Steps = [];
        seatRemoval.fail = null;
        db.subjectReadable = true;
        db.readers = [];
        readerSeats.fail = null;
        vi.mocked(InitialReaderSeats.Write).mockClear();
        vi.mocked(SpaceOwnerSeat.Ensure).mockClear();
    });

    it('new application fills type, system owner, no inherited membership, subject-and-program name, and the accrediting organization\'s Common organization', async () => {
        const app = newApplication();

        await saveInOperation(app);

        const [write] = fake(app).Writes;
        expect(write.Values).toMatchObject({
            SpaceTypeID: APP_TYPE_ID,
            OwnerID: SYSTEM.ID,
            InheritsMembership: false,
            Name: SPACE_NAME,
            OrganizationID: COMMON_ORG_ID,
            ParentID: null,
            ClosedAt: null,
        });
        expect(write.ParentUserID).toBe(SYSTEM.ID);
        expect(write.ChildUserID).toBe(CALLER.ID);
        expect(app.ContextCurrentUser).toBe(CALLER);
        expect(fake(app).ISAParent.ContextCurrentUser).toBe(CALLER);
    });

    it('new application gets the system owner seat after its first save', async () => {
        const app = newApplication();

        await saveInOperation(app);

        expect(FakeLog.Steps.slice(0, 2)).toEqual(['platform save', `owner seat ${APP_ID} as ${SYSTEM.ID}`]);
        expect(SpaceOwnerSeat.Ensure).toHaveBeenCalledWith(APP_ID, SYSTEM, FAKE_PROVIDER);
    });

    it('a new application\'s staff and contact seats are written in its creating transaction', async () => {
        const app = newApplication();

        await OperationWrite.Run(FAKE_PROVIDER, async (scope) => {
            await scope.Save(app);
            FakeLog.Steps.push('operation continues');
        });

        expect(FakeLog.Steps).toEqual([
            'platform save',
            `owner seat ${APP_ID} as ${SYSTEM.ID}`,
            `reader seats ${APP_ID} as ${SYSTEM.ID}`,
            'operation continues',
        ]);
        expect(InitialReaderSeats.Write).toHaveBeenCalledWith(app, SYSTEM, FAKE_PROVIDER);
    });

    it('a failed reader-seat write refuses the creating save, so its transaction rolls back', async () => {
        readerSeats.fail = new Error('seat refused');
        const app = newApplication();

        await expect(saveInOperation(app)).rejects.toThrow(/seat refused/);
    });

    it('saving does not overwrite a name already set', async () => {
        const created = newApplication();
        created.Name = 'Northfield — renewal';
        await saveInOperation(created);
        expect(fake(created).Writes[0].Values.Name).toBe('Northfield — renewal');

        const saved = savedApplication('Kept name');
        saved.Status = 'Submitted';
        await saveInOperation(saved);
        expect(fake(saved).Writes[0].Dirty).toEqual(['Status']);
        expect(fake(saved).Writes[0].Values.Name).toBe('Kept name');
    });

    it('an update of a saved record sets no space column but an empty name', async () => {
        const saved = savedApplication('');
        saved.Status = 'Submitted';
        saved.OwnerID = OTHER_USER_ID;
        saved.SpaceTypeID = OTHER_USER_ID;
        saved.ParentID = OTHER_USER_ID;
        saved.OrganizationID = null;
        saved.InheritsMembership = true;

        await saveInOperation(saved);

        const [write] = fake(saved).Writes;
        expect(write.Dirty).toEqual(['Status', 'Name']);
        expect(write.Values.Name).toBe(SPACE_NAME);
        expect(write.ParentUserID).toBe(SYSTEM.ID);
        expect(SpaceOwnerSeat.Ensure).not.toHaveBeenCalled();
        expect(InitialReaderSeats.Write).not.toHaveBeenCalled();
        expect(db.readers).not.toContain('MJ_BizApps_Collaboration: Space Types');
    });

    it('a save that closes the space changes no other space column', async () => {
        const saved = savedApplication('');
        const closedAt = new Date('2026-12-04T10:00:00Z');
        saved.ClosedAt = closedAt;

        await saveInOperation(saved);

        expect(fake(saved).Writes[0].Dirty).toEqual(['ClosedAt']);
        expect(fake(saved).Writes[0].ParentUserID).toBe(SYSTEM.ID);
    });

    it('an imported historical application takes a save that only closes its space', async () => {
        const historical = savedApplication();
        historical.IsHistorical = true;
        fake(historical).MarkLoaded();
        historical.ClosedAt = new Date('2020-06-30T00:00:00Z');

        await saveInOperation(historical);

        expect(fake(historical).Writes).toHaveLength(1);
        expect(fake(historical).Writes[0].Dirty).toEqual(['ClosedAt']);
    });

    it('an imported historical application still refuses any other change', async () => {
        const historical = savedApplication();
        historical.IsHistorical = true;
        historical.ClosedAt = new Date('2020-06-30T00:00:00Z');
        fake(historical).MarkLoaded();
        historical.Status = 'Submitted';

        await expect(saveInOperation(historical)).rejects.toThrow();
        expect(fake(historical).Writes).toHaveLength(0);
    });

    it('a save outside an operation is refused before any space column is read', async () => {
        const app = newApplication();

        expect(await app.Save()).toBe(false);
        expect(app.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
        expect(db.readers).toEqual([]);
        expect(fake(app).Writes).toHaveLength(0);
    });

    it('an unreadable subject refuses the create without writing', async () => {
        db.subjectReadable = false;
        const app = newApplication();

        await expect(saveInOperation(app)).rejects.toThrow();
        expect(fake(app).Writes).toHaveLength(0);
        expect(SpaceOwnerSeat.Ensure).not.toHaveBeenCalled();
    });

    it('a delete runs its space leg as the system user, inside the mark of its own record delete', async () => {
        const saved = savedApplication();

        await OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Delete(saved));

        expect(fake(saved).Writes).toEqual([
            expect.objectContaining({ Kind: 'delete', ParentUserID: SYSTEM.ID, ChildUserID: CALLER.ID, InRecordDelete: true }),
        ]);
        expect(fake(saved).ISAParent.ContextCurrentUser).toBe(CALLER);
    });

    it('a delete removes its space\'s seats as the system user, inside the mark, before the record and its space go', async () => {
        const saved = savedApplication();

        await OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Delete(saved));

        expect(FakeLog.Steps).toEqual([`remove seats ${APP_ID} as ${SYSTEM.ID} in record delete`, 'platform delete']);
    });

    it('a failed seat removal refuses the delete and deletes nothing', async () => {
        seatRemoval.fail = new Error('seat delete refused');
        const saved = savedApplication();

        await expect(OperationWrite.Run(FAKE_PROVIDER, (scope) => scope.Delete(saved))).rejects.toThrow('seat delete refused');
        expect(fake(saved).Writes).toHaveLength(0);
    });
});

describe('ApplicationEntityServer values', () => {
    it('gives its own status, before and after a change, never its space\'s', () => {
        const app = savedApplication();
        app.Status = 'Submitted';

        expect(app.GetAll(true).Status).toBe('Draft');
        expect(app.GetAll().Status).toBe('Submitted');
        expect(app.GetAll(false, true).Status).toBe('Submitted');
    });

    it('gives no status when only changed fields are asked for and it is unchanged, or when it was not loaded', () => {
        const app = savedApplication();
        expect(app.GetAll(false, true)).not.toHaveProperty('Status');

        const status = fake(app).GetFieldByName('Status');
        expect(status).not.toBeNull();
        if (status != null) {
            status.NotLoaded = true;
        }
        expect(app.GetAll()).not.toHaveProperty('Status');
        expect(app.GetAll(true)).not.toHaveProperty('Status');
        expect(app.GetAll()).toHaveProperty('Name');
    });
});
