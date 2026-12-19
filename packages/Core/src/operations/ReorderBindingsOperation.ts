import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { BindingView } from './GetBindingsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.ReorderBindings`: full ordered list of binding IDs for one standard. */
export interface ReorderBindingsInput {
    StandardID: string;
    ResponseSourceIDs: string[];
}

/** Output of `Credentialing.ReorderBindings`: updated binding views in rank order. */
export interface ReorderBindingsOutput {
    Bindings: BindingView[];
}

/**
 * Reorders all bindings of a standard on a Draft or Active version (FR-7.5).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReorderBindings)
export class ReorderBindingsOperation extends BaseRemotableOperation<ReorderBindingsInput, ReorderBindingsOutput> {
    public readonly OperationKey: string = CredentialingOperation.ReorderBindings;
}
