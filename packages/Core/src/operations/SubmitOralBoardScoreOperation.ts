import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** One rubric criterion score submitted by an oral board examiner. */
export interface OralBoardScoreAnswer {
    CriterionID: string;
    ScaleLevelID: string | null;
    RawValue: number | null;
    Rationale: string | null;
}

/** Input payload for submitting an examiner's oral board rubric evaluation. */
export interface SubmitOralBoardScoreInput {
    ApplicationID: string;
    StandardID: string;
    Answers: OralBoardScoreAnswer[];
}

/** Output payload for `Credentialing.SubmitOralBoardScore`. */
export interface SubmitOralBoardScoreOutput {
    EvaluationID: string;
    Status: string;
    NormalizedScore: number | null;
}

/**
 * Submits one examiner's rubric evaluation for an oral board assessment standard, writing an
 * `MJ: Rubric Evaluations` row through `'Submit Human Rubric'` as the system user, with the caller as the
 * evaluator: reviewers hold no Create or Update on the rubric entities, so this operation is the only way a
 * score is written. Restricted to active `Oral Board` team members holding the `Chair` or `Member` role.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitOralBoardScore)
export class SubmitOralBoardScoreOperation extends BaseRemotableOperation<
    SubmitOralBoardScoreInput,
    SubmitOralBoardScoreOutput
> {
    public readonly OperationKey: string = CredentialingOperation.SubmitOralBoardScore;
}
