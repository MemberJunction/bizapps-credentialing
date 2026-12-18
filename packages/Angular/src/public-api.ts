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

import { LoadCredentialingApplication } from './lib/application/credentialing.application';
import { LoadCredentialingProgramStudioResource } from './lib/resources/staff-program-studio.resource';
import { LoadCredentialingPipelineResource } from './lib/resources/staff-pipeline.resource';
import { LoadCredentialingOrganizationSetupResource } from './lib/resources/staff-organization-setup.resource';
import { LoadCredentialingReviewHomeResource } from './lib/resources/review-home.resource';
import { LoadCredentialingApplicantHomeResource } from './lib/resources/applicant-home.resource';
import { LoadCredentialingApplicantStandardsResource } from './lib/resources/applicant-standards.resource';
import { LoadCredentialingApplicantDocumentsResource } from './lib/resources/applicant-documents.resource';
import { LoadApplicationRecordRedirectForm } from './lib/staff/pipeline/application-record-redirect.form';
import { LoadCredentialingPipelineSummaryWidget } from './lib/widgets/credentialing-pipeline-summary-widget.component';
import { LoadCredentialingPendingReviewsWidget } from './lib/widgets/credentialing-pending-reviews-widget.component';
import { LoadCredentialingMyApplicationsWidget } from './lib/widgets/credentialing-my-applications-widget.component';
import { LoadCredentialingActiveProgramsWidget } from './lib/widgets/credentialing-active-programs-widget.component';
import { LoadCredentialingMissingDocumentsWidget } from './lib/widgets/credentialing-missing-documents-widget.component';

export * from './lib/application/area-nav';
export { CredentialingApplication, LoadCredentialingApplication } from './lib/application/credentialing.application';
export { StandingService, type StandingDataSource, type StandingUser } from './lib/shared/standing.service';
export { OrganizationSetupComponent, type OrganizationSetupErrorField } from './lib/staff/organization-setup/organization-setup.component';
export { StudioViewModel, type StudioVersionView, type SettingsTierEditable } from './lib/staff/program-studio/studio-view-model';
export { StudioData, COMMITTEE_ENTITY, type StudioDataSource, type ProgramBundle, type ProgramLoad, type ProgramListRow, type ProgramRow, type SectionRow, type StandardRow, type RequirementRow, type CommitteeRow } from './lib/staff/program-studio/studio-data';
export { StudioMessages, SAVE_FAILED_MESSAGE, LOAD_FAILED_MESSAGE, type StudioMessageKind } from './lib/staff/studio-messages';
export { StudioTree, type TreeSection, type SequenceChange, type StandardErrorField, type SectionErrorField, type RequirementErrorField } from './lib/staff/program-studio/studio-tree';
export { VersionStatusChange, type StatusWritable } from './lib/staff/program-studio/version-status-change';
export { ProgramStudioPage, PROGRAM_NOT_FOUND_MESSAGE, type StudioSelection, type StudioMode, type ProgramLoadState, type StudioTab } from './lib/staff/program-studio/program-studio.page';
export { ProgramListComponent } from './lib/staff/program-studio/program-list.component';
export { ProgramWizardComponent, type WizardOrganization, type WizardErrorField } from './lib/staff/program-studio/program-wizard.component';
export { VersionTreeComponent, type TreeErrorTarget } from './lib/staff/program-studio/version-tree.component';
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
export { DocumentRequirementsComponent } from './lib/staff/program-studio/document-requirements.component';
export { PipelinePage } from './lib/staff/pipeline/pipeline.page';
export {
    ApplicationRecordRedirectFormComponent,
    LoadApplicationRecordRedirectForm,
} from './lib/staff/pipeline/application-record-redirect.form';
export { InviteWizardComponent } from './lib/staff/pipeline/invite-wizard.component';
export { PipelineData, FilterPipelineApplications, PageSlice, PIPELINE_PAGE_SIZE, type PipelineDataSource, type PipelineReferenceCache, type PagedSlice, type PipelineApplicationRow, type PipelineContactRow, type PipelineActiveTarget, type PipelineSubjectOption, type PipelineFilter, type PipelineSnapshot } from './lib/staff/pipeline/pipeline-data';
export { InviteWizardModel, FormatInvitationOutcome, EligibleSubjectsForTarget, type InviteWizardStep, type InviteSubjectMode, type FormattedInvitationOutcome } from './lib/staff/pipeline/invite-wizard-model';
export { CredentialingAreaResource, AREA_NOT_AVAILABLE_MESSAGE, type AreaResourceState } from './lib/resources/credentialing-area-resource';
export { CredentialingProgramStudioResource, LoadCredentialingProgramStudioResource, PROGRAM_STUDIO_PARAMS } from './lib/resources/staff-program-studio.resource';
export { CredentialingPipelineResource, LoadCredentialingPipelineResource } from './lib/resources/staff-pipeline.resource';
export { CredentialingOrganizationSetupResource, LoadCredentialingOrganizationSetupResource } from './lib/resources/staff-organization-setup.resource';
export { CredentialingReviewHomeResource, LoadCredentialingReviewHomeResource } from './lib/resources/review-home.resource';
export { CredentialingApplicantHomeResource, LoadCredentialingApplicantHomeResource } from './lib/resources/applicant-home.resource';
export { CredentialingApplicantStandardsResource, LoadCredentialingApplicantStandardsResource } from './lib/resources/applicant-standards.resource';
export { CredentialingApplicantDocumentsResource, LoadCredentialingApplicantDocumentsResource } from './lib/resources/applicant-documents.resource';
export { ApplicantSubjectResource } from './lib/resources/applicant-subject-resource';
export { SubjectContext, SUBJECT_ID_PARAM, SUBJECT_NOT_AVAILABLE_MESSAGE, type SubjectIdentity } from './lib/shared/subject-context.service';
export { ApplicantMessages, APPLICANT_LOAD_FAILED_MESSAGE, APPLICANT_SAVE_FAILED_MESSAGE, type ApplicantMessageKind } from './lib/applicant/shared/applicant-messages';
export { MyApplicationsPage, type OpenApplicationIntent } from './lib/applicant/my-applications/my-applications.page';
export {
    ResolveApplicantView,
    FormatApplicationAction,
    FormatApplicationProgress,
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
export { DocumentViewerComponent, type ViewerCitation, type ViewerTab } from './lib/applicant/documents/document-viewer.component';
export { VersionHistoryComponent } from './lib/applicant/documents/version-history.component';
export { EvidenceClient, type EvidenceProviderConfig, type FetchLike, type UploadResult } from './lib/applicant/documents/evidence-client';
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
} from './lib/applicant/documents/document-viewer-model';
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
    LoadCredentialingEngineBase();
    LoadCredentialingApplication();
    LoadCredentialingProgramStudioResource();
    LoadCredentialingPipelineResource();
    LoadCredentialingOrganizationSetupResource();
    LoadCredentialingReviewHomeResource();
    LoadCredentialingApplicantHomeResource();
    LoadCredentialingApplicantStandardsResource();
    LoadCredentialingApplicantDocumentsResource();
    LoadApplicationRecordRedirectForm();
    LoadCredentialingPipelineSummaryWidget();
    LoadCredentialingPendingReviewsWidget();
    LoadCredentialingMyApplicationsWidget();
    LoadCredentialingActiveProgramsWidget();
    LoadCredentialingMissingDocumentsWidget();
}
