import { describe, it, expect, beforeEach } from 'vitest';
import {
    ApplicationEvents,
    ApplicationEventsWorker,
    IsRedispatchCandidate,
    type ApplicationEventsData,
    type ApplicationSubmittedHandler,
    type DispatchApplicationPatch,
    type DispatchApplicationRecord,
    type RedispatchCandidate,
} from '../events/ApplicationEvents.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import type { TaskGraphSubmitRequest } from '@memberjunction/ai-core-plus';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { MakeUser } from './support/TestDoubles.js';

function gate(): { Promise: Promise<void>; Open: () => void } {
    let open!: () => void;
    const PromiseObj = new Promise<void>((resolve) => {
        open = resolve;
    });
    return { Promise: PromiseObj, Open: open };
}

class MemoryEventsData implements ApplicationEventsData {
    public readonly Apps = new Map<string, DispatchApplicationRecord>();
    /** When dispatch switched to the durable step; null keeps the sweep in full mode. */
    public Switched: Date | null = null;
    /** Lower-cased IDs whose dispatch step graph is still live. */
    public readonly LiveSteps = new Set<string>();
    private lockChain: Promise<void> = Promise.resolve();

    public AddSubmitted(id = 'APP-1', overrides: Partial<DispatchApplicationRecord> = {}): DispatchApplicationRecord {
        const rec: DispatchApplicationRecord = {
            ID: id,
            SubjectID: 'SUB-1',
            ProgramVersionID: 'VER-1',
            SubmittedAt: new Date('2026-11-17T12:00:00Z'),
            SubmissionDispatchedAt: null,
            SubmissionDispatchClaimID: null,
            SubmissionDispatchClaimedAt: null,
            SubmissionDispatchAttempts: 0,
            SubmissionDispatchNote: null,
            ...overrides,
        };
        this.Apps.set(id, rec);
        return rec;
    }

    public async UnderApplicationLock<T>(
        applicationID: string,
        work: (scope: {
            Read(): Promise<DispatchApplicationRecord | null>;
            Save(patch: DispatchApplicationPatch): Promise<void>;
        }) => Promise<T>,
    ): Promise<T> {
        const prev = this.lockChain;
        let release!: () => void;
        this.lockChain = new Promise<void>((r) => {
            release = r;
        });
        await prev;
        try {
            return await work({
                Read: async () => {
                    const row = this.Apps.get(applicationID);
                    return row ? { ...row } : null;
                },
                Save: async (patch) => {
                    const current = this.Apps.get(applicationID);
                    if (!current) throw new Error(`Missing app ${applicationID}`);
                    this.Apps.set(applicationID, { ...current, ...patch });
                },
            });
        } finally {
            release();
        }
    }

    public async FindPendingRedispatch(
        staleBefore: Date,
        maxAttempts: number,
        onlyApplicationIDs: readonly string[] | null,
        submittedBefore: Date | null,
    ): Promise<RedispatchCandidate[]> {
        const rows: RedispatchCandidate[] = [];
        for (const app of this.Apps.values()) {
            if (onlyApplicationIDs != null && !onlyApplicationIDs.includes(app.ID)) continue;
            if (submittedBefore != null && (app.SubmittedAt == null || app.SubmittedAt.getTime() >= submittedBefore.getTime())) continue;
            if (app.SubmittedAt != null && IsRedispatchCandidate(app, staleBefore, maxAttempts)) rows.push({ ID: app.ID, SubmittedAt: app.SubmittedAt });
        }
        return rows;
    }

    public async LiveDispatchSteps(applicationIDs: readonly string[]): Promise<Set<string>> {
        return new Set(applicationIDs.map((id) => id.toLowerCase()).filter((id) => this.LiveSteps.has(id)));
    }

    public async SwitchedAt(): Promise<Date | null> {
        return this.Switched;
    }
}

describe('ApplicationEventsWorker', () => {
    let data: MemoryEventsData;
    let clockNow: Date;
    let claimCounter: number;
    let subscribers: Array<{ Name: string; Handler: ApplicationSubmittedHandler }>;
    let seams: { InHandler?: () => Promise<void>; Now: () => Date };
    let worker: ApplicationEventsWorker;

    beforeEach(() => {
        data = new MemoryEventsData();
        clockNow = new Date('2026-11-17T12:00:00Z');
        claimCounter = 0;
        subscribers = [];
        seams = { Now: () => clockNow };
        worker = new ApplicationEventsWorker(
            data,
            () => subscribers,
            { MaxAttempts: ApplicationEvents.MaxAttempts, ClaimStaleAfterMinutes: ApplicationEvents.ClaimStaleAfterMinutes, StepLeaseSeconds: ApplicationEvents.StepLeaseSeconds },
            () => `CLAIM-${++claimCounter}`,
            seams,
        );
    });

    it('claims, runs handlers once, sets SubmissionDispatchedAt and clears claim', async () => {
        data.AddSubmitted('APP-1');
        const received: string[] = [];
        subscribers.push({
            Name: 'test-sub',
            Handler: async (e) => {
                received.push(e.ApplicationID);
            },
        });

        const res = await worker.Dispatch('APP-1');
        expect(res).toBe('Dispatched');
        expect(received).toEqual(['APP-1']);
        const stored = data.Apps.get('APP-1')!;
        expect(stored.SubmissionDispatchedAt).not.toBeNull();
        expect(stored.SubmissionDispatchClaimID).toBeNull();
        expect(stored.SubmissionDispatchClaimedAt).toBeNull();
        expect(stored.SubmissionDispatchAttempts).toBe(1);
    });

    it('returns Busy when a second Dispatch or Redispatch runs while a live claim holds', async () => {
        data.AddSubmitted('APP-1');
        const entered = gate();
        const release = gate();
        let runs = 0;
        subscribers.push({
            Name: 'slow',
            Handler: async () => {
                runs++;
                entered.Open();
                await release.Promise;
            },
        });

        const first = worker.Dispatch('APP-1');
        await entered.Promise;

        expect(await worker.Dispatch('APP-1')).toBe('Busy');
        expect(await worker.Redispatch()).toBe(0);

        release.Open();
        expect(await first).toBe('Dispatched');
        expect(runs).toBe(1);
    });

    it('retries a failing handler up to 5 times, then sets SubmissionDispatchNote and stops', async () => {
        data.AddSubmitted('APP-1');
        let calls = 0;
        subscribers.push({
            Name: 'always-fails',
            Handler: async () => {
                calls++;
                throw new Error('boom');
            },
        });

        for (let i = 1; i <= 5; i++) {
            const res = await worker.Dispatch('APP-1');
            expect(res).toBe('Failed');
            expect(data.Apps.get('APP-1')!.SubmissionDispatchAttempts).toBe(i);
            expect(data.Apps.get('APP-1')!.SubmissionDispatchedAt).toBeNull();
        }
        expect(calls).toBe(5);
        expect(data.Apps.get('APP-1')!.SubmissionDispatchNote).toBe(
            'Follow-up work for this submission could not be started. Tell your administrator.',
        );
        expect(await worker.Dispatch('APP-1')).toBe('GaveUp');
        expect(await worker.Redispatch()).toBe(0);
    });

    it('reclaims a stale claim after ClaimStaleAfterMinutes and discards the stale worker write', async () => {
        data.AddSubmitted('APP-1');
        const entered = gate();
        const release = gate();
        let calls = 0;
        subscribers.push({
            Name: 'reclaim',
            Handler: async () => {
                calls++;
                if (calls === 1) {
                    entered.Open();
                    await release.Promise;
                }
            },
        });

        const first = worker.Dispatch('APP-1');
        await entered.Promise;

        clockNow = new Date(clockNow.getTime() + 16 * 60_000);
        expect(await worker.Redispatch()).toBe(1);
        expect(data.Apps.get('APP-1')!.SubmissionDispatchedAt).not.toBeNull();

        release.Open();
        expect(await first).toBe('Busy');
        expect(calls).toBe(2);
    });

    it('a crash during the final attempt still gets the gave-up note from the next Redispatch once the claim is stale', async () => {
        data.AddSubmitted('APP-1', { SubmissionDispatchAttempts: 4 });
        const entered = gate();
        subscribers.push({
            Name: 'crashes',
            Handler: async () => {
                entered.Open();
                await new Promise<void>(() => undefined);
            },
        });
        void worker.Dispatch('APP-1');
        await entered.Promise;
        expect(data.Apps.get('APP-1')!.SubmissionDispatchAttempts).toBe(5);
        expect(data.Apps.get('APP-1')!.SubmissionDispatchClaimID).not.toBeNull();
        subscribers.length = 0;

        expect(await worker.Redispatch()).toBe(0);
        clockNow = new Date(clockNow.getTime() + (ApplicationEvents.ClaimStaleAfterMinutes + 1) * 60_000);
        expect(await worker.Redispatch()).toBe(1);
        const stored = data.Apps.get('APP-1')!;
        expect(stored.SubmissionDispatchNote).toBe('Follow-up work for this submission could not be started. Tell your administrator.');
        expect(stored.SubmissionDispatchClaimID).toBeNull();
        expect(stored.SubmissionDispatchedAt).toBeNull();
        expect(await data.FindPendingRedispatch(new Date(clockNow.getTime() - 15 * 60_000), ApplicationEvents.MaxAttempts, null, null)).toEqual([]);
        expect(await worker.Redispatch()).toBe(0);
    });

    it('a row at the cap with no claim and no note is selected once so the note is written', async () => {
        data.AddSubmitted('APP-1', { SubmissionDispatchAttempts: 5 });
        expect(await worker.Redispatch()).toBe(1);
        expect(data.Apps.get('APP-1')!.SubmissionDispatchNote).not.toBeNull();
        expect(await worker.Redispatch()).toBe(0);
    });

    it('never redispatches an imported historical application (its rows refuse every update)', async () => {
        data.AddSubmitted('APP-H', { IsHistorical: true });
        expect(await worker.Redispatch()).toBe(0);
        expect(data.Apps.get('APP-H')!.SubmissionDispatchAttempts).toBe(0);
    });

    it('resumes its own claim once the step lease lapsed, and still yields to another dispatch', async () => {
        // An attempt that died after claiming: the claim is live (well inside the stale window), not dispatched.
        data.AddSubmitted('APP-1', { SubmissionDispatchClaimID: 'DISPATCH-A', SubmissionDispatchClaimedAt: clockNow, SubmissionDispatchAttempts: 1 });
        let runs = 0;
        subscribers.push({ Name: 'count', Handler: async () => { runs++; } });
        clockNow = new Date(clockNow.getTime() + (ApplicationEvents.StepLeaseSeconds + 1) * 1000);

        expect(await worker.Dispatch('APP-1', 'DISPATCH-B')).toBe('Busy');
        expect(runs).toBe(0);

        expect(await worker.Dispatch('APP-1', 'DISPATCH-A')).toBe('Dispatched');
        expect(runs).toBe(1);
        expect(data.Apps.get('APP-1')!.SubmissionDispatchAttempts).toBe(2);
        expect(await worker.Dispatch('APP-1', 'DISPATCH-A')).toBe('Busy');
        expect(runs).toBe(1);
    });

    it('after the switch, the sweep drains only applications submitted before it', async () => {
        data.Switched = new Date('2026-11-17T12:30:00Z');
        data.AddSubmitted('PRE', { SubmittedAt: new Date('2026-11-17T12:00:00Z') });
        data.AddSubmitted('POST', { SubmittedAt: new Date('2026-11-17T13:00:00Z') });
        const received: string[] = [];
        subscribers.push({ Name: 'record', Handler: async (e) => { received.push(e.ApplicationID); } });

        await worker.Redispatch();
        expect(received).toEqual(['PRE']);
        expect(data.Apps.get('POST')!.SubmissionDispatchedAt).toBeNull();

        // Drained once: a second sweep finds nothing to do.
        await worker.Redispatch();
        expect(received).toEqual(['PRE']);
    });

    it('two executions of one dispatch step with the same dispatch ID run the subscribers once and count one attempt', async () => {
        data.AddSubmitted('APP-1');
        const entered = gate();
        const release = gate();
        let runs = 0;
        subscribers.push({
            Name: 'slow',
            Handler: async () => {
                runs++;
                entered.Open();
                await release.Promise;
            },
        });

        const first = worker.Dispatch('APP-1', 'DISPATCH-A');
        await entered.Promise;
        // The duplicate run arrives while the first still holds the claim, inside the step's lease.
        clockNow = new Date(clockNow.getTime() + 30_000);
        expect(await worker.Dispatch('APP-1', 'DISPATCH-A')).toBe('Busy');
        expect(data.Apps.get('APP-1')!.SubmissionDispatchAttempts).toBe(1);
        release.Open();
        expect(await first).toBe('Dispatched');
        expect(runs).toBe(1);
        expect(data.Apps.get('APP-1')!.SubmissionDispatchAttempts).toBe(1);
    });

    it('after the switch, the safety net dispatches a later application whose step ended with attempts left, once it is past the grace', async () => {
        data.Switched = new Date('2026-11-17T11:00:00Z');
        // The step used its fast retries within seconds and failed; attempts are left and no step graph is live.
        data.AddSubmitted('POST', { SubmittedAt: new Date('2026-11-17T11:55:00Z'), SubmissionDispatchAttempts: ApplicationEvents.StepRetryCount + 1 });
        const received: string[] = [];
        subscribers.push({ Name: 'record', Handler: async (e) => { received.push(e.ApplicationID); } });

        // Inside the grace: left to its step.
        expect(await worker.Redispatch()).toBe(0);
        clockNow = new Date('2026-11-17T12:10:00Z');
        expect(await worker.Redispatch()).toBe(1);
        expect(received).toEqual(['POST']);
        expect(data.Apps.get('POST')!.SubmissionDispatchedAt).not.toBeNull();
        expect(await worker.Redispatch()).toBe(0);
    });

    it('after the switch, the safety net leaves an application whose dispatch step is still live', async () => {
        data.Switched = new Date('2026-11-17T11:00:00Z');
        data.AddSubmitted('POST', { SubmittedAt: new Date('2026-11-17T11:30:00Z') });
        data.LiveSteps.add('post');
        let runs = 0;
        subscribers.push({ Name: 'count', Handler: async () => { runs++; } });

        expect(await worker.Redispatch()).toBe(0);
        expect(runs).toBe(0);
        data.LiveSteps.clear();
        expect(await worker.Redispatch()).toBe(1);
        expect(runs).toBe(1);
    });

    it('after the switch, the safety net takes an application a pre-switch server submitted with no step', async () => {
        data.Switched = new Date('2026-11-17T11:00:00Z');
        // Written after the marker by a server still on the old code: no step, no attempt.
        data.AddSubmitted('STRANDED', { SubmittedAt: new Date('2026-11-17T11:20:00Z') });
        const received: string[] = [];
        subscribers.push({ Name: 'record', Handler: async (e) => { received.push(e.ApplicationID); } });

        await worker.Redispatch();
        expect(received).toEqual(['STRANDED']);
    });
});

describe('ApplicationEvents.EnqueueDispatch', () => {
    it('leaves the safety net attempts: the step retries fewer times than MaxAttempts - 1', async () => {
        const requests: TaskGraphSubmitRequest[] = [];
        DurableSteps.Seams.Submit = async (request) => {
            requests.push(request);
            return { Success: true, ParentTaskID: 'PARENT-1' };
        };
        DurableSteps.Seams.SystemUser = () => MakeUser('SYSTEM');
        try {
            await ApplicationEvents.EnqueueDispatch({ Provider: new EntitiesOnlyProvider([]) }, 'APP-1');
        } finally {
            delete DurableSteps.Seams.Submit;
            delete DurableSteps.Seams.SystemUser;
        }
        const node = requests[0].Spec.tasks[0];
        expect(requests[0].Spec.workflowName).toBe('Credentialing dispatch submission APP-1');
        expect(node.policy?.retryCount).toBe(ApplicationEvents.StepRetryCount);
        expect(ApplicationEvents.StepRetryCount).toBeLessThan(ApplicationEvents.MaxAttempts - 1);
    });
});
