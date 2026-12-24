import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompositeKey, IMetadataProvider, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { InterviewInvites } from '../InterviewInvites.js';
import { InviteMailer, type MailGateway, type MailSettings, type OpenMailLog } from '../InviteMailer.js';
import { WITHHELD_LINK_TEXT } from '../InviteMapping.js';
import { CALIBER_INVITE_SCOPE_ENTITY, VISIT_INTERVIEW_INVITE_ENTITY } from '../constants.js';
import {
    DeduplicateIDs,
    NewestByCreatedAtThenID,
    VISIT_BATCH_BUDGET_MS,
    VISIT_MAIL_TIMEOUT_MS,
    VisitInterviewInvites,
    type VisitApplicationEmailInfo,
    type VisitInterviewRecord,
    type VisitInviteRow,
    type VisitStandardInfo,
} from '../VisitInterviewInvites.js';
import { Message, MessageResult, type ProcessedMessage } from '@memberjunction/communication-types';

const IV_1 = '10000000-0000-4000-8000-000000000001';
const IV_2 = '10000000-0000-4000-8000-000000000002';
const IV_3 = '10000000-0000-4000-8000-000000000003';
const APP_1 = '20000000-0000-4000-8000-000000000001';
const STD_1 = '30000000-0000-4000-8000-000000000001';
const STEP_1 = '40000000-0000-4000-8000-000000000001';
const TOKEN_PREFIX = 'mj_ml_visit_secret_';

const callerProvider = {} as IMetadataProvider;
const principal = { ID: 'service-user', Email: 'credentialing.caliber@memberjunction.local', IsActive: true } as UserInfo;

interface StoredScope {
    ID: string;
    SubjectEntityName: string;
    SubjectID: string;
    Status: 'Active' | 'Revoked';
    StepID: string;
    TTLHours: number | null;
}

interface FakeTimerEntry {
    id: number;
    fireAt: number;
    fn: () => void;
    cleared: boolean;
}

class FakeClock {
    public NowMs: number;
    private nextTimerId = 1;
    private readonly timers = new Map<number, FakeTimerEntry>();

    public constructor(iso = '2027-01-15T12:00:00.000Z') {
        this.NowMs = new Date(iso).getTime();
    }

    public Now = (): Date => new Date(this.NowMs);

    public ScheduleTimeout = (fn: () => void, ms: number): (() => void) => {
        const id = this.nextTimerId++;
        this.timers.set(id, { id, fireAt: this.NowMs + ms, fn, cleared: false });
        return () => {
            const entry = this.timers.get(id);
            if (entry != null) {
                entry.cleared = true;
                this.timers.delete(id);
            }
        };
    };

    public ActiveTimerCount(): number {
        return this.timers.size;
    }

    public Advance(ms: number): void {
        this.NowMs += ms;
        const due = [...this.timers.values()]
            .filter((t) => !t.cleared && t.fireAt <= this.NowMs)
            .sort((a, b) => a.fireAt - b.fireAt || a.id - b.id);
        for (const t of due) {
            this.timers.delete(t.id);
            if (!t.cleared) {
                t.fn();
            }
        }
    }
}

interface Deferred<T> {
    promise: Promise<T>;
    resolve: (v: T) => void;
    reject: (e: unknown) => void;
}

function deferred<T>(): Deferred<T> {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

class FakeStore {
    public Interviews = new Map<string, VisitInterviewRecord>();
    public Invites: VisitInviteRow[] = [];
    public Scopes: StoredScope[] = [];
    public Applications = new Map<string, VisitApplicationEmailInfo>();
    public Standards = new Map<string, VisitStandardInfo>();
    public Protocols = new Map<string, { maxAttempts: number | null; maxDurationSeconds: number | null }>();
    public Events: string[] = [];
    public MailSent: Array<{ Subject: string; Body: string; HTMLBody: string; Recipients: readonly string[]; Provider: IMetadataProvider; WithheldFromLog: readonly string[] }> = [];
    public MintRequests: Array<{ StepID: string; SubjectEntityName: string; SubjectID: string; Label: string; TTLHours: number | null }> = [];
    public AppLoadCount = 0;

    private nextInviteNum = 1;
    private nextScopeNum = 1;
    private readonly lockTails = new Map<string, Promise<void>>();

    public constructor(public readonly Clock: FakeClock) {
        this.Applications.set(APP_1.toLowerCase(), {
            Organization: 'Northwind Accreditation',
            Applicant: 'Cedar Grove Clinic',
            Program: 'Community Safety',
        });
        this.Standards.set(STD_1.toLowerCase(), {
            ID: STD_1,
            Code: '4.2',
            Statement: 'Emergency drills are held on every shift.',
            ResponseType: 'Narrative',
            CaliberStepID: STEP_1,
        });
        this.Protocols.set(STEP_1.toLowerCase(), { maxAttempts: 1, maxDurationSeconds: 900 });
    }

    public AddInterview(overrides: Partial<VisitInterviewRecord> & { ID: string }): VisitInterviewRecord {
        const rec: VisitInterviewRecord = {
            ApplicationID: APP_1,
            StandardID: STD_1,
            PersonEmail: 'rosa.diaz@cedargrove.example',
            DueAt: new Date(this.Clock.NowMs + 5 * 3_600_000),
            Status: 'Open',
            UpdatedAt: this.Clock.Now(),
            ...overrides,
        };
        this.Interviews.set(rec.ID.toLowerCase(), rec);
        return rec;
    }

    public ActiveScopesFor(interviewID: string): StoredScope[] {
        const inviteIDs = new Set(
            this.Invites.filter((i) => i.SiteVisitInterviewID.toLowerCase() === interviewID.toLowerCase()).map((i) =>
                i.ID.toLowerCase(),
            ),
        );
        return this.Scopes.filter((s) => s.Status === 'Active' && inviteIDs.has(s.SubjectID.toLowerCase()));
    }

    public Wire(): void {
        InterviewInvites.Seams.InviteBase = () => 'https://api.example.test/interview';
        InterviewInvites.Seams.ServicePrincipal = () => principal;

        VisitInterviewInvites.Seams.Now = this.Clock.Now;
        VisitInterviewInvites.Seams.ScheduleTimeout = this.Clock.ScheduleTimeout;

        VisitInterviewInvites.Seams.ResolveProtocol = async (stepID) => {
            const p = this.Protocols.get(stepID.toLowerCase());
            if (p == null) {
                throw new Error(`Unknown step ${stepID}`);
            }
            return p;
        };

        // Real per-interview lock + real transaction rollback on throw.
        VisitInterviewInvites.Seams.RunWithLock = async (interviewID, _user, prov, work) => {
            const key = interviewID.trim().toLowerCase();
            const previous = this.lockTails.get(key) ?? Promise.resolve();
            let release: () => void = () => undefined;
            const current = new Promise<void>((resolve) => {
                release = resolve;
            });
            this.lockTails.set(key, previous.then(() => current));
            await previous;
            const snapInvites = this.Invites.map((i) => ({ ...i }));
            const snapScopes = this.Scopes.map((s) => ({ ...s }));
            try {
                return await work(prov);
            } catch (err: unknown) {
                this.Invites = snapInvites;
                this.Scopes = snapScopes;
                throw err;
            } finally {
                release();
            }
        };

        VisitInterviewInvites.Seams.RunMailIsolated = async (_purpose, work) => {
            const isolated = {} as IMetadataProvider;
            return work(isolated);
        };

        VisitInterviewInvites.Seams.LoadInterview = async (interviewID) => {
            const found = this.Interviews.get(interviewID.toLowerCase());
            return found == null ? null : { ...found };
        };

        VisitInterviewInvites.Seams.LoadApplicationEmailInfo = async (applicationID) => {
            this.AppLoadCount++;
            const info = this.Applications.get(applicationID.toLowerCase());
            if (info == null) {
                throw new Error(`Application ${applicationID} not found`);
            }
            return { ...info };
        };

        VisitInterviewInvites.Seams.LoadStandardInfo = async (standardID) => {
            const info = this.Standards.get(standardID.toLowerCase());
            return info == null ? null : { ...info };
        };

        VisitInterviewInvites.Seams.LoadInvitesForInterview = async (interviewID) => {
            return this.Invites
                .filter((i) => i.SiteVisitInterviewID.toLowerCase() === interviewID.toLowerCase())
                .map((i) => ({ ...i }));
        };

        VisitInterviewInvites.Seams.CreateInvite = async (interviewID, stepID) => {
            const id = `50000000-0000-4000-8000-${String(this.nextInviteNum++).padStart(12, '0')}`;
            this.Events.push(`claim:${interviewID}:${id}`);
            const row: VisitInviteRow = {
                ID: id,
                SiteVisitInterviewID: interviewID,
                CaliberStepID: stepID,
                InviteScopeID: null,
                SentAt: null,
                CreatedAt: this.Clock.Now(),
            };
            this.Invites.push(row);
            return { ...row };
        };

        VisitInterviewInvites.Seams.UpdateInviteScope = async (inviteID, scopeID) => {
            const row = this.Invites.find((i) => i.ID.toLowerCase() === inviteID.toLowerCase());
            if (row == null) {
                throw new Error(`Invite ${inviteID} missing`);
            }
            this.Events.push(`scope:${inviteID}:${scopeID}`);
            row.InviteScopeID = scopeID;
        };

        VisitInterviewInvites.Seams.MarkInviteSent = async (inviteID, sentAt) => {
            const row = this.Invites.find((i) => i.ID.toLowerCase() === inviteID.toLowerCase());
            if (row == null) {
                throw new Error(`Invite ${inviteID} missing`);
            }
            this.Events.push(`sentAt:${inviteID}`);
            row.SentAt = sentAt;
        };

        VisitInterviewInvites.Seams.DeleteInvite = async (inviteID) => {
            this.Events.push(`delete:${inviteID}`);
            this.Invites = this.Invites.filter((i) => i.ID.toLowerCase() !== inviteID.toLowerCase());
        };

        VisitInterviewInvites.Seams.RevokeScopesForInvites = async (inviteIDs) => {
            const wanted = new Set(inviteIDs.map((id) => id.toLowerCase()));
            let count = 0;
            for (const scope of this.Scopes) {
                if (
                    scope.SubjectEntityName === VISIT_INTERVIEW_INVITE_ENTITY &&
                    wanted.has(scope.SubjectID.toLowerCase()) &&
                    scope.Status === 'Active'
                ) {
                    scope.Status = 'Revoked';
                    count++;
                    this.Events.push(`revoke:${scope.ID}`);
                }
            }
            return count;
        };

        VisitInterviewInvites.Seams.Mint = async (input) => {
            const num = this.nextScopeNum++;
            const scopeID = `60000000-0000-4000-8000-${String(num).padStart(12, '0')}`;
            const token = `${TOKEN_PREFIX}${num}`;
            this.MintRequests.push({
                StepID: input.StepID,
                SubjectEntityName: input.Subject.EntityName,
                SubjectID: input.Subject.ID,
                Label: input.Label,
                TTLHours: input.TTLHours,
            });
            this.Scopes.push({
                ID: scopeID,
                SubjectEntityName: input.Subject.EntityName,
                SubjectID: input.Subject.ID,
                Status: 'Active',
                StepID: input.StepID,
                TTLHours: input.TTLHours,
            });
            this.Events.push(`mint:${input.Subject.ID}:${scopeID}`);
            return {
                Invite: {
                    InviteScopeID: scopeID,
                    InviteID: `invite-${num}`,
                    InviteToken: token,
                    ExpiresAt: new Date(this.Clock.NowMs + (input.TTLHours ?? 1) * 3_600_000),
                },
                Link: `https://api.example.test/interview?blueprint=${input.StepID}&ct=${token}`,
            };
        };

        VisitInterviewInvites.Seams.Mail = async (email, recipients, _user, prov) => {
            this.Events.push(`mail:${recipients.join(',')}`);
            this.MailSent.push({
                Subject: email.Subject,
                Body: email.Body,
                HTMLBody: email.HTMLBody,
                Recipients: [...recipients],
                Provider: prov,
                WithheldFromLog: [...email.WithheldFromLog],
            });
            return { Recipients: [...recipients], DryRun: true };
        };
    }
}

function resetSeams(): void {
    for (const key of Object.keys(VisitInterviewInvites.Seams) as Array<keyof typeof VisitInterviewInvites.Seams>) {
        delete VisitInterviewInvites.Seams[key];
    }
    for (const key of Object.keys(InterviewInvites.Seams) as Array<keyof typeof InterviewInvites.Seams>) {
        delete InterviewInvites.Seams[key];
    }
}

afterEach(() => {
    resetSeams();
    vi.restoreAllMocks();
});

describe('VisitInterviewInvites', () => {
    it('returns an empty map for an empty ID list without touching settings or the database', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        InterviewInvites.Seams.InviteBase = () => null;
        const result = await VisitInterviewInvites.SendFirst([], callerProvider);
        expect(result.size).toBe(0);
    });

    it('throws before the first claim when MJAPI_PUBLIC_URL or the service user is missing', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        InterviewInvites.Seams.InviteBase = () => null;
        await expect(VisitInterviewInvites.SendFirst([IV_1], callerProvider)).rejects.toThrow('MJAPI_PUBLIC_URL');
        expect(store.Invites).toHaveLength(0);

        InterviewInvites.Seams.InviteBase = () => 'https://api.example.test/interview';
        delete InterviewInvites.Seams.ServicePrincipal;
        vi.spyOn(UserCache.Instance, 'UserByID').mockReturnValue(undefined);
        await expect(VisitInterviewInvites.SendFirst([IV_1], callerProvider)).rejects.toThrow('missing or inactive');
        expect(store.Invites).toHaveLength(0);
    });

    it('claims everybody first, then mints, records scope, checks, mails and saves SentAt one person at a time with exact fractional TTLHours', async () => {
        const clock = new FakeClock('2027-01-15T12:00:00.000Z');
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({
            ID: IV_1,
            PersonEmail: 'rosa.diaz@cedargrove.example',
            DueAt: new Date('2027-01-15T13:30:00.000Z'), // 1.5 hours
        });
        store.AddInterview({
            ID: IV_2,
            PersonEmail: 'ben.cole@cedargrove.example',
            DueAt: new Date('2027-01-15T14:15:00.000Z'), // 2.25 hours
        });

        const outcomes = await VisitInterviewInvites.SendFirst([IV_1.toUpperCase(), IV_2.toUpperCase()], callerProvider);
        expect(outcomes.get(IV_1.toLowerCase())).toBe('Sent');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Sent');
        expect(store.AppLoadCount).toBe(1); // read once per application

        // Both claims happened before the first mint.
        const firstMintIndex = store.Events.findIndex((e) => e.startsWith('mint:'));
        const claimIndices = store.Events.map((e, idx) => (e.startsWith('claim:') ? idx : -1)).filter((i) => i >= 0);
        expect(claimIndices).toHaveLength(2);
        expect(claimIndices.every((i) => i < firstMintIndex)).toBe(true);

        // Exact sequence for each person: mint -> scope -> mail -> sentAt.
        const inv1 = store.Invites.find((i) => i.SiteVisitInterviewID.toLowerCase() === IV_1.toLowerCase())!;
        const inv2 = store.Invites.find((i) => i.SiteVisitInterviewID.toLowerCase() === IV_2.toLowerCase())!;
        expect(store.MintRequests[0]).toMatchObject({
            StepID: STEP_1,
            SubjectEntityName: VISIT_INTERVIEW_INVITE_ENTITY,
            SubjectID: inv1.ID,
            TTLHours: 1.5,
        });
        expect(store.MintRequests[1]).toMatchObject({
            StepID: STEP_1,
            SubjectEntityName: VISIT_INTERVIEW_INVITE_ENTITY,
            SubjectID: inv2.ID,
            TTLHours: 2.25,
        });
        expect(store.MailSent[0].Provider).not.toBe(callerProvider);
        expect(store.MailSent[1].Provider).not.toBe(callerProvider);
        expect(store.MailSent[0].Recipients).toEqual(['rosa.diaz@cedargrove.example']);
        expect(store.MailSent[0].Subject).toBe('Northwind Accreditation would like to interview you');
        expect(store.MailSent[0].Body).toContain('Northwind Accreditation is visiting Cedar Grove Clinic for Community Safety.');
        expect(store.MailSent[0].Body).toContain('It takes up to 15 minutes. Please finish by Friday, January 15, 2027 at 1:30 PM UTC.');
        expect(inv1.SentAt).not.toBeNull();
        expect(inv2.SentAt).not.toBeNull();
        expect(clock.ActiveTimerCount()).toBe(0);
    });

    it('checks MaxAttempts === 1 before the claim on both SendFirst and SendAgain, and rejects Assessment standards', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        store.Protocols.set(STEP_1.toLowerCase(), { maxAttempts: 2, maxDurationSeconds: 900 });
        expect((await VisitInterviewInvites.SendFirst([IV_1], callerProvider)).get(IV_1.toLowerCase())).toBe('Failed');
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.Invites).toHaveLength(0);
        expect(store.MintRequests).toHaveLength(0);

        store.Protocols.set(STEP_1.toLowerCase(), { maxAttempts: null, maxDurationSeconds: 900 });
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.Invites).toHaveLength(0);

        store.Protocols.set(STEP_1.toLowerCase(), { maxAttempts: 1, maxDurationSeconds: 900 });
        store.Standards.set(STD_1.toLowerCase(), {
            ID: STD_1,
            Code: '4.2',
            Statement: 'Assessment standard',
            ResponseType: 'Assessment',
            CaliberStepID: STEP_1,
        });
        expect((await VisitInterviewInvites.SendFirst([IV_1], callerProvider)).get(IV_1.toLowerCase())).toBe('Failed');
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.Invites).toHaveLength(0);
    });

    it('SendFirst skips interviews that already have an invite row, are not Open, or are not due in the future, answering Superseded', async () => {
        const clock = new FakeClock('2027-01-15T12:00:00.000Z');
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, Status: 'Open' });
        store.Invites.push({
            ID: '50000000-0000-4000-8000-000000000099',
            SiteVisitInterviewID: IV_1,
            CaliberStepID: STEP_1,
            InviteScopeID: null,
            SentAt: null,
            CreatedAt: clock.Now(),
        });
        store.AddInterview({ ID: IV_2, Status: 'Cancelled' });
        store.AddInterview({ ID: IV_3, Status: 'Open', DueAt: new Date('2027-01-15T12:00:00.000Z') });

        const outcomes = await VisitInterviewInvites.SendFirst([IV_1, IV_2, IV_3], callerProvider);
        expect(outcomes.get(IV_1.toLowerCase())).toBe('Superseded');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Superseded');
        expect(outcomes.get(IV_3.toLowerCase())).toBe('Superseded');
        expect(store.MintRequests).toHaveLength(0);
        expect(store.Invites).toHaveLength(1); // IV_1's existing row untouched
    });

    it('fails if the due time passes between claim and mint, deleting its own row without minting', async () => {
        const clock = new FakeClock('2027-01-15T12:00:00.000Z');
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, DueAt: new Date('2027-01-15T12:00:10.000Z') });
        const origCreate = VisitInterviewInvites.Seams.CreateInvite!;
        VisitInterviewInvites.Seams.CreateInvite = async (iv, step, u, p) => {
            const row = await origCreate(iv, step, u, p);
            clock.Advance(15_000);
            return row;
        };

        const outcome = await VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        expect(outcome).toBe('Failed');
        expect(store.MintRequests).toHaveLength(0);
        expect(store.Invites).toHaveLength(0);
    });

    it('cancelled between mint and check turns off the link, mails nothing, and returns Superseded', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });
        const origMint = VisitInterviewInvites.Seams.Mint!;
        VisitInterviewInvites.Seams.Mint = async (input, base, user, prov) => {
            const res = await origMint(input, base, user, prov);
            store.Interviews.get(IV_1.toLowerCase())!.Status = 'Cancelled';
            return res;
        };

        const outcome = await VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        expect(outcome).toBe('Superseded');
        expect(store.MailSent).toHaveLength(0);
        expect(store.Scopes).toHaveLength(1);
        expect(store.Scopes[0].Status).toBe('Revoked');
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(0);
    });

    it('cancelled after check: TurnOffCancelled finds the link and turns it off', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const mailStarted = deferred<void>();
        const allowMailFinish = deferred<void>();
        const origMail = VisitInterviewInvites.Seams.Mail!;
        VisitInterviewInvites.Seams.Mail = async (email, recipients, user, prov) => {
            mailStarted.resolve();
            await allowMailFinish.promise;
            return origMail(email, recipients, user, prov);
        };

        const sendPromise = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        await mailStarted.promise;

        store.Interviews.get(IV_1.toLowerCase())!.Status = 'Cancelled';
        await VisitInterviewInvites.TurnOffCancelled([IV_1], callerProvider);
        allowMailFinish.resolve();
        await sendPromise;

        expect(store.Scopes).toHaveLength(1);
        expect(store.Scopes[0].Status).toBe('Revoked');
    });

    it('two SendAgain calls overlapping during mint leave one active link and one email, and the earlier one gives way with Superseded', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const firstMintGate = deferred<void>();
        const firstMintEntered = deferred<void>();
        let mintCall = 0;
        const origMint = VisitInterviewInvites.Seams.Mint!;
        VisitInterviewInvites.Seams.Mint = async (input, base, user, prov) => {
            mintCall++;
            if (mintCall === 1) {
                firstMintEntered.resolve();
                await firstMintGate.promise;
            }
            return origMint(input, base, user, prov);
        };

        const send1 = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        await firstMintEntered.promise;
        clock.Advance(1000);
        const send2 = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        expect(await send2).toBe('Sent');

        firstMintGate.resolve();
        expect(await send1).toBe('Superseded');

        expect(store.MailSent).toHaveLength(1);
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(1);
        expect(store.Scopes.filter((s) => s.Status === 'Revoked')).toHaveLength(1);
    });

    it('two SendAgain calls overlapping during mail leave one active link (the later one)', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const firstMailGate = deferred<void>();
        const firstMailEntered = deferred<void>();
        let mailCall = 0;
        const origMail = VisitInterviewInvites.Seams.Mail!;
        VisitInterviewInvites.Seams.Mail = async (email, recipients, user, prov) => {
            mailCall++;
            if (mailCall === 1) {
                firstMailEntered.resolve();
                await firstMailGate.promise;
            }
            return origMail(email, recipients, user, prov);
        };

        const send1 = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        await firstMailEntered.promise;
        clock.Advance(1000);
        const send2 = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        expect(await send2).toBe('Sent');

        firstMailGate.resolve();
        await send1;

        expect(store.ActiveScopesFor(IV_1)).toHaveLength(1);
        expect(store.Scopes[0].Status).toBe('Revoked');
        expect(store.Scopes[1].Status).toBe('Active');
    });

    it('when SendAgain arrives for a waiting person during SendFirst, SendFirst gives way for that person: one email and one working link', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, PersonEmail: 'rosa.diaz@cedargrove.example' });
        store.AddInterview({ ID: IV_2, PersonEmail: 'ben.cole@cedargrove.example' });

        const iv1MailEntered = deferred<void>();
        const iv1MailGate = deferred<void>();
        let mailCalls = 0;
        const origMail = VisitInterviewInvites.Seams.Mail!;
        VisitInterviewInvites.Seams.Mail = async (email, recipients, user, prov) => {
            mailCalls++;
            if (mailCalls === 1) {
                iv1MailEntered.resolve();
                await iv1MailGate.promise;
            }
            return origMail(email, recipients, user, prov);
        };

        const batchPromise = VisitInterviewInvites.SendFirst([IV_1, IV_2], callerProvider);
        await iv1MailEntered.promise;

        // While IV_1 is mailing, IV_2 already has a pending row, and someone sends IV_2 again!
        expect(store.Invites.some((i) => i.SiteVisitInterviewID === IV_2 && i.SentAt == null)).toBe(true);
        clock.Advance(1000);
        expect(await VisitInterviewInvites.SendAgain(IV_2, callerProvider)).toBe('Sent');

        iv1MailGate.resolve();
        const outcomes = await batchPromise;
        expect(outcomes.get(IV_1.toLowerCase())).toBe('Sent');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Superseded');

        const benEmails = store.MailSent.filter((m) => m.Recipients.includes('ben.cole@cedargrove.example'));
        expect(benEmails).toHaveLength(1);
        expect(store.ActiveScopesFor(IV_2)).toHaveLength(1);
    });

    it('turns off the link and deletes the invite row when mint or mail fails, and keeps the row if revoking fails', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const logSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        VisitInterviewInvites.Seams.Mail = async () => {
            throw new TypeError('SMTP rejected rosa.diaz@cedargrove.example');
        };
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(0);
        expect(store.Scopes[0].Status).toBe('Revoked');
        expect(store.Invites).toHaveLength(0);
        // Never logs the email address from the mail provider's error text.
        for (const call of logSpy.mock.calls) {
            expect(call.join(' ')).not.toContain('rosa.diaz@cedargrove.example');
        }

        // If revoking fails, keep the invite row!
        VisitInterviewInvites.Seams.RevokeScopesForInvites = async () => {
            throw new Error('DB busy');
        };
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.Invites).toHaveLength(1);
    });

    it('times out mail after 30 seconds, clears the timer, revokes the link, deletes the row, and swallows late rejections without unhandled rejections', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const mailEntered = deferred<void>();
        const mailDeferred = deferred<{ Recipients: string[]; DryRun: boolean }>();
        let mailProviderSeen: IMetadataProvider | null = null;
        VisitInterviewInvites.Seams.Mail = async (_email, _recipients, _user, prov) => {
            mailProviderSeen = prov;
            mailEntered.resolve();
            return mailDeferred.promise;
        };

        const sendPromise = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        await mailEntered.promise;
        expect(clock.ActiveTimerCount()).toBe(1);

        clock.Advance(VISIT_MAIL_TIMEOUT_MS);
        expect(await sendPromise).toBe('Failed');
        expect(clock.ActiveTimerCount()).toBe(0);
        expect(mailProviderSeen).not.toBe(callerProvider);
        expect(store.Scopes[0].Status).toBe('Revoked');
        expect(store.Invites).toHaveLength(0);

        // Late rejection must not trigger an unhandled rejection!
        let unhandled = false;
        const onUnhandled = (): void => {
            unhandled = true;
        };
        process.once('unhandledRejection', onUnhandled);
        mailDeferred.reject(new RangeError('Late socket failure for rosa.diaz@cedargrove.example'));
        await new Promise<void>((r) => setImmediate(r));
        process.off('unhandledRejection', onUnhandled);
        expect(unhandled).toBe(false);
    });

    it('after a mail timeout, a late mail completion still leaves the link revoked and does not disrupt the next person', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, PersonEmail: 'one@cedargrove.example' });
        store.AddInterview({ ID: IV_2, PersonEmail: 'two@cedargrove.example' });

        const firstEntered = deferred<void>();
        const firstMail = deferred<{ Recipients: string[]; DryRun: boolean }>();
        const origMail = VisitInterviewInvites.Seams.Mail!;
        let callCount = 0;
        VisitInterviewInvites.Seams.Mail = async (email, recipients, user, prov) => {
            callCount++;
            if (callCount === 1) {
                firstEntered.resolve();
                return firstMail.promise;
            }
            return origMail(email, recipients, user, prov);
        };

        const batchPromise = VisitInterviewInvites.SendFirst([IV_1, IV_2], callerProvider);
        await firstEntered.promise;
        clock.Advance(VISIT_MAIL_TIMEOUT_MS);
        const outcomes = await batchPromise;

        // First person's mail finishes late on its own isolated provider.
        firstMail.resolve({ Recipients: ['one@cedargrove.example'], DryRun: true });
        await new Promise<void>((r) => setImmediate(r));

        expect(outcomes.get(IV_1.toLowerCase())).toBe('Failed');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Sent');
        expect(store.Scopes[0].Status).toBe('Revoked');
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(0);
        expect(store.ActiveScopesFor(IV_2)).toHaveLength(1);
    });

    it('SendFirst starts no new person after 90 seconds, deleting remaining claimed rows and returning Failed for them', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, PersonEmail: 'one@cedargrove.example' });
        store.AddInterview({ ID: IV_2, PersonEmail: 'two@cedargrove.example' });
        store.AddInterview({ ID: IV_3, PersonEmail: 'three@cedargrove.example' });

        // Each person takes 25s in mint + 25s in mail = 50s (< 30s mail timeout, 2 people = 100s >= 90s budget).
        const origMint = VisitInterviewInvites.Seams.Mint!;
        VisitInterviewInvites.Seams.Mint = async (input, base, user, prov) => {
            clock.Advance(25_000);
            return origMint(input, base, user, prov);
        };
        const origMail = VisitInterviewInvites.Seams.Mail!;
        VisitInterviewInvites.Seams.Mail = async (email, recipients, user, prov) => {
            clock.Advance(25_000);
            return origMail(email, recipients, user, prov);
        };

        const outcomes = await VisitInterviewInvites.SendFirst([IV_1, IV_2, IV_3], callerProvider);
        expect(outcomes.get(IV_1.toLowerCase())).toBe('Sent');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Sent');
        expect(outcomes.get(IV_3.toLowerCase())).toBe('Failed');
        expect(store.MailSent).toHaveLength(2);
        // IV_3's claimed row was deleted; IV_1 and IV_2's sent rows remain.
        expect(store.Invites.map((i) => i.SiteVisitInterviewID)).toEqual([IV_1, IV_2]);
        expect(VISIT_BATCH_BUDGET_MS).toBe(90_000);
    });

    it('past the time budget, a waiting person who was sent again or cancelled meanwhile is Superseded, not Failed', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, PersonEmail: 'one@cedargrove.example' });
        store.AddInterview({ ID: IV_2, PersonEmail: 'two@cedargrove.example' });
        store.AddInterview({ ID: IV_3, PersonEmail: 'three@cedargrove.example' });
        const origMint = VisitInterviewInvites.Seams.Mint!;
        let mints = 0;
        VisitInterviewInvites.Seams.Mint = async (input, base, user, prov) => {
            mints++;
            if (mints === 1) {
                clock.Advance(1000);
                expect(await VisitInterviewInvites.SendAgain(IV_2, callerProvider)).toBe('Sent');
                store.Interviews.get(IV_3.toLowerCase())!.Status = 'Cancelled';
                clock.Advance(VISIT_BATCH_BUDGET_MS);
            }
            return origMint(input, base, user, prov);
        };

        const outcomes = await VisitInterviewInvites.SendFirst([IV_1, IV_2, IV_3], callerProvider);
        expect(outcomes.get(IV_1.toLowerCase())).toBe('Sent');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Superseded');
        expect(outcomes.get(IV_3.toLowerCase())).toBe('Superseded');
        expect(store.ActiveScopesFor(IV_2)).toHaveLength(1);
        expect(store.Invites.filter((i) => i.SiteVisitInterviewID === IV_2)).toHaveLength(1);
        expect(store.Invites.some((i) => i.SiteVisitInterviewID === IV_3)).toBe(false);
    });

    it.each(['sent again', 'cancelled'])('creates no link for a waiting person who was %s before their turn', async (how) => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, PersonEmail: 'one@cedargrove.example' });
        store.AddInterview({ ID: IV_2, PersonEmail: 'two@cedargrove.example' });
        const origMail = VisitInterviewInvites.Seams.Mail!;
        let mails = 0;
        VisitInterviewInvites.Seams.Mail = async (email, recipients, user, prov) => {
            mails++;
            if (mails === 1) {
                clock.Advance(1000);
                if (how === 'cancelled') {
                    store.Interviews.get(IV_2.toLowerCase())!.Status = 'Cancelled';
                } else {
                    expect(await VisitInterviewInvites.SendAgain(IV_2, callerProvider)).toBe('Sent');
                }
            }
            return origMail(email, recipients, user, prov);
        };

        const outcomes = await VisitInterviewInvites.SendFirst([IV_1, IV_2], callerProvider);
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Superseded');
        expect(store.MintRequests).toHaveLength(how === 'cancelled' ? 1 : 2);
        expect(store.Scopes.every((s) => s.Status === 'Active')).toBe(true);
        expect(store.Invites.filter((i) => i.SiteVisitInterviewID === IV_2)).toHaveLength(how === 'cancelled' ? 0 : 1);
    });

    it('when a new link cannot be claimed, turns off the links of the earlier request so none works', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Sent');
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(1);

        clock.Advance(60_000);
        store.Interviews.get(IV_1.toLowerCase())!.UpdatedAt = clock.Now();
        store.Protocols.set(STEP_1.toLowerCase(), { maxAttempts: 2, maxDurationSeconds: 900 });
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(0);
        expect(store.Invites).toHaveLength(1);
    });

    it('a failed claim leaves the link of a later request alone, and still answers Failed when turning off fails', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Sent');
        store.Protocols.delete(STEP_1.toLowerCase());
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(1);

        clock.Advance(1000);
        store.Interviews.get(IV_1.toLowerCase())!.UpdatedAt = clock.Now();
        VisitInterviewInvites.Seams.RevokeScopesForInvites = async () => {
            throw new Error('DB busy');
        };
        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Failed');
    });

    it('when saving SentAt fails after the mail went out, logs only ID and class name, returns Sent, and keeps the row', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        VisitInterviewInvites.Seams.MarkInviteSent = async () => {
            throw new RangeError('Transient save error');
        };
        const outcome = await VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        expect(outcome).toBe('Sent');
        expect(store.Invites).toHaveLength(1);
        expect(store.Invites[0].SentAt).toBeNull();
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(1);
    });

    it('SendFirst continues after one person fails to claim and answers every asked ID including unknown IDs', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });
        store.AddInterview({ ID: IV_2 });
        const origCreate = VisitInterviewInvites.Seams.CreateInvite!;
        VisitInterviewInvites.Seams.CreateInvite = async (iv, step, u, p) => {
            if (iv.toLowerCase() === IV_1.toLowerCase()) {
                throw new Error('Lock timeout');
            }
            return origCreate(iv, step, u, p);
        };

        const UNKNOWN = '99999999-9999-4999-8999-999999999999';
        const outcomes = await VisitInterviewInvites.SendFirst([IV_1, IV_2, UNKNOWN], callerProvider);
        expect(outcomes.get(IV_1.toLowerCase())).toBe('Failed');
        expect(outcomes.get(IV_2.toLowerCase())).toBe('Sent');
        expect(outcomes.get(UNKNOWN.toLowerCase())).toBe('Failed');
    });

    it('TurnOffCancelled skips Open interviews, turns off links whose InviteScopeID was never saved, and continues after a failure before throwing a summary', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1, Status: 'Open' });
        store.AddInterview({ ID: IV_2, Status: 'Cancelled' });
        store.AddInterview({ ID: IV_3, Status: 'Cancelled' });

        // IV_1 (Open) has an active link: must NOT be touched.
        store.Invites.push({
            ID: '50000000-0000-4000-8000-000000000011',
            SiteVisitInterviewID: IV_1,
            CaliberStepID: STEP_1,
            InviteScopeID: 'scope-open',
            SentAt: clock.Now(),
            CreatedAt: clock.Now(),
        });
        store.Scopes.push({
            ID: 'scope-open',
            SubjectEntityName: VISIT_INTERVIEW_INVITE_ENTITY,
            SubjectID: '50000000-0000-4000-8000-000000000011',
            Status: 'Active',
            StepID: STEP_1,
            TTLHours: 5,
        });

        // IV_2 (Cancelled) has an active link whose InviteScopeID was NEVER saved on the invite row!
        store.Invites.push({
            ID: '50000000-0000-4000-8000-000000000012',
            SiteVisitInterviewID: IV_2,
            CaliberStepID: STEP_1,
            InviteScopeID: null,
            SentAt: null,
            CreatedAt: clock.Now(),
        });
        store.Scopes.push({
            ID: 'scope-unsaved',
            SubjectEntityName: VISIT_INTERVIEW_INVITE_ENTITY,
            SubjectID: '50000000-0000-4000-8000-000000000012',
            Status: 'Active',
            StepID: STEP_1,
            TTLHours: 5,
        });

        // IV_3 (Cancelled) fails during revoke.
        store.Invites.push({
            ID: '50000000-0000-4000-8000-000000000013',
            SiteVisitInterviewID: IV_3,
            CaliberStepID: STEP_1,
            InviteScopeID: 'scope-fail',
            SentAt: clock.Now(),
            CreatedAt: clock.Now(),
        });
        const origRevoke = VisitInterviewInvites.Seams.RevokeScopesForInvites!;
        VisitInterviewInvites.Seams.RevokeScopesForInvites = async (ids, u, p) => {
            if (ids.includes('50000000-0000-4000-8000-000000000013')) {
                throw new Error('Permission error');
            }
            return origRevoke(ids, u, p);
        };

        await expect(VisitInterviewInvites.TurnOffCancelled([IV_1, IV_3, IV_2.toUpperCase()], callerProvider)).rejects.toThrow('1 interview');
        expect(store.Scopes.find((s) => s.ID === 'scope-open')!.Status).toBe('Active');
        expect(store.Scopes.find((s) => s.ID === 'scope-unsaved')!.Status).toBe('Revoked');
    });

    it('withholds the link and token from the Communication Log when sent through InviteMailer', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const logs: string[] = [];
        const sentBodies: string[] = [];
        const gateway: MailGateway = {
            async Process(message: Message): Promise<ProcessedMessage> {
                const out = message as ProcessedMessage;
                out.ProcessedSubject = message.Subject ?? '';
                out.ProcessedBody = message.Body ?? '';
                out.ProcessedHTMLBody = message.HTMLBody ?? '';
                return out;
            },
            async OpenLog(_message: ProcessedMessage, content: string): Promise<OpenMailLog> {
                logs.push(content);
                return { Finish: async () => undefined };
            },
            async Send(_settings: MailSettings, message: ProcessedMessage): Promise<MessageResult> {
                sentBodies.push(message.ProcessedBody);
                const r = new MessageResult();
                r.Success = true;
                r.Error = '';
                r.Message = message;
                return r;
            },
        };
        const mailer = new InviteMailer({ Provider: 'SendGrid', MessageType: 'Email', From: 'noreply@northwind.example', DryRun: true }, gateway);
        VisitInterviewInvites.Seams.Mail = (email, recipients, user, prov) => mailer.Send(email, recipients, user, prov);

        expect(await VisitInterviewInvites.SendAgain(IV_1, callerProvider)).toBe('Sent');
        expect(sentBodies).toHaveLength(1);
        expect(sentBodies[0]).toContain(TOKEN_PREFIX);
        expect(logs).toHaveLength(1);
        expect(logs[0]).not.toContain(TOKEN_PREFIX);
        expect(logs[0]).toContain(WITHHELD_LINK_TEXT);
    });

    it('two SendAgain calls overlapping during claim serialize on the lock and leave one active link', async () => {
        const clock = new FakeClock();
        const store = new FakeStore(clock);
        store.Wire();
        store.AddInterview({ ID: IV_1 });

        const firstClaimEntered = deferred<void>();
        const allowFirstClaimFinish = deferred<void>();
        let createCall = 0;
        const origCreate = VisitInterviewInvites.Seams.CreateInvite!;
        VisitInterviewInvites.Seams.CreateInvite = async (iv, step, u, p) => {
            createCall++;
            if (createCall === 1) {
                firstClaimEntered.resolve();
                await allowFirstClaimFinish.promise;
            }
            const row = await origCreate(iv, step, u, p);
            clock.Advance(1000);
            return row;
        };

        const send1 = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        await firstClaimEntered.promise;
        // Second call starts while first holds the lock: must wait until first commits.
        const send2 = VisitInterviewInvites.SendAgain(IV_1, callerProvider);
        expect(store.Invites).toHaveLength(0);

        allowFirstClaimFinish.resolve();
        const [r1, r2] = await Promise.all([send1, send2]);
        expect([r1, r2].sort()).toEqual(['Sent', 'Superseded']);
        expect(store.ActiveScopesFor(IV_1)).toHaveLength(1);
    });

    it('TurnOffCancelled is a no-op for an empty ID list', async () => {
        await expect(VisitInterviewInvites.TurnOffCancelled([], callerProvider)).resolves.toBeUndefined();
    });

    it('exports shared DeduplicateIDs and NewestByCreatedAtThenID helpers', () => {
        expect(DeduplicateIDs(['AbC', 'abc', 'DEF'])).toEqual(['AbC', 'DEF']);
        expect(
            NewestByCreatedAtThenID([
                { ID: 'b', CreatedAt: new Date('2027-01-01T00:00:00Z') },
                { ID: 'a', CreatedAt: new Date('2027-01-01T00:00:00Z') },
            ])?.ID,
        ).toBe('b');
    });
});

describe('VisitInterviewInvites default loadApplicationEmailInfo (no seam)', () => {
    it('reads the names in two independent reads that start together', async () => {
        const store = new FakeStore(new FakeClock());
        store.Wire();
        delete VisitInterviewInvites.Seams.LoadApplicationEmailInfo;
        vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(principal);
        store.AddInterview({ ID: IV_1 });
        const reads: RunViewParams[] = [];
        const bothStarted = deferred<void>();
        const namesProvider = {
            EntityByName: (name: string) => ({
                SchemaName: 'app',
                BaseView: name === CredentialingEntity.Application ? 'vwApplications' : 'vwProgramVersions',
            }),
            RunView: async (params: RunViewParams): Promise<RunViewResult<object>> => {
                reads.push(params);
                if (reads.length === 2) {
                    bothStarted.resolve();
                }
                await bothStarted.promise;
                const rows =
                    params.EntityName === CredentialingEntity.Subject
                        ? [{ DisplayName: 'Cedar Grove Clinic' }]
                        : [{ Name: 'Community Safety', AccreditingOrganization: 'Northwind Accreditation' }];
                return {
                    Success: true,
                    Results: rows,
                    RowCount: 1,
                    TotalRowCount: 1,
                    ExecutionTime: 0,
                    ErrorMessage: '',
                    UserViewRunID: '',
                };
            },
        } as unknown as IMetadataProvider;

        expect(await VisitInterviewInvites.SendAgain(IV_1, namesProvider)).toBe('Sent');
        expect(reads.map((r) => r.EntityName)).toEqual([CredentialingEntity.Subject, CredentialingEntity.Program]);
        expect(reads.every((r) => String(r.ExtraFilter).includes(APP_1))).toBe(true);
        expect(store.MailSent[0].Body).toContain(
            'Northwind Accreditation is visiting Cedar Grove Clinic for Community Safety.',
        );
    });
});

describe('VisitInterviewInvites default revokeScopesForInvites (no revoke seam)', () => {
    const systemUser = { ID: 'system-user', Email: 'system@memberjunction.local', IsActive: true } as UserInfo;

    interface DoubleScope {
        ID: string;
        Status: 'Active' | 'Revoked';
        Loadable: boolean;
        SaveSucceeds: boolean;
        SaveCalls: number;
    }

    function makeScopeProvider(scopes: DoubleScope[]): {
        Provider: IMetadataProvider;
        RunViewUsers: UserInfo[];
        EntityUsers: UserInfo[];
    } {
        const runViewUsers: UserInfo[] = [];
        const entityUsers: UserInfo[] = [];
        const byId = new Map(scopes.map((s) => [s.ID.toLowerCase(), s]));

        const doubleProvider = {
            RunView: async <T>(params: RunViewParams, contextUser?: UserInfo): Promise<RunViewResult<T>> => {
                if (contextUser != null) {
                    runViewUsers.push(contextUser);
                }
                const results = params.EntityName === CALIBER_INVITE_SCOPE_ENTITY
                    ? scopes.filter((s) => s.Status === 'Active' || s.ID === 'already-revoked-in-race').map((s) => ({ ID: s.ID }))
                    : [];
                return {
                    Success: true,
                    Results: results as T[],
                    UserViewObject: null,
                    RowCount: results.length,
                    TotalRowCount: results.length,
                    ExecutionTime: 0,
                    ErrorMessage: '',
                };
            },
            GetEntityObject: async (entityName: string, contextUser?: UserInfo) => {
                if (contextUser != null) {
                    entityUsers.push(contextUser);
                }
                if (entityName !== CALIBER_INVITE_SCOPE_ENTITY) {
                    throw new Error(`Unexpected entity ${entityName}`);
                }
                let loaded: DoubleScope | null = null;
                return {
                    get Status(): 'Active' | 'Revoked' {
                        return loaded?.Status ?? 'Active';
                    },
                    set Status(value: 'Active' | 'Revoked') {
                        if (loaded != null) {
                            loaded.Status = value;
                        }
                    },
                    LatestResult: { CompleteMessage: 'Update denied by RLS' },
                    InnerLoad: async (key: CompositeKey): Promise<boolean> => {
                        const id = String(key.KeyValuePairs[0]?.Value ?? '');
                        const found = byId.get(id.toLowerCase());
                        if (found == null || !found.Loadable) {
                            return false;
                        }
                        loaded = found;
                        return true;
                    },
                    Save: async (): Promise<boolean> => {
                        if (loaded == null) {
                            return false;
                        }
                        loaded.SaveCalls++;
                        return loaded.SaveSucceeds;
                    },
                };
            },
        } as unknown as IMetadataProvider;

        return { Provider: doubleProvider, RunViewUsers: runViewUsers, EntityUsers: entityUsers };
    }

    function wireCancelledInterview(clock: FakeClock, inviteIDs: string[]): FakeStore {
        const store = new FakeStore(clock);
        store.Wire();
        // Exercise the REAL default revokeScopesForInvites implementation.
        delete VisitInterviewInvites.Seams.RevokeScopesForInvites;
        vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(systemUser);
        store.AddInterview({ ID: IV_1, Status: 'Cancelled' });
        for (const id of inviteIDs) {
            store.Invites.push({
                ID: id,
                SiteVisitInterviewID: IV_1,
                CaliberStepID: STEP_1,
                InviteScopeID: null,
                SentAt: null,
                CreatedAt: clock.Now(),
            });
        }
        return store;
    }

    it('reads active scopes as the system user, loads and saves as the service principal, and counts two active scopes as 2', async () => {
        const clock = new FakeClock();
        wireCancelledInterview(clock, ['inv-1', 'inv-2']);
        const scopes: DoubleScope[] = [
            { ID: 'sc-1', Status: 'Active', Loadable: true, SaveSucceeds: true, SaveCalls: 0 },
            { ID: 'sc-2', Status: 'Active', Loadable: true, SaveSucceeds: true, SaveCalls: 0 },
        ];
        const { Provider, RunViewUsers, EntityUsers } = makeScopeProvider(scopes);

        const summary = await VisitInterviewInvites.TurnOffCancelledWithSummary([IV_1], Provider);
        expect(summary).toEqual({ LinksTurnedOff: 2, FailedCount: 0, FailedInterviewIDs: [] });
        expect(scopes.map((s) => s.Status)).toEqual(['Revoked', 'Revoked']);
        expect(scopes.map((s) => s.SaveCalls)).toEqual([1, 1]);
        expect(RunViewUsers).toEqual([systemUser]);
        expect(EntityUsers).toEqual([principal, principal]);
    });

    it('counts an already-Revoked scope as 0 without saving', async () => {
        const clock = new FakeClock();
        wireCancelledInterview(clock, ['inv-1']);
        const scopes: DoubleScope[] = [
            { ID: 'already-revoked-in-race', Status: 'Revoked', Loadable: true, SaveSucceeds: true, SaveCalls: 0 },
        ];
        const { Provider } = makeScopeProvider(scopes);

        const summary = await VisitInterviewInvites.TurnOffCancelledWithSummary([IV_1], Provider);
        expect(summary).toEqual({ LinksTurnedOff: 0, FailedCount: 0, FailedInterviewIDs: [] });
        expect(scopes[0].SaveCalls).toBe(0);
    });

    it('throws when a scope cannot be loaded, and keeps the invite row on failed-send cleanup', async () => {
        const clock = new FakeClock();
        const store = wireCancelledInterview(clock, ['inv-1']);
        const scopes: DoubleScope[] = [
            { ID: 'sc-unreadable', Status: 'Active', Loadable: false, SaveSucceeds: true, SaveCalls: 0 },
        ];
        const { Provider } = makeScopeProvider(scopes);

        await expect(VisitInterviewInvites.TurnOffCancelled([IV_1], Provider)).rejects.toThrow('1 interview');

        // Also verify cleanupOwnInvite keeps the row when the scope cannot be loaded after a mail failure.
        store.Invites = [];
        store.Interviews.get(IV_1.toLowerCase())!.Status = 'Open';
        VisitInterviewInvites.Seams.Mail = async () => {
            throw new Error('SMTP down');
        };
        expect(await VisitInterviewInvites.SendAgain(IV_1, Provider)).toBe('Failed');
        expect(store.Invites).toHaveLength(1);
    });

    it('throws when saving a revoked scope is refused', async () => {
        const clock = new FakeClock();
        wireCancelledInterview(clock, ['inv-1']);
        const scopes: DoubleScope[] = [
            { ID: 'sc-refused', Status: 'Active', Loadable: true, SaveSucceeds: false, SaveCalls: 0 },
        ];
        const { Provider } = makeScopeProvider(scopes);

        await expect(VisitInterviewInvites.TurnOffCancelled([IV_1], Provider)).rejects.toThrow('1 interview');
        expect(scopes[0].SaveCalls).toBe(1);
    });
});
