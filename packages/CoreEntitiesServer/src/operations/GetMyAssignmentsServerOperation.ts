import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    AssignmentRules,
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetMyAssignmentsOperation,
    ObservationRules,
    type ApplicationStatus,
    type GetMyAssignmentsInput,
    type GetMyAssignmentsOutput,
    type MyAssignment,
    type MyAssignmentSection,
    type ReviewAssignmentStatus,
    type TeamRole,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, ParseDateOrNull, PipelineSeams } from './PipelineSupport.js';

interface RawAssignmentRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    DueAt: Date | string | null;
    Status: ReviewAssignmentStatus;
    ConflictAttestedAt: Date | string | null;
    LastVisitedAt: Date | string | null;
    ReviewTeamID: string | null;
    Role: TeamRole;
    __mj_CreatedAt: Date | string;
}

interface RawReviewTeamRow {
    ID: string;
    Name: string;
}

interface RawAssignmentSectionRow {
    ReviewAssignmentID: string;
    SectionID: string;
}

interface RawApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    IsHistorical: boolean;
    IsRenewal: boolean | number;
}

interface RawSubjectRow {
    ID: string;
    DisplayName: string;
}

interface RawVersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
    AgentObservationsVisibleToReviewers: boolean;
}

interface RawProgramRow {
    ID: string;
    Name: string;
}

interface RawSectionRow {
    ID: string;
    Number: string;
    Name: string;
    Sequence: number;
}

interface RawStandardRow {
    ID: string;
    SectionID: string;
}

interface RawObservationRow {
    ID: string;
    ApplicationID: string;
    StandardID: string | null;
    AuthorType: 'Agent' | 'Human';
}

interface RawReactionRow {
    ReviewObservationID: string;
    __mj_CreatedAt: Date | string;
}

interface RawMessageRow {
    ApplicationID: string;
    __mj_CreatedAt: Date | string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetMyAssignments)
export class GetMyAssignmentsServerOperation extends GetMyAssignmentsOperation {
    protected override async Authorize(_input: GetMyAssignmentsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
    }

    protected override async InternalExecute(
        _input: GetMyAssignmentsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetMyAssignmentsOutput> {
        if (user == null || !IsValidUUID(user.ID)) {
            return { Assignments: [], ReactionsThisCycle: 0 };
        }

        const me = EscapeSQLString(user.ID);
        const system = SystemUser.Get('Loading assignments for signed-in reviewer');

        const assignmentsView = this.view(CredentialingEntity.ReviewAssignment, provider);
        const assignmentSectionsView = this.view(CredentialingEntity.ReviewAssignmentSection, provider);
        const contactsView = this.view(CredentialingEntity.SubjectContact, provider);
        const appsView = this.view(CredentialingEntity.Application, provider);
        const versionsView = this.view(CredentialingEntity.ProgramVersion, provider);

        const mineFilter = `ReviewerUserID = '${me}' AND Status <> 'Withdrawn' AND SubjectID NOT IN (SELECT sc.SubjectID FROM ${contactsView} sc WHERE sc.UserID = '${me}')`;
        const relationshipConflicts = await this.relationshipConflictedSubjects(mineFilter, user, provider, system);
        const nonConflictedFilter =
            relationshipConflicts.length > 0 ? `${mineFilter} AND SubjectID NOT IN (${relationshipConflicts.map((id) => `'${id}'`).join(', ')})` : mineFilter;
        const myAssignmentIDs = `(SELECT ra.ID FROM ${assignmentsView} ra WHERE ${nonConflictedFilter})`;
        const myAppIDs = `(SELECT ra.ApplicationID FROM ${assignmentsView} ra WHERE ${nonConflictedFilter})`;
        const mySubjectIDs = `(SELECT ra.SubjectID FROM ${assignmentsView} ra WHERE ${nonConflictedFilter})`;
        const mySectionIDs = `(SELECT ras.SectionID FROM ${assignmentSectionsView} ras WHERE ras.ReviewAssignmentID IN ${myAssignmentIDs})`;

        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: nonConflictedFilter,
                    Fields: [
                        'ID',
                        'ApplicationID',
                        'SubjectID',
                        'DueAt',
                        'Status',
                        'ConflictAttestedAt',
                        'LastVisitedAt',
                        'ReviewTeamID',
                        'Role',
                        '__mj_CreatedAt',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewAssignmentSection,
                    ExtraFilter: `ReviewAssignmentID IN ${myAssignmentIDs}`,
                    Fields: ['ReviewAssignmentID', 'SectionID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID IN ${myAppIDs} AND IsHistorical = 0 AND Status <> 'Draft'`,
                    Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'IsHistorical', 'IsRenewal'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Subject,
                    ExtraFilter: `ID IN ${mySubjectIDs}`,
                    Fields: ['ID', 'DisplayName'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ID IN (SELECT a.ProgramVersionID FROM ${appsView} a WHERE a.ID IN ${myAppIDs})`,
                    Fields: ['ID', 'ProgramID', 'Label', 'AgentObservationsVisibleToReviewers'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: `ID IN (SELECT v.ProgramID FROM ${versionsView} v INNER JOIN ${appsView} a ON a.ProgramVersionID = v.ID WHERE a.ID IN ${myAppIDs})`,
                    Fields: ['ID', 'Name'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Section,
                    ExtraFilter: `ID IN ${mySectionIDs}`,
                    Fields: ['ID', 'Number', 'Name', 'Sequence'],
                    OrderBy: 'Sequence ASC, Number ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `SectionID IN ${mySectionIDs}`,
                    Fields: ['ID', 'SectionID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter:
                        `ApplicationID IN ${myAppIDs} AND AuthorType = 'Agent' AND IsSuperseded = 0 ` +
                        `AND IsAutomatedResult = 0 AND IsImported = 0 AND EvaluationRunID IS NULL`,
                    Fields: ['ID', 'ApplicationID', 'StandardID', 'AuthorType'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ObservationReaction,
                    ExtraFilter: `ReviewerUserID = '${me}' AND IsCurrent = 1`,
                    Fields: ['ReviewObservationID', '__mj_CreatedAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewMessage,
                    ExtraFilter:
                        `ApplicationID IN ${myAppIDs} AND Lane = 'Internal' AND IsImported = 0 ` +
                        `AND (AuthorUserID IS NULL OR AuthorUserID <> '${me}')`,
                    Fields: ['ApplicationID', '__mj_CreatedAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID IN (SELECT ra.ReviewTeamID FROM ${assignmentsView} ra WHERE ${nonConflictedFilter} AND ra.ReviewTeamID IS NOT NULL)`,
                    Fields: ['ID', 'Name'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );

        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load assignments.');
        }

        const rawAssignments = (results[0].Results ?? []) as RawAssignmentRow[];
        const rawAssignmentSections = (results[1].Results ?? []) as RawAssignmentSectionRow[];
        const rawApps = (results[2].Results ?? []) as RawApplicationRow[];
        const rawSubjects = (results[3].Results ?? []) as RawSubjectRow[];
        const rawVersions = (results[4].Results ?? []) as RawVersionRow[];
        const rawPrograms = (results[5].Results ?? []) as RawProgramRow[];
        const rawSections = (results[6].Results ?? []) as RawSectionRow[];
        const rawStandards = (results[7].Results ?? []) as RawStandardRow[];
        const rawObservations = (results[8].Results ?? []) as RawObservationRow[];
        const rawReactions = (results[9].Results ?? []) as RawReactionRow[];
        const rawMessages = (results[10].Results ?? []) as RawMessageRow[];
        const rawTeams = (results[11].Results ?? []) as RawReviewTeamRow[];

        const currentYear = PipelineSeams.Now().getUTCFullYear();
        let reactionsThisCycle = 0;
        const myReactedObsIDs = new Set<string>();
        for (const r of rawReactions) {
            myReactedObsIDs.add(r.ReviewObservationID.toLowerCase());
            const created = ParseDateOrNull(r.__mj_CreatedAt);
            if (created != null && created.getUTCFullYear() === currentYear) {
                reactionsThisCycle += 1;
            }
        }

        const appsByID = new Map(rawApps.map((a) => [a.ID.toLowerCase(), a]));
        const subjectsByID = new Map(rawSubjects.map((s) => [s.ID.toLowerCase(), s]));
        const versionsByID = new Map(rawVersions.map((v) => [v.ID.toLowerCase(), v]));
        const programsByID = new Map(rawPrograms.map((p) => [p.ID.toLowerCase(), p]));
        const sectionsByID = new Map(rawSections.map((s) => [s.ID.toLowerCase(), s]));
        const teamsByID = new Map(rawTeams.map((t) => [t.ID.toLowerCase(), t]));

        const sectionIDsByAssignment = new Map<string, string[]>();
        for (const row of rawAssignmentSections) {
            const key = row.ReviewAssignmentID.toLowerCase();
            const list = sectionIDsByAssignment.get(key) ?? [];
            list.push(row.SectionID);
            sectionIDsByAssignment.set(key, list);
        }

        const standardCountBySection = new Map<string, number>();
        const sectionIDByStandard = new Map<string, string>();
        for (const st of rawStandards) {
            const secKey = st.SectionID.toLowerCase();
            standardCountBySection.set(secKey, (standardCountBySection.get(secKey) ?? 0) + 1);
            sectionIDByStandard.set(st.ID.toLowerCase(), secKey);
        }

        // Group reactable Agent observations by (ApplicationID, SectionID).
        const obsByAppSection = new Map<string, RawObservationRow[]>();
        for (const obs of rawObservations) {
            if (obs.StandardID == null) continue;
            const secKey = sectionIDByStandard.get(obs.StandardID.toLowerCase());
            if (secKey == null) continue;
            const composite = `${obs.ApplicationID.toLowerCase()}|${secKey}`;
            const list = obsByAppSection.get(composite) ?? [];
            list.push(obs);
            obsByAppSection.set(composite, list);
        }

        const messageTimesByApp = new Map<string, Date[]>();
        for (const msg of rawMessages) {
            const created = ParseDateOrNull(msg.__mj_CreatedAt);
            if (created == null) continue;
            const key = msg.ApplicationID.toLowerCase();
            const list = messageTimesByApp.get(key) ?? [];
            list.push(created);
            messageTimesByApp.set(key, list);
        }

        const assignments: MyAssignment[] = [];
        for (const a of rawAssignments) {
            const app = appsByID.get(a.ApplicationID.toLowerCase());
            if (app == null || app.IsHistorical) continue;
            if (!AssignmentRules.CanOpen({ Status: a.Status, ReviewerIsContactOfSubject: false, ApplicationStatus: app.Status }).Allowed) {
                continue;
            }
            const subject = subjectsByID.get(app.SubjectID.toLowerCase());
            const version = versionsByID.get(app.ProgramVersionID.toLowerCase());
            const program = version != null ? programsByID.get(version.ProgramID.toLowerCase()) : undefined;
            if (subject == null || version == null || program == null) continue;

            const showAgentRows = ObservationRules.VisibleToReviewer(
                { AuthorType: 'Agent' },
                { AgentObservationsVisibleToReviewers: Boolean(version.AgentObservationsVisibleToReviewers) },
            );

            const scopedSections: MyAssignmentSection[] = (sectionIDsByAssignment.get(a.ID.toLowerCase()) ?? [])
                .map((secID) => sectionsByID.get(secID.toLowerCase()))
                .filter((sec): sec is RawSectionRow => sec != null)
                .sort((x, y) => x.Sequence - y.Sequence || x.Number.localeCompare(y.Number))
                .map((sec) => {
                    const secKey = sec.ID.toLowerCase();
                    const standardCount = standardCountBySection.get(secKey) ?? 0;
                    if (!showAgentRows) {
                        return {
                            SectionID: sec.ID,
                            Number: sec.Number,
                            Name: sec.Name,
                            StandardCount: standardCount,
                            ReactedCount: 0,
                            AwaitingReaction: 0,
                        };
                    }
                    const obsList = obsByAppSection.get(`${app.ID.toLowerCase()}|${secKey}`) ?? [];
                    let reacted = 0;
                    for (const obs of obsList) {
                        if (myReactedObsIDs.has(obs.ID.toLowerCase())) {
                            reacted += 1;
                        }
                    }
                    return {
                        SectionID: sec.ID,
                        Number: sec.Number,
                        Name: sec.Name,
                        StandardCount: standardCount,
                        ReactedCount: reacted,
                        AwaitingReaction: Math.max(0, obsList.length - reacted),
                    };
                });

            const lastVisit = ParseDateOrNull(a.LastVisitedAt);
            const msgTimes = messageTimesByApp.get(app.ID.toLowerCase()) ?? [];
            const unreadCount =
                lastVisit == null ? msgTimes.length : msgTimes.filter((t) => t.getTime() > lastVisit.getTime()).length;

            const team = a.ReviewTeamID != null ? teamsByID.get(a.ReviewTeamID.toLowerCase()) : undefined;
            assignments.push({
                ReviewAssignmentID: a.ID,
                ApplicationID: app.ID,
                ProgramName: program.Name,
                VersionLabel: version.Label,
                IsRenewal: app.IsRenewal === true || app.IsRenewal === 1,
                SubjectLabel: subject.DisplayName,
                Sections: scopedSections,
                DueAt: IsoStringOrNull(a.DueAt),
                Status: a.Status,
                ConflictAttestedAt: IsoStringOrNull(a.ConflictAttestedAt),
                InternalMessagesSinceLastVisit: unreadCount,
                TeamName: team != null ? team.Name : null,
                TeamRole: team != null ? a.Role : null,
            });
        }

        assignments.sort((x, y) => {
            if (x.DueAt != null && y.DueAt != null) return x.DueAt.localeCompare(y.DueAt);
            if (x.DueAt != null) return -1;
            if (y.DueAt != null) return 1;
            return x.ProgramName.localeCompare(y.ProgramName) || x.SubjectLabel.localeCompare(y.SubjectLabel);
        });

        return {
            Assignments: assignments,
            ReactionsThisCycle: reactionsThisCycle,
        };
    }

    /**
     * The subjects of the reviewer's assignments they hold a relationship conflict with (an Employee,
     * Board Member or Consultant of the subject's organization family): ReviewAccess refuses to open
     * those, so the list does not show them. One narrow read of the assignments' subjects first.
     */
    private async relationshipConflictedSubjects(mineFilter: string, user: UserInfo, provider: IMetadataProvider, system: UserInfo): Promise<string[]> {
        const mine = await RunView.FromMetadataProvider(provider).RunView<{ SubjectID: string }>(
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: mineFilter,
                Fields: ['SubjectID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!mine.Success) {
            throw new Error(`Loading the reviewer's assignment subjects failed: ${mine.ErrorMessage ?? 'unknown error'}`);
        }
        const subjectIDs = (mine.Results ?? []).map((r) => r.SubjectID);
        return [...(await ReviewAccess.RelationshipConflictedSubjectIDs(user, subjectIDs, provider))];
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetMyAssignments needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
