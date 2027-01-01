import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetEvaluationOperation,
    NOT_FOUND_REASON,
    type EvaluationPanel,
    type GetEvaluationInput,
} from '@mj-biz-apps/credentialing-core';
import { EvaluationPanels } from '../trust/EvaluationPanels.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Server body of `Credentialing.GetEvaluation` (review plan Task 17): the evaluation panel, read as the
 * calling staff member. An evaluation of another organization's version reads exactly as a
 * nonexistent ID does.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetEvaluation)
export class GetEvaluationServerOperation extends GetEvaluationOperation {
    protected override async Authorize(_input: GetEvaluationInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: GetEvaluationInput, provider: IMetadataProvider, user: UserInfo): Promise<EvaluationPanel> {
        if (!IsValidUUID(input.EvaluationRunID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const panel = await EvaluationPanels.Load(input.EvaluationRunID, provider, user);
        if (panel == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return panel;
    }
}
