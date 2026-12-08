import { describe, it, expect } from 'vitest';
import { CycleRules, type CycleStatus } from '../CycleRules.js';

describe('CycleRules', () => {
    describe('Window', () => {
        it('opens leadDays before expiry and closes on expiry in UTC', () => {
            const issued = new Date('2026-01-01T00:00:00Z');
            const expires = new Date('2027-01-01T00:00:00Z');
            const window = CycleRules.Window(expires, 90, issued);
            expect(window.OpensOn.toISOString()).toBe('2026-10-03T00:00:00.000Z');
            expect(window.ClosesOn.toISOString()).toBe('2027-01-01T00:00:00.000Z');
        });

        it('opens the window the day after issue when renewal lead time is longer than the term (Review Focus 7)', () => {
            const issued = new Date('2026-11-01T18:30:00Z');
            const expires = new Date('2026-12-01T00:00:00Z');
            const window = CycleRules.Window(expires, 180, issued);
            expect(window.OpensOn.toISOString()).toBe('2026-11-02T00:00:00.000Z');
            expect(window.ClosesOn.toISOString()).toBe('2026-12-01T00:00:00.000Z');
        });
    });

    describe('Due', () => {
        const opensOn = new Date('2026-10-03T00:00:00Z');

        it.each<[CycleStatus, string, boolean]>([
            ['Pending', '2026-10-02T23:59:59Z', false],
            ['Pending', '2026-10-03T00:00:00Z', true],
            ['Pending', '2026-10-05T12:00:00Z', true],
            ['Open', '2026-10-05T12:00:00Z', false],
            ['Closed', '2026-10-05T12:00:00Z', false],
        ])('status=%s today=%s -> %s', (status, todayIso, expected) => {
            expect(
                CycleRules.Due({ Status: status, WindowOpensOn: opensOn }, new Date(todayIso))
            ).toBe(expected);
        });
    });

    describe('ReminderDue', () => {
        const expiresOn = new Date('2026-12-31T00:00:00Z');
        const leads = [90, 30];

        it.each<[string, number | null, number | null]>([
            ['2026-10-01T00:00:00Z', null, null], // 91 days before expiry
            ['2026-10-02T00:00:00Z', null, 90], // 90 days before expiry
            ['2026-10-02T12:00:00Z', 90, null], // 90 already sent
            ['2026-12-01T00:00:00Z', null, 90], // both 90 and 30 due; largest unsent is 90
            ['2026-12-01T00:00:00Z', 90, 30], // 30 days before expiry
            ['2026-12-15T00:00:00Z', 30, null], // all leads sent
        ])('today=%s lastSent=%s -> %s', (todayIso, lastSent, expected) => {
            expect(CycleRules.ReminderDue(expiresOn, new Date(todayIso), leads, lastSent)).toBe(
                expected
            );
        });

        it('does not treat a credential expiring today as expired or stop reminder eligibility until tomorrow (Review Focus 7)', () => {
            const onExpiryDay = new Date('2026-12-31T23:00:00Z');
            expect(CycleRules.ReminderDue(expiresOn, onExpiryDay, leads, 90)).toBe(30);

            const dayAfterExpiry = new Date('2027-01-01T00:00:00Z');
            expect(CycleRules.ReminderDue(expiresOn, dayAfterExpiry, leads, 90)).toBeNull();
        });
    });

    describe('ParseLeadDays', () => {
        it('parses valid comma-separated positive integers sorted descending and deduplicated', () => {
            expect(CycleRules.ParseLeadDays('90,30')).toEqual({ Allowed: true, Days: [90, 30] });
            expect(CycleRules.ParseLeadDays(' 30,90,30 ')).toEqual({
                Allowed: true,
                Days: [90, 30],
            });
            expect(CycleRules.ParseLeadDays('180')).toEqual({ Allowed: true, Days: [180] });
        });

        it('refuses blank, malformed, zero, or empty-segment inputs', () => {
            expect(CycleRules.ParseLeadDays('').Allowed).toBe(false);
            expect(CycleRules.ParseLeadDays('90, 30').Allowed).toBe(false);
            expect(CycleRules.ParseLeadDays('90,').Allowed).toBe(false);
            expect(CycleRules.ParseLeadDays('0,30').Allowed).toBe(false);
            expect(CycleRules.ParseLeadDays('abc').Allowed).toBe(false);
        });
    });
});
