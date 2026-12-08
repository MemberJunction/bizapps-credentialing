import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CREDENTIALING_SPACE_TYPES, CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const VERSION_ID = 'B1000000-0000-0000-0000-000000000001';
const PROGRAM_ID = 'B2000000-0000-0000-0000-000000000001';
const ACCREDITING_ORG_ID = 'E0000000-0000-0000-0000-000000000001';
const DESK_TEAM_ID = 'D1000000-0000-0000-0000-000000000001';
const VISIT_TEAM_ID = 'D2000000-0000-0000-0000-000000000001';
const PANEL_ID = 'F0000000-0000-0000-0000-000000000001';
const STAFF = '51000000-0000-0000-0000-000000000001';
const CONTACT = 'C1000000-0000-0000-0000-000000000001';
const APP_ENTITY_ID = 'EE000000-0000-0000-0000-000000000001';
const TYPE_IDS: Record<string, string> = {
    [CREDENTIALING_SPACE_TYPES.Application]: '71000000-0000-0000-0000-000000000001',
    [CREDENTIALING_SPACE_TYPES.ReviewPanel]: '72000000-0000-0000-0000-000000000001',
    [CREDENTIALING_SPACE_TYPES.DeskReviewTeam]: '73000000-0000-0000-0000-000000000001',
    [CREDENTIALING_SPACE_TYPES.SiteVisitTeam]: '74000000-0000-0000-0000-000000000001',
    [CREDENTIALING_SPACE_TYPES.OralBoard]: '75000000-0000-0000-0000-000000000001',
};
const ROLE_IDS: Record<string, string> = {
    owner: '0A000000-0000-0000-0000-000000000001',
    member: '0B000000-0000-0000-0000-000000000001',
    'client-member': '0C000000-0000-0000-0000-000000000001',
};

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    Fields?: string[];
}

/** What the fake database holds and what the code under test did to it. */
const db = vi.hoisted(() => ({
    views: [] as Array<{ EntityName: string; ExtraFilter: string }>,
    saves: [] as Array<{ Entity: string; ID: string; Dirty: string[]; SavedAs: string; ThroughOperation: boolean; Values: Record<string, unknown> }>,
    rows: new Map<string, Record<string, unknown>>(),
    members: [] as Array<Record<string, unknown>>,
    spaces: [] as Array<Record<string, unknown>>,
    contacts: [] as Array<{ UserID: string | null }>,
    ensureSpaceForRecordCalls: 0,
    panelEnsures: 0,
    ownerSeatEnsures: [] as Array<{ SpaceID: string; SystemID: string }>,
    inOperation: false,
}));

const SYSTEM = vi.hoisted(() => ({ ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' }));

function viewResult(p: ViewParams): { Success: boolean; Results: object[]; ErrorMessage?: string } {
    db.views.push({ EntityName: p.EntityName, ExtraFilter: p.ExtraFilter ?? '' });
    switch (p.EntityName) {
        case CredentialingEntity.Application:
            return { Success: true, Results: [{ ID: APP_ID, Status: 'In Review', IsHistorical: false, SubmittedAt: null, SubjectID: SUBJECT_ID, ProgramVersionID: VERSION_ID }] };
        case CredentialingEntity.Subject:
            return { Success: true, Results: [{ ID: SUBJECT_ID, DisplayName: 'Acme', AccreditingOrganizationID: ACCREDITING_ORG_ID }] };
        case CredentialingEntity.ProgramVersion:
            return { Success: true, Results: [{ ID: VERSION_ID, ProgramID: PROGRAM_ID }] };
        case CredentialingEntity.Program:
            return { Success: true, Results: [{ ID: PROGRAM_ID, Name: 'Accreditation' }] };
        case CredentialingEntity.ReviewAssignment:
            return { Success: true, Results: [] };
        case CredentialingEntity.ReviewTeam:
            return {
                Success: true,
                Results: [
                    { ID: DESK_TEAM_ID, Kind: 'Desk Review', Name: 'Desk', Status: 'Active' },
                    { ID: VISIT_TEAM_ID, Kind: 'Site Visit', Name: 'Visit', Status: 'Dissolved' },
                ],
            };
        case CredentialingEntity.OrganizationMembership:
            return { Success: true, Results: [{ UserID: STAFF }] };
        case CredentialingEntity.SubjectContact:
            return { Success: true, Results: db.contacts };
        case 'MJ_BizApps_Collaboration: Space Types':
            return { Success: true, Results: Object.entries(TYPE_IDS).map(([Code, ID]) => ({ ID, Code })) };
        case 'MJ_BizApps_Collaboration: Space Role Types':
            return { Success: true, Results: Object.entries(ROLE_IDS).map(([Code, ID]) => ({ ID, Code })) };
        case 'MJ_BizApps_Collaboration: Space Anchors':
            return { Success: true, Results: [{ SpaceID: PANEL_ID, SpaceTypeID: TYPE_IDS[CREDENTIALING_SPACE_TYPES.ReviewPanel], EntityID: APP_ENTITY_ID, RecordID: `ID|${APP_ID}` }] };
        case 'MJ_BizApps_Collaboration: Spaces':
            return { Success: true, Results: db.spaces.filter((s) => (p.ExtraFilter ?? '').toLowerCase().includes(String(s.ID).toLowerCase())) };
        case 'MJ_BizApps_Collaboration: Space Members':
            return {
                Success: true,
                Results: db.members.filter(
                    (m) =>
                        (p.ExtraFilter ?? '').toLowerCase().includes(String(m.SpaceID).toLowerCase()) &&
                        (!(p.ExtraFilter ?? '').includes('UserID =') || (p.ExtraFilter ?? '').toLowerCase().includes(String(m.UserID).toLowerCase())),
                ),
            };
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

/** A loaded record or seat: typed columns over a value map, dirty while a column differs from the loaded one. */
const records = vi.hoisted(() => {
    class FakeRecord {
        public Loaded: Record<string, unknown> = {};
        public Values: Record<string, unknown> = {};
        public IsSaved = false;
        public LatestResult: { CompleteMessage: string } | null = null;

        public constructor(
            public readonly EntityName: string,
            public readonly ContextCurrentUser: { ID: string },
        ) {}

        public NewRecord(): void {
            this.IsSaved = false;
            this.Values = { ID: `NEW-${db.members.length + 1}` };
        }

        public async InnerLoad(key: { ID: string }): Promise<boolean> {
            const row = db.rows.get(key.ID.toLowerCase()) ?? db.members.find((m) => String(m.ID).toLowerCase() === key.ID.toLowerCase());
            if (row == null) {
                return false;
            }
            this.Loaded = { ...row };
            this.Values = { ...row };
            this.IsSaved = true;
            return true;
        }

        public async Save(): Promise<boolean> {
            const dirty = Object.keys(this.Values).filter((k) => this.Values[k] !== this.Loaded[k]);
            db.saves.push({
                Entity: this.EntityName,
                ID: String(this.Values.ID),
                Dirty: dirty,
                SavedAs: this.ContextCurrentUser.ID,
                ThroughOperation: db.inOperation,
                Values: { ...this.Values },
            });
            if (this.EntityName === 'MJ_BizApps_Collaboration: Space Members') {
                const existing = db.members.find((m) => m.ID === this.Values.ID);
                if (existing != null) {
                    Object.assign(existing, this.Values);
                } else {
                    db.members.push({ ...this.Values });
                }
            }
            this.Loaded = { ...this.Values };
            this.IsSaved = true;
            return true;
        }
    }
    const columns = ['ID', 'ClosedAt', 'SpaceID', 'UserID', 'SpaceRoleTypeID', 'Band', 'Status', 'SyncSource'];
    for (const column of columns) {
        Object.defineProperty(FakeRecord.prototype, column, {
            get(this: FakeRecord): unknown {
                return this.Values[column] ?? null;
            },
            set(this: FakeRecord, value: unknown) {
                this.Values[column] = value;
            },
        });
    }
    return { FakeRecord };
});

const provider = vi.hoisted(() => ({
    EntityByName: (name: string) => (name === 'MJ_BizApps_Credentialing: Applications' ? { ID: 'EE000000-0000-0000-0000-000000000001' } : null),
    GetEntityObject: async (entityName: string, user: { ID: string }) => new records.FakeRecord(entityName, user),
}));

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
        CompositeKey: { FromID: (ID: string) => ({ ID }) },
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: class extends fakeProviders.ProviderBase {} }));

vi.mock('@mj-biz-apps/collaboration-core-entities-server', () => ({
    EnsureSpaceForRecord: async () => {
        db.ensureSpaceForRecordCalls++;
        throw new Error('An application or team space is never created or anchored by the reconcile.');
    },
}));

vi.mock('../guards/AuthoringLock.js', () => ({ AuthoringLock: { ForApplication: async () => undefined } }));
vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));
vi.mock('../guards/ReviewAccess.js', () => ({ ReviewAccess: { ConflictedUserIDs: async () => new Set<string>() } }));
vi.mock('../operations/PipelineSupport.js', () => ({
    ParseDateOrNull: (v: Date | string | null | undefined) => (v == null ? null : v instanceof Date ? v : new Date(v)),
}));
vi.mock('../services/CredentialingServices.js', () => ({
    // A fresh provider per unit, as the real factory creates one (Collaboration codes are cached per provider).
    CredentialingServices: { InBackground: async <T>(work: (p: typeof provider) => Promise<T>) => work({ ...provider }) },
}));
vi.mock('../guards/OperationWrite.js', () => ({
    OperationWrite: {
        Run: async <T>(_p: object, work: (scope: { Save(entity: { Save(): Promise<boolean> }): Promise<void> }) => Promise<T>) => {
            const scope = {
                async Save(entity: { Save(): Promise<boolean> }): Promise<void> {
                    db.inOperation = true;
                    try {
                        if (!(await entity.Save())) {
                            throw new Error('refused');
                        }
                    } finally {
                        db.inOperation = false;
                    }
                },
            };
            return work(scope);
        },
    },
}));
vi.mock('../collaboration/ReviewPanelSpace.js', () => ({
    ReviewPanelSpace: {
        Ensure: async () => {
            db.panelEnsures++;
            return PANEL_ID;
        },
    },
}));

vi.mock('../collaboration/SpaceOwnerSeat.js', () => ({
    SpaceOwnerSeat: {
        Ensure: async (spaceID: string, system: { ID: string }) => {
            db.ownerSeatEnsures.push({ SpaceID: spaceID, SystemID: system.ID });
        },
    },
}));

const { DatabaseCollaborationSyncData } = await import('../collaboration/DatabaseCollaborationSyncData.js');

function spaceRow(id: string, typeCode: string, closedAt: Date | null = null): Record<string, unknown> {
    return { ID: id, ClosedAt: closedAt, SpaceTypeID: TYPE_IDS[typeCode] };
}

beforeEach(() => {
    db.views.length = 0;
    db.saves.length = 0;
    db.rows.clear();
    db.members.length = 0;
    db.contacts = [{ UserID: CONTACT }, { UserID: null }];
    db.ensureSpaceForRecordCalls = 0;
    db.panelEnsures = 0;
    db.ownerSeatEnsures.length = 0;
    db.spaces = [
        spaceRow(APP_ID, CREDENTIALING_SPACE_TYPES.Application),
        spaceRow(PANEL_ID, CREDENTIALING_SPACE_TYPES.ReviewPanel),
        spaceRow(DESK_TEAM_ID, CREDENTIALING_SPACE_TYPES.DeskReviewTeam),
        spaceRow(VISIT_TEAM_ID, CREDENTIALING_SPACE_TYPES.SiteVisitTeam),
    ];
    db.rows.set(APP_ID.toLowerCase(), { ID: APP_ID, ClosedAt: null });
    db.rows.set(VISIT_TEAM_ID.toLowerCase(), { ID: VISIT_TEAM_ID, ClosedAt: null });
    db.rows.set(PANEL_ID.toLowerCase(), { ID: PANEL_ID, ClosedAt: null });
});

describe('DatabaseCollaborationSyncData', () => {
    it('application and team spaces are read by ID, never created', async () => {
        const data = new DatabaseCollaborationSyncData();
        const state = await data.InApplicationUnit(APP_ID, async (unit) => {
            return unit.Read();
        });

        expect(db.ensureSpaceForRecordCalls).toBe(0);
        expect(db.panelEnsures).toBe(0);
        expect(state?.Spaces.application?.SpaceID).toBe(APP_ID);
        expect(state?.Spaces['review-panel']?.SpaceID).toBe(PANEL_ID);
        expect(state?.TeamSpaces[`team:${DESK_TEAM_ID}`]?.SpaceID).toBe(DESK_TEAM_ID);
        expect(state?.TeamSpaces[`team:${VISIT_TEAM_ID}`]?.SpaceID).toBe(VISIT_TEAM_ID);
        // Only the panel is found through an anchor; the application's and teams' spaces are their own rows.
        const anchorReads = db.views.filter((v) => v.EntityName === 'MJ_BizApps_Collaboration: Space Anchors');
        expect(anchorReads).toHaveLength(1);
        expect(anchorReads[0].ExtraFilter).toContain(`SpaceTypeID = '${TYPE_IDS[CREDENTIALING_SPACE_TYPES.ReviewPanel]}'`);
    });

    it('the review panel is ensured through ReviewPanelSpace', async () => {
        const panel = await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, (unit) => unit.EnsureReviewPanel());
        expect(db.panelEnsures).toBe(1);
        expect(panel).toEqual({ SpaceID: PANEL_ID, SpaceKey: 'review-panel', ClosedAt: null, OwnerSeatStatus: null });
    });

    it("the system user's owner seat is written through SpaceOwnerSeat", async () => {
        await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, (unit) => unit.EnsureSystemOwnerSeat(DESK_TEAM_ID));
        expect(db.ownerSeatEnsures).toEqual([{ SpaceID: DESK_TEAM_ID, SystemID: SYSTEM.ID }]);
        expect(db.saves.filter((s) => s.Entity === 'MJ_BizApps_Collaboration: Space Members')).toEqual([]);
    });

    it('a missing application space is read as missing, never created', async () => {
        db.spaces = db.spaces.filter((s) => s.ID !== APP_ID);
        const state = await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, (unit) => unit.Read());
        expect(state?.Spaces.application).toBeNull();
        expect(db.ensureSpaceForRecordCalls).toBe(0);
        expect(db.panelEnsures).toBe(0);
    });

    it('a team space of another type than its kind fails the read', async () => {
        db.spaces = db.spaces.map((s) => (s.ID === DESK_TEAM_ID ? spaceRow(DESK_TEAM_ID, CREDENTIALING_SPACE_TYPES.OralBoard) : s));
        await expect(new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, (unit) => unit.Read())).rejects.toThrow(/type/);
    });

    it('reads contacts with a user, and the role of each current seat', async () => {
        db.members.push(
            { ID: 'M-1', SpaceID: APP_ID, UserID: STAFF, SpaceRoleTypeID: ROLE_IDS.member, Status: 'Active', SyncSource: 'credentialing' },
            { ID: 'M-2', SpaceID: APP_ID, UserID: CONTACT, SpaceRoleTypeID: ROLE_IDS['client-member'], Status: 'Active', SyncSource: 'credentialing' },
            { ID: 'M-3', SpaceID: APP_ID, UserID: SYSTEM.ID, SpaceRoleTypeID: ROLE_IDS.owner, Status: 'Active', SyncSource: null },
        );
        const state = await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, (unit) => unit.Read());

        expect(state?.ContactUserIDs).toEqual([CONTACT]);
        const contactRead = db.views.find((v) => v.EntityName === CredentialingEntity.SubjectContact);
        expect(contactRead?.ExtraFilter).toContain('UserID IS NOT NULL');
        expect(state?.CurrentSeats).toEqual([
            { SpaceKey: 'application', UserID: STAFF, RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'application', UserID: CONTACT, RoleCode: 'client-member', Status: 'Active', SyncSource: 'credentialing' },
        ]);
        expect(state?.Spaces.application?.OwnerSeatStatus).toBe('Active');
        const typeRead = db.views.find((v) => v.EntityName === 'MJ_BizApps_Collaboration: Space Types');
        expect(typeRead?.ExtraFilter).toContain(CREDENTIALING_SPACE_TYPES.DeskReviewTeam);
        // Every seat role is read (a hand-added seat's role resolves too), once, through CollaborationCodes.
        expect(db.views.filter((v) => v.EntityName === 'MJ_BizApps_Collaboration: Space Role Types')).toHaveLength(1);
    });

    it('seats a contact client-member in the Shared band and re-roles a staff seat', async () => {
        db.members.push({ ID: 'M-1', SpaceID: APP_ID, UserID: STAFF, SpaceRoleTypeID: ROLE_IDS.member, Band: 'Team', Status: 'Active', SyncSource: 'credentialing' });
        await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, async (unit) => {
            await unit.Read();
            await unit.AddSeat(APP_ID, CONTACT, 'client-member');
            await unit.AddSeat(APP_ID, STAFF, 'client-member');
        });

        expect(db.saves.map((s) => ({ ID: s.ID, Role: s.Values.SpaceRoleTypeID, Band: s.Values.Band, SyncSource: s.Values.SyncSource, SavedAs: s.SavedAs }))).toEqual([
            { ID: 'NEW-2', Role: ROLE_IDS['client-member'], Band: 'Shared', SyncSource: 'credentialing', SavedAs: SYSTEM.ID },
            { ID: 'M-1', Role: ROLE_IDS['client-member'], Band: 'Shared', SyncSource: 'credentialing', SavedAs: SYSTEM.ID },
        ]);
    });

    it('closing an application space saves the application record, ClosedAt alone, as the system user inside an operation write', async () => {
        const closedAt = new Date('2026-12-04T10:00:00Z');
        await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, async (unit) => {
            await unit.Read();
            await unit.CloseSpace(APP_ID, closedAt);
        });

        expect(db.saves).toEqual([
            { Entity: CredentialingEntity.Application, ID: APP_ID, Dirty: ['ClosedAt'], SavedAs: SYSTEM.ID, ThroughOperation: true, Values: { ID: APP_ID, ClosedAt: closedAt } },
        ]);
        expect(db.saves.some((s) => s.Entity === 'MJ_BizApps_Collaboration: Spaces')).toBe(false);
    });

    it("closing a dissolved team's space saves the review team record", async () => {
        const closedAt = new Date('2026-12-04T10:00:00Z');
        await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, async (unit) => {
            await unit.Read();
            await unit.CloseSpace(VISIT_TEAM_ID, closedAt);
        });

        expect(db.saves).toEqual([
            { Entity: CredentialingEntity.ReviewTeam, ID: VISIT_TEAM_ID, Dirty: ['ClosedAt'], SavedAs: SYSTEM.ID, ThroughOperation: true, Values: { ID: VISIT_TEAM_ID, ClosedAt: closedAt } },
        ]);
    });

    it('closing the review panel saves its Space row', async () => {
        const closedAt = new Date('2026-12-04T10:00:00Z');
        await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, async (unit) => {
            await unit.Read();
            await unit.CloseSpace(PANEL_ID, closedAt);
        });

        expect(db.saves.map((s) => [s.Entity, s.ID, s.Dirty])).toEqual([['MJ_BizApps_Collaboration: Spaces', PANEL_ID, ['ClosedAt']]]);
    });

    it('a closed record is not saved again', async () => {
        db.rows.set(APP_ID.toLowerCase(), { ID: APP_ID, ClosedAt: new Date('2026-01-01T00:00:00Z') });
        await new DatabaseCollaborationSyncData().InApplicationUnit(APP_ID, async (unit) => {
            await unit.Read();
            await unit.CloseSpace(APP_ID, new Date());
        });
        expect(db.saves).toEqual([]);
    });

    it('the organization walk lists every application of the organization', async () => {
        await new DatabaseCollaborationSyncData().ListOrganizationApplications(ACCREDITING_ORG_ID);

        const appRead = db.views.find((v) => v.EntityName === CredentialingEntity.Application);
        expect(appRead?.ExtraFilter).toContain(`s.AccreditingOrganizationID = '${ACCREDITING_ORG_ID}'`);
        expect(appRead?.ExtraFilter).not.toMatch(/IsHistorical|Status/);
    });
});
