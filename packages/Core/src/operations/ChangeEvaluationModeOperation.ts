import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { EvaluationMode } from '../rules/StandardAuthoringRules.js';
import type { TrustRow } from './GetTrustOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.ChangeEvaluationMode`. */
export interface ChangeEvaluationModeInput {
    StandardID: string;
    To: EvaluationMode;
}

/**
 * Promotes or demotes a standard's evaluation mode under the version lock (FR-15.2, FR-15.3),
 * enforcing `PromotionRules` on fresh reads and recording a `ModeChange` row with the evidence
 * snapshot. Staff of the owning organization only.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ChangeEvaluationMode)
export class ChangeEvaluationModeOperation extends BaseRemotableOperation<ChangeEvaluationModeInput, TrustRow> {
    public readonly OperationKey: string = CredentialingOperation.ChangeEvaluationMode;
}
