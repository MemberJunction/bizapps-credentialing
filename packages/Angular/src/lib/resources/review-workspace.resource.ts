/**
 * Review Section Workspace resource — hosts `ReviewWorkspacePage` inside MJ Explorer and
 * synchronizes `applicationId`, `sectionId`, and `standardId` query parameters.
 */
import { Component, inject } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { CredentialingResource, type Standing } from '../application/area-nav';
import {
    ReviewWorkspacePage,
    type ReviewWorkspaceSelection,
} from '../review/workspace/review-workspace.page';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingReviewWorkspaceResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-review-workspace-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, ReviewWorkspacePage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading workspace..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="Workspace could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    <bizapps-cred-review-workspace
                        [Provider]="Provider"
                        [ApplicationID]="ApplicationID"
                        [SectionID]="SectionID"
                        [StandardID]="StandardID"
                        [RefreshKey]="RefreshKey"
                        (SelectionChanged)="OnSelectionChanged($event)"
                        (BackToAssignments)="OnBackToAssignments()">
                    </bizapps-cred-review-workspace>
                }
            }
        </div>
    `,
    styles: [
        `:host { display: block; width: 100%; height: 100%; } .cred-resource { height: 100%; padding: var(--mj-space-6); box-sizing: border-box; overflow: auto; }`,
    ],
})
export class CredentialingReviewWorkspaceResource extends CredentialingAreaResource {
    private readonly navigation = inject(NavigationService, { optional: true });

    public ApplicationID: string | null = null;
    public SectionID: string | null = null;
    public StandardID: string | null = null;

    protected get DriverClass(): string {
        return CredentialingResource.ReviewWorkspace;
    }

    protected override async OnOpen(_standing: Standing): Promise<void> {
        this.applyParams(this.GetQueryParams());
    }

    protected override OnQueryParamsChanged(params: Record<string, string>, _source: 'popstate' | 'deeplink'): void {
        this.applyParams(params);
        this.cdr.markForCheck();
    }

    public OnSelectionChanged(sel: ReviewWorkspaceSelection): void {
        this.ApplicationID = sel.ApplicationID;
        this.SectionID = sel.SectionID;
        this.StandardID = sel.StandardID;
        this.UpdateQueryParams({
            applicationId: sel.ApplicationID,
            sectionId: sel.SectionID,
            standardId: sel.StandardID,
        });
    }

    public OnBackToAssignments(): void {
        void this.navigation?.OpenNavItemByName('Assignments');
    }

    private applyParams(params: Record<string, string>): void {
        this.ApplicationID = params['applicationId']?.trim() || null;
        this.SectionID = params['sectionId']?.trim() || null;
        this.StandardID = params['standardId']?.trim() || null;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Workspace';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-magnifying-glass-chart';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingReviewWorkspaceResource(): void {
    void CredentialingReviewWorkspaceResource;
}
