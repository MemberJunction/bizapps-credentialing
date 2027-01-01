import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import type { MJTaskEntity, MJTaskTypeEntity } from '@memberjunction/core-entities';

const TASKS_ENTITY = 'MJ: Tasks';
const TASK_TYPES_ENTITY = 'MJ: Task Types';

/** The scratch task's own type. Never an existing one: a task of MJ's workflow type is refused outside the task-graph service. */
const SCRATCH_TASK_TYPE_NAME = 'Credentialing check scratch';

/** The scratch task type: the one an earlier call left, or one made here (in the caller's transaction). */
async function taskTypeID(provider: IMetadataProvider, user: UserInfo): Promise<string> {
    const found = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
        {
            EntityName: TASK_TYPES_ENTITY,
            ExtraFilter: `Name = '${SCRATCH_TASK_TYPE_NAME}'`,
            OrderBy: '__mj_CreatedAt ASC, ID ASC',
            Fields: ['ID'],
            ResultType: 'simple',
            MaxRows: 1,
            BypassCache: true,
        },
        user,
    );
    if (!found.Success) {
        throw new Error(`Reading ${TASK_TYPES_ENTITY} failed: ${found.ErrorMessage ?? 'unknown error'}`);
    }
    const existing = found.Results[0];
    if (existing != null) {
        return existing.ID;
    }
    const type = await provider.GetEntityObject<MJTaskTypeEntity>(TASK_TYPES_ENTITY, user);
    type.NewRecord();
    type.Name = SCRATCH_TASK_TYPE_NAME;
    if (!(await type.Save())) {
        throw new Error(`Creating a scratch task type failed: ${type.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    }
    return type.ID;
}

/**
 * Makes an `MJ: Tasks` row and returns its ID, for a check that writes a Credentialing row pointing at a task
 * (`StaffTask.TaskGraphTaskID`, `HookRun.ParentTaskID`): both are foreign keys, so a made-up ID is refused. Call it
 * inside the check's transaction, on the same provider, so the task rolls back with the rest.
 */
export async function ScratchTaskID(provider: IMetadataProvider, user: UserInfo, name: string): Promise<string> {
    const task = await provider.GetEntityObject<MJTaskEntity>(TASKS_ENTITY, user);
    task.NewRecord();
    task.Name = name;
    task.TypeID = await taskTypeID(provider, user);
    if (!(await task.Save())) {
        throw new Error(`Creating a scratch task failed: ${task.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    }
    return task.ID;
}
