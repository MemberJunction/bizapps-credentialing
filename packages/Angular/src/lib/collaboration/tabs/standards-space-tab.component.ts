import { Component } from '@angular/core';
import { RegisterClass } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import { StandardsRunnerPage, type RunnerNavigationState } from '../../applicant/standards-runner/standards-runner.page';
import type { RunnerFilter } from '../../applicant/standards-runner/runner-model';
import { ReviewSubmitPage } from '../../applicant/submit/review-submit.page';
import type { SubmitGapLink } from '../../applicant/submit/submit-model';
import { ReviewWorkspacePage } from '../../review/workspace/review-workspace.page';
import { CredentialingTabKey } from '../credentialing-space.model';
import { CREDENTIALING_TAB_STYLES, CredentialingSpaceTabBase } from './credentialing-space-tab-base';

/**
 * Shared-band `Standards` tab of an application space. The applicant gets today's Standards runner and its Review &
 * submit step; staff get the read of the standards and responses (the review workspace).
 */
@RegisterClass(BaseSpaceTab, 'credentialing:standards')
@Component({
    standalone: true,
    selector: 'bizapps-cred-standards-space-tab',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, StandardsRunnerPage, ReviewSubmitPage, ReviewWorkspacePage],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading standards..."></mj-loading>
            } @else if (Bundle?.Applicant; as applicant) {
                @if (Mode === 'submit') {
                    <bizapps-cred-review-submit
                        [Provider]="ProviderToUse"
                        [Subject]="applicant.Subject"
                        [ApplicationID]="applicant.Application.ApplicationID"
                        [RefreshKey]="RefreshKey"
                        (BackToStandards)="Mode = 'standards'"
                        (NavigateToGap)="OnNavigateToGap($event)"
                        (Submitted)="OnChanged()">
                    </bizapps-cred-review-submit>
                } @else {
                    <bizapps-cred-standards-runner
                        [Provider]="ProviderToUse"
                        [Subject]="applicant.Subject"
                        [ApplicationID]="applicant.Application.ApplicationID"
                        [SectionID]="SectionID"
                        [StandardID]="StandardID"
                        [Filter]="Filter"
                        [RefreshKey]="RefreshKey"
                        (SelectionChanged)="OnSelectionChanged($event)"
                        (Withdrawn)="OnChanged()"
                        (ReviewAndSubmit)="Mode = 'submit'"
                        (OpenTeamReport)="OpenReportTab()">
                    </bizapps-cred-standards-runner>
                }
            } @else if (Bundle?.ApplicationID && Bundle?.CanSeeTeamSide) {
                <bizapps-cred-review-workspace
                    [Provider]="ProviderToUse"
                    [ApplicationID]="Bundle!.ApplicationID"
                    [RefreshKey]="RefreshKey">
                </bizapps-cred-review-workspace>
            } @else if (Bundle?.LoadError) {
                <mj-alert Variant="error" Title="Standards could not load" [Message]="Bundle!.LoadError!"></mj-alert>
            } @else {
                <mj-empty-state Icon="fa-solid fa-list-check" Message="The standards of this application are not available to you." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class StandardsSpaceTabComponent extends CredentialingSpaceTabBase {
    public Mode: 'standards' | 'submit' = 'standards';
    public SectionID: string | null = null;
    public StandardID: string | null = null;
    public Filter: RunnerFilter = 'needs-review';

    protected override OnBundleChanged(): void {
        if (this.data.TakeRequestedApplicantView(this.SpaceId) === 'submit') {
            this.Mode = 'submit';
        }
    }

    public OnSelectionChanged(state: RunnerNavigationState): void {
        this.SectionID = state.SectionID;
        this.Filter = state.Filter;
    }

    public OnNavigateToGap(link: SubmitGapLink): void {
        if (link.Screen === 'Documents') {
            void this.data.OpenSpaceTab(this.SpaceId, CredentialingTabKey.Documents);
            return;
        }
        this.Mode = 'standards';
        this.SectionID = link.SectionID;
        this.StandardID = link.StandardID;
        this.Filter = link.StandardID ? 'all' : 'needs-review';
        this.cdr.markForCheck();
    }

    public OpenReportTab(): void {
        void this.data.OpenSpaceTab(this.SpaceId, CredentialingTabKey.ReportResponse);
    }

    public OnChanged(): void {
        this.Mode = 'standards';
        void this.Reload();
    }
}
