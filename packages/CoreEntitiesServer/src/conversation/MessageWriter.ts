import type { UserInfo } from '@memberjunction/core';
import { CredentialingEntity, type MessageAuthorType, type MessageChannel, type MessageLane } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingReviewMessageEntity,
} from '@mj-biz-apps/credentialing-entities';
import { LockedWrite } from '../guards/LockedWrite.js';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { OperationSupport } from '../operations/OperationSupport.js';

type ReviewMessageEntity = mjBizAppsCredentialingReviewMessageEntity;

/** The longest message body a conversation accepts. */
export const MESSAGE_BODY_LIMIT = 8000;

/** Refusal for an empty message. */
export const EMPTY_MESSAGE_REASON = 'Write a message before sending.';

/** Refusal for a message over {@link MESSAGE_BODY_LIMIT}. */
export const LONG_MESSAGE_REASON = `Keep the message under ${MESSAGE_BODY_LIMIT} characters.`;

/** Everything one message row holds; the author always comes from the writer's standing, never a request. */
export interface NewMessage {
    ApplicationID: string;
    SubjectID: string;
    StandardID: string | null;
    AuthorType: MessageAuthorType;
    /** Null for an agent's message. */
    AuthorUserID: string | null;
    Lane: MessageLane;
    Channel: MessageChannel;
    IsForCommittee: boolean;
    Body: string;
    ReleaseState: 'Not Required' | 'Held';
    /** The held message a staff release speaks for. */
    ReleasesMessageID?: string | null;
    /** An agent message's run and prompt run (every AI-written row carries both). */
    ReviewRunID?: string | null;
    AIPromptRunID?: string | null;
}

/**
 * The one writer of conversation messages, inside an `OperationWrite` transaction (append-only, BR-7:
 * a message is never edited; only its `ReleaseState` changes, through `DecideRelease`).
 */
export class MessageWriter {
    /** The trimmed body, refused when empty or too long. */
    public static RequireBody(body: string | null | undefined): string {
        const trimmed = (body ?? '').trim();
        if (trimmed.length === 0) {
            OperationSupport.Refuse(EMPTY_MESSAGE_REASON);
        }
        if (trimmed.length > MESSAGE_BODY_LIMIT) {
            OperationSupport.Refuse(LONG_MESSAGE_REASON);
        }
        return trimmed;
    }

    /**
     * Inserts one staff-authored `With Applicant` `ReviewMessage` on `application` in the caller's
     * transaction (`scope`), attributed to `application.ContextUser`.
     */
    public static async WriteStaffMessage(
        scope: OperationWriteScope,
        application: mjBizAppsCredentialingApplicationEntity,
        body: string,
    ): Promise<ReviewMessageEntity> {
        const trimmed = MessageWriter.RequireBody(body);
        const provider = LockedWrite.ProviderOf(application);
        const user = application.ContextCurrentUser;
        if (user == null) {
            throw new Error('MessageWriter.WriteStaffMessage requires an application loaded with a ContextCurrentUser.');
        }
        return MessageWriter.WriteMessage(
            scope,
            {
                ApplicationID: application.ID,
                SubjectID: application.SubjectID,
                StandardID: null,
                AuthorType: 'Staff',
                AuthorUserID: user.ID,
                Lane: 'With Applicant',
                Channel: 'Everyone',
                IsForCommittee: false,
                Body: trimmed,
                ReleaseState: 'Not Required',
            },
            user,
            provider,
        );
    }

    /**
     * Inserts one message in the caller's transaction, saved as `writer` — the caller for staff, the
     * system user for the roles that hold no permission on messages (reviewers, the committee,
     * applicants, agents), after their standing was established.
     */
    public static async WriteMessage(scope: OperationWriteScope, message: NewMessage, writer: UserInfo, provider = scope.Provider): Promise<ReviewMessageEntity> {
        const row = await OperationSupport.NewRecord<ReviewMessageEntity>(provider, CredentialingEntity.ReviewMessage, writer);
        row.ApplicationID = message.ApplicationID;
        row.SubjectID = message.SubjectID;
        row.StandardID = message.StandardID;
        row.AuthorType = message.AuthorType;
        row.AuthorUserID = message.AuthorUserID;
        row.Lane = message.Lane;
        row.Channel = message.Channel;
        row.IsForCommittee = message.IsForCommittee;
        row.Body = MessageWriter.RequireBody(message.Body);
        row.ReleaseState = message.ReleaseState;
        row.ReleasesMessageID = message.ReleasesMessageID ?? null;
        row.ReviewRunID = message.ReviewRunID ?? null;
        row.AIPromptRunID = message.AIPromptRunID ?? null;
        row.IsImported = false;
        scope.CacheParentSubject(CredentialingEntity.Application, message.ApplicationID, message.SubjectID);
        await scope.Save(row);
        return row;
    }
}
