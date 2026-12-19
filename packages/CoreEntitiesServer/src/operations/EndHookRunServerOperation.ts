import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    EndHookRunOperation,
    type EndHookRunInput,
    type EndHookRunOutput,
} from '@mj-biz-apps/credentialing-core';
import { HookRuns } from '../hooks/HookRuns.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Server body of `Credentialing.EndHookRun`: terminates a stuck `Running` hook run as `Failed`
 * with the operator's reason, writes `Needs Review` (`Hold`) for a Gate hook, and cancels its
 * task graph, restricted to staff of the owning accrediting organization.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.EndHookRun)
export class EndHookRunServerOperation extends EndHookRunOperation {
    protected override async Authorize(_input: EndHookRunInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: EndHookRunInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<EndHookRunOutput> {
        return HookRuns.EndStuck(input.HookRunID, input.Reason, user, provider);
    }
}
