import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    GetDocumentLibraryOperation,
    GetTeamReportOperation,
    SubmitReportResponseOperation,
    type DocumentLibrary,
    type TeamReportForApplicant,
} from '@mj-biz-apps/credentialing-core';
import { ReportResponseComponent } from '../report-response.component';
import { ReportResponseModel } from '../report-response.model';

function makeApplicantReport(overrides: Partial<TeamReportForApplicant> = {}): TeamReportForApplicant {
    return {
        Body: 'The review team observed one finding on Standard 1.1.',
        ReleasedAt: '2026-11-20T12:00:00.000Z',
        Findings: [
            {
                StandardCode: '1.1',
                Body: 'Missing safety inspection log.',
                Severity: 'High',
            },
        ],
        AuthorLabel: 'Review team',
        ResponseDueOn: '2026-12-04T12:00:00.000Z',
        Response: null,
        ...overrides,
    };
}

function makeLibrary(): DocumentLibrary {
    return {
        Ledgers: [
            {
                ApplicationID: 'APP-1',
                ProgramName: 'Facility Accreditation',
                VersionLabel: '2027',
                ApplicationStatus: 'Response to Report',
                Rows: [
                    {
                        RequirementID: 'REQ-1',
                        Name: 'Safety Policy',
                        Description: null,
                        IsRequired: true,
                        RestrictedAllowed: false,
                        Locked: true,
                        LockedReason: 'Frozen',
                        Attestation: null,
                        Document: {
                            EvidenceDocumentID: 'DOC-1',
                            FileName: 'safety-policy.pdf',
                            ContentType: 'application/pdf',
                            UploadedAt: '2026-11-18T10:00:00.000Z',
                            UploadedByName: 'Applicant A',
                            Status: 'Current',
                            ContentHash: 'abc',
                            TextStatus: 'Extracted',
                            TextNote: null,
                            ReadingStatus: 'Complete',
                            ReadingNote: null,
                            CitationCount: 1,
                            Versions: [],
                        },
                    },
                ],
            },
        ],
        General: [
            {
                EvidenceDocumentID: 'DOC-2',
                FileName: 'inspection-log-2026.pdf',
                ContentType: 'application/pdf',
                UploadedAt: '2026-11-20T14:00:00.000Z',
                UploadedByName: 'Applicant A',
                Status: 'Current',
                ContentHash: 'def',
                TextStatus: 'Extracted',
                TextNote: null,
                ReadingStatus: 'Complete',
                ReadingNote: null,
                CitationCount: 0,
                Versions: [],
            },
            {
                EvidenceDocumentID: 'DOC-SUP',
                FileName: 'old-log.pdf',
                ContentType: 'application/pdf',
                UploadedAt: '2026-11-01T14:00:00.000Z',
                UploadedByName: 'Applicant A',
                Status: 'Superseded',
                ContentHash: 'ghi',
                TextStatus: 'Extracted',
                TextNote: null,
                ReadingStatus: 'Complete',
                ReadingNote: null,
                CitationCount: 0,
                Versions: [],
            },
        ],
    };
}

function createComponent(): ReportResponseComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new ReportResponseComponent());
}

describe('ReportResponseModel', () => {
    it('extracts active non-superseded documents from ledgers and general uploads', () => {
        const docs = ReportResponseModel.PickableDocuments(makeLibrary());
        expect(docs.map((d) => ({ ID: d.EvidenceDocumentID, Source: d.SourceLabel }))).toEqual([
            { ID: 'DOC-1', Source: 'Safety Policy' },
            { ID: 'DOC-2', Source: 'General upload' },
        ]);
    });

    it('toggles document IDs and validates response body', () => {
        expect(ReportResponseModel.ToggleDocument(['DOC-1'], 'DOC-2')).toEqual(['DOC-1', 'DOC-2']);
        expect(ReportResponseModel.ToggleDocument(['DOC-1', 'DOC-2'], 'doc-1')).toEqual(['DOC-2']);
        expect(ReportResponseModel.ValidateBody('   ')).toBe('Write a response before submitting.');
        expect(ReportResponseModel.ValidateBody('Corrective action attached.')).toBeNull();
    });
});

describe('ReportResponseComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads the released report and library documents', async () => {
        vi.spyOn(GetTeamReportOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Audience: 'Applicant',
                ApplicationStatus: 'Response to Report',
                CanRespond: true,
                Report: makeApplicantReport(),
            },
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: makeLibrary(),
        });

        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.SubjectID = 'SUB-1';
        await comp.Load();

        expect(comp.Report?.AuthorLabel).toBe('Review team');
        expect(comp.CanRespond).toBe(true);
        expect(comp.Documents.map((d) => d.EvidenceDocumentID)).toEqual(['DOC-1', 'DOC-2']);
    });

    it('submits response with cited documents and reloads', async () => {
        const submitSpy = vi.spyOn(SubmitReportResponseOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                SubmittedAt: '2026-11-21T10:00:00.000Z',
                DocumentNames: ['inspection-log-2026.pdf'],
            },
        });
        vi.spyOn(GetTeamReportOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Audience: 'Applicant',
                ApplicationStatus: 'Response to Report',
                CanRespond: false,
                Report: makeApplicantReport({
                    Response: {
                        Body: 'We uploaded the updated inspection log.',
                        SubmittedAt: '2026-11-21T10:00:00.000Z',
                        DocumentNames: ['inspection-log-2026.pdf'],
                    },
                }),
            },
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: makeLibrary(),
        });

        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.SubjectID = 'SUB-1';
        comp.CanRespond = true;
        comp.Report = makeApplicantReport();
        comp.ResponseBody = 'We uploaded the updated inspection log.';
        comp.ToggleDocument('DOC-2');

        const responded = vi.fn();
        comp.Responded.subscribe(responded);

        await comp.Submit();

        expect(submitSpy).toHaveBeenCalledWith(
            {
                ApplicationID: 'APP-1',
                Body: 'We uploaded the updated inspection log.',
                DocumentIDs: ['DOC-2'],
            },
            expect.anything(),
        );
        expect(responded).toHaveBeenCalledTimes(1);
    });
});
