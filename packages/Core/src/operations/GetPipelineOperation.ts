import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { ApplicationKind } from '../rules/StagePlanRules.js';
import type { CredentialStatus } from '../rules/CredentialRules.js';
import type { CycleStatus } from '../rules/CycleRules.js';
import type { PipelineAction } from '../rules/PipelineRules.js';
import type { RenewalPipelineState } from '../rules/RenewalRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Organization-wide KPIs rendered in the Staff Pipeline header strip. */
export interface PipelineKpis {
    Active: number;
    InCommitteeWindow: number;
    ClocksPaused: number;
    MedianCycleDays: number | null;
    MedianCycleDaysPriorYear: number | null;
    CredentialsExpiringIn90Days: number;
    /** Renewable credentials whose renewal window is open and that have no renewal application (FR-13.5). */
    OpenCyclesWithoutApplication: number;
}

/** Renewal likelihood score attached to an open renewal cycle in the Pipeline. */
export interface RenewalLikelihoodScore {
    /** Whole-number score on a 0 to 100 scale. */
    Score: number;
    /** Label of the score band assigned to this cycle. */
    Label: string;
    /** ISO-8601 timestamp when the score was computed. */
    ScoredAt: string;
}

/** One credential in the Pipeline's `Renewals` filter (FR-13.5): upcoming expirations, open cycles without an application, live and lapsed renewals. */
export interface PipelineRenewalRow {
    CredentialID: string;
    SubjectID: string;
    SubjectName: string;
    ProgramName: string;
    CredentialNumber: string;
    CredentialStatus: CredentialStatus;
    /** UTC date (`YYYY-MM-DD`). */
    ExpiresOn: string;
    CycleStatus: CycleStatus | null;
    /** UTC dates (`YYYY-MM-DD`) of the non-closed cycle's window; null when every cycle is closed. */
    WindowOpensOn: string | null;
    WindowClosesOn: string | null;
    State: RenewalPipelineState;
    /** `No active version to renew on.` for an open cycle whose program has no Active version; otherwise null. */
    Note: string | null;
    RenewalApplicationID: string | null;
    RenewalApplicationStatus: ApplicationStatus | null;
    /** Renewal likelihood score for this open cycle, or null when unscored, not open, or unavailable. */
    Likelihood: RenewalLikelihoodScore | null;
}

/** One application row in the Staff Pipeline ledger. */
export interface PipelineRow {
    ApplicationID: string;
    SubjectID: string;
    SubjectName: string;
    ProgramID: string;
    ProgramName: string;
    VersionLabel: string;
    RequiresScreening: boolean;
    RequiresExecutiveApproval: boolean;
    Status: ApplicationStatus;
    Kind?: ApplicationKind;
    FollowUpRequiresCommittee?: boolean;
    IsRenewal: boolean;
    SubmittedAt: string | null;
    StageEnteredAt: string | null;
    RunningDays: number | null;
    PausedDays: number;
    ReviewersAssigned: number;
    ReviewersTarget: number;
    OpenFindings: number;
    PrimaryAction: PipelineAction | null;
    NextStage?: ApplicationStatus | null;
    DecisionID?: string | null;
}

/** Program option returned with the Pipeline for filter dropdowns. */
export interface PipelineProgramOption {
    ID: string;
    Name: string;
}

/** Input payload for loading the Staff Pipeline read model. */
export interface GetPipelineInput {
    AccreditingOrganizationID: string;
    Search?: string | null;
    Status?: ApplicationStatus[] | null;
    ProgramID?: string | null;
    /** 1-based page number (50 rows per page; values < 1 are treated as page 1). */
    Page: number;
}

/**
 * Something staff should know that no row shows: a notification the server could not deliver after
 * its last attempt (plan Task 11), naming the application it was about.
 */
export interface PipelineNotice {
    Text: string;
    ApplicationID: string | null;
    At: string;
}

/** Output payload for `Credentialing.GetPipeline`. */
export interface GetPipelineOutput {
    Kpis: PipelineKpis;
    Rows: PipelineRow[];
    Total: number;
    Programs: PipelineProgramOption[];
    /** Notifications about this organization's applications that stopped after their last delivery attempt, newest first (at most 20). */
    Notices: PipelineNotice[];
    /** The `Renewals` filter's credentials, soonest expiry first (not paged, not filtered by search or status). */
    Renewals: PipelineRenewalRow[];
    /** True when reading renewal scores failed; every renewal row's `Likelihood` is null. */
    LikelihoodUnavailable: boolean;
}

/**
 * Loads the Staff Pipeline read model for one accrediting organization in one batched read:
 * organization KPIs (with running-clock cycle-time medians), 50-row paged live applications, and
 * program filter choices. Excludes imported historical applications (FR-16.4) and validates search
 * text before any query runs (NFR-1.6).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetPipeline)
export class GetPipelineOperation extends BaseRemotableOperation<GetPipelineInput, GetPipelineOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetPipeline;
}
