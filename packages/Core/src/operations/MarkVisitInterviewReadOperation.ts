import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { VisitInterviewLabel } from '../rules/VisitInterviewRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for marking a finished staff interview as read for the answers currently displayed. */
export interface MarkVisitInterviewReadInput {
    SiteVisitInterviewID: string;
    AnswersReference: string;
}

/** Output payload returned after marking a staff interview as read. */
export interface MarkVisitInterviewReadOutput {
    Label: VisitInterviewLabel;
}

/**
 * Marks a `Finished` staff interview as `Read` for the signed-in staff member or attested
 * visiting-team reviewer, verifying that `AnswersReference` matches the newest finished interview.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.MarkVisitInterviewRead)
export class MarkVisitInterviewReadOperation extends BaseRemotableOperation<
    MarkVisitInterviewReadInput,
    MarkVisitInterviewReadOutput
> {
    public readonly OperationKey: string = CredentialingOperation.MarkVisitInterviewRead;
}
