import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    GetTeamReportOperation,
    SaveTeamReportOperation,
    SubmitTeamReportOperation,
    type TeamReportForReviewer,
} from '@mj-biz-apps/credentialing-core';
import { TeamReportComponent } from '../team-report.component';
import { TeamReportModel } from '../team-report.model';

function makeReport(overrides: Partial<TeamReportForReviewer> = {}): TeamReportForReviewer {
    return {
        TeamReportID: null,
        ReviewTeamID: 'TEAM-1',
        ReviewTeamName: 'Site Visit Team A',
        TeamKind: 'Site Visit',
        MyRole: 'Chair',
        CanEdit: true,
        CanSubmit: false,
        Status: null,
        Body: '',
        SubmittedAt: null,
        ReleasedAt: null,
        SelectedObservationIDs: [],
        AvailableObservations: [
            {
                ObservationID: 'OBS-1',
                StandardCode: '1.1',
                AuthorLabel: 'Reviewer 1',
                ObservationType: 'Finding',
                Severity: 'High',
                Body: 'Safety log is incomplete.',
                Lane: 'Internal',
                CreatedAt: '2026-11-20T10:00:00.000Z',
            },
            {
                ObservationID: 'OBS-2',
                StandardCode: '1.2',
                AuthorLabel: 'Reviewer 2',
                ObservationType: 'Comment',
                Severity: 'Low',
                Body: 'Internal reviewer scratchpad note.',
                Lane: 'Internal',
                CreatedAt: '2026-11-20T10:05:00.000Z',
            },
        ],
        Response: null,
        ...overrides,
    };
}

function createComponent(): TeamReportComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new TeamReportComponent());
}

describe('TeamReportModel', () => {
    it('toggles observation selection in order', () => {
        expect(TeamReportModel.ToggleFinding(['OBS-1'], 'OBS-2')).toEqual(['OBS-1', 'OBS-2']);
        expect(TeamReportModel.ToggleFinding(['OBS-1', 'OBS-2'], 'obs-1')).toEqual(['OBS-2']);
    });

    it('formats report status labels and validates body before save', () => {
        expect(TeamReportModel.StatusLabel(null)).toBe('Not started');
        expect(TeamReportModel.StatusLabel('Draft')).toBe('Draft');
        expect(TeamReportModel.StatusLabel('Submitted')).toBe('Submitted');
        expect(TeamReportModel.StatusLabel('Released')).toBe('Released');
        expect(TeamReportModel.ValidateBody('   ')).toBe('Write the team report before saving.');
        expect(TeamReportModel.ValidateBody('Site visit summary.')).toBeNull();
    });
});

describe('TeamReportComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads the reviewer report and populates draft body and selected findings', async () => {
        vi.spyOn(GetTeamReportOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Audience: 'Reviewer',
                ApplicationStatus: 'Team Report',
                TeamReport: makeReport({
                    TeamReportID: 'TR-1',
                    Status: 'Draft',
                    Body: 'Initial report text.',
                    SelectedObservationIDs: ['OBS-1'],
                    CanSubmit: true,
                }),
            },
        });

        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        await comp.Load();

        expect(comp.Report?.TeamReportID).toBe('TR-1');
        expect(comp.DraftBody).toBe('Initial report text.');
        expect(comp.SelectedIDs).toEqual(['OBS-1']);
    });

    it('saves draft and submits report as chair', async () => {
        const saveSpy = vi.spyOn(SaveTeamReportOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { TeamReportID: 'TR-1', Status: 'Draft', FindingCount: 1 },
        });
        const submitSpy = vi.spyOn(SubmitTeamReportOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { TeamReportID: 'TR-1', Status: 'Submitted', SubmittedAt: '2026-11-20T12:00:00.000Z' },
        });
        vi.spyOn(GetTeamReportOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Audience: 'Reviewer',
                ApplicationStatus: 'Team Report',
                TeamReport: makeReport({
                    TeamReportID: 'TR-1',
                    Status: 'Draft',
                    Body: 'Final chair report.',
                    SelectedObservationIDs: ['OBS-1'],
                    CanSubmit: true,
                }),
            },
        });

        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.Report = makeReport();
        comp.DraftBody = 'Final chair report.';
        comp.ToggleFinding('OBS-1');
        await comp.SaveDraft();

        expect(saveSpy).toHaveBeenCalledWith(
            {
                ApplicationID: 'APP-1',
                ReviewTeamID: 'TEAM-1',
                Body: 'Final chair report.',
                ObservationIDs: ['OBS-1'],
            },
            expect.anything(),
        );

        await comp.SubmitReport();
        expect(submitSpy).toHaveBeenCalledWith({ TeamReportID: 'TR-1' }, expect.anything());
    });
});
