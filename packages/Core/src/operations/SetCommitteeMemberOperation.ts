import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { PeopleInvitationOutput } from './InviteReviewerOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for adding or deactivating a committee member on an organization's committee. */
export interface SetCommitteeMemberInput {
    CommitteeID: string;
    Email: string;
    FirstName: string;
    LastName: string;
    Active: boolean;
}

/**
 * Adds or deactivates a member of an accrediting organization's deciding committee in BizApps
 * Committees: finds or creates the person of the email, grants `Credentialing Committee`, and has
 * BizApps Committees' `Committees.SetCommitteeMember` add an Active `Member` membership in the
 * committee's Active term (Committees creates the term when there is none) or end the person's Active
 * memberships; returns a magic link when the person is active and external.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetCommitteeMember)
export class SetCommitteeMemberOperation extends BaseRemotableOperation<SetCommitteeMemberInput, PeopleInvitationOutput> {
    public readonly OperationKey: string = CredentialingOperation.SetCommitteeMember;
}
