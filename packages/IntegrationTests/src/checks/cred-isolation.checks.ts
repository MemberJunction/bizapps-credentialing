/**
 * `cred-isolation` — the organization boundary. A staff member reads and writes only the rows of the
 * accrediting organizations they are a member of; another organization's IDs are refused exactly
 * like random ones (FRD BR-13); a user holding only `UI`, only `Credentialing Applicant` or
 * `Credentialing Staff` without a membership reads nothing; the administrator reads every
 * organization and no program; and the permission rows themselves carry a row filter wherever the
 * permission model requires one.
 *
 * Server transport: every read and write runs in-process as the world user under test
 * (`FindRows(..., asUser)`, `ctx.Provider.GetEntityObject(name, asUser)`), so the provider applies
 * that user's permissions and row filters exactly as MJAPI does for that user's requests.
 *
 * This module imports nothing from `@mj-biz-apps/credentialing-core-entities-server` but types.
 */
import { randomUUID } from 'node:crypto';
import { ActionEngineServer } from '@memberjunction/actions';
import type { ActionParam } from '@memberjunction/actions-base';
import { syncRoomEditGrantsForSpace } from '@mj-biz-apps/collaboration-core-entities-server';
import { CompositeKey, type BaseEntity, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { ResourcePermissionEngine, type MJConversationDetailEntity, type MJConversationEntity } from '@memberjunction/core-entities';
import { UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import type {
    mjBizAppsCollaborationSpaceChatEntity,
    mjBizAppsCollaborationSpaceItemEntity,
    mjBizAppsCollaborationSpaceNoteEntity,
} from '@mj-biz-apps/collaboration-entities';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    CloneVersionToDraftOperation,
    CreateProgramOperation,
    CREDENTIALING_AUTOMATION_USER_EMAIL,
    CredentialingEntity,
    GetCommitteesOperation,
    NOT_FOUND_REASON,
    PUBLIC_VERIFICATION_KEYS,
    PUBLIC_VERIFICATION_NOT_FOUND_REASON,
    PublicVerificationRules,
    ReorderVersionTreeOperation,
    ReviewerLabels,
    type CreateProgramInput,
    type GetCommitteesOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationCheckEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStandardScopeEntity,
    mjBizAppsCredentialingAssessmentResultEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialScopeEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingDecisionConditionStandardEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingDecisionScopeEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingPanelVoteEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramOutcomeEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingReportResponseEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingReviewTeamEntity,
    mjBizAppsCredentialingSectionEntity,
    mjBizAppsCredentialingSiteVisitEntity,
    mjBizAppsCredentialingSiteVisitInterviewEntity,
    mjBizAppsCredentialingStaffTaskEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
    mjBizAppsCredentialingTeamReportEntity,
    mjBizAppsCredentialingTeamReportFindingEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { mjBizAppsFormsFormEntity } from '@mj-biz-apps/forms-entities';
import { SPACE_PARTICIPANT_ROLE } from '@mj-biz-apps/credentialing-core-entities-server';
import { DatabaseVerificationDataReader, VerificationRoute } from '@mj-biz-apps/credentialing-server';
import { FindRows, LoadUserInfo, Quote, RequireSave, View } from '../wire.js';
import { GetApplicantWorldWriter } from '../world/applicant-world.js';
import { ScratchTaskID } from '../scratch-task.js';
import { ADMIN_ROLE, APPLICANT_ROLE, GetOrLoadWorld, STAFF_ROLE, UI_ROLE } from '../world/load-world.js';
import type { ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld, WorldOrganization } from '../world/world.js';

type ProgramEntity = mjBizAppsCredentialingProgramEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type SectionEntity = mjBizAppsCredentialingSectionEntity;
type StandardEntity = mjBizAppsCredentialingStandardEntity;

const APP_SCHEMA = '__mj_BizAppsCredentialing';
const COLLAB_SCHEMA = '__mj_BizAppsCollaboration';
const COLLAB_SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';
const COLLAB_SPACE_TYPES_ENTITY = 'MJ_BizApps_Collaboration: Space Types';
const COLLAB_SPACE_ANCHORS_ENTITY = 'MJ_BizApps_Collaboration: Space Anchors';
const COLLAB_SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';
const VISIBLE_SPACES_FILTER = 'Collaboration: Visible Spaces';
const COLLAB_SPACE_ITEMS_ENTITY = 'MJ_BizApps_Collaboration: Space Items';
const COLLAB_SPACE_CHATS_ENTITY = 'MJ_BizApps_Collaboration: Space Chats';
const COLLAB_SPACE_NOTES_ENTITY = 'MJ_BizApps_Collaboration: Space Notes';
const COMMON_PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const COMMITTEES_ENTITY = 'Committees: Committees';
const ENTITY_PERMISSIONS_ENTITY = 'MJ: Entity Permissions';
const APPLICATION_ROLES_ENTITY = 'MJ: Application Roles';
const USER_ROLES_ENTITY = 'MJ: User Roles';
const CREDENTIALING_APPLICATION = 'Credentialing';
const REVIEWER_ROLE = 'Credentialing Reviewer';
const COMMITTEE_ROLE = 'Credentialing Committee';
const EXTERNAL_ROLES = [APPLICANT_ROLE, REVIEWER_ROLE, COMMITTEE_ROLE] as const;
const INTERNAL_ROLES = [STAFF_ROLE, ADMIN_ROLE] as const;
const CREDENTIALING_ROLES: readonly string[] = [...INTERNAL_ROLES, ...EXTERNAL_ROLES];
/** Platform entities whose rows route around row filters (FRD NFR-2.2); no credentialing role may hold any grant on them. */
const FORBIDDEN_ENTITIES = ['MJ: Record Changes', 'MJ: Queries'] as const;
/**
 * Platform type catalogs that Explorer's client engines (SearchEngineBase, the conversation and comment engines)
 * load for every signed-in user, failing closed without Read. Their rows are platform configuration, not
 * credentialing data, so an unfiltered, read-only grant on them is part of the model.
 */
const ENGINE_CATALOG_ENTITIES = ['MJ: Comment Types', 'MJ: Conversation Types', 'MJ: Conversation Detail Source Types', 'MJ: Search Scope Graphs'] as const;

/** The seven B1 entities of this app's schema (Task 3 adds applicant-entity isolation checks). */
const ALL_ENTITIES: readonly string[] = [
    CredentialingEntity.AccreditingOrganization,
    CredentialingEntity.OrganizationMembership,
    CredentialingEntity.Program,
    CredentialingEntity.ProgramVersion,
    CredentialingEntity.Section,
    CredentialingEntity.Standard,
    CredentialingEntity.DocumentRequirement,
];

/** The five program-tree entities, which carry an `AccreditingOrganizationID` only through their program. */
const TREE_ENTITIES = [
    CredentialingEntity.Program,
    CredentialingEntity.ProgramVersion,
    CredentialingEntity.Section,
    CredentialingEntity.Standard,
    CredentialingEntity.DocumentRequirement,
] as const;

/** The refusal the provider gives a read of an entity the user holds no read permission on. */
function noReadSentence(entityName: string): string {
    return `does not have read permissions on ${entityName}`;
}

/** What a user's read of an entity returned: the rows, or the refusal when the read itself was refused. */
interface ReadOutcome<T> {
    Rows: T[];
    Refusal: string | null;
}

/** Reads `entityName` as `asUser`, keeping a refused read as its message instead of throwing. */
async function readAs<T extends object>(
    ctx: IntegrationCheckContext,
    entityName: string,
    filter: string,
    fields: string[],
    asUser: UserInfo,
): Promise<ReadOutcome<T>> {
    const res = await View(ctx).RunView<T>({ EntityName: entityName, ExtraFilter: filter, Fields: fields, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true }, asUser);
    return res.Success ? { Rows: res.Results ?? [], Refusal: null } : { Rows: [], Refusal: res.ErrorMessage ?? 'unknown' };
}

/**
 * Asserts the user reads zero rows of every entity in `entityNames`. `refused` says how: `true` — the
 * user holds no read permission, and the read is refused with the provider's no-permission sentence;
 * `false` — the user holds a filtered read, which succeeds and returns nothing.
 */
async function expectReadsNothing(ctx: IntegrationCheckContext, user: UserInfo, entityNames: readonly string[], refused: boolean, label: string): Promise<void> {
    for (const entityName of entityNames) {
        const outcome = await readAs<{ ID: string }>(ctx, entityName, '', ['ID'], user);
        AssertEqual(outcome.Rows.length, 0, `${label}: rows of ${entityName}`);
        if (refused) {
            Assert(
                outcome.Refusal != null && outcome.Refusal.includes(noReadSentence(entityName)),
                `${label}: the read of ${entityName} is refused for want of permission (got ${outcome.Refusal ?? 'a successful read'})`,
            );
        } else {
            Assert(outcome.Refusal == null, `${label}: the filtered read of ${entityName} succeeds (got "${outcome.Refusal}")`);
        }
    }
}

/**
 * Asserts `user` reads exactly the review teams whose spaces it can see (a team's ID is its space's ID), and not
 * `hiddenTeamID`, a team created in the probe that seats no one.
 */
async function expectReviewTeamsWithinSpaceReach(ctx: IntegrationCheckContext, user: UserInfo, hiddenTeamID: string, label: string): Promise<void> {
    const teams = await readAs<{ ID: string }>(ctx, CredentialingEntity.ReviewTeam, '', ['ID'], user);
    Assert(teams.Refusal == null, `${label}: the filtered read of review teams succeeds (got "${teams.Refusal}")`);
    const spaces = await readAs<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, '', ['ID'], user);
    Assert(spaces.Refusal == null, `${label}: reads spaces (got "${spaces.Refusal}")`);
    const visibleSpaceIDs = new Set(spaces.Rows.map((r) => r.ID.toLowerCase()));
    const outside = teams.Rows.filter((r) => !visibleSpaceIDs.has(r.ID.toLowerCase()));
    AssertEqual(outside.length, 0, `${label}: reads no review team whose space it cannot see`);
    Assert(!teams.Rows.some((r) => r.ID.toLowerCase() === hiddenTeamID.toLowerCase()), `${label}: does not read a team whose space it holds no seat in`);
}

/** The filter selecting the rows of one entity that belong to `organization`, written against the stored views. */
function rowsOfOrganization(entityName: string, organization: WorldOrganization): string {
    const org = `'${Quote(organization.ID)}'`;
    const programs = `SELECT ID FROM [${APP_SCHEMA}].[vwPrograms] WHERE AccreditingOrganizationID = ${org}`;
    const versions = `SELECT ID FROM [${APP_SCHEMA}].[vwProgramVersions] WHERE ProgramID IN (${programs})`;
    switch (entityName) {
        case CredentialingEntity.AccreditingOrganization:
            return `ID = ${org}`;
        case CredentialingEntity.OrganizationMembership:
        case CredentialingEntity.Program:
            return `AccreditingOrganizationID = ${org}`;
        case CredentialingEntity.ProgramVersion:
            return `ProgramID IN (${programs})`;
        default:
            return `ProgramVersionID IN (${versions})`;
    }
}

/** The IDs of every row of every tree level of `tree`, by entity. */
function treeIDs(tree: ProgramTree): Map<string, string[]> {
    return new Map<string, string[]>([
        [CredentialingEntity.Program, [tree.Program.ID]],
        [CredentialingEntity.ProgramVersion, [tree.Version.ID]],
        [CredentialingEntity.Section, tree.Sections.map((s) => s.Section.ID)],
        [CredentialingEntity.Standard, tree.Sections.flatMap((s) => s.Standards.map((st) => st.ID))],
        [CredentialingEntity.DocumentRequirement, tree.DocumentRequirements.map((d) => d.ID)],
    ]);
}

/** What `ensureReviewWorldSpaces` resolves for `world.Review.InReviewApplicationID`. */
interface ReviewWorldSpaces {
    AppSpaceID: string;
    PanelSpaceID: string;
}

/**
 * Ensures the world `In Review` application has its `credential-application` space (the `Spaces` row whose ID is the
 * application's, IS-A) and its `review-panel` space (that space's child of type `review-panel`).
 */
async function ensureReviewWorldSpaces(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    system: UserInfo,
): Promise<ReviewWorldSpaces> {
    const spaceTypes = await FindRows<{ ID: string; Code: string }>(
        ctx,
        COLLAB_SPACE_TYPES_ENTITY,
        `Code IN ('credential-application', 'review-panel')`,
        ['ID', 'Code'],
        system,
    );
    const appTypeID = spaceTypes.find((t) => t.Code === 'credential-application')?.ID;
    const panelTypeID = spaceTypes.find((t) => t.Code === 'review-panel')?.ID;
    Assert(appTypeID != null && panelTypeID != null, 'Collaboration credentialing space types exist');

    const appID = world.Review.InReviewApplicationID;
    const loadSpaces = () =>
        FindRows<{ ID: string; SpaceTypeID: string }>(
            ctx,
            COLLAB_SPACES_ENTITY,
            `(ID = '${Quote(appID)}' AND SpaceTypeID = '${Quote(appTypeID)}') OR (ParentID = '${Quote(appID)}' AND SpaceTypeID = '${Quote(panelTypeID)}')`,
            ['ID', 'SpaceTypeID'],
            system,
        );

    let spaces = await loadSpaces();
    if (!spaces.some((s) => UUIDsEqual(s.SpaceTypeID, appTypeID)) || !spaces.some((s) => UUIDsEqual(s.SpaceTypeID, panelTypeID))) {
        await ActionEngineServer.Instance.Config(false, system, ctx.Provider);
        const action = ActionEngineServer.Instance.GetActionByName('Credentialing: Reconcile Team Spaces');
        Assert(action != null, 'Credentialing: Reconcile Team Spaces action is registered');
        const params: ActionParam[] = [{ Name: 'ApplicationID', Type: 'Input', Value: appID }];
        const res = await ActionEngineServer.Instance.RunAction({
            Action: action,
            Params: params,
            ContextUser: system,
            Filters: [],
            Provider: ctx.Provider,
        });
        Assert(res.Success, `Reconcile Team Spaces for world application succeeded: ${res.Message ?? ''}`);
        spaces = await loadSpaces();
    }

    const appSpaceID = spaces.find((s) => UUIDsEqual(s.SpaceTypeID, appTypeID))?.ID;
    const panelSpaceID = spaces.find((s) => UUIDsEqual(s.SpaceTypeID, panelTypeID))?.ID;
    Assert(appSpaceID != null && panelSpaceID != null, 'world In Review application has both application and review-panel spaces');
    return { AppSpaceID: appSpaceID, PanelSpaceID: panelSpaceID };
}

/**
 * Reloads MJ's resource-permission cache, which MJ's conversation read security consults for shares. The probes write
 * inside a transaction that rolls back, and entity events (which keep the cache current) wait for a commit, so the
 * probe reloads it inside the transaction after its grants, and again after the rollback so no rolled-back share stays.
 */
async function refreshConversationShares(ctx: IntegrationCheckContext, user: UserInfo): Promise<void> {
    const engine = ResourcePermissionEngine.GetProviderInstance<ResourcePermissionEngine>(ctx.Provider, ResourcePermissionEngine);
    await engine.Config(true, user, ctx.Provider);
}

/** Temporary item, note, chat, conversation, and detail inside `spaceID` for rolled-back read probes. */
async function createSpaceProbeFixtures(
    ctx: IntegrationCheckContext,
    _scope: { Save(entity: BaseEntity): Promise<void> },
    system: UserInfo,
    spaceID: string,
): Promise<{ ItemID: string; NoteID: string; ChatID: string; ConversationID: string; DetailID: string }> {
    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
    const peopleEntity = ctx.Provider.EntityByName(COMMON_PEOPLE_ENTITY);
    const spacesEntity = ctx.Provider.EntityByName(COLLAB_SPACES_ENTITY);
    Assert(peopleEntity != null && spacesEntity != null, 'Common People and Collaboration Spaces metadata exist');

    const person = await ctx.Provider.GetEntityObject<mjBizAppsCommonPersonEntity>(COMMON_PEOPLE_ENTITY, system);
    person.NewRecord();
    person.FirstName = 'Probe';
    person.LastName = `Item${hex}`;
    person.Email = `probe.item.${hex}@example.test`;
    Assert(await person.Save(), `probe person saved: ${person.LatestResult?.CompleteMessage ?? ''}`);

    const item = await ctx.Provider.GetEntityObject<mjBizAppsCollaborationSpaceItemEntity>(COLLAB_SPACE_ITEMS_ENTITY, system);
    item.NewRecord();
    item.SpaceID = spaceID;
    item.EntityID = peopleEntity.ID;
    item.RecordID = `ID|${person.ID}`;
    item.Band = 'Shared';
    // Collaboration requires a Shared item to record its promotion (who promoted it, and when).
    item.PromotedAt = new Date();
    item.PromotedByUserID = system.ID;
    Assert(await item.Save(), `probe space item saved: ${item.LatestResult?.CompleteMessage ?? ''}`);

    const note = await ctx.Provider.GetEntityObject<mjBizAppsCollaborationSpaceNoteEntity>(COLLAB_SPACE_NOTES_ENTITY, system);
    note.NewRecord();
    note.SpaceID = spaceID;
    note.Title = `Probe note ${hex}`;
    note.Body = 'Isolation probe note.';
    note.Band = 'Shared';
    note.Visibility = 'Space';
    note.AuthorUserID = system.ID;
    Assert(await note.Save(), `probe space note saved: ${note.LatestResult?.CompleteMessage ?? ''}`);

    const convo = await ctx.Provider.GetEntityObject<MJConversationEntity>('MJ: Conversations', system);
    convo.NewRecord();
    convo.Name = `Probe convo ${hex}`;
    convo.UserID = system.ID;
    convo.LinkedEntityID = spacesEntity.ID;
    convo.LinkedRecordID = spaceID;
    Assert(await convo.Save(), `probe conversation saved: ${convo.LatestResult?.CompleteMessage ?? ''}`);

    const chat = await ctx.Provider.GetEntityObject<mjBizAppsCollaborationSpaceChatEntity>(COLLAB_SPACE_CHATS_ENTITY, system);
    chat.NewRecord();
    chat.SpaceID = spaceID;
    chat.ConversationID = convo.ID;
    chat.Name = `Probe chat ${hex}`;
    chat.Kind = 'General';
    chat.Status = 'Active';
    chat.ArchivedOnSpaceClose = false;
    Assert(await chat.Save(), `probe space chat saved: ${chat.LatestResult?.CompleteMessage ?? ''}`);
    // Collaboration shares a space chat's conversation with the space's seats as MJ resource permissions; MJ's
    // conversation read security admits a non-owner only through such a share. createSpaceConversation runs this sync.
    const grants = await syncRoomEditGrantsForSpace(ctx.Provider, spaceID);
    Assert(grants.ok, `probe space chat grants synced: ${grants.message ?? ''}`);
    await refreshConversationShares(ctx, system);

    const detail = await ctx.Provider.GetEntityObject<MJConversationDetailEntity>('MJ: Conversation Details', system);
    detail.NewRecord();
    detail.ConversationID = convo.ID;
    detail.UserID = system.ID;
    detail.Role = 'User';
    detail.Message = `Probe message ${hex}`;
    detail.HiddenToUser = false;
    detail.IsPinned = false;
    detail.Status = 'Complete';
    detail.OriginalMessageChanged = false;
    Assert(await detail.Save(), `probe conversation detail saved: ${detail.LatestResult?.CompleteMessage ?? ''}`);

    return { ItemID: item.ID, NoteID: note.ID, ChatID: chat.ID, ConversationID: convo.ID, DetailID: detail.ID };
}

function lower(ids: readonly string[]): Set<string> {
    return new Set(ids.map((id) => id.toLowerCase()));
}

/** Loads `id` of `entityName` as `asUser` and returns whether it loaded. */
async function loadsAs(ctx: IntegrationCheckContext, entityName: string, id: string, asUser: UserInfo): Promise<boolean> {
    const entity = await ctx.Provider.GetEntityObject<BaseEntity>(entityName, asUser);
    return entity.InnerLoad(CompositeKey.FromID(id));
}

/** A new, unsaved entity object of `entityName` for `asUser`, filled by `fill`. */
async function newRecordAs<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, asUser: UserInfo, fill: (entity: T) => void): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, asUser);
    entity.NewRecord();
    fill(entity);
    return entity;
}

/** Saves the entity, asserts the save is refused, and returns the refusal's complete message. */
async function refusedSave(entity: BaseEntity, label: string): Promise<string> {
    let saved: boolean;
    try {
        saved = await entity.Save();
    } catch (err: unknown) {
        return err instanceof Error ? err.message : String(err);
    }
    Assert(!saved, `${label}: expected the save to be refused, but it succeeded`);
    return entity.LatestResult?.CompleteMessage ?? '';
}

/** Deletes the entity, asserts the delete is refused, and returns the refusal's complete message. */
async function refusedDelete(entity: BaseEntity, label: string): Promise<string> {
    let deleted: boolean;
    try {
        deleted = await entity.Delete();
    } catch (err: unknown) {
        return err instanceof Error ? err.message : String(err);
    }
    Assert(!deleted, `${label}: expected the delete to be refused, but it succeeded`);
    return entity.LatestResult?.CompleteMessage ?? '';
}

/**
 * Asserts the refusal for another organization's row equals the refusal for a random UUID, and that
 * it is the not-found sentence: the caller learns nothing about whether the ID exists.
 */
function expectSameAsRandom(foreign: string, random: string, label: string): void {
    AssertEqual(foreign, random, `${label}: the refusal for another organization's ID equals the refusal for a random ID`);
    Assert(foreign.includes(NOT_FOUND_REASON), `${label}: the refusal is "${NOT_FOUND_REASON}", got "${foreign}"`);
}

/** The stored row of a standard as a client would send it back for an update or delete. */
async function storedStandardRow(ctx: IntegrationCheckContext, id: string): Promise<Record<string, unknown>> {
    const res = await View(ctx).RunView<Record<string, unknown>>(
        { EntityName: CredentialingEntity.Standard, ExtraFilter: `ID = '${Quote(id)}'`, ResultType: 'simple' },
        ctx.User,
    );
    Assert(res.Success && res.Results.length === 1, `the standard ${id} reads as the context user`);
    return res.Results[0];
}

/** A standard entity object of `asUser` holding `row` as loaded state (the snapshot a client sends with a write). */
async function standardFromRow(ctx: IntegrationCheckContext, row: Record<string, unknown>, asUser: UserInfo): Promise<StandardEntity> {
    const entity = await ctx.Provider.GetEntityObject<StandardEntity>(CredentialingEntity.Standard, asUser);
    await entity.LoadFromData(row);
    return entity;
}

/** A CreateProgram input, run-unique, in `organizationID`. */
function programInput(organizationID: string): CreateProgramInput {
    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
    return {
        AccreditingOrganizationID: organizationID,
        Name: `Isolation ${hex}`,
        ProgramType: 'Certification',
        SubjectType: 'Person',
        SubjectNoun: 'professional',
        CredentialPrefix: `I${hex.toUpperCase()}`,
        Description: null,
        FirstVersionLabel: '2027',
    };
}

function fillProgram(input: CreateProgramInput): (p: ProgramEntity) => void {
    return (p) => {
        p.AccreditingOrganizationID = input.AccreditingOrganizationID;
        p.Name = input.Name;
        p.ProgramType = input.ProgramType;
        p.SubjectType = input.SubjectType;
        p.SubjectNoun = input.SubjectNoun;
        p.CredentialPrefix = input.CredentialPrefix;
    };
}

/** Asserts an operation was refused and returns its message. */
function refusedOperation<T>(result: RemoteOpResult<T>, label: string): string {
    Assert(!result.Success, `${label}: expected the operation to be refused, but it succeeded`);
    return result.ErrorMessage ?? '';
}

/** Programs with `name` in any organization, read as the context user. */
async function programsNamed(ctx: IntegrationCheckContext, name: string): Promise<number> {
    return (await FindRows<{ ID: string }>(ctx, CredentialingEntity.Program, `Name = '${Quote(name)}'`, ['ID'])).length;
}

/** The roles a world user holds, sorted. */
function roleNames(user: UserInfo): string[] {
    return user.UserRoles.map((r) => r.Role).sort();
}

/** Asserts each world user holds exactly its roles: none holds `Developer` or `UI` beside a credentialing role. */
function expectWorldRoles(world: CredentialingWorld): void {
    const expected: [string, UserInfo, string[]][] = [
        ['StaffA', world.StaffA, [STAFF_ROLE]],
        ['StaffB', world.StaffB, [STAFF_ROLE]],
        ['StaffNoMembership', world.StaffNoMembership, [STAFF_ROLE]],
        ['Admin', world.Admin, [ADMIN_ROLE]],
        ['UIOnly', world.UIOnly, [UI_ROLE]],
        // A subject contact's user also holds Space Participant (spec, "Write boundary").
        ['ApplicantA', world.ApplicantA, [APPLICANT_ROLE, SPACE_PARTICIPANT_ROLE].sort()],
    ];
    for (const [label, user, roles] of expected) {
        AssertEqual(roleNames(user).join(', '), roles.join(', '), `roles of ${label} (${user.Email})`);
    }
}

/** One `MJ: Entity Permissions` row, as the permission check reads it. */
interface PermissionRow {
    ID: string;
    EntityID: string;
    Entity: string;
    RoleName: string;
    Type: 'Allow' | 'Deny';
    CanRead: boolean;
    CanCreate: boolean;
    CanUpdate: boolean;
    CanDelete: boolean;
    ReadRLSFilterID: string | null;
    CreateRLSFilterID: string | null;
    UpdateRLSFilterID: string | null;
    DeleteRLSFilterID: string | null;
}

/** The operations a permission row grants without a filter for that operation. */
function unfilteredGrants(row: PermissionRow): string[] {
    const grants: [string, boolean, string | null][] = [
        ['Read', row.CanRead, row.ReadRLSFilterID],
        ['Create', row.CanCreate, row.CreateRLSFilterID],
        ['Update', row.CanUpdate, row.UpdateRLSFilterID],
        ['Delete', row.CanDelete, row.DeleteRLSFilterID],
    ];
    return row.Type === 'Allow' ? grants.filter(([, granted, filter]) => granted && filter == null).map(([op]) => op) : [];
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-isolation.1',
        Name: "staff read their organization's program tree and no row of another organization",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            expectWorldRoles(world);
            const sample = treeIDs(world.SampleProgram);
            const foreign = treeIDs(world.ProgramB);
            for (const entityName of TREE_ENTITIES) {
                const visible = lower((await FindRows<{ ID: string }>(ctx, entityName, '', ['ID'], world.StaffA)).map((r) => r.ID));
                for (const id of sample.get(entityName) ?? []) {
                    Assert(visible.has(id.toLowerCase()), `StaffA reads the sample program's ${entityName} row ${id}`);
                }
                for (const id of foreign.get(entityName) ?? []) {
                    Assert(!visible.has(id.toLowerCase()), `StaffA does not read Program B's ${entityName} row ${id}`);
                }
            }
            for (const entityName of ALL_ENTITIES) {
                const orgBRows = await FindRows<{ ID: string }>(ctx, entityName, rowsOfOrganization(entityName, world.OrgB), ['ID'], world.StaffA);
                AssertEqual(orgBRows.length, 0, `rows of ${entityName} belonging to OrgB that StaffA reads`);
                const asContext = await FindRows<{ ID: string }>(ctx, entityName, rowsOfOrganization(entityName, world.OrgB), ['ID']);
                Assert(asContext.length > 0, `OrgB has ${entityName} rows (so the zero above is the filter, not an empty table)`);
            }
            const orgs = lower((await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID'], world.StaffA)).map((r) => r.ID));
            Assert(orgs.has(world.OrgA.ID.toLowerCase()), 'StaffA reads OrgA');
        },
    },
    {
        Id: 'cred-isolation.2',
        Name: "staff of another organization load none of the sample program's rows by ID",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = world.SampleProgram;
            const targets: [string, string][] = [
                [CredentialingEntity.Program, tree.Program.ID],
                [CredentialingEntity.ProgramVersion, tree.Version.ID],
                [CredentialingEntity.Section, tree.Sections[0].Section.ID],
                [CredentialingEntity.Standard, tree.Sections[0].Standards[0].ID],
                [CredentialingEntity.DocumentRequirement, tree.DocumentRequirements[0].ID],
            ];
            for (const [entityName, id] of targets) {
                AssertEqual(await loadsAs(ctx, entityName, id, world.StaffB), false, `StaffB loads ${entityName} ${id}`);
                AssertEqual(await loadsAs(ctx, entityName, id, world.StaffA), true, `StaffA loads ${entityName} ${id}`);
            }
        },
    },
    {
        Id: 'cred-isolation.3',
        Name: "staff writes into another organization's program are refused exactly like writes naming a random ID",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const staffB = world.StaffB;
            const tree = world.SampleProgram;

            const intoOrgA = programInput(world.OrgA.ID);
            const toRandomOrg = programInput(randomUUID());
            expectSameAsRandom(
                await refusedSave(await newRecordAs(ctx, CredentialingEntity.Program, staffB, fillProgram(intoOrgA)), 'program in OrgA'),
                await refusedSave(await newRecordAs(ctx, CredentialingEntity.Program, staffB, fillProgram(toRandomOrg)), 'program in a random organization'),
                'creating a program',
            );
            AssertEqual(await programsNamed(ctx, intoOrgA.Name), 0, 'programs left by the refused create');

            const versionUnder = (programID: string) => (v: VersionEntity) => {
                v.ProgramID = programID;
                v.Label = '2099';
                v.Status = 'Draft';
            };
            expectSameAsRandom(
                await refusedSave(await newRecordAs(ctx, CredentialingEntity.ProgramVersion, staffB, versionUnder(tree.Program.ID)), 'version under the sample program'),
                await refusedSave(await newRecordAs(ctx, CredentialingEntity.ProgramVersion, staffB, versionUnder(randomUUID())), 'version under a random program'),
                'creating a version',
            );

            const sectionUnder = (versionID: string) => (s: SectionEntity) => {
                s.ProgramVersionID = versionID;
                s.Number = '99';
                s.Name = 'Isolation section';
                s.Sequence = 99;
            };
            expectSameAsRandom(
                await refusedSave(await newRecordAs(ctx, CredentialingEntity.Section, staffB, sectionUnder(tree.Version.ID)), 'section under the sample version'),
                await refusedSave(await newRecordAs(ctx, CredentialingEntity.Section, staffB, sectionUnder(randomUUID())), 'section under a random version'),
                'creating a section',
            );

            const standard = tree.Sections[0].Standards[0];
            const stored = await storedStandardRow(ctx, standard.ID);
            const randomRow = { ...stored, ID: randomUUID() };
            const editOf = async (row: Record<string, unknown>): Promise<StandardEntity> => {
                const entity = await standardFromRow(ctx, row, staffB);
                entity.Statement = `Edited across organizations ${randomUUID()}.`;
                return entity;
            };
            expectSameAsRandom(
                await refusedSave(await editOf(stored), 'update of the sample standard'),
                await refusedSave(await editOf(randomRow), 'update of a random standard'),
                'updating a standard',
            );
            expectSameAsRandom(
                await refusedDelete(await standardFromRow(ctx, stored, staffB), 'delete of the sample standard'),
                await refusedDelete(await standardFromRow(ctx, randomRow, staffB), 'delete of a random standard'),
                'deleting a standard',
            );
            const after = await storedStandardRow(ctx, standard.ID);
            AssertEqual(after.Statement, stored.Statement, 'the sample standard is unchanged');

            const asStaffB = { provider: ctx.Provider, user: staffB };
            const opIntoOrgA = programInput(world.OrgA.ID);
            expectSameAsRandom(
                refusedOperation(await new CreateProgramOperation().Execute(opIntoOrgA, asStaffB), 'CreateProgram in OrgA'),
                refusedOperation(await new CreateProgramOperation().Execute(programInput(randomUUID()), asStaffB), 'CreateProgram in a random organization'),
                'CreateProgram',
            );
            AssertEqual(await programsNamed(ctx, opIntoOrgA.Name), 0, 'programs left by the refused CreateProgram');
            expectSameAsRandom(
                refusedOperation(await new CloneVersionToDraftOperation().Execute({ SourceVersionID: tree.Version.ID, NewLabel: '2099' }, asStaffB), 'clone of the sample version'),
                refusedOperation(await new CloneVersionToDraftOperation().Execute({ SourceVersionID: randomUUID(), NewLabel: '2099' }, asStaffB), 'clone of a random version'),
                'CloneVersionToDraft',
            );
            const order = (versionStandards: StandardEntity[]) => versionStandards.map((s, i) => ({ ID: s.ID, Sequence: versionStandards.length - i }));
            const sampleStandards = tree.Sections[0].Standards;
            expectSameAsRandom(
                refusedOperation(
                    await new ReorderVersionTreeOperation().Execute({ VersionID: tree.Version.ID, Sections: [], Standards: order(sampleStandards) }, asStaffB),
                    'reorder of the sample version',
                ),
                refusedOperation(
                    await new ReorderVersionTreeOperation().Execute({ VersionID: randomUUID(), Sections: [], Standards: [{ ID: randomUUID(), Sequence: 1 }] }, asStaffB),
                    'reorder of a random version',
                ),
                'ReorderVersionTree',
            );
        },
    },
    {
        Id: 'cred-isolation.4',
        Name: 'staff with no membership read nothing and cannot create a program in any organization',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const user = world.StaffNoMembership;
            await expectReadsNothing(ctx, user, ALL_ENTITIES, false, 'StaffNoMembership');
            for (const organization of [world.OrgA, world.OrgB]) {
                const input = programInput(organization.ID);
                const message = await refusedSave(await newRecordAs(ctx, CredentialingEntity.Program, user, fillProgram(input)), `program in ${organization.Name}`);
                Assert(message.includes(NOT_FOUND_REASON), `a program in ${organization.Name} is refused as not found, got "${message}"`);
                const operation = refusedOperation(await new CreateProgramOperation().Execute(programInput(organization.ID), { provider: ctx.Provider, user }), `CreateProgram in ${organization.Name}`);
                AssertEqual(operation, NOT_FOUND_REASON, `CreateProgram in ${organization.Name}`);
                AssertEqual(await programsNamed(ctx, input.Name), 0, `programs left in ${organization.Name}`);
            }
        },
    },
    {
        Id: 'cred-isolation.5',
        Name: 'a user holding only UI reads nothing from the credentialing entities',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await expectReadsNothing(ctx, world.UIOnly, ALL_ENTITIES, true, 'UI only');
        },
    },
    {
        Id: 'cred-isolation.6',
        Name: 'a user holding only Credentialing Applicant reads nothing from the credentialing entities',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await expectReadsNothing(ctx, world.ApplicantA, ALL_ENTITIES, true, 'Applicant only');
        },
    },
    {
        Id: 'cred-isolation.7',
        Name: 'the administrator reads every accrediting organization and no program',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const all = lower((await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID'])).map((r) => r.ID));
            const asAdmin = lower((await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID'], world.Admin)).map((r) => r.ID));
            Assert(asAdmin.has(world.OrgA.ID.toLowerCase()) && asAdmin.has(world.OrgB.ID.toLowerCase()), 'the administrator reads OrgA and OrgB');
            AssertEqual(asAdmin.size, all.size, 'the administrator reads every accrediting organization');
            const memberships = await readAs<{ ID: string }>(ctx, CredentialingEntity.OrganizationMembership, '', ['ID'], world.Admin);
            Assert(memberships.Refusal == null, `the administrator reads memberships (${memberships.Refusal})`);
            await expectReadsNothing(ctx, world.Admin, TREE_ENTITIES, true, 'Admin');
        },
    },
    {
        Id: 'cred-isolation.8',
        Name: 'the permission rows carry a filter wherever the model requires one, and UI has no access to the application',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const roleList = CREDENTIALING_ROLES.map((r) => `'${Quote(r)}'`).join(', ');
            const rows = await FindRows<PermissionRow>(ctx, ENTITY_PERMISSIONS_ENTITY, `RoleName IN (${roleList})`, [
                'ID',
                'EntityID',
                'Entity',
                'RoleName',
                'Type',
                'CanRead',
                'CanCreate',
                'CanUpdate',
                'CanDelete',
                'ReadRLSFilterID',
                'CreateRLSFilterID',
                'UpdateRLSFilterID',
                'DeleteRLSFilterID',
            ]);
            Assert(rows.length > 0, 'the credentialing roles hold permission rows');
            const schemaOf = new Map(ctx.Provider.Entities.map((e) => [e.ID.toLowerCase(), e.SchemaName]));
            const violations: string[] = [];
            for (const row of rows) {
                const catalogRead = (ENGINE_CATALOG_ENTITIES as readonly string[]).includes(row.Entity);
                const open = unfilteredGrants(row).filter((op) => !(catalogRead && op === 'Read'));
                const external = (EXTERNAL_ROLES as readonly string[]).includes(row.RoleName);
                const outsideApp = schemaOf.get(row.EntityID.toLowerCase()) !== APP_SCHEMA;
                if (open.length > 0 && (external || outsideApp)) {
                    violations.push(`${row.RoleName} on ${row.Entity}: ${open.join('/')} unfiltered`);
                }
                if ((FORBIDDEN_ENTITIES as readonly string[]).includes(row.Entity)) {
                    violations.push(`${row.RoleName} holds a permission row on ${row.Entity}`);
                }
            }
            AssertEqual(violations.join('; '), '', 'permission rows that break the model');

            const uiGrants = await FindRows<{ ID: string }>(ctx, APPLICATION_ROLES_ENTITY, `Application = '${CREDENTIALING_APPLICATION}' AND Role = '${UI_ROLE}'`, ['ID']);
            AssertEqual(uiGrants.length, 0, `application roles giving ${CREDENTIALING_APPLICATION} to ${UI_ROLE}`);
            const granted = (await FindRows<{ Role: string }>(ctx, APPLICATION_ROLES_ENTITY, `Application = '${CREDENTIALING_APPLICATION}' AND CanAccess = 1`, ['Role'])).map((r) => r.Role);
            for (const role of CREDENTIALING_ROLES) {
                Assert(granted.includes(role), `${role} has access to ${CREDENTIALING_APPLICATION}`);
            }
        },
    },
    {
        Id: 'cred-isolation.9',
        Name: "staff are given their organization's committees and no other, through Credentialing.GetCommittees, and no Credentialing role reads Committees: Committees in its own right",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const givenTo = async (staff: UserInfo, organization: WorldOrganization) =>
                new GetCommitteesOperation().Execute({ AccreditingOrganizationID: organization.ID }, { provider: ctx.Provider, user: staff });
            const idsOf = (result: RemoteOpResult<GetCommitteesOutput>, label: string): string[] => {
                Assert(result.Success && result.Output != null, `${label}: ${result.ErrorMessage ?? 'no output'}`);
                return result.Output.Committees.map((c) => c.ID.toLowerCase());
            };
            const byStaffA = idsOf(await givenTo(world.StaffA, world.OrgA), "StaffA's committees");
            Assert(byStaffA.includes(world.CommitteeA.ID.toLowerCase()), 'StaffA is given CommitteeA');
            Assert(!byStaffA.includes(world.CommitteeB.ID.toLowerCase()), 'StaffA is not given CommitteeB');
            const byStaffB = idsOf(await givenTo(world.StaffB, world.OrgB), "StaffB's committees");
            // Exactly the committees owned by OrgB's Common organization (CommitteeB, and any a check created for OrgB,
            // such as cred-issue's "Issuance Check Committee B"), never CommitteeA or another organization's.
            const ownedByOrgB = (await FindRows<{ ID: string }>(ctx, COMMITTEES_ENTITY, `OrganizationID = '${world.OrgB.OrganizationID}'`, ['ID']))
                .map((r) => r.ID.toLowerCase())
                .sort();
            AssertEqual([...byStaffB].sort().join(', '), ownedByOrgB.join(', '), "committees StaffB is given (exactly OrgB's, never another organization's)");
            for (const [staff, organization, label] of [
                [world.StaffA, world.OrgB, "StaffA asking for OrgB's committees"],
                [world.StaffB, world.OrgA, "StaffB asking for OrgA's committees"],
                [world.StaffNoMembership, world.OrgA, "StaffNoMembership asking for OrgA's committees"],
            ] as const) {
                const refused = await givenTo(staff, organization);
                Assert(!refused.Success, `${label} is refused`);
                Assert((refused.ErrorMessage ?? '').includes(NOT_FOUND_REASON), `${label}: the refusal is "${NOT_FOUND_REASON}", got "${refused.ErrorMessage}"`);
            }
            // A committee is a subtype of a Collaboration space, read only under the filter the role reads spaces under.
            const credentialingRoles = [STAFF_ROLE, ADMIN_ROLE, ...EXTERNAL_ROLES].map((r) => `'${Quote(r)}'`).join(', ');
            const direct = await FindRows<{ RoleName: string }>(ctx, ENTITY_PERMISSIONS_ENTITY, `RoleName IN (${credentialingRoles}) AND Entity = '${Quote(COMMITTEES_ENTITY)}'`, ['RoleName']);
            AssertEqual(direct.map((p) => p.RoleName).join(', '), '', `Credentialing roles holding a permission on ${COMMITTEES_ENTITY}`);
        },
    },
    {
        Id: 'cred-isolation.10',
        Name: 'staff-b reads no org A stage, hook, run, check or staff task; applicant, reviewer and committee roles read none of them',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.10 requires the server-side OperationWrite writer');

            const newEntities: readonly string[] = [
                CredentialingEntity.ProgramVersionStage,
                CredentialingEntity.ProgramVersionHook,
                CredentialingEntity.HookRun,
                CredentialingEntity.ApplicationCheck,
                CredentialingEntity.StaffTask,
                CredentialingEntity.PanelVote,
                CredentialingEntity.AssessmentResult,
            ];
            const quotedEntities = newEntities.map((n) => `'${Quote(n)}'`).join(', ');
            const noGrantRoles = [UI_ROLE, ...EXTERNAL_ROLES, ADMIN_ROLE].map((r) => `'${Quote(r)}'`).join(', ');
            const badPermissions = await FindRows<{ Entity: string; RoleName: string }>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `RoleName IN (${noGrantRoles}) AND Entity IN (${quotedEntities})`,
                ['Entity', 'RoleName'],
            );
            AssertEqual(
                badPermissions.length,
                0,
                `unexpected permissions on new entities: ${badPermissions.map((p) => `${p.RoleName} on ${p.Entity}`).join(', ')}`,
            );

            const actions = await FindRows<{ ID: string }>(ctx, 'MJ: Actions', '', ['ID']);
            Assert(actions.length > 0, 'at least one MJ: Actions row exists');
            const actionID = actions[0].ID;

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            const system = writer.WriterUser();
            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                    const program = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                    program.NewRecord();
                    program.AccreditingOrganizationID = world.OrgA.ID;
                    program.Name = `Isolation Hook ${hex}`;
                    program.ProgramType = 'Certification';
                    program.SubjectType = 'Person';
                    program.SubjectNoun = 'professional';
                    program.CredentialPrefix = `H${hex.toUpperCase()}`;
                    Assert(await program.Save(), `scratch program saved: ${program.LatestResult?.CompleteMessage ?? ''}`);

                    const version = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, system);
                    version.NewRecord();
                    version.ProgramID = program.ID;
                    version.Label = '2027';
                    version.Status = 'Draft';
                    Assert(await version.Save(), `scratch version saved: ${version.LatestResult?.CompleteMessage ?? ''}`);

                    const stage = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionStageEntity>(
                        CredentialingEntity.ProgramVersionStage,
                        system,
                    );
                    stage.NewRecord();
                    stage.ProgramVersionID = version.ID;
                    stage.StageCode = 'Site Visit';
                    Assert(await stage.Save(), `scratch stage saved: ${stage.LatestResult?.CompleteMessage ?? ''}`);

                    const hook = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionHookEntity>(
                        CredentialingEntity.ProgramVersionHook,
                        system,
                    );
                    hook.NewRecord();
                    hook.ProgramVersionID = version.ID;
                    hook.Name = 'Isolation check hook';
                    hook.HookPoint = 'Gate';
                    hook.StageCode = 'In Review';
                    hook.TargetKind = 'Action';
                    hook.ActionID = actionID;
                    hook.IsBlocking = true;
                    hook.TimeoutHours = 24;
                    await scope.Save(hook);

                    const run = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingHookRunEntity>(CredentialingEntity.HookRun, system);
                    run.NewRecord();
                    run.ProgramVersionHookID = hook.ID;
                    run.ApplicationID = world.Review.InReviewApplicationID;
                    run.TriggerKey = `stage-change:${randomUUID()}`;
                    run.Status = 'Running';
                    run.StartedAt = new Date();
                    await scope.Save(run);

                    const check = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationCheckEntity>(
                        CredentialingEntity.ApplicationCheck,
                        system,
                    );
                    check.NewRecord();
                    check.ApplicationID = world.Review.InReviewApplicationID;
                    check.ProgramVersionHookID = hook.ID;
                    check.HookRunID = run.ID;
                    check.StageCode = 'In Review';
                    check.Name = hook.Name;
                    check.Result = 'Needs Review';
                    check.Summary = 'Isolation check.';
                    check.RecordedAt = new Date();
                    check.IsCurrent = true;
                    await scope.Save(check);

                    const task = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStaffTaskEntity>(CredentialingEntity.StaffTask, system);
                    task.NewRecord();
                    task.ApplicationID = world.Review.InReviewApplicationID;
                    task.TaskGraphTaskID = await ScratchTaskID(ctx.Provider, system, 'Isolation staff task');
                    task.Name = 'Isolation staff task';
                    await scope.Save(task);

                    const panelVote = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingPanelVoteEntity>(
                        CredentialingEntity.PanelVote,
                        system,
                    );
                    panelVote.NewRecord();
                    panelVote.ApplicationID = world.Review.InReviewApplicationID;
                    panelVote.SubjectID = world.Applicants.SubjectOne.ID;
                    panelVote.ProviderName = 'Isolation Fixture Provider';
                    panelVote.ExternalElectionID = `ISO-${hex}`;
                    panelVote.Status = 'Open';
                    panelVote.OpenedAt = new Date();
                    await scope.Save(panelVote);

                    const assessmentResult = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                        CredentialingEntity.AssessmentResult,
                        system,
                    );
                    assessmentResult.NewRecord();
                    assessmentResult.ApplicationID = world.Review.InReviewApplicationID;
                    assessmentResult.StandardID = world.ApplicantProgram.Sections[0].Standards[0].ID;
                    assessmentResult.Source = 'Isolation Probe';
                    assessmentResult.Passed = true;
                    assessmentResult.RecordedAt = new Date();
                    assessmentResult.IsCurrent = true;
                    await scope.Save(assessmentResult);

                    const createdIDs = new Map<string, string>([
                        [CredentialingEntity.ProgramVersionStage, stage.ID],
                        [CredentialingEntity.ProgramVersionHook, hook.ID],
                        [CredentialingEntity.HookRun, run.ID],
                        [CredentialingEntity.ApplicationCheck, check.ID],
                        [CredentialingEntity.StaffTask, task.ID],
                        [CredentialingEntity.PanelVote, panelVote.ID],
                        [CredentialingEntity.AssessmentResult, assessmentResult.ID],
                    ]);

                    for (const entityName of newEntities) {
                        const createdID = createdIDs.get(entityName);
                        Assert(createdID != null, `created ID for ${entityName}`);
                        const rowFilter = `ID = '${Quote(createdID)}'`;
                        const staffAOutcome = await readAs<{ ID: string }>(ctx, entityName, rowFilter, ['ID'], world.StaffA);
                        Assert(staffAOutcome.Refusal == null, `StaffA reads ${entityName}: ${staffAOutcome.Refusal ?? 'ok'}`);
                        AssertEqual(staffAOutcome.Rows.length, 1, `StaffA sees OrgA ${entityName}`);

                        const staffBOutcome = await readAs<{ ID: string }>(ctx, entityName, rowFilter, ['ID'], world.StaffB);
                        Assert(staffBOutcome.Refusal == null, `StaffB filtered read of ${entityName} succeeds`);
                        AssertEqual(staffBOutcome.Rows.length, 0, `StaffB sees zero OrgA ${entityName} rows`);

                        const staffNoneOutcome = await readAs<{ ID: string }>(ctx, entityName, rowFilter, ['ID'], world.StaffNoMembership);
                        Assert(staffNoneOutcome.Refusal == null, `StaffNoMembership filtered read of ${entityName} succeeds`);
                        AssertEqual(staffNoneOutcome.Rows.length, 0, `StaffNoMembership sees zero ${entityName} rows`);
                    }

                    await expectReadsNothing(ctx, world.ApplicantA, newEntities, true, 'ApplicantA');
                    await expectReadsNothing(ctx, world.Review.ReviewerA, newEntities, true, 'ReviewerA');
                    await expectReadsNothing(ctx, world.Review.CommitteeMemberA, newEntities, true, 'CommitteeMemberA');
                    await expectReadsNothing(ctx, world.UIOnly, newEntities, true, 'UIOnly');
                    await expectReadsNothing(ctx, world.Admin, newEntities, true, 'Admin');

                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            }
        },
    },
    {
        Id: 'cred-isolation.11',
        Name: 'the automation user reads no Credentialing entity through RunView',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const automationUser = await LoadUserInfo(ctx, CREDENTIALING_AUTOMATION_USER_EMAIL);
            const credentialingEntities = ctx.Provider.Entities
                .filter((e) => e.SchemaName === APP_SCHEMA)
                .map((e) => e.Name);
            Assert(credentialingEntities.length > 0, 'Credentialing entities exist in metadata');
            await expectReadsNothing(ctx, automationUser, credentialingEntities, true, 'CredentialingAutomation');
        },
    },
    {
        Id: 'cred-isolation.12',
        Name: 'staff-a reads the org A application space',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.12 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const { AppSpaceID, PanelSpaceID } = await ensureReviewWorldSpaces(ctx, world, system);

            const collabRoles = (
                await FindRows<{ Role: string }>(
                    ctx,
                    APPLICATION_ROLES_ENTITY,
                    `Application = 'Collaboration' AND CanAccess = 1`,
                    ['Role'],
                )
            ).map((r) => r.Role);
            Assert(collabRoles.includes(STAFF_ROLE), 'Credentialing Staff holds CanAccess on Collaboration');
            Assert(collabRoles.includes(REVIEWER_ROLE), 'Credentialing Reviewer holds CanAccess on Collaboration');

            const appSpaces = await readAs<{ ID: string; Name: string }>(
                ctx,
                COLLAB_SPACES_ENTITY,
                `ID = '${Quote(AppSpaceID)}'`,
                ['ID', 'Name'],
                world.StaffA,
            );
            Assert(appSpaces.Refusal == null, `StaffA reads OrgA application space: ${appSpaces.Refusal ?? 'ok'}`);
            AssertEqual(appSpaces.Rows.length, 1, 'StaffA reads the OrgA application space');
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, AppSpaceID, world.StaffA), true, 'StaffA loads OrgA application space');
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, PanelSpaceID, world.StaffA), true, 'StaffA loads OrgA review panel space');

            const members = await readAs<{ ID: string; UserID: string }>(
                ctx,
                COLLAB_SPACE_MEMBERS_ENTITY,
                `SpaceID = '${Quote(AppSpaceID)}' AND Status = 'Active'`,
                ['ID', 'UserID'],
                world.StaffA,
            );
            Assert(members.Refusal == null, `StaffA reads OrgA space members: ${members.Refusal ?? 'ok'}`);
            Assert(members.Rows.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID)), 'StaffA sees own seat in OrgA application space');

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const fixtures = await createSpaceProbeFixtures(ctx, scope, system, AppSpaceID);
                    const items = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_ITEMS_ENTITY, `ID = '${Quote(fixtures.ItemID)}'`, ['ID'], world.StaffA);
                    Assert(items.Refusal == null && items.Rows.length === 1, 'StaffA reads OrgA space item');
                    const chats = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_CHATS_ENTITY, `ID = '${Quote(fixtures.ChatID)}'`, ['ID'], world.StaffA);
                    Assert(chats.Refusal == null && chats.Rows.length === 1, 'StaffA reads OrgA space chat');
                    const convos = await readAs<{ ID: string }>(ctx, 'MJ: Conversations', `ID = '${Quote(fixtures.ConversationID)}'`, ['ID'], world.StaffA);
                    Assert(convos.Refusal == null && convos.Rows.length === 1, `StaffA reads OrgA space conversation (refusal: ${convos.Refusal ?? 'none'}, rows: ${convos.Rows.length})`);
                    const details = await readAs<{ ID: string }>(ctx, 'MJ: Conversation Details', `ID = '${Quote(fixtures.DetailID)}'`, ['ID'], world.StaffA);
                    Assert(details.Refusal == null && details.Rows.length === 1, 'StaffA reads OrgA space conversation detail');
                    const notes = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_NOTES_ENTITY, `ID = '${Quote(fixtures.NoteID)}'`, ['ID'], world.StaffA);
                    Assert(notes.Refusal == null && notes.Rows.length === 1, 'StaffA reads OrgA space note');
                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            } finally {
                await refreshConversationShares(ctx, system);
            }
        },
    },
    {
        Id: 'cred-isolation.13',
        Name: 'staff-b reads no org A space, member, item or conversation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.13 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const { AppSpaceID, PanelSpaceID } = await ensureReviewWorldSpaces(ctx, world, system);

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const fixtures = await createSpaceProbeFixtures(ctx, scope, system, AppSpaceID);
                    for (const staffUser of [world.StaffB, world.StaffNoMembership]) {
                        const label = staffUser.Email;
                        const spaces = await readAs<{ ID: string }>(
                            ctx,
                            COLLAB_SPACES_ENTITY,
                            `ID IN ('${Quote(AppSpaceID)}', '${Quote(PanelSpaceID)}')`,
                            ['ID'],
                            staffUser,
                        );
                        Assert(spaces.Refusal == null, `${label} filtered read of Spaces succeeds: ${spaces.Refusal ?? ''}`);
                        AssertEqual(spaces.Rows.length, 0, `${label} reads 0 OrgA spaces`);
                        AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, AppSpaceID, staffUser), false, `${label} cannot load OrgA application space`);
                        AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, PanelSpaceID, staffUser), false, `${label} cannot load OrgA panel space`);

                        const members = await readAs<{ ID: string }>(
                            ctx,
                            COLLAB_SPACE_MEMBERS_ENTITY,
                            `SpaceID IN ('${Quote(AppSpaceID)}', '${Quote(PanelSpaceID)}')`,
                            ['ID'],
                            staffUser,
                        );
                        Assert(members.Refusal == null && members.Rows.length === 0, `${label} reads 0 OrgA space members`);

                        const anchors = await readAs<{ ID: string }>(
                            ctx,
                            COLLAB_SPACE_ANCHORS_ENTITY,
                            `SpaceID IN ('${Quote(AppSpaceID)}', '${Quote(PanelSpaceID)}')`,
                            ['ID'],
                            staffUser,
                        );
                        Assert(anchors.Refusal == null && anchors.Rows.length === 0, `${label} reads 0 OrgA space anchors`);

                        const items = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_ITEMS_ENTITY, `ID = '${Quote(fixtures.ItemID)}'`, ['ID'], staffUser);
                        Assert(items.Refusal == null && items.Rows.length === 0, `${label} reads 0 OrgA space items`);

                        const chats = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_CHATS_ENTITY, `ID = '${Quote(fixtures.ChatID)}'`, ['ID'], staffUser);
                        Assert(chats.Refusal == null && chats.Rows.length === 0, `${label} reads 0 OrgA space chats`);

                        const convos = await readAs<{ ID: string }>(ctx, 'MJ: Conversations', `ID = '${Quote(fixtures.ConversationID)}'`, ['ID'], staffUser);
                        Assert(convos.Refusal == null && convos.Rows.length === 0, `${label} reads 0 OrgA conversations`);

                        const details = await readAs<{ ID: string }>(ctx, 'MJ: Conversation Details', `ID = '${Quote(fixtures.DetailID)}'`, ['ID'], staffUser);
                        Assert(details.Refusal == null && details.Rows.length === 0, `${label} reads 0 OrgA conversation details`);

                        const notes = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_NOTES_ENTITY, `ID = '${Quote(fixtures.NoteID)}'`, ['ID'], staffUser);
                        Assert(notes.Refusal == null && notes.Rows.length === 0, `${label} reads 0 OrgA space notes`);
                    }
                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            } finally {
                await refreshConversationShares(ctx, system);
            }
        },
    },
    {
        Id: 'cred-isolation.14',
        Name: 'reviewer-a reads the review panel but not the parent application space',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.14 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const { AppSpaceID, PanelSpaceID } = await ensureReviewWorldSpaces(ctx, world, system);
            const reviewerA = world.Review.ReviewerA;

            const panelRead = await readAs<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, `ID = '${Quote(PanelSpaceID)}'`, ['ID'], reviewerA);
            Assert(panelRead.Refusal == null && panelRead.Rows.length === 1, 'ReviewerA reads the review panel space');
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, PanelSpaceID, reviewerA), true, 'ReviewerA loads the review panel space');

            const parentRead = await readAs<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, `ID = '${Quote(AppSpaceID)}'`, ['ID'], reviewerA);
            Assert(parentRead.Refusal == null && parentRead.Rows.length === 0, 'ReviewerA does not read the parent application space');
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, AppSpaceID, reviewerA), false, 'ReviewerA cannot load the parent application space');

            const parentMembers = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_MEMBERS_ENTITY, `SpaceID = '${Quote(AppSpaceID)}'`, ['ID'], reviewerA);
            Assert(parentMembers.Refusal == null && parentMembers.Rows.length === 0, 'ReviewerA reads 0 parent application space members');

            const parentAnchors = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_ANCHORS_ENTITY, `SpaceID = '${Quote(AppSpaceID)}'`, ['ID'], reviewerA);
            Assert(parentAnchors.Refusal == null && parentAnchors.Rows.length === 0, 'ReviewerA reads 0 parent application space anchors');

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const appFixtures = await createSpaceProbeFixtures(ctx, scope, system, AppSpaceID);
                    const panelFixtures = await createSpaceProbeFixtures(ctx, scope, system, PanelSpaceID);

                    // Positive: ReviewerA reaches panel items, notes, chats, conversations, details
                    const panelItems = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_ITEMS_ENTITY, `ID = '${Quote(panelFixtures.ItemID)}'`, ['ID'], reviewerA);
                    Assert(panelItems.Refusal == null && panelItems.Rows.length === 1, 'ReviewerA reads review panel item');
                    const panelChats = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_CHATS_ENTITY, `ID = '${Quote(panelFixtures.ChatID)}'`, ['ID'], reviewerA);
                    Assert(panelChats.Refusal == null && panelChats.Rows.length === 1, 'ReviewerA reads review panel chat');
                    const panelConvos = await readAs<{ ID: string }>(ctx, 'MJ: Conversations', `ID = '${Quote(panelFixtures.ConversationID)}'`, ['ID'], reviewerA);
                    Assert(panelConvos.Refusal == null && panelConvos.Rows.length === 1, `ReviewerA reads review panel conversation (refusal: ${panelConvos.Refusal ?? 'none'}, rows: ${panelConvos.Rows.length})`);

                    // Negative: ReviewerA reads 0 items, notes, chats, conversations, details of parent application space
                    const appItems = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_ITEMS_ENTITY, `ID = '${Quote(appFixtures.ItemID)}'`, ['ID'], reviewerA);
                    Assert(appItems.Refusal == null && appItems.Rows.length === 0, 'ReviewerA reads 0 parent space items');
                    const appNotes = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_NOTES_ENTITY, `ID = '${Quote(appFixtures.NoteID)}'`, ['ID'], reviewerA);
                    Assert(appNotes.Refusal == null && appNotes.Rows.length === 0, 'ReviewerA reads 0 parent space notes');
                    const appChats = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_CHATS_ENTITY, `ID = '${Quote(appFixtures.ChatID)}'`, ['ID'], reviewerA);
                    Assert(appChats.Refusal == null && appChats.Rows.length === 0, 'ReviewerA reads 0 parent space chats');
                    const appConvos = await readAs<{ ID: string }>(ctx, 'MJ: Conversations', `ID = '${Quote(appFixtures.ConversationID)}'`, ['ID'], reviewerA);
                    Assert(appConvos.Refusal == null && appConvos.Rows.length === 0, 'ReviewerA reads 0 parent space conversations');
                    const appDetails = await readAs<{ ID: string }>(ctx, 'MJ: Conversation Details', `ID = '${Quote(appFixtures.DetailID)}'`, ['ID'], reviewerA);
                    Assert(appDetails.Refusal == null && appDetails.Rows.length === 0, 'ReviewerA reads 0 parent space conversation details');

                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            } finally {
                await refreshConversationShares(ctx, system);
            }
        },
    },
    {
        Id: 'cred-isolation.15',
        Name: 'reviewer-b reads only the review-panel spaces of its non-withdrawn assignments; conflicted reads only its own subject\'s application spaces',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.15 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const { AppSpaceID, PanelSpaceID } = await ensureReviewWorldSpaces(ctx, world, system);

            const sysSpaces = await FindRows<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, `ID IN ('${Quote(AppSpaceID)}', '${Quote(PanelSpaceID)}')`, ['ID'], system);
            AssertEqual(sysSpaces.length, 2, 'world spaces exist for system user');

            // Reads follow seats: reviewer-b reads exactly the spaces it holds an Active seat on, and each of those is the
            // review panel (the child of type review-panel of an application space, found by ID) or a team space under it
            // (a team's space is its Review Team row, IS-A) of a non-withdrawn assignment of its own.
            const assignments = await FindRows<{ ApplicationID: string; ReviewTeamID: string | null }>(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ReviewerUserID = '${Quote(world.Review.ReviewerB.ID)}' AND Status <> 'Withdrawn'`,
                ['ApplicationID', 'ReviewTeamID'],
                system,
            );
            const assignedAppIDs = new Set(assignments.map((a) => a.ApplicationID.toLowerCase()));
            const assignedTeamIDs = new Set(assignments.flatMap((a) => (a.ReviewTeamID != null ? [a.ReviewTeamID.toLowerCase()] : [])));
            const sealedTypes = await FindRows<{ ID: string; Code: string }>(
                ctx,
                COLLAB_SPACE_TYPES_ENTITY,
                `Code IN ('review-panel', 'desk-review-team', 'site-visit-team', 'oral-board')`,
                ['ID', 'Code'],
                system,
            );
            AssertEqual(sealedTypes.length, 4, 'the review-panel and three team SpaceTypes exist');
            const panelTypeID = sealedTypes.find((t) => t.Code === 'review-panel')?.ID ?? '';
            const teamTypeIDs = new Set(sealedTypes.filter((t) => t.Code !== 'review-panel').map((t) => t.ID.toLowerCase()));

            const reviewerBSeats = await FindRows<{ SpaceID: string }>(
                ctx,
                COLLAB_SPACE_MEMBERS_ENTITY,
                `UserID = '${Quote(world.Review.ReviewerB.ID)}' AND Status = 'Active'`,
                ['SpaceID'],
                system,
            );
            const expectedReviewerB = new Set<string>(reviewerBSeats.map((m) => m.SpaceID.toLowerCase()));
            if (expectedReviewerB.size > 0) {
                const seatSpaces = await FindRows<{ ID: string; SpaceTypeID: string; ParentID: string | null }>(
                    ctx,
                    COLLAB_SPACES_ENTITY,
                    `ID IN (${[...expectedReviewerB].map((id) => `'${Quote(id)}'`).join(', ')})`,
                    ['ID', 'SpaceTypeID', 'ParentID'],
                    system,
                );
                const parentPanelIDs = [...new Set(seatSpaces.filter((sp) => sp.ParentID != null && teamTypeIDs.has(sp.SpaceTypeID.toLowerCase())).map((sp) => sp.ParentID ?? ''))];
                const parentPanels = parentPanelIDs.length === 0
                    ? []
                    : await FindRows<{ ID: string; ParentID: string | null }>(
                          ctx,
                          COLLAB_SPACES_ENTITY,
                          `ID IN (${parentPanelIDs.map((id) => `'${Quote(id)}'`).join(', ')}) AND SpaceTypeID = '${Quote(panelTypeID)}'`,
                          ['ID', 'ParentID'],
                          system,
                      );
                for (const space of seatSpaces) {
                    const isPanel = UUIDsEqual(space.SpaceTypeID, panelTypeID);
                    const ownApplicationID = isPanel
                        ? space.ParentID
                        : parentPanels.find((p) => space.ParentID != null && UUIDsEqual(p.ID, space.ParentID))?.ParentID ?? null;
                    Assert(
                        isPanel || (teamTypeIDs.has(space.SpaceTypeID.toLowerCase()) && assignedTeamIDs.has(space.ID.toLowerCase())),
                        `${world.Review.ReviewerB.Email} is seated only on review panels and its own teams' spaces (space ${space.ID})`,
                    );
                    Assert(
                        ownApplicationID != null && assignedAppIDs.has(ownApplicationID.toLowerCase()),
                        `${world.Review.ReviewerB.Email}'s seat on space ${space.ID} belongs to an application it is assigned to`,
                    );
                }
                AssertEqual(seatSpaces.length, expectedReviewerB.size, `every space ${world.Review.ReviewerB.Email} is seated on exists`);
            }

            const reviewerB = world.Review.ReviewerB;
            Assert(!expectedReviewerB.has(AppSpaceID.toLowerCase()), 'ReviewerB is not assigned to OrgA world application');
            Assert(!expectedReviewerB.has(PanelSpaceID.toLowerCase()), 'ReviewerB has no seat on OrgA world review panel');

            const reviewerBSpaces = await readAs<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, '', ['ID'], reviewerB);
            Assert(reviewerBSpaces.Refusal == null, `${reviewerB.Email} reads Spaces without error: ${reviewerBSpaces.Refusal ?? ''}`);
            const actualReviewerB = new Set(reviewerBSpaces.Rows.map((r) => r.ID.toLowerCase()));
            const missingPanels = [...expectedReviewerB].filter((id) => !actualReviewerB.has(id));
            const unexpectedSpaces = [...actualReviewerB].filter((id) => !expectedReviewerB.has(id));
            Assert(
                missingPanels.length === 0 && unexpectedSpaces.length === 0,
                `${reviewerB.Email} Space set matches non-withdrawn assigned panels (missing=[${missingPanels.join(',')}], unexpected=[${unexpectedSpaces.join(',')}])`,
            );
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, AppSpaceID, reviewerB), false, `${reviewerB.Email} cannot load OrgA application space`);
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, PanelSpaceID, reviewerB), false, `${reviewerB.Email} cannot load OrgA review panel space`);

            for (const entityName of [COLLAB_SPACE_MEMBERS_ENTITY, COLLAB_SPACE_ANCHORS_ENTITY]) {
                const res = await readAs<{ ID: string; SpaceID: string }>(ctx, entityName, '', ['ID', 'SpaceID'], reviewerB);
                Assert(res.Refusal == null, `${reviewerB.Email} reads ${entityName} without error`);
                const leaked = res.Rows.filter((r) => !expectedReviewerB.has(r.SpaceID.toLowerCase()));
                AssertEqual(leaked.length, 0, `${reviewerB.Email} sees 0 ${entityName} rows outside assigned review panels`);
            }

            // The conflicted reviewer is a contact of a world subject, so it holds client-member seats on that subject's
            // application spaces and reads exactly those (reads follow seats); it holds no seat on a sealed space.
            const conflicted = world.Review.ReviewerConflicted;
            const conflictedSeats = await FindRows<{ SpaceID: string }>(
                ctx,
                COLLAB_SPACE_MEMBERS_ENTITY,
                `UserID = '${Quote(conflicted.ID)}' AND Status = 'Active'`,
                ['SpaceID'],
                system,
            );
            const sealedTypeIDs = new Set(sealedTypes.map((t) => t.ID.toLowerCase()));
            const conflictedSeatSpaces = conflictedSeats.length === 0
                ? []
                : await FindRows<{ ID: string; SpaceTypeID: string }>(
                      ctx,
                      COLLAB_SPACES_ENTITY,
                      `ID IN (${conflictedSeats.map((m) => `'${Quote(m.SpaceID)}'`).join(', ')})`,
                      ['ID', 'SpaceTypeID'],
                      system,
                  );
            Assert(
                conflictedSeatSpaces.every((sp) => !sealedTypeIDs.has(sp.SpaceTypeID.toLowerCase())),
                `${conflicted.Email} holds no seat on a review panel or team space`,
            );
            const conflictedSpaces = await readAs<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, '', ['ID'], conflicted);
            Assert(conflictedSpaces.Refusal == null, `${conflicted.Email} reads Spaces without error: ${conflictedSpaces.Refusal ?? ''}`);
            AssertEqual(
                conflictedSpaces.Rows.map((r) => r.ID.toLowerCase()).sort().join(','),
                conflictedSeats.map((m) => m.SpaceID.toLowerCase()).sort().join(','),
                `${conflicted.Email} reads exactly the spaces it holds a seat on`,
            );
            // The application space is its subject's, so the contact's seat lets it read that space's row (asserted above);
            // the review panel stays sealed from it.
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, PanelSpaceID, conflicted), false, `${conflicted.Email} cannot load OrgA review panel space`);

            const members = await readAs<{ ID: string; SpaceID: string }>(
                ctx,
                COLLAB_SPACE_MEMBERS_ENTITY,
                `SpaceID IN ('${Quote(AppSpaceID)}', '${Quote(PanelSpaceID)}')`,
                ['ID', 'SpaceID'],
                conflicted,
            );
            Assert(members.Refusal == null, `${conflicted.Email} reads Space Members without error: ${members.Refusal ?? ''}`);
            AssertEqual(
                members.Rows.filter((m) => UUIDsEqual(m.SpaceID, PanelSpaceID)).length,
                0,
                `${conflicted.Email} reads no seat of the OrgA review panel`,
            );
            const anchors = await readAs<{ ID: string }>(ctx, COLLAB_SPACE_ANCHORS_ENTITY, `SpaceID IN ('${Quote(AppSpaceID)}', '${Quote(PanelSpaceID)}')`, ['ID'], conflicted);
            Assert(anchors.Refusal == null && anchors.Rows.length === 0, `${conflicted.Email} reads 0 Space Anchors`);
        },
    },
    {
        Id: 'cred-isolation.16',
        Name: "applicant-a reads its own application spaces' Shared band and nothing sealed; committee-a reads no Collaboration entity",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.16 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const collabEntities = ctx.Provider.Entities
                .filter((e) => e.SchemaName === COLLAB_SCHEMA)
                .map((e) => e.Name);
            Assert(collabEntities.length > 0, 'Collaboration entities exist in metadata');
            const quotedCollabEntities = collabEntities.map((n) => `'${Quote(n)}'`).join(', ');

            // Committee and admin roles hold no grant on Collaboration; the applicant role reads Spaces only, through
            // Collaboration's Visible Spaces filter (spec, "Write boundary"), and its user holds Space Participant.
            const noCollabRoles = [COMMITTEE_ROLE, ADMIN_ROLE].map((r) => `'${Quote(r)}'`).join(', ');
            const badGrants = await FindRows<{ Entity: string; RoleName: string }>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `RoleName IN (${noCollabRoles}) AND Entity IN (${quotedCollabEntities})`,
                ['Entity', 'RoleName'],
            );
            AssertEqual(badGrants.length, 0, `no Committee/Admin grants on Collaboration entities: ${badGrants.map((g) => `${g.RoleName} on ${g.Entity}`).join(', ')}`);
            const applicantGrants = await FindRows<{ Entity: string; CanRead: boolean; CanCreate: boolean; CanUpdate: boolean; CanDelete: boolean; ReadRLSFilter: string | null }>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `RoleName = '${Quote(APPLICANT_ROLE)}' AND Entity IN (${quotedCollabEntities})`,
                ['Entity', 'CanRead', 'CanCreate', 'CanUpdate', 'CanDelete', 'ReadRLSFilter'],
            );
            AssertEqual(applicantGrants.length, 1, `the applicant role holds one Collaboration grant: ${applicantGrants.map((g) => g.Entity).join(', ')}`);
            const spacesGrant = applicantGrants[0];
            AssertEqual(spacesGrant.Entity, COLLAB_SPACES_ENTITY, 'the applicant grant is on Spaces');
            Assert(Boolean(spacesGrant.CanRead) && !spacesGrant.CanCreate && !spacesGrant.CanUpdate && !spacesGrant.CanDelete, 'the applicant grant on Spaces is read only');
            AssertEqual(spacesGrant.ReadRLSFilter, 'Collaboration: Visible Spaces', 'the applicant reads Spaces through Visible Spaces');

            const noCollabAppRoles = [APPLICANT_ROLE, COMMITTEE_ROLE, ADMIN_ROLE].map((r) => `'${Quote(r)}'`).join(', ');
            const noCollabAppGrants = await FindRows<{ Role: string }>(
                ctx,
                APPLICATION_ROLES_ENTITY,
                `Application = 'Collaboration' AND Role IN (${noCollabAppRoles})`,
                ['Role'],
            );
            AssertEqual(noCollabAppGrants.length, 0, `no Applicant/Committee/Admin access to Collaboration application: ${noCollabAppGrants.map((g) => g.Role).join(', ')}`);

            const applicant = world.ApplicantA;
            const participant = await FindRows<{ ID: string }>(
                ctx,
                USER_ROLES_ENTITY,
                `UserID = '${Quote(applicant.ID)}' AND Role = '${Quote(SPACE_PARTICIPANT_ROLE)}'`,
                ['ID'],
                system,
            );
            AssertEqual(participant.length, 1, `${applicant.Email} holds the ${SPACE_PARTICIPANT_ROLE} role`);

            // Its own applications: those of every subject it is a contact of. Each is its own space (IS-A).
            const contactOf = await FindRows<{ SubjectID: string }>(ctx, CredentialingEntity.SubjectContact, `UserID = '${Quote(applicant.ID)}'`, ['SubjectID'], system);
            Assert(contactOf.length > 0, `${applicant.Email} is a contact of a subject`);
            const ownApps = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Application,
                `SubjectID IN (${contactOf.map((c) => `'${Quote(c.SubjectID)}'`).join(', ')})`,
                ['ID'],
                system,
            );
            Assert(ownApps.length > 0, `${applicant.Email}'s subjects have applications`);
            const ownAppIDs = new Set(ownApps.map((a) => a.ID.toLowerCase()));

            const readSpaces = await readAs<{ ID: string }>(ctx, COLLAB_SPACES_ENTITY, '', ['ID'], applicant);
            Assert(readSpaces.Refusal == null, `${applicant.Email} reads Spaces: ${readSpaces.Refusal ?? ''}`);
            const readIDs = new Set(readSpaces.Rows.map((r) => r.ID.toLowerCase()));
            const missing = [...ownAppIDs].filter((id) => !readIDs.has(id));
            const foreign = [...readIDs].filter((id) => !ownAppIDs.has(id));
            Assert(missing.length === 0, `${applicant.Email} reads its own application spaces (missing=[${missing.join(',')}])`);
            Assert(foreign.length === 0, `${applicant.Email} reads no panel, team space or other subject's space (unexpected=[${foreign.join(',')}])`);

            const { AppSpaceID, PanelSpaceID } = await ensureReviewWorldSpaces(ctx, world, system);
            AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, PanelSpaceID, applicant), false, `${applicant.Email} cannot load a review panel space`);
            if (!ownAppIDs.has(AppSpaceID.toLowerCase())) {
                AssertEqual(await loadsAs(ctx, COLLAB_SPACES_ENTITY, AppSpaceID, applicant), false, `${applicant.Email} cannot load another subject's application space`);
            }

            // Items: the Shared band of its own application spaces only, never a Team-band item.
            const items = await readAs<{ ID: string; SpaceID: string; Band: string }>(ctx, COLLAB_SPACE_ITEMS_ENTITY, '', ['ID', 'SpaceID', 'Band'], applicant);
            Assert(items.Refusal == null, `${applicant.Email} reads Space Items: ${items.Refusal ?? ''}`);
            AssertEqual(items.Rows.filter((r) => r.Band !== 'Shared').length, 0, `${applicant.Email} reads no Team-band item`);
            AssertEqual(items.Rows.filter((r) => !ownAppIDs.has(r.SpaceID.toLowerCase())).length, 0, `${applicant.Email} reads no item outside its own application spaces`);

            // Seats: none outside its own application spaces, so no seat of a sealed space.
            const seats = await readAs<{ ID: string; SpaceID: string }>(ctx, COLLAB_SPACE_MEMBERS_ENTITY, '', ['ID', 'SpaceID'], applicant);
            Assert(seats.Refusal == null, `${applicant.Email} reads Space Members: ${seats.Refusal ?? ''}`);
            AssertEqual(seats.Rows.filter((r) => !ownAppIDs.has(r.SpaceID.toLowerCase())).length, 0, `${applicant.Email} reads no seat outside its own application spaces`);

            await expectReadsNothing(ctx, world.Review.CommitteeMemberA, collabEntities, true, 'CommitteeMemberA (Collaboration)');
            await expectReadsNothing(ctx, world.Review.SignatoryA, collabEntities, true, 'SignatoryA (Collaboration)');
            await expectReadsNothing(ctx, world.Admin, collabEntities, true, 'Admin (Collaboration)');
        },
    },
    {
        Id: 'cred-isolation.17',
        Name: 'staff-b reads no org A accreditation entity; applicant and committee roles read none of them, reviewers only the review teams whose spaces they reach',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.17 requires the server-side OperationWrite writer');

            const newEntities: readonly string[] = [
                CredentialingEntity.ReviewTeam,
                CredentialingEntity.SiteVisit,
                CredentialingEntity.SiteVisitInterview,
                CredentialingEntity.TeamReport,
                CredentialingEntity.TeamReportFinding,
                CredentialingEntity.ReportResponse,
                CredentialingEntity.ProgramOutcome,
                CredentialingEntity.DecisionCondition,
                CredentialingEntity.DecisionConditionStandard,
                CredentialingEntity.ApplicationStandardScope,
                CredentialingEntity.DecisionScope,
                CredentialingEntity.CredentialScope,
            ];
            const quotedEntities = newEntities.map((n) => `'${Quote(n)}'`).join(', ');
            const noGrantRoles = [UI_ROLE, ...EXTERNAL_ROLES, ADMIN_ROLE].map((r) => `'${Quote(r)}'`).join(', ');
            // A review team is an IS-A space: a reviewer opening their own team space reads its Review Teams row, through
            // the same "Collaboration: Visible Spaces" reach that governs the space itself, and holds no other grant here.
            const reviewerTeamGrant =
                `NOT (RoleName = '${Quote(REVIEWER_ROLE)}' AND Entity = '${Quote(CredentialingEntity.ReviewTeam)}' AND CanRead = 1 AND CanCreate = 0 ` +
                `AND CanUpdate = 0 AND CanDelete = 0 AND ReadRLSFilter = '${Quote(VISIBLE_SPACES_FILTER)}')`;
            const badPermissions = await FindRows<{ Entity: string; RoleName: string }>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `RoleName IN (${noGrantRoles}) AND Entity IN (${quotedEntities}) AND ${reviewerTeamGrant}`,
                ['Entity', 'RoleName'],
            );
            AssertEqual(
                badPermissions.length,
                0,
                `unexpected permissions on accreditation entities: ${badPermissions.map((p) => `${p.RoleName} on ${p.Entity}`).join(', ')}`,
            );

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            const system = writer.WriterUser();
            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                    const appID = world.Review.InReviewApplicationID;
                    const standard = world.ReviewProgram.Sections[0].Standards[0];

                    const team = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewTeamEntity>(CredentialingEntity.ReviewTeam, system);
                    team.NewRecord();
                    team.ApplicationID = appID;
                    team.Kind = 'Site Visit';
                    team.Name = `Isolation Visit ${hex}`;
                    await scope.Save(team);

                    const visit = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSiteVisitEntity>(CredentialingEntity.SiteVisit, system);
                    visit.NewRecord();
                    visit.ApplicationID = appID;
                    visit.ReviewTeamID = team.ID;
                    visit.StartsAt = new Date('2027-03-01T10:00:00Z');
                    visit.EndsAt = new Date('2027-03-02T10:00:00Z');
                    visit.Format = 'On Site';
                    await scope.Save(visit);

                    const interview = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                        CredentialingEntity.SiteVisitInterview,
                        system,
                    );
                    interview.NewRecord();
                    interview.ApplicationID = appID;
                    interview.ReviewTeamID = team.ID;
                    interview.StandardID = standard.ID;
                    interview.PersonName = 'Isolation Person';
                    interview.PersonEmail = `isolation-${hex}@example.test`;
                    interview.DueAt = new Date('2027-03-01T10:00:00Z');
                    await scope.Save(interview);

                    const report = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingTeamReportEntity>(CredentialingEntity.TeamReport, system);
                    report.NewRecord();
                    report.ApplicationID = appID;
                    report.ReviewTeamID = team.ID;
                    report.Body = 'Isolation report body.';
                    await scope.Save(report);

                    const obs = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    obs.NewRecord();
                    obs.ApplicationID = appID;
                    obs.StandardID = standard.ID;
                    obs.AuthorType = 'Human';
                    obs.AuthorUserID = world.Review.ReviewerA.ID;
                    obs.ObservationType = 'Finding';
                    obs.Severity = 'Low';
                    obs.Body = 'Isolation observation.';
                    obs.Lane = 'Internal';
                    obs.Status = 'Open';
                    await scope.Save(obs);

                    const finding = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingTeamReportFindingEntity>(
                        CredentialingEntity.TeamReportFinding,
                        system,
                    );
                    finding.NewRecord();
                    finding.TeamReportID = report.ID;
                    finding.ReviewObservationID = obs.ID;
                    finding.Sequence = 1;
                    await scope.Save(finding);

                    const response = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReportResponseEntity>(
                        CredentialingEntity.ReportResponse,
                        system,
                    );
                    response.NewRecord();
                    response.TeamReportID = report.ID;
                    response.ApplicationID = appID;
                    response.Body = 'Isolation response.';
                    response.SubmittedByUserID = world.ApplicantA.ID;
                    response.SubmittedAt = new Date();
                    await scope.Save(response);

                    const outcome = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramOutcomeEntity>(
                        CredentialingEntity.ProgramOutcome,
                        system,
                    );
                    outcome.NewRecord();
                    outcome.ProgramID = world.ReviewProgram.Program.ID;
                    outcome.Code = `iso-${hex}`;
                    outcome.Label = 'Isolation Outcome';
                    outcome.Disposition = 'Approved';
                    outcome.Standing = 'Full';
                    outcome.Sequence = 99;
                    await scope.Save(outcome);

                    const decision = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(CredentialingEntity.Decision, system);
                    decision.NewRecord();
                    decision.ApplicationID = appID;
                    decision.Status = 'Draft';
                    await scope.Save(decision);

                    const condition = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionEntity>(
                        CredentialingEntity.DecisionCondition,
                        system,
                    );
                    condition.NewRecord();
                    condition.DecisionID = decision.ID;
                    condition.Sequence = 1;
                    condition.Body = 'Isolation condition.';
                    condition.DueOn = new Date('2027-07-01T00:00:00Z');
                    await scope.Save(condition);

                    const condStd = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionStandardEntity>(
                        CredentialingEntity.DecisionConditionStandard,
                        system,
                    );
                    condStd.NewRecord();
                    condStd.DecisionConditionID = condition.ID;
                    condStd.StandardLineageKey = standard.LineageKey;
                    await scope.Save(condStd);

                    const appScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationStandardScopeEntity>(
                        CredentialingEntity.ApplicationStandardScope,
                        system,
                    );
                    appScope.NewRecord();
                    appScope.ApplicationID = appID;
                    appScope.StandardID = standard.ID;
                    await scope.Save(appScope);

                    const decisionScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionScopeEntity>(
                        CredentialingEntity.DecisionScope,
                        system,
                    );
                    decisionScope.NewRecord();
                    decisionScope.DecisionID = decision.ID;
                    decisionScope.OrganizationID = world.OrgA.OrganizationID;
                    decisionScope.Label = 'Org A site';
                    await scope.Save(decisionScope);

                    const cred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                    cred.NewRecord();
                    cred.SubjectID = decision.SubjectID;
                    cred.ProgramID = world.ReviewProgram.Program.ID;
                    cred.CredentialNumber = `ISO-${hex.toUpperCase()}`;
                    cred.SequenceNumber = 900002;
                    cred.VersionLabel = '2027';
                    cred.Status = 'Active';
                    cred.IssuedOn = new Date('2026-01-01T00:00:00Z');
                    cred.ExpiresOn = new Date('2029-01-01T00:00:00Z');
                    cred.IssuingSource = 'Application';
                    await scope.Save(cred);

                    const credScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialScopeEntity>(
                        CredentialingEntity.CredentialScope,
                        system,
                    );
                    credScope.NewRecord();
                    credScope.CredentialID = cred.ID;
                    credScope.OrganizationID = world.OrgA.OrganizationID;
                    credScope.Label = 'Org A site';
                    await scope.Save(credScope);

                    const createdIDs = new Map<string, string>([
                        [CredentialingEntity.ReviewTeam, team.ID],
                        [CredentialingEntity.SiteVisit, visit.ID],
                        [CredentialingEntity.SiteVisitInterview, interview.ID],
                        [CredentialingEntity.TeamReport, report.ID],
                        [CredentialingEntity.TeamReportFinding, finding.ID],
                        [CredentialingEntity.ReportResponse, response.ID],
                        [CredentialingEntity.ProgramOutcome, outcome.ID],
                        [CredentialingEntity.DecisionCondition, condition.ID],
                        [CredentialingEntity.DecisionConditionStandard, condStd.ID],
                        [CredentialingEntity.ApplicationStandardScope, appScope.ID],
                        [CredentialingEntity.DecisionScope, decisionScope.ID],
                        [CredentialingEntity.CredentialScope, credScope.ID],
                    ]);

                    for (const entityName of newEntities) {
                        const createdID = createdIDs.get(entityName);
                        Assert(createdID != null, `created ID for ${entityName}`);
                        const rowFilter = `ID = '${Quote(createdID)}'`;
                        const staffAOutcome = await readAs<{ ID: string }>(ctx, entityName, rowFilter, ['ID'], world.StaffA);
                        Assert(staffAOutcome.Refusal == null, `StaffA reads ${entityName}: ${staffAOutcome.Refusal ?? 'ok'}`);
                        AssertEqual(staffAOutcome.Rows.length, 1, `StaffA sees OrgA ${entityName}`);

                        const staffBOutcome = await readAs<{ ID: string }>(ctx, entityName, rowFilter, ['ID'], world.StaffB);
                        Assert(staffBOutcome.Refusal == null, `StaffB filtered read of ${entityName} succeeds`);
                        AssertEqual(staffBOutcome.Rows.length, 0, `StaffB sees zero OrgA ${entityName} rows`);

                        const staffNoneOutcome = await readAs<{ ID: string }>(ctx, entityName, rowFilter, ['ID'], world.StaffNoMembership);
                        Assert(staffNoneOutcome.Refusal == null, `StaffNoMembership filtered read of ${entityName} succeeds`);
                        AssertEqual(staffNoneOutcome.Rows.length, 0, `StaffNoMembership sees zero ${entityName} rows`);
                    }

                    await expectReadsNothing(ctx, world.ApplicantA, newEntities, true, 'ApplicantA');
                    await expectReadsNothing(ctx, world.Review.ReviewerA, newEntities.filter((n) => n !== CredentialingEntity.ReviewTeam), true, 'ReviewerA');
                    await expectReviewTeamsWithinSpaceReach(ctx, world.Review.ReviewerA, team.ID, 'ReviewerA');
                    await expectReadsNothing(ctx, world.Review.CommitteeMemberA, newEntities, true, 'CommitteeMemberA');
                    await expectReadsNothing(ctx, world.UIOnly, newEntities, true, 'UIOnly');
                    await expectReadsNothing(ctx, world.Admin, newEntities, true, 'Admin');

                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            }
        },
    },
    {
        Id: 'cred-isolation.18',
        Name: 'public verification reads only by token as the system user, returns only the FR-12.6 whitelist, and passes ReviewerLabels.Scan with no answer text',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            const unknownRoute = new VerificationRoute();
            const unknownJson = await unknownRoute.Verify('0'.repeat(64), { WantsJson: true });
            AssertEqual(unknownJson.Status, 404, 'unknown token JSON 404');
            AssertEqual(JSON.parse(unknownJson.Body).Message, PUBLIC_VERIFICATION_NOT_FOUND_REASON, 'unknown token sentence');
            const unknownHtml = await unknownRoute.Verify('0'.repeat(64), { WantsJson: false });
            AssertEqual(unknownHtml.Status, 404, 'unknown token HTML 404');
            Assert(unknownHtml.Body.includes(PUBLIC_VERIFICATION_NOT_FOUND_REASON), 'unknown HTML sentence');

            if (writer == null) {
                return;
            }

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            const system = writer.WriterUser();
            const secretAnswer = `Confidential applicant response ${randomUUID()}`;
            const secretObservation = `Internal reviewer finding ${randomUUID()}`;
            const secretLetter = `Private decision letter narrative ${randomUUID()}`;
            const token = Array.from({ length: 64 }, (_, i) => ((i * 7 + 3) % 16).toString(16)).join('');

            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                    const appID = world.Review.InReviewApplicationID;
                    const standard = world.ReviewProgram.Sections[0].Standards[0];

                    const existingResponses = await FindRows<{ ID: string }>(
                        ctx,
                        CredentialingEntity.StandardResponse,
                        `ApplicationID = '${Quote(appID)}' AND StandardID = '${Quote(standard.ID)}'`,
                        ['ID'],
                        system,
                    );
                    const response = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardResponseEntity>(
                        CredentialingEntity.StandardResponse,
                        system,
                    );
                    if (existingResponses.length > 0) {
                        Assert(await response.InnerLoad(CompositeKey.FromID(existingResponses[0].ID)), 'load existing StandardResponse');
                    } else {
                        response.NewRecord();
                        response.ApplicationID = appID;
                        response.StandardID = standard.ID;
                        response.Status = 'Confirmed';
                        response.AuthorType = 'Human';
                    }
                    response.ResponseText = secretAnswer;
                    await scope.Save(response);

                    const obs = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    obs.NewRecord();
                    obs.ApplicationID = appID;
                    obs.StandardID = standard.ID;
                    obs.AuthorType = 'Human';
                    obs.AuthorUserID = world.Review.ReviewerA.ID;
                    obs.ObservationType = 'Finding';
                    obs.Severity = 'High';
                    obs.Body = secretObservation;
                    obs.Lane = 'Internal';
                    obs.Status = 'Open';
                    await scope.Save(obs);

                    const decision = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(CredentialingEntity.Decision, system);
                    decision.NewRecord();
                    decision.ApplicationID = appID;
                    decision.Status = 'Draft';
                    decision.Outcome = 'Approved';
                    decision.LetterText = secretLetter;
                    await scope.Save(decision);

                    const cred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                    cred.NewRecord();
                    cred.SubjectID = decision.SubjectID;
                    cred.ProgramID = world.ReviewProgram.Program.ID;
                    cred.IssuingApplicationID = appID;
                    cred.CredentialNumber = `PUB-${hex.toUpperCase()}`;
                    cred.SequenceNumber = 900009;
                    cred.VersionLabel = '2027';
                    cred.Status = 'Active';
                    cred.IssuedOn = new Date('2026-01-01T00:00:00Z');
                    cred.ExpiresOn = new Date('2029-01-01T00:00:00Z');
                    cred.IssuingSource = 'Application';
                    cred.VerificationToken = token;
                    await scope.Save(cred);

                    const dbReader = new DatabaseVerificationDataReader();
                    const projected = await dbReader.ReadByToken(ctx.Provider, token);
                    Assert(projected != null, 'DatabaseVerificationDataReader reads the credential by token');
                    Assert(PublicVerificationRules.IsValidTokenFormat(token), 'token matches format');

                    const txRoute = new VerificationRoute({
                        ReadByToken: (_p, t) => dbReader.ReadByToken(ctx.Provider, t),
                    });
                    const jsonReply = await txRoute.Verify(token, { WantsJson: true });
                    AssertEqual(jsonReply.Status, 200, 'JSON 200');
                    const parsed = JSON.parse(jsonReply.Body) as Record<string, unknown>;
                    AssertEqual(Object.keys(parsed).sort().join(','), [...PUBLIC_VERIFICATION_KEYS].sort().join(','), 'JSON has only FR-12.6 whitelist');

                    const htmlReply = await txRoute.Verify(token, { WantsJson: false });
                    AssertEqual(htmlReply.Status, 200, 'HTML 200');

                    const forbidden = [
                        world.StaffA.ID,
                        world.StaffA.Email,
                        `${world.StaffA.FirstName} ${world.StaffA.LastName}`,
                        world.Review.ReviewerA.ID,
                        world.Review.ReviewerA.Email,
                        `${world.Review.ReviewerA.FirstName} ${world.Review.ReviewerA.LastName}`,
                        world.Review.CommitteeMemberA.ID,
                        world.Review.CommitteeMemberA.Email,
                        `${world.Review.CommitteeMemberA.FirstName} ${world.Review.CommitteeMemberA.LastName}`,
                        world.Admin.ID,
                        world.Admin.Email,
                        `${world.Admin.FirstName} ${world.Admin.LastName}`,
                        secretAnswer,
                        secretObservation,
                        secretLetter,
                    ].filter((s): s is string => s != null && s.trim().length > 2);

                    AssertEqual(ReviewerLabels.Scan(parsed, forbidden).length, 0, 'JSON passes ReviewerLabels.Scan and excludes application text');
                    AssertEqual(ReviewerLabels.Scan(htmlReply.Body, forbidden).length, 0, 'HTML passes ReviewerLabels.Scan and excludes application text');

                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            }
        },
    },
    {
        Id: 'cred-isolation.19',
        Name: 'Forms Automation Runner reads only intake-linked Programs and Program Versions, reads no other Credentialing entity, and holds filtered Create on Subjects/Contacts/Applications only',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.19 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const runner = await LoadUserInfo(ctx, 'forms-automation@localhost.invalid');
            const FORMS_RUNNER_ROLE = 'Forms Automation Runner';

            const credEntities = ctx.Provider.Entities
                .filter((e) => e.SchemaName === APP_SCHEMA)
                .map((e) => e.Name);
            const allowedRead = new Set<string>([CredentialingEntity.Program, CredentialingEntity.ProgramVersion]);
            const allowedCreate = new Set<string>([
                CredentialingEntity.Subject,
                CredentialingEntity.SubjectContact,
                CredentialingEntity.Application,
            ]);

            const perms = await FindRows<{
                Entity: string;
                CanRead: boolean;
                CanCreate: boolean;
                CanUpdate: boolean;
                CanDelete: boolean;
                ReadRLSFilterID: string | null;
                CreateRLSFilterID: string | null;
            }>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `RoleName = '${Quote(FORMS_RUNNER_ROLE)}' AND Entity IN (${credEntities.map((n) => `'${Quote(n)}'`).join(', ')})`,
                ['Entity', 'CanRead', 'CanCreate', 'CanUpdate', 'CanDelete', 'ReadRLSFilterID', 'CreateRLSFilterID'],
            );

            for (const p of perms) {
                Assert(!p.CanUpdate && !p.CanDelete, `${FORMS_RUNNER_ROLE} holds no Update/Delete on ${p.Entity}`);
                if (p.CanRead) {
                    Assert(allowedRead.has(p.Entity), `${FORMS_RUNNER_ROLE} CanRead only on Programs/ProgramVersions (got ${p.Entity})`);
                    Assert(p.ReadRLSFilterID != null, `${FORMS_RUNNER_ROLE} Read on ${p.Entity} is row-filtered`);
                }
                if (p.CanCreate) {
                    Assert(allowedCreate.has(p.Entity), `${FORMS_RUNNER_ROLE} CanCreate only on Subject/Contact/Application (got ${p.Entity})`);
                    Assert(p.CreateRLSFilterID != null, `${FORMS_RUNNER_ROLE} Create on ${p.Entity} is row-filtered`);
                }
            }
            for (const entityName of allowedRead) {
                Assert(perms.some((p) => p.Entity === entityName && p.CanRead), `${FORMS_RUNNER_ROLE} holds Read on ${entityName}`);
            }
            for (const entityName of allowedCreate) {
                Assert(perms.some((p) => p.Entity === entityName && p.CanCreate), `${FORMS_RUNNER_ROLE} holds Create on ${entityName}`);
            }

            // Negative read probe: runner reads nothing on every other Credentialing entity.
            const deniedReadEntities = credEntities.filter((n) => !allowedRead.has(n));
            await expectReadsNothing(ctx, runner, deniedReadEntities, true, 'FormsAutomationRunner');

            // Filtered Read probe: runner sees zero versions/programs without IntakeFormID, and sees one with IntakeFormID.
            const nonIntakeVersions = await readAs<{ ID: string; IntakeFormID: string | null }>(
                ctx,
                CredentialingEntity.ProgramVersion,
                `ID = '${Quote(world.SampleProgram.Version.ID)}'`,
                ['ID', 'IntakeFormID'],
                runner,
            );
            Assert(nonIntakeVersions.Refusal == null && nonIntakeVersions.Rows.length === 0, 'runner reads 0 non-intake ProgramVersions');

            const nonIntakePrograms = await readAs<{ ID: string }>(
                ctx,
                CredentialingEntity.Program,
                `ID = '${Quote(world.SampleProgram.Program.ID)}'`,
                ['ID'],
                runner,
            );
            Assert(nonIntakePrograms.Refusal == null && nonIntakePrograms.Rows.length === 0, 'runner reads 0 non-intake Programs');

            // Direct entity saves outside OperationWrite are refused for runner (even on OrgA).
            const directSubject = await newRecordAs<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, runner, (sub) => {
                sub.AccreditingOrganizationID = world.OrgA.ID;
                sub.SubjectType = 'Person';
                sub.DisplayName = `Runner Bypass ${randomUUID().slice(0, 8)}`;
                sub.PrimaryEmail = 'runner.bypass@example.test';
                sub.Status = 'Active';
            });
            await refusedSave(directSubject, 'runner direct Subject save');

            const directApp = await newRecordAs<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, runner, (app) => {
                app.SubjectID = world.Applicants.SubjectOne.ID;
                app.ProgramVersionID = world.SampleProgram.Version.ID;
                app.Status = 'Draft';
                app.Kind = 'Initial';
                app.IsHistorical = false;
            });
            await refusedSave(directApp, 'runner direct Application save');

            void system;
        },
    },
    {
        Id: 'cred-isolation.20',
        Name: 'Credentialing Staff reads only their organization forms; other roles read none',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.20 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const FORMS_ENTITY = 'MJ_BizApps_Forms: Forms';

            const staffPerm = await FindRows<{ CanRead: boolean; CanCreate: boolean; CanUpdate: boolean; CanDelete: boolean; ReadRLSFilterID: string | null }>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `RoleName = '${Quote(STAFF_ROLE)}' AND Entity = '${Quote(FORMS_ENTITY)}'`,
                ['CanRead', 'CanCreate', 'CanUpdate', 'CanDelete', 'ReadRLSFilterID'],
            );
            AssertEqual(staffPerm.length, 1, 'Credentialing Staff has one permission row on MJ_BizApps_Forms: Forms');
            Assert(
                staffPerm[0].CanRead && !staffPerm[0].CanCreate && !staffPerm[0].CanUpdate && !staffPerm[0].CanDelete && staffPerm[0].ReadRLSFilterID != null,
                'Credentialing Staff has Read-only with RLS filter on MJ_BizApps_Forms: Forms',
            );

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }
            try {
                await writer.Run(ctx.Provider, async () => {
                    const h = randomUUID().replace(/-/g, '').slice(0, 8);
                    const formA = await ctx.Provider.GetEntityObject<mjBizAppsFormsFormEntity>(FORMS_ENTITY, system);
                    formA.NewRecord();
                    formA.Name = `OrgA Form ${h}`;
                    formA.Status = 'Draft';
                    formA.OwnerUserID = world.StaffA.ID;
                    formA.IsTemplate = false;
                    await RequireSave(formA, 'scratch OrgA form');

                    const formB = await ctx.Provider.GetEntityObject<mjBizAppsFormsFormEntity>(FORMS_ENTITY, system);
                    formB.NewRecord();
                    formB.Name = `OrgB Form ${h}`;
                    formB.Status = 'Draft';
                    formB.OwnerUserID = world.StaffB.ID;
                    formB.IsTemplate = false;
                    await RequireSave(formB, 'scratch OrgB form');

                    const aReadsA = await readAs<{ ID: string }>(ctx, FORMS_ENTITY, `ID = '${Quote(formA.ID)}'`, ['ID'], world.StaffA);
                    Assert(aReadsA.Refusal == null && aReadsA.Rows.length === 1, 'StaffA reads OrgA form');

                    const aReadsB = await readAs<{ ID: string }>(ctx, FORMS_ENTITY, `ID = '${Quote(formB.ID)}'`, ['ID'], world.StaffA);
                    Assert(aReadsB.Refusal == null && aReadsB.Rows.length === 0, 'StaffA reads 0 OrgB forms');

                    const bReadsA = await readAs<{ ID: string }>(ctx, FORMS_ENTITY, `ID = '${Quote(formA.ID)}'`, ['ID'], world.StaffB);
                    Assert(bReadsA.Refusal == null && bReadsA.Rows.length === 0, 'StaffB reads 0 OrgA forms');

                    const noneReadsA = await readAs<{ ID: string }>(ctx, FORMS_ENTITY, `ID = '${Quote(formA.ID)}'`, ['ID'], world.StaffNoMembership);
                    Assert(noneReadsA.Refusal == null && noneReadsA.Rows.length === 0, 'StaffNoMembership reads 0 forms');

                    await expectReadsNothing(ctx, world.ApplicantA, [FORMS_ENTITY], true, 'ApplicantA (Forms)');
                    await expectReadsNothing(ctx, world.Review.ReviewerA, [FORMS_ENTITY], true, 'ReviewerA (Forms)');
                    await expectReadsNothing(ctx, world.Review.CommitteeMemberA, [FORMS_ENTITY], true, 'CommitteeMemberA (Forms)');
                    await expectReadsNothing(ctx, world.Admin, [FORMS_ENTITY], true, 'Admin (Forms)');

                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            }
        },
    },
    {
        Id: 'cred-isolation.21',
        Name: 'program-scoped staff read Accredited Credentials; UI, applicant, reviewer, committee, admin, automation and intake runner read nothing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const writer = GetApplicantWorldWriter();
            Assert(writer != null, 'cred-isolation.21 requires the server-side OperationWrite writer');
            const system = writer.WriterUser();
            const REGISTRY_ENTITY = CredentialingEntity.AccreditedCredential;

            const perms = await FindRows<PermissionRow>(
                ctx,
                ENTITY_PERMISSIONS_ENTITY,
                `Entity = '${Quote(REGISTRY_ENTITY)}'`,
                [
                    'ID',
                    'EntityID',
                    'Entity',
                    'RoleName',
                    'Type',
                    'CanRead',
                    'CanCreate',
                    'CanUpdate',
                    'CanDelete',
                    'ReadRLSFilterID',
                    'CreateRLSFilterID',
                    'UpdateRLSFilterID',
                    'DeleteRLSFilterID',
                ],
            );


            const staffPerm = perms.find((p) => p.RoleName === STAFF_ROLE);
            Assert(
                staffPerm != null &&
                    staffPerm.CanRead &&
                    !staffPerm.CanCreate &&
                    !staffPerm.CanUpdate &&
                    !staffPerm.CanDelete &&
                    staffPerm.ReadRLSFilterID != null,
                'Credentialing Staff holds filtered Read-only on Accredited Credentials',
            );

            const forbiddenRoles = new Set<string>([
                UI_ROLE,
                APPLICANT_ROLE,
                REVIEWER_ROLE,
                COMMITTEE_ROLE,
                ADMIN_ROLE,
                'Credentialing Automation',
                'Forms Automation Runner',
            ]);
            for (const p of perms) {
                Assert(!forbiddenRoles.has(p.RoleName), `role ${p.RoleName} holds no permission on Accredited Credentials`);
            }

            class RolledBack extends Error {
                constructor() {
                    super('Isolation probe rolls back.');
                }
            }

            try {
                await writer.Run(ctx.Provider, async (scope) => {
                    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                    const peopleEntity = ctx.Provider.EntityByName(COMMON_PEOPLE_ENTITY);
                    Assert(peopleEntity != null, 'Common People entity exists');
                    const people = await FindRows<{ ID: string }>(ctx, COMMON_PEOPLE_ENTITY, '', ['ID'], system);
                    Assert(people.length > 0, 'at least one Common Person exists');

                    const progA = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                    progA.NewRecord();
                    progA.AccreditingOrganizationID = world.OrgA.ID;
                    progA.Name = `Registry Iso OrgA ${hex}`;
                    progA.ProgramType = 'Certification';
                    progA.SubjectType = 'Person';
                    progA.SubjectNoun = 'professional';
                    progA.CredentialPrefix = `RIA${hex.toUpperCase()}`;
                    progA.Status = 'Active';
                    await scope.Save(progA);

                    const subjA = await ctx.Provider.GetEntityObject<{
                        ID: string;
                        AccreditingOrganizationID: string;
                        SubjectType: string;
                        DisplayName: string;
                        PrimaryEmail: string;
                        Status: string;
                        PartyEntityID: string | null;
                        PartyRecordID: string | null;
                    } & BaseEntity>(CredentialingEntity.Subject, system);
                    subjA.NewRecord();
                    subjA.AccreditingOrganizationID = world.OrgA.ID;
                    subjA.SubjectType = 'Person';
                    subjA.DisplayName = `Registry Iso SubjA ${hex}`;
                    subjA.PrimaryEmail = `reg-iso-a-${hex}@example.test`;
                    subjA.Status = 'Active';
                    subjA.PartyEntityID = peopleEntity.ID;
                    subjA.PartyRecordID = people[0].ID;
                    await scope.Save(subjA);

                    const credA = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                    credA.NewRecord();
                    credA.SubjectID = subjA.ID;
                    credA.ProgramID = progA.ID;
                    credA.CredentialNumber = `RIA-${hex.toUpperCase()}`;
                    credA.SequenceNumber = 920001;
                    credA.VersionLabel = '2027';
                    credA.Status = 'Active';
                    credA.IssuedOn = new Date('2026-01-01T00:00:00Z');
                    credA.ExpiresOn = new Date('2029-01-01T00:00:00Z');
                    credA.IssuingSource = 'Application';
                    await scope.Save(credA);

                    const rowFilter = `ID = '${Quote(credA.ID)}'`;
                    const staffAOutcome = await readAs<{ ID: string }>(ctx, REGISTRY_ENTITY, rowFilter, ['ID'], world.StaffA);
                    Assert(staffAOutcome.Refusal == null && staffAOutcome.Rows.length === 1, 'StaffA reads OrgA registry row');

                    await expectReadsNothing(ctx, world.UIOnly, [REGISTRY_ENTITY], true, 'UIOnly (Registry)');

                    const staffBOutcome = await readAs<{ ID: string }>(ctx, REGISTRY_ENTITY, rowFilter, ['ID'], world.StaffB);
                    Assert(staffBOutcome.Refusal == null && staffBOutcome.Rows.length === 0, 'StaffB reads 0 OrgA registry rows');

                    const staffNoneOutcome = await readAs<{ ID: string }>(ctx, REGISTRY_ENTITY, rowFilter, ['ID'], world.StaffNoMembership);
                    Assert(staffNoneOutcome.Refusal == null && staffNoneOutcome.Rows.length === 0, 'StaffNoMembership reads 0 registry rows');

                    await expectReadsNothing(ctx, world.ApplicantA, [REGISTRY_ENTITY], true, 'ApplicantA (Registry)');
                    await expectReadsNothing(ctx, world.Review.ReviewerA, [REGISTRY_ENTITY], true, 'ReviewerA (Registry)');
                    await expectReadsNothing(ctx, world.Review.CommitteeMemberA, [REGISTRY_ENTITY], true, 'CommitteeMemberA (Registry)');
                    await expectReadsNothing(ctx, world.Admin, [REGISTRY_ENTITY], true, 'Admin (Registry)');

                    const automationUser = await LoadUserInfo(ctx, CREDENTIALING_AUTOMATION_USER_EMAIL);
                    await expectReadsNothing(ctx, automationUser, [REGISTRY_ENTITY], true, 'CredentialingAutomation (Registry)');
                    const formsRunner = await LoadUserInfo(ctx, 'forms-automation@localhost.invalid');
                    await expectReadsNothing(ctx, formsRunner, [REGISTRY_ENTITY], true, 'FormsAutomationRunner (Registry)');

                    throw new RolledBack();
                });
            } catch (err: unknown) {
                if (!(err instanceof RolledBack)) {
                    throw err;
                }
            }
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
