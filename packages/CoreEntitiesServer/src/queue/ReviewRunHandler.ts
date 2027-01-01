import { IsValidUUID } from '@memberjunction/global';
import { FatalWorkError, Outcome, type WorkContext, type WorkMessage, type WorkOutcome } from '@memberjunction/work-queue-core';
import { BaseWorkHandler } from '@memberjunction/work-queue-engine';
import { ReviewRunQueue } from '../review/ReviewRunQueue.js';
import type { ReviewRunMessage } from '../review/ReviewRunMessages.js';

/** The handler key the `credentialing.review-runs.run` subscription names. */
export const REVIEW_RUN_HANDLER = 'credentialing.review-runs.run';

/**
 * Works one AI review run per message (`ReviewRunWorker.Deliver`). The claim on the run is the idempotency
 * guard: a redelivered message for a run that ended does nothing. A failed attempt leaves the run claimable
 * and asks the queue to retry after `ReviewRunQueue.RetrySpacingMinutes` × attempts; on the run's last attempt
 * (`ReviewRunQueue.MaxAttempts`, which the subscription's `MaxAttempts` matches) the run ends `Failed` and the
 * message completes, as the old sweep ended it. Whether an attempt is the last, and whether a live claim may be taken
 * over, the worker decides from the run's own attempts and claim age.
 *
 * Registered by `QueueHandlerGate` (not a `@RegisterClass` decorator) once the services it calls are, so the
 * subscription never receives a delivery this server cannot work: a "not ready" `Retry` would count toward the
 * subscription's `MaxAttempts`.
 */
export class ReviewRunHandler extends BaseWorkHandler<ReviewRunMessage> {
    public async Handle(message: WorkMessage<ReviewRunMessage>, context: WorkContext): Promise<WorkOutcome> {
        const payload = message.Payload;
        if (payload == null || typeof payload.ReviewRunID !== 'string' || !IsValidUUID(payload.ReviewRunID) || typeof payload.ApplicationID !== 'string' || !IsValidUUID(payload.ApplicationID)) {
            throw new FatalWorkError('The message names no review run.');
        }
        const result = await ReviewRunQueue.Deliver(
            { ID: payload.ReviewRunID, ApplicationID: payload.ApplicationID },
            { Attempt: context.Attempt, MaxAttempts: context.MaxAttempts, Aborted: () => context.Signal.aborted },
        );
        if (result.Kind === 'Retry') {
            return Outcome.Retry(result.Reason, result.DelaySeconds);
        }
        context.Log.Info(`Review run ${payload.ReviewRunID}: ${result.Kind === 'Done' ? result.Status : `nothing to do (${result.Reason})`}`);
        return Outcome.Complete();
    }
}
