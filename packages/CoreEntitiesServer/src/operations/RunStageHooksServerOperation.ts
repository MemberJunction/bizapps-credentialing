import {
    BaseRemotableOperation,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    RunStageHooksOperation,
    type RunStageHooksInput,
    type RunStageHooksOutput,
} from '@mj-biz-apps/credentialing-core';
import { QuoteSql } from './WorkspaceSupport.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { HookRuns } from '../hooks/HookRuns.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Server body of `Credentialing.RunStageHooks`: starts or adopts stage hooks idempotently for
 * an application's latest stage change, restricted to staff of the owning accrediting organization.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RunStageHooks)
export class RunStageHooksServerOperation extends RunStageHooksOperation {
    protected override async Authorize(_input: RunStageHooksInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: RunStageHooksInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<RunStageHooksOutput> {
        if (!IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        // The caller's row filter admits an application they are a contact of, too. Re-running its hooks is
        // for staff of the subject's accrediting organization, so how the caller acts for this subject decides.
        const application = await SubjectAccess.OwnedApplication(input.ApplicationID, provider, user);
        const subject = await SubjectAccess.Subject(application.SubjectID, provider, user);
        if ((await SubjectAccess.ActorFor(user, subject, provider)) !== 'Staff') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Starting stage automations');
        const changeRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.ApplicationStageChange,
                ExtraFilter: `ApplicationID = '${QuoteSql(input.ApplicationID)}'`,
                Fields: ['ID'],
                OrderBy: 'ChangedAt DESC, __mj_CreatedAt DESC',
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!changeRes.Success) {
            throw new Error(`Could not load latest stage change: ${changeRes.ErrorMessage ?? 'unknown error'}`);
        }
        const latestChange = (changeRes.Results ?? [])[0];
        if (latestChange == null) {
            return { HookRunsStarted: 0 };
        }

        return HookRuns.RunForTrigger(
            provider,
            {
                TriggerEntity: 'Application Stage Changes',
                RecordID: latestChange.ID,
                Point: 'On Enter',
            },
            system,
        );
    }
}
