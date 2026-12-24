import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.ListBindableQueries`: one program whose staff caller is authorized to inspect bindable queries. */
export interface ListBindableQueriesInput {
    ProgramID: string;
}

/** One saved platform query in the `Credentialing Bindings` category with its declared output fields and parameters. */
export interface BindableQueryView {
    QueryID: string;
    Name: string;
    Description: string | null;
    Fields: string[];
    Parameters: string[];
}

/** Output of `Credentialing.ListBindableQueries`. */
export interface ListBindableQueriesOutput {
    Queries: BindableQueryView[];
}

/**
 * Lists saved platform queries in the `Credentialing Bindings` category for a program's staff.
 * Reads `MJ: Queries`, `MJ: Query Categories`, `MJ: Query Fields` and `MJ: Query Parameters` on the
 * server as the system user after verifying staff standing on `ProgramID`.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ListBindableQueries)
export class ListBindableQueriesOperation extends BaseRemotableOperation<ListBindableQueriesInput, ListBindableQueriesOutput> {
    public readonly OperationKey: string = CredentialingOperation.ListBindableQueries;
}
