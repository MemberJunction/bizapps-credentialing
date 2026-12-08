import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for overriding a non-passing `ApplicationCheck`. */
export interface OverrideCheckInput {
    ApplicationCheckID: string;
    Reason: string;
}

/** Output payload for `Credentialing.OverrideCheck`. */
export interface OverrideCheckOutput {
    OverriddenAt: string;
}

/**
 * Staff override for a current non-passing `ApplicationCheck` (requires a reason; refuses already
 * passed or superseded/stale checks).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.OverrideCheck)
export class OverrideCheckOperation extends BaseRemotableOperation<
    OverrideCheckInput,
    OverrideCheckOutput
> {
    public readonly OperationKey: string = CredentialingOperation.OverrideCheck;
}
