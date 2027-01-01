import { describe, it, expect } from 'vitest';
import { AgreementMath } from '../AgreementMath.js';

describe('AgreementMath', () => {
    it('returns an empty list for no reactions', () => {
        expect(AgreementMath.Summarize([])).toEqual([]);
    });

    it('computes ALL and per-month agreement rates, counting Agree With Changes as agreement and counting distinct observations and reviewers', () => {
        const L1 = '11111111-1111-4111-8111-111111111111';
        const L2 = '22222222-2222-4222-8222-222222222222';

        const rows = AgreementMath.Summarize([
            // L1 in 2026-10: obs1 has Agree (rev1) + Disagree (rev2); obs2 has Agree With Changes (rev1)
            { LineageKey: L1, ReviewerUserID: 'rev-1', Reaction: 'Agree', Month: '2026-10', ObservationID: 'obs-1' },
            { LineageKey: L1, ReviewerUserID: 'rev-2', Reaction: 'Disagree', Month: '2026-10', ObservationID: 'obs-1' },
            { LineageKey: L1, ReviewerUserID: 'rev-1', Reaction: 'Agree With Changes', Month: '2026-10', ObservationID: 'obs-2' },
            // L1 in 2026-11: obs3 has Agree (rev3)
            { LineageKey: L1, ReviewerUserID: 'REV-3', Reaction: 'Agree', Month: '2026-11', ObservationID: 'obs-3' },
            // L2 in 2026-11: obs4 has Disagree (rev1)
            { LineageKey: L2, ReviewerUserID: 'rev-1', Reaction: 'Disagree', Month: '2026-11', ObservationID: 'obs-4' },
        ]);

        expect(rows).toEqual([
            {
                LineageKey: L1,
                Period: 'ALL',
                AgreeCount: 3,
                DisagreeCount: 1,
                ObservationCount: 3,
                ReviewerCount: 3,
                AgreeRate: 0.75,
            },
            {
                LineageKey: L1,
                Period: '2026-10',
                AgreeCount: 2,
                DisagreeCount: 1,
                ObservationCount: 2,
                ReviewerCount: 2,
                AgreeRate: 2 / 3,
            },
            {
                LineageKey: L1,
                Period: '2026-11',
                AgreeCount: 1,
                DisagreeCount: 0,
                ObservationCount: 1,
                ReviewerCount: 1,
                AgreeRate: 1,
            },
            {
                LineageKey: L2,
                Period: 'ALL',
                AgreeCount: 0,
                DisagreeCount: 1,
                ObservationCount: 1,
                ReviewerCount: 1,
                AgreeRate: 0,
            },
            {
                LineageKey: L2,
                Period: '2026-11',
                AgreeCount: 0,
                DisagreeCount: 1,
                ObservationCount: 1,
                ReviewerCount: 1,
                AgreeRate: 0,
            },
        ]);
    });
});
