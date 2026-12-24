/**
 * Server body of `Credentialing.GetApplicationWorkspace`: authorizes the caller with
 * `SubjectAccess.Application`, reads the version's sections, standards, and response sources as the
 * system user in one `RunViews` batch (Decision 3), reads the application's responses, citations,
 * and extractions as the caller in one `RunViews` batch, and projects only the applicant-safe
 * read-model fields.
 */
import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetApplicationWorkspaceOperation,
    NOT_FOUND_REASON,
    type ApplicationWorkspace,
    AssessmentRules,
    type AssessmentSessionState,
    type AssessmentTiming,
    type GetApplicationWorkspaceInput,
    type WorkspaceAssessmentState,
    type WorkspaceSection,
    type WorkspaceFlag,
    type WorkspaceStandard,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { AssessmentSessions } from '../assessments/BaseAssessmentSessionProvider.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ApplicantFlagsParams, ApplicantMessageCountParams, CountApplicantMessages, ProjectApplicantFlags, type ApplicantFlagRow, type ApplicantMessageRow } from './ApplicantFlags.js';
import { ApplicationScopeSupport } from './ApplicationScopeSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RenewalBanners } from './RenewalBanners.js';
import {
    BuildWorkspaceResponse,
    CITATION_WORKSPACE_FIELDS,
    EXTRACTION_WORKSPACE_FIELDS,
    OpenDiscrepancyParams,
    ProjectOpenDiscrepancyStandards,
    RESPONSE_WORKSPACE_FIELDS,
    ToIsoString,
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
    IntakeMode: string;
    IsEligibility: boolean;
    IsNewForVersion: boolean;
    EvidenceHint: string | null;
    Sequence: number;
}

interface RawAssessmentResultRow {
    StandardID: string;
    Source: string;
    Score: number | null;
    Passed: boolean | number;
    RecordedAt: Date | string;
}

interface RawVersionRow {
    ID: string;
    Label: string;
    RequiresGoverningBodyAttestation: boolean;
    AutoCarryForwardOnRenewal: boolean;
}

interface RawProgramRow {
    ID: string;
    Name: string;
    AccreditingOrganization: string;
    SubjectNoun: string;
}

interface RawResponseSourceRow {
    ID: string;
}

const STANDARD_RESPONSES_VIEW = '[__mj_BizAppsCredentialing].[vwStandardResponses]';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetApplicationWorkspace)
export class GetApplicationWorkspaceServerOperation extends GetApplicationWorkspaceOperation {
    protected override async Authorize(_input: GetApplicationWorkspaceInput, user: UserInfo): Promise<boolean> {
        return (
            OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE) ||
            OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)
        );
    }

    protected override async InternalExecute(
        input: GetApplicationWorkspaceInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ApplicationWorkspace> {
        const application = await SubjectAccess.OwnedApplication(input.ApplicationID, provider, user);
        const versionID = EscapeSQLString(application.ProgramVersionID);
        const applicationID = EscapeSQLString(application.ID);
        const subjectID = EscapeSQLString(application.SubjectID);

        const system = SystemUser.Get('Reading program sections and standards for an application workspace');
        const [systemResults, callerResults] = await Promise.all([
            this.runViews(
                [
                    {
                        EntityName: CredentialingEntity.ProgramVersion,
                        ExtraFilter: `ID = '${versionID}'`,
                        Fields: ['ID', 'Label', 'RequiresGoverningBodyAttestation', 'AutoCarryForwardOnRenewal'],
                        ResultType: 'simple',
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                    },
                    {
                        EntityName: CredentialingEntity.Program,
                        ExtraFilter: `ID IN (SELECT v.ProgramID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] v WHERE v.ID = '${versionID}')`,
                        Fields: ['ID', 'Name', 'AccreditingOrganization', 'SubjectNoun'],
                        ResultType: 'simple',
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                    },
                    {
                        EntityName: CredentialingEntity.Section,
                        ExtraFilter: `ProgramVersionID = '${versionID}'`,
                        Fields: ['ID', 'Number', 'Name', 'Description', 'Sequence'],
                        OrderBy: 'Sequence ASC, Number ASC',
                        ResultType: 'simple',
                        SkipTotalRowCount: true,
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
                            'IntakeMode',
                            'IsEligibility',
                            'IsNewForVersion',
                            'EvidenceHint',
                            'Sequence',
                        ],
                        OrderBy: 'Sequence ASC, Code ASC',
                        ResultType: 'simple',
                        SkipTotalRowCount: true,
                    },
                    {
                        EntityName: CredentialingEntity.ResponseSource,
                        ExtraFilter: `ProgramVersionID = '${versionID}' AND Status = 'Active' AND Mode IN ('Prefill Only', 'Both')`,
                        Fields: ['ID'],
                        ResultType: 'simple',
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                    },
                    // The applicant-visible flags (board-action flags; review plan Task 8): applicants hold no
                    // permission on review data, so they are read as the system user, by this application only.
                    ApplicantFlagsParams(application.ID),
                    // Open discrepancies flip a Confirmed response to Flagged without exposing any discrepancy details.
                    OpenDiscrepancyParams(application.ID),
                    // The applicant-visible messages, for the collapsed conversations' counts (review plan Task 11).
                    ApplicantMessageCountParams(application.ID),
                    // Current assessment results (Score is withheld until the application is Decided/Closed).
                    {
                        EntityName: CredentialingEntity.AssessmentResult,
                        ExtraFilter: `ApplicationID = '${applicationID}' AND IsCurrent = 1`,
                        Fields: ['StandardID', 'Source', 'Score', 'Passed', 'RecordedAt'],
                        ResultType: 'simple',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                    },
                ],
                provider,
                system,
            ),
            this.runViews(
                [
                    {
                        EntityName: CredentialingEntity.StandardResponse,
                        ExtraFilter: `ApplicationID = '${applicationID}'`,
                        Fields: RESPONSE_WORKSPACE_FIELDS,
                        ResultType: 'simple',
                        SkipTotalRowCount: true,
                    },
                    {
                        EntityName: CredentialingEntity.ResponseCitation,
                        ExtraFilter: `StandardResponseID IN (SELECT r.ID FROM ${STANDARD_RESPONSES_VIEW} r WHERE r.ApplicationID = '${applicationID}')`,
                        Fields: CITATION_WORKSPACE_FIELDS,
                        ResultType: 'simple',
                        SkipTotalRowCount: true,
                    },
                    {
                        EntityName: CredentialingEntity.Extraction,
                        ExtraFilter: `SubjectID = '${subjectID}' AND (IsSuperseded = 0 OR ID IN (SELECT TRY_CAST(r.SourceReference AS UNIQUEIDENTIFIER) FROM ${STANDARD_RESPONSES_VIEW} r WHERE r.ApplicationID = '${applicationID}' AND r.SourceReference IS NOT NULL))`,
                        Fields: EXTRACTION_WORKSPACE_FIELDS,
                        ResultType: 'simple',
                        SkipTotalRowCount: true,
                    },
                ],
                provider,
                user,
            ),
        ]);

        const version = (systemResults[0] as RawVersionRow[])[0];
        const program = (systemResults[1] as RawProgramRow[])[0];
        if (version == null || program == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const allSections = (systemResults[2] ?? []) as RawSectionRow[];
        const allStandards = (systemResults[3] ?? []) as RawStandardRow[];
        const scopedStandardIDs = await ApplicationScopeSupport.LoadScopedStandardIDs(
            application.ID,
            application.Kind ?? 'Initial',
            provider,
        );
        const rawStandards =
            scopedStandardIDs == null
                ? allStandards
                : allStandards.filter((st) => scopedStandardIDs.has(st.ID.toLowerCase()));
        const scopedSectionIDs =
            scopedStandardIDs == null ? null : new Set(rawStandards.map((st) => st.SectionID.toLowerCase()));
        const rawSections =
            scopedSectionIDs == null
                ? allSections
                : allSections.filter((sec) => scopedSectionIDs.has(sec.ID.toLowerCase()));
        const rawSources = (systemResults[4] ?? []) as RawResponseSourceRow[];
        const flags = ProjectApplicantFlags((systemResults[5] ?? []) as ApplicantFlagRow[]);
        const flaggedStandards = ProjectOpenDiscrepancyStandards((systemResults[6] ?? []) as OpenDiscrepancyRow[]);
        const messageCounts = CountApplicantMessages((systemResults[7] ?? []) as ApplicantMessageRow[]);
        const rawAssessmentResults = (systemResults[8] ?? []) as RawAssessmentResultRow[];
        const allResponses = (callerResults[0] ?? []) as RawResponseRow[];
        const rawResponses =
            scopedStandardIDs == null
                ? allResponses
                : allResponses.filter((r) => scopedStandardIDs.has(r.StandardID.toLowerCase()));
        const rawCitations = (callerResults[1] ?? []) as RawCitationRow[];
        const rawExtractions = (callerResults[2] ?? []) as RawExtractionRow[];

        // A first application reads nothing more; a renewal or follow-up reads its banner in one batch.
        const [banners, followUpInfo, sessions] = await Promise.all([
            RenewalBanners.For(
                [{ ID: application.ID, SubjectID: application.SubjectID, ProgramVersionID: application.ProgramVersionID, CycleID: application.CycleID, Status: application.Status, CreatedAt: application.__mj_CreatedAt }],
                provider,
            ),
            ApplicationScopeSupport.LoadFollowUpInfo(application, program.ID, provider),
            rawStandards.some((st) => st.ResponseType === 'Assessment')
                ? AssessmentSessions.StatesForScreen(application.ID, provider)
                : new Map<string, AssessmentSessionState>(),
        ]);
        return this.assembleWorkspace(
            banners.get(application.ID.toLowerCase()) ?? null,
            followUpInfo.Banner,
            application,
            version,
            program,
            rawSections,
            rawStandards,
            rawSources,
            rawResponses,
            rawCitations,
            rawExtractions,
            flags,
            flaggedStandards,
            messageCounts,
            rawAssessmentResults,
            sessions,
        );
    }

    private assembleWorkspace(
        renewalBanner: string | null,
        followUpBanner: string | null,
        application: mjBizAppsCredentialingApplicationEntity,
        version: RawVersionRow,
        program: RawProgramRow,
        rawSections: RawSectionRow[],
        rawStandards: RawStandardRow[],
        rawSources: RawResponseSourceRow[],
        rawResponses: RawResponseRow[],
        rawCitations: RawCitationRow[],
        rawExtractions: RawExtractionRow[],
        flags: ReadonlyMap<string, WorkspaceFlag[]>,
        flaggedStandards: ReadonlySet<string>,
        messageCounts: ReadonlyMap<string, number>,
        rawAssessmentResults: readonly RawAssessmentResultRow[],
        sessions: ReadonlyMap<string, AssessmentSessionState>,
    ): ApplicationWorkspace {
        const assessmentsByStandard = new Map<string, RawAssessmentResultRow>(
            rawAssessmentResults.map((ar) => [ar.StandardID.toLowerCase(), ar]),
        );
        const canSeeScore = application.Status === 'Decided' || application.Status === 'Closed';
        const assessmentStdIds = new Set(
            rawStandards.filter((st) => st.ResponseType === 'Assessment').map((st) => st.ID.toLowerCase()),
        );
        const responsesByStandard = new Map<string, RawResponseRow>();
        let confirmedCount = 0;
        for (const r of rawResponses) {
            responsesByStandard.set(r.StandardID.toLowerCase(), r);
            if (
                !assessmentStdIds.has(r.StandardID.toLowerCase()) &&
                r.Status === 'Confirmed' &&
                !flaggedStandards.has(r.StandardID.toLowerCase())
            ) {
                confirmedCount += 1;
            }
        }

        const citationsByResponse = new Map<string, RawCitationRow[]>();
        for (const c of rawCitations) {
            const key = c.StandardResponseID.toLowerCase();
            const list = citationsByResponse.get(key) ?? [];
            list.push(c);
            citationsByResponse.set(key, list);
        }

        const extractionsById = new Map<string, RawExtractionRow>();
        for (const ex of rawExtractions) {
            extractionsById.set(ex.ID.toLowerCase(), ex);
        }

        const standardsBySection = new Map<string, RawStandardRow[]>();
        for (const st of rawStandards) {
            const key = st.SectionID.toLowerCase();
            const list = standardsBySection.get(key) ?? [];
            list.push(st);
            standardsBySection.set(key, list);
        }

        const sectionsWithOrder = rawSections.map((sec) => {
            const sectionStandards = [...(standardsBySection.get(sec.ID.toLowerCase()) ?? [])].sort((a, b) => {
                if (Boolean(a.IsEligibility) !== Boolean(b.IsEligibility)) {
                    return a.IsEligibility ? -1 : 1;
                }
                return a.Sequence - b.Sequence || a.Code.localeCompare(b.Code);
            });
            const hasEligibility = sectionStandards.some((st) => Boolean(st.IsEligibility));
            const mappedStandards: WorkspaceStandard[] = sectionStandards.map((st) =>
                this.projectStandard(
                    st,
                    responsesByStandard.get(st.ID.toLowerCase()),
                    citationsByResponse,
                    extractionsById,
                    flags.get(st.ID.toLowerCase()) ?? [],
                    flaggedStandards.has(st.ID.toLowerCase()),
                    messageCounts.get(st.ID.toLowerCase()) ?? 0,
                    assessmentsByStandard.get(st.ID.toLowerCase()) ?? null,
                    canSeeScore,
                    this.sessionFor(st, application, assessmentsByStandard.has(st.ID.toLowerCase()), sessions),
                ),
            );
            const workspaceSection: WorkspaceSection = {
                SectionID: sec.ID,
                Number: sec.Number,
                Name: sec.Name,
                Description: sec.Description ?? null,
                Standards: mappedStandards,
            };
            return { Section: workspaceSection, HasEligibility: hasEligibility, Sequence: sec.Sequence, Number: sec.Number };
        });

        sectionsWithOrder.sort((a, b) => {
            if (a.HasEligibility !== b.HasEligibility) {
                return a.HasEligibility ? -1 : 1;
            }
            return a.Sequence - b.Sequence || a.Number.localeCompare(b.Number);
        });

        // A renewal on a carry-forward version is drafted from the prior application even with no binding (Task 15).
        const canPrefill = rawSources.length > 0 || (Boolean(application.IsRenewal) && Boolean(version.AutoCarryForwardOnRenewal));

        const answerableCount = rawStandards.filter((st) => st.ResponseType !== 'Assessment').length;
        return {
            Application: {
                ApplicationID: application.ID,
                SubjectID: application.SubjectID,
                ProgramName: program.Name,
                VersionLabel: version.Label,
                OrganizationName: program.AccreditingOrganization,
                SubjectNoun: program.SubjectNoun,
                Status: application.Status,
                SubmittedAt: ToIsoString(application.SubmittedAt),
                ConfirmedCount: confirmedCount,
                StandardCount: answerableCount,
                IsRenewal: Boolean(application.IsRenewal),
                Kind: application.Kind ?? 'Initial',
                RenewalBanner: renewalBanner,
                FollowUpBanner: followUpBanner,
                RequiresGoverningBodyAttestation: Boolean(version.RequiresGoverningBodyAttestation),
                WithdrawalReason: application.WithdrawalReason ?? null,
                CanPrefill: canPrefill,
            },
            Sections: sectionsWithOrder.map((entry) => entry.Section),
            ApplicationMessageCount: messageCounts.get('') ?? 0,
        };
    }

    private sessionFor(
        st: RawStandardRow,
        application: mjBizAppsCredentialingApplicationEntity,
        hasResult: boolean,
        sessions: ReadonlyMap<string, AssessmentSessionState>,
    ): AssessmentSessionState | null {
        const allowed = AssessmentRules.CanTake({
            ApplicationStatus: application.Status,
            IsHistorical: Boolean(application.IsHistorical),
            Timing: st.AssessmentTiming ?? 'Before Submission',
            HasResult: hasResult,
        });
        return allowed.Allowed ? (sessions.get(st.ID.toLowerCase()) ?? null) : null;
    }

    private projectStandard(
        st: RawStandardRow,
        resp: RawResponseRow | undefined,
        citationsByResponse: ReadonlyMap<string, RawCitationRow[]>,
        extractionsById: ReadonlyMap<string, RawExtractionRow>,
        flags: WorkspaceFlag[],
        hasOpenDiscrepancy: boolean,
        messageCount: number,
        assessmentResult: RawAssessmentResultRow | null,
        canSeeScore: boolean,
        session: AssessmentSessionState | null,
    ): WorkspaceStandard {
        const respCitations = resp ? (citationsByResponse.get(resp.ID.toLowerCase()) ?? []) : [];
        const response: WorkspaceStandard['Response'] = resp
            ? BuildWorkspaceResponse(resp, respCitations, extractionsById, hasOpenDiscrepancy)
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
              };

        let assessment: WorkspaceAssessmentState | null = null;
        if (st.ResponseType === 'Assessment') {
            assessment = {
                Timing: st.AssessmentTiming ?? 'Before Submission',
                Status: assessmentResult == null ? 'Pending' : Boolean(assessmentResult.Passed) ? 'Passed' : 'Failed',
                Source: assessmentResult?.Source ?? null,
                RecordedAt: ToIsoString(assessmentResult?.RecordedAt),
                Score: canSeeScore && assessmentResult?.Score != null ? Number(assessmentResult.Score) : null,
                Session: session,
            };
        }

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
            Response: response,
            Assessment: assessment,
            Flags: flags,
            MessageCount: messageCount,
        };
    }

    private async runViews(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo): Promise<unknown[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load application workspace.');
        }
        return results.map((r) => r.Results ?? []);
    }
}
