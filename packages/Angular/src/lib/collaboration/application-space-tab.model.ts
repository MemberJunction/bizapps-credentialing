import type { ApplicationDetail, ApplicationStatus, MyAssignment, ReviewWorkspace, TeamSpaceKind, TeamSpaceSummary } from '@mj-biz-apps/credentialing-core';

/** Human-readable labels for each Collaboration team space kind. */
export const TEAM_SPACE_KIND_LABELS: Readonly<Record<TeamSpaceKind, string>> = {
    Application: 'Application',
    'Review panel': 'Review panel',
    'Desk review team': 'Desk review team',
    'Site visit team': 'Site visit team',
    'Oral board': 'Oral board',
};

/** Empty-state sentence shown when the caller has no active team space on the application. */
export const EMPTY_TEAM_SPACES_MESSAGE = 'You have no team space on this application yet.';

/** One due date row rendered on the Application tab inside a Collaboration team space. */
export interface SpaceTabDueDate {
    Label: string;
    Value: string;
}

/** Audience-scoped projection rendered by `ApplicationSpaceTabComponent`. */
export interface ApplicationSpaceTabView {
    ApplicationID: string;
    Audience: 'Staff' | 'Reviewer';
    ProgramName: string;
    VersionLabel: string;
    SubjectLabel: string;
    OrganizationName: string | null;
    Status: ApplicationStatus;
    Stage: string;
    IsRenewal: boolean;
    SubmittedLabel: string | null;
    StageEnteredLabel: string | null;
    ProgressSummary: string | null;
    AttestationLabel: string | null;
    AssignmentStatus: string | null;
    InScopeSections: string[];
    DueDates: SpaceTabDueDate[];
    ReturnNavLabel: 'Pipeline' | 'Workspace';
}

/** The columns of `MJ_BizApps_Collaboration: Spaces` that place a space under its application. */
export interface SpaceRootRow {
    ID: string;
    /** The top of the space's parent chain; for a root space, the space itself. */
    RootParentID?: string | null;
}

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

/** Formats an ISO timestamp as a short date string, or null when absent. */
export function FormatSpaceTabDate(iso: string | null | undefined): string | null {
    if (!iso) {
        return null;
    }
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
        return iso;
    }
    return SHORT_DATE_FORMAT.format(parsed);
}

/** Display label for a team space kind. */
export function TeamSpaceKindLabel(kind: TeamSpaceKind): string {
    return TEAM_SPACE_KIND_LABELS[kind];
}

/** Button label for opening a team space (`Open team space` when single, kind-qualified when multiple). */
export function FormatTeamSpaceActionLabel(space: TeamSpaceSummary, totalSpaces: number): string {
    if (totalSpaces <= 1) {
        return 'Open team space';
    }
    return `Open team space (${TeamSpaceKindLabel(space.Kind)})`;
}

/**
 * The Credentialing application a space belongs to, or null when the row names none. An application space is its
 * Application row (IS-A), so its ID is the application's; the review panel and every team space sit under it, so
 * their root is that application space.
 */
export function ApplicationIDForSpace(space: SpaceRootRow): string | null {
    const root = (space.RootParentID ?? '').trim();
    if (root.length > 0) {
        return root;
    }
    const own = space.ID.trim();
    return own.length > 0 ? own : null;
}

/** Projects staff `GetApplicationDetail` output for the Application space tab. */
export function BuildStaffSpaceTabView(detail: ApplicationDetail): ApplicationSpaceTabView {
    const app = detail.Application;
    const dueDates: SpaceTabDueDate[] = [];

    const windowDate = FormatSpaceTabDate(app.CommitteeWindowClosesAt);
    if (windowDate) {
        dueDates.push({ Label: 'Committee window closes', Value: windowDate });
    }

    for (const rev of detail.Reviewers) {
        const due = FormatSpaceTabDate(rev.DueAt);
        if (due) {
            dueDates.push({
                Label: `Reviewer ${rev.ReviewerNumber} (${rev.ReviewerName}) due`,
                Value: `${due} (${rev.Status})`,
            });
        }
    }

    for (const task of detail.StaffTasks) {
        if (task.Status !== 'Open') {
            continue;
        }
        const due = FormatSpaceTabDate(task.DueAt);
        if (due) {
            dueDates.push({
                Label: `Task due: ${task.Name}`,
                Value: due,
            });
        }
    }

    const clockText =
        app.RunningDays != null
            ? `${app.RunningDays} running day${app.RunningDays === 1 ? '' : 's'}${app.PausedDays > 0 ? `, ${app.PausedDays} paused` : ''}`
            : null;
    const progressParts = [`${app.ConfirmedCount} of ${app.StandardCount} standards confirmed`];
    if (clockText) {
        progressParts.push(clockText);
    }

    return {
        ApplicationID: app.ApplicationID,
        Audience: 'Staff',
        ProgramName: app.ProgramName,
        VersionLabel: app.VersionLabel,
        SubjectLabel: app.SubjectName,
        OrganizationName: app.OrganizationName,
        Status: app.Status,
        Stage: app.Status,
        IsRenewal: app.IsRenewal,
        SubmittedLabel: FormatSpaceTabDate(app.SubmittedAt),
        StageEnteredLabel: FormatSpaceTabDate(app.StageEnteredAt),
        ProgressSummary: progressParts.join(' · '),
        AttestationLabel: null,
        AssignmentStatus: null,
        InScopeSections: [],
        DueDates: dueDates,
        ReturnNavLabel: 'Pipeline',
    };
}

/** Projects reviewer `GetReviewWorkspace` (plus optional `MyAssignment`) for the Application space tab. */
export function BuildReviewerSpaceTabView(
    applicationID: string,
    workspace: ReviewWorkspace,
    assignment: MyAssignment | null,
): ApplicationSpaceTabView {
    const header = workspace.Header;
    const dueDates: SpaceTabDueDate[] = [];
    if (assignment) {
        const due = FormatSpaceTabDate(assignment.DueAt);
        dueDates.push({
            Label: 'Review due',
            Value: due ?? 'No due date set',
        });
    }

    const attested = FormatSpaceTabDate(header.ConflictAttestedAt);
    const attestationLabel = attested ? `Attested ${attested}` : 'Pending conflict attestation';

    return {
        ApplicationID: applicationID,
        Audience: 'Reviewer',
        ProgramName: header.ProgramName,
        VersionLabel: header.VersionLabel,
        SubjectLabel: header.SubjectLabel,
        OrganizationName: null,
        Status: header.Status,
        Stage: header.Status,
        IsRenewal: header.IsRenewal,
        SubmittedLabel: null,
        StageEnteredLabel: null,
        ProgressSummary: null,
        AttestationLabel: attestationLabel,
        AssignmentStatus: assignment?.Status ?? null,
        InScopeSections: workspace.Sections.filter((s) => s.InScope).map((s) => `${s.Number}. ${s.Name}`),
        DueDates: dueDates,
        ReturnNavLabel: 'Workspace',
    };
}
