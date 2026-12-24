/**
 * Committee Docket resource — the Review area's Committee Docket screen, rendered in MJ Explorer.
 *
 * Guarded by {@link CredentialingAreaResource}: only a holder of Credentialing Committee or
 * Credentialing Reviewer opens it.
 */
import { Component } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { CredentialingResource } from '../application/area-nav';
import { DocketPage } from '../review/docket/docket.page';
import { CredentialingAreaResource } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingReviewDocketResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-review-docket-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, DocketPage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="Committee Docket could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    <bizapps-cred-docket [Provider]="Provider" [RefreshKey]="RefreshKey"></bizapps-cred-docket>
                }
            }
        </div>
    `,
    styles: [
        `:host { display: block; width: 100%; height: 100%; } .cred-resource { height: 100%; padding: var(--mj-space-6); box-sizing: border-box; overflow: auto; }`,
    ],
})
export class CredentialingReviewDocketResource extends CredentialingAreaResource {
    protected get DriverClass(): string {
        return CredentialingResource.ReviewDocket;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Committee Docket';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-gavel';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingReviewDocketResource(): void {
    void CredentialingReviewDocketResource;
}
