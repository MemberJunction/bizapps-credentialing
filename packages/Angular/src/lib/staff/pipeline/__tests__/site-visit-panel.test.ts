// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CancelSiteVisitOperation,
    CompleteSiteVisitOperation,
    ScheduleSiteVisitOperation,
    UpdateSiteVisitOperation,
    type DetailReviewTeamView,
    type DetailSiteVisitView,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';
import { SiteVisitPanelComponent } from '../site-visit-panel.component';
import { SiteVisitPanelModel } from '../site-visit-panel.model';
import { VisitInterviewsComponent } from '../visit-interviews.component';

const HERE = dirname(fileURLToPath(import.meta.url));
const PANEL_TEMPLATE = resolve(HERE, '../site-visit-panel.component.html');
const INTERVIEWS_TEMPLATE = resolve(HERE, '../visit-interviews.component.html');

function makeTeam(overrides: Partial<DetailReviewTeamView> = {}): DetailReviewTeamView {
    return {
        ReviewTeamID: 'TEAM-SV-1',
        Kind: 'Site Visit',
        Name: 'Cedar Grove site visit',
        Status: 'Active',
        Members: [],
        ...overrides,
    };
}

function makeVisit(overrides: Partial<DetailSiteVisitView> = {}): DetailSiteVisitView {
    return {
        SiteVisitID: 'SV-1',
        ReviewTeamID: 'TEAM-SV-1',
        ReviewTeamName: 'Cedar Grove site visit',
        StartsAt: '2027-03-10T14:00:00.000Z',
        EndsAt: '2027-03-10T17:00:00.000Z',
        Format: 'On Site',
        Location: '1840 Alder Street',
        Agenda: 'Morning tour',
        Status: 'Planned',
        CompletedAt: null,
        ...overrides,
    };
}

function makeInterview(overrides: Partial<VisitInterviewView> = {}): VisitInterviewView {
    return {
        SiteVisitInterviewID: 'INT-1',
        ReviewTeamID: 'TEAM-SV-1',
        StandardID: 'STD-42',
        StandardCode: '4.2',
        StandardStatement: 'Emergency drills',
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Nurse',
        DueAt: '2027-03-12T22:00:00.000Z',
        Label: 'Sent',
        ...overrides,
    };
}

function makeTopic(overrides: Partial<VisitInterviewTopic> = {}): VisitInterviewTopic {
    return {
        StandardID: 'STD-42',
        Code: '4.2',
        Statement: 'Emergency drills',
        ...overrides,
    };
}

function initEnv(): void {
    try {
        getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
        // Already initialized in this worker.
    }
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

    it('validates schedule form and refuses Hybrid with On Site or Virtual message', () => {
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

        expect(
            SiteVisitPanelModel.ValidateScheduleForm({
                ReviewTeamID: 'TEAM-SV-1',
                StartsAtLocal: '2027-03-10T10:00',
                EndsAtLocal: '2027-03-10T12:00',
                Format: 'Hybrid' as 'On Site',
            }),
        ).toBe('Choose On Site or Virtual.');
    });

    it('groups visits and interviews by team, active first, keeping dissolved and orphan teams', () => {
        const cards = SiteVisitPanelModel.GroupByTeam(
            [
                makeTeam({ ReviewTeamID: 'T-DIS-EMPTY', Name: 'Empty Dissolved', Status: 'Dissolved' }),
                makeTeam({ ReviewTeamID: 'T-DIS-WITH-VISIT', Name: 'Old Visit Team', Status: 'Dissolved' }),
                makeTeam({ ReviewTeamID: 'T-DESK', Name: 'Desk Team', Kind: 'Desk Review', Status: 'Active' }),
                makeTeam({ ReviewTeamID: 'T-ACT', Name: 'Active Team', Status: 'Active' }),
                makeTeam({ ReviewTeamID: 'T-DIS-WITH-INT', Name: 'Old Interview Team', Status: 'Dissolved' }),
            ],
            [
                makeVisit({ SiteVisitID: 'V1', ReviewTeamID: 'T-ACT', Format: 'On Site' }),
                makeVisit({ SiteVisitID: 'V2', ReviewTeamID: 't-act', Format: 'Virtual' }),
                makeVisit({ SiteVisitID: 'V3', ReviewTeamID: 'T-DIS-WITH-VISIT', Format: 'On Site' }),
                makeVisit({ SiteVisitID: 'V-ORPHAN', ReviewTeamID: 'T-MISSING-V', ReviewTeamName: 'Archived Visit Team', Format: 'Virtual' }),
            ],
            [
                makeInterview({ SiteVisitInterviewID: 'I1', ReviewTeamID: 'T-DIS-WITH-INT' }),
                makeInterview({ SiteVisitInterviewID: 'I2', ReviewTeamID: 'T-MISSING-I' }),
            ],
        );

        expect(cards.map((c) => c.ReviewTeamID)).toEqual([
            'T-ACT',
            'T-DIS-WITH-VISIT',
            'T-DIS-WITH-INT',
            'T-MISSING-V',
            'T-MISSING-I',
        ]);
        expect(cards[0].IsActive).toBe(true);
        expect(cards[0].OnSiteVisits.map((v) => v.SiteVisitID)).toEqual(['V1']);
        expect(cards[0].VirtualVisits.map((v) => v.SiteVisitID)).toEqual(['V2']);
        expect(cards[0].Interviews).toEqual([]);
        expect(cards[1].IsActive).toBe(false);
        expect(cards[1].OnSiteVisits.map((v) => v.SiteVisitID)).toEqual(['V3']);
        expect(cards[2].IsActive).toBe(false);
        expect(cards[2].Interviews.map((i) => i.SiteVisitInterviewID)).toEqual(['I1']);
        expect(cards[3].IsActive).toBe(false);
        expect(cards[3].TeamName).toBe('Archived Visit Team');
        expect(cards[3].VirtualVisits.map((v) => v.SiteVisitID)).toEqual(['V-ORPHAN']);
        expect(cards[4].IsActive).toBe(false);
        expect(cards[4].Interviews.map((i) => i.SiteVisitInterviewID)).toEqual(['I2']);
    });
});

describe('SiteVisitPanelComponent', () => {
    beforeAll(() => {
        initEnv();
    });

    beforeEach(() => {
        TestBed.overrideComponent(SiteVisitPanelComponent, {
            set: { template: readFileSync(PANEL_TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
        });
        TestBed.overrideComponent(VisitInterviewsComponent, {
            set: { template: readFileSync(INTERVIEWS_TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    function render(inputs: {
        ApplicationID?: string;
        ApplicationStatus?: SiteVisitPanelComponent['ApplicationStatus'];
        SiteVisitEnabled?: boolean;
        Teams?: readonly DetailReviewTeamView[];
        SiteVisits?: readonly DetailSiteVisitView[];
        Interviews?: readonly VisitInterviewView[];
        Topics?: readonly VisitInterviewTopic[];
        TopicsUnavailable?: boolean;
    } = {}) {
        const fixture = TestBed.createComponent(SiteVisitPanelComponent);
        const ref = fixture.componentRef;
        ref.setInput('ApplicationID', inputs.ApplicationID ?? 'APP-1');
        ref.setInput('ApplicationStatus', inputs.ApplicationStatus ?? 'Site Visit');
        ref.setInput('SiteVisitEnabled', inputs.SiteVisitEnabled ?? true);
        ref.setInput('Teams', inputs.Teams ?? [makeTeam()]);
        ref.setInput('SiteVisits', inputs.SiteVisits ?? []);
        ref.setInput('Interviews', inputs.Interviews ?? []);
        ref.setInput('Topics', inputs.Topics ?? [makeTopic()]);
        ref.setInput('TopicsUnavailable', inputs.TopicsUnavailable ?? false);
        fixture.detectChanges();
        document.body.append(fixture.nativeElement);
        const show = (): void => {
            fixture.changeDetectorRef.markForCheck();
            fixture.detectChanges();
        };
        return { fixture, comp: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, show };
    }

    it('renders title "Site visit", team card heading, action buttons in one row, and hides empty groups and Hybrid', () => {
        const { el } = render({
            Teams: [makeTeam({ Name: 'Cedar Grove site visit' })],
            SiteVisits: [makeVisit({ Format: 'On Site' })],
            Interviews: [],
            Topics: [makeTopic()],
        });

        expect(el.querySelector('h3')?.textContent?.trim()).toBe('Site visit');
        expect(el.textContent).toContain('Site visit: Cedar Grove site visit');
        expect(el.textContent).toContain('On site');
        expect(el.textContent).not.toContain('Virtual');
        expect(el.textContent).not.toContain('Staff interviews');
        expect(el.textContent).not.toContain('Hybrid');

        const actionRow = el.querySelector('.cred-sv-card__actions')!;
        expect(Array.from(actionRow.querySelectorAll('button')).map((b) => b.textContent?.trim())).toEqual([
            'Add on-site time',
            'Add a call',
            'Interview staff',
        ]);
    });

    it('keeps the empty-team sentence when there are no teams, visits, or interviews', () => {
        const { el } = render({ Teams: [], SiteVisits: [], Interviews: [], Topics: [] });
        expect(el.textContent).toContain('Create an active Site Visit review team first to schedule a site visit.');
    });

    it('renders a dissolved team card with its parts and no buttons', () => {
        const { el } = render({
            Teams: [makeTeam({ ReviewTeamID: 'T-DIS', Name: 'Old Team', Status: 'Dissolved' })],
            SiteVisits: [makeVisit({ ReviewTeamID: 'T-DIS', ReviewTeamName: 'Old Team', Format: 'Virtual', Status: 'Completed' })],
            Interviews: [makeInterview({ ReviewTeamID: 'T-DIS', PersonName: 'Sam Lee', Label: 'Read' })],
        });

        expect(el.textContent).toContain('Site visit: Old Team');
        expect(el.textContent).toContain('Virtual');
        expect(el.textContent).toContain('Staff interviews');
        expect(el.textContent).toContain('Sam Lee');
        expect(el.querySelectorAll('button').length).toBe(0);
    });

    it('still offers completing and cancelling an open visit of a dissolved team, but nothing else', async () => {
        const cancelSpy = vi
            .spyOn(CancelSiteVisitOperation.prototype, 'Execute')
            .mockResolvedValue({ Success: true, ResultCode: 'SUCCESS' });
        const { el } = render({
            Teams: [makeTeam({ ReviewTeamID: 'T-DIS', Name: 'Old Team', Status: 'Dissolved' })],
            SiteVisits: [makeVisit({ ReviewTeamID: 'T-DIS', ReviewTeamName: 'Old Team', Status: 'Planned' })],
        });
        const buttons = Array.from(el.querySelectorAll('button'));
        expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Mark completed', 'Cancel visit']);
        buttons[1].click();
        await Promise.resolve();
        expect(cancelSpy).toHaveBeenCalledTimes(1);
    });

    it('says when the interview questions could not be checked, only where staff could use them', () => {
        const sentence = 'The interview questions could not be checked. Try again in a few minutes.';
        const active = render({ Topics: [], TopicsUnavailable: true });
        expect(active.el.textContent).toContain(sentence);
        expect(active.el.textContent).not.toContain('Interview staff');
        expect(render({ Topics: [], TopicsUnavailable: false }).el.textContent).not.toContain(sentence);
        expect(
            render({ Teams: [makeTeam({ Status: 'Dissolved' })], Topics: [], TopicsUnavailable: true }).el.textContent,
        ).not.toContain(sentence);
    });

    it('waits for the timer (not microtasks) to focus a newly opened form field', async () => {
        vi.useFakeTimers();
        const { el, show } = render({ Teams: [makeTeam({ ReviewTeamID: 'T1' })] });
        const addCallBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Add a call',
        )!;
        addCallBtn.focus();
        addCallBtn.click();

        // Microtasks run before Angular renders: form is not in DOM yet and focus has not moved.
        await Promise.resolve();
        expect(el.querySelector('form')).toBeNull();
        expect(document.activeElement).toBe(addCallBtn);

        // Now Angular renders, then the timer fires and focuses the first field.
        show();
        vi.runAllTimers();
        const form = el.querySelector('form')!;
        expect(form).not.toBeNull();
        expect(document.activeElement).toBe(form.querySelector('input[type="datetime-local"]'));
    });

    it('keeps Add, Reschedule, and Interview staff buttons on the page with aria-expanded and restores focus on Close', () => {
        vi.useFakeTimers();
        const visit = makeVisit({ ReviewTeamID: 'T1' });
        const { comp, el, show } = render({
            Teams: [makeTeam({ ReviewTeamID: 'T1' })],
            SiteVisits: [visit],
            Topics: [makeTopic()],
        });

        const addCallBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Add a call',
        )!;
        addCallBtn.click();
        show();
        vi.runAllTimers();
        expect(addCallBtn.getAttribute('aria-expanded')).toBe('true');
        expect(comp.NewTeamID).toBe('T1');
        expect(comp.NewFormat).toBe('Virtual');
        const addForm = el.querySelector('form')!;
        expect(addForm.querySelector('select[name="NewTeamID"]')).toBeNull();
        expect(addForm.querySelector('select[name="NewFormat"]')).toBeNull();

        const closeAdd = Array.from(addForm.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Close',
        )!;
        closeAdd.click();
        show();
        vi.runAllTimers();
        expect(el.querySelector('form')).toBeNull();
        expect(addCallBtn.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(addCallBtn);

        // Reschedule button stays on the page while editing and receives focus back on Close.
        const rescheduleBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
            b.textContent?.trim() === 'Reschedule',
        )!;
        expect(rescheduleBtn.getAttribute('aria-label')).toBe(`Reschedule, ${SiteVisitPanelModel.FormatWindow(visit.StartsAt, visit.EndsAt)}`);
        rescheduleBtn.click();
        show();
        vi.runAllTimers();
        expect(rescheduleBtn.isConnected).toBe(true);
        expect(rescheduleBtn.getAttribute('aria-expanded')).toBe('true');
        const editClose = Array.from(el.querySelectorAll<HTMLButtonElement>('form button')).find(
            (b) => b.textContent?.trim() === 'Close',
        )!;
        editClose.click();
        show();
        vi.runAllTimers();
        expect(el.querySelector('form')).toBeNull();
        expect(document.activeElement).toBe(rescheduleBtn);

        // Interview staff button stays on the page while open and receives focus back on Close.
        const interviewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Interview staff',
        )!;
        interviewBtn.click();
        show();
        vi.runAllTimers();
        expect(interviewBtn.isConnected).toBe(true);
        expect(interviewBtn.getAttribute('aria-expanded')).toBe('true');
        const askClose = Array.from(el.querySelectorAll<HTMLButtonElement>('form button')).find(
            (b) => b.textContent?.trim() === 'Close',
        )!;
        askClose.click();
        show();
        vi.runAllTimers();
        expect(el.querySelector('form')).toBeNull();
        expect(document.activeElement).toBe(interviewBtn);
    });

    it('includes the visit window in visit button accessible names', () => {
        const visit = makeVisit();
        const windowText = SiteVisitPanelModel.FormatWindow(visit.StartsAt, visit.EndsAt);
        const { el } = render({ SiteVisits: [visit] });
        const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.cred-site-visit-panel__item-actions button'));
        expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
            `Reschedule, ${windowText}`,
            `Mark completed, ${windowText}`,
            `Cancel visit, ${windowText}`,
        ]);
    });

    it('only keeps one form open across cards and switches from interview form to visit form', () => {
        vi.useFakeTimers();
        const { comp, el, show } = render({
            Teams: [makeTeam({ ReviewTeamID: 'T1', Name: 'One' }), makeTeam({ ReviewTeamID: 'T2', Name: 'Two' })],
            Interviews: [makeInterview({ ReviewTeamID: 'T1' })],
        });

        const interviewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Interview staff',
        )!;
        interviewBtn.click();
        show();
        vi.runAllTimers();
        expect(el.textContent).toContain('Each person gets an email');

        const addOnSiteSecond = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).filter(
            (b) => b.textContent?.trim() === 'Add on-site time',
        )[1];
        addOnSiteSecond.click();
        show();
        vi.runAllTimers();

        expect(comp.ActiveFormKey).toBe('add-onsite:T2');
        expect(el.querySelectorAll('form').length).toBe(1);
        expect(el.textContent).not.toContain('Each person gets an email');
    });

    it('schedules a site visit using the format set by the button and emits Changed', async () => {
        vi.useFakeTimers();
        const spy = vi.spyOn(ScheduleSiteVisitOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { SiteVisitID: 'SV-NEW' },
        });
        const { comp, el, show } = render({ Teams: [makeTeam({ ReviewTeamID: 'TEAM-SV-1' })] });
        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        const addVirtual = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Add a call',
        )!;
        addVirtual.click();
        show();

        comp.NewStartsAtLocal = '2027-03-10T10:00';
        comp.NewEndsAtLocal = '2027-03-10T13:00';
        comp.NewLocation = '  Video link  ';
        comp.NewAgenda = '  Opening meeting  ';

        await comp.ScheduleVisit();

        expect(spy).toHaveBeenCalledWith(
            {
                ApplicationID: 'APP-1',
                ReviewTeamID: 'TEAM-SV-1',
                StartsAt: new Date('2027-03-10T10:00').toISOString(),
                EndsAt: new Date('2027-03-10T13:00').toISOString(),
                Format: 'Virtual',
                Location: 'Video link',
                Agenda: 'Opening meeting',
            },
            expect.anything(),
        );
        expect(comp.ErrorMessage).toBe('');
        expect(changed).toBe(1);
    });

    it('updates (keeping Format with two options), completes, and cancels a site visit', async () => {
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
            Output: { SiteVisitID: 'SV-1', Status: 'Completed', CompletedAt: '2027-03-11T17:00:00.000Z' },
        });
        const cancelSpy = vi.spyOn(CancelSiteVisitOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { SiteVisitID: 'SV-1', Status: 'Cancelled' },
        });

        const visit = makeVisit();
        const { comp, el, show } = render({ SiteVisits: [visit] });
        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        comp.BeginEdit(visit);
        show();
        const formatSelect = el.querySelector<HTMLSelectElement>('select[name="EditFormat"]')!;
        expect(formatSelect).not.toBeNull();
        expect(Array.from(formatSelect.options).map((o) => o.value)).toEqual(['On Site', 'Virtual']);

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

    it('disables every control across visits and interviews while a request runs', async () => {
        let resolveComplete!: (value: { Success: boolean; ResultCode: string; Output: { SiteVisitID: string; Status: 'Completed'; CompletedAt: string } }) => void;
        vi.spyOn(CompleteSiteVisitOperation.prototype, 'Execute').mockReturnValue(
            new Promise((r) => {
                resolveComplete = r;
            }),
        );
        const { comp, el, show } = render({
            SiteVisits: [makeVisit()],
            Interviews: [makeInterview({ Label: 'Sent' })],
        });

        const pending = comp.CompleteVisit(makeVisit());
        show();

        const buttons = Array.from(el.querySelectorAll('button'));
        expect(buttons.length).toBeGreaterThan(0);
        for (const btn of buttons) {
            expect(btn.disabled).toBe(true);
        }

        resolveComplete({
            Success: true,
            ResultCode: 'OK',
            Output: { SiteVisitID: 'SV-1', Status: 'Completed', CompletedAt: '2027-03-11T17:00:00.000Z' },
        });
        await pending;
        show();
    });

    it.each([
        ['Mark completed', CompleteSiteVisitOperation],
        ['Cancel visit', CancelSiteVisitOperation],
    ])('"%s" leaves focus on the card title, because its button goes away', async (label, operation) => {
        vi.useFakeTimers();
        vi.spyOn(operation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS' });
        const { el, show } = render({ SiteVisits: [makeVisit()] });
        const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;
        button.focus();
        button.click();
        // The list reloads later than the timer, so the button is still there when focus moves.
        await vi.advanceTimersByTimeAsync(0);
        show();
        vi.runAllTimers();
        expect(document.activeElement).toBe(el.querySelector('.cred-sv-card__title'));
    });

    it('puts focus back on the button when the request is refused', async () => {
        vi.useFakeTimers();
        vi.spyOn(CompleteSiteVisitOperation.prototype, 'Execute').mockImplementation(async () => {
            button.blur();
            show();
            return { Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Not now.' };
        });
        const { el, show } = render({ SiteVisits: [makeVisit()] });
        const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Mark completed')!;
        button.focus();
        button.click();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        show();
        vi.runAllTimers();
        expect(document.activeElement).toBe(button);
    });

    it('keeps a result message visible after parent inputs reload until dismissed', () => {
        const { fixture, comp, el, show } = render({ Interviews: [makeInterview()] });
        comp.OnInterviewResultMessage({
            Variant: 'warning',
            Message: 'The interview is cancelled. Its link is still being turned off.',
        });
        show();
        expect(el.textContent).toContain('The interview is cancelled. Its link is still being turned off.');

        fixture.componentRef.setInput('Interviews', [makeInterview({ Label: 'Cancelled' })]);
        fixture.detectChanges();
        expect(el.textContent).toContain('The interview is cancelled. Its link is still being turned off.');

        comp.DismissNotice();
        show();
        expect(el.textContent).not.toContain('The interview is cancelled. Its link is still being turned off.');
    });
});
