/**
 * Staff credentials list (FR-12.2, review plan Task 14): an organization's credentials with their
 * status, dates and history, `Download certificate`, and the status changes the rules allow —
 * suspend, reinstate, and revoke (two steps, a reason always required).
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
    MJMenuComponent,
    MJMenuItemComponent,
    MJMenuTriggerDirective,
} from '@memberjunction/ng-ui-components';
import {
    ChangeCredentialStandingOperation,
    ChangeCredentialStatusOperation,
    GetCredentialsOperation,
    RecordExternalCredentialOperation,
    type ManualCredentialStatus,
    type StaffCredentialView,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import {
    CertificateFileName,
    CredentialStandingTone,
    CredentialStatusTone,
    FormatCredentialDate,
    type CredentialTone,
} from '../../applicant/credentials/credentials-model';
import { EvidenceClient } from '../../shared/evidence-client';
import { RecordHistoryComponent } from '../../shared/record-history/record-history.component';
import { StudioMessages } from '../studio-messages';
import { FollowUpDialogComponent } from './follow-up-dialog.component';
import { PipelineData, type PipelineSubjectOption } from './pipeline-data';
import {
    BuildExternalCredentialPayload,
    CredentialRowActions,
    NeedsSecondStep,
    REVOKE_CONFIRMATION,
    STANDING_REASON_REQUIRED,
    STATUS_REASON_REQUIRED,
    StandingActionLabel,
    StatusActionLabel,
    SubjectsMatchingProgram,
    type CredentialRowAction,
    type CredentialRowActionSet,
    type ExternalCredentialDraft,
} from './credentials-panel.model';
import { UUIDsEqual } from '@memberjunction/global';

/** A status change being entered. */
interface PendingChange {
    Credential: StaffCredentialView;
    To: ManualCredentialStatus;
    Reason: string;
    Confirming: boolean;
}

/** A standing change being entered. */
interface PendingStandingChange {
    Credential: StaffCredentialView;
    To: Standing;
    Reason: string;
}

/** Distinct program with an active version available for external credential recording. */
interface ExternalProgramOption {
    ProgramID: string;
    ProgramName: string;
    SubjectType: string;
}

function emptyExternalDraft(): ExternalCredentialDraft {
    return {
        ProgramID: '',
        SubjectID: '',
        IssuerName: '',
        Reference: '',
        IssuedOn: new Date().toISOString().slice(0, 10),
        ExpiresOn: '',
    };
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-credentials-panel',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogComponent,
        MJDialogActionsComponent,
        MJMenuComponent,
        MJMenuItemComponent,
        MJMenuTriggerDirective,
        RecordHistoryComponent,
        FollowUpDialogComponent,
    ],
    templateUrl: './credentials-panel.component.html',
    styleUrls: ['./credentials-panel.component.scss'],
})
export class CredentialsPanelComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _organizationID: string | null = null;

    @Input() public Provider: IMetadataProvider | null = null;

    @Input()
    public get AccreditingOrganizationID(): string | null {
        return this._organizationID;
    }
    public set AccreditingOrganizationID(value: string | null) {
        if (!UUIDsEqual(value, this._organizationID)) {
            this._organizationID = value;
            this.Page = 1;
            if (value != null) {
                void this.Load();
            }
        }
    }

    public readonly RevokeConfirmation = REVOKE_CONFIRMATION;
    public Credentials: StaffCredentialView[] = [];
    public Total = 0;
    public Page = 1;
    public PageSize = 50;
    public IsLoading = false;
    public ErrorMessage = '';
    public Notice = '';
    public Expanded = true;
    public Pending: PendingChange | null = null;
    public PendingError = '';
    public PendingStanding: PendingStandingChange | null = null;
    public PendingStandingError = '';
    public Busy = false;
    public DownloadingID: string | null = null;
    public HistoryCredential: StaffCredentialView | null = null;
    public FollowUpCredential: StaffCredentialView | null = null;
    public RecordExternalOpen = false;
    public ExternalLoading = false;
    public ExternalError = '';
    public ExternalPrograms: ExternalProgramOption[] = [];
    public ExternalSubjects: PipelineSubjectOption[] = [];
    public MatchingExternalSubjects: PipelineSubjectOption[] = [];
    public ExternalDraft: ExternalCredentialDraft = emptyExternalDraft();

    @Output() public readonly FollowUpStarted = new EventEmitter<string>();

    /** The row's next logical step, and what its `More` menu lists. */
    public RowActions(credential: StaffCredentialView): CredentialRowActionSet {
        return CredentialRowActions(credential);
    }

    public RunAction(credential: StaffCredentialView, action: CredentialRowAction): void {
        switch (action.Kind) {
            case 'Status':
                this.StartChange(credential, action.To);
                break;
            case 'Standing':
                this.StartStandingChange(credential, action.To);
                break;
            case 'FollowUp':
                this.OpenFollowUp(credential);
                break;
            case 'Certificate':
                void this.DownloadCertificate(credential);
                break;
            case 'History':
                this.OpenHistory(credential);
                break;
        }
    }

    /** One certificate downloads at a time; nothing else waits for it. */
    public IsActionDisabled(action: CredentialRowAction): boolean {
        return action.Kind === 'Certificate' && this.DownloadingID !== null;
    }

    public RowActionLabel(credential: StaffCredentialView, action: CredentialRowAction): string {
        return action.Kind === 'Certificate' && this.DownloadingID === credential.CredentialID ? 'Downloading...' : action.Label;
    }

    public OpenFollowUp(credential: StaffCredentialView): void {
        this.FollowUpCredential = credential;
        this.cdr.markForCheck();
    }

    public CloseFollowUp(): void {
        this.FollowUpCredential = null;
        this.cdr.markForCheck();
    }

    public OnFollowUpStarted(applicationID: string): void {
        this.Notice = 'Follow-up application started and applicant notified.';
        this.FollowUpCredential = null;
        this.FollowUpStarted.emit(applicationID);
        void this.Load();
    }

    public OpenHistory(credential: StaffCredentialView): void {
        this.HistoryCredential = credential;
        this.cdr.markForCheck();
    }

    public CloseHistory(): void {
        this.HistoryCredential = null;
        this.cdr.markForCheck();
    }

    public Tone(status: StaffCredentialView['Status']): CredentialTone {
        return CredentialStatusTone(status);
    }

    public StandingTone(standing: Standing): CredentialTone {
        return CredentialStandingTone(standing);
    }

    public FormatDate(value: string): string {
        return FormatCredentialDate(value);
    }

    public ActionLabel(to: ManualCredentialStatus): string {
        return StatusActionLabel(to);
    }

    public StandingAction(to: Standing): string {
        return StandingActionLabel(to);
    }

    public get LastPage(): number {
        return Math.max(1, Math.ceil(this.Total / this.PageSize));
    }

    public async Load(): Promise<void> {
        const organizationID = this._organizationID;
        if (organizationID == null) {
            return;
        }
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new GetCredentialsOperation().Execute({ AccreditingOrganizationID: organizationID, Page: this.Page }, { provider: this.provider() });
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Credentials could not be loaded.', 'load');
                return;
            }
            this.Credentials = res.Output.Credentials;
            this.Total = res.Output.Total;
            this.PageSize = res.Output.PageSize;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public async GoToPage(page: number): Promise<void> {
        this.Page = Math.min(Math.max(1, page), this.LastPage);
        await this.Load();
    }

    public StartChange(credential: StaffCredentialView, to: ManualCredentialStatus): void {
        this.Pending = { Credential: credential, To: to, Reason: '', Confirming: false };
        this.PendingError = '';
        this.cdr.markForCheck();
    }

    public CancelChange(): void {
        if (this.Busy) {
            return;
        }
        this.Pending = null;
        this.cdr.markForCheck();
    }

    public StartStandingChange(credential: StaffCredentialView, to: Standing): void {
        this.PendingStanding = { Credential: credential, To: to, Reason: '' };
        this.PendingStandingError = '';
        this.cdr.markForCheck();
    }

    public CancelStandingChange(): void {
        if (this.Busy) {
            return;
        }
        this.PendingStanding = null;
        this.cdr.markForCheck();
    }

    public async SubmitStandingChange(): Promise<void> {
        const pending = this.PendingStanding;
        if (pending == null || this.Busy) {
            return;
        }
        if (pending.Reason.trim().length === 0) {
            this.PendingStandingError = STANDING_REASON_REQUIRED;
            this.cdr.markForCheck();
            return;
        }
        this.Busy = true;
        this.PendingStandingError = '';
        this.cdr.markForCheck();
        try {
            const res = await new ChangeCredentialStandingOperation().Execute(
                { CredentialID: pending.Credential.CredentialID, To: pending.To, Reason: pending.Reason.trim() },
                { provider: this.provider() },
            );
            if (!res.Success || res.Output == null) {
                this.PendingStandingError = StudioMessages.ForUser(res.ErrorMessage || 'The standing could not be changed.', 'save');
                return;
            }
            this.Notice = `${res.Output.CredentialNumber} standing is now ${res.Output.Standing}.`;
            this.PendingStanding = null;
            await this.Load();
        } catch (err: unknown) {
            this.PendingStandingError = StudioMessages.FromError(err, 'save');
        } finally {
            this.Busy = false;
            this.cdr.markForCheck();
        }
    }

    /** First step: a reason is required; a revocation then asks for confirmation before it is sent. */
    public async SubmitChange(): Promise<void> {
        const pending = this.Pending;
        if (pending == null || this.Busy) {
            return;
        }
        if (pending.Reason.trim().length === 0) {
            this.PendingError = STATUS_REASON_REQUIRED;
            this.cdr.markForCheck();
            return;
        }
        if (NeedsSecondStep(pending.To) && !pending.Confirming) {
            pending.Confirming = true;
            this.cdr.markForCheck();
            return;
        }
        this.Busy = true;
        this.PendingError = '';
        this.cdr.markForCheck();
        try {
            const res = await new ChangeCredentialStatusOperation().Execute(
                { CredentialID: pending.Credential.CredentialID, To: pending.To, Reason: pending.Reason.trim() },
                { provider: this.provider() },
            );
            if (!res.Success || res.Output == null) {
                this.PendingError = StudioMessages.ForUser(res.ErrorMessage || 'The status could not be changed.', 'save');
                return;
            }
            this.Notice = `${res.Output.CredentialNumber} is now ${res.Output.Status}.`;
            this.Pending = null;
            await this.Load();
        } catch (err: unknown) {
            this.PendingError = StudioMessages.FromError(err, 'save');
        } finally {
            this.Busy = false;
            this.cdr.markForCheck();
        }
    }

    public async DownloadCertificate(credential: StaffCredentialView): Promise<void> {
        if (this.DownloadingID != null) {
            return;
        }
        this.DownloadingID = credential.CredentialID;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            await new EvidenceClient(this.provider()).DownloadCertificate(credential.CredentialID, CertificateFileName(credential));
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.DownloadingID = null;
            this.cdr.markForCheck();
        }
    }

    public async OpenRecordExternal(): Promise<void> {
        const organizationID = this._organizationID;
        if (organizationID == null || this.Busy) {
            return;
        }
        this.RecordExternalOpen = true;
        this.ExternalLoading = true;
        this.ExternalError = '';
        this.ExternalDraft = emptyExternalDraft();
        this.ExternalPrograms = [];
        this.ExternalSubjects = [];
        this.MatchingExternalSubjects = [];
        this.cdr.markForCheck();
        try {
            const options = await PipelineData.FromProvider(this.provider()).LoadInviteOptions(organizationID);
            const seenPrograms = new Set<string>();
            const programs: ExternalProgramOption[] = [];
            for (const target of options.ActiveTargets) {
                const key = target.ProgramID.toLowerCase();
                if (seenPrograms.has(key)) {
                    continue;
                }
                seenPrograms.add(key);
                programs.push({
                    ProgramID: target.ProgramID,
                    ProgramName: target.ProgramName,
                    SubjectType: target.SubjectType,
                });
            }
            this.ExternalPrograms = programs;
            this.ExternalSubjects = [...options.Subjects];
            if (programs.length > 0) {
                this.ExternalDraft.ProgramID = programs[0].ProgramID;
            }
            this.OnExternalProgramChanged();
        } catch (err: unknown) {
            this.ExternalError = StudioMessages.FromError(err, 'load');
        } finally {
            this.ExternalLoading = false;
            this.cdr.markForCheck();
        }
    }

    public CloseRecordExternal(): void {
        if (this.Busy) {
            return;
        }
        this.RecordExternalOpen = false;
        this.ExternalError = '';
    }

    public OnExternalProgramChanged(): void {
        const selectedProgram = this.ExternalPrograms.find((p) => UUIDsEqual(p.ProgramID, this.ExternalDraft.ProgramID)) ?? null;
        this.MatchingExternalSubjects = SubjectsMatchingProgram(this.ExternalSubjects, selectedProgram?.SubjectType ?? null);
        if (!this.MatchingExternalSubjects.some((s) => UUIDsEqual(s.ID, this.ExternalDraft.SubjectID))) {
            this.ExternalDraft.SubjectID = this.MatchingExternalSubjects[0]?.ID ?? '';
        }
    }

    public async SubmitRecordExternal(): Promise<void> {
        if (this.Busy || this.ExternalLoading) {
            return;
        }
        const built = BuildExternalCredentialPayload(this.ExternalDraft);
        if ('Reason' in built) {
            this.ExternalError = built.Reason;
            return;
        }
        this.Busy = true;
        this.ExternalError = '';
        this.Notice = '';
        this.cdr.markForCheck();
        try {
            const res = await new RecordExternalCredentialOperation().Execute(built.Input, { provider: this.provider() });
            if (!res.Success || res.Output == null) {
                this.ExternalError = StudioMessages.ForUser(res.ErrorMessage || 'The external credential could not be recorded.', 'save');
                return;
            }
            this.Notice = `Recorded external credential ${res.Output.CredentialNumber}.`;
            this.RecordExternalOpen = false;
            await this.Load();
        } catch (err: unknown) {
            this.ExternalError = StudioMessages.FromError(err, 'save');
        } finally {
            this.Busy = false;
            this.cdr.markForCheck();
        }
    }

    private provider(): IMetadataProvider {
        return this.Provider ?? Metadata.Provider;
    }
}
