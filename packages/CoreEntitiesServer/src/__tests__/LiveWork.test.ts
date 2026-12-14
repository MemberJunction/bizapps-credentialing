import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunViewParams } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { LiveWork, SAFETY_NET_GRACE_MINUTES, SafetyNetCutoff, SafetyNetSelection } from '../queue/LiveWork.js';
import { MakeEntityInfo, MakeUser, ViewRows } from './support/TestDoubles.js';

const NOW = new Date('2026-11-24T12:00:00Z');
const minutesAgo = (m: number): Date => new Date(NOW.getTime() - m * 60_000);
const USER = MakeUser('SYSTEM');
const RUN_A = '7F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6B';
const RUN_B = '1F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6C';

/** A provider that knows the work-queue views LiveWork reads, and answers every RunView with `rows`. */
function viewProvider<T>(rows: T[]): { provider: EntitiesOnlyProvider; calls: RunViewParams[] } {
    const provider = new EntitiesOnlyProvider([
        MakeEntityInfo('MJ: Work Queue Topics', { SchemaName: '__mj', BaseView: 'vwWorkQueueTopics' }),
        MakeEntityInfo('MJ: Work Queue Deliveries', { SchemaName: '__mj', BaseView: 'vwWorkQueueDeliveries' }),
    ]);
    const calls: RunViewParams[] = [];
    vi.spyOn(provider, 'RunView').mockImplementation(async (params: RunViewParams) => {
        calls.push(params);
        return ViewRows(rows);
    });
    return { provider, calls };
}

describe('SafetyNetCutoff', () => {
    it('is the grace before now', () => {
        expect(SafetyNetCutoff(NOW)).toEqual(minutesAgo(SAFETY_NET_GRACE_MINUTES));
        expect(SafetyNetCutoff(NOW, 3)).toEqual(minutesAgo(3));
    });
});

describe('SafetyNetSelection', () => {
    const rows = [{ ID: 'LIVE' }, { ID: 'Stranded' }];

    it('takes each row no live step or message names, whatever the case of its ID', () => {
        expect(SafetyNetSelection(rows, new Set(['live'])).map((r) => r.ID)).toEqual(['Stranded']);
        expect(SafetyNetSelection(rows, new Set(['live', 'stranded']))).toEqual([]);
    });

    it('takes every row when nothing is live', () => {
        expect(SafetyNetSelection(rows, new Set<string>()).map((r) => r.ID)).toEqual(['LIVE', 'Stranded']);
    });
});

describe('LiveWork', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('Messages: the runs a Pending or InFlight message of the topic names, from their payloads', async () => {
        const { provider, calls } = viewProvider([{ Payload: JSON.stringify({ ReviewRunID: RUN_A, ApplicationID: RUN_B }) }, { Payload: 'not json' }]);
        const live = await LiveWork.Messages('credentialing.review-runs', 'ReviewRunID', [RUN_A, RUN_B, 'not-a-uuid'], provider, USER);
        expect([...live]).toEqual([RUN_A.toLowerCase()]);
        expect(calls).toHaveLength(1);
        expect(calls[0].EntityName).toBe('MJ: Work Queue Messages');
        const filter = calls[0].ExtraFilter ?? '';
        expect(filter).toContain("Name = N'credentialing.review-runs'");
        expect(filter).toContain(`JSON_VALUE(Payload, '$.ReviewRunID')) IN ('${RUN_A}', '${RUN_B}')`);
        expect(filter).toContain("Status IN ('Pending', 'InFlight')");
        expect(filter).not.toContain('not-a-uuid');
    });

    it('Messages: refuses a payload field that is not a plain name', async () => {
        const { provider } = viewProvider([]);
        await expect(LiveWork.Messages('credentialing.reading', "X') OR 1=1 --", [RUN_A], provider, USER)).rejects.toThrow('Not a payload field');
    });

    it('Graphs: the workflow names whose graph has not reached a terminal status', async () => {
        const { provider, calls } = viewProvider([{ Name: 'Credentialing complete letter ABC' }]);
        const live = await LiveWork.Graphs(['Credentialing complete letter ABC', "O'Brien"], provider, USER);
        expect([...live]).toEqual(['credentialing complete letter abc']);
        const filter = calls[0].ExtraFilter ?? '';
        expect(filter).toContain('ParentID IS NULL');
        expect(filter).toContain("Status NOT IN (N'Complete', N'Failed', N'Cancelled', N'Skipped', N'Blocked')");
        expect(filter).toContain("N'O''Brien'");
    });
});
