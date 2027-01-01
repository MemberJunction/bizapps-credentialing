import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetDashboardOperation,
    NOT_FOUND_REASON,
    type ApplicationStatus,
    type CredentialStatus,
    type DashboardAgreementMonth,
    type DashboardAiCostMonth,
    type DashboardCredentialStatusCount,
    type DashboardDecisionsMonth,
    type DashboardPipelineStageCount,
    type DashboardRenewalsSummary,
    type DecisionOutcome,
    type GetDashboardInput,
    type GetDashboardOutput,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { ParseDateOrNull, PipelineSeams } from './PipelineSupport.js';

const PROMPT_RUNS_ENTITY = 'MJ: AI Prompt Runs';
const DAY_MS = 86_400_000;
const PROMPT_RUN_CHUNK_SIZE = 500;

const STAGE_ORDER: readonly ApplicationStatus[] = [
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
    'Withdrawn',
];

interface RawOrgRow {
    ID: string;
}

interface RawProgramRow {
    ID: string;
    Name: string;
}

interface RawAppRow {
    ID: string;
    Status: ApplicationStatus;
    IsRenewal: boolean | number;
    DecidedAt: Date | string | null;
    ClosedAt: Date | string | null;
}

interface RawDecisionRow {
    ApplicationID: string;
    Outcome: DecisionOutcome;
    SignedAt: Date | string | null;
}

interface RawAgreementRow {
    Period: string;
    AgreeCount: number;
    DisagreeCount: number;
}

interface RawCredentialRow {
    ProgramID: string;
    Status: CredentialStatus;
    ExpiresOn: Date | string;
}

interface RawObservationPromptRow {
    ApplicationID: string;
    AIPromptRunID: string;
}

interface RawAppDocRow {
    ApplicationID: string;
    EvidenceDocumentID: string;
}

interface RawExtractionPromptRow {
    EvidenceDocumentID: string;
    AIPromptRunID: string;
}

/** The cost columns of one `MJ: AI Prompt Runs` row, as the dashboard reads them. */
export interface RawPromptRunCostRow {
    ID: string;
    Cost: number | null;
    DescendantCost: number | null;
    TotalCost: number | null;
    RunAt: Date | string;
}

function recordedPromptCost(run: RawPromptRunCostRow): number | null {
    if (run.Cost == null && run.DescendantCost == null) {
        return null;
    }
    if (run.TotalCost != null) {
        return Number(run.TotalCost);
    }
    return Number(run.Cost ?? 0) + Number(run.DescendantCost ?? 0);
}

function asBool(value: boolean | number): boolean {
    return value === true || value === 1;
}

function utcMonthOf(value: Date | string | null | undefined): string | null {
    const parsed = ParseDateOrNull(value);
    if (parsed == null) return null;
    const year = parsed.getUTCFullYear();
    const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
}

function roundRate(value: number): number {
    return Math.round(value * 10_000) / 10_000;
}

/** Units of 1e-8 per currency unit: prompt run costs are `decimal(19,8)`, so every recorded cost is a whole number of them. */
const COST_UNITS = 100_000_000;

/** A recorded cost as a whole number of 1e-8 units (exact for any `decimal(19,8)` value read as a number). */
function costUnits(cost: number): number {
    return Math.round(cost * COST_UNITS);
}

/**
 * The mean of `totalUnits` (1e-8 units) over `count`, rounded half up to six decimals. Summing whole units keeps the
 * total exact whatever order the runs come in, and the one division rounds the exact mean: adding the costs as
 * floating-point numbers made a mean that falls on a half of the sixth decimal round either way.
 */
function meanCostRounded(totalUnits: number, count: number): number {
    return Math.round(totalUnits / (count * 100)) / 1_000_000;
}

/**
 * Server body of `Credentialing.GetDashboard` (FR-16.2): loads the executive dashboard read model
 * for one accrediting organization (optionally filtered to one program) in at most 2 batched round
 * trips. Organization rows are read as the calling staff member under RLS; AI prompt-run costs are
 * read as the system user only for prompt runs belonging to that organization's live applications.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDashboard)
export class GetDashboardServerOperation extends GetDashboardOperation {
    protected override async Authorize(_input: GetDashboardInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetDashboardInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetDashboardOutput> {
        if (input.AccreditingOrganizationID == null || !IsValidUUID(input.AccreditingOrganizationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const programID = input.ProgramID?.trim() || null;
        if (programID != null && !IsValidUUID(programID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const orgID = EscapeSQLString(input.AccreditingOrganizationID);
        const batch = this.buildPrimaryBatch(orgID, programID, provider);
        const results = await this.runBatch(batch, provider, user);

        const orgRows = results[0] as RawOrgRow[];
        if (orgRows.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const rawPrograms = results[1] as RawProgramRow[];
        if (programID != null && !rawPrograms.some((p) => UUIDsEqual(p.ID, programID))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const rawApps = results[2] as RawAppRow[];
        const rawDecisions = results[3] as RawDecisionRow[];
        const rawAgreements = results[4] as RawAgreementRow[];
        const rawCredentials = results[5] as RawCredentialRow[];
        const rawObservations = results[6] as RawObservationPromptRow[];
        const rawAppDocs = results[7] as RawAppDocRow[];
        const rawExtractions = results[8] as RawExtractionPromptRow[];

        const appPromptPairs = this.collectAppPromptPairs(rawObservations, rawAppDocs, rawExtractions);
        const promptRunsByID = await this.loadPromptRuns(appPromptPairs, provider);

        const now = PipelineSeams.Now();
        return {
            PipelineByStage: GetDashboardServerOperation.BuildPipelineByStage(rawApps),
            DecisionsPerMonth: this.buildDecisionsPerMonth(rawDecisions, rawApps),
            AgreementTrend: this.buildAgreementTrend(rawAgreements),
            AiCostPerApplication: GetDashboardServerOperation.BuildAiCostPerApplication(appPromptPairs, promptRunsByID),
            CredentialsByStatus: this.buildCredentialsByStatus(rawCredentials, rawPrograms),
            Renewals: this.buildRenewals(rawCredentials, rawApps, now),
            IncludesHistorical: false,
        };
    }

    /** Aggregates non-historical application counts in canonical pipeline stage order. */
    public static BuildPipelineByStage(
        apps: ReadonlyArray<{ Status: ApplicationStatus }>,
    ): DashboardPipelineStageCount[] {
        const counts = new Map<ApplicationStatus, number>();
        for (const app of apps) {
            counts.set(app.Status, (counts.get(app.Status) ?? 0) + 1);
        }
        return STAGE_ORDER.filter((status) => (counts.get(status) ?? 0) > 0).map((status) => ({
            Status: status,
            Count: counts.get(status) ?? 0,
        }));
    }

    private buildPrimaryBatch(orgID: string, programID: string | null, provider: IMetadataProvider): RunViewParams[] {
        const subjectsView = this.view(CredentialingEntity.Subject, provider);
        const programsView = this.view(CredentialingEntity.Program, provider);
        const versionsView = this.view(CredentialingEntity.ProgramVersion, provider);
        const appsView = this.view(CredentialingEntity.Application, provider);
        const appDocsView = this.view(CredentialingEntity.ApplicationDocument, provider);

        const escapedProg = programID != null ? EscapeSQLString(programID) : null;
        const appProgramClause =
            escapedProg != null
                ? ` AND ProgramVersionID IN (SELECT v.ID FROM ${versionsView} v WHERE v.ProgramID = '${escapedProg}')`
                : '';
        const directProgramClause = escapedProg != null ? ` AND ProgramID = '${escapedProg}'` : '';
        const liveAppsSubquery =
            `SELECT a.ID FROM ${appsView} a INNER JOIN ${subjectsView} s ON s.ID = a.SubjectID ` +
            `WHERE s.AccreditingOrganizationID = '${orgID}' AND a.IsHistorical = 0` +
            (escapedProg != null
                ? ` AND a.ProgramVersionID IN (SELECT v.ID FROM ${versionsView} v WHERE v.ProgramID = '${escapedProg}')`
                : '');

        return [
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
                EntityName: CredentialingEntity.Application,
                ExtraFilter:
                    `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}') ` +
                    `AND IsHistorical = 0${appProgramClause}`,
                Fields: ['ID', 'Status', 'IsRenewal', 'DecidedAt', 'ClosedAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter: `ApplicationID IN (${liveAppsSubquery}) AND IsImported = 0 AND Status = 'Signed' AND Outcome IS NOT NULL`,
                Fields: ['ApplicationID', 'Outcome', 'SignedAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.AgreementStatistic,
                ExtraFilter:
                    `ProgramID IN (SELECT p.ID FROM ${programsView} p WHERE p.AccreditingOrganizationID = '${orgID}'` +
                    `${escapedProg != null ? ` AND p.ID = '${escapedProg}'` : ''}) AND RTRIM(Period) <> 'ALL'`,
                Fields: ['Period', 'AgreeCount', 'DisagreeCount'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter:
                    `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}')` +
                    directProgramClause,
                Fields: ['ProgramID', 'Status', 'ExpiresOn'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ReviewObservation,
                ExtraFilter: `ApplicationID IN (${liveAppsSubquery}) AND EvaluationRunID IS NULL AND IsImported = 0 AND AIPromptRunID IS NOT NULL`,
                Fields: ['ApplicationID', 'AIPromptRunID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ApplicationDocument,
                ExtraFilter: `ApplicationID IN (${liveAppsSubquery}) AND EvidenceDocumentID IS NOT NULL`,
                Fields: ['ApplicationID', 'EvidenceDocumentID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Extraction,
                ExtraFilter:
                    `EvidenceDocumentID IN (SELECT ad.EvidenceDocumentID FROM ${appDocsView} ad ` +
                    `WHERE ad.ApplicationID IN (${liveAppsSubquery}) AND ad.EvidenceDocumentID IS NOT NULL) AND AIPromptRunID IS NOT NULL`,
                Fields: ['EvidenceDocumentID', 'AIPromptRunID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];
    }

    private collectAppPromptPairs(
        observations: readonly RawObservationPromptRow[],
        appDocs: readonly RawAppDocRow[],
        extractions: readonly RawExtractionPromptRow[],
    ): Array<{ ApplicationID: string; PromptRunID: string }> {
        const seen = new Set<string>();
        const pairs: Array<{ ApplicationID: string; PromptRunID: string }> = [];
        const addPair = (appID: string, promptRunID: string): void => {
            const normApp = appID.toLowerCase();
            const normRun = promptRunID.toLowerCase();
            const key = `${normApp}|${normRun}`;
            if (seen.has(key)) return;
            seen.add(key);
            pairs.push({ ApplicationID: normApp, PromptRunID: normRun });
        };

        for (const obs of observations) {
            addPair(obs.ApplicationID, obs.AIPromptRunID);
        }

        const appsByDoc = new Map<string, string[]>();
        for (const doc of appDocs) {
            const docKey = doc.EvidenceDocumentID.toLowerCase();
            const list = appsByDoc.get(docKey) ?? [];
            list.push(doc.ApplicationID);
            appsByDoc.set(docKey, list);
        }
        for (const ext of extractions) {
            const docApps = appsByDoc.get(ext.EvidenceDocumentID.toLowerCase());
            if (docApps == null) continue;
            for (const appID of docApps) {
                addPair(appID, ext.AIPromptRunID);
            }
        }
        return pairs;
    }

    private async loadPromptRuns(
        pairs: readonly { ApplicationID: string; PromptRunID: string }[],
        provider: IMetadataProvider,
    ): Promise<Map<string, RawPromptRunCostRow>> {
        const map = new Map<string, RawPromptRunCostRow>();
        const uniqueIDs = [...new Set(pairs.map((p) => p.PromptRunID))];
        if (uniqueIDs.length === 0) {
            return map;
        }
        const system = SystemUser.Get('Reading prompt run costs for the executive dashboard');
        const params: RunViewParams[] = [];
        for (let i = 0; i < uniqueIDs.length; i += PROMPT_RUN_CHUNK_SIZE) {
            const chunk = uniqueIDs.slice(i, i + PROMPT_RUN_CHUNK_SIZE);
            const idList = chunk.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
            params.push({
                EntityName: PROMPT_RUNS_ENTITY,
                ExtraFilter: `ID IN (${idList})`,
                Fields: ['ID', 'Cost', 'DescendantCost', 'TotalCost', 'RunAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
        }
        const results = await RunView.FromMetadataProvider(provider).RunViews<RawPromptRunCostRow>(params, system);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading AI prompt run costs failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        for (const res of results) {
            for (const row of res.Results ?? []) {
                map.set(row.ID.toLowerCase(), row);
            }
        }
        return map;
    }

    private buildDecisionsPerMonth(
        decisions: readonly RawDecisionRow[],
        apps: readonly RawAppRow[],
    ): DashboardDecisionsMonth[] {
        const decidedAtByApp = new Map(apps.map((a) => [a.ID.toLowerCase(), a.DecidedAt]));
        const byMonth = new Map<string, { Approved: number; Deferred: number; Denied: number }>();

        for (const d of decisions) {
            const month = utcMonthOf(d.SignedAt ?? decidedAtByApp.get(d.ApplicationID.toLowerCase()));
            if (month == null) continue;
            const bucket = byMonth.get(month) ?? { Approved: 0, Deferred: 0, Denied: 0 };
            if (d.Outcome === 'Approved') bucket.Approved += 1;
            else if (d.Outcome === 'Deferred') bucket.Deferred += 1;
            else if (d.Outcome === 'Denied') bucket.Denied += 1;
            byMonth.set(month, bucket);
        }

        return [...byMonth.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([Month, counts]) => ({ Month, ...counts }));
    }

    private buildAgreementTrend(rows: readonly RawAgreementRow[]): DashboardAgreementMonth[] {
        const byMonth = new Map<string, { Agree: number; Total: number }>();
        for (const row of rows) {
            const month = row.Period.trim();
            if (month === 'ALL' || month.length === 0) continue;
            const agree = Number(row.AgreeCount);
            const total = agree + Number(row.DisagreeCount);
            const bucket = byMonth.get(month) ?? { Agree: 0, Total: 0 };
            bucket.Agree += agree;
            bucket.Total += total;
            byMonth.set(month, bucket);
        }
        return [...byMonth.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([Month, counts]) => ({
                Month,
                AgreeRate: counts.Total > 0 ? roundRate(counts.Agree / counts.Total) : null,
            }));
    }

    /**
     * AI cost per application by UTC month of the prompt run: the mean, over the applications that have a priced run in
     * the month, of their runs' recorded cost (exact, rounded half up to six decimals), and the count of unpriced runs.
     */
    public static BuildAiCostPerApplication(
        pairs: readonly { ApplicationID: string; PromptRunID: string }[],
        promptRunsByID: ReadonlyMap<string, RawPromptRunCostRow>,
    ): DashboardAiCostMonth[] {
        const byMonth = new Map<string, { PricedUnits: number; PricedApps: Set<string>; UnpricedRuns: number }>();
        for (const pair of pairs) {
            const run = promptRunsByID.get(pair.PromptRunID);
            if (run == null) continue;
            const month = utcMonthOf(run.RunAt);
            if (month == null) continue;
            const bucket = byMonth.get(month) ?? { PricedUnits: 0, PricedApps: new Set<string>(), UnpricedRuns: 0 };
            const cost = recordedPromptCost(run);
            if (cost == null) {
                bucket.UnpricedRuns += 1;
            } else {
                bucket.PricedUnits += costUnits(cost);
                bucket.PricedApps.add(pair.ApplicationID);
            }
            byMonth.set(month, bucket);
        }
        return [...byMonth.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([Month, bucket]) => ({
                Month,
                Cost: bucket.PricedApps.size > 0 ? meanCostRounded(bucket.PricedUnits, bucket.PricedApps.size) : null,
                UnpricedRuns: bucket.UnpricedRuns,
            }));
    }

    private buildCredentialsByStatus(
        credentials: readonly RawCredentialRow[],
        programs: readonly RawProgramRow[],
    ): DashboardCredentialStatusCount[] {
        const programNameByID = new Map(programs.map((p) => [p.ID.toLowerCase(), p.Name]));
        const counts = new Map<string, DashboardCredentialStatusCount>();
        for (const cred of credentials) {
            const programName = programNameByID.get(cred.ProgramID.toLowerCase()) ?? 'Unknown program';
            const key = `${programName}\0${cred.Status}`;
            const existing = counts.get(key);
            if (existing != null) {
                existing.Count += 1;
            } else {
                counts.set(key, { ProgramName: programName, Status: cred.Status, Count: 1 });
            }
        }
        return [...counts.values()].sort(
            (a, b) => a.ProgramName.localeCompare(b.ProgramName) || a.Status.localeCompare(b.Status),
        );
    }

    private buildRenewals(
        credentials: readonly RawCredentialRow[],
        apps: readonly RawAppRow[],
        now: Date,
    ): DashboardRenewalsSummary {
        const todayStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
        const cutoffMs = todayStartMs + 90 * DAY_MS;
        let dueNext90Days = 0;
        for (const cred of credentials) {
            if (cred.Status !== 'Active') continue;
            const expires = ParseDateOrNull(cred.ExpiresOn);
            if (expires == null) continue;
            const expMs = Date.UTC(expires.getUTCFullYear(), expires.getUTCMonth(), expires.getUTCDate());
            if (expMs >= todayStartMs && expMs <= cutoffMs) {
                dueNext90Days += 1;
            }
        }

        const currentYear = now.getUTCFullYear();
        let completedThisYear = 0;
        for (const app of apps) {
            if (!asBool(app.IsRenewal) || (app.Status !== 'Decided' && app.Status !== 'Closed')) {
                continue;
            }
            const completedAt = ParseDateOrNull(app.DecidedAt ?? app.ClosedAt);
            if (completedAt != null && completedAt.getUTCFullYear() === currentYear) {
                completedThisYear += 1;
            }
        }
        return { DueNext90Days: dueNext90Days, CompletedThisYear: completedThisYear };
    }

    private async runBatch(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo): Promise<unknown[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load dashboard.');
        }
        return results.map((r) => r.Results ?? []);
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetDashboard needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
