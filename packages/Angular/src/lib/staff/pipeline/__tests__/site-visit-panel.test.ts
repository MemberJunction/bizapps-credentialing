import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CancelSiteVisitOperation,
    CompleteSiteVisitOperation,
    ScheduleSiteVisitOperation,
    UpdateSiteVisitOperation,
    type DetailReviewTeamView,
    type DetailSiteVisitView,
} from '@mj-biz-apps/credentialing-core';
import { SiteVisitPanelComponent } from '../site-visit-panel.component';
import { SiteVisitPanelModel } from '../site-visit-panel.model';

function makeTeam(overrides: Partial<DetailReviewTeamView> = {}): DetailReviewTeamView {
    return {
        ReviewTeamID: 'TEAM-SV-1',
        Kind: 'Site Visit',
        Name: 'West Coast Visit Team',
        Status: 'Active',
        Members: [],
        ...overrides,
    };
}

function makeVisit(overrides: Partial<DetailSiteVisitView> = {}): DetailSiteVisitView {
    return {
        SiteVisitID: 'SV-1',
        ReviewTeamID: 'TEAM-SV-1',
        ReviewTeamName: 'West Coast Visit Team',
        StartsAt: '2027-03-10T14:00:00.000Z',
        EndsAt: '2027-03-10T17:00:00.000Z',
        Format: 'On Site',
        Location: '123 Main St',
        Agenda: 'Morning tour',
        Status: 'Planned',
        CompletedAt: null,
        ...overrides,
    };
}

function createComponent(): SiteVisitPanelComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new SiteVisitPanelComponent());
}

describe('SiteVisitPanelModel', () => {
    it('filters only Active Site Visit teams as schedulable', () => {
        const eligible = SiteVisitPanelModel.EligibleTeams([
            makeTeam({ ReviewTeamID: 'T1', Kind: 'Desk Review', Status: 'Active' }),
            makeTeam({ ReviewTeamID: 'T2', Kind: 'Site Visit', Status: 'Dissolved' }),
            makeTeam({ ReviewTeamID: 'T3', Kind: 'Site Visit', Status: 'Active' }),
        ]);
        expect(eligible.map((t) => t.ReviewTeamID)).toEqual(['T3']);
    });

    it('sorts active visits before completed and cancelled visits, then by start time', () => {
        const sorted = SiteVisitPanelModel.SortVisits([
            makeVisit({ SiteVisitID: 'SV-CAN', Status: 'Cancelled', StartsAt: '2027-03-01T14:00:00.000Z' }),
            makeVisit({ SiteVisitID: 'SV-COM', Status: 'Completed', StartsAt: '2027-03-02T14:00:00.000Z' }),
            makeVisit({ SiteVisitID: 'SV-P2', Status: 'Planned', StartsAt: '2027-03-15T14:00:00.000Z' }),
            makeVisit({ SiteVisitID: 'SV-C1', Status: 'Confirmed', StartsAt: '2027-03-05T14:00:00.000Z' }),
        ]);
        expect(sorted.map((v) => v.SiteVisitID)).toEqual(['SV-C1', 'SV-P2', 'SV-COM', 'SV-CAN']);
    });

    it('gates management by SiteVisitEnabled and pre-report application status', () => {
        expect(SiteVisitPanelModel.CanManage('In Review', true)).toBe(true);
        expect(SiteVisitPanelModel.CanManage('Site Visit', true)).toBe(true);
        expect(SiteVisitPanelModel.CanManage('Site Visit', false)).toBe(false);
        expect(SiteVisitPanelModel.CanManage('Draft', true)).toBe(false);
        expect(SiteVisitPanelModel.CanManage('Committee', true)).toBe(false);
    });

    it('formats local input strings and validates end after start', () => {
        expect(
            SiteVisitPanelModel.ValidateScheduleForm({
                ReviewTeamID: 'TEAM-SV-1',
                StartsAtLocal: '2027-03-10T10:00',
                EndsAtLocal: '2027-03-10T09:00',
                Format: 'On Site',
            }),
        ).toBe('The visit must end after it starts.');

        expect(
            SiteVisitPanelModel.ValidateScheduleForm({
                ReviewTeamID: '',
                StartsAtLocal: '2027-03-10T10:00',
                EndsAtLocal: '2027-03-10T12:00',
                Format: 'On Site',
            }),
        ).toBe('Choose a Site Visit team.');
    });
});

describe('SiteVisitPanelComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('schedules a site visit and emits Changed', async () => {
        const spy = vi.spyOn(ScheduleSiteVisitOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { SiteVisitID: 'SV-NEW' },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.ApplicationStatus = 'In Review';
        comp.SiteVisitEnabled = true;
        comp.Teams = [makeTeam()];
        comp.NewTeamID = 'TEAM-SV-1';
        comp.NewStartsAtLocal = '2027-03-10T10:00';
        comp.NewEndsAtLocal = '2027-03-10T13:00';
        comp.NewFormat = 'Hybrid';
        comp.NewLocation = '  Main Campus  ';
        comp.NewAgenda = '  Opening meeting  ';

        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        await comp.ScheduleVisit();

        expect(spy).toHaveBeenCalledWith(
            {
                ApplicationID: 'APP-1',
                ReviewTeamID: 'TEAM-SV-1',
                StartsAt: new Date('2027-03-10T10:00').toISOString(),
                EndsAt: new Date('2027-03-10T13:00').toISOString(),
                Format: 'Hybrid',
                Location: 'Main Campus',
                Agenda: 'Opening meeting',
            },
            expect.anything(),
        );
        expect(comp.ErrorMessage).toBe('');
        expect(changed).toBe(1);
    });

    it('updates, completes, and cancels a site visit', async () => {
        const updateSpy = vi.spyOn(UpdateSiteVisitOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                SiteVisitID: 'SV-1',
                Status: 'Confirmed',
                StartsAt: '2027-03-11T14:00:00.000Z',
                EndsAt: '2027-03-11T16:00:00.000Z',
                Format: 'Virtual',
                Location: 'Zoom',
                Agenda: null,
            },
        });
        const completeSpy = vi.spyOn(CompleteSiteVisitOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                SiteVisitID: 'SV-1',
                Status: 'Completed',
                CompletedAt: '2027-03-11T17:00:00.000Z',
            },
        });
        const cancelSpy = vi.spyOn(CancelSiteVisitOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                SiteVisitID: 'SV-1',
                Status: 'Cancelled',
            },
        });

        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.ApplicationStatus = 'Site Visit';
        comp.SiteVisitEnabled = true;
        const visit = makeVisit();
        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        comp.BeginEdit(visit);
        comp.EditStartsAtLocal = '2027-03-11T14:00';
        comp.EditEndsAtLocal = '2027-03-11T16:00';
        comp.EditFormat = 'Virtual';
        comp.EditLocation = 'Zoom';
        comp.EditAgenda = '';
        comp.EditStatus = 'Confirmed';

        await comp.SaveEdit(visit.SiteVisitID);
        expect(updateSpy).toHaveBeenCalledTimes(1);
        expect(comp.EditingVisitID).toBeNull();
        expect(changed).toBe(1);

        await comp.CompleteVisit(visit);
        expect(completeSpy).toHaveBeenCalledWith({ SiteVisitID: 'SV-1' }, expect.anything());
        expect(changed).toBe(2);

        await comp.CancelVisit(visit);
        expect(cancelSpy).toHaveBeenCalledWith({ SiteVisitID: 'SV-1' }, expect.anything());
        expect(changed).toBe(3);
    });
});
