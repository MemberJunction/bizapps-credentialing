import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { PeopleInvitationOutput } from './InviteReviewerOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for naming or deactivating an authorized signatory on an accrediting organization. */
export interface SetSignatoryInput {
    AccreditingOrganizationID: string;
    Email: string;
    FirstName: string;
    LastName: string;
    Title: string;
    Active: boolean;
}

/**
 * Names or updates an authorized signatory (`OrganizationSignatory`) on an accrediting organization,
 * ensuring the `Credentialing Committee` role so they reach the Review area and issuing a magic link
 * when active and external.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetSignatory)
export class SetSignatoryOperation extends BaseRemotableOperation<SetSignatoryInput, PeopleInvitationOutput> {
    public readonly OperationKey: string = CredentialingOperation.SetSignatory;
}
