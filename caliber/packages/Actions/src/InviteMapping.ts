/**
 * The pure halves of sending a Caliber interview invitation: which standards get one, the `Caliber: Mint Widget
 * Invite` parameters and output, the hook context the hook target reads, the recipients, and the email itself.
 * No database and no MJ engine here, so every rule is unit-tested.
 */
import type { ActionParam } from '@memberjunction/actions-base';
import { UUIDsEqual } from '@memberjunction/global';
import { APPLICATIONS_ENTITY } from './constants.js';

/** When an Assessment standard is satisfied (`Standard.AssessmentTiming`). */
export type AssessmentTiming = 'Before Submission' | 'During Review';

/** The fields of a version's standard this add-on reads. */
export interface StandardRow {
    ID: string;
    Code: string;
    Statement: string;
    ResponseType: string;
    AssessmentTiming: string | null;
}

/** One `Credentialing Caliber: Interview Standards` mapping. */
export interface InterviewStandardRow {
    StandardID: string;
    CaliberStepID: string;
    InviteTTLHours: number | null;
}

/** A standard that gets an invitation, with the Caliber Step it maps to. */
export interface InviteTarget {
    StandardID: string;
    StandardCode: string;
    StandardStatement: string;
    CaliberStepID: string;
    InviteTTLHours: number | null;
}

/** What `Caliber: Mint Widget Invite` returns on success. */
export interface MintedInvite {
    InviteScopeID: string;
    InviteID: string;
    /** The raw credential. Only ever placed in the emailed link; never stored by this add-on. */
    InviteToken: string;
    ExpiresAt: Date;
}

/** The part of `Credentialing: Get Hook Context`'s `Context` output the hook target needs. */
export interface InviteHookContext {
    ApplicationID: string;
    SubjectID: string;
    ProgramName: string;
    StageCode: string | null;
}

/** An invitation email, rendered. */
export interface InvitationEmail {
    Subject: string;
    Body: string;
    HTMLBody: string;
    /**
     * The exact strings that carry the invite credential (the link, as written in the text body and as escaped in
     * the HTML body). The mailer withholds them from the Communication Log it writes.
     */
    WithheldFromLog: readonly string[];
}

/** What a Communication Log shows in place of the interview link. */
export const WITHHELD_LINK_TEXT = '[interview link withheld]';

/** `text` with every withheld string replaced by {@link WITHHELD_LINK_TEXT} (longest first, so no fragment survives). */
export function WithholdFromLog(text: string, withheld: readonly string[]): string {
    let out = text;
    for (const secret of [...withheld].filter((w) => w.length > 0).sort((a, b) => b.length - a.length)) {
        out = out.split(secret).join(WITHHELD_LINK_TEXT);
    }
    return out;
}

/**
 * The Assessment standards of `timing` that have an Interview Standard mapping and are in the application's scope
 * (`scopedStandardIDs` null = every standard of the version is in scope, as `ApplicationScopeSupport` returns for an
 * Initial application), in the order the standards were given.
 */
export function SelectInviteTargets(
    standards: readonly StandardRow[],
    mappings: readonly InterviewStandardRow[],
    timing: AssessmentTiming,
    scopedStandardIDs: ReadonlySet<string> | null,
): InviteTarget[] {
    const targets: InviteTarget[] = [];
    for (const standard of standards) {
        if (standard.ResponseType !== 'Assessment' || standard.AssessmentTiming !== timing) {
            continue;
        }
        if (scopedStandardIDs != null && !scopedStandardIDs.has(standard.ID.toLowerCase())) {
            continue;
        }
        const mapping = mappings.find((m) => UUIDsEqual(m.StandardID.trim(), standard.ID.trim()));
        if (mapping == null) {
            continue;
        }
        targets.push({
            StandardID: standard.ID,
            StandardCode: standard.Code,
            StandardStatement: standard.Statement,
            CaliberStepID: mapping.CaliberStepID,
            InviteTTLHours: mapping.InviteTTLHours,
        });
    }
    return targets;
}

/**
 * The targets grouped by Caliber Step, in the order each Step first appears. A Caliber session is identified by its
 * Step and its subject (the application), so one Step yields one interview per application: every standard mapped
 * to that Step is satisfied by that one interview, and gets one invitation (one mint, one email) between them.
 */
export function GroupTargetsByStep(targets: readonly InviteTarget[]): InviteTarget[][] {
    const groups: InviteTarget[][] = [];
    for (const target of targets) {
        const group = groups.find((g) => UUIDsEqual(g[0].CaliberStepID, target.CaliberStepID));
        if (group != null) {
            group.push(target);
        } else {
            groups.push([target]);
        }
    }
    return groups;
}

/**
 * One target standing for a Step's group, for the mint and the email: the codes and statements of every standard of
 * the group, and the shortest invite lifetime any of their mappings sets (null when none sets one).
 */
export function MergeStepTargets(group: readonly InviteTarget[]): InviteTarget {
    if (group.length === 0) {
        throw new Error('An invitation needs at least one standard.');
    }
    const ttls = group.map((t) => t.InviteTTLHours).filter((h): h is number => h != null);
    return {
        StandardID: group[0].StandardID,
        StandardCode: group.map((t) => t.StandardCode).join(', '),
        StandardStatement: group.map((t) => t.StandardStatement).join('\n\n'),
        CaliberStepID: group[0].CaliberStepID,
        InviteTTLHours: ttls.length === 0 ? null : Math.min(...ttls),
    };
}

/** An `InterviewInvite` row of the application, as the pending-claim step reads it under the application's lock. */
export interface ExistingInvite {
    ID: string;
    StandardID: string;
    /** Null while the invitation is pending (recorded, not yet minted and mailed). */
    SentAt: Date | null;
    CreatedAt: Date;
}

/** Which standards a run may invite, and which stale pending rows it replaces. */
export interface PendingInvitePlan {
    Claim: InviteTarget[];
    ReplaceIDs: string[];
}

/**
 * Decides, under the application's lock, which of `targets` this run records a pending invitation for: a standard
 * with no row, or whose only row is pending and older than `stalePendingMinutes` (a run that stopped between
 * recording and marking it sent; that row is replaced). A sent row, or a fresh pending one (another run is
 * minting and mailing it now), keeps the standard out.
 */
export function PlanPendingInvites(
    targets: readonly InviteTarget[],
    existing: readonly ExistingInvite[],
    now: Date,
    stalePendingMinutes: number,
): PendingInvitePlan {
    const staleBefore = now.getTime() - stalePendingMinutes * 60_000;
    const plan: PendingInvitePlan = { Claim: [], ReplaceIDs: [] };
    for (const target of targets) {
        const rows = existing.filter((e) => UUIDsEqual(e.StandardID, target.StandardID));
        if (rows.length === 0) {
            plan.Claim.push(target);
            continue;
        }
        if (rows.every((r) => r.SentAt == null && r.CreatedAt.getTime() < staleBefore)) {
            plan.Claim.push(target);
            plan.ReplaceIDs.push(...rows.map((r) => r.ID));
        }
    }
    return plan;
}

/** The subject a Caliber invite is minted against. */
export interface InviteSubject {
    EntityName: string;
    ID: string;
}

/** Input for building `Caliber: Mint Widget Invite` parameters for any subject entity. */
export interface MintInviteRequest {
    StepID: string;
    Subject: InviteSubject;
    Label: string;
    TTLHours: number | null;
}

/**
 * The input parameters of `Caliber: Mint Widget Invite` for any subject. Parameters are plain values
 * (`TTLHours` may be fractional and is omitted when null so the Step's own lifetime applies).
 */
export function BuildMintParamsFor(request: MintInviteRequest): ActionParam[] {
    const params: ActionParam[] = [
        { Name: 'StepID', Type: 'Input', Value: request.StepID },
        { Name: 'SubjectEntityName', Type: 'Input', Value: request.Subject.EntityName },
        { Name: 'SubjectID', Type: 'Input', Value: request.Subject.ID },
        { Name: 'Label', Type: 'Input', Value: request.Label },
    ];
    if (request.TTLHours != null) {
        params.push({ Name: 'TTLHours', Type: 'Input', Value: request.TTLHours });
    }
    return params;
}

/**
 * Builds the {@link MintInviteRequest} for a certification Assessment standard of an application:
 * the application is the subject, the label names only the standard code (never the applicant's name),
 * and the lifetime comes from the standard mapping.
 */
export function MintRequestForAssessment(target: InviteTarget, applicationID: string): MintInviteRequest {
    return {
        StepID: target.CaliberStepID,
        Subject: { EntityName: APPLICATIONS_ENTITY, ID: applicationID },
        Label: `Credentialing assessment ${target.StandardCode}`,
        TTLHours: target.InviteTTLHours,
    };
}

/**
 * The input parameters of `Caliber: Mint Widget Invite` for one target. The subject is the application, so the
 * Caliber invite scope (and every session started on it) carries the application's ID. The label names the
 * standard code only: Caliber shows it to operators, and it never carries the applicant's name.
 */
export function BuildMintParams(target: InviteTarget, applicationID: string): ActionParam[] {
    return BuildMintParamsFor(MintRequestForAssessment(target, applicationID));
}

function outputValue(params: readonly ActionParam[], name: string): unknown {
    return params.find((p) => p.Name.toLowerCase() === name.toLowerCase())?.Value;
}

function requiredText(params: readonly ActionParam[], name: string): string {
    const value = outputValue(params, name);
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new Error(`Caliber: Mint Widget Invite returned no ${name}.`);
    }
    return value.trim();
}

/** Reads the minted invite from `Caliber: Mint Widget Invite`'s output parameters; throws when one is missing. */
export function ReadMintOutput(params: readonly ActionParam[]): MintedInvite {
    const expiresRaw = requiredText(params, 'ExpiresAt');
    const expiresAt = new Date(expiresRaw);
    if (Number.isNaN(expiresAt.getTime())) {
        throw new Error(`Caliber: Mint Widget Invite returned an unreadable ExpiresAt ('${expiresRaw}').`);
    }
    return {
        InviteScopeID: requiredText(params, 'InviteScopeID'),
        InviteID: requiredText(params, 'InviteID'),
        InviteToken: requiredText(params, 'InviteToken'),
        ExpiresAt: expiresAt,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, name: string): string | null {
    const value = record[name];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Parses `Credentialing: Get Hook Context`'s `Context` output. Throws when the run is not about an application
 * (an `On Issued` / `On Cycle Opened` run): an interview invitation is always for an application.
 */
export function ParseHookContext(raw: unknown): InviteHookContext {
    if (typeof raw !== 'string' || raw.trim().length === 0) {
        throw new Error('Credentialing: Get Hook Context returned no Context.');
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error('Credentialing: Get Hook Context returned a Context that is not JSON.');
    }
    if (!isRecord(parsed)) {
        throw new Error('Credentialing: Get Hook Context returned a Context that is not an object.');
    }
    const applicationID = stringField(parsed, 'ApplicationID');
    if (applicationID == null) {
        throw new Error('This hook run is not about an application, so there is no one to invite to an interview.');
    }
    const subjectID = stringField(parsed, 'SubjectID');
    if (subjectID == null) {
        throw new Error('Credentialing: Get Hook Context returned no SubjectID.');
    }
    return {
        ApplicationID: applicationID,
        SubjectID: subjectID,
        ProgramName: stringField(parsed, 'ProgramName') ?? 'your credentialing program',
        StageCode: stringField(parsed, 'StageCode'),
    };
}

/**
 * The addresses an invitation goes to: the subject's contacts' user emails, else the subject's primary email.
 * Trimmed, lower-cased for de-duplication, blanks dropped, first spelling kept.
 */
export function ResolveRecipients(contactEmails: readonly (string | null)[], primaryEmail: string | null): string[] {
    const seen = new Set<string>();
    const recipients: string[] = [];
    const add = (email: string | null): void => {
        const trimmed = email?.trim() ?? '';
        if (trimmed.length === 0 || !trimmed.includes('@') || seen.has(trimmed.toLowerCase())) {
            return;
        }
        seen.add(trimmed.toLowerCase());
        recipients.push(trimmed);
    };
    contactEmails.forEach(add);
    if (recipients.length === 0) {
        add(primaryEmail);
    }
    return recipients;
}

function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function oneLine(text: string): string {
    return text.replace(/[\r\n]+/g, ' ').trim();
}

const UTC_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const UTC_MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/** Formats a due date in UTC like `Friday, January 15, 2027 at 5:00 PM UTC`, independent of host locale or time zone. */
export function FormatVisitDueAtUTC(dueAt: Date): string {
    const weekday = UTC_WEEKDAYS[dueAt.getUTCDay()];
    const month = UTC_MONTHS[dueAt.getUTCMonth()];
    const day = dueAt.getUTCDate();
    const year = dueAt.getUTCFullYear();
    const hours24 = dueAt.getUTCHours();
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    const minutes = String(dueAt.getUTCMinutes()).padStart(2, '0');
    return `${weekday}, ${month} ${day}, ${year} at ${hours12}:${minutes} ${period} UTC`;
}

/** The invitation email for one staff interview that is part of a site visit. */
export function ComposeVisitInvitationEmail(input: {
    Organization: string;
    Applicant: string;
    Program: string;
    StandardStatement: string;
    MaxDurationSeconds: number | null;
    DueAt: Date;
    Link: string;
    InviteToken?: string;
}): InvitationEmail {
    const organization = oneLine(input.Organization);
    const applicant = oneLine(input.Applicant);
    const program = oneLine(input.Program);
    const statement = input.StandardStatement.trim();
    const due = FormatVisitDueAtUTC(input.DueAt);
    const minutes = input.MaxDurationSeconds != null && input.MaxDurationSeconds > 0
        ? Math.ceil(input.MaxDurationSeconds / 60)
        : null;
    const timingLine = minutes != null
        ? `It takes up to ${minutes} minute${minutes === 1 ? '' : 's'}. Please finish by ${due}.`
        : `Please finish by ${due}.`;

    const subject = `${organization} would like to interview you`;
    const body = [
        `${organization} is visiting ${applicant} for ${program}. As part of the visit, you are invited to an interview with an AI interviewer.`,
        '',
        `It is about: ${statement}`,
        timingLine,
        '',
        `Start here: ${input.Link}`,
        '',
        'Your answers are scored by AI and read by a person. Your employer can see whether you finished, but not your answers. The visiting team may use what it learns in its report. This link is only for you.',
    ].join('\n');
    const html = [
        `<p>${escapeHtml(organization)} is visiting ${escapeHtml(applicant)} for ${escapeHtml(program)}. As part of the visit, you are invited to an interview with an AI interviewer.</p>`,
        `<p>It is about: ${escapeHtml(statement)}<br>${escapeHtml(timingLine)}</p>`,
        `<p>Start here: <a href="${escapeHtml(input.Link)}">Start the interview</a></p>`,
        '<p>Your answers are scored by AI and read by a person. Your employer can see whether you finished, but not your answers. The visiting team may use what it learns in its report. This link is only for you.</p>',
    ].join('\n');

    const withheld: string[] = [input.Link, escapeHtml(input.Link)];
    if (input.InviteToken != null && input.InviteToken.length > 0) {
        withheld.push(input.InviteToken, escapeHtml(input.InviteToken));
    }
    return { Subject: subject, Body: body, HTMLBody: html, WithheldFromLog: withheld };
}

/** The invitation email for one standard. The link is the only place the invite credential appears. */
export function ComposeInvitationEmail(input: {
    ProgramName: string;
    StandardCode: string;
    StandardStatement: string;
    Link: string;
    ExpiresAt: Date;
}): InvitationEmail {
    const expires = input.ExpiresAt.toUTCString();
    const subject = `Your interview for ${input.ProgramName}`;
    const body = [
        `Your application for ${input.ProgramName} includes an interview for assessment ${input.StandardCode}:`,
        input.StandardStatement,
        '',
        `Start the interview here: ${input.Link}`,
        '',
        `This link is personal to your application and expires ${expires}.`,
    ].join('\n');
    const html = [
        `<p>Your application for ${escapeHtml(input.ProgramName)} includes an interview for assessment ${escapeHtml(input.StandardCode)}:</p>`,
        `<blockquote>${escapeHtml(input.StandardStatement)}</blockquote>`,
        `<p><a href="${escapeHtml(input.Link)}">Start the interview</a></p>`,
        `<p>This link is personal to your application and expires ${escapeHtml(expires)}.</p>`,
    ].join('\n');
    return { Subject: subject, Body: body, HTMLBody: html, WithheldFromLog: [input.Link, escapeHtml(input.Link)] };
}
