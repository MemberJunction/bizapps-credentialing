import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    GetTeamReportOperation,
    NOT_FOUND_REASON,
    TeamReportRules,
    type GetTeamReportInput,
    type GetTeamReportOutput,
    type ObservationLane,
    type StagePlan,
    type TeamKind,
    type TeamReportAvailableObservation,
    type TeamReportFindingForApplicant,
    type TeamReportFindingForStaff,
    type TeamReportForApplicant,
    type TeamReportForReviewer,
    type TeamReportForStaff,
    type TeamReportStatus,
    type TeamStatus,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess, type ReviewApplicationAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, ParseDateOrNull } from './PipelineSupport.js';
import { TeamReportSupport } from './TeamReportSupport.js';

interface RawReportRow {
    ID: string;
    ReviewTeamID: string;
    Body: string;
    Status: TeamReportStatus;
    SubmittedByUser: string | null;
    SubmittedAt: Date | string | null;
    ReleasedByUser: string | null;
    ReleasedAt: Date | string | null;
    __mj_CreatedAt: Date | string;
}

interface RawFindingRow {
    TeamReportID: string;
    ReviewObservationID: string;
    Sequence: number;
}

interface RawResponseRow {
    ID: string;
    TeamReportID: string;
    Body: string;
    SubmittedByUser: string | null;
    SubmittedAt: Date | string;
}

interface RawResponseDocLinkRow {
    ReportResponseID: string | null;
    EvidenceDocumentID: string | null;
}

interface RawDocNameRow {
    ID: string;
    FileName: string;
}

interface RawObservationSummaryRow {
    ID: string;
    StandardID: string | null;
    Body: string;
    Severity: string;
    Lane: ObservationLane;
}

interface RawTeamRow {
    ID: string;
    Kind: TeamKind;
    Name: string;
    Status: TeamStatus;
}

interface RawStandardRow {
    ID: string;
    Code: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetTeamReport)
export class GetTeamReportServerOperation extends GetTeamReportOperation {
    protected override async Authorize(_input: GetTeamReportInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetTeamReportInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetTeamReportOutput> {
        if (input.ApplicationID == null || !IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        const standing = ReviewAccess.Require(access, 'Staff', 'Applicant', 'Reviewer');
        const plan = await StagePlanLoader.ForApplication(access.Application, provider, user);
        const system = SystemUser.Get('Loading team report projection');
        const appSql = EscapeSQLString(access.Application.ID);
        const verSql = EscapeSQLString(access.Version.ID);

        const batchResults = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.TeamReport,
                    ExtraFilter: `ApplicationID = '${appSql}'`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: [
                        'ID',
                        'ReviewTeamID',
                        'Body',
                        'Status',
                        'SubmittedByUser',
                        'SubmittedAt',
                        'ReleasedByUser',
                        'ReleasedAt',
                        '__mj_CreatedAt',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReportResponse,
                    ExtraFilter: `ApplicationID = '${appSql}'`,
                    Fields: ['ID', 'TeamReportID', 'Body', 'SubmittedByUser', 'SubmittedAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ApplicationDocument,
                    ExtraFilter: `ApplicationID = '${appSql}' AND ReportResponseID IS NOT NULL AND EvidenceDocumentID IS NOT NULL`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: ['ReportResponseID', 'EvidenceDocumentID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${verSql}'`,
                    Fields: ['ID', 'Code'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        const failed = batchResults.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Loading team report data failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }

        const reports = (batchResults[0].Results ?? []) as RawReportRow[];
        const responses = (batchResults[1].Results ?? []) as RawResponseRow[];
        const responseLinks = (batchResults[2].Results ?? []) as RawResponseDocLinkRow[];
        const standards = (batchResults[3].Results ?? []) as RawStandardRow[];
        const standardCodeByID = new Map(standards.map((s) => [s.ID.toLowerCase(), s.Code]));

        const docNamesByResponseID = await this.loadResponseDocumentNames(responseLinks, provider, system);

        if (standing.Audience === 'Applicant') {
            return this.buildApplicantOutput(
                access,
                plan,
                reports,
                responses,
                docNamesByResponseID,
                standardCodeByID,
                provider,
                system,
            );
        }

        if (standing.Audience === 'Reviewer') {
            return this.buildReviewerOutput(
                access,
                standing.Assignment.ReviewTeamID,
                standing.Assignment.Role,
                reports,
                responses,
                docNamesByResponseID,
                provider,
                system,
            );
        }

        return this.buildStaffOutput(
            access,
            plan,
            reports,
            responses,
            docNamesByResponseID,
            standardCodeByID,
            provider,
            system,
        );
    }

    private async buildApplicantOutput(
        access: ReviewApplicationAccess,
        plan: StagePlan,
        reports: readonly RawReportRow[],
        responses: readonly RawResponseRow[],
        docNamesByResponseID: ReadonlyMap<string, string[]>,
        standardCodeByID: ReadonlyMap<string, string>,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<GetTeamReportOutput> {
        const released = reports.find((r) => r.Status === 'Released') ?? null;
        if (released == null) {
            return {
                Audience: 'Applicant',
                ApplicationStatus: access.Application.Status,
                CanRespond: false,
                Report: null,
            };
        }

        const findings = await this.loadFindingsForReports([released.ID], provider, system);
        const obsIDs = findings.map((f) => f.ReviewObservationID);
        const obsByID = await this.loadIncludedObservations(obsIDs, provider, system);
        const projectedFindings: TeamReportFindingForApplicant[] = findings
            .map((f): TeamReportFindingForApplicant | null => {
                const obs = obsByID.get(f.ReviewObservationID.toLowerCase());
                if (obs == null) return null;
                const code = obs.StandardID != null ? (standardCodeByID.get(obs.StandardID.toLowerCase()) ?? '') : '';
                return {
                    StandardCode: code,
                    Body: obs.Body,
                    Severity: obs.Severity,
                };
            })
            .filter((item): item is TeamReportFindingForApplicant => item != null);

        const releasedAt = ParseDateOrNull(released.ReleasedAt) ?? new Date(0);
        const responseDueOn =
            plan.Enabled.has('Response to Report') && plan.ResponseWindowDays != null
                ? TeamReportRules.ResponseDue(releasedAt, plan.ResponseWindowDays).toISOString()
                : '';

        const response = responses.find((r) => UUIDsEqual(r.TeamReportID, released.ID)) ?? null;
        const projectedResponse: TeamReportForApplicant['Response'] =
            response != null
                ? {
                      Body: response.Body,
                      SubmittedAt: IsoStringOrNull(response.SubmittedAt) ?? '',
                      DocumentNames: docNamesByResponseID.get(response.ID.toLowerCase()) ?? [],
                  }
                : null;

        return {
            Audience: 'Applicant',
            ApplicationStatus: access.Application.Status,
            CanRespond: access.Application.Status === 'Response to Report' && response == null,
            Report: {
                Body: released.Body,
                ReleasedAt: releasedAt.toISOString(),
                Findings: projectedFindings,
                AuthorLabel: 'Review team',
                ResponseDueOn: responseDueOn,
                Response: projectedResponse,
            },
        };
    }

    private async buildReviewerOutput(
        access: ReviewApplicationAccess,
        reviewTeamID: string | null,
        myRole: TeamReportForReviewer['MyRole'],
        reports: readonly RawReportRow[],
        responses: readonly RawResponseRow[],
        docNamesByResponseID: ReadonlyMap<string, string[]>,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<GetTeamReportOutput> {
        if (reviewTeamID == null) {
            return {
                Audience: 'Reviewer',
                ApplicationStatus: access.Application.Status,
                TeamReport: null,
            };
        }

        const teamScope = await TeamReportSupport.LoadTeamScope(access.Application.ID, reviewTeamID, provider);
        if (teamScope == null) {
            return {
                Audience: 'Reviewer',
                ApplicationStatus: access.Application.Status,
                TeamReport: null,
            };
        }

        const eligible = await TeamReportSupport.LoadEligibleObservations(
            access.Application.ID,
            {
                ID: access.Version.ID,
                AgentObservationsVisibleToReviewers: Boolean(access.Version.AgentObservationsVisibleToReviewers),
            },
            teamScope.MemberUserIDs,
            teamScope.SectionIDs,
            provider,
        );

        const availableObservations: TeamReportAvailableObservation[] = eligible.Eligible.map((obs) => ({
            ObservationID: obs.ID,
            StandardCode: obs.StandardID != null ? (eligible.StandardCodeByID.get(obs.StandardID.toLowerCase()) ?? '') : '',
            AuthorLabel: TeamReportSupport.AuthorLabel(obs, eligible.ReviewerNumbers),
            ObservationType: obs.ObservationType,
            Severity: obs.Severity,
            Body: obs.Body,
            Lane: obs.Lane,
            CreatedAt: IsoStringOrNull(obs.__mj_CreatedAt) ?? '',
        }));

        const report = reports.find((r) => UUIDsEqual(r.ReviewTeamID, teamScope.Team.ID)) ?? null;
        const selectedFindings =
            report != null ? await this.loadFindingsForReports([report.ID], provider, system) : [];
        const selectedObservationIDs = selectedFindings.map((f) => f.ReviewObservationID);

        const response = report != null ? (responses.find((r) => UUIDsEqual(r.TeamReportID, report.ID)) ?? null) : null;
        const status = report?.Status ?? null;
        const isActiveChair = teamScope.Team.Status === 'Active' && myRole === 'Chair';

        return {
            Audience: 'Reviewer',
            ApplicationStatus: access.Application.Status,
            TeamReport: {
                TeamReportID: report?.ID ?? null,
                ReviewTeamID: teamScope.Team.ID,
                ReviewTeamName: teamScope.Team.Name,
                TeamKind: teamScope.Team.Kind,
                MyRole: myRole,
                CanEdit: isActiveChair && (status == null || status === 'Draft'),
                CanSubmit: isActiveChair && status === 'Draft' && (report?.Body.trim().length ?? 0) > 0,
                Status: status,
                Body: report?.Body ?? '',
                SubmittedAt: IsoStringOrNull(report?.SubmittedAt),
                ReleasedAt: IsoStringOrNull(report?.ReleasedAt),
                SelectedObservationIDs: selectedObservationIDs,
                AvailableObservations: availableObservations,
                Response:
                    response != null
                        ? {
                              Body: response.Body,
                              SubmittedAt: IsoStringOrNull(response.SubmittedAt) ?? '',
                              DocumentNames: docNamesByResponseID.get(response.ID.toLowerCase()) ?? [],
                          }
                        : null,
            },
        };
    }

    private async buildStaffOutput(
        access: ReviewApplicationAccess,
        plan: StagePlan,
        reports: readonly RawReportRow[],
        responses: readonly RawResponseRow[],
        docNamesByResponseID: ReadonlyMap<string, string[]>,
        standardCodeByID: ReadonlyMap<string, string>,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<GetTeamReportOutput> {
        if (reports.length === 0) {
            return {
                Audience: 'Staff',
                ApplicationStatus: access.Application.Status,
                Reports: [],
            };
        }

        const teamRes = await RunView.FromMetadataProvider(provider).RunView<RawTeamRow>(
            {
                EntityName: CredentialingEntity.ReviewTeam,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(access.Application.ID)}'`,
                Fields: ['ID', 'Kind', 'Name', 'Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!teamRes.Success) {
            throw new Error(`Loading review teams failed: ${teamRes.ErrorMessage ?? 'unknown error'}`);
        }
        const teamByID = new Map((teamRes.Results ?? []).map((t) => [t.ID.toLowerCase(), t]));

        const findings = await this.loadFindingsForReports(
            reports.map((r) => r.ID),
            provider,
            system,
        );
        const obsByID = await this.loadIncludedObservations(
            findings.map((f) => f.ReviewObservationID),
            provider,
            system,
        );

        const findingsByReportID = new Map<string, TeamReportFindingForStaff[]>();
        for (const f of findings) {
            const obs = obsByID.get(f.ReviewObservationID.toLowerCase());
            if (obs == null) continue;
            const key = f.TeamReportID.toLowerCase();
            const list = findingsByReportID.get(key) ?? [];
            list.push({
                ObservationID: obs.ID,
                StandardCode: obs.StandardID != null ? (standardCodeByID.get(obs.StandardID.toLowerCase()) ?? '') : '',
                Body: obs.Body,
                Severity: obs.Severity,
                Lane: obs.Lane,
                Sequence: f.Sequence,
            });
            findingsByReportID.set(key, list);
        }

        const projected: TeamReportForStaff[] = reports.map((r) => {
            const team = teamByID.get(r.ReviewTeamID.toLowerCase());
            const releasedAt = ParseDateOrNull(r.ReleasedAt);
            const responseDueOn =
                releasedAt != null && plan.Enabled.has('Response to Report') && plan.ResponseWindowDays != null
                    ? TeamReportRules.ResponseDue(releasedAt, plan.ResponseWindowDays).toISOString()
                    : null;
            const response = responses.find((resp) => UUIDsEqual(resp.TeamReportID, r.ID)) ?? null;
            return {
                TeamReportID: r.ID,
                ReviewTeamID: r.ReviewTeamID,
                ReviewTeamName: team?.Name ?? 'Review team',
                TeamKind: team?.Kind ?? 'Desk Review',
                Status: r.Status,
                Body: r.Body,
                SubmittedByName: r.SubmittedByUser?.trim() || null,
                SubmittedAt: IsoStringOrNull(r.SubmittedAt),
                ReleasedByName: r.ReleasedByUser?.trim() || null,
                ReleasedAt: IsoStringOrNull(r.ReleasedAt),
                ResponseDueOn: responseDueOn,
                Findings: findingsByReportID.get(r.ID.toLowerCase()) ?? [],
                Response:
                    response != null
                        ? {
                              Body: response.Body,
                              SubmittedAt: IsoStringOrNull(response.SubmittedAt) ?? '',
                              SubmittedByName: response.SubmittedByUser?.trim() || 'Applicant',
                              DocumentNames: docNamesByResponseID.get(response.ID.toLowerCase()) ?? [],
                          }
                        : null,
            };
        });

        return {
            Audience: 'Staff',
            ApplicationStatus: access.Application.Status,
            Reports: projected,
        };
    }

    private async loadFindingsForReports(
        reportIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<RawFindingRow[]> {
        if (reportIDs.length === 0) {
            return [];
        }
        const inList = reportIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const res = await RunView.FromMetadataProvider(provider).RunView<RawFindingRow>(
            {
                EntityName: CredentialingEntity.TeamReportFinding,
                ExtraFilter: `TeamReportID IN (${inList})`,
                OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                Fields: ['TeamReportID', 'ReviewObservationID', 'Sequence'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Loading team report findings failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results ?? [];
    }

    private async loadIncludedObservations(
        obsIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, RawObservationSummaryRow>> {
        if (obsIDs.length === 0) {
            return new Map();
        }
        const unique = [...new Set(obsIDs.map((id) => `'${EscapeSQLString(id)}'`))].join(', ');
        const res = await RunView.FromMetadataProvider(provider).RunView<RawObservationSummaryRow>(
            {
                EntityName: CredentialingEntity.ReviewObservation,
                ExtraFilter: `ID IN (${unique})`,
                Fields: ['ID', 'StandardID', 'Body', 'Severity', 'Lane'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Loading included observations failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return new Map((res.Results ?? []).map((o) => [o.ID.toLowerCase(), o]));
    }

    private async loadResponseDocumentNames(
        links: readonly RawResponseDocLinkRow[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, string[]>> {
        const docIDs = links
            .map((l) => l.EvidenceDocumentID)
            .filter((id): id is string => id != null && IsValidUUID(id));
        if (docIDs.length === 0) {
            return new Map();
        }
        const inList = [...new Set(docIDs.map((id) => `'${EscapeSQLString(id)}'`))].join(', ');
        const res = await RunView.FromMetadataProvider(provider).RunView<RawDocNameRow>(
            {
                EntityName: CredentialingEntity.EvidenceDocument,
                ExtraFilter: `ID IN (${inList})`,
                Fields: ['ID', 'FileName'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Loading response document names failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const nameByDocID = new Map((res.Results ?? []).map((d) => [d.ID.toLowerCase(), d.FileName]));
        const namesByResponseID = new Map<string, string[]>();
        for (const link of links) {
            if (link.ReportResponseID == null || link.EvidenceDocumentID == null) continue;
            const fileName = nameByDocID.get(link.EvidenceDocumentID.toLowerCase());
            if (fileName == null) continue;
            const key = link.ReportResponseID.toLowerCase();
            const list = namesByResponseID.get(key) ?? [];
            list.push(fileName);
            namesByResponseID.set(key, list);
        }
        return namesByResponseID;
    }
}
