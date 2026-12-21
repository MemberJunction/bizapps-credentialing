import { ChangeDetectorRef, Directive, EventEmitter, Input, Output, inject } from '@angular/core';
import {
    type IMetadataProvider,
    RunView,
    type RunViewParams,
} from '@memberjunction/core';
import type {
    JsonObject,
    WidgetHostProps as MjWidgetHostProps,
    WidgetInvokeActionRequest,
    WidgetOpenRecordRequest,
    WidgetSizeClass,
    WidgetSurface,
} from '@memberjunction/interactive-component-types';
import { BaseDashboardPart, CompiledWidgetComponentInstance } from '@memberjunction/ng-dashboard-viewer';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    CredentialingEngineBase,
    type mjBizAppsCredentialingAccreditingOrganizationEntity,
    type mjBizAppsCredentialingProgramEntity,
    type mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { BuildQuotedInFilter, ParseCredentialingWidgetSettings } from './credentialing-widget-helpers';
import {
    CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA,
    CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA,
    CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA,
    CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA,
    CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA,
} from './credentialing-widget-schemas';
import { CREDENTIALING_WIDGET_SHARED_STYLES } from './credentialing-widget-styles';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingProgramRefContext,
    type CredentialingWidgetMetadata,
    type CredentialingWidgetSettings,
    type CredentialingWidgetSpan,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
} from './credentialing-widget-types';

export {
    BuildQuotedInFilter,
    CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA,
    CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA,
    CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA,
    CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA,
    CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA,
    CREDENTIALING_WIDGET_SHARED_STYLES,
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
    ParseCredentialingWidgetSettings,
    type CredentialingProgramRefContext,
    type CredentialingWidgetMetadata,
    type CredentialingWidgetSettings,
    type CredentialingWidgetSpan,
};

/** Bounded catalog snapshot read from `CredentialingEngineBase` for program-listing widgets. */
export interface CredentialingCatalogSnapshot {
    readonly Organizations: readonly Pick<
        mjBizAppsCredentialingAccreditingOrganizationEntity,
        'ID' | 'Name' | 'Status'
    >[];
    readonly Programs: readonly Pick<
        mjBizAppsCredentialingProgramEntity,
        'ID' | 'Name' | 'ProgramType' | 'SubjectType' | 'AccreditingOrganizationID' | 'Status'
    >[];
    readonly Versions: readonly Pick<
        mjBizAppsCredentialingProgramVersionEntity,
        'ID' | 'ProgramID' | 'Label' | 'Status'
    >[];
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
            Pick<
                mjBizAppsCredentialingProgramEntity,
                'ID' | 'Name' | 'ProgramType' | 'AccreditingOrganizationID'
            >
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

    /**
     * Loads the bounded Accrediting Organization, Program, and Program Version catalog via
     * `CredentialingEngineBase` (per-entity `CanRead`-gated, `CacheLocal: false`).
     */
    protected async loadCatalogSnapshot(): Promise<CredentialingCatalogSnapshot> {
        const provider: IMetadataProvider = this.ProviderToUse;
        const engine = CredentialingEngineBase.Instance;
        if (Array.isArray(provider?.Entities) && provider.Entities.length > 0) {
            await engine.Config(false, provider.CurrentUser, provider);
        }

        return {
            Organizations: engine.AccreditingOrganizations.map((o) => ({
                ID: o.ID,
                Name: o.Name,
                Status: o.Status,
            })),
            Programs: engine.Programs.map((p) => ({
                ID: p.ID,
                Name: p.Name,
                ProgramType: p.ProgramType,
                SubjectType: p.SubjectType,
                AccreditingOrganizationID: p.AccreditingOrganizationID,
                Status: p.Status,
            })),
            Versions: engine.ProgramVersions.map((v) => ({
                ID: v.ID,
                ProgramID: v.ProgramID,
                Label: v.Label,
                Status: v.Status,
            })),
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

    /** Emits upward intent to open a record via `WidgetHostProps` and `recordOpenRequested` without forcing a form redirect. */
    protected emitRecordOpenIntent(entityName: string, recordId: string): void {
        const request: WidgetOpenRecordRequest = {
            entityName,
            primaryKey: { ID: recordId },
            openMode: 'default',
        };
        this.recordOpenRequested.emit(request);
        if (this._widgetHostProps?.onOpenRecord) {
            void this._widgetHostProps.onOpenRecord(request);
        }
    }

    /** Emits upward intent to open a Credentialing nav item. */
    protected openCredentialingNavItem(
        navItemName: string,
        queryParams?: Record<string, string>,
    ): void {
        this.RequestOpenNavItem(navItemName, 'Credentialing', queryParams);
    }

    /** Emits upward intent to open the Credentialing Pipeline nav item. */
    protected openPipelineNavItem(applicationId?: string): void {
        this.openCredentialingNavItem(
            'Pipeline',
            applicationId ? { applicationId } : undefined,
        );
    }

    /** Reads a boolean flag from host `userSettings`, falling back to panel `config.props`. */
    protected readBooleanSetting(key: string, fallback: boolean): boolean {
        const userValue = this._widgetHostProps?.userSettings?.[key];
        if (typeof userValue === 'boolean') {
            return userValue;
        }
        const panelProps = this.readPanelConfigProps();
        const panelValue = panelProps?.[key];
        return typeof panelValue === 'boolean' ? panelValue : fallback;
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
