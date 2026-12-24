/** `Credentialing: Advance Committee Windows` runs on every fifth minute of the clock (metadata/record-processes). */
const SCHEDULE_MS = 5 * 60_000;
/** Longer than a check needs from building its application to its last move out of Committee. */
const BEFORE_RUN_MS = 30_000;
/** Longer than one run of the process takes. */
const AFTER_RUN_MS = 10_000;

/** How long to wait at `nowMs` so that the next {@link BEFORE_RUN_MS} hold no run of the committee schedule. */
export function CommitteeScheduleWaitMs(nowMs: number): number {
    const sinceRun = nowMs % SCHEDULE_MS;
    if (sinceRun < AFTER_RUN_MS) {
        return AFTER_RUN_MS - sinceRun;
    }
    const untilRun = SCHEDULE_MS - sinceRun;
    return untilRun <= BEFORE_RUN_MS ? untilRun + AFTER_RUN_MS : 0;
}

/**
 * Waits until MJAPI's committee schedule is not about to run. Call it before building an application at Committee
 * whose window is closed: the schedule sends such an application on by itself, under a check that means to.
 */
export async function AvoidCommitteeSchedule(): Promise<void> {
    const waitMs = CommitteeScheduleWaitMs(Date.now());
    if (waitMs > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    }
}
