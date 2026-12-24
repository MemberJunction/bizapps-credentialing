import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input ending a stuck hook run with an operator-supplied reason. */
export interface EndHookRunInput {
    HookRunID: string;
    Reason: string;
}

/** Updated hook run state after ending a stuck run. */
export interface EndHookRunOutput {
    HookRunID: string;
    Status: 'Failed';
}

/**
 * Staff intervention operation `Credentialing.EndHookRun`: cancels a stuck hook run's task graph,
 * ends the run `Failed` with the reason, and writes a `Hold` (`Needs Review`) check for Gate hooks.
 *
 * The contract only; the server subclass in `@mj-biz-apps/credentialing-core-entities-server` runs it.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.EndHookRun)
export class EndHookRunOperation extends BaseRemotableOperation<EndHookRunInput, EndHookRunOutput> {
    public readonly OperationKey: string = CredentialingOperation.EndHookRun;
}
