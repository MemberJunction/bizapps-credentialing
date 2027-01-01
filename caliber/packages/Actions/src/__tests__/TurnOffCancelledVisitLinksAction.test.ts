import { afterEach, describe, expect, it } from 'vitest';
import { RunActionParams, type ActionParam, type ActionResultSimple } from '@memberjunction/actions-base';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseAction } from '@memberjunction/actions';
import { TURN_OFF_CANCELLED_VISIT_LINKS_ACTION, VISIT_INTERVIEW_INVITE_ENTITY } from '../constants.js';
import { InterviewInvites } from '../InterviewInvites.js';
import { TurnOffCancelledVisitLinksAction } from '../TurnOffCancelledVisitLinksAction.js';
import { VisitInterviewInvites, TURN_OFF_CANCELLED_PER_RUN, type VisitInterviewRecord, type VisitInviteRow } from '../VisitInterviewInvites.js';

const principal = { ID: 'service', Email: 'credentialing.caliber@memberjunction.local', IsActive: true } as UserInfo;
const provider = {} as IMetadataProvider;

class TestTurnOffAction extends TurnOffCancelledVisitLinksAction {
    public Run(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }
}

function runParams(prov?: IMetadataProvider): RunActionParams {
    const p = new RunActionParams();
    p.Params = [];
    p.ContextUser = principal;
    p.Filters = [];
    p.Provider = prov;
    return p;
}

function paramValue(params: ActionParam[] | undefined, name: string): unknown {
    return params?.find((p) => p.Name === name)?.Value;
}

afterEach(() => {
    for (const key of Object.keys(VisitInterviewInvites.Seams) as Array<keyof typeof VisitInterviewInvites.Seams>) {
        delete VisitInterviewInvites.Seams[key];
    }
    for (const key of Object.keys(InterviewInvites.Seams) as Array<keyof typeof InterviewInvites.Seams>) {
        delete InterviewInvites.Seams[key];
    }
});

describe('TurnOffCancelledVisitLinksAction', () => {
    it('registers under TURN_OFF_CANCELLED_VISIT_LINKS_ACTION with AuthorizesCaller = false', () => {
        expect(TurnOffCancelledVisitLinksAction.AuthorizesCaller).toBe(false);
        const created = MJGlobal.Instance.ClassFactory.CreateInstance<BaseAction>(BaseAction, TURN_OFF_CANCELLED_VISIT_LINKS_ACTION);
        expect(created).toBeInstanceOf(TurnOffCancelledVisitLinksAction);
    });

    it('returns SUCCESS with LinksTurnedOff 0 when no cancelled interview has an active link', async () => {
        InterviewInvites.Seams.ServicePrincipal = () => principal;
        VisitInterviewInvites.Seams.FindCancelledWithActiveLinks = async () => [];

        const result = await new TestTurnOffAction().Run(runParams(provider));
        expect(result.Success).toBe(true);
        expect(result.ResultCode).toBe('SUCCESS');
        expect(paramValue(result.Params, 'LinksTurnedOff')).toBe(0);
    });

    it('turns off links left active after TurnOffCancelled failed or was never called, oldest first, at most 100 per run, and reports LinksTurnedOff (links, not interviews)', async () => {
        InterviewInvites.Seams.ServicePrincipal = () => principal;
        const interviews = new Map<string, VisitInterviewRecord & { UpdatedAt: number }>();
        const invites: VisitInviteRow[] = [];
        const scopes: Array<{ ID: string; SubjectID: string; Status: 'Active' | 'Revoked' }> = [];

        // Create 105 cancelled interviews with active links, plus 5 already revoked (must not crowd out active ones).
        for (let i = 1; i <= 105; i++) {
            const ivId = `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
            interviews.set(ivId, {
                ID: ivId,
                ApplicationID: 'app-1',
                StandardID: 'std-1',
                PersonEmail: `p${i}@cedargrove.example`,
                DueAt: new Date('2027-02-01T00:00:00Z'),
                Status: 'Cancelled',
                UpdatedAt: i * 1000,
            });
            const invId = `50000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
            invites.push({
                ID: invId,
                SiteVisitInterviewID: ivId,
                CaliberStepID: 'step-1',
                InviteScopeID: null,
                SentAt: null,
                CreatedAt: new Date(i * 1000),
            });
            scopes.push({ ID: `scope-${i}-a`, SubjectID: invId, Status: 'Active' });
            if (i === 1) {
                // Interview 1 has two active links across two invite rows -> counts as 2 links turned off.
                const invId2 = '50000000-0000-4000-8000-999999999999';
                invites.push({
                    ID: invId2,
                    SiteVisitInterviewID: ivId,
                    CaliberStepID: 'step-1',
                    InviteScopeID: 'scope-1-b',
                    SentAt: new Date(i * 1000),
                    CreatedAt: new Date(i * 1000 + 1),
                });
                scopes.push({ ID: 'scope-1-b', SubjectID: invId2, Status: 'Active' });
            }
        }
        // Add an even older cancelled interview whose scope is already Revoked (must NOT be selected).
        const finishedId = '10000000-0000-4000-8000-000000000000';
        interviews.set(finishedId, {
            ID: finishedId,
            ApplicationID: 'app-1',
            StandardID: 'std-1',
            PersonEmail: 'done@cedargrove.example',
            DueAt: new Date('2027-02-01T00:00:00Z'),
            Status: 'Cancelled',
            UpdatedAt: 1,
        });
        invites.push({
            ID: '50000000-0000-4000-8000-000000000000',
            SiteVisitInterviewID: finishedId,
            CaliberStepID: 'step-1',
            InviteScopeID: 'scope-done',
            SentAt: new Date(1),
            CreatedAt: new Date(1),
        });
        scopes.push({ ID: 'scope-done', SubjectID: '50000000-0000-4000-8000-000000000000', Status: 'Revoked' });

        const processedOrder: string[] = [];
        VisitInterviewInvites.Seams.FindCancelledWithActiveLinks = async () => {
            const activeSubjects = new Set(scopes.filter((s) => s.Status === 'Active').map((s) => s.SubjectID));
            const activeInterviews = new Set(invites.filter((inv) => activeSubjects.has(inv.ID)).map((inv) => inv.SiteVisitInterviewID));
            return [...interviews.values()]
                .filter((iv) => iv.Status === 'Cancelled' && activeInterviews.has(iv.ID))
                .sort((a, b) => a.UpdatedAt - b.UpdatedAt)
                .slice(0, TURN_OFF_CANCELLED_PER_RUN)
                .map((iv) => iv.ID);
        };
        VisitInterviewInvites.Seams.RunWithLock = async (_id, _u, p, work) => work(p);
        VisitInterviewInvites.Seams.LoadInterview = async (id) => interviews.get(id) ?? null;
        VisitInterviewInvites.Seams.LoadInvitesForInterview = async (id) => {
            processedOrder.push(id);
            return invites.filter((inv) => inv.SiteVisitInterviewID === id);
        };
        VisitInterviewInvites.Seams.RevokeScopesForInvites = async (ids) => {
            const set = new Set(ids);
            let n = 0;
            for (const s of scopes) {
                if (set.has(s.SubjectID) && s.Status === 'Active') {
                    s.Status = 'Revoked';
                    n++;
                }
            }
            return n;
        };

        const run1 = await new TestTurnOffAction().Run(runParams(provider));
        expect(run1.Success).toBe(true);
        expect(run1.ResultCode).toBe('SUCCESS');
        expect(processedOrder).toHaveLength(100);
        expect(processedOrder[0]).toBe('10000000-0000-4000-8000-000000000001');
        expect(processedOrder[99]).toBe('10000000-0000-4000-8000-000000000100');
        expect(processedOrder).not.toContain(finishedId);
        // 100 interviews, interview 1 had 2 active links -> 101 links turned off.
        expect(paramValue(run1.Params, 'LinksTurnedOff')).toBe(101);

        // Second run picks up the remaining 5 interviews.
        const run2 = await new TestTurnOffAction().Run(runParams(provider));
        expect(run2.Success).toBe(true);
        expect(paramValue(run2.Params, 'LinksTurnedOff')).toBe(5);
        expect(scopes.filter((s) => s.Status === 'Active')).toHaveLength(0);
    });

    it('goes on after one interview fails, still sets LinksTurnedOff for the ones that worked, and returns ERROR', async () => {
        InterviewInvites.Seams.ServicePrincipal = () => principal;
        const IV_BAD = '10000000-0000-4000-8000-000000000001';
        const IV_GOOD = '10000000-0000-4000-8000-000000000002';

        VisitInterviewInvites.Seams.FindCancelledWithActiveLinks = async () => [IV_BAD, IV_GOOD];
        VisitInterviewInvites.Seams.RunWithLock = async (_id, _u, p, work) => work(p);
        VisitInterviewInvites.Seams.LoadInterview = async (id) => ({
            ID: id,
            ApplicationID: 'app-1',
            StandardID: 'std-1',
            PersonEmail: 'p@cedargrove.example',
            DueAt: new Date('2027-02-01T00:00:00Z'),
            Status: 'Cancelled',
        });
        VisitInterviewInvites.Seams.LoadInvitesForInterview = async (id) => [
            { ID: `inv-${id}`, SiteVisitInterviewID: id, CaliberStepID: 'step-1', InviteScopeID: null, SentAt: null, CreatedAt: new Date() },
        ];
        VisitInterviewInvites.Seams.RevokeScopesForInvites = async (ids) => {
            if (ids.includes(`inv-${IV_BAD}`)) {
                throw new Error('Transient SQL error');
            }
            return 2;
        };

        const result = await new TestTurnOffAction().Run(runParams(provider));
        expect(result.Success).toBe(false);
        expect(result.ResultCode).toBe('ERROR');
        expect(paramValue(result.Params, 'LinksTurnedOff')).toBe(2);
        expect(result.Message).toContain('1 interview failed');
    });

    it('uses the entity name constant for Visit Interview Invites', () => {
        expect(VISIT_INTERVIEW_INVITE_ENTITY).toBe('Credentialing Caliber: Visit Interview Invites');
    });

    it('requests an isolated provider when called without a caller provider (scheduled job path)', async () => {
        const result = await new TestTurnOffAction().Run(runParams(undefined));
        expect(result.Success).toBe(false);
        expect(result.ResultCode).toBe('ERROR');
        expect(result.Message).toContain('independent instance');
    });
});
