import { describe, it, expect } from 'vitest';
import type { ReviewAudience } from '../MessageRules.js';
import {
    ObservationRules,
    type AgentVerdict,
    type ObservationLane,
    type ObservationSeverity,
    type ObservationStatus,
    type ObservationType,
} from '../ObservationRules.js';

describe('ObservationRules', () => {
    describe('Route', () => {
        const cases: Array<[AgentVerdict, boolean, Array<{ Type: ObservationType; Severity: ObservationSeverity; Lane: ObservationLane }>]> = [
            ['Met', false, [{ Type: 'Comment', Severity: 'Low', Lane: 'Internal' }]],
            ['Deficient', false, [{ Type: 'Finding', Severity: 'Medium', Lane: 'Internal' }]],
            ['Unreadable', false, [{ Type: 'Finding', Severity: 'Medium', Lane: 'Internal' }]],
            ['Discrepancy', false, [{ Type: 'Discrepancy', Severity: 'Medium', Lane: 'Internal' }]],
            ['Injection Attempt', false, [{ Type: 'Flag', Severity: 'High', Lane: 'Internal' }]],
            [
                'Met',
                true,
                [
                    { Type: 'Comment', Severity: 'Low', Lane: 'Internal' },
                    { Type: 'Flag', Severity: 'Low', Lane: 'With Applicant' },
                ],
            ],
            [
                'Deficient',
                true,
                [
                    { Type: 'Finding', Severity: 'Medium', Lane: 'Internal' },
                    { Type: 'Flag', Severity: 'Low', Lane: 'With Applicant' },
                ],
            ],
        ];

        it.each(cases)('verdict %s (boardAction=%s)', (verdict, boardAction, expected) => {
            expect(ObservationRules.Route(verdict, boardAction)).toEqual(expected);
        });

        it('exposes the fixed board-action body asserting no defect', () => {
            expect(ObservationRules.BoardActionBody).toBe(
                "This item may need your governing body's attention."
            );
        });
    });

    describe('CanReply', () => {
        const cases: Array<{
            name: string;
            parent: { ParentObservationID: string | null; Lane: ObservationLane; IsImported: boolean };
            author: ReviewAudience;
            allowed: boolean;
            reason?: string;
        }> = [
            {
                name: 'allows Reviewer on Internal root',
                parent: { ParentObservationID: null, Lane: 'Internal', IsImported: false },
                author: 'Reviewer',
                allowed: true,
            },
            {
                name: 'allows Staff on Internal root',
                parent: { ParentObservationID: null, Lane: 'Internal', IsImported: false },
                author: 'Staff',
                allowed: true,
            },
            {
                name: 'allows Staff on With Applicant root',
                parent: { ParentObservationID: null, Lane: 'With Applicant', IsImported: false },
                author: 'Staff',
                allowed: true,
            },
            {
                name: 'refuses Reviewer replying to With Applicant observation',
                parent: { ParentObservationID: null, Lane: 'With Applicant', IsImported: false },
                author: 'Reviewer',
                allowed: false,
                reason: 'Use the conversation to write to the applicant.',
            },
            {
                name: 'refuses reply to a reply (more than one level)',
                parent: { ParentObservationID: 'obs-1', Lane: 'Internal', IsImported: false },
                author: 'Reviewer',
                allowed: false,
                reason: 'Replies cannot be nested more than one level.',
            },
            {
                name: 'refuses reply to imported observation',
                parent: { ParentObservationID: null, Lane: 'Internal', IsImported: true },
                author: 'Staff',
                allowed: false,
                reason: 'Imported observations cannot be replied to.',
            },
            {
                name: 'refuses Applicant replying to observation',
                parent: { ParentObservationID: null, Lane: 'With Applicant', IsImported: false },
                author: 'Applicant',
                allowed: false,
                reason: 'Applicants cannot reply to review observations.',
            },
            {
                name: 'refuses Committee replying to observation',
                parent: { ParentObservationID: null, Lane: 'Internal', IsImported: false },
                author: 'Committee',
                allowed: false,
                reason: 'Only staff and assigned reviewers can reply to observations.',
            },
        ];

        it.each(cases)('$name', ({ parent, author, allowed, reason }) => {
            const res = ObservationRules.CanReply(parent, author);
            if (allowed) {
                expect(res).toEqual({ Allowed: true });
            } else {
                expect(res).toEqual({ Allowed: false, Reason: reason });
            }
        });
    });

    describe('VisibleToReviewer', () => {
        it('hides Agent rows when rollout flag is off and shows Human rows', () => {
            expect(
                ObservationRules.VisibleToReviewer(
                    { AuthorType: 'Agent' },
                    { AgentObservationsVisibleToReviewers: false }
                )
            ).toBe(false);
            expect(
                ObservationRules.VisibleToReviewer(
                    { AuthorType: 'Agent' },
                    { AgentObservationsVisibleToReviewers: true }
                )
            ).toBe(true);
            expect(
                ObservationRules.VisibleToReviewer(
                    { AuthorType: 'Human' },
                    { AgentObservationsVisibleToReviewers: false }
                )
            ).toBe(true);
        });
    });

    describe('CanResolve', () => {
        it.each<{
            status: ObservationStatus;
            auto: boolean;
            imported: boolean;
            by: ReviewAudience;
            allowed: boolean;
        }>([
            { status: 'Open', auto: false, imported: false, by: 'Staff', allowed: true },
            { status: 'Open', auto: false, imported: false, by: 'Reviewer', allowed: true },
            { status: 'Open', auto: false, imported: false, by: 'Applicant', allowed: false },
            { status: 'Open', auto: false, imported: false, by: 'Committee', allowed: false },
            { status: 'Resolved', auto: false, imported: false, by: 'Staff', allowed: false },
            { status: 'Open', auto: true, imported: false, by: 'Staff', allowed: false },
            { status: 'Open', auto: false, imported: true, by: 'Staff', allowed: false },
        ])('status=$status auto=$auto imported=$imported by=$by -> $allowed', ({ status, auto, imported, by, allowed }) => {
            const res = ObservationRules.CanResolve(
                { Status: status, IsAutomatedResult: auto, IsImported: imported },
                by
            );
            expect(res.Allowed).toBe(allowed);
        });
    });

    describe('SupersedeScope', () => {
        it('produces identical keys for matching application, standard, agent, and evaluation lane', () => {
            const a = ObservationRules.SupersedeScope({
                ApplicationID: 'APP-1',
                StandardID: 'STD-1',
                AgentName: 'Standards Reviewer',
                EvaluationRunID: null,
            });
            const b = ObservationRules.SupersedeScope({
                ApplicationID: 'app-1',
                StandardID: 'std-1',
                AgentName: 'Standards Reviewer',
                EvaluationRunID: null,
            });
            expect(a).toBe(b);
        });

        it('isolates different agents and evaluation runs from production', () => {
            const prod = ObservationRules.SupersedeScope({
                ApplicationID: 'app-1',
                StandardID: 'std-1',
                AgentName: 'Standards Reviewer',
                EvaluationRunID: null,
            });
            const otherAgent = ObservationRules.SupersedeScope({
                ApplicationID: 'app-1',
                StandardID: 'std-1',
                AgentName: 'Response Verifier',
                EvaluationRunID: null,
            });
            const evalRun = ObservationRules.SupersedeScope({
                ApplicationID: 'app-1',
                StandardID: 'std-1',
                AgentName: 'Standards Reviewer',
                EvaluationRunID: 'eval-1',
            });
            expect(prod).not.toBe(otherAgent);
            expect(prod).not.toBe(evalRun);
        });
    });
});
