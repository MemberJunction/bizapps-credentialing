import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.RecordExternalCredential` (staff, FR-12.3). */
export interface RecordExternalCredentialInput {
    SubjectID: string;
    ProgramID: string;
    IssuerName: string;
    Reference: string | null;
    IssuedOn: string;
    ExpiresOn: string;
}

/** Result of recording an externally issued credential. */
export interface RecordExternalCredentialOutput {
    CredentialID: string;
    CredentialNumber: string;
}

/**
 * Records an externally issued credential directly under a credentialing program (FR-12.3):
 * allocates a credential number, sets `IssuingSource = 'External Issuer'` and
 * `IssuingApplicationID = null`, opens a `Pending` renewal cycle, and mints a verification token.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RecordExternalCredential)
export class RecordExternalCredentialOperation extends BaseRemotableOperation<RecordExternalCredentialInput, RecordExternalCredentialOutput> {
    public readonly OperationKey: string = CredentialingOperation.RecordExternalCredential;
}
