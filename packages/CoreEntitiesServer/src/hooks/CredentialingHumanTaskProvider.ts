import { CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    BaseHumanTaskProvider,
    type HumanTaskRaiseContext,
    type HumanTaskRaiseResult,
    type HumanTaskWithdrawContext,
} from '@memberjunction/ai-core-plus';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingStaffTaskEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { QuoteSql } from '../operations/WorkspaceSupport.js';

const MISSING_APPLICATION_REASON = 'A Credentialing step needs the application it is about.';
const WORKFLOW_STEPS_ONLY_REASON = 'The Credentialing provider takes only workflow steps that name it, not agent requests.';

/** Minimal `StaffTask` record shape used by {@link CredentialingHumanTaskStore}. */
export interface StaffTaskRecord {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    TaskGraphTaskID: string;
    Name: string;
    Instructions: string | null;
    DueAt: Date | null;
    Status: mjBizAppsCredentialingStaffTaskEntity['Status'];
    CompletedAt: Date | null;
}

/** Persistence adapter for {@link CredentialingHumanTaskProvider} so unit tests can run without SQL Server. */
export interface CredentialingHumanTaskStore {
    FindApplication(applicationID: string, provider: IMetadataProvider): Promise<{ ID: string; SubjectID: string } | null>;
    FindByTaskGraphTaskID(taskGraphTaskID: string, provider: IMetadataProvider): Promise<StaffTaskRecord | null>;
    CreateStaffTask(
        input: {
            ApplicationID: string;
            SubjectID: string;
            TaskGraphTaskID: string;
            Name: string;
            Instructions: string | null;
            DueAt: Date | null;
        },
        provider: IMetadataProvider,
    ): Promise<StaffTaskRecord>;
    MarkWithdrawn(taskGraphTaskID: string, provider: IMetadataProvider): Promise<void>;
}

/** Default SQL Server / entity store for Credentialing human tasks, running as `SystemUser`. */
export class DatabaseCredentialingHumanTaskStore implements CredentialingHumanTaskStore {
    public async FindApplication(
        applicationID: string,
        provider: IMetadataProvider,
    ): Promise<{ ID: string; SubjectID: string } | null> {
        const system = SystemUser.Get('Validating Credentialing human-task application');
        const app = await provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
            CredentialingEntity.Application,
            system,
        );
        if (!(await app.InnerLoad(CompositeKey.FromID(applicationID)))) {
            return null;
        }
        return { ID: app.ID, SubjectID: app.SubjectID };
    }

    public async FindByTaskGraphTaskID(
        taskGraphTaskID: string,
        provider: IMetadataProvider,
    ): Promise<StaffTaskRecord | null> {
        const system = SystemUser.Get('Looking up existing Credentialing staff task');
        const res = await RunView.FromMetadataProvider(provider).RunView<StaffTaskRecord>(
            {
                EntityName: CredentialingEntity.StaffTask,
                ExtraFilter: `TaskGraphTaskID = '${QuoteSql(taskGraphTaskID)}'`,
                Fields: [
                    'ID',
                    'ApplicationID',
                    'SubjectID',
                    'TaskGraphTaskID',
                    'Name',
                    'Instructions',
                    'DueAt',
                    'Status',
                    'CompletedAt',
                ],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not look up staff task: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    public async CreateStaffTask(
        input: {
            ApplicationID: string;
            SubjectID: string;
            TaskGraphTaskID: string;
            Name: string;
            Instructions: string | null;
            DueAt: Date | null;
        },
        provider: IMetadataProvider,
    ): Promise<StaffTaskRecord> {
        const system = SystemUser.Get('Creating Credentialing staff task');
        try {
            return await OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForSubject(input.SubjectID, provider, system);
                await AuthoringLock.ForApplication(input.ApplicationID, provider, system);

                const existing = await this.FindByTaskGraphTaskID(input.TaskGraphTaskID, provider);
                if (existing != null) {
                    return existing;
                }

                const task = await OperationSupport.NewRecord<mjBizAppsCredentialingStaffTaskEntity>(
                    provider,
                    CredentialingEntity.StaffTask,
                    system,
                );
                task.ApplicationID = input.ApplicationID;
                task.SubjectID = input.SubjectID;
                task.TaskGraphTaskID = input.TaskGraphTaskID;
                task.Name = input.Name.trim().slice(0, 255) || 'Staff task';
                task.Instructions = input.Instructions;
                task.DueAt = input.DueAt;
                task.Status = 'Open';
                task.CompletedByUserID = null;
                task.CompletedAt = null;
                task.Note = null;
                await scope.Save(task);

                return {
                    ID: task.ID,
                    ApplicationID: task.ApplicationID,
                    SubjectID: task.SubjectID,
                    TaskGraphTaskID: task.TaskGraphTaskID,
                    Name: task.Name,
                    Instructions: task.Instructions,
                    DueAt: task.DueAt,
                    Status: task.Status,
                    CompletedAt: task.CompletedAt,
                };
            });
        } catch (err: unknown) {
            const raced = await this.FindByTaskGraphTaskID(input.TaskGraphTaskID, provider);
            if (raced != null) {
                return raced;
            }
            throw err;
        }
    }

    public async MarkWithdrawn(taskGraphTaskID: string, provider: IMetadataProvider): Promise<void> {
        const system = SystemUser.Get('Withdrawing expired or cancelled Credentialing staff task');
        const initial = await this.FindByTaskGraphTaskID(taskGraphTaskID, provider);
        if (initial == null || initial.Status !== 'Open') {
            return;
        }

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            await AuthoringLock.ForApplication(initial.ApplicationID, provider, system);

            const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingStaffTaskEntity>(
                {
                    EntityName: CredentialingEntity.StaffTask,
                    ExtraFilter: `ID = '${QuoteSql(initial.ID)}'`,
                    MaxRows: 1,
                    ResultType: 'entity_object',
                    BypassCache: true,
                },
                system,
            );
            const entity = res.Success ? (res.Results ?? [])[0] : undefined;
            if (entity == null || entity.Status !== 'Open') {
                return;
            }
            entity.Status = 'Withdrawn';
            entity.CompletedAt = new Date();
            await scope.Save(entity);
        });
    }
}

/**
 * Human-task provider registered under `'Credentialing'` for MJ TaskGraph Human steps.
 * Writes `StaffTask` rows on `RaiseTask` and marks open tasks `Withdrawn` on `WithdrawTask`.
 */
@RegisterClass(BaseHumanTaskProvider, 'Credentialing')
export class CredentialingHumanTaskProvider extends BaseHumanTaskProvider {
    private readonly store: CredentialingHumanTaskStore;

    public constructor(store: CredentialingHumanTaskStore = new DatabaseCredentialingHumanTaskStore()) {
        super();
        this.store = store;
    }

    /** Creates an open `StaffTask` for the named application, or returns the existing row on duplicate raise. */
    public async RaiseTask(context: HumanTaskRaiseContext): Promise<HumanTaskRaiseResult> {
        // Registered without CanBeDefault, so MJ routes only Human steps that name 'Credentialing' here;
        // an agent request reaching it is a misconfiguration, refused rather than half-handled.
        if (context.Subject.Kind !== 'WorkflowStep') {
            return { Outcome: 'permanent-failure', Message: WORKFLOW_STEPS_ONLY_REASON };
        }
        const taskID = context.Subject.TaskID;
        const rawApplicationID = context.ProviderConfiguration?.ApplicationID;
        const applicationID = typeof rawApplicationID === 'string' ? rawApplicationID.trim() : '';
        if (!IsValidUUID(applicationID)) {
            return { Outcome: 'permanent-failure', Message: MISSING_APPLICATION_REASON };
        }

        const existing = await this.store.FindByTaskGraphTaskID(taskID, context.Provider);
        if (existing != null) {
            return { Outcome: 'raised', ExternalReference: existing.ID };
        }

        const app = await this.store.FindApplication(applicationID, context.Provider);
        if (app == null) {
            return { Outcome: 'permanent-failure', Message: MISSING_APPLICATION_REASON };
        }

        const created = await this.store.CreateStaffTask(
            {
                ApplicationID: app.ID,
                SubjectID: app.SubjectID,
                TaskGraphTaskID: taskID,
                Name: context.Name,
                Instructions: context.Instructions ?? null,
                DueAt: context.DueAt ?? null,
            },
            context.Provider,
        );
        return { Outcome: 'raised', ExternalReference: created.ID };
    }

    /** Marks the corresponding open `StaffTask` as `Withdrawn` when a Human step expires, is cancelled or is completed elsewhere. */
    public override async WithdrawTask(context: HumanTaskWithdrawContext): Promise<void> {
        if (context.Subject.Kind !== 'WorkflowStep') {
            return;
        }
        await this.store.MarkWithdrawn(context.Subject.TaskID, context.Provider);
    }
}
