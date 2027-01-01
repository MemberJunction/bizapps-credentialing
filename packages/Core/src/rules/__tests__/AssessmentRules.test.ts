import { describe, expect, it } from 'vitest';
import { AssessmentRules } from '../AssessmentRules.js';

describe('AssessmentRules', () => {
    describe('IsSatisfied', () => {
        it('returns true only when a current result exists with Passed = true', () => {
            expect(AssessmentRules.IsSatisfied(null)).toBe(false);
            expect(AssessmentRules.IsSatisfied({ Passed: false })).toBe(false);
            expect(AssessmentRules.IsSatisfied({ Passed: true })).toBe(true);
        });
    });

    describe('CanLeaveReview', () => {
        it('allows leaving In Review when there are no During Review assessment standards', () => {
            expect(
                AssessmentRules.CanLeaveReview(
                    [{ Code: '1.1', Timing: 'Before Submission' }],
                    new Map(),
                ),
            ).toEqual({ Allowed: true });
        });

        it('allows leaving In Review when every During Review assessment standard has a passing result', () => {
            expect(
                AssessmentRules.CanLeaveReview(
                    [
                        { Code: '1.1', Timing: 'Before Submission' },
                        { Code: '2.1', Timing: 'During Review' },
                        { Code: '2.2', Timing: 'During Review' },
                    ],
                    new Map([
                        ['2.1', { Passed: true }],
                        ['2.2', { Passed: true }],
                    ]),
                ),
            ).toEqual({ Allowed: true });
        });

        it('refuses leaving In Review when a During Review assessment has no result or failed', () => {
            expect(
                AssessmentRules.CanLeaveReview(
                    [{ Code: '2.1', Timing: 'During Review' }],
                    new Map(),
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'Assessment 2.1 has no passing result yet.',
            });

            expect(
                AssessmentRules.CanLeaveReview(
                    [
                        { Code: '2.1', Timing: 'During Review' },
                        { Code: '2.2', Timing: 'During Review' },
                    ],
                    new Map([
                        ['2.1', { Passed: true }],
                        ['2.2', { Passed: false }],
                    ]),
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'Assessment 2.2 has no passing result yet.',
            });
        });
    });

    describe('ValidateScore', () => {
        it('accepts null or values between 0 and 1 inclusive', () => {
            expect(AssessmentRules.ValidateScore(null)).toEqual({ Allowed: true });
            expect(AssessmentRules.ValidateScore(0)).toEqual({ Allowed: true });
            expect(AssessmentRules.ValidateScore(0.75)).toEqual({ Allowed: true });
            expect(AssessmentRules.ValidateScore(1)).toEqual({ Allowed: true });
        });

        it('refuses scores below 0, above 1, or non-finite', () => {
            for (const bad of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) {
                expect(AssessmentRules.ValidateScore(bad)).toEqual({
                    Allowed: false,
                    Reason: 'Score must be between 0 and 1.',
                });
            }
        });
    });

    describe('CanRecordOnApplication', () => {
        it('allows Draft through In Review and Info Requested on live applications', () => {
            for (const status of ['Draft', 'Submitted', 'Screening', 'In Review', 'Info Requested'] as const) {
                expect(AssessmentRules.CanRecordOnApplication(status, false)).toEqual({ Allowed: true });
            }
        });

        it('refuses historical applications and applications past In Review', () => {
            expect(AssessmentRules.CanRecordOnApplication('In Review', true)).toEqual({
                Allowed: false,
                Reason: 'Imported records cannot be changed.',
            });
            for (const status of ['Site Visit', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed', 'Withdrawn'] as const) {
                expect(AssessmentRules.CanRecordOnApplication(status, false)).toEqual({
                    Allowed: false,
                    Reason: 'Assessment results can only be recorded before an application leaves In Review.',
                });
            }
        });
    });

    describe('CanTake', () => {
        const take = (over: Partial<Parameters<typeof AssessmentRules.CanTake>[0]> = {}) =>
            AssessmentRules.CanTake({ ApplicationStatus: 'In Review', IsHistorical: false, Timing: 'During Review', HasResult: false, ...over });
        const closed = { Allowed: false, Reason: 'This assessment is not open at this stage of the application.' };

        it('opens a Before Submission assessment only on a Draft', () => {
            expect(take({ Timing: 'Before Submission', ApplicationStatus: 'Draft' })).toEqual({ Allowed: true });
            for (const status of ['Submitted', 'In Review', 'Committee', 'Withdrawn'] as const) {
                expect(take({ Timing: 'Before Submission', ApplicationStatus: status })).toEqual(closed);
            }
        });

        it('opens a During Review assessment only in In Review', () => {
            expect(take()).toEqual({ Allowed: true });
            for (const status of ['Draft', 'Submitted', 'Screening', 'Info Requested', 'Committee', 'Decided'] as const) {
                expect(take({ ApplicationStatus: status })).toEqual(closed);
            }
        });

        it('refuses an assessment that has a result, and an imported application', () => {
            expect(take({ HasResult: true })).toEqual({ Allowed: false, Reason: 'This assessment already has a result.' });
            expect(take({ IsHistorical: true })).toEqual({ Allowed: false, Reason: 'Imported records cannot be changed.' });
        });
    });

    describe('OralBoard', () => {
        it('allows active Oral Board Chair or Member to score, and refuses Observer, Trainee, other teams, or non-oral standards', () => {
            expect(
                AssessmentRules.CanExaminerScore({
                    ApplicationStatus: 'In Review',
                    IsHistorical: false,
                    TeamKind: 'Oral Board',
                    TeamStatus: 'Active',
                    Role: 'Chair',
                    AssignmentStatus: 'In Progress',
                    HasRubric: true,
                    AssessmentTiming: 'During Review',
                }),
            ).toEqual({ Allowed: true });

            expect(
                AssessmentRules.CanExaminerScore({
                    ApplicationStatus: 'In Review',
                    IsHistorical: false,
                    TeamKind: 'Oral Board',
                    TeamStatus: 'Active',
                    Role: 'Member',
                    AssignmentStatus: 'Assigned',
                    HasRubric: true,
                    AssessmentTiming: 'During Review',
                }),
            ).toEqual({ Allowed: true });

            for (const role of ['Observer', 'Trainee'] as const) {
                expect(
                    AssessmentRules.CanExaminerScore({
                        ApplicationStatus: 'In Review',
                        IsHistorical: false,
                        TeamKind: 'Oral Board',
                        TeamStatus: 'Active',
                        Role: role,
                        AssignmentStatus: 'In Progress',
                        HasRubric: true,
                        AssessmentTiming: 'During Review',
                    }),
                ).toEqual({
                    Allowed: false,
                    Reason: 'Only oral board chairs and members can score.',
                });
            }

            expect(
                AssessmentRules.CanExaminerScore({
                    ApplicationStatus: 'In Review',
                    IsHistorical: false,
                    TeamKind: 'Desk Review',
                    TeamStatus: 'Active',
                    Role: 'Chair',
                    AssignmentStatus: 'In Progress',
                    HasRubric: true,
                    AssessmentTiming: 'During Review',
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'Only active oral board team members can score.',
            });
        });

        it('requires Staff or active Oral Board Chair and at least two submitted evaluations before closing', () => {
            expect(
                AssessmentRules.CanCloseOralBoard({
                    ApplicationStatus: 'In Review',
                    IsHistorical: false,
                    IsStaff: true,
                    TeamKind: null,
                    TeamStatus: null,
                    Role: null,
                    AssignmentStatus: null,
                    EvaluationCount: 1,
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'At least two examiners must score before the board closes.',
            });

            expect(
                AssessmentRules.CanCloseOralBoard({
                    ApplicationStatus: 'In Review',
                    IsHistorical: false,
                    IsStaff: false,
                    TeamKind: 'Oral Board',
                    TeamStatus: 'Active',
                    Role: 'Member',
                    AssignmentStatus: 'In Progress',
                    EvaluationCount: 2,
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'Only staff or the oral board chair can close an oral board.',
            });

            expect(
                AssessmentRules.CanCloseOralBoard({
                    ApplicationStatus: 'In Review',
                    IsHistorical: false,
                    IsStaff: false,
                    TeamKind: 'Oral Board',
                    TeamStatus: 'Active',
                    Role: 'Chair',
                    AssignmentStatus: 'In Progress',
                    EvaluationCount: 2,
                }),
            ).toEqual({ Allowed: true });
        });

        it('passes oral board consensus when Overall >= PassingScore (0.8 and 0.6 with passing 0.7 passes)', () => {
            const consensus = (0.8 + 0.6) / 2;
            expect(AssessmentRules.OralBoardPassed(consensus, 0.7)).toBe(true);
            expect(AssessmentRules.OralBoardPassed(0.6999, 0.7)).toBe(false);
        });
    });
});
