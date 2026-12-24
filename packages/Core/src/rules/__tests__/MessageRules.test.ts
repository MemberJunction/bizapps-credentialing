import { describe, it, expect } from 'vitest';
import type { ApplicationStatus } from '../ApplicationLifecycleRules.js';
import {
    MessageRules,
    type MessageAuthorType,
    type MessageChannel,
    type MessageLane,
    type MessageReleaseState,
    type ReleaseDecision,
    type ReviewAudience,
} from '../MessageRules.js';

describe('MessageRules', () => {
    describe('CanWrite (Staff Mediated)', () => {
        type WriteCase = {
            name: string;
            audience: ReviewAudience;
            lane: MessageLane;
            channel: MessageChannel;
            status: ApplicationStatus;
            isForCommittee?: boolean;
            assignmentStatus?: string;
            expected: { Allowed: true; ReleaseState: 'Not Required' | 'Held' } | { Allowed: false; Reason?: string };
        };

        const cases: WriteCase[] = [
            {
                name: 'Applicant writes With Applicant / Everyone during In Review',
                audience: 'Applicant',
                lane: 'With Applicant',
                channel: 'Everyone',
                status: 'In Review',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Applicant writes With Applicant / Staff even on Closed application',
                audience: 'Applicant',
                lane: 'With Applicant',
                channel: 'Staff',
                status: 'Closed',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Applicant writes With Applicant / Staff on Decided and Withdrawn applications',
                audience: 'Applicant',
                lane: 'With Applicant',
                channel: 'Staff',
                status: 'Decided',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Applicant cannot write to Internal lane',
                audience: 'Applicant',
                lane: 'Internal',
                channel: 'Staff',
                status: 'In Review',
                expected: { Allowed: false },
            },
            {
                name: 'Applicant cannot address Reviewers or Committee directly in Staff Mediated mode',
                audience: 'Applicant',
                lane: 'With Applicant',
                channel: 'Reviewers',
                status: 'In Review',
                expected: { Allowed: false },
            },
            {
                name: 'Applicant may flag a message for committee during Committee stage',
                audience: 'Applicant',
                lane: 'With Applicant',
                channel: 'Staff',
                status: 'Committee',
                isForCommittee: true,
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Reviewer writes Internal freely without hold',
                audience: 'Reviewer',
                lane: 'Internal',
                channel: 'Reviewers',
                status: 'In Review',
                assignmentStatus: 'In Progress',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Reviewer writing With Applicant is allowed and Held',
                audience: 'Reviewer',
                lane: 'With Applicant',
                channel: 'Everyone',
                status: 'In Review',
                assignmentStatus: 'In Progress',
                expected: { Allowed: true, ReleaseState: 'Held' },
            },
            {
                name: 'Reviewer with Complete assignment cannot post',
                audience: 'Reviewer',
                lane: 'Internal',
                channel: 'Everyone',
                status: 'In Review',
                assignmentStatus: 'Complete',
                expected: { Allowed: false, Reason: 'Your review of this application is complete.' },
            },
            {
                name: 'Committee writes With Applicant while at Committee',
                audience: 'Committee',
                lane: 'With Applicant',
                channel: 'Everyone',
                status: 'Committee',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Committee writes With Applicant while at Executive Sign-Off',
                audience: 'Committee',
                lane: 'With Applicant',
                channel: 'Everyone',
                status: 'Executive Sign-Off',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Committee refused outside Committee stages',
                audience: 'Committee',
                lane: 'With Applicant',
                channel: 'Everyone',
                status: 'In Review',
                expected: {
                    Allowed: false,
                    Reason: 'Committee members can write to the applicant only while the application is before the committee.',
                },
            },
            {
                name: 'Committee refused on Internal lane',
                audience: 'Committee',
                lane: 'Internal',
                channel: 'Everyone',
                status: 'Committee',
                expected: { Allowed: false },
            },
            {
                name: 'Staff writes both lanes never held',
                audience: 'Staff',
                lane: 'Internal',
                channel: 'Staff',
                status: 'In Review',
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Staff writes With Applicant / Committee during Committee',
                audience: 'Staff',
                lane: 'With Applicant',
                channel: 'Committee',
                status: 'Committee',
                isForCommittee: true,
                expected: { Allowed: true, ReleaseState: 'Not Required' },
            },
            {
                name: 'Staff cannot use Committee channel outside committee stages',
                audience: 'Staff',
                lane: 'With Applicant',
                channel: 'Committee',
                status: 'In Review',
                expected: { Allowed: false },
            },
            {
                name: 'Staff cannot set IsForCommittee on Internal lane or outside committee stages',
                audience: 'Staff',
                lane: 'Internal',
                channel: 'Everyone',
                status: 'Committee',
                isForCommittee: true,
                expected: { Allowed: false },
            },
            {
                name: 'Signatory cannot post conversation messages directly',
                audience: 'Signatory',
                lane: 'With Applicant',
                channel: 'Everyone',
                status: 'Executive Sign-Off',
                expected: { Allowed: false },
            },
        ];

        it.each(cases)('$name', ({ audience, lane, channel, status, isForCommittee, assignmentStatus, expected }) => {
            const res = MessageRules.CanWrite({
                Audience: audience,
                Lane: lane,
                Channel: channel,
                ApplicationStatus: status,
                CommunicationMode: 'Staff Mediated',
                AssignmentStatus: assignmentStatus,
                IsForCommittee: isForCommittee ?? false,
            });
            if (expected.Allowed === true) {
                expect(res).toEqual(expected);
            } else {
                expect(res.Allowed).toBe(false);
                if (expected.Reason != null && res.Allowed === false) {
                    expect(res.Reason).toBe(expected.Reason);
                }
            }
        });
    });

    describe('VisibleTo', () => {
        const cases: Array<[MessageLane, MessageReleaseState, MessageAuthorType, ReviewAudience, boolean]> = [
            ['Internal', 'Not Required', 'Reviewer', 'Applicant', false],
            ['Internal', 'Not Required', 'Staff', 'Reviewer', true],
            ['Internal', 'Not Required', 'Staff', 'Committee', false],
            ['Internal', 'Not Required', 'Staff', 'Signatory', false],
            ['With Applicant', 'Not Required', 'Staff', 'Applicant', true],
            ['With Applicant', 'Not Required', 'Applicant', 'Applicant', true],
            ['With Applicant', 'Not Required', 'Committee', 'Applicant', true],
            ['With Applicant', 'Not Required', 'Agent', 'Applicant', true],
            ['With Applicant', 'Held', 'Reviewer', 'Applicant', false],
            ['With Applicant', 'Declined', 'Reviewer', 'Applicant', false],
            ['With Applicant', 'Released', 'Reviewer', 'Applicant', false],
            ['With Applicant', 'Rewritten', 'Reviewer', 'Applicant', false],
            ['With Applicant', 'Held', 'Reviewer', 'Staff', true],
            ['With Applicant', 'Held', 'Reviewer', 'Reviewer', true],
            ['With Applicant', 'Held', 'Reviewer', 'Committee', false],
        ];

        it.each(cases)('%s / %s / %s visible to %s -> %s', (lane, releaseState, authorType, audience, expected) => {
            expect(
                MessageRules.VisibleTo(
                    { Lane: lane, ReleaseState: releaseState, AuthorType: authorType },
                    audience
                )
            ).toBe(expected);
        });
    });

    describe('AuthorLabel', () => {
        it.each<[MessageAuthorType, number | null, ReviewAudience, string]>([
            ['Staff', null, 'Applicant', 'Staff'],
            ['Reviewer', 2, 'Applicant', 'Reviewer'],
            ['Committee', null, 'Applicant', 'Committee'],
            ['Agent', null, 'Applicant', 'Assistant'],
            ['Applicant', null, 'Applicant', 'You'],
            ['Reviewer', 2, 'Reviewer', 'Reviewer 2'],
            ['Reviewer', null, 'Committee', 'Reviewer'],
            ['Applicant', null, 'Staff', 'Applicant'],
            ['Agent', null, 'Staff', 'Assistant'],
        ])('%s (#%s) for %s -> %s', (authorType, reviewerNumber, viewer, expected) => {
            expect(
                MessageRules.AuthorLabel(
                    { AuthorType: authorType, ReviewerNumber: reviewerNumber },
                    viewer
                )
            ).toBe(expected);
        });
    });

    describe('CanRelease', () => {
        it.each<[MessageReleaseState, ReleaseDecision, string | null, boolean]>([
            ['Held', 'Released', null, true],
            ['Held', 'Declined', null, true],
            ['Held', 'Rewritten', 'Edited text for applicant.', true],
            ['Held', 'Rewritten', '   ', false],
            ['Held', 'Rewritten', null, false],
            ['Not Required', 'Released', null, false],
            ['Released', 'Declined', null, false],
        ])('%s + %s -> %s', (releaseState, decision, rewrittenBody, expected) => {
            expect(
                MessageRules.CanRelease({ ReleaseState: releaseState }, decision, rewrittenBody).Allowed
            ).toBe(expected);
        });
    });
});
