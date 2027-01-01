import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { PromotionThresholds } from '../rules/PromotionRules.js';
import type { mjBizAppsCredentialingEvaluationRunEntity } from '@mj-biz-apps/credentialing-entities';
import type { EvaluationMode } from '../rules/StandardAuthoringRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.GetTrust`. */
export interface GetTrustInput {
    ProgramVersionID: string;
}

/** Program-version KPI summary shown at the top of the Trust screen (FR-15.4). */
export interface TrustKpis {
    ObservationsReviewed: number;
    Agreement: number | null;
    Automated: number;
    HumanAlways: number;
}

/** One standard row in the Trust screen's ledger (FR-15.4). */
export interface TrustRow {
    StandardID: string;
    Code: string;
    Statement: string;
    Mode: EvaluationMode;
    IsInterpretive: boolean;
    AgreeRate: number | null;
    Observations: number;
    Reviewers: number;
    ReplayFloor: number | null;
    CanRaiseTo: EvaluationMode | null;
    CannotRaiseReason: string | null;
    CanLower: boolean;
}

/** One month in the version's agreement trend series. */
export interface TrustMonthlyPoint {
    Month: string;
    AgreeRate: number | null;
}

/** One section's aggregated agreement statistics (FR-15.4, FR-15.5). */
export interface TrustSectionPoint {
    SectionNumber: string;
    Name: string;
    AgreeRate: number | null;
    Observations: number;
}

/** A replay evaluation's status (the `Status` CHECK of `EvaluationRun`). */
export type EvaluationRunStatus = mjBizAppsCredentialingEvaluationRunEntity['Status'];

/**
 * One standard's line of an evaluation (FR-15.6). `Agreement` is the replay floor this evaluation
 * measured for the standard's lineage; null when the corpus held no human commentary on it
 * (`Not measured`, which is not zero) or while the evaluation has not finished.
 */
export interface EvaluationLineage {
    LineageKey: string;
    Code: string;
    Statement: string;
    HumanObservations: number;
    Matched: number;
    Agreement: number | null;
}

/** The evaluation panel of the Trust screen (review plan Task 17), and the output of `Credentialing.GetEvaluation`. */
export interface EvaluationPanel {
    EvaluationRunID: string;
    ProgramVersionID: string;
    Status: EvaluationRunStatus;
    StartedAt: string | null;
    FinishedAt: string | null;
    ApplicationsPlanned: number;
    ApplicationsDone: number;
    PairsJudged: number;
    /** Share of all human observations of the corpus the assistant also raised; null until measured. */
    Agreement: number | null;
    Note: string | null;
    ConfigurationHash: string;
    /** One line per standard of the version, in tree order. */
    Lineages: EvaluationLineage[];
}

/** Output of `Credentialing.GetTrust`. */
export interface GetTrustOutput {
    Kpis: TrustKpis;
    Thresholds: PromotionThresholds;
    PromotionEnabled: boolean;
    Ledger: TrustRow[];
    MonthlyTrend: TrustMonthlyPoint[];
    BySection: TrustSectionPoint[];
    /** The version's latest evaluation; null when none has run (then `EvaluationStart` says whether one may). */
    Evaluation: EvaluationPanel | null;
    /** Whether an evaluation may start on this version now, and the sentence why not. */
    EvaluationStart: { CanStart: boolean; Reason: string | null };
}

/**
 * Loads trust KPIs, promotion thresholds, per-standard agreement statistics and mode readiness,
 * monthly agreement trends, per-section agreement, and evaluation summary for one program version
 * (FR-15.4). Staff of the owning organization only.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetTrust)
export class GetTrustOperation extends BaseRemotableOperation<GetTrustInput, GetTrustOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetTrust;
}
