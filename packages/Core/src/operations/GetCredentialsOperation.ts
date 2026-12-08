import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { CredentialStatus, Standing } from '../rules/CredentialRules.js';
import type { ManualCredentialStatus } from './ChangeCredentialStatusOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetCredentials` (staff, paged at 50). */
export interface GetCredentialsInput {
    AccreditingOrganizationID: string;
    Page: number;
}

/** One change of a credential's status or standing, as staff read it. */
export interface CredentialStatusChangeView {
    ChangeKind: 'Status' | 'Standing';
    FromStatus: string;
    ToStatus: string;
    Reason: string;
    ChangedAt: string;
    /** The person who changed it; null for the sweep. */
    ChangedByName: string | null;
}

/** One credential in the staff list. */
export interface StaffCredentialView {
    CredentialID: string;
    SubjectID: string;
    SubjectName: string;
    ProgramName: string;
    CredentialNumber: string;
    VersionLabel: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: string;
    ExpiresOn: string;
    IssuingApplicationID: string | null;
    /** The status changes `CredentialRules.CanChangeStatus` allows from the current status. */
    AllowedChanges: ManualCredentialStatus[];
    /** The standing changes `CredentialRules.CanChangeStanding` allows from the current standing and status. */
    AllowedStandingChanges: Standing[];
    History: CredentialStatusChangeView[];
}

/** Output of `Credentialing.GetCredentials`. */
export interface GetCredentialsOutput {
    Credentials: StaffCredentialView[];
    Total: number;
    Page: number;
    PageSize: number;
}

/**
 * Lists an accrediting organization's credentials for its staff, newest first, paged at 50.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetCredentials)
export class GetCredentialsOperation extends BaseRemotableOperation<GetCredentialsInput, GetCredentialsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetCredentials;
}
