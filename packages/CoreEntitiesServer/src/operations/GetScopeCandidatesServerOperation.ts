import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetScopeCandidatesOperation,
    type GetScopeCandidatesInput,
    type GetScopeCandidatesOutput,
} from '@mj-biz-apps/credentialing-core';
import { LoadScopeCandidates } from '../decisions/ScopeSupport.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Lists active child organizations (`ParentID`) of the application subject's Common organization
 * (empty for Person subjects), read as the system user for staff on the decision panel.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetScopeCandidates)
export class GetScopeCandidatesServerOperation extends GetScopeCandidatesOperation {
    protected override async Authorize(_input: GetScopeCandidatesInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetScopeCandidatesInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetScopeCandidatesOutput> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(access, 'Staff');
        const sites = await LoadScopeCandidates(access.Subject, provider);
        return { Sites: sites };
    }
}
