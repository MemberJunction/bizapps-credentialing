import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { DecisionOutcome, DecisionStatus } from '../rules/DecisionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetDecisions` (staff only, paged at 50). */
export interface GetDecisionsInput {
    AccreditingOrganizationID: string;
    Status?: DecisionStatus | 'All' | null;
    Page: number;
}

/** One row in the staff Decisions list. */
export interface DecisionListRow {
    DecisionID: string;
    ApplicationID: string;
    SubjectName: string;
    ProgramName: string;
    VersionLabel: string;
    /** A renewal application reads `Renewal` wherever it is listed (FR-13.3). */
    IsRenewal: boolean;
    ApplicationStatus: ApplicationStatus;
    Status: DecisionStatus;
    Outcome: DecisionOutcome | null;
    OutcomeWord: string | null;
    EffectiveDate: string | null;
    ReturnedAt: string | null;
    SignedAt: string | null;
    UpdatedAt: string;
}

/** Decision counts per status for the organization. */
export interface DecisionStatusCounts {
    Draft: number;
    WithExecutive: number;
    Signed: number;
}

/** Output of `Credentialing.GetDecisions`. */
export interface GetDecisionsOutput {
    Rows: DecisionListRow[];
    Total: number;
    Counts: DecisionStatusCounts;
}

/**
 * Lists decisions by status (`Draft`, `With Executive`, `Signed`) for one accrediting organization, paged at 50.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDecisions)
export class GetDecisionsOperation extends BaseRemotableOperation<GetDecisionsInput, GetDecisionsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetDecisions;
}
