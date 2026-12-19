import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import type { EvaluationPanel, GetTrustOutput, TrustRow } from '@mj-biz-apps/credentialing-core';
import { ChangeEvaluationModeOperation, GetEvaluationOperation, GetTrustOperation, StartEvaluationOperation } from '@mj-biz-apps/credentialing-core';
import { TrustPage } from '../trust.page';

function createPage(): TrustPage {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new TrustPage());
}

function sampleRow(overrides: Partial<TrustRow> = {}): TrustRow {
    return {
        StandardID: '11111111-1111-1111-1111-111111111111',
        Code: '1.1',
        Statement: 'Published policies.',
        Mode: 'Human Only',
        IsInterpretive: false,
        AgreeRate: null,
        Observations: 0,
        Reviewers: 0,
        ReplayFloor: null,
        CanRaiseTo: 'AI Assisted',
        CannotRaiseReason: null,
        CanLower: false,
        ...overrides,
    };
}

function sampleTrust(ledger: TrustRow[]): GetTrustOutput {
    return {
        Kpis: { ObservationsReviewed: 0, Agreement: null, Automated: 0, HumanAlways: 0 },
        Thresholds: {
            MinimumAgreeRate: 0.85,
            MinimumObservations: 20,
            MinimumReviewers: 2,
            MinimumReplayFloor: 0.8,
        },
        PromotionEnabled: true,
        Ledger: ledger,
        MonthlyTrend: [],
        BySection: [],
        Evaluation: null,
        EvaluationStart: { CanStart: true, Reason: null },
    };
}

describe('TrustPage', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads trust metrics and charts and updates rows on raise, refusal, and one-click lower', async () => {
        const provider = new EntitiesOnlyProvider([]);

        const row = sampleRow();
        const getSpy = vi.spyOn(GetTrustOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: sampleTrust([row]),
        });
        const changeSpy = vi.spyOn(ChangeEvaluationModeOperation.prototype, 'Execute');

        const page = createPage();
        page.Provider = provider;
        page.CurrentVersionID = '22222222-2222-2222-2222-222222222222';
        await page.LoadTrust();

        expect(getSpy).toHaveBeenCalledTimes(1);
        expect(page.FormatRate(page.Trust?.Kpis.Agreement)).toBe('Not measured');
        expect(page.ShowMonthlyTable).toBe(false);
        page.ToggleMonthlyTable();
        expect(page.ShowMonthlyTable).toBe(true);
        page.ToggleSectionTable();
        expect(page.ShowSectionTable).toBe(true);

        // 1. Raise to AI Assisted succeeds
        const assistedRow: TrustRow = {
            ...row,
            Mode: 'AI Assisted',
            CanRaiseTo: 'AI Automated',
            CannotRaiseReason: 'No replay floor has been measured for this standard yet.',
            CanLower: true,
        };
        changeSpy.mockResolvedValueOnce({
            Success: true,
            ResultCode: 'OK',
            Output: assistedRow,
        });
        await page.Raise(row);
        expect(page.Trust?.Ledger[0].Mode).toBe('AI Assisted');
        expect(page.ActionError).toBe('');
        expect(page.ActionNotice).toContain('AI Assisted');

        // 2. Attempt raise to AI Automated fails and exposes refusal reason
        changeSpy.mockResolvedValueOnce({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'No replay floor has been measured for this standard yet.',
        });
        await page.Raise(assistedRow);
        expect(page.ActionError).toBe('No replay floor has been measured for this standard yet.');
        expect(page.Trust?.Ledger[0].Mode).toBe('AI Assisted');

        // 3. Lower back to Human Only in one click
        const loweredRow: TrustRow = {
            ...row,
            Mode: 'Human Only',
            CanRaiseTo: 'AI Assisted',
            CannotRaiseReason: null,
            CanLower: false,
        };
        changeSpy.mockResolvedValueOnce({
            Success: true,
            ResultCode: 'OK',
            Output: loweredRow,
        });
        await page.Lower(assistedRow, 'Human Only');
        expect(page.ActionError).toBe('');
        expect(page.Trust?.Ledger[0].Mode).toBe('Human Only');
    });

    it('starts an evaluation, follows it while it runs, and reloads the screen when it ends', async () => {
        const provider = new EntitiesOnlyProvider([]);
        const running: EvaluationPanel = {
            EvaluationRunID: '33333333-3333-3333-3333-333333333333',
            ProgramVersionID: '22222222-2222-2222-2222-222222222222',
            Status: 'Running',
            StartedAt: '2026-11-19T00:00:00.000Z',
            FinishedAt: null,
            ApplicationsPlanned: 2,
            ApplicationsDone: 0,
            PairsJudged: 0,
            Agreement: null,
            Note: null,
            ConfigurationHash: 'a'.repeat(64),
            Lineages: [{ LineageKey: 'L1', Code: '1.1', Statement: 'S', HumanObservations: 0, Matched: 0, Agreement: null }],
        };
        const complete: EvaluationPanel = { ...running, Status: 'Complete', ApplicationsDone: 2, PairsJudged: 3, Agreement: 0.5, Lineages: [{ ...running.Lineages[0], HumanObservations: 2, Matched: 1, Agreement: 0.5 }] };
        const getSpy = vi
            .spyOn(GetTrustOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, ResultCode: 'OK', Output: { ...sampleTrust([sampleRow()]), Evaluation: running, EvaluationStart: { CanStart: false, Reason: 'An evaluation of this program is already running.' } } })
            .mockResolvedValueOnce({ Success: true, ResultCode: 'OK', Output: { ...sampleTrust([sampleRow()]), Evaluation: complete } });
        const startSpy = vi.spyOn(StartEvaluationOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'OK', Output: { EvaluationRunID: running.EvaluationRunID } });
        const evalSpy = vi.spyOn(GetEvaluationOperation.prototype, 'Execute').mockResolvedValueOnce({ Success: true, ResultCode: 'OK', Output: { ...running, ApplicationsDone: 1 } }).mockResolvedValueOnce({ Success: true, ResultCode: 'OK', Output: complete });

        const page = createPage();
        page.Provider = provider;
        page.CurrentVersionID = running.ProgramVersionID;
        await page.StartEvaluation();
        expect(startSpy).toHaveBeenCalledWith({ ProgramVersionID: running.ProgramVersionID }, { provider });
        expect(page.Trust?.Evaluation?.Status).toBe('Running');
        expect(page.EvaluationProgress()).toBe('0 of 2 historical applications replayed; 0 comparisons judged.');

        await page.RefreshEvaluation();
        expect(page.Trust?.Evaluation?.ApplicationsDone).toBe(1);
        expect(getSpy).toHaveBeenCalledTimes(1);

        await page.RefreshEvaluation();
        expect(evalSpy).toHaveBeenCalledTimes(2);
        expect(getSpy).toHaveBeenCalledTimes(2);
        expect(page.Trust?.Evaluation?.Status).toBe('Complete');
        expect(page.FormatRate(page.Trust?.Evaluation?.Lineages[0].Agreement)).toBe('50%');
        page.ngOnDestroy();
    });

    it('shows a refused start in plain words and does not call the server when starting is not allowed', async () => {
        const startSpy = vi.spyOn(StartEvaluationOperation.prototype, 'Execute').mockResolvedValue({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'There is no historical review to compare against for this program.' });
        const page = createPage();
        page.Provider = new EntitiesOnlyProvider([]);
        page.CurrentVersionID = '22222222-2222-2222-2222-222222222222';
        await page.StartEvaluation();
        expect(page.EvaluationError).toBe('There is no historical review to compare against for this program.');
        page.Trust = { ...sampleTrust([]), EvaluationStart: { CanStart: false, Reason: 'There is no historical review to compare against for this program.' } };
        await page.StartEvaluation();
        expect(startSpy).toHaveBeenCalledTimes(1);
    });
});
