import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ReviewAssignmentStatus } from '../rules/AssignmentRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for a reviewer attesting no conflict of interest on an assignment (FR-9.2). */
export interface AttestNoConflictInput {
    ReviewAssignmentID: string;
}

/** Output payload returned after recording conflict-of-interest attestation. */
export interface AttestNoConflictOutput {
    ReviewAssignmentID: string;
    ConflictAttestedAt: string;
    Status: ReviewAssignmentStatus;
}

/**
 * Records the assigned reviewer's conflict-of-interest attestation after re-checking standing
 * under subject and application locks.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.AttestNoConflict)
export class AttestNoConflictOperation extends BaseRemotableOperation<
    AttestNoConflictInput,
    AttestNoConflictOutput
> {
    public readonly OperationKey: string = CredentialingOperation.AttestNoConflict;
}
