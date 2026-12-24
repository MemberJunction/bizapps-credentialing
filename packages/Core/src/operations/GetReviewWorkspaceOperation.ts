import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { AssessmentTiming } from '../rules/AssessmentRules.js';
import type { ApplicationKind } from '../rules/StagePlanRules.js';
import type { ReviewAudience } from '../rules/MessageRules.js';
import type {
    ObservationAuthorType,
    ObservationLane,
    ObservationSeverity,
    ObservationStatus,
    ObservationType,
} from '../rules/ObservationRules.js';
import type { Reaction } from '../rules/ReactionRules.js';
import type { ResponseStatus, SelfAssessment } from '../rules/ResponseRules.js';
import type { WorkspaceCitation } from './GetApplicationWorkspaceOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input identifying the application and section for `Credentialing.GetReviewWorkspace`. */
export interface GetReviewWorkspaceInput {
    ApplicationID: string;
    /** Optional when deep-linking from a notification; omitted selects the first in-scope section. */
    SectionID?: string | null;
}

/** The state of the AI review shown on the workspace (plan Task 8); review never waits on it. */
export interface ReviewWorkspaceAIReview {
    /** `None` when no run covers this section; otherwise the state of the latest run that does. */
    State: 'None' | 'Waiting' | 'Complete' | 'Could Not Run';
    /** `The AI review has not finished yet.`, `The AI review could not run: {note}`, or null. */
    Message: string | null;
    /** Whether the caller may ask for the section to be reviewed again (`Re-run AI review`). */
    CanRequest: boolean;
}

/** Header metadata returned for the review workspace screen. */
export interface ReviewWorkspaceHeader {
    ProgramName: string;
    VersionLabel: string;
    SubjectLabel: string;
    Status: ApplicationStatus;
    Kind?: ApplicationKind;
    ConflictAttestedAt: string | null;
    Audience: ReviewAudience;
    CanPost: boolean;
    CannotPostReason: string | null;
    IsRenewal: boolean;
    AIReview: ReviewWorkspaceAIReview;
}

/** One section entry in the review workspace navigation rail. */
export interface ReviewWorkspaceSection {
    SectionID: string;
    Number: string;
    Name: string;
    InScope: boolean;
}

/** Confirmed (or current) response summary shown to reviewers for a standard. */
export interface ReviewWorkspaceResponse {
    Status: ResponseStatus;
    Text: string | null;
    SelfAssessment: SelfAssessment | null;
    ConfirmedAt: string | null;
    SourceLabel: string | null;
    IsCarriedForward: boolean;
    Citations: WorkspaceCitation[];
}

/** Per-observation reaction counts from other reviewers. */
export interface ObservationTally {
    Agree: number;
    Disagree: number;
    AgreeWithChanges: number;
}

/** Projected review observation (root or one-level reply) for the section workspace. */
export interface ObservationView {
    ObservationID: string;
    AuthorLabel: string;
    AuthorType: ObservationAuthorType;
    Type: ObservationType;
    Severity: ObservationSeverity;
    Confidence: number | null;
    Body: string;
    Reasoning: string | null;
    Lane: ObservationLane;
    Status: ObservationStatus;
    IsBoardAction: boolean;
    IsAutomatedResult: boolean;
    Excerpt: string | null;
    EvidenceDocumentID: string | null;
    StartOffset: number | null;
    EndOffset: number | null;
    ExpectedValue: string | null;
    FoundValue: string | null;
    CreatedAt: string;
    ReviewRunID: string | null;
    Replies: ObservationView[];
    CanReact: boolean;
    CannotReactReason: string | null;
}

/** Assessment result and metadata shown to reviewers and staff on an Assessment standard. */
export interface ReviewWorkspaceAssessment {
    Timing: AssessmentTiming;
    PassingScore: number | null;
    Status: 'Pending' | 'Passed' | 'Failed';
    Score: number | null;
    Source: string | null;
    ExternalReference: string | null;
    RecordedAt: string | null;
}

/** One scale level option for a rubric criterion displayed in the oral board scoring form. */
export interface ReviewWorkspaceRubricScaleLevel {
    ScaleLevelID: string;
    Label: string;
    Value: number;
    Description: string | null;
    Sequence: number;
}

/** One scorable rubric criterion rendered in the oral board scoring form. */
export interface ReviewWorkspaceRubricCriterion {
    CriterionID: string;
    Name: string;
    Description: string | null;
    ScoringType: 'Levels' | 'Numeric' | 'Aggregate';
    Weight: number;
    MinValue: number | null;
    MaxValue: number | null;
    Sequence: number;
    ScaleLevels: ReviewWorkspaceRubricScaleLevel[];
}

/** Caller's own prior answer on one criterion (never another examiner's score). */
export interface ReviewWorkspaceOralBoardMyAnswer {
    CriterionID: string;
    ScaleLevelID: string | null;
    RawValue: number | null;
    Rationale: string | null;
}

/**
 * Oral board rubric context for a rubric-backed Assessment standard. Contains only rubric
 * criteria, the caller's own prior submission (if any), and the anonymous submitted count —
 * never another examiner's name or individual score.
 */
export interface ReviewWorkspaceOralBoard {
    RubricID: string;
    RubricName: string;
    CanScore: boolean;
    CannotScoreReason: string | null;
    CanClose: boolean;
    SubmittedEvaluationCount: number;
    Criteria: ReviewWorkspaceRubricCriterion[];
    MyAnswers: ReviewWorkspaceOralBoardMyAnswer[];
    MySubmittedAt: string | null;
    MyNormalizedScore: number | null;
}

/** One standard inside the requested section of the review workspace. */
export interface WorkspaceReviewStandard {
    StandardID: string;
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType?: string;
    EvaluationMode: string;
    Response: ReviewWorkspaceResponse;
    Assessment?: ReviewWorkspaceAssessment | null;
    OralBoard?: ReviewWorkspaceOralBoard | null;
    Observations: ObservationView[];
    MyReactionByObservation: Record<string, Reaction>;
    Tally: Record<string, ObservationTally>;
}

/** Complete section-scoped read model returned by `Credentialing.GetReviewWorkspace`. */
export interface ReviewWorkspace {
    Header: ReviewWorkspaceHeader;
    Sections: ReviewWorkspaceSection[];
    Standards: WorkspaceReviewStandard[];
}

/**
 * Loads the batched review workspace read model for one section of an application, enforcing
 * standing, section scope, rollout flags, and reviewer anonymity.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetReviewWorkspace)
export class GetReviewWorkspaceOperation extends BaseRemotableOperation<GetReviewWorkspaceInput, ReviewWorkspace> {
    public readonly OperationKey: string = CredentialingOperation.GetReviewWorkspace;
}
