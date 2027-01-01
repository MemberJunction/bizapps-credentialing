import type { IMetadataProvider } from '@memberjunction/core';
import { SystemUser } from '../guards/SystemUser.js';
import { CREDENTIALING_TOPICS, CredentialingWorkQueue } from '../queue/CredentialingWorkQueue.js';

/** The `credentialing.reading` message: the document to read, and its subject (the partition key). */
export type ReadingMessage = {
    EvidenceDocumentID: string;
    SubjectID: string;
};

/** The deduplication key of a document's first message (its upload). */
export function ReadingMessageKey(documentID: string): string {
    return `evidence-reading:${documentID.toLowerCase()}`;
}

/**
 * Publishes the `credentialing.reading` message of a document in `provider`'s transaction (the upload that
 * inserts it, or the "Read again" that sets it back to `Pending`). The partition key is the subject and the
 * subscription is `Exclusive`, so no two servers read one subject's documents at once. `first` marks the
 * upload's message, deduplicated by the document; a requeue carries no key (the claim makes a second message
 * harmless). Published as the system user, as every reading write is.
 */
export async function PublishReading(provider: IMetadataProvider, document: ReadingMessage, first: boolean): Promise<void> {
    await CredentialingWorkQueue.Publish(provider, SystemUser.Get('Queueing a document for reading'), CREDENTIALING_TOPICS.Reading, [
        {
            Payload: { EvidenceDocumentID: document.EvidenceDocumentID, SubjectID: document.SubjectID },
            PartitionKey: document.SubjectID.toLowerCase(),
            ...(first ? { DeduplicationKey: ReadingMessageKey(document.EvidenceDocumentID) } : {}),
        },
    ]);
}
