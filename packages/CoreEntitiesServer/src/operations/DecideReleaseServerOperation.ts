import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecideReleaseOperation,
    MessageRules,
    NOT_FOUND_REASON,
    type DecideReleaseInput,
    type MessageView,
    type ReleaseDecision,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingMessageReleaseEntity, mjBizAppsCredentialingReviewMessageEntity } from '@mj-biz-apps/credentialing-entities';
import { ProjectMessage, ReadAssignments, ReviewerNumberMap, type MessageRow } from '../conversation/ConversationSupport.js';
import { MessageWriter } from '../conversation/MessageWriter.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

type ReviewMessageEntity = mjBizAppsCredentialingReviewMessageEntity;
type MessageReleaseEntity = mjBizAppsCredentialingMessageReleaseEntity;

const DECISIONS: readonly ReleaseDecision[] = ['Released', 'Rewritten', 'Declined'];

/** Refusal for a decision that is not one of the three. */
export const UNKNOWN_RELEASE_DECISION_REASON = 'Choose release, rewrite or decline.';

/** Test seams of `DecideRelease`. */
export interface DecideReleaseSeams {
    /** Awaited after the held message is re-read under the locks and before anything is written. */
    AfterReread?: (messageID: string) => Promise<void>;
}

/** The seams of {@link DecideReleaseServerOperation} (checks only). */
export const DecideReleaseSeamStore: DecideReleaseSeams = {};

/**
 * Staff decide a held reviewer message (FR-10.3). Under the subject's and the application's locks,
 * after a re-read, `MessageRules.CanRelease`; then the `MessageRelease` row and the held message's
 * `ReleaseState`; for `Released` or `Rewritten` a new staff-authored `With Applicant` message carrying
 * the original or the rewritten body (`ReleasesMessageID` set) — that is the row the applicant sees,
 * attributed to `Staff`, and its `Message for applicant` notification. Two staff deciding the same
 * message at once: the second finds it no longer held and is refused.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DecideRelease)
export class DecideReleaseServerOperation extends DecideReleaseOperation {
    protected override async Authorize(_input: DecideReleaseInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: DecideReleaseInput, provider: IMetadataProvider, user: UserInfo): Promise<MessageView> {
        if (input.ReviewMessageID == null || !IsValidUUID(input.ReviewMessageID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!DECISIONS.includes(input.Decision)) {
            OperationSupport.Refuse(UNKNOWN_RELEASE_DECISION_REASON);
        }
        const rewritten = input.Decision === 'Rewritten' ? TrimmedOrNull(input.RewrittenBody) : null;
        const note = TrimmedOrNull(input.Note);
        const system = SystemUser.Get('Deciding a held conversation message');

        const located = await provider.GetEntityObject<ReviewMessageEntity>(CredentialingEntity.ReviewMessage, system);
        if (!(await located.InnerLoad(CompositeKey.FromID(input.ReviewMessageID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const initial = await ReviewAccess.Application(located.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        const output = await OperationSupport.InTransaction(provider, async () => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);
            const access = await ReviewAccess.Application(initial.Application.ID, provider, user);
            const standing = ReviewAccess.Require(access, 'Staff');
            if (access.Application.IsHistorical) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const held = await provider.GetEntityObject<ReviewMessageEntity>(CredentialingEntity.ReviewMessage, user);
            if (!(await held.InnerLoad(CompositeKey.FromID(input.ReviewMessageID))) || !UUIDsEqual(held.ApplicationID, access.Application.ID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            await DecideReleaseSeamStore.AfterReread?.(held.ID);
            RequireRule(MessageRules.CanRelease({ ReleaseState: held.ReleaseState }, input.Decision, rewritten));
            if (rewritten != null) {
                MessageWriter.RequireBody(rewritten);
            }

            const assignments = await ReadAssignments(provider, system, access.Application.ID);
            return OperationWrite.Run(provider, async (scope) => {
                const release = await OperationSupport.NewRecord<MessageReleaseEntity>(provider, CredentialingEntity.MessageRelease, user);
                release.ReviewMessageID = held.ID;
                release.SubjectID = held.SubjectID;
                release.Decision = input.Decision;
                release.DecidedByUserID = user.ID;
                release.DecidedAt = new Date();
                release.Note = note;
                scope.CacheParentSubject(CredentialingEntity.ReviewMessage, held.ID, held.SubjectID);
                await scope.Save(release);

                held.ReleaseState = input.Decision;
                await scope.Save(held);

                const heldRow = toRow(held, null);
                if (input.Decision === 'Declined') {
                    return ProjectMessage(heldRow, standing, user.ID, ReviewerNumberMap(assignments), new Map());
                }

                const spoken = await MessageWriter.WriteMessage(
                    scope,
                    {
                        ApplicationID: held.ApplicationID,
                        SubjectID: held.SubjectID,
                        StandardID: held.StandardID,
                        AuthorType: 'Staff',
                        AuthorUserID: user.ID,
                        Lane: 'With Applicant',
                        Channel: 'Everyone',
                        IsForCommittee: held.IsForCommittee,
                        Body: rewritten ?? held.Body,
                        ReleaseState: 'Not Required',
                        ReleasesMessageID: held.ID,
                    },
                    user,
                );
                await Notifications.Queue(scope, {
                    Kind: 'Message for applicant',
                    ApplicationID: held.ApplicationID,
                    ActorUserID: user.ID,
                    MessageID: spoken.ID,
                    StandardID: spoken.StandardID,
                    AuthorRole: 'Staff',
                });
                return ProjectMessage(toRow(spoken, user.Name ?? user.Email), standing, user.ID, ReviewerNumberMap(assignments), new Map([[held.ID.toLowerCase(), heldRow]]));
            });
        });

        await NotificationActionCompletion.StampIfNoneOpen(
            {
                EntityName: CredentialingEntity.ReviewMessage,
                OpenFilter: `ApplicationID = '${EscapeSQLString(initial.Application.ID)}' AND ReleaseState = 'Held'`,
            },
            {
                ResourceRecordID: initial.Application.ID,
                NotificationTypeNames: ['Credentialing: Message awaiting release'],
                Provider: provider,
            },
        );

        return output;
    }
}

/** A saved message as a {@link MessageRow}. */
function toRow(entity: ReviewMessageEntity, authorName: string | null): MessageRow {
    return {
        ID: entity.ID,
        ApplicationID: entity.ApplicationID,
        SubjectID: entity.SubjectID,
        StandardID: entity.StandardID,
        AuthorType: entity.AuthorType,
        AuthorUserID: entity.AuthorUserID,
        AuthorUser: authorName ?? entity.AuthorUser,
        Lane: entity.Lane,
        Channel: entity.Channel,
        IsForCommittee: entity.IsForCommittee,
        Body: entity.Body,
        ReleaseState: entity.ReleaseState,
        ReleasesMessageID: entity.ReleasesMessageID,
        IsImported: entity.IsImported,
        __mj_CreatedAt: entity.__mj_CreatedAt ?? new Date(),
    };
}
