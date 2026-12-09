import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for pausing an application's review clock and requesting information from the applicant. */
export interface RequestInformationInput {
    ApplicationID: string;
    Reason: string;
}

/** Output payload returned after pausing the review clock for an information request. */
export interface RequestInformationOutput {
    Status: ApplicationStatus;
    StageEnteredAt: string;
    ClockPauseID: string;
    PausedAt: string;
    MessageID: string;
}

/**
 * Pauses an `In Review` application's clock, moves it to `Info Requested`, posts a staff
 * `With Applicant` message carrying the reason, and queues the `Info requested` notification.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RequestInformation)
export class RequestInformationOperation extends BaseRemotableOperation<
    RequestInformationInput,
    RequestInformationOutput
> {
    public readonly OperationKey: string = CredentialingOperation.RequestInformation;
}
