import {
    DecisionRules,
    type ApplicantDecisionView,
    type DecisionOutcome,
    type DecisionStatus,
    type ProgramType,
} from '@mj-biz-apps/credentialing-core';

/** Decision fields needed to project an applicant-facing credential decision summary. */
export interface ProjectDecisionInput {
    Status: DecisionStatus;
    Outcome: DecisionOutcome | null;
    EffectiveDate: Date | string | null;
    LetterFileID: string | null;
}

/** Recommendation fields needed to project applicant-facing recommendation bodies. */
export interface ProjectRecommendationInput {
    Body: string;
    IsIncluded: boolean;
    Sequence: number;
}

/** Formats a date or string as `YYYY-MM-DD` in UTC, or null when absent/invalid. */
export function FormatDateOnlyIso(value: Date | string | null | undefined): string | null {
    if (value == null) {
        return null;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length === 0) {
            return null;
        }
        const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
        if (match != null) {
            return match[1];
        }
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Projects a signed decision and its recommendations into the applicant-facing shape used by
 * My Credentials: outcome in program vocabulary, effective date, included recommendation bodies
 * only (in sequence order), and whether a letter file exists. Never includes observation IDs,
 * run IDs, or reviewer/staff identities.
 */
export function ProjectApplicantDecision(
    decision: ProjectDecisionInput | null,
    recommendations: readonly ProjectRecommendationInput[],
    programType: ProgramType,
    outcomeLabel?: string | null,
): ApplicantDecisionView | null {
    if (decision == null || decision.Status !== 'Signed' || decision.Outcome == null) {
        return null;
    }
    const includedBodies = [...recommendations]
        .filter((rec) => rec.IsIncluded)
        .sort((a, b) => a.Sequence - b.Sequence)
        .map((rec) => rec.Body);

    return {
        Outcome: DecisionRules.OutcomeWord(decision.Outcome, programType, outcomeLabel),
        EffectiveDate: FormatDateOnlyIso(decision.EffectiveDate),
        Recommendations: includedBodies,
        HasLetter: decision.LetterFileID != null && decision.LetterFileID.trim().length > 0,
    };
}
