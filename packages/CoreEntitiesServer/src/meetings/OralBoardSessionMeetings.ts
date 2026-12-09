import type { UserInfo } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DatabaseTeamMeetingsData } from './DatabaseTeamMeetingsData.js';
import { TeamMeetings, type TeamMeetingSource } from './TeamMeetings.js';

/** The reason an oral board session's meeting is cancelled with. */
export const ORAL_BOARD_SESSION_CANCELLED_REASON = 'The oral board session was cancelled.';

/**
 * An oral board session's Tasks meeting, written in the scheduling operation's transaction: `ScheduleOralBoardSession`
 * and `UpdateOralBoardSession` create or move it, `CancelOralBoardSession` cancels it.
 */
export class OralBoardSessionMeetings {
    public static Source(oralBoardSessionID: string): TeamMeetingSource {
        return { EntityName: CredentialingEntity.OralBoardSession, RecordID: oralBoardSessionID };
    }

    /**
     * Creates or moves the meeting of `session`: titled by the subject, at the session's times, format and location,
     * the agenda as its description, organized by `actor` with `teamUserIDs` (the board's reviewers) attending.
     */
    public static async Sync(
        scope: OperationWriteScope,
        session: mjBizAppsCredentialingOralBoardSessionEntity,
        subjectDisplayName: string,
        teamUserIDs: readonly string[],
        actor: UserInfo,
    ): Promise<string> {
        const data = new DatabaseTeamMeetingsData(scope, SystemUser.Get('Writing the oral board session meeting'), actor);
        return TeamMeetings.Sync(
            {
                Source: OralBoardSessionMeetings.Source(session.ID),
                ReviewTeamID: session.ReviewTeamID,
                Title: TeamMeetings.OralBoardSessionTitle(subjectDisplayName),
                Description: session.Agenda,
                StartsAt: session.StartsAt,
                EndsAt: session.EndsAt,
                Format: session.Format,
                Location: session.Location,
                OrganizerUserID: actor.ID,
                AttendeeUserIDs: [...teamUserIDs, actor.ID],
            },
            data,
        );
    }

    /** Cancels the meeting of `oralBoardSessionID`, when it has one. */
    public static async Cancel(scope: OperationWriteScope, oralBoardSessionID: string, actor: UserInfo): Promise<string | null> {
        const data = new DatabaseTeamMeetingsData(scope, SystemUser.Get('Cancelling the oral board session meeting'), actor);
        return TeamMeetings.Cancel(OralBoardSessionMeetings.Source(oralBoardSessionID), ORAL_BOARD_SESSION_CANCELLED_REASON, data);
    }
}
