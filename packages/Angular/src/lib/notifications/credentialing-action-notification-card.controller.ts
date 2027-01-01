import {
    CREDENTIALING_CARD_ACTIONS,
    CredentialingActionNotificationCardDriver,
    type NotificationActionResult,
    type NotificationCardContext,
    type NotificationCardModel,
    type NotificationFeedRecord,
    type NotificationNavigationIntent,
    type NotificationResolvedBanner,
} from '@mj-biz-apps/credentialing-core';

/** Callbacks supplied by an L1 host (DOM container or framework component) to handle card intents. */
export interface CredentialingActionCardCallbacks {
    /** Called when the user triggers direct deep-link navigation. */
    onNavigate?: (intent: NotificationNavigationIntent) => void | Promise<void>;
    /** Called when the user toggles or clears unread state. */
    onMarkReadChange?: (event: { NotificationID: string; Unread: boolean }) => void | Promise<void>;
    /** Called when the user triggers Mark Done (after server acknowledgement succeeds). */
    onMarkDone?: (event: { NotificationID: string }) => void | Promise<void>;
    /** Called immediately upon successful server-side `ActionCompletedAt` completion. */
    onActionCompleted?: (event: { NotificationID: string }) => void | Promise<void>;
    /**
     * Real server-side acknowledgement executor (e.g. `AcknowledgeNotificationOperation.Execute`).
     * When provided, `HandleAction('mark-done')` awaits it before marking resolved and emitting
     * `onActionCompleted`.
     */
    executeAcknowledge?: (notificationId: string) => Promise<{ ActionCompletedAt: string; AlreadyCompleted?: boolean }>;
    /** Optional state change hook invoked whenever Busy, ErrorMessage, ResolvedBanner, or Model changes. */
    onStateChange?: (state: CredentialingActionCardState) => void;
}

/** Snapshot of L1 card controller state. */
export interface CredentialingActionCardState {
    readonly Notification: NotificationFeedRecord | null;
    readonly Model: NotificationCardModel | null;
    readonly Busy: boolean;
    readonly ErrorMessage: string | null;
    readonly ResolvedBanner: NotificationResolvedBanner | null;
}

/** Safe Font Awesome class validation: allows only `fa-*` tokens, preventing attribute/class injection. */
const SAFE_ICON_CLASS = /^[a-z0-9-\s]+$/i;
/** Safe hex color validation for accent bar styling. */
const SAFE_HEX_COLOR = /^#[0-9a-f]{3,8}$/i;

function sanitizeIconClass(raw: string | undefined, fallback: string): string {
    if (typeof raw === 'string' && SAFE_ICON_CLASS.test(raw.trim()) && raw.trim().length > 0) {
        return raw.trim();
    }
    return fallback;
}

function sanitizeColor(raw: string | undefined, fallback: string): string {
    if (typeof raw === 'string' && SAFE_HEX_COLOR.test(raw.trim())) {
        return raw.trim();
    }
    return fallback;
}

/**
 * L1 DOM controller and renderer for `CredentialingActionNotificationCard`.
 *
 * Wraps the pure L0 {@link CredentialingActionNotificationCardDriver} with interactive state
 * (`Busy`, `ErrorMessage`, optimistic resolved banner), safe action execution, and an XSS-safe
 * DOM renderer that exclusively uses `document.createElement` and `textContent` (never `innerHTML`).
 */
export class CredentialingActionNotificationCardController {
    public readonly Driver: CredentialingActionNotificationCardDriver;

    private notification: NotificationFeedRecord | null = null;
    private notificationEpoch = 0;
    private externalBusy = false;
    private internalBusy = false;
    private errorMessage: string | null = null;
    private externalResolvedBanner: NotificationResolvedBanner | null = null;
    private localResolvedBanner: NotificationResolvedBanner | null = null;
    private context: NotificationCardContext = {};
    private model: NotificationCardModel | null = null;

    private mountedContainer: HTMLElement | null = null;
    private cleanupListeners: Array<() => void> = [];

    public constructor(driver: CredentialingActionNotificationCardDriver = new CredentialingActionNotificationCardDriver()) {
        this.Driver = driver;
    }

    public get State(): CredentialingActionCardState {
        return {
            Notification: this.notification,
            Model: this.model,
            Busy: this.externalBusy || this.internalBusy,
            ErrorMessage: this.errorMessage,
            ResolvedBanner: this.effectiveResolvedBanner(),
        };
    }

    public SetNotification(
        notification: NotificationFeedRecord | null,
        context: NotificationCardContext = {},
        onStateChange?: (state: CredentialingActionCardState) => void,
    ): NotificationCardModel | null {
        const changedRecord = notification?.ID !== this.notification?.ID;
        this.notification = notification;
        this.context = context;
        if (changedRecord) {
            this.notificationEpoch++;
            this.localResolvedBanner = null;
            this.errorMessage = null;
            this.internalBusy = false;
        }
        this.recompute();
        onStateChange?.(this.State);
        return this.model;
    }

    public SetResolvedBanner(
        banner: NotificationResolvedBanner | null,
        onStateChange?: (state: CredentialingActionCardState) => void,
    ): void {
        this.externalResolvedBanner = banner;
        this.recompute();
        onStateChange?.(this.State);
    }

    public SetBusy(busy: boolean, onStateChange?: (state: CredentialingActionCardState) => void): void {
        this.externalBusy = Boolean(busy);
        onStateChange?.(this.State);
    }

    /**
     * Executes a declarative card action (`open-target`, `mark-done`, `mark-read`).
     * Enforces busy/resolved guards, invokes `executeAcknowledge` for real server completion,
     * and emits all matching callbacks.
     */
    public async HandleAction(
        actionKey: string,
        callbacks: CredentialingActionCardCallbacks = {},
        payload?: Record<string, unknown>,
    ): Promise<NotificationActionResult> {
        if (this.notification == null) {
            return {
                Handled: false,
                ActionKey: actionKey,
                Error: 'No notification is loaded.',
            };
        }
        if (this.externalBusy || this.internalBusy) {
            return {
                Handled: false,
                ActionKey: actionKey,
                Error: 'An action is already in progress.',
            };
        }

        const effectivePayload =
            this.context.ApplicationID != null && payload?.['ApplicationID'] == null
                ? { ...payload, ApplicationID: this.context.ApplicationID }
                : payload;
        const result = this.Driver.ResolveAction(actionKey, this.notification, effectivePayload);
        if (!result.Handled) {
            this.errorMessage = result.Error ?? 'This action is not available.';
            callbacks.onStateChange?.(this.State);
            return result;
        }

        if (actionKey === CREDENTIALING_CARD_ACTIONS.OpenTarget) {
            const epoch = this.notificationEpoch;
            const targetId = this.notification.ID;
            const wasUnread = Boolean(this.notification.Unread);
            this.internalBusy = true;
            this.errorMessage = null;
            callbacks.onStateChange?.(this.State);
            try {
                if (result.NavigationIntent != null) {
                    await callbacks.onNavigate?.(result.NavigationIntent);
                }
                if (result.MarkRead && wasUnread) {
                    await callbacks.onMarkReadChange?.({
                        NotificationID: targetId,
                        Unread: false,
                    });
                }
                return result;
            } finally {
                if (this.notificationEpoch === epoch && this.notification?.ID === targetId) {
                    this.internalBusy = false;
                    callbacks.onStateChange?.(this.State);
                }
            }
        }

        if (actionKey === CREDENTIALING_CARD_ACTIONS.MarkRead) {
            this.errorMessage = null;
            const nextUnread = result.MarkRead === true ? false : true;
            await callbacks.onMarkReadChange?.({
                NotificationID: this.notification.ID,
                Unread: nextUnread,
            });
            callbacks.onStateChange?.(this.State);
            return result;
        }

        if (actionKey === CREDENTIALING_CARD_ACTIONS.MarkDone) {
            if (this.model?.IsResolved) {
                return { Handled: true, ActionKey: actionKey, MarkDone: false };
            }
            const epoch = this.notificationEpoch;
            const targetId = this.notification.ID;
            const wasUnread = Boolean(this.notification.Unread);
            const hasServerExecutor = callbacks.executeAcknowledge != null;
            this.internalBusy = true;
            this.errorMessage = null;
            callbacks.onStateChange?.(this.State);
            try {
                let completedAt = new Date().toISOString();
                if (callbacks.executeAcknowledge != null) {
                    const ack = await callbacks.executeAcknowledge(targetId);
                    completedAt = ack.ActionCompletedAt;
                }
                const stillCurrent = this.notificationEpoch === epoch && this.notification?.ID === targetId;
                if (stillCurrent) {
                    this.localResolvedBanner = {
                        Title: 'Action completed',
                        CompletedAt: completedAt,
                        Tone: 'success',
                        Icon: 'fa-solid fa-circle-check',
                    };
                    this.recompute();
                }
                if (hasServerExecutor) {
                    await callbacks.onActionCompleted?.({ NotificationID: targetId });
                } else {
                    await callbacks.onMarkDone?.({ NotificationID: targetId });
                }
                if (wasUnread) {
                    await callbacks.onMarkReadChange?.({ NotificationID: targetId, Unread: false });
                }
                return result;
            } catch (err: unknown) {
                const message =
                    err instanceof Error && err.message.trim().length > 0
                        ? err.message
                        : 'Could not mark this notification done. Please try again.';
                if (this.notificationEpoch === epoch && this.notification?.ID === targetId) {
                    this.errorMessage = message;
                }
                return {
                    Handled: false,
                    ActionKey: actionKey,
                    Error: message,
                };
            } finally {
                if (this.notificationEpoch === epoch && this.notification?.ID === targetId) {
                    this.internalBusy = false;
                    callbacks.onStateChange?.(this.State);
                }
            }
        }

        return result;
    }

    /**
     * Renders the current card model into `container` using strictly safe DOM APIs
     * (`createElement` + `textContent`, zero `innerHTML`). Automatically re-renders on state updates.
     */
    public RenderInto(container: HTMLElement, callbacks: CredentialingActionCardCallbacks = {}): void {
        this.detachListeners();
        this.mountedContainer = container;
        const doc = container.ownerDocument;
        while (container.firstChild) {
            container.removeChild(container.firstChild);
        }

        const state = this.State;
        const model = state.Model;
        if (model == null) {
            return;
        }

        const article = doc.createElement('article');
        article.className = `cred-action-card${model.IsResolved ? ' is-resolved' : ''}${model.IsUnread ? ' is-unread' : ''}`;
        article.setAttribute('role', 'article');
        article.setAttribute('aria-busy', state.Busy ? 'true' : 'false');
        article.setAttribute('data-driver-key', model.DriverKey);
        article.setAttribute('data-notification-id', model.NotificationID);
        article.style.borderLeftColor = sanitizeColor(model.AccentColor, '#264FAF');

        // Header
        const header = doc.createElement('header');
        header.className = 'cred-action-card__header';

        const iconEl = doc.createElement('i');
        iconEl.className = sanitizeIconClass(model.Icon, 'fa-solid fa-clipboard-check');
        iconEl.setAttribute('aria-hidden', 'true');
        header.appendChild(iconEl);

        const titleEl = doc.createElement('h4');
        titleEl.className = 'cred-action-card__title';
        titleEl.textContent = model.Title;
        header.appendChild(titleEl);

        if (model.Badges.length > 0) {
            const badgesWrap = doc.createElement('div');
            badgesWrap.className = 'cred-action-card__badges';
            for (const badge of model.Badges) {
                const span = doc.createElement('span');
                span.className = `cred-action-card__badge cred-action-card__badge--${badge.Tone}`;
                span.setAttribute('data-badge-key', badge.Key);
                span.textContent = badge.Label;
                badgesWrap.appendChild(span);
            }
            header.appendChild(badgesWrap);
        }
        article.appendChild(header);

        // Body
        if (model.Body.length > 0) {
            const bodyEl = doc.createElement('p');
            bodyEl.className = 'cred-action-card__body';
            bodyEl.textContent = model.Body;
            article.appendChild(bodyEl);
        }

        // Metadata rows
        if (model.MetadataRows.length > 0) {
            const dl = doc.createElement('dl');
            dl.className = 'cred-action-card__meta';
            for (const row of model.MetadataRows) {
                const item = doc.createElement('div');
                item.className = 'cred-action-card__meta-row';
                item.setAttribute('data-meta-key', row.Key);

                const dt = doc.createElement('dt');
                dt.textContent = row.Label;
                const dd = doc.createElement('dd');
                dd.textContent = row.Value;

                item.appendChild(dt);
                item.appendChild(dd);
                dl.appendChild(item);
            }
            article.appendChild(dl);
        }

        // Resolved banner
        if (model.ResolvedBanner != null) {
            const banner = doc.createElement('div');
            banner.className = 'cred-action-card__resolved-banner';
            banner.setAttribute('role', 'status');
            banner.setAttribute('aria-live', 'polite');
            banner.textContent = model.ResolvedBanner.Detail
                ? `${model.ResolvedBanner.Title} — ${model.ResolvedBanner.Detail}`
                : model.ResolvedBanner.Title;
            article.appendChild(banner);
        }

        // Error feedback
        if (state.ErrorMessage != null) {
            const errorEl = doc.createElement('div');
            errorEl.className = 'cred-action-card__error';
            errorEl.setAttribute('role', 'alert');
            errorEl.textContent = state.ErrorMessage;
            article.appendChild(errorEl);
        }

        // Action buttons
        if (model.Actions.length > 0) {
            const footer = doc.createElement('footer');
            footer.className = 'cred-action-card__actions';
            for (const action of model.Actions) {
                const button = doc.createElement('button');
                button.type = 'button';
                button.className = `cred-action-card__btn cred-action-card__btn--${action.Variant}`;
                button.setAttribute('data-action-key', action.Key);
                button.disabled = Boolean(action.Disabled) || state.Busy;
                button.textContent = action.Label;

                const onClick = (): void => {
                    void this.HandleAction(action.Key, {
                        ...callbacks,
                        onStateChange: (nextState) => {
                            callbacks.onStateChange?.(nextState);
                            if (this.mountedContainer != null) {
                                this.RenderInto(this.mountedContainer, callbacks);
                            }
                        },
                    });
                };
                button.addEventListener('click', onClick);
                this.cleanupListeners.push(() => button.removeEventListener('click', onClick));
                footer.appendChild(button);
            }
            article.appendChild(footer);
        }

        container.appendChild(article);
    }

    /** Detaches DOM listeners and clears mounted references. */
    public Destroy(): void {
        this.detachListeners();
        this.mountedContainer = null;
    }

    private detachListeners(): void {
        for (const fn of this.cleanupListeners) {
            fn();
        }
        this.cleanupListeners = [];
    }

    private effectiveResolvedBanner(): NotificationResolvedBanner | null {
        return this.localResolvedBanner ?? this.externalResolvedBanner ?? this.context.ResolvedBanner ?? null;
    }

    private recompute(): void {
        if (this.notification == null) {
            this.model = null;
            return;
        }
        this.model = this.Driver.BuildCardModel(this.notification, {
            ...this.context,
            ResolvedBanner: this.effectiveResolvedBanner(),
        });
    }
}
