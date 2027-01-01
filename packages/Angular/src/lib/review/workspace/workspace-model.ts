/**
 * Pure presentation helpers for the Review Section Workspace screen (FR-9.3–FR-9.8).
 * Kept free of Angular and data providers so every rule can be unit-tested in isolation.
 */
import { UUIDsEqual } from '@memberjunction/global';
import {
    COMPARABLE_ANSWERS_NOTE,
    CONFLICT_ATTESTATION_PROMPT,
    NO_COMPARABLE_ANSWERS_NOTE,
    NO_REVIEW_STANDING_MESSAGE,
    REACTION_CALIBRATION_CONFIRMATION,
    type ObservationTally,
    type ObservationView,
    type Reaction,
    type WorkspaceCitation,
    type WorkspaceReviewStandard,
} from '@mj-biz-apps/credentialing-core';
import type { ViewerCitation } from '../../shared/document-viewer.component';

export {
    COMPARABLE_ANSWERS_NOTE,
    CONFLICT_ATTESTATION_PROMPT,
    NO_COMPARABLE_ANSWERS_NOTE,
    NO_REVIEW_STANDING_MESSAGE,
    REACTION_CALIBRATION_CONFIRMATION,
};

/** Partitioned root observations for one standard. */
export interface PartitionedObservations {
    AiObservations: ObservationView[];
    HumanObservations: ObservationView[];
    ResolvedObservations: ObservationView[];
}

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

/** Formats an AI confidence score (0..1) as a whole-percent pill label, or null when absent. */
export function FormatConfidenceLabel(confidence: number | null): string | null {
    if (confidence == null || !Number.isFinite(confidence)) {
        return null;
    }
    const clamped = Math.max(0, Math.min(1, confidence));
    return `${Math.round(clamped * 100)}% confidence`;
}

/** Splits root observations into active AI findings, active human commentary, and collapsed resolved items. */
export function PartitionObservations(observations: readonly ObservationView[]): PartitionedObservations {
    const ai: ObservationView[] = [];
    const human: ObservationView[] = [];
    const resolved: ObservationView[] = [];

    for (const obs of observations) {
        if (obs.Status === 'Resolved') {
            resolved.push(obs);
        } else if (obs.AuthorType === 'Agent') {
            ai.push(obs);
        } else {
            human.push(obs);
        }
    }

    return {
        AiObservations: ai,
        HumanObservations: human,
        ResolvedObservations: resolved,
    };
}

/** Formats other reviewers' reaction tally concisely, omitting zeroes; returns '' when none exist. */
export function FormatReactionTally(tally: ObservationTally | undefined): string {
    if (!tally) {
        return '';
    }
    const parts: string[] = [];
    if (tally.Agree > 0) {
        parts.push(`${tally.Agree} Agree`);
    }
    if (tally.AgreeWithChanges > 0) {
        parts.push(`${tally.AgreeWithChanges} Agree, with changes`);
    }
    if (tally.Disagree > 0) {
        parts.push(`${tally.Disagree} Disagree`);
    }
    return parts.join(' · ');
}

/** Human-readable button label for a reaction value. */
export function FormatReactionLabel(reaction: Reaction): string {
    return reaction === 'Agree With Changes' ? 'Agree, with changes' : reaction;
}

/** Resolves which standard index to display when loading or deep-linking into a section. */
export function ResolveStandardIndex(
    standards: readonly WorkspaceReviewStandard[],
    requestedStandardID: string | null,
): number {
    if (standards.length === 0) {
        return -1;
    }
    if (requestedStandardID) {
        const idx = standards.findIndex((s) => UUIDsEqual(s.StandardID, requestedStandardID));
        if (idx >= 0) {
            return idx;
        }
    }
    return 0;
}

/** Builds a `ViewerCitation` from an answer citation chip. */
export function BuildResponseViewerCitation(citation: WorkspaceCitation): ViewerCitation {
    return {
        SourceLabel: citation.SourceLabel,
        PageReference: citation.PageReference,
        Excerpt: citation.Excerpt,
        StartOffset: citation.StartOffset,
        EndOffset: citation.EndOffset,
    };
}

/** Builds a `ViewerCitation` from an AI finding's quoted document span when present. */
export function BuildObservationViewerCitation(obs: ObservationView): ViewerCitation | null {
    if (!obs.EvidenceDocumentID || !obs.Excerpt) {
        return null;
    }
    return {
        SourceLabel: obs.AuthorLabel,
        PageReference: null,
        Excerpt: obs.Excerpt,
        StartOffset: obs.StartOffset ?? -1,
        EndOffset: obs.EndOffset ?? -1,
    };
}

/** Formats an ISO timestamp for display in observation cards and confirmed responses. */
export function FormatTimestamp(iso: string | null | undefined): string {
    if (!iso) {
        return '';
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    return DATE_TIME_FORMAT.format(date);
}

/** Formats an ISO date for anonymized comparable-answer headers. */
export function FormatComparableDate(iso: string | null | undefined): string {
    if (!iso) {
        return '';
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    return SHORT_DATE_FORMAT.format(date);
}

/** Single-line summary of a resolved observation root when collapsed. */
export function FormatResolvedSummary(obs: ObservationView): string {
    const clean = obs.Body.replace(/\s+/g, ' ').trim();
    const preview = clean.length > 90 ? `${clean.slice(0, 87)}...` : clean;
    return `${obs.AuthorLabel}: ${preview}`;
}

/** Human-readable status label for an Assessment standard in the review workspace. */
export function AssessmentStatusLabel(status: 'Pending' | 'Passed' | 'Failed'): string {
    return status;
}

/** Formats a normalized assessment score (0..1) as a whole percentage, or null when absent. */
export function FormatAssessmentScore(score: number | null | undefined): string | null {
    if (score == null || !Number.isFinite(score)) {
        return null;
    }
    const clamped = Math.max(0, Math.min(1, score));
    return `${Math.round(clamped * 100)}%`;
}

/** True when a reply composer may be opened on `obs` given the caller's audience and posting rights. */
export function CanReplyToObservation(
    obs: ObservationView,
    canPost: boolean,
    audience: string,
): boolean {
    if (!canPost) {
        return false;
    }
    return obs.Lane === 'Internal' || audience === 'Staff';
}
