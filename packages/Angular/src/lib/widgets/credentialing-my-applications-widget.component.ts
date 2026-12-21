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
    CredentialingEntity,
    GetMySubjectsOperation,
    type MySubject,
} from '@mj-biz-apps/credentialing-core';
import {
    BuildMyApplicationsSummary,
    COMPLETED_APPLICATION_STATUSES,
    CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
    MY_APPLICATIONS_WIDGET_METADATA,
    MyApplicationIconForStatus,
    type MyApplicationIconName,
    type MyApplicationTone,
    MyApplicationToneForStatus,
    type MyApplicationWidgetItem,
    type MyApplicationsWidgetSummary,
} from './credentialing-my-applications-helpers';
import {
    BaseCredentialingWidgetComponent,
    CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-base';

export {
    BuildMyApplicationsSummary,
    COMPLETED_APPLICATION_STATUSES,
    CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
    MY_APPLICATIONS_WIDGET_METADATA,
    MyApplicationIconForStatus,
    MyApplicationToneForStatus,
    type MyApplicationIconName,
    type MyApplicationTone,
    type MyApplicationWidgetItem,
    type MyApplicationsWidgetSummary,
};

/**
 * Compiled Angular dashboard widget presenting the signed-in applicant's Credentialing
 * applications and standard confirmation progress via `GetMySubjectsOperation`.
 */
@RegisterClass(BaseDashboardPart, CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY)
@Component({
    standalone: true,
    selector: 'bizapps-cred-my-applications-widget',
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
            aria-label="My Applications"
        >
            <div mjSurfaceBody>
                <mj-card
                    class="cw-card"
                    Level="elevated"
                    Elevation="sm"
                    [Padding]="IsCompactSurface ? 'sm' : 'md'"
                    [Gap]="IsCompactSurface ? 'sm' : 'md'"
                    AriaLabel="My Applications"
                >
                    <header mjCardHeader class="cw-header">
                        <div class="cw-title-group">
                            <div class="cw-title-row">
                                <i class="fa-solid fa-file-signature cw-title-icon" aria-hidden="true"></i>
                                <h3 class="cw-title">My Applications</h3>
                            </div>
                            @if (!IsCompactSurface) {
                                <span class="cw-subtitle">Track active applications and confirmed standards</span>
                            }
                        </div>
                        <div class="cw-header-actions">
                            @if (!IsLoading && !ErrorMessage && Summary) {
                                <mj-badge
                                    [Tone]="Summary.ActionNeededCount > 0 ? 'warning' : 'info'"
                                    Variant="subtle"
                                    [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                    [Pill]="true"
                                >
                                    {{ Summary.ActiveApplications }} active
                                </mj-badge>
                            }
                            <mj-badge
                                class="cw-refresh-badge"
                                Tone="neutral"
                                Variant="outline"
                                Size="xs"
                                [Pill]="true"
                                [Interactive]="true"
                                AriaLabel="Refresh My Applications"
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
                                        <span mjRowContent>Loading your applications...</span>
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
                        } @else if (!Summary || Summary.TotalApplications === 0) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm" [Interactive]="true" (AfterSelect)="OnOpenMyApplicationsHome()">
                                        <span mjRowLeading>
                                            <mj-icon Name="info" Size="sm" Tone="neutral" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>No applications assigned to your account yet.</span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else {
                            @if (!IsCompactSurface) {
                                <mj-surface class="ma-metric-band" Level="sunken" Padding="sm" Radius="sm">
                                    <div mjSurfaceBody class="ma-metric-row">
                                        <mj-metric
                                            Label="Standards confirmed"
                                            [Value]="Summary.ConfirmedStandards"
                                            [Unit]="'of ' + Summary.TotalStandards"
                                            [FormattedDelta]="Summary.OverallPercent + '% complete'"
                                            [Trend]="Summary.ConfirmedStandards > 0 ? 'up' : 'flat'"
                                            [Tone]="Summary.OverallPercent === 100 && Summary.TotalStandards > 0 ? 'success' : 'info'"
                                            Density="md"
                                        ></mj-metric>
                                        <div class="ma-metric-badges">
                                            @if (Summary.DraftCount > 0) {
                                                <mj-badge Tone="warning" Variant="subtle" Size="xs" [Pill]="true">
                                                    {{ Summary.DraftCount }} draft
                                                </mj-badge>
                                            }
                                            @if (Summary.SubjectCount > 1) {
                                                <mj-badge Tone="neutral" Variant="outline" Size="xs" [Pill]="true">
                                                    {{ Summary.SubjectCount }} records
                                                </mj-badge>
                                            }
                                        </div>
                                    </div>
                                </mj-surface>
                            }

                            @if (Summary.Items.length === 0) {
                                <mj-card Level="sunken" Padding="sm" Gap="xs">
                                    <div mjCardBody>
                                        <mj-row Density="sm" [Interactive]="true" (AfterSelect)="OnOpenMyApplicationsHome()">
                                            <span mjRowLeading>
                                                <mj-icon Name="check" Size="sm" Tone="success" [Decorative]="true"></mj-icon>
                                            </span>
                                            <span mjRowContent>All applications are decided or closed.</span>
                                        </mj-row>
                                    </div>
                                </mj-card>
                            } @else {
                                <div class="ma-list" role="list">
                                    @for (item of Summary.Items; track item.ApplicationID) {
                                        <mj-row
                                            class="ma-row"
                                            role="listitem"
                                            [Density]="IsCompactSurface ? 'sm' : 'md'"
                                            [Interactive]="true"
                                            [Tone]="item.Tone"
                                            (AfterSelect)="OnOpenApplication(item)"
                                        >
                                            <span mjRowLeading>
                                                <mj-icon
                                                    [Name]="item.IconName"
                                                    [Size]="IsCompactSurface ? 'sm' : 'md'"
                                                    [Tone]="item.Tone"
                                                    [Decorative]="true"
                                                ></mj-icon>
                                            </span>
                                            <span mjRowContent class="ma-row-main">
                                                <span class="ma-row-title">{{ item.ProgramLabel }}</span>
                                                @if (!IsCompactSurface) {
                                                    <span class="ma-row-meta">
                                                        {{ item.ProgressLabel }}@if (Summary.SubjectCount > 1) { · {{ item.SubjectName }} }
                                                    </span>
                                                }
                                            </span>
                                            <span mjRowTrailing class="ma-row-trailing">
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
                                                        {{ item.ActionLabel }}
                                                    </mj-badge>
                                                }
                                            </span>
                                        </mj-row>
                                    }
                                </div>
                            }
                        }
                    </div>
                </mj-card>
            </div>
        </mj-surface>
    `,
    styles: [
        CREDENTIALING_WIDGET_SHARED_STYLES,
        `
            .ma-metric-band {
                display: block;
            }

            .ma-metric-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--mj-space-2, 0.5rem);
                flex-wrap: wrap;
            }

            .ma-metric-badges {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-wrap: wrap;
            }

            .ma-list {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.25rem);
            }

            .ma-row-main {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.15rem);
                min-width: 0;
            }

            .ma-row-title {
                font-size: var(--mj-text-sm, 0.875rem);
                font-weight: var(--mj-font-medium, 500);
                color: var(--mj-text-primary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .widget-compact .ma-row-title {
                font-size: var(--mj-text-xs, 0.75rem);
            }

            .ma-row-meta {
                font-size: var(--mj-text-xs, 0.75rem);
                color: var(--mj-text-secondary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .ma-row-trailing {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-shrink: 0;
            }
        `,
    ],
})
export class CredentialingMyApplicationsWidgetComponent extends BaseCredentialingWidgetComponent {
    public static readonly WIDGET_METADATA: CredentialingWidgetMetadata =
        MY_APPLICATIONS_WIDGET_METADATA;

    public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata =
        BuildWidgetDiscoveryFromCompiledClass(CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY, {
            Name: MY_APPLICATIONS_WIDGET_METADATA.name,
            Title: MY_APPLICATIONS_WIDGET_METADATA.title,
            Description: MY_APPLICATIONS_WIDGET_METADATA.description,
            Icon: MY_APPLICATIONS_WIDGET_METADATA.icon,
            SupportedSurfaces: MY_APPLICATIONS_WIDGET_METADATA.supportedSurfaces,
            DefaultSizeClass: MY_APPLICATIONS_WIDGET_METADATA.defaultSpan.sizeClass,
            DefaultColSpan: MY_APPLICATIONS_WIDGET_METADATA.defaultSpan.colSpan,
            DefaultRowSpan: MY_APPLICATIONS_WIDGET_METADATA.defaultSpan.rowSpan,
            Properties: [
                {
                    name: 'includeCompleted',
                    type: 'boolean',
                    required: false,
                    defaultValue: false,
                    description: 'Include decided, closed, and withdrawn applications.',
                },
                {
                    name: 'maxItems',
                    type: 'number',
                    required: false,
                    defaultValue: DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
                    description: 'Maximum number of application rows displayed.',
                },
            ],
            SettingsSchema: CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA,
        });

    public Summary: MyApplicationsWidgetSummary | null = null;

    constructor() {
        super();
    }

    /** Executes `Credentialing.GetMySubjects` using the widget's active metadata provider. */
    protected async fetchMySubjects(): Promise<readonly MySubject[]> {
        const result = await new GetMySubjectsOperation().Execute(
            {},
            { provider: this.ProviderToUse },
        );
        if (!result.Success || result.Output == null) {
            throw new Error(result.ErrorMessage || 'Unable to load your applications.');
        }
        return result.Output.Subjects;
    }

    public override async loadContent(): Promise<void> {
        const seq = this.beginLoadSequence();
        this.ErrorMessage = null;
        this.setLoading(true);

        try {
            const settings = this.EffectiveSettings;
            const includeCompleted = this.readBooleanSetting('includeCompleted', false);
            const subjects = await this.fetchMySubjects();
            if (!this.isCurrentLoadSequence(seq)) {
                return;
            }

            this.Summary = BuildMyApplicationsSummary(
                subjects,
                includeCompleted,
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
                err instanceof Error ? err.message : 'Unable to load your applications.',
            );
            this.cdr.markForCheck();
        }
    }

    /** Navigates to the Standards runner for the selected application and notifies host listeners. */
    public OnOpenApplication(item: MyApplicationWidgetItem): void {
        this.emitRecordOpenIntent(CredentialingEntity.Application, item.ApplicationID);
        this.openCredentialingNavItem('Standards', {
            subjectId: item.SubjectID,
            applicationId: item.ApplicationID,
        });
    }

    /** Navigates to the Applicant My Applications home view. */
    public OnOpenMyApplicationsHome(): void {
        this.openCredentialingNavItem('My Applications');
    }
}

/** Tree-shaking anchor retained by `LoadBizAppsCredentialingClient()`. */
export function LoadCredentialingMyApplicationsWidget(): void {
    void CredentialingMyApplicationsWidgetComponent;
}
