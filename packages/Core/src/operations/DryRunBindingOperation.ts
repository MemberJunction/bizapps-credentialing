import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DryRunOutcome } from '../rules/BindingRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.DryRunBinding`. */
export interface DryRunBindingInput {
    ResponseSourceID: string;
    SubjectID: string;
}

/** Output of `Credentialing.DryRunBinding`. */
export interface DryRunBindingOutput {
    Outcome: DryRunOutcome;
    Value: string | null;
    Note: string;
}

/**
 * Exercises a binding against a subject holding an application on its version, and records the
 * resulting outcome and diagnostic note on the binding on success and on failure alike (FR-7.5).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DryRunBinding)
export class DryRunBindingOperation extends BaseRemotableOperation<DryRunBindingInput, DryRunBindingOutput> {
    public readonly OperationKey: string = CredentialingOperation.DryRunBinding;
}
