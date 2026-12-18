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
import {
    CredentialingEntity,
    type DocumentLibrary,
    GetDocumentLibraryOperation,
    GetMySubjectsOperation,
    type MySubject,
} from '@mj-biz-apps/credentialing-core';
import {
    BuildMissingDocumentsFromLibraries,
    BuildMissingDocumentsSummary,
    CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
    DOCUMENT_GAP_APPLICATION_STATUSES,
    MISSING_DOCUMENTS_WIDGET_METADATA,
    type MissingDocumentItem,
    type MissingDocumentKind,
    type MissingDocumentTone,
    type MissingDocumentsSummaryData,
    type RawDocGapApplicationRow,
    type RawDocGapAttestationRow,
    type RawDocGapEvidenceRow,
    type RawDocGapRequirementRow,
    type RawDocGapSubjectRow,
    type SubjectDocumentLibraryPair,
} from './credentialing-missing-documents-helpers';
import {
    BaseCredentialingWidgetComponent,
    BuildQuotedInFilter,
    CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-base';

export {
    BuildMissingDocumentsFromLibraries,
    BuildMissingDocumentsSummary,
    CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
    DOCUMENT_GAP_APPLICATION_STATUSES,
    MISSING_DOCUMENTS_WIDGET_METADATA,
    type MissingDocumentItem,
    type MissingDocumentKind,
    type MissingDocumentTone,
    type MissingDocumentsSummaryData,
    type RawDocGapApplicationRow,
    type RawDocGapAttestationRow,
    type RawDocGapEvidenceRow,
    type RawDocGapRequirementRow,
    type RawDocGapSubjectRow,
    type SubjectDocumentLibraryPair,
};

const DOC_GAP_APPLICATION_FIELDS: string[] = [
    'ID',
    'SubjectID',
    'ProgramVersionID',
    'Status',
    'IsHistorical',
];

const DOC_GAP_REQUIREMENT_FIELDS: string[] = [
    'ID',
    'ProgramVersionID',
    'Name',
    'IsRequired',
    'SensitivityPolicy',
    'Sequence',
];

const DOC_GAP_EVIDENCE_FIELDS: string[] = [
    'ID',
    'SubjectID',
    'DocumentRequirementID',
    'Status',
];

const DOC_GAP_ATTESTATION_FIELDS: string[] = [
    'ID',
    'SubjectID',
    'DocumentRequirementID',
    'IsSuperseded',
];

const DOC_GAP_SUBJECT_FIELDS: string[] = ['ID', 'DisplayName', 'SubjectType'];

/**
 * Compiled Angular dashboard widget identifying missing or unconfirmed required evidence
 * documents across active applications. Uses batched `RunViews` simple projections for Staff
 * and falls back cleanly to `GetMySubjectsOperation` + `GetDocumentLibraryOperation` when the
 * caller does not have read permission on `Document Requirements` (Applicant role).
 */
@RegisterClass(BaseDashboardPart, CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY)
@Component({
    standalone: true,
    selector: 'bizapps-cred-missing-documents-widget',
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
            aria-label="Missing Documents"
        >
            <div mjSurfaceBody>
                <mj-card
                    class="cw-card"
                    Level="elevated"
                    Elevation="sm"
                    [Padding]="IsCompactSurface ? 'sm' : 'md'"
                    [Gap]="IsCompactSurface ? 'sm' : 'md'"
                    AriaLabel="Missing Documents"
                >
                    <header mjCardHeader class="cw-header">
                        <div class="cw-title-group">
                            <div class="cw-title-row">
                                <i class="fa-solid fa-folder-open cw-title-icon" aria-hidden="true"></i>
                                <h3 class="cw-title">Missing Documents</h3>
                            </div>
                            @if (!IsCompactSurface) {
                                <span class="cw-subtitle">Required evidence missing or awaiting confirmation</span>
                            }
                        </div>
                        <div class="cw-header-actions">
                            @if (!IsLoading && !ErrorMessage && Summary) {
                                <mj-badge
                                    [Tone]="Summary.TotalGaps > 0 ? (Summary.MissingCount > 0 ? 'error' : 'warning') : 'success'"
                                    Variant="subtle"
                                    [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                    [Pill]="true"
                                >
                                    {{ Summary.TotalGaps }} {{ Summary.TotalGaps === 1 ? 'gap' : 'gaps' }}
                                </mj-badge>
                            }
                            <mj-badge
                                class="cw-refresh-badge"
                                Tone="neutral"
                                Variant="outline"
                                Size="xs"
                                [Pill]="true"
                                [Interactive]="true"
                                AriaLabel="Refresh Missing Documents"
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
                                        <span mjRowContent>Checking required documents...</span>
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
                        } @else if (!Summary || Summary.TotalGaps === 0) {
                            <mj-card Level="sunken" Padding="sm" Gap="xs">
                                <div mjCardBody>
                                    <mj-row Density="sm">
                                        <span mjRowLeading>
                                            <mj-icon Name="check" Size="sm" Tone="success" [Decorative]="true"></mj-icon>
                                        </span>
                                        <span mjRowContent>All required documents are on file.</span>
                                    </mj-row>
                                </div>
                            </mj-card>
                        } @else {
                            @if (!IsCompactSurface) {
                                <div class="md-summary-strip">
                                    @if (Summary.MissingCount > 0) {
                                        <mj-badge Tone="error" Variant="subtle" Size="xs" [Pill]="true">
                                            {{ Summary.MissingCount }} missing
                                        </mj-badge>
                                    }
                                    @if (Summary.ConfirmCount > 0) {
                                        <mj-badge Tone="warning" Variant="subtle" Size="xs" [Pill]="true">
                                            {{ Summary.ConfirmCount }} confirm current
                                        </mj-badge>
                                    }
                                    <mj-badge Tone="neutral" Variant="outline" Size="xs" [Pill]="true">
                                        {{ Summary.AffectedApplications }} {{ Summary.AffectedApplications === 1 ? 'application' : 'applications' }}
                                    </mj-badge>
                                </div>
                            }

                            <div class="md-list" role="list">
                                @for (item of Summary.Items; track item.Key) {
                                    <mj-row
                                        class="md-row"
                                        role="listitem"
                                        [Density]="IsCompactSurface ? 'sm' : 'md'"
                                        [Interactive]="true"
                                        [Tone]="item.Kind === 'Missing' ? 'warning' : 'neutral'"
                                        (AfterSelect)="OnOpenGapItem(item)"
                                    >
                                        <span mjRowLeading>
                                            <mj-icon
                                                Name="alert-triangle"
                                                [Size]="IsCompactSurface ? 'sm' : 'md'"
                                                [Tone]="item.Tone"
                                                [Decorative]="true"
                                            ></mj-icon>
                                        </span>
                                        <span mjRowContent class="md-row-main">
                                            <span class="md-row-title">{{ item.RequirementName }}</span>
                                            @if (!IsCompactSurface) {
                                                <span class="md-row-meta">{{ item.SubjectName }} · {{ item.ProgramLabel }}</span>
                                            }
                                        </span>
                                        <span mjRowTrailing class="md-row-trailing">
                                            <mj-badge
                                                [Tone]="item.Tone"
                                                Variant="subtle"
                                                [Size]="IsCompactSurface ? 'xs' : 'sm'"
                                                [Pill]="true"
                                            >
                                                {{ item.Kind }}
                                            </mj-badge>
                                            @if (!IsCompactSurface && item.RestrictedAllowed) {
                                                <mj-badge Tone="neutral" Variant="outline" Size="xs">Attest ok</mj-badge>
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
            .md-summary-strip {
                display: flex;
                align-items: center;
                gap: var(--mj-space-2, 0.35rem);
                flex-wrap: wrap;
            }

            .md-list {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.25rem);
            }

            .md-row-main {
                display: flex;
                flex-direction: column;
                gap: var(--mj-space-1, 0.15rem);
                min-width: 0;
            }

            .md-row-title {
                font-size: var(--mj-text-sm, 0.875rem);
                font-weight: var(--mj-font-medium, 500);
                color: var(--mj-text-primary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .widget-compact .md-row-title {
                font-size: var(--mj-text-xs, 0.75rem);
            }

            .md-row-meta {
                font-size: var(--mj-text-xs, 0.75rem);
                color: var(--mj-text-secondary);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .md-row-trailing {
                display: flex;
                align-items: center;
                gap: var(--mj-space-1, 0.25rem);
                flex-shrink: 0;
            }
        `,
    ],
})
export class CredentialingMissingDocumentsWidgetComponent extends BaseCredentialingWidgetComponent {
    public static readonly WIDGET_METADATA: CredentialingWidgetMetadata =
        MISSING_DOCUMENTS_WIDGET_METADATA;

    public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata =
        BuildWidgetDiscoveryFromCompiledClass(CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY, {
            Name: MISSING_DOCUMENTS_WIDGET_METADATA.name,
            Title: MISSING_DOCUMENTS_WIDGET_METADATA.title,
            Description: MISSING_DOCUMENTS_WIDGET_METADATA.description,
            Icon: MISSING_DOCUMENTS_WIDGET_METADATA.icon,
            SupportedSurfaces: MISSING_DOCUMENTS_WIDGET_METADATA.supportedSurfaces,
            DefaultSizeClass: MISSING_DOCUMENTS_WIDGET_METADATA.defaultSpan.sizeClass,
            DefaultColSpan: MISSING_DOCUMENTS_WIDGET_METADATA.defaultSpan.colSpan,
            DefaultRowSpan: MISSING_DOCUMENTS_WIDGET_METADATA.defaultSpan.rowSpan,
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
                    description: 'Maximum number of missing requirement rows displayed.',
                },
            ],
            SettingsSchema: CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA,
        });

    public Summary: MissingDocumentsSummaryData | null = null;
    public IsApplicantMode = false;

    constructor() {
        super();
    }

    /** Executes `GetMySubjectsOperation` for applicant-scoped library reads. */
    protected async fetchMySubjects(): Promise<readonly MySubject[]> {
        const result = await new GetMySubjectsOperation().Execute(
            {},
            { provider: this.ProviderToUse },
        );
        if (!result.Success || result.Output == null) {
            throw new Error(result.ErrorMessage || 'Unable to load your document requirements.');
        }
        return result.Output.Subjects;
    }

    /** Executes `GetDocumentLibraryOperation` for one applicant subject. */
    protected async fetchDocumentLibrary(subjectId: string): Promise<DocumentLibrary> {
        const result = await new GetDocumentLibraryOperation().Execute(
            { SubjectID: subjectId },
            { provider: this.ProviderToUse },
        );
        if (!result.Success || result.Output == null) {
            throw new Error(result.ErrorMessage || 'Unable to load document library.');
        }
        return result.Output;
    }

    public override async loadContent(): Promise<void> {
        const seq = this.beginLoadSequence();
        this.ErrorMessage = null;
        this.setLoading(true);

        try {
            const settings = this.EffectiveSettings;
            const provider = this.ProviderToUse;
            const reqEntity = provider.EntityByName?.(CredentialingEntity.DocumentRequirement);
            const canReadRequirements =
                reqEntity == null ||
                provider.CurrentUser == null ||
                reqEntity.GetUserPermisions(provider.CurrentUser)?.CanRead !== false;

            this.IsApplicantMode = !canReadRequirements;

            const summary = canReadRequirements
                ? await this.loadStaffDocumentGaps(seq, settings.programId, settings.maxItems)
                : await this.loadApplicantDocumentGaps(seq, settings.maxItems);

            if (summary == null || !this.isCurrentLoadSequence(seq)) {
                return;
            }

            this.Summary = summary;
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
                err instanceof Error ? err.message : 'Unable to load missing documents.',
            );
            this.cdr.markForCheck();
        }
    }

    private async loadStaffDocumentGaps(
        seq: number,
        programId: string | null,
        maxItems: number,
    ): Promise<MissingDocumentsSummaryData | null> {
        const refs = await this.loadProgramReferenceContext();
        if (!this.isCurrentLoadSequence(seq)) {
            return null;
        }

        const versionFilterIds = this.resolveVersionFilterIds(programId, refs);
        if (versionFilterIds !== null && versionFilterIds.length === 0) {
            return BuildMissingDocumentsSummary([], [], [], [], [], refs, maxItems);
        }

        const filterClauses: string[] = [
            'IsHistorical = 0',
            BuildQuotedInFilter('Status', DOCUMENT_GAP_APPLICATION_STATUSES),
        ];
        if (versionFilterIds !== null) {
            filterClauses.push(BuildQuotedInFilter('ProgramVersionID', versionFilterIds));
        }

        const appParams: RunViewParams = {
            EntityName: CredentialingEntity.Application,
            Fields: DOC_GAP_APPLICATION_FIELDS,
            ExtraFilter: filterClauses.join(' AND '),
            ResultType: 'simple',
            SkipTotalRowCount: true,
        };

        const [rawApps] = await this.runSimpleViews<RawDocGapApplicationRow>([appParams]);
        if (!this.isCurrentLoadSequence(seq)) {
            return null;
        }

        const filteredApps =
            versionFilterIds !== null
                ? rawApps.filter((row) =>
                      versionFilterIds.some(
                          (id) => id.toLowerCase() === row.ProgramVersionID.toLowerCase(),
                      ),
                  )
                : rawApps;

        const versionIds = Array.from(
            new Set(filteredApps.map((a) => a.ProgramVersionID.trim()).filter((id) => id.length > 0)),
        );
        const subjectIds = Array.from(
            new Set(filteredApps.map((a) => a.SubjectID.trim()).filter((id) => id.length > 0)),
        );

        if (versionIds.length === 0 || subjectIds.length === 0) {
            return BuildMissingDocumentsSummary([], [], [], [], [], refs, maxItems);
        }

        const batchParams: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.DocumentRequirement,
                Fields: DOC_GAP_REQUIREMENT_FIELDS,
                ExtraFilter: `IsRequired = 1 AND ${BuildQuotedInFilter('ProgramVersionID', versionIds)}`,
                OrderBy: 'Sequence ASC, Name ASC',
                ResultType: 'simple',
                SkipTotalRowCount: true,
            },
            {
                EntityName: CredentialingEntity.EvidenceDocument,
                Fields: DOC_GAP_EVIDENCE_FIELDS,
                ExtraFilter: `DocumentRequirementID IS NOT NULL AND Status <> 'Superseded' AND ${BuildQuotedInFilter('SubjectID', subjectIds)}`,
                ResultType: 'simple',
                SkipTotalRowCount: true,
            },
            {
                EntityName: CredentialingEntity.DocumentAttestation,
                Fields: DOC_GAP_ATTESTATION_FIELDS,
                ExtraFilter: `IsSuperseded = 0 AND ${BuildQuotedInFilter('SubjectID', subjectIds)}`,
                ResultType: 'simple',
                SkipTotalRowCount: true,
            },
            {
                EntityName: CredentialingEntity.Subject,
                Fields: DOC_GAP_SUBJECT_FIELDS,
                ExtraFilter: BuildQuotedInFilter('ID', subjectIds),
                ResultType: 'simple',
                SkipTotalRowCount: true,
            },
        ];

        const [requirements, evidence, attestations, subjects] = await this.runSimpleViews<
            | RawDocGapRequirementRow
            | RawDocGapEvidenceRow
            | RawDocGapAttestationRow
            | RawDocGapSubjectRow
        >(batchParams);
        if (!this.isCurrentLoadSequence(seq)) {
            return null;
        }

        return BuildMissingDocumentsSummary(
            filteredApps,
            requirements as RawDocGapRequirementRow[],
            evidence as RawDocGapEvidenceRow[],
            attestations as RawDocGapAttestationRow[],
            subjects as RawDocGapSubjectRow[],
            refs,
            maxItems,
        );
    }

    private async loadApplicantDocumentGaps(
        seq: number,
        maxItems: number,
    ): Promise<MissingDocumentsSummaryData | null> {
        const subjects = await this.fetchMySubjects();
        if (!this.isCurrentLoadSequence(seq)) {
            return null;
        }

        const pairs: SubjectDocumentLibraryPair[] = await Promise.all(
            subjects.map(async (subject) => ({
                Subject: subject,
                Library: await this.fetchDocumentLibrary(subject.SubjectID),
            })),
        );
        if (!this.isCurrentLoadSequence(seq)) {
            return null;
        }

        return BuildMissingDocumentsFromLibraries(pairs, maxItems);
    }

    /** Opens the relevant Pipeline application (Staff) or Documents workspace (Applicant). */
    public OnOpenGapItem(item: MissingDocumentItem): void {
        if (this.IsApplicantMode) {
            this.emitRecordOpenIntent(CredentialingEntity.Application, item.ApplicationID);
            this.openCredentialingNavItem('Documents', {
                subjectId: item.SubjectID,
                applicationId: item.ApplicationID,
            });
            return;
        }
        this.openApplicationRecord(item.ApplicationID);
        this.openPipelineNavItem(item.ApplicationID);
    }
}

/** Tree-shaking anchor retained by `LoadBizAppsCredentialingClient()`. */
export function LoadCredentialingMissingDocumentsWidget(): void {
    void CredentialingMissingDocumentsWidgetComponent;
}
