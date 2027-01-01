import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.RaiseObjection`. */
export interface RaiseObjectionInput {
    ApplicationID: string;
    Note: string;
}

/** Output of `Credentialing.RaiseObjection`. */
export interface RaiseObjectionOutput {
    ObjectionID: string;
}

/**
 * Records a committee member's objection during the passive approval window, halting automated
 * advancement until staff resolve it.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RaiseObjection)
export class RaiseObjectionOperation extends BaseRemotableOperation<RaiseObjectionInput, RaiseObjectionOutput> {
    public readonly OperationKey: string = CredentialingOperation.RaiseObjection;
}
