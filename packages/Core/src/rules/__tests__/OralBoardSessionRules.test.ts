import { describe, expect, it } from 'vitest';
import { ORAL_BOARD_SESSION_STATUSES, OralBoardSessionRules } from '../OralBoardSessionRules.js';

describe('OralBoardSessionRules', () => {
    it('lists the statuses a session moves through', () => {
        expect(ORAL_BOARD_SESSION_STATUSES).toEqual(['Scheduled', 'Completed', 'Cancelled']);
    });

    describe('CanSchedule', () => {
        const validBase = {
            ApplicationStatus: 'In Review' as const,
            TeamKind: 'Oral Board',
            TeamStatus: 'Active',
            StartsAt: '2027-03-10T14:00:00.000Z',
            EndsAt: '2027-03-10T16:00:00.000Z',
            Format: 'Virtual',
        };

        it('allows an active Oral Board team with valid times and format while the application is under review', () => {
            expect(OralBoardSessionRules.CanSchedule(validBase)).toEqual({ Allowed: true });
            for (const status of ['Submitted', 'Screening', 'Info Requested', 'Site Visit', 'Team Report', 'Response to Report'] as const) {
                expect(OralBoardSessionRules.CanSchedule({ ...validBase, ApplicationStatus: status })).toEqual({ Allowed: true });
            }
            expect(OralBoardSessionRules.CanSchedule({ ...validBase, Format: 'On Site' })).toEqual({ Allowed: true });
            expect(OralBoardSessionRules.CanSchedule({ ...validBase, Format: 'Hybrid' })).toEqual({ Allowed: true });
        });

        it('refuses when the application is not under review', () => {
            for (const status of ['Draft', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed', 'Withdrawn'] as const) {
                expect(OralBoardSessionRules.CanSchedule({ ...validBase, ApplicationStatus: status })).toEqual({
                    Allowed: false,
                    Reason: 'Oral board sessions can be scheduled while an application is under review.',
                });
            }
        });

        it('refuses a team that is not an Oral Board team', () => {
            for (const kind of ['Desk Review', 'Site Visit']) {
                expect(OralBoardSessionRules.CanSchedule({ ...validBase, TeamKind: kind })).toEqual({
                    Allowed: false,
                    Reason: 'Choose an Oral Board team.',
                });
            }
        });

        it('refuses a team that is not Active', () => {
            for (const status of ['Complete', 'Dissolved']) {
                expect(OralBoardSessionRules.CanSchedule({ ...validBase, TeamStatus: status })).toEqual({
                    Allowed: false,
                    Reason: 'Only an active Oral Board team can hold a session.',
                });
            }
        });

        it('refuses missing or invalid times', () => {
            for (const times of [
                { StartsAt: '', EndsAt: validBase.EndsAt },
                { StartsAt: validBase.StartsAt, EndsAt: '   ' },
                { StartsAt: 'not a date', EndsAt: validBase.EndsAt },
            ]) {
                expect(OralBoardSessionRules.CanSchedule({ ...validBase, ...times })).toEqual({
                    Allowed: false,
                    Reason: 'Give valid start and end times for the session.',
                });
            }
        });

        it('refuses a session that does not end after it starts', () => {
            expect(OralBoardSessionRules.CanSchedule({ ...validBase, EndsAt: validBase.StartsAt })).toEqual({
                Allowed: false,
                Reason: 'The session must end after it starts.',
            });
            expect(OralBoardSessionRules.CanSchedule({ ...validBase, EndsAt: '2027-03-10T13:00:00.000Z' })).toEqual({
                Allowed: false,
                Reason: 'The session must end after it starts.',
            });
        });

        it('refuses an unknown format', () => {
            expect(OralBoardSessionRules.CanSchedule({ ...validBase, Format: 'Phone' })).toEqual({
                Allowed: false,
                Reason: 'Choose On Site, Virtual, or Hybrid.',
            });
        });
    });

    describe('CanUpdate', () => {
        const input = { StartsAt: '2027-03-11T14:00:00.000Z', EndsAt: '2027-03-11T16:00:00.000Z', Format: 'Hybrid' };

        it('allows moving a Scheduled session', () => {
            expect(OralBoardSessionRules.CanUpdate({ Status: 'Scheduled' }, input)).toEqual({ Allowed: true });
        });

        it('refuses a Completed or Cancelled session', () => {
            expect(OralBoardSessionRules.CanUpdate({ Status: 'Completed' }, input)).toEqual({
                Allowed: false,
                Reason: 'A completed oral board session cannot be changed.',
            });
            expect(OralBoardSessionRules.CanUpdate({ Status: 'Cancelled' }, input)).toEqual({
                Allowed: false,
                Reason: 'A cancelled oral board session cannot be changed.',
            });
        });

        it('validates the new times and format', () => {
            expect(OralBoardSessionRules.CanUpdate({ Status: 'Scheduled' }, { ...input, EndsAt: input.StartsAt })).toEqual({
                Allowed: false,
                Reason: 'The session must end after it starts.',
            });
            expect(OralBoardSessionRules.CanUpdate({ Status: 'Scheduled' }, { ...input, Format: '' })).toEqual({
                Allowed: false,
                Reason: 'Choose On Site, Virtual, or Hybrid.',
            });
        });
    });

    describe('CanCancel', () => {
        it('allows cancelling a Scheduled session', () => {
            expect(OralBoardSessionRules.CanCancel({ Status: 'Scheduled' })).toEqual({ Allowed: true });
        });

        it('refuses a session already Cancelled or Completed', () => {
            expect(OralBoardSessionRules.CanCancel({ Status: 'Cancelled' })).toEqual({
                Allowed: false,
                Reason: 'This oral board session is already cancelled.',
            });
            expect(OralBoardSessionRules.CanCancel({ Status: 'Completed' })).toEqual({
                Allowed: false,
                Reason: 'A completed oral board session cannot be cancelled.',
            });
        });

        it('refuses a status it does not know', () => {
            expect(OralBoardSessionRules.CanCancel({ Status: 'Planned' })).toEqual({
                Allowed: false,
                Reason: 'Only a scheduled oral board session can be cancelled.',
            });
        });
    });
});
