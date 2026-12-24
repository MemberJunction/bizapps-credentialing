/**
 * Staff interviews section inside a site-visit team card.
 *
 * Controlled by `SiteVisitPanelComponent`: the panel owns the action buttons row, open form key,
 * busy lock, and persistent messages. This component renders the grouped list, the ask and resend
 * forms, and the confirmation dialogs for live or unavailable interviews.
 */
import {
    ChangeDetectorRef,
    Component,
    ElementRef,
    EventEmitter,
    Input,
    OnDestroy,
    Output,
    inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import {
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
} from '@memberjunction/ng-ui-components';
import {
    CancelVisitInterviewOperation,
    RequestVisitInterviewsOperation,
    ResendVisitInterviewOperation,
    type ApplicationStatus,
    type TeamStatus,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';
import { FocusReturn } from '../../shared/focus-return';
import { StudioMessages } from '../studio-messages';
import { SiteVisitPanelModel } from './site-visit-panel.model';
import {
    VisitInterviewsModel,
    type VisitInterviewActionAvailability,
    type VisitInterviewGroup,
    type VisitInterviewResultMessage,
} from './visit-interviews.model';

/** Editable row in the "Interview staff" form. */
export interface VisitInterviewDraftPerson {
    Key: number;
    Name: string;
    Title: string;
    Email: string;
}

/** Confirmation dialog state for cancelling or sending a new link. */
export interface VisitInterviewConfirmState {
    Action: 'send' | 'cancel';
    Interview: VisitInterviewView;
    DueAtIso?: string;
    Title: string;
    Prompt: string;
    ConfirmLabel: string;
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-visit-interviews',
    imports: [FormsModule, MJButtonDirective, MJDialogComponent, MJDialogActionsComponent],
    templateUrl: './visit-interviews.component.html',
    styleUrls: ['./visit-interviews.component.scss'],
})
export class VisitInterviewsComponent extends BaseAngularComponent implements OnDestroy {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
    private readonly focus = new FocusReturn();

    private _activeFormKey: string | null = null;
    private _nextPersonKey = 1;

    @Input() public ReviewTeamID = '';
    /** Status of the hosting team; only an `Active` team can ask people. */
    @Input({ required: true }) public TeamStatus!: TeamStatus | null;
    @Input() public Interviews: readonly VisitInterviewView[] = [];
    @Input() public Topics: readonly VisitInterviewTopic[] = [];
    @Input() public CanManage = false;
    @Input() public ApplicationStatus: ApplicationStatus | null = null;
    @Input() public SiteVisitEnabled = false;
    @Input() public Busy = false;

    @Input()
    public get ActiveFormKey(): string | null {
        return this._activeFormKey;
    }
    public set ActiveFormKey(value: string | null) {
        const previous = this._activeFormKey;
        this._activeFormKey = value;
        if (value !== previous) {
            if (value === this.AskFormKey && this.CanAsk) {
                if (!this.Topics.some((t) => UUIDsEqual(t.StandardID, this.SelectedStandardID))) {
                    this.SelectedStandardID = this.Topics[0]?.StandardID ?? '';
                }
                if (this.People.length === 0) {
                    this.People = [this.newDraftPerson()];
                }
                this.ConfirmDialog = null;
                this.focus.Schedule(() =>
                    this.host.nativeElement.querySelector<HTMLElement>(`[id="cred-vi-std-${this.ReviewTeamID}"]`),
                );
            } else if (!this.ownsFormKey(value) && this.ConfirmDialog?.Action === 'send') {
                this.ConfirmDialog = null;
            }
        }
    }

    @Output() public readonly Changed = new EventEmitter<void>();
    @Output() public readonly BusyChange = new EventEmitter<string | null>();
    @Output() public readonly FormOpened = new EventEmitter<string | null>();
    @Output() public readonly ResultMessage = new EventEmitter<VisitInterviewResultMessage | null>();

    public readonly AskExplanation = VisitInterviewsModel.ASK_EXPLANATION;
    public readonly KeepInterviewLabel = VisitInterviewsModel.KEEP_INTERVIEW_LABEL;
    public readonly MaxPeople = VisitInterviewsModel.MAX_PEOPLE;
    public readonly TimeZoneName = VisitInterviewsModel.LocalTimeZoneName();

    public SelectedStandardID = '';
    public DueAtLocal = '';
    public People: VisitInterviewDraftPerson[] = [this.newDraftPerson()];

    public ResendDueAtLocal = '';
    public ConfirmDialog: VisitInterviewConfirmState | null = null;
    public LocalBusyKey: string | null = null;

    public ngOnDestroy(): void {
        this.focus.Dispose();
    }

    public get AskFormKey(): string {
        return `ask:${this.ReviewTeamID}`;
    }

    public get AskFormOpen(): boolean {
        return this.ActiveFormKey === this.AskFormKey;
    }

    public get ResendInterviewID(): string | null {
        const key = this.ActiveFormKey;
        if (key == null || !key.startsWith('resend:')) {
            return null;
        }
        const id = key.slice('resend:'.length);
        return this.Interviews.some((i) => UUIDsEqual(i.SiteVisitInterviewID, id)) ? id : null;
    }

    public get IsBusy(): boolean {
        return this.Busy || this.LocalBusyKey !== null;
    }

    public get Groups(): VisitInterviewGroup[] {
        return VisitInterviewsModel.GroupByStandardAndDue(this.Interviews, this.Topics);
    }

    public get CanAsk(): boolean {
        return this.CanManage && this.Topics.length > 0;
    }

    public ResendFormKey(interviewID: string): string {
        return `resend:${interviewID}`;
    }

    public IsResending(interviewID: string): boolean {
        return this.ResendInterviewID !== null && UUIDsEqual(this.ResendInterviewID, interviewID);
    }

    public ActionsFor(interview: VisitInterviewView): VisitInterviewActionAvailability {
        return VisitInterviewsModel.ActionsFor(interview.Label, {
            CanManage: this.CanManage,
            HasTopic: VisitInterviewsModel.HasTopic(this.Topics, interview.StandardID),
        });
    }

    public CloseAskForm(): void {
        if (this.AskFormOpen) {
            this.FormOpened.emit(null);
        }
    }

    public AddPerson(): void {
        if (this.People.length >= this.MaxPeople || this.IsBusy) {
            return;
        }
        const row = this.newDraftPerson();
        this.People = [...this.People, row];
        this.cdr.markForCheck();
        this.focus.Schedule(() =>
            this.host.nativeElement.querySelector<HTMLInputElement>(
                `input[data-role="person-name"][data-person-key="${row.Key}"]`,
            ),
        );
    }

    public RemovePerson(index: number): void {
        if (this.People.length <= 1 || this.IsBusy || index < 0 || index >= this.People.length) {
            return;
        }
        const next = [...this.People];
        next.splice(index, 1);
        this.People = next;
        const focusIndex = Math.max(0, index - 1);
        const focusKey = this.People[focusIndex]?.Key;
        this.cdr.markForCheck();
        if (focusKey != null) {
            this.focus.Schedule(() =>
                this.host.nativeElement.querySelector<HTMLInputElement>(
                    `input[data-role="person-name"][data-person-key="${focusKey}"]`,
                ),
            );
        }
    }

    public async SubmitAsk(): Promise<void> {
        if (this.IsBusy) {
            return;
        }
        const peopleInput = this.People.map((p) => ({
            Name: p.Name,
            Title: SiteVisitPanelModel.TrimmedOrNull(p.Title),
            Email: p.Email,
        }));
        const validation = VisitInterviewsModel.ValidateRequest({
            ApplicationStatus: this.ApplicationStatus,
            SiteVisitEnabled: this.SiteVisitEnabled,
            TeamKind: 'Site Visit',
            TeamStatus: this.TeamStatus,
            StandardID: this.SelectedStandardID,
            DueAtLocal: this.DueAtLocal,
            People: peopleInput,
        });
        if (validation !== null) {
            this.ResultMessage.emit({ Variant: 'error', Message: validation });
            this.cdr.markForCheck();
            return;
        }

        const dueIso = VisitInterviewsModel.LocalInputToIso(this.DueAtLocal);
        this.ResultMessage.emit(null);
        const refocus = this.focus.Hold();
        this.setBusy(`ask:${this.ReviewTeamID}`);
        this.cdr.markForCheck();
        try {
            const res = await new RequestVisitInterviewsOperation().Execute(
                {
                    ReviewTeamID: this.ReviewTeamID,
                    StandardID: this.SelectedStandardID,
                    DueAt: dueIso,
                    People: peopleInput,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ResultMessage.emit({
                    Variant: 'error',
                    Message: StudioMessages.ForUser(
                        res.ErrorMessage || 'Could not send interview invitations.',
                        'save',
                    ),
                });
                return;
            }
            const warning = VisitInterviewsModel.FormatSendResultMessage(res.Output.Interviews);
            this.DueAtLocal = '';
            this.People = [this.newDraftPerson()];
            this.FormOpened.emit(null);
            if (warning !== null) {
                this.ResultMessage.emit({ Variant: 'warning', Message: warning });
            }
        } catch (err: unknown) {
            this.ResultMessage.emit({
                Variant: 'error',
                Message: StudioMessages.FromError(err, 'save'),
            });
        } finally {
            this.setBusy(null);
            this.reloadList();
            this.cdr.markForCheck();
            refocus();
        }
    }

    public OpenResendForm(interview: VisitInterviewView, event?: Event): void {
        if (this.IsBusy || !this.ActionsFor(interview).CanSend) {
            return;
        }
        if (this.IsResending(interview.SiteVisitInterviewID)) {
            this.CloseResendForm();
            return;
        }
        this.focus.Capture(event);
        this.ResultMessage.emit(null);
        this.ConfirmDialog = null;
        this.ResendDueAtLocal = VisitInterviewsModel.DefaultDueLocal(interview.DueAt);
        this.FormOpened.emit(this.ResendFormKey(interview.SiteVisitInterviewID));
        this.cdr.markForCheck();
        this.focus.Schedule(() => this.resendDueInput(interview.SiteVisitInterviewID));
    }

    public CloseResendForm(): void {
        this.ResendDueAtLocal = '';
        this.ConfirmDialog = null;
        if (this.ResendInterviewID !== null) {
            this.FormOpened.emit(null);
        }
        this.cdr.markForCheck();
        this.restoreFocus();
    }

    public async SubmitResend(): Promise<void> {
        const interviewID = this.ResendInterviewID;
        if (interviewID == null || this.IsBusy) {
            return;
        }
        const current = this.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, interviewID));
        if (current == null || !this.ActionsFor(current).CanSend) {
            this.CloseResendForm();
            this.ResultMessage.emit({
                Variant: 'error',
                Message: VisitInterviewsModel.INTERVIEW_CHANGED_MESSAGE,
            });
            return;
        }
        const validation = VisitInterviewsModel.ValidateResend({
            ApplicationStatus: this.ApplicationStatus,
            SiteVisitEnabled: this.SiteVisitEnabled,
            TeamKind: 'Site Visit',
            TeamStatus: this.TeamStatus,
            DueAtLocal: this.ResendDueAtLocal,
        });
        if (validation !== null) {
            this.ResultMessage.emit({ Variant: 'error', Message: validation });
            this.cdr.markForCheck();
            return;
        }
        const dueIso = VisitInterviewsModel.LocalInputToIso(this.ResendDueAtLocal);
        if (this.ActionsFor(current).NeedsConfirm) {
            this.ConfirmDialog = {
                Action: 'send',
                Interview: current,
                DueAtIso: dueIso,
                Title: 'Send a new link?',
                Prompt: VisitInterviewsModel.ConfirmPrompt(current.Label, 'send', current.PersonName),
                ConfirmLabel: 'Send new link',
            };
            this.cdr.markForCheck();
            return;
        }
        await this.executeResend(current, dueIso);
    }

    public RequestCancel(interview: VisitInterviewView, event?: Event): void {
        if (this.IsBusy || !this.ActionsFor(interview).CanCancel) {
            return;
        }
        this.focus.Capture(event);
        this.ResultMessage.emit(null);
        if (this.ActionsFor(interview).NeedsConfirm) {
            this.ConfirmDialog = {
                Action: 'cancel',
                Interview: interview,
                Title: 'Cancel interview?',
                Prompt: VisitInterviewsModel.ConfirmPrompt(interview.Label, 'cancel', interview.PersonName),
                ConfirmLabel: 'Cancel interview',
            };
            this.cdr.markForCheck();
            return;
        }
        void this.executeCancel(interview);
    }

    public CloseConfirm(): void {
        if (this.IsBusy) {
            return;
        }
        const wasSend = this.ConfirmDialog?.Action === 'send';
        this.ConfirmDialog = null;
        this.cdr.markForCheck();
        if (!wasSend) {
            this.restoreFocus();
        }
    }

    public async ConfirmAction(): Promise<void> {
        const dialog = this.ConfirmDialog;
        if (dialog == null || this.IsBusy) {
            return;
        }
        this.ConfirmDialog = null;
        if (dialog.Action === 'cancel') {
            await this.executeCancel(dialog.Interview);
        } else if (dialog.DueAtIso != null) {
            await this.executeResend(dialog.Interview, dialog.DueAtIso);
        }
    }

    private async executeResend(interview: VisitInterviewView, dueIso: string): Promise<void> {
        this.ResultMessage.emit(null);
        const refocus = this.focus.Hold();
        this.setBusy(`resend:${interview.SiteVisitInterviewID}`);
        this.cdr.markForCheck();
        try {
            const res = await new ResendVisitInterviewOperation().Execute(
                {
                    SiteVisitInterviewID: interview.SiteVisitInterviewID,
                    DueAt: dueIso,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ResultMessage.emit({
                    Variant: 'error',
                    Message: StudioMessages.ForUser(res.ErrorMessage || 'Could not send a new link.', 'save'),
                });
                return;
            }
            const warning = VisitInterviewsModel.FormatSendResultMessage([res.Output]);
            this.ResendDueAtLocal = '';
            this.FormOpened.emit(null);
            if (warning !== null) {
                this.ResultMessage.emit({ Variant: 'warning', Message: warning });
            }
            this.restoreFocus();
        } catch (err: unknown) {
            this.ResultMessage.emit({
                Variant: 'error',
                Message: StudioMessages.FromError(err, 'save'),
            });
        } finally {
            this.setBusy(null);
            this.reloadList();
            this.cdr.markForCheck();
            refocus(() => this.resendDueInput(interview.SiteVisitInterviewID));
        }
    }

    private async executeCancel(interview: VisitInterviewView): Promise<void> {
        let cancelled = false;
        this.ResultMessage.emit(null);
        this.setBusy(`cancel:${interview.SiteVisitInterviewID}`);
        this.cdr.markForCheck();
        try {
            const res = await new CancelVisitInterviewOperation().Execute(
                { SiteVisitInterviewID: interview.SiteVisitInterviewID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ResultMessage.emit({
                    Variant: 'error',
                    Message: StudioMessages.ForUser(res.ErrorMessage || 'Could not cancel this interview.', 'save'),
                });
                return;
            }
            if (this.IsResending(interview.SiteVisitInterviewID)) {
                this.ResendDueAtLocal = '';
                this.FormOpened.emit(null);
            }
            if (!res.Output.LinkOff) {
                this.ResultMessage.emit({
                    Variant: 'warning',
                    Message: VisitInterviewsModel.LINK_STILL_OFF_MESSAGE,
                });
            }
            cancelled = true;
        } catch (err: unknown) {
            this.ResultMessage.emit({
                Variant: 'error',
                Message: StudioMessages.FromError(err, 'save'),
            });
        } finally {
            this.setBusy(null);
            this.reloadList();
            this.cdr.markForCheck();
            if (cancelled) {
                this.focus.Schedule(() => this.heading());
            } else {
                this.restoreFocus();
            }
        }
    }

    private ownsFormKey(key: string | null): boolean {
        if (key == null) {
            return false;
        }
        if (key === this.AskFormKey) {
            return true;
        }
        if (key.startsWith('resend:')) {
            const id = key.slice('resend:'.length);
            return this.Interviews.some((i) => UUIDsEqual(i.SiteVisitInterviewID, id));
        }
        return false;
    }

    /** Asks the host to reload after every request: a failed one may have saved before it failed. */
    private reloadList(): void {
        this.Changed.emit();
    }

    private setBusy(key: string | null): void {
        this.LocalBusyKey = key;
        this.BusyChange.emit(key);
    }

    private newDraftPerson(): VisitInterviewDraftPerson {
        const key = this._nextPersonKey;
        this._nextPersonKey += 1;
        return { Key: key, Name: '', Title: '', Email: '' };
    }

    private restoreFocus(): void {
        this.focus.Restore(() => this.heading());
    }

    private heading(): HTMLElement | null {
        const host = this.host.nativeElement;
        return (
            host.closest('.cred-sv-card')?.querySelector<HTMLElement>('.cred-sv-card__title') ??
            host.querySelector<HTMLElement>('[data-role="vi-heading"]')
        );
    }

    private resendDueInput(interviewID: string): HTMLElement | null {
        return this.host.nativeElement.querySelector<HTMLElement>(`[id="cred-vi-resend-due-${interviewID}"]`);
    }
}
