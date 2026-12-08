import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { HookOnFailure, HookPoint, HookTargetKind } from '../rules/HookRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for creating or updating a hook binding on a Draft program version. */
export interface SaveHookInput {
    ProgramVersionID: string;
    HookID: string | null;
    Name: string;
    StageCode: ApplicationStatus | null;
    HookPoint: HookPoint;
    TargetKind: HookTargetKind;
    TargetID: string;
    IsBlocking: boolean;
    TimeoutHours: number | null;
    OnFailure: HookOnFailure;
    Sequence: number;
}

/** Output payload for `Credentialing.SaveHook`. */
export interface SaveHookOutput {
    HookID: string;
}

/**
 * Staff save for a `ProgramVersionHook` binding on a Draft program version.
 * Verifies Draft state, validates stage/timeout rules, and refuses inactive Action/Agent targets.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveHook)
export class SaveHookOperation extends BaseRemotableOperation<SaveHookInput, SaveHookOutput> {
    public readonly OperationKey: string = CredentialingOperation.SaveHook;
}
