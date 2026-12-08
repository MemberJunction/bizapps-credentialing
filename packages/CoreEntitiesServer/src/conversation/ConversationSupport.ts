import { RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    MessageRules,
    NOT_FOUND_REASON,
    type MessageAuthorType,
    type MessageChannel,
    type MessageLane,
    type MessageReleaseState,
    type MessageView,
    type ReviewAudience,
} from '@mj-biz-apps/credentialing-core';
import type { ReviewApplicationAccess, Standing } from '../guards/ReviewAccess.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { IsoStringOrNull } from '../operations/PipelineSupport.js';

/** A conversation message as the reads of this module select it. */
export interface MessageRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    StandardID: string | null;
    AuthorType: MessageAuthorType;
    AuthorUserID: string | null;
    AuthorUser: string | null;
    Lane: MessageLane;
    Channel: MessageChannel;
    IsForCommittee: boolean | number;
    Body: string;
    ReleaseState: MessageReleaseState;
    ReleasesMessageID: string | null;
    IsImported: boolean | number;
    __mj_CreatedAt: Date | string;
}

/** The message columns every read selects. */
export const MESSAGE_FIELDS: string[] = [
    'ID',
    'ApplicationID',
    'SubjectID',
    'StandardID',
    'AuthorType',
    'AuthorUserID',
    'AuthorUser',
    'Lane',
    'Channel',
    'IsForCommittee',
    'Body',
    'ReleaseState',
    'ReleasesMessageID',
    'IsImported',
    '__mj_CreatedAt',
];

/** A reviewer assignment as the conversation reads it. */
export interface ConversationAssignmentRow {
    ReviewerUserID: string;
    ReviewerNumber: number;
    ReviewerUser: string | null;
    Status: string;
}

/** The order in which a user's standings are preferred for reading a conversation. */
const READ_ORDER: readonly ReviewAudience[] = ['Staff', 'Reviewer', 'Committee', 'Signatory', 'Applicant'];

/** The order in which a user's standings are preferred for writing (a signatory never writes). */
const WRITE_ORDER: readonly ReviewAudience[] = ['Staff', 'Reviewer', 'Committee', 'Applicant', 'Signatory'];

/** The standing a user reads a conversation with: the widest one they hold. */
export function ReadingStanding(access: ReviewApplicationAccess): Standing {
    return pick(access, READ_ORDER);
}

/** The standing a user writes with: staff, then reviewer, committee, applicant (a signatory alone is refused by `MessageRules.CanWrite`). */
export function WritingStanding(access: ReviewApplicationAccess): Standing {
    return pick(access, WRITE_ORDER);
}

function pick(access: ReviewApplicationAccess, order: readonly ReviewAudience[]): Standing {
    for (const audience of order) {
        const found = access.Standings.find((s) => s.Audience === audience);
        if (found != null) {
            return found;
        }
    }
    OperationSupport.Refuse(NOT_FOUND_REASON);
}

/** Whether a stored flag is true (simple views return bits as booleans or numbers). */
export function Truthy(value: boolean | number | null | undefined): boolean {
    return value === true || value === 1;
}

/** The filter of one conversation: an application's own (`StandardID` null) or one standard's. */
export function ConversationFilter(applicationID: string, standardID: string | null): string {
    if (!IsValidUUID(applicationID) || (standardID != null && !IsValidUUID(standardID))) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
    return `ApplicationID = '${applicationID}' AND ${standardID == null ? 'StandardID IS NULL' : `StandardID = '${standardID}'`}`;
}

/** Reads `params` as simple rows on `provider` as `user`; a failed read throws with its message. */
export async function ReadRows<T extends object>(provider: IMetadataProvider, user: UserInfo, params: RunViewParams): Promise<T[]> {
    const result = await RunView.FromMetadataProvider(provider).RunView<T>({ ...params, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true }, user);
    if (!result.Success) {
        throw new Error(`Reading ${params.EntityName} failed: ${result.ErrorMessage ?? 'unknown error'}`);
    }
    return result.Results ?? [];
}

/** The messages of one conversation, oldest first, read as the system user (external roles hold no permission on them). */
export function ReadConversation(provider: IMetadataProvider, system: UserInfo, applicationID: string, standardID: string | null): Promise<MessageRow[]> {
    return ReadRows<MessageRow>(provider, system, {
        EntityName: CredentialingEntity.ReviewMessage,
        ExtraFilter: ConversationFilter(applicationID, standardID),
        Fields: MESSAGE_FIELDS,
        OrderBy: '__mj_CreatedAt ASC',
    });
}

/** The application's assignments (every status), read as the system user. */
export function ReadAssignments(provider: IMetadataProvider, system: UserInfo, applicationID: string): Promise<ConversationAssignmentRow[]> {
    return ReadRows<ConversationAssignmentRow>(provider, system, {
        EntityName: CredentialingEntity.ReviewAssignment,
        ExtraFilter: `ApplicationID = '${applicationID}'`,
        Fields: ['ReviewerUserID', 'ReviewerNumber', 'ReviewerUser', 'Status'],
    });
}

/** Lower-cased reviewer user ID → reviewer number. */
export function ReviewerNumberMap(assignments: readonly ConversationAssignmentRow[]): Map<string, number> {
    return new Map(assignments.map((a) => [a.ReviewerUserID.toLowerCase(), a.ReviewerNumber]));
}

/** Whether `audience` may read `row` (`MessageRules.VisibleTo`). */
export function IsVisibleTo(row: Pick<MessageRow, 'Lane' | 'ReleaseState' | 'AuthorType'>, audience: ReviewAudience): boolean {
    return MessageRules.VisibleTo({ Lane: row.Lane, ReleaseState: row.ReleaseState, AuthorType: row.AuthorType }, audience);
}

/**
 * The author label `viewer` sees. Applicants get a role only (`MessageRules.AuthorLabel`); the review
 * team gets `Reviewer {n}`; staff also get the person's name beside the role.
 */
export function MessageAuthorLabel(row: Pick<MessageRow, 'AuthorType' | 'AuthorUserID' | 'AuthorUser'>, viewer: ReviewAudience, reviewerNumbers: ReadonlyMap<string, number>): string {
    const number = row.AuthorUserID != null ? (reviewerNumbers.get(row.AuthorUserID.toLowerCase()) ?? null) : null;
    const label = MessageRules.AuthorLabel({ AuthorType: row.AuthorType, ReviewerNumber: row.AuthorType === 'Reviewer' ? number : null }, viewer);
    if (viewer === 'Staff' && row.AuthorType !== 'Agent') {
        const name = row.AuthorUser?.trim();
        return name != null && name.length > 0 ? `${label} · ${name}` : label;
    }
    return label;
}

/**
 * Projects `row` for `standing`. Applicants never get a release state; only staff get the held
 * original of a staff release (`originals`, by lower-case message ID).
 */
export function ProjectMessage(
    row: MessageRow,
    standing: Standing,
    callerID: string,
    reviewerNumbers: ReadonlyMap<string, number>,
    originals: ReadonlyMap<string, MessageRow>,
): MessageView {
    const viewer = standing.Audience;
    const view: MessageView = {
        MessageID: row.ID,
        StandardID: row.StandardID ?? null,
        AuthorLabel: MessageAuthorLabel(row, viewer, reviewerNumbers),
        IsMine: row.AuthorUserID != null && UUIDsEqual(row.AuthorUserID, callerID),
        Lane: row.Lane,
        Channel: row.Channel,
        IsForCommittee: Truthy(row.IsForCommittee),
        Body: row.Body,
        CreatedAt: IsoStringOrNull(row.__mj_CreatedAt) ?? '',
        ReleaseState: viewer === 'Applicant' ? null : row.ReleaseState,
    };
    if (viewer === 'Staff' && row.ReleasesMessageID != null) {
        const original = originals.get(row.ReleasesMessageID.toLowerCase());
        if (original != null) {
            view.HeldOriginal = { Body: original.Body, AuthorLabel: MessageAuthorLabel(original, viewer, reviewerNumbers) };
        }
    }
    return view;
}

/** Every message of `rows` `standing` may read, projected, oldest first. */
export function ProjectConversation(rows: readonly MessageRow[], standing: Standing, callerID: string, reviewerNumbers: ReadonlyMap<string, number>): MessageView[] {
    const byID = new Map(rows.map((r) => [r.ID.toLowerCase(), r]));
    return rows.filter((r) => IsVisibleTo(r, standing.Audience)).map((r) => ProjectMessage(r, standing, callerID, reviewerNumbers, byID));
}
