// @vitest-environment jsdom
import '@angular/compiler';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import {
    type IMetadataProvider,
    type RunViewParams,
    type RunViewResult,
    UserInfo,
} from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import type { WidgetHostProps } from '@memberjunction/interactive-component-types';
import {
    BaseDashboardPart,
    DiscoverCompiledWidgets,
} from '@memberjunction/ng-dashboard-viewer';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
    CredentialingPipelineSummaryWidgetComponent,
    LoadCredentialingPipelineSummaryWidget,
    PIPELINE_SUMMARY_WIDGET_METADATA,
    type RawPipelineApplicationRow,
    SummarizePipelineApplications,
} from './credentialing-pipeline-summary-widget.component';

const SEEDED_APPLICATIONS: readonly RawPipelineApplicationRow[] = [
    { ID: 'app-1', ProgramVersionID: 'ver-1', Status: 'Draft', IsHistorical: false },
    { ID: 'app-2', ProgramVersionID: 'ver-1', Status: 'Submitted', IsHistorical: false },
    { ID: 'app-3', ProgramVersionID: 'ver-1', Status: 'Screening', IsHistorical: false },
    { ID: 'app-4', ProgramVersionID: 'ver-2', Status: 'In Review', IsHistorical: false },
    { ID: 'app-5', ProgramVersionID: 'ver-2', Status: 'Info Requested', IsHistorical: false },
    { ID: 'app-6', ProgramVersionID: 'ver-1', Status: 'Committee', IsHistorical: false },
    { ID: 'app-7', ProgramVersionID: 'ver-2', Status: 'Executive Sign-Off', IsHistorical: false },
    { ID: 'app-8', ProgramVersionID: 'ver-1', Status: 'Decided', IsHistorical: false },
    { ID: 'app-9', ProgramVersionID: 'ver-2', Status: 'Closed', IsHistorical: false },
    { ID: 'app-10', ProgramVersionID: 'ver-2', Status: 'Withdrawn', IsHistorical: false },
    { ID: 'app-11', ProgramVersionID: 'ver-1', Status: 'Decided', IsHistorical: true },
];

interface MockProviderHandle {
    Provider: IMetadataProvider;
    RunViewsCalls: RunViewParams[][];
}

/** A provider that knows no entities and answers `RunViews` with `serve`, recording each batch it was asked for. */
class WidgetTestProvider extends EntitiesOnlyProvider {
    public readonly Calls: RunViewParams[][] = [];

    constructor(
        currentUser: UserInfo,
        private readonly serve: <T>(params: RunViewParams[]) => RunViewResult<T>[],
    ) {
        super([], currentUser);
    }

    public override async RunViews<T = unknown>(params: RunViewParams[]): Promise<RunViewResult<T>[]> {
        this.Calls.push(params);
        return this.serve<T>(params);
    }
}

function createMockProvider(
    rows: readonly RawPipelineApplicationRow[],
    shouldFail = false,
): MockProviderHandle {
    const currentUser = new UserInfo(undefined, {
        ID: 'user-staff-1',
        Name: 'Staff Analyst',
        Email: 'staff@icf-cheese.org',
    });

    const provider = new WidgetTestProvider(currentUser, <T>(params: RunViewParams[]): RunViewResult<T>[] => {
        if (shouldFail) {
            return params.map(() => ({
                Success: false,
                Results: [] as T[],
                RowCount: 0,
                TotalRowCount: 0,
                ExecutionTime: 1,
                ErrorMessage: 'Pipeline query failed',
                UserViewRunID: '',
            }));
        }
        return params.map((p) => {
            const filtered =
                typeof p.ExtraFilter === 'string' && p.ExtraFilter.includes('IsHistorical = 0')
                    ? rows.filter((r) => !r.IsHistorical)
                    : [...rows];
            const result: RunViewResult<RawPipelineApplicationRow> = {
                Success: true,
                Results: filtered,
                RowCount: filtered.length,
                TotalRowCount: filtered.length,
                ExecutionTime: 2,
                ErrorMessage: '',
                UserViewRunID: '',
            };
            return result as RunViewResult<T>;
        });
    });

    return { Provider: provider, RunViewsCalls: provider.Calls };
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
    return {
        componentRole: 'widget',
        surface: 'dashboard',
        placementId: 'placement-pipeline-1',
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

describe('CredentialingPipelineSummaryWidgetComponent', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('registers via @RegisterClass(BaseDashboardPart, ...) and exposes complete WidgetDiscoveryMetadata', () => {
        LoadCredentialingPipelineSummaryWidget();

        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseDashboardPart,
            CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY,
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(CredentialingPipelineSummaryWidgetComponent);

        const discovery = CredentialingPipelineSummaryWidgetComponent.WidgetDiscoveryMetadata;
        expect(discovery.Kind).toBe('compiled-angular');
        expect(discovery.WidgetId).toBe('CredentialingPipelineSummaryWidgetComponent');
        expect(discovery.CompiledWidgetClassName).toBe('CredentialingPipelineSummaryWidgetComponent');
        expect(discovery.Title).toBe('Pipeline Summary');
        expect(discovery.Icon).toBe('fa-solid fa-inbox');
        expect(discovery.SupportedSurfaces).toEqual([
            'home',
            'dashboard',
            'tray',
            'desktop-widget',
            'companion',
        ]);
        expect(discovery.DefaultColSpan).toBe(4);
        expect(discovery.DefaultRowSpan).toBe(2);

        const meta = CredentialingPipelineSummaryWidgetComponent.WIDGET_METADATA;
        expect(meta).toEqual(PIPELINE_SUMMARY_WIDGET_METADATA);
        expect(meta.sourceApp).toBe('Credentialing');
        expect(meta.category).toBe('Credentialing');
        expect(meta.kind).toBe('compiled-angular');
        expect(meta.classRegistrationKey).toBe('CredentialingPipelineSummaryWidgetComponent');

        const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
        expect(
            discovered.some((w) => w.WidgetId === CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY),
        ).toBe(true);
    });

    it('aggregates multi-status pipeline applications accurately excluding historical rows by default', () => {
        const summary = SummarizePipelineApplications(SEEDED_APPLICATIONS, 3, false);
        expect(summary).toEqual({
            Total: 10,
            ActiveTotal: 7,
            Draft: 1,
            InReview: 4,
            Committee: 2,
            Decided: 2,
            Withdrawn: 1,
            ProgramCount: 3,
            ActiveShareLabel: '60% in review',
        });

        const withHistorical = SummarizePipelineApplications(SEEDED_APPLICATIONS, 3, true);
        expect(withHistorical.Total).toBe(11);
        expect(withHistorical.Decided).toBe(3);
    });

    it('renders bare frameless mj-surface, mj-card, mj-metric, mj-stat-tile, and mj-badge using RunView simple results', async () => {
        const mock = createMockProvider(SEEDED_APPLICATIONS);
        const fixture = TestBed.createComponent(CredentialingPipelineSummaryWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = mock.Provider;
        component.WidgetHostProps = makeHostProps();

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(mock.RunViewsCalls).toHaveLength(1);
        expect(mock.RunViewsCalls[0]).toHaveLength(1);
        expect(mock.RunViewsCalls[0][0].ResultType).toBe('simple');
        expect(mock.RunViewsCalls[0][0].SkipTotalRowCount).toBe(true);
        expect(mock.RunViewsCalls[0][0].Fields).toEqual([
            'ID',
            'ProgramVersionID',
            'Status',
            'IsHistorical',
        ]);

        const host = fixture.nativeElement as HTMLElement;
        const surface = host.querySelector('mj-surface.cw-surface');
        expect(surface).not.toBeNull();
        expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);
        expect(
            (surface as HTMLElement | null)?.style.getPropertyValue('--_mj-surface-explicit-padding'),
        ).toBe('var(--mj-space-0)');

        expect(host.querySelector('mj-card.cw-card')).not.toBeNull();
        expect(host.querySelector('mj-metric')).not.toBeNull();
        const tiles = Array.from(host.querySelectorAll('mj-stat-tile'));
        expect(tiles).toHaveLength(4);
        expect(host.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(2);
        expect(host.textContent).toContain('10 total');
        expect(host.textContent).toContain('1 withdrawn');

        const navSpy = vi.fn();
        component.Panel = {
            id: 'panel-1',
            partTypeId: 'part-type-component',
            title: 'Pipeline Summary',
            config: { type: 'Component', compiledWidgetClassName: CREDENTIALING_PIPELINE_SUMMARY_WIDGET_KEY },
        };
        component.NavigationRequested.subscribe(navSpy);
        (tiles[1] as HTMLElement).click();
        expect(navSpy).toHaveBeenCalledTimes(1);
        expect(navSpy.mock.calls[0][0].request.navItemName).toBe('Pipeline');
    });

    it('activates compact layout on tray surface and handles error recovery cleanly', async () => {
        const failingMock = createMockProvider([], true);
        const fixture = TestBed.createComponent(CredentialingPipelineSummaryWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = failingMock.Provider;
        component.WidgetHostProps = makeHostProps({
            surface: 'tray',
            sizeClass: 'sm',
            hostContext: { isCompact: true },
        });

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(component.IsCompactSurface).toBe(true);
        expect(component.ErrorMessage).toBe('Pipeline query failed');
        const host = fixture.nativeElement as HTMLElement;
        const surface = host.querySelector('mj-surface.cw-surface');
        expect(surface?.classList.contains('widget-compact')).toBe(true);
        expect(host.textContent).toContain('Pipeline query failed');
    });
});
