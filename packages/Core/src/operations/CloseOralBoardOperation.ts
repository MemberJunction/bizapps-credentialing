import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for closing an oral board assessment on one standard of an application. */
export interface CloseOralBoardInput {
    ApplicationID: string;
    StandardID: string;
}

/** Output payload for `Credentialing.CloseOralBoard`. */
export interface CloseOralBoardOutput {
    AssessmentResultID: string;
    Score: number;
    Passed: boolean;
    SampleSize: number;
    RecordedAt: string;
}

/**
 * Computes mean rubric consensus across submitted oral board evaluations and records the resulting
 * `AssessmentResult` (`Source = 'Oral Board'`). Callable by Staff or the active `Oral Board` Chair,
 * requiring at least two submitted examiner evaluations.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CloseOralBoard)
export class CloseOralBoardOperation extends BaseRemotableOperation<CloseOralBoardInput, CloseOralBoardOutput> {
    public readonly OperationKey: string = CredentialingOperation.CloseOralBoard;
}
