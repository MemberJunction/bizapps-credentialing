import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingOperation,
    SubmitOralBoardScoreOperation,
    type SubmitOralBoardScoreInput,
    type SubmitOralBoardScoreOutput,
} from '@mj-biz-apps/credentialing-core';
import { OralBoardScoring } from '../assessments/OralBoardScoring.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Reviewer operation submitting an oral board examiner's rubric scores through the core
 * `'Submit Human Rubric'` action as the caller. Restricted to active `Oral Board` Chair or Member.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitOralBoardScore)
export class SubmitOralBoardScoreServerOperation extends SubmitOralBoardScoreOperation {
    protected override async Authorize(_input: SubmitOralBoardScoreInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
    }

    protected override async InternalExecute(
        input: SubmitOralBoardScoreInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SubmitOralBoardScoreOutput> {
        return OralBoardScoring.SubmitScore({
            ApplicationID: input.ApplicationID,
            StandardID: input.StandardID,
            Answers: input.Answers,
            Caller: user,
            Provider: provider,
        });
    }
}
