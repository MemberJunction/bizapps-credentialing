import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for resuming an application's paused review clock. */
export interface ResumeReviewInput {
    ApplicationID: string;
}

/** Output payload returned after closing the open clock pause and returning to `In Review`. */
export interface ResumeReviewOutput {
    Status: ApplicationStatus;
    StageEnteredAt: string;
    ClockPauseID: string;
    ResumedAt: string;
}

/**
 * Closes an `Info Requested` application's open clock pause and returns it to `In Review`.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResumeReview)
export class ResumeReviewOperation extends BaseRemotableOperation<ResumeReviewInput, ResumeReviewOutput> {
    public readonly OperationKey: string = CredentialingOperation.ResumeReview;
}
