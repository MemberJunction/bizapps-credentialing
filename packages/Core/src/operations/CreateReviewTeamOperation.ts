import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamKind } from '../rules/ReviewTeamRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for creating a review team on an application. */
export interface CreateReviewTeamInput {
    ApplicationID: string;
    Kind: TeamKind;
    Name: string;
}

/** Output payload returned after creating a review team. */
export interface CreateReviewTeamOutput {
    ReviewTeamID: string;
}

/**
 * Creates a named review team (`Desk Review`, `Site Visit`, or `Oral Board` once assessments ship)
 * on an application and enqueues a Collaboration team-space reconcile when needed.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CreateReviewTeam)
export class CreateReviewTeamOperation extends BaseRemotableOperation<
    CreateReviewTeamInput,
    CreateReviewTeamOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CreateReviewTeam;
}
