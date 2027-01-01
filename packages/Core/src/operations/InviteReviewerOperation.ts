import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Result of issuing a magic-link invitation for a reviewer, committee member, or signatory. */
export interface PeopleLinkResult {
    EmailSent: boolean;
    InvitationUrl: string | null;
    ExpiresAt: string | null;
    InvitationNote: string | null;
}

/** Result of inviting or updating a reviewer, committee member, or signatory. */
export interface PeopleInvitationOutput extends PeopleLinkResult {
    UserID: string;
}

/** Input payload for inviting a peer reviewer to an accrediting organization. */
export interface InviteReviewerInput {
    AccreditingOrganizationID: string;
    Email: string;
    FirstName: string;
    LastName: string;
}

/**
 * Invites a peer reviewer onto an accrediting organization (`OrganizationReviewer`), ensuring their
 * user account, Common person, `Credentialing Reviewer` role, and `Credentialing` application row,
 * and issuing a magic link for external accounts.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.InviteReviewer)
export class InviteReviewerOperation extends BaseRemotableOperation<InviteReviewerInput, PeopleInvitationOutput> {
    public readonly OperationKey: string = CredentialingOperation.InviteReviewer;
}
