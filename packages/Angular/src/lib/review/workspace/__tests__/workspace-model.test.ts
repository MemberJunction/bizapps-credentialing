import { describe, expect, it } from 'vitest';
import type { ObservationView, WorkspaceReviewStandard } from '@mj-biz-apps/credentialing-core';
import {
    AssessmentStatusLabel,
    BuildObservationViewerCitation,
    CanReplyToObservation,
    FormatAssessmentScore,
    FormatConfidenceLabel,
    FormatReactionLabel,
    FormatReactionTally,
    FormatResolvedSummary,
    PartitionObservations,
    ResolveStandardIndex,
} from '../workspace-model';

function makeStandard(standardID: string): WorkspaceReviewStandard {
    return {
        StandardID: standardID,
        Code: '1.1',
        Statement: 'The body publishes its standards.',
        Guidance: null,
        EvaluationMode: 'Human Only',
        Response: {
            Status: 'Confirmed',
            Text: 'Published on the website.',
            SelfAssessment: 'Met',
            ConfirmedAt: '2026-11-01T00:00:00.000Z',
            SourceLabel: null,
            IsCarriedForward: false,
            Citations: [],
        },
        Observations: [],
        MyReactionByObservation: {},
        Tally: {},
    };
}

function makeObs(overrides: Partial<ObservationView> = {}): ObservationView {
    return {
        ObservationID: 'obs-1',
        AuthorLabel: 'Standards Reviewer',
        AuthorType: 'Agent',
        Type: 'Finding',
        Severity: 'Medium',
        Confidence: 0.88,
        Body: 'Policy document appears to omit annual review.',
        Reasoning: 'Section 3 did not state a yearly cadence.',
        Lane: 'Internal',
        Status: 'Open',
        IsBoardAction: false,
        IsAutomatedResult: false,
        Excerpt: null,
        EvidenceDocumentID: null,
        StartOffset: null,
        EndOffset: null,
        ExpectedValue: null,
        FoundValue: null,
        CreatedAt: '2026-11-18T10:00:00Z',
        ReviewRunID: null,
        Replies: [],
        CanReact: true,
        CannotReactReason: null,
        ...overrides,
    };
}

describe('workspace-model', () => {
    it('formats confidence scores as whole-percent labels', () => {
        expect(FormatConfidenceLabel(0.884)).toBe('88% confidence');
        expect(FormatConfidenceLabel(1.2)).toBe('100% confidence');
        expect(FormatConfidenceLabel(null)).toBeNull();
    });

    it('partitions AI observations, human commentary, and resolved items', () => {
        const aiOpen = makeObs({ ObservationID: 'ai-1', AuthorType: 'Agent', Status: 'Open' });
        const humanOpen = makeObs({ ObservationID: 'h-1', AuthorType: 'Human', Status: 'Open' });
        const aiResolved = makeObs({ ObservationID: 'ai-2', AuthorType: 'Agent', Status: 'Resolved' });

        const partitioned = PartitionObservations([aiOpen, humanOpen, aiResolved]);
        expect(partitioned.AiObservations.map((o) => o.ObservationID)).toEqual(['ai-1']);
        expect(partitioned.HumanObservations.map((o) => o.ObservationID)).toEqual(['h-1']);
        expect(partitioned.ResolvedObservations.map((o) => o.ObservationID)).toEqual(['ai-2']);
    });

    it('formats reaction labels and omits zero tally counts', () => {
        expect(FormatReactionLabel('Agree With Changes')).toBe('Agree, with changes');
        expect(FormatReactionLabel('Disagree')).toBe('Disagree');
        expect(FormatReactionTally({ Agree: 0, Disagree: 0, AgreeWithChanges: 0 })).toBe('');
        expect(FormatReactionTally({ Agree: 2, Disagree: 1, AgreeWithChanges: 3 })).toBe(
            '2 Agree · 3 Agree, with changes · 1 Disagree',
        );
    });

    it('resolves requested standard index case-insensitively or falls back to 0', () => {
        const standards = [makeStandard('AAAA1111-1111-1111-1111-111111111111'), makeStandard('BBBB2222-2222-2222-2222-222222222222')];

        expect(ResolveStandardIndex(standards, 'bbbb2222-2222-2222-2222-222222222222')).toBe(1);
        expect(ResolveStandardIndex(standards, null)).toBe(0);
        expect(ResolveStandardIndex([], null)).toBe(-1);
    });

    it('gates replies on With Applicant observations to Staff only', () => {
        const internalObs = makeObs({ Lane: 'Internal' });
        const applicantObs = makeObs({ Lane: 'With Applicant' });

        expect(CanReplyToObservation(internalObs, true, 'Reviewer')).toBe(true);
        expect(CanReplyToObservation(applicantObs, true, 'Reviewer')).toBe(false);
        expect(CanReplyToObservation(applicantObs, true, 'Staff')).toBe(true);
        expect(CanReplyToObservation(internalObs, false, 'Reviewer')).toBe(false);
    });

    it('builds viewer citation only when EvidenceDocumentID and Excerpt exist and summarizes resolved rows', () => {
        expect(BuildObservationViewerCitation(makeObs())).toBeNull();
        expect(
            BuildObservationViewerCitation(
                makeObs({ EvidenceDocumentID: 'doc-1', Excerpt: 'Quoted text', StartOffset: 10, EndOffset: 21 }),
            ),
        ).toEqual({
            SourceLabel: 'Standards Reviewer',
            PageReference: null,
            Excerpt: 'Quoted text',
            StartOffset: 10,
            EndOffset: 21,
        });
        expect(FormatResolvedSummary(makeObs({ AuthorLabel: 'Reviewer 1', Body: 'Short resolved note.' }))).toBe(
            'Reviewer 1: Short resolved note.',
        );
    });

    it('formats assessment status labels and normalized scores for review workspace', () => {
        expect(AssessmentStatusLabel('Pending')).toBe('Pending');
        expect(AssessmentStatusLabel('Passed')).toBe('Passed');
        expect(AssessmentStatusLabel('Failed')).toBe('Failed');
        expect(FormatAssessmentScore(0.85)).toBe('85%');
        expect(FormatAssessmentScore(0.7)).toBe('70%');
        expect(FormatAssessmentScore(null)).toBeNull();
    });
});
