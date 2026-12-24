import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamStatus } from '../rules/ReviewTeamRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for dissolving an active review team. */
export interface DissolveReviewTeamInput {
    ReviewTeamID: string;
}

/** Output payload returned after dissolving a review team. */
export interface DissolveReviewTeamOutput {
    ReviewTeamID: string;
    Status: TeamStatus;
}

/**
 * Dissolves an active review team, cancels its planned and confirmed site visits and its open staff
 * interviews, and enqueues a Collaboration team-space reconcile to remove and close any team
 * sub-space.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DissolveReviewTeam)
export class DissolveReviewTeamOperation extends BaseRemotableOperation<
    DissolveReviewTeamInput,
    DissolveReviewTeamOutput
> {
    public readonly OperationKey: string = CredentialingOperation.DissolveReviewTeam;
}
