import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    ObservationRules,
    type ObservationAuthorType,
    type ObservationLane,
    type ObservationSeverity,
    type ObservationType,
    type TeamKind,
    type TeamReportStatus,
    type TeamRole,
    type TeamStatus,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { BuildReviewerNumberMap, type RawAssignmentRow } from './WorkspaceSupport.js';

export interface TeamReportLookupRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    ReviewTeamID: string;
    Status: TeamReportStatus;
}

export interface RawTeamRow {
    ID: string;
    ApplicationID: string;
    Kind: TeamKind;
    Name: string;
    Status: TeamStatus;
}

export interface RawTeamAssignmentRow {
    ID: string;
    ReviewerUserID: string;
    Role: TeamRole;
    Status: string;
}

export interface RawTeamObservationRow {
    ID: string;
    ApplicationID: string;
    StandardID: string | null;
    AuthorType: ObservationAuthorType;
    AuthorUserID: string | null;
    AgentName: string | null;
    ObservationType: ObservationType;
    Severity: ObservationSeverity;
    Body: string;
    Lane: ObservationLane;
    ParentObservationID: string | null;
    IsSuperseded: boolean | number;
    EvaluationRunID: string | null;
    __mj_CreatedAt: Date | string;
}

export interface RawTeamStandardRow {
    ID: string;
    SectionID: string;
    Code: string;
}

export interface TeamScopeData {
    Team: RawTeamRow;
    MemberUserIDs: Set<string>;
    SectionIDs: Set<string>;
}

export interface EligibleTeamObservations {
    Eligible: RawTeamObservationRow[];
    StandardCodeByID: Map<string, string>;
    ReviewerNumbers: Map<string, number>;
}

/**
 * Shared server helpers for team report and report response operations.
 */
export class TeamReportSupport {
    /**
     * Looks up a `TeamReport` row by ID using `user`, refusing with `NOT_FOUND_REASON` when invalid or unreadable.
     */
    public static async LookupTeamReport(
        teamReportID: string | null | undefined,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<TeamReportLookupRow> {
        if (teamReportID == null || !IsValidUUID(teamReportID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<TeamReportLookupRow>(
            {
                EntityName: CredentialingEntity.TeamReport,
                ExtraFilter: `ID = '${EscapeSQLString(teamReportID)}'`,
                Fields: ['ID', 'ApplicationID', 'SubjectID', 'ReviewTeamID', 'Status'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Loading team report failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const [row] = res.Results ?? [];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return row;
    }

    /**
     * Loads a `ReviewTeam` on `applicationID` along with its non-withdrawn member user IDs and assigned section IDs.
     */
    public static async LoadTeamScope(
        applicationID: string,
        reviewTeamID: string,
        provider: IMetadataProvider,
    ): Promise<TeamScopeData | null> {
        const system = SystemUser.Get('Loading review team scope for team report');
        const appSql = EscapeSQLString(applicationID);
        const teamSql = EscapeSQLString(reviewTeamID);
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID = '${teamSql}' AND ApplicationID = '${appSql}'`,
                    Fields: ['ID', 'ApplicationID', 'Kind', 'Name', 'Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: `ApplicationID = '${appSql}' AND ReviewTeamID = '${teamSql}' AND Status <> 'Withdrawn'`,
                    Fields: ['ID', 'ReviewerUserID', 'Role', 'Status'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Loading review team scope failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        const [team] = (results[0].Results ?? []) as RawTeamRow[];
        if (team == null) {
            return null;
        }
        const assignments = (results[1].Results ?? []) as RawTeamAssignmentRow[];
        const memberUserIDs = new Set<string>();
        const assignmentIDs: string[] = [];
        for (const a of assignments) {
            memberUserIDs.add(a.ReviewerUserID.toLowerCase());
            assignmentIDs.push(a.ID);
        }

        const sectionIDs = new Set<string>();
        if (assignmentIDs.length > 0) {
            const inList = assignmentIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
            const secRes = await RunView.FromMetadataProvider(provider).RunView<{ SectionID: string }>(
                {
                    EntityName: CredentialingEntity.ReviewAssignmentSection,
                    ExtraFilter: `ReviewAssignmentID IN (${inList})`,
                    Fields: ['SectionID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!secRes.Success) {
                throw new Error(`Loading team assignment sections failed: ${secRes.ErrorMessage ?? 'unknown error'}`);
            }
            for (const row of secRes.Results ?? []) {
                sectionIDs.add(row.SectionID.toLowerCase());
            }
        }

        return {
            Team: team,
            MemberUserIDs: memberUserIDs,
            SectionIDs: sectionIDs,
        };
    }

    /**
     * Loads the active root observations belonging to the review team on `applicationID`.
     */
    public static async LoadEligibleObservations(
        applicationID: string,
        version: { ID: string; AgentObservationsVisibleToReviewers: boolean },
        teamMemberUserIDs: ReadonlySet<string>,
        teamSectionIDs: ReadonlySet<string>,
        provider: IMetadataProvider,
    ): Promise<EligibleTeamObservations> {
        const system = SystemUser.Get('Loading team observations for team report');
        const appSql = EscapeSQLString(applicationID);
        const verSql = EscapeSQLString(version.ID);
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter: `ApplicationID = '${appSql}' AND IsSuperseded = 0 AND EvaluationRunID IS NULL AND ParentObservationID IS NULL`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: [
                        'ID',
                        'ApplicationID',
                        'StandardID',
                        'AuthorType',
                        'AuthorUserID',
                        'AgentName',
                        'ObservationType',
                        'Severity',
                        'Body',
                        'Lane',
                        'ParentObservationID',
                        'IsSuperseded',
                        'EvaluationRunID',
                        '__mj_CreatedAt',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${verSql}'`,
                    Fields: ['ID', 'SectionID', 'Code'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: `ApplicationID = '${appSql}'`,
                    OrderBy: 'ReviewerNumber ASC',
                    Fields: ['ID', 'ReviewerUserID', 'ReviewerNumber', 'Status'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Loading team observations failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        const rawObs = (results[0].Results ?? []) as RawTeamObservationRow[];
        const rawStandards = (results[1].Results ?? []) as RawTeamStandardRow[];
        const rawAssignments = (results[2].Results ?? []) as RawAssignmentRow[];

        const standardByID = new Map(rawStandards.map((s) => [s.ID.toLowerCase(), s]));
        const standardCodeByID = new Map(rawStandards.map((s) => [s.ID.toLowerCase(), s.Code]));
        const reviewerNumbers = BuildReviewerNumberMap(rawAssignments);
        const agentVisible = ObservationRules.VisibleToReviewer(
            { AuthorType: 'Agent' },
            { AgentObservationsVisibleToReviewers: Boolean(version.AgentObservationsVisibleToReviewers) },
        );

        const eligible = rawObs.filter((obs) => {
            if (Boolean(obs.IsSuperseded) || obs.EvaluationRunID != null || obs.ParentObservationID != null) {
                return false;
            }
            if (obs.AuthorType === 'Human') {
                return obs.AuthorUserID != null && teamMemberUserIDs.has(obs.AuthorUserID.toLowerCase());
            }
            if (!agentVisible) {
                return false;
            }
            if (obs.StandardID == null) {
                return true;
            }
            const std = standardByID.get(obs.StandardID.toLowerCase());
            return std != null && teamSectionIDs.has(std.SectionID.toLowerCase());
        });

        return {
            Eligible: eligible,
            StandardCodeByID: standardCodeByID,
            ReviewerNumbers: reviewerNumbers,
        };
    }

    /** Returns an anonymized author label for an observation in the reviewer/chair UI. */
    public static AuthorLabel(obs: RawTeamObservationRow, reviewerNumbers: ReadonlyMap<string, number>): string {
        if (obs.AuthorType === 'Agent') {
            return (obs.AgentName ?? '').trim() || 'Assistant';
        }
        if (obs.AuthorUserID != null) {
            const num = reviewerNumbers.get(obs.AuthorUserID.toLowerCase());
            if (num != null) {
                return `Reviewer ${num}`;
            }
        }
        return 'Reviewer';
    }
}
