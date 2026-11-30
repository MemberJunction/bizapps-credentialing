import { ChangeDetectionStrategy, Component } from '@angular/core';
import { type RunViewParams } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    BaseDashboardPart,
    BuildWidgetDiscoveryFromCompiledClass,
    type WidgetDiscoveryMetadata,
} from '@memberjunction/ng-dashboard-viewer';
import {
    MJBadgeComponent,
    MJCardBodyDirective,
    MJCardComponent,
    MJCardHeaderDirective,
    MJIconComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    BaseCredentialingWidgetComponent,
    BuildQuotedInFilter,
    CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingProgramRefContext,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-base';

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
    'ID' | 'SubjectID' | 'ProgramVersionID' | 'Status' | 'IsHistorical' | 'SubmittedAt' | '__mj_CreatedAt'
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

const PENDING_APPLICATION_FIELDS: string[] = [
    'ID',
    'SubjectID',
    'ProgramVersionID',
    'Status',
    'IsHistorical',
    'SubmittedAt',
    '__mj_CreatedAt',
];

const PENDING_SUBJECT_FIELDS: string[] = ['ID', 'DisplayName', 'SubjectType'];

/** Registration key for the Pending Reviews widget. */
export const CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY = 'CredentialingPendingReviewsWidgetComponent';

export const PENDING_REVIEWS_WIDGET_METADATA: CredentialingWidgetMetadata = {
    id: CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
    name: 'PendingReviews',
    title: 'Pending Reviews',
    description: 'Queue of Credentialing applications awaiting screening, review, or committee sign-off.',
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
        const program = version ? refs.ProgramsById.get(version.ProgramID.toLowerCase()) : undefined;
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

/**
 * Compiled Angular dashboard widget displaying pending Credentialing review queue rows using
 * `ui-primitives-core` primitives (`mj-surface`, `mj-card`, `mj-row`, `mj-badge`, `mj-icon`),
 * `--mj-*` tokens, and batched `RunViews` simple projections.
 */
@RegisterClass(BaseDashboardPart, CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY)
@Component({
    standalone: true,
    selector: 'bizapps-cred-pending-reviews-widget',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MJSurfaceComponent,
        MJSurfaceBodyDirective,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJBadgeComponent,
        MJIconComponent,
    ],
    template: `
        <mj-surface
            class="cw-surface"
            [class.widget-compact]="IsCompactSurface"
            Level="bare"
            Frameless
            Padding="none"
            [attr.data-surface]="surfaceKind"
            [attr.data-size]="sizeClass"
            aria-label="Pending Reviews"
        >
            <div mjSurfaceBody>
                <mj-card
                    class="cw-card"
                    Level="elevated"
                    Elevation="sm"
                    [Padding]="IsCompactSurface ? 'sm' : 'md'"
                    [Gap]="IsCompactSurface ? 'sm' : 'md'"
                    AriaLabel="Pending Reviews"
                >
                    <header mjCardHeader class="cw-header">
                        <div class="cw-title-group">
                            <div class="cw-title-row">
                                <i class="fa-solid fa-clipboard-check cw-title-icon" aria-hidden="true"></i>
                                <h3 class="cw-title">Pending Reviews</h3>
                            </div>
                            @if (!IsCompactSurface) {
                                <span class="cw-subtitle">Applications awaiting screening, review, or sign-off</span>
                            }
                        </div>
                        <div class="cw-header-actions">
                            @if (!IsLoading && !ErrorMessage) {
                                <mj-badge
                                    [Tone]="Items.length > 0 ? 'warning' : 'success'"
                                    Variant="subtle"
                                    [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                    [Pill]="true"
                                >
                                    {{ Items.length }}
                                </mj-badge>
                            }
                            <mj-badge
                                class="cw-refresh-badge"
                                Tone="neutral"
                                Variant="outline"
                                Size="xs"
                                [Pill]="true"
                                [Interactive]="true"
                                AriaLabel="Refresh Pending Reviews"
                                (Activated)="refresh()"
                            >
                                <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
                            </mj-badge>
                        </div>
                    </header>

                    <div mjCardBody class="cw-body">
                        @if (IsLoading && !HasLoadedOnce) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm">
                                        <span mjRowLeading>
                                            <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>Loading pending reviews...</span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else if (ErrorMessage) {
                            <mj-card Level="sunken" Tone="error" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm" [Interactive]="true" (AfterSelect)="refresh()">
                                        <span mjRowLeading>
                                            <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>{{ ErrorMessage }}</span>
                                        <span mjRowTrailing>
                                            <mj-badge Tone="error" Variant="subtle" Size="xs" [Pill]="true">Retry</mj-badge>
                                        </span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else if (Items.length === 0) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm">
                                        <span mjRowLeading>
                                            <mj-icon Name="check" Size="sm" Tone="success" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>All caught up — no pending reviews.</span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else {
                            <div class="pr-list" role="list">
                                @for (item of Items; track item.ID) {
                                    <mj-row
                                        class="pr-row"
                                        role="listitem"
                                        [Density]="IsCompactSurface ? 'sm' : 'md'"
                                        [Interactive]="true"
                                        [Tone]="item.Tone"
                                        (AfterSelect)="OnOpenReviewItem(item)"
                                    >
                                        <span mjRowLeading>
                                            <mj-icon
                                                [Name]="item.IconName"
                                                [Size]="IsCompactSurface ? 'sm' : 'md'"
                                                [Tone]="item.Tone"
                                                [Decorative]="true"
                                            ></mj-icon>
                                        </span>
                                        <span mjRowContent class="pr-row-main">
                                            <span class="pr-row-title">{{ item.SubjectName }}</span>
                                            @if (!IsCompactSurface) {
                                                <span class="pr-row-meta">{{ item.ProgramLabel }} · {{ item.SubmittedLabel }}</span>
                                            }
                                        </span>
                                        <span mjRowTrailing class="pr-row-trailing">
                                            <mj-badge
                                                [Tone]="item.Tone"
                                                Variant="subtle"
                                                [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                                [Pill]="true"
                                            >
                                                {{ item.Status }}
                                            </mj-badge>
                                            @if (!IsCompactSurface) {
                                                <mj-badge Tone="neutral" Variant="outline" Size="xs">
                                                    {{ item.SubjectType }}
                                                </mj-badge>
                                            }
                                        </span>
                                    </mj-row>
                                }
                            </div>
                        }
                    </div>
                </mj-card>
            </div>
        </mj-surface>
    `,
    styles: [
        CREDENTIALING_WIDGET_SHARED_STYLES,
        `
            .pr-list {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.25rem);
            }

            .pr-row-main {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.15rem);
                min-width: 0;
            }

            .pr-row-title {
                font-size: var(--mj-text-sm, 0.875rem);
                font-weight: var(--mj-font-medium, 500);
                color: var(--mj-text-primary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .widget-compact .pr-row-title {
                font-size: var(--mj-text-xs, 0.75rem);
            }

            .pr-row-meta {
                font-size: var(--mj-text-xs, 0.75rem);
                color: var(--mj-text-secondary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .pr-row-trailing {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-shrink: 0;
            }
        `,
    ],
})
export class CredentialingPendingReviewsWidgetComponent extends BaseCredentialingWidgetComponent {
    public static readonly WIDGET_METADATA: CredentialingWidgetMetadata = PENDING_REVIEWS_WIDGET_METADATA;

    public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
        CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
        {
            Name: PENDING_REVIEWS_WIDGET_METADATA.name,
            Title: PENDING_REVIEWS_WIDGET_METADATA.title,
            Description: PENDING_REVIEWS_WIDGET_METADATA.description,
            Icon: PENDING_REVIEWS_WIDGET_METADATA.icon,
            SupportedSurfaces: PENDING_REVIEWS_WIDGET_METADATA.supportedSurfaces,
            DefaultSizeClass: PENDING_REVIEWS_WIDGET_METADATA.defaultSpan.sizeClass,
            DefaultColSpan: PENDING_REVIEWS_WIDGET_METADATA.defaultSpan.colSpan,
            DefaultRowSpan: PENDING_REVIEWS_WIDGET_METADATA.defaultSpan.rowSpan,
            Properties: [
                {
                    name: 'programId',
                    type: 'string',
                    required: false,
                    description: 'Optional Program UUID filter.',
                },
                {
                    name: 'maxItems',
                    type: 'number',
                    required: false,
                    defaultValue: DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
                    description: 'Maximum number of pending review rows displayed.',
                },
            ],
            SettingsSchema: CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA,
        },
    );

    public Items: PendingReviewQueueItem[] = [];
    public HasLoadedOnce = false;

    constructor() {
        super();
    }

    public override async loadContent(): Promise<void> {
        const seq = this.beginLoadSequence();
        this.ErrorMessage = null;
        this.setLoading(true);

        try {
            const settings = this.EffectiveSettings;
            const refs = await this.loadProgramReferenceContext();
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }

            const versionFilterIds = this.resolveVersionFilterIds(settings.programId, refs);
            if (versionFilterIds !== null && versionFilterIds.length === 0) {
                this.Items = [];
                this.HasLoadedOnce = true;
                this.IsLoading = false;
                this.cdr.markForCheck();
                this.cdr.detectChanges();
                return;
            }

            const statusFilter = BuildQuotedInFilter('Status', PENDING_REVIEW_STATUSES);
            const filterClauses: string[] = ['IsHistorical = 0', statusFilter];
            if (versionFilterIds !== null) {
                filterClauses.push(BuildQuotedInFilter('ProgramVersionID', versionFilterIds));
            }

            const appParams: RunViewParams = {
                EntityName: CredentialingEntity.Application,
                Fields: PENDING_APPLICATION_FIELDS,
                ExtraFilter: filterClauses.join(' AND '),
                OrderBy: 'SubmittedAt ASC, __mj_CreatedAt ASC',
                MaxRows: settings.maxItems,
                ResultType: 'simple',
                SkipTotalRowCount: true,
            };

            const [rawApps] = await this.runSimpleViews<RawPendingReviewApplicationRow>([appParams]);
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }

            const filteredApps =
                versionFilterIds !== null
                    ? rawApps.filter((row) =>
                          versionFilterIds.some((id) => id.toLowerCase() === row.ProgramVersionID.toLowerCase()),
                      )
                    : rawApps;

            const subjectIds = Array.from(
                new Set(filteredApps.map((app) => app.SubjectID.trim()).filter((id) => id.length > 0)),
            );

            let rawSubjects: RawPendingReviewSubjectRow[] = [];
            if (subjectIds.length > 0) {
                const subjectParams: RunViewParams = {
                    EntityName: CredentialingEntity.Subject,
                    Fields: PENDING_SUBJECT_FIELDS,
                    ExtraFilter: BuildQuotedInFilter('ID', subjectIds),
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                };
                [rawSubjects] = await this.runSimpleViews<RawPendingReviewSubjectRow>([subjectParams]);
                if (!this.isCurrentLoadSequence(seq)) {
                    return;
                }
            }

            this.Items = BuildPendingReviewItems(filteredApps, rawSubjects, refs, settings.maxItems);
            this.HasLoadedOnce = true;
            this.ErrorMessage = null;
            this.IsLoading = false;
            this.cdr.markForCheck();
            this.cdr.detectChanges();
        } catch (err) {
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }
            this.Items = [];
            this.setError(err instanceof Error ? err.message : 'Unable to load pending reviews.');
            this.cdr.markForCheck();
        }
    }

    /** Emits upward intent to open the selected application record and navigates to Pipeline if needed. */
    public OnOpenReviewItem(item: PendingReviewQueueItem): void {
        this.openApplicationRecord(item.ID);
        this.openPipelineNavItem(item.ID);
    }
}

/** Tree-shaking anchor retained by `LoadBizAppsCredentialingClient()`. */
export function LoadCredentialingPendingReviewsWidget(): void {
    void CredentialingPendingReviewsWidgetComponent;
}
