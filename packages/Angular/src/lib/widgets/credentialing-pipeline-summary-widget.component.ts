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
    MJMetricComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJStatTileComponent,
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
    type CredentialingPipelineSummaryData,
    PIPELINE_SUMMARY_WIDGET_METADATA,
    type RawPipelineApplicationRow,
    SummarizePipelineApplications,
} from './credentialing-pipeline-summary-helpers';
import {
    BaseCredentialingWidgetComponent,
    BuildQuotedInFilter,
    CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    type CredentialingWidgetMetadata,
} from './credentialing-widget-base';

export {
    CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
    PIPELINE_SUMMARY_WIDGET_METADATA,
    SummarizePipelineApplications,
    type CredentialingPipelineSummaryData,
    type RawPipelineApplicationRow,
};

const PIPELINE_APPLICATION_FIELDS: string[] = [
    'ID',
    'ProgramVersionID',
    'Status',
    'IsHistorical',
];

/**
 * Compiled Angular dashboard widget presenting Credentialing pipeline counts (`Draft`,
 * `Submitted & review`, `Committee & sign-off`, `Decided & closed`) using `ui-primitives-core`
 * primitives (`mj-surface`, `mj-card`, `mj-stat-tile`, `mj-metric`, `mj-badge`) and `--mj-*` tokens.
 */
@RegisterClass(BaseDashboardPart, CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY)
@Component({
    standalone: true,
    selector: 'bizapps-cred-pipeline-summary-widget',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MJSurfaceComponent,
        MJSurfaceBodyDirective,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJStatTileComponent,
        MJMetricComponent,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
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
            aria-label="Pipeline Summary"
        >
            <div mjSurfaceBody>
                <mj-card
                    class="cw-card"
                    Level="elevated"
                    Elevation="sm"
                    [Padding]="IsCompactSurface ? 'sm' : 'md'"
                    [Gap]="IsCompactSurface ? 'sm' : 'md'"
                    AriaLabel="Pipeline Summary"
                >
                    <header mjCardHeader class="cw-header">
                        <div class="cw-title-group">
                            <div class="cw-title-row">
                                <i class="fa-solid fa-inbox cw-title-icon" aria-hidden="true"></i>
                                <h3 class="cw-title">Pipeline Summary</h3>
                            </div>
                            @if (!IsCompactSurface) {
                                <span class="cw-subtitle">{{ ScopeLabel }}</span>
                            }
                        </div>
                        <div class="cw-header-actions">
                            @if (!IsLoading && !ErrorMessage && Summary) {
                                <mj-badge
                                    Tone="info"
                                    Variant="subtle"
                                    [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                    [Pill]="true"
                                >
                                    {{ Summary.Total }} total
                                </mj-badge>
                            }
                            <mj-badge
                                class="cw-refresh-badge"
                                Tone="neutral"
                                Variant="outline"
                                Size="xs"
                                [Pill]="true"
                                [Interactive]="true"
                                AriaLabel="Refresh Pipeline Summary"
                                (Activated)="refresh()"
                            >
                                <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
                            </mj-badge>
                        </div>
                    </header>

                    <div mjCardBody class="cw-body">
                        @if (IsLoading && !Summary) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm">
                                        <span mjRowLeading>
                                            <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>Loading pipeline summary...</span>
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
                        } @else if (!Summary || Summary.Total === 0) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm">
                                        <span mjRowLeading>
                                            <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>No applications in the pipeline yet.</span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else {
                            <mj-surface class="ps-metric-band" Level="sunken" Padding="sm" Radius="sm">
                                <div mjSurfaceBody class="ps-metric-row">
                                    <mj-metric
                                        Label="Active pipeline"
                                        [Value]="Summary.ActiveTotal"
                                        [Unit]="'of ' + Summary.Total + ' applications'"
                                        [FormattedDelta]="Summary.ActiveShareLabel"
                                        [Trend]="Summary.InReview + Summary.Committee > 0 ? 'up' : 'flat'"
                                        [Tone]="Summary.ActiveTotal > 0 ? 'info' : 'neutral'"
                                        [Density]="IsCompactSurface ? 'xs' : 'md'"
                                    ></mj-metric>
                                    <div class="ps-metric-badges">
                                        @if (Summary.ProgramCount > 0) {
                                            <mj-badge Tone="neutral" Variant="subtle" Size="xs" [Pill]="true">
                                                {{ Summary.ProgramCount }} {{ Summary.ProgramCount === 1 ? 'program' : 'programs' }}
                                            </mj-badge>
                                        }
                                        @if (Summary.Withdrawn > 0 && !IsCompactSurface) {
                                            <mj-badge Tone="neutral" Variant="outline" Size="xs" [Pill]="true">
                                                {{ Summary.Withdrawn }} withdrawn
                                            </mj-badge>
                                        }
                                    </div>
                                </div>
                            </mj-surface>

                            <div class="ps-kpi-grid">
                                <mj-stat-tile
                                    class="ps-stat-tile"
                                    Label="Draft"
                                    [Value]="Summary.Draft"
                                    IconName="info"
                                    IconTone="neutral"
                                    BadgeText="Stage 1"
                                    BadgeTone="neutral"
                                    Size="sm"
                                    [Interactive]="true"
                                    (AfterActivate)="OnOpenPipeline()"
                                ></mj-stat-tile>
                                <mj-stat-tile
                                    class="ps-stat-tile"
                                    Label="Submitted & review"
                                    [Value]="Summary.InReview"
                                    IconName="activity"
                                    IconTone="info"
                                    BadgeText="In review"
                                    BadgeTone="info"
                                    Size="sm"
                                    [Interactive]="true"
                                    (AfterActivate)="OnOpenPipeline()"
                                ></mj-stat-tile>
                                <mj-stat-tile
                                    class="ps-stat-tile"
                                    Label="Committee & sign-off"
                                    [Value]="Summary.Committee"
                                    IconName="chart-line"
                                    IconTone="warning"
                                    BadgeText="Docket"
                                    BadgeTone="warning"
                                    Size="sm"
                                    [Interactive]="true"
                                    (AfterActivate)="OnOpenPipeline()"
                                ></mj-stat-tile>
                                <mj-stat-tile
                                    class="ps-stat-tile"
                                    Label="Decided & closed"
                                    [Value]="Summary.Decided"
                                    IconName="check"
                                    IconTone="success"
                                    BadgeText="Complete"
                                    BadgeTone="success"
                                    Size="sm"
                                    [Interactive]="true"
                                    (AfterActivate)="OnOpenPipeline()"
                                ></mj-stat-tile>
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
            .ps-metric-band {
                display: block;
            }

            .ps-metric-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--mj-space-2, 0.5rem);
                flex-wrap: wrap;
            }

            .ps-metric-badges {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-wrap: wrap;
            }

            .ps-kpi-grid {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
                gap: var(--mj-space-2, 0.5rem);
            }

            .widget-compact .ps-kpi-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: var(--mj-space-1, 0.35rem);
            }

            .ps-stat-tile {
                min-width: 0;
            }
        `,
    ],
})
export class CredentialingPipelineSummaryWidgetComponent extends BaseCredentialingWidgetComponent {
    public static readonly WIDGET_METADATA: CredentialingWidgetMetadata = PIPELINE_SUMMARY_WIDGET_METADATA;

    public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
        CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
        {
            Name: PIPELINE_SUMMARY_WIDGET_METADATA.name,
            Title: PIPELINE_SUMMARY_WIDGET_METADATA.title,
            Description: PIPELINE_SUMMARY_WIDGET_METADATA.description,
            Icon: PIPELINE_SUMMARY_WIDGET_METADATA.icon,
            SupportedSurfaces: PIPELINE_SUMMARY_WIDGET_METADATA.supportedSurfaces,
            DefaultSizeClass: PIPELINE_SUMMARY_WIDGET_METADATA.defaultSpan.sizeClass,
            DefaultColSpan: PIPELINE_SUMMARY_WIDGET_METADATA.defaultSpan.colSpan,
            DefaultRowSpan: PIPELINE_SUMMARY_WIDGET_METADATA.defaultSpan.rowSpan,
            Properties: [
                {
                    name: 'programId',
                    type: 'string',
                    required: false,
                    description: 'Optional Program UUID filter.',
                },
                {
                    name: 'includeHistorical',
                    type: 'boolean',
                    required: false,
                    defaultValue: false,
                    description: 'Include imported historical applications in counts.',
                },
            ],
            SettingsSchema: CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA,
        },
    );

    public Summary: CredentialingPipelineSummaryData | null = null;
    public ScopeLabel = 'All accessible programs';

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
            if (settings.programId) {
                const matchedProgram = refs.ProgramsById.get(settings.programId.toLowerCase());
                this.ScopeLabel = matchedProgram?.Name ?? 'Filtered program';
            } else {
                this.ScopeLabel =
                    refs.ProgramCount > 0
                        ? `Across ${refs.ProgramCount} ${refs.ProgramCount === 1 ? 'program' : 'programs'}`
                        : 'All accessible programs';
            }

            if (versionFilterIds !== null && versionFilterIds.length === 0) {
                this.Summary = SummarizePipelineApplications([], refs.ProgramCount, settings.includeHistorical);
                this.IsLoading = false;
                this.cdr.markForCheck();
                this.cdr.detectChanges();
                return;
            }

            const filterClauses: string[] = [];
            if (!settings.includeHistorical) {
                filterClauses.push('IsHistorical = 0');
            }
            if (versionFilterIds !== null) {
                filterClauses.push(BuildQuotedInFilter('ProgramVersionID', versionFilterIds));
            }

            const appParams: RunViewParams = {
                EntityName: CredentialingEntity.Application,
                Fields: PIPELINE_APPLICATION_FIELDS,
                ExtraFilter: filterClauses.length > 0 ? filterClauses.join(' AND ') : undefined,
                ResultType: 'simple',
                SkipTotalRowCount: true,
            };

            const [rawApps] = await this.runSimpleViews<RawPipelineApplicationRow>([appParams]);
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }

            const filteredApps =
                versionFilterIds !== null
                    ? rawApps.filter((row) =>
                          versionFilterIds.some((id) => id.toLowerCase() === row.ProgramVersionID.toLowerCase()),
                      )
                    : rawApps;

            this.Summary = SummarizePipelineApplications(
                filteredApps,
                refs.ProgramCount,
                settings.includeHistorical,
            );
            this.ErrorMessage = null;
            this.IsLoading = false;
            this.cdr.markForCheck();
            this.cdr.detectChanges();
        } catch (err) {
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }
            this.Summary = null;
            this.setError(err instanceof Error ? err.message : 'Unable to load pipeline summary.');
            this.cdr.markForCheck();
        }
    }

    /** Navigates to the Credentialing Pipeline view when a summary tile is activated. */
    public OnOpenPipeline(): void {
        this.openPipelineNavItem();
    }
}

/** Tree-shaking anchor retained by `LoadBizAppsCredentialingClient()`. */
export function LoadCredentialingPipelineSummaryWidget(): void {
    void CredentialingPipelineSummaryWidgetComponent;
}
