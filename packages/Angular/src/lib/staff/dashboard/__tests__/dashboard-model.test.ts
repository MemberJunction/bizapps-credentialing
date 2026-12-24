import { describe, expect, it } from 'vitest';
import type { GetDashboardOutput } from '@mj-biz-apps/credentialing-core';
import {
    BuildAgreementChartData,
    BuildAiCostChartData,
    BuildCredentialsChartData,
    BuildDecisionsChartData,
    BuildPipelineChartData,
    ComputeDashboardSummary,
    FormatAgreeRate,
    FormatAiCostLabel,
    FormatCount,
    FormatCurrency,
    LIVE_APPLICATIONS_NOTICE,
    NOT_MEASURED_LABEL,
    UNPRICED_LABEL,
} from '../dashboard-model';

describe('dashboard-model', () => {
    it('renders unmeasured agreement rates as Not measured and unpriced costs as Unpriced (never 0)', () => {
        expect(FormatAgreeRate(null)).toBe(NOT_MEASURED_LABEL);
        expect(FormatAgreeRate(Number.NaN)).toBe(NOT_MEASURED_LABEL);
        expect(FormatAgreeRate(0)).toBe('0%');
        expect(FormatAgreeRate(0.875)).toBe('87.5%');

        expect(FormatCurrency(null)).toBe(UNPRICED_LABEL);
        expect(FormatCurrency(Number.NaN)).toBe(UNPRICED_LABEL);
        expect(FormatCurrency(0.0042)).toBe('$0.0042');
        expect(FormatCurrency(0.05)).toBe('$0.05');
        expect(FormatCurrency(12.5)).toBe('$12.50');

        expect(FormatAiCostLabel({ Month: '2026-08', Cost: null, UnpricedRuns: 1 })).toBe('Unpriced (1 run)');
        expect(FormatAiCostLabel({ Month: '2026-08', Cost: null, UnpricedRuns: 3 })).toBe('Unpriced (3 runs)');
        expect(FormatAiCostLabel({ Month: '2026-09', Cost: 0.05, UnpricedRuns: 1 })).toBe('$0.05 (Unpriced: 1 run)');
        expect(FormatAiCostLabel({ Month: '2026-10', Cost: 0.08, UnpricedRuns: 0 })).toBe('$0.08');
        expect(FormatAiCostLabel({ Month: '2026-11', Cost: null, UnpricedRuns: 0 })).toBe(NOT_MEASURED_LABEL);
        expect(FormatCount(1234)).toBe('1,234');
        expect(LIVE_APPLICATIONS_NOTICE).toContain('Live applications only');
    });

    it('builds pipeline and decisions chart data cleanly', () => {
        expect(BuildPipelineChartData([]).HasData).toBe(false);
        const pipeline = BuildPipelineChartData([
            { Status: 'Draft', Count: 4 },
            { Status: 'In Review', Count: 9 },
        ]);
        expect(pipeline.HasData).toBe(true);
        expect(pipeline.Categories).toEqual(['Draft', 'In Review']);
        expect(pipeline.Series).toEqual([{ Name: 'Live applications', Values: [4, 9] }]);
        expect(pipeline.TableRows).toEqual([
            { Status: 'Draft', Count: 4 },
            { Status: 'In Review', Count: 9 },
        ]);

        expect(BuildDecisionsChartData([]).HasData).toBe(false);
        const decisions = BuildDecisionsChartData([
            { Month: '2026-10', Approved: 3, Deferred: 1, Denied: 0 },
            { Month: '2026-11', Approved: 5, Deferred: 0, Denied: 2 },
        ]);
        expect(decisions.HasData).toBe(true);
        expect(decisions.Categories).toEqual(['2026-10', '2026-11']);
        expect(decisions.Series).toEqual([
            { Name: 'Approved', Values: [3, 5] },
            { Name: 'Deferred', Values: [1, 0] },
            { Name: 'Denied', Values: [0, 2] },
        ]);
        expect(decisions.TableRows[0].Total).toBe(4);
    });

    it('builds agreement and AI cost chart data keeping missing/unpriced values as null', () => {
        const unmeasuredAgreement = BuildAgreementChartData([{ Month: '2026-10', AgreeRate: null }]);
        expect(unmeasuredAgreement.HasMeasuredData).toBe(false);
        expect(unmeasuredAgreement.TableRows).toEqual([{ Month: '2026-10', AgreeRateText: 'Not measured' }]);

        const measuredAgreement = BuildAgreementChartData([
            { Month: '2026-10', AgreeRate: 0.75 },
            { Month: '2026-11', AgreeRate: 0.9 },
        ]);
        expect(measuredAgreement.HasMeasuredData).toBe(true);
        expect(measuredAgreement.Series).toEqual([{ Name: 'Agreement rate', Values: [75, 90] }]);

        const unpricedOnlyCost = BuildAiCostChartData([{ Month: '2026-08', Cost: null, UnpricedRuns: 2 }]);
        expect(unpricedOnlyCost.HasMeasuredData).toBe(false);
        expect(unpricedOnlyCost.HasAnyRows).toBe(true);
        expect(unpricedOnlyCost.TableRows).toEqual([
            { Month: '2026-08', CostText: 'Unpriced (2 runs)', UnpricedRuns: 2, HasUnpriced: true },
        ]);

        const mixedCost = BuildAiCostChartData([
            { Month: '2026-08', Cost: null, UnpricedRuns: 1 },
            { Month: '2026-09', Cost: 0.05, UnpricedRuns: 1 },
        ]);
        expect(mixedCost.HasMeasuredData).toBe(true);
        expect(mixedCost.Series).toEqual([
            { Name: 'Average AI cost per application (USD)', Values: [null, 0.05] },
        ]);
        expect(mixedCost.TableRows[1]).toEqual({
            Month: '2026-09',
            CostText: '$0.05 (Unpriced: 1 run)',
            UnpricedRuns: 1,
            HasUnpriced: true,
        });
    });

    it('builds credentials chart data grouped by program and status and computes summary KPIs', () => {
        const creds = BuildCredentialsChartData([
            { ProgramName: 'Beta', Status: 'Active', Count: 2 },
            { ProgramName: 'Alpha', Status: 'Active', Count: 4 },
            { ProgramName: 'Alpha', Status: 'Expired', Count: 1 },
        ]);
        expect(creds.HasData).toBe(true);
        expect(creds.Categories).toEqual(['Alpha', 'Beta']);
        expect(creds.Series).toEqual([
            { Name: 'Active', Values: [4, 2] },
            { Name: 'Expired', Values: [1, 0] },
        ]);

        const dashboard: GetDashboardOutput = {
            PipelineByStage: [
                { Status: 'In Review', Count: 7 },
                { Status: 'Decided', Count: 3 },
            ],
            DecisionsPerMonth: [{ Month: '2026-11', Approved: 2, Deferred: 1, Denied: 0 }],
            AgreementTrend: [
                { Month: '2026-10', AgreeRate: 0.8 },
                { Month: '2026-11', AgreeRate: null },
            ],
            AiCostPerApplication: [],
            CredentialsByStatus: [
                { ProgramName: 'Alpha', Status: 'Active', Count: 4 },
                { ProgramName: 'Alpha', Status: 'Expired', Count: 1 },
            ],
            Renewals: { DueNext90Days: 2, CompletedThisYear: 5 },
            IncludesHistorical: false,
        };
        expect(ComputeDashboardSummary(dashboard)).toEqual({
            LiveApplications: 10,
            SignedDecisions: 3,
            LatestAgreementText: '80%',
            ActiveCredentials: 4,
        });
    });

    it('aggregates programs beyond 20 into an Other bucket for the chart while keeping all TableRows', () => {
        const manyRows = Array.from({ length: 25 }, (_, i) => ({
            ProgramName: `Program ${String(i + 1).padStart(2, '0')}`,
            Status: 'Active' as const,
            Count: i + 1,
        }));
        const chart = BuildCredentialsChartData(manyRows);
        expect(chart.Categories.length).toBe(20);
        expect(chart.Categories[19]).toBe('Other programs (6)');
        expect(chart.Series[0].Values[19]).toBe(1 + 2 + 3 + 4 + 5 + 6);
        expect(chart.TableRows.length).toBe(25);
    });
});
