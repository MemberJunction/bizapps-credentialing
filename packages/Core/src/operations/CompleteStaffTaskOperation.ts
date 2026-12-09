import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Terminal staff outcome for an open `StaffTask`. */
export type StaffTaskOutcome = 'Done' | 'Rejected';

/** Input payload for completing or rejecting an open `StaffTask`. */
export interface CompleteStaffTaskInput {
    StaffTaskID: string;
    Outcome: StaffTaskOutcome;
    Note: string | null;
}

/** Output payload for `Credentialing.CompleteStaffTask`. */
export interface CompleteStaffTaskOutput {
    StaffTaskID: string;
    Status: StaffTaskOutcome;
    CompletedAt: string;
}

/**
 * Records staff completion or rejection of an open `StaffTask` and durably signals the waiting
 * TaskGraph Human step.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CompleteStaffTask)
export class CompleteStaffTaskOperation extends BaseRemotableOperation<
    CompleteStaffTaskInput,
    CompleteStaffTaskOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CompleteStaffTask;
}
