import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for advancing an application along the staff review workflow. */
export interface AdvanceApplicationInput {
    ApplicationID: string;
    To: ApplicationStatus;
    ExpectedStatus: ApplicationStatus;
    Note?: string | null;
}

/** Output payload returned after advancing an application's stage. */
export interface AdvanceApplicationOutput {
    Status: ApplicationStatus;
    StageEnteredAt: string;
    CommitteeWindowClosesAt: string | null;
}

/**
 * Advances an application between staff-driven review stages (`Submitted → Screening`,
 * `Submitted → In Review`, `Screening → In Review`, `In Review → Committee`) under optimistic
 * concurrency (`ExpectedStatus`) and the version's screening toggle.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.AdvanceApplication)
export class AdvanceApplicationOperation extends BaseRemotableOperation<
    AdvanceApplicationInput,
    AdvanceApplicationOutput
> {
    public readonly OperationKey: string = CredentialingOperation.AdvanceApplication;
}
