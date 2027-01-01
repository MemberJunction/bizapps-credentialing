/**
 * Applicant Team Report & Response screen (Phase 3 Task 22).
 *
 * Displays the released review team report (`AuthorLabel = 'Review team'`), included findings,
 * response deadline, and either the submitted response or the response composer with a library
 * document picker (`GetDocumentLibraryOperation` + `SubmitReportResponseOperation`).
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import {
    GetDocumentLibraryOperation,
    GetTeamReportOperation,
    SubmitReportResponseOperation,
    type TeamReportForApplicant,
} from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../shared/applicant-messages';
import { type PickableResponseDocument, ReportResponseModel } from './report-response.model';
import { UUIDsEqual } from '@memberjunction/global';

@Component({
    standalone: true,
    selector: 'bizapps-cred-report-response',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective, MJEmptyStateComponent],
    templateUrl: './report-response.component.html',
    styleUrls: ['./report-response.component.scss'],
})
export class ReportResponseComponent extends BaseAngularComponent implements OnInit, OnChanges {
    private readonly cdr = inject(ChangeDetectorRef);
    private loaded = false;
    private _applicationID: string | null = null;
    private _subjectID: string | null = null;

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

    @Input()
    public get SubjectID(): string | null {
        return this._subjectID;
    }
    public set SubjectID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._subjectID)) {
            this._subjectID = next;
            if (this.loaded && this._applicationID != null) {
                void this.Load();
            }
        }
    }

    @Output() public readonly Responded = new EventEmitter<void>();
    @Output() public readonly BackToApplication = new EventEmitter<void>();

    public Report: TeamReportForApplicant | null = null;
    public CanRespond = false;
    public Documents: PickableResponseDocument[] = [];
    public ResponseBody = '';
    public SelectedDocumentIDs: string[] = [];
    public IsLoading = false;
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
            const reportRes = await new GetTeamReportOperation().Execute(
                { ApplicationID: this._applicationID },
                { provider: this.ProviderToUse },
            );
            if (!reportRes.Success || reportRes.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(
                    reportRes.ErrorMessage || 'Could not load the team report.',
                    'load',
                );
                return;
            }
            if (reportRes.Output.Audience !== 'Applicant') {
                this.Report = null;
                this.CanRespond = false;
                return;
            }
            this.Report = reportRes.Output.Report;
            this.CanRespond = reportRes.Output.CanRespond;

            if (this.CanRespond && this._subjectID != null) {
                const libRes = await new GetDocumentLibraryOperation().Execute(
                    { SubjectID: this._subjectID },
                    { provider: this.ProviderToUse },
                );
                if (libRes.Success && libRes.Output != null) {
                    this.Documents = ReportResponseModel.PickableDocuments(libRes.Output);
                }
            } else {
                this.Documents = [];
            }
        } catch (err) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public IsDocumentSelected(docID: string): boolean {
        return ReportResponseModel.IsSelected(this.SelectedDocumentIDs, docID);
    }

    public ToggleDocument(docID: string): void {
        this.SelectedDocumentIDs = ReportResponseModel.ToggleDocument(this.SelectedDocumentIDs, docID);
        this.cdr.markForCheck();
    }

    public FormatDate(iso: string | null | undefined): string | null {
        return ReportResponseModel.FormatDate(iso);
    }

    public async Submit(): Promise<void> {
        if (this._applicationID == null || !this.CanRespond || this.IsSubmitting) {
            return;
        }
        const validation = ReportResponseModel.ValidateBody(this.ResponseBody);
        if (validation != null) {
            this.ErrorMessage = validation;
            this.cdr.markForCheck();
            return;
        }
        this.IsSubmitting = true;
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SubmitReportResponseOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    Body: this.ResponseBody,
                    DocumentIDs: this.SelectedDocumentIDs,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not submit your response.',
                    'save',
                );
                return;
            }
            this.ResponseBody = '';
            this.SelectedDocumentIDs = [];
            await this.Load();
            this.NoticeMessage = 'Your response has been submitted.';
            this.Responded.emit();
        } catch (err) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsSubmitting = false;
            this.cdr.markForCheck();
        }
    }

    public OnBack(): void {
        this.BackToApplication.emit();
    }
}
