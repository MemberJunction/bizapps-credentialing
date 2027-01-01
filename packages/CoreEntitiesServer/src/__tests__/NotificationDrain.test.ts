import { describe, expect, it } from 'vitest';
import { Notifications } from '../notify/Notifications.js';

describe('Notifications.PlanPage (the safety net)', () => {
    it('delivers a row no live message names; skips the rest of the pass for one a message still works', () => {
        const plan = Notifications.PlanPage(['DEAD-LETTERED', 'QUEUED'], new Set(['queued']));
        expect(plan).toEqual({ Deliver: ['DEAD-LETTERED'], Skip: ['QUEUED'] });
    });

    it('delivers every row of the page when no message is live', () => {
        expect(Notifications.PlanPage(['A', 'B'], new Set<string>())).toEqual({ Deliver: ['A', 'B'], Skip: [] });
    });
});
