import { describe, expect, it, vi } from 'vitest';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    CommitteeWindowWorker,
    type CommitteeAppState,
    type CommitteeCandidate,
    type CommitteeWindowData,
} from '../committee/CommitteeWindow.js';
import { UUIDsEqual } from '@memberjunction/global';

interface MemoryApp {
    ID: string;
    SubjectID: string;
    Status: mjBizAppsCredentialingApplicationEntity['Status'];
    CommitteeWindowClosesAt: Date | null;
    RequiresExecutiveApproval: boolean;
    OpenObjections: number;
    GateAllowed?: boolean;
    DecisionMode?: 'Passive Window' | 'Panel Vote';
    PanelVoteStatus?: 'Open' | 'Passed' | 'Failed' | 'Tied' | 'Void' | null;
    Decision: {
        Status: mjBizAppsCredentialingDecisionEntity['Status'];
        Outcome: string | null;
        LetterText: string | null;
    } | null;
}

class MemoryCommitteeData implements CommitteeWindowData {
    public Apps = new Map<string, MemoryApp>();
    public LocksTaken: string[] = [];

    public constructor(
        private readonly onSend?: (app: MemoryApp, now: Date) => Promise<boolean> | boolean,
    ) {}

    public Add(app: MemoryApp): void {
        this.Apps.set(app.ID, app);
    }

    public async ListCommitteeApplications(only?: readonly string[] | null): Promise<CommitteeCandidate[]> {
        return [...this.Apps.values()]
            .filter((a) => a.Status === 'Committee' && (only == null || only.includes(a.ID)))
            .map((a) => ({
                ApplicationID: a.ID,
                SubjectID: a.SubjectID,
                CommitteeWindowClosesAt: a.CommitteeWindowClosesAt,
            }));
    }

    public async UnderApplicationLock<T>(
        candidate: CommitteeCandidate,
        work: (state: CommitteeAppState) => Promise<T>,
    ): Promise<T> {
        this.LocksTaken.push(candidate.ApplicationID);
        const app = this.Apps.get(candidate.ApplicationID);
        if (!app) {
            throw new Error(`Missing test application ${candidate.ApplicationID}`);
        }
        return work({
            ApplicationID: app.ID,
            Status: app.Status,
            CommitteeWindowClosesAt: app.CommitteeWindowClosesAt,
            RequiresExecutiveApproval: app.RequiresExecutiveApproval,
            OpenObjections: app.OpenObjections,
            GateAllowed: app.GateAllowed,
            DecisionMode: app.DecisionMode,
            PanelVoteStatus: app.PanelVoteStatus,
            Decision: app.Decision,
            SendToExecutive: async (now: Date) => (this.onSend ? await this.onSend(app, now) : false),
        });
    }
}

describe('CommitteeWindowWorker', () => {
    const closesAt = new Date('2026-12-08T12:00:00Z');
    const beforeClose = new Date('2026-12-08T11:59:00Z');
    const afterClose = new Date('2026-12-08T12:01:00Z');

    it('counts open-window applications as Waiting without locking them', async () => {
        const move = vi.fn(async () => true);
        const data = new MemoryCommitteeData(move);
        data.Add({
            ID: 'APP-OPEN',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(beforeClose);
        expect(counts).toEqual({ SentToExecutive: 0, ReadyToRecord: 0, Waiting: 1 });
        expect(data.LocksTaken).toEqual([]);
        expect(move).not.toHaveBeenCalled();
    });

    it('counts ReadyToRecord and Wait without invoking SendToExecutive', async () => {
        const move = vi.fn(async () => true);
        const data = new MemoryCommitteeData(move);
        data.Add({
            ID: 'APP-NO-EXEC',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: false,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        data.Add({
            ID: 'APP-OBJ',
            SubjectID: 'SUBJ-2',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 1,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        data.Add({
            ID: 'APP-NO-LETTER',
            SubjectID: 'SUBJ-3',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: '  ' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(afterClose);
        expect(counts).toEqual({ SentToExecutive: 0, ReadyToRecord: 1, Waiting: 2 });
        expect(move).not.toHaveBeenCalled();
    });

    it('counts Send To Executive as Waiting when no move hook is registered yet', async () => {
        const data = new MemoryCommitteeData(() => false);
        data.Add({
            ID: 'APP-DUE',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(afterClose);
        expect(counts).toEqual({ SentToExecutive: 0, ReadyToRecord: 0, Waiting: 1 });
    });

    it('invokes SendToExecutive when due, resolved, drafted, and registered', async () => {
        const seen: { id: string; now: Date }[] = [];
        const data = new MemoryCommitteeData(async (app, now) => {
            seen.push({ id: app.ID, now });
            app.Status = 'Executive Sign-Off';
            return true;
        });
        data.Add({
            ID: 'APP-DUE',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const first = await worker.AdvanceDue(afterClose);
        expect(first).toEqual({ SentToExecutive: 1, ReadyToRecord: 0, Waiting: 0 });
        expect(seen).toEqual([{ id: 'APP-DUE', now: afterClose }]);

        const second = await worker.AdvanceDue(afterClose);
        expect(second).toEqual({ SentToExecutive: 0, ReadyToRecord: 0, Waiting: 0 });
    });

    it('never touches an application at Executive Sign-Off (including returned decisions)', async () => {
        const move = vi.fn(async () => true);
        const data = new MemoryCommitteeData(move);
        data.Add({
            ID: 'APP-RETURNED',
            SubjectID: 'SUBJ-1',
            Status: 'Executive Sign-Off',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(afterClose);
        expect(counts).toEqual({ SentToExecutive: 0, ReadyToRecord: 0, Waiting: 0 });
        expect(data.LocksTaken).toEqual([]);
        expect(move).not.toHaveBeenCalled();
    });

    it('catches a per-application failure so other due applications still advance', async () => {
        const data = new MemoryCommitteeData(async (app) => {
            if (UUIDsEqual(app.ID, 'APP-FAIL')) {
                throw new Error('boom');
            }
            return true;
        });
        data.Add({
            ID: 'APP-FAIL',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        data.Add({
            ID: 'APP-OK',
            SubjectID: 'SUBJ-2',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(afterClose);
        expect(counts).toEqual({ SentToExecutive: 1, ReadyToRecord: 0, Waiting: 0 });
    });

    it('holds an application as Waiting when GateAllowed is false', async () => {
        const move = vi.fn(async () => true);
        const data = new MemoryCommitteeData(move);
        data.Add({
            ID: 'APP-GATE-BLOCKED',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            GateAllowed: false,
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(afterClose);
        expect(counts).toEqual({ SentToExecutive: 0, ReadyToRecord: 0, Waiting: 1 });
        expect(move).not.toHaveBeenCalled();
    });

    it('advances Panel Vote only when Passed and decision drafted, holding Open/Failed/Tied', async () => {
        const moved: string[] = [];
        const data = new MemoryCommitteeData(async (app) => {
            moved.push(app.ID);
            return true;
        });
        data.Add({
            ID: 'APP-PV-OPEN',
            SubjectID: 'SUBJ-1',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            DecisionMode: 'Panel Vote',
            PanelVoteStatus: 'Open',
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        data.Add({
            ID: 'APP-PV-FAILED',
            SubjectID: 'SUBJ-2',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            DecisionMode: 'Panel Vote',
            PanelVoteStatus: 'Failed',
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        data.Add({
            ID: 'APP-PV-PASSED',
            SubjectID: 'SUBJ-3',
            Status: 'Committee',
            CommitteeWindowClosesAt: closesAt,
            RequiresExecutiveApproval: true,
            OpenObjections: 0,
            DecisionMode: 'Panel Vote',
            PanelVoteStatus: 'Passed',
            Decision: { Status: 'Draft', Outcome: 'Approved', LetterText: 'Letter' },
        });
        const worker = new CommitteeWindowWorker(data);

        const counts = await worker.AdvanceDue(afterClose);
        expect(counts).toEqual({ SentToExecutive: 1, ReadyToRecord: 0, Waiting: 2 });
        expect(moved).toEqual(['APP-PV-PASSED']);
    });
});
