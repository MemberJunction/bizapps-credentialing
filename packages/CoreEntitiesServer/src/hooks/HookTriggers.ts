import { DatabaseProviderBase, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { MJEnvironmentEntityExtended } from '@memberjunction/core-entities';
import {
    GetTaskGraphSubmitter,
    type TaskGraphSpec,
    type TaskGraphSubmitOutcome,
    type TaskGraphSubmitRequest,
    TaskNode,
} from '@memberjunction/ai-core-plus';
import { SystemUser } from '../guards/SystemUser.js';
import { NO_WORKFLOW_DISPATCHER_REASON } from './HookGraphs.js';

/** Minimal scope required to enqueue a durable step inside an operation or entity transaction. */
export interface DurableEnqueueScope {
    readonly Provider: IMetadataProvider;
}

/** Optional metadata overrides when building a one-node durable task graph. */
export interface DurableEnqueueOptions {
    WorkflowName?: string;
    Reasoning?: string;
    NodeName?: string;
    Description?: string;
    Purpose?: string;
    /** How many times the dispatcher retries the step after a failure, with its backoff. Default 2. */
    RetryCount?: number;
}

/** Entities that fire Credentialing lifecycle hook triggers inside operations. */
export type HookTriggerEntity = 'Application Stage Changes' | 'Decisions' | 'Credentials' | 'Cycles';

/** Lifecycle trigger point matching the `Credentialing: Start Hooks` action. */
export type HookTriggerPoint = 'On Enter' | 'On Signed' | 'On Issued' | 'On Cycle Opened';

/** Payload enqueued for durable execution of matching hooks. */
export interface HookTriggerPayload {
    TriggerEntity: HookTriggerEntity;
    RecordID: string;
    Point: HookTriggerPoint;
}

/** Optional seams for unit and crash-recovery tests of trigger enqueueing. */
export interface HookTriggerSeams {
    Submit?: (request: TaskGraphSubmitRequest) => Promise<TaskGraphSubmitOutcome>;
    SystemUser?: () => UserInfo;
}

function summarizeParams(params: Record<string, unknown>): string {
    const entries = Object.entries(params)
        .filter(([, value]) => value != null && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'))
        .map(([key, value]) => `${key}=${String(value)}`);
    return entries.join(' ');
}

/**
 * Limits a duplicate to one enqueued after `enqueuedAt`. Without it, steps that start in the same dispatcher pass
 * each saw the others as queued and all skipped, so none ran; ordered by enqueue time, the newest always runs.
 */
function newerThan(enqueuedAt: string | null | undefined): string {
    if (enqueuedAt == null || Number.isNaN(Date.parse(enqueuedAt))) return '';
    return ` AND JSON_VALUE(InputPayload, '$.EnqueuedAt') > '${new Date(enqueuedAt).toISOString()}'`;
}

/**
 * The running half of {@link DurableSteps.IsSuperseded}: a step that is In Progress and was claimed no earlier
 * than the caller's own step (the one of the same workflow name stamped `enqueuedAt`). Empty without
 * `enqueuedAt`, and false when the caller's step has no start time (the comparison with NULL is unknown).
 */
function startedSinceMine(view: string, escapedName: string, enqueuedAt: string | null | undefined): string {
    if (enqueuedAt == null || Number.isNaN(Date.parse(enqueuedAt))) return '';
    const mine =
        `SELECT MIN(Mine.StartedAt) FROM ${view} Mine WHERE Mine.ParentID IN ` +
        `(SELECT ID FROM ${view} WHERE ParentID IS NULL AND Name = N'${escapedName}') ` +
        `AND JSON_VALUE(Mine.InputPayload, '$.EnqueuedAt') = '${new Date(enqueuedAt).toISOString()}'`;
    return ` OR (Status = 'In Progress' AND StartedAt >= (${mine}))`;
}

function clipped(value: string, maxLength: number): string {
    return value.length <= maxLength ? value : value.slice(0, maxLength);
}

/**
 * Enqueues one-node durable task graphs inside an operation or entity transaction so submitted
 * graphs commit or roll back atomically with the triggering row, without requiring caller grants on
 * `MJ: Tasks`.
 */
export class DurableSteps {
    public static readonly Seams: HookTriggerSeams = {};

    /**
     * Idempotent, desired-state steps that coalesce: a step of one of these skips when an identical step was
     * enqueued AFTER it is queued, or started no earlier than it (see {@link IsSuperseded}). Enqueue stamps each one's input with
     * `EnqueuedAt` (left out of its workflow name, so identical steps keep one name) to order them.
     */
    public static readonly CoalescedActions: ReadonlySet<string> = new Set([
        'Credentialing: Reconcile Team Spaces',
        'Credentialing: Reconcile Organization Team Spaces',
    ]);

    /**
     * Submits a durable one-node task graph executing `actionName` with `params` on `scope.Provider`
     * as `SystemUser`.
     */
    public static async Enqueue(
        scope: DurableEnqueueScope,
        actionName: string,
        params: Record<string, unknown>,
        options: DurableEnqueueOptions = {},
    ): Promise<string | null> {
        const paramSummary = summarizeParams(params);
        const workflowName = options.WorkflowName != null ? clipped(options.WorkflowName, 255) : DurableSteps.WorkflowName(actionName, params);
        const reasoning =
            options.Reasoning ??
            (paramSummary.length > 0 ? `Execute ${actionName} (${paramSummary})` : `Execute ${actionName}`);
        const description = options.Description ?? `${reasoning}.`;

        const spec: TaskGraphSpec = {
            workflowName,
            reasoning,
            tasks: [
                TaskNode.Action(
                    {
                        tempId: 'step',
                        name: options.NodeName ?? actionName,
                        description,
                        dependsOn: [],
                        inputPayload: DurableSteps.CoalescedActions.has(actionName) ? { ...params, EnqueuedAt: new Date().toISOString() } : params,
                        policy: { retryCount: options.RetryCount ?? 2 },
                    },
                    { actionName },
                ),
            ],
            continuation: 'none',
            durable: true,
        };

        return DurableSteps.enqueueGraph(scope, spec, options.Purpose ?? `Enqueueing ${actionName}`);
    }

    /** The workflow name `Enqueue` gives a durable step of `actionName` with `params` (when no name is passed). */
    public static WorkflowName(actionName: string, params: Record<string, unknown>): string {
        const paramSummary = summarizeParams(params);
        return clipped(
            paramSummary.length > 0 ? `Credentialing durable ${actionName} ${paramSummary}` : `Credentialing durable ${actionName}`,
            255,
        );
    }

    /**
     * Whether a newer identical durable step makes this one redundant: a step of `actionName` with the same
     * `params`, enqueued after this one (`enqueuedAt`), whose graph is In Progress and which is either
     * - queued and not started (`Pending`, unclaimed), or
     * - running, and was claimed no earlier than this step was.
     *
     * For an idempotent, desired-state step (team-space reconciliation reads current state when it runs)
     * either makes this one redundant, and skipping is safe. A graph becomes visible only when the
     * transaction that enqueued it commits, so this step was claimed after the change that asked for it
     * committed; a newer step that starts later, or started no earlier than this one was claimed, reads that
     * change. The newest request therefore always runs in full.
     *
     * The running case is what keeps a burst from filling the dispatcher: the dispatcher claims every ready
     * step that fits in one pass, so steps enqueued together all start together and none of them is still
     * queued when it checks. Without it, twenty membership saves on one organization started twenty
     * organization-wide reconciles that held every one of MJAPI's twenty task slots for fourteen minutes.
     *
     * Without `enqueuedAt` (a direct call, not a durable step) only a queued duplicate counts. The caller's
     * own step is already claimed, so it never counts itself.
     */
    public static async IsSuperseded(
        actionName: string,
        params: Record<string, unknown>,
        provider: IMetadataProvider,
        contextUser: UserInfo,
        enqueuedAt?: string | null,
    ): Promise<boolean> {
        const tasks = provider.Entities.find((e) => e.Name === 'MJ: Tasks');
        if (tasks == null) {
            return false;
        }
        const name = DurableSteps.WorkflowName(actionName, params).replace(/'/g, "''");
        const view = `[${tasks.SchemaName}].[${tasks.BaseView}]`;
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
            {
                EntityName: 'MJ: Tasks',
                ExtraFilter:
                    `ParentID IS NULL AND Name = N'${name}' AND Status = 'In Progress' AND ID IN ` +
                    `(SELECT ParentID FROM ${view} WHERE ParentID IS NOT NULL${newerThan(enqueuedAt)} AND ` +
                    `((Status = 'Pending' AND ClaimedBy IS NULL)${startedSinceMine(view, name, enqueuedAt)}))`,
                Fields: ['ID'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            contextUser,
        );
        if (!res.Success) {
            throw new Error(`Could not check for a newer ${actionName}: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results?.length ?? 0) > 0;
    }

    private static async enqueueGraph(
        scope: DurableEnqueueScope,
        spec: TaskGraphSpec,
        purpose: string,
    ): Promise<string | null> {
        const customSubmit = DurableSteps.Seams.Submit;
        if (customSubmit == null && !(scope.Provider instanceof DatabaseProviderBase)) {
            // Isolated unit tests with non-database fake scopes do not run against SQL Server.
            return null;
        }
        const submitter = GetTaskGraphSubmitter();
        if (customSubmit == null && submitter == null) {
            throw new Error(NO_WORKFLOW_DISPATCHER_REASON);
        }

        const system = DurableSteps.Seams.SystemUser ? DurableSteps.Seams.SystemUser() : SystemUser.Get(purpose);
        const request: TaskGraphSubmitRequest = {
            Spec: spec,
            EnvironmentID: MJEnvironmentEntityExtended.DefaultEnvironmentID,
            ContextUser: system,
            Provider: scope.Provider,
        };
        const outcome = customSubmit != null ? await customSubmit(request) : await submitter!.Submit(request);
        if (!outcome.Success || !outcome.ParentTaskID) {
            throw new Error(outcome.ErrorMessage || `Could not enqueue durable workflow "${spec.workflowName}".`);
        }
        return outcome.ParentTaskID;
    }
}

/**
 * Convenience wrappers over {@link DurableSteps.Enqueue} for Credentialing lifecycle hook actions.
 */
export class HookTriggers {
    public static readonly Seams: HookTriggerSeams = DurableSteps.Seams;

    /** Enqueues `Credentialing: Start Hooks` inside the caller's open write transaction. */
    public static async Enqueue(scope: DurableEnqueueScope, trigger: HookTriggerPayload): Promise<string | null> {
        return DurableSteps.Enqueue(
            scope,
            'Credentialing: Start Hooks',
            {
                TriggerEntity: trigger.TriggerEntity,
                RecordID: trigger.RecordID,
                Point: trigger.Point,
            },
            {
                WorkflowName: `Credentialing hook trigger ${trigger.TriggerEntity} ${trigger.RecordID} ${trigger.Point}`,
                Reasoning: `Start hooks for ${trigger.TriggerEntity} (${trigger.RecordID}) at ${trigger.Point}`,
                Description: `Start Credentialing hooks for ${trigger.TriggerEntity} (${trigger.RecordID}) at ${trigger.Point}.`,
                Purpose: 'Enqueueing stage hook trigger',
            },
        );
    }

    /** Enqueues `Credentialing: Clean Up After Withdrawal` inside the caller's open write transaction. */
    public static async EnqueueWithdrawalCleanup(scope: DurableEnqueueScope, applicationID: string): Promise<string | null> {
        return DurableSteps.Enqueue(
            scope,
            'Credentialing: Clean Up After Withdrawal',
            { ApplicationID: applicationID },
            {
                WorkflowName: `Credentialing withdrawal cleanup ${applicationID}`,
                Reasoning: `Cancel active hook runs for withdrawn/closed application ${applicationID}`,
                Description: `Supersede running hooks and cancel graphs for application ${applicationID}.`,
                Purpose: 'Enqueueing withdrawal hook cleanup',
            },
        );
    }

    /** Enqueues `Credentialing: Signal Staff Task` inside the caller's open write transaction. */
    public static async EnqueueSignalStaffTask(scope: DurableEnqueueScope, staffTaskID: string): Promise<string | null> {
        return DurableSteps.Enqueue(
            scope,
            'Credentialing: Signal Staff Task',
            { StaffTaskID: staffTaskID },
            {
                WorkflowName: `Credentialing signal staff task ${staffTaskID}`,
                Reasoning: `Signal TaskGraph waiting Human step for StaffTask ${staffTaskID}`,
                Description: `Signal completion or failure for staff task ${staffTaskID}.`,
                Purpose: 'Signalling completed staff task',
            },
        );
    }
}
