import type { UserInfo } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DatabaseTeamMeetingsData } from './DatabaseTeamMeetingsData.js';
import { TeamMeetings, type TeamMeetingSource } from './TeamMeetings.js';

/** The reason a site visit's meeting is cancelled with. */
export const SITE_VISIT_CANCELLED_REASON = 'The site visit was cancelled.';

/**
 * A site visit's Tasks meeting, written in the scheduling operation's transaction: `ScheduleSiteVisit` and
 * `UpdateSiteVisit` create or move it, `CancelSiteVisit` cancels it.
 */
export class SiteVisitMeetings {
    public static Source(siteVisitID: string): TeamMeetingSource {
        return { EntityName: CredentialingEntity.SiteVisit, RecordID: siteVisitID };
    }

    /**
     * Creates or moves the meeting of `visit`: titled by the subject, at the visit's times, format and location, the
     * agenda as its description, organized by `actor` with `teamUserIDs` (the team's reviewers) attending.
     */
    public static async Sync(
        scope: OperationWriteScope,
        visit: mjBizAppsCredentialingSiteVisitEntity,
        subjectDisplayName: string,
        teamUserIDs: readonly string[],
        actor: UserInfo,
    ): Promise<string> {
        const data = new DatabaseTeamMeetingsData(scope, SystemUser.Get('Writing the site visit meeting'), actor);
        return TeamMeetings.Sync(
            {
                Source: SiteVisitMeetings.Source(visit.ID),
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
    }

    /** Cancels the meeting of `siteVisitID`, when it has one. */
    public static async Cancel(scope: OperationWriteScope, siteVisitID: string, actor: UserInfo): Promise<string | null> {
        const data = new DatabaseTeamMeetingsData(scope, SystemUser.Get('Cancelling the site visit meeting'), actor);
        return TeamMeetings.Cancel(SiteVisitMeetings.Source(siteVisitID), SITE_VISIT_CANCELLED_REASON, data);
    }
}
