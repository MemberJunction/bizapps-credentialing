import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingWidgetMetadata,
} from './credentialing-widget-types';

/** Projected simple row shape returned by `RunViews` for pipeline aggregation. */
export type RawPipelineApplicationRow = Pick<
    mjBizAppsCredentialingApplicationEntity,
    'ID' | 'ProgramVersionID' | 'Status' | 'IsHistorical'
>;

/** Aggregated application stage counts rendered by {@link CredentialingPipelineSummaryWidgetComponent}. */
export interface CredentialingPipelineSummaryData {
    readonly Total: number;
    readonly ActiveTotal: number;
    readonly Draft: number;
    readonly InReview: number;
    readonly Committee: number;
    readonly Decided: number;
    readonly Withdrawn: number;
    readonly ProgramCount: number;
    readonly ActiveShareLabel: string;
}

/** Registration key and discovery metadata for the Pipeline Summary widget. */
export const CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY =
    'CredentialingPipelineSummaryWidgetComponent';

export const PIPELINE_SUMMARY_WIDGET_METADATA: CredentialingWidgetMetadata = {
    id: CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
    name: 'PipelineSummary',
    title: 'Pipeline Summary',
    description: 'Stage breakdown and active pipeline metrics across Credentialing applications.',
    category: 'Credentialing',
    icon: 'fa-solid fa-inbox',
    kind: 'compiled-angular',
    classRegistrationKey: CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
    supportedSurfaces: CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    defaultSpan: {
        colSpan: 4,
        rowSpan: 2,
        sizeClass: 'md',
    },
    sourceApp: 'Credentialing',
};

/** Computes stage totals from simple projected Application rows without entity hydration. */
export function SummarizePipelineApplications(
    rows: readonly RawPipelineApplicationRow[],
    programCount: number,
    includeHistorical = false,
): CredentialingPipelineSummaryData {
    let total = 0;
    let draft = 0;
    let inReview = 0;
    let committee = 0;
    let decided = 0;
    let withdrawn = 0;

    for (const row of rows) {
        if (!includeHistorical && row.IsHistorical) {
            continue;
        }
        total++;
        switch (row.Status) {
            case 'Draft':
                draft++;
                break;
            case 'Submitted':
            case 'Screening':
            case 'In Review':
            case 'Info Requested':
                inReview++;
                break;
            case 'Committee':
            case 'Executive Sign-Off':
                committee++;
                break;
            case 'Decided':
            case 'Closed':
                decided++;
                break;
            case 'Withdrawn':
                withdrawn++;
                break;
        }
    }

    const activeTotal = draft + inReview + committee;
    const reviewPercent = total > 0 ? Math.round(((inReview + committee) / total) * 100) : 0;
    const activeShareLabel = total > 0 ? `${reviewPercent}% in review` : 'No active applications';

    return {
        Total: total,
        ActiveTotal: activeTotal,
        Draft: draft,
        InReview: inReview,
        Committee: committee,
        Decided: decided,
        Withdrawn: withdrawn,
        ProgramCount: programCount,
        ActiveShareLabel: activeShareLabel,
    };
}
