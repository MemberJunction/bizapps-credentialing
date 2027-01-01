import { UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCredentialingReviewAssignmentEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import { NOT_FOUND_REASON, type RuleResult } from './RuleResult.js';

/** Review assignment workflow status values derived from the generated ReviewAssignment entity. */
export type ReviewAssignmentStatus = mjBizAppsCredentialingReviewAssignmentEntity['Status'];

const ASSIGNABLE_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
]);

/**
 * Pure domain rules governing peer reviewer assignments, conflict-of-interest gates, and posting rights.
 */
export class AssignmentRules {
    /**
     * Validates whether a reviewer may be assigned to an application with the given section scope.
     */
    public static CanAssign(input: {
        ApplicationStatus: ApplicationStatus;
        ReviewerIsContactOfSubject: boolean;
        ReviewerHoldsReviewerRole: boolean;
        AlreadyAssigned: boolean;
        SectionIDs: readonly string[];
        SectionIDsOfVersion: readonly string[];
        ActiveAssignmentCount: number;
        PeerReviewerCount: number;
    }): RuleResult {
        if (input.ReviewerIsContactOfSubject) {
            return {
                Allowed: false,
                Reason: 'This reviewer is connected to the applicant and cannot review this application.',
            };
        }
        if (!ASSIGNABLE_APPLICATION_STATUSES.has(input.ApplicationStatus)) {
            return {
                Allowed: false,
                Reason: 'Reviewers are assigned while an application is under review.',
            };
        }
        if (!input.ReviewerHoldsReviewerRole) {
            return {
                Allowed: false,
                Reason: 'This user does not hold the reviewer role.',
            };
        }
        if (input.AlreadyAssigned) {
            return {
                Allowed: false,
                Reason: 'This reviewer is already assigned to this application.',
            };
        }
        if (!AssignmentRules.areSectionsValid(input.SectionIDs, input.SectionIDsOfVersion)) {
            return {
                Allowed: false,
                Reason: 'Choose at least one section of this program.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a reviewer may open an existing assignment.
     */
    public static CanOpen(assignment: {
        Status: ReviewAssignmentStatus;
        ReviewerIsContactOfSubject: boolean;
        ApplicationStatus: ApplicationStatus;
    }): RuleResult {
        if (
            assignment.ReviewerIsContactOfSubject ||
            assignment.Status === 'Withdrawn' ||
            assignment.ApplicationStatus === 'Draft'
        ) {
            return { Allowed: false, Reason: NOT_FOUND_REASON };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a reviewer may still post commentary, reactions, or messages on an assignment.
     */
    public static CanPost(assignment: { Status: ReviewAssignmentStatus }): RuleResult {
        if (assignment.Status === 'Complete') {
            return { Allowed: false, Reason: 'Your review of this application is complete.' };
        }
        if (assignment.Status === 'Withdrawn') {
            return { Allowed: false, Reason: 'This assignment has been withdrawn.' };
        }
        return { Allowed: true };
    }

    /**
     * Computes the next per-application sequential reviewer number from existing taken numbers.
     */
    public static NextReviewerNumber(taken: readonly number[]): number {
        let max = 0;
        for (const num of taken) {
            if (Number.isInteger(num) && num > max) {
                max = num;
            }
        }
        return max + 1;
    }

    private static areSectionsValid(
        sectionIDs: readonly string[],
        versionSectionIDs: readonly string[]
    ): boolean {
        if (sectionIDs.length === 0) {
            return false;
        }
        return sectionIDs.every((id) =>
            versionSectionIDs.some((versionSectionID) => UUIDsEqual(id, versionSectionID))
        );
    }
}
