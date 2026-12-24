/**
 * Staff Executive Dashboard resource — rendered as a tab in MJ Explorer.
 *
 * Guarded by {@link CredentialingAreaResource}: only a holder of Credentialing Staff opens it.
 */
import { Component } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { CredentialingResource, type StaffOrganization, type Standing } from '../application/area-nav';
import { DashboardPage } from '../staff/dashboard/dashboard.page';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingDashboardResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-dashboard-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, DashboardPage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading Dashboard..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="Dashboard could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    @if (Organizations.length === 0) {
                        <mj-empty-state
                            Icon="fa-solid fa-building-circle-xmark"
                            Title="You are not a member of an accrediting organization"
                            Message="Your account has the Credentialing Staff role but is not attached to an organization, so there is nothing to show and nothing can be saved. Ask a Credentialing administrator to add you.">
                        </mj-empty-state>
                    } @else {
                        <bizapps-cred-dashboard
                            [Provider]="ProviderToUse"
                            [Organizations]="Organizations"
                            [SelectedProgramID]="SelectedProgramID"
                            [RefreshKey]="RefreshKey">
                        </bizapps-cred-dashboard>
                    }
                }
            }
        </div>
    `,
    styles: [`:host { display: block; height: 100%; } .cred-resource { padding: var(--mj-space-4, 1rem); height: 100%; overflow: auto; }`],
})
export class CredentialingDashboardResource extends CredentialingAreaResource {
    public Organizations: StaffOrganization[] = [];
    public SelectedProgramID: string | null = null;

    protected override get DriverClass(): string {
        return CredentialingResource.Dashboard;
    }

    protected override async OnOpen(standing: Standing): Promise<void> {
        this.Organizations = [...standing.StaffOrganizations];
        this.applyParams(this.GetQueryParams());
    }

    protected override OnQueryParamsChanged(params: Record<string, string>, _source: 'popstate' | 'deeplink'): void {
        this.applyParams(params);
        this.cdr.markForCheck();
    }

    private applyParams(params: Record<string, string>): void {
        const prog = params['programId']?.trim();
        this.SelectedProgramID = prog || null;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Dashboard';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-chart-column';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingDashboardResource(): void {
    void CredentialingDashboardResource;
}
