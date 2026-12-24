import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.StartEvaluation`. */
export interface StartEvaluationInput {
    ProgramVersionID: string;
}

/** Output of `Credentialing.StartEvaluation`. */
export interface StartEvaluationOutput {
    EvaluationRunID: string;
}

/**
 * Starts a replay evaluation of a program version (FR-15.6): pins its configuration, plans one
 * `Replay` review run per historical application of the program that carries human commentary, and
 * leaves the rest to the background queue and the sweep. Staff of the owning organization only;
 * refused when the program has no such application, or while another evaluation of it is running.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.StartEvaluation)
export class StartEvaluationOperation extends BaseRemotableOperation<StartEvaluationInput, StartEvaluationOutput> {
    public readonly OperationKey: string = CredentialingOperation.StartEvaluation;
}
