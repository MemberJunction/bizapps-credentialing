/**
 * Staff People resource — rendered as a tab in MJ Explorer.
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
import { PeoplePage } from '../staff/people/people.page';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingPeopleResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-people-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, PeoplePage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading People..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="People could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    @if (Organizations.length === 0) {
                        <mj-empty-state
                            Icon="fa-solid fa-building-circle-xmark"
                            Title="You are not a member of an accrediting organization"
                            Message="Your account has the Credentialing Staff role but is not attached to an organization, so there is nothing to show and nothing can be saved. Ask a Credentialing administrator to add you.">
                        </mj-empty-state>
                    } @else {
                        <bizapps-cred-people
                            [Provider]="Provider"
                            [Organizations]="Organizations"
                            [RefreshKey]="RefreshKey">
                        </bizapps-cred-people>
                    }
                }
            }
        </div>
    `,
    styles: [`:host { display: block; height: 100%; } .cred-resource { padding: var(--mj-space-4, 1rem); height: 100%; overflow: auto; }`],
})
export class CredentialingPeopleResource extends CredentialingAreaResource {
    public Organizations: StaffOrganization[] = [];

    protected override get DriverClass(): string {
        return CredentialingResource.People;
    }

    protected override async OnOpen(standing: Standing): Promise<void> {
        this.Organizations = [...standing.StaffOrganizations];
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'People';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-users';
    }
}

export function LoadCredentialingPeopleResource(): void {
    // Module import registers @RegisterClass(BaseResourceComponent, 'CredentialingPeopleResource').
}
