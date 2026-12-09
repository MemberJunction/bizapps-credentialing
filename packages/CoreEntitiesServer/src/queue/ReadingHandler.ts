import { IsValidUUID } from '@memberjunction/global';
import { FatalWorkError, Outcome, type WorkContext, type WorkMessage, type WorkOutcome } from '@memberjunction/work-queue-core';
import { BaseWorkHandler } from '@memberjunction/work-queue-engine';
import type { ReadingMessage } from '../reading/ReadingMessages.js';
import { ReadingQueue } from '../reading/ReadingQueue.js';

/** The handler key the `credentialing.reading.read` subscription names. */
export const READING_HANDLER = 'credentialing.reading.read';

/**
 * Reads one evidence document per message (`ReadingWorker.Deliver`). The claim on the document is the
 * idempotency guard: a redelivered message for a reading that ended does nothing. A failed attempt leaves
 * the document claimable and asks the queue to retry after `ReadingQueue.RetrySpacingMinutes` × attempts;
 * on the document's last attempt (`ReadingQueue.MaxAttempts`, which the subscription's `MaxAttempts` matches) the
 * reading ends `Failed` with the final sentence and the message completes. Whether an attempt is the last, and whether a
 * live claim may be taken over, the worker decides from the document's own attempts and claim age.
 *
 * Registered by `QueueHandlerGate` (not a `@RegisterClass` decorator) once the services it calls are, so the
 * subscription never receives a delivery this server cannot work: a "not ready" `Retry` would count toward the
 * subscription's `MaxAttempts`.
 */
export class ReadingHandler extends BaseWorkHandler<ReadingMessage> {
    public async Handle(message: WorkMessage<ReadingMessage>, context: WorkContext): Promise<WorkOutcome> {
        const payload = message.Payload;
        if (payload == null || typeof payload.EvidenceDocumentID !== 'string' || !IsValidUUID(payload.EvidenceDocumentID)) {
            throw new FatalWorkError('The message names no evidence document.');
        }
        const result = await ReadingQueue.Deliver(payload.EvidenceDocumentID, { Attempt: context.Attempt, MaxAttempts: context.MaxAttempts });
        if (result.Kind === 'Retry') {
            return Outcome.Retry(result.Reason, result.DelaySeconds);
        }
        context.Log.Info(`Document ${payload.EvidenceDocumentID}: ${result.Kind === 'Done' ? result.Status : `nothing to do (${result.Reason})`}`);
        return Outcome.Complete();
    }
}
