import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';
import { StagePlanRules, type ApplicationKind, type StagePlan } from './StagePlanRules.js';
import type { VersionStatus } from './VersionLifecycleRules.js';

/** Lifecycle status values derived from the generated Application entity. */
export type ApplicationStatus = mjBizAppsCredentialingApplicationEntity['Status'];

/** Who is performing an application lifecycle action. */
export type ApplicationActor = 'Applicant' | 'Staff' | 'System';

const TERMINAL_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Decided',
    'Closed',
    'Withdrawn',
]);

const STAFF_WITHDRAWABLE_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
]);

const APPLICANT_WITHDRAWABLE_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
]);

/**
 * Pure domain rules governing application lifecycle transitions, withdrawal, and starting new applications.
 */
export class ApplicationLifecycleRules {
    /** True when an application is still active (not Decided, Closed, or Withdrawn). */
    public static IsLive(status: ApplicationStatus): boolean {
        return !TERMINAL_STATUSES.has(status);
    }

    /**
     * Validates a workflow status transition for the given actor and version stage plan.
     */
    public static CanTransition(
        from: ApplicationStatus,
        to: ApplicationStatus,
        actor: ApplicationActor,
        plan: StagePlan,
        kind: ApplicationKind,
        followUpRequiresCommittee: boolean
    ): RuleResult {
        if (
            ApplicationLifecycleRules.isTransitionAllowed(
                from,
                to,
                actor,
                plan,
                kind,
                followUpRequiresCommittee
            )
        ) {
            return { Allowed: true };
        }
        return {
            Allowed: false,
            Reason: `An application cannot move from ${from} to ${to}.`,
        };
    }

    /**
     * Actor-free check of whether `from -> to` is a legal status transition under the stage plan,
     * covering forward moves, `Draft -> Submitted`, `In Review <-> Info Requested`, withdrawal from
     * any live stage, and `Decided -> Closed`.
     */
    public static IsLegalEdge(
        from: ApplicationStatus,
        to: ApplicationStatus,
        plan: StagePlan,
        kind: ApplicationKind,
        followUpRequiresCommittee: boolean
    ): boolean {
        if (to === 'Withdrawn') {
            return ApplicationLifecycleRules.IsLive(from);
        }
        if (from === 'Draft' && to === 'Submitted') {
            return true;
        }
        if (
            (from === 'In Review' && to === 'Info Requested') ||
            (from === 'Info Requested' && to === 'In Review')
        ) {
            return true;
        }
        if (from === 'Decided' && to === 'Closed') {
            return true;
        }
        return StagePlanRules.Next(from, plan, kind, followUpRequiresCommittee) === to;
    }

    /**
     * Validates whether the given actor may withdraw an application from `from` with `reason`.
     */
    public static CanWithdraw(
        from: ApplicationStatus,
        actor: ApplicationActor,
        reason: string | null
    ): RuleResult {
        if (actor === 'System') {
            return {
                Allowed: false,
                Reason: 'Only a person can withdraw an application.',
            };
        }
        const allowedStatuses =
            actor === 'Staff' ? STAFF_WITHDRAWABLE_STATUSES : APPLICANT_WITHDRAWABLE_STATUSES;
        if (!allowedStatuses.has(from)) {
            return {
                Allowed: false,
                Reason: 'This application can no longer be withdrawn.',
            };
        }
        if (RequiredTextRule.IsBlank(reason)) {
            return {
                Allowed: false,
                Reason: 'Give the reason for withdrawing.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a subject may start a new application on a program version.
     * Only a live Initial or Renewal blocks another Initial or Renewal; follow-up kinds never block
     * and are never blocked by open applications.
     */
    public static CanStart(
        existing: readonly { Status: ApplicationStatus; IsHistorical: boolean; Kind: ApplicationKind }[],
        versionStatus: VersionStatus,
        programSubjectType: string,
        subjectType: string,
        kind: ApplicationKind
    ): RuleResult {
        if (versionStatus !== 'Active') {
            return {
                Allowed: false,
                Reason: 'Applications can be started only on an active version.',
            };
        }
        if (programSubjectType !== subjectType) {
            return {
                Allowed: false,
                Reason: `This program credentials ${programSubjectType} subjects.`,
            };
        }
        if (!StagePlanRules.IsFollowUpKind(kind)) {
            const hasOpenPrimary = existing.some(
                (app) =>
                    !app.IsHistorical &&
                    ApplicationLifecycleRules.IsLive(app.Status) &&
                    !StagePlanRules.IsFollowUpKind(app.Kind)
            );
            if (hasOpenPrimary) {
                return {
                    Allowed: false,
                    Reason: 'This subject already has an open application on this version.',
                };
            }
        }
        return { Allowed: true };
    }

    private static isTransitionAllowed(
        from: ApplicationStatus,
        to: ApplicationStatus,
        actor: ApplicationActor,
        plan: StagePlan,
        kind: ApplicationKind,
        followUpRequiresCommittee: boolean
    ): boolean {
        if (from === 'Draft' && to === 'Submitted') {
            return actor === 'Applicant';
        }
        if (actor === 'System') {
            return (
                from === 'Committee' &&
                to === 'Executive Sign-Off' &&
                StagePlanRules.Next(from, plan, kind, followUpRequiresCommittee) === to
            );
        }
        if (actor !== 'Staff') {
            return false;
        }
        if (
            (from === 'In Review' && to === 'Info Requested') ||
            (from === 'Info Requested' && to === 'In Review')
        ) {
            return true;
        }
        return StagePlanRules.Next(from, plan, kind, followUpRequiresCommittee) === to;
    }
}
