import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GetDecisionsOperation, type DecisionListRow } from '@mj-biz-apps/credentialing-core';
import { DECISIONS_PAGE_SIZE, DecisionsPage } from '../decisions.page';

function createPage(): DecisionsPage {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new DecisionsPage());
}

const ORG_A = { ID: 'A1111111-1111-1111-1111-111111111111', Name: 'Org A' };

function sampleRow(overrides: Partial<DecisionListRow> = {}): DecisionListRow {
    return {
        DecisionID: 'DEC-1',
        ApplicationID: 'APP-1',
        SubjectName: 'Harbor Health',
        ProgramName: 'Recognition 2026',
        VersionLabel: '2026',
        IsRenewal: false,
        ApplicationStatus: 'Committee',
        Status: 'Draft',
        Outcome: 'Approved',
        OutcomeWord: 'Recognized',
        EffectiveDate: '2026-12-15',
        ReturnedAt: null,
        SignedAt: null,
        UpdatedAt: '2026-11-18T12:00:00.000Z',
        ...overrides,
    };
}

describe('DecisionsPage', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads paged decisions, filters by status, pages at 50, and emits OpenDecision', async () => {
        const execSpy = vi.spyOn(GetDecisionsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Rows: [sampleRow()],
                Total: 55,
                Counts: { Draft: 30, WithExecutive: 15, Signed: 10 },
            },
        });

        const page = createPage();
        const opened: DecisionListRow[] = [];
        page.OpenDecision.subscribe((row) => opened.push(row));

        page.Organizations = [ORG_A];
        await vi.waitFor(() => expect(page.IsLoading).toBe(false));

        expect(DECISIONS_PAGE_SIZE).toBe(50);
        expect(execSpy).toHaveBeenCalledWith(
            { AccreditingOrganizationID: ORG_A.ID, Status: null, Page: 1 },
            expect.anything(),
        );
        expect(page.TotalCountAll).toBe(55);
        expect(page.Page.TotalPages).toBe(2);

        page.NextPage();
        await vi.waitFor(() => expect(execSpy).toHaveBeenCalledTimes(2));
        expect(execSpy).toHaveBeenLastCalledWith(
            { AccreditingOrganizationID: ORG_A.ID, Status: null, Page: 2 },
            expect.anything(),
        );

        page.SetStatusFilter('With Executive');
        await vi.waitFor(() => expect(execSpy).toHaveBeenCalledTimes(3));
        expect(execSpy).toHaveBeenLastCalledWith(
            { AccreditingOrganizationID: ORG_A.ID, Status: 'With Executive', Page: 1 },
            expect.anything(),
        );

        page.OpenRowDecision(page.Decisions.Rows[0]);
        expect(opened).toHaveLength(1);
        expect(opened[0].ApplicationID).toBe('APP-1');
    });
});
