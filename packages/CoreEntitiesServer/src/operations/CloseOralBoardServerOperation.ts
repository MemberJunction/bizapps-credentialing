import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CloseOralBoardOperation,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    type CloseOralBoardInput,
    type CloseOralBoardOutput,
} from '@mj-biz-apps/credentialing-core';
import { OralBoardScoring } from '../assessments/OralBoardScoring.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Staff or active `Oral Board` Chair operation closing an oral board assessment on one standard,
 * computing mean consensus via `ProviderRubricEngine.ConsensusForSubject` and recording an
 * `Oral Board` `AssessmentResult`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CloseOralBoard)
export class CloseOralBoardServerOperation extends CloseOralBoardOperation {
    protected override async Authorize(_input: CloseOralBoardInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE) || OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
    }

    protected override async InternalExecute(
        input: CloseOralBoardInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CloseOralBoardOutput> {
        return OralBoardScoring.Consensus({
            ApplicationID: input.ApplicationID,
            StandardID: input.StandardID,
            ActingUser: user,
            Provider: provider,
            Method: 'Mean',
        });
    }
}
