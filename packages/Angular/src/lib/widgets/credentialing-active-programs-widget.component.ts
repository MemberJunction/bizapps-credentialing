import { ChangeDetectionStrategy, Component } from '@angular/core';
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
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import {
    ACTIVE_PROGRAMS_WIDGET_METADATA,
    type ActiveProgramItem,
    type ActiveProgramTone,
    type ActiveProgramsSummaryData,
    BuildActiveProgramsSummary,
    CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
    type RawCatalogOrganizationRow,
    type RawCatalogProgramRow,
    type RawCatalogVersionRow,
} from './credentialing-active-programs-helpers';
import {
    BaseCredentialingWidgetComponent,
    CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-base';

export {
    ACTIVE_PROGRAMS_WIDGET_METADATA,
    BuildActiveProgramsSummary,
    CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
    type ActiveProgramItem,
    type ActiveProgramTone,
    type ActiveProgramsSummaryData,
    type RawCatalogOrganizationRow,
    type RawCatalogProgramRow,
    type RawCatalogVersionRow,
};

/**
 * Compiled Angular dashboard widget summarizing active Credentialing programs, published
 * versions, draft work, and accrediting organizations via `CredentialingEngineBase`.
 */
@RegisterClass(BaseDashboardPart, CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY)
@Component({
    standalone: true,
    selector: 'bizapps-cred-active-programs-widget',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MJSurfaceComponent,
        MJSurfaceBodyDirective,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJMetricComponent,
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
            aria-label="Active Programs"
        >
            <div mjSurfaceBody>
                <mj-card
                    class="cw-card"
                    Level="elevated"
                    Elevation="sm"
                    [Padding]="IsCompactSurface ? 'sm' : 'md'"
                    [Gap]="IsCompactSurface ? 'sm' : 'md'"
                    AriaLabel="Active Programs"
                >
                    <header mjCardHeader class="cw-header">
                        <div class="cw-title-group">
                            <div class="cw-title-row">
                                <i class="fa-solid fa-diagram-project cw-title-icon" aria-hidden="true"></i>
                                <h3 class="cw-title">Active Programs</h3>
                            </div>
                            @if (!IsCompactSurface) {
                                <span class="cw-subtitle">Published credentialing catalog and version status</span>
                            }
                        </div>
                        <div class="cw-header-actions">
                            @if (!IsLoading && !ErrorMessage && Summary) {
                                <mj-badge
                                    Tone="success"
                                    Variant="subtle"
                                    [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                    [Pill]="true"
                                >
                                    {{ Summary.ActivePrograms }} active
                                </mj-badge>
                            }
                            <mj-badge
                                class="cw-refresh-badge"
                                Tone="neutral"
                                Variant="outline"
                                Size="xs"
                                [Pill]="true"
                                [Interactive]="true"
                                AriaLabel="Refresh Active Programs"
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
                                        <span mjRowContent>Loading programs...</span>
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
                        } @else if (!Summary || Summary.TotalPrograms === 0) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm" [Interactive]="true" (AfterSelect)="OnOpenProgramStudio()">
                                        <span mjRowLeading>
                                            <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>No credentialing programs configured yet.</span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else {
                            @if (!IsCompactSurface) {
                                <mj-surface class="ap-metric-band" Level="sunken" Padding="sm" Radius="sm">
                                    <div mjSurfaceBody class="ap-metric-row">
                                        <mj-metric
                                            Label="Active programs"
                                            [Value]="Summary.ActivePrograms"
                                            [Unit]="'of ' + Summary.TotalPrograms + ' total'"
                                            [FormattedDelta]="Summary.ActiveVersionCount + ' active versions'"
                                            [Trend]="Summary.ActiveVersionCount > 0 ? 'up' : 'flat'"
                                            [Tone]="Summary.ActivePrograms > 0 ? 'success' : 'neutral'"
                                            Density="md"
                                        ></mj-metric>
                                        <div class="ap-metric-badges">
                                            @if (Summary.DraftVersionCount > 0) {
                                                <mj-badge Tone="warning" Variant="subtle" Size="xs" [Pill]="true">
                                                    {{ Summary.DraftVersionCount }} draft
                                                </mj-badge>
                                            }
                                            @if (Summary.RetiredPrograms > 0) {
                                                <mj-badge Tone="neutral" Variant="outline" Size="xs" [Pill]="true">
                                                    {{ Summary.RetiredPrograms }} retired
                                                </mj-badge>
                                            }
                                        </div>
                                    </div>
                                </mj-surface>
                            }

                            <div class="ap-list" role="list">
                                @for (item of Summary.Items; track item.ID) {
                                    <mj-row
                                        class="ap-row"
                                        role="listitem"
                                        [Density]="IsCompactSurface ? 'sm' : 'md'"
                                        [Interactive]="true"
                                        [Tone]="item.Tone"
                                        (AfterSelect)="OnOpenProgramStudio(item.ID)"
                                    >
                                        <span mjRowLeading>
                                            <mj-icon
                                                [Name]="item.ActiveVersionLabel ? 'check' : item.HasDraftVersion ? 'activity' : 'info'"
                                                [Size]="IsCompactSurface ? 'sm' : 'md'"
                                                [Tone]="item.Tone"
                                                [Decorative]="true"
                                            ></mj-icon>
                                        </span>
                                        <span mjRowContent class="ap-row-main">
                                            <span class="ap-row-title">{{ item.Name }}</span>
                                            @if (!IsCompactSurface) {
                                                <span class="ap-row-meta">{{ item.ProgramType }} · {{ item.SubjectType }} · {{ item.OrganizationName }}</span>
                                            }
                                        </span>
                                        <span mjRowTrailing class="ap-row-trailing">
                                            <mj-badge
                                                [Tone]="item.Tone"
                                                Variant="subtle"
                                                [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                                [Pill]="true"
                                            >
                                                {{ item.StatusLabel }}
                                            </mj-badge>
                                            @if (!IsCompactSurface && item.HasDraftVersion && item.ActiveVersionLabel) {
                                                <mj-badge Tone="warning" Variant="outline" Size="xs">Draft</mj-badge>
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
            .ap-metric-band {
                display: block;
            }

            .ap-metric-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--mj-space-2, 0.5rem);
                flex-wrap: wrap;
            }

            .ap-metric-badges {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-wrap: wrap;
            }

            .ap-list {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.25rem);
            }

            .ap-row-main {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.15rem);
                min-width: 0;
            }

            .ap-row-title {
                font-size: var(--mj-text-sm, 0.875rem);
                font-weight: var(--mj-font-medium, 500);
                color: var(--mj-text-primary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .widget-compact .ap-row-title {
                font-size: var(--mj-text-xs, 0.75rem);
            }

            .ap-row-meta {
                font-size: var(--mj-text-xs, 0.75rem);
                color: var(--mj-text-secondary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .ap-row-trailing {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-shrink: 0;
            }
        `,
    ],
})
export class CredentialingActiveProgramsWidgetComponent extends BaseCredentialingWidgetComponent {
    public static readonly WIDGET_METADATA: CredentialingWidgetMetadata =
        ACTIVE_PROGRAMS_WIDGET_METADATA;

    public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata =
        BuildWidgetDiscoveryFromCompiledClass(CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY, {
            Name: ACTIVE_PROGRAMS_WIDGET_METADATA.name,
            Title: ACTIVE_PROGRAMS_WIDGET_METADATA.title,
            Description: ACTIVE_PROGRAMS_WIDGET_METADATA.description,
            Icon: ACTIVE_PROGRAMS_WIDGET_METADATA.icon,
            SupportedSurfaces: ACTIVE_PROGRAMS_WIDGET_METADATA.supportedSurfaces,
            DefaultSizeClass: ACTIVE_PROGRAMS_WIDGET_METADATA.defaultSpan.sizeClass,
            DefaultColSpan: ACTIVE_PROGRAMS_WIDGET_METADATA.defaultSpan.colSpan,
            DefaultRowSpan: ACTIVE_PROGRAMS_WIDGET_METADATA.defaultSpan.rowSpan,
            Properties: [
                {
                    name: 'includeRetired',
                    type: 'boolean',
                    required: false,
                    defaultValue: false,
                    description: 'Include retired programs alongside active programs.',
                },
                {
                    name: 'maxItems',
                    type: 'number',
                    required: false,
                    defaultValue: DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
                    description: 'Maximum number of program rows displayed.',
                },
            ],
            SettingsSchema: CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA,
        });

    public Summary: ActiveProgramsSummaryData | null = null;

    constructor() {
        super();
    }

    public override async loadContent(): Promise<void> {
        const seq = this.beginLoadSequence();
        this.ErrorMessage = null;
        this.setLoading(true);

        try {
            const settings = this.EffectiveSettings;
            const includeRetired = this.readBooleanSetting('includeRetired', false);
            const catalog = await this.loadCatalogSnapshot();
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }

            this.Summary = BuildActiveProgramsSummary(
                catalog.Programs,
                catalog.Versions,
                catalog.Organizations,
                includeRetired,
                settings.maxItems,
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
            this.setError(
                err instanceof Error ? err.message : 'Unable to load active programs.',
            );
            this.cdr.markForCheck();
        }
    }

    /** Opens Program Studio optionally pre-selected on a specific program. */
    public OnOpenProgramStudio(programId?: string): void {
        this.openCredentialingNavItem('Program Studio', programId ? { programId } : undefined);
    }
}

/** Tree-shaking anchor retained by `LoadBizAppsCredentialingClient()`. */
export function LoadCredentialingActiveProgramsWidget(): void {
    void CredentialingActiveProgramsWidgetComponent;
}
