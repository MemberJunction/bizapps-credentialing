/**
 * Pure mapping from Caliber assessment evidence and MemberJunction rubric evaluation scores to
 * Credentialing's `VisitInterviewAnswer[]`. No database or engine here, so every rule is unit-tested.
 */
import type { VisitInterviewAnswer } from '@mj-biz-apps/credentialing-core';

/** One rubric scoring point with its resolved level, rank and rationale. */
export interface CriterionScore {
    Key: string;
    Name: string;
    Level: string | null;
    LevelRank: number | null;
    Rationale: string | null;
}

/** One `MJ: Rubric Criteria` row (Group or Criterion). */
export interface RubricCriterionRow {
    ID: string;
    RubricVersionID: string;
    ParentID: string | null;
    Key: string;
    Name: string;
    NodeType: string;
    ScaleID: string | null;
    Sequence: number;
}

/** One `MJ: Rubric Evaluation Scores` row. */
export interface RubricEvaluationScoreRow {
    EvaluationID: string;
    CriterionID: string;
    ScaleLevelID: string | null;
    RawValue: number | string | null;
    IsNotApplicable: boolean | number;
    Rationale: string | null;
}

/** One `MJ: Rubric Scale Levels` row. */
export interface RubricScaleLevelRow {
    ID: string;
    ScaleID: string;
    Label: string;
    NormalizedValue: number | string;
    Sequence?: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses `Caliber: Assessments.Evidence` (a JSON array of `{ criterionKey, quote, … }`) and joins
 * quotes onto `scores` by criterion key, preserving the rubric's criterion order. Throws on
 * unreadable JSON or non-array / malformed entries.
 */
export function MapVisitAnswers(
    evidence: string | null,
    scores: readonly CriterionScore[],
): VisitInterviewAnswer[] {
    const quotesByKey = new Map<string, string[]>();
    if (evidence != null && evidence.trim().length > 0) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(evidence);
        } catch {
            throw new Error('Caliber assessment evidence is not valid JSON.');
        }
        if (!Array.isArray(parsed)) {
            throw new Error('Caliber assessment evidence is not a JSON array.');
        }
        for (const entry of parsed) {
            if (!isPlainRecord(entry)) {
                throw new Error('Caliber assessment evidence contains a non-object entry.');
            }
            const key = entry.criterionKey;
            const quote = entry.quote;
            if (typeof key !== 'string' || typeof quote !== 'string') {
                throw new Error('Caliber assessment evidence entry is missing criterionKey or quote.');
            }
            const normalizedKey = key.trim().toLowerCase();
            if (normalizedKey.length > 0 && quote.trim().length > 0) {
                const list = quotesByKey.get(normalizedKey) ?? [];
                list.push(quote);
                quotesByKey.set(normalizedKey, list);
            }
        }
    }

    return scores.map((score): VisitInterviewAnswer => ({
        Point: score.Name,
        Level: score.Level,
        LevelRank: score.LevelRank,
        Note: score.Rationale,
        Quotes: [...(quotesByKey.get(score.Key.trim().toLowerCase()) ?? [])],
    }));
}

/**
 * Returns only `Criterion` nodes (never `Group` nodes) in depth-first traversal order by `Sequence`.
 */
export function OrderRubricCriteria(criteria: readonly RubricCriterionRow[]): RubricCriterionRow[] {
    const byId = new Map<string, RubricCriterionRow>();
    for (const row of criteria) {
        byId.set(row.ID.toLowerCase(), row);
    }

    const childrenByParent = new Map<string | null, RubricCriterionRow[]>();
    for (const row of criteria) {
        const parentKey = row.ParentID != null && byId.has(row.ParentID.toLowerCase())
            ? row.ParentID.toLowerCase()
            : null;
        const list = childrenByParent.get(parentKey) ?? [];
        list.push(row);
        childrenByParent.set(parentKey, list);
    }

    const compareSiblings = (a: RubricCriterionRow, b: RubricCriterionRow): number =>
        a.Sequence - b.Sequence || a.Key.localeCompare(b.Key) || a.ID.toLowerCase().localeCompare(b.ID.toLowerCase());
    for (const list of childrenByParent.values()) {
        list.sort(compareSiblings);
    }

    const ordered: RubricCriterionRow[] = [];
    const visited = new Set<string>();
    const walk = (parentKey: string | null): void => {
        const children = childrenByParent.get(parentKey);
        if (children == null) {
            return;
        }
        for (const node of children) {
            const nodeKey = node.ID.toLowerCase();
            if (visited.has(nodeKey)) {
                continue;
            }
            visited.add(nodeKey);
            if (node.NodeType === 'Criterion') {
                ordered.push(node);
            }
            walk(nodeKey);
        }
    };
    walk(null);
    return ordered;
}

/**
 * Maps ordered rubric criteria, evaluation scores and scale levels into {@link CriterionScore}[]:
 * - `Level` is the scale level's `Label`, and `LevelRank` its 0-based position in its scale by `NormalizedValue` ascending.
 * - On a numeric scale (`ScaleLevelID` null, `RawValue` set), `Level` is `String(RawValue)` and `LevelRank` is `null`.
 * - "Not applicable" or an unscored criterion gives `null` for both `Level` and `LevelRank`.
 * - Every criterion is listed, even without a score row; groups are omitted.
 */
export function BuildCriterionScores(
    criteria: readonly RubricCriterionRow[],
    scores: readonly RubricEvaluationScoreRow[],
    scaleLevels: readonly RubricScaleLevelRow[],
): CriterionScore[] {
    const levelsByScale = new Map<string, RubricScaleLevelRow[]>();
    for (const level of scaleLevels) {
        const scaleKey = level.ScaleID.toLowerCase();
        const list = levelsByScale.get(scaleKey) ?? [];
        list.push(level);
        levelsByScale.set(scaleKey, list);
    }

    const levelInfoById = new Map<string, { Label: string; Rank: number }>();
    for (const list of levelsByScale.values()) {
        list.sort((a, b) =>
            Number(a.NormalizedValue) - Number(b.NormalizedValue) ||
            (a.Sequence ?? 0) - (b.Sequence ?? 0) ||
            a.ID.toLowerCase().localeCompare(b.ID.toLowerCase()),
        );
        list.forEach((level, rank) => {
            levelInfoById.set(level.ID.toLowerCase(), { Label: level.Label, Rank: rank });
        });
    }

    const scoreByCriterion = new Map<string, RubricEvaluationScoreRow>();
    for (const score of scores) {
        scoreByCriterion.set(score.CriterionID.toLowerCase(), score);
    }

    return OrderRubricCriteria(criteria).map((criterion): CriterionScore => {
        const score = scoreByCriterion.get(criterion.ID.toLowerCase());
        if (score == null) {
            return {
                Key: criterion.Key,
                Name: criterion.Name,
                Level: null,
                LevelRank: null,
                Rationale: null,
            };
        }
        if (Boolean(score.IsNotApplicable)) {
            return {
                Key: criterion.Key,
                Name: criterion.Name,
                Level: null,
                LevelRank: null,
                Rationale: score.Rationale ?? null,
            };
        }
        if (score.ScaleLevelID != null) {
            const info = levelInfoById.get(score.ScaleLevelID.toLowerCase());
            if (info == null) {
                throw new Error(`Rubric scale level ${score.ScaleLevelID} was not found among the loaded scale levels.`);
            }
            return {
                Key: criterion.Key,
                Name: criterion.Name,
                Level: info.Label,
                LevelRank: info.Rank,
                Rationale: score.Rationale ?? null,
            };
        }
        if (score.RawValue != null) {
            return {
                Key: criterion.Key,
                Name: criterion.Name,
                Level: String(score.RawValue),
                LevelRank: null,
                Rationale: score.Rationale ?? null,
            };
        }
        return {
            Key: criterion.Key,
            Name: criterion.Name,
            Level: null,
            LevelRank: null,
            Rationale: score.Rationale ?? null,
        };
    });
}
