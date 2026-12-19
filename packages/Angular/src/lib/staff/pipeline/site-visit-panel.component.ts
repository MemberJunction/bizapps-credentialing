/**
 * Site visits panel inside the Pipeline detail view (Phase 3 Task 21).
 *
 * Lists scheduled, completed, and cancelled site visits for the application, lets staff schedule
 * new visits for an active `Site Visit` review team, reschedule/confirm existing visits, mark them
 * `Completed` (unlocking leaving the `Site Visit` stage), or cancel them.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { SiteVisitPanelModel } from './site-visit-panel.model';
import { UUIDsEqual } from '@memberjunction/global';

@Component({
    standalone: true,
    selector: 'bizapps-cred-site-visit-panel',
    imports: [FormsModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './site-visit-panel.component.html',
    styleUrls: ['./site-visit-panel.component.scss'],
})
export class SiteVisitPanelComponent extends BaseAngularComponent implements OnChanges {
    private readonly cdr = inject(ChangeDetectorRef);

    @Input() public ApplicationID: string | null = null;
    @Input() public ApplicationStatus: ApplicationStatus | null = null;
    @Input() public SiteVisitEnabled = false;
    @Input() public Teams: readonly DetailReviewTeamView[] = [];
    @Input() public SiteVisits: readonly DetailSiteVisitView[] = [];

    @Output() public readonly Changed = new EventEmitter<void>();

    public readonly Formats: readonly SiteVisitFormat[] = SITE_VISIT_FORMATS;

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
    public ErrorMessage = '';

    ngOnChanges(): void {
        const eligible = this.EligibleTeams;
        if (eligible.length > 0 && !eligible.some((t) => UUIDsEqual(t.ReviewTeamID, this.NewTeamID))) {
            this.NewTeamID = eligible[0].ReviewTeamID;
        } else if (eligible.length === 0) {
            this.NewTeamID = '';
        }
    }

    public get EligibleTeams(): DetailReviewTeamView[] {
        return SiteVisitPanelModel.EligibleTeams(this.Teams);
    }

    public get SortedVisits(): DetailSiteVisitView[] {
        return SiteVisitPanelModel.SortVisits(this.SiteVisits);
    }

    public get CanManage(): boolean {
        return SiteVisitPanelModel.CanManage(this.ApplicationStatus, this.SiteVisitEnabled);
    }

    public CanEditVisit(visit: DetailSiteVisitView): boolean {
        return this.CanManage && SiteVisitPanelModel.CanEditVisit(visit);
    }

    public FormatWindow(visit: DetailSiteVisitView): string {
        return SiteVisitPanelModel.FormatWindow(visit.StartsAt, visit.EndsAt);
    }

    public BeginEdit(visit: DetailSiteVisitView): void {
        this.ErrorMessage = '';
        this.EditingVisitID = visit.SiteVisitID;
        this.EditStartsAtLocal = SiteVisitPanelModel.ToLocalInput(visit.StartsAt);
        this.EditEndsAtLocal = SiteVisitPanelModel.ToLocalInput(visit.EndsAt);
        this.EditFormat = visit.Format;
        this.EditLocation = visit.Location ?? '';
        this.EditAgenda = visit.Agenda ?? '';
        this.EditStatus = visit.Status === 'Confirmed' ? 'Confirmed' : 'Planned';
    }

    public CancelEdit(): void {
        this.EditingVisitID = null;
        this.ErrorMessage = '';
    }

    public async ScheduleVisit(): Promise<void> {
        if (this.ApplicationID == null || this.BusyKey != null) {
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
            this.cdr.markForCheck();
            return;
        }

        this.BusyKey = 'schedule';
        this.ErrorMessage = '';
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
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async SaveEdit(siteVisitID: string): Promise<void> {
        if (this.BusyKey != null) {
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
            this.cdr.markForCheck();
            return;
        }

        this.BusyKey = `update:${siteVisitID}`;
        this.ErrorMessage = '';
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
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async CompleteVisit(visit: DetailSiteVisitView): Promise<void> {
        if (this.BusyKey != null) {
            return;
        }
        this.BusyKey = `complete:${visit.SiteVisitID}`;
        this.ErrorMessage = '';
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
            }
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async CancelVisit(visit: DetailSiteVisitView): Promise<void> {
        if (this.BusyKey != null) {
            return;
        }
        this.BusyKey = `cancel:${visit.SiteVisitID}`;
        this.ErrorMessage = '';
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
            }
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    private trimmedOrNull(value: string): string | null {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
    }
}
