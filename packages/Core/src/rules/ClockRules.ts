import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';

/**
 * Pure domain rules governing application review-clock elapsed time and information-request pauses.
 */
export class ClockRules {
    /**
     * Computes running review clock milliseconds between `submittedAt` and `until`, excluding all pauses.
     */
    public static RunningMilliseconds(
        submittedAt: Date,
        until: Date,
        pauses: readonly { PausedAt: Date; ResumedAt: Date | null }[]
    ): number {
        const startMs = submittedAt.getTime();
        const endMs = until.getTime();
        if (endMs <= startMs) {
            return 0;
        }

        const intervals = ClockRules.clipAndSortPauses(pauses, startMs, endMs);
        const pausedMs = ClockRules.sumMergedIntervals(intervals);
        return Math.max(0, endMs - startMs - pausedMs);
    }

    /**
     * Validates whether staff may pause the review clock for an information request.
     */
    public static CanPause(
        status: ApplicationStatus,
        openPause: boolean,
        reason: string | null
    ): RuleResult {
        if (status !== 'In Review') {
            return {
                Allowed: false,
                Reason: 'Information can be requested only while an application is In Review.',
            };
        }
        if (openPause) {
            return {
                Allowed: false,
                Reason: 'An information request is already open for this application.',
            };
        }
        if (RequiredTextRule.IsBlank(reason)) {
            return { Allowed: false, Reason: 'Say what information is needed.' };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether staff may resume the review clock from Info Requested.
     */
    public static CanResume(status: ApplicationStatus, openPause: boolean): RuleResult {
        if (status !== 'Info Requested') {
            return {
                Allowed: false,
                Reason: 'Review can be resumed only from Info Requested.',
            };
        }
        if (!openPause) {
            return {
                Allowed: false,
                Reason: 'There is no open information request to resume from.',
            };
        }
        return { Allowed: true };
    }

    private static clipAndSortPauses(
        pauses: readonly { PausedAt: Date; ResumedAt: Date | null }[],
        startMs: number,
        endMs: number
    ): Array<{ Start: number; End: number }> {
        const intervals: Array<{ Start: number; End: number }> = [];
        for (const pause of pauses) {
            const pStart = Math.max(startMs, pause.PausedAt.getTime());
            const pEnd = Math.min(endMs, pause.ResumedAt != null ? pause.ResumedAt.getTime() : endMs);
            if (pEnd > pStart) {
                intervals.push({ Start: pStart, End: pEnd });
            }
        }
        intervals.sort((a, b) => a.Start - b.Start || a.End - b.End);
        return intervals;
    }

    private static sumMergedIntervals(intervals: readonly { Start: number; End: number }[]): number {
        let total = 0;
        let currentStart = -1;
        let currentEnd = -1;
        for (const interval of intervals) {
            if (currentEnd < 0) {
                currentStart = interval.Start;
                currentEnd = interval.End;
            } else if (interval.Start <= currentEnd) {
                currentEnd = Math.max(currentEnd, interval.End);
            } else {
                total += currentEnd - currentStart;
                currentStart = interval.Start;
                currentEnd = interval.End;
            }
        }
        if (currentEnd >= 0) {
            total += currentEnd - currentStart;
        }
        return total;
    }
}
