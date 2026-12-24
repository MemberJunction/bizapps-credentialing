import { describe, it, expect } from 'vitest';
import {
    StagePlanRules,
    type OptionalStage,
    type StagePlan,
} from '../StagePlanRules.js';

function planWith(
    enabled: readonly OptionalStage[],
    overrides?: Partial<Omit<StagePlan, 'Enabled'>>
): StagePlan {
    return {
        Enabled: new Set(enabled),
        ResponseWindowDays: enabled.includes('Response to Report') ? 14 : null,
        DecisionMode: 'Passive Window',
        AIPreReviewOnSubmit: true,
        ...overrides,
    };
}

describe('StagePlanRules', () => {
    describe('FromRows', () => {
        it('builds a StagePlan from database rows and version settings', () => {
            const plan = StagePlanRules.FromRows(
                [
                    { StageCode: 'Screening', WindowDays: null },
                    { StageCode: 'Team Report', WindowDays: null },
                    { StageCode: 'Response to Report', WindowDays: 21 },
                ],
                { DecisionMode: 'Panel Vote', AIPreReviewOnSubmit: false }
            );
            expect(plan.Enabled).toEqual(new Set(['Screening', 'Team Report', 'Response to Report']));
            expect(plan.ResponseWindowDays).toBe(21);
            expect(plan.DecisionMode).toBe('Panel Vote');
            expect(plan.AIPreReviewOnSubmit).toBe(false);
        });

        it('sets ResponseWindowDays to null when Response to Report is absent', () => {
            const plan = StagePlanRules.FromRows(
                [{ StageCode: 'Site Visit', WindowDays: null }],
                { DecisionMode: 'Passive Window', AIPreReviewOnSubmit: true }
            );
            expect(plan.Enabled).toEqual(new Set(['Site Visit']));
            expect(plan.ResponseWindowDays).toBeNull();
        });
    });

    describe('Validate', () => {
        it('accepts an empty plan and valid stage combinations', () => {
            expect(StagePlanRules.Validate(planWith([]))).toEqual({ Allowed: true });
            expect(
                StagePlanRules.Validate(
                    planWith(['Screening', 'Site Visit', 'Team Report', 'Response to Report', 'Executive Sign-Off'])
                )
            ).toEqual({ Allowed: true });
        });

        it('refuses a response stage without a team report', () => {
            expect(StagePlanRules.Validate(planWith(['Response to Report']))).toEqual({
                Allowed: false,
                Reason: 'Response to Report needs the Team Report stage.',
            });
        });

        it('requires a response window when the response stage is on', () => {
            expect(
                StagePlanRules.Validate({
                    ...planWith(['Team Report', 'Response to Report']),
                    ResponseWindowDays: null,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Give the number of days the applicant has to respond to the report.',
            });
        });

        it('refuses a non-positive or fractional response window when the response stage is on', () => {
            for (const bad of [0, -5, 1.5, Number.NaN]) {
                expect(
                    StagePlanRules.Validate({
                        ...planWith(['Team Report', 'Response to Report']),
                        ResponseWindowDays: bad,
                    }).Allowed
                ).toBe(false);
            }
        });
    });

    describe('ForwardPath and Next', () => {
        it('walks the full organization path in catalogue order', () => {
            const plan = planWith([
                'Screening',
                'Site Visit',
                'Team Report',
                'Response to Report',
                'Executive Sign-Off',
            ]);
            expect(StagePlanRules.ForwardPath(plan, 'Initial', false)).toEqual([
                'Draft',
                'Submitted',
                'Screening',
                'In Review',
                'Site Visit',
                'Team Report',
                'Response to Report',
                'Committee',
                'Executive Sign-Off',
                'Decided',
                'Closed',
            ]);
        });

        it('skips disabled stages', () => {
            expect(StagePlanRules.Next('In Review', planWith([]), 'Initial', false)).toBe('Committee');
            expect(StagePlanRules.Next('Submitted', planWith([]), 'Initial', false)).toBe('In Review');
            expect(StagePlanRules.Next('Committee', planWith([]), 'Initial', false)).toBe('Decided');
        });

        it('walks Site Visit -> Team Report -> Response to Report -> Committee when enabled', () => {
            const plan = planWith(['Site Visit', 'Team Report', 'Response to Report']);
            expect(StagePlanRules.Next('In Review', plan, 'Renewal', false)).toBe('Site Visit');
            expect(StagePlanRules.Next('Site Visit', plan, 'Renewal', false)).toBe('Team Report');
            expect(StagePlanRules.Next('Team Report', plan, 'Renewal', false)).toBe('Response to Report');
            expect(StagePlanRules.Next('Response to Report', plan, 'Renewal', false)).toBe('Committee');
        });

        it('routes follow-up kinds from In Review straight to Decided', () => {
            expect(
                StagePlanRules.Next('In Review', planWith(['Executive Sign-Off']), 'Monitoring Report', false)
            ).toBe('Decided');
            expect(
                StagePlanRules.Next('In Review', planWith(['Executive Sign-Off']), 'Monitoring Report', true)
            ).toBe('Committee');
        });

        it('routes all three follow-up kinds consistently', () => {
            const plan = planWith(['Screening', 'Site Visit', 'Team Report', 'Response to Report', 'Executive Sign-Off']);
            for (const kind of ['Monitoring Report', 'Interim Report', 'Substantive Change'] as const) {
                expect(StagePlanRules.ForwardPath(plan, kind, false)).toEqual([
                    'Draft',
                    'Submitted',
                    'Screening',
                    'In Review',
                    'Decided',
                    'Closed',
                ]);
                expect(StagePlanRules.Next('In Review', plan, kind, true)).toBe('Site Visit');
            }
        });

        it('returns null after Closed or for stages off the path', () => {
            const plan = planWith([]);
            expect(StagePlanRules.Next('Closed', plan, 'Initial', false)).toBeNull();
            expect(StagePlanRules.Next('Withdrawn', plan, 'Initial', false)).toBeNull();
            expect(StagePlanRules.Next('Info Requested', plan, 'Initial', false)).toBeNull();
            expect(StagePlanRules.Next('Site Visit', plan, 'Initial', false)).toBeNull();
        });
    });

    describe('Legacy', () => {
        it('keeps the legacy booleans equal to the plan', () => {
            expect(StagePlanRules.Legacy(planWith(['Screening']))).toEqual({
                RequiresScreening: true,
                RequiresExecutiveApproval: false,
            });
            expect(StagePlanRules.Legacy(planWith(['Executive Sign-Off']))).toEqual({
                RequiresScreening: false,
                RequiresExecutiveApproval: true,
            });
            expect(StagePlanRules.Legacy(planWith(['Site Visit', 'Team Report']))).toEqual({
                RequiresScreening: false,
                RequiresExecutiveApproval: false,
            });
        });
    });
});
