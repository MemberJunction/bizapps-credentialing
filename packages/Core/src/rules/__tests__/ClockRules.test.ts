import { describe, it, expect } from 'vitest';
import type { ApplicationStatus } from '../ApplicationLifecycleRules.js';
import { ClockRules } from '../ClockRules.js';

const DAY_MS = 86_400_000;

describe('ClockRules', () => {
    describe('RunningMilliseconds', () => {
        it('returns full elapsed time when there are no pauses', () => {
            const submitted = new Date('2026-11-01T12:00:00Z');
            const until = new Date('2026-11-11T12:00:00Z');
            expect(ClockRules.RunningMilliseconds(submitted, until, [])).toBe(10 * DAY_MS);
        });

        it('excludes both pauses when an information request pauses the clock twice (Review Focus 7)', () => {
            const submitted = new Date('2026-11-01T00:00:00Z');
            const until = new Date('2026-11-15T00:00:00Z');
            const pauses = [
                {
                    PausedAt: new Date('2026-11-03T00:00:00Z'),
                    ResumedAt: new Date('2026-11-06T00:00:00Z'),
                },
                {
                    PausedAt: new Date('2026-11-10T00:00:00Z'),
                    ResumedAt: new Date('2026-11-12T00:00:00Z'),
                },
            ];
            expect(ClockRules.RunningMilliseconds(submitted, until, pauses)).toBe(9 * DAY_MS);
        });

        it('counts an open pause up to until', () => {
            const submitted = new Date('2026-11-01T00:00:00Z');
            const until = new Date('2026-11-10T00:00:00Z');
            const pauses = [
                {
                    PausedAt: new Date('2026-11-04T00:00:00Z'),
                    ResumedAt: null,
                },
            ];
            expect(ClockRules.RunningMilliseconds(submitted, until, pauses)).toBe(3 * DAY_MS);
        });

        it('returns zero if until is before or equal to submittedAt', () => {
            const submitted = new Date('2026-11-10T00:00:00Z');
            expect(
                ClockRules.RunningMilliseconds(submitted, new Date('2026-11-05T00:00:00Z'), [])
            ).toBe(0);
        });
    });

    describe('CanPause', () => {
        it('requires In Review status, no open pause, and a non-blank reason', () => {
            expect(ClockRules.CanPause('In Review', false, 'Provide board minutes.')).toEqual({
                Allowed: true,
            });
            expect(ClockRules.CanPause('In Review', false, '  ')).toEqual({
                Allowed: false,
                Reason: 'Say what information is needed.',
            });
            expect(ClockRules.CanPause('In Review', false, null)).toEqual({
                Allowed: false,
                Reason: 'Say what information is needed.',
            });
            expect(ClockRules.CanPause('In Review', true, 'Need more info.')).toEqual({
                Allowed: false,
                Reason: 'An information request is already open for this application.',
            });
        });

        it.each<ApplicationStatus>([
            'Draft',
            'Submitted',
            'Screening',
            'Info Requested',
            'Committee',
            'Executive Sign-Off',
            'Decided',
            'Closed',
            'Withdrawn',
        ])('refuses status %s', (status) => {
            expect(ClockRules.CanPause(status, false, 'Need info').Allowed).toBe(false);
        });
    });

    describe('CanResume', () => {
        it('requires Info Requested status and an open pause', () => {
            expect(ClockRules.CanResume('Info Requested', true)).toEqual({ Allowed: true });
            expect(ClockRules.CanResume('Info Requested', false).Allowed).toBe(false);
            expect(ClockRules.CanResume('In Review', true).Allowed).toBe(false);
        });
    });
});
