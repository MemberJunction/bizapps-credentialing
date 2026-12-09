import type {
    EvaluationMode,
    EvaluationPanel,
    GetTrustOutput,
    TrustMonthlyPoint,
    TrustRow,
    TrustSectionPoint,
} from '@mj-biz-apps/credentialing-core';
import { UUIDsEqual } from '@memberjunction/global';

/** Displayed wherever an agreement statistic or replay floor has not been measured yet. */
export const NOT_MEASURED_LABEL = 'Not measured';

/** Required policy sentence shown in the Trust screen's promotion thresholds panel (FR-15.4). */
export const TRUST_DECISION_SENTENCE =
    "Applications always receive a human decision. Lowering a standard's mode is one click and needs no approval.";

/** Text shown in the action column for interpretive standards that can never be automated. */
export const INTERPRETIVE_ROW_NOTE = 'Always reviewed by people.';

/** Shown in the evaluation panel before any evaluation of the version has run. */
export const NO_EVALUATION_MESSAGE = 'No evaluation has been run for this version.';

/** How often the panel re-reads an evaluation that is still planning, replaying or judging. */
export const EVALUATION_POLL_MS = 10_000;

/** Whether an evaluation is still working (the panel keeps reading it). */
export function IsEvaluationActive(panel: EvaluationPanel | null): boolean {
    return panel != null && (panel.Status === 'Pending' || panel.Status === 'Running');
}

/** The progress line of an evaluation, in words. */
export function EvaluationProgressText(panel: EvaluationPanel): string {
    const apps = `${panel.ApplicationsDone} of ${panel.ApplicationsPlanned} historical ${panel.ApplicationsPlanned === 1 ? 'application' : 'applications'} replayed`;
    const pairs = `${panel.PairsJudged} ${panel.PairsJudged === 1 ? 'comparison' : 'comparisons'} judged`;
    return `${apps}; ${pairs}.`;
}

/** Minimal chart series shape matching `@memberjunction/ng-charts` `ChartSeries`. */
export interface TrustChartSeries {
    Name: string;
    Values: ReadonlyArray<number | null>;
    Color?: string;
}

/** Monthly agreement trend view-model shared by the area chart and its accessible table alternative. */
export interface TrustMonthlyChartData {
    Categories: string[];
    Series: TrustChartSeries[];
    HasMeasuredData: boolean;
    TableRows: Array<{
        Month: string;
        AgreeRateText: string;
    }>;
}

/** By-section agreement view-model shared by the bar chart and its accessible table alternative. */
export interface TrustSectionChartData {
    Categories: string[];
    Series: TrustChartSeries[];
    HasMeasuredData: boolean;
    TableRows: Array<{
        SectionLabel: string;
        AgreeRateText: string;
        Observations: number;
    }>;
}

/** Formats a `0..1` fraction as a percentage string, or returns {@link NOT_MEASURED_LABEL} when null. */
export function FormatAgreeRate(rate: number | null | undefined): string {
    if (rate == null || !Number.isFinite(rate)) {
        return NOT_MEASURED_LABEL;
    }
    const percent = Math.round(rate * 1000) / 10;
    return `${percent}%`;
}

/** Formats an agreement-rate axis/tooltip percentage value (already on `0..100` scale). */
export function FormatChartPercent(value: number): string {
    if (!Number.isFinite(value)) {
        return NOT_MEASURED_LABEL;
    }
    const rounded = Math.round(value * 10) / 10;
    return `${rounded}%`;
}

/** Lists lower evaluation modes available for one-click demotion from `mode`. */
export function LowerTargetsFor(mode: EvaluationMode): EvaluationMode[] {
    if (mode === 'AI Automated') {
        return ['AI Assisted', 'Human Only'];
    }
    if (mode === 'AI Assisted') {
        return ['Human Only'];
    }
    return [];
}

/** Builds series and table rows for the monthly agreement chart. */
export function BuildMonthlyChartData(points: readonly TrustMonthlyPoint[]): TrustMonthlyChartData {
    const measured = points.some((p) => p.AgreeRate != null);
    const tableRows = points.map((p) => ({
        Month: p.Month,
        AgreeRateText: FormatAgreeRate(p.AgreeRate),
    }));
    if (!measured || points.length === 0) {
        return {
            Categories: [],
            Series: [],
            HasMeasuredData: false,
            TableRows: tableRows,
        };
    }
    return {
        Categories: points.map((p) => p.Month),
        Series: [
            {
                Name: 'Agreement',
                Values: points.map((p) => (p.AgreeRate == null ? null : Math.round(p.AgreeRate * 1000) / 10)),
            },
        ],
        HasMeasuredData: true,
        TableRows: tableRows,
    };
}

/** Builds series and table rows for the by-section agreement chart. */
export function BuildSectionChartData(points: readonly TrustSectionPoint[]): TrustSectionChartData {
    const measured = points.some((p) => p.AgreeRate != null);
    const tableRows = points.map((p) => ({
        SectionLabel: `${p.SectionNumber} ${p.Name}`.trim(),
        AgreeRateText: FormatAgreeRate(p.AgreeRate),
        Observations: p.Observations,
    }));
    if (!measured || points.length === 0) {
        return {
            Categories: [],
            Series: [],
            HasMeasuredData: false,
            TableRows: tableRows,
        };
    }
    return {
        Categories: tableRows.map((r) => r.SectionLabel),
        Series: [
            {
                Name: 'Agreement',
                Values: points.map((p) => (p.AgreeRate == null ? null : Math.round(p.AgreeRate * 1000) / 10)),
            },
        ],
        HasMeasuredData: true,
        TableRows: tableRows,
    };
}

/** Returns a new {@link GetTrustOutput} with one updated ledger row and refreshed KPI mode counts. */
export function ApplyUpdatedRowToTrust(trust: GetTrustOutput, updated: TrustRow): GetTrustOutput {
    const ledger = trust.Ledger.map((row) => (UUIDsEqual(row.StandardID, updated.StandardID) ? updated : row));
    return {
        ...trust,
        Ledger: ledger,
        Kpis: {
            ...trust.Kpis,
            Automated: ledger.filter((row) => row.Mode === 'AI Automated').length,
            HumanAlways: ledger.filter((row) => row.IsInterpretive).length,
        },
    };
}
