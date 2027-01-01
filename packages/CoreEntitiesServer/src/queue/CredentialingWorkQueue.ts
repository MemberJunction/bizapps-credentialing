import { Metadata, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import type { PublishRequest, WorkJson } from '@memberjunction/work-queue-core';
import { WorkQueueEngine } from '@memberjunction/work-queue-engine';

/** The work-queue topics Credentialing publishes to (metadata/work-queue). */
export const CREDENTIALING_TOPICS = {
    Notifications: 'credentialing.notifications',
    Reading: 'credentialing.reading',
    ReviewRuns: 'credentialing.review-runs',
} as const;

export type CredentialingTopic = (typeof CREDENTIALING_TOPICS)[keyof typeof CREDENTIALING_TOPICS];

/** Test seams: a check can take the messages instead of the queue. */
export interface CredentialingWorkQueueSeams {
    /** Takes every message instead of the queue. */
    Publish?: (topic: CredentialingTopic, requests: readonly PublishRequest<WorkJson>[]) => Promise<void>;
    /**
     * Keeps one message out of the queue when it answers true (a check holds the work of its own scratch rows,
     * which it runs in-process); every other message is published as usual.
     */
    Hold?: (topic: CredentialingTopic, request: PublishRequest<WorkJson>) => boolean;
}

/**
 * Publishing to MJ's work queue from inside a Credentialing operation. The publish enlists in the transaction
 * of `provider` (the operation's), so a message exists exactly when the row it is about committed: a
 * rolled-back operation publishes nothing.
 */
export class CredentialingWorkQueue {
    public static readonly Seams: CredentialingWorkQueueSeams = {};

    /**
     * Publishes `requests` to `topic` in `provider`'s transaction as `user`. A request the queue rejects throws, so
     * the operation rolls back rather than commit a row nothing will ever process; a duplicate (same
     * `DeduplicationKey` inside the topic's window) is not an error.
     */
    public static async Publish<T extends WorkJson>(
        provider: IMetadataProvider,
        user: UserInfo,
        topic: CredentialingTopic,
        requests: readonly PublishRequest<T>[],
    ): Promise<void> {
        const hold = CredentialingWorkQueue.Seams.Hold;
        const kept = hold == null ? requests : requests.filter((request) => !hold(topic, request));
        if (kept.length === 0) return;
        const seam = CredentialingWorkQueue.Seams.Publish;
        if (seam != null) {
            await seam(topic, kept);
            return;
        }
        await CredentialingWorkQueue.ensureConfigured(user);
        const results = await WorkQueueEngine.Instance.PublishAs(topic, [...kept], { ContextUser: user, Provider: provider });
        const rejected = results.filter((r) => r.Status === 'Rejected');
        if (rejected.length > 0) {
            throw new Error(`The work queue refused ${rejected.length} message(s) for ${topic}: ${rejected.map((r) => r.Error?.Message ?? 'no reason').join('; ')}`);
        }
    }

    /**
     * MJAPI configures the engine when its work-queue host starts; a process with no host (a check run, a CLI)
     * configures it here, once, on its shared provider, which the engine mints its own executors from.
     */
    private static async ensureConfigured(user: UserInfo): Promise<void> {
        const engine = WorkQueueEngine.Instance;
        if (engine.Metadata.Loaded) return;
        // global-provider-ok: the work queue engine is a process-wide singleton bound to the process's shared provider (it mints independent executors from it), never to one operation's
        await engine.Config(false, user, Metadata.Provider);
    }
}
