import { randomUUID } from 'node:crypto';
import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSweepRunEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';

type SweepRunEntity = mjBizAppsCredentialingSweepRunEntity;

/** A slot's claim as {@link SweepClaimRules.Decide} reads it. */
export interface SweepClaimRow {
    StartedAt: Date;
    FinishedAt: Date | null;
    Outcome: string | null;
}

/** What a server does about a slot: claim it, take over an unfinished stale claim, or leave it. */
export type SweepClaimDecision = 'Insert' | 'TakeOver' | 'Held';

/** What a server does about a run marker: insert one, replace a stale one, or leave an active run alone. */
export type RunMarkerDecision = 'Insert' | 'Replace' | 'Held';

/** The claim a server holds on one slot of one step. */
export interface SweepClaimHandle {
    RowID: string;
    StepName: string;
    Slot: string;
    ClaimID: string;
}

/** The longest `Outcome` the claim row keeps (its column width). */
const OUTCOME_LIMIT = 500;

/** Fixed `SweepRun.Slot` value for an in-progress run marker (not scoped to a UTC hour). */
const RUN_MARKER_SLOT = 'running';

/**
 * Maximum age in minutes before a run marker is treated as stale (2 hours). A run that takes
 * longer than this can be overlapped by a second server that deletes and replaces the stale
 * marker; when the first run later calls {@link SweepClaims.EndRun}, its `ClaimID` no longer
 * matches, so it leaves the second server's marker alone.
 */
export const RUN_MARKER_STALE_AFTER_MINUTES = 120;

interface LockedSlotContext {
    provider: IMetadataProvider;
    system: UserInfo;
    scope: OperationWriteScope;
    existing: SweepRunEntity | null;
}

/**
 * Pure rules of the hourly claim (review plan Decision 5) and run markers:
 * - Hourly claim: a slot is the UTC hour; a slot with no claim is claimed by inserting one; a claim
 *   older than {@link TakeOverAfterMinutes} with no `FinishedAt` (its server stopped) may be taken
 *   over once, marked by {@link TakenOverOutcome}.
 * - Run marker: a fixed `running` slot; a marker younger than {@link RunMarkerStaleAfterMinutes}
 *   blocks a second caller, while an older one is treated as belonging to a server that stopped and
 *   is replaced.
 */
export class SweepClaimRules {
    public static readonly TakeOverAfterMinutes = 30;
    public static readonly TakenOverOutcome = 'Taken over after a claim that did not finish within 30 minutes.';
    public static readonly RunMarkerSlot = RUN_MARKER_SLOT;
    public static readonly RunMarkerStaleAfterMinutes = RUN_MARKER_STALE_AFTER_MINUTES;

    /** The slot of `now`: its UTC hour, `YYYY-MM-DDTHH`. */
    public static Slot(now: Date): string {
        return now.toISOString().slice(0, 13);
    }

    public static Decide(existing: SweepClaimRow | null, now: Date): SweepClaimDecision {
        if (existing == null) {
            return 'Insert';
        }
        if (existing.FinishedAt != null || existing.Outcome === SweepClaimRules.TakenOverOutcome) {
            return 'Held';
        }
        const ageMinutes = (now.getTime() - existing.StartedAt.getTime()) / 60_000;
        return ageMinutes > SweepClaimRules.TakeOverAfterMinutes ? 'TakeOver' : 'Held';
    }

    /** Decides whether a run marker may be inserted, must replace a stale marker, or is currently held. */
    public static DecideRunMarker(existing: SweepClaimRow | null, now: Date): RunMarkerDecision {
        if (existing == null) {
            return 'Insert';
        }
        const ageMinutes = (now.getTime() - existing.StartedAt.getTime()) / 60_000;
        return ageMinutes >= SweepClaimRules.RunMarkerStaleAfterMinutes ? 'Replace' : 'Held';
    }
}

/**
 * Hourly sweep claims and in-progress run markers in the database (`SweepRun`, unique on `StepName`
 * + `Slot`). Every claim or marker mutation runs in a short transaction of its own, as the system
 * user, under the slot's application lock, after a re-read. The unique pair is the backstop: an
 * insert it refuses rolls the write back, and a re-read that then finds a holding row means another
 * server won the slot — any other failure is thrown.
 */
export class SweepClaims {
    /** Claims `stepName`'s hourly slot of `now`; null when another server holds it. */
    public static async Claim(stepName: string, now: Date): Promise<SweepClaimHandle | null> {
        const slot = SweepClaimRules.Slot(now);
        return SweepClaims.runWithUniqueBackstop(
            stepName,
            slot,
            'Re-reading an hourly sweep slot',
            () => true,
            () =>
                SweepClaims.withLockedSlot(stepName, slot, 'Claiming an hourly sweep slot', async (ctx) => {
                    const decision = SweepClaimRules.Decide(ctx.existing != null ? SweepClaims.row(ctx.existing) : null, now);
                    if (decision === 'Held') {
                        return null;
                    }
                    if (decision === 'Insert' || ctx.existing == null) {
                        return SweepClaims.insertClaim(stepName, slot, now, ctx);
                    }
                    ctx.existing.Outcome = SweepClaimRules.TakenOverOutcome;
                    ctx.existing.StartedAt = now;
                    await ctx.scope.Save(ctx.existing);
                    return { RowID: ctx.existing.ID, StepName: stepName, Slot: slot, ClaimID: ctx.existing.ClaimID };
                }),
        );
    }

    /** Stamps the hourly claim finished with `outcome`, unless it is already finished. */
    public static async Finish(handle: SweepClaimHandle, outcome: string, now: Date): Promise<void> {
        await SweepClaims.withLockedSlot(handle.StepName, handle.Slot, 'Finishing an hourly sweep slot', async (ctx) => {
            if (ctx.existing == null || ctx.existing.FinishedAt != null) {
                return;
            }
            ctx.existing.FinishedAt = now;
            ctx.existing.Outcome = outcome.slice(0, OUTCOME_LIMIT);
            await ctx.scope.Save(ctx.existing);
        });
    }

    /**
     * Marks `stepName` as running across servers using the fixed `running` slot; returns null when
     * another run started less than {@link RUN_MARKER_STALE_AFTER_MINUTES} minutes ago. An older
     * marker is deleted and replaced in the same transaction.
     */
    public static async StartRun(stepName: string, now: Date): Promise<SweepClaimHandle | null> {
        const slot = SweepClaimRules.RunMarkerSlot;
        return SweepClaims.runWithUniqueBackstop(
            stepName,
            slot,
            'Re-reading a run marker',
            (found) => SweepClaimRules.DecideRunMarker(SweepClaims.row(found), now) === 'Held',
            () =>
                SweepClaims.withLockedSlot(stepName, slot, 'Starting a run marker', async (ctx) => {
                    const decision = SweepClaimRules.DecideRunMarker(
                        ctx.existing != null ? SweepClaims.row(ctx.existing) : null,
                        now,
                    );
                    if (decision === 'Held') {
                        return null;
                    }
                    if (decision === 'Replace' && ctx.existing != null) {
                        await ctx.scope.Delete(ctx.existing);
                    }
                    return SweepClaims.insertClaim(stepName, slot, now, ctx);
                }),
        );
    }

    /**
     * Removes the run marker held by `handle`, leaving the row untouched if another server has
     * already replaced it with a different `ClaimID`.
     */
    public static async EndRun(handle: SweepClaimHandle): Promise<void> {
        await SweepClaims.withLockedSlot(handle.StepName, handle.Slot, 'Ending a run marker', async (ctx) => {
            if (ctx.existing == null || !UUIDsEqual(ctx.existing.ClaimID, handle.ClaimID)) {
                return;
            }
            await ctx.scope.Delete(ctx.existing);
        });
    }

    private static async withLockedSlot<T>(
        stepName: string,
        slot: string,
        purpose: string,
        work: (ctx: LockedSlotContext) => Promise<T>,
    ): Promise<T> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get(purpose);
                await AuthoringLock.ForSweepSlot(stepName, slot, provider, system);
                const existing = await SweepClaims.load(stepName, slot, provider, system);
                return work({ provider, system, scope, existing });
            }),
        );
    }

    private static async insertClaim(
        stepName: string,
        slot: string,
        now: Date,
        ctx: LockedSlotContext,
    ): Promise<SweepClaimHandle> {
        const claim = await OperationSupport.NewRecord<SweepRunEntity>(ctx.provider, CredentialingEntity.SweepRun, ctx.system);
        claim.StepName = stepName;
        claim.Slot = slot;
        claim.ClaimID = randomUUID();
        claim.StartedAt = now;
        claim.FinishedAt = null;
        claim.Outcome = null;
        await ctx.scope.Save(claim);
        return { RowID: claim.ID, StepName: stepName, Slot: slot, ClaimID: claim.ClaimID };
    }

    private static async runWithUniqueBackstop(
        stepName: string,
        slot: string,
        reReadPurpose: string,
        isHeldByOther: (found: SweepRunEntity) => boolean,
        attempt: () => Promise<SweepClaimHandle | null>,
    ): Promise<SweepClaimHandle | null> {
        try {
            return await attempt();
        } catch (err: unknown) {
            const found = await CredentialingServices.InBackground((provider) =>
                SweepClaims.load(stepName, slot, provider, SystemUser.Get(reReadPurpose)),
            );
            if (found != null && isHeldByOther(found)) {
                return null;
            }
            throw err;
        }
    }

    private static async load(stepName: string, slot: string, provider: IMetadataProvider, system: UserInfo): Promise<SweepRunEntity | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<SweepRunEntity>(
            {
                EntityName: CredentialingEntity.SweepRun,
                ExtraFilter: `StepName = '${SweepClaims.quote(stepName)}' AND Slot = '${SweepClaims.quote(slot)}'`,
                ResultType: 'entity_object',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading the ${stepName} claim of slot ${slot} failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results[0] ?? null;
    }

    private static row(entity: SweepRunEntity): SweepClaimRow {
        return {
            StartedAt: ParseDateOrNull(entity.StartedAt) ?? new Date(0),
            FinishedAt: ParseDateOrNull(entity.FinishedAt),
            Outcome: entity.Outcome,
        };
    }

    private static quote(value: string): string {
        return value.replace(/'/g, "''");
    }
}
