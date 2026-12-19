import { LogError, type IMetadataProvider } from '@memberjunction/core';
import { BaseSingleton } from '@memberjunction/global';

/** The process's signal state, in a `BaseSingleton` so a second loaded copy of this module shares it. */
class OutboxSignalStore extends BaseSingleton<OutboxSignalStore> {
    public readonly Queued = new WeakSet<IMetadataProvider>();
    public Handler: (() => void) | null = null;

    protected constructor() {
        super();
    }

    public static get Instance(): OutboxSignalStore {
        return super.getInstance<OutboxSignalStore>();
    }
}

/**
 * Tells the notification outbox that a transaction which queued rows has committed, so delivery can
 * start right after the commit (plan Task 11). `Notifications.Queue` marks the provider whose
 * transaction holds the new rows; `OperationSupport.InTransaction` calls {@link Settled} when a
 * transaction on that provider ends, and only when the outermost one has committed does the handler run.
 * A rolled-back transaction clears the mark: its rows never existed.
 */
export class OutboxSignal {
    /** Marks that `provider`'s open transaction has queued outbox rows. */
    public static MarkQueued(provider: IMetadataProvider): void {
        OutboxSignalStore.Instance.Queued.add(provider);
    }

    /** Sets what runs after a commit that queued rows (the delivery nudge); one handler per process. */
    public static OnCommitted(handler: () => void): void {
        OutboxSignalStore.Instance.Handler = handler;
    }

    /**
     * Called when a unit of work on `provider` settled. `outermost` is true when no transaction remains
     * open on the provider; `committed` says how it ended. Never throws.
     */
    public static Settled(provider: IMetadataProvider, outermost: boolean, committed: boolean): void {
        const store = OutboxSignalStore.Instance;
        if (!outermost || !store.Queued.has(provider)) {
            return;
        }
        store.Queued.delete(provider);
        if (!committed || store.Handler == null) {
            return;
        }
        try {
            store.Handler();
        } catch (err: unknown) {
            LogError(`OutboxSignal: the post-commit handler failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
}
