import type {
    CredentialStatus,
    DashboardAgreementMonth,
    DashboardAiCostMonth,
    DashboardCredentialStatusCount,
    DashboardDecisionsMonth,
    DashboardPipelineStageCount,
    GetDashboardOutput,
} from '@mj-biz-apps/credentialing-core';
import { FormatAgreeRate, FormatChartPercent, NOT_MEASURED_LABEL } from '../trust/trust-model';

export { FormatAgreeRate, FormatChartPercent, NOT_MEASURED_LABEL };

/** Shown wherever an AI prompt run has no recorded cost (never rendered as 0). */
export const UNPRICED_LABEL = 'Unpriced';

/** Subtitle notice confirming historical imported applications are excluded from all dashboard figures. */
export const LIVE_APPLICATIONS_NOTICE = 'Live applications only (historical imported applications excluded).';

const CREDENTIAL_STATUS_ORDER: readonly CredentialStatus[] = ['Active', 'Expired', 'Suspended', 'Revoked'];

/** Chart series shape matching `@memberjunction/ng-charts` `ChartSeries`. */
export interface DashboardChartSeries {
    Name: string;
    Values: ReadonlyArray<number | null>;
    Color?: string;
}

/** Pipeline-by-stage bar chart + accessible table rows. */
export interface DashboardPipelineChartData {
    Categories: string[];
    Series: DashboardChartSeries[];
    HasData: boolean;
    TableRows: Array<{ Status: string; Count: number }>;
}

/** Decisions-per-month stacked bar chart + accessible table rows. */
export interface DashboardDecisionsChartData {
    Categories: string[];
    Series: DashboardChartSeries[];
    HasData: boolean;
    TableRows: Array<{ Month: string; Approved: number; Deferred: number; Denied: number; Total: number }>;
}

/** Monthly agreement trend area chart + accessible table rows. */
export interface DashboardAgreementChartData {
    Categories: string[];
    Series: DashboardChartSeries[];
    HasMeasuredData: boolean;
    TableRows: Array<{ Month: string; AgreeRateText: string }>;
}

/** Monthly AI cost per application bar chart + accessible table rows. */
export interface DashboardAiCostChartData {
    Categories: string[];
    Series: DashboardChartSeries[];
    HasMeasuredData: boolean;
    HasAnyRows: boolean;
    TableRows: Array<{ Month: string; CostText: string; UnpricedRuns: number; HasUnpriced: boolean }>;
}

/** Credentials-by-program-and-status stacked bar chart + accessible table rows. */
export interface DashboardCredentialsChartData {
    Categories: string[];
    Series: DashboardChartSeries[];
    HasData: boolean;
    TableRows: Array<{ ProgramName: string; Status: string; Count: number }>;
}

/** Top-level KPI strip values derived from a dashboard payload. */
export interface DashboardSummaryKpis {
    LiveApplications: number;
    SignedDecisions: number;
    LatestAgreementText: string;
    ActiveCredentials: number;
}

/** Formats a USD cost figure, or returns {@link UNPRICED_LABEL} when null. */
export function FormatCurrency(cost: number | null | undefined): string {
    if (cost == null || !Number.isFinite(cost)) {
        return UNPRICED_LABEL;
    }
    if (cost > 0 && cost < 0.01) {
        return `$${cost.toFixed(4)}`;
    }
    return `$${cost.toFixed(2)}`;
}

/** Formats a chart currency axis/tooltip value. */
export function FormatChartCurrency(value: number): string {
    return FormatCurrency(value);
}

/** Formats a whole-number count for chart axes and tooltips. */
export function FormatCount(value: number): string {
    if (!Number.isFinite(value)) {
        return '0';
    }
    return Math.round(value).toLocaleString();
}

/**
 * Formats an AI cost month cell/callout: shows `Unpriced` alone when no run has a recorded cost,
 * or shows `Unpriced` beside the cost figure when unpriced runs exist alongside priced runs.
 */
export function FormatAiCostLabel(row: DashboardAiCostMonth): string {
    if (row.Cost == null) {
        return row.UnpricedRuns > 0
            ? `${UNPRICED_LABEL} (${row.UnpricedRuns} ${row.UnpricedRuns === 1 ? 'run' : 'runs'})`
            : NOT_MEASURED_LABEL;
    }
    const figure = FormatCurrency(row.Cost);
    if (row.UnpricedRuns > 0) {
        return `${figure} (${UNPRICED_LABEL}: ${row.UnpricedRuns} ${row.UnpricedRuns === 1 ? 'run' : 'runs'})`;
    }
    return figure;
}

/** Builds bar chart and table data for live applications by pipeline stage. */
export function BuildPipelineChartData(stages: readonly DashboardPipelineStageCount[]): DashboardPipelineChartData {
    const tableRows = stages.map((s) => ({ Status: s.Status, Count: s.Count }));
    if (tableRows.length === 0) {
        return { Categories: [], Series: [], HasData: false, TableRows: [] };
    }
    return {
        Categories: tableRows.map((r) => r.Status),
        Series: [{ Name: 'Live applications', Values: tableRows.map((r) => r.Count) }],
        HasData: true,
        TableRows: tableRows,
    };
}

/** Builds stacked bar chart and table data for signed live decisions per month. */
export function BuildDecisionsChartData(months: readonly DashboardDecisionsMonth[]): DashboardDecisionsChartData {
    const tableRows = months.map((m) => ({
        Month: m.Month,
        Approved: m.Approved,
        Deferred: m.Deferred,
        Denied: m.Denied,
        Total: m.Approved + m.Deferred + m.Denied,
    }));
    if (tableRows.length === 0) {
        return { Categories: [], Series: [], HasData: false, TableRows: [] };
    }
    return {
        Categories: tableRows.map((r) => r.Month),
        Series: [
            { Name: 'Approved', Values: tableRows.map((r) => r.Approved) },
            { Name: 'Deferred', Values: tableRows.map((r) => r.Deferred) },
            { Name: 'Denied', Values: tableRows.map((r) => r.Denied) },
        ],
        HasData: true,
        TableRows: tableRows,
    };
}

/** Builds area chart and table data for monthly reviewer agreement. */
export function BuildAgreementChartData(points: readonly DashboardAgreementMonth[]): DashboardAgreementChartData {
    const tableRows = points.map((p) => ({
        Month: p.Month,
        AgreeRateText: FormatAgreeRate(p.AgreeRate),
    }));
    const hasMeasured = points.some((p) => p.AgreeRate != null);
    if (!hasMeasured || points.length === 0) {
        return { Categories: [], Series: [], HasMeasuredData: false, TableRows: tableRows };
    }
    return {
        Categories: points.map((p) => p.Month),
        Series: [
            {
                Name: 'Agreement rate',
                Values: points.map((p) => (p.AgreeRate == null ? null : Math.round(p.AgreeRate * 1000) / 10)),
            },
        ],
        HasMeasuredData: true,
        TableRows: tableRows,
    };
}

/** Builds bar chart and table data for monthly AI cost per application, preserving unpriced runs as null. */
export function BuildAiCostChartData(points: readonly DashboardAiCostMonth[]): DashboardAiCostChartData {
    const tableRows = points.map((p) => ({
        Month: p.Month,
        CostText: FormatAiCostLabel(p),
        UnpricedRuns: p.UnpricedRuns,
        HasUnpriced: p.UnpricedRuns > 0,
    }));
    const hasMeasured = points.some((p) => p.Cost != null);
    if (!hasMeasured || points.length === 0) {
        return {
            Categories: [],
            Series: [],
            HasMeasuredData: false,
            HasAnyRows: tableRows.length > 0,
            TableRows: tableRows,
        };
    }
    return {
        Categories: points.map((p) => p.Month),
        Series: [
            {
                Name: 'Average AI cost per application (USD)',
                Values: points.map((p) => (p.Cost == null ? null : p.Cost)),
            },
        ],
        HasMeasuredData: true,
        HasAnyRows: true,
        TableRows: tableRows,
    };
}

const MAX_CREDENTIALS_CHART_PROGRAMS = 20;

/** Builds stacked bar chart and table data for credentials by program and status. */
export function BuildCredentialsChartData(rows: readonly DashboardCredentialStatusCount[]): DashboardCredentialsChartData {
    if (rows.length === 0) {
        return { Categories: [], Series: [], HasData: false, TableRows: [] };
    }
    const totalsByProgram = new Map<string, number>();
    for (const row of rows) {
        totalsByProgram.set(row.ProgramName, (totalsByProgram.get(row.ProgramName) ?? 0) + row.Count);
    }
    const allPrograms = [...totalsByProgram.keys()];
    const activeStatuses = CREDENTIAL_STATUS_ORDER.filter((status) => rows.some((r) => r.Status === status && r.Count > 0));
    const lookup = new Map(rows.map((r) => [`${r.ProgramName}\0${r.Status}`, r.Count]));

    let chartCategories: string[];
    let chartLookup = lookup;
    if (allPrograms.length <= MAX_CREDENTIALS_CHART_PROGRAMS) {
        chartCategories = allPrograms.sort((a, b) => a.localeCompare(b));
    } else {
        const ranked = [...allPrograms].sort(
            (a, b) => (totalsByProgram.get(b) ?? 0) - (totalsByProgram.get(a) ?? 0) || a.localeCompare(b),
        );
        const topPrograms = ranked.slice(0, MAX_CREDENTIALS_CHART_PROGRAMS - 1).sort((a, b) => a.localeCompare(b));
        const topSet = new Set(topPrograms);
        const otherLabel = `Other programs (${allPrograms.length - topPrograms.length})`;
        chartCategories = [...topPrograms, otherLabel];
        chartLookup = new Map(lookup);
        for (const row of rows) {
            if (!topSet.has(row.ProgramName)) {
                const key = `${otherLabel}\0${row.Status}`;
                chartLookup.set(key, (chartLookup.get(key) ?? 0) + row.Count);
            }
        }
    }

    const series: DashboardChartSeries[] = activeStatuses.map((status) => ({
        Name: status,
        Values: chartCategories.map((prog) => chartLookup.get(`${prog}\0${status}`) ?? 0),
    }));

    return {
        Categories: chartCategories,
        Series: series,
        HasData: true,
        TableRows: rows.map((r) => ({ ProgramName: r.ProgramName, Status: r.Status, Count: r.Count })),
    };
}

/** Computes headline summary KPIs for the dashboard header cards. */
export function ComputeDashboardSummary(dashboard: GetDashboardOutput): DashboardSummaryKpis {
    const liveApplications = dashboard.PipelineByStage.reduce((sum, s) => sum + s.Count, 0);
    const signedDecisions = dashboard.DecisionsPerMonth.reduce(
        (sum, m) => sum + m.Approved + m.Deferred + m.Denied,
        0,
    );
    const latestMeasured = [...dashboard.AgreementTrend].reverse().find((m) => m.AgreeRate != null);
    const activeCredentials = dashboard.CredentialsByStatus.filter((c) => c.Status === 'Active').reduce(
        (sum, c) => sum + c.Count,
        0,
    );
    return {
        LiveApplications: liveApplications,
        SignedDecisions: signedDecisions,
        LatestAgreementText: FormatAgreeRate(latestMeasured?.AgreeRate ?? null),
        ActiveCredentials: activeCredentials,
    };
}
