import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { CredentialStatus } from '../rules/CredentialRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for loading the Staff Executive Dashboard read model. */
export interface GetDashboardInput {
    AccreditingOrganizationID: string;
    ProgramID?: string | null;
}

/** Live application count at a single lifecycle stage. */
export interface DashboardPipelineStageCount {
    Status: ApplicationStatus;
    Count: number;
}

/** Monthly count of finalized live decisions by outcome. */
export interface DashboardDecisionsMonth {
    /** UTC month formatted `YYYY-MM`. */
    Month: string;
    Approved: number;
    Deferred: number;
    Denied: number;
}

/** Monthly reviewer agreement rate across the scoped programs. */
export interface DashboardAgreementMonth {
    /** UTC month formatted `YYYY-MM`. */
    Month: string;
    AgreeRate: number | null;
}

/** Monthly average AI prompt-run cost per live application, with unpriced run count. */
export interface DashboardAiCostMonth {
    /** UTC month formatted `YYYY-MM`. */
    Month: string;
    /** Average cost per application in USD across priced runs, or null when no run in the month has a recorded cost. */
    Cost: number | null;
    /** Number of distinct application prompt runs in the month with no recorded cost. */
    UnpricedRuns: number;
}

/** Credential count grouped by program name and credential status. */
export interface DashboardCredentialStatusCount {
    ProgramName: string;
    Status: CredentialStatus;
    Count: number;
}

/** Renewal counts for the scoped organization (and optional program). */
export interface DashboardRenewalsSummary {
    DueNext90Days: number;
    CompletedThisYear: number;
}

/** Output payload for `Credentialing.GetDashboard`. */
export interface GetDashboardOutput {
    PipelineByStage: DashboardPipelineStageCount[];
    DecisionsPerMonth: DashboardDecisionsMonth[];
    AgreementTrend: DashboardAgreementMonth[];
    AiCostPerApplication: DashboardAiCostMonth[];
    CredentialsByStatus: DashboardCredentialStatusCount[];
    Renewals: DashboardRenewalsSummary;
    IncludesHistorical: false;
}

/**
 * Loads the Staff Executive Dashboard read model (FR-16.2) for one accrediting organization
 * (optionally narrowed to one program) in one batched read: live applications only (`IsHistorical = 0`),
 * finalized live decisions per month, monthly agreement trend, AI cost per application across review,
 * verify and reading runs (surfacing unpriced runs honestly rather than as zero), credentials by program
 * and status, and renewal counts.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDashboard)
export class GetDashboardOperation extends BaseRemotableOperation<GetDashboardInput, GetDashboardOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetDashboard;
}
