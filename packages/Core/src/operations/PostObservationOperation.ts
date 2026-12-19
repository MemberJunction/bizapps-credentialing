import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ObservationView } from './GetReviewWorkspaceOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.PostObservation` (internal commentary or one-level reply). */
export interface PostObservationInput {
    ApplicationID: string;
    StandardID: string | null;
    Body: string;
    ParentObservationID?: string;
    MentionReviewerNumbers?: number[];
    MentionAgents?: string[];
}

/**
 * Posts a human commentary observation (always Internal lane) or a one-level reply inheriting its
 * parent's application, standard, and lane. `AuthorUserID` is always derived from the caller.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.PostObservation)
export class PostObservationOperation extends BaseRemotableOperation<PostObservationInput, ObservationView> {
    public readonly OperationKey: string = CredentialingOperation.PostObservation;
}
