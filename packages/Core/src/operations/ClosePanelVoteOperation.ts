import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { PanelVoteResult } from '../rules/PanelVoteRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.ClosePanelVote`: the application's current panel vote. */
export interface ClosePanelVoteInput {
    ApplicationID: string;
    PanelVoteID: string;
}

/** Output of `Credentialing.ClosePanelVote`: the result recorded on the application. */
export interface ClosePanelVoteOutput {
    Result: PanelVoteResult;
}

/**
 * Ends voting on an application's panel vote, counts it and records the certified result. For staff who may run
 * votes and have no conflict with the applicant. Running it again after an interruption continues where it stopped.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ClosePanelVote)
export class ClosePanelVoteOperation extends BaseRemotableOperation<ClosePanelVoteInput, ClosePanelVoteOutput> {
    public readonly OperationKey: string = CredentialingOperation.ClosePanelVote;
}
