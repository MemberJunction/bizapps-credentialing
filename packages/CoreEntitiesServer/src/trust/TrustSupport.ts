import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    PromotionRules,
    type EvaluationMode,
    type GetTrustOutput,
    type PromotionStatistics,
    type PromotionThresholds,
    type TrustKpis,
    type TrustMonthlyPoint,
    type TrustRow,
    type TrustSectionPoint,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import { OperationSupport } from '../operations/OperationSupport.js';
import { QuoteSql } from '../operations/WorkspaceSupport.js';

/** Program version fields required for Trust screen projection and mode-change gating. */
export interface TrustVersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
    Status: VersionStatus;
    PromotionEnabled: boolean | number;
    MinimumAgreeRate: number;
    MinimumObservations: number;
    MinimumReviewers: number;
    MinimumReplayFloor: number;
}

/** Section fields required for Trust screen aggregation. */
export interface TrustSectionRow {
    ID: string;
    Number: string;
    Name: string;
    Sequence: number;
}

/** Standard fields required for Trust ledger projection. */
export interface TrustStandardRow {
    ID: string;
    SectionID: string;
    ProgramVersionID: string;
    Code: string;
    Statement: string;
    EvaluationMode: EvaluationMode;
    IsInterpretive: boolean | number;
    LineageKey: string;
    Sequence: number;
}

/** AgreementStatistic fields read for Trust screen and promotion evidence. */
export interface TrustStatRow {
    LineageKey: string;
    Period: string;
    AgreeCount: number;
    DisagreeCount: number;
    ObservationCount: number;
    ReviewerCount: number;
    AgreeRate: number | null;
    ReplayFloor: number | null;
}

const VERSION_FIELDS = [
    'ID',
    'ProgramID',
    'Label',
    'Status',
    'PromotionEnabled',
    'MinimumAgreeRate',
    'MinimumObservations',
    'MinimumReviewers',
    'MinimumReplayFloor',
];

const STAT_FIELDS = [
    'LineageKey',
    'Period',
    'AgreeCount',
    'DisagreeCount',
    'ObservationCount',
    'ReviewerCount',
    'AgreeRate',
    'ReplayFloor',
];

function roundRate(rate: number): number {
    return Math.round(rate * 10_000) / 10_000;
}

function asBool(value: boolean | number): boolean {
    return value === true || value === 1;
}

/** Shared read and projection helpers for `GetTrust` and `ChangeEvaluationMode`. */
export class TrustSupport {
    /** Reads a `ProgramVersion` as `user`, refusing with `Record not found.` if missing or outside RLS. */
    public static async LoadAuthorizedVersion(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<TrustVersionRow> {
        if (!IsValidUUID(versionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<TrustVersionRow>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${QuoteSql(versionID)}'`,
                Fields: VERSION_FIELDS,
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading program version failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const row = res.Results?.[0];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return row;
    }

    /** Extracts `PromotionThresholds` from a version row. */
    public static ThresholdsOf(version: TrustVersionRow): PromotionThresholds {
        return {
            MinimumAgreeRate: Number(version.MinimumAgreeRate),
            MinimumObservations: Number(version.MinimumObservations),
            MinimumReviewers: Number(version.MinimumReviewers),
            MinimumReplayFloor: Number(version.MinimumReplayFloor),
        };
    }

    /** Extracts `PromotionStatistics` from an `ALL` `AgreementStatistic` row, or null when unmeasured. */
    public static PromotionStatsOf(allStat: TrustStatRow | null): PromotionStatistics | null {
        if (allStat == null) {
            return null;
        }
        const hasReactions = Number(allStat.AgreeCount) + Number(allStat.DisagreeCount) > 0;
        return {
            AgreeRate: hasReactions && allStat.AgreeRate != null ? Number(allStat.AgreeRate) : null,
            ObservationCount: hasReactions ? Number(allStat.ObservationCount) : null,
            ReviewerCount: hasReactions ? Number(allStat.ReviewerCount) : null,
            ReplayFloor: allStat.ReplayFloor != null ? Number(allStat.ReplayFloor) : null,
        };
    }

    /** Projects one standard into a `TrustRow`, evaluating next-step promotion readiness and lowerability. */
    public static BuildTrustRow(
        standard: TrustStandardRow,
        version: TrustVersionRow,
        allStat: TrustStatRow | null,
    ): TrustRow {
        const isInterpretive = asBool(standard.IsInterpretive);
        const mode = standard.EvaluationMode;
        const stats = TrustSupport.PromotionStatsOf(allStat);
        const thresholds = TrustSupport.ThresholdsOf(version);
        const promotionEnabled = asBool(version.PromotionEnabled);

        const nextMode: EvaluationMode | null =
            mode === 'Human Only' ? 'AI Assisted' : mode === 'AI Assisted' ? 'AI Automated' : null;

        let canRaiseTo: EvaluationMode | null = null;
        let cannotRaiseReason: string | null = null;

        if (nextMode != null) {
            const check = PromotionRules.CanRaise({
                From: mode,
                To: nextMode,
                IsInterpretive: isInterpretive,
                VersionStatus: version.Status,
                PromotionEnabled: promotionEnabled,
                Thresholds: thresholds,
                Statistics: stats,
            });
            if (!isInterpretive && version.Status === 'Active') {
                canRaiseTo = nextMode;
            }
            if (!check.Allowed && 'Reason' in check) {
                cannotRaiseReason = check.Reason;
            }
        }

        const hasReactions = allStat != null && Number(allStat.AgreeCount) + Number(allStat.DisagreeCount) > 0;
        return {
            StandardID: standard.ID,
            Code: standard.Code,
            Statement: standard.Statement,
            Mode: mode,
            IsInterpretive: isInterpretive,
            AgreeRate: hasReactions && allStat?.AgreeRate != null ? Number(allStat.AgreeRate) : null,
            Observations: hasReactions && allStat != null ? Number(allStat.ObservationCount) : 0,
            Reviewers: hasReactions && allStat != null ? Number(allStat.ReviewerCount) : 0,
            ReplayFloor: allStat?.ReplayFloor != null ? Number(allStat.ReplayFloor) : null,
            CanRaiseTo: canRaiseTo,
            CannotRaiseReason: cannotRaiseReason,
            CanLower: !isInterpretive && mode !== 'Human Only',
        };
    }

    /** Loads the `ALL` statistic row for `(programID, lineageKey)` as `user`. */
    public static async LoadAllStatForLineage(
        programID: string,
        lineageKey: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<TrustStatRow | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<TrustStatRow>(
            {
                EntityName: CredentialingEntity.AgreementStatistic,
                ExtraFilter: `ProgramID = '${QuoteSql(programID)}' AND LineageKey = '${QuoteSql(lineageKey)}' AND Period = 'ALL'`,
                Fields: STAT_FIELDS,
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading agreement statistics failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results?.[0] ?? null;
    }

    /** Loads and projects the complete `GetTrustOutput` for `version`. */
    public static async LoadTrustForVersion(
        version: TrustVersionRow,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetTrustOutput> {
        const versionFilter = `ProgramVersionID = '${QuoteSql(version.ID)}'`;
        const results = await RunView.FromMetadataProvider(provider).RunViews<
            TrustSectionRow | TrustStandardRow | TrustStatRow
        >(
            [
                {
                    EntityName: CredentialingEntity.Section,
                    ExtraFilter: versionFilter,
                    Fields: ['ID', 'Number', 'Name', 'Sequence'],
                    OrderBy: 'Sequence ASC, Number ASC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: versionFilter,
                    Fields: [
                        'ID',
                        'SectionID',
                        'ProgramVersionID',
                        'Code',
                        'Statement',
                        'EvaluationMode',
                        'IsInterpretive',
                        'LineageKey',
                        'Sequence',
                    ],
                    OrderBy: 'Sequence ASC, Code ASC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.AgreementStatistic,
                    ExtraFilter: `ProgramID = '${QuoteSql(version.ProgramID)}'`,
                    Fields: STAT_FIELDS,
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            user,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading trust data failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }

        const sections = (results[0].Results ?? []) as TrustSectionRow[];
        const standards = (results[1].Results ?? []) as TrustStandardRow[];
        const stats = (results[2].Results ?? []) as TrustStatRow[];

        const allByLineage = new Map<string, TrustStatRow>();
        const monthRowsByLineage = new Map<string, TrustStatRow[]>();
        for (const stat of stats) {
            const lKey = stat.LineageKey.toLowerCase();
            const period = stat.Period.trim();
            if (period === 'ALL') {
                allByLineage.set(lKey, stat);
            } else {
                const list = monthRowsByLineage.get(lKey) ?? [];
                list.push({ ...stat, Period: period });
                monthRowsByLineage.set(lKey, list);
            }
        }

        const standardsBySection = new Map<string, TrustStandardRow[]>();
        for (const std of standards) {
            const sKey = std.SectionID.toLowerCase();
            const list = standardsBySection.get(sKey) ?? [];
            list.push(std);
            standardsBySection.set(sKey, list);
        }

        const orderedStandards: TrustStandardRow[] = [];
        for (const section of sections) {
            for (const std of standardsBySection.get(section.ID.toLowerCase()) ?? []) {
                orderedStandards.push(std);
            }
        }

        const ledger = orderedStandards.map((std) =>
            TrustSupport.BuildTrustRow(std, version, allByLineage.get(std.LineageKey.toLowerCase()) ?? null),
        );

        const versionLineages = [...new Set(orderedStandards.map((s) => s.LineageKey.toLowerCase()))];
        return {
            Kpis: TrustSupport.computeKpis(orderedStandards, versionLineages, allByLineage),
            Thresholds: TrustSupport.ThresholdsOf(version),
            PromotionEnabled: asBool(version.PromotionEnabled),
            Ledger: ledger,
            MonthlyTrend: TrustSupport.computeMonthlyTrend(versionLineages, monthRowsByLineage),
            BySection: TrustSupport.computeBySection(sections, standardsBySection, allByLineage),
            Evaluation: null,
            EvaluationStart: { CanStart: false, Reason: null },
        };
    }

    private static computeKpis(
        standards: readonly TrustStandardRow[],
        versionLineages: readonly string[],
        allByLineage: ReadonlyMap<string, TrustStatRow>,
    ): TrustKpis {
        let observationsReviewed = 0;
        let agreeTotal = 0;
        let reactionTotal = 0;

        for (const lKey of versionLineages) {
            const stat = allByLineage.get(lKey);
            if (stat == null) continue;
            observationsReviewed += Number(stat.ObservationCount);
            const agree = Number(stat.AgreeCount);
            const disagree = Number(stat.DisagreeCount);
            agreeTotal += agree;
            reactionTotal += agree + disagree;
        }

        return {
            ObservationsReviewed: observationsReviewed,
            Agreement: reactionTotal > 0 ? roundRate(agreeTotal / reactionTotal) : null,
            Automated: standards.filter((s) => s.EvaluationMode === 'AI Automated').length,
            HumanAlways: standards.filter((s) => asBool(s.IsInterpretive)).length,
        };
    }

    private static computeMonthlyTrend(
        versionLineages: readonly string[],
        monthRowsByLineage: ReadonlyMap<string, TrustStatRow[]>,
    ): TrustMonthlyPoint[] {
        const totalsByMonth = new Map<string, { Agree: number; Total: number }>();
        for (const lKey of versionLineages) {
            for (const row of monthRowsByLineage.get(lKey) ?? []) {
                const agree = Number(row.AgreeCount);
                const total = agree + Number(row.DisagreeCount);
                const bucket = totalsByMonth.get(row.Period) ?? { Agree: 0, Total: 0 };
                bucket.Agree += agree;
                bucket.Total += total;
                totalsByMonth.set(row.Period, bucket);
            }
        }
        return [...totalsByMonth.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([month, counts]) => ({
                Month: month,
                AgreeRate: counts.Total > 0 ? roundRate(counts.Agree / counts.Total) : null,
            }));
    }

    private static computeBySection(
        sections: readonly TrustSectionRow[],
        standardsBySection: ReadonlyMap<string, TrustStandardRow[]>,
        allByLineage: ReadonlyMap<string, TrustStatRow>,
    ): TrustSectionPoint[] {
        const points: Array<TrustSectionPoint & { Sequence: number }> = [];
        for (const section of sections) {
            const stds = standardsBySection.get(section.ID.toLowerCase()) ?? [];
            const seenLineages = new Set<string>();
            let agree = 0;
            let total = 0;
            let observations = 0;

            for (const std of stds) {
                const lKey = std.LineageKey.toLowerCase();
                if (seenLineages.has(lKey)) continue;
                seenLineages.add(lKey);
                const stat = allByLineage.get(lKey);
                if (stat == null) continue;
                agree += Number(stat.AgreeCount);
                total += Number(stat.AgreeCount) + Number(stat.DisagreeCount);
                observations += Number(stat.ObservationCount);
            }

            points.push({
                SectionNumber: section.Number,
                Name: section.Name,
                AgreeRate: total > 0 ? roundRate(agree / total) : null,
                Observations: observations,
                Sequence: section.Sequence,
            });
        }

        // Order by lowest AgreeRate first (where reviewers disagree most), with unmeasured sections last.
        return points
            .sort((a, b) => {
                if (a.AgreeRate == null && b.AgreeRate == null) return a.Sequence - b.Sequence;
                if (a.AgreeRate == null) return 1;
                if (b.AgreeRate == null) return -1;
                if (a.AgreeRate !== b.AgreeRate) return a.AgreeRate - b.AgreeRate;
                return a.Sequence - b.Sequence;
            })
            .map(({ SectionNumber, Name, AgreeRate, Observations }) => ({
                SectionNumber,
                Name,
                AgreeRate,
                Observations,
            }));
    }
}
