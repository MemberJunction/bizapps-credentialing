import { beforeEach, describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import { NO_HISTORICAL_REVIEW_REASON, ReplayMath, type ReplayMatch, type ReplayObservation, type ReplayVerdict, type ReplayWorkItem } from '@mj-biz-apps/credentialing-core';
import type { ReplayJudge, ReplayJudgeAnswer } from '../services/CredentialingServices.js';
import {
    EvaluationConfigurationHash,
    ReplayWorker,
    type EvaluationFinish,
    type EvaluationRecord,
    type EvaluationStatus,
    type ReplayCorpus,
    type ReplayData,
    type ReplayRunRow,
} from '../trust/Replay.js';
import { UUIDsEqual } from '@memberjunction/global';

const EVAL = 'E0000000-0000-4000-8000-000000000001';
const VERSION = 'B0000000-0000-4000-8000-000000000001';
const APP1 = 'A0000000-0000-4000-8000-000000000001';
const APP2 = 'A0000000-0000-4000-8000-000000000002';
const L1 = '11111111-1111-4111-8111-111111111111';
const L2 = '22222222-2222-4222-8222-222222222222';
const DONE = new Date('2026-11-19T00:00:00Z');

/** An evaluation and its world in memory. */
class MemoryReplay implements ReplayData {
    public Evaluation: EvaluationRecord & { Note: string | null; Agreement: number | null; PairsJudged: number } = {
        ID: EVAL,
        ProgramVersionID: VERSION,
        ProgramID: 'P1',
        Status: 'Running',
        ApplicationsPlanned: 2,
        ApplicationsDone: 0,
        Note: null,
        Agreement: null,
        PairsJudged: 0,
    };
    public RunRows: ReplayRunRow[] = [];
    public Agents: ReplayObservation[] = [];
    public Humans: ReplayObservation[] = [];
    public Texts = new Map<string, string>();
    public MatchRows: ReplayMatch[] = [];
    public Floors: EvaluationFinish['Floors'] = [];
    public Planned = 0;
    public CorpusAsked: string[][] = [];

    public async ListEvaluations(statuses: readonly EvaluationStatus[]): Promise<EvaluationRecord[]> {
        return statuses.includes(this.Evaluation.Status) ? [{ ...this.Evaluation }] : [];
    }

    public async Plan(): Promise<number> {
        this.Planned++;
        this.Evaluation.Status = 'Running';
        return this.Evaluation.ApplicationsPlanned;
    }

    public async Runs(): Promise<ReplayRunRow[]> {
        return this.RunRows.map((r) => ({ ...r }));
    }

    public async SaveProgress(_id: string, done: number): Promise<void> {
        this.Evaluation.ApplicationsDone = done;
    }

    public async Corpus(_id: string, applicationIDs: readonly string[]): Promise<ReplayCorpus> {
        this.CorpusAsked.push([...applicationIDs]);
        const inScope = (o: ReplayObservation): boolean => applicationIDs.includes(o.ApplicationID);
        return {
            Agents: this.Agents.filter(inScope),
            Humans: this.Humans.filter(inScope),
            Texts: this.Texts,
            Statements: new Map([
                [L1.toLowerCase(), 'Statement one.'],
                [L2.toLowerCase(), 'Statement two.'],
            ]),
        };
    }

    public async Matches(): Promise<ReplayMatch[]> {
        return this.MatchRows.map((m) => ({ ...m }));
    }

    public async InsertMatch(_id: string, item: ReplayWorkItem, verdict: ReplayVerdict): Promise<boolean> {
        const key = ReplayMath.WorkKey(item);
        if (this.MatchRows.some((m) => ReplayMath.PairKey(m.AgentObservationID, m.HumanObservationID) === key)) {
            return false;
        }
        this.MatchRows.push({ LineageKey: item.LineageKey, AgentObservationID: item.Kind === 'Judge' ? item.AgentObservationID : null, HumanObservationID: item.HumanObservationID, Verdict: verdict });
        this.Evaluation.PairsJudged = this.MatchRows.filter((m) => m.AgentObservationID != null).length;
        return true;
    }

    public async Finish(_id: string, finish: EvaluationFinish): Promise<number> {
        if (this.Evaluation.Status !== 'Running') return 0;
        this.Evaluation.Status = finish.Status;
        this.Evaluation.Note = finish.Note;
        this.Evaluation.Agreement = finish.Agreement;
        this.Evaluation.ApplicationsDone = finish.ApplicationsDone;
        if (finish.Status === 'Complete') this.Floors = finish.Floors;
        return finish.Status === 'Complete' ? finish.Floors.length : 0;
    }

    public AddObservation(kind: 'Agent' | 'Human', id: string, applicationID: string, lineageKey: string, text: string): void {
        (kind === 'Agent' ? this.Agents : this.Humans).push({ ID: id, ApplicationID: applicationID, LineageKey: lineageKey });
        this.Texts.set(id.toLowerCase(), text);
    }
}

/** A judge whose verdict is keyed by `agent|human` text; counts its calls. */
class FixtureJudge implements ReplayJudge {
    public Calls: string[] = [];
    public Verdicts = new Map<string, ReplayVerdict>();
    public Next: ReplayJudgeAnswer | null = null;

    public async Compare(agent: string, human: string): Promise<ReplayJudgeAnswer> {
        this.Calls.push(`${agent}|${human}`);
        if (this.Next != null) {
            const answer = this.Next;
            this.Next = null;
            return answer;
        }
        return { Verdict: this.Verdicts.get(`${agent}|${human}`) ?? 'No Match', PromptRunID: null };
    }
}

function finishedRun(id: string, applicationID: string, status: ReplayRunRow['Status'] = 'Complete'): ReplayRunRow {
    return { ID: id, ApplicationID: applicationID, Status: status, FinishedAt: DONE };
}

describe('ReplayWorker', () => {
    let data: MemoryReplay;
    let judge: FixtureJudge;
    const user = new UserInfo(undefined, { ID: 'U1', Name: 'system' });
    const worker = (seams = {}): ReplayWorker => new ReplayWorker(data, () => judge, () => user, seams);

    beforeEach(() => {
        data = new MemoryReplay();
        judge = new FixtureJudge();
        data.RunRows = [finishedRun('R1', APP1), finishedRun('R2', APP2)];
        // App 1: lineage 1 has two agent findings and one human comment; lineage 2 has a human comment and no agent finding.
        data.AddObservation('Agent', 'a1', APP1, L1, 'No board approval is shown.');
        data.AddObservation('Agent', 'a2', APP1, L1, 'The log is incomplete.');
        data.AddObservation('Human', 'h1', APP1, L1, 'Board approval missing.');
        data.AddObservation('Human', 'h2', APP1, L2, 'Training records are old.');
        // App 2: lineage 1 has one agent finding and one human comment.
        data.AddObservation('Agent', 'a3', APP2, L1, 'Policy is not signed.');
        data.AddObservation('Human', 'h3', APP2, L1, 'Unsigned policy.');
        judge.Verdicts.set('No board approval is shown.|Board approval missing.', 'Same Issue');
        judge.Verdicts.set('Policy is not signed.|Unsigned policy.', 'Related Issue');
    });

    it('plans a Pending evaluation and judges nothing until its runs have finished', async () => {
        data.Evaluation.Status = 'Pending';
        await worker().Advance();
        expect(data.Planned).toBe(1);
        data.RunRows = [finishedRun('R1', APP1), { ID: 'R2', ApplicationID: APP2, Status: 'Running', FinishedAt: null }];
        expect(await worker().Advance()).toBe(0);
        expect(data.Evaluation).toMatchObject({ Status: 'Running', ApplicationsDone: 1 });
        expect(judge.Calls).toEqual([]);
        expect(data.MatchRows).toEqual([]);
    });

    it('once every run has finished, judges each pair once, records an uncovered human comment unmatched, writes the floors and completes', async () => {
        expect(await worker().Advance()).toBe(1);
        expect(judge.Calls).toHaveLength(3);
        expect(data.MatchRows).toHaveLength(4);
        expect(data.MatchRows.find((m) => UUIDsEqual(m.HumanObservationID, 'h2'))).toEqual({ LineageKey: L2, AgentObservationID: null, HumanObservationID: 'h2', Verdict: 'No Match' });
        expect(data.Floors).toEqual([
            { LineageKey: L1, HumanObservations: 2, Matched: 2, Floor: 1 },
            { LineageKey: L2, HumanObservations: 1, Matched: 0, Floor: 0 },
        ]);
        expect(data.Evaluation).toMatchObject({ Status: 'Complete', Agreement: 0.6667, PairsJudged: 3, ApplicationsDone: 2, Note: null });
    });

    it('a lineage with no human commentary in the corpus gets no floor', async () => {
        data.AddObservation('Agent', 'a9', APP1, '33333333-3333-4333-8333-333333333333', 'An agent-only finding.');
        await worker().Advance();
        expect(data.Floors.map((f) => f.LineageKey)).toEqual([L1, L2]);
    });

    it('a stop during judging resumes on the next pass without judging or writing a pair twice', async () => {
        let calls = 0;
        const stopping = worker({
            BeforeJudge: async () => {
                calls++;
                if (calls === 2) throw new Error('server stopped');
            },
        });
        await expect(stopping.Advance()).resolves.toBe(0);
        expect(data.Evaluation.Status).toBe('Running');
        expect(data.MatchRows.filter((m) => m.AgentObservationID != null)).toHaveLength(1);
        expect(await worker().Advance()).toBe(1);
        expect(judge.Calls).toHaveLength(3);
        const keys = data.MatchRows.map((m) => ReplayMath.PairKey(m.AgentObservationID, m.HumanObservationID));
        expect(new Set(keys).size).toBe(keys.length);
        expect(data.Evaluation.Status).toBe('Complete');
    });

    it('a judge failure a retry can cure leaves the evaluation running for the next sweep', async () => {
        judge.Next = { Kind: 'Failed', Reason: 'rate limited' };
        expect(await worker().Advance()).toBe(0);
        expect(data.Evaluation.Status).toBe('Running');
        expect(await worker().Advance()).toBe(1);
        expect(data.Evaluation.Status).toBe('Complete');
    });

    it('a judge that cannot run ends the evaluation Could Not Run with its reason and no floors', async () => {
        judge.Next = { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' };
        await worker().Advance();
        expect(data.Evaluation).toMatchObject({ Status: 'Could Not Run', Note: 'No AI model is available on this server.', Agreement: null });
        expect(data.Floors).toEqual([]);
    });

    it('an evaluation every run of which failed ends Failed with a note and judges nothing', async () => {
        data.RunRows = [finishedRun('R1', APP1, 'Failed'), finishedRun('R2', APP2, 'Could Not Run')];
        await worker().Advance();
        expect(data.Evaluation).toMatchObject({ Status: 'Failed', Note: 'None of the 2 historical applications could be replayed.' });
        expect(judge.Calls).toEqual([]);
    });

    it('an evaluation with no runs at all ends Failed with the no-history sentence', async () => {
        data.RunRows = [];
        await worker().Advance();
        expect(data.Evaluation).toMatchObject({ Status: 'Failed', Note: NO_HISTORICAL_REVIEW_REASON });
    });

    it('an application whose run failed is left out of the floors and the note says so', async () => {
        data.RunRows = [finishedRun('R1', APP1), finishedRun('R2', APP2, 'Failed')];
        await worker().Advance();
        expect(data.CorpusAsked).toEqual([[APP1]]);
        expect(data.Floors).toEqual([
            { LineageKey: L1, HumanObservations: 1, Matched: 1, Floor: 1 },
            { LineageKey: L2, HumanObservations: 1, Matched: 0, Floor: 0 },
        ]);
        expect(data.Evaluation).toMatchObject({ Status: 'Complete', Note: '1 of 2 historical applications could not be replayed and are not counted.' });
    });

    it('a finished evaluation is never advanced again', async () => {
        await worker().Advance();
        const calls = judge.Calls.length;
        expect(await worker().Advance()).toBe(0);
        expect(judge.Calls).toHaveLength(calls);
    });
});

describe('EvaluationConfigurationHash', () => {
    const base = { Template: 'Review the standard.', Models: ['Gemini 3.8 Flash@10', 'Gemini 3.5 Flash@5'] };

    it('is the same for the same template, models and version', () => {
        expect(EvaluationConfigurationHash(base, VERSION)).toBe(EvaluationConfigurationHash({ ...base, Models: [...base.Models] }, VERSION.toLowerCase()));
        expect(EvaluationConfigurationHash(base, VERSION)).toMatch(/^[0-9a-f]{64}$/);
    });

    it('changes with the template, the model list or the version', () => {
        const hash = EvaluationConfigurationHash(base, VERSION);
        expect(EvaluationConfigurationHash({ ...base, Template: 'Review the standard carefully.' }, VERSION)).not.toBe(hash);
        expect(EvaluationConfigurationHash({ ...base, Models: ['Gemini 3.8 Flash@10'] }, VERSION)).not.toBe(hash);
        expect(EvaluationConfigurationHash(base, 'B0000000-0000-4000-8000-000000000002')).not.toBe(hash);
    });
});
