import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { Standing } from '../rules/CredentialRules.js';
import type { StaffCredentialView } from './GetCredentialsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.ChangeCredentialStanding` (staff). */
export interface ChangeCredentialStandingInput {
    CredentialID: string;
    To: Standing;
    Reason: string;
}

/**
 * Changes an active credential's standing under `CredentialRules.CanChangeStanding`, recording a
 * `CredentialStatusChange` entry with `ChangeKind = 'Standing'`, the reason, actor, and timestamp.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ChangeCredentialStanding)
export class ChangeCredentialStandingOperation extends BaseRemotableOperation<ChangeCredentialStandingInput, StaffCredentialView> {
    public readonly OperationKey: string = CredentialingOperation.ChangeCredentialStanding;
}
