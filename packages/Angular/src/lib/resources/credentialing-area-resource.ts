/**
 * Base of every Credentialing resource component: decides, before anything else loads, whether the
 * signed-in user's roles serve this resource's area.
 *
 * The Application record's `DefaultNavItems` lists every item the app can show, so that Explorer's
 * route guard can resolve a deep link to any of them. What a user sees in the nav bar is decided per
 * user by `CredentialingApplication.GetNavItems()`, but a typed or shared URL can still open any item.
 * So each resource asks {@link AreaNav.CanOpen}; when the answer is no it renders only the
 * not-available panel, loads no widget and issues no data request of its own. (The standing load
 * itself issues none for a user holding neither internal role.) Data stays protected by the server
 * either way; this is so the screen says what is true.
 */
import { ChangeDetectorRef, Directive, OnInit, inject } from '@angular/core';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { AreaNav, type Standing } from '../application/area-nav';
import { StandingService } from '../shared/standing.service';
import { StudioMessages } from '../staff/studio-messages';

/** What a guarded resource is showing. */
export type AreaResourceState = 'Loading' | 'NotAvailable' | 'Error' | 'Open';

/** The sentence a resource shows to a user whose roles do not serve its area. */
export const AREA_NOT_AVAILABLE_MESSAGE = 'This area is not available to your account.';

/** Minimal structural subscription contract compatible with RxJS streams and test stubs. */
export interface AreaSubscribable<T> {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
    subscribe(next?: (value: T) => void): { unsubscribe(): void };
}

/** Options for {@link AreaResourceGuard.GuardAndOpen}. */
export interface AreaResourceOpenOptions {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
    readonly driverClass: string;
    readonly standingLoader: () => StandingService;
    readonly onOpen: (standing: Standing) => Promise<void>;
    readonly onFinally: () => void;
}

/**
 * Composable guard and reattach lifecycle helper shared by Credentialing Explorer resources.
 * Keeps role-gating, standing load, error handling, and tab reattach refresh in one place while
 * allowing every resource component to extend `BaseResourceComponent` directly.
 */
export class AreaResourceGuard {
    public State: AreaResourceState = 'Loading';
    public ErrorMessage = '';
    public readonly NotAvailableMessage = AREA_NOT_AVAILABLE_MESSAGE;
    public RefreshKey = 0;

    /** Subscribes to Explorer's tab reattach stream and unsubscribes on destroy. */
    public BindReattach(
        navigationService: NavigationService | null | undefined,
        resource: object,
        destroy$: AreaSubscribable<void>,
        onReattached: () => void,
    ): void {
        if (!navigationService?.ResourceReattached$) {
            return;
        }
        const reattached = navigationService.ResourceReattached$.subscribe((reattachedResource) => {
            if (reattachedResource === resource) {
                onReattached();
            }
        });
        destroy$.subscribe(() => reattached.unsubscribe());
    }

    /** Increments {@link RefreshKey} when Explorer restores an already-open tab. */
    public OnReattached(markForCheck: () => void): void {
        if (this.State !== 'Open') {
            return;
        }
        this.RefreshKey++;
        markForCheck();
    }

    /** Loads standing, verifies {@link AreaNav.CanOpen}, opens the resource, and notifies completion. */
    public async GuardAndOpen(options: AreaResourceOpenOptions): Promise<void> {
        try {
            const standing = await options.standingLoader().Load();
            if (!AreaNav.CanOpen(standing, options.driverClass)) {
                this.State = 'NotAvailable';
                return;
            }
            await options.onOpen(standing);
            if (this.State === 'Loading') {
                this.State = 'Open';
            }
        } catch (e) {
            this.ErrorMessage = StudioMessages.FromError(e, 'load');
            this.State = 'Error';
        } finally {
            options.onFinally();
        }
    }
}

@Directive()
export abstract class CredentialingAreaResource extends BaseResourceComponent implements OnInit {
    protected readonly cdr = inject(ChangeDetectorRef);
    protected readonly areaGuard = new AreaResourceGuard();

    public get State(): AreaResourceState {
        return this.areaGuard.State;
    }
    public set State(value: AreaResourceState) {
        this.areaGuard.State = value;
    }

    public get ErrorMessage(): string {
        return this.areaGuard.ErrorMessage;
    }
    public set ErrorMessage(value: string) {
        this.areaGuard.ErrorMessage = value;
    }

    public readonly NotAvailableMessage = AREA_NOT_AVAILABLE_MESSAGE;

    /**
     * Increases each time Explorer shows this resource's cached tab again. Explorer keeps a resource
     * component alive while its tab is hidden and runs no init when it comes back
     * (`NavigationService.ResourceReattached$`), so a page bound to this reloads its data then:
     * otherwise an answer the reader drafted, or a document uploaded on another screen, would not show
     * until the browser reloaded.
     */
    public get RefreshKey(): number {
        return this.areaGuard.RefreshKey;
    }
    public set RefreshKey(value: number) {
        this.areaGuard.RefreshKey = value;
    }

    /** The registration name of the subclass, as `AreaNav` knows it. */
    protected abstract get DriverClass(): string;

    /** Runs once the user may open this resource; the place for the subclass's own loading. */
    protected async OnOpen(_standing: Standing): Promise<void> {
        // Nothing beyond the guard by default.
    }

    override ngOnInit(): void {
        super.ngOnInit();
        this.areaGuard.BindReattach(this.navigationService, this, this.destroy$, () => this.OnReattached());
        void this.GuardAndOpen();
    }

    /** Explorer showed this cached resource again: pages bound to {@link RefreshKey} reload. */
    protected OnReattached(): void {
        this.areaGuard.OnReattached(() => this.cdr.markForCheck());
    }

    /** The standing service reading through this component's provider. */
    protected StandingLoader(): StandingService {
        return StandingService.ForProvider(this.ProviderToUse);
    }

    /**
     * Opens the resource when the user's standing serves its area. `OnOpen` may itself decide what the
     * resource shows (a subject in the URL the user holds no contact on is `NotAvailable`); that decision
     * stands, and only a resource still `Loading` becomes `Open`.
     */
    protected async GuardAndOpen(): Promise<void> {
        await this.areaGuard.GuardAndOpen({
            driverClass: this.DriverClass,
            standingLoader: () => this.StandingLoader(),
            onOpen: (standing) => this.OnOpen(standing),
            onFinally: () => {
                this.cdr.markForCheck();
                this.NotifyLoadComplete();
            },
        });
    }
}
