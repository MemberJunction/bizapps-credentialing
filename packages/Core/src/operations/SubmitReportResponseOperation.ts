import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for submitting an applicant's written response to a released team report. */
export interface SubmitReportResponseInput {
    ApplicationID: string;
    Body: string;
    DocumentIDs: string[];
}

/** Output payload returned after submitting a report response. */
export interface SubmitReportResponseOutput {
    SubmittedAt: string;
    DocumentNames: string[];
}

/**
 * Records an applicant's written response to a released team report, freezes cited library documents
 * via `DocumentFreeze.FreezeForResponse`, and queues the `Response received` notification for staff.
 * Does not advance the application's stage.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitReportResponse)
export class SubmitReportResponseOperation extends BaseRemotableOperation<
    SubmitReportResponseInput,
    SubmitReportResponseOutput
> {
    public readonly OperationKey: string = CredentialingOperation.SubmitReportResponse;
}
