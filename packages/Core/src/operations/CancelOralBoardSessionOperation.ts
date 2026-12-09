import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { OralBoardSessionStatus } from '../rules/OralBoardSessionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for cancelling a `Scheduled` oral board session. */
export interface CancelOralBoardSessionInput {
    OralBoardSessionID: string;
}

/** Output payload returned after cancelling an oral board session. */
export interface CancelOralBoardSessionOutput {
    OralBoardSessionID: string;
    Status: OralBoardSessionStatus;
}

/**
 * Marks a `Scheduled` oral board session `Cancelled` and cancels its BizApps Tasks meeting.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CancelOralBoardSession)
export class CancelOralBoardSessionOperation extends BaseRemotableOperation<
    CancelOralBoardSessionInput,
    CancelOralBoardSessionOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CancelOralBoardSession;
}
