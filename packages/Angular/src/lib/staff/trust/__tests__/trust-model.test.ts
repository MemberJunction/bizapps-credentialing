import { describe, expect, it } from 'vitest';
import type { EvaluationPanel, GetTrustOutput, TrustRow } from '@mj-biz-apps/credentialing-core';
import {
    ApplyUpdatedRowToTrust,
    BuildMonthlyChartData,
    BuildSectionChartData,
    EvaluationProgressText,
    FormatAgreeRate,
    FormatChartPercent,
    INTERPRETIVE_ROW_NOTE,
    IsEvaluationActive,
    LowerTargetsFor,
    NOT_MEASURED_LABEL,
    NO_EVALUATION_MESSAGE,
    TRUST_DECISION_SENTENCE,
} from '../trust-model';

describe('trust-model', () => {
    it('renders null or undefined statistics as "Not measured" rather than 0', () => {
        expect(FormatAgreeRate(null)).toBe(NOT_MEASURED_LABEL);
        expect(FormatAgreeRate(undefined)).toBe(NOT_MEASURED_LABEL);
        expect(FormatAgreeRate(Number.NaN)).toBe(NOT_MEASURED_LABEL);
        expect(FormatAgreeRate(0)).toBe('0%');
        expect(FormatAgreeRate(0.875)).toBe('87.5%');
        expect(FormatAgreeRate(0.9)).toBe('90%');
        expect(FormatChartPercent(92.34)).toBe('92.3%');
        expect(FormatChartPercent(Number.NaN)).toBe(NOT_MEASURED_LABEL);
    });

    it('exposes the exact FR-15 copy constants', () => {
        expect(TRUST_DECISION_SENTENCE).toBe(
            "Applications always receive a human decision. Lowering a standard's mode is one click and needs no approval.",
        );
        expect(INTERPRETIVE_ROW_NOTE).toBe('Always reviewed by people.');
        expect(NO_EVALUATION_MESSAGE).toBe('No evaluation has been run for this version.');
    });

    it('lists one-click demotion targets in descending order', () => {
        expect(LowerTargetsFor('AI Automated')).toEqual(['AI Assisted', 'Human Only']);
        expect(LowerTargetsFor('AI Assisted')).toEqual(['Human Only']);
        expect(LowerTargetsFor('Human Only')).toEqual([]);
    });

    it('builds monthly and section chart data with empty chart series when nothing is measured', () => {
        const emptyMonthly = BuildMonthlyChartData([{ Month: '2026-10', AgreeRate: null }]);
        expect(emptyMonthly.HasMeasuredData).toBe(false);
        expect(emptyMonthly.Categories).toEqual([]);
        expect(emptyMonthly.Series).toEqual([]);
        expect(emptyMonthly.TableRows).toEqual([{ Month: '2026-10', AgreeRateText: 'Not measured' }]);

        const measuredMonthly = BuildMonthlyChartData([
            { Month: '2026-10', AgreeRate: 0.75 },
            { Month: '2026-11', AgreeRate: 0.9 },
        ]);
        expect(measuredMonthly.HasMeasuredData).toBe(true);
        expect(measuredMonthly.Categories).toEqual(['2026-10', '2026-11']);
        expect(measuredMonthly.Series).toEqual([{ Name: 'Agreement', Values: [75, 90] }]);

        const sectionData = BuildSectionChartData([
            { SectionNumber: '1', Name: 'Governance', AgreeRate: 0.85, Observations: 20 },
            { SectionNumber: '2', Name: 'Operations', AgreeRate: null, Observations: 0 },
        ]);
        expect(sectionData.HasMeasuredData).toBe(true);
        expect(sectionData.Categories).toEqual(['1 Governance', '2 Operations']);
        expect(sectionData.Series).toEqual([{ Name: 'Agreement', Values: [85, null] }]);
        expect(sectionData.TableRows).toEqual([
            { SectionLabel: '1 Governance', AgreeRateText: '85%', Observations: 20 },
            { SectionLabel: '2 Operations', AgreeRateText: 'Not measured', Observations: 0 },
        ]);
    });

    it('updates a single ledger row and refreshes Automated count without losing KPIs', () => {
        const row1: TrustRow = {
            StandardID: 'S1',
            Code: '1.1',
            Statement: 'First',
            Mode: 'AI Assisted',
            IsInterpretive: false,
            AgreeRate: 0.9,
            Observations: 30,
            Reviewers: 3,
            ReplayFloor: 0.85,
            CanRaiseTo: 'AI Automated',
            CannotRaiseReason: null,
            CanLower: true,
        };
        const row2: TrustRow = {
            ...row1,
            StandardID: 'S2',
            Code: '1.2',
            Mode: 'Human Only',
            IsInterpretive: true,
            CanRaiseTo: null,
            CanLower: false,
        };
        const initial: GetTrustOutput = {
            Kpis: { ObservationsReviewed: 30, Agreement: 0.9, Automated: 0, HumanAlways: 1 },
            Thresholds: {
                MinimumAgreeRate: 0.85,
                MinimumObservations: 20,
                MinimumReviewers: 2,
                MinimumReplayFloor: 0.8,
            },
            PromotionEnabled: true,
            Ledger: [row1, row2],
            MonthlyTrend: [],
            BySection: [],
            Evaluation: null,
            EvaluationStart: { CanStart: true, Reason: null },
        };
        const updatedRow: TrustRow = {
            ...row1,
            Mode: 'AI Automated',
            CanRaiseTo: null,
        };
        const next = ApplyUpdatedRowToTrust(initial, updatedRow);
        expect(next.Kpis.Automated).toBe(1);
        expect(next.Kpis.HumanAlways).toBe(1);
        expect(next.Ledger[0].Mode).toBe('AI Automated');
    });

    it('replaces the ledger row whose StandardID is the same UUID in another case', () => {
        const id = '7F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6B';
        const base: TrustRow = {
            StandardID: id,
            Code: '1.1',
            Statement: 'First',
            Mode: 'AI Assisted',
            IsInterpretive: false,
            AgreeRate: 0.9,
            Observations: 30,
            Reviewers: 3,
            ReplayFloor: 0.85,
            CanRaiseTo: 'AI Automated',
            CannotRaiseReason: null,
            CanLower: true,
        };
        const trust: GetTrustOutput = {
            Kpis: { ObservationsReviewed: 30, Agreement: 0.9, Automated: 0, HumanAlways: 0 },
            Thresholds: {
                MinimumAgreeRate: 0.85,
                MinimumObservations: 20,
                MinimumReviewers: 2,
                MinimumReplayFloor: 0.8,
            },
            PromotionEnabled: true,
            Ledger: [base],
            MonthlyTrend: [],
            BySection: [],
            Evaluation: null,
            EvaluationStart: { CanStart: true, Reason: null },
        };
        // The operation's output names the standard in lower case; the ledger read it in upper case.
        const next = ApplyUpdatedRowToTrust(trust, { ...base, StandardID: id.toLowerCase(), Mode: 'AI Automated' });
        expect(next.Ledger).toHaveLength(1);
        expect(next.Ledger[0].Mode).toBe('AI Automated');
        expect(next.Kpis.Automated).toBe(1);
    });

    describe('evaluation panel helpers', () => {
        const panel: EvaluationPanel = {
            EvaluationRunID: 'E1',
            ProgramVersionID: 'V1',
            Status: 'Running',
            StartedAt: null,
            FinishedAt: null,
            ApplicationsPlanned: 2,
            ApplicationsDone: 1,
            PairsJudged: 1,
            Agreement: null,
            Note: null,
            ConfigurationHash: 'a'.repeat(64),
            Lineages: [],
        };

        it('keeps reading an evaluation only while it is Pending or Running', () => {
            expect(IsEvaluationActive(null)).toBe(false);
            expect(IsEvaluationActive(panel)).toBe(true);
            expect(IsEvaluationActive({ ...panel, Status: 'Pending' })).toBe(true);
            expect(IsEvaluationActive({ ...panel, Status: 'Complete' })).toBe(false);
            expect(IsEvaluationActive({ ...panel, Status: 'Could Not Run' })).toBe(false);
        });

        it('states progress in words', () => {
            expect(EvaluationProgressText(panel)).toBe('1 of 2 historical applications replayed; 1 comparison judged.');
            expect(EvaluationProgressText({ ...panel, ApplicationsPlanned: 1, ApplicationsDone: 1, PairsJudged: 3 })).toBe('1 of 1 historical application replayed; 3 comparisons judged.');
        });
    });
});
