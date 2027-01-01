import { describe, expect, it } from 'vitest';
import { CycleRules, type CredentialStatus, type CycleStatus, type VersionStatus } from '@mj-biz-apps/credentialing-core';
import {
    RenewalSweepWorker,
    type RenewalCandidate,
    type RenewalData,
    type RenewalStep,
    type RenewalSweepSeams,
    type RenewalUnit,
    type RenewalUnitState,
    type RenewalVersionState,
} from '../renewal/RenewalSweep.js';
import { SweepClaimRules } from '../renewal/SweepClaim.js';
import { UUIDsEqual } from '@memberjunction/global';

// ─── An in-memory world ──────────────────────────────────────────────────────

interface MemCredential {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    Status: CredentialStatus;
    IssuedOn: Date;
    ExpiresOn: Date;
    VersionLabel: string;
}
interface MemCycle {
    ID: string;
    CredentialID: string;
    Status: CycleStatus;
    WindowOpensOn: Date;
    WindowClosesOn: Date;
    OpenedAt: Date | null;
    LastReminderLeadDays: number | null;
}
interface MemApplication {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    CycleID: string | null;
    Status: 'Draft' | 'Submitted' | 'Decided' | 'Withdrawn' | 'Closed';
}
interface MemVersion extends RenewalVersionState {
    ProgramID: string;
}

const DAY = 86_400_000;

function utcDay(d: Date): number {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

class MemoryRenewalWorld implements RenewalData {
    public Credentials: MemCredential[] = [];
    public Cycles: MemCycle[] = [];
    public Applications: MemApplication[] = [];
    public Versions: MemVersion[] = [];
    public Notifications: string[] = [];
    public StatusChanges: { CredentialID: string; From: string; To: string; Reason: string; By: string | null }[] = [];
    public Carried: string[] = [];
    public Units: { CredentialID: string }[] = [];
    private seq = 0;

    public id(prefix: string): string {
        this.seq++;
        return `${prefix}-${this.seq}`;
    }

    /** Issues a credential on `issuedOn` for `termMonths` with its Pending cycle (as signing does). */
    public Issue(opts: { ProgramID: string; IssuedOn: string; TermMonths?: number; LeadDays?: number; Status?: CredentialStatus; Label?: string }): { Credential: MemCredential; Cycle: MemCycle } {
        const issuedOn = new Date(opts.IssuedOn);
        const expiresOn = new Date(Date.UTC(issuedOn.getUTCFullYear(), issuedOn.getUTCMonth() + (opts.TermMonths ?? 36), issuedOn.getUTCDate()));
        const credential: MemCredential = {
            ID: this.id('cred'),
            SubjectID: this.id('subject'),
            ProgramID: opts.ProgramID,
            Status: opts.Status ?? 'Active',
            IssuedOn: issuedOn,
            ExpiresOn: expiresOn,
            VersionLabel: opts.Label ?? '2026',
        };
        const window = CycleRules.Window(expiresOn, opts.LeadDays ?? 180, issuedOn);
        const cycle: MemCycle = {
            ID: this.id('cycle'),
            CredentialID: credential.ID,
            Status: 'Pending',
            WindowOpensOn: window.OpensOn,
            WindowClosesOn: window.ClosesOn,
            OpenedAt: null,
            LastReminderLeadDays: null,
        };
        this.Credentials.push(credential);
        this.Cycles.push(cycle);
        return { Credential: credential, Cycle: cycle };
    }

    public AddVersion(programID: string, label: string, status: VersionStatus, activatedAt: string | null, carry = true, leads = '90,30'): MemVersion {
        const version: MemVersion = {
            ID: this.id('version'),
            ProgramID: programID,
            Label: label,
            Status: status,
            ActivatedAt: activatedAt != null ? new Date(activatedAt) : null,
            AutoCarryForwardOnRenewal: carry,
            ExpiryReminderLeadDays: leads,
        };
        this.Versions.push(version);
        return version;
    }

    private credential(id: string): MemCredential {
        const c = this.Credentials.find((x) => UUIDsEqual(x.ID, id));
        if (c == null) throw new Error(`no credential ${id}`);
        return c;
    }

    private liveCycle(credentialID: string): MemCycle | null {
        return this.Cycles.find((c) => UUIDsEqual(c.CredentialID, credentialID) && c.Status !== 'Closed') ?? null;
    }

    private renewalOf(cycleID: string): MemApplication | null {
        return this.Applications.find((a) => UUIDsEqual(a.CycleID, cycleID)) ?? null;
    }

    public async ListCandidates(step: RenewalStep, today: Date, only: readonly string[] | null): Promise<RenewalCandidate[]> {
        const inScope = this.Credentials.filter((c) => only == null || only.includes(c.ID));
        const renewable = (c: MemCredential): boolean => c.Status === 'Active' || c.Status === 'Expired';
        const picked = inScope.filter((c) => {
            const cycle = this.liveCycle(c.ID);
            switch (step) {
                case 'Open':
                    return renewable(c) && cycle != null && cycle.Status === 'Pending' && utcDay(cycle.WindowOpensOn) <= utcDay(today);
                case 'Create':
                    return renewable(c) && cycle != null && cycle.Status === 'Open' && this.renewalOf(cycle.ID) == null;
                case 'Expire':
                    return c.Status === 'Active' && utcDay(c.ExpiresOn) < utcDay(today);
                case 'Remind':
                    return c.Status === 'Active' && cycle != null;
            }
        });
        return picked.map((c) => ({ CredentialID: c.ID, SubjectID: c.SubjectID }));
    }

    public async InUnit<T>(candidate: RenewalCandidate, work: (unit: RenewalUnit) => Promise<T>): Promise<T> {
        const credential = this.credential(candidate.CredentialID);
        const cycleNow = (): MemCycle => {
            const cycle = this.liveCycle(credential.ID);
            if (cycle == null) throw new Error('no cycle');
            return cycle;
        };
        const unit: RenewalUnit = {
            Read: async (): Promise<RenewalUnitState> => {
                const cycle = this.liveCycle(credential.ID);
                const renewal = cycle != null ? this.renewalOf(cycle.ID) : null;
                return {
                    Credential: { ...credential },
                    Cycle: cycle != null ? { ID: cycle.ID, Status: cycle.Status, WindowOpensOn: cycle.WindowOpensOn, WindowClosesOn: cycle.WindowClosesOn, LastReminderLeadDays: cycle.LastReminderLeadDays } : null,
                    RenewalApplicationID: renewal?.ID ?? null,
                    Versions: this.Versions.filter((v) => UUIDsEqual(v.ProgramID, credential.ProgramID)).map((v) => ({ ...v })),
                };
            },
            OpenCycle: async (when) => {
                const cycle = cycleNow();
                cycle.Status = 'Open';
                cycle.OpenedAt = when;
                this.Notifications.push(`cycle-opened:${cycle.ID}`);
            },
            CreateRenewal: async (version) => {
                const cycle = cycleNow();
                const app: MemApplication = { ID: this.id('app'), SubjectID: credential.SubjectID, ProgramVersionID: version.ID, CycleID: cycle.ID, Status: 'Draft' };
                this.Applications.push(app);
                this.Notifications.push(`renewal-created:${app.ID}`);
                return app.ID;
            },
            Expire: async () => {
                this.StatusChanges.push({ CredentialID: credential.ID, From: credential.Status, To: 'Expired', Reason: 'Reached its expiry date.', By: null });
                credential.Status = 'Expired';
                this.Notifications.push(`status-changed:${credential.ID}`);
            },
            RecordReminder: async (leadDays) => {
                const cycle = cycleNow();
                cycle.LastReminderLeadDays = leadDays;
                this.Notifications.push(`credential-expiring:${cycle.ID}:${leadDays}`);
            },
        };
        this.Units.push({ CredentialID: credential.ID });
        return work(unit);
    }

    public async ListCarryForwardApplications(only: readonly string[] | null): Promise<string[]> {
        return this.Applications.filter((a) => {
            if (a.Status !== 'Draft' || a.CycleID == null) return false;
            const cycle = this.Cycles.find((c) => UUIDsEqual(c.ID, a.CycleID));
            const credential = cycle != null ? this.Credentials.find((c) => UUIDsEqual(c.ID, cycle.CredentialID)) : undefined;
            const version = this.Versions.find((v) => UUIDsEqual(v.ID, a.ProgramVersionID));
            return cycle?.Status === 'Open' && credential != null && (only == null || only.includes(credential.ID)) && (credential.Status === 'Active' || credential.Status === 'Expired') && version?.AutoCarryForwardOnRenewal === true;
        }).map((a) => a.ID);
    }

    public async CarryForward(applicationID: string): Promise<number> {
        // Prefill writes nothing for an answer already up to date: carrying twice carries once.
        if (this.Carried.includes(applicationID)) return 0;
        this.Carried.push(applicationID);
        return 2;
    }
}

function at(iso: string): Date {
    return new Date(iso);
}

function worker(world: MemoryRenewalWorld, seams: RenewalSweepSeams = {}): RenewalSweepWorker {
    return new RenewalSweepWorker(world, seams);
}

const PROGRAM = 'program-1';

/** A world with one Active version of the program and one credential issued 2026-12-15 for 36 months (window opens 2029-06-18). */
function oneCredential(opts: { LeadDays?: number; TermMonths?: number; Status?: CredentialStatus } = {}): { World: MemoryRenewalWorld; Credential: MemCredential; Cycle: MemCycle; Version: MemVersion } {
    const world = new MemoryRenewalWorld();
    const version = world.AddVersion(PROGRAM, '2029', 'Active', '2029-01-01T00:00:00Z');
    world.AddVersion(PROGRAM, '2026', 'Retired', '2026-01-01T00:00:00Z');
    const issued = world.Issue({ ProgramID: PROGRAM, IssuedOn: '2026-12-15T00:00:00Z', LeadDays: opts.LeadDays, TermMonths: opts.TermMonths, Status: opts.Status });
    return { World: world, Credential: issued.Credential, Cycle: issued.Cycle, Version: version };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('RenewalSweepWorker', () => {
    describe('each step alone', () => {
        it('leaves a Pending cycle alone before its window opens', async () => {
            const { World, Cycle } = oneCredential();
            const counts = await worker(World).Run(at('2029-06-17T23:00:00Z'));
            expect(counts).toEqual({ CyclesOpened: 0, RenewalsCreated: 0, RenewalsRepaired: 0, CarriedForward: 0, Expired: 0, RemindersSent: 0 });
            expect(Cycle.Status).toBe('Pending');
        });

        it('opens the cycle on the day its window opens, raises Cycle opened, creates one renewal on the current Active version, raises Renewal created and carries forward', async () => {
            const { World, Cycle, Version } = oneCredential();
            const counts = await worker(World).Run(at('2029-06-18T01:00:00Z'));
            expect(counts.CyclesOpened).toBe(1);
            expect(counts.RenewalsCreated).toBe(1);
            expect(counts.RenewalsRepaired).toBe(0);
            expect(counts.CarriedForward).toBe(2);
            expect(Cycle.Status).toBe('Open');
            expect(Cycle.OpenedAt?.toISOString()).toBe('2029-06-18T01:00:00.000Z');
            expect(World.Applications).toHaveLength(1);
            expect(World.Applications[0]).toMatchObject({ ProgramVersionID: Version.ID, CycleID: Cycle.ID, Status: 'Draft' });
            expect(World.Notifications).toEqual([`cycle-opened:${Cycle.ID}`, `renewal-created:${World.Applications[0].ID}`]);
        });

        it('does not carry forward on a version without AutoCarryForwardOnRenewal', async () => {
            const { World, Version } = oneCredential();
            Version.AutoCarryForwardOnRenewal = false;
            const counts = await worker(World).Run(at('2029-06-18T01:00:00Z'));
            expect(counts.RenewalsCreated).toBe(1);
            expect(counts.CarriedForward).toBe(0);
        });

        it('expires an Active credential the day after its expiry date, with a status change by no one', async () => {
            const { World, Credential } = oneCredential();
            expect(Credential.ExpiresOn.toISOString()).toBe('2029-12-15T00:00:00.000Z');
            const onExpiryDay = await worker(World).Run(at('2029-12-15T23:59:00Z'));
            expect(onExpiryDay.Expired).toBe(0);
            expect(Credential.Status).toBe('Active');
            const nextDay = await worker(World).Run(at('2029-12-16T00:00:00Z'));
            expect(nextDay.Expired).toBe(1);
            expect(Credential.Status).toBe('Expired');
            expect(World.StatusChanges).toEqual([{ CredentialID: Credential.ID, From: 'Active', To: 'Expired', Reason: 'Reached its expiry date.', By: null }]);
        });

        it('leaves the cycle and its renewal open when the credential expires', async () => {
            const { World, Cycle } = oneCredential();
            await worker(World).Run(at('2029-07-01T00:00:00Z'));
            await worker(World).Run(at('2029-12-16T00:00:00Z'));
            expect(Cycle.Status).toBe('Open');
            expect(World.Applications[0].Status).toBe('Draft');
        });

        it('sends the 90-day and the 30-day reminder once each, recording the lead', async () => {
            const { World, Cycle } = oneCredential();
            const w = worker(World);
            expect((await w.Run(at('2029-09-15T00:00:00Z'))).RemindersSent).toBe(0);
            expect((await w.Run(at('2029-09-16T00:00:00Z'))).RemindersSent).toBe(1);
            expect(Cycle.LastReminderLeadDays).toBe(90);
            expect((await w.Run(at('2029-09-16T05:00:00Z'))).RemindersSent).toBe(0);
            expect((await w.Run(at('2029-11-14T00:00:00Z'))).RemindersSent).toBe(0);
            expect((await w.Run(at('2029-11-15T00:00:00Z'))).RemindersSent).toBe(1);
            expect(Cycle.LastReminderLeadDays).toBe(30);
            expect((await w.Run(at('2029-12-01T00:00:00Z'))).RemindersSent).toBe(0);
            expect(World.Notifications.filter((n) => n.startsWith('credential-expiring:'))).toEqual([`credential-expiring:${Cycle.ID}:90`, `credential-expiring:${Cycle.ID}:30`]);
        });

        it('takes the reminder lead days from the version the credential was issued on', async () => {
            const { World, Cycle } = oneCredential();
            const issuing = World.Versions.find((v) => v.Label === '2026');
            if (issuing == null) throw new Error('no issuing version');
            issuing.ExpiryReminderLeadDays = '60';
            expect((await worker(World).Run(at('2029-09-16T00:00:00Z'))).RemindersSent).toBe(0);
            expect((await worker(World).Run(at('2029-10-16T00:00:00Z'))).RemindersSent).toBe(1);
            expect(Cycle.LastReminderLeadDays).toBe(60);
        });
    });

    it('the whole run twice in one hour does everything once', async () => {
        const { World } = oneCredential();
        const w = worker(World);
        const first = await w.Run(at('2029-12-16T10:05:00Z'));
        const second = await w.Run(at('2029-12-16T10:35:00Z'));
        expect(first).toEqual({ CyclesOpened: 1, RenewalsCreated: 1, RenewalsRepaired: 0, CarriedForward: 2, Expired: 1, RemindersSent: 0 });
        expect(second).toEqual({ CyclesOpened: 0, RenewalsCreated: 0, RenewalsRepaired: 0, CarriedForward: 0, Expired: 0, RemindersSent: 0 });
        expect(World.Applications).toHaveLength(1);
        expect(new Set(World.Notifications).size).toBe(World.Notifications.length);
    });

    it('an interruption after a cycle opened (the seam throws) stops the pass; the next pass creates the renewal as a repair', async () => {
        const { World, Cycle } = oneCredential();
        const opened: string[] = [];
        const interrupted = worker(World, {
            AfterCycleOpened: async (cycleID) => {
                opened.push(cycleID);
                throw new Error('server stopped');
            },
        });
        await expect(interrupted.Run(at('2029-06-20T00:00:00Z'))).rejects.toThrow('server stopped');
        expect(opened).toEqual([Cycle.ID]);
        expect(Cycle.Status).toBe('Open');
        expect(World.Applications).toHaveLength(0);
        const next = await worker(World).Run(at('2029-06-20T01:00:00Z'));
        expect(next.CyclesOpened).toBe(0);
        expect(next.RenewalsRepaired).toBe(1);
        expect(next.RenewalsCreated).toBe(0);
        expect(World.Applications).toHaveLength(1);
        expect(World.Notifications.filter((n) => n.startsWith('cycle-opened:'))).toHaveLength(1);
    });

    it('with no Active version the cycle stays open with no application, and a version activated later gets the renewal', async () => {
        const { World, Version, Cycle } = oneCredential();
        Version.Status = 'Retired';
        const counts = await worker(World).Run(at('2029-07-01T00:00:00Z'));
        expect(counts.CyclesOpened).toBe(1);
        expect(counts.RenewalsCreated + counts.RenewalsRepaired).toBe(0);
        expect(Cycle.Status).toBe('Open');
        expect(World.Applications).toHaveLength(0);
        const later = World.AddVersion(PROGRAM, '2030', 'Active', '2029-07-02T00:00:00Z');
        const repaired = await worker(World).Run(at('2029-07-02T01:00:00Z'));
        expect(repaired.RenewalsRepaired).toBe(1);
        expect(World.Applications[0].ProgramVersionID).toBe(later.ID);
    });

    it('creates the renewal on the most recently activated Active version', async () => {
        const { World } = oneCredential();
        const newer = World.AddVersion(PROGRAM, '2029b', 'Active', '2029-03-01T00:00:00Z');
        await worker(World).Run(at('2029-07-01T00:00:00Z'));
        expect(World.Applications[0].ProgramVersionID).toBe(newer.ID);
    });

    it('never touches a suspended or a revoked credential', async () => {
        for (const status of ['Suspended', 'Revoked'] as const) {
            const { World, Credential, Cycle } = oneCredential({ Status: status });
            const counts = await worker(World).Run(at('2030-06-01T00:00:00Z'));
            expect(counts).toEqual({ CyclesOpened: 0, RenewalsCreated: 0, RenewalsRepaired: 0, CarriedForward: 0, Expired: 0, RemindersSent: 0 });
            expect(Credential.Status).toBe(status);
            expect(Cycle.Status).toBe('Pending');
            expect(World.Units).toEqual([]);
            expect(World.Notifications).toEqual([]);
        }
    });

    it('re-reads under the locks: a credential suspended after it was listed is skipped', async () => {
        const { World, Credential, Cycle } = oneCredential();
        const counts = await worker(World, {
            WhileHoldingLocks: async () => {
                Credential.Status = 'Suspended';
            },
        }).Run(at('2029-07-01T00:00:00Z'));
        expect(counts.CyclesOpened).toBe(0);
        expect(Cycle.Status).toBe('Pending');
    });

    it('a lead time longer than the term opens the window the day after issue', async () => {
        const world = new MemoryRenewalWorld();
        world.AddVersion(PROGRAM, '2026', 'Active', '2026-01-01T00:00:00Z');
        const { Cycle } = world.Issue({ ProgramID: PROGRAM, IssuedOn: '2026-12-15T00:00:00Z', TermMonths: 3, LeadDays: 400 });
        expect(Cycle.WindowOpensOn.toISOString()).toBe('2026-12-16T00:00:00.000Z');
        expect((await worker(world).Run(at('2026-12-15T23:00:00Z'))).CyclesOpened).toBe(0);
        expect((await worker(world).Run(at('2026-12-16T00:30:00Z'))).CyclesOpened).toBe(1);
    });

    it('limits every step to the seam list of credentials', async () => {
        const { World, Credential } = oneCredential();
        const other = World.Issue({ ProgramID: PROGRAM, IssuedOn: '2026-12-15T00:00:00Z' });
        const counts = await worker(World, { OnlyCredentialIDs: [Credential.ID] }).Run(at('2029-12-16T00:00:00Z'));
        expect(counts.CyclesOpened).toBe(1);
        expect(counts.Expired).toBe(1);
        expect(other.Credential.Status).toBe('Active');
        expect(other.Cycle.Status).toBe('Pending');
    });

    it('a unit that fails is logged and does not stop the other credentials', async () => {
        const { World, Credential } = oneCredential();
        const other = World.Issue({ ProgramID: PROGRAM, IssuedOn: '2026-12-15T00:00:00Z' });
        const counts = await worker(World, {
            WhileHoldingLocks: async (_step, credentialID) => {
                if (UUIDsEqual(credentialID, Credential.ID)) throw new Error('lock timeout');
            },
        }).Run(at('2029-07-01T00:00:00Z'));
        expect(counts.CyclesOpened).toBe(1);
        expect(other.Cycle.Status).toBe('Open');
    });
});

describe('SweepClaimRules', () => {
    const now = at('2029-07-01T10:20:00Z');
    it('names the slot by the UTC hour', () => {
        expect(SweepClaimRules.Slot(at('2029-07-01T10:59:59.999Z'))).toBe('2029-07-01T10');
        expect(SweepClaimRules.Slot(at('2029-07-01T00:00:00Z'))).toBe('2029-07-01T00');
    });
    it('inserts a claim when the slot has none', () => {
        expect(SweepClaimRules.Decide(null, now)).toBe('Insert');
    });
    it('holds off while another claim is running or has finished', () => {
        expect(SweepClaimRules.Decide({ StartedAt: at('2029-07-01T10:00:00Z'), FinishedAt: null, Outcome: null }, now)).toBe('Held');
        expect(SweepClaimRules.Decide({ StartedAt: at('2029-07-01T09:00:00Z'), FinishedAt: at('2029-07-01T09:01:00Z'), Outcome: 'done' }, now)).toBe('Held');
    });
    it('takes over a claim older than 30 minutes with no FinishedAt, once', () => {
        const stale = { StartedAt: at('2029-07-01T09:49:00Z'), FinishedAt: null, Outcome: null };
        expect(SweepClaimRules.Decide(stale, now)).toBe('TakeOver');
        expect(SweepClaimRules.Decide({ ...stale, StartedAt: at('2029-07-01T09:51:00Z') }, now)).toBe('Held');
        expect(SweepClaimRules.Decide({ ...stale, Outcome: SweepClaimRules.TakenOverOutcome }, now)).toBe('Held');
    });
    it('the slot repeats nothing an hour later: a new hour is a new slot', () => {
        expect(SweepClaimRules.Slot(new Date(now.getTime() + DAY / 24))).toBe('2029-07-01T11');
    });
});
