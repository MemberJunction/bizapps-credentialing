import {
    SITE_VISIT_FORMATS,
    type ApplicationStatus,
    type DetailReviewTeamView,
    type DetailSiteVisitView,
    type SiteVisitFormat,
    type SiteVisitStatus,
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

/**
 * Pure projection, formatting, and validation helpers for the staff Pipeline site-visits panel.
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
            return 'Choose On Site, Virtual, or Hybrid.';
        }
        return null;
    }
}
