import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { AssessmentSessionState, AssessmentTiming } from '../rules/AssessmentRules.js';
import type { ResponseStatus, SelfAssessment } from '../rules/ResponseRules.js';
import type { MyApplication } from './GetMySubjectsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input identifying the application whose workspace read model is requested. */
export interface GetApplicationWorkspaceInput {
    ApplicationID: string;
}

/** Plain-language provenance explanation shown on an AI-assisted answer. */
export interface WorkspaceExplanation {
    What: string;
    Why: string;
    How: string;
}

/** One evidence citation attached to a standard response. */
export interface WorkspaceCitation {
    CitationID: string;
    EvidenceDocumentID: string;
    SourceLabel: string;
    PageReference: string | null;
    Excerpt: string;
    StartOffset: number;
    EndOffset: number;
}

/** Response state and citations returned for one standard in the workspace. */
export interface WorkspaceStandardResponse {
    ResponseID: string;
    Status: ResponseStatus;
    ResponseText: string | null;
    SelfAssessment: SelfAssessment | null;
    AuthorType: 'Human' | 'Agent';
    ConfirmedByName: string | null;
    ConfirmedAt: string | null;
    UpdatedAt: string;
    SourceType: string | null;
    SourceLabel: string | null;
    SourceRetrievedAt: string | null;
    IsStale: boolean;
    ReopenReason: string | null;
    Explanation: WorkspaceExplanation | null;
    Citations: WorkspaceCitation[];
}

/**
 * An observation the applicant may see on a standard: a current, non-evaluation row of the
 * `With Applicant` lane — the AI's board-action flag, which asserts no defect (FR-8.9), and staff
 * replies to it. Its author is a role, never a person.
 */
export interface WorkspaceFlag {
    /**
     * The row's place among the standard's flags (`flag-1`, `flag-2`, …, oldest first), for the screen's
     * list. Never the observation's ID: no ID of a review row reaches an applicant (review plan Task 21, P23).
     */
    FlagKey: string;
    /** Whether this row replies to a flag (a staff reply) rather than being a flag itself. */
    IsReply: boolean;
    AuthorLabel: 'Assistant' | 'Staff';
    Body: string;
    CreatedAt: string;
}

/** Applicant-safe assessment state shown on an Assessment standard; `Score` stays null until decided. */
export interface WorkspaceAssessmentState {
    Timing: AssessmentTiming;
    Status: 'Pending' | 'Passed' | 'Failed';
    Source: string | null;
    RecordedAt: string | null;
    Score: number | null;
    /** Set when the applicant can take, or has taken, this assessment online and it has no result yet. */
    Session: AssessmentSessionState | null;
}

/** Whitelisted standard fields plus its response for the applicant workspace (Decision 3). */
export interface WorkspaceStandard {
    StandardID: string;
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: string;
    IntakeMode: string;
    IsEligibility: boolean;
    IsNewForVersion: boolean;
    EvidenceHint: string | null;
    Response: WorkspaceStandardResponse;
    /** Assessment state when `ResponseType === 'Assessment'`; `Score` is null until Decided/Closed. */
    Assessment?: WorkspaceAssessmentState | null;
    /** Applicant-visible flags on this standard (board-action flags). */
    Flags: WorkspaceFlag[];
    /** How many messages of this standard's conversation the applicant can read (the collapsed conversation's count, FR-4.15). */
    MessageCount: number;
}

/** One section of the workspace, ordered eligibility-first then by sequence. */
export interface WorkspaceSection {
    SectionID: string;
    Number: string;
    Name: string;
    Description: string | null;
    Standards: WorkspaceStandard[];
}

/** Application header fields exposed to the workspace. */
export type WorkspaceApplication = MyApplication & {
    SubjectID: string;
    RequiresGoverningBodyAttestation: boolean;
    WithdrawalReason: string | null;
    CanPrefill: boolean;
};

/** Complete applicant workspace read model for one application. */
export interface ApplicationWorkspace {
    Application: WorkspaceApplication;
    Sections: WorkspaceSection[];
    /** How many messages of the application's own conversation the applicant can read. */
    ApplicationMessageCount: number;
}

/**
 * Loads the applicant-safe read model of an application's sections, standards, responses, and
 * citations in batched reads. Never exposes internal authoring columns such as `EvaluationMode`,
 * `IsInterpretive`, `LineageKey`, or promotion thresholds.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetApplicationWorkspace)
export class GetApplicationWorkspaceOperation extends BaseRemotableOperation<GetApplicationWorkspaceInput, ApplicationWorkspace> {
    public readonly OperationKey: string = CredentialingOperation.GetApplicationWorkspace;
}
