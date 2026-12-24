import { ChangeDetectorRef, Directive, type OnChanges, type OnDestroy, type OnInit, type SimpleChanges, inject } from '@angular/core';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import type { CredentialingSpaceBundle } from '../credentialing-space-bundle';
import { CredentialingSpaceDataService } from '../credentialing-space-data.service';

/**
 * Base of every Credentialing space tab: loads the space's bundle from {@link CredentialingSpaceDataService},
 * redraws when it reloads, and answers the band question the Team tabs gate on.
 */
@Directive()
export abstract class CredentialingSpaceTabBase extends BaseSpaceTab implements OnInit, OnChanges, OnDestroy {
    protected readonly cdr = inject(ChangeDetectorRef);
    protected readonly data = inject(CredentialingSpaceDataService);
    private unsubscribe: (() => void) | null = null;
    private loadedKey = '';

    public Bundle: CredentialingSpaceBundle | null = null;
    public Loading = false;
    /** Bumped on each reload, so hosted pages that take a `RefreshKey` reload too. */
    public RefreshKey = 0;

    /** Team tabs show nothing to a viewer who cannot see the Team band. */
    public get CanSeeTeamSide(): boolean {
        return this.Bundle?.CanSeeTeamSide === true;
    }

    public ngOnInit(): void {
        this.unsubscribe = this.data.OnBundleChanged((key) => {
            if (key === (this.SpaceId ?? '').trim().toLowerCase()) {
                const next = this.data.PeekBundleSync(this.SpaceId);
                if (next) {
                    this.Bundle = next;
                    this.RefreshKey++;
                }
                this.OnBundleChanged();
                this.cdr.markForCheck();
            }
        });
        void this.load();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (('SpaceId' in changes && !changes['SpaceId'].firstChange) || ('SpaceTypeCode' in changes && !changes['SpaceTypeCode'].firstChange)) {
            void this.load();
        }
    }

    public ngOnDestroy(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
    }

    /** Reloads the bundle from the server (after a change made in this tab). */
    public async Reload(): Promise<void> {
        this.loadedKey = '';
        await this.load(true);
    }

    /** Called once the bundle is (re)loaded or a header action asked this space for a view. */
    protected OnBundleChanged(): void {
        // Subclasses react here.
    }

    private async load(force = false): Promise<void> {
        const spaceID = (this.SpaceId ?? '').trim();
        if (!spaceID) {
            return;
        }
        const key = `${this.SpaceTypeCode}:${spaceID.toLowerCase()}`;
        if (!force && this.loadedKey === key && this.Bundle) {
            return;
        }
        this.loadedKey = key;
        this.Loading = this.Bundle == null;
        this.cdr.markForCheck();
        try {
            this.Bundle = await this.data.LoadBundle(spaceID, this.SpaceTypeCode, this.ProviderToUse, force);
            this.OnBundleChanged();
        } finally {
            this.Loading = false;
            this.cdr.markForCheck();
        }
    }
}

/** Styles every Credentialing tab shares (tokens only). */
export const CREDENTIALING_TAB_STYLES = `
    :host { display: block; }
    .cred-tab { display: flex; flex-direction: column; gap: var(--mj-space-4, 16px); padding: var(--mj-space-4, 16px) var(--mj-space-5, 20px) var(--mj-space-6, 28px); color: var(--mj-text-primary); }
    .cred-tab__section { border: 1px solid var(--mj-border-default); border-radius: var(--mj-radius-lg, 12px); background: var(--mj-bg-surface-card); padding: var(--mj-space-4, 16px); display: flex; flex-direction: column; gap: var(--mj-space-2, 8px); }
    .cred-tab__title { margin: 0; font-size: var(--mj-text-base, 1rem); font-weight: 650; }
    .cred-tab__muted { color: var(--mj-text-secondary); font-size: var(--mj-text-sm, 0.875rem); margin: 0; }
    .cred-tab__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--mj-space-2, 8px); }
    .cred-tab__row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--mj-space-2, 8px); padding: var(--mj-space-2, 8px) 0; border-bottom: 1px solid var(--mj-border-subtle); }
    .cred-tab__row:last-child { border-bottom: none; }
    .cred-tab__badge { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; font-size: var(--mj-text-xs, 0.75rem); font-weight: 600; background: var(--mj-bg-surface-sunken); color: var(--mj-text-secondary); }
    .cred-tab__badge--warn { background: var(--mj-status-warning-bg); color: var(--mj-status-warning-text); }
    .cred-tab__badge--danger { background: var(--mj-status-error-bg); color: var(--mj-status-error-text); }
    .cred-tab__badge--ok { background: var(--mj-status-success-bg); color: var(--mj-status-success-text); }
    .cred-tab__actions { display: flex; flex-wrap: wrap; gap: var(--mj-space-2, 8px); }
    .cred-tab__letter { white-space: pre-wrap; margin: 0; font-family: inherit; }
`;
