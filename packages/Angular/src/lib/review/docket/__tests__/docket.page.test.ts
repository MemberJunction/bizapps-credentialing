import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GetDocketOperation, GetDocketSummaryOperation, type DocketRow, type DocketSummary } from '@mj-biz-apps/credentialing-core';
import { DocketPage } from '../docket.page';

type SummaryResult = Awaited<ReturnType<GetDocketSummaryOperation['Execute']>>;

function row(id: string, vote: DocketRow['PanelVoteStatus'] = 'Open'): DocketRow {
    return {
        ApplicationID: id, SubjectName: id, ProgramName: 'Program', VersionLabel: '2026', Status: 'Committee', IsRenewal: false,
        WindowClosesAt: null, WindowSentence: '', OpenObjections: 0, DecisionStatus: null, AwaitingMySignature: false,
        DecisionMode: 'Panel Vote', PanelVoteStatus: vote,
    };
}

function summary(vote: DocketSummary['PanelVote']): SummaryResult {
    return {
        Success: true, ResultCode: 'SUCCESS', Output: {
            Recommendations: [], UnresolvedFlags: [], ConcurringReviewers: 0, ReviewerCount: 0, NotesForCommittee: [], Conversation: [],
            Objections: [], RunSummary: null, Signing: null, PanelVote: vote,
        },
    };
}

function createPage(): DocketPage {
    const cdr = { markForCheck: vi.fn(), detach: vi.fn(), detectChanges: vi.fn(), checkNoChanges: vi.fn(), reattach: vi.fn() };
    return runInInjectionContext(Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] }), () => new DocketPage());
}

let rows: DocketRow[];
beforeEach(() => {
    rows = [row('app-1'), row('app-2')];
    vi.spyOn(GetDocketOperation.prototype, 'Execute').mockImplementation(async () => ({ Success: true, ResultCode: 'SUCCESS', Output: { Applications: rows } }));
});
afterEach(() => { vi.restoreAllMocks(); });

describe('DocketPage voting', () => {
    it('offers the ballot only while the vote is open', async () => {
        const read = vi.spyOn(GetDocketSummaryOperation.prototype, 'Execute').mockResolvedValue(summary({ ExternalElectionID: 'election-1', Status: 'Open' }));
        const page = createPage();
        await page.Load();
        expect(page.BallotElectionID).toBe('election-1');
        for (const vote of [{ ExternalElectionID: 'election-1', Status: 'Passed' as const }, null]) {
            read.mockResolvedValue(summary(vote));
            await page.Load();
            expect(page.BallotElectionID).toBeNull();
        }
    });

    it.each([
        ['answers', () => summary({ ExternalElectionID: 'election-1', Status: 'Open' as const })],
        ['fails', () => { throw new Error('offline'); }],
    ])("never shows one application's ballot under another, when the first read %s after the second", async (_how, first) => {
        const page = createPage();
        const read = vi.spyOn(GetDocketSummaryOperation.prototype, 'Execute').mockResolvedValue(summary(null));
        await page.Load();
        const release: Array<() => void> = [];
        read.mockImplementation(({ ApplicationID }) => new Promise((resolve, reject) => {
            release.push(() => {
                try {
                    resolve(ApplicationID === 'app-1' ? first() : summary({ ExternalElectionID: 'election-2', Status: 'Open' }));
                } catch (err: unknown) {
                    reject(err);
                }
            });
        }));
        const second = page.SelectApplication(rows[1]);
        const back = page.SelectApplication(rows[0]);
        const again = page.SelectApplication(rows[1]);
        expect(page.BallotElectionID).toBeNull();
        release[1]();
        await back;
        expect(page.BallotElectionID).toBeNull();
        expect(page.IsLoadingSummary).toBe(true);
        release[2]();
        await again;
        expect(page.BallotElectionID).toBe('election-2');
        release[0]();
        await second;
        expect(page.BallotElectionID).toBe('election-2');
        expect(page.SummaryError).toBe('');
        expect(page.IsLoadingSummary).toBe(false);
    });

    it('refreshes the list after a ballot, and leaves the selected application and its receipt on screen', async () => {
        const read = vi.spyOn(GetDocketSummaryOperation.prototype, 'Execute').mockResolvedValue(summary({ ExternalElectionID: 'election-1', Status: 'Open' }));
        const page = createPage();
        await page.Load();
        await page.SelectApplication(rows[1]);
        const shown = page.Summary;
        read.mockClear();
        rows = [row('app-1', 'Passed'), row('app-2')];
        await page.OnBallotCast();
        expect(page.Applications[0].PanelVoteStatus).toBe('Passed');
        expect(page.SelectedApplicationID).toBe('app-2');
        expect(page.Summary).toBe(shown);
        expect(read).not.toHaveBeenCalled();
    });

    it('keeps the receipt on screen when the list cannot be refreshed, and says so', async () => {
        vi.spyOn(GetDocketSummaryOperation.prototype, 'Execute').mockResolvedValue(summary({ ExternalElectionID: 'election-1', Status: 'Open' }));
        const page = createPage();
        await page.Load();
        const list = vi.spyOn(GetDocketOperation.prototype, 'Execute').mockResolvedValue({ Success: false, ResultCode: 'EXECUTION_ERROR', ErrorMessage: 'down' });
        await page.OnBallotCast();
        list.mockRejectedValue(new Error('offline'));
        await page.OnBallotCast();
        expect(page.BallotElectionID).toBe('election-1');
        expect(page.Applications).toHaveLength(2);
        expect(page.ErrorMessage).toBe('');
        expect(page.StatusNotice).toBe('Your vote is recorded. The list could not be refreshed.');
    });

    it('shows the next application when the voted one has left the docket', async () => {
        const read = vi.spyOn(GetDocketSummaryOperation.prototype, 'Execute').mockResolvedValue(summary(null));
        const page = createPage();
        await page.Load();
        read.mockClear();
        rows = [row('app-2')];
        await page.OnBallotCast();
        expect(page.SelectedApplicationID).toBe('app-2');
        expect(read).toHaveBeenCalledTimes(1);
    });
});
