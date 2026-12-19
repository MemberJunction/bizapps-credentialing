import { CompositeKey, LogError, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    TaskGraphWaitingSteps,
    type CompleteWaitingStepResult,
} from '@memberjunction/task-graph';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingStaffTaskEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';

type StaffTaskEntity = mjBizAppsCredentialingStaffTaskEntity;

const WORKFLOW_REFUSAL_PREFIX = 'The workflow did not accept this answer:';

/** Optional test seams for `StaffTasks.Signal`. */
export interface StaffTasksSeams {
    BeforeSignal?: (staffTaskID: string) => Promise<void> | void;
}

/** Result of signalling a completed or rejected `StaffTask` to its waiting TaskGraph step. */
export type SignalStaffTaskOutcome =
    | { Success: true }
    | { Success: false; ResultCode: 'REFUSED'; Reason: string };

/**
 * Returns true only when `result` came back with refusals where every refused step was already
 * completed in the exact `targetStatus` (`Complete` or `Failed`).
 */
export function IsSameStatusAlreadyCompletedRefusal(
    result: CompleteWaitingStepResult,
    targetStatus: 'Complete' | 'Failed',
): boolean {
    if (result.Success || result.Refused.length === 0) {
        return false;
    }
    const expectedReason = `The step is already ${targetStatus}.`;
    return result.Refused.every((entry) => entry.Reason === expectedReason);
}

/**
 * Server-side signalling helper invoked by `Credentialing: Signal Staff Task`.
 */
export class StaffTasks {
    public static readonly Seams: StaffTasksSeams = {};

    /**
     * Completes or fails the waiting TaskGraph Human step tied to `staffTaskID`. Only a repeat
     * signal for a step already finished in the matching status counts as idempotent success; any
     * other refusal records the reason on `StaffTask.Note` and fails so durable retry and error
     * logs surface it.
     */
    public static async Signal(
        staffTaskID: string,
        provider: IMetadataProvider,
        caller: UserInfo,
    ): Promise<SignalStaffTaskOutcome> {
        const system = SystemUser.Get('Signalling completed staff task');
        if (!UUIDsEqual(caller.ID, system.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(staffTaskID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const task = await provider.GetEntityObject<StaffTaskEntity>(CredentialingEntity.StaffTask, system);
        if (!(await task.InnerLoad(CompositeKey.FromID(staffTaskID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        if (StaffTasks.Seams.BeforeSignal) {
            await StaffTasks.Seams.BeforeSignal(task.ID);
        }

        if (task.Status !== 'Done' && task.Status !== 'Rejected') {
            OperationSupport.Refuse('Only a completed or rejected staff task can signal the workflow.');
        }

        const targetStatus: 'Complete' | 'Failed' = task.Status === 'Done' ? 'Complete' : 'Failed';
        const note = task.Note ?? null;
        const result = await TaskGraphWaitingSteps.CompleteWaitingStep(
            {
                TaskID: task.TaskGraphTaskID,
                Status: targetStatus,
                Payload: { Note: note },
                CompletedByUserID: task.CompletedByUserID,
                ErrorMessage: targetStatus === 'Failed' ? (note ?? 'Staff task was rejected.') : null,
            },
            provider,
            system,
        );

        if (result.Success || IsSameStatusAlreadyCompletedRefusal(result, targetStatus)) {
            return { Success: true };
        }

        const reason = result.Refused[0]?.Reason ?? result.ErrorMessage ?? 'The step could not be completed.';
        LogError(`[StaffTasks] Signalling TaskGraph step ${task.TaskGraphTaskID} for StaffTask ${task.ID} was refused: ${reason}`);

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(task.SubjectID, provider, system);
            await AuthoringLock.ForApplication(task.ApplicationID, provider, system);

            const fresh = await provider.GetEntityObject<StaffTaskEntity>(CredentialingEntity.StaffTask, system);
            if (!(await fresh.InnerLoad(CompositeKey.FromID(task.ID)))) {
                return;
            }
            fresh.Note = `${WORKFLOW_REFUSAL_PREFIX} ${reason}`;
            await scope.Save(fresh);
        });

        return { Success: false, ResultCode: 'REFUSED', Reason: reason };
    }
}
