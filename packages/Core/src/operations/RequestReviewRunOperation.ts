import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.RequestReviewRun`: the application, optional section, and run kind (`Review` or `Verify`). */
export interface RequestReviewRunInput {
    ApplicationID: string;
    /** Null re-runs the whole application. */
    SectionID: string | null;
    /** Defaults to `'Review'` when omitted. */
    Kind?: 'Review' | 'Verify';
}

/** Output of `Credentialing.RequestReviewRun`. */
export interface RequestReviewRunOutput {
    ReviewRunID: string;
    /** True when a run of the same scope was already waiting; that run is returned. */
    AlreadyQueued: boolean;
}

/**
 * Queues an AI review run of an application or of one section (plan Task 8). Staff of the subject's
 * organization, or a reviewer for a section in their assignment's scope. The run happens in the
 * background; no human step waits on it.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RequestReviewRun)
export class RequestReviewRunOperation extends BaseRemotableOperation<RequestReviewRunInput, RequestReviewRunOutput> {
    public readonly OperationKey: string = CredentialingOperation.RequestReviewRun;
}
