import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, UserInfo, type RunViewParams } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { UserCache } from '@memberjunction/generic-database-provider';
import { MJGlobal } from '@memberjunction/global';
import {
    BaseSpaceTypeServerDriver,
    type AnchorContext,
    type ChatChangeContext,
    type DriverBaseContext,
    type ItemChangeContext,
    type MemberChangeContext,
    type MessageValidationContext,
    type SpaceChangeContext,
} from '@mj-biz-apps/collaboration-core-entities-server';
import {
    mjBizAppsCollaborationSpaceEntity,
    mjBizAppsCollaborationSpaceItemEntity,
    mjBizAppsCollaborationSpaceMemberEntity,
    mjBizAppsCollaborationSpaceTypeEntity,
} from '@mj-biz-apps/collaboration-entities';
import { CREDENTIALING_SPACE_TYPES, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { CredentialingSpaceServerDriver } from '../collaboration/CredentialingSpaceServerDriver.js';
import { SpaceRecordDelete } from '../collaboration/SpaceRecordDelete.js';
import { MakeEntity, ViewRows } from './support/TestDoubles.js';

const SYSTEM_USER_ID = 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
const OWNER_USER_ID = '11111111-1111-1111-1111-111111111111';
const APPLICANT_USER_ID = '22222222-2222-2222-2222-222222222222';
const REVIEWER_USER_ID = '33333333-3333-3333-3333-333333333333';
const STAFF_CONTACT_USER_ID = '44444444-4444-4444-4444-444444444444';

/** Under IsA the application's ID is its space's ID. */
const APP_ID = 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
const SUBJECT_ID = 'BBBBBBBB-BBBB-BBBB-BBBB-BBBBBBBBBBBB';
const ORG_ID = 'CCCCCCCC-CCCC-CCCC-CCCC-CCCCCCCCCCCC';
const PANEL_SPACE_ID = 'DDDDDDDD-DDDD-DDDD-DDDD-DDDDDDDDDDDD';
/** Under IsA the review team's ID is its space's ID. */
const TEAM_ID = 'EEEEEEEE-EEEE-EEEE-EEEE-EEEEEEEEEEEE';

const APP_TYPE_ID = 'B45CDE4C-1383-495C-8E90-0FDC78FE8884';
const PANEL_TYPE_ID = '48EF8508-877D-4776-BFBB-5A79FF069F32';
const DESK_REVIEW_TYPE_ID = '6B1E3D52-3C1F-4C8A-9E43-2C1D7F0B9A11';
const SITE_VISIT_TYPE_ID = '801431AF-709C-421C-9FE5-44290A1EEC60';
const ORAL_BOARD_TYPE_ID = '27307E74-B374-429B-A8A0-0CF759BCD25B';

const MEMBER_ROLE_ID = '70000000-0000-0000-0000-000000000001';
const CLIENT_MEMBER_ROLE_ID = '70000000-0000-0000-0000-000000000002';
const OWNER_ROLE_ID = '70000000-0000-0000-0000-000000000003';

const APP_ENTITY_ID = '90000000-0000-0000-0000-000000000001';
const EVIDENCE_ENTITY_ID = '90000000-0000-0000-0000-000000000002';
const TASK_ENTITY_ID = '90000000-0000-0000-0000-000000000003';

const CLOSED_REASON = 'This application is closed; its space is kept as it was.';
const CONTACT_REASON = "The applicant's contacts sit only in the application space's shared band.";

const systemUser = new UserInfo(null, { ID: SYSTEM_USER_ID, Email: 'not.set@nowhere.com', Name: 'System', UserRoles: [] });
const ownerUser = new UserInfo(null, { ID: OWNER_USER_ID, Email: 'owner@example.test', Name: 'Owner', UserRoles: [] });

/** The configuration a driver is handed; these checks read none of it, so it is the defaults with no grants. */
const CONFIGURATION: SpaceChangeContext['configuration'] = {
    Settings: {
        StorageAccountID: null,
        Chats: { WhoCanStart: 'Anyone', AgentReplyMode: 'MentionOrOneToOne', HistoryOnAdd: 'None' },
        Agents: { ListMode: 'Extend' },
        Extensions: {},
    },
    Audience: 'StaffAndParticipants',
    Grants: { Agent: [], Action: [], Query: [], View: [], Dashboard: [], Component: [], KnowledgeSource: [] },
    DefaultAgentGrantID: null,
    DataReach: [],
    Chain: [],
    ReplacedKinds: [],
};
const RULES: SpaceChangeContext['effectiveRules'] = {
    Chats: CONFIGURATION.Settings.Chats,
    Agents: CONFIGURATION.Settings.Agents,
    Extensions: {},
};

interface FakeDb {
    spaces: { ID: string; ParentID: string | null }[];
    roleTypes: { ID: string; Code: string }[];
    applications: { ID: string; SubjectID: string }[];
    subjects: { ID: string; AccreditingOrganizationID: string }[];
    subjectContacts: { ID: string; SubjectID: string; UserID: string }[];
    memberships: { UserID: string; AccreditingOrganizationID: string }[];
}

function makeProvider(db: FakeDb, includeReviewTeams = true): { provider: EntitiesOnlyProvider; reads: string[] } {
    const entities = [
        new EntityInfo({ ID: APP_ENTITY_ID, Name: CredentialingEntity.Application }),
        new EntityInfo({ ID: EVIDENCE_ENTITY_ID, Name: CredentialingEntity.EvidenceDocument }),
        new EntityInfo({ ID: TASK_ENTITY_ID, Name: 'MJ_BizApps_Tasks: Tasks' }),
    ];
    if (includeReviewTeams) {
        entities.push(new EntityInfo({ ID: '90000000-0000-0000-0000-000000000004', Name: CredentialingEntity.ReviewTeam }));
    }
    const provider = new EntitiesOnlyProvider(entities);
    const reads: string[] = [];
    vi.spyOn(provider, 'RunView').mockImplementation(async (params: RunViewParams) => {
        reads.push(params.EntityName ?? '');
        return ViewRows(rowsFor(db, params));
    });
    return { provider, reads };
}

/** The fake database's rows a read of `params` returns, filtered as the driver's ExtraFilter names them. */
function rowsFor(db: FakeDb, params: RunViewParams): object[] {
    const filter = (typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '').toLowerCase();
    const has = (id: string): boolean => filter.includes(id.toLowerCase());
    switch (params.EntityName) {
        case 'MJ_BizApps_Collaboration: Spaces':
            return db.spaces.filter((s) => has(s.ID));
        case 'MJ_BizApps_Collaboration: Space Role Types':
            // Read whole, once per provider (CollaborationCodes).
            return filter === '' ? db.roleTypes : db.roleTypes.filter((r) => has(r.ID));
        case CredentialingEntity.Application:
            return db.applications.filter((a) => has(a.ID));
        case CredentialingEntity.Subject:
            return db.subjects.filter((s) => has(s.ID));
        case CredentialingEntity.SubjectContact:
            return db.subjectContacts.filter((c) => has(c.SubjectID) && has(c.UserID));
        case CredentialingEntity.OrganizationMembership:
            return db.memberships.filter((m) => has(m.UserID) && has(m.AccreditingOrganizationID));
        default:
            return [];
    }
}

function makeSpaceType(id: string, code: string): mjBizAppsCollaborationSpaceTypeEntity {
    return MakeEntity(mjBizAppsCollaborationSpaceTypeEntity, 'MJ_BizApps_Collaboration: Space Types', { ID: id, Code: code, Name: code });
}

function makeSpace(id: string, spaceTypeId: string, parentId: string | null = null, closedAt: Date | null = null): mjBizAppsCollaborationSpaceEntity {
    return MakeEntity(mjBizAppsCollaborationSpaceEntity, 'MJ_BizApps_Collaboration: Spaces', {
        ID: id,
        SpaceTypeID: spaceTypeId,
        ParentID: parentId,
        ClosedAt: closedAt,
    });
}

function makeMember(userId: string, spaceId: string, roleId: string = MEMBER_ROLE_ID): mjBizAppsCollaborationSpaceMemberEntity {
    return MakeEntity(mjBizAppsCollaborationSpaceMemberEntity, 'MJ_BizApps_Collaboration: Space Members', {
        UserID: userId,
        SpaceID: spaceId,
        SpaceRoleTypeID: roleId,
    });
}

function makeItem(entityId: string, recordId: string): mjBizAppsCollaborationSpaceItemEntity {
    return MakeEntity(mjBizAppsCollaborationSpaceItemEntity, 'MJ_BizApps_Collaboration: Space Items', { EntityID: entityId, RecordID: recordId });
}

/** The parts every hook context shares, for one space. */
function baseContext(
    provider: EntitiesOnlyProvider,
    space: mjBizAppsCollaborationSpaceEntity,
    spaceType: mjBizAppsCollaborationSpaceTypeEntity,
    actingUser: UserInfo = systemUser,
): DriverBaseContext {
    return { actingUser, provider, space, spaceType, configuration: CONFIGURATION, effectiveRules: RULES };
}

describe('CredentialingSpaceServerDriver', () => {
    let driver: CredentialingSpaceServerDriver;
    let db: FakeDb;

    const appType = (): mjBizAppsCollaborationSpaceTypeEntity => makeSpaceType(APP_TYPE_ID, CREDENTIALING_SPACE_TYPES.Application);
    const panelType = (): mjBizAppsCollaborationSpaceTypeEntity => makeSpaceType(PANEL_TYPE_ID, CREDENTIALING_SPACE_TYPES.ReviewPanel);
    const deskReviewType = (): mjBizAppsCollaborationSpaceTypeEntity =>
        makeSpaceType(DESK_REVIEW_TYPE_ID, CREDENTIALING_SPACE_TYPES.DeskReviewTeam);

    beforeEach(() => {
        vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(systemUser);
        driver = new CredentialingSpaceServerDriver();
        db = {
            spaces: [
                { ID: APP_ID, ParentID: null },
                { ID: PANEL_SPACE_ID, ParentID: APP_ID },
                { ID: TEAM_ID, ParentID: PANEL_SPACE_ID },
            ],
            roleTypes: [
                { ID: MEMBER_ROLE_ID, Code: 'member' },
                { ID: CLIENT_MEMBER_ROLE_ID, Code: 'client-member' },
                { ID: OWNER_ROLE_ID, Code: 'owner' },
            ],
            applications: [{ ID: APP_ID, SubjectID: SUBJECT_ID }],
            subjects: [{ ID: SUBJECT_ID, AccreditingOrganizationID: ORG_ID }],
            subjectContacts: [
                { ID: 'CONTACT-1', SubjectID: SUBJECT_ID, UserID: APPLICANT_USER_ID },
                { ID: 'CONTACT-2', SubjectID: SUBJECT_ID, UserID: STAFF_CONTACT_USER_ID },
            ],
            memberships: [{ UserID: STAFF_CONTACT_USER_ID, AccreditingOrganizationID: ORG_ID }],
        };
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('registers under BaseSpaceTypeServerDriver with key CredentialingSpaceServerDriver', () => {
        const created = MJGlobal.Instance.ClassFactory.CreateInstance<BaseSpaceTypeServerDriver>(
            BaseSpaceTypeServerDriver,
            'CredentialingSpaceServerDriver',
        );
        expect(created).toBeInstanceOf(CredentialingSpaceServerDriver);
    });

    describe('space changes', () => {
        it('refuses a Create by anyone but the system user', async () => {
            const { provider } = makeProvider(db);
            const space = makeSpace(APP_ID, APP_TYPE_ID);

            const refused = await driver.ValidateSpaceChange({ ...baseContext(provider, space, appType(), ownerUser), kind: 'Create' });
            expect(refused).toEqual({ ok: false, message: 'Credentialing creates these spaces when an application is submitted.' });

            const allowed = await driver.ValidateSpaceChange({ ...baseContext(provider, space, appType()), kind: 'Create' });
            expect(allowed).toEqual({ ok: true });
        });

        it('a bare space delete is refused', async () => {
            const { provider } = makeProvider(db);
            const message = 'Delete the application or team, not its space.';

            const app = await driver.ValidateSpaceChange({ ...baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType()), kind: 'Delete' });
            expect(app).toEqual({ ok: false, message });

            const team = await driver.ValidateSpaceChange({
                ...baseContext(provider, makeSpace(TEAM_ID, DESK_REVIEW_TYPE_ID, PANEL_SPACE_ID), deskReviewType()),
                kind: 'Delete',
            });
            expect(team).toEqual({ ok: false, message });
        });

        it("a space delete inside its record's delete is allowed", async () => {
            const { provider } = makeProvider(db);
            const ctx: SpaceChangeContext = { ...baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType()), kind: 'Delete' };

            const inside = await SpaceRecordDelete.Run(APP_ID, async () => driver.ValidateSpaceChange(ctx));
            expect(inside).toEqual({ ok: true });

            // Another record's delete does not admit this space's.
            const other = await SpaceRecordDelete.Run(TEAM_ID, async () => driver.ValidateSpaceChange(ctx));
            expect(other.ok).toBe(false);
        });

        it('a review panel, which is no record, may still be deleted bare', async () => {
            const { provider } = makeProvider(db);
            const result = await driver.ValidateSpaceChange({
                ...baseContext(provider, makeSpace(PANEL_SPACE_ID, PANEL_TYPE_ID, APP_ID), panelType()),
                kind: 'Delete',
            });
            expect(result).toEqual({ ok: true });
        });
    });

    describe('seat changes', () => {
        it('refuses an Invite by a space owner who is not the system user', async () => {
            const { provider } = makeProvider(db);
            const space = makeSpace(PANEL_SPACE_ID, PANEL_TYPE_ID, APP_ID);
            const member = makeMember(REVIEWER_USER_ID, PANEL_SPACE_ID);

            const refused = await driver.ValidateMemberChange({ ...baseContext(provider, space, panelType(), ownerUser), member, kind: 'Invite' });
            expect(refused.ok).toBe(false);
            expect(refused.message).toBe(
                "Seats in credentialing spaces follow the application's assignments. Change the assignment in Credentialing.",
            );

            const allowed = await driver.ValidateMemberChange({ ...baseContext(provider, space, panelType()), member, kind: 'Invite' });
            expect(allowed).toEqual({ ok: true });
        });

        it('contact may be seated client-member in the application space', async () => {
            const { provider } = makeProvider(db);
            const result = await driver.ValidateMemberChange({
                ...baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType()),
                member: makeMember(APPLICANT_USER_ID, APP_ID, CLIENT_MEMBER_ROLE_ID),
                kind: 'Invite',
            });
            expect(result).toEqual({ ok: true });
        });

        it('contact refused every other role in the application space', async () => {
            const { provider } = makeProvider(db);
            for (const roleID of [MEMBER_ROLE_ID, OWNER_ROLE_ID]) {
                const result = await driver.ValidateMemberChange({
                    ...baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType()),
                    member: makeMember(APPLICANT_USER_ID, APP_ID, roleID),
                    kind: 'RoleChange',
                });
                expect(result).toEqual({ ok: false, message: CONTACT_REASON, field: 'UserID' });
            }
        });

        it('contact refused in the panel and in a team space two levels down', async () => {
            const { provider } = makeProvider(db);

            const panel = await driver.ValidateMemberChange({
                ...baseContext(provider, makeSpace(PANEL_SPACE_ID, PANEL_TYPE_ID, APP_ID), panelType()),
                member: makeMember(APPLICANT_USER_ID, PANEL_SPACE_ID, CLIENT_MEMBER_ROLE_ID),
                kind: 'Invite',
            });
            expect(panel).toEqual({ ok: false, message: CONTACT_REASON, field: 'UserID' });

            const team = await driver.ValidateMemberChange({
                ...baseContext(provider, makeSpace(TEAM_ID, DESK_REVIEW_TYPE_ID, PANEL_SPACE_ID), deskReviewType()),
                member: makeMember(APPLICANT_USER_ID, TEAM_ID, MEMBER_ROLE_ID),
                kind: 'Invite',
            });
            expect(team).toEqual({ ok: false, message: CONTACT_REASON, field: 'UserID' });
        });

        it('a contact who is also staff of the organization keeps the Team seat in the application space only', async () => {
            const { provider } = makeProvider(db);

            const app = await driver.ValidateMemberChange({
                ...baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType()),
                member: makeMember(STAFF_CONTACT_USER_ID, APP_ID, MEMBER_ROLE_ID),
                kind: 'Invite',
            });
            expect(app).toEqual({ ok: true });

            const panel = await driver.ValidateMemberChange({
                ...baseContext(provider, makeSpace(PANEL_SPACE_ID, PANEL_TYPE_ID, APP_ID), panelType()),
                member: makeMember(STAFF_CONTACT_USER_ID, PANEL_SPACE_ID, MEMBER_ROLE_ID),
                kind: 'Invite',
            });
            expect(panel).toEqual({ ok: false, message: CONTACT_REASON, field: 'UserID' });
        });

        it('a user who is no contact is seated anywhere', async () => {
            const { provider } = makeProvider(db);
            const result = await driver.ValidateMemberChange({
                ...baseContext(provider, makeSpace(TEAM_ID, DESK_REVIEW_TYPE_ID, PANEL_SPACE_ID), deskReviewType()),
                member: makeMember(REVIEWER_USER_ID, TEAM_ID),
                kind: 'Invite',
            });
            expect(result).toEqual({ ok: true });
        });

        it('a closed application space still allows a seat change', async () => {
            const { provider } = makeProvider(db);
            const closed = makeSpace(APP_ID, APP_TYPE_ID, null, new Date('2026-11-01T00:00:00Z'));
            for (const kind of ['Invite', 'Remove'] as const) {
                const result = await driver.ValidateMemberChange({
                    ...baseContext(provider, closed, appType()),
                    member: makeMember(REVIEWER_USER_ID, APP_ID),
                    kind,
                });
                expect(result).toEqual({ ok: true });
            }
        });
    });

    describe('content', () => {
        it('refuses adding a Credentialing evidence document as an item', async () => {
            const { provider } = makeProvider(db);
            const base = baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType());

            const refused = await driver.ValidateItemChange({ ...base, kind: 'Add', item: makeItem(EVIDENCE_ENTITY_ID, 'ID|DOC-1') });
            expect(refused.ok).toBe(false);
            expect(refused.message).toBe('Evidence stays in the application. Link to it from Credentialing instead.');

            const allowed = await driver.ValidateItemChange({ ...base, kind: 'Add', item: makeItem(TASK_ENTITY_ID, 'ID|TASK-1') });
            expect(allowed).toEqual({ ok: true });
        });

        it('a closed application space refuses a new item, chat and message', async () => {
            const { provider } = makeProvider(db);
            const base = baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID, null, new Date('2026-11-01T00:00:00Z')), appType());

            const item = await driver.ValidateItemChange({ ...base, kind: 'Add', item: makeItem(TASK_ENTITY_ID, 'ID|TASK-1') } satisfies ItemChangeContext);
            expect(item).toEqual({ ok: false, message: CLOSED_REASON });

            const chat = await driver.ValidateChatChange({ ...base, chatName: 'Follow-up', chatKind: 'Topic', isNew: true } satisfies ChatChangeContext);
            expect(chat).toEqual({ ok: false, message: CLOSED_REASON });

            const message = await driver.ValidateMessage({ ...base, chatId: 'CHAT-1', messageText: 'Hello' } satisfies MessageValidationContext);
            expect(message).toEqual({ ok: false, message: CLOSED_REASON });
        });

        it('an open application space takes chats and messages', async () => {
            const { provider } = makeProvider(db);
            const base = baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID), appType());

            expect(await driver.ValidateChatChange({ ...base, chatName: 'Follow-up', chatKind: 'Topic', isNew: true })).toEqual({ ok: true });
            expect(await driver.ValidateMessage({ ...base, chatId: 'CHAT-1', messageText: 'Hello' })).toEqual({ ok: true });
            expect(await driver.AdjustRules(base, RULES)).toEqual(RULES);
        });

        it('a closed application space is read-only for chat', async () => {
            const { provider } = makeProvider(db);
            const base = baseContext(provider, makeSpace(APP_ID, APP_TYPE_ID, null, new Date('2026-11-01T00:00:00Z')), appType());

            const rules = await driver.AdjustRules(base, RULES);
            expect(rules.Chats.WhoCanStart).toBe('Owners');
            expect(rules.Chats.AgentReplyMode).toBe(RULES.Chats.AgentReplyMode);
        });
    });

    describe('anchors', () => {
        it('anchor refused for application and team spaces', async () => {
            const { provider } = makeProvider(db);
            const message = 'This space is its record; it takes no anchor.';
            const cases: Array<[string, string, string, string]> = [
                [APP_TYPE_ID, CREDENTIALING_SPACE_TYPES.Application, CredentialingEntity.Application, APP_ID],
                [DESK_REVIEW_TYPE_ID, CREDENTIALING_SPACE_TYPES.DeskReviewTeam, CredentialingEntity.ReviewTeam, TEAM_ID],
                [SITE_VISIT_TYPE_ID, CREDENTIALING_SPACE_TYPES.SiteVisitTeam, CredentialingEntity.ReviewTeam, TEAM_ID],
                [ORAL_BOARD_TYPE_ID, CREDENTIALING_SPACE_TYPES.OralBoard, CredentialingEntity.ReviewTeam, TEAM_ID],
            ];
            for (const [typeID, code, entityName, recordId] of cases) {
                const result = await driver.ValidateAnchor({
                    actingUser: systemUser,
                    provider,
                    spaceType: makeSpaceType(typeID, code),
                    entityName,
                    recordId,
                });
                expect(result).toEqual({ ok: false, message });
            }
        });

        it('a review panel anchors to its application only', async () => {
            const { provider } = makeProvider(db);
            const panel = (entityName: string): AnchorContext => ({
                actingUser: systemUser,
                provider,
                spaceType: panelType(),
                entityName,
                recordId: APP_ID,
            });

            expect(await driver.ValidateAnchor(panel(CredentialingEntity.Application))).toEqual({ ok: true });
            expect((await driver.ValidateAnchor(panel('MJ_BizApps_Tasks: Tasks'))).ok).toBe(false);
        });

        it('panel parent resolves to the application id without anchors', async () => {
            const { provider, reads } = makeProvider(db);
            const anchorCtx: AnchorContext = {
                actingUser: systemUser,
                provider,
                spaceType: panelType(),
                entityName: CredentialingEntity.Application,
                recordId: `ID|${APP_ID}`,
            };

            expect(await driver.ResolveAnchorParent(anchorCtx)).toBe(APP_ID);
            expect(reads).toEqual([]);

            const rootParentId = await driver.ResolveAnchorParent({ ...anchorCtx, spaceType: appType() });
            expect(rootParentId).toBeNull();
        });

        it('a panel anchor with no valid application id resolves no parent', async () => {
            const { provider } = makeProvider(db);
            await expect(
                driver.ResolveAnchorParent({
                    actingUser: systemUser,
                    provider,
                    spaceType: panelType(),
                    entityName: CredentialingEntity.Application,
                    recordId: 'not-a-uuid',
                }),
            ).rejects.toThrow('Anchor parent resolution failed: invalid application ID.');
        });
    });
});
