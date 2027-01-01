import { LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_AUTOMATION_ROLE,
    CREDENTIALING_AUTOMATION_USER_EMAIL,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    HookRules,
    NOT_FOUND_REASON,
    type ApplicationStatus,
    type HookSpec,
    type HookTrigger,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationCheckEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { QuoteSql } from '../operations/WorkspaceSupport.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { PanelVotes } from '../panel/PanelVotes.js';
import {
    HookGraphSubmitRefusalError,
    HookGraphs,
    type BuildHookGraphRunInput,
    type BuildHookGraphSpecInput,
} from './HookGraphs.js';
import type { HookTriggerPayload } from './HookTriggers.js';

type HookRunEntity = mjBizAppsCredentialingHookRunEntity;
type ProgramVersionHookEntity = mjBizAppsCredentialingProgramVersionHookEntity;
type ApplicationCheckEntity = mjBizAppsCredentialingApplicationCheckEntity;
type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;

/** A hook specification resolved with target existence/active state for graph dispatch. */
export type ResolvedHookSpec = BuildHookGraphSpecInput & {
    TargetIsActive: boolean;
};

/** Stored HookRun summary needed for start/adoption orchestration. */
export interface StoredHookRunRecord {
    ID: string;
    ProgramVersionHookID: string;
    ApplicationID: string | null;
    SubjectID: string;
    Status: HookRunEntity['Status'];
    ParentTaskID: string | null;
}

/** Resolved trigger context loaded from a trigger record. */
export type ResolvedTriggerTarget =
    | {
          Kind: 'StageChange';
          StageChangeID: string;
          ApplicationID: string;
          SubjectID: string;
          ProgramVersionID: string;
          Stage: ApplicationStatus;
      }
    | {
          Kind: 'Signed';
          DecisionID: string;
          ApplicationID: string;
          SubjectID: string;
          ProgramVersionID: string;
      }
    | {
          Kind: 'Issued';
          CredentialID: string;
          ApplicationID: string | null;
          SubjectID: string;
          ProgramVersionID: string;
      }
    | {
          Kind: 'CycleOpened';
          CycleID: string;
          ApplicationID: string | null;
          SubjectID: string;
          ProgramVersionID: string;
      };

/** Test seams for crash/retry simulation in HookRuns orchestration. */
export interface HookRunsSeams {
    BeforeSubmit?: (context: { HookRunID: string; HookID: string; ApplicationID: string | null }) => Promise<void> | void;
    AfterSubmitBeforeLink?: (context: { HookRunID: string; ParentTaskID: string }) => Promise<void> | void;
    ForceFailStartHooks?: (trigger: HookTriggerPayload) => Promise<void> | void;
}

/** Dependencies injected into `HookRuns.ExecuteTrigger` for pure unit testing or real DB execution. */
export interface StartHooksExecutionContext {
    Provider: IMetadataProvider;
    SystemUser: UserInfo;
    AutomationUser: UserInfo;
    LoadTarget: (trigger: HookTriggerPayload) => Promise<ResolvedTriggerTarget | null>;
    LoadVersionHooks: (programVersionID: string) => Promise<ResolvedHookSpec[]>;
    FindRunByTriggerKey: (hookID: string, triggerKey: string) => Promise<StoredHookRunRecord | null>;
    FindExistingParentTaskByWorkflowName: (workflowName: string) => Promise<string | null>;
    InsertHookRunAndSupersedePrior: (params: {
        Hook: ResolvedHookSpec;
        Target: ResolvedTriggerTarget;
        TriggerKey: string;
        SupersedePriorRunning: boolean;
    }) => Promise<{ Run: StoredHookRunRecord; Created: boolean; SupersededParentTaskIDs: string[] }>;
    SubmitHookGraph: (hook: ResolvedHookSpec, run: BuildHookGraphRunInput) => Promise<{ ParentTaskID: string }>;
    SaveHookRunParentTaskID: (hookRunID: string, parentTaskID: string) => Promise<void>;
    FailHookRunAtSubmit: (hook: ResolvedHookSpec, run: StoredHookRunRecord, stageCode: ApplicationStatus | null, reason: string) => Promise<void>;
    CancelParentTasks: (parentTaskIDs: readonly string[]) => Promise<void>;
}

/**
 * Server-side lifecycle manager for `HookRun` records, idempotent start/adoption, stuck-run
 * termination, withdrawal cleanup, and finalization from TaskGraph outcomes.
 */
export class HookRuns {
    public static readonly Seams: HookRunsSeams = {};

    /** Resolves the dedicated `Credentialing Automation` user principal. */
    public static async LoadAutomationPrincipal(provider: IMetadataProvider, system: UserInfo): Promise<UserInfo> {
        const cached = UserCache.Instance.Users.find(
            (u) => u.Email.trim().toLowerCase() === CREDENTIALING_AUTOMATION_USER_EMAIL.toLowerCase(),
        );
        if (cached != null) {
            if (!cached.IsActive) {
                throw new Error(`Automation user '${CREDENTIALING_AUTOMATION_USER_EMAIL}' is inactive.`);
            }
            return cached;
        }

        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; Name: string; Email: string; IsActive: boolean | number }>(
            {
                EntityName: 'MJ: Users',
                ExtraFilter: `LOWER(Email) = '${QuoteSql(CREDENTIALING_AUTOMATION_USER_EMAIL.toLowerCase())}'`,
                Fields: ['ID', 'Name', 'Email', 'IsActive'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        const row = res.Success ? (res.Results ?? [])[0] : undefined;
        if (row == null || (row.IsActive !== true && row.IsActive !== 1)) {
            throw new Error(`Automation user '${CREDENTIALING_AUTOMATION_USER_EMAIL}' is missing or inactive.`);
        }
        const roleRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; RoleID: string; Role: string }>(
            {
                EntityName: 'MJ: User Roles',
                ExtraFilter: `UserID = '${QuoteSql(row.ID)}'`,
                Fields: ['ID', 'RoleID', 'Role'],
                ResultType: 'simple',
            },
            system,
        );
        return {
            ID: row.ID,
            Name: row.Name,
            Email: row.Email,
            IsActive: true,
            UserRoles: (roleRes.Results ?? []).map((r) => ({ UserID: row.ID, RoleID: r.RoleID, Role: r.Role })),
        } as Partial<UserInfo> as UserInfo;
    }

    /** Executes matching hooks for a lifecycle trigger against the database. */
    public static async RunForTrigger(
        provider: IMetadataProvider,
        trigger: HookTriggerPayload,
        system: UserInfo,
    ): Promise<{ HookRunsStarted: number }> {
        if (HookRuns.Seams.ForceFailStartHooks) {
            await HookRuns.Seams.ForceFailStartHooks(trigger);
        }

        const automation = await HookRuns.LoadAutomationPrincipal(provider, system);
        const ctx = HookRuns.createDatabaseContext(provider, system, automation);
        return HookRuns.ExecuteTrigger(ctx, trigger);
    }

    /** Idempotent state machine for starting or adopting matching hooks for one trigger event. */
    public static async ExecuteTrigger(
        ctx: StartHooksExecutionContext,
        trigger: HookTriggerPayload,
    ): Promise<{ HookRunsStarted: number }> {
        if (!IsValidUUID(trigger.RecordID)) {
            return { HookRunsStarted: 0 };
        }
        const target = await ctx.LoadTarget(trigger);
        if (target == null) {
            return { HookRunsStarted: 0 };
        }

        const hookTrigger = HookRuns.toHookTrigger(target);
        if (hookTrigger == null) {
            return { HookRunsStarted: 0 };
        }

        const versionHooks = await ctx.LoadVersionHooks(target.ProgramVersionID);
        const matched = HookRules.ForTrigger(versionHooks, hookTrigger);
        if (matched.length === 0) {
            return { HookRunsStarted: 0 };
        }

        const hookById = new Map(versionHooks.map((h) => [h.ID, h]));
        const triggerKey = HookRuns.triggerKeyForTarget(target);
        const stageCode = target.Kind === 'StageChange' ? target.Stage : null;
        let startedCount = 0;

        for (const baseHook of matched) {
            const hook = hookById.get(baseHook.ID);
            if (hook == null) continue;

            let run = await ctx.FindRunByTriggerKey(hook.ID, triggerKey);
            if (run == null) {
                const inserted = await ctx.InsertHookRunAndSupersedePrior({
                    Hook: hook,
                    Target: target,
                    TriggerKey: triggerKey,
                    SupersedePriorRunning: target.Kind === 'StageChange',
                });
                run = inserted.Run;
                if (inserted.Created) {
                    startedCount++;
                }
                if (inserted.SupersededParentTaskIDs.length > 0) {
                    await ctx.CancelParentTasks(inserted.SupersededParentTaskIDs);
                }
            }

            if (run.ParentTaskID != null || run.Status !== 'Running') {
                continue;
            }

            await HookRuns.submitOrAdoptRun(ctx, hook, run, stageCode);
        }

        return { HookRunsStarted: startedCount };
    }

    /** Ends a stuck running hook as a staff member of its owning organization. */
    public static async EndStuck(
        hookRunID: string,
        reason: string,
        staff: UserInfo,
        provider: IMetadataProvider,
    ): Promise<{ HookRunID: string; Status: 'Failed' }> {
        if (!OperationSupport.HoldsRole(staff, CREDENTIALING_STAFF_ROLE)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const trimmedReason = reason?.trim() ?? '';
        if (!trimmedReason) {
            OperationSupport.Refuse('Provide a reason before ending the hook run.');
        }
        if (!IsValidUUID(hookRunID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Ending a stuck hook run');
        const initial = await HookRuns.loadHookRunHeader(hookRunID, provider, system);
        if (initial == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const canAct = await HookRuns.staffCanManageRun(initial, staff, provider);
        if (!canAct) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const parentTaskToCancel = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            if (initial.ApplicationID != null) {
                await AuthoringLock.ForApplication(initial.ApplicationID, provider, system);
            }

            const run = await HookRuns.loadHookRunEntity(hookRunID, provider, system);
            if (run == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (run.Status !== 'Running') {
                OperationSupport.Refuse('Only a running hook can be ended.');
            }

            const hook = await HookRuns.loadVersionHookHeader(run.ProgramVersionHookID, provider, system);
            const now = new Date();
            run.Status = 'Failed';
            run.FinishedAt = now;
            run.Note = HookRuns.clipNote(trimmedReason);
            await scope.Save(run);

            if (hook?.HookPoint === 'Gate' && run.ApplicationID != null) {
                const outcome = HookRules.FailureCheck('Hold', trimmedReason);
                await HookRuns.writeCurrentGateCheck(
                    {
                        ApplicationID: run.ApplicationID,
                        SubjectID: run.SubjectID,
                        ProgramVersionHookID: hook.ID,
                        HookRunID: run.ID,
                        StageCode: hook.StageCode ?? 'In Review',
                        Name: hook.Name,
                        Result: outcome.Result,
                        Summary: outcome.Summary,
                        RecordedAt: now,
                    },
                    scope,
                    provider,
                    system,
                );
            }

            return run.ParentTaskID;
        });

        if (parentTaskToCancel != null) {
            await HookGraphs.Cancel(parentTaskToCancel, provider, system);
        }

        return { HookRunID: initial.ID, Status: 'Failed' };
    }

    /** Finalizes a HookRun from `Credentialing: Finish Hook Run` idempotently. */
    public static async Finish(
        params: {
            HookRunID: string;
            Outcome: 'Complete' | 'Failed';
            Error?: string | null;
        },
        provider: IMetadataProvider,
        caller: UserInfo,
    ): Promise<{ AlreadyTerminal: boolean }> {
        const system = SystemUser.Get('Finishing a hook run');
        const isAuthorized =
            UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, CREDENTIALING_AUTOMATION_ROLE);
        if (!isAuthorized) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(params.HookRunID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await HookRuns.loadHookRunHeader(params.HookRunID, provider, system);
        if (initial == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const failedErrorText =
            params.Outcome === 'Failed'
                ? await HookRuns.resolveFailureError(params.Error, initial, provider, system)
                : '';

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            if (initial.ApplicationID != null) {
                await AuthoringLock.ForApplication(initial.ApplicationID, provider, system);
            }

            const run = await HookRuns.loadHookRunEntity(params.HookRunID, provider, system);
            if (run == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (run.Status !== 'Running') {
                return { AlreadyTerminal: true };
            }

            const hook = await HookRuns.loadVersionHookHeader(run.ProgramVersionHookID, provider, system);
            const now = new Date();

            if (params.Outcome === 'Complete') {
                run.Status = 'Complete';
                run.FinishedAt = now;
                await scope.Save(run);

                if (hook?.HookPoint === 'Gate' && run.ApplicationID != null) {
                    const existingCheck = await HookRuns.findCurrentCheckForRun(run.ID, provider, system);
                    if (existingCheck == null) {
                        await HookRuns.writeCurrentGateCheck(
                            {
                                ApplicationID: run.ApplicationID,
                                SubjectID: run.SubjectID,
                                ProgramVersionHookID: hook.ID,
                                HookRunID: run.ID,
                                StageCode: hook.StageCode ?? 'In Review',
                                Name: hook.Name,
                                Result: 'Needs Review',
                                Summary: 'The automation finished without recording a result.',
                                RecordedAt: now,
                            },
                            scope,
                            provider,
                            system,
                        );
                    }
                }
                return { AlreadyTerminal: false };
            }

            const existingCheck =
                run.ApplicationID != null ? await HookRuns.findCurrentCheckForRun(run.ID, provider, system) : null;

            run.Status = 'Failed';
            run.FinishedAt = now;

            if (hook?.HookPoint === 'Gate' && run.ApplicationID != null) {
                if (existingCheck != null) {
                    run.Note = HookRuns.clipNote(
                        `${failedErrorText} (Recorded check '${existingCheck.Result}' stands.)`,
                    );
                } else {
                    const mapped = HookRules.FailureCheck(hook.OnFailure, failedErrorText);
                    await HookRuns.writeCurrentGateCheck(
                        {
                            ApplicationID: run.ApplicationID,
                            SubjectID: run.SubjectID,
                            ProgramVersionHookID: hook.ID,
                            HookRunID: run.ID,
                            StageCode: hook.StageCode ?? 'In Review',
                            Name: hook.Name,
                            Result: mapped.Result,
                            Summary: mapped.Summary,
                            RecordedAt: now,
                        },
                        scope,
                        provider,
                        system,
                    );
                    run.Note = HookRuns.clipNote(failedErrorText);
                }
            } else {
                run.Note = HookRuns.clipNote(failedErrorText);
            }

            await scope.Save(run);
            return { AlreadyTerminal: false };
        });
    }

    /**
     * Ends every running hook run that has passed its hook's `TimeoutHours` at `now`; returns how many it ended.
     * MemberJunction stores a step's time limit but does not enforce it, so this is what makes the limit hold.
     * One run that cannot be ended is logged and tried again by the next sweep; it never holds up the others.
     */
    public static async EndOverdue(provider: IMetadataProvider, now: Date): Promise<number> {
        const system = SystemUser.Get('Finding hook runs past their time limit');
        const rv = RunView.FromMetadataProvider(provider);
        const running = await rv.RunView<Pick<HookRunEntity, 'ID' | 'ProgramVersionHookID' | 'StartedAt'>>(
            {
                EntityName: CredentialingEntity.HookRun,
                ExtraFilter: `Status = 'Running'`,
                Fields: ['ID', 'ProgramVersionHookID', 'StartedAt'],
                IgnoreMaxRows: true,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!running.Success) {
            throw new Error(`Could not load the running hook runs: ${running.ErrorMessage ?? 'unknown error'}`);
        }
        if (running.Results.length === 0) {
            return 0;
        }
        const hookIDs = [...new Set(running.Results.map((r) => r.ProgramVersionHookID.toLowerCase()))];
        const limited = await rv.RunView<Pick<ProgramVersionHookEntity, 'ID' | 'TimeoutHours'>>(
            {
                EntityName: CredentialingEntity.ProgramVersionHook,
                ExtraFilter: `TimeoutHours IS NOT NULL AND ID IN (${hookIDs.map((id) => `'${QuoteSql(id)}'`).join(', ')})`,
                Fields: ['ID', 'TimeoutHours'],
                IgnoreMaxRows: true,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!limited.Success) {
            throw new Error(`Could not load the hooks' time limits: ${limited.ErrorMessage ?? 'unknown error'}`);
        }
        const hoursByHook = new Map(limited.Results.map((h) => [h.ID.toLowerCase(), h.TimeoutHours]));

        let ended = 0;
        for (const run of running.Results) {
            const hours = hoursByHook.get(run.ProgramVersionHookID.toLowerCase()) ?? null;
            if (!HookRules.IsOverdue(ParseDateOrNull(run.StartedAt), hours, now)) {
                continue;
            }
            try {
                if (await HookRuns.EndIfOverdue(run.ID, provider, now)) {
                    ended++;
                }
            } catch (err: unknown) {
                LogError(`[HookRuns] Could not end overdue hook run ${run.ID}: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        return ended;
    }

    /**
     * Ends one running hook run as `Failed` under its hook's `OnFailure` policy when it has passed the hook's
     * `TimeoutHours` at `now`, and cancels its task graph. Returns whether it ended the run.
     */
    public static async EndIfOverdue(hookRunID: string, provider: IMetadataProvider, now: Date): Promise<boolean> {
        const system = SystemUser.Get('Ending a hook run past its time limit');
        const run = await HookRuns.loadHookRunHeader(hookRunID, provider, system);
        if (run == null || run.Status !== 'Running') {
            return false;
        }
        const hook = await HookRuns.loadVersionHookHeader(run.ProgramVersionHookID, provider, system);
        if (hook == null || hook.TimeoutHours == null || !HookRules.IsOverdue(ParseDateOrNull(run.StartedAt), hook.TimeoutHours, now)) {
            return false;
        }
        const finished = await HookRuns.Finish(
            { HookRunID: run.ID, Outcome: 'Failed', Error: HookRules.OverdueReason(hook.Name, hook.TimeoutHours) },
            provider,
            system,
        );
        if (finished.AlreadyTerminal) {
            return false;
        }
        if (run.ParentTaskID != null) {
            await HookGraphs.Cancel(run.ParentTaskID, provider, system);
        }
        return true;
    }

    /**
     * Supersedes all `Running` hook runs on a withdrawn/closed application and cancels their graphs.
     */
    public static async CleanUpAfterWithdrawal(
        applicationID: string,
        provider: IMetadataProvider,
        caller: UserInfo,
    ): Promise<number> {
        const system = SystemUser.Get('Cleaning up automations after application withdrawal or close');
        if (!UUIDsEqual(caller.ID, system.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(applicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const appRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; SubjectID: string; Status: string }>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `ID = '${QuoteSql(applicationID)}'`,
                Fields: ['ID', 'SubjectID', 'Status'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!appRes.Success) {
            throw new Error(`Could not load application: ${appRes.ErrorMessage ?? 'unknown error'}`);
        }
        const appRow = (appRes.Results ?? [])[0];
        if (appRow == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (appRow.Status !== 'Withdrawn' && appRow.Status !== 'Closed') {
            return 0;
        }

        const toCancel = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(appRow.SubjectID, provider, system);
            await AuthoringLock.ForApplication(appRow.ID, provider, system);

            const runsRes = await RunView.FromMetadataProvider(provider).RunView<HookRunEntity>(
                {
                    EntityName: CredentialingEntity.HookRun,
                    ExtraFilter: `ApplicationID = '${QuoteSql(appRow.ID)}' AND Status = 'Running'`,
                    ResultType: 'entity_object',
                    BypassCache: true,
                },
                system,
            );
            if (!runsRes.Success) {
                throw new Error(`Could not load running hooks for cleanup: ${runsRes.ErrorMessage ?? 'unknown error'}`);
            }

            const parentTaskIDs: string[] = [];
            const now = new Date();
            const note = `Superseded because application was ${appRow.Status.toLowerCase()}.`;
            for (const run of runsRes.Results ?? []) {
                run.Status = 'Superseded';
                run.FinishedAt = now;
                run.Note = note;
                await scope.Save(run);
                await HookRuns.retireCurrentChecksForRun(run.ID, scope, provider, system);
                if (run.ParentTaskID != null) {
                    parentTaskIDs.push(run.ParentTaskID);
                }
            }
            return parentTaskIDs;
        });

        for (const parentTaskID of toCancel) {
            await HookGraphs.Cancel(parentTaskID, provider, system);
        }
        await PanelVotes.VoidOpenForApplication(applicationID, provider, caller);
        return toCancel.length;
    }

    private static async submitOrAdoptRun(
        ctx: StartHooksExecutionContext,
        hook: ResolvedHookSpec,
        run: StoredHookRunRecord,
        stageCode: ApplicationStatus | null,
    ): Promise<void> {
        if (HookRuns.Seams.BeforeSubmit) {
            await HookRuns.Seams.BeforeSubmit({
                HookRunID: run.ID,
                HookID: hook.ID,
                ApplicationID: run.ApplicationID,
            });
        }

        const workflowName = HookGraphs.WorkflowName(run.ID);
        const existingParentTaskID = await ctx.FindExistingParentTaskByWorkflowName(workflowName);
        if (existingParentTaskID != null) {
            await ctx.SaveHookRunParentTaskID(run.ID, existingParentTaskID);
            return;
        }

        if (!hook.TargetIsActive) {
            const refusal = `Target ${hook.TargetKind} "${hook.TargetName ?? hook.TargetID}" is not active.`;
            await ctx.FailHookRunAtSubmit(hook, run, stageCode, refusal);
            return;
        }

        let parentTaskID: string;
        try {
            const submitted = await ctx.SubmitHookGraph(hook, {
                HookRunID: run.ID,
                ApplicationID: run.ApplicationID,
                SubjectID: run.SubjectID,
                StageCode: stageCode,
            });
            parentTaskID = submitted.ParentTaskID;
        } catch (err: unknown) {
            if (err instanceof HookGraphSubmitRefusalError) {
                await ctx.FailHookRunAtSubmit(hook, run, stageCode, err.message);
                return;
            }
            throw err;
        }

        if (HookRuns.Seams.AfterSubmitBeforeLink) {
            await HookRuns.Seams.AfterSubmitBeforeLink({
                HookRunID: run.ID,
                ParentTaskID: parentTaskID,
            });
        }

        await ctx.SaveHookRunParentTaskID(run.ID, parentTaskID);
    }

    private static toHookTrigger(target: ResolvedTriggerTarget): HookTrigger | null {
        switch (target.Kind) {
            case 'StageChange':
                return { Point: 'On Enter', Stage: target.Stage };
            case 'Signed':
                return { Point: 'On Signed' };
            case 'Issued':
                return { Point: 'On Issued' };
            case 'CycleOpened':
                return { Point: 'On Cycle Opened' };
        }
    }

    private static triggerKeyForTarget(target: ResolvedTriggerTarget): string {
        switch (target.Kind) {
            case 'StageChange':
                return `stage-change:${target.StageChangeID}`;
            case 'Signed':
                return `signed:${target.DecisionID}`;
            case 'Issued':
                return `issued:${target.CredentialID}`;
            case 'CycleOpened':
                return `cycle:${target.CycleID}`;
        }
    }

    private static createDatabaseContext(
        provider: IMetadataProvider,
        system: UserInfo,
        automation: UserInfo,
    ): StartHooksExecutionContext {
        return {
            Provider: provider,
            SystemUser: system,
            AutomationUser: automation,
            LoadTarget: (trigger) => HookRuns.loadTargetFromDb(trigger, provider, system),
            LoadVersionHooks: (versionID) => HookRuns.loadVersionHooksFromDb(versionID, provider, system),
            FindRunByTriggerKey: (hookID, key) => HookRuns.findRunByTriggerKey(hookID, key, provider, system),
            FindExistingParentTaskByWorkflowName: (workflowName) =>
                HookRuns.findExistingParentTaskByWorkflowName(workflowName, provider, system),
            InsertHookRunAndSupersedePrior: (params) =>
                HookRuns.insertHookRunAndSupersedePrior(params, provider, system),
            SubmitHookGraph: async (hook, run) => {
                const spec = HookGraphs.BuildSpec(hook, run);
                return HookGraphs.Submit(spec, automation, provider);
            },
            SaveHookRunParentTaskID: (hookRunID, parentTaskID) =>
                HookRuns.saveParentTaskID(hookRunID, parentTaskID, provider, system),
            FailHookRunAtSubmit: (hook, run, stageCode, reason) =>
                HookRuns.failRunAtSubmit(hook, run, stageCode, reason, provider, system),
            CancelParentTasks: async (ids) => {
                for (const id of ids) {
                    await HookGraphs.Cancel(id, provider, system);
                }
            },
        };
    }

    private static async loadTargetFromDb(
        trigger: HookTriggerPayload,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<ResolvedTriggerTarget | null> {
        const rv = RunView.FromMetadataProvider(provider);
        const id = QuoteSql(trigger.RecordID);

        if (trigger.TriggerEntity === 'Application Stage Changes' && trigger.Point === 'On Enter') {
            const scRes = await rv.RunView<{ ID: string; ApplicationID: string; SubjectID: string; ToStatus: ApplicationStatus }>(
                {
                    EntityName: CredentialingEntity.ApplicationStageChange,
                    ExtraFilter: `ID = '${id}'`,
                    Fields: ['ID', 'ApplicationID', 'SubjectID', 'ToStatus'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const sc = scRes.Success ? (scRes.Results ?? [])[0] : undefined;
            if (sc == null) return null;

            const appRes = await rv.RunView<Pick<ApplicationEntity, 'ID' | 'ProgramVersionID'>>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${QuoteSql(sc.ApplicationID)}'`,
                    Fields: ['ID', 'ProgramVersionID'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const app = appRes.Success ? (appRes.Results ?? [])[0] : undefined;
            if (app == null) return null;

            return {
                Kind: 'StageChange',
                StageChangeID: sc.ID,
                ApplicationID: sc.ApplicationID,
                SubjectID: sc.SubjectID,
                ProgramVersionID: app.ProgramVersionID,
                Stage: sc.ToStatus,
            };
        }

        if (trigger.TriggerEntity === 'Decisions' && trigger.Point === 'On Signed') {
            const decRes = await rv.RunView<{ ID: string; ApplicationID: string; SubjectID: string; Status: string }>(
                {
                    EntityName: CredentialingEntity.Decision,
                    ExtraFilter: `ID = '${id}'`,
                    Fields: ['ID', 'ApplicationID', 'SubjectID', 'Status'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const dec = decRes.Success ? (decRes.Results ?? [])[0] : undefined;
            if (dec == null || dec.Status !== 'Signed') return null;

            const appRes = await rv.RunView<{ ID: string; ProgramVersionID: string }>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${QuoteSql(dec.ApplicationID)}'`,
                    Fields: ['ID', 'ProgramVersionID'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const app = appRes.Success ? (appRes.Results ?? [])[0] : undefined;
            if (app == null) return null;

            return {
                Kind: 'Signed',
                DecisionID: dec.ID,
                ApplicationID: dec.ApplicationID,
                SubjectID: dec.SubjectID,
                ProgramVersionID: app.ProgramVersionID,
            };
        }

        if (trigger.TriggerEntity === 'Credentials' && trigger.Point === 'On Issued') {
            const credRes = await rv.RunView<{
                ID: string;
                SubjectID: string;
                ProgramID: string;
                IssuingApplicationID: string | null;
                VersionLabel: string;
                IssuingSource: string;
            }>(
                {
                    EntityName: CredentialingEntity.Credential,
                    ExtraFilter: `ID = '${id}'`,
                    Fields: ['ID', 'SubjectID', 'ProgramID', 'IssuingApplicationID', 'VersionLabel', 'IssuingSource'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const cred = credRes.Success ? (credRes.Results ?? [])[0] : undefined;
            if (cred == null || cred.IssuingSource !== 'Application') return null;

            const programVersionID = await HookRuns.resolveProgramVersionForCredential(cred, provider, system);
            if (programVersionID == null) return null;

            return {
                Kind: 'Issued',
                CredentialID: cred.ID,
                ApplicationID: cred.IssuingApplicationID,
                SubjectID: cred.SubjectID,
                ProgramVersionID: programVersionID,
            };
        }

        if (trigger.TriggerEntity === 'Cycles' && trigger.Point === 'On Cycle Opened') {
            const cycRes = await rv.RunView<{ ID: string; CredentialID: string; SubjectID: string; Status: string }>(
                {
                    EntityName: CredentialingEntity.Cycle,
                    ExtraFilter: `ID = '${id}'`,
                    Fields: ['ID', 'CredentialID', 'SubjectID', 'Status'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const cycle = cycRes.Success ? (cycRes.Results ?? [])[0] : undefined;
            if (cycle == null || cycle.Status !== 'Open') return null;

            const [credRes, appRes] = await rv.RunViews(
                [
                    {
                        EntityName: CredentialingEntity.Credential,
                        ExtraFilter: `ID = '${QuoteSql(cycle.CredentialID)}'`,
                        Fields: ['ID', 'ProgramID', 'IssuingApplicationID', 'VersionLabel'],
                        MaxRows: 1,
                        ResultType: 'simple',
                        BypassCache: true,
                    },
                    {
                        EntityName: CredentialingEntity.Application,
                        ExtraFilter: `CycleID = '${QuoteSql(cycle.ID)}' AND IsHistorical = 0`,
                        Fields: ['ID', 'ProgramVersionID'],
                        OrderBy: '__mj_CreatedAt DESC',
                        MaxRows: 1,
                        ResultType: 'simple',
                        BypassCache: true,
                    },
                ],
                system,
            );
            const cred = credRes.Success
                ? ((credRes.Results ?? [])[0] as { ID: string; ProgramID: string; IssuingApplicationID: string | null; VersionLabel: string } | undefined)
                : undefined;
            if (cred == null) return null;
            const renewalApp = appRes.Success
                ? ((appRes.Results ?? [])[0] as { ID: string; ProgramVersionID: string } | undefined)
                : undefined;
            const programVersionID =
                renewalApp?.ProgramVersionID ?? (await HookRuns.resolveProgramVersionForCredential(cred, provider, system));
            if (programVersionID == null) return null;

            return {
                Kind: 'CycleOpened',
                CycleID: cycle.ID,
                ApplicationID: renewalApp?.ID ?? null,
                SubjectID: cycle.SubjectID,
                ProgramVersionID: programVersionID,
            };
        }

        return null;
    }

    private static async resolveProgramVersionForCredential(
        cred: { ProgramID: string; IssuingApplicationID: string | null; VersionLabel: string },
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string | null> {
        const rv = RunView.FromMetadataProvider(provider);
        if (cred.IssuingApplicationID != null) {
            const appRes = await rv.RunView<{ ProgramVersionID: string }>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${QuoteSql(cred.IssuingApplicationID)}'`,
                    Fields: ['ProgramVersionID'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const found = appRes.Success ? (appRes.Results ?? [])[0]?.ProgramVersionID : undefined;
            if (found != null) return found;
        }

        const labelRes = await rv.RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID = '${QuoteSql(cred.ProgramID)}' AND Label = N'${QuoteSql(cred.VersionLabel)}'`,
                Fields: ['ID'],
                OrderBy: '__mj_CreatedAt DESC',
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        const byLabel = labelRes.Success ? (labelRes.Results ?? [])[0]?.ID : undefined;
        if (byLabel != null) return byLabel;

        const activeRes = await rv.RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID = '${QuoteSql(cred.ProgramID)}' AND Status = 'Active'`,
                Fields: ['ID'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        return activeRes.Success ? ((activeRes.Results ?? [])[0]?.ID ?? null) : null;
    }

    private static async loadVersionHooksFromDb(
        programVersionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<ResolvedHookSpec[]> {
        const rv = RunView.FromMetadataProvider(provider);
        const hooksRes = await rv.RunView<ProgramVersionHookEntity>(
            {
                EntityName: CredentialingEntity.ProgramVersionHook,
                ExtraFilter: `ProgramVersionID = '${QuoteSql(programVersionID)}'`,
                OrderBy: 'Sequence ASC, ID ASC',
                ResultType: 'entity_object',
                BypassCache: true,
            },
            system,
        );
        if (!hooksRes.Success) {
            throw new Error(`Could not load program version hooks: ${hooksRes.ErrorMessage ?? 'unknown error'}`);
        }
        const rows = hooksRes.Results ?? [];
        if (rows.length === 0) return [];

        const actionIDs = [...new Set(rows.map((r) => r.ActionID).filter((v): v is string => v != null))];
        const agentIDs = [...new Set(rows.map((r) => r.AgentID).filter((v): v is string => v != null))];

        const [actionsRes, agentsRes] = await Promise.all([
            actionIDs.length > 0
                ? rv.RunView<{ ID: string; Name: string; Status: string }>(
                      {
                          EntityName: 'MJ: Actions',
                          ExtraFilter: `ID IN (${actionIDs.map((v) => `'${QuoteSql(v)}'`).join(',')})`,
                          Fields: ['ID', 'Name', 'Status'],
                          ResultType: 'simple',
                          BypassCache: true,
                      },
                      system,
                  )
                : Promise.resolve({ Success: true, Results: [] as Array<{ ID: string; Name: string; Status: string }> }),
            agentIDs.length > 0
                ? rv.RunView<{ ID: string; Name: string; Status: string; Type: string | null }>(
                      {
                          EntityName: 'MJ: AI Agents',
                          ExtraFilter: `ID IN (${agentIDs.map((v) => `'${QuoteSql(v)}'`).join(',')})`,
                          Fields: ['ID', 'Name', 'Status', 'Type'],
                          ResultType: 'simple',
                          BypassCache: true,
                      },
                      system,
                  )
                : Promise.resolve({ Success: true, Results: [] as Array<{ ID: string; Name: string; Status: string; Type: string | null }> }),
        ]);

        const actionMap = new Map((actionsRes.Results ?? []).map((a) => [a.ID.toLowerCase(), a]));
        const agentMap = new Map((agentsRes.Results ?? []).map((a) => [a.ID.toLowerCase(), a]));

        return rows.map((row) => {
            const targetID = row.TargetKind === 'Agent' ? (row.AgentID ?? '') : (row.ActionID ?? '');
            const resolved =
                row.TargetKind === 'Agent' ? agentMap.get(targetID.toLowerCase()) : actionMap.get(targetID.toLowerCase());
            return {
                ID: row.ID,
                Name: row.Name,
                StageCode: row.StageCode,
                HookPoint: row.HookPoint,
                TargetKind: row.TargetKind,
                TargetID: targetID,
                TargetName: resolved?.Name,
                TargetIsActive: resolved?.Status === 'Active',
                TargetIsFlow: row.TargetKind === 'Agent' && (agentMap.get(targetID.toLowerCase())?.Type ?? '').trim().toLowerCase() === 'flow',
                IsBlocking: Boolean(row.IsBlocking),
                TimeoutHours: row.TimeoutHours,
                OnFailure: row.OnFailure,
                Sequence: row.Sequence,
            };
        });
    }

    private static async findRunByTriggerKey(
        hookID: string,
        triggerKey: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<StoredHookRunRecord | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<StoredHookRunRecord>(
            {
                EntityName: CredentialingEntity.HookRun,
                ExtraFilter: `ProgramVersionHookID = '${QuoteSql(hookID)}' AND TriggerKey = '${QuoteSql(triggerKey)}'`,
                Fields: ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'Status', 'ParentTaskID'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not look up hook run: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async findExistingParentTaskByWorkflowName(
        workflowName: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
            {
                EntityName: 'MJ: Tasks',
                ExtraFilter: `ParentID IS NULL AND Name = N'${QuoteSql(workflowName)}'`,
                Fields: ['ID'],
                OrderBy: '__mj_CreatedAt DESC',
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not look up workflow task '${workflowName}': ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0]?.ID ?? null;
    }

    private static async insertHookRunAndSupersedePrior(
        params: {
            Hook: ResolvedHookSpec;
            Target: ResolvedTriggerTarget;
            TriggerKey: string;
            SupersedePriorRunning: boolean;
        },
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ Run: StoredHookRunRecord; Created: boolean; SupersededParentTaskIDs: string[] }> {
        try {
            return await OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForSubject(params.Target.SubjectID, provider, system);
                if (params.Target.ApplicationID != null) {
                    await AuthoringLock.ForApplication(params.Target.ApplicationID, provider, system);
                }

                const existing = await HookRuns.findRunByTriggerKey(params.Hook.ID, params.TriggerKey, provider, system);
                if (existing != null) {
                    return { Run: existing, Created: false, SupersededParentTaskIDs: [] };
                }

                const supersededParentTaskIDs: string[] = [];
                const now = new Date();
                if (params.SupersedePriorRunning && params.Target.ApplicationID != null) {
                    const priorRes = await RunView.FromMetadataProvider(provider).RunView<HookRunEntity>(
                        {
                            EntityName: CredentialingEntity.HookRun,
                            ExtraFilter: `ProgramVersionHookID = '${QuoteSql(params.Hook.ID)}' AND ApplicationID = '${QuoteSql(params.Target.ApplicationID)}' AND Status = 'Running'`,
                            ResultType: 'entity_object',
                            BypassCache: true,
                        },
                        system,
                    );
                    if (!priorRes.Success) {
                        throw new Error(`Could not load prior hook runs: ${priorRes.ErrorMessage ?? 'unknown error'}`);
                    }
                    for (const prior of priorRes.Results ?? []) {
                        prior.Status = 'Superseded';
                        prior.FinishedAt = now;
                        prior.Note = 'Superseded by a later stage entry.';
                        await scope.Save(prior);
                        await HookRuns.retireCurrentChecksForRun(prior.ID, scope, provider, system);
                        if (prior.ParentTaskID != null) {
                            supersededParentTaskIDs.push(prior.ParentTaskID);
                        }
                    }
                }

                const run = await OperationSupport.NewRecord<HookRunEntity>(provider, CredentialingEntity.HookRun, system);
                run.ProgramVersionHookID = params.Hook.ID;
                run.SubjectID = params.Target.SubjectID;
                run.ApplicationID = params.Target.ApplicationID;
                run.CredentialID = params.Target.Kind === 'Issued' ? params.Target.CredentialID : null;
                run.CycleID = params.Target.Kind === 'CycleOpened' ? params.Target.CycleID : null;
                run.TriggerKey = params.TriggerKey;
                run.Status = 'Running';
                run.StartedAt = now;
                run.FinishedAt = null;
                run.ParentTaskID = null;
                run.Note = null;
                await scope.Save(run);

                return {
                    Run: {
                        ID: run.ID,
                        ProgramVersionHookID: run.ProgramVersionHookID,
                        ApplicationID: run.ApplicationID,
                        SubjectID: run.SubjectID,
                        Status: run.Status,
                        ParentTaskID: run.ParentTaskID,
                    },
                    Created: true,
                    SupersededParentTaskIDs: supersededParentTaskIDs,
                };
            });
        } catch (err: unknown) {
            const raced = await HookRuns.findRunByTriggerKey(params.Hook.ID, params.TriggerKey, provider, system);
            if (raced != null) {
                return { Run: raced, Created: false, SupersededParentTaskIDs: [] };
            }
            throw err;
        }
    }

    private static async saveParentTaskID(
        hookRunID: string,
        parentTaskID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        const header = await HookRuns.loadHookRunHeader(hookRunID, provider, system);
        if (header == null) return;

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(header.SubjectID, provider, system);
            if (header.ApplicationID != null) {
                await AuthoringLock.ForApplication(header.ApplicationID, provider, system);
            }
            const run = await HookRuns.loadHookRunEntity(hookRunID, provider, system);
            if (run == null || run.ParentTaskID != null) return;
            run.ParentTaskID = parentTaskID;
            await scope.Save(run);
        });
    }

    private static async failRunAtSubmit(
        hook: ResolvedHookSpec,
        stored: StoredHookRunRecord,
        stageCode: ApplicationStatus | null,
        reason: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        const detail = reason.trim() || 'Could not submit workflow graph.';
        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(stored.SubjectID, provider, system);
            if (stored.ApplicationID != null) {
                await AuthoringLock.ForApplication(stored.ApplicationID, provider, system);
            }
            const run = await HookRuns.loadHookRunEntity(stored.ID, provider, system);
            if (run == null || run.Status !== 'Running') return;

            const now = new Date();
            run.Status = 'Failed';
            run.FinishedAt = now;
            run.Note = HookRuns.clipNote(detail);
            await scope.Save(run);

            if (hook.HookPoint === 'Gate' && run.ApplicationID != null) {
                const outcome = HookRules.FailureCheck(hook.OnFailure, detail);
                await HookRuns.writeCurrentGateCheck(
                    {
                        ApplicationID: run.ApplicationID,
                        SubjectID: run.SubjectID,
                        ProgramVersionHookID: hook.ID,
                        HookRunID: run.ID,
                        StageCode: hook.StageCode ?? stageCode ?? 'In Review',
                        Name: hook.Name,
                        Result: outcome.Result,
                        Summary: outcome.Summary,
                        RecordedAt: now,
                    },
                    scope,
                    provider,
                    system,
                );
            }
        });
    }

    private static async loadHookRunHeader(
        hookRunID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<(StoredHookRunRecord & Pick<HookRunEntity, 'StartedAt'>) | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<StoredHookRunRecord & Pick<HookRunEntity, 'StartedAt'>>(
            {
                EntityName: CredentialingEntity.HookRun,
                ExtraFilter: `ID = '${QuoteSql(hookRunID)}'`,
                Fields: ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'Status', 'ParentTaskID', 'StartedAt'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load hook run: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadHookRunEntity(
        hookRunID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<HookRunEntity | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<HookRunEntity>(
            {
                EntityName: CredentialingEntity.HookRun,
                ExtraFilter: `ID = '${QuoteSql(hookRunID)}'`,
                MaxRows: 1,
                ResultType: 'entity_object',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load hook run: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadVersionHookHeader(
        hookID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Pick<HookSpec, 'ID' | 'Name' | 'HookPoint' | 'StageCode' | 'OnFailure' | 'TimeoutHours'> | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<
            Pick<HookSpec, 'ID' | 'Name' | 'HookPoint' | 'StageCode' | 'OnFailure' | 'TimeoutHours'>
        >(
            {
                EntityName: CredentialingEntity.ProgramVersionHook,
                ExtraFilter: `ID = '${QuoteSql(hookID)}'`,
                Fields: ['ID', 'Name', 'HookPoint', 'StageCode', 'OnFailure', 'TimeoutHours'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load program version hook: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async staffCanManageRun(
        run: StoredHookRunRecord,
        staff: UserInfo,
        provider: IMetadataProvider,
    ): Promise<boolean> {
        if (run.ApplicationID != null) {
            await SubjectAccess.OwnedApplication(run.ApplicationID, provider, staff);
            return true;
        }
        const system = SystemUser.Get('Checking staff access to a subject hook run');
        const rv = RunView.FromMetadataProvider(provider);
        const subRes = await rv.RunView<{ AccreditingOrganizationID: string }>(
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `ID = '${QuoteSql(run.SubjectID)}'`,
                Fields: ['AccreditingOrganizationID'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        const orgID = subRes.Success ? (subRes.Results ?? [])[0]?.AccreditingOrganizationID : undefined;
        if (orgID == null) return false;

        const memRes = await rv.RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.OrganizationMembership,
                ExtraFilter: `AccreditingOrganizationID = '${QuoteSql(orgID)}' AND UserID = '${QuoteSql(staff.ID)}'`,
                Fields: ['ID'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        return memRes.Success && (memRes.Results ?? []).length > 0;
    }

    private static async findCurrentCheckForRun(
        hookRunID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ ID: string; Result: ApplicationCheckEntity['Result'] } | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; Result: ApplicationCheckEntity['Result'] }>(
            {
                EntityName: CredentialingEntity.ApplicationCheck,
                ExtraFilter: `HookRunID = '${QuoteSql(hookRunID)}' AND IsCurrent = 1`,
                Fields: ['ID', 'Result'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not inspect application checks for hook run: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async writeCurrentGateCheck(
        input: {
            ApplicationID: string;
            SubjectID: string;
            ProgramVersionHookID: string;
            HookRunID: string;
            StageCode: string;
            Name: string;
            Result: ApplicationCheckEntity['Result'];
            Summary: string;
            RecordedAt: Date;
        },
        scope: OperationWriteScope,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        const priorRes = await RunView.FromMetadataProvider(provider).RunView<ApplicationCheckEntity>(
            {
                EntityName: CredentialingEntity.ApplicationCheck,
                ExtraFilter: `ApplicationID = '${QuoteSql(input.ApplicationID)}' AND ProgramVersionHookID = '${QuoteSql(input.ProgramVersionHookID)}' AND IsCurrent = 1`,
                ResultType: 'entity_object',
                BypassCache: true,
            },
            system,
        );
        if (!priorRes.Success) {
            throw new Error(`Could not retire prior gate checks: ${priorRes.ErrorMessage ?? 'unknown error'}`);
        }
        for (const prior of priorRes.Results ?? []) {
            prior.IsCurrent = false;
            await scope.Save(prior);
        }

        const check = await OperationSupport.NewRecord<ApplicationCheckEntity>(
            provider,
            CredentialingEntity.ApplicationCheck,
            system,
        );
        check.ApplicationID = input.ApplicationID;
        check.SubjectID = input.SubjectID;
        check.ProgramVersionHookID = input.ProgramVersionHookID;
        check.HookRunID = input.HookRunID;
        check.StageCode = input.StageCode;
        check.Name = input.Name;
        check.Result = input.Result;
        check.Summary = input.Summary;
        check.EvidenceDocumentID = null;
        check.RecordedAt = input.RecordedAt;
        check.IsCurrent = true;
        await scope.Save(check);
    }

    private static async retireCurrentChecksForRun(
        hookRunID: string,
        scope: OperationWriteScope,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        const res = await RunView.FromMetadataProvider(provider).RunView<ApplicationCheckEntity>(
            {
                EntityName: CredentialingEntity.ApplicationCheck,
                ExtraFilter: `HookRunID = '${QuoteSql(hookRunID)}' AND IsCurrent = 1`,
                ResultType: 'entity_object',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not retire superseded hook checks: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        for (const check of res.Results ?? []) {
            check.IsCurrent = false;
            await scope.Save(check);
        }
    }

    private static async resolveFailureError(
        explicitError: string | null | undefined,
        run: StoredHookRunRecord,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string> {
        const trimmed = explicitError?.trim() ?? '';
        if (trimmed.length > 0) {
            return trimmed;
        }

        const parentTaskID =
            run.ParentTaskID ??
            (await HookRuns.findExistingParentTaskByWorkflowName(HookGraphs.WorkflowName(run.ID), provider, system));

        if (parentTaskID != null) {
            const failedChildRes = await RunView.FromMetadataProvider(provider).RunView<{ ErrorMessage: string | null }>(
                {
                    EntityName: 'MJ: Tasks',
                    ExtraFilter: `ParentID = '${QuoteSql(parentTaskID)}' AND Status = 'Failed' AND ErrorMessage IS NOT NULL`,
                    Fields: ['ErrorMessage'],
                    OrderBy: 'CompletedAt DESC, __mj_UpdatedAt DESC',
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            const msg = failedChildRes.Success ? (failedChildRes.Results ?? [])[0]?.ErrorMessage?.trim() : undefined;
            if (msg != null && msg.length > 0) {
                return msg;
            }
        }

        return 'The automation failed.';
    }

    private static clipNote(text: string): string {
        return text.trim().slice(0, 500);
    }
}
