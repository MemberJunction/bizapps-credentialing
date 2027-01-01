import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { Reaction } from '../rules/ReactionRules.js';
import type { ObservationTally } from './GetReviewWorkspaceOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for recording or changing a reviewer's reaction on an AI finding. */
export interface ReactToObservationInput {
    ObservationID: string;
    Reaction: Reaction;
    Rationale?: string;
}

/** Output returned by `Credentialing.ReactToObservation` with other reviewers' reaction tally. */
export interface ReactToObservationOutput {
    Tally: ObservationTally;
}

/**
 * Records or supersedes a reviewer's reaction (`Agree`, `Disagree`, `Agree With Changes`) on an
 * active AI observation and returns the tally of other reviewers' current reactions.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReactToObservation)
export class ReactToObservationOperation extends BaseRemotableOperation<ReactToObservationInput, ReactToObservationOutput> {
    public readonly OperationKey: string = CredentialingOperation.ReactToObservation;
}
