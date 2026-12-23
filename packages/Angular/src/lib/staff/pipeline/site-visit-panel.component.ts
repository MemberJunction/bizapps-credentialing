/**
 * Site visit panel inside the Pipeline detail view and application space.
 *
 * Groups each visiting team's on-site visits, virtual calls, and staff interviews into one card,
 * coordinates a single open form and single active request across the entire panel, and preserves
 * result messages across parent reloads.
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
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    CancelSiteVisitOperation,
    CompleteSiteVisitOperation,
    SITE_VISIT_FORMATS,
    ScheduleSiteVisitOperation,
    UpdateSiteVisitOperation,
    type ApplicationStatus,
    type DetailReviewTeamView,
    type DetailSiteVisitView,
    type SiteVisitFormat,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { SiteVisitPanelModel, type SiteVisitTeamCard } from './site-visit-panel.model';
import { VisitInterviewsComponent } from './visit-interviews.component';
import type { VisitInterviewResultMessage } from './visit-interviews.model';

@Component({
    standalone: true,
    selector: 'bizapps-cred-site-visit-panel',
    imports: [FormsModule, MJAlertComponent, MJButtonDirective, VisitInterviewsComponent],
    templateUrl: './site-visit-panel.component.html',
    styleUrls: ['./site-visit-panel.component.scss'],
})
export class SiteVisitPanelComponent extends BaseAngularComponent implements OnDestroy {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

    private _opener: HTMLElement | null = null;
    private _destroyed = false;

    @Input() public ApplicationID: string | null = null;
    @Input() public ApplicationStatus: ApplicationStatus | null = null;
    @Input() public SiteVisitEnabled = false;
    @Input() public Teams: readonly DetailReviewTeamView[] = [];
    @Input() public SiteVisits: readonly DetailSiteVisitView[] = [];
    @Input() public Interviews: readonly VisitInterviewView[] = [];
    @Input() public Topics: readonly VisitInterviewTopic[] = [];

    @Output() public readonly Changed = new EventEmitter<void>();

    public readonly Formats: readonly SiteVisitFormat[] = SITE_VISIT_FORMATS;

    public ActiveFormKey: string | null = null;
    public NewTeamID = '';
    public NewStartsAtLocal = '';
    public NewEndsAtLocal = '';
    public NewFormat: SiteVisitFormat = 'On Site';
    public NewLocation = '';
    public NewAgenda = '';

    public EditingVisitID: string | null = null;
    public EditStartsAtLocal = '';
    public EditEndsAtLocal = '';
    public EditFormat: SiteVisitFormat = 'On Site';
    public EditLocation = '';
    public EditAgenda = '';
    public EditStatus: 'Planned' | 'Confirmed' = 'Planned';

    public BusyKey: string | null = null;
    public InterviewBusyKey: string | null = null;
    public ErrorMessage = '';
    public NoticeMessage = '';

    public ngOnDestroy(): void {
        this._destroyed = true;
    }

    public get TeamCards(): SiteVisitTeamCard[] {
        return SiteVisitPanelModel.GroupByTeam(this.Teams, this.SiteVisits, this.Interviews);
    }

    public get CanManage(): boolean {
        return SiteVisitPanelModel.CanManage(this.ApplicationStatus, this.SiteVisitEnabled);
    }

    public get IsBusy(): boolean {
        return this.BusyKey !== null || this.InterviewBusyKey !== null;
    }

    public CanEditVisit(visit: DetailSiteVisitView, card: SiteVisitTeamCard): boolean {
        return this.CanManage && card.IsActive && SiteVisitPanelModel.CanEditVisit(visit);
    }

    public AddFormKey(teamID: string, format: SiteVisitFormat): string {
        return `${format === 'Virtual' ? 'add-virtual' : 'add-onsite'}:${teamID}`;
    }

    public IsAddFormOpen(teamID: string, format: SiteVisitFormat): boolean {
        return this.ActiveFormKey === this.AddFormKey(teamID, format);
    }

    public IsAnyAddFormOpen(teamID: string): boolean {
        return this.IsAddFormOpen(teamID, 'On Site') || this.IsAddFormOpen(teamID, 'Virtual');
    }

    public FormatWindow(visit: DetailSiteVisitView): string {
        return SiteVisitPanelModel.FormatWindow(visit.StartsAt, visit.EndsAt);
    }

    public DismissError(): void {
        this.ErrorMessage = '';
    }

    public DismissNotice(): void {
        this.NoticeMessage = '';
    }

    public BeginAddVisit(card: SiteVisitTeamCard, format: SiteVisitFormat, event?: Event): void {
        if (!this.CanManage || !card.IsActive || this.IsBusy) {
            return;
        }
        this.captureOpener(event);
        this.clearMessages();
        this.EditingVisitID = null;
        this.NewTeamID = card.ReviewTeamID;
        this.NewFormat = format;
        this.NewStartsAtLocal = '';
        this.NewEndsAtLocal = '';
        this.NewLocation = '';
        this.NewAgenda = '';
        this.ActiveFormKey = this.AddFormKey(card.ReviewTeamID, format);
        this.cdr.markForCheck();
        this.focusLater(() =>
            this.host.nativeElement.querySelector<HTMLElement>(`[id="cred-sv-start-${card.ReviewTeamID}"]`),
        );
    }

    public CancelAddVisit(): void {
        const teamID = this.NewTeamID;
        this.ActiveFormKey = null;
        this.clearMessages();
        this.cdr.markForCheck();
        this.restoreFocusLater(teamID);
    }

    public BeginEdit(visit: DetailSiteVisitView, event?: Event): void {
        if (this.IsBusy) {
            return;
        }
        this.captureOpener(event);
        this.clearMessages();
        this.EditingVisitID = visit.SiteVisitID;
        this.ActiveFormKey = `edit-visit:${visit.SiteVisitID}`;
        this.EditStartsAtLocal = SiteVisitPanelModel.ToLocalInput(visit.StartsAt);
        this.EditEndsAtLocal = SiteVisitPanelModel.ToLocalInput(visit.EndsAt);
        this.EditFormat = visit.Format;
        this.EditLocation = visit.Location ?? '';
        this.EditAgenda = visit.Agenda ?? '';
        this.EditStatus = visit.Status === 'Confirmed' ? 'Confirmed' : 'Planned';
        this.cdr.markForCheck();
        this.focusLater(() =>
            this.host.nativeElement.querySelector<HTMLElement>(`[id="cred-sv-edit-start-${visit.SiteVisitID}"]`),
        );
    }

    public CancelEdit(teamID?: string): void {
        this.EditingVisitID = null;
        if (this.ActiveFormKey?.startsWith('edit-visit:')) {
            this.ActiveFormKey = null;
        }
        this.clearMessages();
        this.cdr.markForCheck();
        this.restoreFocusLater(teamID);
    }

    public OnInterviewFormOpened(formKey: string | null): void {
        this.ActiveFormKey = formKey;
        if (formKey !== null) {
            this.EditingVisitID = null;
        }
        this.cdr.markForCheck();
    }

    public OnInterviewBusyChange(busyKey: string | null): void {
        this.InterviewBusyKey = busyKey;
        this.cdr.markForCheck();
    }

    public OnInterviewResultMessage(message: VisitInterviewResultMessage | null): void {
        if (message === null) {
            this.clearMessages();
        } else if (message.Variant === 'error') {
            this.ErrorMessage = message.Message;
            this.NoticeMessage = '';
        } else {
            this.NoticeMessage = message.Message;
            this.ErrorMessage = '';
        }
        this.cdr.markForCheck();
    }

    public async ScheduleVisit(): Promise<void> {
        if (this.ApplicationID == null || this.IsBusy) {
            return;
        }
        const validation = SiteVisitPanelModel.ValidateScheduleForm({
            ReviewTeamID: this.NewTeamID,
            StartsAtLocal: this.NewStartsAtLocal,
            EndsAtLocal: this.NewEndsAtLocal,
            Format: this.NewFormat,
        });
        if (validation != null) {
            this.ErrorMessage = validation;
            this.NoticeMessage = '';
            this.cdr.markForCheck();
            return;
        }

        const teamID = this.NewTeamID;
        this.BusyKey = 'schedule';
        this.clearMessages();
        this.cdr.markForCheck();
        try {
            const res = await new ScheduleSiteVisitOperation().Execute(
                {
                    ApplicationID: this.ApplicationID,
                    ReviewTeamID: this.NewTeamID,
                    StartsAt: new Date(this.NewStartsAtLocal.trim()).toISOString(),
                    EndsAt: new Date(this.NewEndsAtLocal.trim()).toISOString(),
                    Format: this.NewFormat,
                    Location: this.trimmedOrNull(this.NewLocation),
                    Agenda: this.trimmedOrNull(this.NewAgenda),
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not schedule this site visit.',
                    'save',
                );
                return;
            }
            this.NewStartsAtLocal = '';
            this.NewEndsAtLocal = '';
            this.NewLocation = '';
            this.NewAgenda = '';
            this.ActiveFormKey = null;
            this.Changed.emit();
            this.restoreFocusLater(teamID);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async SaveEdit(siteVisitID: string, teamID?: string): Promise<void> {
        if (this.IsBusy) {
            return;
        }
        const validation = SiteVisitPanelModel.ValidateScheduleForm(
            {
                StartsAtLocal: this.EditStartsAtLocal,
                EndsAtLocal: this.EditEndsAtLocal,
                Format: this.EditFormat,
            },
            false,
        );
        if (validation != null) {
            this.ErrorMessage = validation;
            this.NoticeMessage = '';
            this.cdr.markForCheck();
            return;
        }

        this.BusyKey = `update:${siteVisitID}`;
        this.clearMessages();
        this.cdr.markForCheck();
        try {
            const res = await new UpdateSiteVisitOperation().Execute(
                {
                    SiteVisitID: siteVisitID,
                    StartsAt: new Date(this.EditStartsAtLocal.trim()).toISOString(),
                    EndsAt: new Date(this.EditEndsAtLocal.trim()).toISOString(),
                    Format: this.EditFormat,
                    Location: this.trimmedOrNull(this.EditLocation),
                    Agenda: this.trimmedOrNull(this.EditAgenda),
                    Status: this.EditStatus,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not update this site visit.',
                    'save',
                );
                return;
            }
            this.EditingVisitID = null;
            if (this.ActiveFormKey?.startsWith('edit-visit:')) {
                this.ActiveFormKey = null;
            }
            this.Changed.emit();
            this.restoreFocusLater(teamID);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async CompleteVisit(visit: DetailSiteVisitView, event?: Event): Promise<void> {
        if (this.IsBusy) {
            return;
        }
        this.captureOpener(event);
        this.BusyKey = `complete:${visit.SiteVisitID}`;
        this.clearMessages();
        this.cdr.markForCheck();
        try {
            const res = await new CompleteSiteVisitOperation().Execute(
                { SiteVisitID: visit.SiteVisitID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not complete this site visit.',
                    'save',
                );
                return;
            }
            if (UUIDsEqual(this.EditingVisitID, visit.SiteVisitID)) {
                this.EditingVisitID = null;
                this.ActiveFormKey = null;
            }
            this.Changed.emit();
            this.restoreFocusLater(visit.ReviewTeamID);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async CancelVisit(visit: DetailSiteVisitView, event?: Event): Promise<void> {
        if (this.IsBusy) {
            return;
        }
        this.captureOpener(event);
        this.BusyKey = `cancel:${visit.SiteVisitID}`;
        this.clearMessages();
        this.cdr.markForCheck();
        try {
            const res = await new CancelSiteVisitOperation().Execute(
                { SiteVisitID: visit.SiteVisitID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not cancel this site visit.',
                    'save',
                );
                return;
            }
            if (UUIDsEqual(this.EditingVisitID, visit.SiteVisitID)) {
                this.EditingVisitID = null;
                this.ActiveFormKey = null;
            }
            this.Changed.emit();
            this.restoreFocusLater(visit.ReviewTeamID);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    private clearMessages(): void {
        this.ErrorMessage = '';
        this.NoticeMessage = '';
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

    private restoreFocusLater(teamID?: string): void {
        const opener = this._opener;
        this._opener = null;
        this.focusLater(() => {
            if (opener != null && opener.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) {
                return opener;
            }
            if (teamID) {
                const heading = this.host.nativeElement.querySelector<HTMLElement>(
                    `[id="cred-sv-card-title-${teamID}"]`,
                );
                if (heading != null) {
                    return heading;
                }
            }
            return this.host.nativeElement.querySelector<HTMLElement>('.cred-site-visit-panel__title');
        });
    }
}
