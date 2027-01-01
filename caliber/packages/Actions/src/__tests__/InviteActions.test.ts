import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunActionParams, type ActionParam, type ActionResultSimple } from '@memberjunction/actions-base';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';
import { InterviewInvites, STALE_PENDING_INVITE_MINUTES, type ApplicationInviteContext, type PendingInvite } from '../InterviewInvites.js';
import { PlanPendingInvites, type ExistingInvite, type InviteTarget } from '../InviteMapping.js';
import { SendInterviewInviteAction } from '../SendInterviewInviteAction.js';
import { SendPreSubmissionInvitesAction } from '../SendPreSubmissionInvitesAction.js';

const APP = '22222222-2222-2222-2222-222222222222';
const STEP = '11111111-1111-1111-1111-111111111111';
const HOOK_RUN = '33333333-3333-3333-3333-333333333333';
const TOKEN = 'mj_ml_never_stored';
const provider = {} as IMetadataProvider;
const automation = { ID: 'automation', Email: 'credentialing.automation@memberjunction.local' } as UserInfo;
const principal = { ID: 'service', Email: 'credentialing.caliber@memberjunction.local' } as UserInfo;

class TestHookAction extends SendInterviewInviteAction {
    public Run(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }
}
class TestPreSubmissionAction extends SendPreSubmissionInvitesAction {
    public Run(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }
}

function runParams(params: ActionParam[], user: UserInfo): RunActionParams {
    const p = new RunActionParams();
    p.Params = params;
    p.ContextUser = user;
    p.Filters = [];
    p.Provider = provider;
    return p;
}

function context(overrides: Partial<ApplicationInviteContext> = {}): ApplicationInviteContext {
    return {
        ApplicationID: APP,
        SubjectID: 'subject',
        Status: 'In Review',
        IsHistorical: false,
        ProgramName: 'Sample Certification',
        Targets: [
            { StandardID: 'STD-1', StandardCode: '2.1', StandardStatement: 'Interview 2.1', CaliberStepID: STEP, InviteTTLHours: 72 },
            { StandardID: 'STD-2', StandardCode: '2.2', StandardStatement: 'Interview 2.2', CaliberStepID: STEP, InviteTTLHours: null },
        ],
        AlreadyInvited: new Set<string>(),
        Recipients: ['applicant@example.test'],
        ...overrides,
    };
}

/** A sent (or pending) `InterviewInvite` row of the in-memory store. */
interface StoredInvite {
    ID: string;
    StandardID: string;
    CaliberStepID: string;
    InviteScopeID: string | null;
    SentAt: Date | null;
    CreatedAt: Date;
    User: UserInfo;
}

interface Calls {
    Actions: Array<{ Name: string; Params: ActionParam[]; User: UserInfo }>;
    Mail: Array<{ Body: string; Recipients: readonly string[]; User: UserInfo }>;
    /** The `InterviewInvite` table: pending rows have no scope and no SentAt. */
    Invites: StoredInvite[];
}

/** The sent rows, as `[StandardID, InviteScopeID, CaliberStepID, user]`. */
function sentRows(calls: Calls): Array<[string, string | null, string, string]> {
    return calls.Invites.filter((i) => i.SentAt != null).map((i) => [i.StandardID, i.InviteScopeID, i.CaliberStepID, i.User.ID]);
}

/**
 * An in-memory ClaimPending with the server's rule: one lock per application (a promise chain), the rows re-read
 * under it, and `PlanPendingInvites` deciding which standards this run records.
 */
function inMemoryClaims(calls: Calls, now: () => Date = () => new Date()): NonNullable<typeof InterviewInvites.Seams.ClaimPending> {
    let tail: Promise<void> = Promise.resolve();
    return async (_applicationID, targets, user) => {
        const previous = tail;
        let release: () => void = () => undefined;
        tail = new Promise<void>((resolve) => {
            release = resolve;
        });
        await previous;
        try {
            const existing: ExistingInvite[] = calls.Invites.map((i) => ({ ID: i.ID, StandardID: i.StandardID, SentAt: i.SentAt, CreatedAt: i.CreatedAt }));
            const plan = PlanPendingInvites(targets, existing, now(), STALE_PENDING_INVITE_MINUTES);
            calls.Invites = calls.Invites.filter((i) => !plan.ReplaceIDs.includes(i.ID));
            return plan.Claim.map((target: InviteTarget): PendingInvite => {
                const id = `ii-${calls.Invites.length + 1}-${target.StandardID}`;
                calls.Invites.push({ ID: id, StandardID: target.StandardID, CaliberStepID: target.CaliberStepID, InviteScopeID: null, SentAt: null, CreatedAt: now(), User: user });
                return { InterviewInviteID: id, Target: target };
            });
        } finally {
            release();
        }
    };
}

function wire(ctx: ApplicationInviteContext, hookOk = true): Calls {
    const calls: Calls = { Actions: [], Mail: [], Invites: [] };
    let minted = 0;
    InterviewInvites.Seams.LoadContext = async () => ctx;
    InterviewInvites.Seams.ServicePrincipal = () => principal;
    InterviewInvites.Seams.InviteBase = () => 'http://localhost:4810/interview';
    InterviewInvites.Seams.RunAction = async (name, params, user) => {
        calls.Actions.push({ Name: name, Params: params, User: user });
        minted++;
        return {
            Success: true,
            Message: null,
            Params: [
                ...params,
                { Name: 'InviteScopeID', Type: 'Output', Value: `scope-${minted}` },
                { Name: 'InviteID', Type: 'Output', Value: `invite-${minted}` },
                { Name: 'InviteToken', Type: 'Output', Value: TOKEN },
                { Name: 'ExpiresAt', Type: 'Output', Value: '2026-12-01T00:00:00.000Z' },
            ],
        };
    };
    InterviewInvites.Seams.Mail = async (email, recipients, user) => {
        calls.Mail.push({ Body: email.Body, Recipients: recipients, User: user });
        return { Recipients: [...recipients], DryRun: true };
    };
    InterviewInvites.Seams.ClaimPending = inMemoryClaims(calls);
    InterviewInvites.Seams.MarkSent = async (pending, scopeID, sentAt) => {
        for (const p of pending) {
            const row = calls.Invites.find((i) => i.ID === p.InterviewInviteID);
            if (row == null) throw new Error('gone');
            row.InviteScopeID = scopeID;
            row.SentAt = sentAt;
        }
    };
    InterviewInvites.Seams.ReleasePending = async (pending) => {
        calls.Invites = calls.Invites.filter((i) => !pending.some((p) => p.InterviewInviteID === i.ID));
    };
    SendInterviewInviteAction.Seams.RunHookAction = async (name, params, user) => {
        calls.Actions.push({ Name: name, Params: params, User: user });
        if (name === 'Credentialing: Get Hook Context') {
            return {
                Success: hookOk,
                Message: hookOk ? null : 'Record not found.',
                Params: [...params, { Name: 'Context', Type: 'Output', Value: JSON.stringify({ ApplicationID: APP, SubjectID: 'subject', ProgramName: 'Sample Certification', StageCode: 'In Review' }) }],
            };
        }
        return { Success: true, Message: null, Params: params };
    };
    return calls;
}

afterEach(() => {
    for (const key of Object.keys(InterviewInvites.Seams) as Array<keyof typeof InterviewInvites.Seams>) {
        delete InterviewInvites.Seams[key];
    }
    delete SendInterviewInviteAction.Seams.RunHookAction;
});

function value(params: ActionParam[], name: string): unknown {
    return params.find((p) => p.Name === name)?.Value;
}

describe('Credentialing Caliber: Send Interview Invite (hook target)', () => {
    it('reads the hook context as its caller, mints once per Caliber Step as the service user, mails, records, and marks the check Needs Review', async () => {
        const calls = wire(context());
        const result = await new TestHookAction().Run(runParams([
            { Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN },
            { Name: 'ApplicationID', Type: 'Input', Value: APP },
        ], automation));

        expect(result.Success).toBe(true);
        expect(result.ResultCode).toBe('SUCCESS');
        const names = calls.Actions.map((c) => `${c.Name}@${c.User.ID}`);
        expect(names).toEqual([
            'Credentialing: Get Hook Context@automation',
            'Caliber: Mint Widget Invite@service',
            'Credentialing: Record Check Result@automation',
        ]);
        expect(value(calls.Actions[0].Params, 'HookRunID')).toBe(HOOK_RUN);
        expect(value(calls.Actions[0].Params, 'ApplicationID')).toBe(APP);
        expect(value(calls.Actions[1].Params, 'SubjectID')).toBe(APP);
        expect(value(calls.Actions[1].Params, 'TTLHours')).toBe(72);
        const check = calls.Actions[2].Params;
        expect(value(check, 'Result')).toBe('Needs Review');
        expect(value(check, 'Summary')).toBe('Interview invitation sent.');
        // Both standards map to one Step: one interview, one invite scope, one email naming both.
        expect(sentRows(calls)).toEqual([
            ['STD-1', 'scope-1', STEP, 'service'],
            ['STD-2', 'scope-1', STEP, 'service'],
        ]);
        expect(calls.Mail).toHaveLength(1);
        expect(calls.Mail[0].Body).toContain('2.1, 2.2');
        expect(calls.Mail[0].Body).toContain(`ct=${TOKEN}`);
        expect(calls.Mail[0].Recipients).toEqual(['applicant@example.test']);
        expect(value(result.Params ?? [], 'InvitesSent')).toBe(2);
    });

    it('never puts the token in a recorded row or in its own output', async () => {
        const calls = wire(context());
        const result = await new TestHookAction().Run(runParams([{ Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN }], automation));
        expect(JSON.stringify(calls.Invites)).not.toContain(TOKEN);
        expect(JSON.stringify(result)).not.toContain(TOKEN);
    });

    it('refuses without minting when the hook run is not Running', async () => {
        const calls = wire(context(), false);
        const result = await new TestHookAction().Run(runParams([{ Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN }], automation));
        expect(result.Success).toBe(false);
        expect(result.ResultCode).toBe('NOT_FOUND');
        expect(calls.Actions.map((c) => c.Name)).toEqual(['Credentialing: Get Hook Context']);
    });

    it('records no check when nothing is mapped', async () => {
        const calls = wire(context({ Targets: [] }));
        const result = await new TestHookAction().Run(runParams([{ Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN }], automation));
        expect(result.ResultCode).toBe('NOTHING_TO_SEND');
        expect(calls.Actions.some((c) => c.Name === 'Credentialing: Record Check Result')).toBe(false);
    });

    it('fails, and leaves no row (so a retry invites again), when the mail cannot be sent', async () => {
        const calls = wire(context());
        InterviewInvites.Seams.Mail = async () => {
            throw new Error('No sender is configured for interview invitations.');
        };
        const result = await new TestHookAction().Run(runParams([{ Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN }], automation));
        expect(result.Success).toBe(false);
        expect(result.Message).toContain('No sender');
        expect(calls.Invites).toEqual([]);
    });

    it('a re-run mints and mails nothing for standards already invited, and still marks the check Needs Review', async () => {
        const calls = wire(context());
        const params = [{ Name: 'HookRunID', Type: 'Input' as const, Value: HOOK_RUN }];
        await new TestHookAction().Run(runParams([...params], automation));
        const second = await new TestHookAction().Run(runParams([...params], automation));
        expect(second.Success).toBe(true);
        expect(calls.Actions.filter((c) => c.Name === 'Caliber: Mint Widget Invite')).toHaveLength(1);
        expect(calls.Mail).toHaveLength(1);
        expect(calls.Actions.filter((c) => c.Name === 'Credentialing: Record Check Result')).toHaveLength(2);
    });

    it('two concurrent runs mint and mail once', async () => {
        const calls = wire(context());
        const slowMint = InterviewInvites.Seams.RunAction;
        InterviewInvites.Seams.RunAction = async (name, params, user, prov) => {
            await new Promise<void>((resolve) => setTimeout(resolve, 5));
            return slowMint!(name, params, user, prov);
        };
        const params = [{ Name: 'HookRunID', Type: 'Input' as const, Value: HOOK_RUN }];
        const [a, b] = await Promise.all([
            new TestHookAction().Run(runParams([...params], automation)),
            new TestHookAction().Run(runParams([...params], automation)),
        ]);
        expect(a.Success && b.Success).toBe(true);
        expect(calls.Actions.filter((c) => c.Name === 'Caliber: Mint Widget Invite')).toHaveLength(1);
        expect(calls.Mail).toHaveLength(1);
        expect(sentRows(calls).map((r) => r[0])).toEqual(['STD-1', 'STD-2']);
    });

    it('records the pending rows before it mints', async () => {
        const calls = wire(context());
        let pendingAtMint = -1;
        const mint = InterviewInvites.Seams.RunAction;
        InterviewInvites.Seams.RunAction = async (name, params, user, prov) => {
            pendingAtMint = calls.Invites.filter((i) => i.SentAt == null).length;
            return mint!(name, params, user, prov);
        };
        await new TestHookAction().Run(runParams([{ Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN }], automation));
        expect(pendingAtMint).toBe(2);
    });

    it('skips a standard whose pending row another run is sending now', async () => {
        const calls = wire(context());
        calls.Invites.push({ ID: 'other', StandardID: 'STD-1', CaliberStepID: STEP, InviteScopeID: null, SentAt: null, CreatedAt: new Date(), User: principal });
        await new TestHookAction().Run(runParams([{ Name: 'HookRunID', Type: 'Input', Value: HOOK_RUN }], automation));
        expect(sentRows(calls).map((r) => r[0])).toEqual(['STD-2']);
    });
});

describe('Credentialing Caliber: Send Pre-Submission Invites', () => {
    it('invites a live Draft, skipping standards already invited', async () => {
        const calls = wire(context({ Status: 'Draft', AlreadyInvited: new Set(['std-1']) }));
        const result = await new TestPreSubmissionAction().Run(runParams([{ Name: 'ApplicationID', Type: 'Input', Value: APP }], principal));
        expect(result.ResultCode).toBe('SUCCESS');
        expect(sentRows(calls).map((r) => r[0])).toEqual(['STD-2']);
    });

    it('sends nothing for a historical application or one no longer in Draft', async () => {
        for (const ctx of [context({ Status: 'Draft', IsHistorical: true }), context({ Status: 'Submitted' })]) {
            const calls = wire(ctx);
            const result = await new TestPreSubmissionAction().Run(runParams([{ Name: 'ApplicationID', Type: 'Input', Value: APP }], principal));
            expect(result.ResultCode).toBe('NOTHING_TO_SEND');
            expect(calls.Actions).toEqual([]);
        }
    });

    it('refuses an ApplicationID that is not a UUID', async () => {
        wire(context({ Status: 'Draft' }));
        const result = await new TestPreSubmissionAction().Run(runParams([{ Name: 'ApplicationID', Type: 'Input', Value: 'x' }], principal));
        expect(result.ResultCode).toBe('NOT_FOUND');
    });

    it('without an ApplicationID, invites every Draft waiting for one, and one failure does not stop the others', async () => {
        const OTHER = '44444444-4444-4444-4444-444444444444';
        const calls = wire(context({ Status: 'Draft' }));
        InterviewInvites.Seams.FindDueDrafts = async () => [OTHER, APP];
        InterviewInvites.Seams.LoadContext = async (id) => {
            if (id === OTHER) throw new Error('Reading failed.');
            return context({ Status: 'Draft' });
        };
        const result = await new TestPreSubmissionAction().Run(runParams([], principal));
        expect(sentRows(calls).map((r) => r[0])).toEqual(['STD-1', 'STD-2']);
        expect(result).toMatchObject({ Success: false, ResultCode: 'ERROR', Message: `Sent 2 interview invitations. 1 failed: Application ${OTHER}: Reading failed.` });
    });

    it('reports nothing to send when no Draft is waiting', async () => {
        const calls = wire(context({ Status: 'Draft' }));
        InterviewInvites.Seams.FindDueDrafts = async () => [];
        expect((await new TestPreSubmissionAction().Run(runParams([], principal))).ResultCode).toBe('NOTHING_TO_SEND');
        expect(calls.Actions).toEqual([]);
    });

    it('while mail is down, a second sweep mints no new invite until the pending rows are stale', async () => {
        const calls = wire(context({ Status: 'Draft' }));
        InterviewInvites.Seams.FindDueDrafts = async () => [APP];
        InterviewInvites.Seams.Mail = async () => {
            throw new Error('The mail service is down.');
        };
        await new TestPreSubmissionAction().Run(runParams([], principal));
        expect(calls.Actions).toHaveLength(1);
        await new TestPreSubmissionAction().Run(runParams([], principal));
        expect(calls.Actions).toHaveLength(1);
        for (const row of calls.Invites) row.CreatedAt = new Date(Date.now() - (STALE_PENDING_INVITE_MINUTES + 1) * 60_000);
        await new TestPreSubmissionAction().Run(runParams([], principal));
        expect(calls.Actions).toHaveLength(2);
    });
});

describe('InterviewInvites.ServicePrincipal', () => {
    afterEach(() => vi.restoreAllMocks());

    it('is the active service user', () => {
        const active = { ...principal, IsActive: true } as UserInfo;
        vi.spyOn(UserCache.Instance, 'UserByID').mockReturnValue(active);
        expect(InterviewInvites.ServicePrincipal()).toBe(active);
    });

    it('refuses a missing or inactive service user', () => {
        const lookup = vi.spyOn(UserCache.Instance, 'UserByID').mockReturnValue(undefined);
        expect(() => InterviewInvites.ServicePrincipal()).toThrow('is missing or inactive');
        lookup.mockReturnValue({ ...principal, IsActive: false } as UserInfo);
        expect(() => InterviewInvites.ServicePrincipal()).toThrow('is missing or inactive');
    });
});
