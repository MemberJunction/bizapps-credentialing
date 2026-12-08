import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionConditionView } from './GetConditionsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** One condition item submitted for a Draft decision. */
export interface SaveConditionItemInput {
    ID: string | null;
    Body: string;
    DueOn: string;
    StandardLineageKeys: string[];
}

/** Input for `Credentialing.SaveConditions` (staff only, Draft decision only). */
export interface SaveConditionsInput {
    DecisionID: string;
    Conditions: SaveConditionItemInput[];
}

/** Output of `Credentialing.SaveConditions`. */
export interface SaveConditionsOutput {
    Conditions: DecisionConditionView[];
}

/**
 * Saves the ordered list of structured conditions and their linked standard lineage keys for a
 * Draft decision. Refuses once the decision leaves Draft (content freeze).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveConditions)
export class SaveConditionsOperation extends BaseRemotableOperation<SaveConditionsInput, SaveConditionsOutput> {
    public readonly OperationKey: string = CredentialingOperation.SaveConditions;
}
