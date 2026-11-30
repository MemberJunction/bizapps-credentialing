/**
 * Staff Pipeline resource — rendered as a tab in MJ Explorer.
 *
 * Guarded by {@link CredentialingAreaResource}: only a holder of Credentialing Staff opens it.
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, ViewChild, inject } from '@angular/core';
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
    MJIconComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJStatTileComponent,
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { CredentialingResource, type StaffOrganization, type Standing } from '../application/area-nav';
import { StandingService } from '../shared/standing.service';
import { RequestedPipelineApplicationID, type PipelineApplicationRow } from '../staff/pipeline/pipeline-data';
import { PipelinePage } from '../staff/pipeline/pipeline.page';
import { AREA_NOT_AVAILABLE_MESSAGE, AreaResourceGuard, type AreaResourceState } from './credentialing-area-resource';

/** Aggregated application stage counts displayed in the Staff Pipeline KPI strip. */
export interface PipelineStageSummary {
    Total: number;
    Draft: number;
    InReview: number;
    Committee: number;
    Decided: number;
}

@RegisterClass(BaseResourceComponent, 'CredentialingPipelineResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-pipeline-resource',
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
        MJCardBodyDirective,
        MJStatTileComponent,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJIconComponent,
        PipelinePage,
    ],
    template: `
        <mj-page-layout>
            <mj-page-header
                Title="Pipeline"
                Icon="fa-solid fa-inbox"
                Subtitle="Monitor application stages and manage applicant invitations.">
                @if (State === 'Open') {
                    <div meta class="cred-resource-meta">
                        <mj-badge Tone="info" Variant="subtle" Size="sm" [Pill]="true">
                            {{ Organizations.length }} {{ Organizations.length === 1 ? 'organization' : 'organizations' }}
                        </mj-badge>
                        @if (SelectedApplicationID) {
                            <mj-badge Tone="warning" Variant="subtle" Size="sm" [Pill]="true">Application selected</mj-badge>
                        }
                    </div>
                }
            </mj-page-header>
            <mj-page-body>
                <mj-surface class="cred-resource-hero" Level="bare" Frameless Padding="none">
                    <div mjSurfaceBody class="cred-resource-stack">
                        @switch (State) {
                            @case ('Loading') {
                                <mj-loading Text="Loading Pipeline..."></mj-loading>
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
                                        <mj-alert Variant="error" Title="Pipeline could not load" [Message]="ErrorMessage"></mj-alert>
                                    </div>
                                </mj-card>
                            }
                            @case ('Open') {
                                @if (Organizations.length === 0) {
                                    <mj-card Level="base" Padding="md" Gap="sm">
                                        <div mjCardBody class="cred-resource-stack">
                                            <mj-row Density="sm">
                                                <span mjRowLeading>
                                                    <mj-icon Name="alert-triangle" Size="sm" Tone="warning" [Decorative]="true"></mj-icon>
                                                </span>
                                                <span mjRowContent>No accrediting organization membership found for this account.</span>
                                                <span mjRowTrailing>
                                                    <mj-badge Tone="warning" Variant="subtle" Size="xs" [Pill]="true">Unassigned</mj-badge>
                                                </span>
                                            </mj-row>
                                            <mj-empty-state
                                                Icon="fa-solid fa-building-circle-xmark"
                                                Title="You are not a member of an accrediting organization"
                                                Message="Your account has the Credentialing Staff role but is not attached to an organization, so there is nothing to show and nothing can be saved. Ask a Credentialing administrator to add you.">
                                            </mj-empty-state>
                                        </div>
                                    </mj-card>
                                } @else {
                                    <mj-card class="cred-pipeline-kpis" Level="bare" Frameless Padding="none" Gap="sm">
                                        <div mjCardBody class="cred-kpi-grid">
                                            <mj-stat-tile
                                                Label="Draft"
                                                [Value]="StageSummary.Draft"
                                                IconName="info"
                                                IconTone="neutral"
                                                BadgeText="Stage 1"
                                                BadgeTone="neutral"
                                                Size="sm">
                                            </mj-stat-tile>
                                            <mj-stat-tile
                                                Label="Submitted & review"
                                                [Value]="StageSummary.InReview"
                                                IconName="activity"
                                                IconTone="info"
                                                BadgeText="In review"
                                                BadgeTone="info"
                                                Size="sm">
                                            </mj-stat-tile>
                                            <mj-stat-tile
                                                Label="Committee & sign-off"
                                                [Value]="StageSummary.Committee"
                                                IconName="chart-line"
                                                IconTone="warning"
                                                BadgeText="Docket"
                                                BadgeTone="warning"
                                                Size="sm">
                                            </mj-stat-tile>
                                            <mj-stat-tile
                                                Label="Decided & closed"
                                                [Value]="StageSummary.Decided"
                                                IconName="check"
                                                IconTone="success"
                                                BadgeText="Complete"
                                                BadgeTone="success"
                                                Size="sm">
                                            </mj-stat-tile>
                                        </div>
                                    </mj-card>

                                    <mj-card class="cred-pipeline-summary-card" Level="bare" Frameless Padding="none" Gap="xs">
                                        <div mjCardBody>
                                            <mj-row Density="sm" [Interactive]="true" (AfterSelect)="OpenProgramStudio()">
                                                <span mjRowLeading>
                                                    <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true"></mj-icon>
                                                </span>
                                                <span mjRowContent>
                                                    Tracking {{ StageSummary.Total }} {{ StageSummary.Total === 1 ? 'application' : 'applications' }} across {{ Organizations.length }} {{ Organizations.length === 1 ? 'organization' : 'organizations' }}
                                                </span>
                                                <span mjRowTrailing>
                                                    <mj-badge Tone="info" Variant="outline" Size="xs" [Pill]="true">Program Studio</mj-badge>
                                                </span>
                                            </mj-row>
                                        </div>
                                    </mj-card>

                                    <mj-surface class="cred-pipeline-content" Level="bare" Frameless Padding="none">
                                        <div mjSurfaceBody>
                                            <bizapps-cred-pipeline
                                                [Provider]="Provider"
                                                [SelectedApplicationID]="SelectedApplicationID"
                                                [RefreshKey]="RefreshKey">
                                            </bizapps-cred-pipeline>
                                        </div>
                                    </mj-surface>
                                }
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
    `],
})
export class CredentialingPipelineResource extends BaseResourceComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private readonly areaGuard = new AreaResourceGuard();
    public Organizations: StaffOrganization[] = [];
    public SelectedApplicationID: string | null = null;
    public StageApplicationsOverride: readonly PipelineApplicationRow[] | null = null;

    @ViewChild(PipelinePage) public PipelinePageRef?: PipelinePage;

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
            driverClass: CredentialingResource.Pipeline,
            standingLoader: () => StandingService.ForProvider(this.ProviderToUse),
            onOpen: async (standing: Standing) => {
                this.Organizations = [...standing.StaffOrganizations];
                this.SelectedApplicationID = this.resolveRequestedApplicationID(this.GetQueryParams());
            },
            onFinally: () => {
                this.cdr?.markForCheck();
                this.NotifyLoadComplete();
            },
        });
    }

    public get PipelineApplications(): readonly PipelineApplicationRow[] {
        return this.PipelinePageRef?.Snapshot.Applications ?? this.StageApplicationsOverride ?? [];
    }

    public get StageSummary(): PipelineStageSummary {
        const apps = this.PipelineApplications;
        let draft = 0;
        let inReview = 0;
        let committee = 0;
        let decided = 0;
        for (const app of apps) {
            switch (app.Status) {
                case 'Draft':
                    draft++;
                    break;
                case 'Submitted':
                case 'Screening':
                case 'In Review':
                case 'Info Requested':
                    inReview++;
                    break;
                case 'Committee':
                case 'Executive Sign-Off':
                    committee++;
                    break;
                case 'Decided':
                case 'Closed':
                    decided++;
                    break;
            }
        }
        return {
            Total: apps.length,
            Draft: draft,
            InReview: inReview,
            Committee: committee,
            Decided: decided,
        };
    }

    public OpenProgramStudio(): void {
        void this.navigation?.OpenNavItemByName('Program Studio');
    }

    protected override OnQueryParamsChanged(params: Record<string, string>, _source: 'popstate' | 'deeplink'): void {
        this.SelectedApplicationID = this.resolveRequestedApplicationID(params);
        this.cdr?.markForCheck();
    }

    private resolveRequestedApplicationID(params: Record<string, string>): string | null {
        return RequestedPipelineApplicationID(params, this.Data?.Configuration);
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Pipeline';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-inbox';
    }
}

export function LoadCredentialingPipelineResource(): void {
    void CredentialingPipelineResource;
}
