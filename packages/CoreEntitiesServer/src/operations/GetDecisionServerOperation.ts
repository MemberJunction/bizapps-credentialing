import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetDecisionOperation,
    type GetDecisionInput,
    type GetDecisionOutput,
} from '@mj-biz-apps/credentialing-core';
import { LoadGetDecisionOutput } from '../decisions/DecisionSupport.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Loads the decision, recommendations, candidate open findings/discrepancies, program outcome
 * words, and `CanLeaveDraft` readiness for one application (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDecision)
export class GetDecisionServerOperation extends GetDecisionOperation {
    protected override async Authorize(_input: GetDecisionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetDecisionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetDecisionOutput> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(access, 'Staff');
        return LoadGetDecisionOutput(access, provider, user);
    }
}
