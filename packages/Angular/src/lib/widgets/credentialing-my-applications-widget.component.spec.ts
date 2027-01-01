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
    GetMySubjectsOperation,
    type MySubject,
} from '@mj-biz-apps/credentialing-core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    BuildMyApplicationsSummary,
    CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
    CredentialingMyApplicationsWidgetComponent,
    LoadCredentialingMyApplicationsWidget,
    MY_APPLICATIONS_WIDGET_METADATA,
    MyApplicationIconForStatus,
    MyApplicationToneForStatus,
} from './credentialing-my-applications-widget.component';

const SEEDED_SUBJECTS: readonly MySubject[] = [
    {
        SubjectID: 'sub-1',
        DisplayName: 'Alpine Creamery Cooperative',
        SubjectType: 'Organization',
        Applications: [
            {
                ApplicationID: 'app-1',
                ProgramName: 'Master Cheesemaker',
                VersionLabel: '2026.1',
                OrganizationName: 'International Cheese Federation',
                SubjectNoun: 'creamery',
                Status: 'Draft',
                SubmittedAt: null,
                ConfirmedCount: 4,
                StandardCount: 10,
                IsRenewal: false,
                RenewalBanner: null,
            },
            {
                ApplicationID: 'app-2',
                ProgramName: 'Aged Dairy Accreditation',
                VersionLabel: '2026.2',
                OrganizationName: 'International Cheese Federation',
                SubjectNoun: 'creamery',
                Status: 'Info Requested',
                SubmittedAt: '2026-10-05T10:00:00.000Z',
                ConfirmedCount: 8,
                StandardCount: 8,
                IsRenewal: false,
                RenewalBanner: null,
            },
            {
                ApplicationID: 'app-3',
                ProgramName: 'Legacy Hygiene Seal',
                VersionLabel: '2025.1',
                OrganizationName: 'International Cheese Federation',
                SubjectNoun: 'creamery',
                Status: 'Decided',
                SubmittedAt: '2025-11-01T10:00:00.000Z',
                ConfirmedCount: 6,
                StandardCount: 6,
                IsRenewal: false,
                RenewalBanner: null,
            },
        ],
    },
    {
        SubjectID: 'sub-2',
        DisplayName: 'Camille Laurent',
        SubjectType: 'Person',
        Applications: [
            {
                ApplicationID: 'app-4',
                ProgramName: 'Sensory Judge Certification',
                VersionLabel: '1.0',
                OrganizationName: 'International Cheese Federation',
                SubjectNoun: 'judge',
                Status: 'In Review',
                SubmittedAt: '2026-10-12T08:00:00.000Z',
                ConfirmedCount: 5,
                StandardCount: 5,
                IsRenewal: false,
                RenewalBanner: null,
            },
        ],
    },
];

/** A provider that knows no entities, signed in as the applicant. */
function makeMockProvider(): IMetadataProvider {
    return new EntitiesOnlyProvider(
        [],
        new UserInfo(undefined, {
            ID: 'user-applicant-1',
            Name: 'Applicant User',
            Email: 'applicant@example.org',
        }),
    );
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
    return {
        componentRole: 'widget',
        surface: 'home',
        placementId: 'placement-my-apps-1',
        sizeClass: 'md',
        hostContext: {
            dashboardId: 'dash-home-1',
            userId: 'user-applicant-1',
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

describe('CredentialingMyApplicationsWidgetComponent', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('registers via @RegisterClass(BaseDashboardPart, ...) and exposes complete WidgetDiscoveryMetadata', () => {
        LoadCredentialingMyApplicationsWidget();

        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseDashboardPart,
            CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(CredentialingMyApplicationsWidgetComponent);

        const discovery = CredentialingMyApplicationsWidgetComponent.WidgetDiscoveryMetadata;
        expect(discovery.Kind).toBe('compiled-angular');
        expect(discovery.WidgetId).toBe(CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY);
        expect(discovery.CompiledWidgetClassName).toBe(CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY);
        expect(discovery.Title).toBe('My Applications');
        expect(discovery.Icon).toBe('fa-solid fa-file-signature');
        expect(discovery.DefaultColSpan).toBe(4);
        expect(discovery.DefaultRowSpan).toBe(2);
        expect(CredentialingMyApplicationsWidgetComponent.WIDGET_METADATA).toEqual(
            MY_APPLICATIONS_WIDGET_METADATA,
        );

        const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
        expect(
            discovered.some((w) => w.WidgetId === CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY),
        ).toBe(true);
    });

    it('prioritizes actionable statuses, aggregates progress, and toggles completed applications', () => {
        const activeOnly = BuildMyApplicationsSummary(SEEDED_SUBJECTS, false, 8);
        expect(activeOnly.TotalApplications).toBe(4);
        expect(activeOnly.ActiveApplications).toBe(3);
        expect(activeOnly.DraftCount).toBe(1);
        expect(activeOnly.ActionNeededCount).toBe(2);
        expect(activeOnly.ConfirmedStandards).toBe(17);
        expect(activeOnly.TotalStandards).toBe(23);
        expect(activeOnly.OverallPercent).toBe(74);
        expect(activeOnly.SubjectCount).toBe(2);
        expect(activeOnly.Items.map((i) => i.ApplicationID)).toEqual(['app-2', 'app-1', 'app-4']);
        expect(activeOnly.Items[1].ActionLabel).toBe('Continue');
        expect(activeOnly.Items[1].ProgressLabel).toBe('4 of 10 confirmed');

        const withCompleted = BuildMyApplicationsSummary(SEEDED_SUBJECTS, true, 8);
        expect(withCompleted.Items).toHaveLength(4);
        expect(withCompleted.Items[3].ApplicationID).toBe('app-3');
        expect(withCompleted.Items[3].ActionLabel).toBe('View');

        expect(MyApplicationToneForStatus('Info Requested')).toBe('warning');
        expect(MyApplicationToneForStatus('Decided')).toBe('success');
        expect(MyApplicationToneForStatus('Withdrawn')).toBe('neutral');
        expect(MyApplicationIconForStatus('Info Requested')).toBe('alert-triangle');
        expect(MyApplicationIconForStatus('Committee')).toBe('chart-line');
    });

    it('treats the review stages as in review, and a team report awaiting the applicant\'s response as needing action', () => {
        const [seeded] = SEEDED_SUBJECTS;
        const inStage = (id: string, status: (typeof seeded.Applications)[number]['Status']) => ({ ...seeded.Applications[0], ApplicationID: id, Status: status });
        const subjects = [{ ...seeded, Applications: [inStage('visit', 'Site Visit'), inStage('report', 'Team Report'), inStage('response', 'Response to Report')] }];

        for (const status of ['Site Visit', 'Team Report'] as const) {
            expect(MyApplicationToneForStatus(status)).toBe('info');
            expect(MyApplicationIconForStatus(status)).toBe('activity');
        }
        expect(MyApplicationToneForStatus('Response to Report')).toBe('warning');
        expect(MyApplicationIconForStatus('Response to Report')).toBe('alert-triangle');

        const summary = BuildMyApplicationsSummary(subjects, false, 8);
        expect(summary.ActiveApplications).toBe(3);
        expect(summary.DraftCount).toBe(0);
        expect(summary.ActionNeededCount).toBe(1);
        expect(summary.Items[0].ApplicationID).toBe('response');
    });

    it('renders progress metric and interactive rows, emitting Standards nav intent on select', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Subjects: [...SEEDED_SUBJECTS] },
        });
        const fixture = TestBed.createComponent(CredentialingMyApplicationsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = makeMockProvider();
        component.WidgetHostProps = makeHostProps();

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-surface.cw-surface')).not.toBeNull();
        expect(host.querySelector('mj-card.cw-card')).not.toBeNull();
        expect(host.querySelector('mj-metric')).not.toBeNull();
        const rows = Array.from(host.querySelectorAll('mj-row.ma-row'));
        expect(rows).toHaveLength(3);
        expect(host.textContent).toContain('3 active');
        expect(host.textContent).toContain('1 draft');

        const navSpy = vi.fn();
        const recordSpy = vi.fn();
        component.Panel = {
            id: 'panel-ma-1',
            partTypeId: 'part-type-component',
            title: 'My Applications',
            config: {
                type: 'Component',
                compiledWidgetClassName: CREDENTIALING_MY_APPLICATIONS_WIDGET_KEY,
            },
        };
        component.NavigationRequested.subscribe(navSpy);
        component.recordOpenRequested.subscribe(recordSpy);

        (rows[1] as HTMLElement).click();
        expect(recordSpy).toHaveBeenCalledTimes(1);
        expect(navSpy).toHaveBeenCalledTimes(1);
        expect(navSpy.mock.calls[0][0].request.navItemName).toBe('Standards');
        expect(navSpy.mock.calls[0][0].request.queryParams).toEqual({
            subjectId: 'sub-1',
            applicationId: 'app-1',
        });
    });

    it('renders compact layout on tray surface and handles errors cleanly', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockRejectedValue(
            new Error('Subjects unavailable'),
        );
        const fixture = TestBed.createComponent(CredentialingMyApplicationsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = makeMockProvider();
        component.WidgetHostProps = makeHostProps({
            surface: 'tray',
            sizeClass: 'sm',
            hostContext: { isCompact: true },
        });

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(component.IsCompactSurface).toBe(true);
        expect(component.ErrorMessage).toBe('Subjects unavailable');
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-surface.cw-surface')?.classList.contains('widget-compact')).toBe(
            true,
        );
        expect(host.textContent).toContain('Subjects unavailable');
    });
});
