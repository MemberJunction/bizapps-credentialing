import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { ApplicationKind } from '../rules/StagePlanRules.js';
import type { PipelineAction } from '../rules/PipelineRules.js';
import type { PanelVoteStatus } from '../rules/PanelVoteRules.js';
import type { TeamKind, TeamRole, TeamStatus } from '../rules/ReviewTeamRules.js';
import type { SiteVisitFormat, SiteVisitStatus } from '../rules/SiteVisitRules.js';
import type { AttestationInput } from '../rules/SubmissionGate.js';
import type { WorkspaceSection } from './GetApplicationWorkspaceOperation.js';
import type { VisitInterviewTopic, VisitInterviewView } from './GetVisitInterviewsOperation.js';
import type { GateDocumentItem } from './GetSubmissionGateOperation.js';
import type { ObjectionStatus } from './GetDocketSummaryOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for loading full staff detail of one application. */
export interface GetApplicationDetailInput {
    ApplicationID: string;
}

/** One stage transition recorded on the application. */
export interface ApplicationStageChangeView {
    StageChangeID: string;
    FromStatus: string;
    ToStatus: string;
    ChangedByName: string;
    ChangedAt: string;
    Note: string | null;
}

/** One clock pause recorded on the application. */
export interface ApplicationClockPauseView {
    ClockPauseID: string;
    Reason: string;
    PausedByName: string;
    PausedAt: string;
    ResumedByName: string | null;
    ResumedAt: string | null;
    PausedDays: number;
}

/** One reviewer assignment on the application (staff view). */
export interface DetailReviewerView {
    ReviewAssignmentID: string;
    ReviewerNumber: number;
    ReviewerName: string;
    Status: string;
    DueAt: string | null;
    ConflictAttestedAt: string | null;
    ReviewTeamID?: string | null;
    Role?: TeamRole;
}

/** One reviewer assigned to a review team, ordered by role (staff view). */
export interface DetailReviewTeamMemberView {
    ReviewAssignmentID: string;
    ReviewerNumber: number;
    ReviewerName: string;
    Status: string;
    Role: TeamRole;
}

/** One review team on the application with its active members by role (staff view). */
export interface DetailReviewTeamView {
    ReviewTeamID: string;
    Kind: TeamKind;
    Name: string;
    Status: TeamStatus;
    Members: DetailReviewTeamMemberView[];
}

/** One site visit on the application (staff view). */
export interface DetailSiteVisitView {
    SiteVisitID: string;
    ReviewTeamID: string;
    ReviewTeamName: string;
    StartsAt: string;
    EndsAt: string;
    Format: SiteVisitFormat;
    Location: string | null;
    Agenda: string | null;
    Status: SiteVisitStatus;
    CompletedAt: string | null;
}

/** One subject contact row available for sending a new sign-in link. */
export interface DetailContactView {
    SubjectContactID: string;
    UserID: string;
    Email: string;
    ContactRole: string;
    LastInvitedAt: string | null;
}

/** Header summary of the application shown in the Pipeline detail slide panel. */
export interface ApplicationDetailHeader {
    ApplicationID: string;
    SubjectID: string;
    SubjectName: string;
    SubjectType: string;
    ProgramID: string;
    ProgramName: string;
    VersionLabel: string;
    OrganizationName: string;
    SubjectNoun: string;
    Status: ApplicationStatus;
    Kind?: ApplicationKind;
    IsRenewal: boolean;
    FollowUpBanner?: string | null;
    FollowUpRequiresCommittee?: boolean;
    IsHistorical: boolean;
    SubmittedAt: string | null;
    StageEnteredAt: string | null;
    CommitteeWindowClosesAt: string | null;
    DecidedAt: string | null;
    ClosedAt: string | null;
    WithdrawnAt: string | null;
    WithdrawalReason: string | null;
    SubmissionDispatchNote: string | null;
    RequiresScreening: boolean;
    RequiresExecutiveApproval: boolean;
    RequiresGoverningBodyAttestation: boolean;
    SiteVisitEnabled?: boolean;
    OralBoardEnabled?: boolean;
    RunningDays: number | null;
    PausedDays: number;
    ReviewersTarget: number;
    ConfirmedCount: number;
    StandardCount: number;
    CanPrefill: boolean;
    PrimaryAction: PipelineAction | null;
    RecordedAttestation: AttestationInput | null;
    AttestationStatement: string | null;
    FrozenDocuments: GateDocumentItem[];
}

/** One committee objection raised against the application (staff detail view). */
export interface ApplicationObjectionView {
    ObjectionID: string;
    RaisedByName: string;
    Note: string;
    Status: ObjectionStatus;
    Outcome: string | null;
    ResolvedByName: string | null;
    ResolvedAt: string | null;
    CreatedAt: string;
}

/** One current check recorded on the application (staff detail view). */
export interface DetailCheckView {
    ID: string;
    HookRunID?: string | null;
    Name: string;
    StageCode: string;
    Result: 'Passed' | 'Failed' | 'Needs Review';
    Summary: string | null;
    RecordedAt: string;
    OverriddenAt: string | null;
    OverrideReason: string | null;
}

/** One hook execution recorded on the application (staff detail view). */
export interface DetailHookRunView {
    ID: string;
    HookName: string;
    Status: 'Running' | 'Complete' | 'Failed' | 'Superseded';
    StartedAt: string;
    FinishedAt: string | null;
    Note: string | null;
}

/** One Credentialing human-task item raised on the application (staff detail view). */
export interface DetailStaffTaskView {
    ID: string;
    Name: string;
    Instructions: string | null;
    DueAt: string | null;
    Status: 'Open' | 'Done' | 'Rejected' | 'Withdrawn';
}

/** Output payload for `Credentialing.GetApplicationDetail`. */
export interface ApplicationDetail {
    Application: ApplicationDetailHeader;
    Contacts: DetailContactView[];
    StageHistory: ApplicationStageChangeView[];
    Pauses: ApplicationClockPauseView[];
    Reviewers: DetailReviewerView[];
    Teams?: DetailReviewTeamView[];
    SiteVisits?: DetailSiteVisitView[];
    /** All staff interviews on the application (including cancelled), with live labels and no answers. */
    VisitInterviews: VisitInterviewView[];
    /** Standards of the application's version with staff interview questions set up (never Assessment standards). */
    VisitInterviewTopics: VisitInterviewTopic[];
    /** True when the staff interview questions could not be read, so an empty `VisitInterviewTopics` does not mean none are set up. */
    VisitInterviewTopicsUnavailable: boolean;
    Objections: ApplicationObjectionView[];
    Sections: WorkspaceSection[];
    Checks: DetailCheckView[];
    HookRuns: DetailHookRunView[];
    StaffTasks: DetailStaffTaskView[];
    /** True when the current stage has at least one blocking Gate hook with no run on the current stage entry. */
    HasMissingGateRun?: boolean;
    /** During Review rubric-backed assessment standards, with anonymous evaluation counts for staff oral board closing. */
    OralBoardStandards?: DetailOralBoardStandardView[];
    /** Assessments taken online that staff can open and decide. */
    AssessmentReviews: DetailAssessmentReviewView[];
    /** The latest panel vote; null when the program has none or it has not opened. */
    PanelVote: DetailPanelVoteView | null;
}

/** The application's panel vote as staff see it: how many voted, never who or how. */
export interface DetailPanelVoteView {
    PanelVoteID: string;
    Status: PanelVoteStatus;
    /** Null once the vote is decided, and when it could not be read. */
    Turnout: { Cast: number; Eligible: number } | null;
}

/** One finished online assessment. Staff only: the applicant's workspace never carries a reference. */
export interface DetailAssessmentReviewView {
    StandardID: string;
    /** Names the assessment to the system that ran it. */
    Reference: string;
}

/** One rubric-backed During Review assessment standard summarized for staff on the Pipeline detail panel. */
export interface DetailOralBoardStandardView {
    StandardID: string;
    Code: string;
    Statement: string;
    RubricID: string;
    PassingScore: number | null;
    SubmittedEvaluationCount: number;
    Status: 'Pending' | 'Passed' | 'Failed';
    Score: number | null;
    Source: string | null;
}

/**
 * Loads the staff detail read model for one application: header with running/paused clock metrics,
 * stage history, clock pauses, assigned reviewers, contacts, and standard answers with citations.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetApplicationDetail)
export class GetApplicationDetailOperation extends BaseRemotableOperation<
    GetApplicationDetailInput,
    ApplicationDetail
> {
    public readonly OperationKey: string = CredentialingOperation.GetApplicationDetail;
}
