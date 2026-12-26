/**
 * Staff Pipeline page — KPI strip, search + Filters popover, 50-row paged ledger driven by
 * `GetPipeline`, row primary actions + More overflow, slide panels for row-scoped forms and
 * application detail (`GetApplicationDetail`), Invite Applicant wizard, and document/answer actions.
 */
import { ChangeDetectorRef, Component, ElementRef, Input, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UUIDsEqual } from '@memberjunction/global';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import { NavigationService } from '@memberjunction/ng-shared';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
    MJDropdownComponent,
    MJEmptyStateComponent,
    MJFilterPopoverComponent,
    MjSlidePanelComponent,
} from '@memberjunction/ng-ui-components';
import {
    AdvanceApplicationOperation,
    ApplicationLifecycleRules,
    AssessmentRules,
    AssignReviewerOperation,
    ClockRules,
    CloseApplicationOperation,
    CloseOralBoardOperation,
    ClosePanelVoteOperation,
    ConditionRules,
    GetApplicationDetailOperation,
    GetConditionsOperation,
    GetDecisionOperation,
    GetDocumentLibraryOperation,
    GetPeopleOperation,
    GetTeamReportOperation,
    GetTeamSpacesOperation,
    NOT_FOUND_REASON,
    PipelineRules,
    RecordAssessmentResultOperation,
    RecordDecisionOperation,
    ReissueInvitationOperation,
    ReleaseTeamReportOperation,
    ReopenResponseOperation,
    RequestInformationOperation,
    RequiredTextRule,
    ResolveObjectionOperation,
    ResponseRules,
    ResumeReviewOperation,
    SendToExecutiveOperation,
    TEAM_ROLES,
    WaiveConditionOperation,
    WithdrawApplicationOperation,
    WithdrawAssignmentOperation,
    type ApplicationClockPauseView,
    type ApplicationDetail,
    type ApplicationObjectionView,
    type ApplicationStatus,
    type ConditionLedgerCounts,
    type ConditionLedgerFilter,
    type DecisionConditionView,
    type DetailContactView,
    type DetailOralBoardStandardView,
    type DetailPanelVoteView,
    type DetailReviewerView,
    type DetailReviewTeamView,
    type DocumentLedger,
    type DocumentLibrary,
    type GetPipelineOutput,
    type InviteApplicantOutput,
    type LibraryDocument,
    type Person,
    type PipelineKpis,
    type PipelineProgramOption,
    type PipelineRenewalRow,
    type PipelineRow,
    type RenewalLikelihoodScore,
    type ResponseStatus,
    type TeamReportForStaff,
    type TeamRole,
    type TeamSpaceSummary,
    type WorkspaceCitation,
    type WorkspaceStandard,
} from '@mj-biz-apps/credentialing-core';
import { EMPTY_TEAM_SPACES_MESSAGE, FormatTeamSpaceActionLabel } from '../../collaboration/application-space-tab.model';
import { NavigateToTeamSpace } from '../../collaboration/team-space-navigation';
import { DocumentViewerComponent, type ViewerCitation, type ViewerTab } from '../../shared/document-viewer.component';
import { EvidenceClient } from '../../shared/evidence-client';
import { FormatLibraryDate, FormatWhatWasRead } from '../../applicant/documents/library-model';
import { RequirementLedgerComponent } from '../../applicant/documents/requirement-ledger.component';
import { VersionHistoryComponent } from '../../applicant/documents/version-history.component';
import { AssessmentReviewComponent } from '../../shared/assessment-review/assessment-review.component';
import { AssessmentStateLabel, ResponseStateLabel } from '../../applicant/standards-runner/runner-model';
import { FormatAssessmentScore } from '../../review/workspace/workspace-model';
import type { StaffOrganization } from '../../application/area-nav';
import { StudioMessages } from '../studio-messages';
import { InviteWizardComponent } from './invite-wizard.component';
import { FormatInvitationOutcome, type FormattedInvitationOutcome } from './invite-wizard-model';
import {
    ApplyDetailResponseUpdate,
    CanAssignRow,
    CanPauseRow,
    CanResumeRow,
    CanWithdrawRow,
    ComputePageBounds,
    FormatClockSummary,
    FormatDays,
    FormatPauseEntry,
    PIPELINE_PAGE_SIZE,
    PipelineData,
    PrimaryActionTargetStatus,
    RenewalLikelihoodBadgeClass,
    RenewalLikelihoodText,
    type PageBounds,
    type PipelineActiveTarget,
    type PipelineSubjectOption,
} from './pipeline-data';
import { ConversationComponent } from '../../shared/conversation/conversation.component';
import { ReleaseQueueComponent } from '../../shared/conversation/release-queue.component';
import { RecordHistoryComponent } from '../../shared/record-history/record-history.component';
import { ChecksPanelComponent } from './checks-panel.component';
import { CredentialsPanelComponent } from './credentials-panel.component';
import { DecisionPanelComponent } from './decision-panel.component';
import { FollowUpDialogComponent, type ResolveFollowUpTarget } from './follow-up-dialog.component';
import { SiteVisitPanelComponent } from './site-visit-panel.component';
import { TeamsPanelComponent } from './teams-panel.component';
import { FocusPanelDirective } from '../../shared/focus-panel.directive';

const ALL_STATUSES: readonly ApplicationStatus[] = [
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
    'Withdrawn',
];

const EMPTY_KPIS: PipelineKpis = {
    Active: 0,
    InCommitteeWindow: 0,
    ClocksPaused: 0,
    MedianCycleDays: null,
    MedianCycleDaysPriorYear: null,
    CredentialsExpiringIn90Days: 0,
    OpenCyclesWithoutApplication: 0,
};

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });
/** Date-only values (`YYYY-MM-DD`, UTC days) print in UTC so no viewer's time zone moves them a day. */
const UTC_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

/** Which ledger the Pipeline shows: live applications, `Renewals`, or `Conditions due`. */
export type PipelineLedger = 'Applications' | 'Renewals' | 'ConditionsDue';

export type RowActionPanelKind = 'pause' | 'withdraw' | 'links' | 'reopen' | 'assign' | 'assessment';

@Component({
    standalone: true,
    selector: 'bizapps-cred-pipeline',
    imports: [
        AssessmentReviewComponent,
        FocusPanelDirective,
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogActionsComponent,
        MJDialogComponent,
        MJDropdownComponent,
        MJEmptyStateComponent,
        MJFilterPopoverComponent,
        MjSlidePanelComponent,
        InviteWizardComponent,
        RequirementLedgerComponent,
        DocumentViewerComponent,
        VersionHistoryComponent,
        ConversationComponent,
        RecordHistoryComponent,
        ReleaseQueueComponent,
        DecisionPanelComponent,
        CredentialsPanelComponent,
        ChecksPanelComponent,
        TeamsPanelComponent,
        SiteVisitPanelComponent,
        FollowUpDialogComponent,
    ],
    templateUrl: './pipeline.page.html',
    styleUrls: ['./pipeline.page.scss'],
})
export class PipelinePage extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly appManager = inject(ApplicationManager, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private _organizations: readonly StaffOrganization[] = [];
    private _requestedApplicationID: string | null = null;
    private _focusDecision = false;
    private _focusAssign = false;
    private _refreshKey: number | null = null;

    public readonly EmptyTeamSpacesMessage = EMPTY_TEAM_SPACES_MESSAGE;
    public TeamSpaces: TeamSpaceSummary[] = [];
    public TeamSpacesLoaded = false;

    @Input()
    public get Organizations(): readonly StaffOrganization[] {
        return this._organizations;
    }
    public set Organizations(value: readonly StaffOrganization[]) {
        this._organizations = value ?? [];
        const stillValid =
            this.SelectedOrganizationID != null &&
            this._organizations.some((o) => UUIDsEqual(o.ID, this.SelectedOrganizationID!));
        if (!stillValid) {
            this.SelectedOrganizationID = this._organizations[0]?.ID ?? null;
            this.PageNumber = 1;
            if (this.SelectedOrganizationID != null) {
                void this.Load();
            }
        }
    }

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        const previous = this._refreshKey;
        this._refreshKey = value;
        if (previous != null && value !== previous && this.SelectedOrganizationID != null) {
            void this.Load(true);
        }
    }

    @Input()
    public get SelectedApplicationID(): string | null {
        return this._requestedApplicationID;
    }
    public set SelectedApplicationID(value: string | null) {
        const normalized = value?.trim() || null;
        if (!UUIDsEqual(normalized, this._requestedApplicationID)) {
            this._requestedApplicationID = normalized;
            if (!normalized) {
                this.RequestedNotFoundMessage = '';
            } else if (this.SelectedOrganizationID != null) {
                void this.OpenDetailByID(normalized, this._focusDecision);
            }
        }
    }

    @Input()
    public get FocusDecision(): boolean {
        return this._focusDecision;
    }
    public set FocusDecision(value: boolean) {
        const normalized = Boolean(value);
        if (normalized && !this._focusDecision && this.DetailPanelOpen && this.Detail != null) {
            this.scrollToDecisionSection();
        }
        this._focusDecision = normalized;
    }

    /** When true, opening the requested application's detail also opens its assign-reviewer panel (`section=assign`). */
    @Input()
    public get FocusAssign(): boolean {
        return this._focusAssign;
    }
    public set FocusAssign(value: boolean) {
        const normalized = Boolean(value);
        if (normalized && !this._focusAssign && this.DetailPanelOpen && this.Detail != null && this.CanAssign(this.Detail.Application.Status)) {
            void this.OpenAssignPanel(this.Detail.Application);
        }
        this._focusAssign = normalized;
    }

    public readonly PageSize = PIPELINE_PAGE_SIZE;
    public readonly AllStatuses = ALL_STATUSES;

    public SelectedOrganizationID: string | null = null;
    public Pipeline: GetPipelineOutput = { Kpis: EMPTY_KPIS, Rows: [], Total: 0, Programs: [], Notices: [], Renewals: [], LikelihoodUnavailable: false };
    /** The ledger shown below the toolbar. */
    public Ledger: PipelineLedger = 'Applications';
    public Conditions: DecisionConditionView[] = [];
    public ConditionsCounts: ConditionLedgerCounts = { Open: 0, Overdue: 0, Submitted: 0, Resolved: 0 };
    public ConditionsFilter: ConditionLedgerFilter = 'Due';
    public ConditionsLoading = false;
    public ConditionsError = '';
    public WaivingCondition: DecisionConditionView | null = null;
    public WaiveConditionReason = '';
    public WaiveConditionError = '';
    public IsWaivingCondition = false;
    public ResolvingFollowUpTarget: ResolveFollowUpTarget | null = null;
    public PageNumber = 1;
    public SearchQuery = '';
    public SearchError = '';
    public SelectedStatuses: ApplicationStatus[] = [];
    public ProgramFilter = 'All';

    public IsLoading = false;
    public ErrorMessage = '';
    public ActionError = '';
    private shownActionAlert: ElementRef<Pick<HTMLElement, 'scrollIntoView'>> | undefined;
    /** The alert stands at the top of the page; the row whose action failed can be far below it. */
    @ViewChild('ActionAlert', { read: ElementRef })
    public set ActionAlert(alert: ElementRef<Pick<HTMLElement, 'scrollIntoView'>> | undefined) {
        if (alert != null && alert !== this.shownActionAlert) {
            alert.nativeElement.scrollIntoView({ block: 'center' });
        }
        this.shownActionAlert = alert;
    }
    public BusyRowApplicationID: string | null = null;
    public OpenOverflowApplicationID: string | null = null;
    public RequestedNotFoundMessage = '';

    // Invite wizard
    public InviteDialogOpen = false;
    public InviteTargets: PipelineActiveTarget[] = [];
    public InviteSubjects: PipelineSubjectOption[] = [];

    // Detail slide panel
    public DetailPanelOpen = false;
    public DetailLoading = false;
    public DetailError = '';
    public Detail: ApplicationDetail | null = null;
    public IsClosingVoteDialogOpen = false;
    public IsClosingVote = false;
    public PanelVoteError = '';
    public DetailLibrary: DocumentLibrary | null = null;
    public DetailDocumentsError = '';
    public DownloadingDocumentID: string | null = null;
    public ObjectionOutcomes = new Map<string, string>();
    public ResolvingObjectionID: string | null = null;
    public ObjectionResolveError = '';
    public DecisionRefreshKey = 0;
    public TeamReports: TeamReportForStaff[] = [];
    public TeamReportsLoading = false;
    public ReleasingReportID: string | null = null;
    public TeamReportError = '';

    // Row-scoped form slide panel (pause, 2-step withdraw, send-a-new-link, reopen answer)
    public RowPanelKind: RowActionPanelKind | null = null;
    public RowPanelTarget: { ApplicationID: string; SubjectName: string; ProgramName: string; VersionLabel: string; Status: ApplicationStatus } | null = null;
    public PauseReason = '';
    public PauseError = '';
    public IsPausing = false;

    public WithdrawStep: 'reason' | 'confirm' = 'reason';
    public WithdrawReason = '';
    public WithdrawError = '';
    public IsWithdrawing = false;

    public LinkContacts: DetailContactView[] = [];
    public LinkLoading = false;
    public LinkError = '';
    public ReissuingContactID: string | null = null;
    public ReissueOutcome: FormattedInvitationOutcome | null = null;
    public ReissueCopied = false;

    public ReopenTarget: WorkspaceStandard | null = null;
    public ReopenReason = '';
    public ReopenError = '';
    public IsReopening = false;

    public AssessmentTarget: WorkspaceStandard | null = null;
    public AssessmentPassed = true;
    public AssessmentScoreInput: string | number | null = '';
    public AssessmentSource = 'Manual staff entry';
    public AssessmentExternalReference = '';
    public AssessmentReason = '';
    public AssessmentError = '';
    public IsRecordingAssessment = false;
    public ClosingOralBoardStandardID: string | null = null;
    public OralBoardError = '';

    public AssignLoading = false;
    public AssignError = '';
    public AssignSuccess = '';
    public IsAssigning = false;
    public WithdrawingAssignmentID: string | null = null;
    public AssignReviewers: Person[] = [];
    public AssignCurrentReviewers: DetailReviewerView[] = [];
    public AssignSections: Array<{ SectionID: string; Number: string; Name: string }> = [];
    public AssignTeams: DetailReviewTeamView[] = [];
    public AssignTargetCount = 0;
    public SelectedReviewerUserID = '';
    public SelectedSectionIDs: string[] = [];
    public SelectedAssignTeamID = '';
    public SelectedAssignRole: TeamRole = 'Member';
    public readonly AssignRoleChoices: readonly TeamRole[] = TEAM_ROLES;
    public AssignDueDate = '';

    // Document viewers
    public ViewerOpen = false;
    public ViewerDocumentID: string | null = null;
    public ViewerFileName = '';
    public ViewerContentType = '';
    public ViewerCitation: ViewerCitation | null = null;
    public ViewerInitialTab: ViewerTab = 'original';
    public VersionsOpen = false;
    public VersionsDocument: LibraryDocument | null = null;

    public get SelectedOrganizationName(): string {
        if (this.SelectedOrganizationID == null) return '';
        return this._organizations.find((o) => UUIDsEqual(o.ID, this.SelectedOrganizationID!))?.Name ?? '';
    }

    public get ProgramChoices(): Array<{ ID: string; Label: string }> {
        return [
            { ID: 'All', Label: 'All programs' },
            ...this.Pipeline.Programs.map((p: PipelineProgramOption) => ({ ID: p.ID, Label: p.Name })),
        ];
    }

    public get ActiveFilterCount(): number {
        return this.SelectedStatuses.length + (this.ProgramFilter !== 'All' ? 1 : 0);
    }

    public get HasActiveFiltersOrSearch(): boolean {
        return this.ActiveFilterCount > 0 || this.SearchQuery.trim().length > 0;
    }

    public get Page(): PageBounds {
        return ComputePageBounds(this.Pipeline.Total, this.PageNumber, this.PageSize);
    }

    public get DetailLedger(): DocumentLedger | null {
        if (!this.DetailLibrary || !this.Detail) return null;
        const appID = this.Detail.Application.ApplicationID;
        return this.DetailLibrary.Ledgers.find((l) => UUIDsEqual(l.ApplicationID, appID)) ?? null;
    }

    public get RowPanelTitle(): string {
        switch (this.RowPanelKind) {
            case 'pause':
                return 'Request information';
            case 'withdraw':
                return this.WithdrawStep === 'confirm' ? 'Confirm withdrawal' : 'Withdraw application';
            case 'links':
                return 'Send a new link';
            case 'reopen':
                return 'Reopen answer';
            case 'assign':
                return 'Assign reviewers';
            case 'assessment':
                return 'Record assessment result';
            default:
                return '';
        }
    }

    public get ReviewerChoices(): Array<{ UserID: string; DisplayLabel: string }> {
        return this.AssignReviewers.map((r) => ({
            UserID: r.UserID,
            DisplayLabel: `${r.Name} (${r.Email}) — ${r.OpenAssignments ?? 0} open`,
        }));
    }

    public OnOrganizationChange(organizationID: string): void {
        if (!organizationID || UUIDsEqual(organizationID, this.SelectedOrganizationID ?? '')) {
            return;
        }
        this.SelectedOrganizationID = organizationID;
        this.PageNumber = 1;
        this.ProgramFilter = 'All';
        this.CloseDetail();
        this.CloseRowPanel();
        void this.Load();
    }

    public async Load(silent = false): Promise<void> {
        if (this.SelectedOrganizationID == null) return;
        const searchCheck = PipelineRules.ValidateSearch(this.SearchQuery);
        if (!searchCheck.Allowed) {
            this.SearchError = 'Reason' in searchCheck ? searchCheck.Reason : 'Invalid search.';
            this.cdr.markForCheck();
            return;
        }
        this.SearchError = '';
        if (!silent) {
            this.IsLoading = true;
            this.ErrorMessage = '';
            this.cdr.markForCheck();
        }
        try {
            const conditionsPromise = new GetConditionsOperation()
                .Execute(
                    { AccreditingOrganizationID: this.SelectedOrganizationID, Filter: this.ConditionsFilter },
                    { provider: this.ProviderToUse },
                )
                .then((conditionsRes) => {
                    if (conditionsRes?.Success && conditionsRes.Output != null) {
                        this.Conditions = conditionsRes.Output.Conditions;
                        this.ConditionsCounts = conditionsRes.Output.Counts;
                        // Marked when the counts land, not only in `finally`: they can land while the page's tab
                        // is hidden (Explorer detaches it). A view that changed unmarked is not refreshed when the
                        // tab is reattached inside a tick, so dev mode's check saw "Conditions due (0)" against
                        // 137 (NG0100). Marked, reattaching it schedules the refresh first.
                        this.cdr.markForCheck();
                    }
                })
                .catch(() => null);
            this.Pipeline = await PipelineData.FromProvider(this.ProviderToUse).LoadPipeline({
                AccreditingOrganizationID: this.SelectedOrganizationID,
                Search: searchCheck.Search,
                Status: this.SelectedStatuses.length > 0 ? this.SelectedStatuses : null,
                ProgramID: this.ProgramFilter !== 'All' ? this.ProgramFilter : null,
                Page: this.PageNumber,
            });
            // Same reason: the conditions and a deep-linked detail are still awaited below.
            this.cdr.markForCheck();
            await conditionsPromise;
            if (!silent && this._requestedApplicationID != null) {
                await this.OpenDetailByID(this._requestedApplicationID, this._focusDecision);
            }
        } catch (e) {
            if (!silent) {
                this.ErrorMessage = StudioMessages.FromError(e, 'load');
            }
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public ApplySearch(): void {
        this.PageNumber = 1;
        void this.Load();
    }

    public ClearSearch(): void {
        this.SearchQuery = '';
        this.SearchError = '';
        this.PageNumber = 1;
        void this.Load();
    }

    public IsStatusSelected(status: ApplicationStatus): boolean {
        return this.SelectedStatuses.includes(status);
    }

    public ToggleStatusFilter(status: ApplicationStatus): void {
        if (this.SelectedStatuses.includes(status)) {
            this.SelectedStatuses = this.SelectedStatuses.filter((s) => s !== status);
        } else {
            this.SelectedStatuses = [...this.SelectedStatuses, status];
        }
        this.PageNumber = 1;
        void this.Load();
    }

    public OnProgramFilterChange(programID: string): void {
        this.ProgramFilter = programID || 'All';
        this.PageNumber = 1;
        void this.Load();
    }

    public ClearFilters(): void {
        this.SelectedStatuses = [];
        this.ProgramFilter = 'All';
        this.PageNumber = 1;
        void this.Load();
    }

    public PreviousPage(): void {
        if (this.Page.Page > 1) {
            this.PageNumber = this.Page.Page - 1;
            void this.Load();
        }
    }

    public NextPage(): void {
        if (this.Page.Page < this.Page.TotalPages) {
            this.PageNumber = this.Page.Page + 1;
            void this.Load();
        }
    }

    public ToggleRowMenu(applicationID: string): void {
        this.OpenOverflowApplicationID =
            UUIDsEqual(this.OpenOverflowApplicationID, applicationID) ? null : applicationID;
    }

    public CloseRowMenu(): void {
        this.OpenOverflowApplicationID = null;
    }

    public async RunPrimaryAction(row: PipelineRow): Promise<void> {
        if (row.PrimaryAction == null || this.BusyRowApplicationID != null) return;
        if (row.PrimaryAction === 'Assign reviewers') {
            await this.OpenAssignPanel(row);
            return;
        }
        if (row.PrimaryAction === 'Draft decision') {
            await this.OpenDetail(row, true);
            return;
        }
        if (row.PrimaryAction === 'Resolve follow-up') {
            this.OpenResolveFollowUp(row);
            return;
        }
        this.CloseRowMenu();
        this.ActionError = '';
        this.BusyRowApplicationID = row.ApplicationID;
        this.cdr.markForCheck();
        try {
            if (row.PrimaryAction === 'Send to executive') {
                const decisionID = await this.resolveDecisionIDForRow(row);
                if (!decisionID) {
                    this.ActionError = 'Open the decision panel to finish drafting before sending to executive.';
                    return;
                }
                const res = await new SendToExecutiveOperation().Execute(
                    { DecisionID: decisionID },
                    { provider: this.ProviderToUse },
                );
                if (!res.Success) {
                    this.ActionError = StudioMessages.ForUser(
                        res.ErrorMessage || 'Could not send decision to executive.',
                        'save',
                    );
                    return;
                }
            } else if (row.PrimaryAction === 'Record decision') {
                const decisionID = await this.resolveDecisionIDForRow(row);
                if (!decisionID) {
                    this.ActionError = 'Open the decision panel to finish drafting before recording it.';
                    return;
                }
                const res = await new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: this.ProviderToUse });
                if (!res.Success) {
                    this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not record the decision.', 'save');
                    return;
                }
            } else if (row.PrimaryAction === 'Close') {
                const res = await new CloseApplicationOperation().Execute(
                    { ApplicationID: row.ApplicationID },
                    { provider: this.ProviderToUse },
                );
                if (!res.Success) {
                    this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not close application.', 'save');
                    return;
                }
            } else {
                const to = PrimaryActionTargetStatus(row);
                if (to == null) return;
                const res = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: row.ApplicationID, To: to, ExpectedStatus: row.Status },
                    { provider: this.ProviderToUse },
                );
                if (!res.Success) {
                    this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not advance application.', 'save');
                    return;
                }
            }
            await this.refreshAfterMutation(row.ApplicationID);
        } catch (e) {
            this.ActionError = StudioMessages.FromError(e, 'save');
        } finally {
            this.BusyRowApplicationID = null;
            this.cdr.markForCheck();
        }
    }

    public async AdvanceToCommittee(row: PipelineRow): Promise<void> {
        if (row.Status !== 'In Review' || this.BusyRowApplicationID != null) return;
        this.CloseRowMenu();
        this.ActionError = '';
        this.BusyRowApplicationID = row.ApplicationID;
        this.cdr.markForCheck();
        try {
            const res = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: row.ApplicationID, To: 'Committee', ExpectedStatus: row.Status },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not advance application.', 'save');
                return;
            }
            await this.refreshAfterMutation(row.ApplicationID);
        } catch (e) {
            this.ActionError = StudioMessages.FromError(e, 'save');
        } finally {
            this.BusyRowApplicationID = null;
            this.cdr.markForCheck();
        }
    }

    public async ResumeRow(row: Pick<PipelineRow, 'ApplicationID'>): Promise<void> {
        if (this.BusyRowApplicationID != null) return;
        this.CloseRowMenu();
        this.ActionError = '';
        this.BusyRowApplicationID = row.ApplicationID;
        this.cdr.markForCheck();
        try {
            const res = await new ResumeReviewOperation().Execute(
                { ApplicationID: row.ApplicationID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not resume review.', 'save');
                return;
            }
            await this.refreshAfterMutation(row.ApplicationID);
        } catch (e) {
            this.ActionError = StudioMessages.FromError(e, 'save');
        } finally {
            this.BusyRowApplicationID = null;
            this.cdr.markForCheck();
        }
    }

    public OpenPausePanel(row: Pick<PipelineRow, 'ApplicationID' | 'SubjectName' | 'ProgramName' | 'VersionLabel' | 'Status'>): void {
        this.CloseRowMenu();
        this.RowPanelKind = 'pause';
        this.RowPanelTarget = { ...row };
        this.PauseReason = '';
        this.PauseError = '';
    }

    public async SubmitPause(): Promise<void> {
        if (!this.RowPanelTarget || this.IsPausing) return;
        const rule = ClockRules.CanPause(this.RowPanelTarget.Status, false, this.PauseReason);
        if (!rule.Allowed) {
            this.PauseError = rule.Reason;
            this.cdr.markForCheck();
            return;
        }
        this.IsPausing = true;
        this.PauseError = '';
        this.cdr.markForCheck();
        const appID = this.RowPanelTarget.ApplicationID;
        try {
            const res = await new RequestInformationOperation().Execute(
                { ApplicationID: appID, Reason: this.PauseReason },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.PauseError = StudioMessages.ForUser(res.ErrorMessage || 'Could not pause for information.', 'save');
                return;
            }
            this.CloseRowPanel();
            await this.refreshAfterMutation(appID);
        } catch (e) {
            this.PauseError = StudioMessages.FromError(e, 'save');
        } finally {
            this.IsPausing = false;
            this.cdr.markForCheck();
        }
    }

    public OpenWithdrawPanel(row: Pick<PipelineRow, 'ApplicationID' | 'SubjectName' | 'ProgramName' | 'VersionLabel' | 'Status'>): void {
        this.CloseRowMenu();
        this.RowPanelKind = 'withdraw';
        this.RowPanelTarget = { ...row };
        this.WithdrawStep = 'reason';
        this.WithdrawReason = '';
        this.WithdrawError = '';
    }

    public AdvanceWithdrawStep(): void {
        if (!this.RowPanelTarget) return;
        const rule = ApplicationLifecycleRules.CanWithdraw(
            this.RowPanelTarget.Status,
            'Staff',
            this.WithdrawReason,
        );
        if (!rule.Allowed) {
            this.WithdrawError = rule.Reason;
            return;
        }
        this.WithdrawError = '';
        this.WithdrawStep = 'confirm';
    }

    public BackWithdrawStep(): void {
        this.WithdrawError = '';
        this.WithdrawStep = 'reason';
    }

    public async ConfirmWithdraw(): Promise<void> {
        if (!this.RowPanelTarget || this.IsWithdrawing) return;
        const rule = ApplicationLifecycleRules.CanWithdraw(
            this.RowPanelTarget.Status,
            'Staff',
            this.WithdrawReason,
        );
        if (!rule.Allowed) {
            this.WithdrawError = rule.Reason;
            this.cdr.markForCheck();
            return;
        }
        this.IsWithdrawing = true;
        this.WithdrawError = '';
        this.cdr.markForCheck();
        const appID = this.RowPanelTarget.ApplicationID;
        try {
            const res = await new WithdrawApplicationOperation().Execute(
                { ApplicationID: appID, Reason: this.WithdrawReason },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.WithdrawError = StudioMessages.ForUser(res.ErrorMessage || 'Could not withdraw this application.', 'save');
                return;
            }
            this.CloseRowPanel();
            await this.refreshAfterMutation(appID);
        } catch (e) {
            this.WithdrawError = StudioMessages.FromError(e, 'save');
        } finally {
            this.IsWithdrawing = false;
            this.cdr.markForCheck();
        }
    }

    public async OpenLinksPanel(row: Pick<PipelineRow, 'ApplicationID' | 'SubjectName' | 'ProgramName' | 'VersionLabel' | 'Status'>): Promise<void> {
        this.CloseRowMenu();
        this.RowPanelKind = 'links';
        this.RowPanelTarget = { ...row };
        this.LinkContacts = [];
        this.LinkError = '';
        this.ReissueOutcome = null;
        this.ReissueCopied = false;
        this.LinkLoading = true;
        this.cdr.markForCheck();
        try {
            if (this.Detail && UUIDsEqual(this.Detail.Application.ApplicationID, row.ApplicationID)) {
                this.LinkContacts = this.Detail.Contacts;
            } else {
                const detail = await PipelineData.FromProvider(this.ProviderToUse).LoadDetail(row.ApplicationID);
                this.LinkContacts = detail.Contacts;
            }
        } catch (e) {
            this.LinkError = StudioMessages.FromError(e, 'load');
        } finally {
            this.LinkLoading = false;
            this.cdr.markForCheck();
        }
    }

    public async Reissue(contact: DetailContactView): Promise<void> {
        if (this.ReissuingContactID != null) return;
        this.ReissuingContactID = contact.SubjectContactID;
        this.LinkError = '';
        this.ReissueOutcome = null;
        this.ReissueCopied = false;
        this.cdr.markForCheck();
        try {
            const result = await new ReissueInvitationOperation().Execute(
                { SubjectContactID: contact.SubjectContactID },
                { provider: this.ProviderToUse },
            );
            if (result.Success && result.Output != null) {
                this.ReissueOutcome = FormatInvitationOutcome(contact.Email, result.Output);
                if (this.Detail != null) {
                    await this.loadDetail(this.Detail.Application.ApplicationID);
                    this.LinkContacts = this.Detail?.Contacts ?? this.LinkContacts;
                }
            } else {
                this.LinkError = StudioMessages.ForUser(result.ErrorMessage || 'Could not create a new invitation link.');
            }
        } catch (e) {
            this.LinkError = StudioMessages.FromError(e, 'save');
        } finally {
            this.ReissuingContactID = null;
            this.cdr.markForCheck();
        }
    }

    public async CopyReissueLink(): Promise<void> {
        const url = this.ReissueOutcome?.InvitationUrl;
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            this.ReissueCopied = true;
            this.cdr.markForCheck();
        } catch {
            // Leave the URL selectable for manual copy.
        }
    }

    public OpenReopenPanel(standard: WorkspaceStandard): void {
        if (!this.Detail) return;
        const app = this.Detail.Application;
        this.RowPanelKind = 'reopen';
        this.RowPanelTarget = {
            ApplicationID: app.ApplicationID,
            SubjectName: app.SubjectName,
            ProgramName: app.ProgramName,
            VersionLabel: app.VersionLabel,
            Status: app.Status,
        };
        this.ReopenTarget = standard;
        this.ReopenReason = '';
        this.ReopenError = '';
    }

    public async ConfirmReopen(): Promise<void> {
        if (!this.Detail || !this.ReopenTarget || this.IsReopening) return;
        const rule = ResponseRules.CanReopen(
            this.Detail.Application.Status,
            {
                Status: this.ReopenTarget.Response.Status,
                AuthorType: this.ReopenTarget.Response.AuthorType,
                ResponseText: this.ReopenTarget.Response.ResponseText,
                SelfAssessment: this.ReopenTarget.Response.SelfAssessment,
            },
            this.ReopenReason,
        );
        if (!rule.Allowed) {
            this.ReopenError = rule.Reason;
            this.cdr.markForCheck();
            return;
        }
        this.IsReopening = true;
        this.ReopenError = '';
        this.cdr.markForCheck();
        try {
            const res = await new ReopenResponseOperation().Execute(
                { ResponseID: this.ReopenTarget.Response.ResponseID, Reason: this.ReopenReason },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ReopenError = StudioMessages.ForUser(res.ErrorMessage || 'Could not reopen this answer.', 'save');
                return;
            }
            this.Detail = ApplyDetailResponseUpdate(this.Detail, res.Output.Response);
            this.CloseRowPanel();
        } catch (e) {
            this.ReopenError = StudioMessages.FromError(e, 'save');
        } finally {
            this.IsReopening = false;
            this.cdr.markForCheck();
        }
    }

    public OpenAssessmentPanel(standard: WorkspaceStandard): void {
        if (!this.Detail) return;
        const app = this.Detail.Application;
        this.RowPanelKind = 'assessment';
        this.RowPanelTarget = {
            ApplicationID: app.ApplicationID,
            SubjectName: app.SubjectName,
            ProgramName: app.ProgramName,
            VersionLabel: app.VersionLabel,
            Status: app.Status,
        };
        this.AssessmentTarget = standard;
        this.AssessmentPassed = true;
        this.AssessmentScoreInput = '';
        this.AssessmentSource = 'Manual staff entry';
        this.AssessmentExternalReference = '';
        this.AssessmentReason = '';
        this.AssessmentError = '';
        this.cdr.markForCheck();
    }

    public async ConfirmAssessmentResult(): Promise<void> {
        if (!this.Detail || !this.AssessmentTarget || this.IsRecordingAssessment) return;
        const appRule = AssessmentRules.CanRecordOnApplication(
            this.Detail.Application.Status,
            this.Detail.Application.IsHistorical,
        );
        if (!appRule.Allowed) {
            this.AssessmentError = appRule.Reason;
            this.cdr.markForCheck();
            return;
        }
        if (RequiredTextRule.IsBlank(this.AssessmentSource)) {
            this.AssessmentError = 'Give the source of this assessment result.';
            this.cdr.markForCheck();
            return;
        }
        if (RequiredTextRule.IsBlank(this.AssessmentReason)) {
            this.AssessmentError = 'Give the reason for recording this assessment result.';
            this.cdr.markForCheck();
            return;
        }
        const trimmedScore = this.AssessmentScoreInput == null ? '' : String(this.AssessmentScoreInput).trim();
        const score = trimmedScore === '' ? null : Number(trimmedScore);
        const scoreRule = AssessmentRules.ValidateScore(score);
        if (!scoreRule.Allowed) {
            this.AssessmentError = scoreRule.Reason;
            this.cdr.markForCheck();
            return;
        }
        const appID = this.Detail.Application.ApplicationID;
        const extRef = this.AssessmentExternalReference.trim() || null;
        this.IsRecordingAssessment = true;
        this.AssessmentError = '';
        this.cdr.markForCheck();
        try {
            const res = await new RecordAssessmentResultOperation().Execute(
                {
                    ApplicationID: appID,
                    StandardID: this.AssessmentTarget.StandardID,
                    Passed: this.AssessmentPassed,
                    Score: score,
                    Source: this.AssessmentSource.trim(),
                    ExternalReference: extRef,
                    Reason: this.AssessmentReason.trim(),
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.AssessmentError = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not record this assessment result.',
                    'save',
                );
                return;
            }
            await this.refreshAfterMutation(appID, false);
            this.CloseRowPanel();
        } catch (e) {
            this.AssessmentError = StudioMessages.FromError(e, 'save');
        } finally {
            this.IsRecordingAssessment = false;
            this.cdr.markForCheck();
        }
    }

    public CloseRowPanel(): void {
        this.RowPanelKind = null;
        this.RowPanelTarget = null;
        this.PauseReason = '';
        this.PauseError = '';
        this.WithdrawReason = '';
        this.WithdrawError = '';
        this.WithdrawStep = 'reason';
        this.LinkContacts = [];
        this.LinkError = '';
        this.ReissueOutcome = null;
        this.ReopenTarget = null;
        this.ReopenReason = '';
        this.ReopenError = '';
        this.AssessmentTarget = null;
        this.AssessmentPassed = true;
        this.AssessmentScoreInput = '';
        this.AssessmentSource = 'Manual staff entry';
        this.AssessmentExternalReference = '';
        this.AssessmentReason = '';
        this.AssessmentError = '';
        this.IsRecordingAssessment = false;
        this.AssignLoading = false;
        this.AssignError = '';
        this.AssignSuccess = '';
        this.IsAssigning = false;
        this.WithdrawingAssignmentID = null;
        this.AssignReviewers = [];
        this.AssignCurrentReviewers = [];
        this.AssignSections = [];
        this.AssignTeams = [];
        this.AssignTargetCount = 0;
        this.SelectedReviewerUserID = '';
        this.SelectedSectionIDs = [];
        this.SelectedAssignTeamID = '';
        this.SelectedAssignRole = 'Member';
        this.AssignDueDate = '';
    }

    public async OpenAssignPanel(
        row: Pick<PipelineRow, 'ApplicationID' | 'SubjectName' | 'ProgramName' | 'VersionLabel' | 'Status'>,
    ): Promise<void> {
        this.CloseRowMenu();
        this.RowPanelKind = 'assign';
        this.RowPanelTarget = { ...row };
        this.AssignLoading = true;
        this.AssignError = '';
        this.AssignSuccess = '';
        this.SelectedReviewerUserID = '';
        this.SelectedSectionIDs = [];
        this.SelectedAssignTeamID = '';
        this.SelectedAssignRole = 'Member';
        this.AssignDueDate = '';
        this.cdr.markForCheck();
        await this.loadAssignPanelData(row.ApplicationID);
    }

    public IsSectionChecked(sectionID: string): boolean {
        return this.SelectedSectionIDs.some((id) => UUIDsEqual(id, sectionID));
    }

    public ToggleAssignSection(sectionID: string): void {
        if (this.IsSectionChecked(sectionID)) {
            this.SelectedSectionIDs = this.SelectedSectionIDs.filter((id) => !UUIDsEqual(id, sectionID));
        } else {
            this.SelectedSectionIDs = [...this.SelectedSectionIDs, sectionID];
        }
    }

    public async SubmitAssign(): Promise<void> {
        if (!this.RowPanelTarget || this.IsAssigning) return;
        if (!this.SelectedReviewerUserID) {
            this.AssignError = 'Choose a reviewer to assign.';
            this.cdr.markForCheck();
            return;
        }
        this.IsAssigning = true;
        this.AssignError = '';
        this.AssignSuccess = '';
        this.cdr.markForCheck();
        const appID = this.RowPanelTarget.ApplicationID;
        try {
            const dueAt = this.AssignDueDate.trim()
                ? new Date(`${this.AssignDueDate.trim()}T23:59:59.000Z`).toISOString()
                : null;
            const res = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: appID,
                    ReviewerUserID: this.SelectedReviewerUserID,
                    SectionIDs: this.SelectedSectionIDs,
                    DueAt: dueAt,
                    ...(this.SelectedAssignTeamID
                        ? { ReviewTeamID: this.SelectedAssignTeamID, Role: this.SelectedAssignRole }
                        : {}),
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.AssignError = StudioMessages.ForUser(res.ErrorMessage || 'Could not assign reviewer.', 'save');
                return;
            }
            this.AssignSuccess = `Assigned as Reviewer ${res.Output.ReviewerNumber}.`;
            this.SelectedReviewerUserID = '';
            await Promise.all([this.loadAssignPanelData(appID), this.refreshAfterMutation(appID)]);
        } catch (e) {
            this.AssignError = StudioMessages.FromError(e, 'save');
        } finally {
            this.IsAssigning = false;
            this.cdr.markForCheck();
        }
    }

    public async WithdrawReviewerAssignment(rev: DetailReviewerView, applicationID: string): Promise<void> {
        if (this.WithdrawingAssignmentID != null) return;
        this.WithdrawingAssignmentID = rev.ReviewAssignmentID;
        this.AssignError = '';
        this.ActionError = '';
        this.cdr.markForCheck();
        try {
            const res = await new WithdrawAssignmentOperation().Execute(
                { ReviewAssignmentID: rev.ReviewAssignmentID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                const msg = StudioMessages.ForUser(res.ErrorMessage || 'Could not withdraw assignment.', 'save');
                if (this.RowPanelKind === 'assign') {
                    this.AssignError = msg;
                } else {
                    this.ActionError = msg;
                }
                return;
            }
            const tasks: Promise<unknown>[] = [this.refreshAfterMutation(applicationID)];
            if (this.RowPanelKind === 'assign') {
                tasks.push(this.loadAssignPanelData(applicationID));
            }
            await Promise.all(tasks);
        } catch (e) {
            const msg = StudioMessages.FromError(e, 'save');
            if (this.RowPanelKind === 'assign') {
                this.AssignError = msg;
            } else {
                this.ActionError = msg;
            }
        } finally {
            this.WithdrawingAssignmentID = null;
            this.cdr.markForCheck();
        }
    }

    private async loadAssignPanelData(applicationID: string): Promise<void> {
        if (this.SelectedOrganizationID == null) {
            this.AssignLoading = false;
            return;
        }
        this.AssignLoading = true;
        this.cdr.markForCheck();
        try {
            const [peopleRes, detail] = await Promise.all([
                new GetPeopleOperation().Execute(
                    { AccreditingOrganizationID: this.SelectedOrganizationID },
                    { provider: this.ProviderToUse },
                ),
                PipelineData.FromProvider(this.ProviderToUse).LoadDetail(applicationID),
            ]);
            if (!peopleRes.Success || peopleRes.Output == null) {
                this.AssignError = StudioMessages.ForUser(peopleRes.ErrorMessage || 'Could not load reviewers.', 'load');
                return;
            }
            this.AssignReviewers = peopleRes.Output.Reviewers;
            this.AssignCurrentReviewers = detail.Reviewers;
            this.AssignTeams = (detail.Teams ?? []).filter((t) => t.Status === 'Active');
            this.AssignTargetCount = detail.Application.ReviewersTarget;
            this.AssignSections = detail.Sections.map((s) => ({
                SectionID: s.SectionID,
                Number: s.Number,
                Name: s.Name,
            }));
            if (this.SelectedSectionIDs.length === 0) {
                this.SelectedSectionIDs = this.AssignSections.map((s) => s.SectionID);
            }
        } catch (e) {
            this.AssignError = StudioMessages.FromError(e, 'load');
        } finally {
            this.AssignLoading = false;
            this.cdr.markForCheck();
        }
    }

    public async OpenInviteWizard(): Promise<void> {
        this.InviteDialogOpen = true;
        if (this.SelectedOrganizationID != null) {
            try {
                const options = await PipelineData.FromProvider(this.ProviderToUse).LoadInviteOptions(
                    this.SelectedOrganizationID,
                );
                this.InviteTargets = options.ActiveTargets;
                this.InviteSubjects = options.Subjects;
                this.cdr.markForCheck();
            } catch (e) {
                this.ActionError = StudioMessages.FromError(e, 'load');
            }
        }
    }

    public CloseInviteWizard(): void {
        this.InviteDialogOpen = false;
    }

    public async OnInvited(_output: InviteApplicantOutput): Promise<void> {
        await this.Load(true);
    }

    public async OpenDetail(row: PipelineRow, focusDecision = false): Promise<void> {
        this.CloseRowMenu();
        await this.OpenDetailByID(row.ApplicationID, focusDecision);
    }

    public async OpenDetailByID(applicationID: string, focusDecision = false): Promise<void> {
        this.DetailPanelOpen = true;
        await this.loadDetail(applicationID);
        if (focusDecision) {
            this.scrollToDecisionSection();
        }
        if (this._focusAssign && this.Detail != null && UUIDsEqual(this.Detail.Application.ApplicationID, applicationID) && this.CanAssign(this.Detail.Application.Status)) {
            await this.OpenAssignPanel(this.Detail.Application);
        }
    }

    public CloseDetail(): void {
        this.DetailPanelOpen = false;
        this.Detail = null;
        this.DetailLibrary = null;
        this.DetailError = '';
        this.DetailDocumentsError = '';
        this.TeamSpaces = [];
        this.TeamSpacesLoaded = false;
    }

    public TeamSpaceButtonLabel(space: TeamSpaceSummary): string {
        return FormatTeamSpaceActionLabel(space, this.TeamSpaces.length);
    }

    public async OpenTeamSpace(space: TeamSpaceSummary): Promise<void> {
        const opened = await NavigateToTeamSpace(this.appManager, this.navigation, space.SpaceID);
        if (!opened) {
            this.ActionError = 'Collaboration could not be opened from this workspace.';
            this.cdr.markForCheck();
        }
    }

    public OpenDocumentViewer(doc: LibraryDocument): void {
        this.ViewerDocumentID = doc.EvidenceDocumentID;
        this.ViewerFileName = doc.FileName;
        this.ViewerContentType = doc.ContentType;
        this.ViewerCitation = null;
        this.ViewerInitialTab = 'original';
        this.ViewerOpen = true;
        this.cdr.markForCheck();
    }

    public OpenCitationViewer(citation: WorkspaceCitation): void {
        this.ViewerDocumentID = citation.EvidenceDocumentID;
        this.ViewerFileName = citation.SourceLabel;
        this.ViewerContentType = '';
        this.ViewerCitation = {
            SourceLabel: citation.SourceLabel,
            PageReference: citation.PageReference,
            Excerpt: citation.Excerpt,
            StartOffset: citation.StartOffset,
            EndOffset: citation.EndOffset,
        };
        this.ViewerInitialTab = 'text';
        this.ViewerOpen = true;
        this.cdr.markForCheck();
    }

    public CloseViewer(): void {
        this.ViewerOpen = false;
        this.ViewerDocumentID = null;
        this.ViewerCitation = null;
        this.cdr.markForCheck();
    }

    public OpenVersions(doc: LibraryDocument): void {
        this.VersionsDocument = doc;
        this.VersionsOpen = true;
        this.cdr.markForCheck();
    }

    public CloseVersions(): void {
        this.VersionsOpen = false;
        this.VersionsDocument = null;
        this.cdr.markForCheck();
    }

    public async DownloadDocument(doc: LibraryDocument): Promise<void> {
        if (this.DownloadingDocumentID != null) return;
        this.DownloadingDocumentID = doc.EvidenceDocumentID;
        this.DetailDocumentsError = '';
        this.cdr.markForCheck();
        try {
            const client = new EvidenceClient(this.ProviderToUse);
            await client.Download(doc.EvidenceDocumentID, doc.FileName);
        } catch (err) {
            this.DetailDocumentsError = StudioMessages.FromError(err, 'load');
        } finally {
            this.DownloadingDocumentID = null;
            this.cdr.markForCheck();
        }
    }

    public CanAssign(status: ApplicationStatus): boolean {
        return CanAssignRow(status);
    }

    public CanPause(status: ApplicationStatus): boolean {
        return CanPauseRow(status);
    }

    public CanResume(status: ApplicationStatus): boolean {
        return CanResumeRow(status);
    }

    public CanWithdraw(status: ApplicationStatus): boolean {
        return CanWithdrawRow(status);
    }

    public CanReopen(appStatus: ApplicationStatus, respStatus: ResponseStatus): boolean {
        return ResponseRules.CanReopen(
            appStatus,
            { Status: respStatus, AuthorType: 'Human', ResponseText: null, SelfAssessment: null },
            'reason',
        ).Allowed;
    }

    public CanRecordAssessment(detail: ApplicationDetail, std: WorkspaceStandard): boolean {
        return (
            std.ResponseType === 'Assessment' &&
            AssessmentRules.CanRecordOnApplication(detail.Application.Status, detail.Application.IsHistorical).Allowed
        );
    }

    /** The finished online assessment staff can open for `std`, or null. */
    public AssessmentReviewReference(detail: ApplicationDetail, std: WorkspaceStandard): string | null {
        return detail.AssessmentReviews.find((r) => UUIDsEqual(r.StandardID, std.StandardID))?.Reference ?? null;
    }

    /** Staff may have decided the assessment while it was open: read the application again. */
    public async OnAssessmentReviewed(detail: ApplicationDetail): Promise<void> {
        await this.refreshAfterMutation(detail.Application.ApplicationID, false);
    }

    public OralBoardForStandard(detail: ApplicationDetail, std: WorkspaceStandard): DetailOralBoardStandardView | null {
        return detail.OralBoardStandards?.find((o) => UUIDsEqual(o.StandardID, std.StandardID)) ?? null;
    }

    public async CloseOralBoard(detail: ApplicationDetail, std: WorkspaceStandard): Promise<void> {
        if (this.ClosingOralBoardStandardID != null) {
            return;
        }
        this.ClosingOralBoardStandardID = std.StandardID;
        this.OralBoardError = '';
        this.cdr.markForCheck();
        try {
            const res = await new CloseOralBoardOperation().Execute(
                { ApplicationID: detail.Application.ApplicationID, StandardID: std.StandardID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.OralBoardError = res.ErrorMessage || 'Could not close the oral board.';
                return;
            }
            await this.refreshAfterMutation(detail.Application.ApplicationID, false);
        } catch (e) {
            this.OralBoardError = StudioMessages.FromError(e, 'save');
        } finally {
            this.ClosingOralBoardStandardID = null;
            this.cdr.markForCheck();
        }
    }

    public AssessmentStatusText(status: 'Pending' | 'Passed' | 'Failed'): string {
        return AssessmentStateLabel(status);
    }

    public AssessmentScoreText(score: number | null | undefined): string | null {
        return FormatAssessmentScore(score);
    }

    public FormatClock(runningDays: number | null, pausedDays: number): string {
        return FormatClockSummary(runningDays, pausedDays);
    }

    public FormatDaysLabel(days: number | null): string {
        return days == null ? 'Not measured' : FormatDays(days);
    }

    public FormatPause(pause: ApplicationClockPauseView): string {
        return FormatPauseEntry(pause);
    }

    public FormatResponseState(status: ResponseStatus): string {
        return ResponseStateLabel(status);
    }

    public FormatDocumentDate(iso: string | null | undefined): string {
        return FormatLibraryDate(iso);
    }

    public WhatWasRead(doc: LibraryDocument): string {
        return FormatWhatWasRead(doc);
    }

    /** Shows the `Renewals`, `Conditions due`, or `Applications` ledger. */
    public ShowLedger(ledger: PipelineLedger): void {
        this.Ledger = ledger;
        if (ledger === 'ConditionsDue') {
            void this.LoadConditions();
        }
        this.cdr.detectChanges();
    }

    public SetConditionsFilter(filter: ConditionLedgerFilter): void {
        this.ConditionsFilter = filter;
        void this.LoadConditions();
    }

    public async LoadConditions(): Promise<void> {
        if (this.SelectedOrganizationID == null) {
            return;
        }
        this.ConditionsLoading = true;
        this.ConditionsError = '';
        this.cdr.markForCheck();
        try {
            const res = await new GetConditionsOperation().Execute(
                { AccreditingOrganizationID: this.SelectedOrganizationID, Filter: this.ConditionsFilter },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ConditionsError = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not load conditions.',
                    'load',
                );
                return;
            }
            this.Conditions = res.Output.Conditions;
            this.ConditionsCounts = res.Output.Counts;
        } catch (err: unknown) {
            this.ConditionsError = StudioMessages.FromError(err, 'load');
        } finally {
            this.ConditionsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public OpenWaiveConditionDialog(condition: DecisionConditionView): void {
        this.WaivingCondition = condition;
        this.WaiveConditionReason = '';
        this.WaiveConditionError = '';
        this.cdr.markForCheck();
    }

    public CloseWaiveConditionDialog(): void {
        if (this.IsWaivingCondition) {
            return;
        }
        this.WaivingCondition = null;
        this.WaiveConditionReason = '';
        this.WaiveConditionError = '';
        this.cdr.markForCheck();
    }

    public IsFollowUpKind(kind: PipelineRow['Kind'] | undefined): boolean {
        return kind === 'Monitoring Report' || kind === 'Interim Report' || kind === 'Substantive Change';
    }

    public OpenResolveFollowUp(
        row: Pick<PipelineRow, 'ApplicationID' | 'SubjectName' | 'ProgramName' | 'VersionLabel'>,
    ): void {
        this.CloseRowMenu();
        this.ResolvingFollowUpTarget = {
            ApplicationID: row.ApplicationID,
            SubjectName: row.SubjectName,
            ProgramName: row.ProgramName,
            VersionLabel: row.VersionLabel,
        };
        this.cdr.markForCheck();
    }

    public CloseResolveFollowUp(): void {
        this.ResolvingFollowUpTarget = null;
        this.cdr.markForCheck();
    }

    public async OnFollowUpResolved(applicationID: string): Promise<void> {
        this.ResolvingFollowUpTarget = null;
        await this.refreshAfterMutation(applicationID);
        if (this.Ledger === 'ConditionsDue') {
            await this.LoadConditions();
        }
        this.cdr.markForCheck();
    }

    public async SubmitWaiveCondition(): Promise<void> {
        const target = this.WaivingCondition;
        if (target == null || this.IsWaivingCondition) {
            return;
        }
        const rule = ConditionRules.CanWaive(target.Status, this.WaiveConditionReason);
        if (!rule.Allowed) {
            this.WaiveConditionError = rule.Reason;
            this.cdr.markForCheck();
            return;
        }
        this.IsWaivingCondition = true;
        this.WaiveConditionError = '';
        this.cdr.markForCheck();
        try {
            const res = await new WaiveConditionOperation().Execute(
                { ConditionID: target.ConditionID, Reason: this.WaiveConditionReason.trim() },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.WaiveConditionError = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not waive this condition.',
                    'save',
                );
                return;
            }
            this.WaivingCondition = null;
            this.WaiveConditionReason = '';
            await this.LoadConditions();
        } catch (err: unknown) {
            this.WaiveConditionError = StudioMessages.FromError(err, 'save');
        } finally {
            this.IsWaivingCondition = false;
            this.cdr.markForCheck();
        }
    }

    /** A `YYYY-MM-DD` UTC date, formatted in UTC. */
    public FormatDateOnly(day: string | null | undefined): string {
        if (!day) return '—';
        const parsed = new Date(`${day.slice(0, 10)}T00:00:00Z`);
        return Number.isNaN(parsed.getTime()) ? day : UTC_DATE_FORMAT.format(parsed);
    }

    public LikelihoodScore(row: PipelineRenewalRow): RenewalLikelihoodScore | null {
        return row.CycleStatus === 'Open' && row.RenewalApplicationID != null ? row.Likelihood : null;
    }

    public LikelihoodText(row: PipelineRenewalRow): string {
        return RenewalLikelihoodText(row, this.Pipeline.LikelihoodUnavailable);
    }

    public LikelihoodBadgeClass(label: string): string {
        return RenewalLikelihoodBadgeClass(label);
    }

    public FormatDate(iso: string | null | undefined): string {
        if (!iso) return '—';
        const parsed = new Date(iso);
        return Number.isNaN(parsed.getTime()) ? iso : SHORT_DATE_FORMAT.format(parsed);
    }

    public PanelVoteText(vote: DetailPanelVoteView): string {
        if (vote.Status !== 'Open') {
            return `Result: ${vote.Status}`;
        }
        if (vote.Turnout == null) {
            return 'The vote is open.';
        }
        const { Cast: cast, Eligible: eligible } = vote.Turnout;
        return `${cast} of ${eligible} ${eligible === 1 ? 'member has' : 'members have'} voted.`;
    }

    public OpenCloseVoteDialog(): void {
        this.PanelVoteError = '';
        this.IsClosingVoteDialogOpen = true;
        this.cdr.markForCheck();
    }

    public CancelCloseVote(): void {
        if (this.IsClosingVote) {
            return;
        }
        this.IsClosingVoteDialogOpen = false;
        this.cdr.markForCheck();
    }

    public async ClosePanelVote(detail: ApplicationDetail, vote: DetailPanelVoteView): Promise<void> {
        if (this.IsClosingVote) {
            return;
        }
        this.IsClosingVote = true;
        this.PanelVoteError = '';
        this.cdr.markForCheck();
        try {
            const applicationID = detail.Application.ApplicationID;
            const res = await new ClosePanelVoteOperation().Execute(
                { ApplicationID: applicationID, PanelVoteID: vote.PanelVoteID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.PanelVoteError = StudioMessages.ForUser(res.ErrorMessage || 'The vote could not be closed.', 'save');
                return;
            }
            this.IsClosingVoteDialogOpen = false;
            await this.refreshAfterMutation(applicationID);
        } catch (err: unknown) {
            this.PanelVoteError = StudioMessages.FromError(err, 'save');
        } finally {
            this.IsClosingVote = false;
            this.cdr.markForCheck();
        }
    }

    public ObjectionOutcomeFor(objectionID: string): string {
        return this.ObjectionOutcomes.get(objectionID) ?? '';
    }

    public SetObjectionOutcome(objectionID: string, value: string): void {
        this.ObjectionOutcomes.set(objectionID, value);
    }

    public async ResolveCommitteeObjection(objection: ApplicationObjectionView, applicationID: string): Promise<void> {
        if (this.ResolvingObjectionID !== null || objection.Status !== 'Open') {
            return;
        }
        const outcome = this.ObjectionOutcomeFor(objection.ObjectionID).trim();
        if (!outcome) {
            this.ObjectionResolveError = 'Enter a resolution outcome before resolving this objection.';
            this.cdr.markForCheck();
            return;
        }
        this.ResolvingObjectionID = objection.ObjectionID;
        this.ObjectionResolveError = '';
        this.cdr.markForCheck();
        try {
            const res = await new ResolveObjectionOperation().Execute(
                { ObjectionID: objection.ObjectionID, Outcome: outcome },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ObjectionResolveError = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not resolve this objection.',
                    'save',
                );
                return;
            }
            this.ObjectionOutcomes.delete(objection.ObjectionID);
            await this.refreshAfterMutation(applicationID);
        } catch (err: unknown) {
            this.ObjectionResolveError = StudioMessages.FromError(err, 'save');
        } finally {
            this.ResolvingObjectionID = null;
            this.cdr.markForCheck();
        }
    }

    private async loadDetail(applicationID: string, silent = false): Promise<void> {
        if (!silent) {
            this.DetailLoading = true;
            this.DetailError = '';
            this.DetailDocumentsError = '';
            this.ObjectionResolveError = '';
            this.IsClosingVoteDialogOpen = false;
            this.ResolvingObjectionID = null;
            this.TeamReportError = '';
            this.ReleasingReportID = null;
            this.Detail = null;
            this.DetailLibrary = null;
            this.TeamSpaces = [];
            this.TeamSpacesLoaded = false;
            this.TeamReports = [];
            this.TeamReportsLoading = true;
            this.cdr.markForCheck();
        }
        try {
            const detail = await PipelineData.FromProvider(this.ProviderToUse).LoadDetail(applicationID);
            this.Detail = detail;
            this.RequestedNotFoundMessage = '';
            const reportResPromise = new GetTeamReportOperation()
                .Execute({ ApplicationID: detail.Application.ApplicationID }, { provider: this.ProviderToUse })
                .catch(() => null);
            if (!silent) {
                const [libRes, spacesRes, reportRes] = await Promise.all([
                    new GetDocumentLibraryOperation()
                        .Execute({ SubjectID: detail.Application.SubjectID }, { provider: this.ProviderToUse })
                        .catch((err) => ({
                            Success: false,
                            ResultCode: 'EXECUTION_ERROR',
                            ErrorMessage: err instanceof Error ? err.message : String(err),
                            Output: undefined,
                        })),
                    new GetTeamSpacesOperation()
                        .Execute({ ApplicationID: detail.Application.ApplicationID }, { provider: this.ProviderToUse })
                        .catch(() => null),
                    reportResPromise,
                ]);
                if (libRes.Success && libRes.Output != null) {
                    this.DetailLibrary = libRes.Output;
                } else {
                    this.DetailDocumentsError = StudioMessages.ForUser(
                        libRes.ErrorMessage || 'Could not load applicant documents.',
                        'load',
                    );
                }
                if (spacesRes?.Success && spacesRes.Output != null) {
                    this.TeamSpaces = spacesRes.Output.Spaces;
                    this.TeamSpacesLoaded = true;
                }
                if (reportRes?.Success && reportRes.Output?.Audience === 'Staff') {
                    this.TeamReports = reportRes.Output.Reports;
                }
            } else {
                const reportRes = await reportResPromise;
                if (reportRes?.Success && reportRes.Output?.Audience === 'Staff') {
                    this.TeamReports = reportRes.Output.Reports;
                }
            }
        } catch (e) {
            if (!silent) {
                const message = StudioMessages.FromError(e, 'load');
                if (message === NOT_FOUND_REASON && this._requestedApplicationID != null) {
                    this.RequestedNotFoundMessage = NOT_FOUND_REASON;
                    this.DetailPanelOpen = false;
                } else {
                    this.DetailError = message;
                }
            }
        } finally {
            this.TeamReportsLoading = false;
            if (!silent) {
                this.DetailLoading = false;
            }
            this.cdr.markForCheck();
        }
    }

    public ShowTeamReportsSection(detail: ApplicationDetail): boolean {
        const status = detail.Application.Status;
        return (
            this.TeamReports.length > 0 ||
            status === 'Team Report' ||
            status === 'Response to Report'
        );
    }

    public async ReleaseTeamReport(report: TeamReportForStaff): Promise<void> {
        if (this.ReleasingReportID != null || this.Detail == null) {
            return;
        }
        this.ReleasingReportID = report.TeamReportID;
        this.TeamReportError = '';
        this.cdr.markForCheck();
        try {
            const res = await new ReleaseTeamReportOperation().Execute(
                { TeamReportID: report.TeamReportID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.TeamReportError = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not release this team report.',
                    'save',
                );
                return;
            }
            await this.refreshAfterMutation(this.Detail.Application.ApplicationID, false);
        } catch (err: unknown) {
            this.TeamReportError = StudioMessages.FromError(err, 'save');
        } finally {
            this.ReleasingReportID = null;
            this.cdr.markForCheck();
        }
    }

    public ShowDecisionPanel(status: ApplicationStatus): boolean {
        return (
            status === 'In Review' ||
            status === 'Info Requested' ||
            status === 'Committee' ||
            status === 'Executive Sign-Off' ||
            status === 'Decided' ||
            status === 'Closed'
        );
    }

    public async OnDecisionChanged(): Promise<void> {
        if (this.Detail != null) {
            await this.refreshAfterMutation(this.Detail.Application.ApplicationID, false);
        } else {
            await this.Load(true);
        }
    }

    public async OnTeamsChanged(): Promise<void> {
        if (this.Detail == null) {
            await this.Load(true);
            return;
        }
        const appID = this.Detail.Application.ApplicationID;
        await Promise.all([
            this.refreshAfterMutation(appID, false),
            new GetTeamSpacesOperation()
                .Execute({ ApplicationID: appID }, { provider: this.ProviderToUse })
                .then((res) => {
                    if (res.Success && res.Output != null) {
                        this.TeamSpaces = res.Output.Spaces;
                        this.TeamSpacesLoaded = true;
                        this.cdr.markForCheck();
                    }
                })
                .catch(() => null),
        ]);
    }

    public async OnChecksChanged(refreshLedger = true): Promise<void> {
        if (this.Detail == null) {
            if (refreshLedger) {
                await this.Load(true);
            }
            return;
        }
        const appID = this.Detail.Application.ApplicationID;
        if (refreshLedger) {
            await this.refreshAfterMutation(appID, false);
        } else {
            await this.loadDetail(appID, true);
        }
    }

    private async resolveDecisionIDForRow(row: PipelineRow): Promise<string | null> {
        if (row.DecisionID != null && row.DecisionID.trim().length > 0) {
            return row.DecisionID;
        }
        const res = await new GetDecisionOperation().Execute(
            { ApplicationID: row.ApplicationID },
            { provider: this.ProviderToUse },
        );
        return res.Success && res.Output?.Decision != null ? res.Output.Decision.DecisionID : null;
    }

    private scrollToDecisionSection(): void {
        if (typeof document === 'undefined') {
            return;
        }
        setTimeout(() => {
            const el = document.getElementById('cred-pipeline-decision-section');
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 0);
    }

    private async refreshAfterMutation(applicationID: string, bumpDecision = true): Promise<void> {
        if (bumpDecision) {
            this.DecisionRefreshKey += 1;
        }
        const tasks: Promise<unknown>[] = [this.Load(true)];
        if (this.DetailPanelOpen && this.Detail && UUIDsEqual(this.Detail.Application.ApplicationID, applicationID)) {
            tasks.push(this.loadDetail(applicationID, !bumpDecision));
        }
        await Promise.all(tasks);
    }
}
