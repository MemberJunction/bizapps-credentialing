import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GetDocumentLibraryOperation, GetMyCredentialsOperation, GetMySubjectsOperation, type MySubject } from '@mj-biz-apps/credentialing-core';
import { SubjectContext } from '../../../shared/subject-context.service';
import { MyApplicationsPage } from '../my-applications.page';

const S1: MySubject = {
    SubjectID: '11111111-1111-1111-1111-111111111111',
    DisplayName: 'Sample Applicant One',
    SubjectType: 'Person',
    Applications: [
        {
            ApplicationID: 'A1111111-1111-1111-1111-111111111111',
            ProgramName: 'Sample Applicant Program',
            VersionLabel: '2026',
            OrganizationName: 'Sample Accrediting Body A',
            SubjectNoun: 'professional',
            Status: 'Draft',
            SubmittedAt: null,
            ConfirmedCount: 1,
            StandardCount: 3,
            IsRenewal: false,
            RenewalBanner: null,
        },
    ],
};

const S2: MySubject = {
    SubjectID: '22222222-2222-2222-2222-222222222222',
    DisplayName: 'Sample Applicant Two',
    SubjectType: 'Person',
    Applications: [],
};

function createPage(subjectContext = new SubjectContext()): { page: MyApplicationsPage; subjectContext: SubjectContext } {
    const cdr: ChangeDetectorRef = { markForCheck: vi.fn(), detach: vi.fn(), detectChanges: vi.fn(), checkNoChanges: vi.fn(), reattach: vi.fn() };
    const injector = Injector.create({
        providers: [
            { provide: ChangeDetectorRef, useValue: cdr },
            { provide: SubjectContext, useValue: subjectContext },
        ],
    });
    const page = runInInjectionContext(injector, () => new MyApplicationsPage());
    return { page, subjectContext };
}

describe('MyApplicationsPage', () => {
    afterEach(() => vi.restoreAllMocks());

    it('auto-selects a single subject, syncs subjectId, and never lands on the picker', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Subjects: [S1] },
        });
        const { page, subjectContext } = createPage();
        const emitted: Array<string | null> = [];
        page.SubjectSelected.subscribe((v) => emitted.push(v));

        await page.Load();
        expect(page.View.Kind).toBe('Applications');
        expect(subjectContext.SubjectID()).toBe(S1.SubjectID);
        expect(emitted).toEqual([S1.SubjectID]);
    });

    it('reloads the list without a loading state when RefreshKey changes', async () => {
        const updated: MySubject = { ...S1, Applications: [{ ...S1.Applications[0], ConfirmedCount: 3 }] };
        const spy = vi
            .spyOn(GetMySubjectsOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, ResultCode: 'SUCCESS', Output: { Subjects: [S1] } })
            .mockResolvedValueOnce({ Success: true, ResultCode: 'SUCCESS', Output: { Subjects: [updated] } });
        const { page } = createPage();
        page.RefreshKey = 0;
        await page.Load();

        page.RefreshKey = 1;
        expect(page.IsLoading).toBe(false);
        await Promise.resolve();
        await Promise.resolve();
        expect(spy).toHaveBeenCalledTimes(2);
        expect(page.Subjects[0].Applications[0].ConfirmedCount).toBe(3);
    });

    it('lands on the picker when multiple subjects exist without URL or context selection', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Subjects: [S1, S2] },
        });
        const { page, subjectContext } = createPage();

        await page.Load();
        expect(page.View.Kind).toBe('PickSubject');
        expect(subjectContext.SubjectID()).toBeNull();

        page.SelectSubject(S2);
        expect(page.View.Kind).toBe('Applications');
        expect(subjectContext.SubjectID()).toBe(S2.SubjectID);
    });

    it('shows NotAvailable when the URL carries an unowned subjectId', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Subjects: [S1] },
        });
        const { page } = createPage();
        page.QueryParams = { subjectId: '99999999-9999-9999-9999-999999999999' };

        await page.Load();
        expect(page.View.Kind).toBe('NotAvailable');
    });

    it('sanitizes raw SQL failures through ApplicantMessages', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'EXECUTION_ERROR',
            ErrorMessage: 'Error executing SQL Error: Invalid object name foo. Query: SELECT 1',
        });
        const { page } = createPage();

        await page.Load();
        expect(page.ErrorMessage).not.toContain('Error executing SQL');
        expect(page.ErrorMessage).toContain('could not be loaded');
    });

    it('builds each application its needs-you list and emits OpenSpace with the application ID', async () => {
        vi.spyOn(GetMySubjectsOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: { Subjects: [S1] } });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Ledgers: [
                    {
                        ProgramName: 'Sample Applicant Program',
                        VersionLabel: '2026',
                        ApplicationID: S1.Applications[0].ApplicationID,
                        ApplicationStatus: 'Draft',
                        Rows: [{ RequirementID: 'R1', Name: 'License', Description: null, IsRequired: true, RestrictedAllowed: false, Document: null, Attestation: null, Locked: false, LockedReason: null }],
                    },
                ],
                General: [],
            },
        });
        vi.spyOn(GetMyCredentialsOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: { Credentials: [], RegistryNote: '' } });
        const { page } = createPage();
        await page.Load();
        const app = S1.Applications[0];
        await page.LoadNeedsYou(S1);
        expect(page.NeedsYouOf(app).map((i) => i.Label)).toEqual(['Confirm 2 standards', 'Upload License']);

        const opened: string[] = [];
        page.OpenSpace.subscribe((i) => opened.push(i.ApplicationID));
        page.OpenAppSpace(S1, app);
        expect(opened).toEqual([app.ApplicationID]);
    });

    it('keeps the row-only needs-you list when the ledger and credentials cannot be read', async () => {
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockRejectedValue(new Error('denied'));
        vi.spyOn(GetMyCredentialsOperation.prototype, 'Execute').mockResolvedValue({ Success: false, ResultCode: 'ERROR', ErrorMessage: 'no' });
        const { page } = createPage();
        await page.LoadNeedsYou(S1);
        expect(page.NeedsYouOf(S1.Applications[0]).map((i) => i.Key)).toEqual(['confirm-standards']);
    });

    it('returns the staff interviews summary line or null when absent', () => {
        const { page } = createPage();
        expect(page.VisitInterviewsText(S1.Applications[0])).toBeNull();
        expect(
            page.VisitInterviewsText({
                ...S1.Applications[0],
                VisitInterviews: [
                    { PersonName: 'Rosa Diaz', Finished: true },
                    { PersonName: 'Ben Cole', Finished: false },
                ],
            }),
        ).toBe('Staff interviews: Rosa Diaz (finished), Ben Cole (not finished)');
    });
});
