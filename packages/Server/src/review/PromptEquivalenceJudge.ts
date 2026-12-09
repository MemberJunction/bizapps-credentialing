import { LogError, type UserInfo } from '@memberjunction/core';
import type { EquivalenceJudge, EquivalenceResult } from '@mj-biz-apps/credentialing-core-entities-server';
import { FailedRunResult, MJStoredPromptRunner, type StoredPromptRunner } from '../reading/PromptRunner.js';

/** The stored prompt that judges whether two statements assert the same fact (`metadata/prompts/.credentialing-review-prompts.json`). */
export const EQUIVALENCE_JUDGE_PROMPT = 'Credentialing: Equivalence Judge';

/** Why a reply that does not match `{ same, confidence }` fails. */
export const EQUIVALENCE_ANSWER_SHAPE_REASON = 'The equivalence assistant did not answer in the required form.';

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
            // try next candidate
        }
    }
    return null;
}

/**
 * Parses `{ same: boolean, confidence: number }` returned by `Credentialing: Equivalence Judge`.
 */
export function ParseEquivalenceAnswer(raw: string, promptRunID: string | null): EquivalenceResult {
    const obj = jsonObjectIn(raw);
    if (obj == null) {
        return { Kind: 'Failed', Reason: EQUIVALENCE_ANSWER_SHAPE_REASON };
    }
    const { same, confidence } = obj;
    if (typeof same !== 'boolean' || typeof confidence !== 'number' || !Number.isFinite(confidence)) {
        return { Kind: 'Failed', Reason: EQUIVALENCE_ANSWER_SHAPE_REASON };
    }
    return {
        Same: same,
        Confidence: Math.min(1, Math.max(0, confidence)),
        PromptRunID: promptRunID,
    };
}

/**
 * {@link EquivalenceJudge} over the stored prompt `Credentialing: Equivalence Judge` (plan Task 10,
 * FR-8 Response Verifier). Returns only `{ Same, Confidence, PromptRunID }` or `CouldNotRun`/`Failed` —
 * never model wording.
 */
export class PromptEquivalenceJudge implements EquivalenceJudge {
    public constructor(private readonly runner: StoredPromptRunner = new MJStoredPromptRunner()) {}

    public async SameFact(
        a: string,
        b: string,
        standard: { Statement: string },
        contextUser: UserInfo,
    ): Promise<EquivalenceResult> {
        const run = await this.runner.Run(
            EQUIVALENCE_JUDGE_PROMPT,
            {
                Data: {
                    StatementA: a,
                    StatementB: b,
                    StandardStatement: standard.Statement,
                },
                Messages: null,
            },
            contextUser,
        );
        if (run.Kind !== 'Ran') {
            LogError(`Credentialing: equivalence judge could not run: ${run.ErrorMessage}`);
            return FailedRunResult(run);
        }
        const parsed = ParseEquivalenceAnswer(run.Text, run.PromptRunID);
        if ('Kind' in parsed) {
            LogError(
                `Credentialing: equivalence judge reply (prompt run ${run.PromptRunID ?? 'none'}) did not parse: ${parsed.Reason}`,
            );
        }
        return parsed;
    }
}
