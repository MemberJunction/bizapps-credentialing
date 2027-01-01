import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionConditionView } from './GetConditionsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.WaiveCondition` (staff only, signed decision). */
export interface WaiveConditionInput {
    ConditionID: string;
    Reason: string;
}

/** Output of `Credentialing.WaiveCondition`. */
export interface WaiveConditionOutput {
    Condition: DecisionConditionView;
}

/**
 * Waives an open or submitted condition on a signed decision with a mandatory reason (staff only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.WaiveCondition)
export class WaiveConditionOperation extends BaseRemotableOperation<WaiveConditionInput, WaiveConditionOutput> {
    public readonly OperationKey: string = CredentialingOperation.WaiveCondition;
}
