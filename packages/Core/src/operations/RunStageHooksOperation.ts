import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input identifying the application whose latest stage entry's automations should be started. */
export interface RunStageHooksInput {
    ApplicationID: string;
}

/** Result of running/reconciling stage hooks for an application's latest stage change. */
export interface RunStageHooksOutput {
    HookRunsStarted: number;
}

/**
 * Staff recovery operation `Credentialing.RunStageHooks`: runs the idempotent Start Hooks logic
 * for an application's latest stage change when durable trigger delivery failed.
 *
 * The contract only; the server subclass in `@mj-biz-apps/credentialing-core-entities-server` runs it.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RunStageHooks)
export class RunStageHooksOperation extends BaseRemotableOperation<RunStageHooksInput, RunStageHooksOutput> {
    public readonly OperationKey: string = CredentialingOperation.RunStageHooks;
}
