/**
 * Committee Docket screen (FR-11.1, FR-11.2, review plan Task 12).
 *
 * Lists every application at `Committee` or `Executive Sign-Off` for the signed-in committee member
 * or active signatory (excluding conflicted subjects), displays its passive approval window state
 * and committee summary (recommendations, unresolved flags, anonymous reviewer consensus, notes
 * before the committee, objections, and AI review run summary), lets a committee member quote a
 * committee note into the application conversation, and lets a committee member raise an objection
 * while the passive window is open. An active signatory signs or returns a decision awaiting
 * sign-off from the sign panel (review plan Task 14).
 */
import { ChangeDetectorRef, Component, Input, ViewChild, inject, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LogError } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
    MJEmptyStateComponent,
} from '@memberjunction/ng-ui-components';
import {
    GetDocketOperation,
    GetDocketSummaryOperation,
    RaiseObjectionOperation,
    type DocketRow,
    type DocketSummary,
    type MessageView,
} from '@mj-biz-apps/credentialing-core';
import { VotingExplorerBallotComponent } from '@mj-biz-apps/voting-ng';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { ConversationComponent } from '../../shared/conversation/conversation.component';
import { RecordHistoryComponent } from '../../shared/record-history/record-history.component';
import { SignPanelComponent } from './sign-panel.component';
import {
    CanRaiseObjectionForRow,
    FormatQuoteBody,
    FormatWindowClosesAt,
    ObjectionStatusTone,
    PanelVoteBadgeLabel,
    type DocketTone,
} from './docket-model';

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

@Component({
    standalone: true,
    selector: 'bizapps-cred-docket',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogComponent,
        MJDialogActionsComponent,
        MJEmptyStateComponent,
        ConversationComponent,
        RecordHistoryComponent,
        SignPanelComponent,
        VotingExplorerBallotComponent,
    ],
    templateUrl: './docket.page.html',
    styleUrls: ['./docket.page.scss'],
})
export class DocketPage extends BaseAngularComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private loaded = false;
    private _refreshKey: number | null = null;

    @ViewChild('docketConversation')
    private conversation?: ConversationComponent;

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        const previous = this._refreshKey;
        this._refreshKey = value;
        if (previous != null && value !== previous && this.loaded) {
            void this.Load();
        }
    }

    public Applications: DocketRow[] = [];
    public SelectedApplicationID: string | null = null;
    public Summary: DocketSummary | null = null;

    public IsLoading = false;
    public IsLoadingSummary = false;
    public ErrorMessage = '';
    public SummaryError = '';
    private summaryCounter = 0;
    public StatusNotice = '';

    public ObjectionDialogOpen = false;
    public ObjectionNote = '';
    public ObjectionError = '';
    public IsSubmittingObjection = false;

    public async ngOnInit(): Promise<void> {
        this.loaded = true;
        await this.Load();
    }

    public get SelectedRow(): DocketRow | null {
        if (!this.SelectedApplicationID) {
            return null;
        }
        return this.Applications.find((r) => UUIDsEqual(r.ApplicationID, this.SelectedApplicationID)) ?? null;
    }

    public CanRaiseObjection(row: DocketRow): boolean {
        return CanRaiseObjectionForRow(row);
    }

    public FormatWindowClose(iso: string | null): string {
        return FormatWindowClosesAt(iso);
    }

    public FormatTimestamp(iso: string): string {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? iso : DATE_TIME_FORMAT.format(d);
    }

    public StatusTone(status: 'Open' | 'Resolved'): DocketTone {
        return ObjectionStatusTone(status);
    }

    public PanelVoteBadge(row: DocketRow): string | null {
        return PanelVoteBadgeLabel(row);
    }

    /** The vote the member can still cast a ballot in, or null. */
    public get BallotElectionID(): string | null {
        const vote = this.Summary?.PanelVote;
        return vote?.Status === 'Open' ? vote.ExternalElectionID : null;
    }

    public IsSelected(row: DocketRow): boolean {
        return this.SelectedApplicationID != null && UUIDsEqual(row.ApplicationID, this.SelectedApplicationID);
    }

    /** After a ballot: refresh the list, and leave the member's receipt on screen. */
    public async OnBallotCast(): Promise<void> {
        try {
            const res = await new GetDocketOperation().Execute({}, { provider: this.ProviderToUse });
            if (!res.Success || res.Output == null) {
                throw new Error(res.ErrorMessage ?? 'unknown error');
            }
            if (!this.showApplications(res.Output.Applications)) {
                await this.loadSelectedSummary();
            }
        } catch (err: unknown) {
            LogError(`Refreshing the docket after a ballot failed: ${err instanceof Error ? err.message : String(err)}`);
            this.StatusNotice = 'Your vote is recorded. The list could not be refreshed.';
        } finally {
            this.cdr.detectChanges();
        }
    }

    public async Load(): Promise<void> {
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.detectChanges();
        try {
            const res = await new GetDocketOperation().Execute({}, { provider: this.ProviderToUse });
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not load the committee docket.', 'load');
                this.Applications = [];
                this.SelectedApplicationID = null;
                this.Summary = null;
                return;
            }
            this.showApplications(res.Output.Applications);
            await this.loadSelectedSummary();
        } catch (err: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.detectChanges();
        }
    }

    /** Lists `applications`; when the selected one is gone, selects the first and returns false. */
    private showApplications(applications: DocketRow[]): boolean {
        this.Applications = applications;
        if (this.SelectedRow != null) {
            return true;
        }
        this.SelectedApplicationID = applications[0]?.ApplicationID ?? null;
        return false;
    }

    private async loadSelectedSummary(): Promise<void> {
        if (this.SelectedApplicationID == null) {
            this.Summary = null;
            return;
        }
        await this.loadSummary(this.SelectedApplicationID);
    }

    public async SelectApplication(row: DocketRow): Promise<void> {
        if (this.IsSelected(row) && this.Summary != null) {
            return;
        }
        this.SelectedApplicationID = row.ApplicationID;
        this.StatusNotice = '';
        await this.loadSummary(row.ApplicationID);
    }

    /** After the signatory signed or returned the decision: say so and reload the docket. */
    public async OnSigningDone(notice: string): Promise<void> {
        this.StatusNotice = notice;
        await this.Load();
    }

    public QuoteCommitteeNote(note: MessageView): void {
        if (this.conversation) {
            this.conversation.QuoteNote(note.Body, note.AuthorLabel);
            return;
        }
        void FormatQuoteBody(note);
    }

    public OpenObjectionDialog(): void {
        if (!this.SelectedRow || !this.CanRaiseObjection(this.SelectedRow)) {
            return;
        }
        this.ObjectionNote = '';
        this.ObjectionError = '';
        this.ObjectionDialogOpen = true;
        this.cdr.detectChanges();
    }

    public CloseObjectionDialog(): void {
        if (this.IsSubmittingObjection) {
            return;
        }
        this.ObjectionDialogOpen = false;
        this.ObjectionError = '';
        this.cdr.detectChanges();
    }

    public async SubmitObjection(): Promise<void> {
        const target = this.SelectedRow;
        if (!target || this.IsSubmittingObjection) {
            return;
        }
        if (!this.ObjectionNote.trim()) {
            this.ObjectionError = 'Please describe the reason for this objection before submitting.';
            this.cdr.detectChanges();
            return;
        }
        this.IsSubmittingObjection = true;
        this.ObjectionError = '';
        this.cdr.detectChanges();
        try {
            const res = await new RaiseObjectionOperation().Execute(
                { ApplicationID: target.ApplicationID, Note: this.ObjectionNote.trim() },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ObjectionError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not record the objection.', 'save');
                return;
            }
            this.ObjectionDialogOpen = false;
            this.ObjectionNote = '';
            this.StatusNotice = 'Objection recorded. Credentialing staff have been notified and automated advancement is paused.';
            await this.Load();
        } catch (err: unknown) {
            this.ObjectionError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsSubmittingObjection = false;
            this.cdr.detectChanges();
        }
    }

    /** An answer that arrives after another application was selected is dropped: it would show one applicant's ballot under another. */
    private async loadSummary(applicationID: string): Promise<void> {
        const token = ++this.summaryCounter;
        this.IsLoadingSummary = true;
        this.Summary = null;
        this.SummaryError = '';
        this.cdr.detectChanges();
        try {
            const res = await new GetDocketSummaryOperation().Execute({ ApplicationID: applicationID }, { provider: this.ProviderToUse });
            if (token !== this.summaryCounter) {
                return;
            }
            if (!res.Success || res.Output == null) {
                this.SummaryError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not load the application summary.', 'load');
                return;
            }
            this.Summary = res.Output;
        } catch (err: unknown) {
            if (token === this.summaryCounter) {
                this.SummaryError = ApplicantMessages.FromError(err, 'load');
            }
        } finally {
            if (token === this.summaryCounter) {
                this.IsLoadingSummary = false;
                this.cdr.detectChanges();
            }
        }
    }
}
