import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    RequiredTextRule,
    ResolveObjectionOperation,
    type ResolveObjectionInput,
    type ResolveObjectionOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingCommitteeObjectionEntity } from '@mj-biz-apps/credentialing-entities';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Resolves an open committee objection with a staff-recorded outcome. Saved as the calling staff
 * user under the subject and application locks after a re-read.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResolveObjection)
export class ResolveObjectionServerOperation extends ResolveObjectionOperation {
    protected override async Authorize(_input: ResolveObjectionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ResolveObjectionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ResolveObjectionOutput> {
        if (input.ObjectionID == null || !IsValidUUID(input.ObjectionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Loading committee objection for staff resolution');
        const initial = await provider.GetEntityObject<mjBizAppsCredentialingCommitteeObjectionEntity>(
            CredentialingEntity.CommitteeObjection,
            system,
        );
        if (!(await initial.InnerLoad(CompositeKey.FromID(input.ObjectionID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialAccess = await ReviewAccess.Application(initial.ApplicationID, provider, user);
        ReviewAccess.Require(initialAccess, 'Staff');

        const output = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initialAccess.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initialAccess.Application.ID, provider, user);

            const access = await ReviewAccess.Application(initialAccess.Application.ID, provider, user);
            ReviewAccess.Require(access, 'Staff');

            const objection = await provider.GetEntityObject<mjBizAppsCredentialingCommitteeObjectionEntity>(
                CredentialingEntity.CommitteeObjection,
                user,
            );
            if (!(await objection.InnerLoad(CompositeKey.FromID(input.ObjectionID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (objection.Status === 'Resolved') {
                OperationSupport.Refuse('This objection has already been resolved.');
            }
            if (RequiredTextRule.IsBlank(input.Outcome)) {
                OperationSupport.Refuse('Record the outcome of the objection.');
            }

            objection.Status = 'Resolved';
            objection.Outcome = input.Outcome.trim();
            objection.ResolvedByUserID = user.ID;
            objection.ResolvedAt = CommitteeWindow.Now();
            await scope.Save(objection);

            return {};
        });

        await NotificationActionCompletion.StampIfNoneOpen(
            {
                EntityName: CredentialingEntity.CommitteeObjection,
                OpenFilter: `ApplicationID = '${EscapeSQLString(initialAccess.Application.ID)}' AND Status = 'Open'`,
            },
            {
                ResourceRecordID: initialAccess.Application.ID,
                NotificationTypeNames: ['Credentialing: Committee objection raised'],
                Provider: provider,
            },
        );

        return output;
    }
}
