import { RemoteOperationError, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, OPERATION_REFUSED } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DatabaseTeamMeetingsData } from './DatabaseTeamMeetingsData.js';
import { TeamMeetings, type TeamMeetingSource, type TeamMeetingsData } from './TeamMeetings.js';

/** The reason an oral board session's meeting is cancelled with. */
export const ORAL_BOARD_SESSION_CANCELLED_REASON = 'The oral board session was cancelled.';

/** Refusal reason when a scheduled session's linked meeting is already Completed or Cancelled. */
export const ORAL_BOARD_MEETING_TERMINAL_REASON =
    'This oral board session meeting is already completed or cancelled and cannot be rescheduled.';

/**
 * An oral board session's Tasks meeting, written in the scheduling operation's transaction: `ScheduleOralBoardSession`
 * and `UpdateOralBoardSession` create or move it and persist `session.MeetingID`, and `CancelOralBoardSession` cancels it.
 */
export class OralBoardSessionMeetings {
    public static Source(
        oralBoardSessionID: string,
        reviewTeamID: string,
        meetingID?: string | null,
    ): TeamMeetingSource {
        return {
            EntityName: CredentialingEntity.OralBoardSession,
            RecordID: oralBoardSessionID,
            ReviewTeamID: reviewTeamID,
            ...(meetingID != null ? { MeetingID: meetingID } : {}),
        };
    }

    /**
     * Creates or moves the meeting of `session`: titled by the subject, at the session's times, format and location,
     * the agenda as its description, organized by `actor` with `teamUserIDs` (the board's reviewers) attending.
     * Refuses rescheduling if the linked Tasks meeting is already Completed or Cancelled, and persists the resolved
     * canonical `MeetingID` FK back onto `session` inside `scope` when missing or changed.
     */
    public static async Sync(
        scope: OperationWriteScope,
        session: mjBizAppsCredentialingOralBoardSessionEntity,
        subjectDisplayName: string,
        teamUserIDs: readonly string[],
        actor: UserInfo,
        dataOverride?: TeamMeetingsData,
    ): Promise<string> {
        const data = dataOverride ?? new DatabaseTeamMeetingsData(scope, SystemUser.Get('Writing the oral board session meeting'), actor);
        const result = await TeamMeetings.SyncDetailed(
            {
                Source: OralBoardSessionMeetings.Source(session.ID, session.ReviewTeamID, session.MeetingID),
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
        if (!result.Mutated) {
            throw new RemoteOperationError(OPERATION_REFUSED, ORAL_BOARD_MEETING_TERMINAL_REASON);
        }
        if (session.MeetingID == null || !UUIDsEqual(session.MeetingID, result.MeetingID)) {
            session.MeetingID = result.MeetingID;
            await scope.Save(session);
        }
        return result.MeetingID;
    }

    /** Cancels the meeting of `oralBoardSessionID`, preferring direct `meetingID` FK with `MeetingLink` fallback and required review-team ownership verification. */
    public static async Cancel(
        scope: OperationWriteScope,
        oralBoardSessionID: string,
        reviewTeamID: string,
        actor: UserInfo,
        meetingID?: string | null,
        dataOverride?: TeamMeetingsData,
    ): Promise<string | null> {
        const data = dataOverride ?? new DatabaseTeamMeetingsData(scope, SystemUser.Get('Cancelling the oral board session meeting'), actor);
        return TeamMeetings.Cancel(
            OralBoardSessionMeetings.Source(oralBoardSessionID, reviewTeamID, meetingID),
            ORAL_BOARD_SESSION_CANCELLED_REASON,
            data,
        );
    }
}
