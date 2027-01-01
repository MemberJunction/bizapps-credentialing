import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { RecommendationView } from './GetDecisionOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** One recommendation item submitted by staff in sequence order. */
export interface SaveRecommendationItem {
    RecommendationID?: string | null;
    Body: string;
    SourceObservationID?: string | null;
    IsIncluded: boolean;
}

/** Input for `Credentialing.SaveRecommendations` (staff only, Draft decision only). */
export interface SaveRecommendationsInput {
    DecisionID: string;
    Items: SaveRecommendationItem[];
}

/** Output of `Credentialing.SaveRecommendations`. */
export interface SaveRecommendationsOutput {
    Recommendations: RecommendationView[];
}

/**
 * Saves the ordered list of recommendations for a Draft decision, keeping source observation links.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveRecommendations)
export class SaveRecommendationsOperation extends BaseRemotableOperation<SaveRecommendationsInput, SaveRecommendationsOutput> {
    public readonly OperationKey: string = CredentialingOperation.SaveRecommendations;
}
