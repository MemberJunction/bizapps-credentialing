import { CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import {
    ClockRules,
    CredentialingEntity,
    NOT_FOUND_REASON,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { DurableSteps, HookTriggers } from '../hooks/HookTriggers.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';

const DAY_MS = 86_400_000;

/** Test seams for Task 5 Pipeline operations. */
export interface PipelineOperationSeams {
    Now?: () => Date;
}

/** Static test seam holder; unset outside deterministic integration checks. */
export class PipelineSeams {
    public static readonly Seams: PipelineOperationSeams = {};

    /** Current instant from the active seam or wall clock. */
    public static Now(): Date {
        return PipelineSeams.Seams.Now?.() ?? new Date();
    }
}

/** Staff-authorized application bundle with a `user`-owned mutable `Application` entity. */
export interface StaffApplicationContext {
    Application: mjBizAppsCredentialingApplicationEntity;
    Subject: mjBizAppsCredentialingSubjectEntity;
    Version: mjBizAppsCredentialingProgramVersionEntity;
    Program: mjBizAppsCredentialingProgramEntity;
}

/** Converts `value` to a valid `Date` or `null`. */
export function ParseDateOrNull(value: Date | string | null | undefined): Date | null {
    if (value == null) return null;
    const parsed = value instanceof Date ? value : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Converts `value` to an ISO-8601 string or `null`. */
export function IsoStringOrNull(value: Date | string | null | undefined): string | null {
    const parsed = ParseDateOrNull(value);
    return parsed == null ? null : parsed.toISOString();
}

/** Returns `value.trim()` when non-empty, or `null`. */
export function TrimmedOrNull(value: string | null | undefined): string | null {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

/** Rounds milliseconds to days with one-decimal precision (preserving exact integers). */
export function MillisecondsToDays(ms: number): number {
    return Math.round((Math.max(0, ms) / DAY_MS) * 10) / 10;
}

/** Computes running and paused days for an application using `ClockRules`. */
export function ComputeClockDays(
    submittedAt: Date | null,
    until: Date,
    pauses: readonly { PausedAt: Date; ResumedAt: Date | null }[],
): { RunningDays: number | null; PausedDays: number } {
    if (submittedAt == null) {
        return { RunningDays: null, PausedDays: 0 };
    }
    const elapsedMs = Math.max(0, until.getTime() - submittedAt.getTime());
    const runningMs = ClockRules.RunningMilliseconds(submittedAt, until, pauses);
    const pausedMs = Math.max(0, elapsedMs - runningMs);
    return {
        RunningDays: MillisecondsToDays(runningMs),
        PausedDays: MillisecondsToDays(pausedMs),
    };
}

/**
 * Authorizes `user` as `Staff` on `applicationID` via `ReviewAccess` and loads the mutable
 * `Application` entity owned by `user` so writes record `user` in change history and apply filters.
 */
export async function LoadStaffMutableApplication(
    applicationID: string,
    provider: IMetadataProvider,
    user: UserInfo,
): Promise<StaffApplicationContext> {
    const access = await ReviewAccess.Application(applicationID, provider, user);
    ReviewAccess.Require(access, 'Staff');

    const app = await provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
        CredentialingEntity.Application,
        user,
    );
    if (!(await app.InnerLoad(CompositeKey.FromID(access.Application.ID)))) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
    return {
        Application: app,
        Subject: access.Subject,
        Version: access.Version,
        Program: access.Program,
    };
}

/** Writes one append-only `ApplicationStageChange` row inside `scope`. */
export async function RecordStageChange(
    scope: OperationWriteScope,
    provider: IMetadataProvider,
    user: UserInfo,
    application: mjBizAppsCredentialingApplicationEntity,
    fromStatus: ApplicationStatus,
    toStatus: ApplicationStatus,
    changedAt: Date,
    note: string | null,
): Promise<void> {
    const change = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
        provider,
        CredentialingEntity.ApplicationStageChange,
        user,
    );
    change.ApplicationID = application.ID;
    change.SubjectID = application.SubjectID;
    change.FromStatus = fromStatus;
    change.ToStatus = toStatus;
    change.ChangedByUserID = user.ID;
    change.ChangedAt = changedAt;
    change.Note = note;
    await scope.Save(change);
    await HookTriggers.Enqueue(scope, {
        TriggerEntity: 'Application Stage Changes',
        RecordID: change.ID,
        Point: 'On Enter',
    });
    await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
        ApplicationID: application.ID,
    });
    if (toStatus === 'Committee') {
        const plan = await StagePlanLoader.ForApplication(application, provider, user);
        if (plan.DecisionMode === 'Panel Vote') {
            await DurableSteps.Enqueue(
                scope,
                'Credentialing: Open Panel Vote',
                { StageChangeID: change.ID },
                {
                    WorkflowName: `Credentialing open panel vote ${change.ID}`,
                    Reasoning: `Open panel vote for application ${application.ID} entering Committee`,
                    Description: `Open panel vote for stage change ${change.ID}.`,
                    Purpose: 'Enqueueing open panel vote',
                },
            );
        }
    }
}
