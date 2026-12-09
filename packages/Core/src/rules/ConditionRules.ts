import type { mjBizAppsCredentialingDecisionConditionEntity } from '@mj-biz-apps/credentialing-entities';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';

/** Fulfillment status of a decision condition (`Open`, `Submitted`, `Met`, `Not Met`, `Waived`). */
export type ConditionStatus = mjBizAppsCredentialingDecisionConditionEntity['Status'];

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_PREFIX_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

function normalizeDay(value: string | null | undefined): string | null {
    if (value == null) {
        return null;
    }
    const match = DATE_PREFIX_PATTERN.exec(value.trim());
    if (match == null) {
        return null;
    }
    const day = match[1];
    return ConditionRules.IsValidDueDate(day) ? day : null;
}

/**
 * Pure domain rules governing decision conditions, due dates, overdue detection, and waiving.
 */
export class ConditionRules {
    /**
     * Returns true when `condition` is still `Open` and its `DueOn` calendar day is strictly before `today` (YYYY-MM-DD).
     */
    public static IsOverdue(condition: { Status: string; DueOn: string }, today: string): boolean {
        if (condition.Status !== 'Open') {
            return false;
        }
        const dueDay = normalizeDay(condition.DueOn);
        const todayDay = normalizeDay(today);
        if (dueDay == null || todayDay == null) {
            return false;
        }
        return dueDay < todayDay;
    }

    /**
     * Validates whether a condition in `status` may be waived with `reason`.
     */
    public static CanWaive(status: string, reason: string | null | undefined): RuleResult {
        if (status === 'Waived') {
            return { Allowed: false, Reason: 'This condition is already waived.' };
        }
        if (status === 'Met' || status === 'Not Met') {
            return { Allowed: false, Reason: 'A resolved condition cannot be waived.' };
        }
        if (status !== 'Open' && status !== 'Submitted') {
            return { Allowed: false, Reason: 'Only an open or submitted condition can be waived.' };
        }
        if (RequiredTextRule.IsBlank(reason)) {
            return { Allowed: false, Reason: 'Give a reason for waiving this condition.' };
        }
        return { Allowed: true };
    }

    /**
     * Validates that `value` is a real calendar date formatted as `YYYY-MM-DD`.
     */
    public static IsValidDueDate(value: string | null | undefined): boolean {
        if (value == null) {
            return false;
        }
        const trimmed = value.trim();
        const match = DATE_ONLY_PATTERN.exec(trimmed);
        if (match == null) {
            return false;
        }
        const parsed = new Date(`${trimmed}T00:00:00.000Z`);
        if (Number.isNaN(parsed.getTime())) {
            return false;
        }
        return parsed.toISOString().slice(0, 10) === trimmed;
    }
}
