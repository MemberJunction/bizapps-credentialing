import { describe, it, expect } from 'vitest';
import { VerificationRules, type VerificationComparison } from '../VerificationRules.js';

describe('VerificationRules', () => {
    describe('Compare', () => {
        const cases: Array<[string | null, string | null, VerificationComparison]> = [
            [null, '42', 'NothingToCompare'],
            ['42', null, 'NothingToCompare'],
            ['   ', '42', 'NothingToCompare'],
            ['42', '', 'NothingToCompare'],
            ['42', '42', 'Equal'],
            ['42', '42.0', 'Equal'],
            ['1,000', '1000.00', 'Equal'],
            ['42', '43', 'Different'],
            ['2026-01-15', '2026-01-15', 'Equal'],
            ['2026-01-15', '2026-02-15', 'Different'],
            ['Yes', 'yes', 'Equal'],
            ['Yes', 'No', 'Different'],
            ['Acme   Corp', 'acme corp', 'Equal'],
            [
                'The board meets quarterly.',
                'The governing body convenes four times per year.',
                'NeedsJudgement',
            ],
        ];

        it.each(cases)('compare(%j, %j) -> %s', (confirmed, instance, expected) => {
            expect(VerificationRules.Compare(confirmed, instance)).toBe(expected);
        });
    });
});
