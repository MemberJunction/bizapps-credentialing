import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CONVERSATION_CHANNEL_NOTICE,
    CredentialingOperation,
    GetConversationOperation,
    MessageRules,
    NOT_FOUND_REASON,
    type ConversationComposer,
    type ConversationView,
    type GetConversationInput,
    type MentionableReviewer,
} from '@mj-biz-apps/credentialing-core';
import {
    ProjectConversation,
    ReadAssignments,
    ReadConversation,
    ReadingStanding,
    ReviewerNumberMap,
    WritingStanding,
    type ConversationAssignmentRow,
} from '../conversation/ConversationSupport.js';
import { ReviewAccess, type ReviewApplicationAccess, type Standing } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { AssertUuid, RequireStandardInScope } from './WorkspaceSupport.js';

/**
 * Reads one conversation (the application's own, or one standard's) for whoever holds standing on
 * the application, returning only the rows and fields that audience may see (FR-10.1–10.3): staff
 * read both lanes with names; an assigned reviewer reads both lanes of the sections in scope, with
 * reviewers labelled `Reviewer {n}`; the committee and the signatory read the applicant lane; an
 * applicant reads only the applicant lane's released rows, labelled by role. Messages are read as the
 * system user, because no external role holds a permission on them (plan Decision 1).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetConversation)
export class GetConversationServerOperation extends GetConversationOperation {
    protected override async Authorize(_input: GetConversationInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(input: GetConversationInput, provider: IMetadataProvider, user: UserInfo): Promise<ConversationView> {
        const standardID = TrimmedOrNull(input.StandardID);
        if (standardID != null) {
            AssertUuid(standardID);
        }
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        const standing = ReadingStanding(access);
        if (access.Application.IsHistorical && standing.Audience !== 'Staff') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Reading an application conversation');
        if (standardID != null) {
            await RequireStandardInScope(provider, standardID, access.Version.ID, standing, system);
        }
        const [rows, assignments] = await Promise.all([
            ReadConversation(provider, system, access.Application.ID, standardID),
            ReadAssignments(provider, system, access.Application.ID),
        ]);
        const numbers = ReviewerNumberMap(assignments);
        const conflicted = await ReviewAccess.ConflictedUserIDs(access.Subject.ID, provider);
        return {
            Messages: ProjectConversation(rows, standing, user.ID, numbers),
            CanWrite: ComposerFor(access, WritingStanding(access), user, assignments, conflicted),
        };
    }
}

/** What the composer offers `standing` on this application (FR-10.2, FR-9.6). */
export function ComposerFor(
    access: ReviewApplicationAccess,
    standing: Standing,
    user: UserInfo,
    assignments: readonly ConversationAssignmentRow[],
    conflicted: ReadonlySet<string>,
): ConversationComposer {
    if (access.Application.IsHistorical) {
        return { Lanes: [], Channels: [], MayFlagForCommittee: false, Notice: CONVERSATION_CHANNEL_NOTICE, CannotWriteReason: 'Imported records cannot be added to.', MentionableReviewers: [], MentionableAgents: [] };
    }
    const composer = MessageRules.Composer({
        Audience: standing.Audience,
        ApplicationStatus: access.Application.Status,
        CommunicationMode: access.Version.CommunicationMode,
        AssignmentStatus: standing.Audience === 'Reviewer' ? standing.Assignment.Status : undefined,
    });
    const mayMention = composer.Lanes.includes('Internal') && MessageRules.CanMentionReviewers(standing.Audience, 'Internal').Allowed;
    const system = SystemUser.Get('Listing mentionable reviewers');
    const reviewers: MentionableReviewer[] = mayMention
        ? assignments
              .filter(
                  (a) =>
                      a.Status !== 'Withdrawn' &&
                      !UUIDsEqual(a.ReviewerUserID, user.ID) &&
                      !UUIDsEqual(a.ReviewerUserID, system.ID) &&
                      !conflicted.has(a.ReviewerUserID.toLowerCase()),
              )
              .sort((a, b) => a.ReviewerNumber - b.ReviewerNumber)
              .map((a) => ({
                  ReviewerNumber: a.ReviewerNumber,
                  Label: standing.Audience === 'Staff' && a.ReviewerUser ? `Reviewer ${a.ReviewerNumber} · ${a.ReviewerUser}` : `Reviewer ${a.ReviewerNumber}`,
              }))
        : [];
    return {
        Lanes: composer.Lanes,
        Channels: composer.Channels,
        MayFlagForCommittee: composer.MayFlagForCommittee,
        Notice: CONVERSATION_CHANNEL_NOTICE,
        CannotWriteReason: composer.CannotWriteReason,
        MentionableReviewers: reviewers,
        MentionableAgents: composer.Lanes.map((lane) => ({ Lane: lane, Agents: [...MessageRules.MentionableAgents(standing.Audience, lane)] })).filter((l) => l.Agents.length > 0),
    };
}
