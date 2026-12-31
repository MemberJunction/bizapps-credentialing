import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
    RemoteOperationError,
    type BaseEntity,
    type EntityInfo,
    type IMetadataProvider,
    type IRunViewProvider,
    type RunViewParams,
    type RunViewResult,
    type UserInfo,
} from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';
import { CredentialingEntity, NOT_FOUND_REASON, OPERATION_REFUSED } from '@mj-biz-apps/credentialing-core';
import {
    mjBizAppsCredentialingOralBoardSessionEntity,
    mjBizAppsCredentialingSiteVisitEntity,
} from '@mj-biz-apps/credentialing-entities';
import { mjBizAppsTasksMeetingAttendeeEntity } from '@mj-biz-apps/tasks-entities';
import { APPLICATION_LOCK_BUSY_REASON, AUTHORING_LOCK_BUSY_REASON, AuthoringLock, USER_EMAIL_LOCK_BUSY_REASON } from '../guards/AuthoringLock.js';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import type { SQLServerLockCapableProvider } from '../guards/SQLServerLockProvider.js';
import { DatabaseTeamMeetingsData, MEETING_DATA_UNAVAILABLE_REASON } from '../meetings/DatabaseTeamMeetingsData.js';
import {
    ORAL_BOARD_MEETING_TERMINAL_REASON,
    ORAL_BOARD_SESSION_CANCELLED_REASON,
    OralBoardSessionMeetings,
} from '../meetings/OralBoardSessionMeetings.js';
import {
    SITE_VISIT_CANCELLED_REASON,
    SITE_VISIT_MEETING_TERMINAL_REASON,
    SiteVisitMeetings,
} from '../meetings/SiteVisitMeetings.js';
import {
    COLLABORATION_SPACES_ENTITY,
    REVIEW_TEAMS_ENTITY,
    TASKS_MEETING_ATTENDEES_ENTITY,
    TASKS_MEETING_LINKS_ENTITY,
    TASKS_MEETINGS_ENTITY,
    TeamMeetings,
    type ExistingTeamMeeting,
    type TeamMeetingAttendee,
    type TeamMeetingFields,
    type TeamMeetingLinkTarget,
    type TeamMeetingSchedule,
    type TeamMeetingSource,
    type TeamMeetingStatus,
    type TeamMeetingVisibility,
    type TeamMeetingsData,
} from '../meetings/TeamMeetings.js';
import { MakeEntity, MakeEntityInfo, MakeUser, ViewRows } from './support/TestDoubles.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const SESSION_ID = 'a1b2c3d4-1111-4111-8111-abcdef000001';
const OTHER_SESSION_ID = 'a1b2c3d4-1111-4111-8111-abcdef000099';
const VISIT_ID = 'b2c3d4e5-2222-4222-8222-abcdef000002';
const TEAM_ID = 'c3d4e5f6-3333-4333-8333-abcdef000003';
const OTHER_TEAM_ID = 'c3d4e5f6-3333-4333-8333-abcdef000099';
const STAFF_ID = 'd4e5f6a1-4444-4444-8444-abcdef000004';
const REVIEWER_ID = 'e5f6a1b2-5555-4555-8555-abcdef000005';
const MEETING_ID_1 = 'f6a1b2c3-6666-4666-8666-abcdef000006';
const MEETING_ID_2 = 'a2b3c4d5-7777-4777-8777-abcdef000007';
const ATTENDEE_ID_1 = 'b3c4d5e6-8888-4888-8888-abcdef000008';
const LINK_ID_1 = 'c4d5e6f7-9999-4999-8999-abcdef000009';
const LINK_ID_2 = 'd5e6f7a8-aaaa-4aaa-8aaa-abcdef000010';
const LINK_ID_3 = 'e6f7a8b9-bbbb-4bbb-8bbb-abcdef000011';
const LINK_ID_4 = 'f7a8b9c1-dddd-4ddd-8ddd-abcdef000013';
const SERIES_ID_1 = 'a8b9c1d2-eeee-4eee-8eee-abcdef000014';
const SYSTEM_USER_ID = 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
const ATTACKER_USER_ID = 'f7a8b9c0-cccc-4ccc-8ccc-abcdef000012';

interface FakeMeetingRecord {
    ID: string;
    Fields: TeamMeetingFields;
    Status: TeamMeetingStatus;
    Visibility: TeamMeetingVisibility;
    CancellationReason: string | null;
    Attendees: TeamMeetingAttendee[];
    Links: TeamMeetingLinkTarget[];
}

class InMemoryTeamMeetingsData implements TeamMeetingsData {
    public readonly Meetings: FakeMeetingRecord[] = [];
    public readonly FindCalls: TeamMeetingSource[] = [];
    public readonly Mutations: string[] = [];
    private nextIds: string[];

    public constructor(nextIds: string[] = [MEETING_ID_1, MEETING_ID_2]) {
        this.nextIds = [...nextIds];
    }

    public async FindMeeting(source: TeamMeetingSource): Promise<ExistingTeamMeeting | null> {
        this.FindCalls.push({ ...source });
        const byDirectId =
            source.MeetingID != null
                ? this.Meetings.find((m) => UUIDsEqual(m.ID, source.MeetingID!))
                : undefined;
        const found =
            byDirectId ??
            this.Meetings.find((m) =>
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
        const id = this.nextIds.shift() ?? `MEETING-${this.Meetings.length + 1}`;
        this.Meetings.push({
            ID: id,
            Fields: { ...fields },
            Status: 'Scheduled',
            Visibility: 'Private',
            CancellationReason: null,
            Attendees: [{ ID: `ATT-${id}-ORG`, UserID: fields.OrganizerUserID, Role: 'Organizer' }],
            Links: [],
        });
        this.Mutations.push(`create:${id}`);
        return id;
    }

    public async UpdateMeeting(meetingID: string, schedule: TeamMeetingSchedule): Promise<void> {
        const found = this.Meetings.find((m) => UUIDsEqual(m.ID, meetingID));
        if (found == null) {
            throw new Error(`Missing meeting ${meetingID}`);
        }
        found.Fields = { ...found.Fields, ...schedule };
        this.Mutations.push(`update:${meetingID}`);
    }

    public async CancelMeeting(meetingID: string, reason: string): Promise<void> {
        const found = this.Meetings.find((m) => UUIDsEqual(m.ID, meetingID));
        if (found == null) {
            throw new Error(`Missing meeting ${meetingID}`);
        }
        found.Status = 'Cancelled';
        found.CancellationReason = reason;
        this.Mutations.push(`cancel:${meetingID}`);
    }

    public async AddAttendee(meetingID: string, userID: string): Promise<void> {
        const found = this.Meetings.find((m) => UUIDsEqual(m.ID, meetingID));
        if (found == null) {
            throw new Error(`Missing meeting ${meetingID}`);
        }
        found.Attendees.push({ ID: `ATT-${meetingID}-${userID}`, UserID: userID, Role: 'Required' });
        this.Mutations.push(`attend:${meetingID}:${userID}`);
    }

    public async RemoveAttendee(meetingID: string, attendeeID: string): Promise<void> {
        const found = this.Meetings.find((m) => UUIDsEqual(m.ID, meetingID));
        if (found == null) {
            throw new Error(`Missing meeting ${meetingID}`);
        }
        found.Attendees = found.Attendees.filter((a) => a.ID !== attendeeID);
        this.Mutations.push(`unattend:${meetingID}:${attendeeID}`);
    }

    public async AddLink(meetingID: string, target: TeamMeetingLinkTarget): Promise<void> {
        const found = this.Meetings.find((m) => UUIDsEqual(m.ID, meetingID));
        if (found == null) {
            throw new Error(`Missing meeting ${meetingID}`);
        }
        found.Links.push({ ...target });
        this.Mutations.push(`link:${meetingID}:${target.EntityName}`);
    }
}

interface MeetingTestProvider {
    readonly Provider: SQLServerLockCapableProvider & IRunViewProvider;
    readonly RunViewCalls: RunViewParams[];
    readonly RunViewsCalls: RunViewParams[][];
    readonly ExecutedSql: Array<{ sql: string; params: Record<string, unknown> | undefined }>;
}

function makeStubProvider(
    entities: EntityInfo[] = [],
    onRunView: (p: RunViewParams) => RunViewResult = () => ViewRows([]),
    options?: {
        lockCapable?: boolean;
        onExecuteSQL?: (sql: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
    },
): MeetingTestProvider {
    const runViewCalls: RunViewParams[] = [];
    const runViewsCalls: RunViewParams[][] = [];
    const executedSql: Array<{ sql: string; params: Record<string, unknown> | undefined }> = [];
    const lockCapable = options?.lockCapable ?? true;
    const partial: Partial<SQLServerLockCapableProvider & IRunViewProvider> = {
        ...(lockCapable
            ? {
                  PlatformKey: 'sqlserver',
                  ExecuteSQL: async <T = Record<string, unknown>>(
                      query: string,
                      params?: Record<string, unknown>,
                  ): Promise<T[]> => {
                      executedSql.push({ sql: query, params });
                      if (options?.onExecuteSQL != null) {
                          return (await options.onExecuteSQL(query, params)) as T[];
                      }
                      return [];
                  },
              }
            : {}),
        Entities: entities,
        EntityByName: (entityName: string) => entities.find((e) => e.Name === entityName),
        RunView: async <T = Record<string, unknown>>(params: RunViewParams): Promise<RunViewResult<T>> => {
            runViewCalls.push(params);
            return onRunView(params) as RunViewResult<T>;
        },
        RunViews: async <T = Record<string, unknown>>(params: RunViewParams[]): Promise<RunViewResult<T>[]> => {
            runViewsCalls.push(params);
            return params.map((p) => onRunView(p) as RunViewResult<T>);
        },
    };
    return {
        Provider: partial as SQLServerLockCapableProvider & IRunViewProvider,
        RunViewCalls: runViewCalls,
        RunViewsCalls: runViewsCalls,
        ExecutedSql: executedSql,
    };
}

function makeSystemUser(): UserInfo {
    return MakeUser(SYSTEM_USER_ID, 'system@example.org');
}

function makeActor(): UserInfo {
    return MakeUser(STAFF_ID, 'staff@example.org');
}

function makeScope(
    provider: IMetadataProvider = makeStubProvider().Provider,
    onSave?: (entity: BaseEntity) => Promise<void>,
): {
    scope: OperationWriteScope;
    saved: BaseEntity[];
    deleted: BaseEntity[];
} {
    const saved: BaseEntity[] = [];
    const deleted: BaseEntity[] = [];
    const scope: OperationWriteScope = {
        Provider: provider,
        Save: vi.fn(async (entity: BaseEntity) => {
            if (onSave != null) {
                await onSave(entity);
            }
            saved.push(entity);
        }),
        Delete: vi.fn(async (entity: BaseEntity) => {
            deleted.push(entity);
        }),
        CacheParentSubject: vi.fn(),
    };
    return { scope, saved, deleted };
}

function makeSession(overrides: Partial<{
    ID: string;
    ReviewTeamID: string;
    StartsAt: Date;
    EndsAt: Date;
    Format: 'Hybrid' | 'On Site' | 'Virtual';
    Location: string | null;
    Agenda: string | null;
    MeetingID: string | null;
}> = {}): mjBizAppsCredentialingOralBoardSessionEntity {
    return MakeEntity(mjBizAppsCredentialingOralBoardSessionEntity, CredentialingEntity.OralBoardSession, {
        ID: SESSION_ID,
        ReviewTeamID: TEAM_ID,
        StartsAt: new Date('2027-08-10T14:00:00.000Z'),
        EndsAt: new Date('2027-08-10T16:00:00.000Z'),
        Format: 'Hybrid',
        Location: 'Board Room 2',
        Agenda: 'Case defense',
        MeetingID: null,
        ...overrides,
    });
}

function makeVisit(overrides: Partial<{
    ID: string;
    ReviewTeamID: string;
    StartsAt: Date;
    EndsAt: Date;
    Format: 'On Site' | 'Virtual';
    Location: string | null;
    Agenda: string | null;
    MeetingID: string | null;
}> = {}): mjBizAppsCredentialingSiteVisitEntity {
    return MakeEntity(mjBizAppsCredentialingSiteVisitEntity, CredentialingEntity.SiteVisit, {
        ID: VISIT_ID,
        ReviewTeamID: TEAM_ID,
        StartsAt: new Date('2027-06-10T14:00:00.000Z'),
        EndsAt: new Date('2027-06-10T17:00:00.000Z'),
        Format: 'On Site',
        Location: '200 Visit Way',
        Agenda: 'Facility tour',
        MeetingID: null,
        ...overrides,
    });
}

async function expectNotFoundRefusal(run: () => Promise<unknown>): Promise<void> {
    try {
        await run();
        expect.unreachable('Expected RemoteOperationError with NOT_FOUND_REASON');
    } catch (err) {
        expect(err).toBeInstanceOf(RemoteOperationError);
        const opErr = err as RemoteOperationError;
        expect(opErr.ResultCode).toBe(OPERATION_REFUSED);
        expect(opErr.message).toBe(NOT_FOUND_REASON);
        // Never leak internal meeting IDs, source IDs, or entity names to callers
        expect(opErr.message).not.toContain(MEETING_ID_1);
        expect(opErr.message).not.toContain(MEETING_ID_2);
        expect(opErr.message).not.toContain(TEAM_ID);
    }
}

describe('OralBoardSessionMeetings MeetingID persistence and lookup', () => {
    it('persists MeetingID on initial schedule inside OperationWriteScope and avoids redundant save on case-insensitive UUID match', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope, saved } = makeScope();
        const session = makeSession({ MeetingID: null });

        const createdId = await OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        expect(createdId).toBe(MEETING_ID_1);
        expect(session.MeetingID).toBe(MEETING_ID_1);
        expect(saved).toHaveLength(1);
        expect(saved[0]).toBe(session);

        const upperMeetingId = MEETING_ID_1.toUpperCase();
        expect(upperMeetingId).not.toBe(MEETING_ID_1);
        session.MeetingID = upperMeetingId;
        session.StartsAt = new Date('2027-08-12T14:00:00.000Z');
        session.EndsAt = new Date('2027-08-12T16:00:00.000Z');
        const updatedId = await OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        expect(updatedId).toBe(MEETING_ID_1);
        expect(data.FindCalls[1]?.MeetingID).toBe(upperMeetingId);
        expect(data.FindCalls[1]?.ReviewTeamID).toBe(TEAM_ID);
        expect(saved).toHaveLength(1);
    });

    it('backfills MeetingID when rescheduling an active pre-migration legacy session resolved via MeetingLink', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope, saved } = makeScope();
        await OralBoardSessionMeetings.Sync(scope, makeSession(), 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);

        saved.length = 0;
        const legacySession = makeSession({
            MeetingID: null,
            StartsAt: new Date('2027-08-15T10:00:00.000Z'),
            EndsAt: new Date('2027-08-15T12:00:00.000Z'),
        });
        const resolvedId = await OralBoardSessionMeetings.Sync(scope, legacySession, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        expect(resolvedId).toBe(MEETING_ID_1);
        expect(legacySession.MeetingID).toBe(MEETING_ID_1);
        expect(saved).toHaveLength(1);
    });

    it('refuses rescheduling when the linked meeting is already Completed or Cancelled', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope, saved } = makeScope();
        await OralBoardSessionMeetings.Sync(scope, makeSession(), 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        data.Meetings[0].Status = 'Completed';
        saved.length = 0;

        const rescheduled = makeSession({ MeetingID: null });
        await expect(
            OralBoardSessionMeetings.Sync(scope, rescheduled, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data),
        ).rejects.toThrow(ORAL_BOARD_MEETING_TERMINAL_REASON);
        expect(rescheduled.MeetingID).toBeNull();
        expect(saved).toHaveLength(0);
    });

    it('propagates scope.Save failure so OperationWrite.Run rolls back the transaction atomically', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope(makeStubProvider().Provider, async () => {
            throw new Error('simulated transaction write refusal');
        });
        const session = makeSession({ MeetingID: null });

        await expect(
            OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data),
        ).rejects.toThrow('simulated transaction write refusal');
    });

    it('passes direct MeetingID and required ReviewTeamID on cancel and falls back cleanly when MeetingID is omitted', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope();
        const session = makeSession({ MeetingID: null });
        await OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);

        const cancelledDirect = await OralBoardSessionMeetings.Cancel(
            scope,
            session.ID,
            session.ReviewTeamID,
            makeActor(),
            session.MeetingID,
            data,
        );
        expect(cancelledDirect).toBe(MEETING_ID_1);
        expect(data.FindCalls.at(-1)?.MeetingID).toBe(MEETING_ID_1);
        expect(data.FindCalls.at(-1)?.ReviewTeamID).toBe(TEAM_ID);
        expect(data.Meetings[0].Status).toBe('Cancelled');
        expect(data.Meetings[0].CancellationReason).toBe(ORAL_BOARD_SESSION_CANCELLED_REASON);

        data.Meetings[0].Status = 'Scheduled';
        const cancelledLegacy = await OralBoardSessionMeetings.Cancel(
            scope,
            session.ID,
            session.ReviewTeamID,
            makeActor(),
            null,
            data,
        );
        expect(cancelledLegacy).toBe(MEETING_ID_1);
        expect(data.FindCalls.at(-1)?.MeetingID).toBeUndefined();
        expect(data.Meetings[0].Status).toBe('Cancelled');
    });
});

describe('SiteVisitMeetings MeetingID persistence and lookup', () => {
    it('persists MeetingID on initial schedule inside OperationWriteScope and skips redundant save when unchanged', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_2]);
        const { scope, saved } = makeScope();
        const visit = makeVisit({ MeetingID: null });

        const createdId = await SiteVisitMeetings.Sync(scope, visit, 'Acme Clinic', [REVIEWER_ID], makeActor(), data);
        expect(createdId).toBe(MEETING_ID_2);
        expect(visit.MeetingID).toBe(MEETING_ID_2);
        expect(saved).toHaveLength(1);
        expect(saved[0]).toBe(visit);

        visit.Format = 'Virtual';
        visit.Location = null;
        const updatedId = await SiteVisitMeetings.Sync(scope, visit, 'Acme Clinic', [REVIEWER_ID], makeActor(), data);
        expect(updatedId).toBe(MEETING_ID_2);
        expect(data.FindCalls[1]?.MeetingID).toBe(MEETING_ID_2);
        expect(data.FindCalls[1]?.ReviewTeamID).toBe(TEAM_ID);
        expect(saved).toHaveLength(1);
    });

    it('refuses rescheduling when the linked visit meeting is already Cancelled', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_2]);
        const { scope, saved } = makeScope();
        await SiteVisitMeetings.Sync(scope, makeVisit(), 'Acme Clinic', [REVIEWER_ID], makeActor(), data);
        data.Meetings[0].Status = 'Cancelled';
        saved.length = 0;

        const rescheduled = makeVisit({ MeetingID: MEETING_ID_2 });
        await expect(
            SiteVisitMeetings.Sync(scope, rescheduled, 'Acme Clinic', [REVIEWER_ID], makeActor(), data),
        ).rejects.toThrow(SITE_VISIT_MEETING_TERMINAL_REASON);
        expect(saved).toHaveLength(0);
    });

    it('passes direct MeetingID and required ReviewTeamID on cancel and supports legacy MeetingLink fallback when MeetingID is null', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_2]);
        const { scope } = makeScope();
        const visit = makeVisit({ MeetingID: null });
        await SiteVisitMeetings.Sync(scope, visit, 'Acme Clinic', [REVIEWER_ID], makeActor(), data);

        const cancelledDirect = await SiteVisitMeetings.Cancel(
            scope,
            visit.ID,
            visit.ReviewTeamID,
            makeActor(),
            visit.MeetingID,
            data,
        );
        expect(cancelledDirect).toBe(MEETING_ID_2);
        expect(data.FindCalls.at(-1)?.MeetingID).toBe(MEETING_ID_2);
        expect(data.FindCalls.at(-1)?.ReviewTeamID).toBe(TEAM_ID);
        expect(data.Meetings[0].Status).toBe('Cancelled');
        expect(data.Meetings[0].CancellationReason).toBe(SITE_VISIT_CANCELLED_REASON);

        data.Meetings[0].Status = 'Scheduled';
        const cancelledLegacy = await SiteVisitMeetings.Cancel(
            scope,
            visit.ID,
            visit.ReviewTeamID,
            makeActor(),
            undefined,
            data,
        );
        expect(cancelledLegacy).toBe(MEETING_ID_2);
        expect(data.FindCalls.at(-1)?.MeetingID).toBeUndefined();
        expect(data.Meetings[0].Status).toBe('Cancelled');
    });
});

describe('TeamMeetings ownership and Private-visibility validation before privileged mutation', () => {
    it('refuses Standard (non-Private) meetings on both direct and fallback resolution with NOT_FOUND_REASON', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope();
        const session = makeSession({ MeetingID: null });
        await OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        data.Meetings[0].Visibility = 'Standard';
        data.Mutations.length = 0;

        // Direct FK path
        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Sync(scope, makeSession({ MeetingID: MEETING_ID_1 }), 'Dr. Rivera', [REVIEWER_ID], makeActor(), data),
        );
        // Legacy fallback path
        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Sync(scope, makeSession({ MeetingID: null }), 'Dr. Rivera', [REVIEWER_ID], makeActor(), data),
        );
        // Cancel path
        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Cancel(scope, SESSION_ID, TEAM_ID, makeActor(), MEETING_ID_1, data),
        );
        expect(data.Mutations).toEqual([]);
    });

    it('refuses sync and cancel with NOT_FOUND_REASON when direct MeetingID belongs to a different review team', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope();
        const foreignSession = makeSession({ ID: SESSION_ID, ReviewTeamID: OTHER_TEAM_ID, MeetingID: null });
        await OralBoardSessionMeetings.Sync(scope, foreignSession, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        data.Mutations.length = 0;

        const mismatched = makeSession({ ID: SESSION_ID, ReviewTeamID: TEAM_ID, MeetingID: MEETING_ID_1 });
        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Sync(scope, mismatched, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data),
        );
        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Cancel(scope, mismatched.ID, TEAM_ID, makeActor(), MEETING_ID_1, data),
        );
        expect(data.Mutations).toEqual([]);
    });

    it('refuses cancel when ReviewTeamID is blank or invalid', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope();
        const session = makeSession({ ID: SESSION_ID, ReviewTeamID: TEAM_ID, MeetingID: null });
        await OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        data.Mutations.length = 0;

        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Cancel(scope, session.ID, '', makeActor(), MEETING_ID_1, data),
        );
        expect(data.Mutations).toEqual([]);
    });

    it('refuses privileged mutation with NOT_FOUND_REASON when a meeting is not linked to the admitted source or links to a second source', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope();
        const session = makeSession({ ID: SESSION_ID, ReviewTeamID: TEAM_ID, MeetingID: null });
        await OralBoardSessionMeetings.Sync(scope, session, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        data.Mutations.length = 0;

        const otherSession = makeSession({ ID: OTHER_SESSION_ID, ReviewTeamID: TEAM_ID, MeetingID: MEETING_ID_1 });
        await expectNotFoundRefusal(() =>
            OralBoardSessionMeetings.Sync(scope, otherSession, 'Dr. Rivera', [REVIEWER_ID], makeActor(), data),
        );
        expect(data.Mutations).toEqual([]);

        data.Meetings[0].Links.push({ EntityName: CredentialingEntity.OralBoardSession, RecordID: OTHER_SESSION_ID });
        await expectNotFoundRefusal(() =>
            TeamMeetings.Cancel(
                { EntityName: CredentialingEntity.OralBoardSession, RecordID: SESSION_ID, ReviewTeamID: TEAM_ID, MeetingID: MEETING_ID_1 },
                'cancelled',
                data,
            ),
        );
        expect(data.Mutations).toEqual([]);
    });
    it('refuses sync when Source.ReviewTeamID is blank, invalid, or inconsistent with request.ReviewTeamID', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const { scope } = makeScope();
        await OralBoardSessionMeetings.Sync(scope, makeSession(), 'Dr. Rivera', [REVIEWER_ID], makeActor(), data);
        data.Mutations.length = 0;

        const baseReq = {
            ReviewTeamID: TEAM_ID,
            Title: 'Oral board: Dr. Rivera',
            Description: 'Agenda',
            StartsAt: new Date('2027-08-10T14:00:00.000Z'),
            EndsAt: new Date('2027-08-10T16:00:00.000Z'),
            Format: 'Hybrid' as const,
            Location: 'Board Room 2',
            OrganizerUserID: STAFF_ID,
            AttendeeUserIDs: [REVIEWER_ID, STAFF_ID],
        };

        await expectNotFoundRefusal(() =>
            TeamMeetings.SyncDetailed(
                { ...baseReq, Source: { EntityName: CredentialingEntity.OralBoardSession, RecordID: SESSION_ID, ReviewTeamID: '', MeetingID: MEETING_ID_1 } },
                data,
            ),
        );
        await expectNotFoundRefusal(() =>
            TeamMeetings.SyncDetailed(
                { ...baseReq, Source: { EntityName: CredentialingEntity.OralBoardSession, RecordID: SESSION_ID, ReviewTeamID: OTHER_TEAM_ID, MeetingID: MEETING_ID_1 } },
                data,
            ),
        );
        // Whitespace-padded Source.ReviewTeamID or request.ReviewTeamID must also be refused
        await expectNotFoundRefusal(() =>
            TeamMeetings.SyncDetailed(
                { ...baseReq, ReviewTeamID: `${TEAM_ID} `, Source: { EntityName: CredentialingEntity.OralBoardSession, RecordID: SESSION_ID, ReviewTeamID: `${TEAM_ID} `, MeetingID: MEETING_ID_1 } },
                data,
            ),
        );
        expect(data.Mutations).toEqual([]);
    });

    it('rejects whitespace-padded raw, composite, and lowercase id| UUIDs in strictCanonicalRecordUUID, VerifyOwnership, and MeetingLink fallback', async () => {
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(VISIT_ID)).toBe(VISIT_ID);
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(`ID|${VISIT_ID}`)).toBe(VISIT_ID);
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(`id|${VISIT_ID}`)).toBeNull();
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(`${VISIT_ID} `)).toBeNull();
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(` ${VISIT_ID}`)).toBeNull();
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(`ID|${VISIT_ID} `)).toBeNull();
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(`ID|${VISIT_ID}junk`)).toBeNull();
        expect(DatabaseTeamMeetingsData.strictCanonicalRecordUUID(` ${TEAM_ID} `)).toBeNull();

        // VerifyOwnership must also refuse whitespace-padded source or team RecordIDs (even though UUIDsEqual trims)
        await expectNotFoundRefusal(async () => {
            TeamMeetings.VerifyOwnership(
                {
                    MeetingID: MEETING_ID_1,
                    Status: 'Scheduled',
                    Visibility: 'Private',
                    Attendees: [],
                    Links: [
                        { EntityName: CredentialingEntity.SiteVisit, RecordID: `${VISIT_ID} ` },
                        { EntityName: REVIEW_TEAMS_ENTITY, RecordID: TEAM_ID },
                    ],
                },
                { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: MEETING_ID_1 },
            );
        });
        await expectNotFoundRefusal(async () => {
            TeamMeetings.VerifyOwnership(
                {
                    MeetingID: MEETING_ID_1,
                    Status: 'Scheduled',
                    Visibility: 'Private',
                    Attendees: [],
                    Links: [
                        { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID },
                        { EntityName: REVIEW_TEAMS_ENTITY, RecordID: `${TEAM_ID} ` },
                    ],
                },
                { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: MEETING_ID_1 },
            );
        });
    });

    it('refuses UpdateMeeting and CancelMeeting if Visibility or Status changed concurrently before Save', async () => {
        const loadedMeeting = {
            ID: MEETING_ID_1,
            Visibility: 'Standard' as TeamMeetingVisibility,
            Status: 'Scheduled' as TeamMeetingStatus,
            Dirty: true,
            InnerLoad: vi.fn(async () => true),
        };
        const stub = makeStubProvider();
        const providerWithEntity = Object.assign(stub.Provider, {
            GetEntityObject: vi.fn(async () => loadedMeeting),
        });
        const { scope, saved } = makeScope(providerWithEntity);
        const dbData = new DatabaseTeamMeetingsData(scope, makeActor(), makeActor());

        const schedule: TeamMeetingSchedule = {
            Name: 'Site visit: Acme Clinic',
            Description: 'Agenda',
            StartsAt: new Date('2027-06-10T14:00:00.000Z'),
            EndsAt: new Date('2027-06-10T17:00:00.000Z'),
            LocationType: 'InPerson',
            Location: '200 Visit Way',
        };

        // Concurrent flip to Standard refuses both UpdateMeeting and CancelMeeting before Save
        await expectNotFoundRefusal(() => dbData.UpdateMeeting(MEETING_ID_1, schedule));
        await expectNotFoundRefusal(() => dbData.CancelMeeting(MEETING_ID_1, 'cancelled'));
        expect(saved).toHaveLength(0);

        // Concurrent flip to Completed/Cancelled refuses UpdateMeeting and no-ops CancelMeeting without Save
        loadedMeeting.Visibility = 'Private';
        loadedMeeting.Status = 'Completed';
        await expect(dbData.UpdateMeeting(MEETING_ID_1, schedule)).rejects.toThrow(RemoteOperationError);
        await dbData.CancelMeeting(MEETING_ID_1, 'cancelled');
        expect(saved).toHaveLength(0);
    });

    it('refuses SyncDetailed and Cancel when Source.RecordID or Source.MeetingID is whitespace-padded or malformed', async () => {
        const data = new InMemoryTeamMeetingsData([MEETING_ID_1]);
        const makeSyncRequest = (source: TeamMeetingSource) => ({
            Source: source,
            ReviewTeamID: TEAM_ID,
            Title: 'Site visit: Acme Clinic',
            Description: 'Agenda',
            StartsAt: new Date('2027-06-10T14:00:00.000Z'),
            EndsAt: new Date('2027-06-10T17:00:00.000Z'),
            Format: 'On Site' as const,
            Location: '200 Visit Way',
            OrganizerUserID: STAFF_ID,
            AttendeeUserIDs: [REVIEWER_ID],
        });

        for (const badSource of [
            { EntityName: CredentialingEntity.SiteVisit, RecordID: ` ${VISIT_ID} `, ReviewTeamID: TEAM_ID },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: 'not-a-uuid', ReviewTeamID: TEAM_ID },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: ` ${MEETING_ID_1} ` },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: '' },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: 'not-a-uuid' },
        ]) {
            await expectNotFoundRefusal(() => TeamMeetings.SyncDetailed(makeSyncRequest(badSource), data));
            await expectNotFoundRefusal(() => TeamMeetings.Cancel(badSource, 'cancelled', data));
        }

        expect(data.FindCalls).toHaveLength(0);
        expect(data.Meetings).toHaveLength(0);
        expect(data.Mutations).toHaveLength(0);
    });

    it('refuses RemoveAttendee when the loaded attendee belongs to a different meeting or is the Organizer', async () => {
        const loadedAttendee: {
            ID: string;
            MeetingID: string | null;
            Role: TeamMeetingAttendee['Role'];
            InnerLoad: ReturnType<typeof vi.fn>;
        } = {
            ID: ATTENDEE_ID_1,
            MeetingID: MEETING_ID_2,
            Role: 'Required',
            InnerLoad: vi.fn(async () => true),
        };
        const stub = makeStubProvider();
        const providerWithEntity = Object.assign(stub.Provider, {
            GetEntityObject: vi.fn(async () => loadedAttendee),
        });
        const { scope, deleted } = makeScope(providerWithEntity);
        const dbData = new DatabaseTeamMeetingsData(scope, makeActor(), makeActor());

        // Cross-meeting attendee move must be refused before Delete
        await expectNotFoundRefusal(() => dbData.RemoveAttendee(MEETING_ID_1, ATTENDEE_ID_1));
        expect(deleted).toHaveLength(0);

        // Organizer row must never be deleted
        loadedAttendee.MeetingID = MEETING_ID_1;
        loadedAttendee.Role = 'Organizer';
        await expectNotFoundRefusal(() => dbData.RemoveAttendee(MEETING_ID_1, ATTENDEE_ID_1));
        expect(deleted).toHaveLength(0);

        // Non-UUID arguments refused before loading
        await expectNotFoundRefusal(() => dbData.RemoveAttendee(` ${MEETING_ID_1} `, ATTENDEE_ID_1));
        await expectNotFoundRefusal(() => dbData.RemoveAttendee(MEETING_ID_1, ` ${ATTENDEE_ID_1} `));
        expect(deleted).toHaveLength(0);

        // Matching meeting (case-insensitive) and Required role succeeds
        loadedAttendee.MeetingID = MEETING_ID_1.toUpperCase();
        loadedAttendee.Role = 'Required';
        await dbData.RemoveAttendee(MEETING_ID_1, ATTENDEE_ID_1);
        expect(deleted).toHaveLength(1);
    });
});

describe('DatabaseTeamMeetingsData.FindMeeting direct FK lookup, Visibility projection, provenance, locking, and error sanitization', () => {
    const SITE_VISIT_ENTITY_ID = 'EF604ADA-C49F-4F68-8292-267C14674AD3';
    const ORAL_BOARD_ENTITY_ID = 'DE604ADA-C49F-4F68-8292-267C14674AD4';
    const TEAM_ENTITY_ID = '11111111-2222-4333-8444-abcdef555555';
    const SPACE_ENTITY_ID = '22222222-3333-4444-8555-abcdef666666';
    const MEETING_ENTITY_ID = '33333333-4444-4555-8666-abcdef777777';
    const MEETING_LINK_ENTITY_ID = '44444444-5555-4666-8777-abcdef888888';

    interface StoredLink {
        ID?: string;
        MeetingID: string | null;
        EntityID: string;
        RecordID: string;
        RecordUUID?: string | null;
    }

    interface StoredRecordChange {
        EntityID: string;
        RecordID: string;
        Type: 'Create' | 'Update' | 'Delete';
        UserID: string;
        FullRecordJSON?: string | null;
    }

    const siteVisitSnapshot = (overrides: Record<string, unknown> = {}): string =>
        JSON.stringify({
            Name: 'Site visit: Acme Clinic',
            Visibility: 'Private',
            SeriesID: null,
            OccurrenceStartsAt: null,
            ...overrides,
        });

    function makeProvider(
        meetingsById: Record<
            string,
            {
                ID: string;
                Status: TeamMeetingStatus;
                Visibility: TeamMeetingVisibility;
                SeriesID?: string | null;
                OccurrenceStartsAt?: Date | string | null;
            }
        >,
        linksBySource: StoredLink[],
        recordChanges?: StoredRecordChange[],
        options?: {
            lockCapable?: boolean;
            onExecuteSQL?: (sql: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
        },
    ) {
        const entities: EntityInfo[] = [
            MakeEntityInfo(CredentialingEntity.SiteVisit, { ID: SITE_VISIT_ENTITY_ID }),
            MakeEntityInfo(CredentialingEntity.OralBoardSession, { ID: ORAL_BOARD_ENTITY_ID }),
            MakeEntityInfo(REVIEW_TEAMS_ENTITY, { ID: TEAM_ENTITY_ID }),
            MakeEntityInfo(COLLABORATION_SPACES_ENTITY, { ID: SPACE_ENTITY_ID }),
            MakeEntityInfo(TASKS_MEETINGS_ENTITY, { ID: MEETING_ENTITY_ID }),
            MakeEntityInfo(TASKS_MEETING_LINKS_ENTITY, { ID: MEETING_LINK_ENTITY_ID }),
        ];

        const normalizedLinks = linksBySource.map((l, idx) => ({
            ...l,
            ID: l.ID ?? [LINK_ID_1, LINK_ID_2, LINK_ID_3, LINK_ID_4][idx] ?? `99999999-9999-4999-8999-abcdef00000${idx}`,
        }));

        const effectiveChanges: StoredRecordChange[] =
            recordChanges ?? [
                ...Object.keys(meetingsById).map((id) => ({
                    EntityID: MEETING_ENTITY_ID,
                    RecordID: `ID|${id}`,
                    Type: 'Create' as const,
                    UserID: SYSTEM_USER_ID,
                    FullRecordJSON: siteVisitSnapshot(),
                })),
                ...normalizedLinks.map((l) => ({
                    EntityID: MEETING_LINK_ENTITY_ID,
                    RecordID: `ID|${l.ID}`,
                    Type: 'Create' as const,
                    UserID: SYSTEM_USER_ID,
                })),
            ];

        const executeOne = (p: RunViewParams): RunViewResult => {
            const filter = typeof p.ExtraFilter === 'string' ? p.ExtraFilter : '';
            if (p.EntityName === TASKS_MEETINGS_ENTITY) {
                const inMatch = /ID IN \(([^)]+)\)/.exec(filter);
                if (inMatch) {
                    const ids = [...inMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
                    const rows = Object.values(meetingsById).filter((m) => ids.some((id) => UUIDsEqual(id, m.ID)));
                    return ViewRows(rows);
                }
                const match = /ID = '([^']+)'/.exec(filter);
                const row = match ? meetingsById[match[1]] : undefined;
                return ViewRows(row ? [row] : []);
            }
            if (p.EntityName === TASKS_MEETING_ATTENDEES_ENTITY) {
                return ViewRows([{ ID: ATTENDEE_ID_1, UserID: STAFF_ID, Role: 'Organizer' }]);
            }
            if (p.EntityName === 'MJ: Record Changes') {
                const entityMatch = /EntityID = '([^']+)'/.exec(filter);
                const targetEntity = entityMatch?.[1];
                const userMatch = /UserID = '([^']+)'/.exec(filter);
                const targetUser = userMatch?.[1];
                const createOnly = /Type = 'Create'/.test(filter);
                const inMatch = /RecordID IN \(([^)]+)\)/.exec(filter);
                const allowedRecordIds = inMatch
                    ? [...inMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
                    : [];
                const rows = effectiveChanges.filter((rc) => {
                    if (targetEntity && !UUIDsEqual(rc.EntityID, targetEntity)) {
                        return false;
                    }
                    if (createOnly && rc.Type !== 'Create') {
                        return false;
                    }
                    if (targetUser && !UUIDsEqual(rc.UserID, targetUser)) {
                        return false;
                    }
                    if (allowedRecordIds.length > 0 && !allowedRecordIds.some((id) => id.toLowerCase() === rc.RecordID.toLowerCase())) {
                        return false;
                    }
                    return true;
                });
                return ViewRows(rows);
            }
            if (p.EntityName === TASKS_MEETING_LINKS_ENTITY) {
                const meetingInMatch = /MeetingID IN \(([^)]+)\)/.exec(filter);
                const entityInMatch = /EntityID IN \(([^)]+)\)/.exec(filter);
                if (meetingInMatch && entityInMatch) {
                    const meetingIds = [...meetingInMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
                    const entityIds = [...entityInMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
                    const rows = normalizedLinks.filter(
                        (l) =>
                            l.MeetingID != null &&
                            meetingIds.some((id) => UUIDsEqual(id, l.MeetingID!)) &&
                            entityIds.some((id) => UUIDsEqual(id, l.EntityID)),
                    );
                    return ViewRows(rows);
                }
                const byMeeting = /MeetingID = '([^']+)'/.exec(filter);
                if (byMeeting) {
                    const rows = normalizedLinks.filter((l) => l.MeetingID != null && UUIDsEqual(l.MeetingID, byMeeting[1]));
                    return ViewRows(rows);
                }
                const entityMatch = /EntityID = '([^']+)'/.exec(filter);
                const recordMatch = /RecordUUID = '([^']+)'|RecordID = '([^']+)'/.exec(filter);
                const targetEntity = entityMatch?.[1];
                const targetRecord = recordMatch?.[1] ?? recordMatch?.[2];
                if (targetEntity && targetRecord) {
                    const rows = normalizedLinks.filter((l) => {
                        if (l.MeetingID == null || !UUIDsEqual(l.EntityID, targetEntity)) {
                            return false;
                        }
                        if (l.RecordUUID != null && UUIDsEqual(l.RecordUUID, targetRecord)) {
                            return true;
                        }
                        const raw = l.RecordID.startsWith('ID|') ? l.RecordID.slice(3) : l.RecordID;
                        return raw.length === 36 && UUIDsEqual(raw, targetRecord);
                    });
                    return ViewRows(rows);
                }
                return ViewRows([]);
            }
            throw new Error(`Unexpected entity query: ${p.EntityName}`);
        };

        const stub = makeStubProvider(entities, executeOne, options);
        return {
            provider: stub.Provider,
            runViewCalls: stub.RunViewCalls,
            runViewsCalls: stub.RunViewsCalls,
            executedSql: stub.ExecutedSql,
        };
    }

    it('resolves directly by MeetingID with Visibility and Series fields loaded without querying MeetingLink by EntityID/RecordID', async () => {
        const { provider, runViewCalls, runViewsCalls } = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { MeetingID: MEETING_ID_1, EntityID: SPACE_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: `ID|${VISIT_ID}`, RecordUUID: VISIT_ID },
            ],
        );
        const { scope } = makeScope(provider);
        const data = new DatabaseTeamMeetingsData(scope, makeSystemUser(), makeActor());

        const found = await data.FindMeeting({
            EntityName: CredentialingEntity.SiteVisit,
            RecordID: VISIT_ID,
            ReviewTeamID: TEAM_ID,
            MeetingID: MEETING_ID_1,
        });

        expect(found).not.toBeNull();
        expect(found?.MeetingID).toBe(MEETING_ID_1);
        expect(found?.Status).toBe('Scheduled');
        expect(found?.Visibility).toBe('Private');
        expect(found?.SeriesID).toBeNull();
        expect(found?.OccurrenceStartsAt).toBeNull();
        expect(found?.Attendees).toEqual([{ ID: ATTENDEE_ID_1, UserID: STAFF_ID, Role: 'Organizer' }]);
        expect(found?.Links).toHaveLength(3);
        expect(found?.Links.find((l) => l.EntityName === CredentialingEntity.SiteVisit)?.RecordID).toBe(VISIT_ID);
        expect(runViewCalls).toHaveLength(0);
        expect(runViewsCalls).toHaveLength(1);
        expect(runViewsCalls[0][0].Fields).toEqual(['ID', 'Status', 'Visibility', 'SeriesID', 'OccurrenceStartsAt']);
    });

    it('falls back seamlessly to MeetingLink using canonical RecordUUID, ID|<uuid> composite keys, and Credentialing-specific provenance', async () => {
        const { provider, runViewCalls, runViewsCalls } = makeProvider(
            { [MEETING_ID_2]: { ID: MEETING_ID_2, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_2, EntityID: SITE_VISIT_ENTITY_ID, RecordID: `ID|${VISIT_ID.toUpperCase()}`, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_2, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
        );
        const { scope } = makeScope(provider);
        const data = new DatabaseTeamMeetingsData(scope, makeSystemUser(), makeActor());

        const found = await data.FindMeeting({
            EntityName: CredentialingEntity.SiteVisit,
            RecordID: VISIT_ID,
            ReviewTeamID: TEAM_ID,
            MeetingID: null,
        });

        expect(found?.MeetingID).toBe(MEETING_ID_2);
        expect(found?.Visibility).toBe('Private');
        // First RunView reads source links; second reads locked source+team link provenance AFTER lock
        expect(runViewCalls).toHaveLength(2);
        expect(runViewCalls[0].ExtraFilter).toContain('RecordUUID =');
        expect(runViewCalls[0].ExtraFilter).toContain(`RecordID = 'ID|${VISIT_ID}'`);
        expect(runViewCalls[1].EntityName).toBe('MJ: Record Changes');
        // First RunViews checks pre-ambiguity live standalone + Create provenance; second loads locked Meeting/Attendees/Links
        expect(runViewsCalls).toHaveLength(2);
        expect(runViewsCalls[0][1].EntityName).toBe('MJ: Record Changes');
    });

    it('refuses to adopt legacy MeetingLink candidates originating outside Credentialing (series-materialized, non-Credentialing system jobs, or organizer-tampered links)', async () => {
        // Case 1: Meeting created by non-system user (organizer)
        const userCreatedMeeting = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${MEETING_ID_1}`, Type: 'Create', UserID: ATTACKER_USER_ID, FullRecordJSON: siteVisitSnapshot() },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: ATTACKER_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: ATTACKER_USER_ID },
            ],
        );
        expect(
            await new DatabaseTeamMeetingsData(makeScope(userCreatedMeeting.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        ).toBeNull();

        // Case 2: System-authored MeetingSeriesMaterializationJob occurrence (even if later detached from series!)
        const seriesMaterialized = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private', SeriesID: null, OccurrenceStartsAt: null } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                {
                    EntityID: MEETING_ENTITY_ID,
                    RecordID: `ID|${MEETING_ID_1}`,
                    Type: 'Create',
                    UserID: SYSTEM_USER_ID,
                    FullRecordJSON: siteVisitSnapshot({ SeriesID: SERIES_ID_1, OccurrenceStartsAt: '2027-06-10T14:00:00.000Z' }),
                },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
            ],
        );
        expect(
            await new DatabaseTeamMeetingsData(makeScope(seriesMaterialized.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        ).toBeNull();

        // Case 3: Standalone system-authored meeting originating outside Credentialing (non-Credentialing creation title)
        const foreignSystemWorkflow = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                {
                    EntityID: MEETING_ENTITY_ID,
                    RecordID: `ID|${MEETING_ID_1}`,
                    Type: 'Create',
                    UserID: SYSTEM_USER_ID,
                    FullRecordJSON: siteVisitSnapshot({ Name: 'Weekly Governance Standup' }),
                },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
            ],
        );
        expect(
            await new DatabaseTeamMeetingsData(makeScope(foreignSystemWorkflow.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        ).toBeNull();

        // Case 4: System-created MeetingLink subsequently retargeted via Update by a non-system organizer (source or team link)
        const retargetedSourceLink = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${MEETING_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID, FullRecordJSON: siteVisitSnapshot() },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Update', UserID: ATTACKER_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
            ],
        );
        expect(
            await new DatabaseTeamMeetingsData(makeScope(retargetedSourceLink.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        ).toBeNull();

        // Case 5: Organizer-forged link alongside one legitimate Credentialing legacy meeting is ignored (cannot DoS fallback)
        const forgedAlongsideLegit = makeProvider(
            {
                [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' },
                [MEETING_ID_2]: { ID: MEETING_ID_2, Status: 'Scheduled', Visibility: 'Private' },
            },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { ID: LINK_ID_3, MeetingID: MEETING_ID_2, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_4, MeetingID: MEETING_ID_2, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${MEETING_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID, FullRecordJSON: siteVisitSnapshot() },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                {
                    EntityID: MEETING_ENTITY_ID,
                    RecordID: `ID|${MEETING_ID_2}`,
                    Type: 'Create',
                    UserID: SYSTEM_USER_ID,
                    FullRecordJSON: siteVisitSnapshot({ SeriesID: SERIES_ID_1, OccurrenceStartsAt: '2027-06-10T14:00:00.000Z' }),
                },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_3}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_4}`, Type: 'Create', UserID: SYSTEM_USER_ID },
            ],
        );
        const adopted = await new DatabaseTeamMeetingsData(
            makeScope(forgedAlongsideLegit.provider).scope,
            makeSystemUser(),
            makeActor(),
        ).FindMeeting({
            EntityName: CredentialingEntity.SiteVisit,
            RecordID: VISIT_ID,
            ReviewTeamID: TEAM_ID,
            MeetingID: null,
        });
        expect(adopted?.MeetingID).toBe(MEETING_ID_1);

        // Case 6: VerifyOwnership also refuses any direct-FK meeting carrying SeriesID or OccurrenceStartsAt
        await expectNotFoundRefusal(async () => {
            TeamMeetings.VerifyOwnership(
                {
                    MeetingID: MEETING_ID_1,
                    Status: 'Scheduled',
                    Visibility: 'Private',
                    SeriesID: SERIES_ID_1,
                    OccurrenceStartsAt: '2027-06-10T14:00:00.000Z',
                    Attendees: [],
                    Links: [
                        { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID },
                        { EntityName: REVIEW_TEAMS_ENTITY, RecordID: TEAM_ID },
                    ],
                },
                { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: MEETING_ID_1 },
            );
        });

        // Case 7: Incomplete Create snapshots omitting SeriesID/OccurrenceStartsAt OR containing duplicate JSON keys
        // are refused for BOTH entities (matching SQL OPENJSON single-key & explicit-null semantics).
        for (const fixture of [
            { entityName: CredentialingEntity.SiteVisit, entityID: SITE_VISIT_ENTITY_ID, recordID: VISIT_ID, snapshot: JSON.stringify({ Name: 'Site visit: Acme Clinic', Visibility: 'Private' }) },
            { entityName: CredentialingEntity.SiteVisit, entityID: SITE_VISIT_ENTITY_ID, recordID: VISIT_ID, snapshot: JSON.stringify({ Name: 'Site visit: Acme Clinic', Visibility: 'Private', SeriesID: null }) },
            { entityName: CredentialingEntity.SiteVisit, entityID: SITE_VISIT_ENTITY_ID, recordID: VISIT_ID, snapshot: JSON.stringify({ Name: 'Site visit: Acme Clinic', Visibility: 'Private', OccurrenceStartsAt: null }) },
            { entityName: CredentialingEntity.SiteVisit, entityID: SITE_VISIT_ENTITY_ID, recordID: VISIT_ID, snapshot: '{"Visibility":"Standard","Visibility":"Private","SeriesID":null,"OccurrenceStartsAt":null,"Name":"Site visit: Acme Clinic"}' },
            { entityName: CredentialingEntity.SiteVisit, entityID: SITE_VISIT_ENTITY_ID, recordID: VISIT_ID, snapshot: `{"Visibility":"Private","SeriesID":"${SERIES_ID_1}","SeriesID":null,"OccurrenceStartsAt":null,"Name":"Site visit: Acme Clinic"}` },
            { entityName: CredentialingEntity.OralBoardSession, entityID: ORAL_BOARD_ENTITY_ID, recordID: SESSION_ID, snapshot: JSON.stringify({ Name: 'Oral board: Dr. Rivera', Visibility: 'Private' }) },
            { entityName: CredentialingEntity.OralBoardSession, entityID: ORAL_BOARD_ENTITY_ID, recordID: SESSION_ID, snapshot: JSON.stringify({ Name: 'Oral board: Dr. Rivera', Visibility: 'Private', SeriesID: null }) },
            { entityName: CredentialingEntity.OralBoardSession, entityID: ORAL_BOARD_ENTITY_ID, recordID: SESSION_ID, snapshot: '{"Visibility":"Standard","Visibility":"Private","SeriesID":null,"OccurrenceStartsAt":null,"Name":"Oral board: Dr. Rivera"}' },
        ]) {
            const incomplete = makeProvider(
                { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
                [
                    { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: fixture.entityID, RecordID: fixture.recordID, RecordUUID: fixture.recordID },
                    { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                ],
                [
                    { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${MEETING_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID, FullRecordJSON: fixture.snapshot },
                    { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                    { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                ],
            );
            expect(
                await new DatabaseTeamMeetingsData(makeScope(incomplete.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                    EntityName: fixture.entityName,
                    RecordID: fixture.recordID,
                    ReviewTeamID: TEAM_ID,
                    MeetingID: null,
                }),
            ).toBeNull();
        }

        // Case 8: Once a single trusted legacy candidate is selected, a tampered ReviewTeam link (even when a trusted
        // Space link still exists) refuses with NOT_FOUND_REASON (never returns null, preventing duplicate creation
        // on reschedule or silent no-op on cancel).
        const tamperedTeamWithSurvivingSpace = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { ID: LINK_ID_3, MeetingID: MEETING_ID_1, EntityID: SPACE_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${MEETING_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID, FullRecordJSON: siteVisitSnapshot() },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Update', UserID: ATTACKER_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_3}`, Type: 'Create', UserID: SYSTEM_USER_ID },
            ],
        );
        const tamperedScope = makeScope(tamperedTeamWithSurvivingSpace.provider);
        const tamperedData = new DatabaseTeamMeetingsData(tamperedScope.scope, makeSystemUser(), makeActor());
        await expectNotFoundRefusal(() =>
            tamperedData.FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        );
        // Reschedule refuses instead of creating a duplicate meeting, and Cancel refuses instead of silently succeeding
        await expectNotFoundRefusal(() =>
            TeamMeetings.SyncDetailed(
                {
                    Source: { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: null },
                    ReviewTeamID: TEAM_ID,
                    Title: 'Site visit: Acme Clinic',
                    Description: 'Agenda',
                    StartsAt: new Date('2027-06-10T14:00:00.000Z'),
                    EndsAt: new Date('2027-06-10T17:00:00.000Z'),
                    Format: 'On Site',
                    Location: '200 Visit Way',
                    OrganizerUserID: STAFF_ID,
                    AttendeeUserIDs: [REVIEWER_ID],
                },
                tamperedData,
            ),
        );
        await expectNotFoundRefusal(() =>
            TeamMeetings.Cancel(
                { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: null },
                'cancelled',
                tamperedData,
            ),
        );
        expect(tamperedScope.saved).toHaveLength(0);

        // Case 8b: Once a single trusted legacy candidate is selected, if the locked load returns null (e.g. concurrent
        // deletion or missed direct FK matching the trusted fallback candidate), FindMeeting REFUSES with NOT_FOUND_REASON
        // (never returns null) for BOTH OralBoardSession and SiteVisit so reschedule never creates a duplicate meeting.
        for (const target of [
            { entityName: CredentialingEntity.SiteVisit, entityID: SITE_VISIT_ENTITY_ID, recordID: VISIT_ID, snapshot: siteVisitSnapshot() },
            { entityName: CredentialingEntity.OralBoardSession, entityID: ORAL_BOARD_ENTITY_ID, recordID: SESSION_ID, snapshot: JSON.stringify({ Name: 'Oral board: Dr. Rivera', Visibility: 'Private', SeriesID: null, OccurrenceStartsAt: null }) },
        ]) {
            const entities: EntityInfo[] = [
                MakeEntityInfo(CredentialingEntity.SiteVisit, { ID: SITE_VISIT_ENTITY_ID }),
                MakeEntityInfo(CredentialingEntity.OralBoardSession, { ID: ORAL_BOARD_ENTITY_ID }),
                MakeEntityInfo(REVIEW_TEAMS_ENTITY, { ID: TEAM_ENTITY_ID }),
                MakeEntityInfo(COLLABORATION_SPACES_ENTITY, { ID: SPACE_ENTITY_ID }),
                MakeEntityInfo(TASKS_MEETINGS_ENTITY, { ID: MEETING_ENTITY_ID }),
                MakeEntityInfo(TASKS_MEETING_LINKS_ENTITY, { ID: MEETING_LINK_ENTITY_ID }),
            ];
            let meetingReads = 0;
            const vanishingStub = makeStubProvider(entities, (p) => {
                if (p.EntityName === TASKS_MEETING_LINKS_ENTITY) {
                    return ViewRows([{ ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: target.entityID, RecordID: target.recordID, RecordUUID: target.recordID }]);
                }
                if (p.EntityName === TASKS_MEETINGS_ENTITY) {
                    meetingReads++;
                    // First read (Stage 1 ID IN) sees the live standalone meeting; second read (locked load) misses
                    return meetingReads === 1
                        ? ViewRows([{ ID: MEETING_ID_1, SeriesID: null, OccurrenceStartsAt: null }])
                        : ViewRows([]);
                }
                if (p.EntityName === 'MJ: Record Changes') {
                    const isMeeting = typeof p.ExtraFilter === 'string' && p.ExtraFilter.includes(MEETING_ENTITY_ID);
                    return ViewRows([
                        {
                            RecordID: isMeeting ? `ID|${MEETING_ID_1}` : `ID|${LINK_ID_1}`,
                            Type: 'Create',
                            UserID: SYSTEM_USER_ID,
                            ...(isMeeting ? { FullRecordJSON: target.snapshot } : {}),
                        },
                    ]);
                }
                return ViewRows([]);
            });
            const vanishingData = new DatabaseTeamMeetingsData(makeScope(vanishingStub.Provider).scope, makeSystemUser(), makeActor());
            await expectNotFoundRefusal(() =>
                vanishingData.FindMeeting({
                    EntityName: target.entityName,
                    RecordID: target.recordID,
                    ReviewTeamID: TEAM_ID,
                    MeetingID: null,
                }),
            );

            // Also refuse if a missed direct FK later resolves to the exact same trusted fallback candidate
            meetingReads = 0;
            const missedDirectThenSameFallback = makeStubProvider(entities, (p) => {
                if (p.EntityName === TASKS_MEETING_LINKS_ENTITY) {
                    return ViewRows([{ ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: target.entityID, RecordID: target.recordID, RecordUUID: target.recordID }]);
                }
                if (p.EntityName === TASKS_MEETINGS_ENTITY) {
                    meetingReads++;
                    // First read (direct FK) misses; second read (Stage 1 ID IN) sees the same meeting
                    return meetingReads === 1
                        ? ViewRows([])
                        : ViewRows([{ ID: MEETING_ID_1, SeriesID: null, OccurrenceStartsAt: null }]);
                }
                if (p.EntityName === 'MJ: Record Changes') {
                    const isMeeting = typeof p.ExtraFilter === 'string' && p.ExtraFilter.includes(MEETING_ENTITY_ID);
                    return ViewRows([
                        {
                            RecordID: isMeeting ? `ID|${MEETING_ID_1}` : `ID|${LINK_ID_1}`,
                            Type: 'Create',
                            UserID: SYSTEM_USER_ID,
                            ...(isMeeting ? { FullRecordJSON: target.snapshot } : {}),
                        },
                    ]);
                }
                return ViewRows([]);
            });
            const missedDirectData = new DatabaseTeamMeetingsData(
                makeScope(missedDirectThenSameFallback.Provider).scope,
                makeSystemUser(),
                makeActor(),
            );
            await expectNotFoundRefusal(() =>
                missedDirectData.FindMeeting({
                    EntityName: target.entityName,
                    RecordID: target.recordID,
                    ReviewTeamID: TEAM_ID,
                    MeetingID: MEETING_ID_1,
                }),
            );
        }

        // Case 8c: Untrusted duplicate source link (raw UUID trusted + ID|<uuid> untrusted on same meeting) is refused
        const mixedSourceLinks = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_4, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: `ID|${VISIT_ID}`, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${MEETING_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID, FullRecordJSON: siteVisitSnapshot() },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_4}`, Type: 'Create', UserID: ATTACKER_USER_ID },
            ],
        );
        await expectNotFoundRefusal(() =>
            new DatabaseTeamMeetingsData(makeScope(mixedSourceLinks.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        );

        // Case 9: Ambiguity ordering parity with SQL migration:
        // (a) A second candidate whose live Meeting is currently recurring (SeriesID != null) is excluded BEFORE
        //     ambiguity counting, so the single legitimate standalone meeting is still adopted cleanly.
        const recurringSecondCandidate = makeProvider(
            {
                [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private', SeriesID: null, OccurrenceStartsAt: null },
                [MEETING_ID_2]: { ID: MEETING_ID_2, Status: 'Scheduled', Visibility: 'Private', SeriesID: SERIES_ID_1, OccurrenceStartsAt: '2027-06-10T14:00:00.000Z' },
            },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { ID: LINK_ID_3, MeetingID: MEETING_ID_2, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_4, MeetingID: MEETING_ID_2, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
        );
        const resolvedWithoutSeriesConflict = await new DatabaseTeamMeetingsData(
            makeScope(recurringSecondCandidate.provider).scope,
            makeSystemUser(),
            makeActor(),
        ).FindMeeting({
            EntityName: CredentialingEntity.SiteVisit,
            RecordID: VISIT_ID,
            ReviewTeamID: TEAM_ID,
            MeetingID: null,
        });
        expect(resolvedWithoutSeriesConflict?.MeetingID).toBe(MEETING_ID_1);

        // (b) A second standalone system-created candidate WITHOUT a team link IS counted before team-link provenance
        //     (matching SQL AllSourceLinks -> UnambiguousSourceLinks -> EligibleVisits) and triggers ambiguity refusal.
        const secondWithoutTeamLink = makeProvider(
            {
                [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' },
                [MEETING_ID_2]: { ID: MEETING_ID_2, Status: 'Scheduled', Visibility: 'Private' },
            },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { ID: LINK_ID_3, MeetingID: MEETING_ID_2, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
            ],
        );
        await expectNotFoundRefusal(() =>
            new DatabaseTeamMeetingsData(makeScope(secondWithoutTeamLink.provider).scope, makeSystemUser(), makeActor()).FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        );
    });

    it('refuses ambiguous MeetingLink fallback with NOT_FOUND_REASON when multiple distinct Credentialing meetings link to the same source record', async () => {
        const { provider, runViewsCalls } = makeProvider(
            {
                [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' },
                [MEETING_ID_2]: { ID: MEETING_ID_2, Status: 'Scheduled', Visibility: 'Private' },
            },
            [
                { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: MEETING_ID_1, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
                { ID: LINK_ID_3, MeetingID: MEETING_ID_2, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_4, MeetingID: MEETING_ID_2, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
        );
        const { scope } = makeScope(provider);
        const data = new DatabaseTeamMeetingsData(scope, makeSystemUser(), makeActor());

        await expectNotFoundRefusal(() =>
            data.FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            }),
        );
        // Only pre-ambiguity provenance RunViews ran; locked Meeting load RunViews never ran
        expect(runViewsCalls).toHaveLength(1);
        expect(runViewsCalls[0][1].EntityName).toBe('MJ: Record Changes');
    });

    it('falls back to MeetingLink when direct MeetingID misses without querying the same missing ID twice', async () => {
        const missingId = '88888888-8888-4888-8888-abcdef888888';
        const { provider, runViewCalls, runViewsCalls } = makeProvider(
            {},
            [
                { ID: LINK_ID_1, MeetingID: missingId, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID },
                { ID: LINK_ID_2, MeetingID: missingId, EntityID: TEAM_ENTITY_ID, RecordID: TEAM_ID, RecordUUID: TEAM_ID },
            ],
            [
                { EntityID: MEETING_ENTITY_ID, RecordID: `ID|${missingId}`, Type: 'Create', UserID: SYSTEM_USER_ID, FullRecordJSON: siteVisitSnapshot() },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                { EntityID: MEETING_LINK_ENTITY_ID, RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
            ],
        );
        const { scope } = makeScope(provider);
        const data = new DatabaseTeamMeetingsData(scope, makeSystemUser(), makeActor());

        const found = await data.FindMeeting({
            EntityName: CredentialingEntity.SiteVisit,
            RecordID: VISIT_ID,
            ReviewTeamID: TEAM_ID,
            MeetingID: missingId,
        });

        expect(found).toBeNull();
        expect(runViewCalls).toHaveLength(1);
        // First RunViews was direct loadExistingMeeting(missingId), second was pre-ambiguity provenance check (live Meeting absent -> filtered out)
        expect(runViewsCalls).toHaveLength(2);
        expect(runViewsCalls[0][0].EntityName).toBe(TASKS_MEETINGS_ENTITY);
        expect(runViewsCalls[1][1].EntityName).toBe('MJ: Record Changes');
    });

    it('refuses whitespace-padded or malformed source UUIDs in FindMeeting without trimming', async () => {
        const { provider, runViewCalls, runViewsCalls } = makeProvider(
            { [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } },
            [{ ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: VISIT_ID, RecordUUID: VISIT_ID }],
        );
        const { scope } = makeScope(provider);
        const data = new DatabaseTeamMeetingsData(scope, makeSystemUser(), makeActor());

        for (const badSource of [
            { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: ` ${MEETING_ID_1} ` },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: TEAM_ID, MeetingID: '' },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: ` ${VISIT_ID}`, ReviewTeamID: TEAM_ID, MeetingID: null },
            { EntityName: CredentialingEntity.SiteVisit, RecordID: VISIT_ID, ReviewTeamID: `${TEAM_ID} `, MeetingID: null },
        ]) {
            await expectNotFoundRefusal(() => data.FindMeeting(badSource));
        }

        expect(runViewCalls).toHaveLength(0);
        expect(runViewsCalls).toHaveLength(0);
    });

    it('fails closed when SQL Server locking is unavailable and sanitizes every privileged lock, read, load, save, delete, and AuthoringLock failure', async () => {
        const expectSanitized = async (run: () => Promise<unknown>, expectedReason: string, forbiddenSecret: string) => {
            let caught: unknown;
            try {
                await run();
                expect.unreachable('Expected sanitized RemoteOperationError');
            } catch (err) {
                caught = err;
            }
            expect(caught).toBeInstanceOf(RemoteOperationError);
            const opErr = caught as RemoteOperationError;
            expect(opErr.ResultCode).toBe(OPERATION_REFUSED);
            expect(opErr.message).toBe(expectedReason);
            expect(opErr.message).not.toContain(forbiddenSecret);
        };

        // 1. Non-SQL-Server provider fails closed without reading or deleting
        const nonSql = makeProvider({ [MEETING_ID_1]: { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private' } }, [], [], { lockCapable: false });
        const nonSqlData = new DatabaseTeamMeetingsData(makeScope(nonSql.provider).scope, makeSystemUser(), makeActor());
        await expectSanitized(
            () =>
                nonSqlData.FindMeeting({
                    EntityName: CredentialingEntity.SiteVisit,
                    RecordID: VISIT_ID,
                    ReviewTeamID: TEAM_ID,
                    MeetingID: MEETING_ID_1,
                }),
            MEETING_DATA_UNAVAILABLE_REASON,
            'SQL',
        );
        expect(nonSql.runViewsCalls).toHaveLength(0);

        // 2. Lock ExecuteSQL throwing ordinary Error OR RemoteOperationError is sanitized
        for (const errToThrow of [
            new Error('SECRET_SQL_DEADLOCK_DIAGNOSTIC [__mj_BizAppsTasks].[Meeting]'),
            new RemoteOperationError(OPERATION_REFUSED, 'SECRET_PROVIDER_REMOTE_DIAGNOSTIC'),
        ]) {
            const lockFail = makeProvider({}, [], [], {
                lockCapable: true,
                onExecuteSQL: async () => {
                    throw errToThrow;
                },
            });
            const lockFailData = new DatabaseTeamMeetingsData(makeScope(lockFail.provider).scope, makeSystemUser(), makeActor());
            await expectSanitized(
                () =>
                    lockFailData.FindMeeting({
                        EntityName: CredentialingEntity.SiteVisit,
                        RecordID: VISIT_ID,
                        ReviewTeamID: TEAM_ID,
                        MeetingID: MEETING_ID_1,
                    }),
                MEETING_DATA_UNAVAILABLE_REASON,
                'SECRET_',
            );
        }

        // 3. AuthoringLock sanitizes non-SQL-Server provider, provider throws, and negative sp_getapplock results
        await expectSanitized(
            () => AuthoringLock.ForSubject(VISIT_ID, nonSql.provider, makeSystemUser()),
            APPLICATION_LOCK_BUSY_REASON,
            'SQL Server',
        );
        const brokenLockProvider = makeStubProvider([], () => ViewRows([]), {
            lockCapable: true,
            onExecuteSQL: async () => {
                throw new Error('SECRET_APPLOCK_EXCEPTION');
            },
        });
        await expectSanitized(
            () => AuthoringLock.ForSubject(VISIT_ID, brokenLockProvider.Provider, makeSystemUser()),
            APPLICATION_LOCK_BUSY_REASON,
            'SECRET_APPLOCK_EXCEPTION',
        );
        const negativeLockProvider = makeStubProvider([], () => ViewRows([]), {
            lockCapable: true,
            onExecuteSQL: async () => [{ Result: -999 }],
        });
        await expectSanitized(
            () => AuthoringLock.ForSubject(VISIT_ID, negativeLockProvider.Provider, makeSystemUser()),
            APPLICATION_LOCK_BUSY_REASON,
            '-999',
        );

        // 4. Failed privileged RunView / RunViews sanitizes provider ErrorMessage
        const failingEntities: EntityInfo[] = [MakeEntityInfo(CredentialingEntity.SiteVisit, { ID: SITE_VISIT_ENTITY_ID })];
        const failingStub = makeStubProvider(failingEntities, () => ({
            Success: false,
            Results: [],
            UserViewObject: null,
            RowCount: 0,
            TotalRowCount: 0,
            ExecutionTime: 0,
            ErrorMessage: 'INTERNAL_PROVIDER_ERROR_LEAK_TEXT',
        }));
        const failingData = new DatabaseTeamMeetingsData(makeScope(failingStub.Provider).scope, makeSystemUser(), makeActor());
        await expectSanitized(
            () =>
                failingData.FindMeeting({
                    EntityName: CredentialingEntity.SiteVisit,
                    RecordID: VISIT_ID,
                    ReviewTeamID: TEAM_ID,
                    MeetingID: MEETING_ID_1,
                }),
            MEETING_DATA_UNAVAILABLE_REASON,
            'INTERNAL_PROVIDER_ERROR_LEAK_TEXT',
        );

        // 5. Privileged InnerLoad exception and privileged scope.Save / scope.Delete RemoteOperationError refusals are sanitized
        const throwingLoadMeeting = {
            InnerLoad: vi.fn(async () => {
                throw new Error('SECRET_INNER_LOAD_FAILURE');
            }),
        };
        const loadFailProvider = Object.assign(makeStubProvider().Provider, {
            GetEntityObject: vi.fn(async () => throwingLoadMeeting),
        });
        const loadFailData = new DatabaseTeamMeetingsData(makeScope(loadFailProvider).scope, makeSystemUser(), makeActor());
        await expectSanitized(
            () => loadFailData.CancelMeeting(MEETING_ID_1, 'cancelled'),
            MEETING_DATA_UNAVAILABLE_REASON,
            'SECRET_INNER_LOAD_FAILURE',
        );

        const saveRefusalMeeting = {
            ID: MEETING_ID_1,
            Visibility: 'Private' as const,
            Status: 'Scheduled' as const,
            SeriesID: null,
            OccurrenceStartsAt: null,
            Dirty: true,
            InnerLoad: vi.fn(async () => true),
        };
        const saveFailProvider = Object.assign(makeStubProvider().Provider, {
            GetEntityObject: vi.fn(async () => saveRefusalMeeting),
        });
        const { scope: failingSaveScope } = makeScope(saveFailProvider, async () => {
            throw new RemoteOperationError(OPERATION_REFUSED, 'SECRET_TASKS_INTERNAL_SAVE_VALIDATION');
        });
        const saveFailData = new DatabaseTeamMeetingsData(failingSaveScope, makeSystemUser(), makeActor());
        await expectSanitized(
            () => saveFailData.CancelMeeting(MEETING_ID_1, 'cancelled'),
            MEETING_DATA_UNAVAILABLE_REASON,
            'SECRET_TASKS_INTERNAL_SAVE_VALIDATION',
        );

        // 6. Privileged scope.Delete failure in RemoveAttendee is also sanitized
        const validAttendee = {
            ID: ATTENDEE_ID_1,
            MeetingID: MEETING_ID_1,
            Role: 'Required' as const,
            InnerLoad: vi.fn(async () => true),
        };
        const deleteFailProvider = Object.assign(makeStubProvider().Provider, {
            GetEntityObject: vi.fn(async () => validAttendee),
        });
        const deleteFailScope: OperationWriteScope = {
            Provider: deleteFailProvider,
            Save: vi.fn(async () => {}),
            Delete: vi.fn(async () => {
                throw new RemoteOperationError(OPERATION_REFUSED, 'SECRET_TASKS_INTERNAL_DELETE_ERROR');
            }),
            CacheParentSubject: vi.fn(),
        };
        const deleteFailData = new DatabaseTeamMeetingsData(deleteFailScope, makeSystemUser(), makeActor());
        await expectSanitized(
            () => deleteFailData.RemoveAttendee(MEETING_ID_1, ATTENDEE_ID_1),
            MEETING_DATA_UNAVAILABLE_REASON,
            'SECRET_TASKS_INTERNAL_DELETE_ERROR',
        );

        // 7. AuthoringLock redacts sensitive org names and user email addresses in LogError (even when the provider
        //    exception echoes @LockResource) AND in ExecuteSQL options (setting ignoreLogging: true)
        const observedLockOptions: Array<{ description?: string; ignoreLogging?: boolean }> = [];
        const echoingLockProvider = Object.assign(makeStubProvider().Provider, {
            ExecuteSQL: vi.fn(
                async (
                    _sql: string,
                    params?: Record<string, unknown>,
                    opts?: { description?: string; ignoreLogging?: boolean },
                ) => {
                    observedLockOptions.push(opts ?? {});
                    throw new Error(`Provider failed for LockResource=${String(params?.LockResource ?? '')}`);
                },
            ),
        });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expectSanitized(
                () => AuthoringLock.ForUserEmail('sensitive.person@private-domain.example', echoingLockProvider, makeSystemUser()),
                USER_EMAIL_LOCK_BUSY_REASON,
                'sensitive.person',
            );
            await expectSanitized(
                () => AuthoringLock.ForOrganizationName('Sensitive Accrediting Org Name', echoingLockProvider, makeSystemUser()),
                AUTHORING_LOCK_BUSY_REASON,
                'Sensitive Accrediting Org Name',
            );
            const loggedText = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
            expect(loggedText).not.toContain('sensitive.person@private-domain.example');
            expect(loggedText).not.toContain('Sensitive Accrediting Org Name');
            expect(loggedText).toContain('cred-user-email#');
            expect(loggedText).toContain('cred-org#');
            expect(observedLockOptions).toHaveLength(2);
            for (const opt of observedLockOptions) {
                expect(opt.ignoreLogging).toBe(true);
                expect(opt.description).not.toContain('sensitive.person@private-domain.example');
                expect(opt.description).not.toContain('Sensitive Accrediting Org Name');
            }
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('acquires locks cleanly on both CoreEntitiesServer and Server-resolved SQLServerDataProvider copies, verifies team-link provenance strictly AFTER locking, and enforces delete ordering', async () => {
        const entities: EntityInfo[] = [
            MakeEntityInfo(CredentialingEntity.SiteVisit, { ID: SITE_VISIT_ENTITY_ID }),
            MakeEntityInfo(CredentialingEntity.OralBoardSession, { ID: ORAL_BOARD_ENTITY_ID }),
            MakeEntityInfo(REVIEW_TEAMS_ENTITY, { ID: TEAM_ENTITY_ID }),
            MakeEntityInfo(COLLABORATION_SPACES_ENTITY, { ID: SPACE_ENTITY_ID }),
            MakeEntityInfo(TASKS_MEETINGS_ENTITY, { ID: MEETING_ENTITY_ID }),
            MakeEntityInfo(TASKS_MEETING_LINKS_ENTITY, { ID: MEETING_LINK_ENTITY_ID }),
        ];

        const serverRequire = createRequire(resolve(REPO_ROOT, 'packages/Server/package.json'));
        const serverSqlMod = serverRequire('@memberjunction/sqlserver-dataprovider') as {
            SQLServerDataProvider: typeof SQLServerDataProvider;
        };

        for (const BaseProvider of [SQLServerDataProvider, serverSqlMod.SQLServerDataProvider]) {
            const callOrder: string[] = [];
            const executedSql: Array<{ sql: string; params: Record<string, unknown> | undefined }> = [];
            let simulateSwappedTeamLink = false;
            const attendeeEntity = MakeEntity(mjBizAppsTasksMeetingAttendeeEntity, TASKS_MEETING_ATTENDEES_ENTITY, {
                ID: ATTENDEE_ID_1,
                MeetingID: MEETING_ID_1,
                Role: 'Required',
            });
            vi.spyOn(attendeeEntity, 'InnerLoad').mockImplementation(async () => {
                callOrder.push('InnerLoad:Attendee');
                return true;
            });

            class RecordingSQLServerProvider extends BaseProvider {
                public override get Entities(): EntityInfo[] {
                    return entities;
                }
                public override EntityByName(entityName: string): EntityInfo | undefined {
                    return entities.find((e) => e.Name === entityName);
                }
                public override async ExecuteSQL<T>(sql?: string, params?: Record<string, unknown>): Promise<T[]> {
                    callOrder.push('ExecuteSQL');
                    executedSql.push({ sql: sql ?? '', params });
                    if (sql != null && sql.includes('sp_getapplock')) {
                        return [{ Result: 0 }] as T[];
                    }
                    return [];
                }
                public override async RunView<T = Record<string, unknown>>(params: RunViewParams): Promise<RunViewResult<T>> {
                    callOrder.push(`RunView:${params.EntityName}`);
                    if (params.EntityName === 'MJ: Record Changes') {
                        // Return Create provenance only for LINK_ID_1, LINK_ID_2, and LINK_ID_3 (NOT replacement LINK_ID_4)
                        return ViewRows([
                            { RecordID: `ID|${LINK_ID_1}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                            { RecordID: `ID|${LINK_ID_2}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                            { RecordID: `ID|${LINK_ID_3}`, Type: 'Create', UserID: SYSTEM_USER_ID },
                        ]) as RunViewResult<T>;
                    }
                    return ViewRows([
                        { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: `ID|${VISIT_ID}`, RecordUUID: VISIT_ID },
                    ]) as RunViewResult<T>;
                }
                public override async RunViews<T = Record<string, unknown>>(params: RunViewParams[]): Promise<RunViewResult<T>[]> {
                    callOrder.push(`RunViews:${params.map((p) => p.EntityName).join('+')}`);
                    return params.map((p) => {
                        if (p.EntityName === 'MJ: Record Changes') {
                            const isMeetingQuery = typeof p.ExtraFilter === 'string' && p.ExtraFilter.includes(MEETING_ENTITY_ID);
                            return ViewRows([
                                {
                                    RecordID: isMeetingQuery ? `ID|${MEETING_ID_1}` : `ID|${LINK_ID_1}`,
                                    Type: 'Create',
                                    UserID: SYSTEM_USER_ID,
                                    ...(isMeetingQuery ? { FullRecordJSON: siteVisitSnapshot() } : {}),
                                },
                            ]) as RunViewResult<T>;
                        }
                        if (p.EntityName === TASKS_MEETINGS_ENTITY) {
                            return ViewRows([
                                { ID: MEETING_ID_1, Status: 'Scheduled', Visibility: 'Private', SeriesID: null, OccurrenceStartsAt: null },
                            ]) as RunViewResult<T>;
                        }
                        if (p.EntityName === TASKS_MEETING_ATTENDEES_ENTITY) {
                            return ViewRows([{ ID: ATTENDEE_ID_1, UserID: REVIEWER_ID, Role: 'Required' }]) as RunViewResult<T>;
                        }
                        return ViewRows([
                            { ID: LINK_ID_1, MeetingID: MEETING_ID_1, EntityID: SITE_VISIT_ENTITY_ID, RecordID: `ID|${VISIT_ID}` },
                            {
                                ID: simulateSwappedTeamLink ? LINK_ID_4 : LINK_ID_2,
                                MeetingID: MEETING_ID_1,
                                EntityID: TEAM_ENTITY_ID,
                                RecordID: TEAM_ID,
                            },
                            { ID: LINK_ID_3, MeetingID: MEETING_ID_1, EntityID: SPACE_ENTITY_ID, RecordID: TEAM_ID },
                        ]) as RunViewResult<T>;
                    });
                }
                public override async GetEntityObject<T extends BaseEntity>(): Promise<T> {
                    const base: BaseEntity = attendeeEntity;
                    return base as T;
                }
            }

            const sqlProvider = new RecordingSQLServerProvider();
            const deleted: BaseEntity[] = [];
            const scope: OperationWriteScope = {
                Provider: sqlProvider,
                Save: vi.fn(async () => {}),
                Delete: vi.fn(async (entity: BaseEntity) => {
                    callOrder.push('Scope.Delete');
                    deleted.push(entity);
                }),
                CacheParentSubject: vi.fn(),
            };
            const data = new DatabaseTeamMeetingsData(scope, makeSystemUser(), makeActor());

            // AuthoringLock also accepts Server-resolved SQLServerDataProvider without instanceof mismatch
            await AuthoringLock.ForSubject(VISIT_ID, sqlProvider, makeSystemUser());
            expect(executedSql[0].sql).toContain('sp_getapplock');
            expect(executedSql[0].params).toEqual({ LockResource: `cred-subject:${VISIT_ID.toLowerCase()}` });
            callOrder.length = 0;
            executedSql.length = 0;

            // Legacy fallback locks source-link candidate range, checks pre-ambiguity provenance, locks Meeting+MeetingLink+MeetingAttendee,
            // loads locked links, and THEN verifies locked source+team link provenance strictly AFTER acquiring the meeting lock!
            const found = await data.FindMeeting({
                EntityName: CredentialingEntity.SiteVisit,
                RecordID: VISIT_ID,
                ReviewTeamID: TEAM_ID,
                MeetingID: null,
            });
            expect(found?.MeetingID).toBe(MEETING_ID_1);
            expect(callOrder).toEqual([
                'ExecuteSQL',
                `RunView:${TASKS_MEETING_LINKS_ENTITY}`,
                `RunViews:${TASKS_MEETINGS_ENTITY}+MJ: Record Changes+MJ: Record Changes`,
                'ExecuteSQL',
                `RunViews:${TASKS_MEETINGS_ENTITY}+${TASKS_MEETING_ATTENDEES_ENTITY}+${TASKS_MEETING_LINKS_ENTITY}`,
                'RunView:MJ: Record Changes',
            ]);
            expect(executedSql[0].sql).toContain('FROM [__mj_BizAppsTasks].[MeetingLink] WITH (UPDLOCK, HOLDLOCK)');
            expect(executedSql[0].sql).toContain('WHERE [EntityID] = @EntityID');
            expect(executedSql[0].sql).toContain(
                'AND ([RecordUUID] = @RecordUUID OR [RecordID] = @RecordID OR [RecordID] = @CompositeRecordID);',
            );
            expect(executedSql[0].params).toEqual({
                EntityID: SITE_VISIT_ENTITY_ID,
                RecordUUID: VISIT_ID,
                RecordID: VISIT_ID,
                CompositeRecordID: `ID|${VISIT_ID}`,
            });
            expect(executedSql[1].sql).toContain(
                'SELECT [ID], [Visibility], [Status], [SeriesID], [OccurrenceStartsAt] FROM [__mj_BizAppsTasks].[Meeting] WITH (UPDLOCK, HOLDLOCK) WHERE [ID] = @MeetingID;',
            );
            expect(executedSql[1].sql).toContain(
                'SELECT [ID], [EntityID], [RecordID], [MeetingID] FROM [__mj_BizAppsTasks].[MeetingLink] WITH (UPDLOCK, HOLDLOCK) WHERE [MeetingID] = @MeetingID;',
            );
            expect(executedSql[1].sql).toContain(
                'SELECT [ID], [MeetingID], [UserID], [Role] FROM [__mj_BizAppsTasks].[MeetingAttendee] WITH (UPDLOCK, HOLDLOCK) WHERE [MeetingID] = @MeetingID;',
            );
            expect(executedSql[1].params).toEqual({ MeetingID: MEETING_ID_1 });

            // If the ReviewTeam link was swapped to an untrusted replacement (LINK_ID_4) before the meeting lock —
            // even while a trusted Space link (LINK_ID_3) survives — locked team-link provenance REFUSES with
            // NOT_FOUND_REASON (preventing duplicate creation on reschedule or silent no-op on cancel)!
            simulateSwappedTeamLink = true;
            await expectNotFoundRefusal(() =>
                data.FindMeeting({
                    EntityName: CredentialingEntity.SiteVisit,
                    RecordID: VISIT_ID,
                    ReviewTeamID: TEAM_ID,
                    MeetingID: null,
                }),
            );
            simulateSwappedTeamLink = false;

            // RemoveAttendee locks the attendee row before InnerLoad and Scope.Delete
            callOrder.length = 0;
            executedSql.length = 0;
            await data.RemoveAttendee(MEETING_ID_1, ATTENDEE_ID_1);
            expect(callOrder).toEqual(['ExecuteSQL', 'InnerLoad:Attendee', 'Scope.Delete']);
            expect(executedSql[0].sql).toContain(
                'SELECT [ID], [MeetingID], [Role] FROM [__mj_BizAppsTasks].[MeetingAttendee] WITH (UPDLOCK, HOLDLOCK) WHERE [ID] = @AttendeeID;',
            );
            expect(executedSql[0].params).toEqual({ AttendeeID: ATTENDEE_ID_1 });
            expect(deleted).toHaveLength(1);
        }
    });
});

describe('T-SQL MeetingID migration invariants and RLS boundary', () => {
    const tsqlPath = resolve(REPO_ROOT, 'migrations/V202612302300__v6.3.x__OralBoardSession_SiteVisit_MeetingID.sql');
    const tsql = readFileSync(tsqlPath, 'utf8');
    const tsqlNoComments = tsql.replace(/--[^\n]*/g, '');

    it('ships additive MeetingID FKs, filtered indexes, and independently verifies Credentialing provenance before ambiguity counting in BOTH OralBoardSession and SiteVisit backfill blocks', () => {
        for (const token of [
            'FK_OralBoardSession_MeetingID',
            'FK_SiteVisit_MeetingID',
            'IX_OralBoardSession_MeetingID',
            'IX_SiteVisit_MeetingID',
            'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E',
            '65F5EB9D-F1EB-49C1-AB0E-FCDBEC349A85',
            '6836F97D-1F53-4265-8968-53286DF8B179',
            '7F86EBC1-0643-4D46-B5CB-38594C063E4F',
            '319246D8-04B2-4063-9340-688476AB7787',
            'B15B383C-7972-41D1-8B07-2500C7F36A5B',
            '98A791AA-3714-47F1-AF30-BF656B5A83CC',
            'BE7EC4E1-D209-4AA3-9EDC-BE15B05D2A81',
            '89CF3432-C7ED-4754-A435-D38EABDFFE72',
        ]) {
            expect(tsql, `T-SQL missing ${token}`).toContain(token);
        }

        const oralStart = tsqlNoComments.indexOf('IF @MeetingEntityID IS NOT NULL\n       AND @MeetingLinkEntityID IS NOT NULL\n       AND @OralBoardEntityID IS NOT NULL');
        const siteStart = tsqlNoComments.indexOf('IF @MeetingEntityID IS NOT NULL\n       AND @MeetingLinkEntityID IS NOT NULL\n       AND @SiteVisitEntityID IS NOT NULL');
        const backfillEnd = tsqlNoComments.indexOf('GO', siteStart);
        expect(oralStart).toBeGreaterThan(0);
        expect(siteStart).toBeGreaterThan(oralStart);
        expect(backfillEnd).toBeGreaterThan(siteStart);

        const blocks: Array<{ name: string; sql: string; titleExact: string; titlePrefix: string; activeGuard: string }> = [
            {
                name: 'OralBoardSession',
                sql: tsqlNoComments.slice(oralStart, siteStart),
                titleExact: "CAST(j_n.[value] AS VARBINARY(20)) = CAST(N'Oral board' AS VARBINARY(20))",
                titlePrefix: "CAST(LEFT(j_n.[value], 12) AS VARBINARY(24)) = CAST(N'Oral board: ' AS VARBINARY(24))",
                activeGuard: "o.[Status] <> N'Scheduled' OR m.[Status] NOT IN (N'Completed', N'Cancelled')",
            },
            {
                name: 'SiteVisit',
                sql: tsqlNoComments.slice(siteStart, backfillEnd),
                titleExact: "CAST(j_n.[value] AS VARBINARY(20)) = CAST(N'Site visit' AS VARBINARY(20))",
                titlePrefix: "CAST(LEFT(j_n.[value], 12) AS VARBINARY(24)) = CAST(N'Site visit: ' AS VARBINARY(24))",
                activeGuard: "s.[Status] NOT IN (N'Planned', N'Confirmed') OR m.[Status] NOT IN (N'Completed', N'Cancelled')",
            },
        ];

        for (const block of blocks) {
            const allSourceIdx = block.sql.indexOf('AllSourceLinks AS');
            const unambiguousIdx = block.sql.indexOf('UnambiguousSourceLinks AS');
            const havingIdx = block.sql.indexOf('HAVING COUNT(DISTINCT [MeetingID]) = 1');
            expect(allSourceIdx, `${block.name} missing AllSourceLinks`).toBeGreaterThan(0);
            expect(unambiguousIdx, `${block.name} missing UnambiguousSourceLinks`).toBeGreaterThan(allSourceIdx);
            expect(havingIdx, `${block.name} missing ambiguity HAVING`).toBeGreaterThan(unambiguousIdx);

            const preAmbiguity = block.sql.slice(allSourceIdx, unambiguousIdx);
            // Verify each of the 4 JSON key-count subqueries independently with exact closing `= 1` boundary (never >= 1 or = 10)
            for (const keySpec of [
                { alias: 'j_s_cnt', key: 'SeriesID', bytes: 16 },
                { alias: 'j_o_cnt', key: 'OccurrenceStartsAt', bytes: 36 },
                { alias: 'j_v_cnt', key: 'Visibility', bytes: 20 },
                { alias: 'j_n_cnt', key: 'Name', bytes: 8 },
            ]) {
                const countPattern = new RegExp(
                    `AND\\s*\\(\\s*SELECT COUNT\\(\\*\\)\\s+FROM OPENJSON\\(rc_m\\.\\[FullRecordJSON\\]\\) AS ${keySpec.alias}\\s+WHERE DATALENGTH\\(${keySpec.alias}\\.\\[key\\]\\) = ${keySpec.bytes}\\s+AND CAST\\(${keySpec.alias}\\.\\[key\\] AS VARBINARY\\(${keySpec.bytes}\\)\\) = CAST\\(N'${keySpec.key}' AS VARBINARY\\(${keySpec.bytes}\\)\\)\\s*\\)\\s*=\\s*1(?!\\d)`,
                );
                expect(preAmbiguity, `${block.name} missing exact single-key count for ${keySpec.key}`).toMatch(countPattern);
            }
            for (const requiredPre of [
                'cl.[SeriesID] IS NULL',
                'cl.[OccurrenceStartsAt] IS NULL',
                'ISJSON(rc_m.[FullRecordJSON]) = 1',
                'DATALENGTH(j_s.[key]) = 16',
                "CAST(j_s.[key] AS VARBINARY(16)) = CAST(N'SeriesID' AS VARBINARY(16))",
                'j_s.[type] = 0',
                'DATALENGTH(j_o.[key]) = 36',
                "CAST(j_o.[key] AS VARBINARY(36)) = CAST(N'OccurrenceStartsAt' AS VARBINARY(36))",
                'j_o.[type] = 0',
                'DATALENGTH(j_v.[key]) = 20',
                'j_v.[type] = 1',
                'DATALENGTH(j_v.[value]) = 14',
                "CAST(j_v.[value] AS VARBINARY(14)) = CAST(N'Private' AS VARBINARY(14))",
                'DATALENGTH(j_n.[key]) = 8',
                'j_n.[type] = 1',
                'DATALENGTH(j_n.[value]) = 20',
                'DATALENGTH(j_n.[value]) >= 24',
                block.titleExact,
                block.titlePrefix,
                "rc_m.[Type] = N'Create'",
                'rc_m.[UserID] = @SystemUserID',
                "rc_l.[Type] = N'Create'",
                'rc_l.[UserID] = @SystemUserID',
                "rc_lu.[Type] = N'Update'",
                'rc_lu.[UserID] <> @SystemUserID',
            ]) {
                expect(preAmbiguity, `${block.name} pre-ambiguity CTE missing ${requiredPre}`).toContain(requiredPre);
            }

            // Verify both 72-byte raw UUID and 78-byte binary 'ID|' RecordChange.RecordID predicates on EVERY provenance alias
            for (const alias of ['rc_m', 'rc_l', 'rc_lu', 'rc_t', 'rc_tu', 'rc_ut', 'rc_utu', 'rc_us', 'rc_usu']) {
                expect(block.sql, `${block.name} missing 72-byte RecordID check on ${alias}`).toContain(
                    `DATALENGTH(${alias}.[RecordID]) = 72`,
                );
                expect(block.sql, `${block.name} missing 78-byte RecordID check on ${alias}`).toContain(
                    `DATALENGTH(${alias}.[RecordID]) = 78`,
                );
                expect(block.sql, `${block.name} missing binary ID| prefix check on ${alias}`).toContain(
                    `CAST(LEFT(${alias}.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))`,
                );
            }

            // Verify enclosing NOT EXISTS and Create/Update predicates for both untrustedTeamLink and untrustedSourceLink
            expect(block.sql, `${block.name} missing NOT EXISTS untrustedTeamLink`).toMatch(
                /AND NOT EXISTS \(\s*SELECT 1\s+FROM CanonicalLinks AS untrustedTeamLink[\s\S]*?NOT EXISTS \(\s*SELECT 1\s+FROM \[\$\{mjSchema\}\]\.\[RecordChange\] AS rc_ut[\s\S]*?rc_ut\.\[Type\] = N'Create'\s+AND rc_ut\.\[UserID\] = @SystemUserID[\s\S]*?OR EXISTS \(\s*SELECT 1\s+FROM \[\$\{mjSchema\}\]\.\[RecordChange\] AS rc_utu[\s\S]*?rc_utu\.\[Type\] = N'Update'\s+AND rc_utu\.\[UserID\] <> @SystemUserID/,
            );
            expect(block.sql, `${block.name} missing NOT EXISTS untrustedSourceLink`).toMatch(
                /AND NOT EXISTS \(\s*SELECT 1\s+FROM CanonicalLinks AS untrustedSourceLink[\s\S]*?NOT EXISTS \(\s*SELECT 1\s+FROM \[\$\{mjSchema\}\]\.\[RecordChange\] AS rc_us[\s\S]*?rc_us\.\[Type\] = N'Create'\s+AND rc_us\.\[UserID\] = @SystemUserID[\s\S]*?OR EXISTS \(\s*SELECT 1\s+FROM \[\$\{mjSchema\}\]\.\[RecordChange\] AS rc_usu[\s\S]*?rc_usu\.\[Type\] = N'Update'\s+AND rc_usu\.\[UserID\] <> @SystemUserID/,
            );

            for (const requiredBlock of [
                'DATALENGTH(ml.[RecordID]) = 72',
                'DATALENGTH(ml.[RecordID]) = 78',
                "CAST(LEFT(ml.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))",
                "m.[Visibility] = N'Private'",
                'm.[SeriesID] IS NULL',
                'm.[OccurrenceStartsAt] IS NULL',
                block.activeGuard,
                "rc_t.[Type] = N'Create'",
                'rc_t.[UserID] = @SystemUserID',
                "rc_tu.[Type] = N'Update'",
                'rc_tu.[UserID] <> @SystemUserID',
            ]) {
                expect(block.sql, `${block.name} backfill missing ${requiredBlock}`).toContain(requiredBlock);
            }
        }
    });

    it('never joins [__mj_BizAppsTasks].[Meeting] in vwOralBoardSessions or vwSiteVisits to preserve private meeting RLS', () => {
        const vwSessionsStart = tsqlNoComments.indexOf('CREATE OR ALTER VIEW [${flyway:defaultSchema}].[vwOralBoardSessions]');
        const vwSessionsEnd = tsqlNoComments.indexOf('GO', vwSessionsStart);
        const vwVisitsStart = tsqlNoComments.indexOf('CREATE OR ALTER VIEW [${flyway:defaultSchema}].[vwSiteVisits]');
        const vwVisitsEnd = tsqlNoComments.indexOf('GO', vwVisitsStart);
        expect(vwSessionsStart).toBeGreaterThan(0);
        expect(vwVisitsStart).toBeGreaterThan(0);
        expect(tsqlNoComments.slice(vwSessionsStart, vwSessionsEnd)).not.toContain('__mj_BizAppsTasks');
        expect(tsqlNoComments.slice(vwVisitsStart, vwVisitsEnd)).not.toContain('__mj_BizAppsTasks');
    });

    it('uses #FreshObjects-guarded GRANTs and CREATE OR ALTER without dropping views or procedures', () => {
        expect(tsqlNoComments).toContain('#FreshObjects');
        expect(tsqlNoComments).toContain('CREATE OR ALTER VIEW [${flyway:defaultSchema}].[vwOralBoardSessions]');
        expect(tsqlNoComments).toContain('CREATE OR ALTER VIEW [${flyway:defaultSchema}].[vwSiteVisits]');
        expect(tsqlNoComments).toContain('CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spCreateOralBoardSession]');
        expect(tsqlNoComments).toContain('CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spUpdateOralBoardSession]');
        expect(tsqlNoComments).toContain('CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisit]');
        expect(tsqlNoComments).toContain('CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisit]');
        expect(tsqlNoComments).not.toMatch(/DROP\s+(?:VIEW|PROCEDURE)\s+/i);
    });
});
