import { ChangeDetectorRef, Directive, EventEmitter, Input, Output, inject } from '@angular/core';
import {
    type IMetadataProvider,
    RunView,
    type RunViewParams,
} from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import type {
    JsonObject,
    JsonValue,
    WidgetHostProps as MjWidgetHostProps,
    WidgetInvokeActionRequest,
    WidgetOpenRecordRequest,
    WidgetSettingsSchema,
    WidgetSizeClass,
    WidgetStandardSizeClass,
    WidgetSurface,
} from '@memberjunction/interactive-component-types';
import { BaseDashboardPart, CompiledWidgetComponentInstance } from '@memberjunction/ng-dashboard-viewer';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    CredentialingEngineBase,
    type mjBizAppsCredentialingProgramEntity,
    type mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';

/** Supported host surfaces for Credentialing compiled Angular widgets. */
export const CREDENTIALING_WIDGET_SUPPORTED_SURFACES: readonly WidgetSurface[] = [
    'home',
    'dashboard',
    'tray',
    'desktop-widget',
    'companion',
] as const;

/** Default grid span descriptor for Credentialing compiled widgets. */
export interface CredentialingWidgetSpan {
    readonly colSpan: number;
    readonly rowSpan: number;
    readonly sizeClass: WidgetStandardSizeClass;
}

/** Complete widget discovery descriptor including Credentialing app and category metadata. */
export interface CredentialingWidgetMetadata {
    readonly id: string;
    readonly name: string;
    readonly title: string;
    readonly description: string;
    readonly category: 'Credentialing';
    readonly icon: string;
    readonly kind: 'compiled-angular';
    readonly classRegistrationKey: string;
    readonly supportedSurfaces: readonly WidgetSurface[];
    readonly defaultSpan: CredentialingWidgetSpan;
    readonly sourceApp: 'Credentialing';
}

/** Parsed per-placement settings accepted by Credentialing compiled widgets. */
export interface CredentialingWidgetSettings {
    readonly programId: string | null;
    readonly includeHistorical: boolean;
    readonly maxItems: number;
}

/** Default number of rows displayed by list-oriented Credentialing widgets. */
export const DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS = 8;

/** Maximum number of rows allowed by widget settings schemas. */
export const MAX_CREDENTIALING_WIDGET_ITEMS = 25;

/** Bounded program reference lookup resolved via CredentialingEngineBase. */
export interface CredentialingProgramRefContext {
    readonly ProgramsById: ReadonlyMap<string, Pick<mjBizAppsCredentialingProgramEntity, 'ID' | 'Name' | 'ProgramType' | 'AccreditingOrganizationID'>>;
    readonly VersionsById: ReadonlyMap<string, Pick<mjBizAppsCredentialingProgramVersionEntity, 'ID' | 'ProgramID' | 'Label' | 'Status'>>;
    readonly ProgramCount: number;
}

/** Shared CSS ruleset for Credentialing compiled widgets using --mj-* semantic design tokens only. */
export const CREDENTIALING_WIDGET_SHARED_STYLES = `
    :host {
        display: block;
        width: 100%;
        height: 100%;
        box-sizing: border-box;
        font-family: var(--mj-font-family, inherit);
        color: var(--mj-text-primary);
    }

    .cw-surface {
        display: block;
        width: 100%;
        height: 100%;
    }

    .cw-card {
        width: 100%;
        height: 100%;
    }

    .cw-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--mj-space-2, 0.5rem);
    }

    .cw-title-group {
        display: flex;
        flex-direction: column;
        gap: var(--mj-space-1, 0.25rem);
        min-width: 0;
    }

    .cw-title-row {
        display: flex;
        align-items: center;
        gap: var(--mj-space-2, 0.4rem);
    }

    .cw-title-icon {
        color: var(--mj-brand-primary);
        font-size: var(--mj-text-sm, 0.875rem);
        flex-shrink: 0;
    }

    .cw-title {
        margin: 0;
        font-size: var(--mj-text-sm, 0.875rem);
        font-weight: var(--mj-font-semibold, 600);
        color: var(--mj-text-primary);
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .cw-subtitle {
        font-size: var(--mj-text-xs, 0.75rem);
        color: var(--mj-text-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .cw-header-actions {
        display: flex;
        align-items: center;
        gap: var(--mj-space-2, 0.35rem);
        flex-shrink: 0;
    }

    .cw-body {
        display: flex;
        flex-direction: column;
        gap: var(--mj-space-3, 0.75rem);
    }

    .widget-compact .cw-body {
        gap: var(--mj-space-2, 0.5rem);
    }
`;

function readStringValue(value: JsonValue | string | null | undefined): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function readBooleanValue(value: JsonValue | boolean | null | undefined, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function readPositiveInt(value: JsonValue | number | null | undefined, fallback: number): number {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
        return Math.min(MAX_CREDENTIALING_WIDGET_ITEMS, Math.floor(value));
    }
    return fallback;
}

/** Parses strongly typed widget settings from `WidgetHostProps.userSettings` and `Panel.config`. */
export function ParseCredentialingWidgetSettings(
    userSettings: Readonly<JsonObject> | null | undefined,
    panelProps: Readonly<JsonObject> | null | undefined,
): CredentialingWidgetSettings {
    const rawProgramId =
        readStringValue(userSettings?.['programId']) ??
        readStringValue(userSettings?.['ProgramID']) ??
        readStringValue(panelProps?.['programId']) ??
        readStringValue(panelProps?.['ProgramID']);

    const includeHistorical = readBooleanValue(
        userSettings?.['includeHistorical'] ?? panelProps?.['includeHistorical'],
        false,
    );

    const maxItems = readPositiveInt(
        userSettings?.['maxItems'] ?? userSettings?.['MaxItems'] ?? panelProps?.['maxItems'] ?? panelProps?.['MaxItems'],
        DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    );

    return {
        programId: rawProgramId,
        includeHistorical,
        maxItems,
    };
}

/** Builds a safe SQL `IN ('...')` filter list for GUIDs/IDs, escaping every value. */
export function BuildQuotedInFilter(columnName: string, ids: readonly string[]): string {
    const escaped = Array.from(new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))).map(
        (id) => `'${EscapeSQLString(id)}'`,
    );
    if (escaped.length === 0) {
        return '1 = 0';
    }
    return `${columnName} IN (${escaped.join(', ')})`;
}

/**
 * Shared abstract base class for compiled Credentialing dashboard widgets.
 * Implements `BaseDashboardPart` and `CompiledWidgetComponentInstance` with `RunView.FromMetadataProvider`
 * simple projections, `CredentialingEngineBase` bounded catalog reads, and upward intent events.
 */
@Directive()
export abstract class BaseCredentialingWidgetComponent
    extends BaseDashboardPart
    implements CompiledWidgetComponentInstance
{
    @Input() public sizeClass: WidgetSizeClass = 'md';
    @Input() public placementId = '';
    @Input() public surfaceKind: WidgetSurface = 'dashboard';
    @Input() public UserStateScope: string | null = null;

    @Input()
    public set WidgetHostProps(value: MjWidgetHostProps | null) {
        this._widgetHostProps = value;
        if (value) {
            this.surfaceKind = value.surface;
            this.placementId = value.placementId;
            this.sizeClass = value.sizeClass;
            if (this.initialized) {
                void this.loadContent();
            } else {
                this.cdr.markForCheck();
            }
        }
    }
    public get WidgetHostProps(): MjWidgetHostProps | null {
        return this._widgetHostProps;
    }
    private _widgetHostProps: MjWidgetHostProps | null = null;

    @Output() public recordOpenRequested = new EventEmitter<WidgetOpenRecordRequest>();
    @Output() public actionRequested = new EventEmitter<WidgetInvokeActionRequest>();
    @Output() public UserSettingsChanged = new EventEmitter<JsonObject>();

    protected initialized = false;
    private activeLoadSeq = 0;

    constructor() {
        super(inject(ChangeDetectorRef));
    }

    /** True when hosted in a compact surface (`tray`, `desktop-widget`, `companion`, `sm`, or `isCompact`). */
    public get IsCompactSurface(): boolean {
        return (
            this.surfaceKind === 'tray' ||
            this.surfaceKind === 'desktop-widget' ||
            this.surfaceKind === 'companion' ||
            this.sizeClass === 'sm' ||
            this._widgetHostProps?.hostContext?.isCompact === true
        );
    }

    /** Effective widget settings combining host `userSettings` and panel `config.props`. */
    public get EffectiveSettings(): CredentialingWidgetSettings {
        const panelProps = this.readPanelConfigProps();
        return ParseCredentialingWidgetSettings(this._widgetHostProps?.userSettings, panelProps);
    }

    protected override initialize(): void {
        this.initialized = true;
        queueMicrotask(() => {
            void this.loadContent();
        });
    }

    /** Executes a batched `RunViews` query against the active provider using `ResultType: 'simple'`. */
    protected async runSimpleViews<TRow>(params: RunViewParams[]): Promise<TRow[][]> {
        const provider: IMetadataProvider = this.ProviderToUse;
        const rv = RunView.FromMetadataProvider(provider);
        const results = await rv.RunViews<TRow>(params, provider.CurrentUser);
        return results.map((res) => {
            if (!res.Success) {
                throw new Error(res.ErrorMessage || 'Failed to load credentialing widget data.');
            }
            return res.Results ?? [];
        });
    }

    /**
     * Loads the bounded Program & ProgramVersion reference catalog via `CredentialingEngineBase`
     * (per-entity CanRead-gated, `CacheLocal: false`).
     */
    protected async loadProgramReferenceContext(): Promise<CredentialingProgramRefContext> {
        const provider: IMetadataProvider = this.ProviderToUse;
        const engine = CredentialingEngineBase.Instance;
        if (Array.isArray(provider?.Entities) && provider.Entities.length > 0) {
            await engine.Config(false, provider.CurrentUser, provider);
        }

        const programsById = new Map<
            string,
            Pick<mjBizAppsCredentialingProgramEntity, 'ID' | 'Name' | 'ProgramType' | 'AccreditingOrganizationID'>
        >();
        for (const p of engine.Programs) {
            programsById.set(p.ID.toLowerCase(), {
                ID: p.ID,
                Name: p.Name,
                ProgramType: p.ProgramType,
                AccreditingOrganizationID: p.AccreditingOrganizationID,
            });
        }

        const versionsById = new Map<
            string,
            Pick<mjBizAppsCredentialingProgramVersionEntity, 'ID' | 'ProgramID' | 'Label' | 'Status'>
        >();
        for (const v of engine.ProgramVersions) {
            versionsById.set(v.ID.toLowerCase(), {
                ID: v.ID,
                ProgramID: v.ProgramID,
                Label: v.Label,
                Status: v.Status,
            });
        }

        return {
            ProgramsById: programsById,
            VersionsById: versionsById,
            ProgramCount: programsById.size,
        };
    }

    /** Returns matching `ProgramVersionID` values when a `programId` filter is configured, or `null` when unfiltered. */
    protected resolveVersionFilterIds(
        programId: string | null,
        refs: CredentialingProgramRefContext,
    ): string[] | null {
        if (!programId) {
            return null;
        }
        const normalizedProgramId = programId.trim().toLowerCase();
        const matchingIds: string[] = [];
        for (const version of refs.VersionsById.values()) {
            if (version.ProgramID.toLowerCase() === normalizedProgramId) {
                matchingIds.push(version.ID);
            }
        }
        return matchingIds;
    }

    /** Advances the load sequence counter and returns its token to drop stale async responses. */
    protected beginLoadSequence(): number {
        return ++this.activeLoadSeq;
    }

    /** Returns true when `seq` is still the latest active load request. */
    protected isCurrentLoadSequence(seq: number): boolean {
        return seq === this.activeLoadSeq;
    }

    /** Refreshes widget data on user request. */
    public async refresh(): Promise<void> {
        await this.loadContent();
    }

    /** Emits upward intent to open an application record in the host shell. */
    protected openApplicationRecord(applicationId: string): void {
        const request: WidgetOpenRecordRequest = {
            entityName: CredentialingEntity.Application,
            primaryKey: { ID: applicationId },
            openMode: 'default',
        };
        this.recordOpenRequested.emit(request);
        if (this._widgetHostProps?.onOpenRecord) {
            void this._widgetHostProps.onOpenRecord(request);
        }
        this.RequestOpenEntityRecord(CredentialingEntity.Application, applicationId);
    }

    /** Emits upward intent to open the Credentialing Pipeline nav item. */
    protected openPipelineNavItem(applicationId?: string): void {
        this.RequestOpenNavItem(
            'Pipeline',
            'Credentialing',
            applicationId ? { applicationId } : undefined,
        );
    }

    /** Persists widget user preferences through `WidgetHostProps.onSaveUserSettings` and `UserSettingsChanged`. */
    protected saveWidgetPreferences(nextSettings: JsonObject): void {
        this.UserSettingsChanged.emit(nextSettings);
        if (this._widgetHostProps?.onSaveUserSettings) {
            void this._widgetHostProps.onSaveUserSettings(nextSettings);
        }
    }

    private readPanelConfigProps(): Readonly<JsonObject> | null {
        const raw = this.Panel?.config?.['props'];
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
            return raw as JsonObject;
        }
        return null;
    }
}

/** Shared settings schema for Credentialing Pipeline Summary widget. */
export const CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA: WidgetSettingsSchema = {
    type: 'object',
    title: 'Pipeline Summary Settings',
    properties: {
        programId: {
            type: 'string',
            title: 'Program ID',
            description: 'Optional Program UUID filter (defaults to all accessible programs).',
        },
        includeHistorical: {
            type: 'boolean',
            title: 'Include historical applications',
            description: 'Include imported historical applications in pipeline counts.',
            default: false,
        },
    },
    additionalProperties: false,
};

/** Shared settings schema for Credentialing Pending Reviews widget. */
export const CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA: WidgetSettingsSchema = {
    type: 'object',
    title: 'Pending Reviews Settings',
    properties: {
        programId: {
            type: 'string',
            title: 'Program ID',
            description: 'Optional Program UUID filter (defaults to all accessible programs).',
        },
        maxItems: {
            type: 'integer',
            title: 'Maximum rows',
            description: 'Maximum pending review rows displayed.',
            minimum: 1,
            maximum: MAX_CREDENTIALING_WIDGET_ITEMS,
            default: DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
        },
    },
    additionalProperties: false,
};
