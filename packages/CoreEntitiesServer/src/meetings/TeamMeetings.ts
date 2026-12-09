import { UUIDsEqual } from '@memberjunction/global';

/** BizApps Tasks' meeting entities, the ones this module writes. */
export const TASKS_MEETINGS_ENTITY = 'MJ_BizApps_Tasks: Meetings';
export const TASKS_MEETING_LINKS_ENTITY = 'MJ_BizApps_Tasks: Meeting Links';
export const TASKS_MEETING_ATTENDEES_ENTITY = 'MJ_BizApps_Tasks: Meeting Attendees';

/** The Credentialing record a team space belongs to (IsA: the review team's ID is its space's ID). */
export const REVIEW_TEAMS_ENTITY = 'MJ_BizApps_Credentialing: Review Teams';

/**
 * Collaboration's Spaces entity. Collaboration finds a space's meetings only through links naming this entity
 * (`fnCollaborationMeetingAccess`, the `Meetings In Reach` row filters and `loadSpaceMeetingCards`), so a team meeting
 * also carries a link to it, with the same record ID as its Review Teams link.
 */
export const COLLABORATION_SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';

/** How a team meets, as Credentialing records it (`SiteVisit.Format`, `OralBoardSession.Format`). */
export type TeamMeetingFormat = 'On Site' | 'Virtual' | 'Hybrid';

/** Tasks' `Meeting.LocationType` values this module writes. */
export type TeamMeetingLocationType = 'InPerson' | 'Virtual' | 'Hybrid';

/** The record a meeting was scheduled from (a site visit or an oral board session); one meeting per record. */
export interface TeamMeetingSource {
    EntityName: string;
    RecordID: string;
}

/** One link of a meeting: the entity and record it points to. */
export interface TeamMeetingLinkTarget {
    EntityName: string;
    RecordID: string;
}

/** An attendee row as read from Tasks: who it names and in which role. */
export interface TeamMeetingAttendee {
    ID: string;
    UserID: string | null;
    Role: 'Organizer' | 'Required' | 'Optional';
}

/** The meeting a source record already has. */
export interface ExistingTeamMeeting {
    MeetingID: string;
    Status: string;
    Attendees: TeamMeetingAttendee[];
    Links: TeamMeetingLinkTarget[];
}

/** What Credentialing asks for: the meeting of one scheduled record of a review team. */
export interface TeamMeetingRequest {
    Source: TeamMeetingSource;
    ReviewTeamID: string;
    Title: string;
    Description: string | null;
    StartsAt: Date;
    EndsAt: Date;
    Format: TeamMeetingFormat;
    Location: string | null;
    /** The staff member scheduling it; they organize a new meeting, and attend one a colleague made. */
    OrganizerUserID: string;
    /** The team's reviewers and assigned staff; the organizer may be among them. */
    AttendeeUserIDs: readonly string[];
}

/** The meeting's columns a reschedule changes. */
export interface TeamMeetingSchedule {
    Name: string;
    Description: string | null;
    StartsAt: Date;
    EndsAt: Date;
    LocationType: TeamMeetingLocationType;
    Location: string | null;
}

/** The meeting's own columns when it is made: its schedule and its organizer, who stays its organizer after. */
export interface TeamMeetingFields extends TeamMeetingSchedule {
    OrganizerUserID: string;
    OrganizerPersonID: string;
}

/** Persistence for {@link TeamMeetings}; the database implementation writes inside the operation's transaction. */
export interface TeamMeetingsData {
    /** The meeting linked to `source`, or null when none was made. */
    FindMeeting(source: TeamMeetingSource): Promise<ExistingTeamMeeting | null>;
    /** The Common person who organizes for `organizerUserID`, found or made. */
    OrganizerPersonID(organizerUserID: string): Promise<string>;
    /** Creates a Scheduled, Private meeting and returns its ID. */
    CreateMeeting(fields: TeamMeetingFields): Promise<string>;
    UpdateMeeting(meetingID: string, schedule: TeamMeetingSchedule): Promise<void>;
    CancelMeeting(meetingID: string, reason: string): Promise<void>;
    /** Adds `userID` as a Required attendee. */
    AddAttendee(meetingID: string, userID: string): Promise<void>;
    RemoveAttendee(attendeeID: string): Promise<void>;
    AddLink(meetingID: string, target: TeamMeetingLinkTarget): Promise<void>;
}

/** Meeting statuses past which Credentialing no longer changes a meeting. */
const FINISHED_STATUSES: ReadonlySet<string> = new Set(['Cancelled', 'Completed']);

/**
 * A review team's meetings as BizApps Tasks meetings: a site visit or an oral board session is one
 * `MJ_BizApps_Tasks: Meetings` row, Private (only its attendees read it, and through Collaboration's `Meetings In
 * Reach` only those of them seated on the team space), linked to the review team (`EntityID` = Review Teams,
 * `RecordID` = the team ID), to the team's Collaboration space (same ID, IsA), and to the
 * record it was scheduled from, which is how a reschedule or cancel finds it again. Its attendees are the team's
 * reviewers and the staff member who scheduled it, who organizes it.
 */
export class TeamMeetings {
    /** Tasks' location type for a Credentialing format. */
    public static LocationType(format: TeamMeetingFormat): TeamMeetingLocationType {
        switch (format) {
            case 'On Site':
                return 'InPerson';
            case 'Hybrid':
                return 'Hybrid';
            case 'Virtual':
                return 'Virtual';
        }
    }

    /** The meeting title of a site visit of `subjectDisplayName`. */
    public static SiteVisitTitle(subjectDisplayName: string | null | undefined): string {
        const name = (subjectDisplayName ?? '').trim();
        return name.length > 0 ? `Site visit: ${name}` : 'Site visit';
    }

    /** The meeting title of an oral board session of `subjectDisplayName`. */
    public static OralBoardSessionTitle(subjectDisplayName: string | null | undefined): string {
        const name = (subjectDisplayName ?? '').trim();
        return name.length > 0 ? `Oral board: ${name}` : 'Oral board';
    }

    /** The links every team meeting carries, in write order. */
    public static LinkTargets(source: TeamMeetingSource, reviewTeamID: string): TeamMeetingLinkTarget[] {
        return [
            { EntityName: REVIEW_TEAMS_ENTITY, RecordID: reviewTeamID },
            { EntityName: COLLABORATION_SPACES_ENTITY, RecordID: reviewTeamID },
            { EntityName: source.EntityName, RecordID: source.RecordID },
        ];
    }

    /**
     * Which users to add and which attendee rows to remove so the meeting names exactly `desiredUserIDs`. The organizer
     * row is Tasks' own (kept in step with the meeting's organizer), so it is never removed and the organizer is never
     * added a second time; rows that name no user (guests) are left alone.
     */
    public static AttendeePlan(
        existing: readonly TeamMeetingAttendee[],
        desiredUserIDs: readonly string[],
        organizerUserID: string,
    ): { Add: string[]; Remove: string[] } {
        const desired: string[] = [];
        for (const raw of desiredUserIDs) {
            const id = raw.trim();
            if (id.length === 0 || UUIDsEqual(id, organizerUserID) || desired.some((d) => UUIDsEqual(d, id))) {
                continue;
            }
            desired.push(id);
        }
        const add = desired.filter(
            (id) => !existing.some((row) => row.UserID != null && UUIDsEqual(row.UserID, id)),
        );
        const remove = existing
            .filter(
                (row) =>
                    row.Role !== 'Organizer' &&
                    row.UserID != null &&
                    !UUIDsEqual(row.UserID, organizerUserID) &&
                    !desired.some((id) => UUIDsEqual(id, row.UserID ?? '')),
            )
            .map((row) => row.ID);
        return { Add: add, Remove: remove };
    }

    /**
     * Creates the meeting of `request.Source`, or moves and re-rosters the one it has. A meeting already Cancelled or
     * Completed is left as it is. Returns the meeting's ID.
     */
    public static async Sync(request: TeamMeetingRequest, data: TeamMeetingsData): Promise<string> {
        if (!(request.EndsAt.getTime() > request.StartsAt.getTime())) {
            throw new Error('A team meeting must end after it starts.');
        }
        const existing = await data.FindMeeting(request.Source);
        if (existing != null && FINISHED_STATUSES.has(existing.Status)) {
            return existing.MeetingID;
        }

        const schedule: TeamMeetingSchedule = {
            Name: request.Title,
            Description: request.Description,
            StartsAt: request.StartsAt,
            EndsAt: request.EndsAt,
            LocationType: TeamMeetings.LocationType(request.Format),
            Location: request.Location,
        };

        let meetingID: string;
        let attendees: TeamMeetingAttendee[];
        let links: TeamMeetingLinkTarget[];
        let organizerUserID: string;
        if (existing == null) {
            meetingID = await data.CreateMeeting({
                ...schedule,
                OrganizerUserID: request.OrganizerUserID,
                OrganizerPersonID: await data.OrganizerPersonID(request.OrganizerUserID),
            });
            attendees = [];
            links = [];
            organizerUserID = request.OrganizerUserID;
        } else {
            meetingID = existing.MeetingID;
            await data.UpdateMeeting(meetingID, schedule);
            attendees = existing.Attendees;
            links = existing.Links;
            // Whoever made the meeting keeps organizing it; a colleague who reschedules it attends it
            organizerUserID = existing.Attendees.find((a) => a.Role === 'Organizer')?.UserID ?? request.OrganizerUserID;
        }

        for (const target of TeamMeetings.LinkTargets(request.Source, request.ReviewTeamID)) {
            const has = links.some((l) => l.EntityName === target.EntityName && UUIDsEqual(l.RecordID, target.RecordID));
            if (!has) {
                await data.AddLink(meetingID, target);
            }
        }

        const plan = TeamMeetings.AttendeePlan(attendees, request.AttendeeUserIDs, organizerUserID);
        for (const attendeeID of plan.Remove) {
            await data.RemoveAttendee(attendeeID);
        }
        for (const userID of plan.Add) {
            await data.AddAttendee(meetingID, userID);
        }
        return meetingID;
    }

    /**
     * Cancels the meeting of `source` with `reason`. Returns its ID, or null when `source` has no meeting; a meeting
     * already Cancelled or Completed is left as it is.
     */
    public static async Cancel(source: TeamMeetingSource, reason: string, data: TeamMeetingsData): Promise<string | null> {
        const existing = await data.FindMeeting(source);
        if (existing == null) {
            return null;
        }
        if (!FINISHED_STATUSES.has(existing.Status)) {
            await data.CancelMeeting(existing.MeetingID, reason);
        }
        return existing.MeetingID;
    }
}
