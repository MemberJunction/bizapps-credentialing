import { IsValidUUID } from '@memberjunction/global';
import { FatalWorkError, Outcome, type WorkContext, type WorkMessage, type WorkOutcome } from '@memberjunction/work-queue-core';
import { BaseWorkHandler } from '@memberjunction/work-queue-engine';
import { Notifications } from '../notify/Notifications.js';

/** The `credentialing.notifications` message: the outbox row to deliver. */
export type NotificationDeliveryMessage = {
    NotificationLogID: string;
};

/** The handler key the `credentialing.notifications.deliver` subscription names. */
export const NOTIFICATION_DELIVERY_HANDLER = 'credentialing.notifications.deliver';

/**
 * Delivers one `NotificationLog` row per message. `Notifications.DeliverOne` locks the row, sends only if it is not
 * yet delivered and has attempts left, and records the attempt in its own transaction, so a redelivered message
 * sends nothing. A failed send is retried by the queue with its backoff; after `Notifications.MaxAttempts` the row
 * keeps its `LastError` and the message completes.
 *
 * Registered by `QueueHandlerGate` (not a `@RegisterClass` decorator) once the services it calls are, so the
 * subscription never receives a delivery this server cannot work: a "not ready" `Retry` would count toward the
 * subscription's `MaxAttempts`.
 */
export class NotificationDeliveryHandler extends BaseWorkHandler<NotificationDeliveryMessage> {
    public async Handle(message: WorkMessage<NotificationDeliveryMessage>, _context: WorkContext): Promise<WorkOutcome> {
        const id = message.Payload?.NotificationLogID;
        if (typeof id !== 'string' || !IsValidUUID(id)) {
            throw new FatalWorkError('The message names no notification row.');
        }
        const outcome = await Notifications.DeliverOne(id);
        return outcome === 'Failed' ? Outcome.Retry('The send failed; the row is still owed.') : Outcome.Complete();
    }
}
