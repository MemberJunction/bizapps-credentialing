// @vitest-environment jsdom
import '@angular/compiler';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import {
    EntityInfo,
    type IMetadataProvider,
    type RunViewParams,
    type RunViewResult,
    UserInfo,
} from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { MJGlobal } from '@memberjunction/global';
import type { WidgetHostProps } from '@memberjunction/interactive-component-types';
import {
    BaseDashboardPart,
    DiscoverCompiledWidgets,
} from '@memberjunction/ng-dashboard-viewer';
import {
    CredentialingEntity,
    type DocumentLibrary,
    GetDocumentLibraryOperation,
    GetMySubjectsOperation,
} from '@mj-biz-apps/credentialing-core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    BuildMissingDocumentsFromLibraries,
    BuildMissingDocumentsSummary,
    CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
    CredentialingMissingDocumentsWidgetComponent,
    LoadCredentialingMissingDocumentsWidget,
    MISSING_DOCUMENTS_WIDGET_METADATA,
    type RawDocGapApplicationRow,
    type RawDocGapAttestationRow,
    type RawDocGapEvidenceRow,
    type RawDocGapRequirementRow,
    type RawDocGapSubjectRow,
} from './credentialing-missing-documents-widget.component';
import type { CredentialingProgramRefContext } from './credentialing-widget-base';

const SEEDED_REFS: CredentialingProgramRefContext = {
    ProgramsById: new Map([
        [
            'prog-1',
            {
                ID: 'prog-1',
                Name: 'Facility Accreditation',
                ProgramType: 'Accreditation',
                AccreditingOrganizationID: 'org-1',
            },
        ],
    ]),
    VersionsById: new Map([
        ['ver-1', { ID: 'ver-1', ProgramID: 'prog-1', Label: '2026.1', Status: 'Active' }],
    ]),
    ProgramCount: 1,
};

const SEEDED_APPS: readonly RawDocGapApplicationRow[] = [
    {
        ID: 'app-1',
        SubjectID: 'sub-1',
        ProgramVersionID: 'ver-1',
        Status: 'Info Requested',
        IsHistorical: false,
    },
    {
        ID: 'app-2',
        SubjectID: 'sub-2',
        ProgramVersionID: 'ver-1',
        Status: 'Draft',
        IsHistorical: false,
    },
];

const SEEDED_REQS: readonly RawDocGapRequirementRow[] = [
    {
        ID: 'req-1',
        ProgramVersionID: 'ver-1',
        Name: 'Food Safety Plan',
        IsRequired: true,
        SensitivityPolicy: 'Normal',
        Sequence: 1,
    },
    {
        ID: 'req-2',
        ProgramVersionID: 'ver-1',
        Name: 'Inspection Audit',
        IsRequired: true,
        SensitivityPolicy: 'Restricted Allowed',
        Sequence: 2,
    },
    {
        ID: 'req-3',
        ProgramVersionID: 'ver-1',
        Name: 'Optional Brochure',
        IsRequired: false,
        SensitivityPolicy: 'Normal',
        Sequence: 3,
    },
];

const SEEDED_EVIDENCE: readonly RawDocGapEvidenceRow[] = [
    {
        ID: 'doc-1',
        SubjectID: 'sub-1',
        DocumentRequirementID: 'req-1',
        Status: 'Confirm Current',
    },
    {
        ID: 'doc-2',
        SubjectID: 'sub-2',
        DocumentRequirementID: 'req-1',
        Status: 'Current',
    },
];

const SEEDED_ATTESTATIONS: readonly RawDocGapAttestationRow[] = [
    {
        ID: 'att-1',
        SubjectID: 'sub-1',
        DocumentRequirementID: 'req-2',
        IsSuperseded: false,
    },
    {
        ID: 'att-2',
        SubjectID: 'sub-2',
        DocumentRequirementID: 'req-2',
        IsSuperseded: true,
    },
];

const SEEDED_SUBJECTS: readonly RawDocGapSubjectRow[] = [
    { ID: 'sub-1', DisplayName: 'Alpine Creamery', SubjectType: 'Organization' },
    { ID: 'sub-2', DisplayName: 'Meadow Dairy', SubjectType: 'Organization' },
];

type DocGapRow = RawDocGapApplicationRow | RawDocGapRequirementRow | RawDocGapEvidenceRow | RawDocGapAttestationRow | RawDocGapSubjectRow;

/** The seeded rows of the entity a view names; none for any other entity. */
function seededRowsOf(entityName: string | undefined): readonly DocGapRow[] {
    if (entityName === CredentialingEntity.Application) return SEEDED_APPS;
    if (entityName === CredentialingEntity.DocumentRequirement) return SEEDED_REQS;
    if (entityName === CredentialingEntity.EvidenceDocument) return SEEDED_EVIDENCE;
    if (entityName === CredentialingEntity.DocumentAttestation) return SEEDED_ATTESTATIONS;
    if (entityName === CredentialingEntity.Subject) return SEEDED_SUBJECTS;
    return [];
}

/** A provider that knows no entities and answers `RunViews` with the seeded rows, recording each batch it was asked for. */
class StaffTestProvider extends EntitiesOnlyProvider {
    public readonly Calls: RunViewParams[][] = [];

    public override async RunViews<T = unknown>(params: RunViewParams[]): Promise<RunViewResult<T>[]> {
        this.Calls.push(params);
        return params.map((p) => {
            const data = seededRowsOf(p.EntityName);
            return {
                Success: true,
                Results: [...data] as T[],
                RowCount: data.length,
                TotalRowCount: data.length,
                ExecutionTime: 1,
                ErrorMessage: '',
                UserViewRunID: '',
            };
        });
    }
}

function createStaffMockProvider(): {
    Provider: IMetadataProvider;
    RunViewsCalls: RunViewParams[][];
} {
    const provider = new StaffTestProvider(
        [],
        new UserInfo(undefined, {
            ID: 'user-staff-1',
            Name: 'Staff User',
            Email: 'staff@example.org',
        }),
    );
    return { Provider: provider, RunViewsCalls: provider.Calls };
}

function makeHostProps(overrides: Partial<WidgetHostProps> = {}): WidgetHostProps {
    return {
        componentRole: 'widget',
        surface: 'dashboard',
        placementId: 'placement-missing-docs-1',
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

describe('CredentialingMissingDocumentsWidgetComponent', () => {
    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
    });

    it('registers via @RegisterClass(BaseDashboardPart, ...) and exposes complete WidgetDiscoveryMetadata', () => {
        LoadCredentialingMissingDocumentsWidget();

        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseDashboardPart,
            CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(CredentialingMissingDocumentsWidgetComponent);

        const discovery = CredentialingMissingDocumentsWidgetComponent.WidgetDiscoveryMetadata;
        expect(discovery.Kind).toBe('compiled-angular');
        expect(discovery.WidgetId).toBe(CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY);
        expect(discovery.Title).toBe('Missing Documents');
        expect(discovery.Icon).toBe('fa-solid fa-folder-open');
        expect(discovery.DefaultColSpan).toBe(4);
        expect(discovery.DefaultRowSpan).toBe(2);
        expect(CredentialingMissingDocumentsWidgetComponent.WIDGET_METADATA).toEqual(
            MISSING_DOCUMENTS_WIDGET_METADATA,
        );

        const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
        expect(
            discovered.some((w) => w.WidgetId === CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY),
        ).toBe(true);
    });

    it('applies SubmissionGate satisfaction rules for Current docs, Confirm Current, and Restricted Allowed attestations', () => {
        const summary = BuildMissingDocumentsSummary(
            SEEDED_APPS,
            SEEDED_REQS,
            SEEDED_EVIDENCE,
            SEEDED_ATTESTATIONS,
            SEEDED_SUBJECTS,
            SEEDED_REFS,
            8,
        );
        expect(summary.TotalGaps).toBe(2);
        expect(summary.MissingCount).toBe(1);
        expect(summary.ConfirmCount).toBe(1);
        expect(summary.AffectedApplications).toBe(2);
        expect(summary.Items[0]).toMatchObject({
            ApplicationID: 'app-2',
            RequirementID: 'req-2',
            Kind: 'Missing',
            Tone: 'error',
            RestrictedAllowed: true,
        });
        expect(summary.Items[1]).toMatchObject({
            ApplicationID: 'app-1',
            RequirementID: 'req-1',
            Kind: 'Confirm Current',
            Tone: 'warning',
        });
    });

    it('maps applicant DocumentLibrary ledgers accurately', () => {
        const library: DocumentLibrary = {
            General: [],
            Ledgers: [
                {
                    ApplicationID: 'app-9',
                    ApplicationStatus: 'Draft',
                    ProgramName: 'Master Cheesemaker',
                    VersionLabel: '2026.1',
                    Rows: [
                        {
                            RequirementID: 'req-a',
                            Name: 'Sanitation SOP',
                            Description: null,
                            IsRequired: true,
                            RestrictedAllowed: false,
                            Document: null,
                            Attestation: null,
                            Locked: false,
                            LockedReason: null,
                        },
                        {
                            RequirementID: 'req-b',
                            Name: 'Board Minutes',
                            Description: null,
                            IsRequired: true,
                            RestrictedAllowed: true,
                            Document: null,
                            Attestation: {
                                Statement: 'Attested',
                                AttestedAt: '2026-10-01T00:00:00.000Z',
                                AttestedByName: 'Officer',
                            },
                            Locked: false,
                            LockedReason: null,
                        },
                    ],
                },
            ],
        };
        const summary = BuildMissingDocumentsFromLibraries([
            { Subject: { SubjectID: 'sub-9', DisplayName: 'Hillside Farm' }, Library: library },
        ]);
        expect(summary.TotalGaps).toBe(1);
        expect(summary.MissingCount).toBe(1);
        expect(summary.Items[0].RequirementName).toBe('Sanitation SOP');
    });

    it('batches Staff RunViews with ResultType simple and SkipTotalRowCount true and renders gap rows', async () => {
        const mock = createStaffMockProvider();
        const fixture = TestBed.createComponent(CredentialingMissingDocumentsWidgetComponent);
        const component = fixture.componentInstance;
        component.Provider = mock.Provider;
        component.WidgetHostProps = makeHostProps();

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(mock.RunViewsCalls).toHaveLength(2);
        expect(mock.RunViewsCalls[1]).toHaveLength(4);
        for (const call of mock.RunViewsCalls.flat()) {
            expect(call.ResultType).toBe('simple');
            expect(call.SkipTotalRowCount).toBe(true);
        }

        const host = fixture.nativeElement as HTMLElement;
        expect(host.textContent).toContain('2 gaps');
        expect(host.textContent).toContain('1 missing');
        expect(host.textContent).toContain('1 confirm current');
        const rows = Array.from(host.querySelectorAll('mj-row.md-row'));
        expect(rows).toHaveLength(2);

        const navSpy = vi.fn();
        const recordSpy = vi.fn();
        component.Panel = {
            id: 'panel-md-1',
            partTypeId: 'part-type-component',
            title: 'Missing Documents',
            config: {
                type: 'Component',
                compiledWidgetClassName: CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
            },
        };
        component.NavigationRequested.subscribe(navSpy);
        component.recordOpenRequested.subscribe(recordSpy);
        (rows[0] as HTMLElement).click();
        expect(recordSpy).toHaveBeenCalledTimes(1);
        expect(recordSpy.mock.calls[0][0]).toEqual({
            entityName: CredentialingEntity.Application,
            primaryKey: { ID: 'app-2' },
            openMode: 'default',
        });
        expect(navSpy).toHaveBeenCalledTimes(2);
        expect(navSpy.mock.calls[1][0].request.navItemName).toBe('Pipeline');
        expect(navSpy.mock.calls[1][0].request.queryParams).toEqual({ applicationId: 'app-2' });
    });

    it('falls back to applicant operations when Document Requirements lacks CanRead permission', async () => {
        // Document Requirements with no permission row: the applicant holds no role that reads it.
        const applicantProvider = new EntitiesOnlyProvider(
            [new EntityInfo({ ID: 'entity-document-requirements', Name: CredentialingEntity.DocumentRequirement })],
            new UserInfo(undefined, {
                ID: 'user-applicant-1',
                Name: 'Applicant',
                Email: 'applicant@example.org',
            }),
        );

        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Subjects: [
                    {
                        SubjectID: 'sub-app-1',
                        DisplayName: 'Hillside Farm',
                        SubjectType: 'Organization',
                        Applications: [],
                    },
                ],
            },
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                General: [],
                Ledgers: [
                    {
                        ApplicationID: 'app-app-1',
                        ApplicationStatus: 'Draft',
                        ProgramName: 'Master Cheesemaker',
                        VersionLabel: '2026.1',
                        Rows: [
                            {
                                RequirementID: 'req-app-1',
                                Name: 'Tax Certificate',
                                Description: null,
                                IsRequired: true,
                                RestrictedAllowed: false,
                                Document: null,
                                Attestation: null,
                                Locked: false,
                                LockedReason: null,
                            },
                        ],
                    },
                ],
            },
        });
        const fixture = TestBed.createComponent(CredentialingMissingDocumentsWidgetComponent);
        const component = fixture.componentInstance;

        component.Provider = applicantProvider;
        component.WidgetHostProps = makeHostProps({ surface: 'home' });

        fixture.detectChanges();
        await flushAsync();
        fixture.detectChanges();

        expect(component.IsApplicantMode).toBe(true);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.textContent).toContain('Tax Certificate');

        const navSpy = vi.fn();
        component.Panel = {
            id: 'panel-md-app-1',
            partTypeId: 'part-type-component',
            title: 'Missing Documents',
            config: {
                type: 'Component',
                compiledWidgetClassName: CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
            },
        };
        component.NavigationRequested.subscribe(navSpy);
        const row = host.querySelector('mj-row.md-row') as HTMLElement;
        row.click();
        expect(navSpy).toHaveBeenCalledTimes(1);
        expect(navSpy.mock.calls[0][0].request.navItemName).toBe('Documents');
        expect(navSpy.mock.calls[0][0].request.queryParams).toEqual({
            subjectId: 'sub-app-1',
            applicationId: 'app-app-1',
        });
    });
});
