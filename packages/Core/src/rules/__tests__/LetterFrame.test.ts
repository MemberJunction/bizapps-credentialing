import { describe, it, expect } from 'vitest';
import type { ProgramType } from '../../operations/CreateProgramOperation.js';
import { CredentialRules } from '../CredentialRules.js';
import { DecisionRules, type DecisionOutcome } from '../DecisionRules.js';
import { LetterFrame } from '../LetterFrame.js';

const PROGRAM_TYPES: readonly ProgramType[] = ['Certification', 'Recognition', 'Accreditation', 'License'];
const OUTCOMES: readonly DecisionOutcome[] = ['Approved', 'Deferred', 'Denied'];

describe('LetterFrame', () => {
    it('composes the default decision letter with unescaped characters and ordered recommendations', () => {
        const text = LetterFrame.Compose({
            OrganizationName: 'Board of Standards & Practice',
            SubjectName: 'Northwind Health & Safety',
            ProgramName: 'Facility Accreditation',
            OutcomeWord: 'Accredited',
            DecisionSentence: DecisionRules.DecisionSentence({ Outcome: 'Approved', ProgramType: 'Accreditation', ProgramName: 'Facility Accreditation', EffectiveDate: 'Dec 1, 2026' }),
            EffectiveDate: new Date('2026-12-01T00:00:00Z'),
            Conditions: 'Submit updated roster within 60 days.',
            Recommendations: ['Expand audit sampling.', 'Document annual training.'],
            SignerName: 'Jordan Vance',
            SignerTitle: 'Executive Director',
        });

        expect(text).toContain('Board of Standards & Practice');
        expect(text).toContain('Northwind Health & Safety');
        expect(text).toContain('Facility Accreditation');
        expect(text).toContain('has been approved. You are Accredited, effective Dec 1, 2026.');
        expect(text).toContain('Dec 1, 2026');
        expect(text).toContain('Submit updated roster within 60 days.');
        expect(text).toContain('1. Expand audit sampling.');
        expect(text).toContain('2. Document annual training.');
        expect(text).toContain('Jordan Vance');
        expect(text).toContain('Executive Director');
        expect(text).not.toContain('&amp;');
    });

    it('supports a custom template and omits blank optional sections cleanly', () => {
        const custom = LetterFrame.Compose({
            OrganizationName: 'Acme Council',
            SubjectName: 'Beta Clinic',
            ProgramName: 'Clinic Recognition',
            OutcomeWord: 'Recognized',
            EffectiveDate: '2026-12-15',
            Conditions: null,
            Recommendations: [],
            Template: '{{OrganizationName}} grants {{OutcomeWord}} status to {{SubjectName}} ({{EffectiveDate}}).',
        });

        expect(custom).toBe('Acme Council grants Recognized status to Beta Clinic (2026-12-15).');
    });

    it('exposes DefaultCertificateTemplate with expected placeholders', () => {
        expect(LetterFrame.DefaultCertificateTemplate).toContain('{{SubjectName}}');
        expect(LetterFrame.DefaultCertificateTemplate).toContain('{{CredentialNumber}}');
        expect(LetterFrame.DefaultCertificateTemplate).toContain('{{IssuedOn}}');
        expect(LetterFrame.DefaultCertificateTemplate).toContain('{{ExpiresOn}}');
        expect(LetterFrame.DefaultCertificateTemplate).toContain('{{CoveredSites}}');
        expect(LetterFrame.AllowedCertificatePlaceholders).toContain('CoveredSites');
    });

    it('titles a certificate with the noun of each program type, never the outcome word', () => {
        expect(PROGRAM_TYPES.map((t) => [t, CredentialRules.CertificateTitle(t)])).toEqual([
            ['Certification', 'Certificate of Certification'],
            ['Recognition', 'Certificate of Recognition'],
            ['Accreditation', 'Certificate of Accreditation'],
            ['License', 'License'],
        ]);
        expect(LetterFrame.DefaultCertificateTemplate).toContain('{{CertificateTitle}}');
        expect(LetterFrame.DefaultCertificateTemplate).not.toContain('{{OutcomeWord}}');
        expect(LetterFrame.AllowedCertificatePlaceholders).toContain('CertificateTitle');
    });

    it('states every outcome for every program type with the word in an adjective position', () => {
        const sentences = OUTCOMES.flatMap((o) =>
            PROGRAM_TYPES.map((t) => [o, t, DecisionRules.DecisionSentence({ Outcome: o, ProgramType: t, ProgramName: 'Practice Standards', EffectiveDate: 'Dec 1, 2026' })]),
        );
        expect(sentences).toEqual([
            ['Approved', 'Certification', 'This letter confirms that your application for Practice Standards has been approved. You are Certified, effective Dec 1, 2026.'],
            ['Approved', 'Recognition', 'This letter confirms that your application for Practice Standards has been approved. You are Recognized, effective Dec 1, 2026.'],
            ['Approved', 'Accreditation', 'This letter confirms that your application for Practice Standards has been approved. You are Accredited, effective Dec 1, 2026.'],
            ['Approved', 'License', 'This letter confirms that your application for Practice Standards has been approved. You are Licensed, effective Dec 1, 2026.'],
            ...PROGRAM_TYPES.map((t) => ['Deferred', t, 'This letter confirms that the decision on your application for Practice Standards has been deferred.']),
            ...PROGRAM_TYPES.map((t) => ['Denied', t, 'This letter confirms that your application for Practice Standards has been denied.']),
        ]);
        expect(DecisionRules.DecisionSentence({ Outcome: 'Approved', ProgramType: 'License', ProgramName: 'P', EffectiveDate: null })).toBe(
            'This letter confirms that your application for P has been approved. You are Licensed.',
        );
    });

    it('puts no outcome word in a noun position in the default letter', () => {
        expect(LetterFrame.DefaultTemplate).toContain('{{DecisionSentence}}');
        expect(LetterFrame.DefaultTemplate).not.toContain('{{OutcomeWord}}');
        expect(LetterFrame.AllowedLetterPlaceholders).toContain('DecisionSentence');
        for (const o of OUTCOMES) {
            for (const t of PROGRAM_TYPES) {
                const text = LetterFrame.Compose({
                    OrganizationName: 'Org',
                    SubjectName: 'Subject',
                    ProgramName: 'Program',
                    OutcomeWord: DecisionRules.OutcomeWord(o, t),
                    DecisionSentence: DecisionRules.DecisionSentence({ Outcome: o, ProgramType: t, ProgramName: 'Program', EffectiveDate: 'Dec 1, 2026' }),
                    EffectiveDate: '2026-12-01',
                    Conditions: null,
                    Recommendations: [],
                });
                expect(text).not.toMatch(/(decision|certificate) of (Certified|Recognized|Accredited|Licensed|Deferred|Denied)/i);
            }
        }
    });

    it('lists structured conditions with due dates in the letter', () => {
        const text = LetterFrame.Compose({
            OrganizationName: 'Board of Standards & Practice',
            SubjectName: 'Northwind Health',
            ProgramName: 'Facility Accreditation',
            OutcomeWord: 'Accredited with conditions',
            DecisionSentence: DecisionRules.DecisionSentence({
                Outcome: 'Approved',
                ProgramType: 'Accreditation',
                ProgramName: 'Facility Accreditation',
                EffectiveDate: 'Dec 1, 2026',
                OutcomeLabel: 'Accredited with conditions',
            }),
            EffectiveDate: new Date('2026-12-01T00:00:00Z'),
            Conditions: null,
            ConditionItems: [
                { Body: 'Submit updated staffing plan.', DueOn: '2027-01-15' },
                { Body: 'Complete fire marshal inspection.', DueOn: new Date('2027-03-01T00:00:00Z') },
            ],
            Recommendations: [],
        });

        expect(text).toContain('Conditions:');
        expect(text).toContain('1. Submit updated staffing plan. (Due Jan 15, 2027)');
        expect(text).toContain('2. Complete fire marshal inspection. (Due Mar 1, 2027)');
    });
});
