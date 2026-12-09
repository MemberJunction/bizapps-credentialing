import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.ResolveObjection` (staff only). */
export interface ResolveObjectionInput {
    ObjectionID: string;
    Outcome: string;
}

/** Output of `Credentialing.ResolveObjection`. */
export type ResolveObjectionOutput = Record<string, never>;

/**
 * Resolves an open committee objection with a staff-recorded outcome.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResolveObjection)
export class ResolveObjectionOperation extends BaseRemotableOperation<ResolveObjectionInput, ResolveObjectionOutput> {
    public readonly OperationKey: string = CredentialingOperation.ResolveObjection;
}
