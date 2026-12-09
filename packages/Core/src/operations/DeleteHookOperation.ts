import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for removing a hook binding from a Draft program version. */
export interface DeleteHookInput {
    HookID: string;
}

/** Output payload for `Credentialing.DeleteHook`. */
export interface DeleteHookOutput {
    HookID: string;
}

/**
 * Staff deletion of a `ProgramVersionHook` on a Draft program version.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DeleteHook)
export class DeleteHookOperation extends BaseRemotableOperation<DeleteHookInput, DeleteHookOutput> {
    public readonly OperationKey: string = CredentialingOperation.DeleteHook;
}
