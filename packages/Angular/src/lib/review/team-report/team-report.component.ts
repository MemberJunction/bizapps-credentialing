/**
 * Team Report Editor & Viewer (Phase 3 Task 22).
 *
 * Allows a review team's Chair to draft the report narrative, select findings from the team's
 * observations, save drafts, and submit the report to staff. Other team members and post-submit
 * viewers see the report and any applicant response read-only.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    GetTeamReportOperation,
    SaveTeamReportOperation,
    SubmitTeamReportOperation,
    type TeamReportAvailableObservation,
    type TeamReportForReviewer,
} from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { TeamReportModel } from './team-report.model';
import { UUIDsEqual } from '@memberjunction/global';

@Component({
    standalone: true,
    selector: 'bizapps-cred-team-report',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './team-report.component.html',
    styleUrls: ['./team-report.component.scss'],
})
export class TeamReportComponent extends BaseAngularComponent implements OnInit, OnChanges {
    private readonly cdr = inject(ChangeDetectorRef);
    private loaded = false;
    private _applicationID: string | null = null;

    @Input()
    public get ApplicationID(): string | null {
        return this._applicationID;
    }
    public set ApplicationID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._applicationID)) {
            this._applicationID = next;
            if (this.loaded && next != null) {
                void this.Load();
            }
        }
    }

    @Output() public readonly Changed = new EventEmitter<void>();

    public Report: TeamReportForReviewer | null = null;
    public DraftBody = '';
    public SelectedIDs: string[] = [];
    public IsLoading = false;
    public IsSaving = false;
    public IsSubmitting = false;
    public ErrorMessage = '';
    public NoticeMessage = '';

    ngOnInit(): void {
        this.loaded = true;
        if (this._applicationID != null) {
            void this.Load();
        }
    }

    ngOnChanges(): void {
        if (this.loaded && this._applicationID != null && this.Report == null && !this.IsLoading) {
            void this.Load();
        }
    }

    public async Load(): Promise<void> {
        if (this._applicationID == null) {
            return;
        }
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new GetTeamReportOperation().Execute(
                { ApplicationID: this._applicationID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not load team report.',
                    'load',
                );
                return;
            }
            if (res.Output.Audience !== 'Reviewer') {
                this.Report = null;
                return;
            }
            this.Report = res.Output.TeamReport;
            this.DraftBody = res.Output.TeamReport?.Body ?? '';
            this.SelectedIDs = [...(res.Output.TeamReport?.SelectedObservationIDs ?? [])];
        } catch (err) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public IsObservationSelected(observationID: string): boolean {
        return TeamReportModel.IsSelected(this.SelectedIDs, observationID);
    }

    public ToggleFinding(observationID: string): void {
        if (!this.Report?.CanEdit) {
            return;
        }
        this.SelectedIDs = TeamReportModel.ToggleFinding(this.SelectedIDs, observationID);
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public SelectedFindingsList(report: TeamReportForReviewer): TeamReportAvailableObservation[] {
        const byID = new Map(report.AvailableObservations.map((o) => [o.ObservationID.toLowerCase(), o]));
        return this.SelectedIDs
            .map((id) => byID.get(id.toLowerCase()))
            .filter((item): item is TeamReportAvailableObservation => item != null);
    }

    public StatusLabel(report: TeamReportForReviewer): string {
        return TeamReportModel.StatusLabel(report.Status);
    }

    public FormatDate(iso: string | null | undefined): string | null {
        return TeamReportModel.FormatDate(iso);
    }

    public async SaveDraft(): Promise<boolean> {
        const report = this.Report;
        if (this._applicationID == null || report == null || !report.CanEdit || this.IsSaving || this.IsSubmitting) {
            return false;
        }
        const validation = TeamReportModel.ValidateBody(this.DraftBody);
        if (validation != null) {
            this.ErrorMessage = validation;
            this.cdr.markForCheck();
            return false;
        }
        this.IsSaving = true;
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SaveTeamReportOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    ReviewTeamID: report.ReviewTeamID,
                    Body: this.DraftBody,
                    ObservationIDs: this.SelectedIDs,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not save the team report.',
                    'save',
                );
                return false;
            }
            await this.Load();
            this.NoticeMessage = 'Team report draft saved.';
            this.Changed.emit();
            return true;
        } catch (err) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'save');
            return false;
        } finally {
            this.IsSaving = false;
            this.cdr.markForCheck();
        }
    }

    public async SubmitReport(): Promise<void> {
        const report = this.Report;
        if (report == null || this.IsSaving || this.IsSubmitting) {
            return;
        }
        let reportID = report.TeamReportID;
        if (reportID == null || report.CanEdit) {
            const saved = await this.SaveDraft();
            if (!saved || this.Report?.TeamReportID == null) {
                return;
            }
            reportID = this.Report.TeamReportID;
        }
        this.IsSubmitting = true;
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SubmitTeamReportOperation().Execute(
                { TeamReportID: reportID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not submit the team report.',
                    'save',
                );
                return;
            }
            await this.Load();
            this.NoticeMessage = 'Team report submitted to staff.';
            this.Changed.emit();
        } catch (err) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsSubmitting = false;
            this.cdr.markForCheck();
        }
    }
}
