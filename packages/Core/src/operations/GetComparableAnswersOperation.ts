import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input identifying the application and standard for comparable confirmed answers. */
export interface GetComparableAnswersInput {
    ApplicationID: string;
    StandardID: string;
}

/** One anonymized confirmed answer from another subject of the same organization. */
export interface ComparableAnswer {
    Text: string;
    ConfirmedOn: string;
}

/** Output returned by `Credentialing.GetComparableAnswers`. */
export interface GetComparableAnswersOutput {
    Answers: ComparableAnswer[];
    Note: string;
}

/**
 * Returns up to three most recent anonymized confirmed answers to the same standard lineage from
 * other subjects on live applications of the same organization.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetComparableAnswers)
export class GetComparableAnswersOperation extends BaseRemotableOperation<GetComparableAnswersInput, GetComparableAnswersOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetComparableAnswers;
}
