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
import type { StaffOrganization, Standing } from '../../application/area-nav';
import { StandingService } from '../../shared/standing.service';
import { PIPELINE_APPLICATION_CONFIG_KEY } from '../../staff/pipeline/pipeline-data';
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

@Component({
    standalone: true,
    selector: 'bizapps-cred-pipeline',
    template: '<div class="pipeline-stub"></div>',
})
class PipelineStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public Organizations: readonly StaffOrganization[] = [];
    @Input() public SelectedApplicationID: string | null = null;
    @Input() public FocusDecision = false;
    @Input() public FocusAssign = false;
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

    it('renders bare frameless page wrappers and hands the organizations and requested focus to the Pipeline page', async () => {
        const { fixture, component } = configurePipeline(STAFF_STANDING);
        component.Data = {
            Configuration: {
                tabId: 'tab-pipeline-1',
                queryParams: {},
                [PIPELINE_APPLICATION_CONFIG_KEY]: 'app-7',
                credentialingDecisionFocus: true,
            },
        } as CredentialingPipelineResource['Data'];
        const loadCompleteSpy = vi.fn();
        component.LoadCompleteEvent = loadCompleteSpy;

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
        expect(heroSurface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(heroSurface?.classList.contains('mj-surface-frameless')).toBe(true);
        expect((heroSurface as HTMLElement | null)?.style.getPropertyValue('--_mj-surface-explicit-padding')).toBe('var(--mj-space-0)');

        // The Pipeline page shows the organization-wide KPIs itself; the resource counts nothing from one page of rows.
        expect(host.querySelectorAll('mj-stat-tile')).toHaveLength(0);

        const pipeline = fixture.debugElement.query((el) => el.componentInstance instanceof PipelineStubComponent)
            ?.componentInstance as PipelineStubComponent | undefined;
        expect(pipeline?.Organizations).toEqual(STAFF_STANDING.StaffOrganizations);
        expect(pipeline?.SelectedApplicationID).toBe('app-7');
        expect(pipeline?.FocusDecision).toBe(true);
        expect(pipeline?.FocusAssign).toBe(false);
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
