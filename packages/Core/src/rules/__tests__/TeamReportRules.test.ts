import { describe, expect, it } from 'vitest';
import { TeamReportRules } from '../TeamReportRules.js';

describe('TeamReportRules', () => {
    describe('CanSubmit', () => {
        it('allows only the Chair role', () => {
            expect(TeamReportRules.CanSubmit('Chair')).toEqual({ Allowed: true });
        });

        it.each([null, 'Member', 'Observer', 'Trainee'] as const)(
            'refuses %s with the chair-only sentence',
            (role) => {
                expect(TeamReportRules.CanSubmit(role)).toEqual({
                    Allowed: false,
                    Reason: "Only the team's chair can submit the report.",
                });
            },
        );
    });

    describe('CanSave', () => {
        it('allows Chair to save a non-blank Draft or new report', () => {
            expect(TeamReportRules.CanSave('Chair', null, 'Summary of site visit.')).toEqual({ Allowed: true });
            expect(TeamReportRules.CanSave('Chair', 'Draft', 'Updated summary.')).toEqual({ Allowed: true });
        });

        it('refuses non-chair roles, submitted/released reports, and blank bodies', () => {
            expect(TeamReportRules.CanSave('Member', 'Draft', 'Text')).toEqual({
                Allowed: false,
                Reason: "Only the team's chair can edit the report.",
            });
            expect(TeamReportRules.CanSave(null, 'Draft', 'Text')).toEqual({
                Allowed: false,
                Reason: "Only the team's chair can edit the report.",
            });
            expect(TeamReportRules.CanSave('Chair', 'Submitted', 'Text')).toEqual({
                Allowed: false,
                Reason: 'A submitted team report cannot be edited.',
            });
            expect(TeamReportRules.CanSave('Chair', 'Released', 'Text')).toEqual({
                Allowed: false,
                Reason: 'A submitted team report cannot be edited.',
            });
            expect(TeamReportRules.CanSave('Chair', 'Draft', '   ')).toEqual({
                Allowed: false,
                Reason: 'Write the team report before saving.',
            });
        });
    });

    describe('CanSubmitReport', () => {
        it('validates chair role, saved body, and Draft state', () => {
            expect(TeamReportRules.CanSubmitReport('Member', { Status: 'Draft', Body: 'Body' })).toEqual({
                Allowed: false,
                Reason: "Only the team's chair can submit the report.",
            });
            expect(TeamReportRules.CanSubmitReport('Chair', null)).toEqual({
                Allowed: false,
                Reason: 'Save the team report before submitting.',
            });
            expect(TeamReportRules.CanSubmitReport('Chair', { Status: 'Draft', Body: '  ' })).toEqual({
                Allowed: false,
                Reason: 'Save the team report before submitting.',
            });
            expect(TeamReportRules.CanSubmitReport('Chair', { Status: 'Submitted', Body: 'Body' })).toEqual({
                Allowed: false,
                Reason: 'This team report has already been submitted.',
            });
            expect(TeamReportRules.CanSubmitReport('Chair', { Status: 'Draft', Body: 'Body' })).toEqual({
                Allowed: true,
            });
        });
    });

    describe('CanRelease', () => {
        it('refuses release before submit with the exact sentence', () => {
            expect(TeamReportRules.CanRelease(null)).toEqual({
                Allowed: false,
                Reason: 'The chair has not submitted the report yet.',
            });
            expect(TeamReportRules.CanRelease({ Status: 'Draft' })).toEqual({
                Allowed: false,
                Reason: 'The chair has not submitted the report yet.',
            });
        });

        it('allows release of a Submitted report and refuses re-release', () => {
            expect(TeamReportRules.CanRelease({ Status: 'Submitted' })).toEqual({ Allowed: true });
            expect(TeamReportRules.CanRelease({ Status: 'Released' })).toEqual({
                Allowed: false,
                Reason: 'This team report has already been released.',
            });
        });
    });

    describe('CanLeaveReportStage', () => {
        it('requires at least one Released team report', () => {
            expect(TeamReportRules.CanLeaveReportStage([])).toEqual({
                Allowed: false,
                Reason: 'Release the team report before moving on.',
            });
            expect(TeamReportRules.CanLeaveReportStage([{ Status: 'Draft' }, { Status: 'Submitted' }])).toEqual({
                Allowed: false,
                Reason: 'Release the team report before moving on.',
            });
            expect(TeamReportRules.CanLeaveReportStage([{ Status: 'Released' }])).toEqual({ Allowed: true });
        });
    });

    describe('ResponseDue and CanLeaveResponseStage', () => {
        const releasedAt = new Date('2026-11-01T12:00:00.000Z');

        it('computes ResponseDue by adding windowDays UTC days', () => {
            expect(TeamReportRules.ResponseDue(releasedAt, 14).toISOString()).toBe('2026-11-15T12:00:00.000Z');
        });

        it('allows leaving immediately when a response has been submitted', () => {
            expect(
                TeamReportRules.CanLeaveResponseStage(
                    { SubmittedAt: new Date('2026-11-03T09:00:00.000Z') },
                    releasedAt,
                    14,
                    new Date('2026-11-03T10:00:00.000Z'),
                ),
            ).toEqual({ Allowed: true });
        });

        it('refuses leaving before the window passes with no response, naming the due date', () => {
            expect(
                TeamReportRules.CanLeaveResponseStage(
                    null,
                    releasedAt,
                    14,
                    new Date('2026-11-15T11:59:59.000Z'),
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'The applicant has until Nov 15, 2026 to respond.',
            });
        });

        it('allows leaving once the window passes with no response', () => {
            expect(
                TeamReportRules.CanLeaveResponseStage(
                    null,
                    releasedAt,
                    14,
                    new Date('2026-11-15T12:00:00.000Z'),
                ),
            ).toEqual({ Allowed: true });
        });
    });

    describe('CanRespond', () => {
        it('enforces stage, released report, single response, and non-blank body', () => {
            expect(TeamReportRules.CanRespond('Team Report', true, false, 'Our response')).toEqual({
                Allowed: false,
                Reason: 'Responses can be submitted only while the application is awaiting a response to the team report.',
            });
            expect(TeamReportRules.CanRespond('Response to Report', false, false, 'Our response')).toEqual({
                Allowed: false,
                Reason: 'No team report has been released for this application.',
            });
            expect(TeamReportRules.CanRespond('Response to Report', true, true, 'Our response')).toEqual({
                Allowed: false,
                Reason: 'A response to this team report has already been submitted.',
            });
            expect(TeamReportRules.CanRespond('Response to Report', true, false, '  ')).toEqual({
                Allowed: false,
                Reason: 'Write a response before submitting.',
            });
            expect(TeamReportRules.CanRespond('Response to Report', true, false, 'Our response')).toEqual({
                Allowed: true,
            });
        });
    });
});
