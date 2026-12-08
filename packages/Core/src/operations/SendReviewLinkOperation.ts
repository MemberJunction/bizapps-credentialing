import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { PeopleLinkResult } from './InviteReviewerOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Which Review-area role a re-issued sign-in link grants. */
export type ReviewLinkAudience = 'Reviewer' | 'Committee';

/** Input payload for sending a new Review-area sign-in link to an existing person. */
export interface SendReviewLinkInput {
    UserID: string;
    AccreditingOrganizationID: string;
    As: ReviewLinkAudience;
}

/**
 * Issues a fresh single-use magic link for an existing external reviewer, committee member, or
 * signatory of an accrediting organization, granting the role named by `As` after verifying their
 * standing in that organization.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SendReviewLink)
export class SendReviewLinkOperation extends BaseRemotableOperation<SendReviewLinkInput, PeopleLinkResult> {
    public readonly OperationKey: string = CredentialingOperation.SendReviewLink;
}
