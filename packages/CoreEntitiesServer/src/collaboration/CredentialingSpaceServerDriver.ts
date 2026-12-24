import { type IEntityDataProvider, type IMetadataProvider, RunView, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { type EffectiveSpaceRules } from '@mj-biz-apps/collaboration-core';
import {
    type AgentContextParams,
    type AgentContextResult,
    type AnchorContext,
    BaseSpaceTypeServerDriver,
    type ChatChangeContext,
    type DriverBaseContext,
    type DriverValidationResult,
    type ItemChangeContext,
    type MemberChangeContext,
    type MessageValidationContext,
    type SpaceChangeContext,
} from '@mj-biz-apps/collaboration-core-entities-server';
import type { mjBizAppsCollaborationSpaceEntity } from '@mj-biz-apps/collaboration-entities';
import { CREDENTIALING_SPACE_TYPES, CredentialingEntity, SpaceRules } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { BuildApplicationAgentContext, HasSharedViewer, ReadApplicationAgentSnapshot } from './ApplicationAgentContext.js';
import { CollaborationCodes } from './CollaborationCodes.js';
import { SpaceRecordDelete } from './SpaceRecordDelete.js';

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';

/** Refusal for new content in a closed Credentialing space. */
const CLOSED_REASON = 'This application is closed; its space is kept as it was.';
/** Refusal for an anchor on a space that is its own record (IS-A). */
const NO_ANCHOR_REASON = 'This space is its record; it takes no anchor.';
/** Refusal for deleting the space of a record other than through the record. */
const BARE_DELETE_REASON = 'Delete the application or team, not its space.';
/** Refusal when a seat check cannot read what it needs: it fails closed. */
const UNVERIFIED_CONTACT_REASON = 'Seat change refused: could not verify whether the user is a contact of the applicant.';

/** The space types whose space is an Application or Review Team row (IS-A): every Credentialing type but the panel. */
const RECORD_SPACE_TYPES: ReadonlySet<string> = new Set<string>([
    CREDENTIALING_SPACE_TYPES.Application,
    CREDENTIALING_SPACE_TYPES.DeskReviewTeam,
    CREDENTIALING_SPACE_TYPES.SiteVisitTeam,
    CREDENTIALING_SPACE_TYPES.OralBoard,
]);

/** A row read by its ID with one more column. */
interface ParentRow {
    ParentID: string | null;
}
interface SubjectIDRow {
    SubjectID: string;
}
interface AccreditingOrganizationRow {
    AccreditingOrganizationID: string;
}
interface IDRow {
    ID: string;
}

/** Extracts the bare UUID from a canonical `ID|<uuid>` or bare `<uuid>` string. */
function extractBareUuid(raw: string | null | undefined): string {
    const trimmed = (raw ?? '').trim();
    if (trimmed.toLowerCase().startsWith('id|')) {
        return trimmed.slice(3).trim();
    }
    return trimmed;
}

/** The trimmed, lower-cased code of a space type. */
function typeCodeOf(ctx: DriverBaseContext | AnchorContext): string {
    return (ctx.spaceType.Code ?? '').trim().toLowerCase();
}

/** A space whose `ClosedAt` is set: its writable terminal `Closed` status (seats still change, content does not). */
function isClosed(space: mjBizAppsCollaborationSpaceEntity): boolean {
    return space.ClosedAt != null;
}

/**
 * The driver context's provider as the metadata provider it is on the server, or null when it is only an entity data
 * provider (`DriverBaseContext.provider` is typed as either).
 */
function metadataProviderOf(provider: IMetadataProvider | IEntityDataProvider | undefined): IMetadataProvider | null {
    return provider != null && 'EntityByName' in provider && 'Entities' in provider ? provider : null;
}

/**
 * Server driver for the five Credentialing Collaboration space types (`credential-application`, `review-panel`,
 * `desk-review-team`, `site-visit-team`, `oral-board`).
 *
 * An application space and each team space are their Application / Review Team row (IS-A): they are found by ID,
 * take no anchor, and go only with their record. The review panel is derived, anchored to its application, and sits
 * under the application space. A closed space keeps its content as it was; its seats still follow the roster.
 */
@RegisterClass(BaseSpaceTypeServerDriver, 'CredentialingSpaceServerDriver')
export class CredentialingSpaceServerDriver extends BaseSpaceTypeServerDriver {
    /** A closed Credentialing space is read-only for chat: only owners (the system user) may start one. */
    public override AdjustRules(ctx: DriverBaseContext, rules: EffectiveSpaceRules): EffectiveSpaceRules {
        if (!isClosed(ctx.space)) {
            return rules;
        }
        return { ...rules, Chats: { ...rules.Chats, WhoCanStart: 'Owners' } };
    }

    /**
     * Refuses space creation by anyone other than the server's system user, and the delete of an application or team
     * space except as the Space leg of its record's own delete.
     */
    public override ValidateSpaceChange(ctx: SpaceChangeContext): DriverValidationResult {
        if (ctx.kind === 'Create') {
            const systemUser = SystemUser.Get('Validating credentialing space creation');
            const rule = SpaceRules.CanCreateSpace(ctx.actingUser.ID, systemUser.ID);
            if (!rule.Allowed && 'Reason' in rule) {
                return { ok: false, message: rule.Reason };
            }
        }
        if (ctx.kind === 'Delete' && RECORD_SPACE_TYPES.has(typeCodeOf(ctx)) && !SpaceRecordDelete.IsDeleting(ctx.space.ID)) {
            return { ok: false, message: BARE_DELETE_REASON };
        }
        return { ok: true };
    }

    /**
     * Refuses seat changes by non-system callers, and seats for the subject's contacts other than `client-member` in
     * the application space (or a contact who is also staff of the accrediting organization, holding the staff
     * `member` seat there). A closed space still takes seat changes.
     */
    public override async ValidateMemberChange(ctx: MemberChangeContext): Promise<DriverValidationResult> {
        const systemUser = SystemUser.Get('Validating credentialing space seat change');
        const seatRule = SpaceRules.CanChangeSeat(ctx.actingUser.ID, systemUser.ID);
        if (!seatRule.Allowed && 'Reason' in seatRule) {
            return { ok: false, message: seatRule.Reason, field: 'SpaceRoleTypeID' };
        }

        if (ctx.kind !== 'Remove' && ctx.member.UserID && !UUIDsEqual(ctx.member.UserID, systemUser.ID)) {
            const subjectContactRefusal = await this.refuseIfSubjectContact(ctx, systemUser);
            if (subjectContactRefusal) {
                return subjectContactRefusal;
            }
        }

        return { ok: true };
    }

    /** Refuses linking any Credentialing record as a Collaboration space item, and any new item in a closed space. */
    public override ValidateItemChange(ctx: ItemChangeContext): DriverValidationResult {
        if (ctx.kind === 'Remove') {
            return { ok: true };
        }
        if (isClosed(ctx.space)) {
            return { ok: false, message: CLOSED_REASON };
        }
        const entityName = this.resolveItemEntityName(ctx);
        if (!entityName) {
            return {
                ok: false,
                message: 'Item change refused: the linked entity could not be resolved.',
                field: 'EntityID',
            };
        }
        const rule = SpaceRules.CanAddItem(entityName);
        if (!rule.Allowed && 'Reason' in rule) {
            return { ok: false, message: rule.Reason, field: 'EntityID' };
        }
        return { ok: true };
    }

    /** Refuses a new or changed chat in a closed space. */
    public override ValidateChatChange(ctx: ChatChangeContext): DriverValidationResult {
        return isClosed(ctx.space) ? { ok: false, message: CLOSED_REASON } : { ok: true };
    }

    /** Refuses a new message in a closed space. */
    public override ValidateMessage(ctx: MessageValidationContext): DriverValidationResult {
        return isClosed(ctx.space) ? { ok: false, message: CLOSED_REASON } : { ok: true };
    }

    /**
     * Only the review panel takes an anchor (to its application). An application or team space is its record, so it
     * takes none.
     */
    public override ValidateAnchor(ctx: AnchorContext): DriverValidationResult {
        const code = typeCodeOf(ctx);
        if (RECORD_SPACE_TYPES.has(code)) {
            return { ok: false, message: NO_ANCHOR_REASON };
        }
        if (code !== CREDENTIALING_SPACE_TYPES.ReviewPanel) {
            return { ok: false, message: `Unknown credentialing space type "${ctx.spaceType.Code ?? ''}".` };
        }
        const bareRecordId = extractBareUuid(ctx.recordId);
        if (!bareRecordId || !IsValidUUID(bareRecordId)) {
            return { ok: false, message: 'Anchor change refused: the record id must be a valid UUID.' };
        }
        if (ctx.entityName?.trim() !== CredentialingEntity.Application) {
            return { ok: false, message: 'Review panel spaces anchor to Applications.' };
        }
        return { ok: true };
    }

    /**
     * The review panel sits under its application's space, whose ID is the application's ID (IS-A). Every other
     * Credentialing type takes no anchor, so it has no anchor parent. Rejects an anchor whose record is no UUID.
     */
    public override async ResolveAnchorParent(ctx: AnchorContext): Promise<string | null> {
        if (typeCodeOf(ctx) !== CREDENTIALING_SPACE_TYPES.ReviewPanel) {
            return null;
        }
        const applicationId = extractBareUuid(ctx.recordId);
        if (!IsValidUUID(applicationId)) {
            throw new Error('Anchor parent resolution failed: invalid application ID.');
        }
        return applicationId;
    }

    /**
     * The assistant's context: the application's status, stage, program, open checks, conditions and due dates, read
     * as the asking user. When any viewer of the chat is on the Shared band (the applicant's contacts), Team-only data
     * (reviewer identities and assignments, staff tasks and notes, check details, clock-pause reasons) is left out.
     */
    public override async BuildAgentContext(ctx: AgentContextParams): Promise<AgentContextResult> {
        const empty: AgentContextResult = { instructions: [], contextData: {} };
        const provider = metadataProviderOf(ctx.provider);
        const code = typeCodeOf(ctx);
        if (provider == null || !SpaceRules.IsCredentialingSpaceType(code)) {
            return empty;
        }
        const redact = HasSharedViewer(ctx.viewerBands);
        try {
            const systemUser = SystemUser.Get('Resolving the application of a credentialing space for its assistant');
            const applicationId = await this.applicationIdOf(ctx.space, code, RunView.FromMetadataProvider(provider), systemUser);
            const snapshot = await ReadApplicationAgentSnapshot(provider, ctx.actingUser, applicationId, ctx.space.Name ?? '', code, redact);
            return snapshot ? BuildApplicationAgentContext(snapshot, redact) : empty;
        } catch {
            return empty;
        }
    }

    private resolveItemEntityName(ctx: ItemChangeContext): string {
        const md = metadataProviderOf(ctx.provider);
        if (md != null && typeof md.EntityByID === 'function' && ctx.item.EntityID) {
            const info = md.EntityByID(ctx.item.EntityID);
            if (info?.Name) {
                return info.Name;
            }
        }
        return ctx.item.Entity ?? '';
    }

    /**
     * Null when the seat may stand; a refusal when the user is a contact of the application's subject and the seat is
     * not one a contact may hold. Fails closed when a read fails.
     */
    private async refuseIfSubjectContact(ctx: MemberChangeContext, systemUser: UserInfo): Promise<DriverValidationResult | null> {
        const provider = metadataProviderOf(ctx.provider);
        // A provider that cannot run views (a unit test's stand-in) has no rows to refuse on.
        if (provider == null || !('RunView' in provider) || typeof provider.RunView !== 'function') {
            return null;
        }
        const code = typeCodeOf(ctx);
        if (!SpaceRules.IsCredentialingSpaceType(code)) {
            return null;
        }
        const rv = RunView.FromMetadataProvider(provider);
        try {
            const applicationId = await this.applicationIdOf(ctx.space, code, rv, systemUser);
            const subjectId = (await this.readOne<SubjectIDRow>(rv, systemUser, CredentialingEntity.Application, `ID = '${EscapeSQLString(applicationId)}'`, ['SubjectID']))?.SubjectID;
            if (subjectId == null || !(await this.isContact(rv, systemUser, subjectId, ctx.member.UserID))) {
                return null;
            }
            const roleCode = await CollaborationCodes.RoleCode(ctx.member.SpaceRoleTypeID, provider, systemUser);
            const rule = SpaceRules.CanSeatSubjectContact(code, roleCode);
            if (rule.Allowed || (await this.isStaffSeatOnApplication(rv, systemUser, code, roleCode, subjectId, ctx.member.UserID))) {
                return null;
            }
            return { ok: false, message: 'Reason' in rule ? rule.Reason : UNVERIFIED_CONTACT_REASON, field: 'UserID' };
        } catch {
            return { ok: false, message: UNVERIFIED_CONTACT_REASON };
        }
    }

    /**
     * The application a Credentialing space belongs to, by its parent chain: the application space is the application
     * (IS-A), the panel's parent is it, and a team's parent is the panel (two hops at most).
     */
    private async applicationIdOf(space: mjBizAppsCollaborationSpaceEntity, code: string, rv: RunView, systemUser: UserInfo): Promise<string> {
        if (code === CREDENTIALING_SPACE_TYPES.Application) {
            return space.ID;
        }
        const parentId = space.ParentID;
        if (parentId == null || !IsValidUUID(parentId)) {
            throw new Error(`Credentialing space ${space.ID} has no parent.`);
        }
        if (code === CREDENTIALING_SPACE_TYPES.ReviewPanel) {
            return parentId;
        }
        const panel = await this.readOne<ParentRow>(rv, systemUser, SPACES_ENTITY, `ID = '${EscapeSQLString(parentId)}'`, ['ParentID']);
        if (panel?.ParentID == null || !IsValidUUID(panel.ParentID)) {
            throw new Error(`The review panel ${parentId} has no application space.`);
        }
        return panel.ParentID;
    }

    private async isContact(rv: RunView, systemUser: UserInfo, subjectId: string, userId: string): Promise<boolean> {
        const contact = await this.readOne<IDRow>(
            rv,
            systemUser,
            CredentialingEntity.SubjectContact,
            `SubjectID = '${EscapeSQLString(subjectId)}' AND UserID = '${EscapeSQLString(userId)}'`,
            ['ID'],
        );
        return contact != null;
    }

    /**
     * A contact who is also staff of the subject's accrediting organization keeps the staff `member` seat (Team band)
     * in the application space, as the roster seats them; never a sealed seat.
     */
    private async isStaffSeatOnApplication(
        rv: RunView,
        systemUser: UserInfo,
        code: string,
        roleCode: string,
        subjectId: string,
        userId: string,
    ): Promise<boolean> {
        if (code !== CREDENTIALING_SPACE_TYPES.Application || roleCode !== 'member') {
            return false;
        }
        const subject = await this.readOne<AccreditingOrganizationRow>(
            rv,
            systemUser,
            CredentialingEntity.Subject,
            `ID = '${EscapeSQLString(subjectId)}'`,
            ['AccreditingOrganizationID'],
        );
        if (subject == null) {
            return false;
        }
        const membership = await this.readOne<IDRow>(
            rv,
            systemUser,
            CredentialingEntity.OrganizationMembership,
            `AccreditingOrganizationID = '${EscapeSQLString(subject.AccreditingOrganizationID)}' AND UserID = '${EscapeSQLString(userId)}'`,
            ['ID'],
        );
        return membership != null;
    }

    /** The first row of `entityName` matching `filter`, as the system user; null when none; throws when the read fails. */
    private async readOne<T>(rv: RunView, systemUser: UserInfo, entityName: string, filter: string, fields: string[]): Promise<T | null> {
        const res = await rv.RunView<T>({ EntityName: entityName, ExtraFilter: filter, Fields: fields, MaxRows: 1, ResultType: 'simple' }, systemUser);
        if (!res.Success) {
            throw new Error(res.ErrorMessage || `Reading ${entityName} failed.`);
        }
        return res.Results?.[0] ?? null;
    }
}
