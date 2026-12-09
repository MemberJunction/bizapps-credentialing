import type { mjBizAppsCredentialingEvaluationMatchEntity } from '@mj-biz-apps/credentialing-entities';

/** The replay judge's verdict on one pair (the `Verdict` CHECK of `EvaluationMatch`). */
export type ReplayVerdict = mjBizAppsCredentialingEvaluationMatchEntity['Verdict'];

/** The verdicts that count a human observation as raised by the assistant too. */
export const REPLAY_COUNTED_VERDICTS: readonly ReplayVerdict[] = ['Same Issue', 'Related Issue'];

/** One observation of the replay corpus, as pairing reads it. */
export interface ReplayObservation {
    ID: string;
    ApplicationID: string;
    LineageKey: string;
}

/** One unit of judging: a pair to ask the judge about, or a human observation with no agent counterpart at all. */
export type ReplayWorkItem =
    | { Kind: 'Judge'; LineageKey: string; AgentObservationID: string; HumanObservationID: string }
    | { Kind: 'Unmatched'; LineageKey: string; HumanObservationID: string };

/** One written `EvaluationMatch`, as the floors read it. */
export interface ReplayMatch {
    LineageKey: string;
    AgentObservationID: string | null;
    HumanObservationID: string | null;
    Verdict: ReplayVerdict;
}

/** The replay floor of one lineage: the share of its human observations the assistant also raised. */
export interface ReplayLineageFloor {
    LineageKey: string;
    HumanObservations: number;
    Matched: number;
    Floor: number;
}

function lower(id: string): string {
    return id.trim().toLowerCase();
}

function roundRate(rate: number): number {
    return Math.round(rate * 10_000) / 10_000;
}

/**
 * The pure arithmetic of a replay evaluation (FR-15.6). Pairing is within one application and one
 * lineage: each agent observation of the evaluation lane is paired with each imported human observation
 * on the same lineage of the same application; a human observation whose application and lineage have
 * no agent observation is recorded unmatched without a judge call. A lineage with no human observation
 * in the corpus has no floor at all: it was never measured, which is not zero.
 */
export class ReplayMath {
    /** The work of judging, in a stable order (application, lineage, human, agent). */
    public static PlanWork(agents: readonly ReplayObservation[], humans: readonly ReplayObservation[]): ReplayWorkItem[] {
        const agentsByScope = new Map<string, ReplayObservation[]>();
        for (const agent of agents) {
            const key = `${lower(agent.ApplicationID)}|${lower(agent.LineageKey)}`;
            const list = agentsByScope.get(key) ?? [];
            list.push(agent);
            agentsByScope.set(key, list);
        }
        const orderedHumans = [...humans].sort((a, b) => ReplayMath.compare(a, b));
        const items: ReplayWorkItem[] = [];
        for (const human of orderedHumans) {
            const counterparts = [...(agentsByScope.get(`${lower(human.ApplicationID)}|${lower(human.LineageKey)}`) ?? [])].sort((a, b) => ReplayMath.compare(a, b));
            if (counterparts.length === 0) {
                items.push({ Kind: 'Unmatched', LineageKey: human.LineageKey, HumanObservationID: human.ID });
                continue;
            }
            for (const agent of counterparts) {
                items.push({ Kind: 'Judge', LineageKey: human.LineageKey, AgentObservationID: agent.ID, HumanObservationID: human.ID });
            }
        }
        return items;
    }

    /** The identity of a match row within its evaluation: its agent and its human observation. */
    public static PairKey(agentObservationID: string | null, humanObservationID: string | null): string {
        return `${agentObservationID == null ? '' : lower(agentObservationID)}|${humanObservationID == null ? '' : lower(humanObservationID)}`;
    }

    /** The key of a work item, as {@link PairKey} gives it for the row the item writes. */
    public static WorkKey(item: ReplayWorkItem): string {
        return ReplayMath.PairKey(item.Kind === 'Judge' ? item.AgentObservationID : null, item.HumanObservationID);
    }

    /** One floor per lineage that has at least one human observation among `matches`. */
    public static Floors(matches: readonly ReplayMatch[]): ReplayLineageFloor[] {
        const humansByLineage = new Map<string, { LineageKey: string; Humans: Map<string, boolean> }>();
        for (const match of matches) {
            if (match.HumanObservationID == null) {
                continue;
            }
            const key = lower(match.LineageKey);
            const bucket = humansByLineage.get(key) ?? { LineageKey: match.LineageKey, Humans: new Map<string, boolean>() };
            const human = lower(match.HumanObservationID);
            const counted = REPLAY_COUNTED_VERDICTS.includes(match.Verdict);
            bucket.Humans.set(human, (bucket.Humans.get(human) ?? false) || counted);
            humansByLineage.set(key, bucket);
        }
        return [...humansByLineage.values()]
            .map((bucket) => {
                const matched = [...bucket.Humans.values()].filter((v) => v).length;
                return { LineageKey: bucket.LineageKey, HumanObservations: bucket.Humans.size, Matched: matched, Floor: roundRate(matched / bucket.Humans.size) };
            })
            .sort((a, b) => (lower(a.LineageKey) < lower(b.LineageKey) ? -1 : lower(a.LineageKey) > lower(b.LineageKey) ? 1 : 0));
    }

    /** The share of all human observations of the corpus the assistant also raised; null when there were none. */
    public static Overall(floors: readonly ReplayLineageFloor[]): number | null {
        const humans = floors.reduce((sum, f) => sum + f.HumanObservations, 0);
        if (humans === 0) {
            return null;
        }
        return roundRate(floors.reduce((sum, f) => sum + f.Matched, 0) / humans);
    }

    private static compare(a: ReplayObservation, b: ReplayObservation): number {
        const keyA = `${lower(a.ApplicationID)}|${lower(a.LineageKey)}|${lower(a.ID)}`;
        const keyB = `${lower(b.ApplicationID)}|${lower(b.LineageKey)}|${lower(b.ID)}`;
        return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    }
}
