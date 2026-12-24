import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { FollowUpKind } from '../rules/FollowUpRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for `Credentialing.StartFollowUpApplication`. */
export interface StartFollowUpApplicationInput {
    CredentialID: string;
    Kind: FollowUpKind;
    ConditionIDs: string[];
    SectionIDs: string[];
}

/** Output payload for `Credentialing.StartFollowUpApplication`. */
export interface StartFollowUpApplicationOutput {
    ApplicationID: string;
}

/**
 * Creates a scoped Draft follow-up application (`Monitoring Report`, `Interim Report`, or
 * `Substantive Change`) against an Active credential, links conditions on monitoring reports, and
 * notifies the subject's contacts.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.StartFollowUpApplication)
export class StartFollowUpApplicationOperation extends BaseRemotableOperation<
    StartFollowUpApplicationInput,
    StartFollowUpApplicationOutput
> {
    public readonly OperationKey: string = CredentialingOperation.StartFollowUpApplication;
}
