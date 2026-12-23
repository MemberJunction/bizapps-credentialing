import { describe, expect, it } from 'vitest';
import {
    BuildMintParams,
    ComposeInvitationEmail,
    GroupTargetsByStep,
    MergeStepTargets,
    ParseHookContext,
    PlanPendingInvites,
    WITHHELD_LINK_TEXT,
    WithholdFromLog,
    type InviteTarget,
    ReadMintOutput,
    ResolveRecipients,
    SelectInviteTargets,
    type InterviewStandardRow,
    type StandardRow,
} from '../InviteMapping.js';
import { ReadMailSettings } from '../InviteMailer.js';

const STEP = '11111111-1111-1111-1111-111111111111';
const APP = '22222222-2222-2222-2222-222222222222';

function standard(id: string, code: string, timing: string | null, responseType = 'Assessment'): StandardRow {
    return { ID: id, Code: code, Statement: `Statement ${code}`, ResponseType: responseType, AssessmentTiming: timing };
}

describe('SelectInviteTargets', () => {
    const standards = [
        standard('A0000000-0000-0000-0000-000000000001', '1.1', 'During Review'),
        standard('A0000000-0000-0000-0000-000000000002', '1.2', 'Before Submission'),
        standard('A0000000-0000-0000-0000-000000000003', '1.3', 'During Review'),
        standard('A0000000-0000-0000-0000-000000000004', '1.4', null, 'Narrative'),
    ];
    const mappings: InterviewStandardRow[] = [
        { StandardID: 'a0000000-0000-0000-0000-000000000001', CaliberStepID: STEP, InviteTTLHours: 72 },
        { StandardID: 'A0000000-0000-0000-0000-000000000002', CaliberStepID: STEP, InviteTTLHours: null },
        { StandardID: 'A0000000-0000-0000-0000-000000000004', CaliberStepID: STEP, InviteTTLHours: null },
    ];

    it('keeps mapped Assessment standards of the timing, matching IDs case-insensitively', () => {
        const targets = SelectInviteTargets(standards, mappings, 'During Review', null);
        expect(targets).toEqual([
            { StandardID: standards[0].ID, StandardCode: '1.1', StandardStatement: 'Statement 1.1', CaliberStepID: STEP, InviteTTLHours: 72 },
        ]);
    });

    it('selects Before Submission standards separately', () => {
        expect(SelectInviteTargets(standards, mappings, 'Before Submission', null).map((t) => t.StandardCode)).toEqual(['1.2']);
    });

    it('drops standards outside the application scope', () => {
        expect(SelectInviteTargets(standards, mappings, 'During Review', new Set(['a0000000-0000-0000-0000-000000000003']))).toEqual([]);
    });

    it('never selects a non-Assessment standard even when mapped', () => {
        expect(SelectInviteTargets(standards, mappings, 'During Review', null).some((t) => t.StandardCode === '1.4')).toBe(false);
    });
});

describe('BuildMintParams', () => {
    const target = { StandardID: 'S', StandardCode: '2.1', StandardStatement: 's', CaliberStepID: STEP, InviteTTLHours: 48 };

    it('maps the step, the application as subject, a label without personal data, and the TTL', () => {
        expect(BuildMintParams(target, APP)).toEqual([
            { Name: 'StepID', Type: 'Input', Value: STEP },
            { Name: 'SubjectEntityName', Type: 'Input', Value: 'MJ_BizApps_Credentialing: Applications' },
            { Name: 'SubjectID', Type: 'Input', Value: APP },
            { Name: 'Label', Type: 'Input', Value: 'Credentialing assessment 2.1' },
            { Name: 'TTLHours', Type: 'Input', Value: 48 },
        ]);
    });

    it('omits TTLHours so the Step lifetime applies when the mapping has none', () => {
        expect(BuildMintParams({ ...target, InviteTTLHours: null }, APP).some((p) => p.Name === 'TTLHours')).toBe(false);
    });
});

describe('ReadMintOutput', () => {
    const output = [
        { Name: 'StepID', Type: 'Input' as const, Value: STEP },
        { Name: 'InviteScopeID', Type: 'Output' as const, Value: 'scope-1' },
        { Name: 'InviteID', Type: 'Output' as const, Value: 'invite-1' },
        { Name: 'InviteToken', Type: 'Output' as const, Value: 'mj_ml_secret' },
        { Name: 'ExpiresAt', Type: 'Output' as const, Value: '2026-12-01T00:00:00.000Z' },
    ];

    it('reads the scope, invite, token and expiry', () => {
        expect(ReadMintOutput(output)).toEqual({
            InviteScopeID: 'scope-1',
            InviteID: 'invite-1',
            InviteToken: 'mj_ml_secret',
            ExpiresAt: new Date('2026-12-01T00:00:00.000Z'),
        });
    });

    it('throws when the token is missing', () => {
        expect(() => ReadMintOutput(output.filter((p) => p.Name !== 'InviteToken'))).toThrow('returned no InviteToken');
    });

    it('throws on an unreadable expiry', () => {
        expect(() => ReadMintOutput(output.map((p) => (p.Name === 'ExpiresAt' ? { ...p, Value: 'soon' } : p)))).toThrow('unreadable ExpiresAt');
    });
});

describe('ParseHookContext', () => {
    it('reads the application, subject, program and stage', () => {
        const raw = JSON.stringify({ ApplicationID: APP, SubjectID: 'subj', ProgramName: 'Pool Safety', StageCode: 'In Review', Answers: [] });
        expect(ParseHookContext(raw)).toEqual({ ApplicationID: APP, SubjectID: 'subj', ProgramName: 'Pool Safety', StageCode: 'In Review' });
    });

    it('refuses a run with no application', () => {
        expect(() => ParseHookContext(JSON.stringify({ ApplicationID: null, SubjectID: 's' }))).toThrow('not about an application');
    });

    it('refuses a Context that is not JSON', () => {
        expect(() => ParseHookContext('{nope')).toThrow('not JSON');
    });
});

describe('ResolveRecipients', () => {
    it('uses contact emails, de-duplicated case-insensitively, ignoring blanks', () => {
        expect(ResolveRecipients(['A@x.test', 'a@x.test', null, ' ', 'b@x.test'], 'primary@x.test')).toEqual(['A@x.test', 'b@x.test']);
    });

    it('falls back to the primary email only when no contact has one', () => {
        expect(ResolveRecipients([null], 'primary@x.test')).toEqual(['primary@x.test']);
        expect(ResolveRecipients([], null)).toEqual([]);
    });
});

describe('ComposeInvitationEmail', () => {
    it('carries the link and escapes HTML', () => {
        const email = ComposeInvitationEmail({
            ProgramName: 'Risk <Pool>',
            StandardCode: '2.1',
            StandardStatement: 'Explain & defend',
            Link: 'http://localhost:4810/interview?blueprint=s&ct=mj_ml_x',
            ExpiresAt: new Date('2026-12-01T00:00:00Z'),
        });
        expect(email.Subject).toBe('Your interview for Risk <Pool>');
        expect(email.Body).toContain('http://localhost:4810/interview?blueprint=s&ct=mj_ml_x');
        expect(email.HTMLBody).toContain('Risk &lt;Pool&gt;');
        expect(email.HTMLBody).toContain('Explain &amp; defend');
        expect(email.HTMLBody).toContain('href="http://localhost:4810/interview?blueprint=s&amp;ct=mj_ml_x"');
    });
});

describe('ReadMailSettings', () => {
    it('defaults to SendGrid Email, real sends, no sender', () => {
        expect(ReadMailSettings({})).toEqual({ Provider: 'SendGrid', MessageType: 'Email', From: null, DryRun: false });
    });

    it('reads the add-on settings and falls back to Caliber\'s default sender', () => {
        expect(ReadMailSettings({ CREDENTIALING_CALIBER_MAIL_PROVIDER: 'Microsoft Graph', CREDENTIALING_CALIBER_MAIL_DRY_RUN: 'TRUE', CALIBER_COMMS_DEFAULT_FROM: 'c@x.test' }))
            .toEqual({ Provider: 'Microsoft Graph', MessageType: 'Email', From: 'c@x.test', DryRun: true });
    });
});

describe('ComposeInvitationEmail withheld strings', () => {
    it('names the link as written in both bodies, so the log can withhold every copy', () => {
        const link = 'http://localhost:4810/interview?blueprint=s&ct=mj_ml_x';
        const email = ComposeInvitationEmail({ ProgramName: 'P', StandardCode: '2.1', StandardStatement: 'S', Link: link, ExpiresAt: new Date('2026-12-01T00:00:00Z') });
        expect(email.WithheldFromLog).toEqual([link, 'http://localhost:4810/interview?blueprint=s&amp;ct=mj_ml_x']);
        const logged = WithholdFromLog(email.Body, email.WithheldFromLog) + WithholdFromLog(email.HTMLBody, email.WithheldFromLog);
        expect(logged).not.toContain('mj_ml_x');
        expect(logged).toContain(WITHHELD_LINK_TEXT);
    });
});

function target(id: string, step: string, ttl: number | null = null): InviteTarget {
    return { StandardID: id, StandardCode: `C-${id}`, StandardStatement: `S-${id}`, CaliberStepID: step, InviteTTLHours: ttl };
}

const OTHER_STEP = '99999999-9999-9999-9999-999999999999';

describe('GroupTargetsByStep / MergeStepTargets', () => {
    it('groups standards of one Step (ignoring case) in first-seen order', () => {
        const groups = GroupTargetsByStep([target('a', STEP), target('b', OTHER_STEP), target('c', STEP.toUpperCase())]);
        expect(groups.map((g) => g.map((t) => t.StandardID))).toEqual([['a', 'c'], ['b']]);
    });

    it('merges a group into one mint target: every code and statement, the shortest lifetime', () => {
        const merged = MergeStepTargets([target('a', STEP, 72), target('b', STEP, null), target('c', STEP, 24)]);
        expect(merged).toEqual({ StandardID: 'a', StandardCode: 'C-a, C-b, C-c', StandardStatement: 'S-a\n\nS-b\n\nS-c', CaliberStepID: STEP, InviteTTLHours: 24 });
        expect(MergeStepTargets([target('a', STEP)]).InviteTTLHours).toBeNull();
    });
});

describe('PlanPendingInvites', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const minutesAgo = (m: number): Date => new Date(now.getTime() - m * 60_000);

    it('claims a standard with no row', () => {
        expect(PlanPendingInvites([target('a', STEP)], [], now, 30)).toEqual({ Claim: [target('a', STEP)], ReplaceIDs: [] });
    });

    it('skips a sent standard and a fresh pending one (another run is sending it)', () => {
        const plan = PlanPendingInvites([target('a', STEP), target('b', STEP)], [
            { ID: 'r1', StandardID: 'A', SentAt: minutesAgo(600), CreatedAt: minutesAgo(600) },
            { ID: 'r2', StandardID: 'b', SentAt: null, CreatedAt: minutesAgo(5) },
        ], now, 30);
        expect(plan).toEqual({ Claim: [], ReplaceIDs: [] });
    });

    it('replaces a pending row a stopped run left past the stale window', () => {
        const plan = PlanPendingInvites([target('a', STEP)], [{ ID: 'r1', StandardID: 'a', SentAt: null, CreatedAt: minutesAgo(31) }], now, 30);
        expect(plan).toEqual({ Claim: [target('a', STEP)], ReplaceIDs: ['r1'] });
    });
});
