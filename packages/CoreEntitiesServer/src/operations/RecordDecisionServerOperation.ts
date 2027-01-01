import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    RecordDecisionOperation,
    type RecordDecisionInput,
    type SignDecisionOutput,
} from '@mj-biz-apps/credentialing-core';
import { SignAndIssue } from '../decisions/SignAndIssue.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Staff's `Record decision` on a version without executive approval: the signing transaction of
 * `SignDecision`, after `DecisionRules.CanLeaveDraft` answers `Record`, with the acting staff member as
 * the signer and the writer.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RecordDecision)
export class RecordDecisionServerOperation extends RecordDecisionOperation {
    protected override async Authorize(_input: RecordDecisionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: RecordDecisionInput, provider: IMetadataProvider, user: UserInfo): Promise<SignDecisionOutput> {
        return SignAndIssue.Run(input.DecisionID, { User: user, Mode: 'Record' }, provider, user);
    }
}
