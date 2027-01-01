/**
 * Staff Pipeline resource — rendered as a tab in MJ Explorer.
 *
 * Guarded by {@link AreaResourceGuard}: only a holder of Credentialing Staff opens it. The Pipeline page shows the
 * organization's KPIs itself, read by the server for the whole organization rather than counted from one page of rows.
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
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
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { CredentialingResource, type StaffOrganization, type Standing } from '../application/area-nav';
import { StandingService } from '../shared/standing.service';
import {
    RequestedPipelineApplicationID,
    RequestedPipelineFocusAssign,
    RequestedPipelineFocusDecision,
} from '../staff/pipeline/pipeline-data';
import { PipelinePage } from '../staff/pipeline/pipeline.page';
import { AREA_NOT_AVAILABLE_MESSAGE, AreaResourceGuard, type AreaResourceState } from './credentialing-area-resource';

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
                                    <mj-surface class="cred-pipeline-content" Level="bare" Frameless Padding="none">
                                        <div mjSurfaceBody>
                                            <bizapps-cred-pipeline
                                                [Provider]="Provider"
                                                [Organizations]="Organizations"
                                                [SelectedApplicationID]="SelectedApplicationID"
                                                [FocusDecision]="FocusDecision"
                                                [FocusAssign]="FocusAssign"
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
    `],
})
export class CredentialingPipelineResource extends BaseResourceComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef, { optional: true });
    private readonly areaGuard = new AreaResourceGuard();
    public Organizations: StaffOrganization[] = [];
    public SelectedApplicationID: string | null = null;
    public FocusDecision = false;
    public FocusAssign = false;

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
                this.applyRequestedFocus(this.GetQueryParams());
            },
            onFinally: () => {
                this.cdr?.markForCheck();
                this.NotifyLoadComplete();
            },
        });
    }

    protected override OnQueryParamsChanged(params: Record<string, string>, _source: 'popstate' | 'deeplink'): void {
        this.applyRequestedFocus(params);
        this.cdr?.markForCheck();
    }

    /** The application, and the panel of it, that the URL or the nav item's configuration asks the Pipeline to open. */
    private applyRequestedFocus(params: Record<string, string>): void {
        this.SelectedApplicationID = RequestedPipelineApplicationID(params, this.Data?.Configuration);
        this.FocusDecision = RequestedPipelineFocusDecision(params, this.Data?.Configuration);
        this.FocusAssign = RequestedPipelineFocusAssign(params);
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
