import { describe, expect, it } from 'vitest';
import { MintVerificationToken } from '../decisions/CredentialSupport.js';
import { afterEach } from 'vitest';
import { LETTER_COMPLETION_DELAY_MINUTES, LETTER_STEP_RETRY_COUNT, SignAndIssue, type LetterOutcome, type LetterSteps, type LetterSweepData, type PendingLetter } from '../decisions/SignAndIssue.js';
import { UUIDsEqual } from '@memberjunction/global';

/** An in-memory decision and store: what the letter steps do to them. */
class LetterWorld {
    public Recorded: { FileID: string; Hash: string } | null = null;
    public Stored = new Set<string>();
    public Renders = 0;
    private next = 0;

    public Steps(between?: () => Promise<void>): LetterSteps {
        return {
            Needed: async () => this.Recorded == null,
            Render: async () => {
                this.Renders++;
                return Buffer.from('%PDF-1.3 letter');
            },
            Put: async () => {
                const id = `file-${++this.next}`;
                this.Stored.add(id);
                return id;
            },
            AfterPut: async () => {
                await between?.();
            },
            Record: async (fileID, hash) => {
                if (this.Recorded != null) {
                    return false;
                }
                this.Recorded = { FileID: fileID, Hash: hash };
                return true;
            },
            Remove: async (fileID) => {
                this.Stored.delete(fileID);
            },
        };
    }
}

describe('SignAndIssue.PlanIssue', () => {
    it('issues a credential for an approved first application', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: false, CredentialStatus: null })).toEqual({ Kind: 'Issue' });
    });

    it('issues nothing for a denied or deferred first application', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Denied', IsRenewal: false, CredentialStatus: null })).toEqual({ Kind: 'Nothing' });
        expect(SignAndIssue.PlanIssue({ Outcome: 'Deferred', IsRenewal: false, CredentialStatus: null })).toEqual({ Kind: 'Nothing' });
    });

    it('renews (updates, never inserts) an active or suspended credential, keeping its status', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: true, CredentialStatus: 'Active' })).toEqual({ Kind: 'Renew', NewStatus: 'Active', RecordStatusChange: false, Reason: null });
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: true, CredentialStatus: 'Suspended' })).toEqual({ Kind: 'Renew', NewStatus: 'Suspended', RecordStatusChange: false, Reason: null });
    });

    it('reinstates an expired credential by its approved renewal, with a status change', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: true, CredentialStatus: 'Expired' })).toEqual({
            Kind: 'Renew',
            NewStatus: 'Active',
            RecordStatusChange: true,
            Reason: 'Renewal approved.',
        });
    });

    it('refuses to sign a renewal of a revoked credential', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: true, CredentialStatus: 'Revoked' })).toEqual({ Kind: 'Refuse', Reason: 'A revoked credential cannot be renewed.' });
    });

    it('closes the cycle of a denied or deferred renewal and touches no credential', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Denied', IsRenewal: true, CredentialStatus: 'Active' })).toEqual({ Kind: 'CloseCycle' });
        expect(SignAndIssue.PlanIssue({ Outcome: 'Deferred', IsRenewal: true, CredentialStatus: 'Expired' })).toEqual({ Kind: 'CloseCycle' });
    });

    it('issues nothing for follow-up applications even when approved', () => {
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: false, CredentialStatus: 'Active', Kind: 'Monitoring Report' })).toEqual({ Kind: 'Nothing' });
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: false, CredentialStatus: 'Active', Kind: 'Interim Report' })).toEqual({ Kind: 'Nothing' });
        expect(SignAndIssue.PlanIssue({ Outcome: 'Approved', IsRenewal: false, CredentialStatus: 'Active', Kind: 'Substantive Change' })).toEqual({ Kind: 'Nothing' });
    });
});

describe('SignAndIssue.StoreLetter', () => {
    it('stores and records one letter with its SHA-256', async () => {
        const world = new LetterWorld();
        expect(await SignAndIssue.StoreLetter(world.Steps())).toBe('Recorded');
        expect(world.Stored.size).toBe(1);
        expect(world.Recorded?.Hash).toBe(SignAndIssue.Hash(Buffer.from('%PDF-1.3 letter')));
        expect(world.Recorded?.Hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('is idempotent: a second completion renders and stores nothing', async () => {
        const world = new LetterWorld();
        await SignAndIssue.StoreLetter(world.Steps());
        expect(await SignAndIssue.StoreLetter(world.Steps())).toBe('AlreadyRecorded');
        expect(world.Renders).toBe(1);
        expect(world.Stored.size).toBe(1);
    });

    it('keeps exactly one file when two writers race, removing the loser\'s', async () => {
        const world = new LetterWorld();
        let second: Promise<string> | null = null;
        const first = SignAndIssue.StoreLetter(
            world.Steps(async () => {
                second = SignAndIssue.StoreLetter(world.Steps());
                await second;
            }),
        );
        expect(await first).toBe('AlreadyRecorded');
        expect(await second).toBe('Recorded');
        expect(world.Stored.size).toBe(1);
        expect([...world.Stored][0]).toBe(world.Recorded?.FileID);
    });
});

describe('MintVerificationToken', () => {
    it('mints 64-character hex tokens that are distinct across calls', () => {
        const a = MintVerificationToken();
        const b = MintVerificationToken();
        expect(a).toMatch(/^[0-9a-f]{64}$/);
        expect(b).toMatch(/^[0-9a-f]{64}$/);
        expect(a).not.toBe(b);
    });
});


/** An in-memory letter sweep: decisions owed a letter, the live letter steps, and what the sweep stored. */
class LetterSweepWorld implements LetterSweepData {
    public Switched: Date | null = null;
    public Owed: PendingLetter[] = [];
    public readonly Live = new Set<string>();
    public readonly StoredFor: string[] = [];

    public async SwitchedAt(): Promise<Date | null> {
        return this.Switched;
    }
    public async Pending(signedBefore: Date): Promise<PendingLetter[]> {
        return this.Owed.filter((d) => d.SignedAt.getTime() < signedBefore.getTime());
    }
    public async LiveSteps(decisionIDs: readonly string[]): Promise<Set<string>> {
        return new Set(decisionIDs.map((id) => id.toLowerCase()).filter((id) => this.Live.has(id)));
    }
    public async Store(decisionID: string): Promise<LetterOutcome> {
        this.StoredFor.push(decisionID);
        this.Owed = this.Owed.filter((d) => !UUIDsEqual(d.ID, decisionID));
        return 'Recorded';
    }
    public async RemoveOrphans(): Promise<void> {}
}

describe('SignAndIssue.CompleteLettersWith (the drain and its safety net)', () => {
    const now = new Date('2026-11-24T12:00:00Z');
    const minutesAgo = (m: number): Date => new Date(now.getTime() - m * 60_000);

    afterEach(() => {
        delete SignAndIssue.Seams.Now;
    });

    it('stores the letter of a post-switch decision whose letter step ended without one, once past the delay', async () => {
        SignAndIssue.Seams.Now = () => now;
        const world = new LetterSweepWorld();
        world.Switched = minutesAgo(120);
        world.Owed = [
            { ID: 'FAILED-STEP', SignedAt: minutesAgo(LETTER_COMPLETION_DELAY_MINUTES + 5) },
            { ID: 'FRESH', SignedAt: minutesAgo(1) },
        ];
        expect(await SignAndIssue.CompleteLettersWith(world)).toBe(1);
        expect(world.StoredFor).toEqual(['FAILED-STEP']);
    });

    it('leaves a post-switch decision whose letter step is still live', async () => {
        SignAndIssue.Seams.Now = () => now;
        const world = new LetterSweepWorld();
        world.Switched = minutesAgo(120);
        world.Owed = [{ ID: 'RETRYING', SignedAt: minutesAgo(30) }];
        world.Live.add('retrying');
        expect(await SignAndIssue.CompleteLettersWith(world)).toBe(0);
        expect(world.StoredFor).toEqual([]);
    });

    it('still drains a pre-switch decision, and takes a post-marker one an old server signed with no step', async () => {
        SignAndIssue.Seams.Now = () => now;
        const world = new LetterSweepWorld();
        world.Switched = minutesAgo(60);
        world.Owed = [
            { ID: 'PRE', SignedAt: minutesAgo(90) },
            { ID: 'STRANDED', SignedAt: minutesAgo(45) },
        ];
        expect(await SignAndIssue.CompleteLettersWith(world)).toBe(2);
        expect(world.StoredFor.sort()).toEqual(['PRE', 'STRANDED']);
        expect(await SignAndIssue.CompleteLettersWith(world)).toBe(0);
    });

    it('gives the letter step more than the default two retries', () => {
        expect(LETTER_STEP_RETRY_COUNT).toBeGreaterThan(2);
    });
});
