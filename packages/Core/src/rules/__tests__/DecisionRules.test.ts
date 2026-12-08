import { describe, it, expect } from 'vitest';
import type { ProgramType } from '../../operations/CreateProgramOperation.js';
import type { ApplicationStatus } from '../ApplicationLifecycleRules.js';
import {
    DecisionRules,
    type DecisionOutcome,
    type DecisionStatus,
} from '../DecisionRules.js';
import { NOT_FOUND_REASON } from '../RuleResult.js';

const baseLeaveDraft = {
    ApplicationStatus: 'Committee' as ApplicationStatus,
    Outcome: 'Approved',
    LetterText: 'Dear Applicant, Congratulations.',
    EffectiveDate: new Date('2026-12-01T00:00:00Z'),
    RequiresExecutiveApproval: true,
    OpenObjections: 0,
    WindowClosed: true,
    WindowClosesAt: new Date('2026-11-25T12:00:00Z'),
};

describe('DecisionRules', () => {
    describe('CanEdit', () => {
        it.each<[DecisionStatus, boolean]>([
            ['Draft', true],
            ['With Executive', false],
            ['Signed', false],
        ])('status %s -> allowed=%s', (status, allowed) => {
            expect(DecisionRules.CanEdit({ Status: status }).Allowed).toBe(allowed);
        });
    });

    describe('CanLeaveDraft', () => {
        it('refuses in order: application stage -> outcome -> letter text -> open objections -> window closed', () => {
            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    ApplicationStatus: 'In Review',
                    Outcome: null,
                    LetterText: null,
                    OpenObjections: 1,
                    WindowClosed: false,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'A decision can be issued once the application is before the committee.',
            });

            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    Outcome: null,
                    LetterText: null,
                    OpenObjections: 1,
                    WindowClosed: false,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Choose an outcome for this decision.',
            });

            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    LetterText: '   ',
                    OpenObjections: 1,
                    WindowClosed: false,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Compose or enter the decision letter.',
            });

            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    OpenObjections: 1,
                    WindowClosed: false,
                }).Allowed
            ).toBe(false);

            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    WindowClosed: false,
                    WindowClosesAt: new Date('2026-11-25T12:00:00Z'),
                })
            ).toEqual({
                Allowed: false,
                Reason: "The committee's window closes on Nov 25, 2026 (UTC).",
            });
        });

        it('allows leaving Draft at Committee or Executive Sign-Off (returned decision) and picks Next from RequiresExecutiveApproval', () => {
            expect(DecisionRules.CanLeaveDraft(baseLeaveDraft)).toEqual({
                Allowed: true,
                Next: 'With Executive',
            });
            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    ApplicationStatus: 'Executive Sign-Off',
                    RequiresExecutiveApproval: true,
                })
            ).toEqual({
                Allowed: true,
                Next: 'With Executive',
            });
            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    RequiresExecutiveApproval: false,
                })
            ).toEqual({
                Allowed: true,
                Next: 'Record',
            });
        });

        it('requires at least one condition when the chosen outcome requires conditions', () => {
            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    RequiresConditions: true,
                    ConditionCount: 0,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'This outcome needs at least one condition.',
            });

            expect(
                DecisionRules.CanLeaveDraft({
                    ...baseLeaveDraft,
                    RequiresConditions: true,
                    ConditionCount: 1,
                })
            ).toEqual({
                Allowed: true,
                Next: 'With Executive',
            });
        });
    });

    describe('CanSign', () => {
        it('requires active signatory, With Executive decision, and Executive Sign-Off application', () => {
            expect(
                DecisionRules.CanSign({
                    DecisionStatus: 'With Executive',
                    ApplicationStatus: 'Executive Sign-Off',
                    IsActiveSignatory: true,
                })
            ).toEqual({ Allowed: true });

            expect(
                DecisionRules.CanSign({
                    DecisionStatus: 'With Executive',
                    ApplicationStatus: 'Executive Sign-Off',
                    IsActiveSignatory: false,
                })
            ).toEqual({ Allowed: false, Reason: NOT_FOUND_REASON });

            expect(
                DecisionRules.CanSign({
                    DecisionStatus: 'Draft',
                    ApplicationStatus: 'Executive Sign-Off',
                    IsActiveSignatory: true,
                }).Allowed
            ).toBe(false);

            expect(
                DecisionRules.CanSign({
                    DecisionStatus: 'Signed',
                    ApplicationStatus: 'Decided',
                    IsActiveSignatory: true,
                }).Allowed
            ).toBe(false);
        });
    });

    describe('CanReturn', () => {
        it.each<[DecisionStatus, 'Staff' | 'Signatory', boolean]>([
            ['With Executive', 'Staff', true],
            ['With Executive', 'Signatory', true],
            ['Draft', 'Staff', false],
            ['Signed', 'Signatory', false],
        ])('%s by %s -> %s', (status, by, allowed) => {
            expect(DecisionRules.CanReturn({ DecisionStatus: status, By: by }).Allowed).toBe(allowed);
        });
    });

    describe('OutcomeWord', () => {
        it.each<[DecisionOutcome, ProgramType, string]>([
            ['Approved', 'Certification', 'Certified'],
            ['Approved', 'Recognition', 'Recognized'],
            ['Approved', 'Accreditation', 'Accredited'],
            ['Approved', 'License', 'Licensed'],
            ['Deferred', 'Certification', 'Deferred'],
            ['Denied', 'Accreditation', 'Denied'],
        ])('%s + %s -> %s', (outcome, programType, expected) => {
            expect(DecisionRules.OutcomeWord(outcome, programType)).toBe(expected);
        });

        it('prefers an explicit program outcome label when provided', () => {
            expect(DecisionRules.OutcomeWord('Approved', 'Accreditation', 'Accredited with conditions')).toBe('Accredited with conditions');
            expect(DecisionRules.OutcomeWord('Approved', 'Accreditation', 'Accredited on probation')).toBe('Accredited on probation');
            expect(DecisionRules.OutcomeWord('Approved', 'Accreditation', '   ')).toBe('Accredited');
        });
    });

    describe('DecisionSentence', () => {
        it('uses the program outcome label in the approved letter sentence', () => {
            const sentence = DecisionRules.DecisionSentence({
                Outcome: 'Approved',
                ProgramType: 'Accreditation',
                ProgramName: 'Hospital Standards',
                EffectiveDate: 'Dec 1, 2026',
                OutcomeLabel: 'Accredited with conditions',
            });
            expect(sentence).toBe(
                'This letter confirms that your application for Hospital Standards has been approved. You are Accredited with conditions, effective Dec 1, 2026.',
            );
            expect(sentence.toLowerCase()).toContain('accredited with conditions');
        });
    });
});
