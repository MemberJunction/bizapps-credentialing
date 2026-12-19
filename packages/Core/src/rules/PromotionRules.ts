import type { RuleResult } from './RuleResult.js';
import type { EvaluationMode } from './StandardAuthoringRules.js';
import type { VersionStatus } from './VersionLifecycleRules.js';

/** Program-version promotion thresholds against which AI Automated readiness is checked. */
export interface PromotionThresholds {
    MinimumAgreeRate: number;
    MinimumObservations: number;
    MinimumReviewers: number;
    MinimumReplayFloor: number;
}

/** Observed all-time statistics for a standard's lineage. */
export interface PromotionStatistics {
    AgreeRate: number | null;
    ObservationCount: number | null;
    ReviewerCount: number | null;
    ReplayFloor: number | null;
}

/** Inputs required to evaluate whether a standard's evaluation mode may be raised. */
export interface PromotionInput {
    From: EvaluationMode;
    To: EvaluationMode;
    IsInterpretive: boolean;
    VersionStatus: VersionStatus;
    PromotionEnabled: boolean;
    Thresholds: PromotionThresholds;
    Statistics: PromotionStatistics | null;
}

const MODE_RANK: Readonly<Record<EvaluationMode, number>> = {
    'Human Only': 0,
    'AI Assisted': 1,
    'AI Automated': 2,
};

/**
 * Pure domain rules governing evidence-gated promotion and unrestricted demotion of standard evaluation modes.
 */
export class PromotionRules {
    /**
     * Validates whether a standard may be promoted to a higher evaluation mode, refusing on the first unmet gate.
     */
    public static CanRaise(input: PromotionInput): RuleResult {
        if (MODE_RANK[input.To] <= MODE_RANK[input.From]) {
            return {
                Allowed: false,
                Reason: 'Choose a higher evaluation mode to promote this standard.',
            };
        }
        if (input.IsInterpretive) {
            return {
                Allowed: false,
                Reason: 'Interpretive standards are always reviewed by people.',
            };
        }
        if (input.VersionStatus !== 'Active') {
            return {
                Allowed: false,
                Reason: 'Standards can be promoted only on an Active version.',
            };
        }
        if (input.From === 'Human Only' && input.To === 'AI Assisted') {
            return { Allowed: true };
        }
        return PromotionRules.checkAutomatedGates(input);
    }

    /**
     * Validates whether a standard's evaluation mode may be lowered. Demotion is always permitted.
     */
    public static CanLower(from: EvaluationMode, to: EvaluationMode): RuleResult {
        if (MODE_RANK[to] >= MODE_RANK[from]) {
            return {
                Allowed: false,
                Reason: 'Choose a lower evaluation mode to demote this standard.',
            };
        }
        return { Allowed: true };
    }

    private static checkAutomatedGates(input: PromotionInput): RuleResult {
        if (input.From !== 'AI Assisted') {
            return {
                Allowed: false,
                Reason: 'Promote this standard to AI Assisted before promoting it to AI Automated.',
            };
        }
        if (!input.PromotionEnabled) {
            return {
                Allowed: false,
                Reason: 'Promotion to AI Automated is not enabled on this version.',
            };
        }

        const stats = input.Statistics;
        const thresholds = input.Thresholds;

        const agreeCheck = PromotionRules.checkRateThreshold(
            stats?.AgreeRate ?? null,
            thresholds.MinimumAgreeRate,
            'agree rate',
            'Agree rate'
        );
        if (!agreeCheck.Allowed) {
            return agreeCheck;
        }

        const obsCheck = PromotionRules.checkCountThreshold(
            stats?.ObservationCount ?? null,
            thresholds.MinimumObservations,
            'observation count',
            'observations'
        );
        if (!obsCheck.Allowed) {
            return obsCheck;
        }

        const revCheck = PromotionRules.checkCountThreshold(
            stats?.ReviewerCount ?? null,
            thresholds.MinimumReviewers,
            'reviewer count',
            'reviewers'
        );
        if (!revCheck.Allowed) {
            return revCheck;
        }

        return PromotionRules.checkRateThreshold(
            stats?.ReplayFloor ?? null,
            thresholds.MinimumReplayFloor,
            'replay floor',
            'Replay agreement'
        );
    }

    private static checkRateThreshold(
        measured: number | null,
        required: number,
        missingName: string,
        label: string
    ): RuleResult {
        if (measured == null) {
            return {
                Allowed: false,
                Reason: `No ${missingName} has been measured for this standard yet.`,
            };
        }
        if (measured < required) {
            return {
                Allowed: false,
                Reason: `${label} is ${PromotionRules.formatPercent(measured)}, below the required ${PromotionRules.formatPercent(required)}.`,
            };
        }
        return { Allowed: true };
    }

    private static checkCountThreshold(
        measured: number | null,
        required: number,
        missingName: string,
        unitLabel: string
    ): RuleResult {
        if (measured == null) {
            return {
                Allowed: false,
                Reason: `No ${missingName} has been measured for this standard yet.`,
            };
        }
        if (measured < required) {
            return {
                Allowed: false,
                Reason: `${measured} ${unitLabel} recorded, below the required ${required}.`,
            };
        }
        return { Allowed: true };
    }

    private static formatPercent(rate: number): string {
        return `${Math.round(rate * 1000) / 10}%`;
    }
}
