import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    BindingRules,
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    SetBindingStatusOperation,
    StandardAuthoringRules,
    type BindingView,
    type SetBindingStatusInput,
} from '@mj-biz-apps/credentialing-core';
import { BindableQueryStore } from '../bindings/BindableQueryStore.js';
import { SystemUser } from '../guards/SystemUser.js';
import { VersionTree } from '../guards/VersionTree.js';
import { PrefillRunner } from '../prefill/PrefillRunner.js';
import { ResponseSourceEntityServer } from '../ResponseSourceEntityServer.js';
import { BindingSupport } from './BindingSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

const PURPOSE = 'Validating binding before status change';

/**
 * Transitions a binding's status (`Proposed -> Active`, `Active -> Paused/Retired`,
 * `Paused -> Active/Retired`, `Retired -> Proposed`). Activating enforces `BindingRules.IsRunnable`
 * and triggers background prefill for Draft applications on the version (FR-7.5, BR-1).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetBindingStatus)
export class SetBindingStatusServerOperation extends SetBindingStatusOperation {
    protected override async Authorize(_input: SetBindingStatusInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SetBindingStatusInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingView> {
        const preloaded = await BindingSupport.LoadAuthorizedBinding(input.ResponseSourceID, provider, user);
        if (preloaded.Version.Status === 'Retired') {
            RequireRule(StandardAuthoringRules.CanEditTree('Retired'));
        }
        RequireRule(BindingRules.CanChangeStatus(preloaded.Entity.Status, input.To, 'Human'));

        const queryDetails =
            input.To === 'Active' && preloaded.Entity.SourceType === 'Host Query' && preloaded.Entity.QueryID != null
                ? await BindableQueryStore.LoadByIDs([preloaded.Entity.QueryID], provider, SystemUser.Get(PURPOSE))
                : null;

        if (input.To === 'Active') {
            this.assertRunnable(preloaded.Entity, queryDetails);
        }

        const savedEntity = await OperationSupport.InTransaction(provider, async () => {
            await VersionTree.LockVersion(preloaded.Version.ID, user, provider);
            const { Entity: entity, Version: version } = await BindingSupport.LoadAuthorizedBinding(
                input.ResponseSourceID,
                provider,
                user,
            );
            if (version.Status === 'Retired') {
                RequireRule(StandardAuthoringRules.CanEditTree('Retired'));
            }
            RequireRule(BindingRules.CanChangeStatus(entity.Status, input.To, 'Human'));
            if (input.To === 'Active') {
                const freshQueries =
                    entity.SourceType === 'Host Query' && entity.QueryID != null
                        ? await BindableQueryStore.LoadByIDs([entity.QueryID], provider, SystemUser.Get(PURPOSE))
                        : null;
                this.assertRunnable(entity, freshQueries);
            }
            entity.Status = input.To;
            ResponseSourceEntityServer.MarkBindingWrite(entity);
            await OperationSupport.Save(entity);
            return entity;
        });

        if (input.To === 'Active' && preloaded.Version.Status === 'Active') {
            PrefillRunner.TriggerForVersion(preloaded.Version.ID);
        }

        return BindingSupport.ProjectSingleBinding(savedEntity, provider, user);
    }

    private assertRunnable(
        entity: Awaited<ReturnType<typeof BindingSupport.LoadAuthorizedBinding>>['Entity'],
        queryDetails: Awaited<ReturnType<typeof BindableQueryStore.LoadByIDs>> | null,
    ): void {
        const queryMeta =
            entity.SourceType === 'Host Query' && entity.QueryID != null
                ? (queryDetails?.get(entity.QueryID.toLowerCase()) ?? null)
                : null;
        if (entity.SourceType === 'Host Query' && queryMeta != null && !queryMeta.InBindableCategory) {
            OperationSupport.Refuse('This binding references a query that is not in the bindable category.');
        }
        RequireRule(
            BindingRules.IsRunnable(
                {
                    SourceType: entity.SourceType,
                    Mode: entity.Mode,
                    QueryID: entity.QueryID,
                    ResultField: entity.ResultField,
                    PartyParameter: entity.PartyParameter,
                    DocumentRequirementID: entity.DocumentRequirementID,
                },
                queryMeta != null && queryMeta.InBindableCategory
                    ? { Fields: queryMeta.Fields, Parameters: queryMeta.Parameters }
                    : null,
            ),
        );
    }
}
