/**
 * Review Section Workspace page (FR-9.3–FR-9.8).
 *
 * Displays one section at a time for an application (in-scope sections for assigned reviewers; all
 * sections for Staff/Committee/Signatory), steps through standards one at a time with Previous/Next,
 * shows confirmed answers with citation chips opening the shared DocumentViewerComponent with
 * `[ApplicationID]`, renders AI findings with What / Why / How + reactions (`Agree`, `Disagree` with
 * one-line rationale, `Agree, with changes`) and calibration confirmation, supports human commentary
 * with one-level replies and `Resolve`, and loads anonymized comparable answers on demand.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
    MJEmptyStateComponent,
} from '@memberjunction/ng-ui-components';
import {
    AttestNoConflictOperation,
    CloseOralBoardOperation,
    GetComparableAnswersOperation,
    GetMyAssignmentsOperation,
    GetReviewWorkspaceOperation,
    GetTeamSpacesOperation,
    NOT_FOUND_REASON,
    PostObservationOperation,
    ReactToObservationOperation,
    RequestReviewRunOperation,
    ResolveObservationOperation,
    SubmitOralBoardScoreOperation,
    type GetComparableAnswersOutput,
    type ObservationTally,
    type ObservationView,
    type OralBoardScoreAnswer,
    type Reaction,
    type ReviewAudience,
    type ReviewWorkspace,
    type ReviewWorkspaceRubricCriterion,
    type TeamSpaceSummary,
    type WorkspaceCitation,
    type WorkspaceReviewStandard,
} from '@mj-biz-apps/credentialing-core';
import { EMPTY_TEAM_SPACES_MESSAGE, FormatTeamSpaceActionLabel } from '../../collaboration/application-space-tab.model';
import { NavigateToTeamSpace } from '../../collaboration/team-space-navigation';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { DocumentViewerComponent, type ViewerCitation } from '../../shared/document-viewer.component';
import { ConversationComponent } from '../../shared/conversation/conversation.component';
import { ProvenancePanelComponent } from '../../shared/provenance/provenance-panel.component';
import { TeamReportComponent } from '../team-report/team-report.component';
import { StaffInterviewsComponent } from './staff-interviews.component';
import type { StaffInterviewNotePosted } from './staff-interviews.model';
import {
    AssessmentStatusLabel,
    BuildObservationViewerCitation,
    BuildResponseViewerCitation,
    CONFLICT_ATTESTATION_PROMPT,
    CanReplyToObservation,
    FormatAssessmentScore,
    FormatComparableDate,
    FormatConfidenceLabel,
    FormatReactionLabel,
    FormatReactionTally,
    FormatResolvedSummary,
    FormatTimestamp,
    NO_REVIEW_STANDING_MESSAGE,
    PartitionObservations,
    type PartitionedObservations,
    REACTION_CALIBRATION_CONFIRMATION,
    ResolveStandardIndex,
} from './workspace-model';
import { UUIDsEqual } from '@memberjunction/global';

/** Deep-link navigation state emitted when the reviewer changes section or standard. */
export interface ReviewWorkspaceSelection {
    ApplicationID: string;
    SectionID: string;
    StandardID: string | null;
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-review-workspace',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogComponent,
        MJDialogActionsComponent,
        MJEmptyStateComponent,
        DocumentViewerComponent,
        ProvenancePanelComponent,
        ConversationComponent,
        TeamReportComponent,
        StaffInterviewsComponent,
    ],
    templateUrl: './review-workspace.page.html',
    styleUrls: ['./review-workspace.page.scss'],
})
export class ReviewWorkspacePage extends BaseAngularComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly appManager = inject(ApplicationManager, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private loaded = false;
    private _applicationID: string | null = null;
    private _sectionID: string | null = null;
    private _standardID: string | null = null;
    private _refreshKey: number | null = null;
    private loadEpoch = 0;
    private teamSpacesApplicationID: string | null = null;
    private staffInterviewsApplicationID: string | null = null;
    private staffInterviewsAudience: ReviewAudience | null = null;
    private staffInterviewsNeedsAttestation = false;

    @ViewChild(StaffInterviewsComponent) private staffInterviewsComponent?: StaffInterviewsComponent;

    public readonly NoStandingMessage = NO_REVIEW_STANDING_MESSAGE;
    public readonly CalibrationConfirmation = REACTION_CALIBRATION_CONFIRMATION;
    public readonly ConflictPrompt = CONFLICT_ATTESTATION_PROMPT;
    public readonly EmptyTeamSpacesMessage = EMPTY_TEAM_SPACES_MESSAGE;

    public Workspace: ReviewWorkspace | null = null;
    public CurrentSectionID: string | null = null;
    public CurrentStandardIndex = -1;
    public TeamSpaces: TeamSpaceSummary[] = [];
    public TeamSpacesLoaded = false;
    public StaffInterviewsCount = 0;
    public StaffInterviewsCanNote = false;

    public IsLoading = false;
    public HasNoStanding = false;
    public ErrorMessage = '';
    public ActionError = '';
    /** Whether the application's own conversation is shown under the header. */
    public ShowApplicationConversation = false;
    /** Whether the team report editor/viewer is shown under the header. */
    public ShowTeamReport = false;
    /** Set while `Re-run AI review` is being asked for. */
    public IsRequestingRun = false;
    /** What the last `Re-run AI review` answered. */
    public RunRequestNotice = '';

    // Attestation gate when opened directly on an unattested assignment.
    public NeedsAttestation = false;
    public IsAttesting = false;
    public AttestError = '';

    // Guidance collapsible per standard.
    public ShowGuidance = false;

    // Document viewer modal state (uses /credentialing/applications/:applicationId/documents/:documentId/*).
    public ViewerOpen = false;
    public ViewerDocumentID: string | null = null;
    public ViewerFileNameHint = '';
    public ViewerCitationData: ViewerCitation | null = null;

    // Observation interaction state.
    public DisagreeingObservationID: string | null = null;
    public DisagreeRationale = '';
    public ReactingObservationID: string | null = null;
    public ReactedConfirmationIDs = new Set<string>();
    public ResolvingObservationID: string | null = null;
    public ExpandedResolvedIDs = new Set<string>();

    // Commentary composers.
    public NewCommentBody = '';
    public IsPostingComment = false;
    public ReplyingToObservationID: string | null = null;
    public ReplyBody = '';
    public IsPostingReply = false;

    // Oral board scoring state per standard/criterion.
    private readonly oralBoardDrafts = new Map<
        string,
        { ScaleLevelID: string | null; RawValue: string; Rationale: string }
    >();
    public IsSubmittingOralBoard = false;
    public IsClosingOralBoard = false;
    public OralBoardError = '';
    public OralBoardNotice = '';

    // Comparable answers drawer per standard.
    public ComparableExpanded = false;
    public ComparableLoading = false;
    public ComparableError = '';
    public ComparableByStandard = new Map<string, GetComparableAnswersOutput>();

    @Input()
    public get ApplicationID(): string | null {
        return this._applicationID;
    }
    public set ApplicationID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._applicationID)) {
            this._applicationID = next;
            this._sectionID = null;
            this._standardID = null;
            this.ComparableByStandard.clear();
            this.teamSpacesApplicationID = null;
            this.TeamSpaces = [];
            this.TeamSpacesLoaded = false;
            this.clearStaffInterviewsState();
            if (this.loaded) {
                void this.Load();
            }
        }
    }

    @Input()
    public get SectionID(): string | null {
        return this._sectionID;
    }
    public set SectionID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._sectionID)) {
            this._sectionID = next;
            if (this.loaded && next && !UUIDsEqual(next, this.CurrentSectionID)) {
                void this.Load(next);
            }
        }
    }

    @Input()
    public get StandardID(): string | null {
        return this._standardID;
    }
    public set StandardID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._standardID)) {
            this._standardID = next;
            if (this.loaded && this.Workspace) {
                const idx = ResolveStandardIndex(this.Workspace.Standards, next);
                if (idx >= 0 && idx !== this.CurrentStandardIndex) {
                    this.selectStandardByIndex(idx, false);
                }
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
        if (previous != null && value !== previous && this.loaded && this._applicationID) {
            this.teamSpacesApplicationID = null;
            void this.Load(this.CurrentSectionID);
            void this.staffInterviewsComponent?.ReloadInterviews();
        }
    }

    @Output() public readonly SelectionChanged = new EventEmitter<ReviewWorkspaceSelection>();
    @Output() public readonly BackToAssignments = new EventEmitter<void>();

    public get CurrentStandard(): WorkspaceReviewStandard | null {
        if (!this.Workspace || this.CurrentStandardIndex < 0) {
            return null;
        }
        return this.Workspace.Standards[this.CurrentStandardIndex] ?? null;
    }

    public get Partitioned(): PartitionedObservations {
        const std = this.CurrentStandard;
        return std ? PartitionObservations(std.Observations) : { AiObservations: [], HumanObservations: [], ResolvedObservations: [] };
    }

    public get HasPreviousStandard(): boolean {
        return this.CurrentStandardIndex > 0;
    }

    public get HasNextStandard(): boolean {
        return this.Workspace != null && this.CurrentStandardIndex >= 0 && this.CurrentStandardIndex < this.Workspace.Standards.length - 1;
    }

    public get ShowStaffInterviews(): boolean {
        return (
            this._applicationID != null &&
            UUIDsEqual(this.staffInterviewsApplicationID, this._applicationID) &&
            (this.staffInterviewsAudience === 'Staff' || this.staffInterviewsAudience === 'Reviewer') &&
            !this.staffInterviewsNeedsAttestation &&
            !this.HasNoStanding &&
            !this.ErrorMessage
        );
    }

    ngOnInit(): void {
        void this.Load(this._sectionID);
    }

    public async Load(sectionID: string | null = this._sectionID): Promise<void> {
        const epoch = ++this.loadEpoch;
        this.loaded = true;
        this.ActionError = '';
        this.ErrorMessage = '';
        this.HasNoStanding = false;
        this.NeedsAttestation = false;

        if (!this._applicationID) {
            this.Workspace = null;
            this.HasNoStanding = true;
            this.IsLoading = false;
            this.clearStaffInterviewsState();
            this.cdr.markForCheck();
            return;
        }

        this.IsLoading = true;
        this.cdr.markForCheck();

        try {
            let result = await new GetReviewWorkspaceOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    SectionID: sectionID,
                },
                { provider: this.ProviderToUse },
            );
            if (epoch !== this.loadEpoch) return;
            // A section outside the caller's scope is refused like a missing record. It arrives when the
            // shell merges a new application into a Workspace tab that still holds another application's
            // section (MJ's NavigationService keeps query parameters it is not told to remove), so ask
            // once more without a section: the server opens the first section in scope, or refuses the
            // same way when the caller has no standing at all.
            if (!result.Success && result.ErrorMessage === NOT_FOUND_REASON && sectionID != null) {
                result = await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID: this._applicationID, SectionID: null },
                    { provider: this.ProviderToUse },
                );
                if (epoch !== this.loadEpoch) return;
            }

            if (!result.Success || !result.Output) {
                this.Workspace = null;
                this.clearStaffInterviewsState();
                if (result.ErrorMessage === NOT_FOUND_REASON) {
                    this.HasNoStanding = true;
                } else {
                    this.ErrorMessage = ApplicantMessages.ForUser(result.ErrorMessage || 'Could not load the review workspace.', 'load');
                }
                return;
            }

            const ws = result.Output;
            this.Workspace = ws;
            this.oralBoardDrafts.clear();
            this.NeedsAttestation = ws.Header.Audience === 'Reviewer' && ws.Header.ConflictAttestedAt == null;
            this.staffInterviewsApplicationID = this._applicationID;
            this.staffInterviewsAudience = ws.Header.Audience;
            this.staffInterviewsNeedsAttestation = this.NeedsAttestation;
            this.StaffInterviewsCanNote = ws.Header.CanPost;

            if (
                (ws.Header.Audience === 'Staff' || ws.Header.Audience === 'Reviewer') &&
                !UUIDsEqual(this.teamSpacesApplicationID, this._applicationID)
            ) {
                void this.loadTeamSpaces(this._applicationID, epoch);
            }

            const activeSection = (sectionID ? ws.Sections.find((s) => UUIDsEqual(s.SectionID, sectionID) && s.InScope) : null)
                ?? ws.Sections.find((s) => s.InScope)
                ?? ws.Sections[0]
                ?? null;
            this.CurrentSectionID = activeSection?.SectionID ?? null;
            this._sectionID = this.CurrentSectionID;

            const idx = ResolveStandardIndex(ws.Standards, this._standardID);
            this.selectStandardByIndex(idx, true);
        } catch (err) {
            if (epoch !== this.loadEpoch) return;
            this.Workspace = null;
            this.clearStaffInterviewsState();
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            if (epoch === this.loadEpoch) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    /**
     * `Re-run AI review` (plan Task 8): asks for an AI review of the current section, then reloads so
     * the header says the review has not finished. Review goes on meanwhile; nothing waits on the run.
     */
    public async RequestAIReview(): Promise<void> {
        if (!this._applicationID || !this.CurrentSectionID || this.IsRequestingRun) {
            return;
        }
        this.IsRequestingRun = true;
        this.ActionError = '';
        this.RunRequestNotice = '';
        this.cdr.markForCheck();
        try {
            const res = await new RequestReviewRunOperation().Execute(
                { ApplicationID: this._applicationID, SectionID: this.CurrentSectionID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || !res.Output) {
                this.ActionError = ApplicantMessages.ForUser(res.ErrorMessage || 'The AI review could not be requested.', 'save');
                return;
            }
            this.RunRequestNotice = res.Output.AlreadyQueued
                ? 'An AI review of this section is already waiting to run.'
                : 'The AI review of this section will run shortly. You can keep reviewing meanwhile.';
            await this.Load(this.CurrentSectionID);
        } catch (err: unknown) {
            this.ActionError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsRequestingRun = false;
            this.cdr.markForCheck();
        }
    }

    public SelectSection(sectionID: string): void {
        if (!this._applicationID || UUIDsEqual(sectionID, this.CurrentSectionID)) {
            return;
        }
        const target = this.Workspace?.Sections.find((s) => UUIDsEqual(s.SectionID, sectionID));
        if (!target || !target.InScope) {
            return;
        }
        this._standardID = null;
        void this.Load(sectionID);
    }

    public PreviousStandard(): void {
        if (this.HasPreviousStandard) {
            this.selectStandardByIndex(this.CurrentStandardIndex - 1, true);
        }
    }

    public NextStandard(): void {
        if (this.HasNextStandard) {
            this.selectStandardByIndex(this.CurrentStandardIndex + 1, true);
        }
    }

    public async ConfirmNoConflict(): Promise<void> {
        if (!this._applicationID || this.IsAttesting) return;
        this.IsAttesting = true;
        this.AttestError = '';
        this.cdr.markForCheck();
        try {
            const listRes = await new GetMyAssignmentsOperation().Execute(
                {},
                { provider: this.ProviderToUse },
            );
            const assignment = listRes.Success && listRes.Output
                ? listRes.Output.Assignments.find((a) => UUIDsEqual(a.ApplicationID, this._applicationID))
                : null;
            if (!assignment) {
                this.HasNoStanding = true;
                this.NeedsAttestation = false;
                return;
            }
            const attestRes = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: assignment.ReviewAssignmentID },
                { provider: this.ProviderToUse },
            );
            if (!attestRes.Success) {
                this.AttestError = ApplicantMessages.ForUser(attestRes.ErrorMessage || 'Could not record attestation.', 'save');
                return;
            }
            await this.Load(this.CurrentSectionID);
        } catch (err) {
            this.AttestError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsAttesting = false;
            this.cdr.markForCheck();
        }
    }

    public OpenResponseCitation(citation: WorkspaceCitation): void {
        this.ViewerDocumentID = citation.EvidenceDocumentID;
        this.ViewerFileNameHint = citation.SourceLabel;
        this.ViewerCitationData = BuildResponseViewerCitation(citation);
        this.ViewerOpen = true;
        this.cdr.markForCheck();
    }

    public OpenObservationCitation(obs: ObservationView): void {
        const citation = BuildObservationViewerCitation(obs);
        if (!citation || !obs.EvidenceDocumentID) {
            return;
        }
        this.ViewerDocumentID = obs.EvidenceDocumentID;
        this.ViewerFileNameHint = obs.AuthorLabel;
        this.ViewerCitationData = citation;
        this.ViewerOpen = true;
        this.cdr.markForCheck();
    }

    public CloseViewer(): void {
        this.ViewerOpen = false;
        this.ViewerCitationData = null;
        this.cdr.markForCheck();
    }

    public OnReactionClick(obs: ObservationView, reaction: Reaction): void {
        if (!obs.CanReact || this.ReactingObservationID != null) {
            return;
        }
        this.ActionError = '';
        if (reaction === 'Disagree') {
            if (UUIDsEqual(this.DisagreeingObservationID, obs.ObservationID)) {
                this.CancelDisagree();
            } else {
                this.DisagreeingObservationID = obs.ObservationID;
                this.DisagreeRationale = '';
                this.cdr.markForCheck();
            }
            return;
        }
        this.CancelDisagree();
        void this.submitReaction(obs.ObservationID, reaction, undefined);
    }

    public CancelDisagree(): void {
        this.DisagreeingObservationID = null;
        this.DisagreeRationale = '';
        this.cdr.markForCheck();
    }

    public SubmitDisagree(obs: ObservationView): void {
        if (this.ReactingObservationID != null) return;
        const rationale = this.DisagreeRationale.trim();
        if (!rationale) {
            this.ActionError = 'Say in one line why you disagree.';
            this.cdr.markForCheck();
            return;
        }
        void this.submitReaction(obs.ObservationID, 'Disagree', rationale);
    }

    public async ResolveObservation(obs: ObservationView): Promise<void> {
        if (this.ResolvingObservationID != null) return;
        this.ActionError = '';
        this.ResolvingObservationID = obs.ObservationID;
        this.cdr.markForCheck();
        try {
            const res = await new ResolveObservationOperation().Execute(
                { ObservationID: obs.ObservationID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ActionError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not resolve this observation.', 'save');
                return;
            }
            const std = this.CurrentStandard;
            if (std) {
                std.Observations = std.Observations.map((row) =>
                    UUIDsEqual(row.ObservationID, obs.ObservationID) ? { ...row, Status: 'Resolved' } : row,
                );
                const hasOpenDiscrepancy = std.Observations.some(
                    (row) => row.Type === 'Discrepancy' && row.Status === 'Open',
                );
                if (std.Response.Status === 'Flagged' && !hasOpenDiscrepancy) {
                    std.Response = { ...std.Response, Status: 'Confirmed' };
                }
            }
        } catch (err) {
            this.ActionError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.ResolvingObservationID = null;
            this.cdr.markForCheck();
        }
    }

    public ToggleResolved(obsID: string): void {
        if (this.ExpandedResolvedIDs.has(obsID)) {
            this.ExpandedResolvedIDs.delete(obsID);
        } else {
            this.ExpandedResolvedIDs.add(obsID);
        }
        this.cdr.markForCheck();
    }

    public OpenReplyComposer(obs: ObservationView): void {
        if (UUIDsEqual(this.ReplyingToObservationID, obs.ObservationID)) {
            this.CancelReply();
            return;
        }
        this.ReplyingToObservationID = obs.ObservationID;
        this.ReplyBody = '';
        this.ActionError = '';
        this.cdr.markForCheck();
    }

    public CancelReply(): void {
        this.ReplyingToObservationID = null;
        this.ReplyBody = '';
        this.cdr.markForCheck();
    }

    public async SubmitReply(parent: ObservationView): Promise<void> {
        if (!this._applicationID || this.IsPostingReply) return;
        const body = this.ReplyBody.trim();
        if (!body) {
            this.ActionError = 'Write a note before posting.';
            this.cdr.markForCheck();
            return;
        }
        this.ActionError = '';
        this.IsPostingReply = true;
        this.cdr.markForCheck();
        try {
            const res = await new PostObservationOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    StandardID: null,
                    ParentObservationID: parent.ObservationID,
                    Body: body,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || !res.Output) {
                this.ActionError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not post reply.', 'save');
                return;
            }
            const created = res.Output;
            const std = this.CurrentStandard;
            if (std) {
                std.Observations = std.Observations.map((row) =>
                    UUIDsEqual(row.ObservationID, parent.ObservationID)
                        ? { ...row, Replies: [...row.Replies, created] }
                        : row,
                );
            }
            this.ReplyingToObservationID = null;
            this.ReplyBody = '';
        } catch (err) {
            this.ActionError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsPostingReply = false;
            this.cdr.markForCheck();
        }
    }

    public async SubmitComment(): Promise<void> {
        const std = this.CurrentStandard;
        if (!this._applicationID || !std || this.IsPostingComment) return;
        const body = this.NewCommentBody.trim();
        if (!body) {
            this.ActionError = 'Write a note before posting.';
            this.cdr.markForCheck();
            return;
        }
        this.ActionError = '';
        this.IsPostingComment = true;
        this.cdr.markForCheck();
        try {
            const res = await new PostObservationOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    StandardID: std.StandardID,
                    Body: body,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || !res.Output) {
                this.ActionError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not post comment.', 'save');
                return;
            }
            std.Observations = [...std.Observations, res.Output];
            this.NewCommentBody = '';
        } catch (err) {
            this.ActionError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsPostingComment = false;
            this.cdr.markForCheck();
        }
    }

    public ToggleComparableAnswers(): void {
        this.ComparableExpanded = !this.ComparableExpanded;
        if (this.ComparableExpanded) {
            void this.loadComparableForCurrent();
        }
        this.cdr.markForCheck();
    }

    /** Shows or hides the application's own conversation (review plan Task 11). */
    public ToggleApplicationConversation(): void {
        this.ShowApplicationConversation = !this.ShowApplicationConversation;
        this.cdr.markForCheck();
    }

    /** Shows or hides the team report editor/viewer (Phase 3 Task 22). */
    public ToggleTeamReport(): void {
        this.ShowTeamReport = !this.ShowTeamReport;
        this.cdr.markForCheck();
    }

    public OnStaffInterviewsCountChanged(count: number): void {
        this.StaffInterviewsCount = count > 0 ? count : 0;
        this.cdr.markForCheck();
    }

    public JumpToStaffInterviews(): void {
        this.staffInterviewsComponent?.FocusHeading();
    }

    public OnStaffInterviewNotePosted(event: StaffInterviewNotePosted): void {
        if (
            this.Workspace == null ||
            this._applicationID == null ||
            !UUIDsEqual(this.staffInterviewsApplicationID, this._applicationID)
        ) {
            return;
        }
        const std = this.Workspace.Standards.find((s) => UUIDsEqual(s.StandardID, event.StandardID));
        if (!std) {
            return;
        }
        if (std.Observations.some((o) => UUIDsEqual(o.ObservationID, event.Observation.ObservationID))) {
            return;
        }
        std.Observations = [...std.Observations, event.Observation];
        this.cdr.markForCheck();
    }

    private clearStaffInterviewsState(): void {
        this.staffInterviewsApplicationID = null;
        this.staffInterviewsAudience = null;
        this.staffInterviewsNeedsAttestation = false;
        this.StaffInterviewsCanNote = false;
        this.StaffInterviewsCount = 0;
    }

    public GoBackToAssignments(): void {
        this.BackToAssignments.emit();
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

    private async loadTeamSpaces(applicationID: string, epoch: number): Promise<void> {
        try {
            const res = await new GetTeamSpacesOperation().Execute(
                { ApplicationID: applicationID },
                { provider: this.ProviderToUse },
            );
            if (epoch !== this.loadEpoch || !UUIDsEqual(this._applicationID, applicationID)) {
                return;
            }
            if (res.Success && res.Output != null) {
                this.teamSpacesApplicationID = applicationID;
                this.TeamSpaces = res.Output.Spaces;
                this.TeamSpacesLoaded = true;
                this.cdr.markForCheck();
            }
        } catch {
            // Non-blocking: team spaces are supplementary to the review workspace.
        }
    }

    public ConfidenceLabel(confidence: number | null): string | null {
        return FormatConfidenceLabel(confidence);
    }

    public TallyLine(std: WorkspaceReviewStandard, obsID: string): string {
        return FormatReactionTally(std.Tally[obsID]);
    }

    public MyReaction(std: WorkspaceReviewStandard, obsID: string): Reaction | null {
        return std.MyReactionByObservation[obsID] ?? null;
    }

    public ReactionLabel(reaction: Reaction): string {
        return FormatReactionLabel(reaction);
    }

    public TimestampLabel(iso: string | null | undefined): string {
        return FormatTimestamp(iso);
    }

    public ComparableDateLabel(iso: string | null | undefined): string {
        return FormatComparableDate(iso);
    }

    public ResolvedSummary(obs: ObservationView): string {
        return FormatResolvedSummary(obs);
    }

    public CanReply(obs: ObservationView): boolean {
        return CanReplyToObservation(
            obs,
            Boolean(this.Workspace?.Header.CanPost),
            this.Workspace?.Header.Audience ?? '',
        );
    }

    public CurrentComparable(): GetComparableAnswersOutput | null {
        const std = this.CurrentStandard;
        return std ? (this.ComparableByStandard.get(std.StandardID) ?? null) : null;
    }

    private selectStandardByIndex(idx: number, emitSelection: boolean): void {
        this.CurrentStandardIndex = idx;
        const std = this.CurrentStandard;
        this._standardID = std?.StandardID ?? null;
        this.ShowGuidance = false;
        this.DisagreeingObservationID = null;
        this.DisagreeRationale = '';
        this.ReplyingToObservationID = null;
        this.ReplyBody = '';
        this.ActionError = '';
        this.ComparableError = '';

        if (emitSelection && this._applicationID && this.CurrentSectionID) {
            this.SelectionChanged.emit({
                ApplicationID: this._applicationID,
                SectionID: this.CurrentSectionID,
                StandardID: this._standardID,
            });
        }

        if (this.ComparableExpanded) {
            void this.loadComparableForCurrent();
        }
        this.cdr.markForCheck();
    }

    private async submitReaction(observationID: string, reaction: Reaction, rationale?: string): Promise<void> {
        this.ActionError = '';
        this.ReactingObservationID = observationID;
        this.cdr.markForCheck();
        try {
            const res = await new ReactToObservationOperation().Execute(
                { ObservationID: observationID, Reaction: reaction, Rationale: rationale },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || !res.Output) {
                this.ActionError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not record reaction.', 'save');
                return;
            }
            const std = this.CurrentStandard;
            if (std) {
                std.MyReactionByObservation = { ...std.MyReactionByObservation, [observationID]: reaction };
                std.Tally = { ...std.Tally, [observationID]: res.Output.Tally };
            }
            this.ReactedConfirmationIDs.add(observationID);
            this.DisagreeingObservationID = null;
            this.DisagreeRationale = '';
        } catch (err) {
            this.ActionError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.ReactingObservationID = null;
            this.cdr.markForCheck();
        }
    }

    private async loadComparableForCurrent(): Promise<void> {
        const std = this.CurrentStandard;
        if (!this._applicationID || !std) return;
        if (this.ComparableByStandard.has(std.StandardID)) return;

        const targetStdID = std.StandardID;
        this.ComparableLoading = true;
        this.ComparableError = '';
        this.cdr.markForCheck();
        try {
            const res = await new GetComparableAnswersOperation().Execute(
                { ApplicationID: this._applicationID, StandardID: targetStdID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || !res.Output) {
                this.ComparableError = ApplicantMessages.ForUser(res.ErrorMessage || 'Could not load comparable answers.', 'load');
                return;
            }
            this.ComparableByStandard.set(targetStdID, res.Output);
        } catch (err) {
            this.ComparableError = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.ComparableLoading = false;
            this.cdr.markForCheck();
        }
    }

    public AssessmentStatusText(status: 'Pending' | 'Passed' | 'Failed'): string {
        return AssessmentStatusLabel(status);
    }

    public AssessmentScoreText(score: number | null | undefined): string | null {
        return FormatAssessmentScore(score);
    }

    public OralBoardDraft(
        std: WorkspaceReviewStandard,
        crit: ReviewWorkspaceRubricCriterion,
    ): { ScaleLevelID: string | null; RawValue: string; Rationale: string } {
        const key = `${std.StandardID}:${crit.CriterionID}`.toLowerCase();
        let draft = this.oralBoardDrafts.get(key);
        if (!draft) {
            const prior = std.OralBoard?.MyAnswers.find(
                (a) => UUIDsEqual(a.CriterionID, crit.CriterionID),
            );
            draft = {
                ScaleLevelID: prior?.ScaleLevelID ?? null,
                RawValue: prior?.RawValue != null ? String(prior.RawValue) : '',
                Rationale: prior?.Rationale ?? '',
            };
            this.oralBoardDrafts.set(key, draft);
        }
        return draft;
    }

    public SelectOralBoardLevel(
        std: WorkspaceReviewStandard,
        crit: ReviewWorkspaceRubricCriterion,
        scaleLevelID: string,
    ): void {
        const draft = this.OralBoardDraft(std, crit);
        draft.ScaleLevelID = scaleLevelID || null;
        this.OralBoardError = '';
        this.OralBoardNotice = '';
    }

    public async SubmitOralBoardScore(std: WorkspaceReviewStandard): Promise<void> {
        if (!this._applicationID || !std.OralBoard || !std.OralBoard.CanScore || this.IsSubmittingOralBoard) {
            return;
        }
        const answers: OralBoardScoreAnswer[] = [];
        for (const crit of std.OralBoard.Criteria) {
            const draft = this.OralBoardDraft(std, crit);
            if (crit.ScaleLevels.length > 0 || crit.ScoringType === 'Levels') {
                if (!draft.ScaleLevelID) {
                    this.OralBoardError = `Select a score level for "${crit.Name}".`;
                    this.cdr.markForCheck();
                    return;
                }
                answers.push({
                    CriterionID: crit.CriterionID,
                    ScaleLevelID: draft.ScaleLevelID,
                    RawValue: null,
                    Rationale: draft.Rationale.trim() || null,
                });
            } else {
                const rawNum = draft.RawValue.trim() === '' ? null : Number(draft.RawValue);
                if (rawNum == null || !Number.isFinite(rawNum)) {
                    this.OralBoardError = `Enter a numeric score for "${crit.Name}".`;
                    this.cdr.markForCheck();
                    return;
                }
                answers.push({
                    CriterionID: crit.CriterionID,
                    ScaleLevelID: null,
                    RawValue: rawNum,
                    Rationale: draft.Rationale.trim() || null,
                });
            }
        }
        this.IsSubmittingOralBoard = true;
        this.OralBoardError = '';
        this.OralBoardNotice = '';
        this.cdr.markForCheck();
        try {
            const res = await new SubmitOralBoardScoreOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    StandardID: std.StandardID,
                    Answers: answers,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.OralBoardError = res.ErrorMessage || 'Could not submit your oral board score.';
                return;
            }
            this.OralBoardNotice = 'Oral board score submitted.';
            await this.Load(this.CurrentSectionID);
        } catch (err: unknown) {
            this.OralBoardError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsSubmittingOralBoard = false;
            this.cdr.markForCheck();
        }
    }

    public async CloseOralBoard(std: WorkspaceReviewStandard): Promise<void> {
        if (!this._applicationID || !std.OralBoard?.CanClose || this.IsClosingOralBoard) {
            return;
        }
        this.IsClosingOralBoard = true;
        this.OralBoardError = '';
        this.OralBoardNotice = '';
        this.cdr.markForCheck();
        try {
            const res = await new CloseOralBoardOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    StandardID: std.StandardID,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.OralBoardError = res.ErrorMessage || 'Could not close the oral board.';
                return;
            }
            this.OralBoardNotice = 'Oral board closed and consensus result recorded.';
            await this.Load(this.CurrentSectionID);
        } catch (err: unknown) {
            this.OralBoardError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsClosingOralBoard = false;
            this.cdr.markForCheck();
        }
    }
}
