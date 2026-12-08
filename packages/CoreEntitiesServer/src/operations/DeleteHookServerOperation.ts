import {
    BaseRemotableOperation,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DeleteHookOperation,
    NOT_FOUND_REASON,
    type DeleteHookInput,
    type DeleteHookOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingProgramVersionHookEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { ParentVersionLoader } from '../guards/ParentVersionLoader.js';
import { OperationSupport } from './OperationSupport.js';

type HookEntity = mjBizAppsCredentialingProgramVersionHookEntity;

const DRAFT_ONLY_REASON = 'Only a draft version can be changed.';

interface RawVersionStatus {
    ID: string;
    Status: string;
}

/**
 * Server body of `Credentialing.DeleteHook`: removes a hook binding from a Draft program version.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DeleteHook)
export class DeleteHookServerOperation extends DeleteHookOperation {
    protected override async Authorize(_input: DeleteHookInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: DeleteHookInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<DeleteHookOutput> {
        if (!IsValidUUID(input.HookID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationSupport.InTransaction(provider, async () => {
            const hook = await provider.GetEntityObject<HookEntity>(CredentialingEntity.ProgramVersionHook, user);
            const loaded = await hook.Load(input.HookID);
            if (!loaded) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const summary = await ParentVersionLoader.LoadVersion(hook.ProgramVersionID, user, provider);
            if (summary == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            await AuthoringLock.ForProgram(summary.ProgramID, provider, user);
            await AuthoringLock.ForVersion(summary.ID, provider, user);

            const status = await this.loadVersionStatus(summary.ID, provider, user);
            if (status == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (status !== 'Draft') {
                OperationSupport.Refuse(DRAFT_ONLY_REASON);
            }

            const deleted = await hook.Delete();
            if (!deleted) {
                OperationSupport.Refuse(hook.LatestResult?.CompleteMessage || 'Unable to delete hook.');
            }
            return { HookID: input.HookID };
        });
    }

    private async loadVersionStatus(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<string | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<RawVersionStatus>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                Fields: ['ID', 'Status'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(res.ErrorMessage || 'Failed to verify program version status.');
        }
        return res.Results[0]?.Status ?? null;
    }
}
