import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.SignDecision` (an active signatory of the subject's organization). */
export interface SignDecisionInput {
    DecisionID: string;
}

/** What signing (or recording) a decision issued: the credential when the outcome issued or renewed one. */
export interface SignDecisionOutput {
    DecisionID: string;
    CredentialID: string | null;
    CredentialNumber: string | null;
}

/**
 * Signs a decision awaiting executive sign-off and issues its credential in one transaction (FR-11.5):
 * the decision `Signed` with the server's signer, name, title and time, the application `Decided`, the
 * credential issued or renewed with its renewal cycle, and the decision letter stored once.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SignDecision)
export class SignDecisionOperation extends BaseRemotableOperation<SignDecisionInput, SignDecisionOutput> {
    public readonly OperationKey: string = CredentialingOperation.SignDecision;
}
