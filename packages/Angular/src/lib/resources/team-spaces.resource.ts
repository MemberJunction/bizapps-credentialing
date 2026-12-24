/**
 * Team spaces resource — Credentialing's own `Team spaces` tab in MJ Explorer, hosting Collaboration's
 * section.
 *
 * MJ's application-wiring contract (`app-wiring.AW4`) gives every Custom nav item's DriverClass to one
 * application: two apps naming the same registration would each resolve the other's component. So the
 * Credentialing nav item names this resource, which Credentialing registers, and this resource renders
 * Collaboration's `CollaborationSectionResource` inside itself, the way MJ's own wrappers host a child
 * dashboard: the child is stamped with this tab's ID (`ParentTabId`, as MJ's `DataExplorerResource` does),
 * so it reads and writes this tab's `view` / `space` query parameters, and its title changes reach this tab.
 *
 * Guarded by {@link CredentialingAreaResource}: a holder of Credentialing Staff or Credentialing Reviewer,
 * or an applicant with a subject (whoever `AreaNav` gives the `Team spaces` item), opens it; Collaboration's
 * own section then shows only the spaces the user holds a seat on (an applicant's: their application spaces,
 * Shared band).
 */
import { Component, ViewChild } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { CollaborationSectionResource } from '@mj-biz-apps/collaboration-ng';
import { CredentialingResource } from '../application/area-nav';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingTeamSpacesResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-team-spaces-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, CollaborationSectionResource],
    template: `
        @switch (State) {
            @case ('Loading') {
                <mj-loading Text="Loading Team spaces..."></mj-loading>
            }
            @case ('NotAvailable') {
                <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
            }
            @case ('Error') {
                <mj-alert Variant="error" Title="Team spaces could not load" [Message]="ErrorMessage"></mj-alert>
            }
            @case ('Open') {
                <mjc-collaboration-section [ParentTabId]="getTabId()"></mjc-collaboration-section>
            }
        }
    `,
    styles: [`:host { display: block; height: 100%; }`],
})
export class CredentialingTeamSpacesResource extends CredentialingAreaResource {
    /**
     * Collaboration's section once it is rendered. `ParentTabId` (an input) is what it needs to start: it reads
     * this tab's query parameters by it. `Data` is not an input, so this tab's data is handed over here, and the
     * section's title changes become this tab's.
     */
    @ViewChild(CollaborationSectionResource)
    public set Section(section: CollaborationSectionResource | undefined) {
        if (section != null) {
            section.Data = this.Data;
            section.DisplayNameChangedEvent = (name: string) => this.NotifyDisplayNameChanged(name);
        }
    }

    protected override get DriverClass(): string {
        return CredentialingResource.TeamSpaces;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Team spaces';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-people-group';
    }
}

export function LoadCredentialingTeamSpacesResource(): void {
    // Module import registers @RegisterClass(BaseResourceComponent, 'CredentialingTeamSpacesResource').
}
