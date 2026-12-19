import { describe, expect, it } from 'vitest';
import {
    CONFLICT_PROMPT,
    FormatAssignmentActionLabel,
    FormatCalibrationSentence,
    FormatInternalDiscussion,
    FormatSectionProgress,
    NO_ASSIGNMENTS_MESSAGE,
} from '../assignments-model';

describe('assignments-model', () => {
    it('exports exact FR-9.1 and FR-9.2 copy', () => {
        expect(NO_ASSIGNMENTS_MESSAGE).toBe('You have no review assignments.');
        expect(CONFLICT_PROMPT).toBe('Confirm you have no connection to this applicant before you begin.');
        expect(FormatCalibrationSentence(4)).toBe(
            'Your agreement or disagreement with each AI finding is what decides whether this standard can ever be reviewed automatically. You have recorded 4 this cycle.',
        );
    });

    it('formats per-section progress from reacted and awaiting counts', () => {
        expect(FormatSectionProgress({ StandardCount: 3, ReactedCount: 0, AwaitingReaction: 0 })).toBe(
            'No AI findings awaiting reaction',
        );
        expect(FormatSectionProgress({ StandardCount: 3, ReactedCount: 2, AwaitingReaction: 3 })).toBe(
            '2 of 5 findings answered',
        );
        expect(FormatSectionProgress({ StandardCount: 3, ReactedCount: 5, AwaitingReaction: 0 })).toBe(
            '5 of 5 findings answered',
        );
    });

    it('formats internal discussion counts and card action labels', () => {
        expect(FormatInternalDiscussion(0)).toBe('No new internal messages');
        expect(FormatInternalDiscussion(1)).toBe('1 new internal message since last visit');
        expect(FormatInternalDiscussion(3)).toBe('3 new internal messages since last visit');

        expect(FormatAssignmentActionLabel({ Status: 'Assigned', ConflictAttestedAt: null })).toBe('Open workspace');
        expect(
            FormatAssignmentActionLabel({ Status: 'In Progress', ConflictAttestedAt: '2026-11-18T00:00:00Z' }),
        ).toBe('Continue review');
        expect(FormatAssignmentActionLabel({ Status: 'Complete', ConflictAttestedAt: '2026-11-18T00:00:00Z' })).toBe(
            'View review',
        );
    });
});
