import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';
import type { SignDecisionOutput } from './SignDecisionOperation.js';

/** Input for `Credentialing.RecordDecision` (staff; versions without executive approval). */
export interface RecordDecisionInput {
    DecisionID: string;
}

/**
 * Records a Draft decision on a version without executive approval: the same transaction as
 * `Credentialing.SignDecision`, with the acting staff member as the signer.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RecordDecision)
export class RecordDecisionOperation extends BaseRemotableOperation<RecordDecisionInput, SignDecisionOutput> {
    public readonly OperationKey: string = CredentialingOperation.RecordDecision;
}
