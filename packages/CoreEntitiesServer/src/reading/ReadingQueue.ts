import { randomUUID } from 'node:crypto';
import { BaseSingleton } from '@memberjunction/global';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { DatabaseReadingData } from './DatabaseReadingData.js';
import { ReadingWorker, type DrainCounts, type ReadingDelivery, type ReadingDeliveryResult, type ReadingQueueSeams } from './ReadingWorker.js';

/** Minutes after which an uploaded file that no document references is removed by the sweep. */
export const ORPHAN_FILE_MINUTES = 60;

/** The process's one worker, held in a `BaseSingleton` so a second loaded copy of this module shares it. */
class ReadingQueueStore extends BaseSingleton<ReadingQueueStore> {
    public Worker: ReadingWorker | null = null;

    protected constructor() {
        super();
    }

    public static get Instance(): ReadingQueueStore {
        return super.getInstance<ReadingQueueStore>();
    }
}

/**
 * The reading queue (plan Task 9): recognizes scans and reads uploaded evidence into located
 * extractions. Since plan Task 40 the work rides MJ's work queue: the upload (and "Read again")
 * publishes a `credentialing.reading` message in its transaction (`PublishReading`), and the
 * `credentialing.reading.read` subscription (partitioned `Exclusive` by subject) calls {@link Deliver}.
 *
 * - {@link Deliver}: one delivery of a document's message; the queue owns the retry.
 * - {@link DrainOnce}: the safety net behind the messages: claim and read every candidate created more than
 *   `SAFETY_NET_GRACE_MINUTES` ago that no live message names (its message ended with the reading still
 *   owed); single-flight per process.
 * - {@link Sweep}: at boot and every {@link SweepEveryMinutes}: contributed steps, the requeue rules (over the
 *   same documents as `DrainOnce`), orphan removal, `DrainOnce`, and the re-run of a reading-committed hook
 *   that failed (at boot, of every reading finished within {@link PrefillLookBackMinutes}).
 *
 * Every database write is an entity save under an application lock after a re-read, made as the
 * system user on a fresh isolated provider per unit of work (`DatabaseReadingData`); the model calls
 * run outside any transaction. The logic lives in {@link ReadingWorker}, which the unit tests run over
 * in-memory services.
 */
export class ReadingQueue {
    /** A `Running` claim older than this is taken over by the next claim (its worker is gone). */
    public static readonly StaleAfterMinutes = 15;
    /** The sweep's period. */
    public static readonly SweepEveryMinutes = 5;
    /** A document is tried this many times before it stays `Failed`. */
    public static readonly MaxAttempts = 3;
    /**
     * At boot, the sweep runs the reading-committed hook (prefill) again for subjects with a Draft
     * application whose document finished reading within this many minutes: a crash between a commit
     * and its hook leaves nothing else to say the hook did not run.
     */
    public static readonly PrefillLookBackMinutes = 24 * 60;
    /** Minutes a failed reading waits, per attempt already made, before it is tried again (the queue's retry delay). */
    public static readonly RetrySpacingMinutes = 10;
    /** Test seams (see {@link ReadingQueueSeams}). */
    public static readonly Seams: ReadingQueueSeams = {};

    /**
     * One delivery of a document's work-queue message, on this process's worker (its failed reading-committed
     * hooks are the sweep's to run again); see `ReadingWorker.Deliver`.
     */
    public static Deliver(documentID: string, delivery: ReadingDelivery): Promise<ReadingDeliveryResult> {
        return ReadingQueue.worker().Deliver(documentID, delivery);
    }

    /** The safety net: claims and reads every candidate document past the grace that no live message names; see {@link ReadingWorker.DrainOnce}. */
    public static DrainOnce(): Promise<DrainCounts> {
        return ReadingQueue.worker().DrainOnce();
    }

    /** Runs the sweep once; `AtBoot` also sets every `Could Not Run` document back to `Pending`. */
    public static Sweep(options: { AtBoot: boolean } = { AtBoot: false }): Promise<void> {
        return ReadingQueue.worker().Sweep(options.AtBoot);
    }

    private static worker(): ReadingWorker {
        const store = ReadingQueueStore.Instance;
        if (store.Worker == null) {
            store.Worker = new ReadingWorker({
                Data: new DatabaseReadingData(),
                Recognizer: () => CredentialingServices.Recognizer,
                Reader: () => CredentialingServices.Reader,
                Bytes: (fileID) => CredentialingServices.Store.Get(fileID),
                ContextUser: () => SystemUser.Get('Reading uploaded evidence'),
                NewClaimID: () => randomUUID().toUpperCase(),
                Seams: ReadingQueue.Seams,
                Limits: {
                    StaleAfterMinutes: ReadingQueue.StaleAfterMinutes,
                    MaxAttempts: ReadingQueue.MaxAttempts,
                    PrefillLookBackMinutes: ReadingQueue.PrefillLookBackMinutes,
                    RetrySpacingMinutes: ReadingQueue.RetrySpacingMinutes,
                },
                Committed: (subjectID) => CredentialingServices.RunReadingCommitted(subjectID),
                SweepSteps: () => CredentialingServices.SweepSteps,
                RemoveOrphans: () => DatabaseReadingData.RemoveOrphans(ORPHAN_FILE_MINUTES),
            });
        }
        return store.Worker;
    }
}
