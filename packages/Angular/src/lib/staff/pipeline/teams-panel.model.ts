import type {
    ApplicationStatus,
    DetailReviewerView,
    DetailReviewTeamMemberView,
    DetailReviewTeamView,
    TeamKind,
    TeamRole,
    TeamStatus,
} from '@mj-biz-apps/credentialing-core';

/** Display option for choosing a review team kind when creating a team. */
export interface TeamKindOption {
    Kind: TeamKind;
    Label: string;
    Enabled: boolean;
    DisabledReason: string | null;
}

const ROLE_ORDER: Readonly<Record<TeamRole, number>> = {
    Chair: 0,
    Member: 1,
    Observer: 2,
    Trainee: 3,
};

const STATUS_ORDER: Readonly<Record<TeamStatus, number>> = {
    Active: 0,
    Complete: 1,
    Dissolved: 2,
};

const TEAM_EDITABLE_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
]);

/**
 * Pure projection and sorting helpers for the staff Pipeline review-teams panel.
 */
export class TeamsPanelModel {
    /** Returns the three team kinds with stage-plan and oral-board availability hints. */
    public static KindOptions(siteVisitEnabled: boolean, oralBoardEnabled = false): TeamKindOption[] {
        return [
            {
                Kind: 'Desk Review',
                Label: 'Desk Review',
                Enabled: true,
                DisabledReason: null,
            },
            {
                Kind: 'Site Visit',
                Label: 'Site Visit',
                Enabled: siteVisitEnabled,
                DisabledReason: siteVisitEnabled ? null : 'Turn on the Site Visit stage for this version first.',
            },
            {
                Kind: 'Oral Board',
                Label: 'Oral Board',
                Enabled: oralBoardEnabled,
                DisabledReason: oralBoardEnabled ? null : 'Add a During Review assessment standard with a rubric to this version first.',
            },
        ];
    }

    /** True when teams can be created or changed at `status`. */
    public static CanManageTeams(status: ApplicationStatus | null | undefined): boolean {
        return status != null && TEAM_EDITABLE_STATUSES.has(status);
    }

    /** True when `team` is Active and accepts role or membership edits. */
    public static CanEditTeam(team: Pick<DetailReviewTeamView, 'Status'>): boolean {
        return team.Status === 'Active';
    }

    /** True when `team` has an active (non-withdrawn) Chair. */
    public static HasActiveChair(team: Pick<DetailReviewTeamView, 'Members'>): boolean {
        return team.Members.some((m) => m.Status !== 'Withdrawn' && m.Role === 'Chair');
    }

    /** Sorts teams Active → Complete → Dissolved, then alphabetically by name, with sorted members. */
    public static SortTeams(teams: readonly DetailReviewTeamView[]): DetailReviewTeamView[] {
        return [...teams]
            .map((t) => ({
                ...t,
                Members: TeamsPanelModel.SortMembers(t.Members),
            }))
            .sort(
                (a, b) =>
                    STATUS_ORDER[a.Status] - STATUS_ORDER[b.Status] ||
                    a.Name.localeCompare(b.Name),
            );
    }

    /** Sorts team members Chair → Member → Observer → Trainee, then by ReviewerNumber. */
    public static SortMembers(members: readonly DetailReviewTeamMemberView[]): DetailReviewTeamMemberView[] {
        return [...members].sort(
            (a, b) =>
                ROLE_ORDER[a.Role] - ROLE_ORDER[b.Role] ||
                a.ReviewerNumber - b.ReviewerNumber,
        );
    }

    /** Returns non-withdrawn reviewers on the application who are not yet in any team. */
    public static UnassignedReviewers(reviewers: readonly DetailReviewerView[]): DetailReviewerView[] {
        return reviewers.filter((r) => r.Status !== 'Withdrawn' && (r.ReviewTeamID == null || r.ReviewTeamID.trim() === ''));
    }
}
