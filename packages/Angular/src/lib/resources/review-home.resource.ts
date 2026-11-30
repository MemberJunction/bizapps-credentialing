/**
 * Review home — the Review area for reviewers and committee members. Assignments arrive with the review workflow; until then it says there are none.
 * Guarded by {@link CredentialingAreaResource}: only a holder of Credentialing Reviewer or Credentialing Committee opens it.
 * Each message is a live region (`mj-empty-state` with `role="status"`).
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJEmptyStateComponent,
    MJPageBodyComponent,
    MJPageHeaderComponent,
    MJPageLayoutComponent,
} from '@memberjunction/ng-ui-components';
import {
    MJBadgeComponent,
    MJCardBodyDirective,
    MJCardComponent,
    MJCardHeaderDirective,
    MJIconComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJStatTileComponent,
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { CredentialingResource, CredentialingRole, type Standing } from '../application/area-nav';
import { StandingService } from '../shared/standing.service';
import { AREA_NOT_AVAILABLE_MESSAGE, AreaResourceGuard, type AreaResourceState } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingReviewHomeResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-review-home-resource',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        SharedGenericModule,
        MJAlertComponent,
        MJEmptyStateComponent,
        MJPageLayoutComponent,
        MJPageHeaderComponent,
        MJPageBodyComponent,
        MJSurfaceComponent,
        MJSurfaceBodyDirective,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJStatTileComponent,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJIconComponent,
    ],
    template: `
        <mj-page-layout>
            <mj-page-header
                Title="Assignments"
                Icon="fa-solid fa-clipboard-check"
                Subtitle="Assigned accreditation reviews and committee decisions.">
                @if (State === 'Open') {
                    <div meta class="cred-resource-meta">
                        @if (HasReviewerRole) {
                            <mj-badge Tone="info" Variant="subtle" Size="sm" [Pill]="true">Reviewer</mj-badge>
                        }
                        @if (HasCommitteeRole) {
                            <mj-badge Tone="success" Variant="subtle" Size="sm" [Pill]="true">Committee</mj-badge>
                        }
                        <mj-badge Tone="neutral" Variant="outline" Size="sm" [Pill]="true">0 assigned</mj-badge>
                    </div>
                }
            </mj-page-header>
            <mj-page-body>
                <mj-surface class="cred-resource-hero" Level="bare" Frameless Padding="none">
                    <div mjSurfaceBody class="cred-resource-stack">
                        @switch (State) {
                            @case ('Loading') {
                                <mj-loading Text="Loading..."></mj-loading>
                            }
                            @case ('NotAvailable') {
                                <mj-card Level="base" Padding="md" Gap="sm">
                                    <div mjCardBody>
                                        <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                                    </div>
                                </mj-card>
                            }
                            @case ('Error') {
                                <mj-card Level="base" Tone="danger" Padding="md" Gap="sm">
                                    <div mjCardBody>
                                        <mj-alert Variant="error" Title="Assignments could not load" [Message]="ErrorMessage"></mj-alert>
                                    </div>
                                </mj-card>
                            }
                            @case ('Open') {
                                <mj-card class="cred-resource-kpi-card" Level="bare" Frameless Padding="none" Gap="sm">
                                    <div mjCardBody class="cred-kpi-grid">
                                        <mj-stat-tile
                                            Label="Open assignments"
                                            [Value]="0"
                                            IconName="activity"
                                            IconTone="neutral"
                                            BadgeText="Queue"
                                            BadgeTone="neutral"
                                            Size="sm">
                                        </mj-stat-tile>
                                        <mj-stat-tile
                                            Label="Reviewer access"
                                            [Value]="HasReviewerRole ? 'Enabled' : 'Inactive'"
                                            IconName="user"
                                            [IconTone]="HasReviewerRole ? 'info' : 'neutral'"
                                            [BadgeText]="HasReviewerRole ? 'Active' : 'Not assigned'"
                                            [BadgeTone]="HasReviewerRole ? 'info' : 'neutral'"
                                            Size="sm">
                                        </mj-stat-tile>
                                        <mj-stat-tile
                                            Label="Committee docket"
                                            [Value]="HasCommitteeRole ? 'Enabled' : 'Inactive'"
                                            IconName="check"
                                            [IconTone]="HasCommitteeRole ? 'success' : 'neutral'"
                                            [BadgeText]="HasCommitteeRole ? 'Active' : 'Not assigned'"
                                            [BadgeTone]="HasCommitteeRole ? 'success' : 'neutral'"
                                            Size="sm">
                                        </mj-stat-tile>
                                    </div>
                                </mj-card>

                                <mj-card class="cred-review-queue-card" Level="base" Padding="md" Gap="sm">
                                    <div mjCardHeader class="cred-resource-section-head">
                                        <mj-icon Name="info" Size="sm" Tone="info" [Decorative]="true"></mj-icon>
                                        <span class="cred-resource-section-title">Review queue status</span>
                                        <mj-badge Tone="neutral" Variant="subtle" Size="xs" [Pill]="true">Up to date</mj-badge>
                                    </div>
                                    <div mjCardBody class="cred-resource-stack">
                                        <div class="cred-resource-rows">
                                            <mj-row Density="sm">
                                                <span mjRowLeading>
                                                    <i class="fa-solid fa-clipboard-check" aria-hidden="true"></i>
                                                </span>
                                                <span mjRowContent>Reviewer assignment queue</span>
                                                <span mjRowTrailing>
                                                    <mj-badge [Tone]="HasReviewerRole ? 'info' : 'neutral'" Variant="subtle" Size="xs" [Pill]="true">
                                                        {{ HasReviewerRole ? 'Ready' : 'No role' }}
                                                    </mj-badge>
                                                </span>
                                            </mj-row>
                                            <mj-row Density="sm">
                                                <span mjRowLeading>
                                                    <i class="fa-solid fa-scale-balanced" aria-hidden="true"></i>
                                                </span>
                                                <span mjRowContent>Committee decision docket</span>
                                                <span mjRowTrailing>
                                                    <mj-badge [Tone]="HasCommitteeRole ? 'success' : 'neutral'" Variant="subtle" Size="xs" [Pill]="true">
                                                        {{ HasCommitteeRole ? 'Ready' : 'No role' }}
                                                    </mj-badge>
                                                </span>
                                            </mj-row>
                                        </div>
                                        <mj-empty-state Icon="fa-solid fa-clipboard-check" Message="You have no review assignments." Role="status"></mj-empty-state>
                                    </div>
                                </mj-card>
                            }
                        }
                    </div>
                </mj-surface>
            </mj-page-body>
        </mj-page-layout>
    `,
    styles: [`
        :host { display: block; width: 100%; height: 100%; }
        .cred-resource-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mj-space-2); }
        .cred-resource-stack { display: flex; flex-direction: column; gap: var(--mj-space-4); }
        .cred-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: var(--mj-space-3); }
        .cred-resource-section-head { display: flex; align-items: center; gap: var(--mj-space-2); }
        .cred-resource-section-title { font-size: var(--mj-text-sm); font-weight: var(--mj-font-semibold); color: var(--mj-text-primary); }
        .cred-resource-rows { display: flex; flex-direction: column; gap: var(--mj-space-1); }
    `],
})
export class CredentialingReviewHomeResource extends BaseResourceComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private readonly areaGuard = new AreaResourceGuard();
    public RoleNames: readonly string[] = [];

    public get State(): AreaResourceState {
        return this.areaGuard.State;
    }

    public get ErrorMessage(): string {
        return this.areaGuard.ErrorMessage;
    }

    public readonly NotAvailableMessage = AREA_NOT_AVAILABLE_MESSAGE;

    public get RefreshKey(): number {
        return this.areaGuard.RefreshKey;
    }

    override ngOnInit(): void {
        super.ngOnInit();
        this.areaGuard.BindReattach(this.navigationService, this, this.destroy$, () =>
            this.areaGuard.OnReattached(() => this.cdr?.markForCheck()),
        );
        void this.areaGuard.GuardAndOpen({
            driverClass: CredentialingResource.ReviewHome,
            standingLoader: () => StandingService.ForProvider(this.ProviderToUse),
            onOpen: async (standing: Standing) => {
                this.RoleNames = [...standing.RoleNames];
            },
            onFinally: () => {
                this.cdr?.markForCheck();
                this.NotifyLoadComplete();
            },
        });
    }

    public get HasReviewerRole(): boolean {
        return this.RoleNames.includes(CredentialingRole.Reviewer);
    }

    public get HasCommitteeRole(): boolean {
        return this.RoleNames.includes(CredentialingRole.Committee);
    }

    public get HasNavigationService(): boolean {
        return this.navigation != null;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Assignments';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-clipboard-check';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingReviewHomeResource(): void {
    void CredentialingReviewHomeResource;
}
