import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetBindingsOperation,
    type GetBindingsInput,
    type GetBindingsOutput,
} from '@mj-biz-apps/credentialing-core';
import { BindingSupport } from './BindingSupport.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Loads every standard of a program version with its ranked data bindings, runnability status, and
 * latest dry-run result (FR-7.5).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetBindings)
export class GetBindingsServerOperation extends GetBindingsOperation {
    protected override async Authorize(_input: GetBindingsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetBindingsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetBindingsOutput> {
        await BindingSupport.LoadAuthorizedVersion(input.ProgramVersionID, provider, user);
        const standards = await BindingSupport.LoadBindingsForVersion(input.ProgramVersionID, provider, user);
        return { Standards: standards };
    }
}
