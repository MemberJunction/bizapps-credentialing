import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { SourceStatus } from '../rules/BindingRules.js';
import type { BindingView } from './GetBindingsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.SetBindingStatus`. */
export interface SetBindingStatusInput {
    ResponseSourceID: string;
    To: SourceStatus;
}

/**
 * Transitions a binding's status (`Proposed -> Active`, `Proposed/Active -> Retired`, `Retired -> Proposed`).
 * Activating requires `BindingRules.IsRunnable` and triggers background prefill for Draft applications
 * on the version. Allowed on Draft and Active versions for staff.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetBindingStatus)
export class SetBindingStatusOperation extends BaseRemotableOperation<SetBindingStatusInput, BindingView> {
    public readonly OperationKey: string = CredentialingOperation.SetBindingStatus;
}
