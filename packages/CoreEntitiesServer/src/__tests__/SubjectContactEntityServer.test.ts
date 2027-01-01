import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const CONTACT_USER = 'C1000000-0000-0000-0000-000000000001';
const APP_DRAFT = 'A0000000-0000-0000-0000-000000000001';
const APP_CLOSED = 'A0000000-0000-0000-0000-000000000002';
const ROLE_ID = '0D000000-0000-0000-0000-000000000001';
const SYSTEM = vi.hoisted(() => ({ ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' }));
const CALLER = vi.hoisted(() => ({ ID: '51000000-0000-0000-0000-000000000001', Email: 'staff@example.test' }));

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
}

const world = vi.hoisted(() => ({
    log: [] as string[],
    views: [] as Array<{ EntityName: string; ExtraFilter: string; As: string }>,
    heldRoles: [] as string[],
    grants: [] as Array<{ UserID: string; RoleID: string; SavedAs: string }>,
    enqueued: [] as Array<{ Action: string; Params: Record<string, unknown> }>,
    baseSaveResult: true,
    baseDeleteResult: true,
    /** Whether the base delete resets the record, as MJ's BaseEntity.Delete does with NewRecord() once it commits. */
    deleteResets: false,
    refusals: [] as string[],
    /** Whether the next contact built is a saved row. */
    nextSaved: false,
}));

function viewResult(p: ViewParams, user: { ID: string }): { Success: boolean; Results: object[]; ErrorMessage?: string } {
    world.views.push({ EntityName: p.EntityName, ExtraFilter: p.ExtraFilter ?? '', As: user.ID });
    switch (p.EntityName) {
        case CredentialingEntity.Application:
            return { Success: true, Results: [{ ID: APP_DRAFT }, { ID: APP_CLOSED }] };
        case 'MJ: Roles':
            return { Success: true, Results: [{ ID: ROLE_ID }] };
        case 'MJ: User Roles':
            return { Success: true, Results: world.heldRoles.map((ID) => ({ ID })) };
        default:
            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
    }
}

const fakes = vi.hoisted(() => {
    class ProviderBase {
        public async GetEntityObject(entityName: string, user: { ID: string }): Promise<object> {
            if (entityName !== 'MJ: User Roles') {
                throw new Error(`unexpected entity object ${entityName}`);
            }
            const grant = {
                UserID: '',
                RoleID: '',
                LatestResult: null,
                NewRecord(): void {},
                async Save(): Promise<boolean> {
                    world.grants.push({ UserID: grant.UserID, RoleID: grant.RoleID, SavedAs: user.ID });
                    world.log.push('grant');
                    return true;
                },
            };
            return grant;
        }
    }
    class FakeContactBase {
        public ID = 'SC000000-0000-0000-0000-000000000001';
        public SubjectID = '';
        public UserID = '';
        public IsSaved = world.nextSaved;
        public ProviderToUse: ProviderBase = new ProviderBase();
        public EntityInfo = { Name: 'MJ_BizApps_Credentialing: Subject Contacts' };
        public ContextCurrentUser = CALLER;

        public GetFieldByName(): null {
            return null;
        }

        public async Save(): Promise<boolean> {
            world.log.push('base save');
            if (world.baseSaveResult) {
                this.IsSaved = true;
            }
            return world.baseSaveResult;
        }

        public async Delete(): Promise<boolean> {
            world.log.push('base delete');
            if (world.baseDeleteResult && world.deleteResets) {
                this.SubjectID = '';
                this.UserID = '';
            }
            return world.baseDeleteResult;
        }
    }
    return { ProviderBase, FakeContactBase };
});

vi.mock('@memberjunction/core', () => {
    const runView = {
        async RunView(p: ViewParams, user: { ID: string }) {
            return viewResult(p, user);
        },
        async RunViews(params: ViewParams[], user: { ID: string }) {
            return params.map((p) => viewResult(p, user));
        },
    };
    return {
        BaseEntity: class {},
        BaseRemotableOperation: class {},
        EntityInfo: class {},
        UserInfo: class {},
        ProviderBase: fakes.ProviderBase,
        DatabaseProviderBase: fakes.ProviderBase,
        LogError: vi.fn(),
        RunView: { FromMetadataProvider: () => runView },
    };
});
vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: fakes.ProviderBase }));
vi.mock('@mj-biz-apps/credentialing-entities', () => ({ mjBizAppsCredentialingSubjectContactEntity: fakes.FakeContactBase }));
vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));
vi.mock('../guards/ApplicantRow.js', () => ({
    APPLICANT_ROW_NOT_SAVED_REASON: 'not saved',
    ApplicantRow: {
        Save: async (_entity: object, prepare: () => Promise<string | null>, save: () => Promise<boolean>) => ((await prepare()) == null ? save() : false),
        Delete: async (_entity: object, remove: () => Promise<boolean>) => remove(),
        Kept: (_entity: object, _field: string, current: string) => current,
    },
}));
vi.mock('../guards/LockedWrite.js', () => ({
    LockedWrite: {
        ProviderOf: (entity: { ProviderToUse: object }) => entity.ProviderToUse,
        Refuse: (_entity: object, _kind: string, reason: string) => {
            world.refusals.push(reason);
        },
    },
}));
vi.mock('../hooks/HookTriggers.js', () => ({
    DurableSteps: {
        Enqueue: async (_scope: object, action: string, params: Record<string, unknown>) => {
            world.enqueued.push({ Action: action, Params: params });
            world.log.push(`enqueue ${String(params.ApplicationID)}`);
            return 'graph';
        },
    },
}));

const { EntityInfo } = await import('@memberjunction/core');
const { SubjectContactEntityServer } = await import('../SubjectContactEntityServer.js');

function newContact(saved = false): InstanceType<typeof SubjectContactEntityServer> {
    world.nextSaved = saved;
    const contact = new SubjectContactEntityServer(new EntityInfo());
    contact.SubjectID = SUBJECT_ID;
    contact.UserID = CONTACT_USER;
    return contact;
}

beforeEach(() => {
    world.log.length = 0;
    world.views.length = 0;
    world.heldRoles = [];
    world.grants.length = 0;
    world.enqueued.length = 0;
    world.baseSaveResult = true;
    world.baseDeleteResult = true;
    world.deleteResets = false;
    world.refusals.length = 0;
    world.nextSaved = false;
});

describe('SubjectContactEntityServer', () => {
    it("linking a contact grants Space Participant as the system user and enqueues a reconcile of each of the subject's applications", async () => {
        await expect(newContact().Save()).resolves.toBe(true);

        expect(world.grants).toEqual([{ UserID: CONTACT_USER, RoleID: ROLE_ID, SavedAs: SYSTEM.ID }]);
        expect(world.views.find((v) => v.EntityName === 'MJ: Roles')?.ExtraFilter).toContain("Name = 'Space Participant'");
        expect(world.views.find((v) => v.EntityName === CredentialingEntity.Application)).toEqual({
            EntityName: CredentialingEntity.Application,
            ExtraFilter: `SubjectID = '${SUBJECT_ID}'`,
            As: SYSTEM.ID,
        });
        expect(world.enqueued).toEqual([
            { Action: 'Credentialing: Reconcile Team Spaces', Params: { ApplicationID: APP_DRAFT } },
            { Action: 'Credentialing: Reconcile Team Spaces', Params: { ApplicationID: APP_CLOSED } },
        ]);
        expect(world.log[0]).toBe('base save');
    });

    it('linking a contact grants Space Participant once', async () => {
        world.heldRoles = ['UR000000-0000-0000-0000-000000000001'];
        await expect(newContact().Save()).resolves.toBe(true);
        expect(world.grants).toEqual([]);
        expect(world.enqueued).toHaveLength(2);
    });

    it('an update of a saved contact enqueues a reconcile but grants nothing', async () => {
        const contact = newContact(true);
        await expect(contact.Save()).resolves.toBe(true);
        expect(world.grants).toEqual([]);
        expect(world.views.some((v) => v.EntityName === 'MJ: Roles')).toBe(false);
        expect(world.enqueued).toHaveLength(2);
    });

    it('a refused save grants nothing and enqueues nothing', async () => {
        world.baseSaveResult = false;
        await expect(newContact().Save()).resolves.toBe(false);
        expect(world.grants).toEqual([]);
        expect(world.enqueued).toEqual([]);
    });

    it("removing a contact enqueues a reconcile of each of the subject's applications", async () => {
        const contact = newContact(true);
        await expect(contact.Delete()).resolves.toBe(true);
        expect(world.log).toEqual(['base delete', `enqueue ${APP_DRAFT}`, `enqueue ${APP_CLOSED}`]);
    });

    it('removing a contact reads the applications of the subject it belonged to, after the platform delete resets the record', async () => {
        world.deleteResets = true;
        const contact = newContact(true);
        await expect(contact.Delete()).resolves.toBe(true);
        expect(world.refusals).toEqual([]);
        expect(world.views.find((v) => v.EntityName === CredentialingEntity.Application)?.ExtraFilter).toBe(`SubjectID = '${SUBJECT_ID}'`);
        expect(world.enqueued).toHaveLength(2);
    });

    it('a refused delete enqueues nothing', async () => {
        world.baseDeleteResult = false;
        const contact = newContact(true);
        await expect(contact.Delete()).resolves.toBe(false);
        expect(world.enqueued).toEqual([]);
    });
});
