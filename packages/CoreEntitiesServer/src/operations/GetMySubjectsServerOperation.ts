/**
 * Server body of `Credentialing.GetMySubjects`: returns the subjects for which the caller holds a
 * `SubjectContact` row, together with their non-historical applications and response progress
 * counts.
 *
 * Reads the caller's subjects, applications, and responses as the caller (enforcing row-level
 * security), then reads only the referenced `ProgramVersion`, `Program`, and `Standard` count rows
 * as the system user (applicants hold no permission on authoring entities, Decision 3).
 */
import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_APPLICANT_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    FollowUpRules,
    GetMySubjectsOperation,
    VisitInterviewRules,
    type ApplicantSiteVisitView,
    type ApplicantVisitInterviewView,
    type ApplicationKind,
    type ApplicationStatus,
    type GetMySubjectsInput,
    type GetMySubjectsOutput,
    type MyApplication,
    type MySubject,
    type SiteVisitFormat,
    type SiteVisitStatus,
    type VisitInterviewStatus,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import type { VisitInterviewReading } from '../visits/BaseVisitInterviewProvider.js';
import { VisitInterviews } from '../visits/VisitInterviews.js';
import { ApplicationScopeSupport } from './ApplicationScopeSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { ParseDateOrNull, PipelineSeams } from './PipelineSupport.js';
import { RenewalBanners } from './RenewalBanners.js';

interface RawSubjectRow {
    ID: string;
    DisplayName: string;
    SubjectType: string;
}

interface RawApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    Kind: ApplicationKind | null;
    SubmittedAt: Date | string | null;
    CycleID: string | null;
    IsRenewal: boolean | number;
    __mj_CreatedAt: Date | string | null;
}

interface RawResponseCountRow {
    ApplicationID: string;
    Status: string;
}

interface RawVersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
}

interface RawProgramRow {
    ID: string;
    Name: string;
    SubjectNoun: string;
    AccreditingOrganization: string;
}

interface RawStandardIdRow {
    ID: string;
    ProgramVersionID: string;
}

interface RawApplicantSiteVisitRow {
    ApplicationID: string;
    StartsAt: Date | string;
    EndsAt: Date | string;
    Format: SiteVisitFormat;
    Location: string | null;
    Status: SiteVisitStatus;
}

interface RawApplicantVisitInterviewRow {
    ID: string;
    ApplicationID: string;
    PersonName: string;
    DueAt: Date | string;
    Status: VisitInterviewStatus;
}

const SUBJECT_CONTACT_VIEW = '[__mj_BizAppsCredentialing].[vwSubjectContacts]';
const PROGRAM_VERSIONS_VIEW = '[__mj_BizAppsCredentialing].[vwProgramVersions]';

function toIsoStringOrNull(value: Date | string | null | undefined): string | null {
    if (value == null) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    const trimmed = String(value).trim();
    return trimmed.length > 0 ? trimmed : null;
}

function sqlInUUIDs(ids: Iterable<string>): string {
    return Array.from(new Set(Array.from(ids).map((id) => `'${EscapeSQLString(id)}'`))).join(', ');
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetMySubjects)
export class GetMySubjectsServerOperation extends GetMySubjectsOperation {
    protected override async Authorize(_input: GetMySubjectsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE);
    }

    protected override async InternalExecute(
        _input: GetMySubjectsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetMySubjectsOutput> {
        const userFilter = `SELECT c.SubjectID FROM ${SUBJECT_CONTACT_VIEW} c WHERE c.UserID = '${EscapeSQLString(user.ID)}'`;
        const callerResults = await this.runViews(
            [
                {
                    EntityName: CredentialingEntity.Subject,
                    ExtraFilter: `ID IN (${userFilter})`,
                    Fields: ['ID', 'DisplayName', 'SubjectType'],
                    OrderBy: 'DisplayName ASC',
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `SubjectID IN (${userFilter}) AND IsHistorical = 0`,
                    Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'Kind', 'SubmittedAt', 'CycleID', 'IsRenewal', '__mj_CreatedAt'],
                    OrderBy: '__mj_CreatedAt DESC',
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.StandardResponse,
                    ExtraFilter: `SubjectID IN (${userFilter})`,
                    Fields: ['ApplicationID', 'Status'],
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
            ],
            provider,
            user,
        );

        const rawSubjects = (callerResults[0] ?? []) as RawSubjectRow[];
        if (rawSubjects.length === 0) {
            return { Subjects: [] };
        }

        const rawApps = (callerResults[1] ?? []) as RawApplicationRow[];
        const rawResponses = (callerResults[2] ?? []) as RawResponseCountRow[];

        if (rawApps.length === 0) {
            return {
                Subjects: rawSubjects.map((s) => ({
                    SubjectID: s.ID,
                    DisplayName: s.DisplayName,
                    SubjectType: s.SubjectType,
                    Applications: [],
                })),
            };
        }

        const versionInList = sqlInUUIDs(rawApps.map((a) => a.ProgramVersionID));
        const appInList = sqlInUUIDs(rawApps.map((a) => a.ID));
        const system = SystemUser.Get('Reading program metadata for applicant subjects');
        const systemResults = await this.runViews(
            [
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ID IN (${versionInList})`,
                    Fields: ['ID', 'ProgramID', 'Label'],
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: `ID IN (SELECT v.ProgramID FROM ${PROGRAM_VERSIONS_VIEW} v WHERE v.ID IN (${versionInList}))`,
                    Fields: ['ID', 'Name', 'SubjectNoun', 'AccreditingOrganization'],
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID IN (${versionInList})`,
                    Fields: ['ID', 'ProgramVersionID'],
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.SiteVisit,
                    ExtraFilter: `ApplicationID IN (${appInList}) AND Status <> 'Cancelled'`,
                    Fields: ['ApplicationID', 'StartsAt', 'EndsAt', 'Format', 'Location', 'Status'],
                    OrderBy: 'StartsAt ASC, __mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.TeamReport,
                    ExtraFilter: `ApplicationID IN (${appInList}) AND Status = 'Released'`,
                    Fields: ['ApplicationID'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.SiteVisitInterview,
                    ExtraFilter: `ApplicationID IN (${appInList}) AND Status <> 'Cancelled'`,
                    Fields: ['ID', 'ApplicationID', 'PersonName', 'DueAt', 'Status'],
                    OrderBy: 'PersonName ASC',
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
            ],
            provider,
            system,
        );

        const versionsById = new Map<string, RawVersionRow>();
        for (const v of (systemResults[0] ?? []) as RawVersionRow[]) {
            versionsById.set(v.ID.toLowerCase(), v);
        }
        const programsById = new Map<string, RawProgramRow>();
        for (const p of (systemResults[1] ?? []) as RawProgramRow[]) {
            programsById.set(p.ID.toLowerCase(), p);
        }
        const standardCountByVersion = new Map<string, number>();
        for (const st of (systemResults[2] ?? []) as RawStandardIdRow[]) {
            const key = st.ProgramVersionID.toLowerCase();
            standardCountByVersion.set(key, (standardCountByVersion.get(key) ?? 0) + 1);
        }
        const siteVisitsByApp = new Map<string, ApplicantSiteVisitView[]>();
        for (const sv of (systemResults[3] ?? []) as RawApplicantSiteVisitRow[]) {
            const startsAt = toIsoStringOrNull(sv.StartsAt);
            const endsAt = toIsoStringOrNull(sv.EndsAt);
            if (startsAt == null || endsAt == null) continue;
            const key = sv.ApplicationID.toLowerCase();
            const list = siteVisitsByApp.get(key) ?? [];
            list.push({
                StartsAt: startsAt,
                EndsAt: endsAt,
                Format: sv.Format,
                Location: sv.Location ?? null,
                Status: sv.Status,
            });
            siteVisitsByApp.set(key, list);
        }
        const releasedReportApps = new Set<string>(
            ((systemResults[4] ?? []) as Array<{ ApplicationID: string }>).map((r) => r.ApplicationID.toLowerCase()),
        );
        const rawVisitInterviews = (systemResults[5] ?? []) as RawApplicantVisitInterviewRow[];

        const responseCountsByApp = new Map<string, { Confirmed: number; Total: number }>();
        for (const r of rawResponses) {
            const key = r.ApplicationID.toLowerCase();
            const entry = responseCountsByApp.get(key) ?? { Confirmed: 0, Total: 0 };
            entry.Total += 1;
            if (r.Status === 'Confirmed') {
                entry.Confirmed += 1;
            }
            responseCountsByApp.set(key, entry);
        }

        const [banners, scopedCounts, followUpInfo, visitInterviewReadings] = await Promise.all([
            RenewalBanners.For(
                rawApps.map((a) => ({ ID: a.ID, SubjectID: a.SubjectID, ProgramVersionID: a.ProgramVersionID, CycleID: a.CycleID, Status: a.Status, CreatedAt: a.__mj_CreatedAt })),
                provider,
            ),
            ApplicationScopeSupport.LoadScopedCountsByApp(rawApps, provider),
            ApplicationScopeSupport.LoadFollowUpInfoBatch(
                rawApps.map((a) => {
                    const ver = versionsById.get(a.ProgramVersionID.toLowerCase());
                    return { ID: a.ID, SubjectID: a.SubjectID, ProgramID: ver?.ProgramID ?? '', Kind: a.Kind };
                }),
                provider,
            ),
            rawVisitInterviews.length > 0
                ? VisitInterviews.Readings(rawVisitInterviews, provider)
                : Promise.resolve(new Map<string, VisitInterviewReading>()),
        ]);

        const now = PipelineSeams.Now();
        const visitInterviewsByApp = new Map<string, ApplicantVisitInterviewView[]>();
        for (const iv of rawVisitInterviews) {
            const reading = visitInterviewReadings.get(iv.ID.toLowerCase()) ?? { State: 'Unknown', AnswersReference: null };
            const label = VisitInterviewRules.Label({
                Status: iv.Status,
                State: reading.State,
                DueAt: ParseDateOrNull(iv.DueAt) ?? new Date(Number.NaN),
                Now: now,
            });
            const finished: boolean | null =
                label === 'Read' || label === 'Finished'
                    ? true
                    : label === 'Status unavailable'
                      ? null
                      : false;
            const key = iv.ApplicationID.toLowerCase();
            const list = visitInterviewsByApp.get(key) ?? [];
            list.push({ PersonName: iv.PersonName, Finished: finished });
            visitInterviewsByApp.set(key, list);
        }
        for (const list of visitInterviewsByApp.values()) {
            list.sort((a, b) => a.PersonName.localeCompare(b.PersonName));
        }
        const appsBySubject = new Map<string, MyApplication[]>();
        for (const app of rawApps) {
            const version = versionsById.get(app.ProgramVersionID.toLowerCase());
            const program = version ? programsById.get(version.ProgramID.toLowerCase()) : undefined;
            const counts = responseCountsByApp.get(app.ID.toLowerCase()) ?? { Confirmed: 0, Total: 0 };
            const kind = app.Kind ?? 'Initial';
            const standardCount = FollowUpRules.IsFollowUpKind(kind)
                ? (scopedCounts.get(app.ID.toLowerCase()) ?? counts.Total)
                : (standardCountByVersion.get(app.ProgramVersionID.toLowerCase()) ?? counts.Total);
            const summary: MyApplication = {
                ApplicationID: app.ID,
                ProgramName: program?.Name ?? '',
                VersionLabel: version?.Label ?? '',
                OrganizationName: program?.AccreditingOrganization ?? '',
                SubjectNoun: program?.SubjectNoun ?? '',
                Status: app.Status,
                SubmittedAt: toIsoStringOrNull(app.SubmittedAt),
                ConfirmedCount: counts.Confirmed,
                StandardCount: standardCount,
                IsRenewal: app.IsRenewal === true || app.IsRenewal === 1,
                Kind: kind,
                RenewalBanner: banners.get(app.ID.toLowerCase()) ?? null,
                FollowUpBanner: followUpInfo.get(app.ID.toLowerCase())?.Banner ?? null,
                SiteVisits: siteVisitsByApp.get(app.ID.toLowerCase()) ?? [],
                VisitInterviews: visitInterviewsByApp.get(app.ID.toLowerCase()) ?? [],
                HasReleasedTeamReport: releasedReportApps.has(app.ID.toLowerCase()),
            };
            const subjectKey = app.SubjectID.toLowerCase();
            const list = appsBySubject.get(subjectKey) ?? [];
            list.push(summary);
            appsBySubject.set(subjectKey, list);
        }

        const subjects: MySubject[] = rawSubjects.map((s) => ({
            SubjectID: s.ID,
            DisplayName: s.DisplayName,
            SubjectType: s.SubjectType,
            Applications: appsBySubject.get(s.ID.toLowerCase()) ?? [],
        }));

        return { Subjects: subjects };
    }

    private async runViews(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo): Promise<unknown[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load subject applications.');
        }
        return results.map((r) => r.Results ?? []);
    }
}
