/**
 * @mj-biz-apps/credentialing-ng — the CLIENT BOOTSTRAP package for BizApps Credentialing.
 *
 * Named in mj-app.json under packages.client with role "bootstrap". When the app is
 * installed (or dev-linked), MJExplorer's generated open-app-bootstrap.generated.ts gains
 * `import '@mj-biz-apps/credentialing-ng';` — bundling this module fires every
 * @RegisterClass decorator that makes the app's components discoverable.
 *
 * WHAT LIVES HERE
 *   src/lib/generated/ — CodeGen Angular output (entity forms; never hand-edited).
 *                        After the first codegen run, import './lib/generated/generated-forms.module'
 *                        here and re-export GeneratedFormsModule, as every shipped BizApp does.
 *   src/lib/application/ — CredentialingApplication (nav by area) and the pure AreaNav decision
 *   src/lib/resources/   — thin Explorer resource components, one per nav item
 *   src/lib/staff/       — Staff-area widgets (organization setup, Program Studio)
 *   src/lib/shared/      — StandingService: the signed-in user's roles and organizations
 */

// Entity package side-effect import: fires @RegisterClass for entity subclasses and @RegisterForStartup for CredentialingEngineBase.
import { LoadCredentialingEngineBase } from '@mj-biz-apps/credentialing-entities';
import './lib/generated/generated-forms.module';

export * from './lib/generated/generated-forms.module';

import { LoadMJCharts } from '@memberjunction/ng-charts';
import { LoadCredentialingApplication } from './lib/application/credentialing.application';
import { LoadCredentialingProgramStudioResource } from './lib/resources/staff-program-studio.resource';
import { LoadCredentialingPipelineResource } from './lib/resources/staff-pipeline.resource';
import { LoadCredentialingDataBindingsResource } from './lib/resources/staff-bindings.resource';
import { LoadCredentialingDecisionsResource } from './lib/resources/staff-decisions.resource';
import { LoadCredentialingPeopleResource } from './lib/resources/staff-people.resource';
import { LoadCredentialingTrustResource } from './lib/resources/staff-trust.resource';
import { LoadCredentialingDashboardResource } from './lib/resources/staff-dashboard.resource';
import { LoadCredentialingOrganizationSetupResource } from './lib/resources/staff-organization-setup.resource';
import { LoadCredentialingReviewAssignmentsResource } from './lib/resources/review-assignments.resource';
import { LoadCredentialingReviewDocketResource } from './lib/resources/review-docket.resource';
import { LoadCredentialingReviewWorkspaceResource } from './lib/resources/review-workspace.resource';
import { LoadCredentialingApplicantHomeResource } from './lib/resources/applicant-home.resource';
import { LoadCredentialingApplicantStandardsResource } from './lib/resources/applicant-standards.resource';
import { LoadCredentialingApplicantDocumentsResource } from './lib/resources/applicant-documents.resource';
import { LoadCredentialingApplicantCredentialsResource } from './lib/resources/applicant-credentials.resource';
import { LoadCredentialingTeamSpacesResource } from './lib/resources/team-spaces.resource';
import { LoadApplicationRecordRedirectForm } from './lib/staff/pipeline/application-record-redirect.form';
import { LoadCredentialingActionNotificationCard } from './lib/notifications/credentialing-action-notification-card.component';
import { LoadCredentialingSpaceUIDriver } from './lib/collaboration/credentialing-space-ui-driver';
import { LoadCredentialingMeetingsTab } from './lib/collaboration/tabs/credentialing-meetings-tab.component';
import { LoadCredentialingPipelineSummaryWidget } from './lib/widgets/credentialing-pipeline-summary-widget.component';
import { LoadCredentialingPendingReviewsWidget } from './lib/widgets/credentialing-pending-reviews-widget.component';
import { LoadCredentialingMyApplicationsWidget } from './lib/widgets/credentialing-my-applications-widget.component';
import { LoadCredentialingActiveProgramsWidget } from './lib/widgets/credentialing-active-programs-widget.component';
import { LoadCredentialingMissingDocumentsWidget } from './lib/widgets/credentialing-missing-documents-widget.component';

export { ASSESSMENT_REVIEW_KEY, BaseAssessmentReviewPanel } from './lib/shared/assessment-review/base-assessment-review-panel';
export * from './lib/application/area-nav';
export { CredentialingApplication, LoadCredentialingApplication } from './lib/application/credentialing.application';
export { StandingService, type StandingDataSource, type StandingUser } from './lib/shared/standing.service';
export { OrganizationSetupComponent, type OrganizationSetupErrorField } from './lib/staff/organization-setup/organization-setup.component';
export { StudioViewModel, type StudioVersionView, type SettingsTierEditable } from './lib/staff/program-studio/studio-view-model';
export { StudioData, type StudioDataSource, type ProgramBundle, type ProgramLoad, type ProgramListRow, type ProgramRow, type OutcomeRow, type SectionRow, type StandardRow, type RequirementRow, type StageRow, type HookRow, type CommitteeRow } from './lib/staff/program-studio/studio-data';
export { StudioMessages, SAVE_FAILED_MESSAGE, LOAD_FAILED_MESSAGE, type StudioMessageKind } from './lib/staff/studio-messages';
export { StudioTree, type TreeSection, type SequenceChange, type StandardErrorField, type SectionErrorField, type RequirementErrorField } from './lib/staff/program-studio/studio-tree';
export { VersionStatusChange, type StatusWritable } from './lib/staff/program-studio/version-status-change';
export { ProgramStudioPage, PROGRAM_NOT_FOUND_MESSAGE, type StudioSelection, type StudioMode, type ProgramLoadState, type StudioTab } from './lib/staff/program-studio/program-studio.page';
export { ProgramListComponent } from './lib/staff/program-studio/program-list.component';
export { ProgramWizardComponent, type WizardOrganization, type WizardErrorField } from './lib/staff/program-studio/program-wizard.component';
export { VersionTreeComponent, type TreeErrorTarget } from './lib/staff/program-studio/version-tree.component';
export { HandbookImportComponent, type EditableProposalSection, type EditableProposalStandard } from './lib/staff/program-studio/handbook-import.component';
export { StandardUsageComponent } from './lib/staff/program-studio/standard-usage.component';
export { RecordHistoryComponent } from './lib/shared/record-history/record-history.component';
export { StandardEditorComponent, EVALUATION_MODE_NOTE, type NewStandardTarget } from './lib/staff/program-studio/standard-editor.component';
export { ResponseSourcesComponent } from './lib/staff/program-studio/response-sources.component';
export {
    SOURCES_DRAFT_ONLY_SENTENCE,
    MANUAL_STANDARD_NO_SOURCES_SENTENCE,
    FormatSourceSentence,
    ResolveSourcesViewState,
    AvailableRequirements,
    AddSourceItem,
    MoveSourceItem,
    RemoveSourceItem,
    SourcesListsEqual,
    type SourceListItem,
    type SourcesViewState,
} from './lib/staff/program-studio/response-sources-model';
export { VersionSettingsComponent, FROZEN_SETTINGS_SENTENCE, ROLLOUT_FLAGS_SENTENCE, FIXED_ON_ACTIVATION_SENTENCE, RETIRED_SETTINGS_SENTENCE, type SettingDescriptor, type SettingsGroup, type SettingsTier } from './lib/staff/program-studio/version-settings.component';
export { StagePlanComponent, StagePlanModel, STAGE_CATALOGUE_ITEMS, PANEL_VOTE_DISABLED_REASON, type StageCatalogueItem } from './lib/staff/program-studio/stage-plan.component';
export { HooksComponent, type HookEditorFormState, type HookStageChoice, type HookTargetChoice } from './lib/staff/program-studio/hooks.component';
export { ChecksPanelComponent } from './lib/staff/pipeline/checks-panel.component';
export { ChecksPanelModel, type ChecksPanelEntry, type ChecksPanelRow, type ChecksPanelRowState } from './lib/staff/pipeline/checks-panel.model';
export { FollowUpDialogComponent, type FollowUpResolutionDraft, type FollowUpSectionOption, type ResolveFollowUpTarget } from './lib/staff/pipeline/follow-up-dialog.component';
export { TeamsPanelComponent } from './lib/staff/pipeline/teams-panel.component';
export { TeamsPanelModel, type TeamKindOption } from './lib/staff/pipeline/teams-panel.model';
export { SiteVisitPanelComponent } from './lib/staff/pipeline/site-visit-panel.component';
export { SiteVisitPanelModel, type SiteVisitDisplayGroup, type SiteVisitFormInput, type SiteVisitTeamCard } from './lib/staff/pipeline/site-visit-panel.model';
export { VisitInterviewsComponent, type VisitInterviewConfirmState, type VisitInterviewDraftPerson } from './lib/staff/pipeline/visit-interviews.component';
export { VisitInterviewsModel, type ValidateVisitInterviewRequestInput, type ValidateVisitInterviewResendInput, type VisitInterviewActionAvailability, type VisitInterviewGroup, type VisitInterviewResultMessage } from './lib/staff/pipeline/visit-interviews.model';
export { TeamReportComponent } from './lib/review/team-report/team-report.component';
export { TeamReportModel } from './lib/review/team-report/team-report.model';
export { ReportResponseComponent } from './lib/applicant/report-response/report-response.component';
export { ReportResponseModel, type PickableResponseDocument } from './lib/applicant/report-response/report-response.model';
export { DocumentRequirementsComponent } from './lib/staff/program-studio/document-requirements.component';
export { ProgramOutcomesComponent, type OutcomeDraftRow } from './lib/staff/program-studio/outcomes.component';
export { PipelinePage, type PipelineLedger, type RowActionPanelKind } from './lib/staff/pipeline/pipeline.page';
export {
    ApplicationRecordRedirectFormComponent,
    LoadApplicationRecordRedirectForm,
} from './lib/staff/pipeline/application-record-redirect.form';
export {
    CredentialingActionNotificationCardController,
    type CredentialingActionCardCallbacks,
    type CredentialingActionCardState,
} from './lib/notifications/credentialing-action-notification-card.controller';
export {
    CredentialingActionNotificationCardComponent,
    CredentialingBaseNotificationCardComponent,
    LoadCredentialingActionNotificationCard,
    RegisterCredentialingActionNotificationCard,
    type AcknowledgeNotificationExecutor,
} from './lib/notifications/credentialing-action-notification-card.component';
export { InviteWizardComponent } from './lib/staff/pipeline/invite-wizard.component';
export {
    PipelineData,
    ComputePageBounds,
    PageSlice,
    FormatDays,
    FormatClockSummary,
    FormatPauseEntry,
    CanAssignRow,
    CanPauseRow,
    CanResumeRow,
    CanWithdrawRow,
    PrimaryActionTargetStatus,
    ApplyDetailResponseUpdate,
    PIPELINE_PAGE_SIZE,
    PIPELINE_APPLICATION_CONFIG_KEY,
    RequestedPipelineApplicationID,
    type PageBounds,
    type PagedSlice,
    type PipelineActiveTarget,
    type PipelineSubjectOption,
    type PipelineInviteOptions,
} from './lib/staff/pipeline/pipeline-data';
export { InviteWizardModel, FormatInvitationOutcome, EligibleSubjectsForTarget, type InviteWizardStep, type InviteSubjectMode, type FormattedInvitationOutcome } from './lib/staff/pipeline/invite-wizard-model';
export { PeoplePage } from './lib/staff/people/people.page';
export {
    FormatPeopleOutcome,
    PEOPLE_PAGE_SIZE,
    PeopleFormModel,
    SplitPersonName,
    type FormattedPeopleOutcome,
    type PeopleInviteKind,
} from './lib/staff/people/people-model';
export { CredentialingAreaResource, AREA_NOT_AVAILABLE_MESSAGE, type AreaResourceState } from './lib/resources/credentialing-area-resource';
export { CredentialingProgramStudioResource, LoadCredentialingProgramStudioResource, PROGRAM_STUDIO_PARAMS } from './lib/resources/staff-program-studio.resource';
export { CredentialingPipelineResource, LoadCredentialingPipelineResource } from './lib/resources/staff-pipeline.resource';
export { CredentialingPeopleResource, LoadCredentialingPeopleResource } from './lib/resources/staff-people.resource';
export { CredentialingOrganizationSetupResource, LoadCredentialingOrganizationSetupResource } from './lib/resources/staff-organization-setup.resource';
export { CredentialingReviewAssignmentsResource, LoadCredentialingReviewAssignmentsResource } from './lib/resources/review-assignments.resource';
export { AssignmentsPage } from './lib/review/assignments/assignments.page';
export {
    NO_ASSIGNMENTS_MESSAGE,
    CONFLICT_PROMPT,
    FormatCalibrationSentence,
    FormatSectionProgress,
    FormatInternalDiscussion,
    FormatAssignmentActionLabel,
} from './lib/review/assignments/assignments-model';
export { CredentialingApplicantHomeResource, LoadCredentialingApplicantHomeResource } from './lib/resources/applicant-home.resource';
export { CredentialingApplicantStandardsResource, LoadCredentialingApplicantStandardsResource } from './lib/resources/applicant-standards.resource';
export { CredentialingApplicantDocumentsResource, LoadCredentialingApplicantDocumentsResource } from './lib/resources/applicant-documents.resource';
export { CredentialingApplicantCredentialsResource, LoadCredentialingApplicantCredentialsResource } from './lib/resources/applicant-credentials.resource';
export { CredentialingTeamSpacesResource, LoadCredentialingTeamSpacesResource } from './lib/resources/team-spaces.resource';
export { MyCredentialsPage } from './lib/applicant/credentials/my-credentials.page';
export {
    CertificateFileName,
    ConditionStatusTone,
    CredentialStandingTone,
    CredentialStatusTone,
    CycleSentence,
    FormatCredentialDate,
    LetterFileName,
    StampNote,
    StandingNote,
    type CredentialTone,
} from './lib/applicant/credentials/credentials-model';
export { SignPanelComponent } from './lib/review/docket/sign-panel.component';
export { CredentialsPanelComponent } from './lib/staff/pipeline/credentials-panel.component';
export { ApplicantSubjectResource } from './lib/resources/applicant-subject-resource';
export { SubjectContext, SUBJECT_ID_PARAM, SUBJECT_NOT_AVAILABLE_MESSAGE, type SubjectIdentity } from './lib/shared/subject-context.service';
export { ApplicantMessages, APPLICANT_LOAD_FAILED_MESSAGE, APPLICANT_SAVE_FAILED_MESSAGE, type ApplicantMessageKind } from './lib/applicant/shared/applicant-messages';
export { MyApplicationsPage, type OpenApplicationIntent } from './lib/applicant/my-applications/my-applications.page';
export {
    ResolveApplicantView,
    FormatApplicationAction,
    FormatApplicationProgress,
    FormatSiteVisitSummary,
    FormatVisitInterviewsSummary,
    VisibleSiteVisits,
    NO_SUBJECT_MESSAGE,
    NO_APPLICATIONS_MESSAGE,
    PICKER_HEADING,
    APPLICANT_NOT_AVAILABLE_MESSAGE,
    type ApplicantViewResolution,
} from './lib/applicant/my-applications/my-applications-model';
export {
    StandardsRunnerPage,
    type RunnerNavigationState,
} from './lib/applicant/standards-runner/standards-runner.page';
export { SectionRailComponent } from './lib/applicant/standards-runner/section-rail.component';
export { StandardCardComponent } from './lib/applicant/standards-runner/standard-card.component';
export {
    ParseRunnerFilter,
    MatchesRunnerFilter,
    IntakeSentence,
    ResponseStateLabel,
    SectionCounts,
    ApplicationCounts,
    ResolveCardActions,
    ResolveRunnerSelection,
    ApplyResponseUpdate,
    FormatCitationChip,
    ShowRefreshPrefills,
    FormatRefreshSummary,
    RUNNER_FILTER_OPTIONS,
    CANNOT_PREFILL_BANNER,
    CONFIRMED_LOCKED_SENTENCE,
    SAVE_DRAFT_BEFORE_CONFIRMING_REASON,
    NO_CHANGES_TO_SAVE_REASON,
    STALE_SOURCE_SENTENCE,
    LOCATED_PASSAGES_SENTENCE,
    type RunnerFilter,
    type RunnerFilterOption,
    type SectionProgressSummary,
    type CardActions,
    type RunnerSelection,
} from './lib/applicant/standards-runner/runner-model';
export { DocumentLibraryPage } from './lib/applicant/documents/document-library.page';
export { RequirementLedgerComponent } from './lib/applicant/documents/requirement-ledger.component';
export { UploadDropzoneComponent } from './lib/applicant/documents/upload-dropzone.component';
export { DocumentViewerComponent, type ViewerCitation, type ViewerTab } from './lib/shared/document-viewer.component';
export { VersionHistoryComponent } from './lib/applicant/documents/version-history.component';
export {
    EvidenceClient,
    type EvidenceProviderConfig,
    type FetchLike,
    type ReviewDocumentText,
    type UploadResult,
} from './lib/shared/evidence-client';
export {
    UPLOAD_DOES_NOT_SUBMIT_SENTENCE,
    FormatLibraryDate,
    FormatHashShort,
    DefaultAttestationStatement,
    FormatAttestedNotice,
    DocumentRowStatusLabel,
    FormatWhatWasRead,
    ResolveLedgerRowActions,
    type LedgerRowActions,
} from './lib/applicant/documents/library-model';
export {
    UNSUPPORTED_PREVIEW_MESSAGE,
    CITATION_NOT_FOUND_NOTE,
    RECOGNIZED_SCAN_NOTE,
    DocumentPreviewKind,
    SplitForHighlight,
    type PreviewKind,
    type HighlightSplit,
} from './lib/shared/document-viewer-model';
export {
    CredentialingReviewWorkspaceResource,
    LoadCredentialingReviewWorkspaceResource,
} from './lib/resources/review-workspace.resource';
export {
    CredentialingReviewDocketResource,
    LoadCredentialingReviewDocketResource,
} from './lib/resources/review-docket.resource';
export { DocketPage } from './lib/review/docket/docket.page';
export {
    CanRaiseObjectionForRow,
    FormatQuoteBody,
    FormatWindowClosesAt,
    ObjectionStatusTone,
    type DocketTone,
} from './lib/review/docket/docket-model';
export { ReviewWorkspacePage, type ReviewWorkspaceSelection } from './lib/review/workspace/review-workspace.page';
export { StaffInterviewsComponent } from './lib/review/workspace/staff-interviews.component';
export {
    StaffInterviewsModel,
    type StaffInterviewNotePosted,
    type StaffInterviewPointEntry,
    type StaffInterviewPointGroup,
    type StaffInterviewStandardGroup,
} from './lib/review/workspace/staff-interviews.model';
export {
    COMPARABLE_ANSWERS_NOTE,
    CONFLICT_ATTESTATION_PROMPT,
    NO_COMPARABLE_ANSWERS_NOTE,
    NO_REVIEW_STANDING_MESSAGE,
    REACTION_CALIBRATION_CONFIRMATION,
    BuildObservationViewerCitation,
    BuildResponseViewerCitation,
    CanReplyToObservation,
    FormatComparableDate,
    FormatConfidenceLabel,
    FormatReactionLabel,
    FormatReactionTally,
    FormatResolvedSummary,
    FormatTimestamp,
    PartitionObservations,
    ResolveStandardIndex,
    type PartitionedObservations,
} from './lib/review/workspace/workspace-model';
export { ReviewSubmitPage } from './lib/applicant/submit/review-submit.page';
export { GateListComponent } from './lib/applicant/submit/gate-list.component';
export { AttestationFormComponent } from './lib/applicant/submit/attestation-form.component';
export {
    SUBMIT_FREEZE_NOTE,
    EvaluateSubmitState,
    GapLinkForItem,
    FormatSubmittedBannerDate,
    type SubmitGapLink,
    type EvaluatedSubmitState,
} from './lib/applicant/submit/submit-model';
export {
    CredentialingDataBindingsResource,
    LoadCredentialingDataBindingsResource,
} from './lib/resources/staff-bindings.resource';
export {
    BindingsPage,
    type BindingProgramOption,
    type BindingVersionOption,
    type DryRunSubjectOption,
} from './lib/staff/bindings/bindings.page';
export {
    RETIRED_VERSION_BINDINGS_NOTE,
    PRIOR_RESPONSE_MODE_NOTE,
    StatusBadgeTone,
    OutcomeBadgeTone,
    FormatDryRunTimestamp,
    CanMoveBinding,
    SwapBindingOrder,
    FieldOptionsForQuery,
    ParameterOptionsForQuery,
    AvailableStatusTransitions,
    BuildEditorSentencePreview,
    type BindingSelectOption,
    type StatusActionSpec,
    type StatusTone,
    type OutcomeTone,
} from './lib/staff/bindings/bindings-model';
export {
    CredentialingDecisionsResource,
    LoadCredentialingDecisionsResource,
} from './lib/resources/staff-decisions.resource';
export { DECISIONS_PAGE_SIZE, DecisionsPage, type DecisionStatusFilter } from './lib/staff/decisions/decisions.page';
export { DecisionPanelComponent } from './lib/staff/pipeline/decision-panel.component';
export {
    AreRecommendationsDirty,
    AvailableCandidates,
    CreateDecisionFormState,
    CreateDraftRecommendations,
    IsDecisionFormDirty,
    MoveRecommendationRow,
    ToRecommendationItemsInput,
    TrimmedTextOrNull,
    type DecisionFormState,
    type DraftRecommendationRow,
} from './lib/staff/pipeline/decision-panel.model';
export { TemplatesPanelComponent, type TemplateDraftItem } from './lib/staff/people/templates-panel.component';
export {
    CredentialingTrustResource,
    LoadCredentialingTrustResource,
} from './lib/resources/staff-trust.resource';
export { TrustPage } from './lib/staff/trust/trust.page';
export {
    ApplyUpdatedRowToTrust,
    BuildMonthlyChartData,
    BuildSectionChartData,
    FormatAgreeRate,
    FormatChartPercent,
    INTERPRETIVE_ROW_NOTE,
    LowerTargetsFor,
    NOT_MEASURED_LABEL,
    NO_EVALUATION_MESSAGE,
    TRUST_DECISION_SENTENCE,
    type TrustChartSeries,
    type TrustMonthlyChartData,
    type TrustSectionChartData,
} from './lib/staff/trust/trust-model';
export {
    CredentialingDashboardResource,
    LoadCredentialingDashboardResource,
} from './lib/resources/staff-dashboard.resource';
export { DashboardPage, type DashboardChartKey } from './lib/staff/dashboard/dashboard.page';
export {
    BuildAgreementChartData,
    BuildAiCostChartData,
    BuildCredentialsChartData,
    BuildDecisionsChartData,
    BuildPipelineChartData,
    ComputeDashboardSummary,
    FormatAiCostLabel,
    FormatChartCurrency,
    FormatCount,
    FormatCurrency,
    LIVE_APPLICATIONS_NOTICE,
    UNPRICED_LABEL,
    type DashboardAgreementChartData,
    type DashboardAiCostChartData,
    type DashboardChartSeries,
    type DashboardCredentialsChartData,
    type DashboardDecisionsChartData,
    type DashboardPipelineChartData,
    type DashboardSummaryKpis,
} from './lib/staff/dashboard/dashboard-model';

export { CredentialingSpaceUIDriver, LoadCredentialingSpaceUIDriver } from './lib/collaboration/credentialing-space-ui-driver';
export { ApplicationSpaceTabComponent } from './lib/collaboration/application-space-tab.component';
export {
    ApplicationIDForSpace,
    BuildReviewerSpaceTabView,
    BuildStaffSpaceTabView,
    EMPTY_TEAM_SPACES_MESSAGE,
    FormatSpaceTabDate,
    FormatTeamSpaceActionLabel,
    TEAM_SPACE_KIND_LABELS,
    TeamSpaceKindLabel,
    type ApplicationSpaceTabView,
    type SpaceRootRow,
    type SpaceTabDueDate,
} from './lib/collaboration/application-space-tab.model';
export { NavigateBackToCredentialing, NavigateToPipelineSection, NavigateToTeamSpace } from './lib/collaboration/team-space-navigation';
export {
    ApplicantCredentialFor,
    BuildChipPlan,
    BuildNeedsYou,
    BuildRiskSignals,
    CREDENTIALING_MEETINGS_TAB_REGISTRATION,
    CredentialingTabKey,
    CredentialingTabPlan,
    DriverViewerBand,
    FormatShortDate,
    HeaderActionPlan,
    HoldsStaffRole,
    IsApplicationSpace,
    IsSealedCredentialingSpace,
    NextDue,
    ResolveViewerBand,
    SharedDueCandidates,
    TeamDueCandidates,
    type ChipInput,
    type ChipPlan,
    type CredentialingTabKeyValue,
    type CredentialingTabPlanItem,
    type DueCandidate,
    type HeaderActionInput,
    type HeaderActionKey,
    type NeedsYouInput,
    type NeedsYouItem,
    type RiskSignals,
    type SpaceViewerBand,
} from './lib/collaboration/credentialing-space.model';
export {
    EmptyCredentialingSpaceBundle,
    LoadCredentialingSpaceBundle,
    type ApplicantSpaceData,
    type CredentialingSpaceBundle,
    type CredentialingSpaceDataSource,
    type StaffSpaceData,
} from './lib/collaboration/credentialing-space-bundle';
export {
    CredentialingSpaceDataService,
    GetActiveCredentialingSpaceDataService,
    ProviderCredentialingSpaceDataSource,
    type RequestedApplicantView,
} from './lib/collaboration/credentialing-space-data.service';
export { CredentialingSpaceTabBase } from './lib/collaboration/tabs/credentialing-space-tab-base';
export { StandardsSpaceTabComponent } from './lib/collaboration/tabs/standards-space-tab.component';
export { DocumentsSpaceTabComponent } from './lib/collaboration/tabs/documents-space-tab.component';
export { ReportResponseSpaceTabComponent } from './lib/collaboration/tabs/report-response-space-tab.component';
export { DecisionSpaceTabComponent } from './lib/collaboration/tabs/decision-space-tab.component';
export {
    ChecksSpaceTabComponent,
    ConditionsSpaceTabComponent,
    HistorySpaceTabComponent,
    ReviewSpaceTabComponent,
    ReviewWorkspaceSpaceTabComponent,
} from './lib/collaboration/tabs/team-space-tabs.component';
export { ApplicationHeroCardComponent, ApplicationRiskCardComponent } from './lib/collaboration/cards/application-space-cards.component';
export {
    CredentialingMeetingsTabComponent,
    LoadCredentialingMeetingsTab,
    LoadReviewTeamMeetingCards,
    MergeTeamMeetingCards,
    TeamMeetingCard,
    type TeamMeetingRow,
} from './lib/collaboration/tabs/credentialing-meetings-tab.component';
export {
    BaseCredentialingWidgetComponent,
    BuildQuotedInFilter,
    ParseCredentialingWidgetSettings,
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA,
    CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA,
    CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA,
    CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA,
    CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
    type CredentialingWidgetMetadata,
    type CredentialingWidgetSpan,
    type CredentialingWidgetSettings,
    type CredentialingProgramRefContext,
    type CredentialingCatalogSnapshot,
} from './lib/widgets/credentialing-widget-base';
export {
    CredentialingPipelineSummaryWidgetComponent,
    LoadCredentialingPipelineSummaryWidget,
    SummarizePipelineApplications,
    CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
    PIPELINE_SUMMARY_WIDGET_METADATA,
    type RawPipelineApplicationRow,
    type CredentialingPipelineSummaryData,
} from './lib/widgets/credentialing-pipeline-summary-widget.component';
export {
    CredentialingPendingReviewsWidgetComponent,
    LoadCredentialingPendingReviewsWidget,
    BuildPendingReviewItems,
    PendingReviewToneForStatus,
    PendingReviewIconForStatus,
    CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
    PENDING_REVIEWS_WIDGET_METADATA,
    PENDING_REVIEW_STATUSES,
    type RawPendingReviewApplicationRow,
    type RawPendingReviewSubjectRow,
    type PendingReviewTone,
    type PendingReviewIconName,
    type PendingReviewQueueItem,
} from './lib/widgets/credentialing-pending-reviews-widget.component';
export {
    CredentialingMyApplicationsWidgetComponent,
    LoadCredentialingMyApplicationsWidget,
    BuildMyApplicationsSummary,
    MyApplicationToneForStatus,
    MyApplicationIconForStatus,
    CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
    MY_APPLICATIONS_WIDGET_METADATA,
    COMPLETED_APPLICATION_STATUSES,
    type MyApplicationTone,
    type MyApplicationIconName,
    type MyApplicationWidgetItem,
    type MyApplicationsWidgetSummary,
} from './lib/widgets/credentialing-my-applications-widget.component';
export {
    CredentialingActiveProgramsWidgetComponent,
    LoadCredentialingActiveProgramsWidget,
    BuildActiveProgramsSummary,
    CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
    ACTIVE_PROGRAMS_WIDGET_METADATA,
    type ActiveProgramTone,
    type ActiveProgramItem,
    type ActiveProgramsSummaryData,
    type RawCatalogOrganizationRow,
    type RawCatalogProgramRow,
    type RawCatalogVersionRow,
} from './lib/widgets/credentialing-active-programs-widget.component';
export {
    CredentialingMissingDocumentsWidgetComponent,
    LoadCredentialingMissingDocumentsWidget,
    BuildMissingDocumentsSummary,
    BuildMissingDocumentsFromLibraries,
    CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
    MISSING_DOCUMENTS_WIDGET_METADATA,
    DOCUMENT_GAP_APPLICATION_STATUSES,
    type MissingDocumentKind,
    type MissingDocumentTone,
    type MissingDocumentItem,
    type MissingDocumentsSummaryData,
    type RawDocGapApplicationRow,
    type RawDocGapRequirementRow,
    type RawDocGapEvidenceRow,
    type RawDocGapAttestationRow,
    type RawDocGapSubjectRow,
    type SubjectDocumentLibraryPair,
} from './lib/widgets/credentialing-missing-documents-widget.component';

/**
 * Bootstrap function named by mj-app.json packages.client[0].startupExport.
 * Calls each component module's anchor so its @RegisterClass decorators run and no
 * bundler can conclude the modules are unused.
 */
export function LoadBizAppsCredentialingClient(): void {
    LoadMJCharts();
    LoadCredentialingEngineBase();
    LoadCredentialingApplication();
    LoadCredentialingProgramStudioResource();
    LoadCredentialingPipelineResource();
    LoadCredentialingDataBindingsResource();
    LoadCredentialingDecisionsResource();
    LoadCredentialingPeopleResource();
    LoadCredentialingTrustResource();
    LoadCredentialingDashboardResource();
    LoadCredentialingOrganizationSetupResource();
    LoadCredentialingReviewAssignmentsResource();
    LoadCredentialingReviewDocketResource();
    LoadCredentialingReviewWorkspaceResource();
    LoadCredentialingApplicantHomeResource();
    LoadCredentialingApplicantStandardsResource();
    LoadCredentialingApplicantDocumentsResource();
    LoadCredentialingApplicantCredentialsResource();
    LoadCredentialingTeamSpacesResource();
    LoadApplicationRecordRedirectForm();
    LoadCredentialingActionNotificationCard();
    LoadCredentialingSpaceUIDriver();
    LoadCredentialingMeetingsTab();
    LoadCredentialingPipelineSummaryWidget();
    LoadCredentialingPendingReviewsWidget();
    LoadCredentialingMyApplicationsWidget();
    LoadCredentialingActiveProgramsWidget();
    LoadCredentialingMissingDocumentsWidget();
}
