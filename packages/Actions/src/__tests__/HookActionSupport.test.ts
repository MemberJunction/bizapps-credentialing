import { describe, expect, it } from 'vitest';
import { HookActionSupport } from '../HookActionSupport.js';

describe('HookActionSupport.ParseResult', () => {
    it.each(['Passed', 'Failed', 'Needs Review'] as const)('accepts %s', (word) => {
        expect(HookActionSupport.ParseResult(word)).toBe(word);
    });

    it('trims surrounding whitespace on valid values', () => {
        expect(HookActionSupport.ParseResult('  Passed  ')).toBe('Passed');
        expect(HookActionSupport.ParseResult(' Needs Review ')).toBe('Needs Review');
    });

    it.each([null, undefined, '', '   ', 'passed', 'HOLD', 'Pass With Flag', 'Error', 42])(
        'refuses %p with the required sentence',
        (bad) => {
            expect(() => HookActionSupport.ParseResult(bad)).toThrow(
                'Result must be Passed, Failed or Needs Review.',
            );
        },
    );
});

describe('HookActionSupport.ParseObservationType', () => {
    it.each(['Comment', 'Discrepancy', 'Finding', 'Flag', 'Recommendation'] as const)(
        'accepts %s',
        (value) => {
            expect(HookActionSupport.ParseObservationType(value)).toBe(value);
        },
    );

    it('refuses unknown observation types', () => {
        expect(() => HookActionSupport.ParseObservationType('Warning')).toThrow(
            'ObservationType must be Comment, Discrepancy, Finding, Flag or Recommendation.',
        );
    });
});

describe('HookActionSupport.ParseSeverity', () => {
    it.each(['Low', 'Medium', 'High'] as const)('accepts %s', (value) => {
        expect(HookActionSupport.ParseSeverity(value)).toBe(value);
    });

    it('refuses unknown severities', () => {
        expect(() => HookActionSupport.ParseSeverity('Critical')).toThrow(
            'Severity must be Low, Medium or High.',
        );
    });
});

describe('HookActionSupport.ParseBoolean', () => {
    it('accepts true/false booleans and case-insensitive strings', () => {
        expect(HookActionSupport.ParseBoolean(true, 'Passed')).toBe(true);
        expect(HookActionSupport.ParseBoolean(false, 'Passed')).toBe(false);
        expect(HookActionSupport.ParseBoolean(' true ', 'Passed')).toBe(true);
        expect(HookActionSupport.ParseBoolean('FALSE', 'Passed')).toBe(false);
    });

    it.each([null, undefined, '', 'yes', 1, 0])('refuses %p', (bad) => {
        expect(() => HookActionSupport.ParseBoolean(bad, 'Passed')).toThrow('Passed must be true or false.');
    });
});

describe('HookActionSupport.ParseOptionalScore', () => {
    it('accepts null, undefined, blank string, and numbers between 0 and 1', () => {
        expect(HookActionSupport.ParseOptionalScore(null)).toBeNull();
        expect(HookActionSupport.ParseOptionalScore(undefined)).toBeNull();
        expect(HookActionSupport.ParseOptionalScore('   ')).toBeNull();
        expect(HookActionSupport.ParseOptionalScore(0)).toBe(0);
        expect(HookActionSupport.ParseOptionalScore(0.85)).toBe(0.85);
        expect(HookActionSupport.ParseOptionalScore('0.75')).toBe(0.75);
        expect(HookActionSupport.ParseOptionalScore(1)).toBe(1);
    });

    it.each([-0.01, 1.01, 'abc', Number.NaN])('refuses %p', (bad) => {
        expect(() => HookActionSupport.ParseOptionalScore(bad)).toThrow('Score must be between 0 and 1.');
    });
});
