import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';
import type { VisitInterviewLabel } from './VisitInterviewRules.js';

/** Delivery format of a site visit, derived from the generated `SiteVisit` entity. */
export type SiteVisitFormat = mjBizAppsCredentialingSiteVisitEntity['Format'];

/** Lifecycle status of a site visit, derived from the generated `SiteVisit` entity. */
export type SiteVisitStatus = mjBizAppsCredentialingSiteVisitEntity['Status'];

/** Valid site visit formats. */
export const SITE_VISIT_FORMATS: readonly SiteVisitFormat[] = ['On Site', 'Virtual'];

/** Valid site visit lifecycle statuses. */
export const SITE_VISIT_STATUSES: readonly SiteVisitStatus[] = ['Planned', 'Confirmed', 'Completed', 'Cancelled'];

const SCHEDULABLE_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
]);

const SETTLED_INTERVIEW_LABELS: ReadonlySet<VisitInterviewLabel> = new Set([
    'Read',
    'Cancelled',
    'Did not take part',
    'Status unavailable',
]);

function validateWindowAndFormat(startsAt: string, endsAt: string, format: string): RuleResult {
    const startTrimmed = startsAt.trim();
    const endTrimmed = endsAt.trim();
    const starts = startTrimmed.length > 0 ? new Date(startTrimmed) : new Date(Number.NaN);
    const ends = endTrimmed.length > 0 ? new Date(endTrimmed) : new Date(Number.NaN);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
        return {
            Allowed: false,
            Reason: 'Give valid start and end times for the site visit.',
        };
    }
    if (ends.getTime() <= starts.getTime()) {
        return {
            Allowed: false,
            Reason: 'The visit must end after it starts.',
        };
    }
    if (!SITE_VISIT_FORMATS.includes(format as SiteVisitFormat)) {
        return {
            Allowed: false,
            Reason: 'Choose On Site or Virtual.',
        };
    }
    return { Allowed: true };
}

/**
 * Pure domain rules for scheduling, updating, completing, cancelling, and gating on site visits.
 */
export class SiteVisitRules {
    /**
     * Validates whether an application may advance out of the `Site Visit` stage. Every visit must
     * be `Completed` or `Cancelled`, every interview must be settled, no interview may have an
     * unavailable status, and at least one visit must be `Completed` or one interview `Read`.
     */
    public static CanLeaveStage(
        visits: readonly { Status: string }[],
        interviews: readonly VisitInterviewLabel[],
    ): RuleResult {
        if (visits.some((v) => v.Status !== 'Completed' && v.Status !== 'Cancelled')) {
            return {
                Allowed: false,
                Reason: 'Complete or cancel every part of the site visit before moving on.',
            };
        }
        if (interviews.some((label) => !SETTLED_INTERVIEW_LABELS.has(label))) {
            return {
                Allowed: false,
                Reason: 'Read or cancel every staff interview before moving on.',
            };
        }
        if (interviews.some((label) => label === 'Status unavailable')) {
            return {
                Allowed: false,
                Reason: 'Staff interviews could not be checked. Try again in a few minutes.',
            };
        }
        const hasCompletedVisit = visits.some((v) => v.Status === 'Completed');
        const hasReadInterview = interviews.some((label) => label === 'Read');
        if (!hasCompletedVisit && !hasReadInterview) {
            return {
                Allowed: false,
                Reason: 'Complete at least one part of the site visit before moving on.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a part (a scheduled visit or a staff interview) can be added to a site visit team.
     */
    public static CanAddPart(input: {
        ApplicationStatus: ApplicationStatus;
        SiteVisitEnabled: boolean;
        TeamKind: string;
        TeamStatus: string;
    }): RuleResult {
        if (!input.SiteVisitEnabled) {
            return {
                Allowed: false,
                Reason: 'Turn on the Site Visit stage for this version first.',
            };
        }
        if (!SCHEDULABLE_APPLICATION_STATUSES.has(input.ApplicationStatus)) {
            return {
                Allowed: false,
                Reason: 'Site visits can be scheduled while an application is under review.',
            };
        }
        if (input.TeamKind !== 'Site Visit') {
            return {
                Allowed: false,
                Reason: 'Choose a Site Visit team.',
            };
        }
        if (input.TeamStatus !== 'Active') {
            return {
                Allowed: false,
                Reason: 'Only an active Site Visit team can schedule a visit.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates scheduling a new site visit for an application and review team.
     */
    public static CanSchedule(input: {
        ApplicationStatus: ApplicationStatus;
        SiteVisitEnabled: boolean;
        TeamKind: string;
        TeamStatus: string;
        StartsAt: string;
        EndsAt: string;
        Format: string;
    }): RuleResult {
        const canAdd = SiteVisitRules.CanAddPart(input);
        if (!canAdd.Allowed) {
            return canAdd;
        }
        return validateWindowAndFormat(input.StartsAt, input.EndsAt, input.Format);
    }

    /**
     * Validates rescheduling or updating an existing site visit.
     */
    public static CanUpdate(
        visit: { Status: string },
        input: { StartsAt: string; EndsAt: string; Format: string; Status?: string },
    ): RuleResult {
        if (visit.Status === 'Completed') {
            return {
                Allowed: false,
                Reason: 'A completed site visit cannot be changed.',
            };
        }
        if (visit.Status === 'Cancelled') {
            return {
                Allowed: false,
                Reason: 'A cancelled site visit cannot be changed.',
            };
        }
        if (input.Status != null && input.Status !== 'Planned' && input.Status !== 'Confirmed') {
            return {
                Allowed: false,
                Reason: 'Choose Planned or Confirmed for a scheduled site visit.',
            };
        }
        return validateWindowAndFormat(input.StartsAt, input.EndsAt, input.Format);
    }

    /**
     * Validates marking an existing site visit as `Completed`.
     */
    public static CanComplete(visit: { Status: string }): RuleResult {
        if (visit.Status === 'Completed') {
            return {
                Allowed: false,
                Reason: 'This site visit is already completed.',
            };
        }
        if (visit.Status === 'Cancelled') {
            return {
                Allowed: false,
                Reason: 'A cancelled site visit cannot be completed.',
            };
        }
        if (visit.Status !== 'Planned' && visit.Status !== 'Confirmed') {
            return {
                Allowed: false,
                Reason: 'Only a planned or confirmed site visit can be completed.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates cancelling an existing site visit.
     */
    public static CanCancel(visit: { Status: string }): RuleResult {
        if (visit.Status === 'Cancelled') {
            return {
                Allowed: false,
                Reason: 'This site visit is already cancelled.',
            };
        }
        if (visit.Status === 'Completed') {
            return {
                Allowed: false,
                Reason: 'A completed site visit cannot be cancelled.',
            };
        }
        if (visit.Status !== 'Planned' && visit.Status !== 'Confirmed') {
            return {
                Allowed: false,
                Reason: 'Only a planned or confirmed site visit can be cancelled.',
            };
        }
        return { Allowed: true };
    }
}
