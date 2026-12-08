import { ReactionRules, type Reaction } from './ReactionRules.js';

/** Aggregated agreement statistics row for one standard lineage and period (`ALL` or `YYYY-MM`). */
export interface AgreementRow {
    LineageKey: string;
    Period: string;
    AgreeCount: number;
    DisagreeCount: number;
    ObservationCount: number;
    ReviewerCount: number;
    AgreeRate: number;
}

/** Input reaction row supplied to {@link AgreementMath.Summarize}. */
export interface AgreementInputRow {
    LineageKey: string;
    ReviewerUserID: string;
    Reaction: Reaction;
    Month: string;
    ObservationID: string;
}

interface Bucket {
    LineageKey: string;
    Period: string;
    AgreeCount: number;
    DisagreeCount: number;
    Observations: Set<string>;
    Reviewers: Set<string>;
}

/**
 * Pure domain math computing per-lineage all-time and monthly agreement statistics from current reactions.
 */
export class AgreementMath {
    /**
     * Summarizes current reaction rows into one `ALL` row and one per-month row for each lineage.
     */
    public static Summarize(rows: readonly AgreementInputRow[]): AgreementRow[] {
        const buckets = new Map<string, Bucket>();

        for (const row of rows) {
            AgreementMath.accumulate(buckets, row.LineageKey, 'ALL', row);
            AgreementMath.accumulate(buckets, row.LineageKey, row.Month, row);
        }

        const sortedBuckets = [...buckets.values()].sort((a, b) => {
            const lineageCmp = a.LineageKey.localeCompare(b.LineageKey);
            if (lineageCmp !== 0) {
                return lineageCmp;
            }
            if (a.Period === 'ALL') {
                return -1;
            }
            if (b.Period === 'ALL') {
                return 1;
            }
            return a.Period.localeCompare(b.Period);
        });

        return sortedBuckets.map((bucket) => {
            const total = bucket.AgreeCount + bucket.DisagreeCount;
            return {
                LineageKey: bucket.LineageKey,
                Period: bucket.Period,
                AgreeCount: bucket.AgreeCount,
                DisagreeCount: bucket.DisagreeCount,
                ObservationCount: bucket.Observations.size,
                ReviewerCount: bucket.Reviewers.size,
                AgreeRate: bucket.AgreeCount / total,
            };
        });
    }

    private static accumulate(
        buckets: Map<string, Bucket>,
        lineageKey: string,
        period: string,
        row: AgreementInputRow
    ): void {
        const key = `${lineageKey.toLowerCase()}|${period}`;
        let bucket = buckets.get(key);
        if (bucket == null) {
            bucket = {
                LineageKey: lineageKey,
                Period: period,
                AgreeCount: 0,
                DisagreeCount: 0,
                Observations: new Set<string>(),
                Reviewers: new Set<string>(),
            };
            buckets.set(key, bucket);
        }
        if (ReactionRules.CountsAsAgreement(row.Reaction)) {
            bucket.AgreeCount += 1;
        } else {
            bucket.DisagreeCount += 1;
        }
        bucket.Observations.add(row.ObservationID.toLowerCase());
        bucket.Reviewers.add(row.ReviewerUserID.toLowerCase());
    }
}
