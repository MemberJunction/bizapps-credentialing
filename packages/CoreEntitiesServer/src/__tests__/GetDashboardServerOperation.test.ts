import { describe, expect, it } from 'vitest';
import type { ApplicationStatus } from '@mj-biz-apps/credentialing-core';
import { GetDashboardServerOperation } from '../operations/GetDashboardServerOperation.js';

const ALL_STAGES: readonly ApplicationStatus[] = [
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
    'Withdrawn',
];

describe('GetDashboardServerOperation.BuildPipelineByStage', () => {
    it('includes every application stage including Site Visit, Team Report, and Response to Report', () => {
        const apps = ALL_STAGES.map((Status) => ({ Status }));
        const result = GetDashboardServerOperation.BuildPipelineByStage(apps);
        expect(result.map((entry) => entry.Status)).toEqual(ALL_STAGES);
        expect(result.every((entry) => entry.Count === 1)).toBe(true);
    });
});

describe('GetDashboardServerOperation.BuildAiCostPerApplication', () => {
    const run = (ID: string, TotalCost: number | null, RunAt = '2026-12-04T10:00:00Z') => ({ ID, Cost: TotalCost, DescendantCost: null, TotalCost, RunAt });

    it('rounds a mean that falls exactly on a half of the sixth decimal up, as its exact decimal value does', () => {
        // 0.0000015 * 1e6 is 1.4999999999999998 in floating point; the recorded cost is exactly 150 units of 1e-8.
        const runs = new Map([['r1', run('r1', 0.0000015)]]);
        const result = GetDashboardServerOperation.BuildAiCostPerApplication([{ ApplicationID: 'a1', PromptRunID: 'r1' }], runs);
        expect(result).toEqual([{ Month: '2026-12', Cost: 0.000002, UnpricedRuns: 0 }]);
    });

    it('gives the same mean whatever order the runs are summed in', () => {
        const costs = [0.00091425, 0.0020085, 0.0000135, 0.00015765, 0.0012345, 0.00000005, 0.00050005];
        const pairs = costs.map((_, i) => ({ ApplicationID: `a${i % 3}`, PromptRunID: `r${i}` }));
        const runs = new Map(costs.map((c, i) => [`r${i}`, run(`r${i}`, c)]));
        const forward = GetDashboardServerOperation.BuildAiCostPerApplication(pairs, runs);
        const backward = GetDashboardServerOperation.BuildAiCostPerApplication([...pairs].reverse(), runs);
        expect(backward).toEqual(forward);
        // exact: 482850 units of 1e-8 over 3 applications = 160950 units = 0.0016095 → half up to 0.00161
        expect(forward[0].Cost).toBe(0.00161);
    });

    it('counts unpriced runs and leaves a month with no priced application without a cost', () => {
        const runs = new Map([
            ['r1', { ID: 'r1', Cost: null, DescendantCost: null, TotalCost: null, RunAt: '2026-08-15T12:00:00Z' }],
            ['r2', run('r2', 0.05, '2026-09-15T12:00:00Z')],
        ]);
        const result = GetDashboardServerOperation.BuildAiCostPerApplication(
            [{ ApplicationID: 'a1', PromptRunID: 'r1' }, { ApplicationID: 'a1', PromptRunID: 'r2' }],
            runs,
        );
        expect(result).toEqual([
            { Month: '2026-08', Cost: null, UnpricedRuns: 1 },
            { Month: '2026-09', Cost: 0.05, UnpricedRuns: 0 },
        ]);
    });
});
