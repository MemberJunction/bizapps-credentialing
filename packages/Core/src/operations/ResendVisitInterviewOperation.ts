import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { VisitInterviewSendOutcome } from '../rules/VisitInterviewRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for sending a new link, updating the due date, or asking a person again. */
export interface ResendVisitInterviewInput {
    SiteVisitInterviewID: string;
    DueAt: string;
}

/** Output payload returned after resending a staff interview. */
export interface ResendVisitInterviewOutput {
    Outcome: VisitInterviewSendOutcome;
}

/**
 * Reopens (or refreshes) a staff interview with a new due date and asks the registered interview
 * provider to send a fresh link after commit.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResendVisitInterview)
export class ResendVisitInterviewOperation extends BaseRemotableOperation<
    ResendVisitInterviewInput,
    ResendVisitInterviewOutput
> {
    public readonly OperationKey: string = CredentialingOperation.ResendVisitInterview;
}
