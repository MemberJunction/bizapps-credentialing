import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-types';

/** Semantic badge tone for a program's lifecycle state. */
export type ActiveProgramTone = 'success' | 'info' | 'warning' | 'neutral';

/** Projected organization row used by the Active Programs widget. */
export type RawCatalogOrganizationRow = Pick<
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    'ID' | 'Name' | 'Status'
>;

/** Projected program row used by the Active Programs widget. */
export type RawCatalogProgramRow = Pick<
    mjBizAppsCredentialingProgramEntity,
    'ID' | 'Name' | 'ProgramType' | 'SubjectType' | 'AccreditingOrganizationID' | 'Status'
>;

/** Projected program version row used by the Active Programs widget. */
export type RawCatalogVersionRow = Pick<
    mjBizAppsCredentialingProgramVersionEntity,
    'ID' | 'ProgramID' | 'Label' | 'Status'
>;

/** One summarized Credentialing program row rendered by {@link CredentialingActiveProgramsWidgetComponent}. */
export interface ActiveProgramItem {
    readonly ID: string;
    readonly Name: string;
    readonly ProgramType: mjBizAppsCredentialingProgramEntity['ProgramType'];
    readonly SubjectType: mjBizAppsCredentialingProgramEntity['SubjectType'];
    readonly OrganizationName: string;
    readonly Status: mjBizAppsCredentialingProgramEntity['Status'];
    readonly ActiveVersionLabel: string | null;
    readonly HasDraftVersion: boolean;
    readonly VersionCount: number;
    readonly Tone: ActiveProgramTone;
    readonly StatusLabel: string;
}

/** Aggregated catalog summary for the Active Programs widget. */
export interface ActiveProgramsSummaryData {
    readonly TotalPrograms: number;
    readonly ActivePrograms: number;
    readonly RetiredPrograms: number;
    readonly ActiveVersionCount: number;
    readonly DraftVersionCount: number;
    readonly OrganizationCount: number;
    readonly Items: readonly ActiveProgramItem[];
}

/** Registration key and discovery metadata for the Active Programs widget. */
export const CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY =
    'CredentialingActiveProgramsWidgetComponent';

export const ACTIVE_PROGRAMS_WIDGET_METADATA: CredentialingWidgetMetadata = {
    id: CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
    name: 'ActivePrograms',
    title: 'Active Programs',
    description:
        'Credentialing programs with active versions, draft work, and accrediting organizations.',
    category: 'Credentialing',
    icon: 'fa-solid fa-diagram-project',
    kind: 'compiled-angular',
    classRegistrationKey: CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
    supportedSurfaces: CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    defaultSpan: {
        colSpan: 4,
        rowSpan: 2,
        sizeClass: 'md',
    },
    sourceApp: 'Credentialing',
};

/** Computes program catalog counts and prioritized rows from bounded `CredentialingEngineBase` snapshots. */
export function BuildActiveProgramsSummary(
    programs: readonly RawCatalogProgramRow[],
    versions: readonly RawCatalogVersionRow[],
    organizations: readonly RawCatalogOrganizationRow[],
    includeRetired = false,
    maxItems: number = DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
): ActiveProgramsSummaryData {
    const orgNamesById = new Map<string, string>();
    for (const org of organizations) {
        orgNamesById.set(org.ID.toLowerCase(), org.Name);
    }

    const versionsByProgram = new Map<string, RawCatalogVersionRow[]>();
    let activeVersionCount = 0;
    let draftVersionCount = 0;
    for (const version of versions) {
        const key = version.ProgramID.toLowerCase();
        const existing = versionsByProgram.get(key);
        if (existing) {
            existing.push(version);
        } else {
            versionsByProgram.set(key, [version]);
        }
        if (version.Status === 'Active') {
            activeVersionCount++;
        } else if (version.Status === 'Draft') {
            draftVersionCount++;
        }
    }

    let activePrograms = 0;
    let retiredPrograms = 0;
    const allItems: ActiveProgramItem[] = [];

    for (const program of programs) {
        if (program.Status === 'Active') {
            activePrograms++;
        } else {
            retiredPrograms++;
        }

        if (!includeRetired && program.Status === 'Retired') {
            continue;
        }

        const programVersions = versionsByProgram.get(program.ID.toLowerCase()) ?? [];
        const activeVersion = programVersions.find((v) => v.Status === 'Active') ?? null;
        const draftVersion = programVersions.find((v) => v.Status === 'Draft') ?? null;
        const hasDraftVersion = draftVersion != null;

        let tone: ActiveProgramTone = 'neutral';
        let statusLabel = 'Retired';
        if (program.Status === 'Active') {
            if (activeVersion != null) {
                tone = 'success';
                statusLabel = activeVersion.Label;
            } else if (hasDraftVersion) {
                tone = 'warning';
                statusLabel = 'Draft only';
            } else {
                tone = 'info';
                statusLabel = 'No version';
            }
        }

        allItems.push({
            ID: program.ID,
            Name: program.Name,
            ProgramType: program.ProgramType,
            SubjectType: program.SubjectType,
            OrganizationName:
                orgNamesById.get(program.AccreditingOrganizationID.toLowerCase()) ??
                'Accrediting organization',
            Status: program.Status,
            ActiveVersionLabel: activeVersion?.Label ?? null,
            HasDraftVersion: hasDraftVersion,
            VersionCount: programVersions.length,
            Tone: tone,
            StatusLabel: statusLabel,
        });
    }

    allItems.sort((a, b) => {
        if (a.Status !== b.Status) {
            return a.Status === 'Active' ? -1 : 1;
        }
        if ((a.ActiveVersionLabel != null) !== (b.ActiveVersionLabel != null)) {
            return a.ActiveVersionLabel != null ? -1 : 1;
        }
        return a.Name.localeCompare(b.Name);
    });

    return {
        TotalPrograms: programs.length,
        ActivePrograms: activePrograms,
        RetiredPrograms: retiredPrograms,
        ActiveVersionCount: activeVersionCount,
        DraftVersionCount: draftVersionCount,
        OrganizationCount: organizations.length,
        Items: allItems.slice(0, Math.max(1, maxItems)),
    };
}
