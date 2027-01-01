import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Staff resolution outcome recorded for one condition linked to a monitoring follow-up. */
export interface ConditionResolutionInput {
    ConditionID: string;
    Outcome: 'Met' | 'Not Met';
    Note: string | null;
}

/** Input payload for `Credentialing.ResolveFollowUp`. */
export interface ResolveFollowUpInput {
    ApplicationID: string;
    Resolutions: ConditionResolutionInput[];
}

/** Output payload for `Credentialing.ResolveFollowUp`. */
export interface ResolveFollowUpOutput {
    ApplicationID: string;
}

/**
 * Resolves an `In Review` follow-up application directly to `Decided` when
 * `FollowUpRequiresCommittee` is false, updating linked conditions (`Met` / `Not Met`) and
 * alerting staff if any condition is marked `Not Met`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResolveFollowUp)
export class ResolveFollowUpOperation extends BaseRemotableOperation<
    ResolveFollowUpInput,
    ResolveFollowUpOutput
> {
    public readonly OperationKey: string = CredentialingOperation.ResolveFollowUp;
}
