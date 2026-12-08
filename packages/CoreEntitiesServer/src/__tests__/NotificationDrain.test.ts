import { describe, expect, it } from 'vitest';
import { Notifications } from '../notify/Notifications.js';

const NOW = new Date('2026-11-24T12:00:00Z');
const minutesAgo = (m: number): Date => new Date(NOW.getTime() - m * 60_000);

describe('Notifications.PlanPage (the drain and its safety net)', () => {
    const switchedAt = minutesAgo(60);

    it('delivers a pre-switch row and a post-switch row no live message names; skips the rest of the pass for one a message still works', () => {
        const plan = Notifications.PlanPage(
            [
                { ID: 'PRE', WrittenAt: minutesAgo(90) },
                { ID: 'DEAD-LETTERED', WrittenAt: minutesAgo(30) },
                { ID: 'QUEUED', WrittenAt: minutesAgo(20) },
            ],
            switchedAt,
            new Set(['queued']),
        );
        expect(plan).toEqual({ Deliver: ['PRE', 'DEAD-LETTERED'], Skip: ['QUEUED'] });
    });

    it('delivers every row before the switch marker exists', () => {
        expect(Notifications.PlanPage([{ ID: 'A', WrittenAt: minutesAgo(1) }], null, new Set(['a']))).toEqual({ Deliver: ['A'], Skip: [] });
    });
});
