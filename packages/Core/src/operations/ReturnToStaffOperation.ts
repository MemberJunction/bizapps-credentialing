import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionStatus } from '../rules/DecisionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.ReturnToStaff` (the active signatory sending a decision back). */
export interface ReturnToStaffInput {
    DecisionID: string;
    Note: string;
}

/** What returning a decision left: its ID and its status (`Draft`). */
export interface ReturnToStaffOutput {
    DecisionID: string;
    Status: DecisionStatus;
}

/**
 * The signatory's return of a decision awaiting sign-off to staff: the same effect as staff's
 * `Credentialing.ReturnDecision` (Draft, `ReturnedAt`, the note), and the application stays at
 * `Executive Sign-Off`. A note is required.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReturnToStaff)
export class ReturnToStaffOperation extends BaseRemotableOperation<ReturnToStaffInput, ReturnToStaffOutput> {
    public readonly OperationKey: string = CredentialingOperation.ReturnToStaff;
}
