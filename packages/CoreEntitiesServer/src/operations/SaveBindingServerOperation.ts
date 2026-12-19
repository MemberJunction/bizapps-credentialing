import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    RequiredTextRule,
    SaveBindingOperation,
    StandardAuthoringRules,
    type BindingView,
    type SaveBindingInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingResponseSourceEntity } from '@mj-biz-apps/credentialing-entities';
import { BindableQueryStore } from '../bindings/BindableQueryStore.js';
import { SystemUser } from '../guards/SystemUser.js';
import { VersionTree } from '../guards/VersionTree.js';
import { ResponseSourceEntityServer } from '../ResponseSourceEntityServer.js';
import { BindingSupport } from './BindingSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

const PURPOSE = 'Saving a data binding';

/**
 * Creates or remaps a `Host Query` or `Prior Response` binding on a Draft or Active version.
 * Always lands on `Proposed` so a human activates it explicitly (BR-1, FR-7.5).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveBinding)
export class SaveBindingServerOperation extends SaveBindingOperation {
    protected override async Authorize(_input: SaveBindingInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveBindingInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingView> {
        if (input.SourceType !== 'Host Query' && input.SourceType !== 'Prior Response') {
            OperationSupport.Refuse('Choose a Host Query or Prior Response source type.');
        }
        if (input.Mode !== 'Prefill Only' && input.Mode !== 'Verify Only' && input.Mode !== 'Both') {
            OperationSupport.Refuse('Choose a valid source mode.');
        }
        if (input.SourceType === 'Prior Response' && input.Mode !== 'Prefill Only') {
            OperationSupport.Refuse('Prior responses can be used only for prefill, never for verification.');
        }

        const { Standard: standard, Version: version } = await BindingSupport.LoadAuthorizedStandard(
            input.StandardID,
            provider,
            user,
        );
        if (version.Status === 'Retired') {
            RequireRule(StandardAuthoringRules.CanEditTree('Retired'));
        }

        if (input.SourceType === 'Host Query') {
            await this.validateHostQuerySelection(input, provider);
        }

        const savedEntity = await OperationSupport.InTransaction(provider, async () => {
            await VersionTree.LockVersion(version.ID, user, provider);
            let entity: mjBizAppsCredentialingResponseSourceEntity;
            if (input.ResponseSourceID != null) {
                if (!IsValidUUID(input.ResponseSourceID)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                const loaded = await BindingSupport.LoadAuthorizedBinding(input.ResponseSourceID, provider, user);
                if (!UUIDsEqual(loaded.Entity.StandardID, standard.ID)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                entity = loaded.Entity;
                if (entity.SourceType !== input.SourceType) {
                    OperationSupport.Refuse('A binding cannot change its source type.');
                }
            } else {
                const { NextRank, NextSequence } = await this.nextRankAndSequence(standard.ID, provider, user);
                entity = await OperationSupport.NewRecord<mjBizAppsCredentialingResponseSourceEntity>(
                    provider,
                    CredentialingEntity.ResponseSource,
                    user,
                );
                entity.StandardID = standard.ID;
                entity.ProgramVersionID = version.ID;
                entity.SourceType = input.SourceType;
                entity.Rank = NextRank;
                entity.Sequence = NextSequence;
            }

            entity.Mode = input.Mode;
            entity.Status = 'Proposed';
            entity.DocumentRequirementID = null;
            entity.LastDryRunAt = null;
            entity.LastDryRunOutcome = null;
            entity.LastDryRunNote = null;
            if (input.SourceType === 'Host Query') {
                entity.QueryID = input.QueryID!;
                entity.ResultField = input.ResultField!.trim();
                entity.PartyParameter = input.PartyParameter!.trim();
            } else {
                entity.QueryID = null;
                entity.ResultField = null;
                entity.PartyParameter = null;
            }

            ResponseSourceEntityServer.MarkBindingWrite(entity);
            await OperationSupport.Save(entity);
            return entity;
        });

        return BindingSupport.ProjectSingleBinding(savedEntity, provider, user);
    }

    private async validateHostQuerySelection(input: SaveBindingInput, provider: IMetadataProvider): Promise<void> {
        if (input.QueryID == null || !IsValidUUID(input.QueryID)) {
            OperationSupport.Refuse('Choose a bindable query for this binding.');
        }
        const byID = await BindableQueryStore.LoadByIDs([input.QueryID], provider, SystemUser.Get(PURPOSE));
        const meta = byID.get(input.QueryID.toLowerCase());
        if (meta == null || !meta.InBindableCategory) {
            OperationSupport.Refuse('Choose a bindable query for this binding.');
        }
        if (RequiredTextRule.IsBlank(input.ResultField)) {
            OperationSupport.Refuse('Choose the field this binding reads from the query.');
        }
        if (RequiredTextRule.IsBlank(input.PartyParameter)) {
            OperationSupport.Refuse('Choose the party parameter for the query.');
        }
    }

    private async nextRankAndSequence(
        standardID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ NextRank: number; NextSequence: number }> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ Rank: number; Sequence: number }>(
            {
                EntityName: CredentialingEntity.ResponseSource,
                ExtraFilter: `StandardID = '${EscapeSQLString(standardID)}'`,
                Fields: ['Rank', 'Sequence'],
                ResultType: 'simple',
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading sibling bindings failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        let maxRank = 0;
        let maxSeq = -1;
        for (const row of res.Results ?? []) {
            if (row.Rank > maxRank) maxRank = row.Rank;
            if (row.Sequence > maxSeq) maxSeq = row.Sequence;
        }
        return { NextRank: maxRank + 1, NextSequence: maxSeq + 1 };
    }
}
