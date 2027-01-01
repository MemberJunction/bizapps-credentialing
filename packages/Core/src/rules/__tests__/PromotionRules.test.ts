import { describe, it, expect } from 'vitest';
import { PromotionRules, type PromotionInput } from '../PromotionRules.js';
import type { EvaluationMode } from '../StandardAuthoringRules.js';

const thresholds = {
    MinimumAgreeRate: 0.9,
    MinimumObservations: 20,
    MinimumReviewers: 3,
    MinimumReplayFloor: 0.85,
};

const fullStats = {
    AgreeRate: 0.95,
    ObservationCount: 25,
    ReviewerCount: 4,
    ReplayFloor: 0.9,
};

const baseAutomatedInput: PromotionInput = {
    From: 'AI Assisted',
    To: 'AI Automated',
    IsInterpretive: false,
    VersionStatus: 'Active',
    PromotionEnabled: true,
    Thresholds: thresholds,
    Statistics: fullStats,
};

describe('PromotionRules', () => {
    describe('CanRaise', () => {
        it('refuses interpretive standards with the exact sentence (Review Focus 6)', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    From: 'Human Only',
                    To: 'AI Assisted',
                    IsInterpretive: true,
                    VersionStatus: 'Draft',
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Interpretive standards are always reviewed by people.',
            });
        });

        it('refuses non-Active versions before checking promotion specifics', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    From: 'Human Only',
                    To: 'AI Assisted',
                    VersionStatus: 'Draft',
                }).Allowed
            ).toBe(false);

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    From: 'Human Only',
                    To: 'AI Assisted',
                    VersionStatus: 'Retired',
                }).Allowed
            ).toBe(false);
        });

        it('allows Human Only -> AI Assisted on an Active non-interpretive standard without statistics or PromotionEnabled', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    From: 'Human Only',
                    To: 'AI Assisted',
                    PromotionEnabled: false,
                    Statistics: null,
                })
            ).toEqual({ Allowed: true });
        });

        it('refuses skipping from Human Only directly to AI Automated', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    From: 'Human Only',
                    To: 'AI Automated',
                }).Allowed
            ).toBe(false);
        });

        it('refuses AI Assisted -> AI Automated when PromotionEnabled is false', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    PromotionEnabled: false,
                }).Allowed
            ).toBe(false);
        });

        it('refuses when any statistic is missing, naming the first missing statistic (Review Focus 6)', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: null,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'No agree rate has been measured for this standard yet.',
            });

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, ObservationCount: null, ReplayFloor: null },
                })
            ).toEqual({
                Allowed: false,
                Reason: 'No observation count has been measured for this standard yet.',
            });

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, ReviewerCount: null, ReplayFloor: null },
                })
            ).toEqual({
                Allowed: false,
                Reason: 'No reviewer count has been measured for this standard yet.',
            });

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, ReplayFloor: null },
                })
            ).toEqual({
                Allowed: false,
                Reason: 'No replay floor has been measured for this standard yet.',
            });
        });

        it('refuses when a statistic is below threshold, naming the first shortfall', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, AgreeRate: 0.89, ObservationCount: 5 },
                }).Allowed
            ).toBe(false);

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, ObservationCount: 19, ReviewerCount: 1 },
                }).Allowed
            ).toBe(false);

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, ReviewerCount: 2, ReplayFloor: 0.5 },
                }).Allowed
            ).toBe(false);

            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: { ...fullStats, ReplayFloor: 0.84 },
                }).Allowed
            ).toBe(false);
        });

        it('allows AI Assisted -> AI Automated when all statistics are exactly at thresholds (Review Focus 6)', () => {
            expect(
                PromotionRules.CanRaise({
                    ...baseAutomatedInput,
                    Statistics: {
                        AgreeRate: thresholds.MinimumAgreeRate,
                        ObservationCount: thresholds.MinimumObservations,
                        ReviewerCount: thresholds.MinimumReviewers,
                        ReplayFloor: thresholds.MinimumReplayFloor,
                    },
                })
            ).toEqual({ Allowed: true });
        });
    });

    describe('CanLower', () => {
        it.each<[EvaluationMode, EvaluationMode, boolean]>([
            ['AI Automated', 'AI Assisted', true],
            ['AI Automated', 'Human Only', true],
            ['AI Assisted', 'Human Only', true],
            ['Human Only', 'Human Only', false],
            ['Human Only', 'AI Assisted', false],
            ['AI Assisted', 'AI Automated', false],
        ])('%s -> %s -> %s (Review Focus 6)', (from, to, expected) => {
            expect(PromotionRules.CanLower(from, to).Allowed).toBe(expected);
        });
    });
});
