import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ReorderBindingsOperation,
    StandardAuthoringRules,
    type ReorderBindingsInput,
    type ReorderBindingsOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingResponseSourceEntity } from '@mj-biz-apps/credentialing-entities';
import { VersionTree } from '../guards/VersionTree.js';
import { ResponseSourceEntityServer } from '../ResponseSourceEntityServer.js';
import { BindingSupport } from './BindingSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Reorders every binding of one standard on a Draft or Active version into ranks `1..N` (FR-7.5).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReorderBindings)
export class ReorderBindingsServerOperation extends ReorderBindingsOperation {
    protected override async Authorize(_input: ReorderBindingsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ReorderBindingsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ReorderBindingsOutput> {
        const { Standard: standard, Version: version } = await BindingSupport.LoadAuthorizedStandard(
            input.StandardID,
            provider,
            user,
        );
        if (version.Status === 'Retired') {
            RequireRule(StandardAuthoringRules.CanEditTree('Retired'));
        }

        const requested = input.ResponseSourceIDs ?? [];
        for (const id of requested) {
            if (!IsValidUUID(id)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
        }

        await OperationSupport.InTransaction(provider, async () => {
            await VersionTree.LockVersion(version.ID, user, provider);
            const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingResponseSourceEntity>(
                {
                    EntityName: CredentialingEntity.ResponseSource,
                    ExtraFilter: `StandardID = '${EscapeSQLString(standard.ID)}'`,
                    OrderBy: 'Rank ASC, Sequence ASC',
                    ResultType: 'entity_object',
                },
                user,
            );
            if (!res.Success) {
                throw new Error(`Reading standard bindings failed: ${res.ErrorMessage ?? 'unknown error'}`);
            }
            const stored = res.Results ?? [];
            const storedByID = new Map(stored.map((row) => [row.ID.toLowerCase(), row]));

            const seen = new Set<string>();
            for (const id of requested) {
                const key = id.toLowerCase();
                if (!storedByID.has(key)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                if (seen.has(key)) {
                    OperationSupport.Refuse('Each binding of this standard may appear only once when reordering.');
                }
                seen.add(key);
            }
            if (seen.size !== stored.length) {
                OperationSupport.Refuse('Include every binding of this standard when reordering.');
            }

            for (let i = 0; i < requested.length; i++) {
                const row = storedByID.get(requested[i].toLowerCase())!;
                const nextRank = i + 1;
                const nextSeq = i;
                if (row.Rank !== nextRank || row.Sequence !== nextSeq) {
                    row.Rank = nextRank;
                    row.Sequence = nextSeq;
                    ResponseSourceEntityServer.MarkBindingWrite(row);
                    await OperationSupport.Save(row);
                }
            }
        });

        const bindings = await BindingSupport.LoadBindingsForStandard(standard.ID, version.ID, provider, user);
        return { Bindings: bindings };
    }
}
