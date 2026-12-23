/**
 * Visiting team and staff screen for reading finished staff interviews inside the review workspace.
 *
 * Mounted outside the workspace's `IsLoading` branch so switching sections of the same application
 * never destroys it, reloads interviews, or discards an unsaved note draft.
 */
import {
    ChangeDetectorRef,
    Component,
    ElementRef,
    EventEmitter,
    Input,
    OnDestroy,
    OnInit,
    Output,
    inject,
} from '@angular/core';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    GetVisitInterviewsOperation,
    MarkVisitInterviewReadOperation,
    NOT_FOUND_REASON,
    PostObservationOperation,
    type VisitInterviewDetailView,
} from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { FocusReturn } from '../../shared/focus-return';
import {
    StaffInterviewsModel,
    type StaffInterviewNotePosted,
    type StaffInterviewStandardGroup,
} from './staff-interviews.model';

@Component({
    standalone: true,
    selector: 'bizapps-cred-staff-interviews',
    imports: [MJAlertComponent, MJButtonDirective],
    templateUrl: './staff-interviews.component.html',
    styleUrls: ['./staff-interviews.component.scss'],
})
export class StaffInterviewsComponent extends BaseAngularComponent implements OnInit, OnDestroy {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
    private readonly focus = new FocusReturn();
    private readonly noteDrafts = new Map<string, string>();

    private loaded = false;
    private _applicationID: string | null = null;
    private appEpoch = 0;
    private loadEpoch = 0;

    public readonly Heading = StaffInterviewsModel.HEADING;
    public readonly NoAnswersMessage = StaffInterviewsModel.NO_ANSWERS_MESSAGE;
    public readonly NoteSavedMessage = StaffInterviewsModel.NOTE_SAVED_MESSAGE;

    public Interviews: VisitInterviewDetailView[] = [];
    public Groups: StaffInterviewStandardGroup[] = [];
    public IsLoading = false;
    public LoadError = '';
    public BusyKey: string | null = null;
    public ErrorMessage = '';
    public SuccessMessage = '';
    public NeedsReload = false;
    public OpenNoteStandardID: string | null = null;
    public SavedNoteStandardID: string | null = null;

    @Input()
    public get ApplicationID(): string | null {
        return this._applicationID;
    }
    public set ApplicationID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._applicationID)) {
            this._applicationID = next;
            this.resetForApplicationChange();
            if (this.loaded && next != null) {
                void this.Load();
            }
        }
    }

    @Input() public CanNote = false;

    @Output() public readonly NotePosted = new EventEmitter<StaffInterviewNotePosted>();
    @Output() public readonly CountChanged = new EventEmitter<number>();

    public get IsBusy(): boolean {
        return this.BusyKey !== null || this.IsLoading;
    }

    public NoteDraft(standardID: string): string {
        return this.noteDrafts.get(standardID.toLowerCase()) ?? '';
    }

    public OnNoteInput(standardID: string, event: Event): void {
        if (event.target instanceof HTMLTextAreaElement) {
            this.noteDrafts.set(standardID.toLowerCase(), event.target.value);
        }
    }

    public ngOnInit(): void {
        this.loaded = true;
        if (this._applicationID != null) {
            void this.Load();
        }
    }

    public ngOnDestroy(): void {
        this.appEpoch += 1;
        this.loadEpoch += 1;
        this.focus.Dispose();
    }

    /** Moves focus and the viewport to this section's heading. */
    public FocusHeading(): void {
        const el = this.heading();
        if (el == null) {
            return;
        }
        el.focus();
        if (typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'start' });
        }
    }

    /** Loads staff interviews for the current application; drops late results from earlier loads or apps. */
    public async Load(): Promise<void> {
        const targetAppID = this._applicationID;
        if (targetAppID == null) {
            return;
        }
        const appEpoch = this.appEpoch;
        const loadEpoch = ++this.loadEpoch;
        this.IsLoading = true;
        this.LoadError = '';
        this.NeedsReload = false;
        this.ErrorMessage = '';
        this.cdr.markForCheck();

        try {
            const res = await new GetVisitInterviewsOperation().Execute(
                { ApplicationID: targetAppID },
                { provider: this.ProviderToUse },
            );
            if (appEpoch !== this.appEpoch || loadEpoch !== this.loadEpoch) {
                return;
            }
            if (!res.Success || res.Output == null) {
                this.setInterviews([]);
                if (res.ErrorMessage === NOT_FOUND_REASON) {
                    this.LoadError = '';
                } else {
                    this.LoadError = ApplicantMessages.ForUser(
                        res.ErrorMessage || StaffInterviewsModel.LOAD_FAILED_MESSAGE,
                        'load',
                    );
                }
                return;
            }
            this.LoadError = '';
            this.setInterviews(res.Output.Interviews ?? []);
        } catch (err: unknown) {
            if (appEpoch !== this.appEpoch || loadEpoch !== this.loadEpoch) {
                return;
            }
            this.setInterviews([]);
            this.LoadError = ApplicantMessages.FromError(err, 'load');
        } finally {
            if (appEpoch === this.appEpoch && loadEpoch === this.loadEpoch) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    public async ReloadInterviews(): Promise<void> {
        if (this.IsBusy) {
            return;
        }
        const refocus = this.focus.Hold();
        this.clearMessages();
        await this.Load();
        refocus(() => this.heading());
    }

    public CanMarkRead(interview: VisitInterviewDetailView): boolean {
        return StaffInterviewsModel.CanMarkRead(interview);
    }

    public HasNoRecordedAnswers(interview: VisitInterviewDetailView): boolean {
        return StaffInterviewsModel.HasNoRecordedAnswers(interview);
    }

    public DueDateLabel(iso: string): string {
        return StaffInterviewsModel.FormatDueDate(iso);
    }

    public IsNoteOpen(standardID: string): boolean {
        return this.OpenNoteStandardID !== null && UUIDsEqual(this.OpenNoteStandardID, standardID);
    }

    public IsSavedNoteBlock(standardID: string): boolean {
        return this.SavedNoteStandardID !== null && UUIDsEqual(this.SavedNoteStandardID, standardID);
    }

    public DismissError(): void {
        this.ErrorMessage = '';
        this.NeedsReload = false;
        this.cdr.markForCheck();
    }

    public DismissSuccess(): void {
        this.SuccessMessage = '';
        this.SavedNoteStandardID = null;
        this.cdr.markForCheck();
    }

    /** Marks a finished interview as read using the `AnswersReference` currently on screen. */
    public async MarkAsRead(interview: VisitInterviewDetailView): Promise<void> {
        if (this.IsBusy || !StaffInterviewsModel.CanMarkRead(interview) || interview.AnswersReference == null) {
            return;
        }
        const appEpoch = this.appEpoch;
        const interviewID = interview.SiteVisitInterviewID;
        const standardID = interview.StandardID;
        const answersReference = interview.AnswersReference;

        this.clearMessages();
        const refocus = this.focus.Hold();
        this.BusyKey = `read:${interviewID}`;
        this.cdr.markForCheck();

        let marked = false;
        try {
            const res = await new MarkVisitInterviewReadOperation().Execute(
                {
                    SiteVisitInterviewID: interviewID,
                    AnswersReference: answersReference,
                },
                { provider: this.ProviderToUse },
            );
            if (appEpoch !== this.appEpoch) {
                return;
            }
            if (!res.Success || res.Output == null) {
                const userMessage = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not mark this interview as read.',
                    'save',
                );
                this.ErrorMessage = userMessage;
                this.NeedsReload = StaffInterviewsModel.IsStaleReason(res.ErrorMessage, userMessage);
                return;
            }
            this.setInterviews(StaffInterviewsModel.ApplyMarkedRead(this.Interviews, interviewID, res.Output.Label));
            this.SuccessMessage = `${interview.PersonName} marked as read.`;
            this.SavedNoteStandardID = null;
            marked = true;
        } catch (err: unknown) {
            if (appEpoch !== this.appEpoch) {
                return;
            }
            this.ErrorMessage = ApplicantMessages.FromError(err, 'save');
        } finally {
            if (appEpoch === this.appEpoch) {
                this.BusyKey = null;
                this.cdr.markForCheck();
                if (marked) {
                    this.focus.Schedule(() => this.standardHeading(standardID));
                } else {
                    refocus(() => this.standardHeading(standardID));
                }
            }
        }
    }

    /** Opens the single inline note box for `standardID`, or closes it while preserving the draft. */
    public OpenNote(standardID: string, event?: Event): void {
        if (this.IsBusy || !this.CanNote) {
            return;
        }
        if (this.IsNoteOpen(standardID)) {
            this.CloseNote();
            return;
        }
        this.focus.Capture(event);
        this.ErrorMessage = '';
        this.NeedsReload = false;
        this.OpenNoteStandardID = standardID;
        this.cdr.markForCheck();
        this.focus.Schedule(() => this.noteTextarea(standardID));
    }

    /** Closes the active note box, keeping any typed text for when it is opened again. */
    public CloseNote(): void {
        if (this.IsBusy) {
            return;
        }
        const standardID = this.OpenNoteStandardID;
        this.OpenNoteStandardID = null;
        this.cdr.markForCheck();
        this.focus.Restore(() => (standardID ? this.standardHeading(standardID) : this.heading()));
    }

    /** Posts the trimmed note draft as a review observation on `group.StandardID`. */
    public async SaveNote(group: StaffInterviewStandardGroup): Promise<void> {
        if (this.IsBusy || !this.CanNote || this._applicationID == null) {
            return;
        }
        const key = group.StandardID.toLowerCase();
        const trimmed = (this.noteDrafts.get(key) ?? '').trim();
        this.clearMessages();
        if (trimmed.length === 0) {
            this.ErrorMessage = StaffInterviewsModel.EMPTY_NOTE_MESSAGE;
            this.cdr.markForCheck();
            return;
        }

        const appEpoch = this.appEpoch;
        const targetAppID = this._applicationID;
        const standardID = group.StandardID;
        const refocus = this.focus.Hold();
        this.BusyKey = `note:${standardID}`;
        this.cdr.markForCheck();

        let saved = false;
        try {
            const res = await new PostObservationOperation().Execute(
                {
                    ApplicationID: targetAppID,
                    StandardID: standardID,
                    Body: trimmed,
                },
                { provider: this.ProviderToUse },
            );
            if (appEpoch !== this.appEpoch) {
                return;
            }
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not save this note.',
                    'save',
                );
                return;
            }
            this.noteDrafts.delete(key);
            this.OpenNoteStandardID = null;
            this.SavedNoteStandardID = standardID;
            this.SuccessMessage = StaffInterviewsModel.NOTE_SAVED_MESSAGE;
            saved = true;
            this.NotePosted.emit({ StandardID: standardID, Observation: res.Output });
        } catch (err: unknown) {
            if (appEpoch !== this.appEpoch) {
                return;
            }
            this.ErrorMessage = ApplicantMessages.FromError(err, 'save');
        } finally {
            if (appEpoch === this.appEpoch) {
                this.BusyKey = null;
                this.cdr.markForCheck();
                if (saved) {
                    this.focus.Restore(() => this.standardHeading(standardID));
                } else {
                    refocus(() => this.noteTextarea(standardID));
                }
            }
        }
    }

    private setInterviews(interviews: VisitInterviewDetailView[]): void {
        this.Interviews = interviews;
        this.Groups = StaffInterviewsModel.GroupByStandard(interviews);
        this.CountChanged.emit(interviews.length);
    }

    private clearMessages(): void {
        this.ErrorMessage = '';
        this.SuccessMessage = '';
        this.NeedsReload = false;
        this.SavedNoteStandardID = null;
    }

    private resetForApplicationChange(): void {
        this.appEpoch += 1;
        this.loadEpoch += 1;
        this.focus.Dispose();
        this.noteDrafts.clear();
        this.OpenNoteStandardID = null;
        this.BusyKey = null;
        this.IsLoading = false;
        this.LoadError = '';
        this.clearMessages();
        this.setInterviews([]);
        this.cdr.markForCheck();
    }

    private heading(): HTMLElement | null {
        return this.host.nativeElement.querySelector<HTMLElement>('[data-role="si-heading"]');
    }

    private standardHeading(standardID: string): HTMLElement | null {
        return this.host.nativeElement.querySelector<HTMLElement>(
            `[data-role="si-std-heading"][data-standard-id="${standardID}"]`,
        );
    }

    private noteTextarea(standardID: string): HTMLElement | null {
        return this.host.nativeElement.querySelector<HTMLElement>(`[id="cred-si-note-${standardID}"]`);
    }
}
