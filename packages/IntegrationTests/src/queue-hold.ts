import type { PublishRequest, WorkJson } from '@memberjunction/work-queue-core';
import { CREDENTIALING_TOPICS, CredentialingWorkQueue, ReadingQueue, type CredentialingTopic, type ReviewRunQueueSeams } from '@mj-biz-apps/credentialing-core-entities-server';

/** One message this process held back from the work queue. */
export interface HeldMessage {
    Topic: CredentialingTopic;
    Request: PublishRequest<WorkJson>;
}

/** The topics whose messages this process holds by default: the work its checks run in-process. */
const HELD_TOPICS: ReadonlySet<CredentialingTopic> = new Set<CredentialingTopic>([CREDENTIALING_TOPICS.ReviewRuns, CREDENTIALING_TOPICS.Reading]);

/** Partition keys (application or subject IDs, lower case) whose messages go to the real queue. */
const let_through = new Set<string>();
const held: HeldMessage[] = [];
let installed = false;

/** A time after every row a check writes: an in-process drain treats them as rows from before the switch. */
export function AfterEveryCheckRow(): Date {
    return new Date(Date.now() + 24 * 60 * 60_000);
}

/** Seams that let an in-process review-run drain (`ReviewRunQueue.CreateWorker`) take this check's runs. */
export const IN_PROCESS_DRAIN: Pick<ReviewRunQueueSeams, 'SwitchedAt'> = { SwitchedAt: AfterEveryCheckRow };

/**
 * The check process's default (installed by the package barrel, as `mj test run` loads it): the AI review-run
 * and reading messages a check's own writes publish are held here instead of reaching MJAPI's work-queue host,
 * which would run them with the server's real reviewer and reader ahead of the check's fixtures. The checks
 * drain their rows in-process (`ReviewRunQueue.CreateWorker`, `ReadingQueue.DrainOnce`), which take them as
 * rows from before the switch (`IN_PROCESS_DRAIN`, `ReadingQueue.Seams.SwitchedAt`). A check that wants the
 * server to do the work names its partition key with {@link LetQueueWork}. Notifications are never held.
 */
export function InstallQueueHold(): void {
    if (installed) {
        return;
    }
    installed = true;
    CredentialingWorkQueue.Seams.Hold = (topic, request) => {
        if (!HELD_TOPICS.has(topic)) {
            return false;
        }
        const key = request.PartitionKey?.toLowerCase();
        if (key != null && let_through.has(key)) {
            return false;
        }
        held.push({ Topic: topic, Request: request });
        return true;
    };
    ReadingQueue.Seams.SwitchedAt = AfterEveryCheckRow;
}

/** Sends the messages of these partition keys (an application or a subject) to the real work queue. */
export function LetQueueWork(keys: readonly string[]): void {
    for (const key of keys) {
        let_through.add(key.toLowerCase());
    }
}

/** The messages held for one partition key on one topic, oldest first. */
export function HeldQueueWork(topic: CredentialingTopic, key: string): HeldMessage[] {
    return held.filter((m) => m.Topic === topic && m.Request.PartitionKey?.toLowerCase() === key.toLowerCase());
}
