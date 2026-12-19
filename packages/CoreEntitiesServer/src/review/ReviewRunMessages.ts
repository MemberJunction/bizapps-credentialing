import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import type { PublishRequest } from '@memberjunction/work-queue-core';
import { CREDENTIALING_TOPICS, CredentialingWorkQueue } from '../queue/CredentialingWorkQueue.js';

/** The `credentialing.review-runs` message: the run to work, and its application (the partition key). */
export type ReviewRunMessage = {
    ReviewRunID: string;
    ApplicationID: string;
};

/** The deduplication key of a run's first message (its insert). */
export function ReviewRunMessageKey(reviewRunID: string): string {
    return `review-run:${reviewRunID.toLowerCase()}`;
}

/**
 * Publishes one `credentialing.review-runs` message per run in `provider`'s transaction (the one that inserts
 * or wakes the runs). The partition key is the application, and the subscription is `Exclusive`, so no two
 * servers work runs of one application at once. `first` marks the insert's message, deduplicated by the run;
 * a wake carries no key (the claim makes a second message for a run harmless).
 */
export async function PublishReviewRuns(provider: IMetadataProvider, user: UserInfo, runs: readonly ReviewRunMessage[], first: boolean): Promise<void> {
    const requests: PublishRequest<ReviewRunMessage>[] = runs.map((run) => ({
        Payload: { ReviewRunID: run.ReviewRunID, ApplicationID: run.ApplicationID },
        PartitionKey: run.ApplicationID.toLowerCase(),
        ...(first ? { DeduplicationKey: ReviewRunMessageKey(run.ReviewRunID) } : {}),
    }));
    await CredentialingWorkQueue.Publish(provider, user, CREDENTIALING_TOPICS.ReviewRuns, requests);
}
