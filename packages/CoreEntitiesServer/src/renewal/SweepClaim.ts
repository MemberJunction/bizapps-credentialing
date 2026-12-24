import { randomUUID } from 'node:crypto';
import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSweepRunEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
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

/** The claim a server holds on one slot of one step. */
export interface SweepClaimHandle {
    RowID: string;
    StepName: string;
    Slot: string;
    ClaimID: string;
}

/** The longest `Outcome` the claim row keeps (its column width). */
const OUTCOME_LIMIT = 500;

/**
 * Pure rules of the hourly claim (review plan Decision 5): a slot is the UTC hour; a slot with no
 * claim is claimed by inserting one; a claim older than {@link TakeOverAfterMinutes} with no
 * `FinishedAt` (its server stopped) may be taken over once, marked by {@link TakenOverOutcome}.
 */
export class SweepClaimRules {
    public static readonly TakeOverAfterMinutes = 30;
    public static readonly TakenOverOutcome = 'Taken over after a claim that did not finish within 30 minutes.';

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
}

/**
 * The hourly claim in the database (`SweepRun`, unique on `StepName` + `Slot`). A claim is made in a
 * transaction of its own, as the system user, under the slot's lock, after a re-read: a slot with no
 * row gets one; a stale unfinished one is taken over once; otherwise the slot belongs to another
 * server. The unique pair is the backstop: an insert it refuses rolls the claim back, and a re-read
 * that then finds a row means another server holds the slot — any other failure is thrown.
 */
export class SweepClaims {
    /** Claims `stepName`'s slot of `now`; null when another server holds it. */
    public static async Claim(stepName: string, now: Date): Promise<SweepClaimHandle | null> {
        const slot = SweepClaimRules.Slot(now);
        try {
            return await CredentialingServices.InBackground((provider) =>
                OperationWrite.Run(provider, async (scope) => {
                    const system = SystemUser.Get('Claiming an hourly sweep slot');
                    await AuthoringLock.ForSweepSlot(stepName, slot, provider, system);
                    const existing = await SweepClaims.load(stepName, slot, provider, system);
                    const decision = SweepClaimRules.Decide(existing != null ? SweepClaims.row(existing) : null, now);
                    if (decision === 'Held') {
                        return null;
                    }
                    const claim = existing ?? (await OperationSupport.NewRecord<SweepRunEntity>(provider, CredentialingEntity.SweepRun, system));
                    if (decision === 'Insert') {
                        claim.StepName = stepName;
                        claim.Slot = slot;
                        claim.ClaimID = randomUUID();
                        claim.FinishedAt = null;
                        claim.Outcome = null;
                    } else {
                        claim.Outcome = SweepClaimRules.TakenOverOutcome;
                    }
                    claim.StartedAt = now;
                    await scope.Save(claim);
                    return { RowID: claim.ID, StepName: stepName, Slot: slot, ClaimID: claim.ClaimID };
                }),
            );
        } catch (err: unknown) {
            const found = await CredentialingServices.InBackground((provider) => SweepClaims.load(stepName, slot, provider, SystemUser.Get('Re-reading an hourly sweep slot')));
            if (found != null) {
                return null;
            }
            throw err;
        }
    }

    /** Stamps the claim finished with `outcome`, unless it is already finished. */
    public static async Finish(handle: SweepClaimHandle, outcome: string, now: Date): Promise<void> {
        await CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get('Finishing an hourly sweep slot');
                await AuthoringLock.ForSweepSlot(handle.StepName, handle.Slot, provider, system);
                const claim = await SweepClaims.load(handle.StepName, handle.Slot, provider, system);
                if (claim == null || claim.FinishedAt != null) {
                    return;
                }
                claim.FinishedAt = now;
                claim.Outcome = outcome.slice(0, OUTCOME_LIMIT);
                await scope.Save(claim);
            }),
        );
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
