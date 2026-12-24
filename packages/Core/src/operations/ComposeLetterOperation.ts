import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.ComposeLetter` (staff only; writes nothing). */
export interface ComposeLetterInput {
    DecisionID: string;
}

/** Output of `Credentialing.ComposeLetter`. */
export interface ComposeLetterOutput {
    LetterText: string;
}

/**
 * Renders the organization's Decision Letter template (or default frame) from the decision's current
 * values and included recommendations, returning plain text without modifying the decision.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ComposeLetter)
export class ComposeLetterOperation extends BaseRemotableOperation<ComposeLetterInput, ComposeLetterOutput> {
    public readonly OperationKey: string = CredentialingOperation.ComposeLetter;
}
