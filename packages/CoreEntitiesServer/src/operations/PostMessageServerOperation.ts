import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CredentialingOperation,
    MessageRules,
    NOT_FOUND_REASON,
    PostMessageOperation,
    type MessageChannel,
    type MessageLane,
    type MessageView,
    type PostMessageInput,
} from '@mj-biz-apps/credentialing-core';
import {
    ProjectMessage,
    ReadAssignments,
    ReviewerNumberMap,
    WritingStanding,
    type MessageRow,
} from '../conversation/ConversationSupport.js';
import { MessageWriter } from '../conversation/MessageWriter.js';
import { CleanMentions, ResolveMentions } from '../conversation/Mentions.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess, type Standing } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { LockedRunScope } from '../review/DatabaseReviewRunData.js';
import { EnqueueUnderLock } from '../review/ReviewRunWorker.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { AssertUuid, RequireStandardInScope } from './WorkspaceSupport.js';

const LANES: readonly MessageLane[] = ['Internal', 'With Applicant'];
const CHANNELS: readonly MessageChannel[] = ['Everyone', 'Staff', 'Reviewers', 'Committee'];

/** Refusal for a lane or channel that does not exist. */
export const UNKNOWN_LANE_REASON = 'Choose which conversation this message is for.';

/** Test seams of `PostMessage`. */
export interface PostMessageSeams {
    /** Awaited after the message's notifications are queued and before the transaction commits. */
    BeforeCommit?: (messageID: string) => Promise<void>;
}

/** The seams of {@link PostMessageServerOperation} (checks only). */
export const PostMessageSeamStore: PostMessageSeams = {};

/**
 * Posts one append-only conversation message (FR-10.2–10.6). `MessageRules.CanWrite` with the caller's
 * standing decides; the author and the author type come from that standing, never from the request
 * (BR-7). Staff write as themselves; reviewers, the committee and applicants hold no permission on
 * messages, so their rows are saved as the system user after their standing is established, with the
 * acting user in `AuthorUserID`. A reviewer's message to the applicant is stored `Held` and reaches
 * no applicant until staff decide it. Mentions notify (people) or start a `Reply` run (agents), in
 * the same transaction.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.PostMessage)
export class PostMessageServerOperation extends PostMessageOperation {
    protected override async Authorize(_input: PostMessageInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(input: PostMessageInput, provider: IMetadataProvider, user: UserInfo): Promise<MessageView> {
        const body = MessageWriter.RequireBody(input.Body);
        if (!LANES.includes(input.Lane) || !CHANNELS.includes(input.Channel)) {
            OperationSupport.Refuse(UNKNOWN_LANE_REASON);
        }
        const standardID = TrimmedOrNull(input.StandardID);
        if (standardID != null) {
            AssertUuid(standardID);
        }
        const isForCommittee = input.IsForCommittee === true;
        const { Numbers: reviewerNumbers, Agents: agents } = CleanMentions(input.MentionReviewerNumbers, input.MentionAgents);

        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        WritingStanding(initial);
        const system = SystemUser.Get('Posting a conversation message');

        const result = await OperationSupport.InTransaction(provider, async () => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);
            const access = await ReviewAccess.Application(initial.Application.ID, provider, user);
            const standing = WritingStanding(access);
            if (access.Application.IsHistorical) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (standardID != null) {
                await RequireStandardInScope(provider, standardID, access.Version.ID, standing, system);
            }

            const decision = MessageRules.CanWrite({
                Audience: standing.Audience,
                Lane: input.Lane,
                Channel: input.Channel,
                ApplicationStatus: access.Application.Status,
                CommunicationMode: access.Version.CommunicationMode,
                AssignmentStatus: standing.Audience === 'Reviewer' ? standing.Assignment.Status : undefined,
                IsForCommittee: isForCommittee,
            });
            if ('Reason' in decision) {
                OperationSupport.Refuse(decision.Reason);
            }

            const assignments = await ReadAssignments(provider, system, access.Application.ID);
            const mentioned = await ResolveMentions({
                Numbers: reviewerNumbers,
                Agents: agents,
                Lane: input.Lane,
                Audience: standing.Audience,
                Author: user,
                System: system,
                Assignments: assignments,
                SubjectID: access.Subject.ID,
                Provider: provider,
            });

            return OperationWrite.Run(provider, async (scope) => {
                const row = await MessageWriter.WriteMessage(
                    scope,
                    {
                        ApplicationID: access.Application.ID,
                        SubjectID: access.Subject.ID,
                        StandardID: standardID,
                        AuthorType: standing.Audience === 'Signatory' ? 'Committee' : standing.Audience,
                        AuthorUserID: user.ID,
                        Lane: input.Lane,
                        Channel: input.Channel,
                        IsForCommittee: isForCommittee,
                        Body: body,
                        ReleaseState: decision.ReleaseState,
                    },
                    standing.Audience === 'Staff' ? user : system,
                );

                await this.queueNotifications(scope, row.ID, standardID, access.Application.ID, standing, input.Lane, input.Channel, decision.ReleaseState, mentioned, user);

                if (agents.length > 0) {
                    const runScope = await LockedRunScope.Open(access.Application.ID, scope, provider, system);
                    await EnqueueUnderLock(runScope, { ApplicationID: access.Application.ID, Kind: 'Reply', TriggerMessageID: row.ID, RequestedByUserID: user.ID });
                }

                await PostMessageSeamStore.BeforeCommit?.(row.ID);

                const projected: MessageRow = {
                    ID: row.ID,
                    ApplicationID: row.ApplicationID,
                    SubjectID: row.SubjectID,
                    StandardID: row.StandardID,
                    AuthorType: row.AuthorType,
                    AuthorUserID: row.AuthorUserID,
                    AuthorUser: user.Name ?? user.Email,
                    Lane: row.Lane,
                    Channel: row.Channel,
                    IsForCommittee: row.IsForCommittee,
                    Body: row.Body,
                    ReleaseState: row.ReleaseState,
                    ReleasesMessageID: row.ReleasesMessageID,
                    IsImported: row.IsImported,
                    __mj_CreatedAt: row.__mj_CreatedAt ?? new Date(),
                };
                return ProjectMessage(projected, standing, user.ID, ReviewerNumberMap(assignments), new Map());
            });
        });
        return result;
    }

    /** The catalogue events a new message raises, in its transaction. */
    private async queueNotifications(
        scope: Parameters<typeof Notifications.Queue>[0],
        messageID: string,
        standardID: string | null,
        applicationID: string,
        standing: Standing,
        lane: MessageLane,
        channel: MessageChannel,
        releaseState: 'Not Required' | 'Held',
        mentioned: readonly string[],
        user: UserInfo,
    ): Promise<void> {
        const base = { ApplicationID: applicationID, ActorUserID: user.ID };
        if (lane === 'With Applicant') {
            if (standing.Audience === 'Applicant') {
                await Notifications.Queue(scope, { ...base, Kind: 'Applicant message posted', MessageID: messageID, StandardID: standardID, Channel: channel === 'Staff' ? 'Staff' : 'Everyone' });
            } else if (releaseState === 'Held') {
                await Notifications.Queue(scope, { ...base, Kind: 'Message awaiting release', MessageID: messageID, StandardID: standardID });
            } else if (standing.Audience === 'Staff' || standing.Audience === 'Committee') {
                await Notifications.Queue(scope, { ...base, Kind: 'Message for applicant', MessageID: messageID, StandardID: standardID, AuthorRole: standing.Audience });
            }
        }
        if (mentioned.length > 0) {
            await Notifications.Queue(scope, { ...base, Kind: 'Reviewer mentioned', SourceID: messageID, StandardID: standardID, MentionedUserIDs: mentioned });
        }
    }
}
