/**
 * Staff Decisions resource — rendered as a tab in MJ Explorer.
 *
 * Guarded by {@link CredentialingAreaResource}: only a holder of Credentialing Staff opens it.
 */
import { Component, inject } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import type { DecisionListRow } from '@mj-biz-apps/credentialing-core';
import { CredentialingResource, type StaffOrganization, type Standing } from '../application/area-nav';
import { DecisionsPage } from '../staff/decisions/decisions.page';
import { PIPELINE_APPLICATION_CONFIG_KEY } from '../staff/pipeline/pipeline-data';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingDecisionsResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-decisions-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, DecisionsPage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading Decisions..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="Decisions could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    @if (Organizations.length === 0) {
                        <mj-empty-state
                            Icon="fa-solid fa-building-circle-xmark"
                            Title="You are not a member of an accrediting organization"
                            Message="Your account has the Credentialing Staff role but is not attached to an organization, so there is nothing to show and nothing can be saved. Ask a Credentialing administrator to add you.">
                        </mj-empty-state>
                    } @else {
                        <bizapps-cred-decisions
                            [Provider]="Provider"
                            [Organizations]="Organizations"
                            [RefreshKey]="RefreshKey"
                            (OpenDecision)="OnOpenDecision($event)">
                        </bizapps-cred-decisions>
                    }
                }
            }
        </div>
    `,
    styles: [`:host { display: block; height: 100%; } .cred-resource { padding: var(--mj-space-4, 1rem); height: 100%; overflow: auto; }`],
})
export class CredentialingDecisionsResource extends CredentialingAreaResource {
    private readonly navigation = inject(NavigationService, { optional: true });
    public Organizations: StaffOrganization[] = [];

    protected override get DriverClass(): string {
        return CredentialingResource.Decisions;
    }

    protected override async OnOpen(standing: Standing): Promise<void> {
        this.Organizations = [...standing.StaffOrganizations];
    }

    public OnOpenDecision(row: DecisionListRow): void {
        void this.navigation?.OpenNavItemByName(
            'Pipeline',
            {
                applicationId: row.ApplicationID,
                section: 'decision',
                [PIPELINE_APPLICATION_CONFIG_KEY]: row.ApplicationID,
                credentialingDecisionFocus: true,
            },
            undefined,
            { queryParams: { applicationId: row.ApplicationID, section: 'decision' } },
        );
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Decisions';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-stamp';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingDecisionsResource(): void {
    void CredentialingDecisionsResource;
}
