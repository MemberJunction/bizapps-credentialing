import { describe, it, expect } from 'vitest';
import { ProgramRules } from '../ProgramRules.js';

describe('ProgramRules', () => {
    it('declares AccreditingOrganizationID as immutable', () => {
        expect(ProgramRules.ImmutableFields).toContain('AccreditingOrganizationID');
    });

    it('allows a new record to set AccreditingOrganizationID', () => {
        expect(ProgramRules.CanChangeFields(true, ['AccreditingOrganizationID', 'Name'])).toEqual({
            Allowed: true,
        });
    });

    it('refuses updating AccreditingOrganizationID on an existing program', () => {
        expect(ProgramRules.CanChangeFields(false, ['AccreditingOrganizationID'])).toEqual({
            Allowed: false,
            Reason: 'A program cannot be moved to another organization.',
        });
    });

    it('allows updating Name on an existing program', () => {
        expect(ProgramRules.CanChangeFields(false, ['Name'])).toEqual({
            Allowed: true,
        });
    });

    describe('CheckRequiredText', () => {
        const filled = { Name: 'Field Technician', CredentialPrefix: 'SFT', SubjectNoun: 'technician' };

        it('allows a program whose name, prefix and subject noun hold text', () => {
            expect(ProgramRules.CheckRequiredText(filled)).toEqual({ Allowed: true });
        });

        it('refuses a blank name, prefix or subject noun — empty, whitespace or missing — with its sentence', () => {
            for (const blank of ['', '   ', null, undefined]) {
                expect(ProgramRules.CheckRequiredText({ ...filled, Name: blank })).toEqual({ Allowed: false, Reason: "Enter the program's name." });
                expect(ProgramRules.CheckRequiredText({ ...filled, CredentialPrefix: blank })).toEqual({ Allowed: false, Reason: 'Enter the credential prefix.' });
                expect(ProgramRules.CheckRequiredText({ ...filled, SubjectNoun: blank })).toEqual({ Allowed: false, Reason: 'Enter the subject noun.' });
            }
        });

        it('reports the name first', () => {
            expect(ProgramRules.CheckRequiredText({ Name: ' ', CredentialPrefix: '', SubjectNoun: '' })).toEqual({ Allowed: false, Reason: "Enter the program's name." });
        });

        it('lists the fields the check reads', () => {
            expect(ProgramRules.RequiredTextFields).toEqual(['Name', 'CredentialPrefix', 'SubjectNoun']);
        });
    });

    describe('DefaultOutcomes', () => {
        it('returns the five accreditation outcomes with standings and condition requirements', () => {
            expect(ProgramRules.DefaultOutcomes('Accreditation')).toEqual([
                { Code: 'accredited', Label: 'Accredited', Disposition: 'Approved', Standing: 'Full', RequiresConditions: false },
                { Code: 'accredited-with-conditions', Label: 'Accredited with conditions', Disposition: 'Approved', Standing: 'Conditional', RequiresConditions: true },
                { Code: 'probation', Label: 'Accredited on probation', Disposition: 'Approved', Standing: 'Probation', RequiresConditions: true },
                { Code: 'deferred', Label: 'Deferred', Disposition: 'Deferred', Standing: null, RequiresConditions: false },
                { Code: 'denied', Label: 'Denied', Disposition: 'Denied', Standing: null, RequiresConditions: false },
            ]);
        });

        it.each([
            ['Certification', 'Certified'],
            ['Recognition', 'Recognized'],
            ['License', 'Licensed'],
        ] as const)('returns three outcomes for %s worded by OutcomeWord', (programType, approvedLabel) => {
            expect(ProgramRules.DefaultOutcomes(programType)).toEqual([
                { Code: 'approved', Label: approvedLabel, Disposition: 'Approved', Standing: null, RequiresConditions: false },
                { Code: 'deferred', Label: 'Deferred', Disposition: 'Deferred', Standing: null, RequiresConditions: false },
                { Code: 'denied', Label: 'Denied', Disposition: 'Denied', Standing: null, RequiresConditions: false },
            ]);
        });

        it('validates outcome definitions before saving', () => {
            expect(ProgramRules.ValidateOutcomes([])).toEqual({ Allowed: false, Reason: 'Keep at least one active outcome for this program.' });
            expect(
                ProgramRules.ValidateOutcomes([
                    { Code: 'accredited', Label: 'Accredited', Disposition: 'Approved', Standing: 'Full', RequiresConditions: false, IsActive: false },
                ]),
            ).toEqual({ Allowed: false, Reason: 'Keep at least one active outcome for this program.' });
            expect(
                ProgramRules.ValidateOutcomes([
                    { Code: 'deferred', Label: 'Deferred', Disposition: 'Deferred', Standing: 'Full', RequiresConditions: false, IsActive: true },
                ]),
            ).toEqual({ Allowed: false, Reason: 'Only an Approved outcome can set a credential standing.' });
            expect(
                ProgramRules.ValidateOutcomes([
                    { Code: 'dup', Label: 'One', Disposition: 'Approved', Standing: 'Full', RequiresConditions: false, IsActive: true },
                    { Code: 'DUP', Label: 'Two', Disposition: 'Deferred', Standing: null, RequiresConditions: false, IsActive: true },
                ]),
            ).toEqual({ Allowed: false, Reason: 'Outcome code DUP is already used in this program.' });
        });
    });
});
