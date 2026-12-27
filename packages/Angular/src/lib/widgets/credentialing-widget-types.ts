import type {
    WidgetStandardSizeClass,
    WidgetSurface,
} from '@memberjunction/interactive-component-types';
import type {
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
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
export interface CredentialingWidgetSpan {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
    readonly colSpan: number;
    readonly rowSpan: number;
    readonly sizeClass: WidgetStandardSizeClass;
}

/** Complete widget discovery descriptor including Credentialing app and category metadata. */
export interface CredentialingWidgetMetadata {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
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
export interface CredentialingWidgetSettings {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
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
    readonly ProgramsById: ReadonlyMap<
        string,
        Pick<
            mjBizAppsCredentialingProgramEntity,
            'ID' | 'Name' | 'ProgramType' | 'AccreditingOrganizationID'
        >
    >;
    readonly VersionsById: ReadonlyMap<
        string,
        Pick<mjBizAppsCredentialingProgramVersionEntity, 'ID' | 'ProgramID' | 'Label' | 'Status'>
    >;
    readonly ProgramCount: number;
}
