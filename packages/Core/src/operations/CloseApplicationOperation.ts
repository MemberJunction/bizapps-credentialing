import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for closing a decided application. */
export interface CloseApplicationInput {
    ApplicationID: string;
    Note?: string | null;
}

/** Output payload returned after closing a decided application. */
export interface CloseApplicationOutput {
    Status: ApplicationStatus;
    ClosedAt: string;
    StageEnteredAt: string;
}

/**
 * Closes a `Decided` application (`Decided → Closed`) as staff and records a stage change.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CloseApplication)
export class CloseApplicationOperation extends BaseRemotableOperation<CloseApplicationInput, CloseApplicationOutput> {
    public readonly OperationKey: string = CredentialingOperation.CloseApplication;
}
