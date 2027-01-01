import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    Directive,
    EventEmitter,
    Input,
    OnChanges,
    Output,
    inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import * as MJNgNotifications from '@memberjunction/ng-notifications';
import { NavigationService } from '@memberjunction/ng-shared';
import {
    AcknowledgeNotificationOperation,
    CREDENTIALING_ACTION_CARD_DRIVER_KEY,
    CREDENTIALING_APPLICATION_NAME,
    CREDENTIALING_CARD_ACTIONS,
    CredentialingActionNotificationCardDriver,
    RegisterCredentialingActionNotificationCardDriver,
    type NotificationCardModel,
    type NotificationFeedRecord,
    type NotificationNavigationIntent,
    type NotificationResolvedBanner,
} from '@mj-biz-apps/credentialing-core';
import { PIPELINE_APPLICATION_CONFIG_KEY } from '../staff/pipeline/pipeline-data';
import { CredentialingActionNotificationCardController } from './credentialing-action-notification-card.controller';

/**
 * Abstract Angular base class mirroring `@memberjunction/ng-notifications`'s Edge 10
 * `BaseNotificationCardComponent` contract so Credentialing's card compiles cleanly on
 * Edge 6–8 and registers seamlessly against the Edge 10 runtime base class when present.
 */
@Directive()
export abstract class CredentialingBaseNotificationCardComponent {
    public abstract get Notification(): NotificationFeedRecord | null;
    public abstract set Notification(value: NotificationFeedRecord | null);
    public abstract get ResolvedBanner(): NotificationResolvedBanner | null;
    public abstract set ResolvedBanner(value: NotificationResolvedBanner | null);
    public abstract get Busy(): boolean;
    public abstract set Busy(value: boolean);

    @Output() public Navigate = new EventEmitter<NotificationNavigationIntent>();
    @Output() public MarkReadChange = new EventEmitter<{ NotificationID: string; Unread: boolean }>();
    @Output() public MarkDone = new EventEmitter<{ NotificationID: string }>();
    @Output() public ActionCompleted = new EventEmitter<{ NotificationID: string }>();
}

/** Injectable executor override for server-side acknowledgement (defaults to `AcknowledgeNotificationOperation`). */
export type AcknowledgeNotificationExecutor = (
    notificationId: string,
    provider: IMetadataProvider,
) => Promise<{ ActionCompletedAt: string; AlreadyCompleted?: boolean }>;

async function defaultAcknowledgeExecutor(
    notificationId: string,
    provider: IMetadataProvider,
): Promise<{ ActionCompletedAt: string; AlreadyCompleted?: boolean }> {
    const result = await new AcknowledgeNotificationOperation().Execute(
        { NotificationID: notificationId, MarkRead: true },
        { provider },
    );
    if (!result.Success || result.Output == null) {
        throw new Error(result.ErrorMessage || 'Could not complete this notification. Please try again.');
    }
    return {
        ActionCompletedAt: result.Output.ActionCompletedAt,
        AlreadyCompleted: result.Output.AlreadyCompleted,
    };
}

/**
 * Angular custom notification card component for BizApps Credentialing's 10 action-needed
 * notification types (`CardDriverClass = 'CredentialingActionNotificationCard'`).
 *
 * - Delegates pure view-model computation and `CredentialingTarget` deep-link intent construction
 *   to the L0 {@link CredentialingActionNotificationCardDriver} via the L1
 *   {@link CredentialingActionNotificationCardController}.
 * - Navigates directly to the target Credentialing screen (`Pipeline`, `Workspace`, `Standards`,
 *   `My Applications`, `My Credentials`, `Decisions`, `Committee Docket`) without triggering
 *   Explorer's temporary record redirect-tab flash.
 * - Wires the "Mark done" action to the real server-side `Credentialing.AcknowledgeNotification`
 *   remotable operation, stamping `ActionCompletedAt` and immediately emitting `ActionCompleted`.
 */
@Component({
    standalone: true,
    selector: 'bizapps-cred-action-notification-card',
    imports: [CommonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (Model; as model) {
            <article
                class="cred-notif-card"
                [class.cred-notif-card--resolved]="model.IsResolved"
                [class.cred-notif-card--unread]="model.IsUnread"
                [style.border-left-color]="model.AccentColor"
                [attr.aria-busy]="IsBusy ? 'true' : 'false'"
                role="article">
                <header class="cred-notif-card__header">
                    <span class="cred-notif-card__icon" [style.color]="model.AccentColor" aria-hidden="true">
                        <i [class]="model.Icon"></i>
                    </span>
                    <div class="cred-notif-card__heading">
                        <h4 class="cred-notif-card__title">{{ model.Title }}</h4>
                        @if (model.Badges.length > 0) {
                            <div class="cred-notif-card__badges">
                                @for (badge of model.Badges; track badge.Key) {
                                    <span
                                        [class]="'cred-notif-card__badge cred-notif-card__badge--' + badge.Tone">
                                        @if (badge.Icon) {
                                            <i [class]="badge.Icon" aria-hidden="true"></i>
                                        }
                                        <span>{{ badge.Label }}</span>
                                    </span>
                                }
                            </div>
                        }
                    </div>
                </header>

                @if (model.Body) {
                    <p class="cred-notif-card__body">{{ model.Body }}</p>
                }

                @if (model.MetadataRows.length > 0) {
                    <dl class="cred-notif-card__meta">
                        @for (row of model.MetadataRows; track row.Key) {
                            <div class="cred-notif-card__meta-item">
                                <dt class="cred-notif-card__meta-label">{{ row.Label }}</dt>
                                <dd class="cred-notif-card__meta-value">{{ row.Value }}</dd>
                            </div>
                        }
                    </dl>
                }

                @if (model.ResolvedBanner; as banner) {
                    <div class="cred-notif-card__resolved" role="status" aria-live="polite">
                        <i class="fa-solid fa-circle-check" aria-hidden="true"></i>
                        <span>{{ banner.Title }}</span>
                        @if (banner.Detail) {
                            <span class="cred-notif-card__resolved-detail">— {{ banner.Detail }}</span>
                        }
                    </div>
                }

                @if (ErrorMessage) {
                    <div class="cred-notif-card__error" role="alert">
                        <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                        <span>{{ ErrorMessage }}</span>
                    </div>
                }

                @if (model.Actions.length > 0) {
                    <footer class="cred-notif-card__actions">
                        @for (action of model.Actions; track action.Key) {
                            <button
                                type="button"
                                [class]="'cred-notif-card__btn cred-notif-card__btn--' + action.Variant"
                                [disabled]="action.Disabled || IsBusy"
                                (click)="OnActionClick(action.Key)">
                                @if (action.Icon) {
                                    <i [class]="action.Icon" aria-hidden="true"></i>
                                }
                                <span>{{ action.Label }}</span>
                            </button>
                        }
                    </footer>
                }
            </article>
        }
    `,
    styles: [
        `
            :host {
                display: block;
            }
            .cred-notif-card {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-2, 0.5rem);
                padding: var(--mj-space-3, 0.75rem) var(--mj-space-4, 1rem);
                border: 1px solid var(--mj-border-default, #e2e8f0);
                border-left: 4px solid #264faf;
                border-radius: var(--mj-radius-md, 8px);
                background: var(--mj-bg-surface, #ffffff);
                color: var(--mj-text-primary, #0f172a);
            }
            .cred-notif-card--resolved {
                opacity: 0.85;
                background: var(--mj-bg-surface-subtle, #f8fafc);
            }
            .cred-notif-card__header {
                display: flex;
                align-items: flex-start;
                gap: var(--mj-space-2, 0.5rem);
            }
            .cred-notif-card__icon {
                flex: 0 0 auto;
                margin-top: 2px;
                font-size: 1rem;
            }
            .cred-notif-card__heading {
                flex: 1 1 auto;
                min-width: 0;
            }
            .cred-notif-card__title {
                margin: 0;
                font-size: 0.9375rem;
                font-weight: 600;
                line-height: 1.3;
            }
            .cred-notif-card__badges {
                display: flex;
                flex-wrap: wrap;
                gap: 0.375rem;
                margin-top: 0.25rem;
            }
            .cred-notif-card__badge {
                display: inline-flex;
                align-items: center;
                gap: 0.25rem;
                padding: 0.125rem 0.5rem;
                border-radius: 9999px;
                font-size: 0.75rem;
                font-weight: 600;
            }
            .cred-notif-card__badge--danger {
                background: #fee2e2;
                color: #991b1b;
            }
            .cred-notif-card__badge--warning {
                background: #fef3c7;
                color: #92400e;
            }
            .cred-notif-card__badge--info {
                background: #dbeafe;
                color: #1e40af;
            }
            .cred-notif-card__badge--success {
                background: #dcfce7;
                color: #166534;
            }
            .cred-notif-card__badge--neutral {
                background: #f1f5f9;
                color: #334155;
            }
            .cred-notif-card__body {
                margin: 0;
                font-size: 0.875rem;
                line-height: 1.45;
                color: var(--mj-text-secondary, #334155);
            }
            .cred-notif-card__meta {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
                gap: 0.375rem 0.75rem;
                margin: 0;
                padding: 0.5rem 0.625rem;
                border-radius: var(--mj-radius-sm, 6px);
                background: var(--mj-bg-surface-subtle, #f8fafc);
                font-size: 0.8125rem;
            }
            .cred-notif-card__meta-item {
                display: flex;
                flex-direction: column;
                gap: 0.125rem;
            }
            .cred-notif-card__meta-label {
                font-size: 0.7rem;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.03em;
                color: var(--mj-text-muted, #64748b);
            }
            .cred-notif-card__meta-value {
                margin: 0;
                font-weight: 500;
                color: var(--mj-text-primary, #0f172a);
                overflow-wrap: anywhere;
            }
            .cred-notif-card__resolved {
                display: flex;
                align-items: center;
                gap: 0.375rem;
                padding: 0.375rem 0.625rem;
                border-radius: var(--mj-radius-sm, 6px);
                background: #dcfce7;
                color: #166534;
                font-size: 0.8125rem;
                font-weight: 500;
            }
            .cred-notif-card__error {
                display: flex;
                align-items: center;
                gap: 0.375rem;
                padding: 0.375rem 0.625rem;
                border-radius: var(--mj-radius-sm, 6px);
                background: #fee2e2;
                color: #991b1b;
                font-size: 0.8125rem;
            }
            .cred-notif-card__actions {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 0.5rem;
                padding-top: 0.25rem;
            }
            .cred-notif-card__btn {
                display: inline-flex;
                align-items: center;
                gap: 0.375rem;
                padding: 0.375rem 0.75rem;
                border-radius: var(--mj-radius-sm, 6px);
                border: 1px solid transparent;
                font-size: 0.8125rem;
                font-weight: 600;
                cursor: pointer;
            }
            .cred-notif-card__btn:disabled {
                opacity: 0.55;
                cursor: not-allowed;
            }
            .cred-notif-card__btn--primary {
                background: #264faf;
                color: #ffffff;
            }
            .cred-notif-card__btn--secondary {
                background: var(--mj-bg-surface, #ffffff);
                border-color: var(--mj-border-strong, #cbd5e1);
                color: var(--mj-text-primary, #0f172a);
            }
            .cred-notif-card__btn--ghost {
                background: transparent;
                color: var(--mj-text-secondary, #475569);
            }
        `,
    ],
})
export class CredentialingActionNotificationCardComponent
    extends CredentialingBaseNotificationCardComponent
    implements OnChanges
{
    public static readonly DriverKey = CREDENTIALING_ACTION_CARD_DRIVER_KEY;

    private readonly cdr = inject(ChangeDetectorRef, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private readonly appManager = inject(ApplicationManager, { optional: true });

    public readonly Controller: CredentialingActionNotificationCardController;
    public AcknowledgeExecutor: AcknowledgeNotificationExecutor = defaultAcknowledgeExecutor;
    public ProviderToUse: IMetadataProvider | null = null;

    private _notification: NotificationFeedRecord | null = null;
    private _resolvedBanner: NotificationResolvedBanner | null = null;
    private _busy = false;

    @Input()
    public override get Notification(): NotificationFeedRecord | null {
        return this._notification;
    }
    public override set Notification(value: NotificationFeedRecord | null) {
        this._notification = value;
        this.Controller?.SetNotification(value);
        this.cdr?.markForCheck();
    }

    @Input()
    public override get ResolvedBanner(): NotificationResolvedBanner | null {
        return this._resolvedBanner;
    }
    public override set ResolvedBanner(value: NotificationResolvedBanner | null) {
        this._resolvedBanner = value;
        this.Controller?.SetResolvedBanner(value);
        this.cdr?.markForCheck();
    }

    @Input()
    public override get Busy(): boolean {
        return this._busy;
    }
    public override set Busy(value: boolean) {
        this._busy = value;
        this.Controller?.SetBusy(value);
        this.cdr?.markForCheck();
    }

    public constructor() {
        super();
        this.Controller = new CredentialingActionNotificationCardController(
            new CredentialingActionNotificationCardDriver(),
        );
        if (this._busy) this.Controller.SetBusy(this._busy);
        if (this._resolvedBanner) this.Controller.SetResolvedBanner(this._resolvedBanner);
        if (this._notification) this.Controller.SetNotification(this._notification);
    }

    public get Model(): NotificationCardModel | null {
        return this.Controller.State.Model;
    }

    public get IsBusy(): boolean {
        return this.Controller.State.Busy;
    }

    public get IsResolved(): boolean {
        return Boolean(this.Controller.State.Model?.IsResolved);
    }

    public get ErrorMessage(): string | null {
        return this.Controller.State.ErrorMessage;
    }

    public ngOnChanges(): void {
        this.Controller.SetBusy(this.Busy);
        this.Controller.SetResolvedBanner(this.ResolvedBanner);
        this.Controller.SetNotification(this.Notification);
        this.cdr?.markForCheck();
    }

    public async OnActionClick(actionKey: string): Promise<void> {
        await this.Controller.HandleAction(actionKey, {
            onNavigate: async (intent) => {
                this.Navigate.emit(intent);
                // When rendered outside an Edge 10 Inbox host (no Navigate listener), navigate directly
                // via Explorer's NavigationService so there is still zero redirect-tab flash.
                if (!this.Navigate.observed && this.navigation != null && intent.NavItemLabel != null) {
                    const credApp = this.appManager?.GetAppByName(CREDENTIALING_APPLICATION_NAME);
                    const queryParams = intent.QueryParams ?? {};
                    const appId = queryParams['applicationId'];
                    const config: Record<string, string> =
                        intent.NavItemLabel === 'Pipeline' && appId
                            ? { ...queryParams, [PIPELINE_APPLICATION_CONFIG_KEY]: appId }
                            : { ...queryParams };
                    await this.navigation.OpenNavItemByName(intent.NavItemLabel, config, credApp?.ID ?? intent.ApplicationID, {
                        queryParams,
                    });
                }
            },
            onMarkReadChange: (event) => {
                this.MarkReadChange.emit(event);
            },
            onMarkDone: (event) => {
                this.MarkDone.emit(event);
            },
            onActionCompleted: (event) => {
                this.ActionCompleted.emit(event);
            },
            executeAcknowledge: async (notificationId) => {
                const provider = this.ProviderToUse ?? Metadata.Provider;
                return this.AcknowledgeExecutor(notificationId, provider);
            },
            onStateChange: () => {
                this.cdr?.markForCheck();
            },
        });
    }

    public async OnOpenClick(): Promise<void> {
        await this.OnActionClick(CREDENTIALING_CARD_ACTIONS.OpenTarget);
    }

    public async OnMarkDoneClick(): Promise<void> {
        await this.OnActionClick(CREDENTIALING_CARD_ACTIONS.MarkDone);
    }
}

/**
 * Registers {@link CredentialingActionNotificationCardComponent} in MJ's `ClassFactory`:
 * 1. Always registers under {@link CredentialingBaseNotificationCardComponent} with key
 *    `'CredentialingActionNotificationCard'`.
 * 2. When `@memberjunction/ng-notifications` exports `BaseNotificationCardComponent` at runtime
 *    (Edge 10+), or when `runtimeBaseClass` is provided explicitly, also registers under that
 *    base class so MJ Explorer's Unified Inbox discovers the card automatically.
 */
export function RegisterCredentialingActionNotificationCard(
    runtimeBaseClass?: new (...args: unknown[]) => unknown,
): { RegisteredLocal: boolean; RegisteredRuntimeBase: boolean } {
    MJGlobal.Instance.ClassFactory.Register(
        CredentialingBaseNotificationCardComponent,
        CredentialingActionNotificationCardComponent,
        CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        0,
        true,
    );

    const detectedRuntimeBase =
        runtimeBaseClass ??
        ((MJNgNotifications as Record<string, unknown>)['BaseNotificationCardComponent'] as
            | (new (...args: unknown[]) => unknown)
            | undefined);

    if (typeof detectedRuntimeBase === 'function') {
        MJGlobal.Instance.ClassFactory.Register(
            detectedRuntimeBase,
            CredentialingActionNotificationCardComponent,
            CREDENTIALING_ACTION_CARD_DRIVER_KEY,
            0,
            true,
        );
        return { RegisteredLocal: true, RegisteredRuntimeBase: true };
    }
    return { RegisteredLocal: true, RegisteredRuntimeBase: false };
}

/** Tree-shaking anchor & startup registration hook called by `LoadBizAppsCredentialingClient()`. */
export function LoadCredentialingActionNotificationCard(): void {
    RegisterCredentialingActionNotificationCardDriver();
    RegisterCredentialingActionNotificationCard();
}
