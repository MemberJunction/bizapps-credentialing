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
import { WorkspaceStateManager } from '@memberjunction/ng-base-application';
import { BaseResourceComponent, NavigationService } from '@memberjunction/ng-shared';
import { GetMySubjectsOperation, type MySubject } from '@mj-biz-apps/credentialing-core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DocumentLibraryPage } from '../../applicant/documents/document-library.page';
import { ReportResponseComponent } from '../../applicant/report-response/report-response.component';
import type { RunnerFilter } from '../../applicant/standards-runner/runner-model';
import { StandardsRunnerPage, type RunnerNavigationState } from '../../applicant/standards-runner/standards-runner.page';
import { ReviewSubmitPage } from '../../applicant/submit/review-submit.page';
import type { SubmitGapLink } from '../../applicant/submit/submit-model';
import type { Standing } from '../../application/area-nav';
import { StandingService } from '../../shared/standing.service';
import { SubjectContext } from '../../shared/subject-context.service';
import { OrganizationSetupComponent } from '../../staff/organization-setup/organization-setup.component';
import { ProgramStudioPage, type StudioSelection } from '../../staff/program-studio/program-studio.page';
import type { WizardOrganization } from '../../staff/program-studio/program-wizard.component';
import { CredentialingApplicantDocumentsResource } from '../applicant-documents.resource';
import { CredentialingApplicantStandardsResource } from '../applicant-standards.resource';
import { CredentialingOrganizationSetupResource } from '../staff-organization-setup.resource';
import { CredentialingProgramStudioResource } from '../staff-program-studio.resource';

const here = dirname(fileURLToPath(import.meta.url));
const RESOURCES_DIR = resolve(here, '..');
const RAW_COLOR_PATTERN = new RegExp('#[0-9a-fA-F]{3,8}\\b|\\b(?:rg' + 'ba?|hs' + 'la?)\\(', 'g');

const ALL_RESOURCE_ENTRIES: ReadonlyArray<{ DriverClass: string; FileName: string }> = [
    { DriverClass: 'CredentialingProgramStudioResource', FileName: 'staff-program-studio.resource.ts' },
    { DriverClass: 'CredentialingPipelineResource', FileName: 'staff-pipeline.resource.ts' },
    { DriverClass: 'CredentialingOrganizationSetupResource', FileName: 'staff-organization-setup.resource.ts' },
    { DriverClass: 'CredentialingReviewHomeResource', FileName: 'review-assignments.resource.ts' },
    { DriverClass: 'CredentialingApplicantHomeResource', FileName: 'applicant-home.resource.ts' },
    { DriverClass: 'CredentialingApplicantStandardsResource', FileName: 'applicant-standards.resource.ts' },
    { DriverClass: 'CredentialingApplicantDocumentsResource', FileName: 'applicant-documents.resource.ts' },
];

const STAFF_STANDING: Standing = {
    RoleNames: ['Credentialing Staff'],
    StaffOrganizations: [{ ID: 'org-1', Name: 'International Cheese Federation' }],
    OrganizationCount: null,
    SubjectCount: 0,
};

const ADMIN_STANDING: Standing = {
    RoleNames: ['Credentialing Admin'],
    StaffOrganizations: [],
    OrganizationCount: 1,
    SubjectCount: 0,
};

const APPLICANT_STANDING: Standing = {
    RoleNames: ['Credentialing Applicant'],
    StaffOrganizations: [],
    OrganizationCount: null,
    SubjectCount: 1,
};

const SAMPLE_SUBJECT: MySubject = {
    SubjectID: '11111111-1111-1111-1111-111111111111',
    DisplayName: 'Fromagerie Artisanale',
    SubjectType: 'Organization',
    Applications: [],
};

@Component({
    standalone: true,
    selector: 'bizapps-cred-program-studio',
    template: '<div class="program-studio-stub"></div>',
})
class ProgramStudioStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public Organizations: readonly WizardOrganization[] = [];
    @Input() public ProgramID: string | null = null;
    @Input() public VersionID: string | null = null;
    @Output() public readonly SelectionChanged = new EventEmitter<StudioSelection>();
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-organization-setup',
    template: '<div class="org-setup-stub"></div>',
})
class OrganizationSetupStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public Heading = '';
    @Output() public readonly OrganizationCreated = new EventEmitter<string>();
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-standards-runner',
    template: '<div class="standards-runner-stub"></div>',
})
class StandardsRunnerStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public Subject: MySubject | null = null;
    @Input() public ApplicationID: string | null = null;
    @Input() public SectionID: string | null = null;
    @Input() public StandardID: string | null = null;
    @Input() public Filter: RunnerFilter = 'needs-review';
    @Input() public RefreshKey = 0;
    @Output() public readonly SelectionChanged = new EventEmitter<RunnerNavigationState>();
    @Output() public readonly Withdrawn = new EventEmitter<void>();
    @Output() public readonly ReviewAndSubmit = new EventEmitter<string>();
    @Output() public readonly OpenTeamReport = new EventEmitter<string>();
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-report-response',
    template: '<div class="report-response-stub"></div>',
})
class ReportResponseStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public ApplicationID: string | null = null;
    @Input() public SubjectID: string | null = null;
    @Output() public readonly Responded = new EventEmitter<void>();
    @Output() public readonly BackToApplication = new EventEmitter<void>();
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-review-submit',
    template: '<div class="review-submit-stub"></div>',
})
class ReviewSubmitStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public Subject: MySubject | null = null;
    @Input() public ApplicationID: string | null = null;
    @Input() public RefreshKey = 0;
    @Output() public readonly BackToStandards = new EventEmitter<void>();
    @Output() public readonly NavigateToGap = new EventEmitter<SubmitGapLink>();
    @Output() public readonly Submitted = new EventEmitter<string>();
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-document-library',
    template: '<div class="document-library-stub"></div>',
})
class DocumentLibraryStubComponent {
    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public Subject: MySubject | null = null;
    @Input() public RequestedDocumentID: string | null = null;
    @Input() public RequestedRequirementID: string | null = null;
    @Input() public RefreshKey = 0;
    @Output() public readonly DocumentViewed = new EventEmitter<string | null>();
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

async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await Promise.resolve();
    }
}

beforeAll(() => {
    try {
        getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
        // Test environment already initialized in this worker
    }
});

describe('Explorer Resource OpenApp navParity', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('registers every Credentialing resource in ClassFactory and passes static navParity and token checks', () => {
        const strictTypePattern = new RegExp(
            ':\\s*a' + 'ny\\b|\\bas\\s+a' + 'ny\\b|<a' + 'ny>|:\\s*unk' + 'nown\\b|\\bas\\s+unk' + 'nown\\b|<unk' + 'nown>',
        );

        for (const entry of ALL_RESOURCE_ENTRIES) {
            const registration = MJGlobal.Instance.ClassFactory.GetRegistration(
                BaseResourceComponent,
                entry.DriverClass,
            );
            expect(registration, `${entry.DriverClass} ClassFactory registration`).toBeDefined();

            const src = readFileSync(resolve(RESOURCES_DIR, entry.FileName), 'utf8');
            expect(src, `${entry.FileName} extends BaseResourceComponent`).toMatch(/\bextends\s+BaseResourceComponent\b/);
            expect(src, `${entry.FileName} calls NotifyLoadComplete`).toContain('NotifyLoadComplete(');
            expect(src, `${entry.FileName} uses <mj-page-layout>`).toContain('<mj-page-layout');
            expect(src, `${entry.FileName} uses OnPush`).toContain('ChangeDetectionStrategy.OnPush');
            expect(src, `${entry.FileName} strict TS`).not.toMatch(strictTypePattern);
            expect(src, `${entry.FileName} no Get/Set`).not.toMatch(/\.(?:Get|Set)\s*\(\s*['"`]/);
            expect(src.match(RAW_COLOR_PATTERN) ?? [], `${entry.FileName} zero raw colors`).toEqual([]);
        }
    });

    it('renders CredentialingProgramStudioResource inside mj-page-layout and emits NotifyLoadComplete', async () => {
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(STAFF_STANDING));
        TestBed.configureTestingModule({
            providers: [{ provide: NavigationService, useValue: createNavStub() }],
        });
        TestBed.overrideComponent(CredentialingProgramStudioResource, {
            remove: { imports: [ProgramStudioPage] },
            add: { imports: [ProgramStudioStubComponent] },
        });

        const fixture = TestBed.createComponent(CredentialingProgramStudioResource);
        const component = fixture.componentInstance;
        const loadSpy = vi.fn();
        component.LoadCompleteEvent = loadSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();

        expect(loadSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();
        expect(host.querySelector('.program-studio-stub')).not.toBeNull();
    });

    it('renders CredentialingOrganizationSetupResource inside mj-page-layout and emits NotifyLoadComplete', async () => {
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(ADMIN_STANDING));
        const workspaceStub = {
            GetTab: () => undefined,
            UpdateTabTitle: vi.fn(),
            UpdateTabConfiguration: vi.fn(),
        };
        TestBed.configureTestingModule({
            providers: [
                { provide: NavigationService, useValue: createNavStub() },
                { provide: WorkspaceStateManager, useValue: workspaceStub },
            ],
        });
        TestBed.overrideComponent(CredentialingOrganizationSetupResource, {
            remove: { imports: [OrganizationSetupComponent] },
            add: { imports: [OrganizationSetupStubComponent] },
        });

        const fixture = TestBed.createComponent(CredentialingOrganizationSetupResource);
        const component = fixture.componentInstance;
        const loadSpy = vi.fn();
        component.LoadCompleteEvent = loadSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();

        expect(loadSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');
        expect(component.Heading).toBe('New organization');
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();
        expect(host.querySelector('.org-setup-stub')).not.toBeNull();
    });

    it('renders CredentialingApplicantStandardsResource inside mj-page-layout and resolves active subject', async () => {
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(APPLICANT_STANDING));
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Subjects: [SAMPLE_SUBJECT] },
            ErrorMessage: '',
        });
        TestBed.configureTestingModule({
            providers: [
                { provide: NavigationService, useValue: createNavStub() },
                { provide: SubjectContext, useValue: new SubjectContext() },
            ],
        });
        TestBed.overrideComponent(CredentialingApplicantStandardsResource, {
            remove: { imports: [StandardsRunnerPage, ReviewSubmitPage, ReportResponseComponent] },
            add: { imports: [StandardsRunnerStubComponent, ReviewSubmitStubComponent, ReportResponseStubComponent] },
        });

        const fixture = TestBed.createComponent(CredentialingApplicantStandardsResource);
        const component = fixture.componentInstance;
        component.Data = {
            Configuration: { tabId: 'tab-standards-1', queryParams: {} },
        } as CredentialingApplicantStandardsResource['Data'];
        const loadSpy = vi.fn();
        component.LoadCompleteEvent = loadSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(loadSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');
        expect(component.ActiveSubject?.SubjectID).toBe(SAMPLE_SUBJECT.SubjectID);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();
        expect(host.querySelector('.standards-runner-stub')).not.toBeNull();
    });

    it('switches to the subject that owns the application a later link names', async () => {
        const applicationID = 'BBBBBBBB-2222-2222-2222-222222222222';
        const owner: MySubject = {
            SubjectID: '22222222-2222-2222-2222-222222222222',
            DisplayName: 'Sample Applicant Two',
            SubjectType: 'Person',
            Applications: [{
                ApplicationID: applicationID,
                ProgramName: 'Clinic',
                VersionLabel: '2027',
                OrganizationName: 'Sample Council',
                SubjectNoun: 'candidate',
                Status: 'Draft',
                SubmittedAt: null,
                ConfirmedCount: 0,
                StandardCount: 1,
                IsRenewal: false,
                RenewalBanner: null,
            }],
        };
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(APPLICANT_STANDING));
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Subjects: [SAMPLE_SUBJECT, owner] },
            ErrorMessage: '',
        });
        TestBed.configureTestingModule({
            providers: [
                { provide: NavigationService, useValue: createNavStub() },
                { provide: SubjectContext, useValue: new SubjectContext() },
            ],
        });
        TestBed.overrideComponent(CredentialingApplicantStandardsResource, {
            remove: { imports: [StandardsRunnerPage, ReviewSubmitPage, ReportResponseComponent] },
            add: { imports: [StandardsRunnerStubComponent, ReviewSubmitStubComponent, ReportResponseStubComponent] },
        });
        const fixture = TestBed.createComponent(CredentialingApplicantStandardsResource);
        const component = fixture.componentInstance;
        component.Data = {
            Configuration: { tabId: 'tab-standards-2', queryParams: { subjectId: SAMPLE_SUBJECT.SubjectID } },
        } as CredentialingApplicantStandardsResource['Data'];
        fixture.detectChanges();
        await flushMicrotasks();
        await fixture.whenStable();
        expect(component.ActiveSubject?.SubjectID).toBe(SAMPLE_SUBJECT.SubjectID);

        component['OnQueryParamsChanged']({ applicationId: applicationID }, 'deeplink');
        await flushMicrotasks();

        expect(component.ActiveSubject?.SubjectID).toBe(owner.SubjectID);
        expect(component.ApplicationID).toBe(applicationID);
    });

    it('renders CredentialingApplicantDocumentsResource inside mj-page-layout and resolves active subject', async () => {
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(new StubStandingService(APPLICANT_STANDING));
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Subjects: [SAMPLE_SUBJECT] },
            ErrorMessage: '',
        });
        TestBed.configureTestingModule({
            providers: [
                { provide: NavigationService, useValue: createNavStub() },
                { provide: SubjectContext, useValue: new SubjectContext() },
            ],
        });
        TestBed.overrideComponent(CredentialingApplicantDocumentsResource, {
            remove: { imports: [DocumentLibraryPage] },
            add: { imports: [DocumentLibraryStubComponent] },
        });

        const fixture = TestBed.createComponent(CredentialingApplicantDocumentsResource);
        const component = fixture.componentInstance;
        component.Data = {
            Configuration: { tabId: 'tab-documents-1', queryParams: {} },
        } as CredentialingApplicantDocumentsResource['Data'];
        const loadSpy = vi.fn();
        component.LoadCompleteEvent = loadSpy;

        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(loadSpy).toHaveBeenCalledTimes(1);
        expect(component.LoadComplete).toBe(true);
        expect(component.State).toBe('Open');
        expect(component.ActiveSubject?.SubjectID).toBe(SAMPLE_SUBJECT.SubjectID);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('mj-page-layout')).not.toBeNull();
        expect(host.querySelector('mj-page-body')).not.toBeNull();
        expect(host.querySelector('.document-library-stub')).not.toBeNull();
    });
});
