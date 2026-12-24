import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { BindingSourceMode } from '../rules/BindingRules.js';
import type { BindingView } from './GetBindingsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Source types authored on the Data Bindings screen. */
export type BindableSourceType = 'Host Query' | 'Prior Response';

/** Input of `Credentialing.SaveBinding`: creates a new binding or remaps an existing one, landing on `Proposed`. */
export interface SaveBindingInput {
    ResponseSourceID?: string | null;
    StandardID: string;
    SourceType: BindableSourceType;
    QueryID?: string | null;
    ResultField?: string | null;
    PartyParameter?: string | null;
    Mode: BindingSourceMode;
}

/**
 * Creates or remaps a `Host Query` or `Prior Response` binding on a standard of a Draft or Active
 * version; always lands on `Proposed` so a person activates it separately (BR-1, FR-7.5).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveBinding)
export class SaveBindingOperation extends BaseRemotableOperation<SaveBindingInput, BindingView> {
    public readonly OperationKey: string = CredentialingOperation.SaveBinding;
}
