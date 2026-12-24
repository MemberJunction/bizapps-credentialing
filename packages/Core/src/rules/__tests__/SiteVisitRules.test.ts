import { describe, expect, it } from 'vitest';
import { SiteVisitRules } from '../SiteVisitRules.js';

import type { VisitInterviewLabel } from '../VisitInterviewRules.js';

function leave(visitStatuses: readonly string[], interviewLabels: readonly VisitInterviewLabel[]) {
    return SiteVisitRules.CanLeaveStage(
        visitStatuses.map((Status) => ({ Status })),
        interviewLabels,
    );
}

describe('SiteVisitRules', () => {
    describe('CanLeaveStage', () => {
        it('refuses leaving Site Visit when no site visits or interviews exist', () => {
            expect(leave([], [])).toEqual({
                Allowed: false,
                Reason: 'Complete at least one part of the site visit before moving on.',
            });
        });

        it('refuses when any visit is neither Completed nor Cancelled', () => {
            expect(leave(['Planned'], [])).toEqual({
                Allowed: false,
                Reason: 'Complete or cancel every part of the site visit before moving on.',
            });
            expect(leave(['Completed', 'Planned'], [])).toEqual({
                Allowed: false,
                Reason: 'Complete or cancel every part of the site visit before moving on.',
            });
            expect(leave(['Planned', 'Confirmed', 'Cancelled'], [])).toEqual({
                Allowed: false,
                Reason: 'Complete or cancel every part of the site visit before moving on.',
            });
            expect(leave(['Planned'], ['Finished'])).toEqual({
                Allowed: false,
                Reason: 'Complete or cancel every part of the site visit before moving on.',
            });
        });

        it('refuses when an interview is not Read, Cancelled, Did not take part, or Status unavailable', () => {
            expect(leave(['Completed'], ['Finished'])).toEqual({
                Allowed: false,
                Reason: 'Read or cancel every staff interview before moving on.',
            });
            expect(leave(['Completed'], ['Email failed'])).toEqual({
                Allowed: false,
                Reason: 'Read or cancel every staff interview before moving on.',
            });
            expect(leave(['Completed'], ['Being scored'])).toEqual({
                Allowed: false,
                Reason: 'Read or cancel every staff interview before moving on.',
            });
            expect(leave(['Completed'], ['Could not be scored'])).toEqual({
                Allowed: false,
                Reason: 'Read or cancel every staff interview before moving on.',
            });
            expect(leave(['Completed'], ['Finished', 'Status unavailable'])).toEqual({
                Allowed: false,
                Reason: 'Read or cancel every staff interview before moving on.',
            });
        });

        it('refuses when an interview status is unavailable', () => {
            expect(leave(['Completed'], ['Status unavailable'])).toEqual({
                Allowed: false,
                Reason: 'Staff interviews could not be checked. Try again in a few minutes.',
            });
        });

        it('refuses when no visit is Completed and no interview is Read', () => {
            expect(leave(['Cancelled'], ['Did not take part'])).toEqual({
                Allowed: false,
                Reason: 'Complete at least one part of the site visit before moving on.',
            });
        });

        it('allows leaving Site Visit when at least one part is completed or read and none block', () => {
            expect(leave(['Cancelled', 'Completed'], [])).toEqual({ Allowed: true });
            expect(leave([], ['Read'])).toEqual({ Allowed: true });
            expect(leave(['Completed'], ['Did not take part'])).toEqual({ Allowed: true });
            expect(leave(['Completed'], ['Cancelled'])).toEqual({ Allowed: true });
        });
    });

    describe('CanSchedule', () => {
        const validBase = {
            ApplicationStatus: 'Site Visit' as const,
            SiteVisitEnabled: true,
            TeamKind: 'Site Visit',
            TeamStatus: 'Active',
            StartsAt: '2027-02-10T14:00:00.000Z',
            EndsAt: '2027-02-10T17:00:00.000Z',
            Format: 'On Site',
        };

        it('allows scheduling for an active Site Visit team with valid times and format', () => {
            expect(SiteVisitRules.CanSchedule(validBase)).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanSchedule({ ...validBase, ApplicationStatus: 'In Review', Format: 'Virtual' })).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanSchedule({ ...validBase, ApplicationStatus: 'Submitted', Format: 'On Site' })).toEqual({ Allowed: true });
        });

        it('refuses when the Site Visit stage is off on the version', () => {
            expect(SiteVisitRules.CanSchedule({ ...validBase, SiteVisitEnabled: false })).toEqual({
                Allowed: false,
                Reason: 'Turn on the Site Visit stage for this version first.',
            });
        });

        it('refuses when the application is not in an under-review stage before Team Report', () => {
            for (const status of ['Draft', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed', 'Withdrawn'] as const) {
                expect(SiteVisitRules.CanSchedule({ ...validBase, ApplicationStatus: status })).toEqual({
                    Allowed: false,
                    Reason: 'Site visits can be scheduled while an application is under review.',
                });
            }
        });

        it('refuses a team whose kind is not Site Visit', () => {
            expect(SiteVisitRules.CanSchedule({ ...validBase, TeamKind: 'Desk Review' })).toEqual({
                Allowed: false,
                Reason: 'Choose a Site Visit team.',
            });
        });

        it('refuses a team that is not Active', () => {
            expect(SiteVisitRules.CanSchedule({ ...validBase, TeamStatus: 'Dissolved' })).toEqual({
                Allowed: false,
                Reason: 'Only an active Site Visit team can schedule a visit.',
            });
            expect(SiteVisitRules.CanSchedule({ ...validBase, TeamStatus: 'Complete' })).toEqual({
                Allowed: false,
                Reason: 'Only an active Site Visit team can schedule a visit.',
            });
        });

        it('refuses when the visit ends at or before it starts', () => {
            expect(
                SiteVisitRules.CanSchedule({
                    ...validBase,
                    StartsAt: '2027-02-10T14:00:00.000Z',
                    EndsAt: '2027-02-10T14:00:00.000Z',
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'The visit must end after it starts.',
            });
            expect(
                SiteVisitRules.CanSchedule({
                    ...validBase,
                    StartsAt: '2027-02-10T16:00:00.000Z',
                    EndsAt: '2027-02-10T14:00:00.000Z',
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'The visit must end after it starts.',
            });
        });

        it('refuses invalid dates or unsupported format', () => {
            expect(SiteVisitRules.CanSchedule({ ...validBase, StartsAt: 'not-a-date' })).toEqual({
                Allowed: false,
                Reason: 'Give valid start and end times for the site visit.',
            });
            expect(SiteVisitRules.CanSchedule({ ...validBase, Format: 'Phone' })).toEqual({
                Allowed: false,
                Reason: 'Choose On Site or Virtual.',
            });
            expect(SiteVisitRules.CanSchedule({ ...validBase, Format: 'Hybrid' })).toEqual({
                Allowed: false,
                Reason: 'Choose On Site or Virtual.',
            });
        });
    });

    describe('CanUpdate', () => {
        const validUpdate = {
            StartsAt: '2027-02-11T14:00:00.000Z',
            EndsAt: '2027-02-11T16:00:00.000Z',
            Format: 'Virtual',
            Status: 'Confirmed',
        };

        it('allows updating Planned or Confirmed visits with valid times', () => {
            expect(SiteVisitRules.CanUpdate({ Status: 'Planned' }, validUpdate)).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanUpdate({ Status: 'Confirmed' }, validUpdate)).toEqual({ Allowed: true });
        });

        it('refuses updating Completed or Cancelled visits', () => {
            expect(SiteVisitRules.CanUpdate({ Status: 'Completed' }, validUpdate)).toEqual({
                Allowed: false,
                Reason: 'A completed site visit cannot be changed.',
            });
            expect(SiteVisitRules.CanUpdate({ Status: 'Cancelled' }, validUpdate)).toEqual({
                Allowed: false,
                Reason: 'A cancelled site visit cannot be changed.',
            });
        });

        it('refuses invalid end time or setting terminal status via update', () => {
            expect(
                SiteVisitRules.CanUpdate(
                    { Status: 'Planned' },
                    { ...validUpdate, EndsAt: '2027-02-11T13:00:00.000Z' },
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'The visit must end after it starts.',
            });
            expect(
                SiteVisitRules.CanUpdate(
                    { Status: 'Planned' },
                    { ...validUpdate, Status: 'Completed' },
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'Choose Planned or Confirmed for a scheduled site visit.',
            });
            expect(
                SiteVisitRules.CanUpdate(
                    { Status: 'Planned' },
                    { ...validUpdate, Format: 'Hybrid' },
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'Choose On Site or Virtual.',
            });
        });
    });

    describe('CanComplete and CanCancel', () => {
        it('allows completing Planned or Confirmed visits and refuses Completed or Cancelled', () => {
            expect(SiteVisitRules.CanComplete({ Status: 'Planned' })).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanComplete({ Status: 'Confirmed' })).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanComplete({ Status: 'Completed' })).toEqual({
                Allowed: false,
                Reason: 'This site visit is already completed.',
            });
            expect(SiteVisitRules.CanComplete({ Status: 'Cancelled' })).toEqual({
                Allowed: false,
                Reason: 'A cancelled site visit cannot be completed.',
            });
        });

        it('allows cancelling Planned or Confirmed visits and refuses Cancelled or Completed', () => {
            expect(SiteVisitRules.CanCancel({ Status: 'Planned' })).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanCancel({ Status: 'Confirmed' })).toEqual({ Allowed: true });
            expect(SiteVisitRules.CanCancel({ Status: 'Cancelled' })).toEqual({
                Allowed: false,
                Reason: 'This site visit is already cancelled.',
            });
            expect(SiteVisitRules.CanCancel({ Status: 'Completed' })).toEqual({
                Allowed: false,
                Reason: 'A completed site visit cannot be cancelled.',
            });
        });
    });
});
