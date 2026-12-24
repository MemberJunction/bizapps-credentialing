import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    ListBindableQueriesOperation,
    type ListBindableQueriesInput,
    type ListBindableQueriesOutput,
} from '@mj-biz-apps/credentialing-core';
import { BindableQueryStore } from '../bindings/BindableQueryStore.js';
import { SystemUser } from '../guards/SystemUser.js';
import { BindingSupport } from './BindingSupport.js';
import { OperationSupport } from './OperationSupport.js';

const PURPOSE = 'Listing bindable saved queries';

/**
 * Lists saved platform queries in the `Credentialing Bindings` category for staff of `ProgramID` (FR-7.5).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ListBindableQueries)
export class ListBindableQueriesServerOperation extends ListBindableQueriesOperation {
    protected override async Authorize(_input: ListBindableQueriesInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ListBindableQueriesInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ListBindableQueriesOutput> {
        await BindingSupport.LoadAuthorizedProgram(input.ProgramID, provider, user);
        const queries = await BindableQueryStore.ListBindable(provider, SystemUser.Get(PURPOSE));
        return {
            Queries: queries.map((q) => ({
                QueryID: q.QueryID,
                Name: q.Name,
                Description: q.Description,
                Fields: q.Fields,
                Parameters: q.Parameters,
            })),
        };
    }
}
