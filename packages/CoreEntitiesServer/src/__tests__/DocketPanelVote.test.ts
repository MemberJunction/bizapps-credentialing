import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider } from '@memberjunction/core';
import { DatabaseProviderStub } from '@memberjunction/unit-testing';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

const APP = 'A0000000-0000-0000-0000-00000000000A';
const SYSTEM = MakeUser('system', 'system@example.test');

interface ViewParams { EntityName: string; ExtraFilter: string; OrderBy: string; MaxRows: number }
interface VoteRow { ID: string; ExternalElectionID: string; Status: string; OpenedAt: string }

let votes: VoteRow[];
let readFails: boolean;
let reads: Array<{ Params: ViewParams; User: object }>;

vi.mock('@memberjunction/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@memberjunction/core')>()),
    RunView: {
        FromMetadataProvider: () => ({
            RunView: async (params: ViewParams, user: object) => {
                reads.push({ Params: params, User: user });
                if (readFails) return { Success: false, ErrorMessage: 'the database went away', Results: [] };
                const newestFirst = params.OrderBy.startsWith('OpenedAt DESC');
                const rows = [...votes].sort((a, b) => (newestFirst ? b.OpenedAt.localeCompare(a.OpenedAt) : 0));
                return { Success: true, Results: rows.slice(0, params.MaxRows) };
            },
        }),
    },
}));
vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));

const { PanelVotes } = await import('../panel/PanelVotes.js');

const provider: IMetadataProvider = new DatabaseProviderStub();
const COMMITTEE = { Audience: 'Committee' } as const;
const SIGNATORY = { Audience: 'Signatory', Title: 'Director' } as const;

function onDocket(standings: Array<typeof COMMITTEE | typeof SIGNATORY>, decisionMode: 'Panel Vote' | 'Passive Window' = 'Panel Vote') {
    return PanelVotes.ForDocket({ ApplicationID: APP, DecisionMode: decisionMode, Standings: standings }, provider);
}

beforeEach(() => {
    readFails = false;
    reads = [];
    votes = [
        { ID: 'v1', ExternalElectionID: 'old', Status: 'Void', OpenedAt: '2026-12-01' },
        { ID: 'v2', ExternalElectionID: 'current', Status: 'Open', OpenedAt: '2026-12-10' },
    ];
});

describe('PanelVotes.ForDocket', () => {
    it("gives a committee member the application's latest vote", async () => {
        expect(await onDocket([COMMITTEE])).toEqual({ ExternalElectionID: 'current', Status: 'Open' });
        expect(reads[0].Params.EntityName).toBe(CredentialingEntity.PanelVote);
        expect(reads[0].Params.ExtraFilter).toContain(APP);
    });

    it('gives a signatory who is not a member nothing, without reading the vote', async () => {
        expect(await onDocket([SIGNATORY])).toBeNull();
        expect(reads).toEqual([]);
        expect(await onDocket([SIGNATORY, COMMITTEE])).not.toBeNull();
    });

    it('is null for a program without panel votes, and before the vote opens', async () => {
        expect(await onDocket([COMMITTEE], 'Passive Window')).toBeNull();
        votes = [];
        expect(await onDocket([COMMITTEE])).toBeNull();
    });

    it('throws when the vote cannot be read, rather than saying there is none', async () => {
        readFails = true;
        await expect(onDocket([COMMITTEE])).rejects.toThrow('the database went away');
    });
});
