import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ObservationStatus } from '../rules/ObservationRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input identifying the observation to mark resolved. */
export interface ResolveObservationInput {
    ObservationID: string;
}

/** Output returned by `Credentialing.ResolveObservation`. */
export interface ResolveObservationOutput {
    ObservationID: string;
    Status: ObservationStatus;
}

/**
 * Marks an open non-automated observation as `Resolved` for staff or an assigned reviewer.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResolveObservation)
export class ResolveObservationOperation extends BaseRemotableOperation<ResolveObservationInput, ResolveObservationOutput> {
    public readonly OperationKey: string = CredentialingOperation.ResolveObservation;
}
