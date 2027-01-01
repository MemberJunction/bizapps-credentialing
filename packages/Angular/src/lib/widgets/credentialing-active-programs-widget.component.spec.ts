// @vitest-environment jsdom
import '@angular/compiler';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { type IMetadataProvider, UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { MJGlobal } from '@memberjunction/global';
import type { WidgetHostProps } from '@memberjunction/interactive-component-types';
import {
    BaseDashboardPart,
    DiscoverCompiledWidgets,
} from '@memberjunction/ng-dashboard-viewer';
import {
    CredentialingEngineBase,
    type mjBizAppsCredentialingAccreditingOrganizationEntity,
    type mjBizAppsCredentialingProgramEntity,
    type mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    ACTIVE_PROGRAMS_WIDGET_METADATA,
    BuildActiveProgramsSummary,
    CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
    CredentialingActiveProgramsWidgetComponent,
    LoadCredentialingActiveProgramsWidget,
    type RawCatalogOrganizationRow,
    type RawCatalogProgramRow,
    type RawCatalogVersionRow,
} from './credentialing-active-programs-widget.component';

const SEEDED_ORGS: readonly RawCatalogOrganizationRow[] = [
    { ID: 'org-1', Name: 'Global Standards Institute', Status: 'Active' },
];

const SEEDED_PROGRAMS: readonly RawCatalogProgramRow[] = [
    {
        ID: 'prog-1',
        Name: 'Facility Accreditation',
        ProgramType: 'Accreditation',
        SubjectType: 'Organization',
        AccreditingOrganizationID: 'org-1',
        Status: 'Active',
    },
    {
        ID: 'prog-2',
        Name: 'Practitioner Certification',
        ProgramType: 'Certification',
        SubjectType: 'Person',
        AccreditingOrganizationID: 'org-1',
        Status: 'Active',
    },
    {
        ID: 'prog-3',
        Name: 'Legacy Seal',
        ProgramType: 'Recognition',
        SubjectType: 'Organization',
        AccreditingOrganizationID: 'org-1',
        Status: 'Retired',
    },
];

const SEEDED_VERSIONS: readonly RawCatalogVersionRow[] = [
    { ID: 'ver-1', ProgramID: 'prog-1', Label: '2026.1', Status: 'Active' },
    { ID: 'ver-2', ProgramID: 'prog-1', Label: '2027.0', Status: 'Draft' },
    { ID: 'ver-3', ProgramID: 'prog-2', Label: '1.0-draft', Status: 'Draft' },
    { ID: 'ver-4', ProgramID: 'prog-3', Label: '2023.1', Status: 'Retired' },
];

/** A provider that knows no entities, signed in as a staff user. */
function makeMockProvider(): IMetadataProvider {
    return new EntitiesOnlyProvider(
        [],
        new UserInfo(undefined, {
            ID: 'user-staff-1',
            Name: 'Staff User',
            Email: 'staff@example.org',
        }),
    );
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
    return {
        componentRole: 'widget',
        surface: 'dashboard',
        placementId: 'placement-active-programs-1',
        sizeClass: 'md',
        hostContext: {
            dashboardId: 'dash-home-1',
            userId: 'user-staff-1',
            themeMode: 'light',
            isCompact: false,
        },
        userSettings: {},
        onOpenRecord: vi.fn(),
        onInvokeAction: vi.fn(async () => ({ success: true })),
        onNotify: vi.fn(),
        onSaveUserSettings: vi.fn(),
        ...overrides,
    };
}

async function flushAsync(): Promise<void> {
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 0));
    await Promise.resolve();
}

beforeAll(() => {
    try {
        getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
        // Test environment already initialized
    }
});

describe('CredentialingActiveProgramsWidgetComponent', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('registers via @RegisterClass(BaseDashboardPart, ...) and exposes complete WidgetDiscoveryMetadata', () => {
        LoadCredentialingActiveProgramsWidget();

        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseDashboardPart,
            CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(CredentialingActiveProgramsWidgetComponent);

        const discovery = CredentialingActiveProgramsWidgetComponent.WidgetDiscoveryMetadata;
        expect(discovery.Kind).toBe('compiled-angular');
        expect(discovery.WidgetId).toBe(CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY);
        expect(discovery.Title).toBe('Active Programs');
        expect(discovery.Icon).toBe('fa-solid fa-diagram-project');
        expect(discovery.DefaultColSpan).toBe(4);
        expect(discovery.DefaultRowSpan).toBe(2);
        expect(CredentialingActiveProgramsWidgetComponent.WIDGET_METADATA).toEqual(
            ACTIVE_PROGRAMS_WIDGET_METADATA,
        );

        const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
        expect(
            discovered.some((w) => w.WidgetId === CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY),
        ).toBe(true);
    });

    it('summarizes active/retired programs and draft versions accurately', () => {
        const activeOnly = BuildActiveProgramsSummary(
            SEEDED_PROGRAMS,
            SEEDED_VERSIONS,
            SEEDED_ORGS,
            false,
            8,
        );
        expect(activeOnly.TotalPrograms).toBe(3);
        expect(activeOnly.ActivePrograms).toBe(2);
        expect(activeOnly.RetiredPrograms).toBe(1);
        expect(activeOnly.ActiveVersionCount).toBe(1);
        expect(activeOnly.DraftVersionCount).toBe(2);
        expect(activeOnly.OrganizationCount).toBe(1);
        expect(activeOnly.Items.map((i) => i.ID)).toEqual(['prog-1', 'prog-2']);
        expect(activeOnly.Items[0].StatusLabel).toBe('2026.1');
        expect(activeOnly.Items[0].HasDraftVersion).toBe(true);
        expect(activeOnly.Items[0].Tone).toBe('success');
        expect(activeOnly.Items[1].StatusLabel).toBe('Draft only');
        expect(activeOnly.Items[1].Tone).toBe('warning');

        const withRetired = BuildActiveProgramsSummary(
            SEEDED_PROGRAMS,
            SEEDED_VERSIONS,
            SEEDED_ORGS,
            true,
            8,
        );
        expect(withRetired.Items).toHaveLength(3);
        expect(withRetired.Items[2].StatusLabel).toBe('Retired');
    });

    it('renders catalog metric and navigates to Program Studio when a row is clicked', async () => {
        const engine = CredentialingEngineBase.Instance;
        vi.spyOn(engine, 'AccreditingOrganizations', 'get').mockReturnValue(
            SEEDED_ORGS as readonly mjBizAppsCredentialingAccreditingOrganizationEntity[],
        );
        vi.spyOn(engine, 'Programs', 'get').mockReturnValue(
            SEEDED_PROGRAMS as readonly mjBizAppsCredentialingProgramEntity[],
        );
        vi.spyOn(engine, 'ProgramVersions', 'get').mockReturnValue(
            SEEDED_VERSIONS as readonly mjBizAppsCredentialingProgramVersionEntity[],
        );
        const fixture = TestBed.createComponent(CredentialingActiveProgramsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = makeMockProvider();
        component.WidgetHostProps = makeHostProps();

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-metric')).not.toBeNull();
        const rows = Array.from(host.querySelectorAll('mj-row.ap-row'));
        expect(rows).toHaveLength(2);
        expect(host.textContent).toContain('2 active');
        expect(host.textContent).toContain('Facility Accreditation');
        expect(host.textContent).toContain('2 draft');

        const navSpy = vi.fn();
        component.Panel = {
            id: 'panel-ap-1',
            partTypeId: 'part-type-component',
            title: 'Active Programs',
            config: {
                type: 'Component',
                compiledWidgetClassName: CREDENTIALING_ACTIVE_PROGRAMS_WIDGET_KEY,
            },
        };
        component.NavigationRequested.subscribe(navSpy);
        (rows[0] as HTMLElement).click();
        expect(navSpy).toHaveBeenCalledTimes(1);
        expect(navSpy.mock.calls[0][0].request.navItemName).toBe('Program Studio');
        expect(navSpy.mock.calls[0][0].request.queryParams).toEqual({ programId: 'prog-1' });
    });

    it('renders compact layout on companion surface and shows empty state when no programs exist', async () => {
        const engine = CredentialingEngineBase.Instance;
        vi.spyOn(engine, 'AccreditingOrganizations', 'get').mockReturnValue([]);
        vi.spyOn(engine, 'Programs', 'get').mockReturnValue([]);
        vi.spyOn(engine, 'ProgramVersions', 'get').mockReturnValue([]);
        const fixture = TestBed.createComponent(CredentialingActiveProgramsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = makeMockProvider();
        component.WidgetHostProps = makeHostProps({
            surface: 'companion',
            sizeClass: 'sm',
            hostContext: { isCompact: true },
        });

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(component.IsCompactSurface).toBe(true);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.textContent).toContain('No credentialing programs configured yet.');
    });
});
