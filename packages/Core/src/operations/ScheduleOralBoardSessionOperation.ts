import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { OralBoardSessionFormat } from '../rules/OralBoardSessionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for scheduling an oral board session on an application. */
export interface ScheduleOralBoardSessionInput {
    ApplicationID: string;
    ReviewTeamID: string;
    StartsAt: string;
    EndsAt: string;
    Format: OralBoardSessionFormat;
    Location: string | null;
    Agenda: string | null;
}

/** Output payload returned after scheduling an oral board session. */
export interface ScheduleOralBoardSessionOutput {
    OralBoardSessionID: string;
}

/**
 * Schedules a `Scheduled` session of an active `Oral Board` review team, and creates the team's BizApps Tasks meeting
 * for it (organized by the scheduling staff member, the team's reviewers attending, linked to the team space).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ScheduleOralBoardSession)
export class ScheduleOralBoardSessionOperation extends BaseRemotableOperation<
    ScheduleOralBoardSessionInput,
    ScheduleOralBoardSessionOutput
> {
    public readonly OperationKey: string = CredentialingOperation.ScheduleOralBoardSession;
}
