/**
 * The one boundary the credcal bundle stubs: the LLM that scores a Caliber interview. Caliber's own seam
 * (`EvalModelBase`, selected by the Step's `DriverOverrides` `EvalModel` key) is where a host plugs a scorer in;
 * this one answers every criterion at the top of its scale and recommends `Advance`, with no model call. Everything
 * around it — session start, close, the core rubric evaluation, the assessment row, the review decision — is
 * Caliber's real code.
 */
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { EvalModelBase, type EvalCriterionRawScore, type EvalCriterionSpec, type EvalModelInput, type EvalModelOutcome } from '@mj-biz-apps/caliber-server';

export const STUB_EVAL_MODEL = 'CredentialingCaliberStubEval';

function topScore(spec: EvalCriterionSpec): number {
    if (spec.answer.kind === 'levels') {
        return Math.max(...spec.answer.options.map((o) => o.value));
    }
    return spec.answer.higherIsBetter ? spec.answer.max : spec.answer.min;
}

@RegisterClass(EvalModelBase, STUB_EVAL_MODEL)
export class CredentialingCaliberStubEval extends EvalModelBase {
    public override get RequiresApplicableCriteria(): boolean {
        return false;
    }

    public async ScoreEngagement(input: EvalModelInput, _contextUser: UserInfo, _provider?: IMetadataProvider): Promise<EvalModelOutcome> {
        const criteria: EvalCriterionRawScore[] = [...input.conversationCriteria, ...input.intakeCriteria].map((spec) => ({
            criterionKey: spec.key,
            score: topScore(spec),
            rationale: 'Stubbed score (credcal integration bundle).',
            evidence: [],
        }));
        return {
            criteria,
            narrative: 'Stubbed evaluation for the credcal integration bundle.',
            recommendation: 'Advance',
            disposition: 'Advance',
            integrity: {
                verdict: 'clean',
                confidence: 1,
                evidence: [],
                summary: 'No integrity concerns (stub).',
                recommendedAction: 'none',
                downgradeDisposition: null,
                downgradeLabel: null,
            },
        };
    }
}
