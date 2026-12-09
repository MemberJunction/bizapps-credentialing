/**
 * Pure rules for Credentialing's in-space experience: who is on which band, which tabs, chips and header actions a
 * viewer gets, the applicant's "needs you" list and the staff risk signals. No Angular, no data access: every rule
 * here is unit-tested without a DOM.
 */
import type {
    ApplicantConditionView,
    ApplicationDetail,
    ApplicationStatus,
    DecisionConditionView,
    DocumentLedger,
    MyApplication,
    MyCredential,
} from '@mj-biz-apps/credentialing-core';
import { CREDENTIALING_SPACE_TYPES } from '@mj-biz-apps/credentialing-core';
import { CredentialingRole } from '../application/area-nav';

/** The band a viewer sees a Credentialing space through. */
export type SpaceViewerBand = 'Team' | 'Shared';

/** The keys of every tab Credentialing contributes to its spaces. */
export const CredentialingTabKey = {
    Standards: 'standards',
    Documents: 'documents',
    ReportResponse: 'report-response',
    Decision: 'decision',
    Review: 'review',
    Checks: 'checks',
    Conditions: 'conditions',
    History: 'history',
    Application: 'credentialing-application',
    ReviewWorkspace: 'review-workspace',
    Meetings: 'meetings',
} as const;
export type CredentialingTabKeyValue = (typeof CredentialingTabKey)[keyof typeof CredentialingTabKey];

/** The registration key of the Meetings tab another package provides (`@RegisterClass(BaseSpaceTab, …)`). */
export const CREDENTIALING_MEETINGS_TAB_REGISTRATION = 'credentialing:meetings';

/** One tab in a space's plan: what it is, and which band may see it. */
export interface CredentialingTabPlanItem {
    Key: CredentialingTabKeyValue;
    Label: string;
    Icon: string;
    SortKey: number;
    Side: SpaceViewerBand;
}

/** The spaces sealed from the applicant: the review panel and the review teams under it. */
const SEALED_SPACE_TYPES: ReadonlySet<string> = new Set<string>([
    CREDENTIALING_SPACE_TYPES.ReviewPanel,
    CREDENTIALING_SPACE_TYPES.DeskReviewTeam,
    CREDENTIALING_SPACE_TYPES.SiteVisitTeam,
    CREDENTIALING_SPACE_TYPES.OralBoard,
]);

const APPLICATION_SPACE_TABS: readonly CredentialingTabPlanItem[] = [
    { Key: CredentialingTabKey.Standards, Label: 'Standards', Icon: 'fa-solid fa-list-check', SortKey: 12, Side: 'Shared' },
    { Key: CredentialingTabKey.Documents, Label: 'Documents', Icon: 'fa-solid fa-folder-open', SortKey: 14, Side: 'Shared' },
    { Key: CredentialingTabKey.ReportResponse, Label: 'Report response', Icon: 'fa-solid fa-reply', SortKey: 16, Side: 'Shared' },
    { Key: CredentialingTabKey.Decision, Label: 'Decision', Icon: 'fa-solid fa-stamp', SortKey: 18, Side: 'Shared' },
    { Key: CredentialingTabKey.Review, Label: 'Review', Icon: 'fa-solid fa-clipboard-check', SortKey: 60, Side: 'Team' },
    { Key: CredentialingTabKey.Checks, Label: 'Checks', Icon: 'fa-solid fa-shield-halved', SortKey: 62, Side: 'Team' },
    { Key: CredentialingTabKey.Conditions, Label: 'Conditions', Icon: 'fa-solid fa-clipboard-list', SortKey: 64, Side: 'Team' },
    { Key: CredentialingTabKey.History, Label: 'History', Icon: 'fa-solid fa-clock-rotate-left', SortKey: 66, Side: 'Team' },
];

const SEALED_SPACE_TABS: readonly CredentialingTabPlanItem[] = [
    { Key: CredentialingTabKey.Application, Label: 'Application', Icon: 'fa-solid fa-file-shield', SortKey: 15, Side: 'Team' },
    { Key: CredentialingTabKey.ReviewWorkspace, Label: 'Review workspace', Icon: 'fa-solid fa-magnifying-glass-chart', SortKey: 16, Side: 'Team' },
    { Key: CredentialingTabKey.Meetings, Label: 'Meetings', Icon: 'fa-solid fa-calendar-days', SortKey: 45, Side: 'Team' },
];

/** Whether `code` is one of the sealed Credentialing spaces (the panel or a review team). */
export function IsSealedCredentialingSpace(code: string | null | undefined): boolean {
    return SEALED_SPACE_TYPES.has((code ?? '').trim().toLowerCase());
}

/** Whether `code` is the application space type. */
export function IsApplicationSpace(code: string | null | undefined): boolean {
    return (code ?? '').trim().toLowerCase() === CREDENTIALING_SPACE_TYPES.Application;
}

/**
 * The tabs a viewer on `band` gets in a space of type `code`. A Team-side tab never reaches a Shared viewer. Sealed
 * spaces hold no Shared seat, so their tabs are Team-side and a Shared viewer (who cannot be there) gets none.
 */
export function CredentialingTabPlan(code: string | null | undefined, band: SpaceViewerBand): CredentialingTabPlanItem[] {
    const all = IsApplicationSpace(code) ? APPLICATION_SPACE_TABS : IsSealedCredentialingSpace(code) ? SEALED_SPACE_TABS : [];
    return all.filter((tab) => tab.Side === 'Shared' || band === 'Team');
}

function holdsRole(roleNames: readonly string[], role: string): boolean {
    const wanted = role.trim().toLowerCase();
    return roleNames.some((r) => (r ?? '').trim().toLowerCase() === wanted);
}

/** Whether the roles include Credentialing Staff or Credentialing Admin. */
export function HoldsStaffRole(roleNames: readonly string[]): boolean {
    return holdsRole(roleNames, CredentialingRole.Staff) || holdsRole(roleNames, CredentialingRole.Admin);
}

/**
 * The viewer's band: the seat's band when the viewer holds one on the space; with no seat known, Team for a holder
 * of Credentialing Staff/Admin and Shared for everyone else (an unknown viewer never sees Team content).
 */
export function ResolveViewerBand(seatBand: SpaceViewerBand | null | undefined, roleNames: readonly string[]): SpaceViewerBand {
    if (seatBand === 'Team' || seatBand === 'Shared') {
        return seatBand;
    }
    return HoldsStaffRole(roleNames) ? 'Team' : 'Shared';
}

/**
 * The band the UI driver gates on before (or after) the space's bundle has loaded: the bundle's when there is one;
 * otherwise Team in a sealed space (it holds no Shared seat), and by the roles in the application space.
 */
export function DriverViewerBand(code: string | null | undefined, bundleBand: SpaceViewerBand | null | undefined, roleNames: readonly string[]): SpaceViewerBand {
    if (bundleBand === 'Team' || bundleBand === 'Shared') {
        return bundleBand;
    }
    if (IsSealedCredentialingSpace(code)) {
        return 'Team';
    }
    return ResolveViewerBand(null, roleNames);
}

// ---------------------------------------------------------------------------------------------------------------
// Needs you
// ---------------------------------------------------------------------------------------------------------------

/** One thing the applicant owes on an application. */
export interface NeedsYouItem {
    Key: string;
    Label: string;
    Detail: string | null;
    Tab: CredentialingTabKeyValue;
    Tone: 'info' | 'warn' | 'danger';
}

/** What the "needs you" list is built from. */
export interface NeedsYouInput {
    Application: Pick<MyApplication, 'ApplicationID' | 'Status' | 'ConfirmedCount' | 'StandardCount'>;
    Ledger: Pick<DocumentLedger, 'Rows'> | null;
    Conditions: readonly ApplicantConditionView[];
    ReportResponseDueOn?: string | null;
}

const NEEDS_YOU_DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

/** A short UTC date, or the raw text when it does not parse. */
export function FormatShortDate(iso: string | null | undefined): string | null {
    if (!iso) {
        return null;
    }
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? iso : NEEDS_YOU_DATE.format(parsed);
}

/**
 * The applicant's "needs you" list for one application: standards to confirm and the submission while Draft, the
 * information request, the team report response, required documents still missing, and conditions still open.
 */
export function BuildNeedsYou(input: NeedsYouInput): NeedsYouItem[] {
    const items: NeedsYouItem[] = [];
    const app = input.Application;
    if (app.Status === 'Draft') {
        const remaining = Math.max(0, app.StandardCount - app.ConfirmedCount);
        if (remaining > 0) {
            items.push({
                Key: 'confirm-standards',
                Label: `Confirm ${remaining} standard${remaining === 1 ? '' : 's'}`,
                Detail: `${app.ConfirmedCount} of ${app.StandardCount} confirmed`,
                Tab: CredentialingTabKey.Standards,
                Tone: 'info',
            });
        } else {
            items.push({ Key: 'submit', Label: 'Submit your application', Detail: 'Every standard is confirmed', Tab: CredentialingTabKey.Standards, Tone: 'warn' });
        }
    }
    if (app.Status === 'Info Requested') {
        items.push({ Key: 'info-requested', Label: 'Respond to the information request', Detail: null, Tab: CredentialingTabKey.Standards, Tone: 'warn' });
    }
    if (app.Status === 'Response to Report') {
        const due = FormatShortDate(input.ReportResponseDueOn);
        items.push({
            Key: 'report-response',
            Label: 'Respond to the team report',
            Detail: due ? `Due ${due}` : null,
            Tab: CredentialingTabKey.ReportResponse,
            Tone: 'warn',
        });
    }
    for (const row of input.Ledger?.Rows ?? []) {
        if (row.IsRequired && !row.Locked && row.Document == null && row.Attestation == null) {
            items.push({ Key: `document:${row.RequirementID}`, Label: `Upload ${row.Name}`, Detail: 'Required document', Tab: CredentialingTabKey.Documents, Tone: 'info' });
        }
    }
    for (const cond of input.Conditions) {
        if (cond.Status !== 'Open') {
            continue;
        }
        const due = FormatShortDate(cond.DueOn);
        items.push({
            Key: `condition:${cond.ConditionID}`,
            Label: cond.Body,
            Detail: `${cond.IsOverdue ? 'Overdue' : 'Due'} ${due ?? cond.DueOn}`,
            Tab: CredentialingTabKey.Decision,
            Tone: cond.IsOverdue ? 'danger' : 'warn',
        });
    }
    return items;
}

/**
 * The credential an application produced, as its holder sees it: the newest credential of the same program that
 * carries a decision. Null before a decision, or when the application is not decided.
 */
export function ApplicantCredentialFor(
    credentials: readonly MyCredential[],
    application: Pick<MyApplication, 'ProgramName' | 'Status'>,
): MyCredential | null {
    if (application.Status !== 'Decided' && application.Status !== 'Closed') {
        return null;
    }
    const matching = credentials
        .filter((c) => c.Decision != null && c.ProgramName.trim().toLowerCase() === application.ProgramName.trim().toLowerCase())
        .sort((a, b) => b.IssuedOn.localeCompare(a.IssuedOn));
    return matching[0] ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Risk signals (Team)
// ---------------------------------------------------------------------------------------------------------------

/** The staff risk radar for one application. */
export interface RiskSignals {
    PausedDays: number;
    ClockPaused: boolean;
    OpenChecks: number;
    OverdueTasks: number;
    OpenConditions: number;
    OverdueConditions: number;
    ReviewersActive: number;
    ReviewersTarget: number;
    ReviewersOverdue: number;
    CoverageLabel: string;
    Level: 'Low' | 'Medium' | 'High';
}

function isPast(iso: string | null | undefined, now: Date): boolean {
    if (!iso) {
        return false;
    }
    const t = new Date(iso).getTime();
    return !Number.isNaN(t) && t < now.getTime();
}

/** The risk signals of an application from its staff detail and its decision conditions. */
export function BuildRiskSignals(detail: ApplicationDetail, conditions: readonly DecisionConditionView[], now: Date): RiskSignals {
    const app = detail.Application;
    const openChecks = detail.Checks.filter((c) => c.Result !== 'Passed' && c.OverriddenAt == null).length;
    const overdueTasks = detail.StaffTasks.filter((t) => t.Status === 'Open' && isPast(t.DueAt, now)).length;
    const open = conditions.filter((c) => c.Status === 'Open' || c.Status === 'Submitted');
    const overdueConditions = open.filter((c) => c.IsOverdue).length;
    const active = detail.Reviewers.filter((r) => r.Status !== 'Withdrawn');
    const reviewersOverdue = active.filter((r) => r.Status !== 'Complete' && isPast(r.DueAt, now)).length;
    const target = app.ReviewersTarget;
    const coverage = target > 0 ? `${active.length} of ${target} reviewers` : `${active.length} reviewer${active.length === 1 ? '' : 's'}`;
    const clockPaused = detail.Pauses.some((p) => p.ResumedAt == null);
    const needsReviewers = target > 0 && active.length < target && ['In Review', 'Submitted', 'Screening'].includes(app.Status);

    let level: RiskSignals['Level'] = 'Low';
    if (overdueConditions > 0 || reviewersOverdue > 0 || overdueTasks > 0) {
        level = 'High';
    } else if (openChecks > 0 || clockPaused || needsReviewers || app.PausedDays > 0) {
        level = 'Medium';
    }

    return {
        PausedDays: app.PausedDays,
        ClockPaused: clockPaused,
        OpenChecks: openChecks,
        OverdueTasks: overdueTasks,
        OpenConditions: open.length,
        OverdueConditions: overdueConditions,
        ReviewersActive: active.length,
        ReviewersTarget: target,
        ReviewersOverdue: reviewersOverdue,
        CoverageLabel: coverage,
        Level: level,
    };
}

// ---------------------------------------------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------------------------------------------

/** One dated thing on an application. */
export interface DueCandidate {
    Label: string;
    At: string | null | undefined;
}

/** The earliest dated item, or null when none has a date. */
export function NextDue(candidates: readonly DueCandidate[]): { Label: string; At: string } | null {
    let best: { Label: string; At: string; T: number } | null = null;
    for (const c of candidates) {
        if (!c.At) {
            continue;
        }
        const t = new Date(c.At).getTime();
        if (Number.isNaN(t)) {
            continue;
        }
        if (best == null || t < best.T) {
            best = { Label: c.Label, At: c.At, T: t };
        }
    }
    return best ? { Label: best.Label, At: best.At } : null;
}

/** The dated items a Shared viewer may see: conditions and the report response. */
export function SharedDueCandidates(conditions: readonly ApplicantConditionView[], reportResponseDueOn: string | null): DueCandidate[] {
    const out: DueCandidate[] = conditions.filter((c) => c.Status === 'Open').map((c) => ({ Label: 'Condition due', At: c.DueOn }));
    out.push({ Label: 'Report response due', At: reportResponseDueOn });
    return out;
}

/** The dated items a Team viewer sees: the committee window, open reviews and tasks, and open conditions. */
export function TeamDueCandidates(detail: ApplicationDetail, conditions: readonly DecisionConditionView[]): DueCandidate[] {
    const out: DueCandidate[] = [{ Label: 'Committee window closes', At: detail.Application.CommitteeWindowClosesAt }];
    for (const r of detail.Reviewers) {
        if (r.Status === 'Assigned' || r.Status === 'In Progress') {
            out.push({ Label: 'Review due', At: r.DueAt });
        }
    }
    for (const t of detail.StaffTasks) {
        if (t.Status === 'Open') {
            out.push({ Label: 'Task due', At: t.DueAt });
        }
    }
    for (const c of conditions) {
        if (c.Status === 'Open' || c.Status === 'Submitted') {
            out.push({ Label: 'Condition due', At: c.DueOn });
        }
    }
    return out;
}

/** A header chip before it becomes Collaboration's descriptor. */
export interface ChipPlan {
    Key: 'status' | 'stage' | 'due';
    Label: string;
    Icon: string;
    Variant: 'plain' | 'ok' | 'warn' | 'info';
}

/** What the header chips read from. */
export interface ChipInput {
    Band: SpaceViewerBand;
    Status: ApplicationStatus | null;
    StageEnteredAt: string | null;
    Due: { Label: string; At: string } | null;
    Now: Date;
}

function statusVariant(status: ApplicationStatus): ChipPlan['Variant'] {
    switch (status) {
        case 'Decided':
        case 'Closed':
            return 'ok';
        case 'Info Requested':
        case 'Response to Report':
        case 'Withdrawn':
            return 'warn';
        case 'Draft':
            return 'plain';
        default:
            return 'info';
    }
}

/** Status for everyone; the stage (with days in it) for Team only; the next due date for everyone. */
export function BuildChipPlan(input: ChipInput): ChipPlan[] {
    const chips: ChipPlan[] = [];
    if (input.Status) {
        chips.push({ Key: 'status', Label: input.Status, Icon: 'fa-solid fa-circle-info', Variant: statusVariant(input.Status) });
    }
    if (input.Band === 'Team' && input.Status) {
        const entered = input.StageEnteredAt ? new Date(input.StageEnteredAt).getTime() : Number.NaN;
        const days = Number.isNaN(entered) ? null : Math.max(0, Math.floor((input.Now.getTime() - entered) / 86_400_000));
        chips.push({
            Key: 'stage',
            Label: days == null ? `Stage: ${input.Status}` : `Stage: ${input.Status} · ${days}d`,
            Icon: 'fa-solid fa-diagram-project',
            Variant: 'plain',
        });
    }
    if (input.Due) {
        const overdue = new Date(input.Due.At).getTime() < input.Now.getTime();
        chips.push({
            Key: 'due',
            Label: `${overdue ? 'Overdue' : input.Due.Label}: ${FormatShortDate(input.Due.At) ?? input.Due.At}`,
            Icon: 'fa-solid fa-calendar-day',
            Variant: overdue ? 'warn' : 'info',
        });
    }
    return chips;
}

/** The header actions a viewer gets. */
export type HeaderActionKey = 'submit' | 'respond-report' | 'assign-reviewer' | 'create-team' | 'record-decision';

/** What the header actions read from. */
export interface HeaderActionInput {
    Band: SpaceViewerBand;
    Status: ApplicationStatus | null;
    /** True when the viewer is a contact of the application's subject (an applicant). */
    IsApplicantContact: boolean;
    CanAssign: boolean;
}

const DECISION_STATUSES: ReadonlySet<ApplicationStatus> = new Set<ApplicationStatus>(['In Review', 'Info Requested', 'Committee', 'Executive Sign-Off']);
const TEAM_FORMING_STATUSES: ReadonlySet<ApplicationStatus> = new Set<ApplicationStatus>(['Submitted', 'Screening', 'In Review', 'Site Visit', 'Info Requested']);

/**
 * Applicants: Submit while Draft, Respond to report when one is owed. Staff: Assign reviewer while assignable,
 * Create team while teams can form, Record decision while the decision is open.
 */
export function HeaderActionPlan(input: HeaderActionInput): HeaderActionKey[] {
    const keys: HeaderActionKey[] = [];
    if (input.Status == null) {
        return keys;
    }
    if (input.Band === 'Shared' || input.IsApplicantContact) {
        if (input.IsApplicantContact && input.Status === 'Draft') {
            keys.push('submit');
        }
        if (input.IsApplicantContact && input.Status === 'Response to Report') {
            keys.push('respond-report');
        }
        if (input.Band === 'Shared') {
            return keys;
        }
    }
    if (input.CanAssign) {
        keys.push('assign-reviewer');
    }
    if (TEAM_FORMING_STATUSES.has(input.Status)) {
        keys.push('create-team');
    }
    if (DECISION_STATUSES.has(input.Status)) {
        keys.push('record-decision');
    }
    return keys;
}
