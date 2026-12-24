import type { mjBizAppsCredentialingObservationReactionEntity } from '@mj-biz-apps/credentialing-entities';
import type { ObservationAuthorType } from './ObservationRules.js';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';

/** Observation reaction values derived from the generated ObservationReaction entity. */
export type Reaction = mjBizAppsCredentialingObservationReactionEntity['Reaction'];

/**
 * Pure domain rules governing reviewer reactions to AI findings and agreement counting.
 */
export class ReactionRules {
    /**
     * Validates whether a reviewer may record a reaction to the given observation.
     */
    public static CanReact(
        observation: {
            AuthorType: ObservationAuthorType;
            IsAutomatedResult: boolean;
            IsSuperseded: boolean;
            IsImported: boolean;
            EvaluationRunID: string | null;
        },
        reaction: Reaction,
        rationale: string | null,
        by: { IsAssignedReviewer: boolean; AssignmentStatus: string }
    ): RuleResult {
        const reviewerCheck = ReactionRules.checkReviewer(by);
        if (!reviewerCheck.Allowed) {
            return reviewerCheck;
        }
        const observationCheck = ReactionRules.checkObservation(observation);
        if (!observationCheck.Allowed) {
            return observationCheck;
        }
        if (reaction === 'Disagree' && RequiredTextRule.IsBlank(rationale)) {
            return { Allowed: false, Reason: 'Say in one line why you disagree.' };
        }
        return { Allowed: true };
    }

    /**
     * Returns true when the reaction counts toward agreement (`Agree` or `Agree With Changes`).
     */
    public static CountsAsAgreement(reaction: Reaction): boolean {
        return reaction === 'Agree' || reaction === 'Agree With Changes';
    }

    private static checkReviewer(by: {
        IsAssignedReviewer: boolean;
        AssignmentStatus: string;
    }): RuleResult {
        if (!by.IsAssignedReviewer || by.AssignmentStatus === 'Withdrawn') {
            return { Allowed: false, Reason: 'Only assigned reviewers can react to findings.' };
        }
        if (by.AssignmentStatus === 'Complete') {
            return { Allowed: false, Reason: 'Your review of this application is complete.' };
        }
        return { Allowed: true };
    }

    private static checkObservation(observation: {
        AuthorType: ObservationAuthorType;
        IsAutomatedResult: boolean;
        IsSuperseded: boolean;
        IsImported: boolean;
        EvaluationRunID: string | null;
    }): RuleResult {
        if (observation.IsImported) {
            return { Allowed: false, Reason: 'Imported observations are not open to reactions.' };
        }
        if (observation.EvaluationRunID != null) {
            return { Allowed: false, Reason: 'Evaluation observations are not open to reactions.' };
        }
        if (observation.IsSuperseded) {
            return {
                Allowed: false,
                Reason: 'This finding was replaced by a newer review. Reload to see it.',
            };
        }
        if (observation.IsAutomatedResult) {
            return {
                Allowed: false,
                Reason: "This is the automatic result for this standard. It is not open to reactions; ask staff to lower the standard's mode if you disagree.",
            };
        }
        if (observation.AuthorType !== 'Agent') {
            return { Allowed: false, Reason: 'Reactions apply only to AI review findings.' };
        }
        return { Allowed: true };
    }
}
