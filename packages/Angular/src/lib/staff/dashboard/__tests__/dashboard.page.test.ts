import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { GetDashboardOperation, type GetDashboardOutput } from '@mj-biz-apps/credentialing-core';
import { DashboardPage } from '../dashboard.page';

function createPage(): DashboardPage {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new DashboardPage());
}

function sampleDashboard(): GetDashboardOutput {
    return {
        PipelineByStage: [
            { Status: 'In Review', Count: 5 },
            { Status: 'Decided', Count: 2 },
        ],
        DecisionsPerMonth: [{ Month: '2026-11', Approved: 2, Deferred: 0, Denied: 0 }],
        AgreementTrend: [{ Month: '2026-11', AgreeRate: 0.85 }],
        AiCostPerApplication: [
            { Month: '2026-10', Cost: null, UnpricedRuns: 1 },
            { Month: '2026-11', Cost: 0.04, UnpricedRuns: 1 },
        ],
        CredentialsByStatus: [{ ProgramName: 'Sample Program', Status: 'Active', Count: 3 }],
        Renewals: { DueNext90Days: 1, CompletedThisYear: 2 },
        IncludesHistorical: false,
    };
}

describe('DashboardPage', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads dashboard metrics, filters by program, surfaces unpriced callouts, and toggles every table alternative', async () => {
        const provider = new EntitiesOnlyProvider([]);
        const orgID = '11111111-1111-1111-1111-111111111111';
        const progID = '22222222-2222-2222-2222-222222222222';
        const execSpy = vi.spyOn(GetDashboardOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: sampleDashboard(),
        });

        const page = createPage();
        page.Provider = provider;
        page.Organizations = [{ ID: orgID, Name: 'Org A' }];
        page.SelectedOrgID = orgID;
        await page.LoadDashboard();

        expect(execSpy).toHaveBeenCalledWith({ AccreditingOrganizationID: orgID, ProgramID: null }, { provider });
        expect(page.Summary.LiveApplications).toBe(7);
        expect(page.Summary.SignedDecisions).toBe(2);
        expect(page.Summary.LatestAgreementText).toBe('85%');
        expect(page.Summary.ActiveCredentials).toBe(3);
        expect(page.UnpricedCostCallouts).toEqual([
            { Month: '2026-10', CostText: 'Unpriced (1 run)' },
            { Month: '2026-11', CostText: '$0.04 (Unpriced: 1 run)' },
        ]);

        for (const key of ['pipeline', 'decisions', 'agreement', 'aicost', 'credentials'] as const) {
            page.ToggleTable(key);
        }
        expect(page.ShowPipelineTable).toBe(true);
        expect(page.ShowDecisionsTable).toBe(true);
        expect(page.ShowAgreementTable).toBe(true);
        expect(page.ShowAiCostTable).toBe(true);
        expect(page.ShowCredentialsTable).toBe(true);

        await page.SelectProgram(progID);
        expect(execSpy).toHaveBeenLastCalledWith({ AccreditingOrganizationID: orgID, ProgramID: progID }, { provider });
    });

    it('sets ErrorMessage and clears data when GetDashboard fails', async () => {
        const provider = new EntitiesOnlyProvider([]);
        const orgID = '11111111-1111-1111-1111-111111111111';
        vi.spyOn(GetDashboardOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Record not found.',
        });

        const page = createPage();
        page.Provider = provider;
        page.Organizations = [{ ID: orgID, Name: 'Org A' }];
        page.SelectedOrgID = orgID;
        await page.LoadDashboard();

        expect(page.ErrorMessage).toBe('Record not found.');
        expect(page.Dashboard).toBeNull();
        expect(page.PipelineChart.HasData).toBe(false);
    });
});
