import { describe, expect, it } from 'vitest';
import { CommitteeScheduleWaitMs } from '../committee-schedule.js';

const at = (time: string): number => Date.parse(`2026-01-10T${time}Z`);

describe('CommitteeScheduleWaitMs', () => {
    it('does not wait when no run is near', () => {
        expect(CommitteeScheduleWaitMs(at('09:02:00'))).toBe(0);
        expect(CommitteeScheduleWaitMs(at('09:04:29'))).toBe(0);
        expect(CommitteeScheduleWaitMs(at('09:00:10'))).toBe(0);
    });

    it('waits past a run that is about to start or has just started', () => {
        expect(CommitteeScheduleWaitMs(at('09:04:30'))).toBe(40_000);
        expect(CommitteeScheduleWaitMs(at('09:04:59'))).toBe(11_000);
        expect(CommitteeScheduleWaitMs(at('09:05:00'))).toBe(10_000);
        expect(CommitteeScheduleWaitMs(at('09:05:04'))).toBe(6_000);
    });
});
