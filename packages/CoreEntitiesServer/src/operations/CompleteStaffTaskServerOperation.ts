import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CompleteStaffTaskOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    type CompleteStaffTaskInput,
    type CompleteStaffTaskOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingStaffTaskEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { HookTriggers } from '../hooks/HookTriggers.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';

type StaffTaskEntity = mjBizAppsCredentialingStaffTaskEntity;

/**
 * Staff completion or rejection of an open `StaffTask`. Writes the task row (`Status`,
 * `CompletedByUserID`, `CompletedAt`, `Note`) and enqueues `Credentialing: Signal Staff Task`
 * durably inside the same transaction so a crash after commit still signals TaskGraph.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CompleteStaffTask)
export class CompleteStaffTaskServerOperation extends CompleteStaffTaskOperation {
    protected override async Authorize(_input: CompleteStaffTaskInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CompleteStaffTaskInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CompleteStaffTaskOutput> {
        if (!IsValidUUID(input.StaffTaskID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialTask = await provider.GetEntityObject<StaffTaskEntity>(
            CredentialingEntity.StaffTask,
            user,
        );
        if (!(await initialTask.InnerLoad(CompositeKey.FromID(input.StaffTaskID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(initialTask.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        if (input.Outcome !== 'Done' && input.Outcome !== 'Rejected') {
            OperationSupport.Refuse("Outcome must be 'Done' or 'Rejected'.");
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const task = await provider.GetEntityObject<StaffTaskEntity>(
                CredentialingEntity.StaffTask,
                user,
            );
            if (!(await task.InnerLoad(CompositeKey.FromID(initialTask.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (task.Status !== 'Open') {
                OperationSupport.Refuse('This task is already finished.');
            }

            const now = new Date();
            task.Status = input.Outcome;
            task.CompletedByUserID = user.ID;
            task.CompletedAt = now;
            task.Note = TrimmedOrNull(input.Note);
            await scope.Save(task);

            await HookTriggers.EnqueueSignalStaffTask(scope, task.ID);

            return {
                StaffTaskID: task.ID,
                Status: input.Outcome,
                CompletedAt: now.toISOString(),
            };
        });
    }
}
