import { LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import {
    AgreementMath,
    CredentialingEntity,
    type AgreementInputRow,
    type Reaction,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingAgreementStatisticEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { SweepClaims } from '../renewal/SweepClaim.js';
import { CredentialingServices } from '../services/CredentialingServices.js';

type AgreementStatisticEntity = mjBizAppsCredentialingAgreementStatisticEntity;

const PURPOSE = 'Recomputing agreement statistics';

/** The step name of the hourly claim (`SweepRun.StepName`). */
export const AGREEMENT_CLAIM_STEP = 'agreement-statistics';

/** Observation fields needed to filter and bucket agreement reactions. */
export interface StatisticsObservationRow {
    ID: string;
    ProgramID: string;
    LineageKey: string | null;
    AuthorType: 'Agent' | 'Human';
    IsSuperseded: boolean;
    EvaluationRunID: string | null;
    IsAutomatedResult: boolean;
    IsImported: boolean;
    IsHistoricalApplication: boolean;
}

/** Reaction fields needed for agreement math. */
export interface StatisticsReactionRow {
    ReviewObservationID: string;
    ReviewerUserID: string;
    Reaction: Reaction;
    IsCurrent: boolean;
    CreatedAt: Date;
}

/** Stored or computed row of `AgreementStatistic`. */
export interface AgreementStatisticRecord {
    ID: string | null;
    ProgramID: string;
    LineageKey: string;
    Period: string;
    AgreeCount: number;
    DisagreeCount: number;
    ObservationCount: number;
    ReviewerCount: number;
    AgreeRate: number | null;
    ReplayFloor: number | null;
    ComputedAt: Date;
}

/** Context handed to {@link AgreementStatisticsWorker} inside one program's locked transaction. */
export interface ProgramStatisticsContext {
    Observations: readonly StatisticsObservationRow[];
    Reactions: readonly StatisticsReactionRow[];
    Existing: readonly AgreementStatisticRecord[];
    SaveStatistic: (record: AgreementStatisticRecord) => Promise<void>;
    DeleteStatistic: (id: string) => Promise<void>;
}

/** Storage adapter for agreement statistics recomputation (database on server, memory in unit tests). */
export interface StatisticsData {
    ListProgramIDs(only: readonly string[] | null): Promise<string[]>;
    RecomputeProgram(programID: string, work: (ctx: ProgramStatisticsContext) => Promise<number>): Promise<number>;
}

/** Deterministic seams for checks (all unset in production). */
export interface AgreementStatisticsSeams {
    OnlyProgramIDs?: readonly string[];
    ClaimStepName?: string;
    Now?: () => Date;
}

/** Outcome of one hourly statistics sweep step. */
export interface HourlyAgreementOutcome {
    Claimed: boolean;
    Programs: number;
    Lineages: number;
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function roundRate(rate: number): number {
    return Math.round(rate * 10_000) / 10_000;
}

function statKey(lineageKey: string, period: string): string {
    return `${lineageKey.trim().toLowerCase()}|${period.trim()}`;
}

function isQualifyingObservation(obs: StatisticsObservationRow): obs is StatisticsObservationRow & { LineageKey: string } {
    return (
        obs.AuthorType === 'Agent' &&
        !obs.IsSuperseded &&
        obs.EvaluationRunID == null &&
        !obs.IsAutomatedResult &&
        !obs.IsImported &&
        !obs.IsHistoricalApplication &&
        obs.LineageKey != null &&
        obs.LineageKey.trim().length > 0
    );
}

/**
 * Pure worker computing per-program, per-lineage agreement statistics (`ALL` and `YYYY-MM`) over
 * qualifying Agent observations and their current reactions (FR-15.5). Leaves `ReplayFloor` as
 * stored by Task 17.
 */
export class AgreementStatisticsWorker {
    public constructor(private readonly data: StatisticsData) {}

    public async Recompute(programID: string, now: Date): Promise<{ Lineages: number }> {
        const lineages = await this.data.RecomputeProgram(programID, async (ctx) => {
            const lineageByObsID = new Map<string, string>();
            for (const obs of ctx.Observations) {
                if (isQualifyingObservation(obs)) {
                    lineageByObsID.set(obs.ID.toLowerCase(), obs.LineageKey);
                }
            }

            const inputs: AgreementInputRow[] = [];
            for (const rx of ctx.Reactions) {
                if (!rx.IsCurrent) {
                    continue;
                }
                const lineageKey = lineageByObsID.get(rx.ReviewObservationID.toLowerCase());
                if (lineageKey == null) {
                    continue;
                }
                inputs.push({
                    LineageKey: lineageKey,
                    ReviewerUserID: rx.ReviewerUserID,
                    Reaction: rx.Reaction,
                    Month: rx.CreatedAt.toISOString().slice(0, 7),
                    ObservationID: rx.ReviewObservationID,
                });
            }

            const summarized = AgreementMath.Summarize(inputs);
            const existingByKey = new Map<string, AgreementStatisticRecord>();
            for (const row of ctx.Existing) {
                existingByKey.set(statKey(row.LineageKey, row.Period), row);
            }

            const seenKeys = new Set<string>();
            for (const row of summarized) {
                const key = statKey(row.LineageKey, row.Period);
                seenKeys.add(key);
                const prev = existingByKey.get(key);
                await ctx.SaveStatistic({
                    ID: prev?.ID ?? null,
                    ProgramID: programID,
                    LineageKey: row.LineageKey,
                    Period: row.Period.trim(),
                    AgreeCount: row.AgreeCount,
                    DisagreeCount: row.DisagreeCount,
                    ObservationCount: row.ObservationCount,
                    ReviewerCount: row.ReviewerCount,
                    AgreeRate: roundRate(row.AgreeRate),
                    ReplayFloor: prev?.ReplayFloor ?? null,
                    ComputedAt: now,
                });
            }

            for (const prev of ctx.Existing) {
                const key = statKey(prev.LineageKey, prev.Period);
                if (seenKeys.has(key)) {
                    continue;
                }
                if (prev.Period.trim() === 'ALL' && prev.ReplayFloor != null) {
                    await ctx.SaveStatistic({
                        ID: prev.ID,
                        ProgramID: programID,
                        LineageKey: prev.LineageKey,
                        Period: 'ALL',
                        AgreeCount: 0,
                        DisagreeCount: 0,
                        ObservationCount: 0,
                        ReviewerCount: 0,
                        AgreeRate: null,
                        ReplayFloor: prev.ReplayFloor,
                        ComputedAt: now,
                    });
                } else if (prev.ID != null) {
                    await ctx.DeleteStatistic(prev.ID);
                }
            }

            return new Set(summarized.map((r) => r.LineageKey.toLowerCase())).size;
        });

        return { Lineages: lineages };
    }

    public async RecomputeAll(
        now: Date,
        onlyProgramIDs: readonly string[] | null,
    ): Promise<{ Programs: number; Lineages: number }> {
        const programIDs = await this.data.ListProgramIDs(onlyProgramIDs);
        let totalLineages = 0;
        let programsDone = 0;
        for (const programID of programIDs) {
            try {
                const res = await this.Recompute(programID, now);
                totalLineages += res.Lineages;
                programsDone += 1;
            } catch (err: unknown) {
                LogError(`AgreementStatistics: recomputing program ${programID} failed: ${errorText(err)}`);
            }
        }
        return { Programs: programsDone, Lineages: totalLineages };
    }
}

interface RawStandardLineage {
    ID: string;
    LineageKey: string;
}

interface RawObsRow {
    ID: string;
    StandardID: string | null;
}

interface RawRxRow {
    ReviewObservationID: string;
    ReviewerUserID: string;
    Reaction: Reaction;
    __mj_CreatedAt: Date | string;
}

/** Database-backed {@link StatisticsData} running under `CredentialingServices.InBackground`. */
export class DatabaseAgreementStatisticsData implements StatisticsData {
    public async ListProgramIDs(only: readonly string[] | null): Promise<string[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = SystemUser.Get(PURPOSE);
            const [rows] = (await RunSimpleViews(
                provider,
                system,
                [
                    {
                        EntityName: CredentialingEntity.Program,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                ],
                'AgreementStatistics.ListProgramIDs',
            )) as [{ ID: string }[]];
            if (only == null) {
                return rows.map((r) => r.ID);
            }
            const allowed = new Set(only.map((id) => id.toLowerCase()));
            return rows.map((r) => r.ID).filter((id) => allowed.has(id.toLowerCase()));
        });
    }

    public async RecomputeProgram(
        programID: string,
        work: (ctx: ProgramStatisticsContext) => Promise<number>,
    ): Promise<number> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get(PURPOSE);
                await AuthoringLock.ForProgram(programID, provider, system);
                const progSql = QuoteSql(programID);
                const obsSubquery =
                    `SELECT o.ID FROM [__mj_BizAppsCredentialing].[vwReviewObservations] o ` +
                    `INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = o.ApplicationID ` +
                    `INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] v ON v.ID = a.ProgramVersionID ` +
                    `WHERE v.ProgramID = '${progSql}' AND a.IsHistorical = 0 AND o.StandardID IS NOT NULL ` +
                    `AND o.AuthorType = 'Agent' AND o.IsSuperseded = 0 AND o.EvaluationRunID IS NULL ` +
                    `AND o.IsAutomatedResult = 0 AND o.IsImported = 0`;

                const [standards, rawObs, rawRx] = (await RunSimpleViews(
                    provider,
                    system,
                    [
                        {
                            EntityName: CredentialingEntity.Standard,
                            ExtraFilter: `ProgramVersionID IN (SELECT v.ID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] v WHERE v.ProgramID = '${progSql}')`,
                            Fields: ['ID', 'LineageKey'],
                            IgnoreMaxRows: true,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                        {
                            EntityName: CredentialingEntity.ReviewObservation,
                            ExtraFilter: `ID IN (${obsSubquery})`,
                            Fields: ['ID', 'StandardID'],
                            IgnoreMaxRows: true,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                        {
                            EntityName: CredentialingEntity.ObservationReaction,
                            ExtraFilter: `IsCurrent = 1 AND ReviewObservationID IN (${obsSubquery})`,
                            Fields: ['ReviewObservationID', 'ReviewerUserID', 'Reaction', '__mj_CreatedAt'],
                            IgnoreMaxRows: true,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                    ],
                    'AgreementStatistics.ReadInputs',
                )) as [RawStandardLineage[], RawObsRow[], RawRxRow[]];

                const existingRes = await RunView.FromMetadataProvider(provider).RunView<AgreementStatisticEntity>(
                    {
                        EntityName: CredentialingEntity.AgreementStatistic,
                        ExtraFilter: `ProgramID = '${progSql}'`,
                        ResultType: 'entity_object',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                    },
                    system,
                );
                if (!existingRes.Success) {
                    throw new Error(`Reading AgreementStatistics failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
                }

                const lineageByStdID = new Map<string, string>();
                for (const s of standards) {
                    lineageByStdID.set(s.ID.toLowerCase(), s.LineageKey);
                }

                const observations: StatisticsObservationRow[] = rawObs.map((o) => ({
                    ID: o.ID,
                    ProgramID: programID,
                    LineageKey: o.StandardID != null ? (lineageByStdID.get(o.StandardID.toLowerCase()) ?? null) : null,
                    AuthorType: 'Agent',
                    IsSuperseded: false,
                    EvaluationRunID: null,
                    IsAutomatedResult: false,
                    IsImported: false,
                    IsHistoricalApplication: false,
                }));

                const reactions: StatisticsReactionRow[] = rawRx.map((r) => ({
                    ReviewObservationID: r.ReviewObservationID,
                    ReviewerUserID: r.ReviewerUserID,
                    Reaction: r.Reaction,
                    IsCurrent: true,
                    CreatedAt: ParseDateOrNull(r.__mj_CreatedAt) ?? new Date(0),
                }));

                const existingEntities = existingRes.Results ?? [];
                const entityByID = new Map<string, AgreementStatisticEntity>(
                    existingEntities.map((e) => [e.ID.toLowerCase(), e]),
                );
                const entityByKey = new Map<string, AgreementStatisticEntity>(
                    existingEntities.map((e) => [statKey(e.LineageKey, e.Period), e]),
                );

                return work({
                    Observations: observations,
                    Reactions: reactions,
                    Existing: existingEntities.map((e) => ({
                        ID: e.ID,
                        ProgramID: e.ProgramID,
                        LineageKey: e.LineageKey,
                        Period: e.Period,
                        AgreeCount: e.AgreeCount,
                        DisagreeCount: e.DisagreeCount,
                        ObservationCount: e.ObservationCount,
                        ReviewerCount: e.ReviewerCount,
                        AgreeRate: e.AgreeRate != null ? Number(e.AgreeRate) : null,
                        ReplayFloor: e.ReplayFloor != null ? Number(e.ReplayFloor) : null,
                        ComputedAt: ParseDateOrNull(e.ComputedAt) ?? new Date(0),
                    })),
                    SaveStatistic: (record) =>
                        DatabaseAgreementStatisticsData.saveStatistic(provider, system, scope, entityByKey, record),
                    DeleteStatistic: async (id) => {
                        const entity = entityByID.get(id.toLowerCase());
                        if (entity != null) {
                            await scope.Delete(entity);
                        }
                    },
                });
            }),
        );
    }

    private static async saveStatistic(
        provider: IMetadataProvider,
        system: UserInfo,
        scope: OperationWriteScope,
        entityByKey: Map<string, AgreementStatisticEntity>,
        record: AgreementStatisticRecord,
    ): Promise<void> {
        const key = statKey(record.LineageKey, record.Period);
        const existing = entityByKey.get(key);
        const entity =
            existing ?? (await OperationSupport.NewRecord<AgreementStatisticEntity>(provider, CredentialingEntity.AgreementStatistic, system));
        if (existing == null) {
            entity.ProgramID = record.ProgramID;
            entity.LineageKey = record.LineageKey;
            entity.Period = record.Period;
        }
        entity.AgreeCount = record.AgreeCount;
        entity.DisagreeCount = record.DisagreeCount;
        entity.ObservationCount = record.ObservationCount;
        entity.ReviewerCount = record.ReviewerCount;
        entity.AgreeRate = record.AgreeRate;
        entity.ReplayFloor = record.ReplayFloor;
        entity.ComputedAt = record.ComputedAt;
        await scope.Save(entity);
        entityByKey.set(key, entity);
    }
}

/**
 * Recomputes per-program, per-lineage agreement statistics (FR-15.5) and runs the hourly sweep
 * step claimed through `SweepRun` (Decision 5).
 */
export class AgreementStatistics {
    public static readonly Seams: AgreementStatisticsSeams = {};

    public static Now(): Date {
        return AgreementStatistics.Seams.Now?.() ?? new Date();
    }

    public static async Recompute(programID: string, now: Date): Promise<{ Lineages: number }> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return { Lineages: 0 };
        }
        return new AgreementStatisticsWorker(new DatabaseAgreementStatisticsData()).Recompute(programID, now);
    }

    public static async Hourly(now: Date = AgreementStatistics.Now()): Promise<HourlyAgreementOutcome> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return { Claimed: false, Programs: 0, Lineages: 0 };
        }
        const claim = await SweepClaims.Claim(AgreementStatistics.Seams.ClaimStepName ?? AGREEMENT_CLAIM_STEP, now);
        if (claim == null) {
            return { Claimed: false, Programs: 0, Lineages: 0 };
        }
        try {
            const worker = new AgreementStatisticsWorker(new DatabaseAgreementStatisticsData());
            const counts = await worker.RecomputeAll(now, AgreementStatistics.Seams.OnlyProgramIDs ?? null);
            await SweepClaims.Finish(
                claim,
                `Recomputed ${counts.Lineages} lineage(s) across ${counts.Programs} program(s).`,
                new Date(),
            );
            return { Claimed: true, Programs: counts.Programs, Lineages: counts.Lineages };
        } catch (err: unknown) {
            await SweepClaims.Finish(claim, `Failed: ${errorText(err)}`, new Date());
            throw err;
        }
    }
}
