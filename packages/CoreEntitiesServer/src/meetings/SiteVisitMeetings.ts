import { RemoteOperationError, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, OPERATION_REFUSED } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DatabaseTeamMeetingsData } from './DatabaseTeamMeetingsData.js';
import { TeamMeetings, type TeamMeetingSource, type TeamMeetingsData } from './TeamMeetings.js';

/** The reason a site visit's meeting is cancelled with. */
export const SITE_VISIT_CANCELLED_REASON = 'The site visit was cancelled.';

/** Refusal reason when a scheduled site visit's linked meeting is already Completed or Cancelled. */
export const SITE_VISIT_MEETING_TERMINAL_REASON =
    'This site visit meeting is already completed or cancelled and cannot be rescheduled.';

/**
 * A site visit's Tasks meeting, written in the scheduling operation's transaction: `ScheduleSiteVisit` and
 * `UpdateSiteVisit` create or move it and persist `visit.MeetingID`, and `CancelSiteVisit` cancels it.
 */
export class SiteVisitMeetings {
    public static Source(
        siteVisitID: string,
        reviewTeamID: string,
        meetingID?: string | null,
    ): TeamMeetingSource {
        return {
            EntityName: CredentialingEntity.SiteVisit,
            RecordID: siteVisitID,
            ReviewTeamID: reviewTeamID,
            ...(meetingID != null ? { MeetingID: meetingID } : {}),
        };
    }

    /**
     * Creates or moves the meeting of `visit`: titled by the subject, at the visit's times, format and location, the
     * agenda as its description, organized by `actor` with `teamUserIDs` (the team's reviewers) attending.
     * Refuses rescheduling if the linked Tasks meeting is already Completed or Cancelled, and persists the resolved
     * canonical `MeetingID` FK back onto `visit` inside `scope` when missing or changed.
     */
    public static async Sync(
        scope: OperationWriteScope,
        visit: mjBizAppsCredentialingSiteVisitEntity,
        subjectDisplayName: string,
        teamUserIDs: readonly string[],
        actor: UserInfo,
        dataOverride?: TeamMeetingsData,
    ): Promise<string> {
        const data = dataOverride ?? new DatabaseTeamMeetingsData(scope, SystemUser.Get('Writing the site visit meeting'), actor);
        const result = await TeamMeetings.SyncDetailed(
            {
                Source: SiteVisitMeetings.Source(visit.ID, visit.ReviewTeamID, visit.MeetingID),
                ReviewTeamID: visit.ReviewTeamID,
                Title: TeamMeetings.SiteVisitTitle(subjectDisplayName),
                Description: visit.Agenda,
                StartsAt: visit.StartsAt,
                EndsAt: visit.EndsAt,
                Format: visit.Format,
                Location: visit.Location,
                OrganizerUserID: actor.ID,
                AttendeeUserIDs: [...teamUserIDs, actor.ID],
            },
            data,
        );
        if (!result.Mutated) {
            throw new RemoteOperationError(OPERATION_REFUSED, SITE_VISIT_MEETING_TERMINAL_REASON);
        }
        if (visit.MeetingID == null || !UUIDsEqual(visit.MeetingID, result.MeetingID)) {
            visit.MeetingID = result.MeetingID;
            await scope.Save(visit);
        }
        return result.MeetingID;
    }

    /** Cancels the meeting of `siteVisitID`, preferring direct `meetingID` FK with `MeetingLink` fallback and required review-team ownership verification. */
    public static async Cancel(
        scope: OperationWriteScope,
        siteVisitID: string,
        reviewTeamID: string,
        actor: UserInfo,
        meetingID?: string | null,
        dataOverride?: TeamMeetingsData,
    ): Promise<string | null> {
        const data = dataOverride ?? new DatabaseTeamMeetingsData(scope, SystemUser.Get('Cancelling the site visit meeting'), actor);
        return TeamMeetings.Cancel(
            SiteVisitMeetings.Source(siteVisitID, reviewTeamID, meetingID),
            SITE_VISIT_CANCELLED_REASON,
            data,
        );
    }
}
