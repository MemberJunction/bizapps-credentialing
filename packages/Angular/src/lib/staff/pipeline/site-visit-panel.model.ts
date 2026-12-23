import {
    SITE_VISIT_FORMATS,
    type ApplicationStatus,
    type DetailReviewTeamView,
    type DetailSiteVisitView,
    type SiteVisitFormat,
    type SiteVisitStatus,
    type TeamStatus,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';

const VISIT_STATUS_ORDER: Readonly<Record<SiteVisitStatus, number>> = {
    Confirmed: 0,
    Planned: 1,
    Completed: 2,
    Cancelled: 3,
};

const MANAGEABLE_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
]);

const SHORT_DATE_TIME = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
});

/** Input validated before scheduling or updating a site visit from the UI. */
export interface SiteVisitFormInput {
    ReviewTeamID?: string;
    StartsAtLocal: string;
    EndsAtLocal: string;
    Format: SiteVisitFormat;
}

/** One visiting team's card containing its on-site visits, virtual calls, and staff interviews. */
export interface SiteVisitTeamCard {
    ReviewTeamID: string;
    TeamName: string;
    Status: TeamStatus | null;
    IsActive: boolean;
    OnSiteVisits: DetailSiteVisitView[];
    VirtualVisits: DetailSiteVisitView[];
    Interviews: VisitInterviewView[];
}

/** One non-empty display group (`On site` or `Virtual`) inside a visiting team card. */
export interface SiteVisitDisplayGroup {
    Key: 'on-site' | 'virtual';
    Heading: 'On site' | 'Virtual';
    Visits: DetailSiteVisitView[];
}

/**
 * Pure projection, formatting, and validation helpers for the staff Pipeline site-visit panel.
 */
export class SiteVisitPanelModel {
    /** Returns active `Site Visit` review teams available for scheduling a visit. */
    public static EligibleTeams(teams: readonly DetailReviewTeamView[]): DetailReviewTeamView[] {
        return teams.filter((t) => t.Kind === 'Site Visit' && t.Status === 'Active');
    }

    /** True when the version enables `Site Visit` and the application is in a schedulable stage. */
    public static CanManage(status: ApplicationStatus | null | undefined, siteVisitEnabled: boolean): boolean {
        return siteVisitEnabled && status != null && MANAGEABLE_STATUSES.has(status);
    }

    /** True when `visit` is still `Planned` or `Confirmed` and can be updated, completed, or cancelled. */
    public static CanEditVisit(visit: Pick<DetailSiteVisitView, 'Status'>): boolean {
        return visit.Status === 'Planned' || visit.Status === 'Confirmed';
    }

    /** Sorts visits Confirmed → Planned → Completed → Cancelled, then by start timestamp. */
    public static SortVisits(visits: readonly DetailSiteVisitView[]): DetailSiteVisitView[] {
        return [...visits].sort(
            (a, b) =>
                VISIT_STATUS_ORDER[a.Status] - VISIT_STATUS_ORDER[b.Status] ||
                a.StartsAt.localeCompare(b.StartsAt),
        );
    }

    /** Returns the non-empty On site and Virtual groups for `card`. */
    public static VisitGroups(card: SiteVisitTeamCard): SiteVisitDisplayGroup[] {
        const groups: SiteVisitDisplayGroup[] = [];
        if (card.OnSiteVisits.length > 0) {
            groups.push({ Key: 'on-site', Heading: 'On site', Visits: card.OnSiteVisits });
        }
        if (card.VirtualVisits.length > 0) {
            groups.push({ Key: 'virtual', Heading: 'Virtual', Visits: card.VirtualVisits });
        }
        return groups;
    }

    /**
     * Builds one card per `Site Visit` team that is active or has at least one visit or interview,
     * with active teams first. Visits and interviews whose team is missing from `teams` still get
     * a card so nothing is dropped.
     */
    public static GroupByTeam(
        teams: readonly DetailReviewTeamView[],
        visits: readonly DetailSiteVisitView[],
        interviews: readonly VisitInterviewView[],
    ): SiteVisitTeamCard[] {
        const visitsByTeam = new Map<string, DetailSiteVisitView[]>();
        for (const visit of visits) {
            const key = visit.ReviewTeamID.toLowerCase();
            const list = visitsByTeam.get(key);
            if (list) {
                list.push(visit);
            } else {
                visitsByTeam.set(key, [visit]);
            }
        }

        const interviewsByTeam = new Map<string, VisitInterviewView[]>();
        for (const interview of interviews) {
            const key = interview.ReviewTeamID.toLowerCase();
            const list = interviewsByTeam.get(key);
            if (list) {
                list.push(interview);
            } else {
                interviewsByTeam.set(key, [interview]);
            }
        }

        const seenTeamKeys = new Set<string>();
        const activeCards: SiteVisitTeamCard[] = [];
        const inactiveCards: SiteVisitTeamCard[] = [];

        for (const team of teams) {
            if (team.Kind !== 'Site Visit') {
                continue;
            }
            const key = team.ReviewTeamID.toLowerCase();
            seenTeamKeys.add(key);
            const teamVisits = visitsByTeam.get(key) ?? [];
            const teamInterviews = interviewsByTeam.get(key) ?? [];
            const isActive = team.Status === 'Active';
            if (!isActive && teamVisits.length === 0 && teamInterviews.length === 0) {
                continue;
            }
            const card = SiteVisitPanelModel.buildCard(
                team.ReviewTeamID,
                team.Name,
                team.Status,
                isActive,
                teamVisits,
                teamInterviews,
            );
            if (isActive) {
                activeCards.push(card);
            } else {
                inactiveCards.push(card);
            }
        }

        const orphanKeys = new Set<string>();
        for (const visit of visits) {
            const key = visit.ReviewTeamID.toLowerCase();
            if (!seenTeamKeys.has(key)) {
                orphanKeys.add(key);
            }
        }
        for (const interview of interviews) {
            const key = interview.ReviewTeamID.toLowerCase();
            if (!seenTeamKeys.has(key)) {
                orphanKeys.add(key);
            }
        }

        for (const key of orphanKeys) {
            const teamVisits = visitsByTeam.get(key) ?? [];
            const teamInterviews = interviewsByTeam.get(key) ?? [];
            const teamID = teamVisits[0]?.ReviewTeamID ?? teamInterviews[0]?.ReviewTeamID ?? key;
            const teamName = teamVisits[0]?.ReviewTeamName?.trim() || 'Site visit team';
            inactiveCards.push(
                SiteVisitPanelModel.buildCard(teamID, teamName, null, false, teamVisits, teamInterviews),
            );
        }

        return [...activeCards, ...inactiveCards];
    }

    /** Formats a single ISO timestamp in the viewer's local time zone. */
    public static FormatDateTime(iso: string): string {
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime())) {
            return iso;
        }
        return SHORT_DATE_TIME.format(parsed);
    }

    /** Formats a visit start/end ISO window for display. */
    public static FormatWindow(startsAt: string, endsAt: string): string {
        const start = new Date(startsAt);
        const end = new Date(endsAt);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
            return `${startsAt} – ${endsAt}`;
        }
        return `${SHORT_DATE_TIME.format(start)} – ${SHORT_DATE_TIME.format(end)}`;
    }

    /** Converts an ISO timestamp into a `YYYY-MM-DDTHH:mm` value for `datetime-local` inputs. */
    public static ToLocalInput(iso: string): string {
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime())) {
            return '';
        }
        const pad = (n: number): string => String(n).padStart(2, '0');
        return (
            `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}` +
            `T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
        );
    }

    /** Returns trimmed text or `null` when blank. */
    public static TrimmedOrNull(value: string): string | null {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    /** Validates schedule form fields and returns a user-facing refusal or `null`. */
    public static ValidateScheduleForm(form: SiteVisitFormInput, requireTeam = true): string | null {
        if (requireTeam && (!form.ReviewTeamID || form.ReviewTeamID.trim().length === 0)) {
            return 'Choose a Site Visit team.';
        }
        const startRaw = form.StartsAtLocal.trim();
        const endRaw = form.EndsAtLocal.trim();
        const starts = startRaw.length > 0 ? new Date(startRaw) : new Date(Number.NaN);
        const ends = endRaw.length > 0 ? new Date(endRaw) : new Date(Number.NaN);
        if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
            return 'Give valid start and end times for the site visit.';
        }
        if (ends.getTime() <= starts.getTime()) {
            return 'The visit must end after it starts.';
        }
        if (!SITE_VISIT_FORMATS.includes(form.Format)) {
            return 'Choose On Site or Virtual.';
        }
        return null;
    }

    private static buildCard(
        reviewTeamID: string,
        teamName: string,
        status: TeamStatus | null,
        isActive: boolean,
        visits: readonly DetailSiteVisitView[],
        interviews: readonly VisitInterviewView[],
    ): SiteVisitTeamCard {
        const sortedVisits = SiteVisitPanelModel.SortVisits(visits);
        return {
            ReviewTeamID: reviewTeamID,
            TeamName: teamName,
            Status: status,
            IsActive: isActive,
            OnSiteVisits: sortedVisits.filter((v) => v.Format === 'On Site'),
            VirtualVisits: sortedVisits.filter((v) => v.Format === 'Virtual'),
            Interviews: [...interviews],
        };
    }
}
