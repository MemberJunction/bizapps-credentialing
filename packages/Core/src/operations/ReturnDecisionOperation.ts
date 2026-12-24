import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionView } from './GetDecisionOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.ReturnDecision` (staff recalling a decision from executive sign-off). */
export interface ReturnDecisionInput {
    DecisionID: string;
    Note?: string | null;
}

/**
 * Recalls a `With Executive` decision back to `Draft` while leaving its application at `Executive Sign-Off`.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReturnDecision)
export class ReturnDecisionOperation extends BaseRemotableOperation<ReturnDecisionInput, DecisionView> {
    public readonly OperationKey: string = CredentialingOperation.ReturnDecision;
}
