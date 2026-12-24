import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.StartAssessment`. */
export interface StartAssessmentInput {
    ApplicationID: string;
    StandardID: string;
    /** This browser tab was the last to open it: return to an interview still in progress, which only this tab can. */
    Continue: boolean;
}

/** Where the applicant takes the assessment. `Url` may carry a one-time credential: never store or log it. */
export interface StartAssessmentOutput {
    Url: string;
    ExpiresAt: string;
    /** How long after leaving an unfinished assessment the applicant can still return to it. */
    ReturnWithinMinutes: number;
}

/**
 * Starts (or returns to) an online assessment for the applicant's own application, for the screen to show in place.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.StartAssessment)
export class StartAssessmentOperation extends BaseRemotableOperation<StartAssessmentInput, StartAssessmentOutput> {
    public readonly OperationKey: string = CredentialingOperation.StartAssessment;
}
