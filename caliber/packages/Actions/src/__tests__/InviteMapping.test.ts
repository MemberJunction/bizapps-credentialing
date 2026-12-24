import { describe, expect, it } from 'vitest';
import {
    BuildMintParams,
    BuildMintParamsFor,
    ComposeInvitationEmail,
    ComposeVisitInvitationEmail,
    FormatVisitDueAtUTC,
    GroupTargetsByStep,
    MergeStepTargets,
    MintRequestForAssessment,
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
import { VISIT_INTERVIEW_INVITE_ENTITY } from '../constants.js';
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

    it('builds the same MintInviteRequest via MintRequestForAssessment', () => {
        expect(MintRequestForAssessment(target, APP)).toEqual({
            StepID: STEP,
            Subject: { EntityName: 'MJ_BizApps_Credentialing: Applications', ID: APP },
            Label: 'Credentialing assessment 2.1',
            TTLHours: 48,
        });
        expect(BuildMintParamsFor(MintRequestForAssessment(target, APP))).toEqual(BuildMintParams(target, APP));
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

describe('BuildMintParamsFor', () => {
    it('accepts a custom subject entity and fractional TTLHours as plain values', () => {
        expect(BuildMintParamsFor({
            StepID: STEP,
            Subject: { EntityName: VISIT_INTERVIEW_INVITE_ENTITY, ID: 'invite-row-1' },
            Label: 'Site visit interview 4.2',
            TTLHours: 1.5,
        })).toEqual([
            { Name: 'StepID', Type: 'Input', Value: STEP },
            { Name: 'SubjectEntityName', Type: 'Input', Value: VISIT_INTERVIEW_INVITE_ENTITY },
            { Name: 'SubjectID', Type: 'Input', Value: 'invite-row-1' },
            { Name: 'Label', Type: 'Input', Value: 'Site visit interview 4.2' },
            { Name: 'TTLHours', Type: 'Input', Value: 1.5 },
        ]);
        expect(BuildMintParamsFor({
            StepID: STEP,
            Subject: { EntityName: VISIT_INTERVIEW_INVITE_ENTITY, ID: 'invite-row-1' },
            Label: 'Site visit interview 4.2',
            TTLHours: null,
        }).some((p) => p.Name === 'TTLHours')).toBe(false);
    });
});

describe('FormatVisitDueAtUTC & ComposeVisitInvitationEmail', () => {
    it('formats the due time in UTC regardless of locale or host time zone', () => {
        expect(FormatVisitDueAtUTC(new Date('2027-01-15T17:00:00.000Z'))).toBe('Friday, January 15, 2027 at 5:00 PM UTC');
        expect(FormatVisitDueAtUTC(new Date('2027-01-15T00:05:00.000Z'))).toBe('Friday, January 15, 2027 at 12:05 AM UTC');
        expect(FormatVisitDueAtUTC(new Date('2027-01-15T12:00:00.000Z'))).toBe('Friday, January 15, 2027 at 12:00 PM UTC');
    });

    it('renders the exact site visit email with rounded-up minutes, single-line subject, escaped HTML, and withheld link and token', () => {
        const token = 'mj_ml_visit_tok';
        const link = `https://api.example.test/interview?blueprint=${STEP}&ct=${token}`;
        const email = ComposeVisitInvitationEmail({
            Organization: 'Northwind\r\n<Accreditation>',
            Applicant: 'Cedar & Grove',
            Program: 'Safety "Plus"',
            StandardStatement: 'Emergency <drills> are held.',
            MaxDurationSeconds: 901, // 15m 1s -> 16 minutes
            DueAt: new Date('2027-01-15T17:00:00.000Z'),
            Link: link,
            InviteToken: token,
        });

        expect(email.Subject).toBe('Northwind <Accreditation> would like to interview you');
        expect(email.Subject).not.toMatch(/[\r\n]/);
        expect(email.Body).toBe([
            'Northwind <Accreditation> is visiting Cedar & Grove for Safety "Plus". As part of the visit, you are invited to an interview with an AI interviewer.',
            '',
            'It is about: Emergency <drills> are held.',
            'It takes up to 16 minutes. Please finish by Friday, January 15, 2027 at 5:00 PM UTC.',
            '',
            `Start here: ${link}`,
            '',
            'Your answers are scored by AI and read by a person. Your employer can see whether you finished, but not your answers. The visiting team may use what it learns in its report. This link is only for you.',
        ].join('\n'));
        expect(email.HTMLBody).toContain('Northwind &lt;Accreditation&gt;');
        expect(email.HTMLBody).toContain('Cedar &amp; Grove');
        expect(email.HTMLBody).toContain('Safety &quot;Plus&quot;');
        expect(email.HTMLBody).toContain('Emergency &lt;drills&gt; are held.');
        expect(email.HTMLBody).toContain('It takes up to 16 minutes. Please finish by Friday, January 15, 2027 at 5:00 PM UTC.');
        expect(email.HTMLBody).toContain(`href="https://api.example.test/interview?blueprint=${STEP}&amp;ct=${token}"`);
        expect(WithholdFromLog(email.Body, email.WithheldFromLog)).not.toContain(token);
        expect(WithholdFromLog(email.HTMLBody, email.WithheldFromLog)).not.toContain(token);
        expect(WithholdFromLog(email.Body, email.WithheldFromLog)).toContain(WITHHELD_LINK_TEXT);
    });

    it('omits the duration sentence when MaxDurationSeconds is null', () => {
        const email = ComposeVisitInvitationEmail({
            Organization: 'Northwind',
            Applicant: 'Cedar Grove',
            Program: 'Safety',
            StandardStatement: 'Emergency drills.',
            MaxDurationSeconds: null,
            DueAt: new Date('2027-01-15T17:00:00.000Z'),
            Link: 'https://api.example.test/interview?blueprint=s&ct=t',
        });
        expect(email.Body).toContain('It is about: Emergency drills.\nPlease finish by Friday, January 15, 2027 at 5:00 PM UTC.');
        expect(email.Body).not.toContain('It takes up to');
    });
});
