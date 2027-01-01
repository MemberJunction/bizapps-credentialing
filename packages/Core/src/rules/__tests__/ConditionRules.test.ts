import { describe, expect, it } from 'vitest';
import { ConditionRules } from '../ConditionRules.js';

describe('ConditionRules', () => {
    describe('IsOverdue', () => {
        it('returns true only when Status is Open and DueOn is strictly before today', () => {
            expect(ConditionRules.IsOverdue({ Status: 'Open', DueOn: '2026-11-19' }, '2026-11-20')).toBe(true);
            expect(ConditionRules.IsOverdue({ Status: 'Open', DueOn: '2026-11-20' }, '2026-11-20')).toBe(false);
            expect(ConditionRules.IsOverdue({ Status: 'Open', DueOn: '2026-11-21' }, '2026-11-20')).toBe(false);
        });

        it('treats Submitted, Met, Not Met and Waived conditions as not overdue even past DueOn', () => {
            for (const status of ['Submitted', 'Met', 'Not Met', 'Waived']) {
                expect(ConditionRules.IsOverdue({ Status: status, DueOn: '2026-11-01' }, '2026-11-20')).toBe(false);
            }
        });

        it('handles ISO timestamp strings and rejects blank/invalid dates', () => {
            expect(ConditionRules.IsOverdue({ Status: 'Open', DueOn: '2026-11-19T00:00:00.000Z' }, '2026-11-20')).toBe(true);
            expect(ConditionRules.IsOverdue({ Status: 'Open', DueOn: '' }, '2026-11-20')).toBe(false);
            expect(ConditionRules.IsOverdue({ Status: 'Open', DueOn: 'not-a-date' }, '2026-11-20')).toBe(false);
        });
    });

    describe('CanWaive', () => {
        it('waiving needs a reason', () => {
            expect(ConditionRules.CanWaive('Open', '')).toEqual({
                Allowed: false,
                Reason: 'Give a reason for waiving this condition.',
            });
            expect(ConditionRules.CanWaive('Open', '   ')).toEqual({
                Allowed: false,
                Reason: 'Give a reason for waiving this condition.',
            });
            expect(ConditionRules.CanWaive('Open', null)).toEqual({
                Allowed: false,
                Reason: 'Give a reason for waiving this condition.',
            });
        });

        it('allows waiving Open or Submitted conditions when a reason is provided', () => {
            expect(ConditionRules.CanWaive('Open', 'Superseded by updated state license.')).toEqual({ Allowed: true });
            expect(ConditionRules.CanWaive('Submitted', 'Resolved administratively.')).toEqual({ Allowed: true });
        });

        it('refuses waiving already waived or resolved conditions', () => {
            expect(ConditionRules.CanWaive('Waived', 'Again')).toEqual({
                Allowed: false,
                Reason: 'This condition is already waived.',
            });
            expect(ConditionRules.CanWaive('Met', 'Reason')).toEqual({
                Allowed: false,
                Reason: 'A resolved condition cannot be waived.',
            });
            expect(ConditionRules.CanWaive('Not Met', 'Reason')).toEqual({
                Allowed: false,
                Reason: 'A resolved condition cannot be waived.',
            });
        });
    });

    describe('IsValidDueDate', () => {
        it('accepts valid YYYY-MM-DD calendar dates and refuses invalid dates', () => {
            expect(ConditionRules.IsValidDueDate('2027-01-15')).toBe(true);
            expect(ConditionRules.IsValidDueDate('2027-02-29')).toBe(false);
            expect(ConditionRules.IsValidDueDate('2027-13-01')).toBe(false);
            expect(ConditionRules.IsValidDueDate('01/15/2027')).toBe(false);
            expect(ConditionRules.IsValidDueDate('')).toBe(false);
        });
    });
});
