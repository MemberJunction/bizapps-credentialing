import { describe, expect, it } from 'vitest';
import { UUIDsEqual } from '@memberjunction/global';
import {
    COLLABORATION_SPACES_ENTITY,
    REVIEW_TEAMS_ENTITY,
    TeamMeetings,
    type ExistingTeamMeeting,
    type TeamMeetingAttendee,
    type TeamMeetingFields,
    type TeamMeetingLinkTarget,
    type TeamMeetingRequest,
    type TeamMeetingSchedule,
    type TeamMeetingSource,
    type TeamMeetingStatus,
    type TeamMeetingVisibility,
    type TeamMeetingsData,
} from '../meetings/TeamMeetings.js';

const SITE_VISITS = 'MJ_BizApps_Credentialing: Site Visits';
const TEAM = 'AAAAAAAA-0000-4000-8000-000000000001';
const VISIT = 'BBBBBBBB-0000-4000-8000-000000000001';

interface FakeMeeting {
    ID: string;
    Fields: TeamMeetingFields;
    Status: TeamMeetingStatus;
    Visibility: TeamMeetingVisibility;
    CancellationReason: string | null;
    Attendees: TeamMeetingAttendee[];
    Links: TeamMeetingLinkTarget[];
}

/** An in-memory Tasks store: one row per meeting, its attendees and its links. */
class FakeData implements TeamMeetingsData {
    public readonly Meetings: FakeMeeting[] = [];
    public readonly Log: string[] = [];
    private next = 1;

    public async FindMeeting(source: TeamMeetingSource): Promise<ExistingTeamMeeting | null> {
        const found = this.Meetings.find((m) =>
            m.Links.some((l) => l.EntityName === source.EntityName && UUIDsEqual(l.RecordID, source.RecordID)),
        );
        if (found == null) {
            return null;
        }
        return {
            MeetingID: found.ID,
            Status: found.Status,
            Visibility: found.Visibility,
            Attendees: found.Attendees.map((a) => ({ ...a })),
            Links: found.Links.map((l) => ({ ...l })),
        };
    }

    public async OrganizerPersonID(organizerUserID: string): Promise<string> {
        return `PERSON-${organizerUserID}`;
    }

    public async CreateMeeting(fields: TeamMeetingFields): Promise<string> {
        const id = `MEETING-${this.next++}`;
        this.Meetings.push({
            ID: id,
            Fields: { ...fields },
            Status: 'Scheduled',
            Visibility: 'Private',
            CancellationReason: null,
            Attendees: [{ ID: `ATT-${id}-ORG`, UserID: fields.OrganizerUserID, Role: 'Organizer' }],
            Links: [],
        });
        this.Log.push(`create ${id}`);
        return id;
    }

    public async UpdateMeeting(meetingID: string, schedule: TeamMeetingSchedule): Promise<void> {
        const m = this.meeting(meetingID);
        m.Fields = { ...m.Fields, ...schedule };
        this.Log.push(`update ${meetingID}`);
    }

    public async CancelMeeting(meetingID: string, reason: string): Promise<void> {
        const m = this.meeting(meetingID);
        m.Status = 'Cancelled';
        m.CancellationReason = reason;
        this.Log.push(`cancel ${meetingID}`);
    }

    public async AddAttendee(meetingID: string, userID: string): Promise<void> {
        const m = this.meeting(meetingID);
        m.Attendees.push({ ID: `ATT-${meetingID}-${userID}`, UserID: userID, Role: 'Required' });
        this.Log.push(`attend ${userID}`);
    }

    public async RemoveAttendee(meetingID: string, attendeeID: string): Promise<void> {
        const m = this.meeting(meetingID);
        m.Attendees = m.Attendees.filter((a) => a.ID !== attendeeID);
        this.Log.push(`unattend ${attendeeID}`);
    }

    public async AddLink(meetingID: string, target: TeamMeetingLinkTarget): Promise<void> {
        this.meeting(meetingID).Links.push({ ...target });
        this.Log.push(`link ${target.EntityName}`);
    }

    private meeting(id: string): FakeMeeting {
        const m = this.Meetings.find((x) => x.ID === id);
        if (m == null) {
            throw new Error(`no meeting ${id}`);
        }
        return m;
    }
}

function request(overrides: Partial<TeamMeetingRequest> = {}): TeamMeetingRequest {
    return {
        Source: { EntityName: SITE_VISITS, RecordID: VISIT, ReviewTeamID: TEAM },
        ReviewTeamID: TEAM,
        Title: 'Site visit: Acme Clinic',
        Description: 'Agenda',
        StartsAt: new Date('2027-01-10T14:00:00Z'),
        EndsAt: new Date('2027-01-10T18:00:00Z'),
        Format: 'On Site',
        Location: '1 Main St',
        OrganizerUserID: 'STAFF-1',
        AttendeeUserIDs: ['REV-1', 'REV-2'],
        ...overrides,
    };
}

describe('TeamMeetings.LocationType', () => {
    it('maps the Credentialing formats to Tasks location types', () => {
        expect(TeamMeetings.LocationType('On Site')).toBe('InPerson');
        expect(TeamMeetings.LocationType('Virtual')).toBe('Virtual');
        expect(TeamMeetings.LocationType('Hybrid')).toBe('Hybrid');
    });
});

describe('TeamMeetings.LinkTargets', () => {
    it('links the meeting to the review team, its space, and the scheduling record', () => {
        expect(TeamMeetings.LinkTargets({ EntityName: SITE_VISITS, RecordID: VISIT, ReviewTeamID: TEAM }, TEAM)).toEqual([
            { EntityName: REVIEW_TEAMS_ENTITY, RecordID: TEAM },
            { EntityName: COLLABORATION_SPACES_ENTITY, RecordID: TEAM },
            { EntityName: SITE_VISITS, RecordID: VISIT },
        ]);
    });
});

describe('TeamMeetings.AttendeePlan', () => {
    it('adds the missing users and removes the ones no longer on the team, never the organizer row', () => {
        const plan = TeamMeetings.AttendeePlan(
            [
                { ID: 'A-ORG', UserID: 'staff-1', Role: 'Organizer' },
                { ID: 'A-1', UserID: 'REV-1', Role: 'Required' },
                { ID: 'A-3', UserID: 'REV-3', Role: 'Required' },
                { ID: 'A-GUEST', UserID: null, Role: 'Optional' },
            ],
            ['rev-1', 'REV-2', 'STAFF-1'],
            'STAFF-1',
        );
        expect(plan.Add).toEqual(['REV-2']);
        expect(plan.Remove).toEqual(['A-3']);
    });

    it('deduplicates the desired users case-insensitively and skips blanks', () => {
        const plan = TeamMeetings.AttendeePlan([], ['REV-1', 'rev-1', ' ', 'STAFF-1'], 'staff-1');
        expect(plan.Add).toEqual(['REV-1']);
        expect(plan.Remove).toEqual([]);
    });
});

describe('TeamMeetings.Sync', () => {
    it('creates a private meeting with its links and attendees on first schedule', async () => {
        const data = new FakeData();
        const id = await TeamMeetings.Sync(request(), data);
        expect(id).toBe('MEETING-1');
        const [m] = data.Meetings;
        expect(m.Fields).toMatchObject({
            Name: 'Site visit: Acme Clinic',
            Description: 'Agenda',
            LocationType: 'InPerson',
            Location: '1 Main St',
            OrganizerUserID: 'STAFF-1',
            OrganizerPersonID: 'PERSON-STAFF-1',
        });
        expect(m.Fields.StartsAt.toISOString()).toBe('2027-01-10T14:00:00.000Z');
        expect(m.Links.map((l) => l.EntityName)).toEqual([REVIEW_TEAMS_ENTITY, COLLABORATION_SPACES_ENTITY, SITE_VISITS]);
        expect(m.Attendees.map((a) => a.UserID)).toEqual(['STAFF-1', 'REV-1', 'REV-2']);
    });

    it('moves the same meeting when the visit is rescheduled, and follows the team', async () => {
        const data = new FakeData();
        await TeamMeetings.Sync(request(), data);
        const id = await TeamMeetings.Sync(
            request({
                StartsAt: new Date('2027-02-01T09:00:00Z'),
                EndsAt: new Date('2027-02-01T12:00:00Z'),
                Format: 'Virtual',
                Location: null,
                AttendeeUserIDs: ['REV-2', 'REV-3'],
            }),
            data,
        );
        expect(id).toBe('MEETING-1');
        expect(data.Meetings).toHaveLength(1);
        const [m] = data.Meetings;
        expect(m.Fields.StartsAt.toISOString()).toBe('2027-02-01T09:00:00.000Z');
        expect(m.Fields.LocationType).toBe('Virtual');
        expect(m.Fields.Location).toBeNull();
        expect(m.Attendees.map((a) => a.UserID).sort()).toEqual(['REV-2', 'REV-3', 'STAFF-1']);
        expect(m.Links).toHaveLength(3);
    });

    it('keeps the first organizer when a colleague reschedules, and seats the colleague', async () => {
        const data = new FakeData();
        await TeamMeetings.Sync(request({ AttendeeUserIDs: ['REV-1', 'STAFF-1'] }), data);
        await TeamMeetings.Sync(request({ OrganizerUserID: 'STAFF-2', AttendeeUserIDs: ['REV-1', 'STAFF-2'] }), data);
        const [m] = data.Meetings;
        expect(m.Fields.OrganizerUserID).toBe('STAFF-1');
        expect(m.Fields.OrganizerPersonID).toBe('PERSON-STAFF-1');
        expect(m.Attendees.map((a) => `${a.UserID}:${a.Role}`).sort()).toEqual(['REV-1:Required', 'STAFF-1:Organizer', 'STAFF-2:Required']);
    });

    it('adds a link that is missing on an existing meeting without duplicating the others', async () => {
        const data = new FakeData();
        await TeamMeetings.Sync(request(), data);
        data.Meetings[0].Links = data.Meetings[0].Links.filter((l) => l.EntityName !== COLLABORATION_SPACES_ENTITY);
        await TeamMeetings.Sync(request(), data);
        expect(data.Meetings[0].Links.map((l) => l.EntityName).sort()).toEqual(
            [COLLABORATION_SPACES_ENTITY, REVIEW_TEAMS_ENTITY, SITE_VISITS].sort(),
        );
    });

    it('leaves a cancelled or completed meeting alone', async () => {
        const data = new FakeData();
        await TeamMeetings.Sync(request(), data);
        data.Meetings[0].Status = 'Completed';
        data.Log.length = 0;
        const id = await TeamMeetings.Sync(request({ Title: 'Renamed' }), data);
        expect(id).toBe('MEETING-1');
        expect(data.Log).toEqual([]);
        expect(data.Meetings[0].Fields.Name).toBe('Site visit: Acme Clinic');
    });

    it('refuses an end that is not after the start', async () => {
        const data = new FakeData();
        await expect(
            TeamMeetings.Sync(request({ EndsAt: new Date('2027-01-10T14:00:00Z') }), data),
        ).rejects.toThrow(/end after it starts/);
        expect(data.Meetings).toHaveLength(0);
    });
});

describe('TeamMeetings.Cancel', () => {
    it('cancels the linked meeting with the reason', async () => {
        const data = new FakeData();
        await TeamMeetings.Sync(request(), data);
        const id = await TeamMeetings.Cancel({ EntityName: SITE_VISITS, RecordID: VISIT, ReviewTeamID: TEAM }, 'Site visit cancelled.', data);
        expect(id).toBe('MEETING-1');
        expect(data.Meetings[0].Status).toBe('Cancelled');
        expect(data.Meetings[0].CancellationReason).toBe('Site visit cancelled.');
    });

    it('does nothing when no meeting was made, or it is already over', async () => {
        const data = new FakeData();
        expect(await TeamMeetings.Cancel({ EntityName: SITE_VISITS, RecordID: VISIT, ReviewTeamID: TEAM }, 'x', data)).toBeNull();
        await TeamMeetings.Sync(request(), data);
        data.Meetings[0].Status = 'Completed';
        data.Log.length = 0;
        expect(await TeamMeetings.Cancel({ EntityName: SITE_VISITS, RecordID: VISIT, ReviewTeamID: TEAM }, 'x', data)).toBe('MEETING-1');
        expect(data.Log).toEqual([]);
    });
});

describe('TeamMeetings.SiteVisitTitle', () => {
    it('names the visit by its subject', () => {
        expect(TeamMeetings.SiteVisitTitle('  Acme Clinic ')).toBe('Site visit: Acme Clinic');
        expect(TeamMeetings.SiteVisitTitle('')).toBe('Site visit');
    });
});

describe('TeamMeetings.OralBoardSessionTitle', () => {
    it('names the session by its subject', () => {
        expect(TeamMeetings.OralBoardSessionTitle('  Dr. Rivera ')).toBe('Oral board: Dr. Rivera');
        expect(TeamMeetings.OralBoardSessionTitle(null)).toBe('Oral board');
    });
});
