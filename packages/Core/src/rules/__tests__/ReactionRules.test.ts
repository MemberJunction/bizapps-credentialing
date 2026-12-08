import { describe, it, expect } from 'vitest';
import type { ObservationAuthorType } from '../ObservationRules.js';
import { ReactionRules, type Reaction } from '../ReactionRules.js';

const validObservation = {
    AuthorType: 'Agent' as ObservationAuthorType,
    IsAutomatedResult: false,
    IsSuperseded: false,
    IsImported: false,
    EvaluationRunID: null as string | null,
};

const activeReviewer = {
    IsAssignedReviewer: true,
    AssignmentStatus: 'In Progress',
};

describe('ReactionRules', () => {
    describe('CanReact', () => {
        it.each<[Reaction, string | null, boolean]>([
            ['Agree', null, true],
            ['Agree With Changes', null, true],
            ['Agree With Changes', 'Narrowed to FY2026', true],
            ['Disagree', 'Document only covers 2025.', true],
            ['Disagree', null, false],
            ['Disagree', '   ', false],
        ])('reaction %s with rationale %j -> allowed=%s', (reaction, rationale, allowed) => {
            const res = ReactionRules.CanReact(validObservation, reaction, rationale, activeReviewer);
            if (allowed) {
                expect(res).toEqual({ Allowed: true });
            } else {
                expect(res).toEqual({
                    Allowed: false,
                    Reason: 'Say in one line why you disagree.',
                });
            }
        });

        it('refuses automated results with the mode-lowering guidance', () => {
            expect(
                ReactionRules.CanReact(
                    { ...validObservation, IsAutomatedResult: true },
                    'Agree',
                    null,
                    activeReviewer
                )
            ).toEqual({
                Allowed: false,
                Reason: "This is the automatic result for this standard. It is not open to reactions; ask staff to lower the standard's mode if you disagree.",
            });
        });

        it('refuses a reviewer whose assignment is Complete', () => {
            expect(
                ReactionRules.CanReact(validObservation, 'Agree', null, {
                    IsAssignedReviewer: true,
                    AssignmentStatus: 'Complete',
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Your review of this application is complete.',
            });
        });

        it('refuses superseded, imported, evaluation-run, and human observations', () => {
            expect(
                ReactionRules.CanReact(
                    { ...validObservation, IsSuperseded: true },
                    'Agree',
                    null,
                    activeReviewer
                )
            ).toEqual({
                Allowed: false,
                Reason: 'This finding was replaced by a newer review. Reload to see it.',
            });

            expect(
                ReactionRules.CanReact(
                    { ...validObservation, IsImported: true },
                    'Agree',
                    null,
                    activeReviewer
                ).Allowed
            ).toBe(false);

            expect(
                ReactionRules.CanReact(
                    { ...validObservation, EvaluationRunID: 'eval-1' },
                    'Agree',
                    null,
                    activeReviewer
                ).Allowed
            ).toBe(false);

            expect(
                ReactionRules.CanReact(
                    { ...validObservation, AuthorType: 'Human' },
                    'Agree',
                    null,
                    activeReviewer
                ).Allowed
            ).toBe(false);
        });

        it('refuses non-assigned or withdrawn reviewers', () => {
            expect(
                ReactionRules.CanReact(validObservation, 'Agree', null, {
                    IsAssignedReviewer: false,
                    AssignmentStatus: 'Assigned',
                }).Allowed
            ).toBe(false);

            expect(
                ReactionRules.CanReact(validObservation, 'Agree', null, {
                    IsAssignedReviewer: true,
                    AssignmentStatus: 'Withdrawn',
                }).Allowed
            ).toBe(false);
        });
    });

    describe('CountsAsAgreement', () => {
        it.each<[Reaction, boolean]>([
            ['Agree', true],
            ['Agree With Changes', true],
            ['Disagree', false],
        ])('%s -> %s', (reaction, counts) => {
            expect(ReactionRules.CountsAsAgreement(reaction)).toBe(counts);
        });
    });
});
