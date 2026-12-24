import { LogError } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseWorkHandler, WorkQueueHost } from '@memberjunction/work-queue-engine';
import { CredentialingServices, type RegisteredServices } from '../services/CredentialingServices.js';
import { NotificationDeliveryHandler, NOTIFICATION_DELIVERY_HANDLER } from './NotificationDeliveryHandler.js';
import { ReadingHandler, READING_HANDLER } from './ReadingHandler.js';
import { ReviewRunHandler, REVIEW_RUN_HANDLER } from './ReviewRunHandler.js';

/** A work-queue handler that is registered only once the services it calls are. */
export interface GatedWorkHandler {
    /** The subscription's `HandlerKey`. */
    Key: string;
    Handler: new () => BaseWorkHandler;
    /** Every service the handler's work calls. */
    Needs: readonly (keyof RegisteredServices)[];
}

/** Credentialing's work-queue handlers and the services each needs. */
export const GATED_WORK_HANDLERS: readonly GatedWorkHandler[] = [
    { Key: NOTIFICATION_DELIVERY_HANDLER, Handler: NotificationDeliveryHandler, Needs: ['Providers', 'Notifier'] },
    { Key: READING_HANDLER, Handler: ReadingHandler, Needs: ['Providers', 'Store', 'Recognizer', 'Reader'] },
    { Key: REVIEW_RUN_HANDLER, Handler: ReviewRunHandler, Needs: ['Providers', 'Reviewer'] },
];

/**
 * Starts Credentialing's subscriptions only once this server can do their work. MJ's work-queue host runs a
 * subscription only while a `BaseWorkHandler` is registered under its `HandlerKey` (a subscription with none is
 * `HandlerNotRegistered` and receives nothing), and MJ's `Outcome` has no "not ready, try again" that leaves the
 * delivery's attempt count alone: a `Retry` counts toward `MaxAttempts`. So instead of answering a delivery that
 * arrives before (say) the evidence store is registered, the handler is not registered until every service it
 * needs is; then the host is asked to reconcile, which starts the subscription at once (its own reconcile timer
 * would on the next tick).
 */
export class QueueHandlerGate {
    /** Registers the handlers that are ready now and every later one as its services arrive. */
    public static Install(): void {
        CredentialingServices.OnRegistered('QueueHandlerGate', () => {
            QueueHandlerGate.Sync();
        });
        QueueHandlerGate.Sync();
    }

    /** Registers each gated handler whose services are all registered and that is not registered yet; returns their keys. */
    public static Sync(): string[] {
        const factory = MJGlobal.Instance.ClassFactory;
        const added: string[] = [];
        for (const gated of GATED_WORK_HANDLERS) {
            if (factory.GetRegistration(BaseWorkHandler, gated.Key) != null) {
                continue;
            }
            if (gated.Needs.every((service) => CredentialingServices.IsRegistered(service))) {
                factory.Register(BaseWorkHandler, gated.Handler, gated.Key);
                added.push(gated.Key);
            }
        }
        if (added.length > 0) {
            const host = WorkQueueHost.Active;
            if (host != null && host.IsStarted) {
                host.Reconcile().catch((err: unknown) => LogError(`QueueHandlerGate: reconciling the work-queue host failed: ${err instanceof Error ? err.message : String(err)}`));
            }
        }
        return added;
    }
}
