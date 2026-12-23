/**
 * Staff interviews section inside a site-visit team card.
 *
 * Groups interviewed people by standard and due date, lets staff ask new people (1–50 per request),
 * send again / ask again (changing the due date), and cancel open interviews — asking first when an
 * interview is in progress or its status is unavailable.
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
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
} from '@memberjunction/ng-ui-components';
import {
    CancelVisitInterviewOperation,
    RequestVisitInterviewsOperation,
    ResendVisitInterviewOperation,
    type ApplicationStatus,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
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
    imports: [FormsModule, MJAlertComponent, MJButtonDirective, MJDialogComponent, MJDialogActionsComponent],
    templateUrl: './visit-interviews.component.html',
    styleUrls: ['./visit-interviews.component.scss'],
})
export class VisitInterviewsComponent extends BaseAngularComponent implements OnDestroy {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

    private _activeFormKey: string | null = null;
    private _controlledForm = false;
    private _localFormKey: string | null = null;
    private _nextPersonKey = 1;
    private _opener: HTMLElement | null = null;
    private _destroyed = false;

    @Input() public ReviewTeamID = '';
    @Input() public Interviews: readonly VisitInterviewView[] = [];
    @Input() public Topics: readonly VisitInterviewTopic[] = [];
    @Input() public CanManage = false;
    @Input() public ApplicationStatus: ApplicationStatus | null = null;
    @Input() public SiteVisitEnabled = true;
    @Input() public Busy = false;
    @Input() public ManagedMessages = false;

    @Input()
    public get ActiveFormKey(): string | null {
        return this._controlledForm ? this._activeFormKey : this._localFormKey;
    }
    public set ActiveFormKey(value: string | null) {
        this._controlledForm = true;
        const previous = this._activeFormKey;
        this._activeFormKey = value;
        if (previous !== value && !this.ownsFormKey(value)) {
            this.ConfirmDialog = this.ConfirmDialog?.Action === 'send' ? null : this.ConfirmDialog;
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

    public ResendTarget: VisitInterviewView | null = null;
    public ResendDueAtLocal = '';

    public ConfirmDialog: VisitInterviewConfirmState | null = null;
    public LocalBusyKey: string | null = null;
    public ErrorMessage = '';
    public NoticeMessage = '';

    public ngOnDestroy(): void {
        this._destroyed = true;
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

    public DismissError(): void {
        this.ErrorMessage = '';
    }

    public DismissNotice(): void {
        this.NoticeMessage = '';
    }

    public OpenAskForm(event?: Event): void {
        if (!this.CanAsk || this.IsBusy) {
            return;
        }
        this.captureOpener(event);
        this.clearMessages();
        this.ConfirmDialog = null;
        this.ResendTarget = null;
        if (!this.Topics.some((t) => UUIDsEqual(t.StandardID, this.SelectedStandardID))) {
            this.SelectedStandardID = this.Topics[0]?.StandardID ?? '';
        }
        if (this.People.length === 0) {
            this.People = [this.newDraftPerson()];
        }
        this.setActiveForm(this.AskFormKey);
        this.cdr.markForCheck();
        this.focusLater(() =>
            this.host.nativeElement.querySelector<HTMLElement>(`[id="cred-vi-std-${this.ReviewTeamID}"]`),
        );
    }

    public CloseAskForm(restoreFocus = true): void {
        if (this.AskFormOpen) {
            this.setActiveForm(null);
        }
        this.cdr.markForCheck();
        if (restoreFocus) {
            this.restoreFocusLater();
        }
    }

    public AddPerson(): void {
        if (this.People.length >= this.MaxPeople || this.IsBusy) {
            return;
        }
        const row = this.newDraftPerson();
        this.People = [...this.People, row];
        this.cdr.markForCheck();
        this.focusLater(() =>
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
            this.focusLater(() =>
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
            Title: this.trimmedOrNull(p.Title),
            Email: p.Email,
        }));
        const validation = VisitInterviewsModel.ValidateRequest({
            ApplicationStatus: this.effectiveStatus(),
            SiteVisitEnabled: this.SiteVisitEnabled,
            TeamKind: 'Site Visit',
            TeamStatus: 'Active',
            StandardID: this.SelectedStandardID,
            DueAtLocal: this.DueAtLocal,
            People: peopleInput,
        });
        if (validation !== null) {
            this.publishError(validation);
            this.cdr.markForCheck();
            return;
        }

        const dueIso = VisitInterviewsModel.LocalInputToIso(this.DueAtLocal);
        this.clearMessages();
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
                this.publishError(
                    StudioMessages.ForUser(
                        res.ErrorMessage || 'Could not send interview invitations.',
                        'save',
                    ),
                );
                return;
            }
            const warning = VisitInterviewsModel.FormatRequestResultMessage(res.Output.Interviews);
            this.DueAtLocal = '';
            this.People = [this.newDraftPerson()];
            this.setActiveForm(null);
            if (warning !== null) {
                this.publishNotice(warning);
            }
            this.Changed.emit();
            this.restoreFocusLater();
        } catch (err: unknown) {
            this.publishError(StudioMessages.FromError(err, 'save'));
        } finally {
            this.setBusy(null);
            this.cdr.markForCheck();
        }
    }

    public OpenResendForm(interview: VisitInterviewView, event?: Event): void {
        if (this.IsBusy || !this.ActionsFor(interview).CanSend) {
            return;
        }
        this.captureOpener(event);
        this.clearMessages();
        this.ConfirmDialog = null;
        this.ResendTarget = interview;
        this.ResendDueAtLocal = VisitInterviewsModel.DefaultDueLocal(interview.DueAt);
        this.setActiveForm(this.ResendFormKey(interview.SiteVisitInterviewID));
        this.cdr.markForCheck();
        this.focusLater(() =>
            this.host.nativeElement.querySelector<HTMLElement>(
                `[id="cred-vi-resend-due-${interview.SiteVisitInterviewID}"]`,
            ),
        );
    }

    public CloseResendForm(restoreFocus = true): void {
        this.ResendTarget = null;
        this.ResendDueAtLocal = '';
        if (this.ResendInterviewID !== null) {
            this.setActiveForm(null);
        }
        this.cdr.markForCheck();
        if (restoreFocus) {
            this.restoreFocusLater();
        }
    }

    public async SubmitResend(): Promise<void> {
        const target = this.ResendTarget;
        if (target == null || this.IsBusy) {
            return;
        }
        const validation = VisitInterviewsModel.ValidateResend({
            ApplicationStatus: this.effectiveStatus(),
            SiteVisitEnabled: this.SiteVisitEnabled,
            TeamKind: 'Site Visit',
            TeamStatus: 'Active',
            DueAtLocal: this.ResendDueAtLocal,
        });
        if (validation !== null) {
            this.publishError(validation);
            this.cdr.markForCheck();
            return;
        }
        const dueIso = VisitInterviewsModel.LocalInputToIso(this.ResendDueAtLocal);
        if (this.ActionsFor(target).NeedsConfirm) {
            this.ConfirmDialog = {
                Action: 'send',
                Interview: target,
                DueAtIso: dueIso,
                Title: 'Send a new link?',
                Prompt: VisitInterviewsModel.ConfirmPrompt(target.Label, 'send', target.PersonName),
                ConfirmLabel: 'Send new link',
            };
            this.cdr.markForCheck();
            return;
        }
        await this.executeResend(target, dueIso);
    }

    public RequestCancel(interview: VisitInterviewView, event?: Event): void {
        if (this.IsBusy || !this.ActionsFor(interview).CanCancel) {
            return;
        }
        this.captureOpener(event);
        this.clearMessages();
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
            this.restoreFocusLater();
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
        this.clearMessages();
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
                this.publishError(
                    StudioMessages.ForUser(res.ErrorMessage || 'Could not send a new link.', 'save'),
                );
                return;
            }
            const warning = VisitInterviewsModel.FormatResendResultMessage(res.Output.Sent);
            this.ResendTarget = null;
            this.ResendDueAtLocal = '';
            this.setActiveForm(null);
            if (warning !== null) {
                this.publishNotice(warning);
            }
            this.Changed.emit();
            this.restoreFocusLater();
        } catch (err: unknown) {
            this.publishError(StudioMessages.FromError(err, 'save'));
        } finally {
            this.setBusy(null);
            this.cdr.markForCheck();
        }
    }

    private async executeCancel(interview: VisitInterviewView): Promise<void> {
        this.clearMessages();
        this.setBusy(`cancel:${interview.SiteVisitInterviewID}`);
        this.cdr.markForCheck();
        try {
            const res = await new CancelVisitInterviewOperation().Execute(
                { SiteVisitInterviewID: interview.SiteVisitInterviewID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.publishError(
                    StudioMessages.ForUser(res.ErrorMessage || 'Could not cancel this interview.', 'save'),
                );
                return;
            }
            if (this.IsResending(interview.SiteVisitInterviewID)) {
                this.ResendTarget = null;
                this.ResendDueAtLocal = '';
                this.setActiveForm(null);
            }
            if (!res.Output.LinkOff) {
                this.publishNotice(VisitInterviewsModel.LINK_STILL_OFF_MESSAGE);
            }
            this.Changed.emit();
            this.restoreFocusLater();
        } catch (err: unknown) {
            this.publishError(StudioMessages.FromError(err, 'save'));
        } finally {
            this.setBusy(null);
            this.cdr.markForCheck();
        }
    }

    private effectiveStatus(): ApplicationStatus {
        return this.ApplicationStatus ?? 'Site Visit';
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

    private setActiveForm(key: string | null): void {
        if (this._controlledForm) {
            this.FormOpened.emit(key);
        } else {
            this._localFormKey = key;
            this.FormOpened.emit(key);
        }
    }

    private setBusy(key: string | null): void {
        this.LocalBusyKey = key;
        this.BusyChange.emit(key);
    }

    private clearMessages(): void {
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        if (this.ManagedMessages) {
            this.ResultMessage.emit(null);
        }
    }

    private publishError(message: string): void {
        if (this.ManagedMessages) {
            this.ResultMessage.emit({ Variant: 'error', Message: message });
        } else {
            this.ErrorMessage = message;
        }
    }

    private publishNotice(message: string): void {
        if (this.ManagedMessages) {
            this.ResultMessage.emit({ Variant: 'warning', Message: message });
        } else {
            this.NoticeMessage = message;
        }
    }

    private newDraftPerson(): VisitInterviewDraftPerson {
        const key = this._nextPersonKey;
        this._nextPersonKey += 1;
        return { Key: key, Name: '', Title: '', Email: '' };
    }

    private trimmedOrNull(value: string): string | null {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    private captureOpener(event?: Event): void {
        if (event?.currentTarget instanceof HTMLElement) {
            this._opener = event.currentTarget;
            return;
        }
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        this._opener = active instanceof HTMLElement && active !== document.body ? active : null;
    }

    private focusLater(resolveTarget: () => HTMLElement | null): void {
        void Promise.resolve().then(() => {
            if (this._destroyed) {
                return;
            }
            const target = resolveTarget();
            target?.focus();
        });
    }

    private restoreFocusLater(): void {
        const opener = this._opener;
        this._opener = null;
        this.focusLater(() => {
            if (opener != null && opener.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) {
                return opener;
            }
            const cardHeading = this.host.nativeElement
                .closest('.cred-sv-card')
                ?.querySelector<HTMLElement>('.cred-sv-card__title');
            if (cardHeading != null) {
                return cardHeading;
            }
            return this.host.nativeElement.querySelector<HTMLElement>('[data-role="vi-heading"]');
        });
    }
}
