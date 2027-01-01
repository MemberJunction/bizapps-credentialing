import { describe, it, expect } from 'vitest';
import {
    ApplicationLifecycleRules,
    type ApplicationActor,
    type ApplicationStatus,
} from '../ApplicationLifecycleRules.js';
import type {
    ApplicationKind,
    OptionalStage,
    StagePlan,
} from '../StagePlanRules.js';
import type { VersionStatus } from '../VersionLifecycleRules.js';

const ALL_STATUSES: readonly ApplicationStatus[] = [
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
    'Withdrawn',
];

function planWith(enabled: readonly OptionalStage[]): StagePlan {
    return {
        Enabled: new Set(enabled),
        ResponseWindowDays: enabled.includes('Response to Report') ? 14 : null,
        DecisionMode: 'Passive Window',
        AIPreReviewOnSubmit: true,
    };
}

function legacyPlan(requiresScreening: boolean, requiresExecutiveApproval: boolean): StagePlan {
    const enabled: OptionalStage[] = [];
    if (requiresScreening) enabled.push('Screening');
    if (requiresExecutiveApproval) enabled.push('Executive Sign-Off');
    return planWith(enabled);
}

describe('ApplicationLifecycleRules', () => {
    describe('IsLive', () => {
        it.each<[ApplicationStatus, boolean]>([
            ['Draft', true],
            ['Submitted', true],
            ['Screening', true],
            ['In Review', true],
            ['Info Requested', true],
            ['Site Visit', true],
            ['Team Report', true],
            ['Response to Report', true],
            ['Committee', true],
            ['Executive Sign-Off', true],
            ['Decided', false],
            ['Closed', false],
            ['Withdrawn', false],
        ])('%s -> %s', (status, expected) => {
            expect(ApplicationLifecycleRules.IsLive(status)).toBe(expected);
        });
    });

    describe('CanTransition', () => {
        type Case = {
            From: ApplicationStatus;
            To: ApplicationStatus;
            Actor: ApplicationActor;
            RequiresScreening: boolean;
            RequiresExecutiveApproval: boolean;
            Allowed: boolean;
        };

        const whitelistCases: Case[] = [
            { From: 'Draft', To: 'Submitted', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Draft', To: 'Submitted', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Submitted', To: 'Screening', Actor: 'Staff', RequiresScreening: true, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Submitted', To: 'Screening', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Submitted', To: 'Screening', Actor: 'Applicant', RequiresScreening: true, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Submitted', To: 'In Review', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Submitted', To: 'In Review', Actor: 'Staff', RequiresScreening: true, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Submitted', To: 'In Review', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Screening', To: 'In Review', Actor: 'Staff', RequiresScreening: true, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Screening', To: 'In Review', Actor: 'Applicant', RequiresScreening: true, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'In Review', To: 'Info Requested', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'In Review', To: 'Info Requested', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Info Requested', To: 'In Review', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Info Requested', To: 'In Review', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'In Review', To: 'Committee', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'In Review', To: 'Committee', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Committee', To: 'Executive Sign-Off', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: true, Allowed: true },
            { From: 'Committee', To: 'Executive Sign-Off', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Committee', To: 'Executive Sign-Off', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: true, Allowed: false },
            { From: 'Committee', To: 'Decided', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Committee', To: 'Decided', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: true, Allowed: false },
            { From: 'Committee', To: 'Decided', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Executive Sign-Off', To: 'Decided', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: true, Allowed: true },
            { From: 'Executive Sign-Off', To: 'Decided', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: true, Allowed: false },
            { From: 'Decided', To: 'Closed', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: true },
            { From: 'Decided', To: 'Closed', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Draft', To: 'In Review', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Submitted', To: 'Submitted', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Closed', To: 'Draft', Actor: 'Staff', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
            { From: 'Withdrawn', To: 'Submitted', Actor: 'Applicant', RequiresScreening: false, RequiresExecutiveApproval: false, Allowed: false },
        ];

        it.each(whitelistCases)(
            '$From -> $To as $Actor (screening=$RequiresScreening, exec=$RequiresExecutiveApproval) -> $Allowed',
            ({ From, To, Actor, RequiresScreening, RequiresExecutiveApproval, Allowed }) => {
                const result = ApplicationLifecycleRules.CanTransition(
                    From,
                    To,
                    Actor,
                    legacyPlan(RequiresScreening, RequiresExecutiveApproval),
                    'Initial',
                    false
                );
                if (Allowed) {
                    expect(result).toEqual({ Allowed: true });
                } else {
                    expect(result).toEqual({
                        Allowed: false,
                        Reason: `An application cannot move from ${From} to ${To}.`,
                    });
                }
            }
        );

        it('refuses every unlisted pair in the status matrix for all actors', () => {
            const allowedSet = new Set(
                whitelistCases.filter((c) => c.Allowed).map((c) => `${c.From}|${c.To}`)
            );
            for (const from of ALL_STATUSES) {
                for (const to of ALL_STATUSES) {
                    if (!allowedSet.has(`${from}|${to}`)) {
                        for (const actor of ['Applicant', 'Staff'] as const) {
                            for (const plan of [legacyPlan(false, false), legacyPlan(true, true)]) {
                                expect(
                                    ApplicationLifecycleRules.CanTransition(
                                        from,
                                        to,
                                        actor,
                                        plan,
                                        'Initial',
                                        false
                                    )
                                ).toEqual({
                                    Allowed: false,
                                    Reason: `An application cannot move from ${from} to ${to}.`,
                                });
                            }
                        }
                    }
                    if (!(from === 'Committee' && to === 'Executive Sign-Off')) {
                        for (const plan of [legacyPlan(false, false), legacyPlan(true, true)]) {
                            expect(
                                ApplicationLifecycleRules.CanTransition(
                                    from,
                                    to,
                                    'System',
                                    plan,
                                    'Initial',
                                    false
                                )
                            ).toEqual({
                                Allowed: false,
                                Reason: `An application cannot move from ${from} to ${to}.`,
                            });
                        }
                    }
                }
            }
        });

        it('staff moves In Review -> Site Visit only when Site Visit is enabled', () => {
            expect(
                ApplicationLifecycleRules.CanTransition(
                    'In Review',
                    'Site Visit',
                    'Staff',
                    planWith(['Site Visit']),
                    'Initial',
                    false
                )
            ).toEqual({ Allowed: true });

            expect(
                ApplicationLifecycleRules.CanTransition(
                    'In Review',
                    'Site Visit',
                    'Staff',
                    planWith([]),
                    'Initial',
                    false
                )
            ).toEqual({
                Allowed: false,
                Reason: 'An application cannot move from In Review to Site Visit.',
            });
        });

        it('In Review -> Committee is refused when Site Visit is enabled', () => {
            expect(
                ApplicationLifecycleRules.CanTransition(
                    'In Review',
                    'Committee',
                    'Staff',
                    planWith(['Site Visit']),
                    'Initial',
                    false
                )
            ).toEqual({
                Allowed: false,
                Reason: 'An application cannot move from In Review to Committee.',
            });
        });

        it('Info Requested returns only to In Review', () => {
            const fullPlan = planWith([
                'Screening',
                'Site Visit',
                'Team Report',
                'Response to Report',
                'Executive Sign-Off',
            ]);
            expect(
                ApplicationLifecycleRules.CanTransition(
                    'Info Requested',
                    'In Review',
                    'Staff',
                    fullPlan,
                    'Initial',
                    false
                )
            ).toEqual({ Allowed: true });

            for (const other of ALL_STATUSES) {
                if (other === 'In Review') continue;
                expect(
                    ApplicationLifecycleRules.CanTransition(
                        'Info Requested',
                        other,
                        'Staff',
                        fullPlan,
                        'Initial',
                        false
                    ).Allowed
                ).toBe(false);
            }
        });

        it('the System actor still only moves Committee -> Executive Sign-Off', () => {
            expect(
                ApplicationLifecycleRules.CanTransition(
                    'Committee',
                    'Executive Sign-Off',
                    'System',
                    planWith(['Executive Sign-Off']),
                    'Initial',
                    false
                )
            ).toEqual({ Allowed: true });

            expect(
                ApplicationLifecycleRules.CanTransition(
                    'Committee',
                    'Executive Sign-Off',
                    'System',
                    planWith([]),
                    'Initial',
                    false
                )
            ).toEqual({
                Allowed: false,
                Reason: 'An application cannot move from Committee to Executive Sign-Off.',
            });

            expect(
                ApplicationLifecycleRules.CanTransition(
                    'In Review',
                    'Site Visit',
                    'System',
                    planWith(['Site Visit']),
                    'Initial',
                    false
                ).Allowed
            ).toBe(false);
        });
    });

    describe('IsLegalEdge', () => {
        it('admits Executive Sign-Off -> Decided and every live stage -> Withdrawn', () => {
            const plan = planWith(['Executive Sign-Off']);
            expect(
                ApplicationLifecycleRules.IsLegalEdge('Executive Sign-Off', 'Decided', plan, 'Initial', false)
            ).toBe(true);

            for (const status of ALL_STATUSES) {
                const expected = ApplicationLifecycleRules.IsLive(status);
                expect(
                    ApplicationLifecycleRules.IsLegalEdge(status, 'Withdrawn', plan, 'Initial', false)
                ).toBe(expected);
            }
        });

        it('refuses In Review -> Committee when Site Visit is on', () => {
            expect(
                ApplicationLifecycleRules.IsLegalEdge(
                    'In Review',
                    'Committee',
                    planWith(['Site Visit']),
                    'Initial',
                    false
                )
            ).toBe(false);
        });

        it('admits Draft -> Submitted, In Review <-> Info Requested, Decided -> Closed, and follow-up resolution', () => {
            const plan = planWith(['Site Visit', 'Team Report', 'Response to Report', 'Executive Sign-Off']);
            expect(ApplicationLifecycleRules.IsLegalEdge('Draft', 'Submitted', plan, 'Initial', false)).toBe(true);
            expect(ApplicationLifecycleRules.IsLegalEdge('In Review', 'Info Requested', plan, 'Initial', false)).toBe(true);
            expect(ApplicationLifecycleRules.IsLegalEdge('Info Requested', 'In Review', plan, 'Initial', false)).toBe(true);
            expect(ApplicationLifecycleRules.IsLegalEdge('Decided', 'Closed', plan, 'Initial', false)).toBe(true);
            expect(ApplicationLifecycleRules.IsLegalEdge('In Review', 'Decided', plan, 'Monitoring Report', false)).toBe(true);
            expect(ApplicationLifecycleRules.IsLegalEdge('In Review', 'Committee', plan, 'Monitoring Report', false)).toBe(false);
            expect(ApplicationLifecycleRules.IsLegalEdge('Closed', 'Draft', plan, 'Initial', false)).toBe(false);
        });
    });

    describe('CanWithdraw', () => {
        const staffAllowed: readonly ApplicationStatus[] = [
            'Draft',
            'Submitted',
            'Screening',
            'In Review',
            'Info Requested',
            'Site Visit',
            'Team Report',
            'Response to Report',
            'Committee',
            'Executive Sign-Off',
        ];
        const applicantAllowed: readonly ApplicationStatus[] = [
            'Draft',
            'Submitted',
            'Screening',
            'In Review',
            'Info Requested',
            'Site Visit',
            'Team Report',
            'Response to Report',
        ];

        it.each(ALL_STATUSES)('Staff withdrawing from %s', (status) => {
            const expectedAllowed = staffAllowed.includes(status);
            const result = ApplicationLifecycleRules.CanWithdraw(status, 'Staff', 'Requested by applicant');
            if (expectedAllowed) {
                expect(result).toEqual({ Allowed: true });
            } else {
                expect(result).toEqual({
                    Allowed: false,
                    Reason: 'This application can no longer be withdrawn.',
                });
            }
        });

        it.each(ALL_STATUSES)('Applicant withdrawing from %s', (status) => {
            const expectedAllowed = applicantAllowed.includes(status);
            const result = ApplicationLifecycleRules.CanWithdraw(status, 'Applicant', 'Deferring to next year');
            if (expectedAllowed) {
                expect(result).toEqual({ Allowed: true });
            } else {
                expect(result).toEqual({
                    Allowed: false,
                    Reason: 'This application can no longer be withdrawn.',
                });
            }
        });

        it('refuses a blank reason when withdrawal would otherwise be allowed', () => {
            for (const blank of ['', '   ', '\t\n', null]) {
                expect(ApplicationLifecycleRules.CanWithdraw('Draft', 'Applicant', blank)).toEqual({
                    Allowed: false,
                    Reason: 'Give the reason for withdrawing.',
                });
            }
        });

        it.each(ALL_STATUSES)('System cannot withdraw from %s', (status) => {
            expect(ApplicationLifecycleRules.CanWithdraw(status, 'System', 'Sweep').Allowed).toBe(false);
        });
    });

    describe('CanStart', () => {
        it('allows starting on an Active version when subject type matches and no live non-historical Initial/Renewal exists', () => {
            expect(
                ApplicationLifecycleRules.CanStart(
                    [
                        { Status: 'Decided', IsHistorical: false, Kind: 'Initial' },
                        { Status: 'Withdrawn', IsHistorical: false, Kind: 'Renewal' },
                        { Status: 'Draft', IsHistorical: true, Kind: 'Initial' },
                        { Status: 'In Review', IsHistorical: false, Kind: 'Monitoring Report' },
                    ],
                    'Active',
                    'Organization',
                    'Organization',
                    'Initial'
                )
            ).toEqual({ Allowed: true });
        });

        it.each<VersionStatus>(['Draft', 'Retired'])(
            'refuses starting on a %s version',
            (versionStatus) => {
                expect(
                    ApplicationLifecycleRules.CanStart([], versionStatus, 'Person', 'Organization', 'Initial')
                ).toEqual({
                    Allowed: false,
                    Reason: 'Applications can be started only on an active version.',
                });
            }
        );

        it('refuses when subject type differs from program subject type', () => {
            expect(
                ApplicationLifecycleRules.CanStart([], 'Active', 'Person', 'Organization', 'Initial')
            ).toEqual({
                Allowed: false,
                Reason: 'This program credentials Person subjects.',
            });
        });

        it('lets a Monitoring Report start beside an open Renewal and refuses a second Initial', () => {
            const openRenewal = [{ Status: 'In Review' as ApplicationStatus, IsHistorical: false, Kind: 'Renewal' as ApplicationKind }];
            expect(
                ApplicationLifecycleRules.CanStart(
                    openRenewal,
                    'Active',
                    'Organization',
                    'Organization',
                    'Monitoring Report'
                )
            ).toEqual({ Allowed: true });

            expect(
                ApplicationLifecycleRules.CanStart(
                    openRenewal,
                    'Active',
                    'Organization',
                    'Organization',
                    'Initial'
                )
            ).toEqual({
                Allowed: false,
                Reason: 'This subject already has an open application on this version.',
            });
        });
    });
});
