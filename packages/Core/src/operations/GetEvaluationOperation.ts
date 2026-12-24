import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { EvaluationPanel } from './GetTrustOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.GetEvaluation`. */
export interface GetEvaluationInput {
    EvaluationRunID: string;
}

/**
 * Reads one replay evaluation as the Trust screen shows it (FR-15.6): progress, overall and
 * per-lineage agreement with past reviewers, and `Not measured` lines for lineages the corpus never
 * covered. Staff of the owning organization only.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetEvaluation)
export class GetEvaluationOperation extends BaseRemotableOperation<GetEvaluationInput, EvaluationPanel> {
    public readonly OperationKey: string = CredentialingOperation.GetEvaluation;
}
