import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingProgramRefContext,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-types';

/** Application statuses representing active review or committee queue work. */
export const PENDING_REVIEW_STATUSES: readonly mjBizAppsCredentialingApplicationEntity['Status'][] = [
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Committee',
    'Executive Sign-Off',
] as const;

/** Projected simple row shape returned by `RunViews` for pending review applications. */
export type RawPendingReviewApplicationRow = Pick<
    mjBizAppsCredentialingApplicationEntity,
    | 'ID'
    | 'SubjectID'
    | 'ProgramVersionID'
    | 'Status'
    | 'IsHistorical'
    | 'SubmittedAt'
    | '__mj_CreatedAt'
>;

/** Projected simple row shape returned by `RunViews` for subjects referenced by pending applications. */
export type RawPendingReviewSubjectRow = Pick<
    mjBizAppsCredentialingSubjectEntity,
    'ID' | 'DisplayName' | 'SubjectType'
>;

/** Semantic visual tone mapped to each pending review status. */
export type PendingReviewTone = 'info' | 'warning' | 'neutral';

/** Built-in `mj-icon` name mapped to each pending review status. */
export type PendingReviewIconName = 'activity' | 'alert-triangle' | 'info' | 'chart-line';

/** View model for one row in {@link CredentialingPendingReviewsWidgetComponent}. */
export interface PendingReviewQueueItem {
    readonly ID: string;
    readonly SubjectID: string;
    readonly SubjectName: string;
    readonly SubjectType: string;
    readonly ProgramLabel: string;
    readonly Status: mjBizAppsCredentialingApplicationEntity['Status'];
    readonly Tone: PendingReviewTone;
    readonly IconName: PendingReviewIconName;
    readonly SubmittedLabel: string;
}

/** Registration key for the Pending Reviews widget. */
export const CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY =
    'CredentialingPendingReviewsWidgetComponent';

export const PENDING_REVIEWS_WIDGET_METADATA: CredentialingWidgetMetadata = {
    id: CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
    name: 'PendingReviews',
    title: 'Pending Reviews',
    description:
        'Queue of Credentialing applications awaiting screening, review, or committee sign-off.',
    category: 'Credentialing',
    icon: 'fa-solid fa-clipboard-check',
    kind: 'compiled-angular',
    classRegistrationKey: CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
    supportedSurfaces: CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    defaultSpan: {
        colSpan: 4,
        rowSpan: 2,
        sizeClass: 'md',
    },
    sourceApp: 'Credentialing',
};

/** Maps an application review status to a semantic badge/icon tone. */
export function PendingReviewToneForStatus(
    status: mjBizAppsCredentialingApplicationEntity['Status'],
): PendingReviewTone {
    switch (status) {
        case 'Info Requested':
        case 'Committee':
        case 'Executive Sign-Off':
            return 'warning';
        case 'Submitted':
        case 'Screening':
        case 'In Review':
            return 'info';
        default:
            return 'neutral';
    }
}

/** Maps an application review status to a built-in `mj-icon` name. */
export function PendingReviewIconForStatus(
    status: mjBizAppsCredentialingApplicationEntity['Status'],
): PendingReviewIconName {
    switch (status) {
        case 'Info Requested':
            return 'alert-triangle';
        case 'Committee':
        case 'Executive Sign-Off':
            return 'chart-line';
        case 'Submitted':
        case 'Screening':
        case 'In Review':
            return 'activity';
        default:
            return 'info';
    }
}

function formatShortDate(value: Date | string | null | undefined): string {
    if (value == null) {
        return 'Pending';
    }
    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return 'Pending';
    }
    return parsed.toISOString().slice(0, 10);
}

/** Joins simple Application, Subject, and bounded Program/Version rows into sorted queue items. */
export function BuildPendingReviewItems(
    apps: readonly RawPendingReviewApplicationRow[],
    subjects: readonly RawPendingReviewSubjectRow[],
    refs: CredentialingProgramRefContext,
    maxItems: number = DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
): PendingReviewQueueItem[] {
    const subjectsById = new Map<string, RawPendingReviewSubjectRow>();
    for (const s of subjects) {
        subjectsById.set(s.ID.toLowerCase(), s);
    }

    const pendingSet = new Set<string>(PENDING_REVIEW_STATUSES);
    const items: PendingReviewQueueItem[] = [];

    for (const app of apps) {
        if (app.IsHistorical || !pendingSet.has(app.Status)) {
            continue;
        }
        const subject = subjectsById.get(app.SubjectID.toLowerCase());
        const version = refs.VersionsById.get(app.ProgramVersionID.toLowerCase());
        const program = version
            ? refs.ProgramsById.get(version.ProgramID.toLowerCase())
            : undefined;
        const programLabel = program
            ? version?.Label
                ? `${program.Name} · ${version.Label}`
                : program.Name
            : version?.Label || 'Credentialing program';

        items.push({
            ID: app.ID,
            SubjectID: app.SubjectID,
            SubjectName: subject?.DisplayName ?? 'Applicant record',
            SubjectType: subject?.SubjectType ?? 'Subject',
            ProgramLabel: programLabel,
            Status: app.Status,
            Tone: PendingReviewToneForStatus(app.Status),
            IconName: PendingReviewIconForStatus(app.Status),
            SubmittedLabel: formatShortDate(app.SubmittedAt ?? app.__mj_CreatedAt),
        });

        if (items.length >= maxItems) {
            break;
        }
    }

    return items;
}
