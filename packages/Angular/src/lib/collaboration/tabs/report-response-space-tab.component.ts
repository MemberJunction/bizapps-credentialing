import { Component } from '@angular/core';
import { RegisterClass } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import { GetTeamReportOperation, type TeamReportForStaff } from '@mj-biz-apps/credentialing-core';
import { ReportResponseComponent } from '../../applicant/report-response/report-response.component';
import { FormatShortDate } from '../credentialing-space.model';
import { CREDENTIALING_TAB_STYLES, CredentialingSpaceTabBase } from './credentialing-space-tab-base';

/**
 * Shared-band `Report response` tab. The applicant gets today's released team report and response form (authored as
 * "Review team", never a reviewer's name); staff get each team report with the applicant's response.
 */
@RegisterClass(BaseSpaceTab, 'credentialing:report-response')
@Component({
    standalone: true,
    selector: 'bizapps-cred-report-response-space-tab',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, ReportResponseComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading the team report..."></mj-loading>
            } @else if (Bundle?.Applicant; as applicant) {
                <bizapps-cred-report-response
                    [Provider]="ProviderToUse"
                    [ApplicationID]="applicant.Application.ApplicationID"
                    [SubjectID]="applicant.Subject.SubjectID"
                    (Responded)="Reload()">
                </bizapps-cred-report-response>
            } @else if (Bundle?.Staff) {
                @if (Error) {
                    <mj-alert Variant="error" [Message]="Error"></mj-alert>
                } @else if (Reports.length === 0) {
                    <mj-empty-state Icon="fa-solid fa-reply" Message="No team report has been drafted for this application." Role="status"></mj-empty-state>
                }
                @for (report of Reports; track report.TeamReportID) {
                    <section class="cred-tab__section" [attr.aria-label]="report.ReviewTeamName + ' report'">
                        <div class="cred-tab__row">
                            <h3 class="cred-tab__title">{{ report.ReviewTeamName }}</h3>
                            <span class="cred-tab__badge">{{ report.Status }}</span>
                        </div>
                        <p class="cred-tab__muted">
                            @if (report.ReleasedAt) { Released {{ Date(report.ReleasedAt) }} · }
                            @if (report.ResponseDueOn) { Response due {{ Date(report.ResponseDueOn) }} }
                        </p>
                        @if (report.Response; as response) {
                            <h4 class="cred-tab__title">Applicant response ({{ Date(response.SubmittedAt) }})</h4>
                            <pre class="cred-tab__letter">{{ response.Body }}</pre>
                            @if (response.DocumentNames.length > 0) {
                                <p class="cred-tab__muted">Documents: {{ response.DocumentNames.join(', ') }}</p>
                            }
                        } @else {
                            <p class="cred-tab__muted">No response from the applicant yet.</p>
                        }
                    </section>
                }
            } @else {
                <mj-empty-state Icon="fa-solid fa-reply" Message="The team report of this application is not available to you." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class ReportResponseSpaceTabComponent extends CredentialingSpaceTabBase {
    public Reports: TeamReportForStaff[] = [];
    public Error = '';
    private loadedFor: string | null = null;

    public Date(iso: string | null): string {
        return FormatShortDate(iso) ?? '';
    }

    protected override OnBundleChanged(): void {
        if (this.data.TakeRequestedApplicantView(this.SpaceId) === 'report') {
            this.cdr.markForCheck();
        }
        const staff = this.Bundle?.Applicant == null ? this.Bundle?.Staff : null;
        const key = staff ? `${staff.Detail.Application.ApplicationID}:${this.RefreshKey}` : null;
        if (staff && key !== this.loadedFor) {
            this.loadedFor = key;
            void this.loadStaffReports(staff.Detail.Application.ApplicationID);
        }
    }

    private async loadStaffReports(applicationID: string): Promise<void> {
        this.Error = '';
        try {
            const res = await new GetTeamReportOperation().Execute({ ApplicationID: applicationID }, { provider: this.ProviderToUse });
            if (!res.Success || !res.Output) {
                this.Error = res.ErrorMessage || 'Could not load the team reports.';
                return;
            }
            this.Reports = res.Output.Audience === 'Staff' ? res.Output.Reports : [];
        } catch (e: unknown) {
            this.Error = e instanceof Error ? e.message : String(e);
        } finally {
            this.cdr.markForCheck();
        }
    }
}
