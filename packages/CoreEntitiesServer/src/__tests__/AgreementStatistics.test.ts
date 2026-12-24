import { describe, expect, it } from 'vitest';
import type { Reaction } from '@mj-biz-apps/credentialing-core';
import {
    AgreementStatisticsWorker,
    type AgreementStatisticRecord,
    type StatisticsData,
    type StatisticsObservationRow,
    type StatisticsReactionRow,
} from '../trust/AgreementStatistics.js';
import { UUIDsEqual } from '@memberjunction/global';

interface MemoryStatisticsState {
    Observations: StatisticsObservationRow[];
    Reactions: StatisticsReactionRow[];
    Statistics: AgreementStatisticRecord[];
    ProgramIDs: string[];
}

class MemoryStatisticsData implements StatisticsData {
    public Saves = 0;
    public Deletes = 0;

    public constructor(public readonly State: MemoryStatisticsState) {}

    public async ListProgramIDs(only: readonly string[] | null): Promise<string[]> {
        if (only == null) {
            return [...this.State.ProgramIDs];
        }
        const allowed = new Set(only.map((id) => id.toLowerCase()));
        return this.State.ProgramIDs.filter((id) => allowed.has(id.toLowerCase()));
    }

    public async RecomputeProgram(
        programID: string,
        work: (ctx: {
            Observations: readonly StatisticsObservationRow[];
            Reactions: readonly StatisticsReactionRow[];
            Existing: readonly AgreementStatisticRecord[];
            SaveStatistic: (record: AgreementStatisticRecord) => Promise<void>;
            DeleteStatistic: (id: string) => Promise<void>;
        }) => Promise<number>,
    ): Promise<number> {
        const obs = this.State.Observations.filter((o) => UUIDsEqual(o.ProgramID, programID));
        const obsIDs = new Set(obs.map((o) => o.ID.toLowerCase()));
        const reactions = this.State.Reactions.filter((r) => obsIDs.has(r.ReviewObservationID.toLowerCase()));
        const existing = this.State.Statistics.filter((s) => UUIDsEqual(s.ProgramID, programID));
        return work({
            Observations: obs,
            Reactions: reactions,
            Existing: existing,
            SaveStatistic: async (record) => {
                this.Saves++;
                const idx = this.State.Statistics.findIndex(
                    (s) =>
                        UUIDsEqual(s.ProgramID, record.ProgramID) &&
                        s.LineageKey.toLowerCase() === record.LineageKey.toLowerCase() &&
                        s.Period.trim() === record.Period.trim(),
                );
                if (idx >= 0) {
                    this.State.Statistics[idx] = { ...record };
                } else {
                    this.State.Statistics.push({ ...record });
                }
            },
            DeleteStatistic: async (id) => {
                this.Deletes++;
                const idx = this.State.Statistics.findIndex((s) => s.ID.toLowerCase() === id.toLowerCase());
                if (idx >= 0) {
                    this.State.Statistics.splice(idx, 1);
                }
            },
        });
    }
}

const PROG_A = '11111111-1111-4111-8111-111111111111';
const LINEAGE_1 = 'aaaa1111-1111-4111-8111-111111111111';
const LINEAGE_2 = 'bbbb2222-2222-4222-8222-222222222222';
const NOW = new Date('2026-11-18T12:00:00.000Z');

function obs(overrides: Partial<StatisticsObservationRow> = {}): StatisticsObservationRow {
    return {
        ID: 'obs-1',
        ProgramID: PROG_A,
        LineageKey: LINEAGE_1,
        AuthorType: 'Agent',
        IsSuperseded: false,
        EvaluationRunID: null,
        IsAutomatedResult: false,
        IsImported: false,
        IsHistoricalApplication: false,
        ...overrides,
    };
}

function rx(
    observationID: string,
    reviewerUserID: string,
    reaction: Reaction,
    createdAt: string,
    isCurrent = true,
): StatisticsReactionRow {
    return {
        ReviewObservationID: observationID,
        ReviewerUserID: reviewerUserID,
        Reaction: reaction,
        IsCurrent: isCurrent,
        CreatedAt: new Date(createdAt),
    };
}

describe('AgreementStatisticsWorker', () => {
    it('computes ALL and monthly rows, excludes non-qualifying observations and non-current reactions, and preserves ReplayFloor', async () => {
        const data = new MemoryStatisticsData({
            ProgramIDs: [PROG_A],
            Observations: [
                obs({ ID: 'obs-1', LineageKey: LINEAGE_1 }),
                obs({ ID: 'obs-2', LineageKey: LINEAGE_1 }),
                obs({ ID: 'obs-3', LineageKey: LINEAGE_1 }),
                obs({ ID: 'obs-4', LineageKey: LINEAGE_2 }),
                // Excluded rows:
                obs({ ID: 'obs-auto', LineageKey: LINEAGE_1, IsAutomatedResult: true }),
                obs({ ID: 'obs-sup', LineageKey: LINEAGE_1, IsSuperseded: true }),
                obs({ ID: 'obs-imp', LineageKey: LINEAGE_1, IsImported: true }),
                obs({ ID: 'obs-eval', LineageKey: LINEAGE_1, EvaluationRunID: 'eval-1' }),
                obs({ ID: 'obs-hist', LineageKey: LINEAGE_1, IsHistoricalApplication: true }),
                obs({ ID: 'obs-human', LineageKey: LINEAGE_1, AuthorType: 'Human' }),
                obs({ ID: 'obs-no-lineage', LineageKey: null }),
            ],
            Reactions: [
                rx('obs-1', 'rev-1', 'Agree', '2026-10-05T10:00:00Z'),
                rx('obs-1', 'rev-2', 'Disagree', '2026-10-06T10:00:00Z'),
                rx('obs-2', 'rev-1', 'Agree With Changes', '2026-10-07T10:00:00Z'),
                rx('obs-3', 'rev-3', 'Agree', '2026-11-01T10:00:00Z'),
                rx('obs-4', 'rev-1', 'Disagree', '2026-11-02T10:00:00Z'),
                // Non-current reaction (excluded):
                rx('obs-4', 'rev-2', 'Agree', '2026-11-02T09:00:00Z', false),
                // Reactions on excluded observations:
                rx('obs-auto', 'rev-1', 'Agree', '2026-10-08T10:00:00Z'),
                rx('obs-sup', 'rev-1', 'Disagree', '2026-10-08T10:00:00Z'),
                rx('obs-imp', 'rev-1', 'Disagree', '2026-10-08T10:00:00Z'),
                rx('obs-eval', 'rev-1', 'Disagree', '2026-10-08T10:00:00Z'),
                rx('obs-hist', 'rev-1', 'Disagree', '2026-10-08T10:00:00Z'),
                rx('obs-human', 'rev-1', 'Disagree', '2026-10-08T10:00:00Z'),
                rx('obs-no-lineage', 'rev-1', 'Agree', '2026-10-08T10:00:00Z'),
            ],
            Statistics: [
                {
                    ID: 'stat-existing-l1-all',
                    ProgramID: PROG_A,
                    LineageKey: LINEAGE_1,
                    Period: 'ALL    ',
                    AgreeCount: 0,
                    DisagreeCount: 0,
                    ObservationCount: 0,
                    ReviewerCount: 0,
                    AgreeRate: null,
                    ReplayFloor: 0.875,
                    ComputedAt: new Date('2026-10-01T00:00:00Z'),
                },
                {
                    ID: 'stat-stale-month',
                    ProgramID: PROG_A,
                    LineageKey: LINEAGE_1,
                    Period: '2026-08',
                    AgreeCount: 1,
                    DisagreeCount: 0,
                    ObservationCount: 1,
                    ReviewerCount: 1,
                    AgreeRate: 1,
                    ReplayFloor: null,
                    ComputedAt: new Date('2026-10-01T00:00:00Z'),
                },
            ],
        });

        const result = await new AgreementStatisticsWorker(data).Recompute(PROG_A, NOW);
        expect(result).toEqual({ Lineages: 2 });
        expect(data.Deletes).toBe(1);

        const l1All = data.State.Statistics.find((s) => s.LineageKey === LINEAGE_1 && s.Period.trim() === 'ALL');
        expect(l1All).toMatchObject({
            ID: 'stat-existing-l1-all',
            AgreeCount: 3,
            DisagreeCount: 1,
            ObservationCount: 3,
            ReviewerCount: 3,
            AgreeRate: 0.75,
            ReplayFloor: 0.875,
            ComputedAt: NOW,
        });

        const l1Oct = data.State.Statistics.find((s) => s.LineageKey === LINEAGE_1 && s.Period.trim() === '2026-10');
        expect(l1Oct).toMatchObject({
            AgreeCount: 2,
            DisagreeCount: 1,
            ObservationCount: 2,
            ReviewerCount: 2,
            AgreeRate: 0.6667,
            ReplayFloor: null,
        });

        const l1Nov = data.State.Statistics.find((s) => s.LineageKey === LINEAGE_1 && s.Period.trim() === '2026-11');
        expect(l1Nov).toMatchObject({
            AgreeCount: 1,
            DisagreeCount: 0,
            ObservationCount: 1,
            ReviewerCount: 1,
            AgreeRate: 1,
        });

        const l2All = data.State.Statistics.find((s) => s.LineageKey === LINEAGE_2 && s.Period.trim() === 'ALL');
        expect(l2All).toMatchObject({
            AgreeCount: 0,
            DisagreeCount: 1,
            ObservationCount: 1,
            ReviewerCount: 1,
            AgreeRate: 0,
        });

        expect(data.State.Statistics.find((s) => s.Period.trim() === '2026-08')).toBeUndefined();
    });

    it('preserves an ALL row ReplayFloor with zeroed counts and null AgreeRate when there are no reactions', async () => {
        const data = new MemoryStatisticsData({
            ProgramIDs: [PROG_A],
            Observations: [],
            Reactions: [],
            Statistics: [
                {
                    ID: 'stat-floor-only',
                    ProgramID: PROG_A,
                    LineageKey: LINEAGE_1,
                    Period: 'ALL    ',
                    AgreeCount: 2,
                    DisagreeCount: 0,
                    ObservationCount: 2,
                    ReviewerCount: 2,
                    AgreeRate: 1,
                    ReplayFloor: 0.91,
                    ComputedAt: new Date('2026-10-01T00:00:00Z'),
                },
                {
                    ID: 'stat-no-floor',
                    ProgramID: PROG_A,
                    LineageKey: LINEAGE_2,
                    Period: 'ALL    ',
                    AgreeCount: 1,
                    DisagreeCount: 0,
                    ObservationCount: 1,
                    ReviewerCount: 1,
                    AgreeRate: 1,
                    ReplayFloor: null,
                    ComputedAt: new Date('2026-10-01T00:00:00Z'),
                },
            ],
        });

        const result = await new AgreementStatisticsWorker(data).Recompute(PROG_A, NOW);
        expect(result).toEqual({ Lineages: 0 });
        expect(data.State.Statistics).toHaveLength(1);
        expect(data.State.Statistics[0]).toMatchObject({
            ID: 'stat-floor-only',
            AgreeCount: 0,
            DisagreeCount: 0,
            ObservationCount: 0,
            ReviewerCount: 0,
            AgreeRate: null,
            ReplayFloor: 0.91,
        });
    });
});
