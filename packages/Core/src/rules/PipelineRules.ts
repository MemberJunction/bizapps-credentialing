import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { DecisionStatus } from './DecisionRules.js';

/** Primary stage action surfaced on a Pipeline row. */
export type PipelineAction =
    | 'Start review'
    | 'Assign reviewers'
    | 'Send to site visit'
    | 'Move to team report'
    | 'Open response window'
    | 'Send to committee'
    | 'Resolve follow-up'
    | 'Draft decision'
    | 'Record decision'
    | 'Send to executive'
    | 'Close';

/** Maximum characters accepted in a Pipeline search string (NFR-1.6). */
export const PIPELINE_SEARCH_MAX_LENGTH = 100;

/** Refusal returned when Pipeline search input fails character or length validation. */
export const INVALID_PIPELINE_SEARCH_REASON =
    "Search may contain only letters, digits, spaces, and -'.& (up to 100 characters).";

const ALLOWED_SEARCH_PATTERN = /^[\p{L}\p{N} \-'.&]{1,100}$/u;
const CONTROL_WHITESPACE_PATTERN = /[\r\n\t\v\f]/;

/**
 * Pure domain rules for Staff Pipeline search validation and stage action projection.
 */
export class PipelineRules {
    /**
     * Validates a Pipeline search string before any database query runs (NFR-1.6).
     * Accepts empty/blank (ASCII space only) as no filter; otherwise allows only letters, digits,
     * spaces, and `-'.&` up to 100 characters.
     */
    public static ValidateSearch(
        search: string | null | undefined,
    ): { Allowed: true; Search: string | null } | { Allowed: false; Reason: string } {
        if (search == null || search.length === 0) {
            return { Allowed: true, Search: null };
        }
        if (CONTROL_WHITESPACE_PATTERN.test(search)) {
            return { Allowed: false, Reason: INVALID_PIPELINE_SEARCH_REASON };
        }
        const trimmed = search.trim();
        if (trimmed.length === 0) {
            return { Allowed: true, Search: null };
        }
        if (trimmed.length > PIPELINE_SEARCH_MAX_LENGTH || !ALLOWED_SEARCH_PATTERN.test(trimmed)) {
            return { Allowed: false, Reason: INVALID_PIPELINE_SEARCH_REASON };
        }
        return { Allowed: true, Search: trimmed };
    }

    /**
     * Returns the single primary action offered for an application at `status` in the Pipeline
     * ledger.
     */
    public static PrimaryAction(
        status: ApplicationStatus,
        counts?: {
            ReviewersAssigned?: number;
            ReviewersTarget?: number;
            DecisionStatus?: DecisionStatus | null;
            CanLeaveDraft?: boolean;
            RequiresExecutiveApproval?: boolean;
            NextStage?: ApplicationStatus | null;
        },
    ): PipelineAction | null {
        switch (status) {
            case 'Submitted':
            case 'Screening':
                return 'Start review';
            case 'In Review':
                if (
                    counts != null &&
                    (counts.ReviewersTarget ?? 0) > 0 &&
                    (counts.ReviewersAssigned ?? 0) < (counts.ReviewersTarget ?? 0)
                ) {
                    return 'Assign reviewers';
                }
                return PipelineRules.advanceActionForTarget(counts?.NextStage ?? 'Committee');
            case 'Site Visit':
            case 'Team Report':
            case 'Response to Report':
                return counts?.NextStage != null ? PipelineRules.advanceActionForTarget(counts.NextStage) : null;
            case 'Committee':
                if (counts?.DecisionStatus === 'Draft' && counts.CanLeaveDraft === true) {
                    return counts.RequiresExecutiveApproval === true ? 'Send to executive' : 'Record decision';
                }
                if (counts?.DecisionStatus == null || counts.DecisionStatus === 'Draft') {
                    return 'Draft decision';
                }
                return null;
            case 'Executive Sign-Off':
                if (counts?.DecisionStatus === 'Draft') {
                    return counts.CanLeaveDraft === true && counts.RequiresExecutiveApproval === true
                        ? 'Send to executive'
                        : 'Draft decision';
                }
                return null;
            case 'Decided':
                return 'Close';
            default:
                return null;
        }
    }

    /**
     * Returns the next stage targeted by the Pipeline's advance primary action for `status`,
     * or `null` when `AdvanceApplication` does not advance out of `status`.
     */
    public static AdvanceTarget(
        status: ApplicationStatus,
        requiresScreening: boolean,
        nextStage?: ApplicationStatus | null,
    ): ApplicationStatus | null {
        if (nextStage !== undefined) {
            return nextStage;
        }
        switch (status) {
            case 'Submitted':
                return requiresScreening ? 'Screening' : 'In Review';
            case 'Screening':
                return 'In Review';
            case 'In Review':
                return 'Committee';
            default:
                return null;
        }
    }

    private static advanceActionForTarget(target: ApplicationStatus): PipelineAction | null {
        switch (target) {
            case 'Site Visit':
                return 'Send to site visit';
            case 'Team Report':
                return 'Move to team report';
            case 'Response to Report':
                return 'Open response window';
            case 'Committee':
                return 'Send to committee';
            case 'Decided':
                return 'Resolve follow-up';
            default:
                return null;
        }
    }
}
