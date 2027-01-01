import type { mjBizAppsCredentialingReviewObservationEntity } from '@mj-biz-apps/credentialing-entities';
import type { ReviewAudience } from './MessageRules.js';
import type { RuleResult } from './RuleResult.js';

/** Review observation author types derived from the generated ReviewObservation entity. */
export type ObservationAuthorType = mjBizAppsCredentialingReviewObservationEntity['AuthorType'];

/** Review observation types derived from the generated ReviewObservation entity. */
export type ObservationType = mjBizAppsCredentialingReviewObservationEntity['ObservationType'];

/** Review observation severity values derived from the generated ReviewObservation entity. */
export type ObservationSeverity = mjBizAppsCredentialingReviewObservationEntity['Severity'];

/** Review observation lane values derived from the generated ReviewObservation entity. */
export type ObservationLane = mjBizAppsCredentialingReviewObservationEntity['Lane'];

/** Review observation status values derived from the generated ReviewObservation entity. */
export type ObservationStatus = mjBizAppsCredentialingReviewObservationEntity['Status'];

/** Agent verdict values derived from the generated ReviewObservation entity. */
export type AgentVerdict = NonNullable<mjBizAppsCredentialingReviewObservationEntity['Verdict']>;

/** Deterministic routing output for one AI verdict row. */
export interface RoutedObservation {
    Type: ObservationType;
    Severity: ObservationSeverity;
    Lane: ObservationLane;
}

const VERDICT_ROUTES: Readonly<Record<AgentVerdict, RoutedObservation>> = {
    Met: { Type: 'Comment', Severity: 'Low', Lane: 'Internal' },
    Deficient: { Type: 'Finding', Severity: 'Medium', Lane: 'Internal' },
    Unreadable: { Type: 'Finding', Severity: 'Medium', Lane: 'Internal' },
    Discrepancy: { Type: 'Discrepancy', Severity: 'Medium', Lane: 'Internal' },
    'Injection Attempt': { Type: 'Flag', Severity: 'High', Lane: 'Internal' },
};

/**
 * Pure domain rules governing AI verdict routing, observation replies, visibility, resolution, and supersession scope.
 */
export class ObservationRules {
    /** Fixed body for the applicant-visible board-action flag (asserts no defect). */
    public static readonly BoardActionBody =
        "This item may need your governing body's attention.";

    /**
     * Routes an AI agent verdict and board-action flag to deterministic observation type, severity, and lane rows.
     */
    public static Route(verdict: AgentVerdict, boardAction: boolean): RoutedObservation[] {
        const rows: RoutedObservation[] = [{ ...VERDICT_ROUTES[verdict] }];
        if (boardAction) {
            rows.push({ Type: 'Flag', Severity: 'Low', Lane: 'With Applicant' });
        }
        return rows;
    }

    /**
     * Validates whether an audience member may reply to a parent observation (one level deep, inheriting lane).
     */
    public static CanReply(
        parent: { ParentObservationID: string | null; Lane: ObservationLane; IsImported: boolean },
        author: ReviewAudience
    ): RuleResult {
        if (parent.IsImported) {
            return { Allowed: false, Reason: 'Imported observations cannot be replied to.' };
        }
        if (parent.ParentObservationID != null) {
            return { Allowed: false, Reason: 'Replies cannot be nested more than one level.' };
        }
        if (author === 'Applicant') {
            return { Allowed: false, Reason: 'Applicants cannot reply to review observations.' };
        }
        if (author !== 'Staff' && author !== 'Reviewer') {
            return {
                Allowed: false,
                Reason: 'Only staff and assigned reviewers can reply to observations.',
            };
        }
        if (author === 'Reviewer' && parent.Lane === 'With Applicant') {
            return {
                Allowed: false,
                Reason: 'Use the conversation to write to the applicant.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Returns true when a reviewer may see the observation under the version's rollout flag.
     */
    public static VisibleToReviewer(
        observation: { AuthorType: ObservationAuthorType },
        version: { AgentObservationsVisibleToReviewers: boolean }
    ): boolean {
        if (observation.AuthorType === 'Agent') {
            return version.AgentObservationsVisibleToReviewers;
        }
        return true;
    }

    /**
     * Validates whether an observation may be marked Resolved by the given audience.
     */
    public static CanResolve(
        observation: { Status: ObservationStatus; IsAutomatedResult: boolean; IsImported: boolean },
        by: ReviewAudience
    ): RuleResult {
        if (by !== 'Staff' && by !== 'Reviewer') {
            return {
                Allowed: false,
                Reason: 'Only staff and assigned reviewers can resolve observations.',
            };
        }
        if (observation.IsImported) {
            return { Allowed: false, Reason: 'Imported observations cannot be resolved.' };
        }
        if (observation.IsAutomatedResult) {
            return {
                Allowed: false,
                Reason: "Automated results cannot be resolved directly; lower the standard's mode on the Trust screen.",
            };
        }
        if (observation.Status === 'Resolved') {
            return { Allowed: false, Reason: 'This observation is already resolved.' };
        }
        return { Allowed: true };
    }

    /**
     * Computes the deterministic supersession scope key isolating application, standard, agent, and evaluation lane.
     */
    public static SupersedeScope(row: {
        ApplicationID: string;
        StandardID: string | null;
        AgentName: string | null;
        EvaluationRunID: string | null;
    }): string {
        const app = row.ApplicationID.trim().toLowerCase();
        const std = row.StandardID != null ? row.StandardID.trim().toLowerCase() : '';
        const agent = row.AgentName != null ? row.AgentName.trim() : '';
        const evalLane =
            row.EvaluationRunID != null ? row.EvaluationRunID.trim().toLowerCase() : 'prod';
        return `${app}|${std}|${agent}|${evalLane}`;
    }
}
