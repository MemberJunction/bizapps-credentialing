import { randomUUID } from 'node:crypto';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { BaseSingleton } from '@memberjunction/global';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { DatabaseReviewRunData, LockedRunScope } from './DatabaseReviewRunData.js';
import type { ReviewRunData, ReviewRunRequest, RunCandidate } from './ReviewRunData.js';
import { EnqueueUnderLock, ReviewRunWorker, type ReviewRunQueueSeams, type RunDelivery, type RunDeliveryResult, type RunDrainCounts } from './ReviewRunWorker.js';

/** The process's one worker, held in a `BaseSingleton` so a second loaded copy of this module shares it. */
class ReviewRunQueueStore extends BaseSingleton<ReviewRunQueueStore> {
    public Worker: ReviewRunWorker | null = null;

    protected constructor() {
        super();
    }

    public static get Instance(): ReviewRunQueueStore {
        return super.getInstance<ReviewRunQueueStore>();
    }
}

/** What a worker built by {@link ReviewRunQueue.CreateWorker} may replace (checks: a second queue, a fake clock). */
export interface ReviewRunWorkerOverrides {
    Seams?: ReviewRunQueueSeams;
    Data?: ReviewRunData;
}

/**
 * The AI review run queue (plan Task 8), on MJ's work queue since plan Task 40.
 *
 * - {@link Enqueue}: under the application's lock, after re-reading its runs, returns a waiting run of
 *   the same kind and scope or inserts one (`ReviewRunPlanning.DecideEnqueue`); an inserted run's
 *   `credentialing.review-runs` message is published in that transaction (`LockedRunScope.InsertRun`).
 * - {@link Deliver}: one delivery of a run's message (`ReviewRunHandler`, the
 *   `credentialing.review-runs.run` subscription, partitioned `Exclusive` by application).
 * - {@link DrainOnce} / {@link Sweep}: the safety net behind the messages, a step of the app's sweep: they take
 *   a run only when it was created more than `SAFETY_NET_GRACE_MINUTES` ago, is still owed, and no live message
 *   names it.
 *
 * The logic lives in `ReviewRunWorker`, which the unit tests run over in-memory data.
 */
export class ReviewRunQueue {
    /** A run reads at most this many standards; a cap hit is stated in its `Note`. */
    public static readonly MaxStandardsPerRun = 200;
    /** A run is tried this many times before it stays `Failed`. */
    public static readonly MaxAttempts = 3;
    /** A `Running` claim older than this is taken over. The claim is renewed after every standard, so a healthy run of any length is never stale. */
    public static readonly StaleAfterMinutes = 30;
    /** Minutes a failed run waits, per attempt already made, before it is tried again (the queue's retry delay). */
    public static readonly RetrySpacingMinutes = 10;
    /** Test seams (see {@link ReviewRunQueueSeams}). */
    public static readonly Seams: ReviewRunQueueSeams = {};

    /**
     * Enqueues a run inside a transaction on `provider` (an operation's own, or a background one),
     * holding the subject's then the application's lock. The run is written as the system user, with
     * `RequestedByUserID` naming the person who asked. Refuses a kind this release does not run.
     */
    public static Enqueue(request: ReviewRunRequest, provider: IMetadataProvider, _user: UserInfo): Promise<{ ReviewRunID: string; AlreadyQueued: boolean }> {
        return OperationWrite.Run(provider, async (scope) => {
            const locked = await LockedRunScope.Open(request.ApplicationID, scope, provider, SystemUser.Get('Queueing an AI review run'));
            return EnqueueUnderLock(locked, request);
        });
    }

    /** One delivery of a run's work-queue message, on this process's worker (see `ReviewRunWorker.Deliver`). */
    public static Deliver(candidate: RunCandidate, delivery: RunDelivery): Promise<RunDeliveryResult> {
        return ReviewRunQueue.worker().Deliver(candidate, delivery);
    }

    /** The safety net: claims and runs every candidate run past the grace that no live message names. */
    public static DrainOnce(): Promise<RunDrainCounts> {
        return ReviewRunQueue.worker().DrainOnce();
    }

    /** The safety net's requeue rules, then {@link DrainOnce}; `atBoot` also resets unfinished `Failed` and `Could Not Run` runs. */
    public static Sweep(atBoot: boolean): Promise<void> {
        if (!CredentialingServices.IsRegistered('Reviewer')) {
            return Promise.resolve();
        }
        return ReviewRunQueue.worker().Sweep(atBoot);
    }

    /** A separate worker over the same database (a check's second queue, or one with its own clock). */
    public static CreateWorker(overrides: ReviewRunWorkerOverrides = {}): ReviewRunWorker {
        return new ReviewRunWorker({
            Data: overrides.Data ?? new DatabaseReviewRunData(),
            Reviewer: () => CredentialingServices.Reviewer,
            EquivalenceJudge: () => (CredentialingServices.IsRegistered('EquivalenceJudge') ? CredentialingServices.EquivalenceJudge : null),
            Replier: () => (CredentialingServices.IsRegistered('Replier') ? CredentialingServices.Replier : null),
            ContextUser: () => SystemUser.Get('Running the AI review'),
            NewClaimID: () => randomUUID().toUpperCase(),
            Seams: overrides.Seams ?? ReviewRunQueue.Seams,
            Limits: {
                StaleAfterMinutes: ReviewRunQueue.StaleAfterMinutes,
                MaxAttempts: ReviewRunQueue.MaxAttempts,
                MaxStandardsPerRun: ReviewRunQueue.MaxStandardsPerRun,
                RetrySpacingMinutes: ReviewRunQueue.RetrySpacingMinutes,
            },
        });
    }

    private static worker(): ReviewRunWorker {
        const store = ReviewRunQueueStore.Instance;
        if (store.Worker == null) {
            store.Worker = ReviewRunQueue.CreateWorker();
        }
        return store.Worker;
    }
}
