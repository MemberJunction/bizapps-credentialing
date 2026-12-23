import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import type { PanelVoteOpenInput } from '@mj-biz-apps/credentialing-core-entities-server';
import type { VotingCreateElectionInput } from '@mj-biz-apps/voting-entities';

import { MJGlobal } from '@memberjunction/global';
import { BasePanelVoteProvider } from '@mj-biz-apps/credentialing-core-entities-server';
import type { EngineResult, VotingContext } from '@mj-biz-apps/voting-server';
import { VotingPanelProvider, type OpenLockRunner, type VotingPanelProviderSeams } from '../VotingPanelProvider.js';

// Voting's server package loads MJServer's configuration on import, which needs a database. The engine itself is
// always the `Seams.Engine` fake here.
vi.mock('@mj-biz-apps/voting-server', () => ({
    ElectionAdministrationEngine: class ElectionAdministrationEngine {},
    IsFailure: (result: EngineResult<object>): boolean => !result.Success,
}));

const APPLICATION_ID = 'abcdef12-2222-4333-8444-555555555555';
const STAGE_CHANGE_ID = '0a0a0a0a-1111-4222-8333-444444444444';
const VOTER_A = '2f1b8c3e-1111-4a5b-9c7d-000000000001';
const VOTER_B = '2f1b8c3e-2222-4a5b-9c7d-000000000002';

const system = { ID: 'system' } as UserInfo;
const provider = {} as IMetadataProvider;

function openInput(overrides: Partial<PanelVoteOpenInput> = {}): PanelVoteOpenInput {
    return {
        ApplicationID: APPLICATION_ID,
        IdempotencyKey: STAGE_CHANGE_ID,
        Title: 'Sample Program — Jane Applicant',
        VoterPersonIDs: [VOTER_A, VOTER_B],
        Threshold: 'Two Thirds',
        ClosesAt: new Date('2026-12-08T12:00:00Z'),
        ...overrides,
    };
}

type Status = 'Draft' | 'Nominations' | 'Ready' | 'Open' | 'Closed' | 'Tallied' | 'Certified' | 'Cancelled';

class FakeEngine implements NonNullable<VotingPanelProviderSeams['Engine']> {
    public Created: VotingCreateElectionInput[] = [];
    public Opened: string[] = [];
    public Cancelled: string[] = [];
    public CreateResult: EngineResult<{ ElectionID: string }> = { Success: true, Value: { ElectionID: 'new-election' } };
    public OpenResult: EngineResult<{ Status: string }> = { Success: true, Value: { Status: 'Open' } };

    public async CreateElection(input: VotingCreateElectionInput, _ctx: VotingContext): Promise<EngineResult<{ ElectionID: string }>> {
        this.Created.push(input);
        return this.CreateResult;
    }
    public async OpenElection(electionID: string, _ctx: VotingContext): Promise<EngineResult<{ Status: string }>> {
        this.Opened.push(electionID);
        return this.OpenResult;
    }
    public async CancelElection(electionID: string, _reason: string, _ctx: VotingContext): Promise<EngineResult<{ Status: string }>> {
        this.Cancelled.push(electionID);
        return { Success: true, Value: { Status: 'Cancelled' } };
    }
}

describe('VotingPanelProvider registration', () => {
    it("is Credentialing's 'Panel Vote' provider", () => {
        const created = MJGlobal.Instance.ClassFactory.CreateInstance<BasePanelVoteProvider>(BasePanelVoteProvider, 'Panel Vote');
        expect(created).toBeInstanceOf(VotingPanelProvider);
        expect(created?.Name).toBe('BizApps Voting');
    });
});

describe('VotingPanelProvider.BuildCreateInput', () => {
    it('creates a secret credentialing-panel election with one Motion, the roster as roll and the application as primary anchor', () => {
        const input = VotingPanelProvider.BuildCreateInput(openInput());
        expect(input.ElectionTypeCode).toBe('credentialing-panel');
        expect(input.SecrecyMode).toBe('Secret');
        expect(input.Anchors).toEqual([{ EntityName: 'MJ_BizApps_Credentialing: Applications', RecordID: APPLICATION_ID, Role: 'Subject', IsPrimary: true }]);
        expect(input.EligibilitySource).toEqual({
            Code: 'entity-query',
            Settings: {
                EntityName: 'MJ_BizApps_Common: People',
                ExtraFilter: `ID IN ('${VOTER_A.toUpperCase()}', '${VOTER_B.toUpperCase()}')`,
                PersonIDField: 'ID',
            },
        });
        expect(input.Contests).toHaveLength(1);
        expect(input.Contests[0]).toMatchObject({ Kind: 'Motion', TallyMethodCode: 'majority', Threshold: 'TwoThirds', ThresholdBasis: 'VotesCast' });
        expect(input.ClosesAt).toBe('2026-12-08T12:00:00.000Z');
        expect(input.Configuration).toEqual({ IdempotencyKey: STAGE_CHANGE_ID });
    });

    it("never puts the vote's title (which names the subject) in the member-readable election name", () => {
        const input = VotingPanelProvider.BuildCreateInput(openInput());
        expect(input.Name).toBe('Credentialing panel vote ABCDEF12');
        expect(input.Name).not.toContain('Jane');
        expect(input.Description).toBeUndefined();
    });
});

describe('VotingPanelProvider.Open', () => {
    let engine: FakeEngine;
    let existing: { ID: string; Status: Status; Configuration: string | null } | null;

    beforeEach(() => {
        engine = new FakeEngine();
        existing = null;
        VotingPanelProvider.Seams.Engine = engine;
        VotingPanelProvider.Seams.FindByKey = async () => existing;
        VotingPanelProvider.Seams.UnderOpenLock = passThroughLock;
    });
    afterEach(() => {
        VotingPanelProvider.Seams.Engine = undefined;
        VotingPanelProvider.Seams.FindByKey = undefined;
        VotingPanelProvider.Seams.LoadElection = undefined;
        VotingPanelProvider.Seams.UnderOpenLock = undefined;
    });

    it('creates and opens a new election', async () => {
        const opened = await new VotingPanelProvider().Open(openInput(), system, provider);
        expect(opened).toEqual({ ExternalElectionID: 'new-election' });
        expect(engine.Created).toHaveLength(1);
        expect(engine.Opened).toEqual(['new-election']);
    });

    it('returns the open election already created for the same idempotency key, creating nothing', async () => {
        existing = { ID: 'earlier', Status: 'Open', Configuration: `{"IdempotencyKey":"${STAGE_CHANGE_ID}"}` };
        const opened = await new VotingPanelProvider().Open(openInput(), system, provider);
        expect(opened).toEqual({ ExternalElectionID: 'earlier' });
        expect(engine.Created).toHaveLength(0);
        expect(engine.Opened).toHaveLength(0);
    });

    it('opens an election a crashed attempt created but never opened', async () => {
        existing = { ID: 'drafted', Status: 'Draft', Configuration: null };
        const opened = await new VotingPanelProvider().Open(openInput(), system, provider);
        expect(opened).toEqual({ ExternalElectionID: 'drafted' });
        expect(engine.Created).toHaveLength(0);
        expect(engine.Opened).toEqual(['drafted']);
    });

    it('refuses an empty roster', async () => {
        await expect(new VotingPanelProvider().Open(openInput({ VoterPersonIDs: [] }), system, provider)).rejects.toThrow('roster is empty');
        expect(engine.Created).toHaveLength(0);
    });

    it("throws Voting's refusal so the durable open is retried", async () => {
        engine.OpenResult = { Success: false, Code: 'NotReady', ErrorMessage: 'The roll is empty.' };
        await expect(new VotingPanelProvider().Open(openInput(), system, provider)).rejects.toThrow('refused to open the panel election (NotReady): The roll is empty.');
    });
});

/** Runs the work with no lock (the single-caller tests). */
const passThroughLock: OpenLockRunner = (_input, work) => work();

/** An in-memory exclusive lock per application and key: what `AuthoringLock.ForPanelVoteOpen` gives concurrent Opens on the server. */
function inMemoryLock(taken: string[]): OpenLockRunner {
    const tails = new Map<string, Promise<void>>();
    return async <T>(input: Pick<PanelVoteOpenInput, 'ApplicationID' | 'IdempotencyKey'>, work: () => Promise<T>): Promise<T> => {
        const resource = `${input.ApplicationID}:${input.IdempotencyKey}`;
        taken.push(resource);
        const previous = tails.get(resource) ?? Promise.resolve();
        let release: () => void = () => undefined;
        const mine = new Promise<void>((resolve) => {
            release = resolve;
        });
        tails.set(resource, previous.then(() => mine));
        await previous;
        try {
            return await work();
        } finally {
            release();
        }
    };
}

describe('VotingPanelProvider.Open under concurrency', () => {
    afterEach(() => {
        VotingPanelProvider.Seams.Engine = undefined;
        VotingPanelProvider.Seams.FindByKey = undefined;
        VotingPanelProvider.Seams.UnderOpenLock = undefined;
    });

    it('two concurrent Opens of one application and key create one election', async () => {
        const elections: { ID: string; Status: Status; Configuration: string | null }[] = [];
        const engine = new FakeEngine();
        engine.CreateElection = async (input) => {
            engine.Created.push(input);
            // The create takes a moment, so an unlocked second Open finds nothing in between.
            await new Promise<void>((resolve) => setTimeout(resolve, 5));
            const id = `election-${engine.Created.length}`;
            elections.push({ ID: id, Status: 'Draft', Configuration: JSON.stringify(input.Configuration) });
            return { Success: true, Value: { ElectionID: id } };
        };
        engine.OpenElection = async (electionID) => {
            engine.Opened.push(electionID);
            const election = elections.find((e) => e.ID === electionID);
            if (election != null) election.Status = 'Open';
            return { Success: true, Value: { Status: 'Open' } };
        };
        const taken: string[] = [];
        VotingPanelProvider.Seams.Engine = engine;
        VotingPanelProvider.Seams.FindByKey = async () => elections[0] ?? null;
        VotingPanelProvider.Seams.UnderOpenLock = inMemoryLock(taken);

        const [first, second] = await Promise.all([
            new VotingPanelProvider().Open(openInput(), system, provider),
            new VotingPanelProvider().Open(openInput(), system, provider),
        ]);

        expect(engine.Created).toHaveLength(1);
        expect(first).toEqual(second);
        expect(engine.Opened).toEqual(['election-1']);
        expect(taken).toEqual([`${APPLICATION_ID}:${STAGE_CHANGE_ID}`, `${APPLICATION_ID}:${STAGE_CHANGE_ID}`]);
    });

    it('refuses to open without a database provider rather than run unlocked', async () => {
        VotingPanelProvider.Seams.Engine = new FakeEngine();
        VotingPanelProvider.Seams.FindByKey = async () => null;
        await expect(new VotingPanelProvider().Open(openInput(), system, provider)).rejects.toThrow('needs a database provider');
    });
});

describe('VotingPanelProvider.Void', () => {
    let engine: FakeEngine;

    beforeEach(() => {
        engine = new FakeEngine();
        VotingPanelProvider.Seams.Engine = engine;
    });
    afterEach(() => {
        VotingPanelProvider.Seams.Engine = undefined;
        VotingPanelProvider.Seams.LoadElection = undefined;
    });

    it.each(['Draft', 'Ready', 'Open', 'Closed', 'Tallied'] as const)('cancels an election that is %s', async (status) => {
        VotingPanelProvider.Seams.LoadElection = async (id) => ({ ID: id, Status: status, Configuration: null });
        await new VotingPanelProvider().Void('e-1', system, provider);
        expect(engine.Cancelled).toEqual(['e-1']);
    });

    it.each(['Cancelled', 'Certified'] as const)('leaves a %s election alone', async (status) => {
        VotingPanelProvider.Seams.LoadElection = async (id) => ({ ID: id, Status: status, Configuration: null });
        await new VotingPanelProvider().Void('e-1', system, provider);
        expect(engine.Cancelled).toHaveLength(0);
    });

    it('does nothing for an election that does not exist', async () => {
        VotingPanelProvider.Seams.LoadElection = async () => null;
        await new VotingPanelProvider().Void('missing', system, provider);
        expect(engine.Cancelled).toHaveLength(0);
    });
});
