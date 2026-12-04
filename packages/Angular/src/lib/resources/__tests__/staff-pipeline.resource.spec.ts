// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Component, Input } from '@angular/core';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import type { IMetadataProvider } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Standing } from '../../application/area-nav';
import { StandingService } from '../../shared/standing.service';
import type { PipelineApplicationRow } from '../../staff/pipeline/pipeline-data';
import { PipelinePage } from '../../staff/pipeline/pipeline.page';
import { CredentialingPipelineResource } from '../staff-pipeline.resource';

const here = dirname(fileURLToPath(import.meta.url));
const RESOURCE_SOURCE_PATH = resolve(here, '..', 'staff-pipeline.resource.ts');
const RAW_COLOR_PATTERN = new RegExp('#[0-9a-fA-F]{3,8}\\b|\\b(?:rg' + 'ba?|hs' + 'la?)\\(', 'g');

const STAFF_STANDING: Standing = {
    RoleNames: ['Credentialing Staff'],
    StaffOrganizations: [{ ID: 'org-1', Name: 'International Cheese Federation' }],
    OrganizationCount: null,
    SubjectCount: 0,
};

const STAFF_NO_ORG_STANDING: Standing = {
    RoleNames: ['Credentialing Staff'],
    StaffOrganizations: [],
    OrganizationCount: null,
    SubjectCount: 0,
};

const SAMPLE_APPLICATIONS: readonly PipelineApplicationRow[] = [
    {
        ID: 'app-1',
        SubjectID: 'sub-1',
        SubjectName: 'Applicant A',
        SubjectType: 'Person',
        ProgramVersionID: 'ver-1',
        ProgramID: 'prog-1',
        ProgramName: 'Master Affineur',
        VersionLabel: '2026',
        OrganizationID: 'org-1',
        Status: 'Draft',
        IsHistorical: false,
        SubmittedAt: null,
        SubmissionDispatchNote: null,
        CreatedAt: '2026-10-01T00:00:00.000Z',
        Contacts: [],
    },
    {
        ID: 'app-2',
        SubjectID: 'sub-2',
        SubjectName: 'Applicant B',
        SubjectType: 'Person',
        ProgramVersionID: 'ver-1',
        ProgramID: 'prog-1',
        ProgramName: 'Master Affineur',
        VersionLabel: '2026',
        OrganizationID: 'org-1',
        Status: 'In Review',
        IsHistorical: false,
        SubmittedAt: '2026-10-05T00:00:00.000Z',
        SubmissionDispatchNote: null,
        CreatedAt: '2026-10-02T00:00:00.000Z',
        Contacts: [],
    },
    {
        ID: 'app-3',
        SubjectID: 'sub-3',
        SubjectName: 'Applicant C',
        SubjectType: 'Person',
        ProgramVersionID: 'ver-1',
        ProgramID: 'prog-1',
        ProgramName: 'Master Affineur',
        VersionLabel: '2026',
        OrganizationID: 'org-1',
        Status: 'Committee',
        IsHistorical: false,
        SubmittedAt: '2026-10-06T00:00:00.000Z',
        SubmissionDispatchNote: null,
        CreatedAt: '2026-10-03T00:00:00.000Z',
        Contacts: [],
    },
    {
        ID: 'app-4',
        SubjectID: 'sub-4',
        SubjectName: 'Applicant D',
        SubjectType: 'Person',
        ProgramVersionID: 'ver-1',
        ProgramID: 'prog-1',
        ProgramName: 'Master Affineur',
        VersionLabel: '2026',
        OrganizationID: 'org-1',
        Status: 'Decided',
        IsHistorical: false,
        SubmittedAt: '2026-10-07T00:00:00.000Z',
        SubmissionDispatchNote: null,
        CreatedAt: '2026-10-04T00:00:00.000Z',
        Contacts: [],
    },
];

@Component({
    standalone: true,
    selector: 'bizapps-cred-pipeline',
    template: '<div class="pipeline-stub"></div>',
})
class PipelineStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public SelectedApplicationID: string | null = null;
    @Input() public RefreshKey: number | null = null;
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

function configurePipeline(standing: Standing) {
    const navStub = {
        QueryParamChanged$: createSubscribable<Record<string, string>>(),
        ResourceReattached$: createSubscribable<object>(),
        ObserveTabQueryParams: () => createSubscribable({}, true),
        IsTabShowingResource: () => true,
        GetTabQueryParams: () => ({}),
        UpdateTabQueryParams: vi.fn(),
        OpenNavItemByName: vi.fn(),
    };
    vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(standing));

    TestBed.configureTestingModule({
        providers: [{ provide: NavigationService, useValue: navStub }],
    });

    TestBed.overrideComponent(CredentialingPipelineResource, {
        remove: { imports: [PipelinePage] },
        add: { imports: [PipelineStubComponent] },
    });

    const fixture = TestBed.createComponent(CredentialingPipelineResource);
    const component = fixture.componentInstance;
    component.Data = {
        Configuration: { tabId: 'tab-pipeline-1', queryParams: {} },
    } as CredentialingPipelineResource['Data'];
    return { fixture, component, navStub };
}

async function flushMicrotasks(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
}

describe('CredentialingPipelineResource', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('is registered in MJGlobal ClassFactory under BaseResourceComponent', () => {
        const registration = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseResourceComponent,
            'CredentialingPipelineResource',
        );
        expect(registration).toBeDefined();
    });

    it('renders mj-card and mj-stat-tile with bare frameless page wrappers and accurate stage counts', async () => {
        const { fixture, component, navStub } = configurePipeline(STAFF_STANDING);
        const loadCompleteSpy = vi.fn();
        component.LoadCompleteEvent = loadCompleteSpy;
        component.StageApplicationsOverride = SAMPLE_APPLICATIONS;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(loadCompleteSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');
        expect(component.StageSummary).toEqual({
            Total: 4,
            Draft: 1,
            InReview: 1,
            Committee: 1,
            Decided: 1,
        });

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-header')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();

        const heroSurface = host.querySelector('mj-surface.cred-resource-hero');
        expect(heroSurface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(heroSurface?.classList.contains('mj-surface-frameless')).toBe(true);
        expect((heroSurface as HTMLElement | null)?.style.getPropertyValue('--_mj-surface-explicit-padding')).toBe('var(--mj-space-0)');

        const kpiCard = host.querySelector('mj-card.cred-pipeline-kpis');
        expect(kpiCard?.classList.contains('mj-card-bare')).toBe(true);
        expect(kpiCard?.classList.contains('mj-card-frameless')).toBe(true);
        expect((kpiCard as HTMLElement | null)?.style.getPropertyValue('--_mj-card-explicit-padding')).toBe('var(--mj-space-0)');

        const tiles = Array.from(host.querySelectorAll('mj-stat-tile'));
        expect(tiles).toHaveLength(4);
        expect(host.querySelectorAll('mj-row')).toHaveLength(1);
        expect(host.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(4);
        expect(host.querySelectorAll('mj-icon').length).toBeGreaterThanOrEqual(5);

        const summaryRow = host.querySelector('mj-row') as HTMLElement | null;
        summaryRow?.click();
        expect(navStub.OpenNavItemByName).toHaveBeenCalledWith('Program Studio');
    });

    it('renders empty organization notice with mj-card, mj-row, mj-icon, and mj-badge when staff has zero organizations', async () => {
        const { fixture, component } = configurePipeline(STAFF_NO_ORG_STANDING);
        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        expect(component.Organizations).toHaveLength(0);
        expect(host.querySelector('mj-card')).not.toBeNull();
        expect(host.querySelector('mj-row')).not.toBeNull();
        expect(host.querySelector('mj-icon')).not.toBeNull();
        expect(host.querySelector('mj-badge')).not.toBeNull();
        expect(host.querySelector('mj-empty-state')).not.toBeNull();
    });

    it('renders Error card and emits NotifyLoadComplete when standing fails to load', async () => {
        const navStub = {
            QueryParamChanged$: createSubscribable<Record<string, string>>(),
            ResourceReattached$: createSubscribable<object>(),
            ObserveTabQueryParams: () => createSubscribable({}, true),
            IsTabShowingResource: () => true,
            GetTabQueryParams: () => ({}),
            UpdateTabQueryParams: vi.fn(),
            OpenNavItemByName: vi.fn(),
        };
        const failingStanding = new StubStandingService(STAFF_STANDING);
        vi.spyOn(failingStanding, 'Load').mockRejectedValue(new Error('standing load failed'));
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(failingStanding);

        TestBed.configureTestingModule({
            providers: [{ provide: NavigationService, useValue: navStub }],
        });
        TestBed.overrideComponent(CredentialingPipelineResource, {
            remove: { imports: [PipelinePage] },
            add: { imports: [PipelineStubComponent] },
        });

        const fixture = TestBed.createComponent(CredentialingPipelineResource);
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
