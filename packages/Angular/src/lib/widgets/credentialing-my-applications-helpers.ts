import type { ApplicationStatus, MySubject } from '@mj-biz-apps/credentialing-core';
import {
    FormatApplicationAction,
    FormatApplicationProgress,
} from '../applicant/my-applications/my-applications-model';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-types';

/** Application statuses considered completed or inactive by default in the My Applications widget. */
export const COMPLETED_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
    'Decided',
    'Closed',
    'Withdrawn',
] as const;

/** Semantic visual tone mapped to each applicant application status. */
export type MyApplicationTone = 'info' | 'warning' | 'success' | 'neutral';

/** Built-in `mj-icon` name mapped to each applicant application status. */
export type MyApplicationIconName = 'activity' | 'alert-triangle' | 'check' | 'info' | 'chart-line';

/** One flattened application row rendered by {@link CredentialingMyApplicationsWidgetComponent}. */
export interface MyApplicationWidgetItem {
    readonly ApplicationID: string;
    readonly SubjectID: string;
    readonly SubjectName: string;
    readonly ProgramLabel: string;
    readonly OrganizationName: string;
    readonly Status: ApplicationStatus;
    readonly ActionLabel: 'Continue' | 'View';
    readonly ProgressLabel: string;
    readonly ConfirmedCount: number;
    readonly StandardCount: number;
    readonly CompletionPercent: number;
    readonly Tone: MyApplicationTone;
    readonly IconName: MyApplicationIconName;
    readonly SubmittedLabel: string | null;
}

/** Aggregated summary shown above the application rows in the My Applications widget. */
export interface MyApplicationsWidgetSummary {
    readonly TotalApplications: number;
    readonly ActiveApplications: number;
    readonly DraftCount: number;
    readonly ActionNeededCount: number;
    readonly ConfirmedStandards: number;
    readonly TotalStandards: number;
    readonly OverallPercent: number;
    readonly SubjectCount: number;
    readonly Items: readonly MyApplicationWidgetItem[];
}

/** Registration key and discovery metadata for the My Applications widget. */
export const CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY =
    'CredentialingMyApplicationsWidgetComponent';

export const MY_APPLICATIONS_WIDGET_METADATA: CredentialingWidgetMetadata = {
    id: CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
    name: 'MyApplications',
    title: 'My Applications',
    description:
        'Your active Credentialing applications and standard confirmation progress.',
    category: 'Credentialing',
    icon: 'fa-solid fa-file-signature',
    kind: 'compiled-angular',
    classRegistrationKey: CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
    supportedSurfaces: CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    defaultSpan: {
        colSpan: 4,
        rowSpan: 2,
        sizeClass: 'md',
    },
    sourceApp: 'Credentialing',
};

/** Maps an application status to a semantic badge/icon tone. */
export function MyApplicationToneForStatus(status: ApplicationStatus): MyApplicationTone {
    switch (status) {
        case 'Draft':
        case 'Info Requested':
        case 'Response to Report':
            return 'warning';
        case 'Submitted':
        case 'Screening':
        case 'In Review':
        case 'Site Visit':
        case 'Team Report':
        case 'Committee':
        case 'Executive Sign-Off':
            return 'info';
        case 'Decided':
        case 'Closed':
            return 'success';
        case 'Withdrawn':
            return 'neutral';
    }
}

/** Maps an application status to a built-in `mj-icon` name. */
export function MyApplicationIconForStatus(status: ApplicationStatus): MyApplicationIconName {
    switch (status) {
        case 'Info Requested':
        case 'Response to Report':
            return 'alert-triangle';
        case 'Committee':
        case 'Executive Sign-Off':
            return 'chart-line';
        case 'Submitted':
        case 'Screening':
        case 'In Review':
        case 'Site Visit':
        case 'Team Report':
            return 'activity';
        case 'Decided':
        case 'Closed':
            return 'check';
        case 'Draft':
        case 'Withdrawn':
            return 'info';
    }
}

function formatShortDate(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return null;
    }
    return parsed.toISOString().slice(0, 10);
}

function statusSortRank(status: ApplicationStatus): number {
    switch (status) {
        case 'Info Requested':
        case 'Response to Report':
            return 0;
        case 'Draft':
            return 1;
        case 'Submitted':
        case 'Screening':
        case 'In Review':
        case 'Site Visit':
        case 'Team Report':
            return 2;
        case 'Committee':
        case 'Executive Sign-Off':
            return 3;
        case 'Decided':
        case 'Closed':
            return 4;
        case 'Withdrawn':
            return 5;
    }
}

/** Builds summary counts and prioritized application rows from `GetMySubjects` output. */
export function BuildMyApplicationsSummary(
    subjects: readonly MySubject[],
    includeCompleted = false,
    maxItems: number = DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
): MyApplicationsWidgetSummary {
    const completedSet = new Set<ApplicationStatus>(COMPLETED_APPLICATION_STATUSES);
    let totalApplications = 0;
    let activeApplications = 0;
    let draftCount = 0;
    let actionNeededCount = 0;
    let confirmedStandards = 0;
    let totalStandards = 0;
    const allItems: MyApplicationWidgetItem[] = [];

    for (const subject of subjects) {
        for (const app of subject.Applications) {
            totalApplications++;
            const isCompleted = completedSet.has(app.Status);
            if (!isCompleted) {
                activeApplications++;
                confirmedStandards += app.ConfirmedCount;
                totalStandards += app.StandardCount;
            }
            if (app.Status === 'Draft') {
                draftCount++;
                actionNeededCount++;
            } else if (app.Status === 'Info Requested' || app.Status === 'Response to Report') {
                actionNeededCount++;
            }

            if (!includeCompleted && isCompleted) {
                continue;
            }

            const completionPercent =
                app.StandardCount > 0
                    ? Math.round((app.ConfirmedCount / app.StandardCount) * 100)
                    : 0;
            const programLabel = app.VersionLabel
                ? `${app.ProgramName} · ${app.VersionLabel}`
                : app.ProgramName;

            allItems.push({
                ApplicationID: app.ApplicationID,
                SubjectID: subject.SubjectID,
                SubjectName: subject.DisplayName,
                ProgramLabel: programLabel,
                OrganizationName: app.OrganizationName,
                Status: app.Status,
                ActionLabel: FormatApplicationAction(app.Status),
                ProgressLabel: FormatApplicationProgress(app),
                ConfirmedCount: app.ConfirmedCount,
                StandardCount: app.StandardCount,
                CompletionPercent: completionPercent,
                Tone: MyApplicationToneForStatus(app.Status),
                IconName: MyApplicationIconForStatus(app.Status),
                SubmittedLabel: formatShortDate(app.SubmittedAt),
            });
        }
    }

    allItems.sort((a, b) => {
        const rankDiff = statusSortRank(a.Status) - statusSortRank(b.Status);
        if (rankDiff !== 0) {
            return rankDiff;
        }
        return a.ProgramLabel.localeCompare(b.ProgramLabel);
    });

    const overallPercent =
        totalStandards > 0 ? Math.round((confirmedStandards / totalStandards) * 100) : 0;

    return {
        TotalApplications: totalApplications,
        ActiveApplications: activeApplications,
        DraftCount: draftCount,
        ActionNeededCount: actionNeededCount,
        ConfirmedStandards: confirmedStandards,
        TotalStandards: totalStandards,
        OverallPercent: overallPercent,
        SubjectCount: subjects.length,
        Items: allItems.slice(0, Math.max(1, maxItems)),
    };
}
