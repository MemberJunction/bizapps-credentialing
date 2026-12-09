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
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
    CredentialingPendingReviewsWidgetComponent,
    LoadCredentialingPendingReviewsWidget,
    PENDING_REVIEWS_WIDGET_METADATA,
    type RawPendingReviewApplicationRow,
    type RawPendingReviewSubjectRow,
} from './credentialing-pending-reviews-widget.component';

const SEEDED_PENDING_APPS: readonly RawPendingReviewApplicationRow[] = [
    {
        ID: 'app-pr-1',
        SubjectID: 'sub-1',
        ProgramVersionID: 'ver-1',
        Status: 'Submitted',
        IsHistorical: false,
        SubmittedAt: new Date('2026-10-12T10:00:00.000Z'),
        __mj_CreatedAt: new Date('2026-10-01T10:00:00.000Z'),
    },
    {
        ID: 'app-pr-2',
        SubjectID: 'sub-2',
        ProgramVersionID: 'ver-1',
        Status: 'Info Requested',
        IsHistorical: false,
        SubmittedAt: new Date('2026-10-14T10:00:00.000Z'),
        __mj_CreatedAt: new Date('2026-10-02T10:00:00.000Z'),
    },
    {
        ID: 'app-pr-3',
        SubjectID: 'sub-3',
        ProgramVersionID: 'ver-2',
        Status: 'Committee',
        IsHistorical: false,
        SubmittedAt: new Date('2026-10-15T10:00:00.000Z'),
        __mj_CreatedAt: new Date('2026-10-03T10:00:00.000Z'),
    },
    {
        ID: 'app-pr-4',
        SubjectID: 'sub-4',
        ProgramVersionID: 'ver-2',
        Status: 'In Review',
        IsHistorical: false,
        SubmittedAt: new Date('2026-10-16T10:00:00.000Z'),
        __mj_CreatedAt: new Date('2026-10-04T10:00:00.000Z'),
    },
];

const SEEDED_SUBJECTS: readonly RawPendingReviewSubjectRow[] = [
    { ID: 'sub-1', DisplayName: 'Fromagerie de Brie', SubjectType: 'Organization' },
    { ID: 'sub-2', DisplayName: 'Camille Laurent', SubjectType: 'Person' },
    { ID: 'sub-3', DisplayName: 'Alpine Creamery Cooperative', SubjectType: 'Organization' },
    { ID: 'sub-4', DisplayName: 'Henri Beaumont', SubjectType: 'Person' },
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
    apps: readonly RawPendingReviewApplicationRow[],
    subjects: readonly RawPendingReviewSubjectRow[],
    shouldFail = false,
): MockProviderHandle {
    const currentUser = new UserInfo(undefined, {
        ID: 'user-reviewer-1',
        Name: 'Senior Reviewer',
        Email: 'reviewer@icf-cheese.org',
    });

    const provider = new WidgetTestProvider(currentUser, <T>(params: RunViewParams[]): RunViewResult<T>[] => {
        if (shouldFail) {
            return params.map(() => ({
                Success: false,
                Results: [] as T[],
                RowCount: 0,
                TotalRowCount: 0,
                ExecutionTime: 1,
                ErrorMessage: 'Pending reviews query failed',
                UserViewRunID: '',
            }));
        }
        return params.map((p) => {
            if (p.EntityName === CredentialingEntity.Application) {
                const limited = typeof p.MaxRows === 'number' ? apps.slice(0, p.MaxRows) : [...apps];
                const result: RunViewResult<RawPendingReviewApplicationRow> = {
                    Success: true,
                    Results: limited,
                    RowCount: limited.length,
                    TotalRowCount: limited.length,
                    ExecutionTime: 2,
                    ErrorMessage: '',
                    UserViewRunID: '',
                };
                return result as RunViewResult<T>;
            }
            if (p.EntityName === CredentialingEntity.Subject) {
                const result: RunViewResult<RawPendingReviewSubjectRow> = {
                    Success: true,
                    Results: [...subjects],
                    RowCount: subjects.length,
                    TotalRowCount: subjects.length,
                    ExecutionTime: 2,
                    ErrorMessage: '',
                    UserViewRunID: '',
                };
                return result as RunViewResult<T>;
            }
            return {
                Success: true,
                Results: [] as T[],
                RowCount: 0,
                TotalRowCount: 0,
                ExecutionTime: 1,
                ErrorMessage: '',
                UserViewRunID: '',
            };
        });
    });

    return { Provider: provider, RunViewsCalls: provider.Calls };
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
    return {
        componentRole: 'widget',
        surface: 'dashboard',
        placementId: 'placement-pending-reviews-1',
        sizeClass: 'md',
        hostContext: {
            dashboardId: 'dash-review-1',
            userId: 'user-reviewer-1',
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

describe('CredentialingPendingReviewsWidgetComponent', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('registers via @RegisterClass(BaseDashboardPart, ...) and exposes complete WidgetDiscoveryMetadata', () => {
        LoadCredentialingPendingReviewsWidget();

        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseDashboardPart,
            CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY,
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(CredentialingPendingReviewsWidgetComponent);

        const discovery = CredentialingPendingReviewsWidgetComponent.WidgetDiscoveryMetadata;
        expect(discovery.Kind).toBe('compiled-angular');
        expect(discovery.WidgetId).toBe('CredentialingPendingReviewsWidgetComponent');
        expect(discovery.CompiledWidgetClassName).toBe('CredentialingPendingReviewsWidgetComponent');
        expect(discovery.Title).toBe('Pending Reviews');
        expect(discovery.Icon).toBe('fa-solid fa-clipboard-check');
        expect(discovery.SupportedSurfaces).toEqual([
            'home',
            'dashboard',
            'tray',
            'desktop-widget',
            'companion',
        ]);

        const meta = CredentialingPendingReviewsWidgetComponent.WIDGET_METADATA;
        expect(meta).toEqual(PENDING_REVIEWS_WIDGET_METADATA);
        expect(meta.sourceApp).toBe('Credentialing');
        expect(meta.category).toBe('Credentialing');
        expect(meta.kind).toBe('compiled-angular');
        expect(meta.classRegistrationKey).toBe('CredentialingPendingReviewsWidgetComponent');

        const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
        expect(
            discovered.some((w) => w.WidgetId === CREDENTIALING_PENDING_REVIEWS_WIDGET_KEY),
        ).toBe(true);
    });

    it('loads pending review rows via batched simple RunViews queries and renders mj-surface, mj-card, mj-row, mj-badge, mj-icon', async () => {
        const mock = createMockProvider(SEEDED_PENDING_APPS, SEEDED_SUBJECTS);
        const onOpenRecord = vi.fn();
        const fixture = TestBed.createComponent(CredentialingPendingReviewsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = mock.Provider;
        component.WidgetHostProps = makeHostProps({ onOpenRecord });

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(mock.RunViewsCalls).toHaveLength(2);
        const appCall = mock.RunViewsCalls[0][0];
        const subjectCall = mock.RunViewsCalls[1][0];
        expect(appCall.EntityName).toBe(CredentialingEntity.Application);
        expect(appCall.ResultType).toBe('simple');
        expect(appCall.SkipTotalRowCount).toBe(true);
        expect(appCall.ExtraFilter).toContain('Status IN (');
        expect(subjectCall.EntityName).toBe(CredentialingEntity.Subject);
        expect(subjectCall.ResultType).toBe('simple');
        expect(subjectCall.SkipTotalRowCount).toBe(true);
        expect(subjectCall.ExtraFilter).toContain('ID IN (');

        expect(component.Items).toHaveLength(4);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-surface.cw-surface')).not.toBeNull();
        expect(host.querySelector('mj-card.cw-card')).not.toBeNull();
        const rows = Array.from(host.querySelectorAll('mj-row.pr-row'));
        expect(rows).toHaveLength(4);
        expect(host.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(8);
        expect(host.querySelectorAll('mj-icon').length).toBeGreaterThanOrEqual(4);
        expect(host.textContent).toContain('Fromagerie de Brie');
        expect(host.textContent).toContain('Camille Laurent');
        expect(host.textContent).toContain('Info Requested');

        const recordSpy = vi.fn();
        component.recordOpenRequested.subscribe(recordSpy);
        (rows[0] as HTMLElement).click();
        expect(recordSpy).toHaveBeenCalledTimes(1);
        expect(recordSpy.mock.calls[0][0]).toEqual({
            entityName: CredentialingEntity.Application,
            primaryKey: { ID: 'app-pr-1' },
            openMode: 'default',
        });
        expect(onOpenRecord).toHaveBeenCalledTimes(1);
    });

    it('respects maxItems setting and compact tray surface density without querying Subjects when empty', async () => {
        const limitedMock = createMockProvider(SEEDED_PENDING_APPS, SEEDED_SUBJECTS);
        const fixture = TestBed.createComponent(CredentialingPendingReviewsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = limitedMock.Provider;
        component.WidgetHostProps = makeHostProps({
            surface: 'tray',
            sizeClass: 'sm',
            hostContext: { isCompact: true },
            userSettings: { maxItems: 2 },
        });

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(component.IsCompactSurface).toBe(true);
        expect(component.Items).toHaveLength(2);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-surface.cw-surface')?.classList.contains('widget-compact')).toBe(true);
        expect(host.querySelectorAll('mj-row.pr-row')).toHaveLength(2);

        const emptyMock = createMockProvider([], []);
        component.Provider = emptyMock.Provider;
        await component.refresh();
        fixture.detectChanges();

        expect(emptyMock.RunViewsCalls).toHaveLength(1);
        expect(component.Items).toHaveLength(0);
        expect(host.textContent).toContain('All caught up — no pending reviews.');
    });

    it('renders error state when RunViews fails', async () => {
        const failingMock = createMockProvider([], [], true);
        const fixture = TestBed.createComponent(CredentialingPendingReviewsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = failingMock.Provider;
        component.WidgetHostProps = makeHostProps();

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(component.ErrorMessage).toBe('Pending reviews query failed');
        expect(fixture.nativeElement.textContent).toContain('Pending reviews query failed');
    });
});
