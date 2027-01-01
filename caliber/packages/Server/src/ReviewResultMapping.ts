/**
 * The pure half of the Caliber review driver: what a human review decision records on Credentialing. No database
 * here, so the mapping is unit-tested.
 */
import { ASSESSMENT_SOURCE } from '@mj-biz-apps/credentialing-caliber-actions';
import { UUIDsEqual } from '@memberjunction/global';
import type { RecordAssessmentInput } from '@mj-biz-apps/credentialing-core-entities-server';

/** What a disposition means for the Credentialing standard. */
export type DecisionEffect = 'pass' | 'fail' | 'none';

/**
 * Caliber's built-in ladder is `Advance` / `Hold` / `Reject`. `Advance` passes the standard and `Reject` fails it;
 * `Hold` (and any other rung) records nothing, because the reviewer has not decided the interview yet.
 */
export function DecisionEffectOf(disposition: string): DecisionEffect {
    const normalized = disposition.trim().toLowerCase();
    if (normalized === 'advance') {
        return 'pass';
    }
    if (normalized === 'reject') {
        return 'fail';
    }
    return 'none';
}

/** The Caliber rows a decision is recorded from. */
export interface ReviewFacts {
    AssessmentID: string;
    RubricEvaluationID: string | null;
    /** `Caliber: Assessments.OverallScore`: the core evaluation's normalized score, on 0..1, or null. */
    OverallScore: number | null;
    /**
     * The sent `InterviewInvite` rows of the session's Step and application: one per standard mapped to that Step
     * (they share its one interview). Empty when the session is not one this add-on invited.
     */
    Invites: readonly InterviewInviteRef[];
}

/** One standard an interview's result is recorded on. */
export interface InterviewInviteRef {
    ApplicationID: string;
    StandardID: string;
}

/**
 * The `Assessments.RecordResult` inputs for a decision, one per invited standard of the interview's Step (each
 * standard once), or none (a `Hold`, or a session this add-on did not invite). A score outside 0..1 is not passed
 * on (Credentialing refuses one); the pass/fail is the reviewer's, not the score's.
 */
export function MapReviewToResults(facts: ReviewFacts, disposition: string): RecordAssessmentInput[] {
    const effect = DecisionEffectOf(disposition);
    if (effect === 'none') {
        return [];
    }
    const score = facts.OverallScore != null && Number.isFinite(facts.OverallScore) && facts.OverallScore >= 0 && facts.OverallScore <= 1
        ? Math.round(facts.OverallScore * 10_000) / 10_000
        : null;
    const records: RecordAssessmentInput[] = [];
    for (const invite of facts.Invites) {
        if (records.some((r) => UUIDsEqual(r.ApplicationID, invite.ApplicationID) && UUIDsEqual(r.StandardID, invite.StandardID))) {
            continue;
        }
        records.push({
            ApplicationID: invite.ApplicationID,
            StandardID: invite.StandardID,
            Passed: effect === 'pass',
            Score: score,
            Source: ASSESSMENT_SOURCE,
            ExternalReference: facts.AssessmentID,
            RubricEvaluationID: facts.RubricEvaluationID,
        });
    }
    return records;
}
