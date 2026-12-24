/**
 * My Applications — the Applicant area's home screen (FRD FR-3.4).
 *
 * Loads the signed-in caller's subjects and applications via `Credentialing.GetMySubjects`,
 * automatically opens the single subject when there is only one, lands on the subject picker when
 * there are two or more without a selection, refuses a foreign `subjectId` on the URL, and emits
 * navigation intents when the applicant chooses a subject or opens an application.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import {
    GetDocumentLibraryOperation,
    GetMyCredentialsOperation,
    GetMySubjectsOperation,
    type ApplicantSiteVisitView,
    type ApplicationStatus,
    type MyApplication,
    type MySubject,
} from '@mj-biz-apps/credentialing-core';
import { SubjectContext } from '../../shared/subject-context.service';
import { ApplicantMessages } from '../shared/applicant-messages';
import {
    APPLICANT_NOT_AVAILABLE_MESSAGE,
    FormatApplicationAction,
    FormatApplicationProgress,
    FormatSiteVisitSummary,
    FormatVisitInterviewsSummary,
    NO_APPLICATIONS_MESSAGE,
    NO_SUBJECT_MESSAGE,
    NeedsYouBySubject,
    PICKER_HEADING,
    ResolveApplicantView,
    VisibleSiteVisits,
    type ApplicantViewResolution,
} from './my-applications-model';
import type { NeedsYouItem } from '../../collaboration/credentialing-space.model';

/** Intent emitted when the applicant clicks `Continue` or `View` on an application. */
export interface OpenApplicationIntent {
    SubjectID: string;
    ApplicationID: string;
}

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
});

@Component({
    standalone: true,
    selector: 'bizapps-cred-my-applications',
    imports: [SharedGenericModule, MJAlertComponent, MJButtonDirective, MJEmptyStateComponent],
    templateUrl: './my-applications.page.html',
    styleUrls: ['./my-applications.page.scss'],
})
export class MyApplicationsPage extends BaseAngularComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly subjectContext = inject(SubjectContext);
    private _queryParams: Record<string, string> = {};
    private loaded = false;
    private _refreshKey: number | null = null;

    public readonly NoSubjectMessage = NO_SUBJECT_MESSAGE;
    public readonly NoApplicationsMessage = NO_APPLICATIONS_MESSAGE;
    public readonly PickerHeading = PICKER_HEADING;
    public readonly NotAvailableMessage = APPLICANT_NOT_AVAILABLE_MESSAGE;

    public Subjects: readonly MySubject[] = [];
    public View: ApplicantViewResolution = { Kind: 'NoSubjects' };
    public IsLoading = false;
    public ErrorMessage = '';
    /** Each application's "needs you" list, by lower-cased application ID; filled once the subject's ledger and credentials load. */
    public NeedsYou = new Map<string, NeedsYouItem[]>();
    private needsYouEpoch = 0;

    @Input()
    public get QueryParams(): Record<string, string> {
        return this._queryParams;
    }
    public set QueryParams(value: Record<string, string> | null | undefined) {
        this._queryParams = value ?? {};
        if (this.loaded) {
            this.resolveView();
        }
    }

    /** Emitted whenever the active subject should be written to or cleared from the URL. */
    /**
     * Bumped by the hosting resource each time Explorer shows its cached tab again. A change reloads
     * the list without a loading state, so counts changed on another screen appear without a reload.
     */
    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        const previous = this._refreshKey;
        this._refreshKey = value;
        if (previous != null && value !== previous && this.loaded) {
            void this.Load(true);
        }
    }

    @Output() public readonly SubjectSelected = new EventEmitter<string | null>();

    /** Emitted when the applicant clicks `Continue` or `View` on an application row. */
    @Output() public readonly OpenApplication = new EventEmitter<OpenApplicationIntent>();

    /** Emitted when the applicant opens an application's space (the application space's ID is the application's). */
    @Output() public readonly OpenSpace = new EventEmitter<OpenApplicationIntent>();

    /** Emitted when the applicant clicks `Team report` / `Respond to report` on an application row. */
    @Output() public readonly OpenTeamReport = new EventEmitter<OpenApplicationIntent>();

    ngOnInit(): void {
        void this.Load();
    }

    /** Loads the applicant's subjects. A `silent` load keeps the list on screen and shows no error over it. */
    public async Load(silent = false): Promise<void> {
        if (!silent) {
            this.IsLoading = true;
            this.ErrorMessage = '';
            this.cdr.markForCheck();
        }
        try {
            const result = await new GetMySubjectsOperation().Execute({}, { provider: this.ProviderToUse });
            if (!result.Success || result.Output == null) {
                if (silent) return;
                this.ErrorMessage = ApplicantMessages.ForUser(result.ErrorMessage || 'Could not load your applications.', 'load');
                return;
            }
            this.Subjects = result.Output.Subjects;
            this.loaded = true;
            this.resolveView();
        } catch (e) {
            if (!silent) this.ErrorMessage = ApplicantMessages.FromError(e, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public SelectSubject(subject: MySubject): void {
        this.subjectContext.Choose(subject.SubjectID);
        this._queryParams = { ...this._queryParams, subjectId: subject.SubjectID };
        this.resolveView(false);
        this.SubjectSelected.emit(subject.SubjectID);
    }

    public SwitchSubject(): void {
        this.subjectContext.Clear();
        const next = { ...this._queryParams };
        delete next['subjectId'];
        this._queryParams = next;
        this.resolveView(false);
        this.SubjectSelected.emit(null);
    }

    public OpenApp(subject: MySubject, app: MyApplication): void {
        this.OpenApplication.emit({ SubjectID: subject.SubjectID, ApplicationID: app.ApplicationID });
    }

    public OpenAppSpace(subject: MySubject, app: MyApplication): void {
        this.OpenSpace.emit({ SubjectID: subject.SubjectID, ApplicationID: app.ApplicationID });
    }

    /** The application's "needs you" list (empty until it loads). */
    public NeedsYouOf(app: MyApplication): NeedsYouItem[] {
        return this.NeedsYou.get(app.ApplicationID.toLowerCase()) ?? [];
    }

    /**
     * Loads the subject's document ledgers and credentials and builds each application's "needs you" list. A read that
     * fails leaves the list to what the application row alone says.
     */
    public async LoadNeedsYou(subject: MySubject): Promise<void> {
        const epoch = ++this.needsYouEpoch;
        this.NeedsYou = NeedsYouBySubject(subject, [], []);
        const [library, credentials] = await Promise.all([
            new GetDocumentLibraryOperation()
                .Execute({ SubjectID: subject.SubjectID }, { provider: this.ProviderToUse })
                .then((r) => (r.Success && r.Output ? r.Output.Ledgers : []))
                .catch(() => []),
            new GetMyCredentialsOperation()
                .Execute({ SubjectID: subject.SubjectID }, { provider: this.ProviderToUse })
                .then((r) => (r.Success && r.Output ? r.Output.Credentials : []))
                .catch(() => []),
        ]);
        if (epoch !== this.needsYouEpoch) {
            return;
        }
        this.NeedsYou = NeedsYouBySubject(subject, library, credentials);
        this.cdr.markForCheck();
    }

    public OpenReport(subject: MySubject, app: MyApplication): void {
        this.OpenTeamReport.emit({ SubjectID: subject.SubjectID, ApplicationID: app.ApplicationID });
    }

    public ShowTeamReportAction(app: MyApplication): boolean {
        return app.HasReleasedTeamReport === true || app.Status === 'Response to Report';
    }

    public ActionLabel(status: ApplicationStatus): 'Continue' | 'View' {
        return FormatApplicationAction(status);
    }

    public ProgressText(app: MyApplication): string {
        return FormatApplicationProgress(app);
    }

    public SiteVisitsOf(app: MyApplication): ApplicantSiteVisitView[] {
        return VisibleSiteVisits(app.SiteVisits);
    }

    public SiteVisitText(visit: ApplicantSiteVisitView): string {
        return FormatSiteVisitSummary(visit);
    }

    public VisitInterviewsText(app: MyApplication): string | null {
        return FormatVisitInterviewsSummary(app.VisitInterviews);
    }

    public FormatSubmitted(submittedAt: string | null): string | null {
        if (!submittedAt) return null;
        const parsed = new Date(submittedAt);
        return Number.isNaN(parsed.getTime()) ? submittedAt : SHORT_DATE_FORMAT.format(parsed);
    }

    public StatusIcon(status: ApplicationStatus): string {
        switch (status) {
            case 'Draft':
                return 'fa-solid fa-pen-to-square';
            case 'Submitted':
            case 'Screening':
            case 'In Review':
            case 'Site Visit':
            case 'Team Report':
                return 'fa-solid fa-hourglass-half';
            case 'Info Requested':
            case 'Response to Report':
                return 'fa-solid fa-circle-question';
            case 'Committee':
            case 'Executive Sign-Off':
                return 'fa-solid fa-scale-balanced';
            case 'Decided':
            case 'Closed':
                return 'fa-solid fa-circle-check';
            case 'Withdrawn':
                return 'fa-solid fa-ban';
        }
    }

    private resolveView(emitSync: boolean = true): void {
        const resolution = ResolveApplicantView(this._queryParams, this.Subjects, this.subjectContext.SubjectID());
        this.View = resolution;
        if (resolution.Kind === 'Applications') {
            this.subjectContext.Choose(resolution.Subject.SubjectID);
            void this.LoadNeedsYou(resolution.Subject);
            if (emitSync && resolution.NeedsUrlSync) {
                this.SubjectSelected.emit(resolution.Subject.SubjectID);
            }
        } else if (resolution.Kind === 'NotAvailable') {
            this.subjectContext.Clear();
        }
        this.cdr.markForCheck();
    }
}
