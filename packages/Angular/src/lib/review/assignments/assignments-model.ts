/**
 * Pure view-model helpers and fixed copy for the Reviewer's Assignments screen (FR-9.1, FR-9.2).
 */
import {
    CONFLICT_ATTESTATION_PROMPT,
    NO_REVIEW_ASSIGNMENTS_MESSAGE,
    type MyAssignment,
    type MyAssignmentSection,
} from '@mj-biz-apps/credentialing-core';

export const NO_ASSIGNMENTS_MESSAGE = NO_REVIEW_ASSIGNMENTS_MESSAGE;
export const CONFLICT_PROMPT = CONFLICT_ATTESTATION_PROMPT;

/** Calibration statement explaining why reviewer reactions matter and showing their cycle count (FR-9.1). */
export function FormatCalibrationSentence(reactionsThisCycle: number): string {
    return `Your agreement or disagreement with each AI finding is what decides whether this standard can ever be reviewed automatically. You have recorded ${reactionsThisCycle} this cycle.`;
}

/** Real per-section progress summary (`{reacted} of {total} findings answered`, or `0 of 0 findings answered` / standard count). */
export function FormatSectionProgress(
    section: Pick<MyAssignmentSection, 'StandardCount' | 'ReactedCount' | 'AwaitingReaction'>,
): string {
    const totalFindings = section.ReactedCount + section.AwaitingReaction;
    if (totalFindings === 0) {
        return 'No AI findings awaiting reaction';
    }
    return `${section.ReactedCount} of ${totalFindings} findings answered`;
}

/** Internal discussion count since the reviewer's last visit to the workspace. */
export function FormatInternalDiscussion(count: number): string {
    if (count <= 0) {
        return 'No new internal messages';
    }
    return count === 1 ? '1 new internal message since last visit' : `${count} new internal messages since last visit`;
}

/** Primary action label for one assignment card. */
export function FormatAssignmentActionLabel(assignment: Pick<MyAssignment, 'Status' | 'ConflictAttestedAt'>): string {
    if (assignment.Status === 'Complete') {
        return 'View review';
    }
    return assignment.ConflictAttestedAt != null ? 'Continue review' : 'Open workspace';
}
