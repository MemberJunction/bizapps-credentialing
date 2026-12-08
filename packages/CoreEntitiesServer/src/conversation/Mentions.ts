import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { MessageRules, type MessageLane, type ReviewAudience } from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { RequireRule } from '../operations/ResponseWorkspaceHelper.js';
import type { ConversationAssignmentRow } from './ConversationSupport.js';
import { UUIDsEqual } from '@memberjunction/global';

/** The numbers and agent names of a post, cleaned: integers only, names trimmed, each once. */
export function CleanMentions(numbers: readonly number[] | null | undefined, agents: readonly string[] | null | undefined): { Numbers: number[]; Agents: string[] } {
    return {
        Numbers: [...new Set((numbers ?? []).filter((n) => Number.isInteger(n)))],
        Agents: [...new Set((agents ?? []).map((a) => a.trim()).filter((a) => a.length > 0))],
    };
}

/**
 * The users the reviewer numbers name (FR-9.6), after `MessageRules.CanMentionReviewers` and
 * `CanMentionReviewer` for each — never the author, a reviewer who is a contact of the subject, or a
 * service account (the system user) — and every agent checked by `MessageRules.CanMentionAgent`. The
 * first refusal refuses the post. Mentions are stored nowhere but the notification outbox and, for an
 * agent, a `Reply` run.
 */
export async function ResolveMentions(input: {
    Numbers: readonly number[];
    Agents: readonly string[];
    Lane: MessageLane;
    Audience: ReviewAudience;
    Author: UserInfo;
    System: UserInfo;
    Assignments: readonly ConversationAssignmentRow[];
    SubjectID: string;
    Provider: IMetadataProvider;
}): Promise<string[]> {
    for (const agent of input.Agents) {
        RequireRule(MessageRules.CanMentionAgent(input.Audience, input.Lane, agent));
    }
    if (input.Numbers.length === 0) {
        return [];
    }
    RequireRule(MessageRules.CanMentionReviewers(input.Audience, input.Lane));
    const conflicted = await ReviewAccess.ConflictedUserIDs(input.SubjectID, input.Provider);
    const users: string[] = [];
    for (const number of input.Numbers) {
        const assignment = input.Assignments.find((a) => a.ReviewerNumber === number && a.Status !== 'Withdrawn');
        const reviewerID = assignment?.ReviewerUserID.toLowerCase() ?? '';
        RequireRule(
            MessageRules.CanMentionReviewer({
                Number: number,
                Exists: assignment != null,
                IsAuthor: UUIDsEqual(reviewerID, input.Author.ID),
                IsConflicted: conflicted.has(reviewerID),
                IsServiceAccount: UUIDsEqual(reviewerID, input.System.ID),
            }),
        );
        if (assignment != null) {
            users.push(assignment.ReviewerUserID);
        }
    }
    return users;
}
