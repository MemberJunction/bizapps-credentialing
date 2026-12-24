import { BaseRemotableOperation, LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    GetApplicationDetailOperation,
    PipelineRules,
    StagePlanRules,
    VisitInterviewRules,
    type ApplicationClockPauseView,
    type ApplicationDetail,
    type ApplicationObjectionView,
    type ApplicationStageChangeView,
    type AssessmentTiming,
    type DecisionStatus,
    type DetailAssessmentReviewView,
    type DetailCheckView,
    type DetailContactView,
    type DetailHookRunView,
    type DetailOralBoardStandardView,
    type DetailPanelVoteView,
    type DetailReviewerView,
    type DetailReviewTeamMemberView,
    type DetailReviewTeamView,
    type DetailSiteVisitView,
    type DetailStaffTaskView,
    type GateDocumentItem,
    type GetApplicationDetailInput,
    type ObjectionStatus,
    type SiteVisitFormat,
    type SiteVisitStatus,
    type StagePlan,
    type TeamKind,
    type TeamRole,
    type TeamStatus,
    type VisitInterviewStatus,
    type VisitInterviewTopic,
    type VisitInterviewView,
    type WorkspaceSection,
    type WorkspaceFlag,
    type WorkspaceStandard,
} from '@mj-biz-apps/credentialing-core';
import { AssessmentSessions } from '../assessments/BaseAssessmentSessionProvider.js';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { PanelVotes } from '../panel/PanelVotes.js';
import { ReviewAccess, type ReviewApplicationAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import type { VisitInterviewReading } from '../visits/BaseVisitInterviewProvider.js';
import { ErrorClassName, VisitInterviews } from '../visits/VisitInterviews.js';
import { QuoteSql } from './WorkspaceSupport.js';
import { ApplicantFlagsParams, CountApplicantMessages, ProjectApplicantFlags, type ApplicantFlagRow, type ApplicantMessageRow } from './ApplicantFlags.js';
import { ApplicationScopeSupport, type FollowUpCredentialInfo } from './ApplicationScopeSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { ComputeClockDays, IsoStringOrNull, MillisecondsToDays, ParseDateOrNull, PipelineSeams } from './PipelineSupport.js';
import {
    BuildWorkspaceResponse,
    CITATION_WORKSPACE_FIELDS,
    EXTRACTION_WORKSPACE_FIELDS,
    OpenDiscrepancyParams,
    ProjectOpenDiscrepancyStandards,
    RESPONSE_WORKSPACE_FIELDS,
    type OpenDiscrepancyRow,
    type RawCitationRow,
    type RawExtractionRow,
    type RawResponseRow,
} from './ResponseWorkspaceHelper.js';

interface RawSectionRow {
    ID: string;
    Number: string;
    Name: string;
    Description: string | null;
    Sequence: number;
}
interface RawStandardRow {
    ID: string;
    SectionID: string;
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: string;
    AssessmentTiming: AssessmentTiming | null;
    PassingScore?: number | null;
    RubricID?: string | null;
    IntakeMode: string;
    IsEligibility: boolean;
    IsNewForVersion: boolean;
    EvidenceHint: string | null;
    Sequence: number;
}

interface RawDetailAssessmentResultRow {
    StandardID: string;
    Source: string;
    Score: number | null;
    Passed: boolean | number;
    RecordedAt: Date | string;
}
interface RawSourceRow {
    ID: string;
    Mode: string;
}
interface RawRequirementRow {
    ID: string;
    Name: string;
}
interface RawContactRow {
    ID: string;
    UserID: string;
    ContactRole: string;
    LastInvitedAt: Date | string | null;
    User: string | null;
}
interface RawStageChangeRow {
    ID: string;
    FromStatus: string;
    ToStatus: string;
    ChangedByUserID: string | null;
    ChangedByUser: string | null;
    ChangedAt: Date | string;
    Note: string | null;
}
interface RawPauseRow {
    ID: string;
    Reason: string;
    PausedByUser: string;
    PausedAt: Date | string;
    ResumedByUser: string | null;
    ResumedAt: Date | string | null;
}
interface RawAssignmentRow {
    ID: string;
    ReviewerNumber: number;
    ReviewerUser: string;
    Status: string;
    DueAt: Date | string | null;
    ConflictAttestedAt: Date | string | null;
    ReviewTeamID: string | null;
    Role: TeamRole;
}
interface RawReviewTeamRow {
    ID: string;
    Kind: TeamKind;
    Name: string;
    Status: TeamStatus;
}
interface RawSiteVisitRow {
    ID: string;
    ReviewTeamID: string;
    ReviewTeam: string | null;
    StartsAt: Date | string;
    EndsAt: Date | string;
    Format: SiteVisitFormat;
    Location: string | null;
    Agenda: string | null;
    Status: SiteVisitStatus;
    CompletedAt: Date | string | null;
}
interface RawSiteVisitInterviewRow {
    ID: string;
    ReviewTeamID: string;
    StandardID: string;
    PersonName: string;
    PersonTitle: string | null;
    DueAt: Date | string;
    Status: VisitInterviewStatus;
}
interface RawFrozenLinkRow {
    EvidenceDocumentID: string | null;
    DocumentAttestationID: string | null;
}
interface RawFrozenDocRow {
    ID: string;
    FileName: string;
    DocumentRequirementID: string | null;
    UploadedAt: Date | string;
}
interface RawFrozenAttestationRow {
    ID: string;
    DocumentRequirementID: string;
    AttestedAt: Date | string;
}
interface RawObjectionRow {
    ID: string;
    RaisedByUser: string | null;
    Note: string;
    Status: ObjectionStatus;
    Outcome: string | null;
    ResolvedByUser: string | null;
    ResolvedAt: Date | string | null;
    __mj_CreatedAt: Date | string;
}
interface RawDetailDecisionRow {
    ID: string;
    Status: DecisionStatus;
    ProgramOutcomeID: string | null;
    Outcome: string | null;
    LetterText: string | null;
    EffectiveDate: Date | string | null;
}
interface RawDetailCheckRow {
    ID: string;
    HookRunID: string | null;
    Name: string;
    StageCode: string;
    Result: DetailCheckView['Result'];
    Summary: string | null;
    RecordedAt: Date | string;
    OverriddenAt: Date | string | null;
    OverrideReason: string | null;
}
interface RawDetailHookRunRow {
    ID: string;
    ProgramVersionHookID: string;
    ProgramVersionHook: string | null;
    TriggerKey: string;
    Status: DetailHookRunView['Status'];
    StartedAt: Date | string;
    FinishedAt: Date | string | null;
    Note: string | null;
}
interface RawDetailStaffTaskRow {
    ID: string;
    Name: string;
    Instructions: string | null;
    DueAt: Date | string | null;
    Status: DetailStaffTaskView['Status'];
}

interface VisitInterviewTopicIDs {
    IDs: readonly string[];
    Unavailable: boolean;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetApplicationDetail)
export class GetApplicationDetailServerOperation extends GetApplicationDetailOperation {
    protected override async Authorize(_input: GetApplicationDetailInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetApplicationDetailInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ApplicationDetail> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(access, 'Staff');

        const versionID = EscapeSQLString(access.Version.ID);
        const applicationID = EscapeSQLString(access.Application.ID);
        const subjectID = EscapeSQLString(access.Subject.ID);
        const responsesView = this.view(CredentialingEntity.StandardResponse, provider);
        const appDocsView = this.view(CredentialingEntity.ApplicationDocument, provider);
        const system = SystemUser.Get('Reading program definition for staff application detail');

        const [assessmentReviews, panelVote, plan, scopedStandardIDs, followUpInfo, systemResults, callerResults] = await Promise.all([
            AssessmentSessions.ReviewsForScreen(access.Application.ID, provider),
            PanelVotes.ForStaff({ ApplicationID: access.Application.ID, DecisionMode: access.Version.DecisionMode }, provider),
            StagePlanLoader.ForVersion(access.Version.ID, provider, user),
            ApplicationScopeSupport.LoadScopedStandardIDs(
                access.Application.ID,
                access.Application.Kind ?? 'Initial',
                provider,
            ),
            ApplicationScopeSupport.LoadFollowUpInfo(access.Application, access.Program.ID, provider),
            this.runViews(
                [
                    {
                        EntityName: CredentialingEntity.Section,
                        ExtraFilter: `ProgramVersionID = '${versionID}'`,
                        Fields: ['ID', 'Number', 'Name', 'Description', 'Sequence'],
                        OrderBy: 'Sequence ASC, Number ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ProgramVersionID = '${versionID}'`,
                        Fields: [
                            'ID',
                            'SectionID',
                            'Code',
                            'Statement',
                            'Guidance',
                            'ResponseType',
                            'AssessmentTiming',
                            'PassingScore',
                            'RubricID',
                            'IntakeMode',
                            'IsEligibility',
                            'IsNewForVersion',
                            'EvidenceHint',
                            'Sequence',
                        ],
                        OrderBy: 'Sequence ASC, Code ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ResponseSource,
                        ExtraFilter: `ProgramVersionID = '${versionID}'`,
                        Fields: ['ID', 'Mode'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.DocumentRequirement,
                        ExtraFilter: `ProgramVersionID = '${versionID}'`,
                        Fields: ['ID', 'Name'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    ApplicantFlagsParams(access.Application.ID),
                    OpenDiscrepancyParams(access.Application.ID),
                    // Every message of the application, for the counts of the collapsed conversations staff see (review plan Task 11).
                    {
                        EntityName: CredentialingEntity.ReviewMessage,
                        ExtraFilter: `ApplicationID = '${QuoteSql(access.Application.ID)}'`,
                        Fields: ['StandardID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ProgramVersionHook,
                        ExtraFilter: `ProgramVersionID = '${versionID}' AND HookPoint = 'Gate' AND StageCode = '${QuoteSql(access.Application.Status)}' AND IsBlocking = 1`,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.AssessmentResult,
                        ExtraFilter: `ApplicationID = '${applicationID}' AND IsCurrent = 1`,
                        Fields: ['StandardID', 'Source', 'Score', 'Passed', 'RecordedAt'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    (() => {
                        const appEntity = provider.EntityByName(CredentialingEntity.Application);
                        const stdEntity = provider.EntityByName(CredentialingEntity.Standard);
                        return appEntity && stdEntity
                            ? {
                                  EntityName: 'MJ: Rubric Evaluations',
                                  ExtraFilter:
                                      `SubjectEntityID = '${EscapeSQLString(appEntity.ID)}' ` +
                                      `AND SubjectRecordID = '${applicationID}' ` +
                                      `AND ContextEntityID = '${EscapeSQLString(stdEntity.ID)}' ` +
                                      `AND Status = 'Submitted'`,
                                  Fields: ['ContextRecordID'],
                                  IgnoreMaxRows: true,
                                  SkipTotalRowCount: true,
                                  ResultType: 'simple' as const,
                              }
                            : {
                                  EntityName: 'MJ: Rubric Evaluations',
                                  ExtraFilter: '1 = 0',
                                  Fields: ['ContextRecordID'],
                                  MaxRows: 1,
                                  SkipTotalRowCount: true,
                                  ResultType: 'simple' as const,
                              };
                    })(),
                ],
                provider,
                system,
            ),
            this.runViews(
                [
                    {
                        EntityName: CredentialingEntity.SubjectContact,
                        ExtraFilter: `SubjectID = '${subjectID}'`,
                        Fields: ['ID', 'UserID', 'ContactRole', 'LastInvitedAt', 'User'],
                        OrderBy: 'LastInvitedAt DESC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ApplicationStageChange,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'FromStatus', 'ToStatus', 'ChangedByUserID', 'ChangedByUser', 'ChangedAt', 'Note'],
                        OrderBy: 'ChangedAt ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ApplicationClockPause,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'Reason', 'PausedByUser', 'PausedAt', 'ResumedByUser', 'ResumedAt'],
                        OrderBy: 'PausedAt ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ReviewAssignment,
                        ExtraFilter: `ApplicationID = '${applicationID}' AND Status <> 'Withdrawn'`,
                        Fields: ['ID', 'ReviewerNumber', 'ReviewerUser', 'Status', 'DueAt', 'ConflictAttestedAt', 'ReviewTeamID', 'Role'],
                        OrderBy: 'ReviewerNumber ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.StandardResponse,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: RESPONSE_WORKSPACE_FIELDS,
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ResponseCitation,
                        ExtraFilter: `StandardResponseID IN (SELECT r.ID FROM ${responsesView} r WHERE r.ApplicationID = '${applicationID}')`,
                        Fields: CITATION_WORKSPACE_FIELDS,
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Extraction,
                        ExtraFilter: `SubjectID = '${subjectID}' AND (IsSuperseded = 0 OR ID IN (SELECT TRY_CAST(r.SourceReference AS UNIQUEIDENTIFIER) FROM ${responsesView} r WHERE r.ApplicationID = '${applicationID}' AND r.SourceReference IS NOT NULL))`,
                        Fields: EXTRACTION_WORKSPACE_FIELDS,
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ApplicationDocument,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['EvidenceDocumentID', 'DocumentAttestationID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.EvidenceDocument,
                        ExtraFilter: `ID IN (SELECT ad.EvidenceDocumentID FROM ${appDocsView} ad WHERE ad.ApplicationID = '${applicationID}' AND ad.EvidenceDocumentID IS NOT NULL)`,
                        Fields: ['ID', 'FileName', 'DocumentRequirementID', 'UploadedAt'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.DocumentAttestation,
                        ExtraFilter: `ID IN (SELECT ad.DocumentAttestationID FROM ${appDocsView} ad WHERE ad.ApplicationID = '${applicationID}' AND ad.DocumentAttestationID IS NOT NULL)`,
                        Fields: ['ID', 'DocumentRequirementID', 'AttestedAt'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.CommitteeObjection,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'RaisedByUser', 'Note', 'Status', 'Outcome', 'ResolvedByUser', 'ResolvedAt', '__mj_CreatedAt'],
                        OrderBy: '__mj_CreatedAt ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Decision,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'Status', 'ProgramOutcomeID', 'Outcome', 'LetterText', 'EffectiveDate'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.DecisionCondition,
                        ExtraFilter: `DecisionID IN (SELECT d.ID FROM ${this.view(CredentialingEntity.Decision, provider)} d WHERE d.ApplicationID = '${applicationID}')`,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ProgramOutcome,
                        ExtraFilter: `ProgramID = '${EscapeSQLString(access.Program.ID)}'`,
                        Fields: ['ID', 'RequiresConditions'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ApplicationCheck,
                        ExtraFilter: `ApplicationID = '${applicationID}' AND IsCurrent = 1`,
                        Fields: ['ID', 'HookRunID', 'Name', 'StageCode', 'Result', 'Summary', 'RecordedAt', 'OverriddenAt', 'OverrideReason'],
                        OrderBy: 'RecordedAt DESC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.HookRun,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'ProgramVersionHookID', 'ProgramVersionHook', 'TriggerKey', 'Status', 'StartedAt', 'FinishedAt', 'Note'],
                        OrderBy: 'StartedAt DESC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.StaffTask,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'Name', 'Instructions', 'DueAt', 'Status'],
                        OrderBy: '__mj_CreatedAt DESC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'Kind', 'Name', 'Status'],
                        OrderBy: '__mj_CreatedAt ASC, Name ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.SiteVisit,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'ReviewTeamID', 'ReviewTeam', 'StartsAt', 'EndsAt', 'Format', 'Location', 'Agenda', 'Status', 'CompletedAt'],
                        OrderBy: 'StartsAt ASC, __mj_CreatedAt ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.SiteVisitInterview,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: ['ID', 'ReviewTeamID', 'StandardID', 'PersonName', 'PersonTitle', 'DueAt', 'Status'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                ],
                provider,
                user,
            ),
        ]);

        const rawTeams = (callerResults[17] ?? []) as RawReviewTeamRow[];
        const rawVisitInterviews = (callerResults[19] ?? []) as RawSiteVisitInterviewRow[];
        const needsTopics =
            plan.Enabled.has('Site Visit') && rawTeams.some((t) => t.Kind === 'Site Visit' && t.Status === 'Active');

        const [visitInterviewReadings, interviewTopicIDs] = await Promise.all([
            rawVisitInterviews.length > 0
                ? VisitInterviews.Readings(rawVisitInterviews, provider)
                : Promise.resolve(new Map<string, VisitInterviewReading>()),
            needsTopics ? this.loadVisitInterviewTopicIDs(access.Version.ID, provider) : Promise.resolve<VisitInterviewTopicIDs>({ IDs: [], Unavailable: false }),
        ]);

        const flags = ProjectApplicantFlags((systemResults[4] ?? []) as ApplicantFlagRow[]);
        const flaggedStandards = ProjectOpenDiscrepancyStandards((systemResults[5] ?? []) as OpenDiscrepancyRow[]);
        const messageCounts = CountApplicantMessages((systemResults[6] ?? []) as ApplicantMessageRow[]);
        return this.assembleDetail(
            access,
            plan,
            scopedStandardIDs,
            followUpInfo,
            assessmentReviews,
            panelVote,
            systemResults,
            callerResults,
            flags,
            flaggedStandards,
            messageCounts,
            visitInterviewReadings,
            interviewTopicIDs,
        );
    }

    /** Standards with staff interview questions; `Unavailable` when they could not be read (not when nothing is registered). */
    private async loadVisitInterviewTopicIDs(
        programVersionID: string,
        provider: IMetadataProvider,
    ): Promise<VisitInterviewTopicIDs> {
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            return { IDs: [], Unavailable: false };
        }
        try {
            const ids = await visitProvider.TopicStandardIDs(programVersionID, provider);
            return Array.isArray(ids) ? { IDs: ids, Unavailable: false } : { IDs: [], Unavailable: true };
        } catch (err: unknown) {
            LogError(
                `Reading visit interview topics for program version ${programVersionID} failed (${ErrorClassName(err)}).`,
            );
            return { IDs: [], Unavailable: true };
        }
    }

    private assembleDetail(
        access: ReviewApplicationAccess,
        plan: StagePlan,
        scopedStandardIDs: Set<string> | null,
        followUpInfo: FollowUpCredentialInfo,
        assessmentReviews: DetailAssessmentReviewView[],
        panelVote: DetailPanelVoteView | null,
        systemResults: unknown[][],
        callerResults: unknown[][],
        flags: ReadonlyMap<string, WorkspaceFlag[]>,
        flaggedStandards: ReadonlySet<string>,
        messageCounts: ReadonlyMap<string, number>,
        visitInterviewReadings: ReadonlyMap<string, VisitInterviewReading>,
        interviewTopicIDs: VisitInterviewTopicIDs,
    ): ApplicationDetail {
        const allSections = systemResults[0] as RawSectionRow[];
        const allStandards = systemResults[1] as RawStandardRow[];
        const rawStandards =
            scopedStandardIDs == null
                ? allStandards
                : allStandards.filter((s) => scopedStandardIDs.has(s.ID.toLowerCase()));
        const scopedSectionIDs =
            scopedStandardIDs == null ? null : new Set(rawStandards.map((s) => s.SectionID.toLowerCase()));
        const rawSections =
            scopedSectionIDs == null
                ? allSections
                : allSections.filter((sec) => scopedSectionIDs.has(sec.ID.toLowerCase()));
        const rawSources = systemResults[2] as RawSourceRow[];
        const rawRequirements = systemResults[3] as RawRequirementRow[];

        const rawContacts = callerResults[0] as RawContactRow[];
        const rawStageChanges = callerResults[1] as RawStageChangeRow[];
        const rawPauses = callerResults[2] as RawPauseRow[];
        const rawAssignments = callerResults[3] as RawAssignmentRow[];
        const allResponses = callerResults[4] as RawResponseRow[];
        const rawResponses =
            scopedStandardIDs == null
                ? allResponses
                : allResponses.filter((r) => scopedStandardIDs.has(r.StandardID.toLowerCase()));
        const rawCitations = callerResults[5] as RawCitationRow[];
        const rawExtractions = callerResults[6] as RawExtractionRow[];
        const rawFrozenLinks = callerResults[7] as RawFrozenLinkRow[];
        const rawFrozenDocs = callerResults[8] as RawFrozenDocRow[];
        const rawFrozenAttestations = callerResults[9] as RawFrozenAttestationRow[];
        const rawObjections = callerResults[10] as RawObjectionRow[];
        const rawDecision = (callerResults[11] as RawDetailDecisionRow[])[0] ?? null;
        const rawConditionIDs = callerResults[12] as Array<{ ID: string }>;
        const rawProgramOutcomes = callerResults[13] as Array<{ ID: string; RequiresConditions: boolean | number }>;
        const rawChecks = callerResults[14] as RawDetailCheckRow[];
        const rawHookRuns = callerResults[15] as RawDetailHookRunRow[];
        const rawStaffTasks = callerResults[16] as RawDetailStaffTaskRow[];
        const rawTeams = callerResults[17] as RawReviewTeamRow[];
        const rawSiteVisits = callerResults[18] as RawSiteVisitRow[];
        const rawVisitInterviews = (callerResults[19] ?? []) as RawSiteVisitInterviewRow[];

        const now = PipelineSeams.Now();
        const app = access.Application;
        const clockUntil =
            ParseDateOrNull(app.DecidedAt) ??
            ParseDateOrNull(app.ClosedAt) ??
            ParseDateOrNull(app.WithdrawnAt) ??
            now;
        const pauseIntervals = rawPauses
            .map((p) => ({
                PausedAt: ParseDateOrNull(p.PausedAt),
                ResumedAt: ParseDateOrNull(p.ResumedAt),
            }))
            .filter((p): p is { PausedAt: Date; ResumedAt: Date | null } => p.PausedAt != null);
        const clock = ComputeClockDays(ParseDateOrNull(app.SubmittedAt), clockUntil, pauseIntervals);

        const rawAssessmentResults = (systemResults[8] ?? []) as RawDetailAssessmentResultRow[];
        const assessmentsByStandard = new Map<string, RawDetailAssessmentResultRow>(
            rawAssessmentResults.map((ar) => [ar.StandardID.toLowerCase(), ar]),
        );

        const sections = this.buildSections(
            rawSections,
            rawStandards,
            rawResponses,
            rawCitations,
            rawExtractions,
            flags,
            flaggedStandards,
            messageCounts,
            assessmentsByStandard,
        );
        const assessmentStdIds = new Set(
            rawStandards.filter((st) => st.ResponseType === 'Assessment').map((st) => st.ID.toLowerCase()),
        );
        const confirmedCount = rawResponses.filter(
            (r) =>
                !assessmentStdIds.has(r.StandardID.toLowerCase()) &&
                r.Status === 'Confirmed' &&
                !flaggedStandards.has(r.StandardID.toLowerCase()),
        ).length;

        const contacts: DetailContactView[] = rawContacts
            .map((c) => ({
                SubjectContactID: c.ID,
                UserID: c.UserID,
                Email: (c.User ?? '').trim(),
                ContactRole: c.ContactRole,
                LastInvitedAt: IsoStringOrNull(c.LastInvitedAt),
            }))
            .sort((a, b) => {
                if (a.ContactRole === 'Primary' && b.ContactRole !== 'Primary') return -1;
                if (b.ContactRole === 'Primary' && a.ContactRole !== 'Primary') return 1;
                return a.Email.localeCompare(b.Email);
            });

        const stageHistory: ApplicationStageChangeView[] = rawStageChanges.map((sc) => ({
            StageChangeID: sc.ID,
            FromStatus: sc.FromStatus,
            ToStatus: sc.ToStatus,
            ChangedByName: sc.ChangedByUserID == null ? 'System' : (sc.ChangedByUser ?? 'Staff').trim(),
            ChangedAt: IsoStringOrNull(sc.ChangedAt) ?? '',
            Note: sc.Note ?? null,
        }));

        const pauses: ApplicationClockPauseView[] = rawPauses.map((p) => {
            const pausedAt = ParseDateOrNull(p.PausedAt) ?? now;
            const resumedAt = ParseDateOrNull(p.ResumedAt);
            const end = resumedAt ?? now;
            const pausedDays = MillisecondsToDays(Math.max(0, end.getTime() - pausedAt.getTime()));
            return {
                ClockPauseID: p.ID,
                Reason: p.Reason,
                PausedByName: (p.PausedByUser ?? '').trim(),
                PausedAt: pausedAt.toISOString(),
                ResumedByName: p.ResumedByUser != null ? p.ResumedByUser.trim() : null,
                ResumedAt: resumedAt != null ? resumedAt.toISOString() : null,
                PausedDays: pausedDays,
            };
        });

        const reviewers: DetailReviewerView[] = rawAssignments.map((a) => ({
            ReviewAssignmentID: a.ID,
            ReviewerNumber: a.ReviewerNumber,
            ReviewerName: (a.ReviewerUser ?? '').trim(),
            Status: a.Status,
            DueAt: IsoStringOrNull(a.DueAt),
            ConflictAttestedAt: IsoStringOrNull(a.ConflictAttestedAt),
            ReviewTeamID: a.ReviewTeamID ?? null,
            Role: a.Role,
        }));

        const roleOrder: Readonly<Record<TeamRole, number>> = {
            Chair: 0,
            Member: 1,
            Observer: 2,
            Trainee: 3,
        };
        const membersByTeamID = new Map<string, DetailReviewTeamMemberView[]>();
        for (const a of rawAssignments) {
            if (a.ReviewTeamID == null) continue;
            const key = a.ReviewTeamID.toLowerCase();
            const list = membersByTeamID.get(key) ?? [];
            list.push({
                ReviewAssignmentID: a.ID,
                ReviewerNumber: a.ReviewerNumber,
                ReviewerName: (a.ReviewerUser ?? '').trim(),
                Status: a.Status,
                Role: a.Role,
            });
            membersByTeamID.set(key, list);
        }
        const teams: DetailReviewTeamView[] = rawTeams.map((t) => {
            const members = [...(membersByTeamID.get(t.ID.toLowerCase()) ?? [])].sort(
                (a, b) => roleOrder[a.Role] - roleOrder[b.Role] || a.ReviewerNumber - b.ReviewerNumber,
            );
            return {
                ReviewTeamID: t.ID,
                Kind: t.Kind,
                Name: t.Name,
                Status: t.Status,
                Members: members,
            };
        });

        const teamNameByID = new Map(rawTeams.map((t) => [t.ID.toLowerCase(), t.Name]));
        const siteVisits: DetailSiteVisitView[] = rawSiteVisits.map((v) => ({
            SiteVisitID: v.ID,
            ReviewTeamID: v.ReviewTeamID,
            ReviewTeamName: (v.ReviewTeam ?? '').trim() || teamNameByID.get(v.ReviewTeamID.toLowerCase()) || 'Site Visit Team',
            StartsAt: IsoStringOrNull(v.StartsAt) ?? '',
            EndsAt: IsoStringOrNull(v.EndsAt) ?? '',
            Format: v.Format,
            Location: v.Location ?? null,
            Agenda: v.Agenda ?? null,
            Status: v.Status,
            CompletedAt: IsoStringOrNull(v.CompletedAt),
        }));

        const allStandardOrder = VisitInterviews.StandardOrderMap(allSections, allStandards);
        const standardByID = new Map(allStandards.map((st) => [st.ID.toLowerCase(), st]));
        const visitInterviews: VisitInterviewView[] = rawVisitInterviews
            .map((iv): VisitInterviewView => {
                const reading = visitInterviewReadings.get(iv.ID.toLowerCase()) ?? { State: 'Unknown', AnswersReference: null };
                const dueAt = ParseDateOrNull(iv.DueAt) ?? new Date(Number.NaN);
                const standard = standardByID.get(iv.StandardID.toLowerCase());
                return {
                    SiteVisitInterviewID: iv.ID,
                    ReviewTeamID: iv.ReviewTeamID,
                    StandardID: iv.StandardID,
                    StandardCode: standard?.Code ?? '',
                    StandardStatement: standard?.Statement ?? '',
                    PersonName: iv.PersonName,
                    PersonTitle: iv.PersonTitle ?? null,
                    DueAt: IsoStringOrNull(iv.DueAt) ?? '',
                    Label: VisitInterviewRules.Label({
                        Status: iv.Status,
                        State: reading.State,
                        DueAt: dueAt,
                        Now: now,
                    }),
                };
            })
            .sort((a, b) => VisitInterviews.CompareViews(a, b, allStandardOrder));

        const topicSet = new Set(
            interviewTopicIDs.IDs.filter((id): id is string => typeof id === 'string').map((id) => id.toLowerCase()),
        );
        const visitInterviewTopics: VisitInterviewTopic[] =
            topicSet.size === 0
                ? []
                : VisitInterviews.OrderStandards(rawSections, rawStandards)
                      .filter((st) => st.ResponseType !== 'Assessment' && topicSet.has(st.ID.toLowerCase()))
                      .map((st) => ({
                          StandardID: st.ID,
                          Code: st.Code,
                          Statement: st.Statement,
                      }));

        const reqNameByID = new Map(rawRequirements.map((r) => [r.ID.toLowerCase(), r.Name]));
        const docByID = new Map(rawFrozenDocs.map((d) => [d.ID.toLowerCase(), d]));
        const attByID = new Map(rawFrozenAttestations.map((a) => [a.ID.toLowerCase(), a]));
        const frozenDocuments: GateDocumentItem[] = rawFrozenLinks
            .map((link): GateDocumentItem | null => {
                if (link.EvidenceDocumentID != null) {
                    const doc = docByID.get(link.EvidenceDocumentID.toLowerCase());
                    if (doc == null) return null;
                    const reqName = doc.DocumentRequirementID ? (reqNameByID.get(doc.DocumentRequirementID.toLowerCase()) ?? null) : null;
                    return {
                        Kind: 'Document',
                        RequirementID: doc.DocumentRequirementID,
                        RequirementName: reqName,
                        Title: doc.FileName,
                        Detail: `Uploaded ${IsoStringOrNull(doc.UploadedAt) ?? ''}`,
                        EvidenceDocumentID: doc.ID,
                        DocumentAttestationID: null,
                    };
                }
                if (link.DocumentAttestationID != null) {
                    const att = attByID.get(link.DocumentAttestationID.toLowerCase());
                    if (att == null) return null;
                    const reqName = reqNameByID.get(att.DocumentRequirementID.toLowerCase()) ?? null;
                    return {
                        Kind: 'Attestation',
                        RequirementID: att.DocumentRequirementID,
                        RequirementName: reqName,
                        Title: reqName ?? 'Attestation in lieu',
                        Detail: `Attested ${IsoStringOrNull(att.AttestedAt) ?? ''}`,
                        EvidenceDocumentID: null,
                        DocumentAttestationID: att.ID,
                    };
                }
                return null;
            })
            .filter((item): item is GateDocumentItem => item != null);

        const recordedAttestation =
            app.AttestedAt != null
                ? {
                      OfficerName: app.AttestationOfficerName ?? null,
                      OfficerRole: app.AttestationOfficerRole ?? null,
                      ApprovalDate: IsoStringOrNull(app.AttestationApprovalDate),
                      Accepted: true,
                  }
                : null;

        const objections: ApplicationObjectionView[] = rawObjections.map((o) => ({
            ObjectionID: o.ID,
            RaisedByName: (o.RaisedByUser ?? 'Committee member').trim(),
            Note: o.Note,
            Status: o.Status,
            Outcome: o.Outcome ?? null,
            ResolvedByName: o.ResolvedByUser != null ? o.ResolvedByUser.trim() : null,
            ResolvedAt: IsoStringOrNull(o.ResolvedAt),
            CreatedAt: IsoStringOrNull(o.__mj_CreatedAt) ?? '',
        }));

        const openObjections = objections.filter((o) => o.Status === 'Open').length;
        const windowNow = CommitteeWindow.Now();
        const closesAt = ParseDateOrNull(app.CommitteeWindowClosesAt);
        const windowClosed = closesAt != null && windowNow.getTime() >= closesAt.getTime();
        const requiresExec = plan.Enabled.has('Executive Sign-Off');
        const selectedOutcomeReq =
            rawDecision?.ProgramOutcomeID != null
                ? rawProgramOutcomes.find((o) => UUIDsEqual(o.ID, rawDecision.ProgramOutcomeID))?.RequiresConditions
                : false;
        const canLeaveDraft =
            rawDecision != null &&
            rawDecision.Status === 'Draft' &&
            DecisionRules.CanLeaveDraft({
                ApplicationStatus: app.Status,
                Outcome: rawDecision.Outcome ?? null,
                LetterText: rawDecision.LetterText ?? null,
                EffectiveDate: ParseDateOrNull(rawDecision.EffectiveDate),
                RequiresExecutiveApproval: requiresExec,
                OpenObjections: openObjections,
                WindowClosed: windowClosed,
                WindowClosesAt: closesAt,
                RequiresConditions: selectedOutcomeReq === true || selectedOutcomeReq === 1,
                ConditionCount: rawConditionIDs.length,
            }).Allowed;

        const checks: DetailCheckView[] = rawChecks.map((c) => ({
            ID: c.ID,
            HookRunID: c.HookRunID ?? null,
            Name: c.Name,
            StageCode: c.StageCode,
            Result: c.Result,
            Summary: c.Summary ?? null,
            RecordedAt: IsoStringOrNull(c.RecordedAt) ?? '',
            OverriddenAt: IsoStringOrNull(c.OverriddenAt),
            OverrideReason: c.OverrideReason ?? null,
        }));

        const hookRuns: DetailHookRunView[] = rawHookRuns.map((hr) => ({
            ID: hr.ID,
            HookName: (hr.ProgramVersionHook ?? '').trim(),
            Status: hr.Status,
            StartedAt: IsoStringOrNull(hr.StartedAt) ?? '',
            FinishedAt: IsoStringOrNull(hr.FinishedAt),
            Note: hr.Note ?? null,
        }));

        const blockingStageGates = (systemResults[7] ?? []) as Array<{ ID: string }>;
        let hasMissingGateRun = false;
        if (blockingStageGates.length > 0) {
            const latestEntry = [...rawStageChanges].reverse().find((sc) => sc.ToStatus === app.Status);
            if (latestEntry != null) {
                const expectedKey = `stage-change:${latestEntry.ID}`.toLowerCase();
                const ranHookIDs = new Set(
                    rawHookRuns
                        .filter((hr) => (hr.TriggerKey ?? '').toLowerCase() === expectedKey)
                        .map((hr) => hr.ProgramVersionHookID.toLowerCase()),
                );
                hasMissingGateRun = blockingStageGates.some((g) => !ranHookIDs.has(g.ID.toLowerCase()));
            }
        }

        const staffTasks: DetailStaffTaskView[] = rawStaffTasks.map((st) => ({
            ID: st.ID,
            Name: st.Name,
            Instructions: st.Instructions ?? null,
            DueAt: IsoStringOrNull(st.DueAt),
            Status: st.Status,
        }));

        const oralBoardRawStds = rawStandards.filter(
            (st) => st.ResponseType === 'Assessment' && st.AssessmentTiming === 'During Review' && st.RubricID != null,
        );
        const oralBoardEvalCountByStd = new Map<string, number>();
        for (const ev of (systemResults[9] ?? []) as Array<{ ContextRecordID: string | null }>) {
            if (ev.ContextRecordID == null) continue;
            const key = ev.ContextRecordID.toLowerCase();
            oralBoardEvalCountByStd.set(key, (oralBoardEvalCountByStd.get(key) ?? 0) + 1);
        }
        const oralBoardStandards: DetailOralBoardStandardView[] = oralBoardRawStds.map((st) => {
            const ar = assessmentsByStandard.get(st.ID.toLowerCase()) ?? null;
            return {
                StandardID: st.ID,
                Code: st.Code,
                Statement: st.Statement,
                RubricID: st.RubricID!,
                PassingScore: st.PassingScore != null ? Number(st.PassingScore) : null,
                SubmittedEvaluationCount: oralBoardEvalCountByStd.get(st.ID.toLowerCase()) ?? 0,
                Status: ar == null ? 'Pending' : Boolean(ar.Passed) ? 'Passed' : 'Failed',
                Score: ar?.Score != null ? Number(ar.Score) : null,
                Source: ar?.Source ?? null,
            };
        });

        const nextStage =
            app.Status === 'Submitted' ||
            app.Status === 'Screening' ||
            app.Status === 'In Review' ||
            app.Status === 'Site Visit' ||
            app.Status === 'Team Report' ||
            app.Status === 'Response to Report'
                ? StagePlanRules.Next(
                      app.Status,
                      plan,
                      app.Kind ?? 'Initial',
                      Boolean(plan.FollowUpRequiresCommittee),
                  )
                : null;

        return {
            Application: {
                ApplicationID: app.ID,
                SubjectID: access.Subject.ID,
                SubjectName: access.Subject.DisplayName,
                SubjectType: access.Subject.SubjectType,
                ProgramID: access.Program.ID,
                ProgramName: access.Program.Name,
                VersionLabel: access.Version.Label,
                OrganizationName: access.Program.AccreditingOrganization,
                SubjectNoun: access.Program.SubjectNoun,
                Status: app.Status,
                Kind: app.Kind ?? 'Initial',
                IsRenewal: Boolean(app.IsRenewal),
                FollowUpBanner: followUpInfo.Banner,
                FollowUpRequiresCommittee: Boolean(plan.FollowUpRequiresCommittee),
                IsHistorical: Boolean(app.IsHistorical),
                SubmittedAt: IsoStringOrNull(app.SubmittedAt),
                StageEnteredAt: IsoStringOrNull(app.StageEnteredAt),
                CommitteeWindowClosesAt: IsoStringOrNull(app.CommitteeWindowClosesAt),
                DecidedAt: IsoStringOrNull(app.DecidedAt),
                ClosedAt: IsoStringOrNull(app.ClosedAt),
                WithdrawnAt: IsoStringOrNull(app.WithdrawnAt),
                WithdrawalReason: app.WithdrawalReason ?? null,
                SubmissionDispatchNote: app.SubmissionDispatchNote ?? null,
                RequiresScreening: plan.Enabled.has('Screening'),
                RequiresExecutiveApproval: requiresExec,
                RequiresGoverningBodyAttestation: Boolean(access.Version.RequiresGoverningBodyAttestation),
                SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                OralBoardEnabled: oralBoardRawStds.length > 0,
                RunningDays: clock.RunningDays,
                PausedDays: clock.PausedDays,
                ReviewersTarget: access.Version.PeerReviewerCount,
                ConfirmedCount: confirmedCount,
                StandardCount: rawStandards.filter((st) => st.ResponseType !== 'Assessment').length,
                CanPrefill: rawSources.some((s) => s.Mode === 'Prefill Only' || s.Mode === 'Both'),
                PrimaryAction: PipelineRules.PrimaryAction(app.Status, {
                    ReviewersAssigned: rawAssignments.length,
                    ReviewersTarget: access.Version.PeerReviewerCount,
                    DecisionStatus: rawDecision?.Status ?? null,
                    CanLeaveDraft: canLeaveDraft,
                    RequiresExecutiveApproval: requiresExec,
                    NextStage: nextStage,
                }),
                RecordedAttestation: recordedAttestation,
                AttestationStatement: app.AttestationStatement ?? null,
                FrozenDocuments: frozenDocuments,
            },
            Contacts: contacts,
            StageHistory: stageHistory,
            Pauses: pauses,
            Reviewers: reviewers,
            Teams: teams,
            SiteVisits: siteVisits,
            VisitInterviews: visitInterviews,
            VisitInterviewTopics: visitInterviewTopics,
            VisitInterviewTopicsUnavailable: interviewTopicIDs.Unavailable,
            Objections: objections,
            Sections: sections,
            Checks: checks,
            HookRuns: hookRuns,
            StaffTasks: staffTasks,
            HasMissingGateRun: hasMissingGateRun,
            OralBoardStandards: oralBoardStandards,
            AssessmentReviews: assessmentReviews,
            PanelVote: panelVote,
        };
    }

    private buildSections(
        rawSections: readonly RawSectionRow[],
        rawStandards: readonly RawStandardRow[],
        rawResponses: readonly RawResponseRow[],
        rawCitations: readonly RawCitationRow[],
        rawExtractions: readonly RawExtractionRow[],
        flags: ReadonlyMap<string, WorkspaceFlag[]>,
        flaggedStandards: ReadonlySet<string>,
        messageCounts: ReadonlyMap<string, number>,
        assessmentsByStandard: ReadonlyMap<string, RawDetailAssessmentResultRow>,
    ): WorkspaceSection[] {
        const responsesByStandard = new Map(rawResponses.map((r) => [r.StandardID.toLowerCase(), r]));
        const citationsByResponse = new Map<string, RawCitationRow[]>();
        for (const c of rawCitations) {
            const key = c.StandardResponseID.toLowerCase();
            const list = citationsByResponse.get(key) ?? [];
            list.push(c);
            citationsByResponse.set(key, list);
        }
        const extractionsById = new Map(rawExtractions.map((ex) => [ex.ID.toLowerCase(), ex]));
        const standardsBySection = new Map<string, RawStandardRow[]>();
        for (const st of rawStandards) {
            const key = st.SectionID.toLowerCase();
            const list = standardsBySection.get(key) ?? [];
            list.push(st);
            standardsBySection.set(key, list);
        }

        const withOrder = rawSections.map((sec) => {
            const sectionStandards = [...(standardsBySection.get(sec.ID.toLowerCase()) ?? [])].sort((a, b) => {
                if (Boolean(a.IsEligibility) !== Boolean(b.IsEligibility)) {
                    return a.IsEligibility ? -1 : 1;
                }
                return a.Sequence - b.Sequence || a.Code.localeCompare(b.Code);
            });
            const hasEligibility = sectionStandards.some((st) => Boolean(st.IsEligibility));
            const standards: WorkspaceStandard[] = sectionStandards.map((st) => {
                const resp = responsesByStandard.get(st.ID.toLowerCase());
                const citations = resp ? (citationsByResponse.get(resp.ID.toLowerCase()) ?? []) : [];
                const ar = assessmentsByStandard.get(st.ID.toLowerCase()) ?? null;
                return {
                    StandardID: st.ID,
                    Code: st.Code,
                    Statement: st.Statement,
                    Guidance: st.Guidance ?? null,
                    ResponseType: st.ResponseType,
                    IntakeMode: st.IntakeMode,
                    IsEligibility: Boolean(st.IsEligibility),
                    IsNewForVersion: Boolean(st.IsNewForVersion),
                    EvidenceHint: st.EvidenceHint ?? null,
                    Response: resp
                        ? BuildWorkspaceResponse(resp, citations, extractionsById, flaggedStandards.has(st.ID.toLowerCase()))
                        : {
                              ResponseID: '',
                              Status: 'Empty',
                              ResponseText: null,
                              SelfAssessment: null,
                              AuthorType: 'Human',
                              ConfirmedByName: null,
                              ConfirmedAt: null,
                              UpdatedAt: '',
                              SourceType: null,
                              SourceLabel: null,
                              SourceRetrievedAt: null,
                              IsStale: false,
                              ReopenReason: null,
                              Explanation: null,
                              Citations: [],
                          },
                    Assessment:
                        st.ResponseType === 'Assessment'
                            ? {
                                  Timing: st.AssessmentTiming ?? 'Before Submission',
                                  Status: ar == null ? 'Pending' : Boolean(ar.Passed) ? 'Passed' : 'Failed',
                                  Source: ar?.Source ?? null,
                                  RecordedAt: IsoStringOrNull(ar?.RecordedAt),
                                  Score: ar?.Score != null ? Number(ar.Score) : null,
                                  Session: null,
                              }
                            : null,
                    Flags: flags.get(st.ID.toLowerCase()) ?? [],
                    MessageCount: messageCounts.get(st.ID.toLowerCase()) ?? 0,
                };
            });
            return {
                Section: {
                    SectionID: sec.ID,
                    Number: sec.Number,
                    Name: sec.Name,
                    Description: sec.Description ?? null,
                    Standards: standards,
                },
                HasEligibility: hasEligibility,
                Sequence: sec.Sequence,
                Number: sec.Number,
            };
        });

        withOrder.sort((a, b) => {
            if (a.HasEligibility !== b.HasEligibility) {
                return a.HasEligibility ? -1 : 1;
            }
            return a.Sequence - b.Sequence || a.Number.localeCompare(b.Number);
        });
        return withOrder.map((entry) => entry.Section);
    }

    private async runViews(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo): Promise<unknown[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load application detail.');
        }
        return results.map((r) => r.Results ?? []);
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetApplicationDetail needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
