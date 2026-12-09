import type { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';

/** How an oral board meets, derived from the generated `OralBoardSession` entity (the same values as a site visit's). */
export type OralBoardSessionFormat = mjBizAppsCredentialingOralBoardSessionEntity['Format'];

/** Lifecycle status of an oral board session, derived from the generated `OralBoardSession` entity. */
export type OralBoardSessionStatus = mjBizAppsCredentialingOralBoardSessionEntity['Status'];

/** Valid oral board session formats. */
export const ORAL_BOARD_SESSION_FORMATS: readonly OralBoardSessionFormat[] = ['On Site', 'Virtual', 'Hybrid'];

/** Valid oral board session statuses. */
export const ORAL_BOARD_SESSION_STATUSES: readonly OralBoardSessionStatus[] = ['Scheduled', 'Completed', 'Cancelled'];

/** The application statuses in which a review team works, and so in which its board can sit. */
const SCHEDULABLE_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
]);

function validateWindowAndFormat(startsAt: string, endsAt: string, format: string): RuleResult {
    const startTrimmed = startsAt.trim();
    const endTrimmed = endsAt.trim();
    const starts = startTrimmed.length > 0 ? new Date(startTrimmed) : new Date(Number.NaN);
    const ends = endTrimmed.length > 0 ? new Date(endTrimmed) : new Date(Number.NaN);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
        return { Allowed: false, Reason: 'Give valid start and end times for the session.' };
    }
    if (ends.getTime() <= starts.getTime()) {
        return { Allowed: false, Reason: 'The session must end after it starts.' };
    }
    if (!ORAL_BOARD_SESSION_FORMATS.some((f) => f === format)) {
        return { Allowed: false, Reason: 'Choose On Site, Virtual, or Hybrid.' };
    }
    return { Allowed: true };
}

/**
 * Pure domain rules for scheduling, moving and cancelling an oral board session: the sitting of an Oral Board review
 * team, as a site visit is the sitting of a Site Visit team.
 */
export class OralBoardSessionRules {
    /** Validates scheduling a new session of a review team on an application. */
    public static CanSchedule(input: {
        ApplicationStatus: ApplicationStatus;
        TeamKind: string;
        TeamStatus: string;
        StartsAt: string;
        EndsAt: string;
        Format: string;
    }): RuleResult {
        if (!SCHEDULABLE_APPLICATION_STATUSES.has(input.ApplicationStatus)) {
            return {
                Allowed: false,
                Reason: 'Oral board sessions can be scheduled while an application is under review.',
            };
        }
        if (input.TeamKind !== 'Oral Board') {
            return { Allowed: false, Reason: 'Choose an Oral Board team.' };
        }
        if (input.TeamStatus !== 'Active') {
            return { Allowed: false, Reason: 'Only an active Oral Board team can hold a session.' };
        }
        return validateWindowAndFormat(input.StartsAt, input.EndsAt, input.Format);
    }

    /** Validates moving a session to new times, format, location or agenda. */
    public static CanUpdate(session: { Status: string }, input: { StartsAt: string; EndsAt: string; Format: string }): RuleResult {
        if (session.Status === 'Completed') {
            return { Allowed: false, Reason: 'A completed oral board session cannot be changed.' };
        }
        if (session.Status === 'Cancelled') {
            return { Allowed: false, Reason: 'A cancelled oral board session cannot be changed.' };
        }
        return validateWindowAndFormat(input.StartsAt, input.EndsAt, input.Format);
    }

    /** Validates cancelling a session. */
    public static CanCancel(session: { Status: string }): RuleResult {
        if (session.Status === 'Cancelled') {
            return { Allowed: false, Reason: 'This oral board session is already cancelled.' };
        }
        if (session.Status === 'Completed') {
            return { Allowed: false, Reason: 'A completed oral board session cannot be cancelled.' };
        }
        if (session.Status !== 'Scheduled') {
            return { Allowed: false, Reason: 'Only a scheduled oral board session can be cancelled.' };
        }
        return { Allowed: true };
    }
}
