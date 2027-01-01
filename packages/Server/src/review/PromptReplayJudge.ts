import { LogError, type UserInfo } from '@memberjunction/core';
import { REPLAY_COUNTED_VERDICTS, type ReplayVerdict } from '@mj-biz-apps/credentialing-core';
import type { ReplayJudge, ReplayJudgeAnswer } from '@mj-biz-apps/credentialing-core-entities-server';
import { FailedRunResult, MJStoredPromptRunner, type StoredPromptRunner } from '../reading/PromptRunner.js';

/** The stored prompt that compares an assistant finding with a past reviewer's comment (`metadata/prompts/.credentialing-review-prompts.json`). */
export const REPLAY_JUDGE_PROMPT = 'Credentialing: Replay Judge';

/** Why a reply that is not `{ verdict }` with a verdict from the set fails. */
export const REPLAY_ANSWER_SHAPE_REASON = 'The replay judge did not answer with one of the allowed verdicts.';

/** Every verdict the judge may give (the `Verdict` CHECK of `EvaluationMatch`). */
const VERDICTS: readonly ReplayVerdict[] = [...REPLAY_COUNTED_VERDICTS, 'No Match'];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value != null && !Array.isArray(value);
}

function jsonObjectIn(raw: string): Record<string, unknown> | null {
    const candidates = [raw.trim()];
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
    if (fenced != null) candidates.push(fenced[1].trim());
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));
    for (const candidate of candidates) {
        try {
            const parsed: unknown = JSON.parse(candidate);
            if (isRecord(parsed)) return parsed;
        } catch {
            // try the next candidate
        }
    }
    return null;
}

/** Parses `{ verdict }` returned by `Credentialing: Replay Judge`; a verdict outside the set fails. */
export function ParseReplayVerdict(raw: string, promptRunID: string | null): ReplayJudgeAnswer {
    const obj = jsonObjectIn(raw);
    const verdict = obj == null ? null : VERDICTS.find((v) => v === obj.verdict);
    if (verdict == null) {
        return { Kind: 'Failed', Reason: REPLAY_ANSWER_SHAPE_REASON };
    }
    return { Verdict: verdict, PromptRunID: promptRunID };
}

/**
 * {@link ReplayJudge} over the stored prompt `Credentialing: Replay Judge` (review plan Task 17,
 * FR-15.6). Its model list is prompt metadata and names other models than the Standards Reviewer's,
 * so a model never grades its own findings. Returns only a verdict from the set, or
 * `CouldNotRun`/`Failed` — never model wording.
 */
export class PromptReplayJudge implements ReplayJudge {
    public constructor(private readonly runner: StoredPromptRunner = new MJStoredPromptRunner()) {}

    public async Compare(agent: string, human: string, standard: { Statement: string }, contextUser: UserInfo): Promise<ReplayJudgeAnswer> {
        const run = await this.runner.Run(
            REPLAY_JUDGE_PROMPT,
            { Data: { AgentFinding: agent, ReviewerComment: human, StandardStatement: standard.Statement }, Messages: null },
            contextUser,
        );
        if (run.Kind !== 'Ran') {
            LogError(`Credentialing: the replay judge could not run: ${run.ErrorMessage}`);
            return FailedRunResult(run);
        }
        const parsed = ParseReplayVerdict(run.Text, run.PromptRunID);
        if ('Kind' in parsed) {
            LogError(`Credentialing: the replay judge reply (prompt run ${run.PromptRunID ?? 'none'}) did not parse: ${parsed.Reason}`);
        }
        return parsed;
    }
}
