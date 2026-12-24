import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { OralBoardSessionFormat, OralBoardSessionStatus } from '../rules/OralBoardSessionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for moving or editing a `Scheduled` oral board session. */
export interface UpdateOralBoardSessionInput {
    OralBoardSessionID: string;
    StartsAt: string;
    EndsAt: string;
    Format: OralBoardSessionFormat;
    Location: string | null;
    Agenda: string | null;
}

/** Output payload returned after updating an oral board session. */
export interface UpdateOralBoardSessionOutput {
    OralBoardSessionID: string;
    Status: OralBoardSessionStatus;
    StartsAt: string;
    EndsAt: string;
    Format: OralBoardSessionFormat;
    Location: string | null;
    Agenda: string | null;
}

/**
 * Moves or edits a `Scheduled` oral board session, and moves and re-rosters its BizApps Tasks meeting.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.UpdateOralBoardSession)
export class UpdateOralBoardSessionOperation extends BaseRemotableOperation<
    UpdateOralBoardSessionInput,
    UpdateOralBoardSessionOutput
> {
    public readonly OperationKey: string = CredentialingOperation.UpdateOralBoardSession;
}
