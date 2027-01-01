import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ReviewAssignmentStatus } from '../rules/AssignmentRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for a reviewer marking an assignment complete. */
export interface CompleteAssignmentInput {
    ReviewAssignmentID: string;
}

/** Output payload returned after marking an assignment complete. */
export interface CompleteAssignmentOutput {
    ReviewAssignmentID: string;
    Status: ReviewAssignmentStatus;
}

/**
 * Marks the signed-in reviewer's attested assignment complete under subject and application locks.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CompleteAssignment)
export class CompleteAssignmentOperation extends BaseRemotableOperation<
    CompleteAssignmentInput,
    CompleteAssignmentOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CompleteAssignment;
}
