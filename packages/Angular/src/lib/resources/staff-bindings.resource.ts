/**
 * Staff Data Bindings resource — rendered as a tab in MJ Explorer.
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
import { BindingsPage } from '../staff/bindings/bindings.page';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingDataBindingsResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-bindings-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, BindingsPage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading Data Bindings..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="Data Bindings could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    @if (Organizations.length === 0) {
                        <mj-empty-state
                            Icon="fa-solid fa-building-circle-xmark"
                            Title="You are not a member of an accrediting organization"
                            Message="Your account has the Credentialing Staff role but is not attached to an organization, so there is nothing to show and nothing can be saved. Ask a Credentialing administrator to add you.">
                        </mj-empty-state>
                    } @else {
                        <bizapps-cred-bindings
                            [Provider]="Provider"
                            [Organizations]="Organizations"
                            [SelectedProgramID]="SelectedProgramID"
                            [SelectedVersionID]="SelectedVersionID"
                            [RefreshKey]="RefreshKey">
                        </bizapps-cred-bindings>
                    }
                }
            }
        </div>
    `,
    styles: [`:host { display: block; height: 100%; } .cred-resource { padding: var(--mj-space-4, 1rem); height: 100%; overflow: auto; }`],
})
export class CredentialingDataBindingsResource extends CredentialingAreaResource {
    public Organizations: StaffOrganization[] = [];
    public SelectedProgramID: string | null = null;
    public SelectedVersionID: string | null = null;

    protected override get DriverClass(): string {
        return CredentialingResource.DataBindings;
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
        const ver = params['versionId']?.trim();
        this.SelectedProgramID = prog || null;
        this.SelectedVersionID = ver || null;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Data Bindings';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-link';
    }
}

export function LoadCredentialingDataBindingsResource(): void {
    // Module import registers @RegisterClass(BaseResourceComponent, 'CredentialingDataBindingsResource').
}
