import type { mjBizAppsCredentialingTeamReportEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { TeamRole } from './ReviewTeamRules.js';
import type { RuleResult } from './RuleResult.js';

/** Lifecycle status of a team report, derived from the generated `TeamReport` entity. */
export type TeamReportStatus = mjBizAppsCredentialingTeamReportEntity['Status'];

const DAY_MS = 86_400_000;

const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
});

/**
 * Pure domain rules governing team reports (chair authorship, submission, staff release,
 * stage-advance gating) and the applicant's response window.
 */
export class TeamReportRules {
    /**
     * Validates that the acting team member holds the `Chair` role before submitting a team report.
     */
    public static CanSubmit(actorRole: TeamRole | null): RuleResult {
        if (actorRole !== 'Chair') {
            return {
                Allowed: false,
                Reason: "Only the team's chair can submit the report.",
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether the acting reviewer may save edits to a team report draft.
     */
    public static CanSave(
        actorRole: TeamRole | null,
        reportStatus: TeamReportStatus | null,
        body: string,
    ): RuleResult {
        if (actorRole !== 'Chair') {
            return {
                Allowed: false,
                Reason: "Only the team's chair can edit the report.",
            };
        }
        if (reportStatus === 'Submitted' || reportStatus === 'Released') {
            return {
                Allowed: false,
                Reason: 'A submitted team report cannot be edited.',
            };
        }
        if (body.trim().length === 0) {
            return {
                Allowed: false,
                Reason: 'Write the team report before saving.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates submitting a saved draft team report.
     */
    public static CanSubmitReport(
        actorRole: TeamRole | null,
        report: { Status: TeamReportStatus; Body: string } | null,
    ): RuleResult {
        const roleCheck = TeamReportRules.CanSubmit(actorRole);
        if (!roleCheck.Allowed) {
            return roleCheck;
        }
        if (report == null || report.Body.trim().length === 0) {
            return {
                Allowed: false,
                Reason: 'Save the team report before submitting.',
            };
        }
        if (report.Status === 'Submitted' || report.Status === 'Released') {
            return {
                Allowed: false,
                Reason: 'This team report has already been submitted.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether staff may release a team report to the applicant.
     */
    public static CanRelease(report: { Status: TeamReportStatus } | null): RuleResult {
        if (report == null || report.Status === 'Draft') {
            return {
                Allowed: false,
                Reason: 'The chair has not submitted the report yet.',
            };
        }
        if (report.Status === 'Released') {
            return {
                Allowed: false,
                Reason: 'This team report has already been released.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates leaving the `Team Report` stage: at least one team report on the application must be `Released`.
     */
    public static CanLeaveReportStage(reports: readonly { Status: TeamReportStatus }[]): RuleResult {
        if (!reports.some((r) => r.Status === 'Released')) {
            return {
                Allowed: false,
                Reason: 'Release the team report before moving on.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Computes the applicant response deadline from `releasedAt` plus `windowDays` days.
     */
    public static ResponseDue(releasedAt: Date, windowDays: number): Date {
        return new Date(releasedAt.getTime() + windowDays * DAY_MS);
    }

    /**
     * Validates leaving the `Response to Report` stage: allowed once a response has been submitted
     * or once the response window has passed.
     */
    public static CanLeaveResponseStage(
        response: { SubmittedAt: Date } | null,
        releasedAt: Date,
        windowDays: number,
        now: Date,
    ): RuleResult {
        if (response != null) {
            return { Allowed: true };
        }
        const due = TeamReportRules.ResponseDue(releasedAt, windowDays);
        if (now.getTime() >= due.getTime()) {
            return { Allowed: true };
        }
        return {
            Allowed: false,
            Reason: `The applicant has until ${UTC_DATE_FORMATTER.format(due)} to respond.`,
        };
    }

    /**
     * Validates whether the applicant may submit a response to the released team report.
     */
    public static CanRespond(
        applicationStatus: ApplicationStatus,
        hasReleasedReport: boolean,
        hasExistingResponse: boolean,
        body: string,
    ): RuleResult {
        if (applicationStatus !== 'Response to Report') {
            return {
                Allowed: false,
                Reason: 'Responses can be submitted only while the application is awaiting a response to the team report.',
            };
        }
        if (!hasReleasedReport) {
            return {
                Allowed: false,
                Reason: 'No team report has been released for this application.',
            };
        }
        if (hasExistingResponse) {
            return {
                Allowed: false,
                Reason: 'A response to this team report has already been submitted.',
            };
        }
        if (body.trim().length === 0) {
            return {
                Allowed: false,
                Reason: 'Write a response before submitting.',
            };
        }
        return { Allowed: true };
    }
}
