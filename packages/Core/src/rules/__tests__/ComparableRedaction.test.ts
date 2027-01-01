import { describe, expect, it } from 'vitest';
import { ComparableRedaction } from '../ComparableRedaction.js';

describe('ComparableRedaction', () => {
    it('replaces subject display name, party names, and all email addresses with [applicant]', () => {
        const result = ComparableRedaction.Redact(
            'Northwind Services maintains its safety plan. Contact Jane Doe at jane.doe@northwind.example or compliance@northwind.example; signed Northwind Legal LLC.',
            {
                SubjectDisplayName: 'Northwind Services',
                PartyNames: ['Northwind Legal LLC', 'Jane Doe', 'Jane', 'Doe'],
                AdditionalEmails: ['admin@other.test'],
            },
        );

        expect(result).toBe(
            '[applicant] maintains its safety plan. Contact [applicant] at [applicant] or [applicant]; signed [applicant].',
        );
    });

    it('matches case-insensitively and replaces longest names before shorter substrings', () => {
        const result = ComparableRedaction.Redact(
            'NORTHWIND SERVICES CORP and northwind services filed with northwind.contact@example.test.',
            {
                SubjectDisplayName: 'Northwind Services',
                PartyNames: ['Northwind Services Corp'],
            },
        );

        expect(result).toBe('[applicant] and [applicant] filed with [applicant].');
    });

    it('does not redact short 1-2 character fragments that could corrupt normal words', () => {
        const result = ComparableRedaction.Redact('A policy is in place for Example Org.', {
            SubjectDisplayName: 'Example Org',
            PartyNames: ['A', 'in', 'Example Org'],
        });

        expect(result).toBe('A policy is in place for [applicant].');
    });

    it('escapes regex metacharacters in subject and party names', () => {
        const result = ComparableRedaction.Redact('Alpha (West) + Co. [HQ] confirms compliance.', {
            SubjectDisplayName: 'Alpha (West) + Co. [HQ]',
            PartyNames: [],
        });

        expect(result).toBe('[applicant] confirms compliance.');
    });
});
