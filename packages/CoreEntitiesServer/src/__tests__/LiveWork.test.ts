import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunViewParams } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { DrainCutoff, DrainSelection, IsPreSwitch, LiveWork, PostSwitchIDs, SAFETY_NET_GRACE_MINUTES } from '../queue/LiveWork.js';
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

describe('DrainCutoff', () => {
    it('is null (every row) before the switch marker exists', () => {
        expect(DrainCutoff(null, NOW)).toBeNull();
    });

    it('is the marker while the marker is younger than the grace, then the grace', () => {
        expect(DrainCutoff(minutesAgo(2), NOW)).toEqual(minutesAgo(2));
        expect(DrainCutoff(minutesAgo(120), NOW)).toEqual(minutesAgo(SAFETY_NET_GRACE_MINUTES));
    });
});

describe('DrainSelection', () => {
    const switchedAt = minutesAgo(60);
    const rows = [
        { ID: 'PRE', WrittenAt: minutesAgo(90) },
        { ID: 'LIVE', WrittenAt: minutesAgo(30) },
        { ID: 'STRANDED', WrittenAt: minutesAgo(30) },
    ];

    it('takes every pre-switch row and each later row no live step or message names', () => {
        expect(IsPreSwitch(rows[0].WrittenAt, switchedAt)).toBe(true);
        expect(PostSwitchIDs(rows, switchedAt)).toEqual(['LIVE', 'STRANDED']);
        expect(DrainSelection(rows, switchedAt, new Set(['live'])).map((r) => r.ID)).toEqual(['PRE', 'STRANDED']);
    });

    it('takes every row before the marker exists', () => {
        expect(DrainSelection(rows, null, new Set(['live'])).map((r) => r.ID)).toEqual(['PRE', 'LIVE', 'STRANDED']);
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
