import { describe, expect, it } from 'vitest';
import {
    MAX_VISIT_INTERVIEW_EMAIL_LENGTH,
    MAX_VISIT_INTERVIEW_NAME_LENGTH,
    MAX_VISIT_INTERVIEW_PEOPLE,
    MAX_VISIT_INTERVIEW_TITLE_LENGTH,
    VisitInterviewRules,
    type VisitInterviewLabel,
    type VisitInterviewState,
    type VisitInterviewStatus,
} from '../VisitInterviewRules.js';
import type { RuleResult } from '../RuleResult.js';

function refusalReason(result: RuleResult): string {
    if ('Reason' in result) {
        return result.Reason;
    }
    throw new Error('Expected rule to refuse.');
}

const NOW = new Date('2027-02-01T12:00:00.000Z');
const FUTURE = new Date('2027-02-02T12:00:00.000Z');
const PAST = new Date('2027-01-31T12:00:00.000Z');

function label(
    status: VisitInterviewStatus,
    state: VisitInterviewState,
    options?: { pastDue?: boolean; dueNow?: boolean },
): VisitInterviewLabel {
    const dueAt = options?.dueNow ? NOW : options?.pastDue ? PAST : FUTURE;
    return VisitInterviewRules.Label({
        Status: status,
        State: state,
        DueAt: dueAt,
        Now: NOW,
    });
}

function makePeople(count: number): { Name: string; Title: string | null; Email: string }[] {
    return Array.from({ length: count }, (_, i) => ({
        Name: `Person ${i + 1}`,
        Title: 'Shift Lead',
        Email: `person${i + 1}@clinic.example`,
    }));
}

describe('VisitInterviewRules', () => {
    describe('Label', () => {
        it('returns Cancelled and Read regardless of live state or due date', () => {
            expect(label('Cancelled', 'Finished')).toBe('Cancelled');
            expect(label('Cancelled', 'Unknown', { pastDue: true })).toBe('Cancelled');
            expect(label('Read', 'Unknown')).toBe('Read');
            expect(label('Read', 'Not Sent', { pastDue: true })).toBe('Read');
        });

        it('maps every live state when Open and not yet due', () => {
            expect(label('Open', 'Not Sent')).toBe('Email failed');
            expect(label('Open', 'Sending')).toBe('Sending');
            expect(label('Open', 'Sent')).toBe('Sent');
            expect(label('Open', 'In Progress')).toBe('In progress');
            expect(label('Open', 'Scoring')).toBe('Being scored');
            expect(label('Open', 'Finished')).toBe('Finished');
            expect(label('Open', 'Failed')).toBe('Could not be scored');
            expect(label('Open', 'Unknown')).toBe('Status unavailable');
        });

        it('maps every live state when Open and past due or due now', () => {
            expect(label('Open', 'Sending', { pastDue: true })).toBe('Sending');
            expect(label('Open', 'Sent', { pastDue: true })).toBe('Did not take part');
            expect(label('Open', 'Sent', { dueNow: true })).toBe('Did not take part');
            expect(label('Open', 'Not Sent', { pastDue: true })).toBe('Email failed');
            expect(label('Open', 'In Progress', { pastDue: true })).toBe('In progress');
            expect(label('Open', 'Scoring', { pastDue: true })).toBe('Being scored');
            expect(label('Open', 'Finished', { pastDue: true })).toBe('Finished');
            expect(label('Open', 'Failed', { pastDue: true })).toBe('Could not be scored');
            expect(label('Open', 'Unknown', { pastDue: true })).toBe('Status unavailable');
        });
    });

    describe('CanResend', () => {
        const validBase = {
            ApplicationStatus: 'Site Visit' as const,
            SiteVisitEnabled: true,
            TeamKind: 'Site Visit',
            TeamStatus: 'Active',
            DueAt: FUTURE,
            Now: NOW,
        };

        it('allows a valid resend for an active Site Visit team with a future due date', () => {
            expect(VisitInterviewRules.CanResend(validBase)).toEqual({ Allowed: true });
        });

        it('refuses a withdrawn application, dissolved team, stage after Site Visit, or disabled stage', () => {
            expect(VisitInterviewRules.CanResend({ ...validBase, SiteVisitEnabled: false })).toEqual({
                Allowed: false,
                Reason: 'Turn on the Site Visit stage for this version first.',
            });
            expect(VisitInterviewRules.CanResend({ ...validBase, ApplicationStatus: 'Withdrawn' })).toEqual({
                Allowed: false,
                Reason: 'Site visits can be scheduled while an application is under review.',
            });
            expect(VisitInterviewRules.CanResend({ ...validBase, ApplicationStatus: 'Team Report' })).toEqual({
                Allowed: false,
                Reason: 'Site visits can be scheduled while an application is under review.',
            });
            expect(VisitInterviewRules.CanResend({ ...validBase, TeamKind: 'Desk Review' })).toEqual({
                Allowed: false,
                Reason: 'Choose a Site Visit team.',
            });
            expect(VisitInterviewRules.CanResend({ ...validBase, TeamStatus: 'Dissolved' })).toEqual({
                Allowed: false,
                Reason: 'Only an active Site Visit team can schedule a visit.',
            });
        });

        it('refuses an invalid due date or one not after now', () => {
            expect(VisitInterviewRules.CanResend({ ...validBase, DueAt: new Date('invalid') })).toEqual({
                Allowed: false,
                Reason: 'Choose a due date in the future.',
            });
            expect(VisitInterviewRules.CanResend({ ...validBase, DueAt: NOW })).toEqual({
                Allowed: false,
                Reason: 'Choose a due date in the future.',
            });
            expect(VisitInterviewRules.CanResend({ ...validBase, DueAt: PAST })).toEqual({
                Allowed: false,
                Reason: 'Choose a due date in the future.',
            });
        });
    });

    describe('CanRequest', () => {
        const validBase = {
            ApplicationStatus: 'Site Visit' as const,
            SiteVisitEnabled: true,
            TeamKind: 'Site Visit',
            TeamStatus: 'Active',
            DueAt: FUTURE,
            Now: NOW,
            People: [
                { Name: 'Rosa Diaz', Title: 'Nurse Manager', Email: 'rosa.diaz@clinic.example' },
            ],
        };

        it('allows a valid request including exactly 50 people and exact length limits', () => {
            expect(VisitInterviewRules.CanRequest(validBase)).toEqual({ Allowed: true });
            expect(
                VisitInterviewRules.CanRequest({
                    ...validBase,
                    People: makePeople(MAX_VISIT_INTERVIEW_PEOPLE),
                }),
            ).toEqual({ Allowed: true });

            const exactEmail = `${'a'.repeat(MAX_VISIT_INTERVIEW_EMAIL_LENGTH - '@b.example'.length)}@b.example`;
            expect(
                VisitInterviewRules.CanRequest({
                    ...validBase,
                    People: [
                        {
                            Name: 'N'.repeat(MAX_VISIT_INTERVIEW_NAME_LENGTH),
                            Title: 'T'.repeat(MAX_VISIT_INTERVIEW_TITLE_LENGTH),
                            Email: exactEmail,
                        },
                        {
                            Name: 'Ben Cole',
                            Title: null,
                            Email: 'ben@clinic.example',
                        },
                    ],
                }),
            ).toEqual({ Allowed: true });
        });

        it('refuses invalid team, stage, or due date via CanResend', () => {
            expect(VisitInterviewRules.CanRequest({ ...validBase, DueAt: NOW })).toEqual({
                Allowed: false,
                Reason: 'Choose a due date in the future.',
            });
            expect(VisitInterviewRules.CanRequest({ ...validBase, TeamKind: 'Desk Review' })).toEqual({
                Allowed: false,
                Reason: 'Choose a Site Visit team.',
            });
            expect(VisitInterviewRules.CanRequest({ ...validBase, TeamStatus: 'Dissolved' })).toEqual({
                Allowed: false,
                Reason: 'Only an active Site Visit team can schedule a visit.',
            });
            expect(VisitInterviewRules.CanRequest({ ...validBase, ApplicationStatus: 'Team Report' })).toEqual({
                Allowed: false,
                Reason: 'Site visits can be scheduled while an application is under review.',
            });
        });

        it('refuses empty list and more than 50 people', () => {
            expect(VisitInterviewRules.CanRequest({ ...validBase, People: [] })).toEqual({
                Allowed: false,
                Reason: 'Add at least one person to interview.',
            });
            expect(
                VisitInterviewRules.CanRequest({
                    ...validBase,
                    People: makePeople(MAX_VISIT_INTERVIEW_PEOPLE + 1),
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'Ask at most 50 people at a time.',
            });
        });

        it('refuses blank names without echoing input', () => {
            const result = VisitInterviewRules.CanRequest({
                ...validBase,
                People: [{ Name: '   ', Title: null, Email: 'rosa.diaz@clinic.example' }],
            });
            expect(result).toEqual({
                Allowed: false,
                Reason: 'Give the name of every person.',
            });
            expect(refusalReason(result)).not.toContain('rosa.diaz@clinic.example');
        });

        it('refuses invalid emails without echoing the name or email', () => {
            const badEmails = ['', '   ', 'no-at-sign', '@clinic.example', 'rosa@', 'rosa@a@clinic.example', 'rosa diaz@clinic.example'];
            for (const email of badEmails) {
                const result = VisitInterviewRules.CanRequest({
                    ...validBase,
                    People: [{ Name: 'Rosa Diaz', Title: null, Email: email }],
                });
                expect(result).toEqual({
                    Allowed: false,
                    Reason: 'Give a valid email address for every person.',
                });
                const reason = refusalReason(result);
                expect(reason).not.toContain('Rosa Diaz');
                if (email.trim().length > 0) {
                    expect(reason).not.toContain(email.trim());
                }
            }
        });

        it('accepts a minimal single email address with something on both sides of one @', () => {
            expect(
                VisitInterviewRules.CanRequest({
                    ...validBase,
                    People: [{ Name: 'Rosa Diaz', Title: null, Email: ' a@b ' }],
                }),
            ).toEqual({ Allowed: true });
        });

        it('refuses name, title, or email over their limits, naming the field and limit', () => {
            const longName = 'N'.repeat(MAX_VISIT_INTERVIEW_NAME_LENGTH + 1);
            const nameResult = VisitInterviewRules.CanRequest({
                ...validBase,
                People: [{ Name: longName, Title: null, Email: 'rosa@clinic.example' }],
            });
            expect(nameResult.Allowed).toBe(false);
            const nameReason = refusalReason(nameResult);
            expect(nameReason.toLowerCase()).toContain('name');
            expect(nameReason).toContain(String(MAX_VISIT_INTERVIEW_NAME_LENGTH));
            expect(nameReason).not.toContain(longName);
            expect(nameReason).not.toContain('rosa@clinic.example');

            const longTitle = 'T'.repeat(MAX_VISIT_INTERVIEW_TITLE_LENGTH + 1);
            const titleResult = VisitInterviewRules.CanRequest({
                ...validBase,
                People: [{ Name: 'Rosa Diaz', Title: longTitle, Email: 'rosa@clinic.example' }],
            });
            expect(titleResult.Allowed).toBe(false);
            const titleReason = refusalReason(titleResult);
            expect(titleReason.toLowerCase()).toContain('title');
            expect(titleReason).toContain(String(MAX_VISIT_INTERVIEW_TITLE_LENGTH));
            expect(titleReason).not.toContain('Rosa Diaz');

            const longEmail = `${'a'.repeat(MAX_VISIT_INTERVIEW_EMAIL_LENGTH - '@b.example'.length + 1)}@b.example`;
            const emailResult = VisitInterviewRules.CanRequest({
                ...validBase,
                People: [{ Name: 'Rosa Diaz', Title: null, Email: longEmail }],
            });
            expect(emailResult.Allowed).toBe(false);
            const emailReason = refusalReason(emailResult);
            expect(emailReason.toLowerCase()).toContain('email');
            expect(emailReason).toContain(String(MAX_VISIT_INTERVIEW_EMAIL_LENGTH));
            expect(emailReason).not.toContain(longEmail);
            expect(emailReason).not.toContain('Rosa Diaz');
        });

        it('refuses duplicate emails after trim and ignoring case without echoing input', () => {
            const result = VisitInterviewRules.CanRequest({
                ...validBase,
                People: [
                    { Name: 'Rosa Diaz', Title: null, Email: '  Rosa.Diaz@Clinic.Example ' },
                    { Name: 'Rosa D.', Title: null, Email: 'rosa.diaz@clinic.example' },
                ],
            });
            expect(result).toEqual({
                Allowed: false,
                Reason: 'Each person can be listed only once.',
            });
            const reason = refusalReason(result);
            expect(reason).not.toContain('Rosa');
            expect(reason).not.toContain('clinic.example');
        });
    });

    describe('CanMarkRead', () => {
        const allLabels: readonly VisitInterviewLabel[] = [
            'Email failed',
            'Sending',
            'Sent',
            'In progress',
            'Being scored',
            'Finished',
            'Could not be scored',
            'Read',
            'Did not take part',
            'Cancelled',
            'Status unavailable',
        ];

        it('allows only Finished', () => {
            for (const item of allLabels) {
                if (item === 'Finished') {
                    expect(VisitInterviewRules.CanMarkRead(item)).toEqual({ Allowed: true });
                } else {
                    expect(VisitInterviewRules.CanMarkRead(item)).toEqual({
                        Allowed: false,
                        Reason: 'Only a finished interview can be marked as read.',
                    });
                }
            }
        });
    });
});
