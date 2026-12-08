import { describe, it, expect } from 'vitest';
import type { ApplicationStatus } from '../ApplicationLifecycleRules.js';
import { AssignmentRules, type ReviewAssignmentStatus } from '../AssignmentRules.js';
import { NOT_FOUND_REASON } from '../RuleResult.js';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const OTHER_VERSION_SECTION = '99999999-9999-4999-8999-999999999999';

const baseAssignInput = {
    ApplicationStatus: 'In Review' as ApplicationStatus,
    ReviewerIsContactOfSubject: false,
    ReviewerHoldsReviewerRole: true,
    AlreadyAssigned: false,
    SectionIDs: [S1] as readonly string[],
    SectionIDsOfVersion: [S1, S2] as readonly string[],
    ActiveAssignmentCount: 0,
    PeerReviewerCount: 2,
};

describe('AssignmentRules', () => {
    describe('CanAssign', () => {
        it('refuses assigning a reviewer who is a contact of the subject (Review Focus 2)', () => {
            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    ReviewerIsContactOfSubject: true,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'This reviewer is connected to the applicant and cannot review this application.',
            });
        });

        it.each<[ApplicationStatus, boolean]>([
            ['Draft', false],
            ['Submitted', true],
            ['Screening', true],
            ['In Review', true],
            ['Info Requested', true],
            ['Committee', false],
            ['Executive Sign-Off', false],
            ['Decided', false],
            ['Closed', false],
            ['Withdrawn', false],
        ])('application status %s -> allowed=%s', (status, allowed) => {
            const res = AssignmentRules.CanAssign({
                ...baseAssignInput,
                ApplicationStatus: status,
            });
            if (allowed) {
                expect(res).toEqual({ Allowed: true });
            } else {
                expect(res).toEqual({
                    Allowed: false,
                    Reason: 'Reviewers are assigned while an application is under review.',
                });
            }
        });

        it('refuses when reviewer does not hold the reviewer role', () => {
            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    ReviewerHoldsReviewerRole: false,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'This user does not hold the reviewer role.',
            });
        });

        it('refuses when reviewer is already assigned', () => {
            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    AlreadyAssigned: true,
                })
            ).toEqual({
                Allowed: false,
                Reason: 'This reviewer is already assigned to this application.',
            });
        });

        it('refuses empty sections or sections belonging to another version', () => {
            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    SectionIDs: [],
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Choose at least one section of this program.',
            });

            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    SectionIDs: [S1, OTHER_VERSION_SECTION],
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Choose at least one section of this program.',
            });
        });

        it('matches section IDs case-insensitively', () => {
            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    SectionIDs: [S1.toUpperCase()],
                    SectionIDsOfVersion: [S1.toLowerCase(), S2],
                })
            ).toEqual({ Allowed: true });
        });

        it('allows assigning when active assignments already meet or exceed PeerReviewerCount (target, not cap)', () => {
            expect(
                AssignmentRules.CanAssign({
                    ...baseAssignInput,
                    ActiveAssignmentCount: 5,
                    PeerReviewerCount: 2,
                })
            ).toEqual({ Allowed: true });
        });
    });

    describe('CanOpen', () => {
        it('stops opening an existing assignment the moment the reviewer becomes a contact of the subject (Review Focus 2)', () => {
            expect(
                AssignmentRules.CanOpen({
                    Status: 'In Progress',
                    ReviewerIsContactOfSubject: true,
                    ApplicationStatus: 'In Review',
                })
            ).toEqual({
                Allowed: false,
                Reason: NOT_FOUND_REASON,
            });
        });

        it.each<[ReviewAssignmentStatus, boolean]>([
            ['Assigned', true],
            ['In Progress', true],
            ['Complete', true],
            ['Withdrawn', false],
        ])('assignment status %s -> allowed=%s', (status, allowed) => {
            const res = AssignmentRules.CanOpen({
                Status: status,
                ReviewerIsContactOfSubject: false,
                ApplicationStatus: 'In Review',
            });
            if (allowed) {
                expect(res).toEqual({ Allowed: true });
            } else {
                expect(res).toEqual({ Allowed: false, Reason: NOT_FOUND_REASON });
            }
        });

        it('refuses opening while the application is still Draft', () => {
            expect(
                AssignmentRules.CanOpen({
                    Status: 'Assigned',
                    ReviewerIsContactOfSubject: false,
                    ApplicationStatus: 'Draft',
                })
            ).toEqual({ Allowed: false, Reason: NOT_FOUND_REASON });
        });
    });

    describe('CanPost', () => {
        it.each<[ReviewAssignmentStatus, boolean, string | null]>([
            ['Assigned', true, null],
            ['In Progress', true, null],
            ['Complete', false, 'Your review of this application is complete.'],
            ['Withdrawn', false, 'This assignment has been withdrawn.'],
        ])('assignment status %s -> allowed=%s', (status, allowed, reason) => {
            const res = AssignmentRules.CanPost({ Status: status });
            if (allowed) {
                expect(res).toEqual({ Allowed: true });
            } else {
                expect(res).toEqual({ Allowed: false, Reason: reason });
            }
        });
    });

    describe('NextReviewerNumber', () => {
        it.each<[readonly number[], number]>([
            [[], 1],
            [[1], 2],
            [[1, 2], 3],
            [[1, 3], 4],
            [[2, 1], 3],
        ])('%j -> %d', (taken, expected) => {
            expect(AssignmentRules.NextReviewerNumber(taken)).toBe(expected);
        });
    });
});
