import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamRole } from '../rules/ReviewTeamRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for assigning a peer reviewer to an application with a section scope. */
export interface AssignReviewerInput {
    ApplicationID: string;
    ReviewerUserID: string;
    SectionIDs: string[];
    DueAt: string | null;
    ReviewTeamID?: string | null;
    Role?: TeamRole;
}

/** Output payload returned after assigning a peer reviewer. */
export interface AssignReviewerOutput {
    ReviewAssignmentID: string;
    ReviewerNumber: number;
}

/**
 * Assigns an active organization reviewer to an application with a section scope under subject and
 * application locks, enforcing the conflict-of-interest gate, optional team/role constraints,
 * allocating a sequential reviewer number, and queueing a `Review assigned` notification.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.AssignReviewer)
export class AssignReviewerOperation extends BaseRemotableOperation<AssignReviewerInput, AssignReviewerOutput> {
    public readonly OperationKey: string = CredentialingOperation.AssignReviewer;
}
