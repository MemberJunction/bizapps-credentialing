import { LogError, LogStatus } from '@memberjunction/core';
import {
    CycleRules,
    RenewalRules,
    type CredentialStatus,
    type CycleStatus,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { DatabaseRenewalData } from './DatabaseRenewalData.js';
import { SweepClaims } from './SweepClaim.js';

/** What one pass of the renewal sweep did. */
export interface RenewalCounts {
    CyclesOpened: number;
    /** Renewals created for a cycle this pass opened. */
    RenewalsCreated: number;
    /** Renewals created for a cycle an earlier pass opened (an open cycle with no application, FR-13.4). */
    RenewalsRepaired: number;
    /** Answers carried forward (newly prefilled) on renewal applications. */
    CarriedForward: number;
    Expired: number;
    RemindersSent: number;
}

/** The steps of a pass that act on one credential in a unit of its own. */
export type RenewalStep = 'Open' | 'Create' | 'Expire' | 'Remind';

/** A credential a step may have to act on, read without a lock: the unit re-reads everything under its locks. */
export interface RenewalCandidate {
    CredentialID: string;
    SubjectID: string;
}

/** A credential as a unit reads it under its locks. */
export interface RenewalCredentialState {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    Status: CredentialStatus;
    IssuedOn: Date;
    ExpiresOn: Date;
    VersionLabel: string;
}

/** The credential's non-closed cycle (at most one, `UQ_Cycle_OneNonClosed`). */
export interface RenewalCycleState {
    ID: string;
    Status: CycleStatus;
    WindowOpensOn: Date;
    WindowClosesOn: Date;
    LastReminderLeadDays: number | null;
}

/** A version of the credential's program. */
export interface RenewalVersionState {
    ID: string;
    Label: string;
    Status: VersionStatus;
    ActivatedAt: Date | null;
    AutoCarryForwardOnRenewal: boolean;
    ExpiryReminderLeadDays: string;
}

/** Everything a unit decides from, read fresh under the subject and credential locks. */
export interface RenewalUnitState {
    Credential: RenewalCredentialState;
    Cycle: RenewalCycleState | null;
    /** The live application of that cycle (not historical), or null when there is none. */
    RenewalApplicationID: string | null;
    /** Every version of the credential's program. */
    Versions: RenewalVersionState[];
}

/**
 * One credential's unit of work: a transaction holding the subject lock and then the credential lock
 * (Task 3's order — the same as signing, so the sweep and a signature on the same credential
 * serialize). Every write queues its notification in that transaction.
 */
export interface RenewalUnit {
    /** Reads the unit's state; called after the locks are held. */
    Read(): Promise<RenewalUnitState>;
    /** The non-closed cycle → `Open` with `OpenedAt`; queues `Cycle opened` to the contacts. */
    OpenCycle(at: Date): Promise<void>;
    /** A Draft renewal of the open cycle on `version`, with empty responses; queues `Renewal created` to staff. Returns its ID. */
    CreateRenewal(version: RenewalVersionState, at: Date): Promise<string>;
    /** The credential → `Expired` with a status change by no one; queues `Credential status changed`. */
    Expire(at: Date): Promise<void>;
    /** Records `leadDays` on the cycle as its last reminder; queues `Credential expiring`. */
    RecordReminder(leadDays: number, at: Date): Promise<void>;
}

/** Where the sweep's work comes from; the database implements it, tests use an in-memory world. */
export interface RenewalData {
    /** The credentials `step` may act on as of `today` (unlocked hint), limited to `only` when given. */
    ListCandidates(step: RenewalStep, today: Date, only: readonly string[] | null): Promise<RenewalCandidate[]>;
    /** Runs `work` in the credential's unit (see {@link RenewalUnit}); commits when it returns, rolls back when it throws. */
    InUnit<T>(candidate: RenewalCandidate, work: (unit: RenewalUnit) => Promise<T>): Promise<T>;
    /** Draft renewal applications of open cycles of renewable credentials on carry-forward versions. */
    ListCarryForwardApplications(only: readonly string[] | null): Promise<string[]>;
    /** Runs prefill for one renewal application (subject lock, then application lock); returns the answers it drafted. */
    CarryForward(applicationID: string): Promise<number>;
}

/** Deterministic seams for tests and checks (all unset in production). */
export interface RenewalSweepSeams {
    /**
     * Awaited after a cycle's opening committed, before anything else in the pass. A throw stops the
     * pass there — what a server stopping between opening a cycle and creating its renewal leaves.
     */
    AfterCycleOpened?: (cycleID: string) => Promise<void>;
    /** Awaited inside each unit, with its locks held and before its state is read. */
    WhileHoldingLocks?: (step: RenewalStep, credentialID: string) => Promise<void>;
    /** Limits every step to these credentials (checks only). */
    OnlyCredentialIDs?: readonly string[];
    /** The step name the hourly claim is made under (checks use their own so they never take a real slot). */
    ClaimStepName?: string;
    /** The clock of the hourly step. */
    Now?: () => Date;
}

/** What a create unit did. */
type CreateOutcome = { Kind: 'Created'; CycleID: string } | { Kind: 'NoActiveVersion' };

function zeroCounts(): RenewalCounts {
    return { CyclesOpened: 0, RenewalsCreated: 0, RenewalsRepaired: 0, CarriedForward: 0, Expired: 0, RemindersSent: 0 };
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/**
 * One pass of the renewal sweep (FR-13.2–13.5, review plan Task 15), in the plan's order: open the
 * cycles whose window has arrived; create (or repair) the renewal of every open cycle with no
 * application, on the program's current Active version; carry answers forward by running prefill on
 * draft renewals of carry-forward versions; expire Active credentials past their expiry date (their
 * cycle and renewal stay open); send the expiry reminder that is due.
 *
 * Each credential is its own unit (see {@link RenewalUnit}) that decides from state read under its
 * locks, so a pass repeated, interrupted or run by two servers at once does each thing once. A unit
 * that fails is logged and the pass goes on; Suspended and Revoked credentials are never touched.
 */
export class RenewalSweepWorker {
    public constructor(
        private readonly data: RenewalData,
        private readonly seams: RenewalSweepSeams = {},
    ) {}

    public async Run(now: Date): Promise<RenewalCounts> {
        const counts = zeroCounts();
        const only = this.seams.OnlyCredentialIDs ?? null;
        const opened = await this.openCycles(now, only, counts);
        await this.createRenewals(now, only, opened, counts);
        await this.carryForward(only, counts);
        for (const candidate of await this.data.ListCandidates('Expire', now, only)) {
            if (await this.unit('Expire', candidate, (unit, state) => this.expire(unit, state, now))) {
                counts.Expired++;
            }
        }
        for (const candidate of await this.data.ListCandidates('Remind', now, only)) {
            if (await this.unit('Remind', candidate, (unit, state) => this.remind(unit, state, now))) {
                counts.RemindersSent++;
            }
        }
        return counts;
    }

    /** Step 1. Returns the (lower-cased) IDs of the cycles this pass opened. */
    private async openCycles(now: Date, only: readonly string[] | null, counts: RenewalCounts): Promise<Set<string>> {
        const opened = new Set<string>();
        for (const candidate of await this.data.ListCandidates('Open', now, only)) {
            const cycleID = await this.unit('Open', candidate, async (unit, state) => {
                if (!RenewalRules.IsRenewable(state.Credential.Status) || state.Cycle == null || !CycleRules.Due(state.Cycle, now)) {
                    return null;
                }
                await unit.OpenCycle(now);
                return state.Cycle.ID;
            });
            if (cycleID != null) {
                counts.CyclesOpened++;
                opened.add(cycleID.toLowerCase());
                // Outside the unit's try: a stop here stops the pass, as a crash would.
                await this.seams.AfterCycleOpened?.(cycleID);
            }
        }
        return opened;
    }

    /** Step 2: a renewal for every open cycle with none; counted as a repair when an earlier pass opened the cycle. */
    private async createRenewals(now: Date, only: readonly string[] | null, opened: ReadonlySet<string>, counts: RenewalCounts): Promise<void> {
        for (const candidate of await this.data.ListCandidates('Create', now, only)) {
            const outcome = await this.unit<CreateOutcome | null>('Create', candidate, async (unit, state) => {
                const cycle = state.Cycle;
                if (!RenewalRules.IsRenewable(state.Credential.Status) || cycle == null || cycle.Status !== 'Open' || state.RenewalApplicationID != null) {
                    return null;
                }
                const version = RenewalRules.CurrentActiveVersion(state.Versions);
                if (version == null) {
                    return { Kind: 'NoActiveVersion' };
                }
                await unit.CreateRenewal(version, now);
                return { Kind: 'Created', CycleID: cycle.ID };
            });
            if (outcome?.Kind === 'Created') {
                if (opened.has(outcome.CycleID.toLowerCase())) {
                    counts.RenewalsCreated++;
                } else {
                    counts.RenewalsRepaired++;
                }
            } else if (outcome?.Kind === 'NoActiveVersion') {
                LogStatus(`RenewalSweep: credential ${candidate.CredentialID} has an open cycle and its program has no Active version to renew on.`);
            }
        }
    }

    /** Step 3: prefill on each draft renewal of a carry-forward version (prefill writes nothing already up to date). */
    private async carryForward(only: readonly string[] | null, counts: RenewalCounts): Promise<void> {
        for (const applicationID of await this.data.ListCarryForwardApplications(only)) {
            try {
                counts.CarriedForward += await this.data.CarryForward(applicationID);
            } catch (err: unknown) {
                LogError(`RenewalSweep: carrying answers forward to renewal ${applicationID} failed: ${errorText(err)}`);
            }
        }
    }

    /** Step 4: an Active credential whose UTC expiry day is before today becomes Expired. */
    private async expire(unit: RenewalUnit, state: RenewalUnitState, now: Date): Promise<boolean> {
        if (state.Credential.Status !== 'Active' || !RenewalRules.IsPastExpiry(state.Credential.ExpiresOn, now)) {
            return false;
        }
        await unit.Expire(now);
        return true;
    }

    /** Step 5: the nearest due, unsent reminder of an Active credential, with the lead days of the version it was issued on. */
    private async remind(unit: RenewalUnit, state: RenewalUnitState, now: Date): Promise<boolean> {
        const cycle = state.Cycle;
        if (state.Credential.Status !== 'Active' || cycle == null || cycle.Status === 'Closed') {
            return false;
        }
        const version =
            state.Versions.find((v) => v.Label.trim().toLowerCase() === state.Credential.VersionLabel.trim().toLowerCase()) ??
            RenewalRules.CurrentActiveVersion(state.Versions);
        if (version == null) {
            return false;
        }
        const parsed = CycleRules.ParseLeadDays(version.ExpiryReminderLeadDays);
        const lead = CycleRules.ReminderToSend(state.Credential.ExpiresOn, now, parsed.Days ?? [], cycle.LastReminderLeadDays);
        if (lead == null) {
            return false;
        }
        await unit.RecordReminder(lead, now);
        return true;
    }

    /** Runs one credential's unit: the seam with its locks held, then a fresh read, then `decide`. A failure is logged and yields null. */
    private async unit<T>(step: RenewalStep, candidate: RenewalCandidate, decide: (unit: RenewalUnit, state: RenewalUnitState) => Promise<T>): Promise<T | null> {
        try {
            return await this.data.InUnit(candidate, async (unit) => {
                await this.seams.WhileHoldingLocks?.(step, candidate.CredentialID);
                return decide(unit, await unit.Read());
            });
        } catch (err: unknown) {
            LogError(`RenewalSweep: the ${step} step failed for credential ${candidate.CredentialID}: ${errorText(err)}`);
            return null;
        }
    }
}

/** What the hourly step did: nothing when another server holds this hour's slot. */
export interface HourlyRenewalOutcome {
    Claimed: boolean;
    Counts: RenewalCounts | null;
}

/** The step name of the hourly claim (`SweepRun.StepName`). */
export const RENEWAL_CLAIM_STEP = 'renewal';

function describeCounts(c: RenewalCounts): string {
    return `Opened ${c.CyclesOpened}, created ${c.RenewalsCreated}, repaired ${c.RenewalsRepaired}, carried ${c.CarriedForward}, expired ${c.Expired}, reminded ${c.RemindersSent}.`;
}

/**
 * The renewal sweep (review plan Task 15). {@link Run} is one idempotent pass against the database
 * ({@link RenewalSweepWorker} over {@link DatabaseRenewalData}). {@link Hourly} is the app sweep's
 * step: it claims `SweepRun (StepName 'renewal', Slot = the UTC hour)` and runs a pass only when this
 * server won the slot, so two servers do the hour's work once (Decision 5).
 */
export class RenewalSweep {
    public static readonly Seams: RenewalSweepSeams = {};

    /** The clock of the hourly step (UTC). */
    public static Now(): Date {
        return RenewalSweep.Seams.Now?.() ?? new Date();
    }

    /** One pass as of `now`; zero counts on a process with no isolated providers registered. */
    public static async Run(now: Date): Promise<RenewalCounts> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return zeroCounts();
        }
        return new RenewalSweepWorker(new DatabaseRenewalData(), RenewalSweep.Seams).Run(now);
    }

    /**
     * The `Credentialing: Advance Renewal` step for one credential: a pass scoped to it. Every unit decides
     * from state read under the credential's locks, so this and any other pass never do a thing twice.
     */
    public static AdvanceCredential(credentialID: string, now: Date = RenewalSweep.Now()): Promise<RenewalCounts> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return Promise.resolve(zeroCounts());
        }
        return new RenewalSweepWorker(new DatabaseRenewalData(), { ...RenewalSweep.Seams, OnlyCredentialIDs: [credentialID] }).Run(now);
    }

    /** The hourly step: claims this hour's slot and, when this server holds it, runs a pass and stamps the claim finished. */
    public static async Hourly(now: Date = RenewalSweep.Now()): Promise<HourlyRenewalOutcome> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return { Claimed: false, Counts: null };
        }
        const claim = await SweepClaims.Claim(RenewalSweep.Seams.ClaimStepName ?? RENEWAL_CLAIM_STEP, now);
        if (claim == null) {
            return { Claimed: false, Counts: null };
        }
        try {
            const counts = await RenewalSweep.Run(now);
            await SweepClaims.Finish(claim, describeCounts(counts), new Date());
            return { Claimed: true, Counts: counts };
        } catch (err: unknown) {
            await SweepClaims.Finish(claim, `Failed: ${errorText(err)}`, new Date());
            throw err;
        }
    }
}
