import { BaseRemotableOperation, LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    ApplicationLifecycleRules,
    CREDENTIALING_STAFF_ROLE,
    ClockRules,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    GetPipelineOperation,
    INVALID_PIPELINE_SEARCH_REASON,
    NOT_FOUND_REASON,
    ParseNotificationTarget,
    PipelineRules,
    RenewalRules,
    StagePlanRules,
    type ApplicationKind,
    type ApplicationStatus,
    type CredentialStatus,
    type CycleStatus,
    type PipelineRenewalRow,
    type VersionStatus,
    type DecisionStatus,
    type PipelineNotice,
    type GetPipelineInput,
    type GetPipelineOutput,
    type PipelineKpis,
    type PipelineProgramOption,
    type PipelineRow,
    type RenewalLikelihoodScore,
} from '@mj-biz-apps/credentialing-core';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { FormatDateOnlyIso } from '../decisions/DecisionProjection.js';
import { RenewalLikelihood } from '../renewal/RenewalLikelihood.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import {
    ComputeClockDays,
    IsoStringOrNull,
    MillisecondsToDays,
    ParseDateOrNull,
    PipelineSeams,
} from './PipelineSupport.js';

const PIPELINE_PAGE_SIZE = 50;
/** The most undelivered-notification notices the Pipeline shows. */
const PIPELINE_NOTICE_LIMIT = 20;

/** An undelivered outbox row as the notices read selects it. */
interface RawNoticeRow {
    Title: string;
    Target: string;
    LastError: string | null;
    __mj_UpdatedAt: Date | string;
}
const DAY_MS = 86_400_000;

interface RawOrgRow {
    ID: string;
}
interface RawProgramRow {
    ID: string;
    Name: string;
}
interface RawVersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
    Status: VersionStatus;
    PeerReviewerCount: number;
}
interface RawSubjectRow {
    ID: string;
    DisplayName: string;
}
interface RawApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    Kind: ApplicationKind;
    IsRenewal: boolean;
    CycleID: string | null;
    SubmittedAt: Date | string | null;
    StageEnteredAt: Date | string | null;
    CommitteeWindowClosesAt: Date | string | null;
    DecidedAt: Date | string | null;
    ClosedAt: Date | string | null;
    WithdrawnAt: Date | string | null;
}
interface RawPauseRow {
    ApplicationID: string;
    PausedAt: Date | string;
    ResumedAt: Date | string | null;
}
interface RawCredentialRow {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    CredentialNumber: string;
    Status: CredentialStatus;
    ExpiresOn: Date | string;
}
interface RawCycleRow {
    ID: string;
    CredentialID: string;
    Status: CycleStatus;
    WindowOpensOn: Date | string;
    WindowClosesOn: Date | string;
}
interface RawAppCountRow {
    ApplicationID: string;
}
interface RawPipelineDecisionRow {
    ID: string;
    ApplicationID: string;
    Status: DecisionStatus;
    ProgramOutcomeID: string | null;
    Outcome: string | null;
    LetterText: string | null;
    EffectiveDate: Date | string | null;
}
interface RawConditionCountRow {
    DecisionID: string;
}
interface RawOutcomeReqRow {
    ID: string;
    RequiresConditions: boolean | number;
}
interface RawIDRow {
    ID: string;
}
/** Pairs a renewal row with its open cycle ID on the server so cycle IDs never reach the browser. */
interface ServerRenewalEntry {
    Row: Omit<PipelineRenewalRow, 'Likelihood'>;
    OpenCycleID: string | null;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetPipeline)
export class GetPipelineServerOperation extends GetPipelineOperation {
    protected override async Authorize(_input: GetPipelineInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetPipelineInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetPipelineOutput> {
        const searchCheck = PipelineRules.ValidateSearch(input.Search);
        if (!searchCheck.Allowed) {
            OperationSupport.Refuse('Reason' in searchCheck ? searchCheck.Reason : INVALID_PIPELINE_SEARCH_REASON);
        }
        const normalizedSearch = 'Search' in searchCheck ? searchCheck.Search : null;

        if (input.AccreditingOrganizationID == null || !IsValidUUID(input.AccreditingOrganizationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const programID = input.ProgramID?.trim() || null;
        if (programID != null && !IsValidUUID(programID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const orgID = EscapeSQLString(input.AccreditingOrganizationID);
        const subjectsView = this.view(CredentialingEntity.Subject, provider);
        const programsView = this.view(CredentialingEntity.Program, provider);
        const versionsView = this.view(CredentialingEntity.ProgramVersion, provider);

        const batch: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.AccreditingOrganization,
                ExtraFilter: `ID = '${orgID}'`,
                Fields: ['ID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `AccreditingOrganizationID = '${orgID}'`,
                Fields: ['ID', 'Name'],
                OrderBy: 'Name ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID IN (SELECT p.ID FROM ${programsView} p WHERE p.AccreditingOrganizationID = '${orgID}')`,
                Fields: ['ID', 'ProgramID', 'Label', 'Status', 'PeerReviewerCount'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `AccreditingOrganizationID = '${orgID}'`,
                Fields: ['ID', 'DisplayName'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}') AND IsHistorical = 0`,
                Fields: [
                    'ID',
                    'SubjectID',
                    'ProgramVersionID',
                    'Status',
                    'Kind',
                    'IsRenewal',
                    'CycleID',
                    'SubmittedAt',
                    'StageEnteredAt',
                    'CommitteeWindowClosesAt',
                    'DecidedAt',
                    'ClosedAt',
                    'WithdrawnAt',
                ],
                OrderBy: '__mj_CreatedAt DESC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ApplicationClockPause,
                ExtraFilter: `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}')`,
                Fields: ['ApplicationID', 'PausedAt', 'ResumedAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}') AND Status IN ('Active', 'Expired')`,
                Fields: ['ID', 'SubjectID', 'ProgramID', 'CredentialNumber', 'Status', 'ExpiresOn'],
                OrderBy: 'ExpiresOn ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Cycle,
                ExtraFilter: `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}') AND Status <> 'Closed'`,
                Fields: ['ID', 'CredentialID', 'Status', 'WindowOpensOn', 'WindowClosesOn'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];

        if (normalizedSearch != null) {
            const escapedSearch = EscapeSQLString(normalizedSearch);
            batch.push({
                EntityName: CredentialingEntity.Application,
                ExtraFilter:
                    `IsHistorical = 0 AND (` +
                    `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}' AND s.DisplayName LIKE N'%${escapedSearch}%') OR ` +
                    `ProgramVersionID IN (SELECT v.ID FROM ${versionsView} v INNER JOIN ${programsView} p ON v.ProgramID = p.ID WHERE p.AccreditingOrganizationID = '${orgID}' AND p.Name LIKE N'%${escapedSearch}%')` +
                    `)`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
        }

        const primaryResults = await this.runBatch(batch, provider, user);
        const orgRows = primaryResults[0] as RawOrgRow[];
        if (orgRows.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const rawPrograms = primaryResults[1] as RawProgramRow[];
        const rawVersions = primaryResults[2] as RawVersionRow[];
        const rawSubjects = primaryResults[3] as RawSubjectRow[];
        const rawApps = primaryResults[4] as RawApplicationRow[];
        const rawPauses = primaryResults[5] as RawPauseRow[];
        const rawCredentials = primaryResults[6] as RawCredentialRow[];
        const rawCycles = primaryResults[7] as RawCycleRow[];
        const searchMatchIDs =
            normalizedSearch != null
                ? new Set((primaryResults[8] as RawIDRow[]).map((r) => r.ID.toLowerCase()))
                : null;

        const programsByID = new Map(rawPrograms.map((p) => [p.ID.toLowerCase(), p]));
        const versionsByID = new Map(rawVersions.map((v) => [v.ID.toLowerCase(), v]));
        const subjectsByID = new Map(rawSubjects.map((s) => [s.ID.toLowerCase(), s]));
        const pausesByApp = this.groupPauses(rawPauses);

        const now = PipelineSeams.Now();
        const renewalEntries = this.renewalRows(rawCredentials, rawCycles, rawApps, rawVersions, rawPrograms, subjectsByID, programID, now);
        const kpis = {
            ...this.computeKpis(rawApps, pausesByApp, rawCredentials.filter((c) => c.Status === 'Active'), now),
            OpenCyclesWithoutApplication: renewalEntries.filter((e) => e.Row.State === 'Window open, no application').length,
        };
        const openRenewalCycleIDs = renewalEntries
            .map((e) => e.OpenCycleID)
            .filter((id): id is string => id != null);

        const statusFilter =
            input.Status != null && input.Status.length > 0 ? new Set<ApplicationStatus>(input.Status) : null;

        const filteredApps = rawApps.filter((app) => {
            if (searchMatchIDs != null && !searchMatchIDs.has(app.ID.toLowerCase())) {
                return false;
            }
            if (statusFilter != null && !statusFilter.has(app.Status)) {
                return false;
            }
            if (programID != null) {
                const version = versionsByID.get(app.ProgramVersionID.toLowerCase());
                if (version == null || !UUIDsEqual(version.ProgramID, programID)) {
                    return false;
                }
            }
            return true;
        });

        const total = filteredApps.length;
        const safePage = Math.max(1, Math.floor(Number.isFinite(input.Page) ? input.Page : 1));
        const offset = (safePage - 1) * PIPELINE_PAGE_SIZE;
        const pagedApps = filteredApps.slice(offset, offset + PIPELINE_PAGE_SIZE);

        const [
            { assignmentsByApp, findingsByApp, decisionsByApp, objectionsByApp, conditionCountsByDecision, outcomeReqByID },
            notices,
            plansByVersion,
            likelihoodResult,
        ] = await Promise.all([
            this.loadPagedCounts(pagedApps, orgID, provider, user),
            this.loadNotices(input.AccreditingOrganizationID, provider, subjectsByID, rawApps),
            StagePlanLoader.ForVersions(
                pagedApps.map((a) => a.ProgramVersionID),
                provider,
                user,
            ),
            this.loadLikelihoods(openRenewalCycleIDs, provider),
        ]);

        const windowNow = CommitteeWindow.Now();
        const rows: PipelineRow[] = pagedApps.map((app) => {
            const subject = subjectsByID.get(app.SubjectID.toLowerCase());
            const version = versionsByID.get(app.ProgramVersionID.toLowerCase());
            const program = version != null ? programsByID.get(version.ProgramID.toLowerCase()) : undefined;
            const plan = plansByVersion.get(app.ProgramVersionID.toLowerCase());
            const submittedAt = ParseDateOrNull(app.SubmittedAt);
            const clockEnd = this.clockUntil(app, now);
            const clock = ComputeClockDays(submittedAt, clockEnd, pausesByApp.get(app.ID.toLowerCase()) ?? []);

            const assignedCount = assignmentsByApp.get(app.ID.toLowerCase()) ?? 0;
            const targetCount = version?.PeerReviewerCount ?? 0;
            const decision = decisionsByApp.get(app.ID.toLowerCase()) ?? null;
            const openObjections = objectionsByApp.get(app.ID.toLowerCase()) ?? 0;
            const closesAt = ParseDateOrNull(app.CommitteeWindowClosesAt);
            const windowClosed = closesAt != null && windowNow.getTime() >= closesAt.getTime();
            const requiresScreening = plan != null && plan.Enabled.has('Screening');
            const requiresExec = plan != null && plan.Enabled.has('Executive Sign-Off');
            const followUpRequiresCommittee = Boolean(plan?.FollowUpRequiresCommittee);
            const nextStage =
                plan != null &&
                (app.Status === 'Submitted' ||
                    app.Status === 'Screening' ||
                    app.Status === 'In Review' ||
                    app.Status === 'Site Visit' ||
                    app.Status === 'Team Report' ||
                    app.Status === 'Response to Report')
                    ? StagePlanRules.Next(app.Status, plan, app.Kind ?? 'Initial', followUpRequiresCommittee)
                    : null;
            const canLeaveDraft =
                decision != null &&
                decision.Status === 'Draft' &&
                DecisionRules.CanLeaveDraft({
                    ApplicationStatus: app.Status,
                    Outcome: decision.Outcome ?? null,
                    LetterText: decision.LetterText ?? null,
                    EffectiveDate: ParseDateOrNull(decision.EffectiveDate),
                    RequiresExecutiveApproval: requiresExec,
                    OpenObjections: openObjections,
                    WindowClosed: windowClosed,
                    WindowClosesAt: closesAt,
                    RequiresConditions:
                        decision.ProgramOutcomeID != null
                            ? (outcomeReqByID.get(decision.ProgramOutcomeID.toLowerCase()) ?? false)
                            : false,
                    ConditionCount: conditionCountsByDecision.get(decision.ID.toLowerCase()) ?? 0,
                }).Allowed;

            return {
                ApplicationID: app.ID,
                SubjectID: app.SubjectID,
                SubjectName: subject?.DisplayName ?? 'Unknown subject',
                ProgramID: program?.ID ?? version?.ProgramID ?? '',
                ProgramName: program?.Name ?? 'Unknown program',
                VersionLabel: version?.Label ?? '',
                RequiresScreening: requiresScreening,
                RequiresExecutiveApproval: requiresExec,
                Status: app.Status,
                Kind: app.Kind ?? 'Initial',
                FollowUpRequiresCommittee: Boolean(plan?.FollowUpRequiresCommittee),
                IsRenewal: Boolean(app.IsRenewal),
                SubmittedAt: IsoStringOrNull(app.SubmittedAt),
                StageEnteredAt: IsoStringOrNull(app.StageEnteredAt),
                RunningDays: clock.RunningDays,
                PausedDays: clock.PausedDays,
                ReviewersAssigned: assignedCount,
                ReviewersTarget: targetCount,
                OpenFindings: findingsByApp.get(app.ID.toLowerCase()) ?? 0,
                PrimaryAction: PipelineRules.PrimaryAction(app.Status, {
                    ReviewersAssigned: assignedCount,
                    ReviewersTarget: targetCount,
                    DecisionStatus: decision?.Status ?? null,
                    CanLeaveDraft: canLeaveDraft,
                    RequiresExecutiveApproval: requiresExec,
                    NextStage: nextStage,
                }),
                NextStage: nextStage,
                DecisionID: decision?.ID ?? null,
            };
        });

        const renewals: PipelineRenewalRow[] = renewalEntries.map((entry) => ({
            ...entry.Row,
            Likelihood:
                entry.OpenCycleID != null
                    ? (likelihoodResult.Scores.get(entry.OpenCycleID.toLowerCase()) ?? null)
                    : null,
        }));
        const programs: PipelineProgramOption[] = rawPrograms.map((p) => ({ ID: p.ID, Name: p.Name }));
        return {
            Kpis: kpis,
            Rows: rows,
            Total: total,
            Programs: programs,
            Notices: notices,
            Renewals: renewals,
            LikelihoodUnavailable: likelihoodResult.Unavailable,
        };
    }

    /**
     * The `Renewals` filter (FR-13.5, review plan Task 15): every Active or Expired credential of the
     * organization that `RenewalRules.PipelineState` lists — expiring within 90 days, an open cycle
     * with no application (naming a program with no Active version), a live renewal, or an expired
     * credential whose renewal is still open — soonest expiry first, limited to `programID` when given.
     */
    private renewalRows(
        credentials: readonly RawCredentialRow[],
        cycles: readonly RawCycleRow[],
        apps: readonly RawApplicationRow[],
        versions: readonly RawVersionRow[],
        programs: readonly RawProgramRow[],
        subjectsByID: ReadonlyMap<string, RawSubjectRow>,
        programID: string | null,
        now: Date,
    ): ServerRenewalEntry[] {
        const entries: ServerRenewalEntry[] = [];
        for (const credential of credentials) {
            if (programID != null && !UUIDsEqual(credential.ProgramID, programID)) {
                continue;
            }
            const cycle = cycles.find((c) => UUIDsEqual(c.CredentialID, credential.ID)) ?? null;
            const renewal = cycle != null ? (apps.find((a) => a.CycleID != null && UUIDsEqual(a.CycleID, cycle.ID)) ?? null) : null;
            const expiresOn = ParseDateOrNull(credential.ExpiresOn) ?? now;
            const listed = RenewalRules.PipelineState({
                CredentialStatus: credential.Status,
                ExpiresOn: expiresOn,
                Today: now,
                CycleStatus: cycle?.Status ?? null,
                RenewalApplicationStatus: renewal?.Status ?? null,
                HasActiveVersion: versions.some((v) => UUIDsEqual(v.ProgramID, credential.ProgramID) && v.Status === 'Active'),
            });
            if (listed == null) {
                continue;
            }
            entries.push({
                Row: {
                    CredentialID: credential.ID,
                    SubjectID: credential.SubjectID,
                    SubjectName: subjectsByID.get(credential.SubjectID.toLowerCase())?.DisplayName ?? 'Unknown subject',
                    ProgramName: programs.find((p) => UUIDsEqual(p.ID, credential.ProgramID))?.Name ?? 'Unknown program',
                    CredentialNumber: credential.CredentialNumber,
                    CredentialStatus: credential.Status,
                    ExpiresOn: FormatDateOnlyIso(credential.ExpiresOn) ?? '',
                    CycleStatus: cycle?.Status ?? null,
                    WindowOpensOn: cycle != null ? FormatDateOnlyIso(cycle.WindowOpensOn) : null,
                    WindowClosesOn: cycle != null ? FormatDateOnlyIso(cycle.WindowClosesOn) : null,
                    State: listed.State,
                    Note: listed.Note,
                    RenewalApplicationID: renewal?.ID ?? null,
                    RenewalApplicationStatus: renewal?.Status ?? null,
                },
                OpenCycleID: cycle != null && cycle.Status === 'Open' ? cycle.ID : null,
            });
        }
        return entries;
    }

    /**
     * Reads renewal scores for the admitted open cycles as the system user. A failure leaves the
     * Pipeline loaded with every `Likelihood` null and `LikelihoodUnavailable` true.
     */
    private async loadLikelihoods(
        openCycleIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<{ Scores: ReadonlyMap<string, RenewalLikelihoodScore>; Unavailable: boolean }> {
        if (openCycleIDs.length === 0) {
            return { Scores: new Map(), Unavailable: false };
        }
        try {
            return { Scores: await RenewalLikelihood.For(openCycleIDs, provider), Unavailable: false };
        } catch (err: unknown) {
            LogError(`Reading renewal scores for the Pipeline failed: ${err instanceof Error ? err.message : String(err)}`);
            return { Scores: new Map(), Unavailable: true };
        }
    }

    /**
     * The organization's notifications that stopped after their last delivery attempt (plan Task 11):
     * outbox rows about one of its applications, undelivered, with every attempt used. The outbox has no
     * role at all, so it is read as the system user, with the organization's applications in the filter.
     */
    private async loadNotices(
        organizationID: string,
        provider: IMetadataProvider,
        subjectsByID: ReadonlyMap<string, RawSubjectRow>,
        apps: readonly RawApplicationRow[],
    ): Promise<PipelineNotice[]> {
        const subjectsView = this.view(CredentialingEntity.Subject, provider);
        const applicationsView = this.view(CredentialingEntity.Application, provider);
        const orgID = EscapeSQLString(organizationID);
        const system = SystemUser.Get('Reading undelivered notifications for the Pipeline');
        const result = await RunView.FromMetadataProvider(provider).RunView<RawNoticeRow>(
            {
                EntityName: CredentialingEntity.NotificationLog,
                ExtraFilter:
                    `DeliveredAt IS NULL AND Attempts >= ${Notifications.MaxAttempts} AND ISJSON(Target) = 1 AND ` +
                    `TRY_CAST(JSON_VALUE(Target, '$.ApplicationID') AS UNIQUEIDENTIFIER) IN ` +
                    `(SELECT a.ID FROM ${applicationsView} a INNER JOIN ${subjectsView} s ON s.ID = a.SubjectID WHERE s.AccreditingOrganizationID = '${orgID}')`,
                Fields: ['Title', 'Target', 'LastError', '__mj_UpdatedAt'],
                OrderBy: '__mj_UpdatedAt DESC',
                MaxRows: PIPELINE_NOTICE_LIMIT,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!result.Success) {
            throw new Error(`Reading undelivered notifications failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        const subjectOfApp = new Map(apps.map((a) => [a.ID.toLowerCase(), subjectsByID.get(a.SubjectID.toLowerCase())?.DisplayName ?? null]));
        return (result.Results ?? []).map((row) => {
            const applicationID = ParseNotificationTarget(row.Target)?.ApplicationID ?? null;
            const subject = applicationID != null ? (subjectOfApp.get(applicationID.toLowerCase()) ?? null) : null;
            return {
                Text: `The notification "${row.Title}"${subject != null ? ` about ${subject}` : ''} could not be delivered after ${Notifications.MaxAttempts} attempts: ${row.LastError ?? 'no reason was recorded.'}`,
                ApplicationID: applicationID,
                At: IsoStringOrNull(row.__mj_UpdatedAt) ?? '',
            };
        });
    }

    private async loadPagedCounts(
        pagedApps: readonly RawApplicationRow[],
        orgID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{
        assignmentsByApp: Map<string, number>;
        findingsByApp: Map<string, number>;
        decisionsByApp: Map<string, RawPipelineDecisionRow>;
        objectionsByApp: Map<string, number>;
        conditionCountsByDecision: Map<string, number>;
        outcomeReqByID: Map<string, boolean>;
    }> {
        const assignmentsByApp = new Map<string, number>();
        const findingsByApp = new Map<string, number>();
        const decisionsByApp = new Map<string, RawPipelineDecisionRow>();
        const objectionsByApp = new Map<string, number>();
        const conditionCountsByDecision = new Map<string, number>();
        const outcomeReqByID = new Map<string, boolean>();
        if (pagedApps.length === 0) {
            return { assignmentsByApp, findingsByApp, decisionsByApp, objectionsByApp, conditionCountsByDecision, outcomeReqByID };
        }
        const idList = pagedApps.map((a) => `'${EscapeSQLString(a.ID)}'`).join(', ');
        const decisionsView = this.view(CredentialingEntity.Decision, provider);
        const programsView = this.view(CredentialingEntity.Program, provider);
        const [assignments, findings, decisions, objections, conditions, outcomes] = await this.runBatch(
            [
                {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: `ApplicationID IN (${idList}) AND Status <> 'Withdrawn'`,
                    Fields: ['ApplicationID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter:
                        `ApplicationID IN (${idList}) AND Status = 'Open' AND ObservationType IN ('Finding', 'Discrepancy', 'Flag') ` +
                        `AND IsSuperseded = 0 AND EvaluationRunID IS NULL`,
                    Fields: ['ApplicationID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Decision,
                    ExtraFilter: `ApplicationID IN (${idList})`,
                    Fields: ['ID', 'ApplicationID', 'Status', 'ProgramOutcomeID', 'Outcome', 'LetterText', 'EffectiveDate'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.CommitteeObjection,
                    ExtraFilter: `ApplicationID IN (${idList}) AND Status = 'Open'`,
                    Fields: ['ApplicationID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.DecisionCondition,
                    ExtraFilter: `DecisionID IN (SELECT d.ID FROM ${decisionsView} d WHERE d.ApplicationID IN (${idList}))`,
                    Fields: ['DecisionID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ProgramOutcome,
                    ExtraFilter: `ProgramID IN (SELECT p.ID FROM ${programsView} p WHERE p.AccreditingOrganizationID = '${orgID}')`,
                    Fields: ['ID', 'RequiresConditions'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            provider,
            user,
        );
        for (const row of assignments as RawAppCountRow[]) {
            const key = row.ApplicationID.toLowerCase();
            assignmentsByApp.set(key, (assignmentsByApp.get(key) ?? 0) + 1);
        }
        for (const row of findings as RawAppCountRow[]) {
            const key = row.ApplicationID.toLowerCase();
            findingsByApp.set(key, (findingsByApp.get(key) ?? 0) + 1);
        }
        for (const row of decisions as RawPipelineDecisionRow[]) {
            decisionsByApp.set(row.ApplicationID.toLowerCase(), row);
        }
        for (const row of objections as RawAppCountRow[]) {
            const key = row.ApplicationID.toLowerCase();
            objectionsByApp.set(key, (objectionsByApp.get(key) ?? 0) + 1);
        }
        for (const row of conditions as RawConditionCountRow[]) {
            const key = row.DecisionID.toLowerCase();
            conditionCountsByDecision.set(key, (conditionCountsByDecision.get(key) ?? 0) + 1);
        }
        for (const row of outcomes as RawOutcomeReqRow[]) {
            outcomeReqByID.set(row.ID.toLowerCase(), row.RequiresConditions === true || row.RequiresConditions === 1);
        }
        return { assignmentsByApp, findingsByApp, decisionsByApp, objectionsByApp, conditionCountsByDecision, outcomeReqByID };
    }

    private computeKpis(
        apps: readonly RawApplicationRow[],
        pausesByApp: ReadonlyMap<string, Array<{ PausedAt: Date; ResumedAt: Date | null }>>,
        credentials: readonly RawCredentialRow[],
        now: Date,
    ): Omit<PipelineKpis, 'OpenCyclesWithoutApplication'> {
        let active = 0;
        let inCommitteeWindow = 0;
        let clocksPaused = 0;
        const currentYear = now.getUTCFullYear();
        const currentYearDays: number[] = [];
        const priorYearDays: number[] = [];

        for (const app of apps) {
            if (ApplicationLifecycleRules.IsLive(app.Status)) {
                active += 1;
            }
            if (app.Status === 'Committee') {
                const closesAt = ParseDateOrNull(app.CommitteeWindowClosesAt);
                if (closesAt == null || closesAt.getTime() > now.getTime()) {
                    inCommitteeWindow += 1;
                }
            }
            if (app.Status === 'Info Requested') {
                clocksPaused += 1;
            }
            const submittedAt = ParseDateOrNull(app.SubmittedAt);
            const decidedAt = ParseDateOrNull(app.DecidedAt);
            if (submittedAt != null && decidedAt != null && (app.Status === 'Decided' || app.Status === 'Closed')) {
                const runningMs = ClockRules.RunningMilliseconds(
                    submittedAt,
                    decidedAt,
                    pausesByApp.get(app.ID.toLowerCase()) ?? [],
                );
                const days = MillisecondsToDays(runningMs);
                const decidedYear = decidedAt.getUTCFullYear();
                if (decidedYear === currentYear) {
                    currentYearDays.push(days);
                } else if (decidedYear === currentYear - 1) {
                    priorYearDays.push(days);
                }
            }
        }

        const todayStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
        const cutoffMs = todayStartMs + 90 * DAY_MS;
        let expiringIn90 = 0;
        for (const cred of credentials) {
            const expires = ParseDateOrNull(cred.ExpiresOn);
            if (expires == null) continue;
            const expMs = Date.UTC(expires.getUTCFullYear(), expires.getUTCMonth(), expires.getUTCDate());
            if (expMs >= todayStartMs && expMs <= cutoffMs) {
                expiringIn90 += 1;
            }
        }

        return {
            Active: active,
            InCommitteeWindow: inCommitteeWindow,
            ClocksPaused: clocksPaused,
            MedianCycleDays: this.median(currentYearDays),
            MedianCycleDaysPriorYear: this.median(priorYearDays),
            CredentialsExpiringIn90Days: expiringIn90,
        };
    }

    private median(values: number[]): number | null {
        if (values.length === 0) return null;
        const sorted = [...values].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const raw = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        return Math.round(raw * 10) / 10;
    }

    private groupPauses(
        rawPauses: readonly RawPauseRow[],
    ): Map<string, Array<{ PausedAt: Date; ResumedAt: Date | null }>> {
        const grouped = new Map<string, Array<{ PausedAt: Date; ResumedAt: Date | null }>>();
        for (const p of rawPauses) {
            const pausedAt = ParseDateOrNull(p.PausedAt);
            if (pausedAt == null) continue;
            const key = p.ApplicationID.toLowerCase();
            const list = grouped.get(key) ?? [];
            list.push({ PausedAt: pausedAt, ResumedAt: ParseDateOrNull(p.ResumedAt) });
            grouped.set(key, list);
        }
        return grouped;
    }

    private clockUntil(app: RawApplicationRow, now: Date): Date {
        return (
            ParseDateOrNull(app.DecidedAt) ??
            ParseDateOrNull(app.ClosedAt) ??
            ParseDateOrNull(app.WithdrawnAt) ??
            now
        );
    }

    private async runBatch(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo): Promise<unknown[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load pipeline.');
        }
        return results.map((r) => r.Results ?? []);
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetPipeline needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
