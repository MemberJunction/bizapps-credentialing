import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ReviewAssignmentStatus } from '../rules/AssignmentRules.js';
import type { TeamRole } from '../rules/ReviewTeamRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Empty input for `Credentialing.GetMyAssignments`. */
export type GetMyAssignmentsInput = Record<string, never>;

/** Per-section progress summary within a reviewer's assignment card (FR-9.1). */
export interface MyAssignmentSection {
    SectionID: string;
    Number: string;
    Name: string;
    StandardCount: number;
    ReactedCount: number;
    /** Findings awaiting the caller's reaction; 0 while `AgentObservationsVisibleToReviewers` is off. */
    AwaitingReaction: number;
}

/** One assignment card displayed on the reviewer's Assignments screen (FR-9.1). */
export interface MyAssignment {
    ReviewAssignmentID: string;
    ApplicationID: string;
    ProgramName: string;
    VersionLabel: string;
    /** A renewal application reads `Renewal` wherever it is listed (FR-13.3). */
    IsRenewal: boolean;
    SubjectLabel: string;
    Sections: MyAssignmentSection[];
    DueAt: string | null;
    Status: ReviewAssignmentStatus;
    ConflictAttestedAt: string | null;
    InternalMessagesSinceLastVisit: number;
    TeamName?: string | null;
    TeamRole?: TeamRole | null;
}

/** Output payload for `Credentialing.GetMyAssignments`. */
export interface GetMyAssignmentsOutput {
    Assignments: MyAssignment[];
    ReactionsThisCycle: number;
}

/**
 * Returns the signed-in reviewer's active and completed assignments in one batch, excluding any
 * assignment on a subject the caller has since become a contact of.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetMyAssignments)
export class GetMyAssignmentsOperation extends BaseRemotableOperation<GetMyAssignmentsInput, GetMyAssignmentsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetMyAssignments;
}
