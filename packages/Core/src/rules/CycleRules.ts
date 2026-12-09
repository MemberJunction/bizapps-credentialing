import type { mjBizAppsCredentialingCycleEntity } from '@mj-biz-apps/credentialing-entities';
import type { RuleResult } from './RuleResult.js';
import { VersionSettingsRules } from './VersionSettingsRules.js';

/** Cycle lifecycle status values derived from the generated Cycle entity. */
export type CycleStatus = mjBizAppsCredentialingCycleEntity['Status'];

const DAY_MS = 86_400_000;

/**
 * Pure domain rules governing credential renewal windows, cycle opening, and expiry reminders.
 */
export class CycleRules {
    /**
     * Computes the renewal cycle window in UTC dates: opens `leadDays` before expiry,
     * never before the day after issue, and closes on expiry.
     */
    public static Window(
        expiresOn: Date,
        leadDays: number,
        issuedOn: Date
    ): { OpensOn: Date; ClosesOn: Date } {
        const expiryDayMs = CycleRules.utcDayStartMs(expiresOn);
        const issueDayMs = CycleRules.utcDayStartMs(issuedOn);
        const idealOpenMs = expiryDayMs - leadDays * DAY_MS;
        const dayAfterIssueMs = issueDayMs + DAY_MS;
        const opensOnMs = Math.min(expiryDayMs, Math.max(idealOpenMs, dayAfterIssueMs));
        return {
            OpensOn: new Date(opensOnMs),
            ClosesOn: new Date(expiryDayMs),
        };
    }

    /**
     * Returns true when a Pending cycle's window has opened as of `today` (UTC date).
     */
    public static Due(cycle: { Status: CycleStatus; WindowOpensOn: Date }, today: Date): boolean {
        if (cycle.Status !== 'Pending') {
            return false;
        }
        return CycleRules.utcDayStartMs(today) >= CycleRules.utcDayStartMs(cycle.WindowOpensOn);
    }

    /**
     * Returns the largest unsent reminder lead (in days before expiry) whose date has arrived on or before
     * `expiresOn`, or null when no reminder is due.
     */
    public static ReminderDue(
        expiresOn: Date,
        today: Date,
        leadDays: readonly number[],
        lastSent: number | null
    ): number | null {
        const todayMs = CycleRules.utcDayStartMs(today);
        const expiryMs = CycleRules.utcDayStartMs(expiresOn);
        if (todayMs > expiryMs) {
            return null;
        }
        const daysRemaining = Math.round((expiryMs - todayMs) / DAY_MS);
        const eligible = leadDays
            .filter(
                (lead) =>
                    Number.isInteger(lead) &&
                    lead >= 1 &&
                    daysRemaining <= lead &&
                    (lastSent == null || lead < lastSent)
            )
            .sort((a, b) => b - a);
        return eligible.length > 0 ? eligible[0] : null;
    }

    /**
     * The one reminder the renewal sweep sends on `today`: the nearest lead that is due and unsent
     * ({@link ReminderDue} applied until nothing is left), so a credential first seen with 20 days left
     * gets its 30-day reminder only, not the 90-day one an hour before it. Null when none is due.
     */
    public static ReminderToSend(
        expiresOn: Date,
        today: Date,
        leadDays: readonly number[],
        lastSent: number | null
    ): number | null {
        let chosen: number | null = null;
        let next = CycleRules.ReminderDue(expiresOn, today, leadDays, lastSent);
        while (next != null) {
            chosen = next;
            next = CycleRules.ReminderDue(expiresOn, today, leadDays, chosen);
        }
        return chosen;
    }

    /**
     * Validates and parses a comma-separated list of positive integer reminder lead days.
     */
    public static ParseLeadDays(text: string): RuleResult & { Days?: number[] } {
        const basicCheck = VersionSettingsRules.CheckReminderLeadDays(text);
        if (!basicCheck.Allowed) {
            return basicCheck;
        }
        const parts = text.trim().split(',');
        const parsed: number[] = [];
        for (const part of parts) {
            if (part.length === 0) {
                return {
                    Allowed: false,
                    Reason: 'Enter comma-separated whole days (for example, 90,30).',
                };
            }
            const days = Number.parseInt(part, 10);
            if (!Number.isFinite(days) || days < 1) {
                return {
                    Allowed: false,
                    Reason: 'Each expiry reminder lead day must be at least 1.',
                };
            }
            parsed.push(days);
        }
        const uniqueSorted = [...new Set(parsed)].sort((a, b) => b - a);
        return { Allowed: true, Days: uniqueSorted };
    }

    private static utcDayStartMs(date: Date): number {
        return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    }
}
