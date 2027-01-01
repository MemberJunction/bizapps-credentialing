import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NOTIFICATION_SCREENS } from '@mj-biz-apps/credentialing-core';
import {
    BindCatalogueRow,
    CatalogueTypeNames,
    NOTIFICATION_CATALOGUE,
    NOTIFICATION_TYPE_PREFIX,
    type NotificationContext,
    type NotificationEvent,
    type NotificationEventKind,
    type RecipientAudience,
} from '../notify/NotificationCatalogue.js';

const APP = '11111111-1111-4111-8111-111111111111';
const USER = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
const ACTOR = 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB';

const CONTEXT: NotificationContext = {
    ApplicationID: APP,
    SubjectID: '22222222-2222-4222-8222-222222222222',
    SubjectName: 'Sample Member Organization',
    ProgramName: 'Sample Recognition',
    VersionLabel: '2027',
    AccreditingOrganizationID: '33333333-3333-4333-8333-333333333333',
    ApplicationStatus: 'In Review',
    CommitteeID: null,
};

/** One event of every kind, each with its own causing ID, and that ID. */
function sample(cause: string): { Event: NotificationEvent; Cause: string }[] {
    const base = { ApplicationID: APP, ActorUserID: ACTOR };
    const id = (n: number): string => `${cause}${String(n).padStart(4, '0')}-0000-4000-8000-000000000000`.slice(0, 36);
    const events: { Event: NotificationEvent; Cause: string }[] = [
        { Event: { ...base, Kind: 'Application submitted' }, Cause: APP },
        { Event: { ...base, Kind: 'Info requested', ClockPauseID: id(1), Reason: 'Send the bylaws.' }, Cause: id(1) },
        { Event: { ...base, Kind: 'Review assigned', AssignmentID: id(2), ReviewerUserID: USER }, Cause: id(2) },
        { Event: { ...base, Kind: 'Agent run completed', ReviewRunID: id(3), Note: null }, Cause: id(3) },
        { Event: { ...base, Kind: 'Agent run failed', ReviewRunID: id(4), Note: 'No model.' }, Cause: id(4) },
        { Event: { ...base, Kind: 'Agent reply failed', ReviewRunID: id(5), RequesterUserID: USER, RequesterAudience: 'Applicant' }, Cause: id(5) },
        { Event: { ...base, Kind: 'Applicant message posted', MessageID: id(6), StandardID: null, Channel: 'Everyone' }, Cause: id(6) },
        { Event: { ...base, Kind: 'Message for applicant', MessageID: id(7), StandardID: null, AuthorRole: 'Staff' }, Cause: id(7) },
        { Event: { ...base, Kind: 'Message awaiting release', MessageID: id(8), StandardID: null }, Cause: id(8) },
        { Event: { ...base, Kind: 'Reviewer mentioned', SourceID: id(9), StandardID: null, MentionedUserIDs: [USER] }, Cause: id(9) },
        { Event: { ...base, Kind: 'Decision issued', DecisionID: id(10) }, Cause: id(10) },
        { Event: { ...base, Kind: 'Cycle opened', CycleID: id(11), CredentialID: id(12) }, Cause: id(11) },
        { Event: { ...base, Kind: 'Renewal created' }, Cause: APP },
        { Event: { ...base, Kind: 'Credential expiring', CycleID: id(13), CredentialID: id(12), LeadDays: 90, ExpiresOn: '2027-12-31' }, Cause: id(13) },
        { Event: { ...base, Kind: 'Credential status changed', StatusChangeID: id(14), CredentialID: id(12), NewStatus: 'Suspended' }, Cause: id(14) },
        { Event: { ...base, Kind: 'Committee objection raised', ObjectionID: id(15) }, Cause: id(15) },
        {
            Event: {
                ...base,
                Kind: 'Site visit scheduled',
                SiteVisitID: id(16),
                StartsAt: '2027-02-10T14:00:00.000Z',
                EndsAt: '2027-02-10T17:00:00.000Z',
                Format: 'On Site',
                TeamUserIDs: [USER],
            },
            Cause: id(16),
        },
        {
            Event: {
                ...base,
                Kind: 'Site visit changed',
                SiteVisitID: id(17),
                StartsAt: '2027-02-11T14:00:00.000Z',
                EndsAt: '2027-02-11T17:00:00.000Z',
                Format: 'Virtual',
                Status: 'Confirmed',
                ChangeKey: 'rev1',
                TeamUserIDs: [USER],
            },
            Cause: id(17),
        },
        {
            Event: {
                ...base,
                Kind: 'Team report released',
                TeamReportID: id(18),
                ResponseDueOn: '2027-02-25T12:00:00.000Z',
            },
            Cause: id(18),
        },
        {
            Event: {
                ...base,
                Kind: 'Response received',
                ReportResponseID: id(19),
            },
            Cause: id(19),
        },
        {
            Event: {
                ...base,
                Kind: 'Condition overdue',
                ConditionID: id(20),
                DueOn: '2027-02-01',
                DayKey: '2027-02-02',
                BodyPreview: 'Submit annual staffing plan.',
            },
            Cause: id(20),
        },
        {
            Event: {
                ...base,
                Kind: 'Follow-up requested',
                FollowUpKind: 'Monitoring Report',
            },
            Cause: APP,
        },
        {
            Event: {
                ...base,
                Kind: 'Condition not met',
                ConditionCount: 1,
            },
            Cause: APP,
        },
        {
            Event: {
                ...base,
                Kind: 'Panel vote empty roster',
                StageChangeID: id(21),
            },
            Cause: id(21),
        },
        {
            Event: {
                ...base,
                Kind: 'Panel vote did not pass',
                PanelVoteID: id(22),
                Result: 'Failed',
            },
            Cause: id(22),
        },
    ];
    return events;
}

const AUDIENCES: RecipientAudience[] = ['Applicant', 'Staff', 'Reviewer', 'Committee'];

describe('NotificationCatalogue', () => {
    it('covers every event kind', () => {
        const kinds = new Set<NotificationEventKind>(sample('a').map((s) => s.Event.Kind));
        expect([...kinds].sort()).toEqual(Object.keys(NOTIFICATION_CATALOGUE).sort());
    });

    it("every row's EventKey contains the ID of the row that caused it, and the recipient", () => {
        for (const { Event, Cause } of sample('c')) {
            const row = BindCatalogueRow(Event);
            expect(row.CauseID.toLowerCase(), Event.Kind).toBe(Cause.toLowerCase());
            for (const audience of AUDIENCES) {
                const item = row.Item(CONTEXT, USER, audience);
                expect(item.EventKey, Event.Kind).toContain(Cause.toLowerCase());
                if (Event.Kind !== 'Review assigned') {
                    expect(item.EventKey, Event.Kind).toContain(USER.toLowerCase());
                }
                expect(item.EventKey.length).toBeLessThanOrEqual(200);
            }
        }
    });

    it('a second cause of the same kind is a new key; a true repeat of the same cause is the same key', () => {
        const first = sample('d');
        const second = sample('e');
        const again = sample('d');
        for (let i = 0; i < first.length; i++) {
            if (first[i].Cause === APP) continue; // submitted and renewal-created are caused by the application itself
            const a = BindCatalogueRow(first[i].Event).Item(CONTEXT, USER, 'Applicant').EventKey;
            const b = BindCatalogueRow(second[i].Event).Item(CONTEXT, USER, 'Applicant').EventKey;
            const c = BindCatalogueRow(again[i].Event).Item(CONTEXT, USER, 'Applicant').EventKey;
            expect(a, first[i].Event.Kind).not.toBe(b);
            expect(a, first[i].Event.Kind).toBe(c);
        }
    });

    it('applicant-facing bodies name roles, never the actor or any user ID', () => {
        for (const { Event } of sample('f')) {
            const item = BindCatalogueRow(Event).Item(CONTEXT, USER, 'Applicant');
            expect(item.Body).not.toContain(ACTOR);
            expect(item.Body).not.toContain(USER);
            expect(item.Body.toLowerCase()).not.toContain(ACTOR.toLowerCase());
            expect(item.Title.toLowerCase()).not.toContain(ACTOR.toLowerCase());
        }
    });

    it('every body says where to look, and every target is a screen of this app', () => {
        for (const { Event } of sample('g')) {
            for (const audience of AUDIENCES) {
                const item = BindCatalogueRow(Event).Item(CONTEXT, USER, audience);
                expect(NOTIFICATION_SCREENS).toContain(item.Target.Screen);
                expect(item.Body.endsWith(`Open ${item.Target.Screen} to see it.`)).toBe(true);
            }
        }
    });

    it('applicants land on applicant screens and staff on staff screens', () => {
        const applicantScreens = new Set(['My Applications', 'Standards', 'My Credentials']);
        for (const { Event } of sample('h')) {
            const row = BindCatalogueRow(Event);
            const recipients = row.Recipients;
            for (const set of recipients) {
                if (set.Kind === 'SubjectContacts') {
                    expect(applicantScreens.has(row.Item(CONTEXT, USER, 'Applicant').Target.Screen), Event.Kind).toBe(true);
                }
                if (set.Kind === 'OrganizationStaff') {
                    expect(applicantScreens.has(row.Item(CONTEXT, USER, 'Staff').Target.Screen), Event.Kind).toBe(false);
                }
            }
        }
    });

    it('the Staff channel of an applicant message notifies staff only; Everyone also reviewers and the committee', () => {
        const base = { ApplicationID: APP, ActorUserID: ACTOR, Kind: 'Applicant message posted' as const, MessageID: APP, StandardID: null };
        expect(BindCatalogueRow({ ...base, Channel: 'Staff' }).Recipients.map((r) => r.Kind)).toEqual(['OrganizationStaff']);
        expect(BindCatalogueRow({ ...base, Channel: 'Everyone' }).Recipients.map((r) => r.Kind)).toEqual(['OrganizationStaff', 'AssignedReviewers', 'CommitteeMembers']);
    });

    it('site visit scheduled and changed target subject contacts and the assigned team, never naming team or people to applicants', () => {
        const scheduled = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Site visit scheduled',
            SiteVisitID: '11111111-1111-4111-8111-111111111111',
            StartsAt: '2027-02-10T14:00:00.000Z',
            EndsAt: '2027-02-10T17:00:00.000Z',
            Format: 'On Site',
            TeamUserIDs: [USER],
        });
        expect(scheduled.Recipients).toEqual([
            { Kind: 'SubjectContacts' },
            { Kind: 'Users', Users: [{ UserID: USER, Audience: 'Reviewer' }] },
        ]);
        expect(scheduled.Item(CONTEXT, USER, 'Applicant').Target.Screen).toBe('My Applications');
        expect(scheduled.Item(CONTEXT, USER, 'Reviewer').Target.Screen).toBe('Workspace');

        const changedA = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Site visit changed',
            SiteVisitID: '11111111-1111-4111-8111-111111111111',
            StartsAt: '2027-02-12T14:00:00.000Z',
            EndsAt: '2027-02-12T17:00:00.000Z',
            Format: 'Virtual',
            Status: 'Confirmed',
            ChangeKey: 'digest-a',
            TeamUserIDs: [USER],
        });
        const changedB = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Site visit changed',
            SiteVisitID: '11111111-1111-4111-8111-111111111111',
            StartsAt: '2027-02-13T14:00:00.000Z',
            EndsAt: '2027-02-13T17:00:00.000Z',
            Format: 'On Site',
            Status: 'Confirmed',
            ChangeKey: 'digest-b',
            TeamUserIDs: [USER],
        });
        expect(changedA.Item(CONTEXT, USER, 'Applicant').EventKey).not.toBe(
            changedB.Item(CONTEXT, USER, 'Applicant').EventKey,
        );
        expect(changedA.Item(CONTEXT, USER, 'Applicant').Body).toContain('virtual');
        expect(changedA.Item(CONTEXT, USER, 'Reviewer').Target.Screen).toBe('Workspace');
    });

    it('every type the catalogue raises has a notification type row in metadata', () => {
        const here = dirname(fileURLToPath(import.meta.url));
        const file = join(here, '..', '..', '..', '..', 'metadata', 'user-notification-types', '.credentialing-notification-types.json');
        const rows: { fields: { Name: string }; primaryKey: { ID: string } }[] = JSON.parse(readFileSync(file, 'utf8'));
        const names = new Set(rows.map((r) => r.fields.Name));
        for (const type of CatalogueTypeNames()) {
            expect(names.has(`${NOTIFICATION_TYPE_PREFIX}${type}`), type).toBe(true);
        }
        expect(rows.every((r) => typeof r.primaryKey?.ID === 'string')).toBe(true);
    });

    it('condition overdue keys include condition ID and UTC day so same-day runs dedupe and next-day runs notify again', () => {
        const day1 = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Condition overdue',
            ConditionID: '11111111-1111-4111-8111-111111111111',
            DueOn: '2027-02-01',
            DayKey: '2027-02-02',
            BodyPreview: 'Submit governance audit.',
        });
        const day2 = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Condition overdue',
            ConditionID: '11111111-1111-4111-8111-111111111111',
            DueOn: '2027-02-01',
            DayKey: '2027-02-03',
            BodyPreview: 'Submit governance audit.',
        });
        expect(day1.Recipients).toEqual([{ Kind: 'OrganizationStaff' }]);
        expect(day1.Item(CONTEXT, USER, 'Staff').EventKey).toBe(day1.Item(CONTEXT, USER, 'Staff').EventKey);
        expect(day1.Item(CONTEXT, USER, 'Staff').EventKey).not.toBe(day2.Item(CONTEXT, USER, 'Staff').EventKey);
        expect(day1.Item(CONTEXT, USER, 'Staff').Target.Screen).toBe('Pipeline');
    });

    it('follow-up requested notifies subject contacts and condition not met notifies staff', () => {
        const requested = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Follow-up requested',
            FollowUpKind: 'Monitoring Report',
        });
        expect(requested.Recipients).toEqual([{ Kind: 'SubjectContacts' }]);
        expect(requested.Item(CONTEXT, USER, 'Applicant').Target.Screen).toBe('Standards');
        expect(requested.Item(CONTEXT, USER, 'Applicant').Title).toBe('Monitoring Report requested');

        const notMet = BindCatalogueRow({
            ApplicationID: APP,
            ActorUserID: ACTOR,
            Kind: 'Condition not met',
            ConditionCount: 2,
        });
        expect(notMet.Recipients).toEqual([{ Kind: 'OrganizationStaff' }]);
        expect(notMet.Item(CONTEXT, USER, 'Staff').Target.Screen).toBe('Pipeline');
        expect(notMet.Item(CONTEXT, USER, 'Staff').Body).toContain('2 conditions');
    });
});
