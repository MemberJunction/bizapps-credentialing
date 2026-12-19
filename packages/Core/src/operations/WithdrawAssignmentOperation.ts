import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ReviewAssignmentStatus } from '../rules/AssignmentRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for withdrawing a reviewer's assignment. */
export interface WithdrawAssignmentInput {
    ReviewAssignmentID: string;
}

/** Output payload returned after withdrawing a review assignment. */
export interface WithdrawAssignmentOutput {
    ReviewAssignmentID: string;
    Status: ReviewAssignmentStatus;
}

/**
 * Staff-only operation withdrawing an open review assignment.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.WithdrawAssignment)
export class WithdrawAssignmentOperation extends BaseRemotableOperation<
    WithdrawAssignmentInput,
    WithdrawAssignmentOutput
> {
    public readonly OperationKey: string = CredentialingOperation.WithdrawAssignment;
}
