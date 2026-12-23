import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ActionParam } from '@memberjunction/actions-base';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { InterviewInvites } from '@mj-biz-apps/credentialing-caliber-actions';
import { ASSESSMENT_SESSION_KEY, BaseAssessmentSessionProvider } from '@mj-biz-apps/credentialing-core-entities-server';
import { InterviewSessionProvider, type InterviewReads } from '../InterviewSessionProvider.js';

const APP = '22222222-2222-2222-2222-222222222222';
const STEP = '11111111-1111-1111-1111-111111111111';
const STEP_2 = '33333333-3333-3333-3333-333333333333';
const STD = 'AAAAAAAA-4444-4444-4444-444444444444';
const STD_2 = 'BBBBBBBB-6666-6666-6666-666666666666';
const STD_3 = 'CCCCCCCC-7777-7777-7777-777777777777';
const TOKEN = 'mj_ml_never_stored';
const provider = {} as IMetadataProvider;
const principal = { ID: 'service' } as UserInfo;

let reads: InterviewReads;
let minted: Array<{ Name: string; Params: ActionParam[]; User: UserInfo }>;
let mailed: number;
let claimed: number;

beforeEach(() => {
    minted = [];
    mailed = 0;
    claimed = 0;
    reads = { Invites: [{ StandardID: STD, CaliberStepID: STEP }], Standard: { Code: '2.2', Statement: 'Interview', InviteTTLHours: 72 }, Assessments: [], Sessions: [] };
    InterviewSessionProvider.Seams.LoadInvites = async () => reads.Invites;
    InterviewSessionProvider.Seams.LoadSessions = async () => reads.Sessions;
    InterviewSessionProvider.Seams.LoadStandard = async () => reads.Standard;
    InterviewSessionProvider.Seams.LoadAssessments = async () => reads.Assessments;
    InterviewInvites.Seams.InviteBase = () => 'https://api.example.test/interview';
    InterviewInvites.Seams.ServicePrincipal = () => principal;
    InterviewInvites.Seams.Mail = async () => { mailed++; return { Recipients: [], DryRun: true }; };
    InterviewInvites.Seams.ClaimPending = async () => { claimed++; return []; };
    InterviewInvites.Seams.RunAction = async (name, params, user) => {
        minted.push({ Name: name, Params: params, User: user });
        return {
            Success: true, Message: null, Params: [
                ...params,
                { Name: 'InviteScopeID', Type: 'Output', Value: 'scope-2' },
                { Name: 'InviteID', Type: 'Output', Value: 'invite-2' },
                { Name: 'InviteToken', Type: 'Output', Value: TOKEN },
                { Name: 'ExpiresAt', Type: 'Output', Value: '2026-12-24T00:00:00.000Z' },
            ],
        };
    };
});

afterEach(() => {
    for (const seams of [InterviewSessionProvider.Seams, InterviewInvites.Seams]) {
        for (const key of Object.keys(seams) as Array<keyof typeof seams>) {
            delete seams[key];
        }
    }
});

function finished(StepID = STEP): InterviewReads['Sessions'][number] {
    return { StepID, Finished: true, ResumableUntil: null };
}

/** An interview in progress that can be returned to for `ms` more; null before the visitor has connected. */
function active(ms: number | null, StepID = STEP): InterviewReads['Sessions'][number] {
    return { StepID, Finished: false, ResumableUntil: ms == null ? null : new Date(Date.now() + ms) };
}

function param(name: string): unknown {
    return minted[0]?.Params.find((p) => p.Name === name)?.Value;
}

describe('InterviewSessionProvider', () => {
    it('is what Credentialing finds when it looks for an online assessment', () => {
        const found = MJGlobal.Instance.ClassFactory.CreateInstance<BaseAssessmentSessionProvider>(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY);
        expect(found).toBeInstanceOf(InterviewSessionProvider);
    });

    it('is Ready once invited, and Awaiting Review for every standard of a Step whose interview is finished', async () => {
        reads.Invites = [{ StandardID: STD, CaliberStepID: STEP }, { StandardID: STD_2, CaliberStepID: STEP_2 }];
        reads.Sessions = [finished(STEP_2.toUpperCase())];
        expect([...(await new InterviewSessionProvider().States(APP, provider))]).toEqual([
            [STD.toLowerCase(), 'Ready'],
            [STD_2.toLowerCase(), 'Awaiting Review'],
        ]);
    });

    it.each([
        ['one that can be returned to', () => [active(60_000)], 'In Progress'],
        ['one that can be returned to, beside a finished one', () => [active(60_000), finished()], 'In Progress'],
        ['one left for too long, which is about to be scored', () => [active(-1)], 'Awaiting Review'],
        ['one nobody has connected to', () => [active(null)], 'Ready'],
        ['one on another Step', () => [active(60_000, STEP_2)], 'Ready'],
    ])('reports %s', async (_what, sessions, state) => {
        reads.Sessions = sessions();
        expect((await new InterviewSessionProvider().States(APP, provider)).get(STD.toLowerCase())).toBe(state);
    });

    it('lists nothing when no invitation went out', async () => {
        reads.Invites = [];
        expect((await new InterviewSessionProvider().States(APP, provider)).size).toBe(0);
    });

    it('throws when a read fails, rather than reporting a finished interview as ready', async () => {
        InterviewSessionProvider.Seams.LoadSessions = async () => { throw new Error('sessions unavailable'); };
        await expect(new InterviewSessionProvider().States(APP, provider)).rejects.toThrow('sessions unavailable');
    });

    it('mints a link on the invited Step for the application, as the service user, with no mail and no new invitation row', async () => {
        const out = await new InterviewSessionProvider().Start({ ApplicationID: APP, StandardID: STD.toLowerCase(), Continue: true }, provider);
        expect(new URL(out.Url).searchParams.get('ct')).toBe(TOKEN);
        expect(new URL(out.Url).searchParams.get('blueprint')).toBe(STEP);
        expect(out.ExpiresAt).toBe('2026-12-24T00:00:00.000Z');
        expect(minted).toHaveLength(1);
        expect(minted[0].User).toBe(principal);
        expect([param('StepID'), param('SubjectEntityName'), param('SubjectID'), param('TTLHours')]).toEqual([STEP, 'MJ_BizApps_Credentialing: Applications', APP, 72]);
        expect([mailed, claimed]).toEqual([0, 0]);
    });

    it('returns to an interview in progress without a new link, whose visitor would start over', async () => {
        reads.Sessions = [active(60_000)];
        const out = await new InterviewSessionProvider().Start({ ApplicationID: APP, StandardID: STD, Continue: true }, provider);
        expect(Object.fromEntries(new URL(out.Url).searchParams)).toEqual({ blueprint: STEP, redeemed: '1' });
        expect(out.ExpiresAt).toBe(reads.Sessions[0].ResumableUntil?.toISOString());
        expect(minted).toEqual([]);
    });

    it.each([
        ['another tab or browser asks: it does not hold that interview', false, 60_000],
        ['the interview can no longer be continued', true, -1],
    ])('mints a link when %s', async (_why, Continue, ms) => {
        reads.Sessions = [active(ms)];
        await new InterviewSessionProvider().Start({ ApplicationID: APP, StandardID: STD, Continue }, provider);
        expect(minted).toHaveLength(1);
    });

    it('refuses a standard that was never invited, without minting', async () => {
        await expect(new InterviewSessionProvider().Start({ ApplicationID: APP, StandardID: STD_2, Continue: false }, provider)).rejects.toThrow('has no interview invitation');
        expect(minted).toEqual([]);
    });

    it('says how long the applicant has to come back, for a new link and for one in progress', async () => {
        const start = (): ReturnType<InterviewSessionProvider['Start']> => new InterviewSessionProvider().Start({ ApplicationID: APP, StandardID: STD, Continue: true }, provider);
        expect((await start()).ReturnWithinMinutes).toBe(10);
        reads.Sessions = [active(60_000)];
        expect((await start()).ReturnWithinMinutes).toBe(10);
    });

    it('returns to the interview that can be returned to, whatever else is on the Step', async () => {
        reads.Sessions = [active(-1), active(60_000), finished()];
        await new InterviewSessionProvider().Start({ ApplicationID: APP, StandardID: STD, Continue: true }, provider);
        expect(minted).toEqual([]);
    });

    it('keeps an earlier attempt from staff while the applicant is still in another', async () => {
        reads.Invites = [{ StandardID: STD, CaliberStepID: STEP }, { StandardID: STD_2, CaliberStepID: STEP_2 }];
        reads.Assessments = [{ StepID: STEP, AssessmentID: 'partial' }, { StepID: STEP_2, AssessmentID: 'whole' }];
        reads.Sessions = [active(60_000, STEP.toUpperCase()), finished()];
        expect([...(await new InterviewSessionProvider().ReviewReferences(APP, provider))]).toEqual([[STD_2.toLowerCase(), 'whole']]);
        reads.Sessions = [active(-1), finished()];
        expect((await new InterviewSessionProvider().ReviewReferences(APP, provider)).get(STD.toLowerCase())).toBe('partial');
    });

    it('gives staff the newest assessment of every standard on the interviewed Step, and none for the others', async () => {
        reads.Invites = [{ StandardID: STD, CaliberStepID: STEP }, { StandardID: STD_2, CaliberStepID: STEP }, { StandardID: STD_3, CaliberStepID: STEP_2 }];
        reads.Assessments = [{ StepID: STEP.toUpperCase(), AssessmentID: 'newest' }, { StepID: STEP, AssessmentID: 'older' }];
        expect([...(await new InterviewSessionProvider().ReviewReferences(APP, provider))]).toEqual([
            [STD.toLowerCase(), 'newest'],
            [STD_2.toLowerCase(), 'newest'],
        ]);
    });
});
