import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { CredentialStatus } from '../rules/CredentialRules.js';
import type { StaffCredentialView } from './GetCredentialsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** The statuses staff may move a credential to (`Expired` is reached only by date). */
export type ManualCredentialStatus = Extract<CredentialStatus, 'Suspended' | 'Active' | 'Revoked'>;

/** Input for `Credentialing.ChangeCredentialStatus` (staff). */
export interface ChangeCredentialStatusInput {
    CredentialID: string;
    To: ManualCredentialStatus;
    Reason: string;
}

/**
 * Changes a credential's status under `CredentialRules.CanChangeStatus` (FR-12.2): a status-change row
 * with the reason, actor and time, the `Credential status changed` notification, and on `Revoked` the
 * credential's pending or open cycle closed. `Revoked` is terminal.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ChangeCredentialStatus)
export class ChangeCredentialStatusOperation extends BaseRemotableOperation<ChangeCredentialStatusInput, StaffCredentialView> {
    public readonly OperationKey: string = CredentialingOperation.ChangeCredentialStatus;
}
