import { CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import type {
    mjBizAppsTasksMeetingAttendeeEntity,
    mjBizAppsTasksMeetingEntity,
    mjBizAppsTasksMeetingLinkEntity,
} from '@mj-biz-apps/tasks-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { InvitationSupport } from '../operations/InvitationSupport.js';
import {
    TASKS_MEETING_ATTENDEES_ENTITY,
    TASKS_MEETING_LINKS_ENTITY,
    TASKS_MEETINGS_ENTITY,
    type ExistingTeamMeeting,
    type TeamMeetingAttendee,
    type TeamMeetingFields,
    type TeamMeetingLinkTarget,
    type TeamMeetingSchedule,
    type TeamMeetingSource,
    type TeamMeetingsData,
} from './TeamMeetings.js';

interface LinkRow {
    MeetingID: string | null;
    EntityID: string;
    RecordID: string;
}

interface MeetingStatusRow {
    ID: string;
    Status: string;
}

interface AttendeeRow {
    ID: string;
    UserID: string | null;
    Role: TeamMeetingAttendee['Role'];
}

/**
 * {@link TeamMeetingsData} over BizApps Tasks, inside the calling operation's `OperationWrite` transaction. Every read
 * and write runs as the system user (`guards/SystemUser.ts`): no Credentialing role holds a permission on Tasks'
 * meeting entities, and Tasks admits the system user as a meetings administrator (it holds a non-`UI` role with Update
 * on Meetings), so it may write a meeting organized by the staff member who scheduled it. The operation has already
 * authorized that staff member on the application before any of this runs.
 */
export class DatabaseTeamMeetingsData implements TeamMeetingsData {
    public constructor(
        private readonly scope: OperationWriteScope,
        private readonly system: UserInfo,
        private readonly organizer: UserInfo,
    ) {}

    private get provider(): IMetadataProvider {
        return this.scope.Provider;
    }

    public async FindMeeting(source: TeamMeetingSource): Promise<ExistingTeamMeeting | null> {
        const sourceEntityID = this.entityID(source.EntityName);
        const [sourceLink] = await this.read<LinkRow>(
            TASKS_MEETING_LINKS_ENTITY,
            `EntityID = '${EscapeSQLString(sourceEntityID)}' AND RecordID = '${EscapeSQLString(source.RecordID)}' AND MeetingID IS NOT NULL`,
            ['MeetingID', 'EntityID', 'RecordID'],
            1,
        );
        if (sourceLink?.MeetingID == null) {
            return null;
        }
        const meetingID = sourceLink.MeetingID;
        const id = EscapeSQLString(meetingID);
        const [meetings, attendees, links] = await Promise.all([
            this.read<MeetingStatusRow>(TASKS_MEETINGS_ENTITY, `ID = '${id}'`, ['ID', 'Status'], 1),
            this.read<AttendeeRow>(TASKS_MEETING_ATTENDEES_ENTITY, `MeetingID = '${id}'`, ['ID', 'UserID', 'Role']),
            this.read<LinkRow>(TASKS_MEETING_LINKS_ENTITY, `MeetingID = '${id}'`, ['MeetingID', 'EntityID', 'RecordID']),
        ]);
        const [meeting] = meetings;
        if (meeting == null) {
            return null;
        }
        return {
            MeetingID: meeting.ID,
            Status: meeting.Status,
            Attendees: attendees.map((a) => ({ ID: a.ID, UserID: a.UserID, Role: a.Role })),
            Links: links.map((l) => ({ EntityName: this.entityName(l.EntityID), RecordID: l.RecordID })),
        };
    }

    /**
     * The organizer's Common person: the one linked to their user, else found by email or made and linked to the user,
     * as `SetCommitteeMember` does for a committee member (`InvitationSupport.EnsureUserAndPerson`). Tasks requires a
     * person as a meeting's organizer.
     */
    public async OrganizerPersonID(organizerUserID: string): Promise<string> {
        const linked = await PersonUserLink.PersonIDForUser(organizerUserID, this.provider, this.system);
        if (linked != null) {
            return linked;
        }
        if (!UUIDsEqual(organizerUserID, this.organizer.ID)) {
            throw new Error(`The meeting organizer ${organizerUserID} is not the scheduling staff member.`);
        }
        const email = (this.organizer.Email ?? '').trim();
        if (email.length === 0) {
            throw new Error('The scheduling staff member has no email address, so no person can organize the meeting.');
        }
        const localPart = email.split('@')[0] ?? email;
        const ensured = await InvitationSupport.EnsureUserAndPerson(
            {
                Email: email,
                FirstName: (this.organizer.FirstName ?? '').trim() || localPart,
                LastName: (this.organizer.LastName ?? '').trim() || localPart,
            },
            this.provider,
            this.system,
        );
        return ensured.PersonID;
    }

    public async CreateMeeting(fields: TeamMeetingFields): Promise<string> {
        const meeting = await this.provider.GetEntityObject<mjBizAppsTasksMeetingEntity>(TASKS_MEETINGS_ENTITY, this.system);
        meeting.NewRecord();
        meeting.Status = 'Scheduled';
        meeting.Visibility = 'Private';
        meeting.CreatedByPersonID = fields.OrganizerPersonID;
        meeting.OrganizerPersonID = fields.OrganizerPersonID;
        DatabaseTeamMeetingsData.apply(meeting, fields);
        await this.scope.Save(meeting);
        return meeting.ID;
    }

    public async UpdateMeeting(meetingID: string, schedule: TeamMeetingSchedule): Promise<void> {
        const meeting = await this.loadMeeting(meetingID);
        DatabaseTeamMeetingsData.apply(meeting, schedule);
        if (meeting.Dirty) {
            await this.scope.Save(meeting);
        }
    }

    public async CancelMeeting(meetingID: string, reason: string): Promise<void> {
        const meeting = await this.loadMeeting(meetingID);
        meeting.Status = 'Cancelled';
        meeting.CancellationReason = reason;
        await this.scope.Save(meeting);
    }

    public async AddAttendee(meetingID: string, userID: string): Promise<void> {
        const [personID, user] = await Promise.all([
            PersonUserLink.PersonIDForUser(userID, this.provider, this.system),
            InvitationSupport.LoadUserByID(userID, this.provider, this.system),
        ]);
        const email = (user?.Email ?? '').trim();
        if (personID == null && email.length === 0) {
            throw new Error(`User ${userID} has neither a person nor an email address to attend the meeting with.`);
        }
        const row = await this.provider.GetEntityObject<mjBizAppsTasksMeetingAttendeeEntity>(TASKS_MEETING_ATTENDEES_ENTITY, this.system);
        row.NewRecord();
        row.MeetingID = meetingID;
        row.UserID = userID;
        row.PersonID = personID;
        row.Email = personID == null ? email : null;
        row.Role = 'Required';
        await this.scope.Save(row);
    }

    public async RemoveAttendee(attendeeID: string): Promise<void> {
        const row = await this.provider.GetEntityObject<mjBizAppsTasksMeetingAttendeeEntity>(TASKS_MEETING_ATTENDEES_ENTITY, this.system);
        if (!(await row.InnerLoad(CompositeKey.FromID(attendeeID)))) {
            return;
        }
        await this.scope.Delete(row);
    }

    public async AddLink(meetingID: string, target: TeamMeetingLinkTarget): Promise<void> {
        const link = await this.provider.GetEntityObject<mjBizAppsTasksMeetingLinkEntity>(TASKS_MEETING_LINKS_ENTITY, this.system);
        link.NewRecord();
        link.MeetingID = meetingID;
        link.EntityID = this.entityID(target.EntityName);
        link.RecordID = target.RecordID;
        await this.scope.Save(link);
    }

    private static apply(meeting: mjBizAppsTasksMeetingEntity, fields: TeamMeetingSchedule): void {
        meeting.Name = fields.Name;
        meeting.Description = fields.Description;
        meeting.StartsAt = fields.StartsAt;
        meeting.EndsAt = fields.EndsAt;
        meeting.LocationType = fields.LocationType;
        meeting.Location = fields.Location;
    }

    private async loadMeeting(meetingID: string): Promise<mjBizAppsTasksMeetingEntity> {
        const meeting = await this.provider.GetEntityObject<mjBizAppsTasksMeetingEntity>(TASKS_MEETINGS_ENTITY, this.system);
        if (!(await meeting.InnerLoad(CompositeKey.FromID(meetingID)))) {
            throw new Error(`Meeting ${meetingID} was not found.`);
        }
        return meeting;
    }

    private entityID(entityName: string): string {
        const entity = this.provider.EntityByName(entityName);
        if (entity == null) {
            throw new Error(`Entity '${entityName}' is not registered.`);
        }
        return entity.ID;
    }

    private entityName(entityID: string): string {
        const entity = this.provider.Entities.find((e) => UUIDsEqual(e.ID, entityID));
        return entity?.Name ?? entityID;
    }

    private async read<T>(entityName: string, filter: string, fields: string[], maxRows?: number): Promise<T[]> {
        const res = await RunView.FromMetadataProvider(this.provider).RunView<T>(
            {
                EntityName: entityName,
                ExtraFilter: filter,
                Fields: fields,
                ...(maxRows != null ? { MaxRows: maxRows } : { IgnoreMaxRows: true }),
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            this.system,
        );
        if (!res.Success) {
            throw new Error(`Reading ${entityName} failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results ?? [];
    }
}
