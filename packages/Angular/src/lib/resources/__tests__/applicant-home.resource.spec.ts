// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import type { IMetadataProvider } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import type { MySubject } from '@mj-biz-apps/credentialing-core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MyApplicationsPage, type OpenApplicationIntent } from '../../applicant/my-applications/my-applications.page';
import type { Standing } from '../../application/area-nav';
import { StandingService } from '../../shared/standing.service';
import { CredentialingApplicantHomeResource } from '../applicant-home.resource';

const here = dirname(fileURLToPath(import.meta.url));
const RESOURCE_SOURCE_PATH = resolve(here, '..', 'applicant-home.resource.ts');
const RAW_COLOR_PATTERN = new RegExp('#[0-9a-fA-F]{3,8}\\b|\\b(?:rg' + 'ba?|hs' + 'la?)\\(', 'g');

const APPLICANT_STANDING: Standing = {
    RoleNames: ['Credentialing Applicant'],
    StaffOrganizations: [],
    OrganizationCount: null,
    SubjectCount: 1,
};

const NON_APPLICANT_STANDING: Standing = {
    RoleNames: ['Credentialing Staff'],
    StaffOrganizations: [{ ID: 'org-1', Name: 'Org One' }],
    OrganizationCount: null,
    SubjectCount: 0,
};

const SAMPLE_SUBJECTS: readonly MySubject[] = [
    {
        SubjectID: '11111111-1111-1111-1111-111111111111',
        DisplayName: 'Sample Applicant One',
        SubjectType: 'Person',
        Applications: [
            {
                ApplicationID: 'A1111111-1111-1111-1111-111111111111',
                ProgramName: 'Fellowship Program',
                VersionLabel: '2026',
                OrganizationName: 'Sample Accrediting Body A',
                SubjectNoun: 'professional',
                Status: 'Draft',
                SubmittedAt: null,
                ConfirmedCount: 2,
                StandardCount: 5,
                IsRenewal: false,
                RenewalBanner: null,
            },
            {
                ApplicationID: 'A2222222-2222-2222-2222-222222222222',
                ProgramName: 'Renewal Program',
                VersionLabel: '2025',
                OrganizationName: 'Sample Accrediting Body A',
                SubjectNoun: 'professional',
                Status: 'Submitted',
                SubmittedAt: '2026-10-15T00:00:00.000Z',
                ConfirmedCount: 5,
                StandardCount: 5,
                IsRenewal: false,
                RenewalBanner: null,
            },
        ],
    },
];

@Component({
    standalone: true,
    selector: 'bizapps-cred-my-applications',
    template: '<div class="my-apps-stub"></div>',
})
class MyAppsStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public QueryParams: Record<string, string> = {};
    @Input() public RefreshKey: number | null = null;
    @Output() public readonly SubjectSelected = new EventEmitter<string | null>();
    @Output() public readonly OpenApplication = new EventEmitter<OpenApplicationIntent>();
}

class StubStandingService extends StandingService {
    constructor(private readonly standing: Standing) {
        super({ CurrentUser: null, RunViews: async () => [] });
    }

    public override Load(): Promise<Standing> {
        return Promise.resolve(this.standing);
    }
}

interface SubscribableStub<T> {
    pipe(..._ops: ReadonlyArray<object>): SubscribableStub<T>;
    subscribe(next?: (value: T) => void): { unsubscribe(): void };
}

function createSubscribable<T>(initialValue?: T, emitOnSubscribe = false): SubscribableStub<T> {
    return {
        pipe(..._ops: ReadonlyArray<object>): SubscribableStub<T> {
            return this;
        },
        subscribe(next?: (value: T) => void) {
            if (emitOnSubscribe && next && initialValue !== undefined) {
                next(initialValue);
            }
            return { unsubscribe: () => {} };
        },
    };
}

beforeAll(() => {
    try {
        getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
        // Test environment already initialized in this worker
    }
});

function createNavStub(queryParams: Record<string, string> = {}) {
    return {
        QueryParamChanged$: createSubscribable<Record<string, string>>(),
        ResourceReattached$: createSubscribable<object>(),
        ObserveTabQueryParams: () => createSubscribable(queryParams, true),
        IsTabShowingResource: () => true,
        GetTabQueryParams: () => queryParams,
        UpdateTabQueryParams: vi.fn(),
        OpenNavItemByName: vi.fn(),
    };
}

function configureApplicantHome(standing: Standing, queryParams: Record<string, string> = {}) {
    const navStub = createNavStub(queryParams);
    vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(standing));

    TestBed.configureTestingModule({
        providers: [{ provide: NavigationService, useValue: navStub }],
    });

    TestBed.overrideComponent(CredentialingApplicantHomeResource, {
        remove: { imports: [MyApplicationsPage] },
        add: { imports: [MyAppsStubComponent] },
    });

    const fixture = TestBed.createComponent(CredentialingApplicantHomeResource);
    const component = fixture.componentInstance;
    component.Data = {
        Configuration: { tabId: 'tab-applicant-1', queryParams },
    } as CredentialingApplicantHomeResource['Data'];
    return { fixture, component, navStub };
}

async function flushMicrotasks(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
}

describe('CredentialingApplicantHomeResource', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('is registered in MJGlobal ClassFactory under BaseResourceComponent', () => {
        const registration = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseResourceComponent,
            'CredentialingApplicantHomeResource',
        );
        expect(registration).toBeDefined();
    });

    it('renders mj-surface, mj-card, mj-stat-tile, mj-badge, mj-row, and mj-icon with Level="bare" Frameless Padding="none" wrappers and emits NotifyLoadComplete', async () => {
        const { fixture, component, navStub } = configureApplicantHome(APPLICANT_STANDING);
        const loadCompleteSpy = vi.fn();
        component.LoadCompleteEvent = loadCompleteSpy;
        component.SubjectsOverride = SAMPLE_SUBJECTS;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(loadCompleteSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-header')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();

        const heroSurface = host.querySelector('mj-surface.cred-resource-hero');
        expect(heroSurface).not.toBeNull();
        expect(heroSurface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(heroSurface?.classList.contains('mj-surface-frameless')).toBe(true);
        expect((heroSurface as HTMLElement | null)?.style.getPropertyValue('--_mj-surface-explicit-padding')).toBe('var(--mj-space-0)');

        const kpiCard = host.querySelector('mj-card.cred-resource-kpi-card');
        expect(kpiCard).not.toBeNull();
        expect(kpiCard?.classList.contains('mj-card-bare')).toBe(true);
        expect(kpiCard?.classList.contains('mj-card-frameless')).toBe(true);
        expect((kpiCard as HTMLElement | null)?.style.getPropertyValue('--_mj-card-explicit-padding')).toBe('var(--mj-space-0)');

        const tiles = Array.from(host.querySelectorAll('mj-stat-tile'));
        expect(tiles.length).toBe(4);
        expect(host.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(4);
        expect(host.querySelectorAll('mj-row').length).toBeGreaterThanOrEqual(2);
        expect(host.querySelectorAll('mj-icon').length).toBeGreaterThanOrEqual(5);

        expect(component.Summary).toEqual({
            SubjectCount: 1,
            ApplicationCount: 2,
            DraftCount: 1,
            ActiveCount: 1,
        });

        const firstRow = host.querySelector('mj-row') as HTMLElement | null;
        expect(firstRow).not.toBeNull();
        firstRow?.click();
        expect(navStub.OpenNavItemByName).toHaveBeenCalledWith('Standards', undefined, undefined, {
            queryParams: { subjectId: SAMPLE_SUBJECTS[0].SubjectID },
        });

        component.OnOpenApplication({
            SubjectID: SAMPLE_SUBJECTS[0].SubjectID,
            ApplicationID: SAMPLE_SUBJECTS[0].Applications[0].ApplicationID,
        });
        expect(navStub.OpenNavItemByName).toHaveBeenCalledWith('Standards', undefined, undefined, {
            queryParams: {
                subjectId: SAMPLE_SUBJECTS[0].SubjectID,
                applicationId: SAMPLE_SUBJECTS[0].Applications[0].ApplicationID,
            },
        });
    });

    it('emits NotifyLoadComplete and renders NotAvailable card for non-applicant accounts', async () => {
        const { fixture, component } = configureApplicantHome(NON_APPLICANT_STANDING);
        const loadCompleteSpy = vi.fn();
        component.LoadCompleteEvent = loadCompleteSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();

        expect(loadCompleteSpy).toHaveBeenCalledTimes(1);
        expect(component.State).toBe('NotAvailable');
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-empty-state[role="status"]')).not.toBeNull();
        expect(host.querySelector('mj-stat-tile')).toBeNull();
    });

    it('emits NotifyLoadComplete and renders Error card when standing fails to load', async () => {
        const navStub = createNavStub();
        const failingStanding = new StubStandingService(APPLICANT_STANDING);
        vi.spyOn(failingStanding, 'Load').mockRejectedValue(new Error('standing load failed'));
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(failingStanding);

        TestBed.configureTestingModule({
            providers: [{ provide: NavigationService, useValue: navStub }],
        });
        TestBed.overrideComponent(CredentialingApplicantHomeResource, {
            remove: { imports: [MyApplicationsPage] },
            add: { imports: [MyAppsStubComponent] },
        });

        const fixture = TestBed.createComponent(CredentialingApplicantHomeResource);
        const component = fixture.componentInstance;
        const loadCompleteSpy = vi.fn();
        component.LoadCompleteEvent = loadCompleteSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();

        expect(loadCompleteSpy).toHaveBeenCalledTimes(1);
        expect(component.State).toBe('Error');
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-alert')).not.toBeNull();
    });

    it('uses --mj-* tokens only, FA6 solid icons, OnPush change detection, and strict TypeScript', () => {
        const src = readFileSync(RESOURCE_SOURCE_PATH, 'utf8');
        const strictTypePattern = new RegExp(
            ':\\s*a' + 'ny\\b|\\bas\\s+a' + 'ny\\b|<a' + 'ny>|:\\s*unk' + 'nown\\b|\\bas\\s+unk' + 'nown\\b|<unk' + 'nown>',
        );
        expect(src).toContain("from '@memberjunction/ui-primitives-core/angular'");
        expect(src).toContain('ChangeDetectionStrategy.OnPush');
        expect(src).not.toMatch(strictTypePattern);
        expect(src).not.toMatch(/\.(?:Get|Set)\s*\(\s*['"`]/);
        expect(src).not.toMatch(/\blocalStorage\b|\bwindow\.print\b/);
        expect(src).not.toMatch(/fa-(?:regular|light|thin|duotone|brands)\b/);
        expect(src.match(RAW_COLOR_PATTERN) ?? []).toEqual([]);
    });
});
