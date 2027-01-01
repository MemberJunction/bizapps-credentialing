import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { VisitInterviewStatus } from '../rules/VisitInterviewRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for cancelling an `Open` staff interview. */
export interface CancelVisitInterviewInput {
    SiteVisitInterviewID: string;
}

/** Output payload returned after cancelling a staff interview. */
export interface CancelVisitInterviewOutput {
    Status: VisitInterviewStatus;
    LinkOff: boolean;
}

/**
 * Marks an `Open` staff interview as `Cancelled` and asks the registered interview provider once
 * after commit to turn off its active links.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CancelVisitInterview)
export class CancelVisitInterviewOperation extends BaseRemotableOperation<
    CancelVisitInterviewInput,
    CancelVisitInterviewOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CancelVisitInterview;
}
