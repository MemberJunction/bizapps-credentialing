import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionView } from './GetDecisionOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.SendToExecutive` (staff only). */
export interface SendToExecutiveInput {
    DecisionID: string;
}

/**
 * Validates `DecisionRules.CanLeaveDraft` and moves a Draft decision to executive sign-off.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SendToExecutive)
export class SendToExecutiveOperation extends BaseRemotableOperation<SendToExecutiveInput, DecisionView> {
    public readonly OperationKey: string = CredentialingOperation.SendToExecutive;
}
