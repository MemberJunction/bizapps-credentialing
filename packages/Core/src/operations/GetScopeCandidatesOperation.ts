import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetScopeCandidates` (staff only). */
export interface GetScopeCandidatesInput {
    ApplicationID: string;
}

/** One active child organization site of an organization subject. */
export interface ScopeCandidateSite {
    OrganizationID: string;
    Name: string;
}

/** Output of `Credentialing.GetScopeCandidates`. */
export interface GetScopeCandidatesOutput {
    Sites: ScopeCandidateSite[];
}

/**
 * Lists active child organizations (`ParentID`) of the application subject's BizApps Common
 * organization (empty for Person subjects), read as the system user for staff on the decision panel.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetScopeCandidates)
export class GetScopeCandidatesOperation extends BaseRemotableOperation<
    GetScopeCandidatesInput,
    GetScopeCandidatesOutput
> {
    public readonly OperationKey: string = CredentialingOperation.GetScopeCandidates;
}
