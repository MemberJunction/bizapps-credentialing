import { LogError, RemoteOperationError, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    OPERATION_REFUSED,
    REVIEW_RUN_KIND_NOT_AVAILABLE_REASON,
    RUN_APPLICATION_NOT_IN_REVIEW_NOTE,
    RUN_FAILED_FINAL_NOTE,
    RUN_FAILED_RETRY_NOTE,
    RefusedFindingsNote,
    StandardsCapNote,
} from '@mj-biz-apps/credentialing-core';
import type { ConversationReplier, EquivalenceJudge, ReviewerAnswer, StandardsReviewer } from '../services/CredentialingServices.js';
import { DrainCutoff, DrainSelection, PostSwitchIDs } from '../queue/LiveWork.js';
import {
    ReviewRunPlanning,
    type DrainCandidate,
    type ReviewRunData,
    type ReviewRunPatch,
    type ReviewRunRecord,
    type ReviewRunRequest,
    type RunCandidate,
    type RunLockScope,
    type RunStandard,
} from './ReviewRunData.js';

/** What one `DrainOnce` did, summed over its passes. */
export interface RunDrainCounts {
    Claimed: number;
    Completed: number;
    Failed: number;
    /** Runs whose claim another worker took while this one worked; nothing more was committed. */
    Lost: number;
}

/** Test seams. Every field is read when it is needed, so a test may set it at any time. */
export interface ReviewRunQueueSeams {
    /** Awaited before a standard's packet is built and its model call made. */
    BeforeStandard?: (runID: string, standardID: string) => Promise<void>;
    /** Awaited after the model answered and before the standard's commit transaction (before any lock). */
    BeforeCommit?: (runID: string, standardID: string) => Promise<void>;
    /** The queue's clock; the real time when unset. */
    Now?: () => Date;
    /** When set, the queue sees only the runs of these applications (a check's own scratch applications). */
    OnlyApplicationIDs?: readonly string[];
    /** Overrides `ReviewRunLimits.RetrySpacingMinutes` (a check sets 0; the spacing is unit-tested). */
    RetrySpacingMinutes?: number;
    /**
     * Stands in for the switch marker (checks only): runs created before it are the drain-only sweep's. A check
     * that drains its own runs in-process (their messages held back) sets it to a time after them.
     */
    SwitchedAt?: () => Date;
}

/** What the work queue says about one delivery of a run's message (`WorkContext`). */
export interface RunDelivery {
    /**
     * 1-based. Informational only: a delivery's count also rises on deliveries that did no work (one that waited
     * out another worker's live claim), so whether a claim is taken over and whether an attempt is the run's last
     * are decided from the run's own claim age and `Attempts`, never from this.
     */
    Attempt: number;
    /** The subscription's `MaxAttempts` (informational, see `Attempt`). */
    MaxAttempts: number;
    /** True once the queue asked the handler to stop (lease lost, cancel, shutdown). */
    Aborted?: () => boolean;
}

/** What one delivery of a run's message did; the handler maps it onto the queue's outcome. */
export type RunDeliveryResult =
    /** The run ended on this delivery (`Failed` and `Could Not Run` as final as today). */
    | { Kind: 'Done'; Status: 'Complete' | 'Failed' | 'Could Not Run' }
    /** The attempt failed and attempts are left: the run waits, claimable, for the queue to deliver again. */
    | { Kind: 'Retry'; Reason: string; DelaySeconds: number }
    /**
     * Nothing to do: the run is gone or already ended (a redelivered message), another run of the application
     * holds it back (that run wakes it when it stops), or another worker took the claim meanwhile.
     */
    | { Kind: 'NoOp'; Reason: 'Missing' | 'Finished' | 'Waiting' | 'Lost' };

/** The queue's limits (`ReviewRunQueue.StaleAfterMinutes`, `MaxAttempts`, `MaxStandardsPerRun`, `RetrySpacingMinutes`). */
export interface ReviewRunLimits {
    StaleAfterMinutes: number;
    MaxAttempts: number;
    MaxStandardsPerRun: number;
    RetrySpacingMinutes: number;
}

/** What a worker needs; the server's come from `CredentialingServices`, the unit tests' from memory. */
export interface ReviewRunWorkerOptions {
    Data: ReviewRunData;
    Reviewer: () => StandardsReviewer;
    EquivalenceJudge?: () => EquivalenceJudge | null;
    /** The assistant that answers `Reply` runs; null when none is registered. */
    Replier?: () => ConversationReplier | null;
    /** The user the model calls run as (the system user on the server). */
    ContextUser: () => UserInfo;
    NewClaimID: () => string;
    Seams: ReviewRunQueueSeams;
    Limits: ReviewRunLimits;
}

/** A claim this worker holds. */
interface Claim {
    ClaimID: string;
    Run: ReviewRunRecord;
    Reviewable: boolean;
    /** This attempt is the run's last: a failure ends it `Failed` instead of leaving it to be tried again. */
    Final: boolean;
    /** The switch to the work queue, or null: runs created at or after it are woken by message. */
    SwitchedAt: Date | null;
}

type ClaimOutcome = { Kind: 'Claimed'; Claim: Claim } | { Kind: 'GaveUp' } | { Kind: 'Skipped' };

/** How a delivery's claim went. */
type DeliveredClaim =
    | { Kind: 'Claimed'; Claim: Claim }
    | { Kind: 'GaveUp' }
    | { Kind: 'NoOp'; Reason: 'Missing' | 'Finished' | 'Waiting' }
    | { Kind: 'Held'; DelaySeconds: number };

/** How a claimed run's attempt ended; `Retrying` is a failed attempt that leaves the run to be tried again. */
type RunEnd = 'Complete' | 'Failed' | 'Retrying' | 'Could Not Run' | 'Lost';

/** How a run's work ended. */
type WorkEnd =
    | { Kind: 'Done'; CapNote: string | null }
    | { Kind: 'Lost' }
    | { Kind: 'Retry' }
    | { Kind: 'CouldNotRun'; Reason: string }
    | { Kind: 'NotInReview' };

function zeroCounts(): RunDrainCounts {
    return { Claimed: 0, Completed: 0, Failed: 0, Lost: 0 };
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function limitNote(note: string | null): string | null {
    return note == null ? null : note.slice(0, 500);
}

/**
 * The review run queue of one process (plan Task 8; on MJ's work queue since Task 40). A claim is an entity
 * save under the subject's and the application's locks after a re-read; the claim ID fences every later
 * write; model calls run outside any transaction; each standard commits in one short transaction
 * conditioned on the claim, which also inserts the standard's checkpoint and renews the claim; a
 * taken-over run resumes from its checkpoints.
 *
 * Two ways in, one body of work:
 *
 * - {@link Deliver}: the `credentialing.review-runs` handler's, one run per message. The queue owns the
 *   retry: a failed attempt leaves the run `Failed` and unfinished (claimable by the next delivery) and
 *   answers `Retry` with `RetrySpacingMinutes` × attempts; the last attempt ends it `Failed` as before.
 * - {@link DrainOnce} / {@link Sweep}: drain-only, for runs created before the switch marker (they have no
 *   message), with the old requeue rules; single-flight.
 */
export class ReviewRunWorker {
    private running: Promise<RunDrainCounts> | null = null;
    private again = false;
    private sweeping: Promise<void> | null = null;

    public constructor(private readonly options: ReviewRunWorkerOptions) {}

    /** Enqueues a run under the application's lock (see `ReviewRunPlanning.DecideEnqueue`). */
    public Enqueue(request: ReviewRunRequest): Promise<{ ReviewRunID: string; AlreadyQueued: boolean }> {
        return this.options.Data.UnderApplicationLock(request.ApplicationID, (scope) => EnqueueUnderLock(scope, request));
    }

    /**
     * Claims and runs every candidate. A call that arrives while a drain runs sets a "run again" flag and
     * returns the running drain's promise; the drain loops while the flag is set or a pass claimed a run
     * (a run enqueued behind a running one becomes claimable when that one ends).
     */
    public DrainOnce(): Promise<RunDrainCounts> {
        if (this.running != null) {
            this.again = true;
            return this.running;
        }
        this.running = this.drainLoop();
        return this.running;
    }

    /**
     * Runs one delivery of `candidate`'s message. Under the application's lock the run is re-read and claimed
     * when it may run now; a redelivered message for a run that already ended does nothing. A claim another
     * worker holds is taken over only once it is stale (`StaleAfterMinutes`; the claim is renewed after every
     * standard, so a live worker's never is); until then the delivery waits it out. A run another run holds back
     * is left to be woken by that run. The attempt is the run's last when the run's own `Attempts` reach
     * `MaxAttempts`; a message whose deliveries run out first is dead-lettered with the run still owed, and the
     * sweep's safety net works it once no live message names it.
     */
    public async Deliver(candidate: RunCandidate, delivery: RunDelivery): Promise<RunDeliveryResult> {
        const switchedAt = await this.switchedAt();
        const claimed = await this.claimDelivered(candidate, delivery, switchedAt);
        if (claimed.Kind === 'NoOp') {
            return { Kind: 'NoOp', Reason: claimed.Reason };
        }
        if (claimed.Kind === 'GaveUp') {
            return { Kind: 'Done', Status: 'Failed' };
        }
        if (claimed.Kind === 'Held') {
            return { Kind: 'Retry', Reason: 'Another worker holds a live claim on this run.', DelaySeconds: claimed.DelaySeconds };
        }
        const end = await this.runClaimed(claimed.Claim, delivery.Aborted);
        if (end === 'Lost') {
            return { Kind: 'NoOp', Reason: 'Lost' };
        }
        if (end === 'Retrying') {
            return { Kind: 'Retry', Reason: RUN_FAILED_RETRY_NOTE, DelaySeconds: this.retrySpacingMinutes() * 60 * claimed.Claim.Run.Attempts };
        }
        return { Kind: 'Done', Status: end };
    }

    /** The queue's sweep step: the requeue rules, then the drain. A sweep that arrives while one runs gets that one. */
    public Sweep(atBoot: boolean): Promise<void> {
        if (this.sweeping != null) {
            return this.sweeping;
        }
        const run = this.sweepOnce(atBoot).finally(() => {
            this.sweeping = null;
        });
        this.sweeping = run;
        return run;
    }

    private async sweepOnce(atBoot: boolean): Promise<void> {
        try {
            await this.requeue(atBoot);
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: the requeue step failed: ${errorText(err)}`);
        }
        await this.DrainOnce();
    }

    private async drainLoop(): Promise<RunDrainCounts> {
        const total = zeroCounts();
        try {
            for (;;) {
                this.again = false;
                const pass = await this.drainPass();
                total.Claimed += pass.Claimed;
                total.Completed += pass.Completed;
                total.Failed += pass.Failed;
                total.Lost += pass.Lost;
                if (!this.again && pass.Claimed === 0) {
                    return total;
                }
            }
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: the drain stopped: ${errorText(err)}`);
            return total;
        } finally {
            this.running = null;
        }
    }

    private async drainPass(): Promise<RunDrainCounts> {
        const counts = zeroCounts();
        const switchedAt = await this.switchedAt();
        const found = await this.options.Data.FindCandidates(this.staleBefore(), this.options.Seams.OnlyApplicationIDs ?? null, DrainCutoff(switchedAt, this.now()));
        const candidates = await this.drainable(found, switchedAt);
        for (const candidate of candidates) {
            await this.processCandidate(candidate, counts, switchedAt);
        }
        return counts;
    }

    private async processCandidate(candidate: RunCandidate, counts: RunDrainCounts, switchedAt: Date | null): Promise<void> {
        let claimed: ClaimOutcome;
        try {
            claimed = await this.claim(candidate, switchedAt);
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: claiming run ${candidate.ID} failed: ${errorText(err)}`);
            return;
        }
        if (claimed.Kind === 'GaveUp') {
            counts.Failed++;
            return;
        }
        if (claimed.Kind === 'Skipped') {
            return;
        }
        counts.Claimed++;
        const end = await this.runClaimed(claimed.Claim);
        if (end === 'Lost') counts.Lost++;
        else if (end === 'Complete') counts.Completed++;
        else counts.Failed++;
    }

    /** Runs a claimed run to its end; a throw is a failure a retry can cure. */
    private async runClaimed(claim: Claim, aborted?: () => boolean): Promise<RunEnd> {
        try {
            return claim.Reviewable && claim.Run.Kind === 'Verify'
                ? await this.workVerify(claim)
                : claim.Reviewable && claim.Run.Kind === 'Reply'
                  ? await this.workReply(claim)
                  : await this.finish(claim, claim.Reviewable ? await this.work(claim, aborted) : ({ Kind: 'NotInReview' } as const));
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: run ${claim.Run.ID} failed: ${errorText(err)}`);
            return this.release(claim, { Kind: 'Retry' });
        }
    }

    // ─── Claim ─────────────────────────────────────────────────────────────────

    private now(): Date {
        return this.options.Seams.Now?.() ?? new Date();
    }

    private staleBefore(): Date {
        return new Date(this.now().getTime() - this.options.Limits.StaleAfterMinutes * 60_000);
    }

    private retrySpacingMinutes(): number {
        return this.options.Seams.RetrySpacingMinutes ?? this.options.Limits.RetrySpacingMinutes;
    }

    /**
     * Of `found` (already limited to `DrainCutoff`), the runs the drain-only sweep works: every run created before
     * the switch, and a later one only when no live message names it (its message ended with the run still owed,
     * or a server still on the code before the switch created it with no message).
     */
    private async drainable(found: readonly DrainCandidate[], switchedAt: Date | null): Promise<DrainCandidate[]> {
        const rows = found.map((c) => ({ ...c, WrittenAt: c.CreatedAt }));
        const later = PostSwitchIDs(rows, switchedAt);
        const live = later.length === 0 ? new Set<string>() : await this.options.Data.LiveMessages(later);
        return DrainSelection(rows, switchedAt, live);
    }

    /** The switch to the work queue (the seam's, else the marker's); null before the marker's migration. */
    private async switchedAt(): Promise<Date | null> {
        const seam = this.options.Seams.SwitchedAt;
        return seam != null ? seam() : this.options.Data.SwitchedAt();
    }

    /**
     * Under the application's lock: re-reads the application's runs and, if `ReviewRunPlanning.IsClaimable`
     * admits the run, takes it. A stale `Running` run that has used every attempt is finished `Failed`
     * in the same transaction instead.
     */
    private claim(candidate: RunCandidate, switchedAt: Date | null): Promise<ClaimOutcome> {
        return this.options.Data.UnderApplicationLock(candidate.ApplicationID, async (scope): Promise<ClaimOutcome> => {
            const runs = await scope.Runs();
            const current = runs.find((r) => UUIDsEqual(r.ID, candidate.ID));
            if (current == null || !ReviewRunPlanning.IsClaimable(current, runs, this.staleBefore())) {
                return { Kind: 'Skipped' };
            }
            if (current.Status === 'Running' && current.Attempts >= this.options.Limits.MaxAttempts) {
                await this.finishUnder(scope, current, { Status: 'Failed', Note: RUN_FAILED_FINAL_NOTE }, switchedAt);
                return { Kind: 'GaveUp' };
            }
            return { Kind: 'Claimed', Claim: await this.take(scope, current, switchedAt) };
        });
    }

    /**
     * A delivery's claim, under the application's lock (see {@link Deliver}). A `Failed` run that has not
     * finished is claimable on a redelivery: it is the queue's retry of that run.
     */
    private claimDelivered(candidate: RunCandidate, delivery: RunDelivery, switchedAt: Date | null): Promise<DeliveredClaim> {
        return this.options.Data.UnderApplicationLock(candidate.ApplicationID, async (scope): Promise<DeliveredClaim> => {
            const runs = await scope.Runs();
            const current = runs.find((r) => UUIDsEqual(r.ID, candidate.ID));
            if (current == null) {
                return { Kind: 'NoOp', Reason: 'Missing' };
            }
            if (current.FinishedAt != null) {
                return { Kind: 'NoOp', Reason: 'Finished' };
            }
            if (current.Status === 'Running') {
                const staleBefore = this.staleBefore();
                if (current.ClaimedAt != null && current.ClaimedAt.getTime() >= staleBefore.getTime()) {
                    const seconds = Math.ceil((current.ClaimedAt.getTime() - staleBefore.getTime()) / 1000);
                    return { Kind: 'Held', DelaySeconds: Math.max(1, seconds) };
                }
                if (current.Attempts >= this.options.Limits.MaxAttempts) {
                    await this.finishUnder(scope, current, { Status: 'Failed', Note: RUN_FAILED_FINAL_NOTE }, switchedAt);
                    return { Kind: 'GaveUp' };
                }
            } else if (current.Status === 'Pending' || current.Status === 'Failed') {
                // An unfinished `Failed` run is waiting for its retry: this delivery is that retry.
                if (!ReviewRunPlanning.IsClaimable({ ...current, Status: 'Pending' }, runs, this.staleBefore())) {
                    return { Kind: 'NoOp', Reason: 'Waiting' };
                }
            } else {
                // `Could Not Run` (no model, unfinished) ends its message, as it ends a drain's attempt.
                return { Kind: 'NoOp', Reason: 'Finished' };
            }
            return { Kind: 'Claimed', Claim: await this.take(scope, current, switchedAt) };
        });
    }

    /** Takes the claim on `current` under the scope's locks. */
    private async take(scope: RunLockScope, current: ReviewRunRecord, switchedAt: Date | null): Promise<Claim> {
        const application = await scope.Application();
        const claimID = this.options.NewClaimID();
        const now = this.now();
        const attempts = current.Attempts + 1;
        const patch: ReviewRunPatch = { Status: 'Running', ClaimID: claimID, ClaimedAt: now, Attempts: attempts, StartedAt: current.StartedAt ?? now, Note: null };
        await scope.SaveRun(current.ID, patch);
        const reviewable = application != null && ReviewRunPlanning.IsReviewable(application, current.EvaluationRunID, current.Kind);
        return {
            ClaimID: claimID,
            Run: { ...current, ...patch },
            Reviewable: reviewable,
            Final: attempts >= this.options.Limits.MaxAttempts,
            SwitchedAt: switchedAt,
        };
    }

    private owns(run: ReviewRunRecord | null | undefined, claim: Claim): run is ReviewRunRecord {
        return run != null && run.Status === 'Running' && run.ClaimID != null && UUIDsEqual(run.ClaimID, claim.ClaimID);
    }

    // ─── Work ──────────────────────────────────────────────────────────────────

    /** Executes a `Verify` run outside any transaction, then commits discrepancies and run status under the lock. */
    private async workVerify(claim: Claim): Promise<RunEnd> {
        if (this.options.Data.EvaluateVerify == null) {
            return this.release(claim, { Kind: 'CouldNotRun', Reason: 'Verification is not configured on this queue.' });
        }
        const evaluation = await this.options.Data.EvaluateVerify(
            claim.Run,
            this.options.EquivalenceJudge?.() ?? null,
            this.options.ContextUser(),
        );
        if (!evaluation.Reviewable) {
            return this.release(claim, { Kind: 'NotInReview' });
        }
        await this.options.Seams.BeforeCommit?.(claim.Run.ID, 'verify');
        return this.options.Data.UnderApplicationLock(claim.Run.ApplicationID, async (scope) => {
            const current = (await scope.Runs()).find((r) => UUIDsEqual(r.ID, claim.Run.ID));
            if (!this.owns(current, claim)) {
                return 'Lost' as const;
            }
            const application = await scope.Application();
            if (application == null || !ReviewRunPlanning.IsReviewable(application, current.EvaluationRunID)) {
                await this.finishUnder(scope, current, { Status: 'Could Not Run', Note: RUN_APPLICATION_NOT_IN_REVIEW_NOTE }, claim.SwitchedAt, false);
                return 'Could Not Run' as const;
            }
            if (evaluation.Updates.length > 0 && scope.CommitVerify != null) {
                await scope.CommitVerify(current, evaluation.Updates);
            }
            const countsPatch = { StandardsRead: evaluation.Compared, RowsWritten: evaluation.Discrepancies, RowsRefused: 0 };
            if (evaluation.CouldNotJudge > 0) {
                const note = limitNote(evaluation.Note);
                if (evaluation.FailureKind === 'Failed') {
                    if (claim.Final) {
                        await this.finishUnder(scope, current, { ...countsPatch, Status: 'Failed', Note: note }, claim.SwitchedAt);
                        return 'Failed' as const;
                    }
                    await this.releaseUnder(scope, current, { ...countsPatch, Status: 'Failed', Note: note ?? RUN_FAILED_RETRY_NOTE }, claim.SwitchedAt);
                    return 'Retrying' as const;
                }
                await this.releaseUnder(scope, current, { ...countsPatch, Status: 'Could Not Run', Note: note }, claim.SwitchedAt);
                await scope.Notify(current, 'Agent run failed', note);
                return 'Could Not Run' as const;
            }
            await this.finishUnder(scope, current, { ...countsPatch, Status: 'Complete', Note: null, Summary: null }, claim.SwitchedAt);
            return 'Complete' as const;
        });
    }

    /**
     * Answers a `Reply` run (plan Task 11): the packet is built outside any transaction from rows of the
     * trigger's lane only, the assistant is asked outside any transaction, and the answer is written in
     * one short transaction conditioned on the claim — one Agent message in the trigger's conversation
     * and lane, carrying the run and the prompt run.
     */
    private async workReply(claim: Claim): Promise<RunEnd> {
        const data = this.options.Data;
        const replier = this.options.Replier?.() ?? null;
        if (data.BuildReplyPacket == null || replier == null) {
            return this.release(claim, { Kind: 'CouldNotRun', Reason: 'The assistant is not set up on this server.' });
        }
        const packet = await data.BuildReplyPacket(claim.Run);
        if (packet == null) {
            return this.release(claim, { Kind: 'NotInReview' });
        }
        const answer = await replier.Reply(packet, this.options.ContextUser());
        if (answer.Kind !== 'Reply') {
            if (answer.Kind === 'Failed') {
                LogError(`ReviewRunQueue: reply run ${claim.Run.ID} failed: ${answer.Reason}`);
                return this.release(claim, { Kind: 'Retry' });
            }
            return this.release(claim, { Kind: 'CouldNotRun', Reason: answer.Reason });
        }
        const text = answer.Text.trim();
        if (text.length === 0) {
            return this.release(claim, { Kind: 'Retry' });
        }
        await this.options.Seams.BeforeCommit?.(claim.Run.ID, 'reply');
        return data.UnderApplicationLock(claim.Run.ApplicationID, async (scope) => {
            const current = (await scope.Runs()).find((r) => UUIDsEqual(r.ID, claim.Run.ID));
            if (!this.owns(current, claim)) {
                return 'Lost' as const;
            }
            const application = await scope.Application();
            if (application == null || !ReviewRunPlanning.IsReviewable(application, current.EvaluationRunID, current.Kind) || scope.WriteReply == null) {
                await this.finishUnder(scope, current, { Status: 'Could Not Run', Note: RUN_APPLICATION_NOT_IN_REVIEW_NOTE }, claim.SwitchedAt, false);
                return 'Could Not Run' as const;
            }
            const written = await scope.WriteReply(current, text, answer.PromptRunID);
            await this.finishUnder(scope, current, { Status: written ? 'Complete' : 'Could Not Run', StandardsRead: 0, RowsWritten: written ? 1 : 0, RowsRefused: 0, Note: written ? null : RUN_APPLICATION_NOT_IN_REVIEW_NOTE, Summary: null }, claim.SwitchedAt);
            return written ? ('Complete' as const) : ('Could Not Run' as const);
        });
    }

    /** Reviews every standard of the run's scope that has no checkpoint yet, one commit per standard. */
    private async work(claim: Claim, aborted?: () => boolean): Promise<WorkEnd> {
        const data = this.options.Data;
        const all = ReviewRunPlanning.StandardsToReview(claim.Run, await data.Standards(claim.Run));
        const cap = this.options.Limits.MaxStandardsPerRun;
        const standards = all.slice(0, cap);
        const done = new Set((await data.Checkpoints(claim.Run.ID)).map((c) => c.StandardID.toLowerCase()));
        for (const standard of standards) {
            if (done.has(standard.StandardID.toLowerCase())) {
                continue;
            }
            if (aborted?.() === true) {
                // The queue asked this delivery to stop: what is checkpointed stays, the rest is the next attempt's.
                return { Kind: 'Retry' };
            }
            const end = await this.reviewStandard(claim, standard);
            if (end != null) {
                return end;
            }
        }
        return { Kind: 'Done', CapNote: all.length > cap ? StandardsCapNote(cap, all.length) : null };
    }

    /** Reviews and commits one standard; returns how the run ends when it must stop here, else null. */
    private async reviewStandard(claim: Claim, standard: RunStandard): Promise<WorkEnd | null> {
        const seams = this.options.Seams;
        await seams.BeforeStandard?.(claim.Run.ID, standard.StandardID);
        if (!this.owns(await this.options.Data.ReadRun(claim.Run.ID), claim)) {
            return { Kind: 'Lost' };
        }
        const packet = await this.options.Data.BuildPacket(claim.Run.ApplicationID, standard.StandardID);
        const answer = await this.options.Reviewer().Review(packet, this.options.ContextUser());
        if (answer.Kind === 'Failed') {
            LogError(`ReviewRunQueue: reviewing ${standard.Code} of run ${claim.Run.ID} failed: ${answer.Reason}`);
            return { Kind: 'Retry' };
        }
        if (answer.Kind === 'CouldNotRun') {
            return { Kind: 'CouldNotRun', Reason: answer.Reason };
        }
        await seams.BeforeCommit?.(claim.Run.ID, standard.StandardID);
        return this.commitStandard(claim, standard, answer);
    }

    /**
     * One short transaction: discards everything when the claim is no longer this worker's; writes the
     * standard's rows, its checkpoint, and renews the claim.
     */
    private commitStandard(claim: Claim, standard: RunStandard, answer: ReviewerAnswer): Promise<WorkEnd | null> {
        return this.options.Data.UnderApplicationLock(claim.Run.ApplicationID, async (scope): Promise<WorkEnd | null> => {
            const current = (await scope.Runs()).find((r) => UUIDsEqual(r.ID, claim.Run.ID));
            if (!this.owns(current, claim)) {
                return { Kind: 'Lost' };
            }
            const application = await scope.Application();
            if (application == null || !ReviewRunPlanning.IsReviewable(application, current.EvaluationRunID, current.Kind)) {
                return { Kind: 'NotInReview' };
            }
            // A Replay run never writes an automated result: the evaluation lane holds findings only.
            const written = current.Kind === 'Replay' ? { ...standard, Mode: 'AI Assisted' as const } : standard;
            const result = await scope.WriteStandard(current, written, answer);
            await scope.InsertCheckpoint(current, standard.StandardID, result.Refused > 0 ? 'Refused' : 'Written');
            await scope.SaveRun(current.ID, { ClaimedAt: this.now() });
            return null;
        });
    }

    // ─── Finish ────────────────────────────────────────────────────────────────

    /** Ends the run as `end` says; returns its final status, or `Lost` when the claim was gone. */
    private async finish(claim: Claim, end: WorkEnd): Promise<RunEnd> {
        if (end.Kind === 'Lost') {
            return 'Lost';
        }
        if (end.Kind !== 'Done') {
            return this.release(claim, end);
        }
        const summary = claim.Run.Kind === 'Replay' ? null : await this.summarize(claim);
        return this.options.Data.UnderApplicationLock(claim.Run.ApplicationID, async (scope) => {
            const current = (await scope.Runs()).find((r) => UUIDsEqual(r.ID, claim.Run.ID));
            if (!this.owns(current, claim)) {
                return 'Lost' as const;
            }
            const checkpoints = await scope.Checkpoints(current.ID);
            const refused = checkpoints.filter((c) => c.Outcome === 'Refused').length;
            const counts = {
                StandardsRead: checkpoints.filter((c) => c.Outcome === 'Written' || c.Outcome === 'Refused').length,
                RowsWritten: await scope.CountRows(current.ID),
                RowsRefused: refused,
            };
            const notes = [refused > 0 ? RefusedFindingsNote(refused) : null, end.CapNote].filter((n): n is string => n != null);
            const status = refused > 0 ? ('Failed' as const) : ('Complete' as const);
            await this.finishUnder(scope, current, { ...counts, Status: status, Note: notes.length > 0 ? notes.join(' ') : null, Summary: summary }, claim.SwitchedAt);
            return status;
        });
    }

    /**
     * Ends a run that stopped before its last standard, only while the claim is still this worker's:
     * a failure a retry can cure stays unfinished (`Failed`: the queue delivers it again, or the drain-only
     * sweep requeues a pre-switch run) until its last attempt; no model leaves it unfinished `Could Not Run`;
     * an application no longer in review finishes it `Could Not Run`.
     */
    private async release(claim: Claim, end: Exclude<WorkEnd, { Kind: 'Done' } | { Kind: 'Lost' }>): Promise<RunEnd> {
        try {
            return await this.options.Data.UnderApplicationLock(claim.Run.ApplicationID, async (scope) => {
                const current = (await scope.Runs()).find((r) => UUIDsEqual(r.ID, claim.Run.ID));
                if (!this.owns(current, claim)) {
                    return 'Lost' as const;
                }
                if (end.Kind === 'NotInReview') {
                    await this.finishUnder(scope, current, { Status: 'Could Not Run', Note: RUN_APPLICATION_NOT_IN_REVIEW_NOTE }, claim.SwitchedAt, false);
                    return 'Could Not Run' as const;
                }
                if (end.Kind === 'CouldNotRun') {
                    await this.releaseUnder(scope, current, { Status: 'Could Not Run', Note: limitNote(end.Reason) }, claim.SwitchedAt);
                    if (current.Kind !== 'Replay') {
                        await scope.Notify(current, 'Agent run failed', limitNote(end.Reason));
                    }
                    return 'Could Not Run' as const;
                }
                if (claim.Final) {
                    await this.finishUnder(scope, current, { Status: 'Failed', Note: RUN_FAILED_FINAL_NOTE }, claim.SwitchedAt);
                    return 'Failed' as const;
                }
                await this.releaseUnder(scope, current, { Status: 'Failed', Note: RUN_FAILED_RETRY_NOTE }, claim.SwitchedAt);
                return 'Retrying' as const;
            });
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: recording how run ${claim.Run.ID} ended failed: ${errorText(err)}`);
            // Nothing was recorded: the run is still Running under this claim, which a redelivery takes over.
            return 'Retrying';
        }
    }

    /**
     * Finishes a run (status, note, `FinishedAt`, claim cleared) and, unless told not to, raises its
     * staff notification. A `Replay` run raises none: an evaluation reports on the Trust screen and
     * never writes to a production surface.
     */
    private async finishUnder(scope: RunLockScope, run: ReviewRunRecord, patch: ReviewRunPatch, switchedAt: Date | null, notify = true): Promise<void> {
        const note = limitNote(patch.Note ?? null);
        await scope.SaveRun(run.ID, { ...patch, Note: note, ClaimID: null, ClaimedAt: null, FinishedAt: this.now() });
        if (notify && run.Kind !== 'Replay') {
            await scope.Notify(run, patch.Status === 'Complete' ? 'Agent run completed' : 'Agent run failed', note);
        }
        await this.wakeWaiting(scope, run, switchedAt);
    }

    /** Releases a run's claim without finishing it (a failure to try again, or no model), and wakes what waited on it. */
    private async releaseUnder(scope: RunLockScope, run: ReviewRunRecord, patch: ReviewRunPatch, switchedAt: Date | null): Promise<void> {
        await scope.SaveRun(run.ID, { ...patch, ClaimID: null, ClaimedAt: null });
        await this.wakeWaiting(scope, run, switchedAt);
    }

    /**
     * Once `run` stops running, publishes a message (in this transaction) for every other `Pending` run of the
     * application that came after the switch: one of them may have found `run` in its way and ended its own
     * message (`NoOp` `Waiting`). A pre-switch run has no message; the drain-only sweep takes it.
     */
    private async wakeWaiting(scope: RunLockScope, run: ReviewRunRecord, switchedAt: Date | null): Promise<void> {
        if (switchedAt == null) {
            return;
        }
        const waiting = (await scope.Runs()).filter(
            (r) => !UUIDsEqual(r.ID, run.ID) && r.Status === 'Pending' && r.Kind !== 'Reply' && r.CreatedAt.getTime() >= switchedAt.getTime(),
        );
        if (waiting.length > 0) {
            await scope.Wake(waiting);
        }
    }

    /** The application summary over the run's own findings, outside any transaction; null when there is none or it could not run. */
    private async summarize(claim: Claim): Promise<string | null> {
        try {
            const findings = await this.options.Data.Findings(claim.Run.ID);
            if (findings.length === 0) {
                return null;
            }
            const program = await this.options.Data.Program(claim.Run.ApplicationID);
            const summary = await this.options.Reviewer().Summarize(findings, program, this.options.ContextUser());
            if (summary.Kind !== 'Summary') {
                LogError(`ReviewRunQueue: the summary of run ${claim.Run.ID} did not run: ${summary.Reason}`);
                return null;
            }
            return summary.Text.trim().length > 0 ? summary.Text.trim() : null;
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: summarizing run ${claim.Run.ID} failed: ${errorText(err)}`);
            return null;
        }
    }

    // ─── Requeue ───────────────────────────────────────────────────────────────

    /**
     * Drain-only: runs created before the switch marker, and later runs only past the safety net's grace with no
     * live message (`drainable`; the queue retries the others itself).
     * Sets back to `Pending` each unfinished `Failed` run with attempts left whose retry wait has passed.
     * At boot it also resets, with attempts back to zero, every unfinished `Failed` and `Could Not Run`
     * run (a model may have been configured, an outage may be over). Each is a save under the
     * application's lock after a re-read.
     */
    private async requeue(atBoot: boolean): Promise<void> {
        const limits = this.options.Limits;
        const switchedAt = await this.switchedAt();
        const found = await this.options.Data.FindRequeueable(
            { MaxAttempts: limits.MaxAttempts, AtBoot: atBoot, Now: this.now(), RetrySpacingMinutes: this.retrySpacingMinutes(), CreatedBefore: DrainCutoff(switchedAt, this.now()) },
            this.options.Seams.OnlyApplicationIDs ?? null,
        );
        const ids = await this.drainable(found, switchedAt);
        for (const candidate of ids) {
            await this.options.Data.UnderApplicationLock(candidate.ApplicationID, async (scope) => {
                const current = (await scope.Runs()).find((r) => UUIDsEqual(r.ID, candidate.ID));
                if (current == null || current.FinishedAt != null) {
                    return;
                }
                if (current.Status === 'Failed' && current.Attempts < limits.MaxAttempts) {
                    await scope.SaveRun(current.ID, { Status: 'Pending', Note: null });
                } else if (atBoot && (current.Status === 'Failed' || current.Status === 'Could Not Run')) {
                    await scope.SaveRun(current.ID, { Status: 'Pending', Note: null, Attempts: 0 });
                }
            });
        }
    }
}

/**
 * The enqueue decision and its write, inside a transaction that already holds the subject's and the
 * application's locks. Refuses a kind this release does not run.
 */
export async function EnqueueUnderLock(scope: RunLockScope, request: ReviewRunRequest): Promise<{ ReviewRunID: string; AlreadyQueued: boolean }> {
    // A Replay run exists only inside an evaluation (its lane is its EvaluationRunID).
    if (!ReviewRunPlanning.IsRunnableKind(request.Kind) || (request.Kind === 'Replay' && request.EvaluationRunID == null)) {
        throw new RemoteOperationError(OPERATION_REFUSED, REVIEW_RUN_KIND_NOT_AVAILABLE_REASON);
    }
    const decision = ReviewRunPlanning.DecideEnqueue(await scope.Runs(), request);
    if (decision.Kind === 'Existing') {
        if (decision.Adopt) {
            await scope.SaveRun(decision.RunID, { IsSubmissionRun: true });
        }
        return { ReviewRunID: decision.RunID, AlreadyQueued: true };
    }
    return { ReviewRunID: await scope.InsertRun(decision.Run), AlreadyQueued: false };
}
