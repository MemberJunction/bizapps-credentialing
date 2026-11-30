// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { MJGlobal } from '@memberjunction/global';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Standing } from '../../application/area-nav';
import { StandingService } from '../../shared/standing.service';
import { CredentialingReviewHomeResource } from '../review-home.resource';

const here = dirname(fileURLToPath(import.meta.url));
const RESOURCE_SOURCE_PATH = resolve(here, '..', 'review-home.resource.ts');
const RAW_COLOR_PATTERN = new RegExp('#[0-9a-fA-F]{3,8}\\b|\\b(?:rg' + 'ba?|hs' + 'la?)\\(', 'g');

const REVIEWER_AND_COMMITTEE_STANDING: Standing = {
    RoleNames: ['Credentialing Reviewer', 'Credentialing Committee'],
    StaffOrganizations: [],
    OrganizationCount: null,
    SubjectCount: 0,
};

const STAFF_ONLY_STANDING: Standing = {
    RoleNames: ['Credentialing Staff'],
    StaffOrganizations: [{ ID: 'org-1', Name: 'Org One' }],
    OrganizationCount: null,
    SubjectCount: 0,
};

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

function configureReviewHome(standing: Standing) {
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

    const fixture = TestBed.createComponent(CredentialingReviewHomeResource);
    const component = fixture.componentInstance;
    component.Data = {
        Configuration: { tabId: 'tab-review-1', queryParams: {} },
    } as CredentialingReviewHomeResource['Data'];
    return { fixture, component };
}

async function flushMicrotasks(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
}

describe('CredentialingReviewHomeResource', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('is registered in MJGlobal ClassFactory under BaseResourceComponent', () => {
        const registration = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseResourceComponent,
            'CredentialingReviewHomeResource',
        );
        expect(registration).toBeDefined();
    });

    it('renders mj-stat-tile, mj-row, mj-badge, mj-surface, mj-card, and mj-icon with bare frameless wrappers and emits NotifyLoadComplete', async () => {
        const { fixture, component } = configureReviewHome(REVIEWER_AND_COMMITTEE_STANDING);
        const loadCompleteSpy = vi.fn();
        component.LoadCompleteEvent = loadCompleteSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(loadCompleteSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');
        expect(component.HasReviewerRole).toBe(true);
        expect(component.HasCommitteeRole).toBe(true);

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-header')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();

        const heroSurface = host.querySelector('mj-surface.cred-resource-hero');
        expect(heroSurface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(heroSurface?.classList.contains('mj-surface-frameless')).toBe(true);
        expect((heroSurface as HTMLElement | null)?.style.getPropertyValue('--_mj-surface-explicit-padding')).toBe('var(--mj-space-0)');

        const kpiCard = host.querySelector('mj-card.cred-resource-kpi-card');
        expect(kpiCard?.classList.contains('mj-card-bare')).toBe(true);
        expect(kpiCard?.classList.contains('mj-card-frameless')).toBe(true);

        expect(host.querySelectorAll('mj-stat-tile')).toHaveLength(3);
        expect(host.querySelectorAll('mj-row')).toHaveLength(2);
        expect(host.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(6);
        expect(host.querySelectorAll('mj-icon').length).toBeGreaterThanOrEqual(4);
        expect(host.querySelector('mj-empty-state[role="status"]')).not.toBeNull();
    });

    it('blocks non-reviewer accounts with NotAvailable and emits NotifyLoadComplete', async () => {
        const { fixture, component } = configureReviewHome(STAFF_ONLY_STANDING);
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
        const failingStanding = new StubStandingService(REVIEWER_AND_COMMITTEE_STANDING);
        vi.spyOn(failingStanding, 'Load').mockRejectedValue(new Error('standing load failed'));
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(failingStanding);

        TestBed.configureTestingModule({
            providers: [{ provide: NavigationService, useValue: navStub }],
        });

        const fixture = TestBed.createComponent(CredentialingReviewHomeResource);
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
