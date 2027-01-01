// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { By } from '@angular/platform-browser';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CancelVisitInterviewOperation,
    RequestVisitInterviewsOperation,
    ResendVisitInterviewOperation,
    type DetailReviewTeamView,
    type VisitInterviewLabel,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';
import { SiteVisitPanelComponent } from '../site-visit-panel.component';
import { VisitInterviewsComponent } from '../visit-interviews.component';

const HERE = dirname(fileURLToPath(import.meta.url));
const PANEL_TEMPLATE = resolve(HERE, '../site-visit-panel.component.html');
const INTERVIEWS_TEMPLATE = resolve(HERE, '../visit-interviews.component.html');

function makeTeam(overrides: Partial<DetailReviewTeamView> = {}): DetailReviewTeamView {
    return {
        ReviewTeamID: 'TEAM-1',
        Kind: 'Site Visit',
        Name: 'Cedar Grove site visit',
        Status: 'Active',
        Members: [],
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

function makeInterview(overrides: Partial<VisitInterviewView> = {}): VisitInterviewView {
    return {
        SiteVisitInterviewID: 'INT-1',
        ReviewTeamID: 'TEAM-1',
        StandardID: 'STD-42',
        StandardCode: '4.2',
        StandardStatement: 'Emergency drills',
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Charge Nurse',
        DueAt: '2029-05-10T18:00:00.000Z',
        Label: 'Sent',
        ...overrides,
    };
}

function futureLocal(): string {
    return '2029-05-10T14:00';
}

describe('VisitInterviewsComponent (hosted by SiteVisitPanelComponent)', () => {
    beforeAll(() => {
        try {
            getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
        } catch {
            // Already initialized in this worker.
        }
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
        Teams?: readonly DetailReviewTeamView[];
        Interviews?: readonly VisitInterviewView[];
        Topics?: readonly VisitInterviewTopic[];
        ApplicationStatus?: SiteVisitPanelComponent['ApplicationStatus'];
        SiteVisitEnabled?: boolean;
    } = {}) {
        const fixture = TestBed.createComponent(SiteVisitPanelComponent);
        fixture.componentRef.setInput('ApplicationID', 'APP-1');
        fixture.componentRef.setInput('ApplicationStatus', inputs.ApplicationStatus ?? 'Site Visit');
        fixture.componentRef.setInput('SiteVisitEnabled', inputs.SiteVisitEnabled ?? true);
        fixture.componentRef.setInput('Teams', inputs.Teams ?? [makeTeam()]);
        fixture.componentRef.setInput('SiteVisits', []);
        fixture.componentRef.setInput('Interviews', inputs.Interviews ?? []);
        fixture.componentRef.setInput('Topics', inputs.Topics ?? [makeTopic()]);
        fixture.detectChanges();
        document.body.append(fixture.nativeElement);
        const show = (): void => {
            fixture.changeDetectorRef.markForCheck();
            fixture.detectChanges();
        };
        const getInterviewsComp = (): VisitInterviewsComponent =>
            fixture.debugElement.query(By.directive(VisitInterviewsComponent)).componentInstance;
        return { fixture, panel: fixture.componentInstance, getInterviewsComp, el: fixture.nativeElement as HTMLElement, show };
    }

    it('shows the due date after a standard that ends with a period, without doubled punctuation', () => {
        const { el, show } = render({
            Interviews: [makeInterview({ StandardStatement: 'Drills are held twice a year.' })],
        });
        show();
        const title = el.querySelector('.cred-vi__group-title')!.textContent!.replace(/\s+/g, ' ').trim();
        expect(title).toMatch(/^4\.2 Drills are held twice a year\. · Due \S/);
    });

    it('hides "Interview staff" when there are no topics and gives the group container role="region"', () => {
        const { el } = render({ Topics: [], Interviews: [makeInterview()] });
        expect(el.textContent).not.toContain('Interview staff');
        const group = el.querySelector('.cred-vi')!;
        expect(group.getAttribute('role')).toBe('region');
        expect(group.getAttribute('aria-label')).toBe('Staff interviews');
        expect(el.querySelector('.cred-vi__group-title')!.textContent).toContain('Emergency drills');
        expect(el.textContent).not.toContain('Send again');
        expect(el.textContent).toContain('Cancel interview');
    });

    it('hides the count when every person in a block is cancelled', () => {
        const { el } = render({
            Interviews: [
                makeInterview({ SiteVisitInterviewID: 'I1', PersonName: 'Asha Patel', Label: 'Cancelled' }),
                makeInterview({ SiteVisitInterviewID: 'I2', PersonName: 'Ben Cole', Label: 'Cancelled' }),
            ],
        });
        expect(el.querySelector('.cred-vi__count')).toBeNull();
        expect(el.textContent).not.toContain('0 of 0 finished');
    });

    it('gives row buttons distinct names including person name and uses Close for forms', () => {
        vi.useFakeTimers();
        const { el, show } = render({ Interviews: [makeInterview({ Label: 'Sent', PersonName: 'Rosa Diaz' })] });
        const rowButtons = Array.from(el.querySelectorAll<HTMLButtonElement>('.cred-vi__person-actions button'));
        expect(rowButtons.map((b) => b.textContent?.trim())).toEqual(['Send again', 'Cancel interview']);
        expect(rowButtons.map((b) => b.getAttribute('aria-label'))).toEqual([
            'Send again, Rosa Diaz',
            'Cancel interview, Rosa Diaz',
        ]);

        rowButtons[0].click();
        show();
        vi.runAllTimers();
        expect(rowButtons[0].getAttribute('aria-expanded')).toBe('true');
        const formButtons = Array.from(el.querySelectorAll<HTMLButtonElement>('.cred-vi__form-actions button'));
        expect(formButtons.map((b) => b.textContent?.trim())).toEqual(['Send again', 'Close']);

        formButtons[1].click();
        show();
        vi.runAllTimers();
        expect(document.activeElement).toBe(rowButtons[0]);
    });

    it('adds and removes people, moves focus with timer, and keeps screen-reader labels with person numbers', () => {
        vi.useFakeTimers();
        const { el, getInterviewsComp, show } = render();
        const openBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Interview staff',
        )!;
        openBtn.click();
        show();
        vi.runAllTimers();

        const comp = getInterviewsComp();
        expect(el.textContent).toContain(
            'Each person gets an email with a link that works until the due date. They need no account.',
        );
        expect(el.textContent).toContain(comp.TimeZoneName);
        expect(el.textContent).toContain('Person 1 name');
        expect(el.textContent).toContain('Person 1 job (optional)');
        expect(el.textContent).toContain('Person 1 email');

        const removeFirst = el.querySelector<HTMLButtonElement>('button[aria-label="Remove person 1"]')!;
        expect(removeFirst.disabled).toBe(true);

        const addBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Add person',
        )!;
        addBtn.click();
        show();
        vi.runAllTimers();

        expect(comp.People.length).toBe(2);
        expect(el.textContent).toContain('Person 2 name');
        const nameInputs = el.querySelectorAll<HTMLInputElement>('input[data-role="person-name"]');
        expect(document.activeElement).toBe(nameInputs[1]);

        const removeSecond = el.querySelector<HTMLButtonElement>('button[aria-label="Remove person 2"]')!;
        removeSecond.click();
        show();
        vi.runAllTimers();

        expect(comp.People.length).toBe(1);
        const remainingNames = el.querySelectorAll<HTMLInputElement>('input[data-role="person-name"]');
        expect(document.activeElement).toBe(remainingNames[0]);
    });

    it('sends DueAt as an ISO moment converted from local time and reports partial send failures', async () => {
        vi.useFakeTimers();
        const spy = vi.spyOn(RequestVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Interviews: [
                    { SiteVisitInterviewID: 'I1', Outcome: 'Sent' },
                    { SiteVisitInterviewID: 'I2', Outcome: 'Failed' },
                ],
            },
        });
        const { panel, getInterviewsComp, el, show } = render();
        let changed = 0;
        panel.Changed.subscribe(() => {
            changed += 1;
        });

        const openBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Interview staff',
        )!;
        openBtn.click();
        show();
        vi.runAllTimers();

        const comp = getInterviewsComp();
        comp.SelectedStandardID = 'STD-42';
        comp.DueAtLocal = futureLocal();
        comp.People[0].Name = 'Rosa Diaz';
        comp.People[0].Title = 'Nurse';
        comp.People[0].Email = 'rosa@example.test';
        comp.AddPerson();
        comp.People[1].Name = 'Ben Cole';
        comp.People[1].Title = '';
        comp.People[1].Email = 'ben@example.test';

        await comp.SubmitAsk();
        show();

        expect(spy).toHaveBeenCalledWith(
            {
                ReviewTeamID: 'TEAM-1',
                StandardID: 'STD-42',
                DueAt: new Date(futureLocal()).toISOString(),
                People: [
                    { Name: 'Rosa Diaz', Title: 'Nurse', Email: 'rosa@example.test' },
                    { Name: 'Ben Cole', Title: null, Email: 'ben@example.test' },
                ],
            },
            expect.anything(),
        );
        expect(changed).toBe(1);
        expect(panel.ActiveFormKey).toBeNull();
        expect(el.querySelector('form')).toBeNull();
        expect(el.textContent).toContain('1 of 2 emails could not be sent. Use Send again on those people.');
    });

    it('shows the server refusal as-is and keeps everything typed', async () => {
        vi.useFakeTimers();
        vi.spyOn(RequestVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Rosa Diaz has already been asked about this standard. Use Ask again.',
        });
        const { getInterviewsComp, el, show } = render();
        const openBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Interview staff',
        )!;
        openBtn.click();
        show();
        vi.runAllTimers();

        const comp = getInterviewsComp();
        comp.SelectedStandardID = 'STD-42';
        comp.DueAtLocal = futureLocal();
        comp.People[0].Name = 'Rosa Diaz';
        comp.People[0].Email = 'rosa@example.test';

        await comp.SubmitAsk();
        show();

        expect(comp.AskFormOpen).toBe(true);
        expect(comp.People[0].Name).toBe('Rosa Diaz');
        expect(comp.People[0].Email).toBe('rosa@example.test');
        expect(el.textContent).toContain('Rosa Diaz has already been asked about this standard. Use Ask again.');
    });

    it('shows Email failed with Send again, and Sending with no action', () => {
        const { el } = render({
            Interviews: [
                makeInterview({ SiteVisitInterviewID: 'I1', PersonName: 'Asha Patel', Label: 'Email failed' }),
                makeInterview({ SiteVisitInterviewID: 'I2', PersonName: 'Ben Cole', Label: 'Sending' }),
            ],
        });
        const items = Array.from(el.querySelectorAll('li'));
        const asha = items.find((li) => li.textContent?.includes('Asha Patel'))!;
        const ben = items.find((li) => li.textContent?.includes('Ben Cole'))!;
        expect(asha.textContent).toContain('Email failed');
        expect(asha.textContent).toContain('Send again');
        expect(asha.textContent).toContain('Cancel interview');
        expect(ben.textContent).toContain('Sending');
        expect(ben.querySelectorAll('button').length).toBe(0);
    });

    it('re-checks the live row on SubmitResend when the interview changes after the form opened', async () => {
        vi.useFakeTimers();
        const resendSpy = vi.spyOn(ResendVisitInterviewOperation.prototype, 'Execute');
        const { fixture, getInterviewsComp, el, show } = render({
            Interviews: [makeInterview({ Label: 'Sent' })],
        });
        const comp = getInterviewsComp();
        const sendBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Send again, Rosa Diaz"]')!;
        sendBtn.click();
        show();
        vi.runAllTimers();

        // Reload updates the row to In progress while the form is open: confirmation must now be asked!
        fixture.componentRef.setInput('Interviews', [makeInterview({ Label: 'In progress' })]);
        show();
        await comp.SubmitResend();
        show();
        expect(resendSpy).not.toHaveBeenCalled();
        expect(el.textContent).toContain(
            'Rosa Diaz is being interviewed now. If you send a new link, this one stops working.',
        );

        comp.CloseConfirm();
        show();

        // Reload changes the row to Sending (no longer offers sending): form closes with message.
        fixture.componentRef.setInput('Interviews', [makeInterview({ Label: 'Sending' })]);
        show();
        await comp.SubmitResend();
        show();
        expect(resendSpy).not.toHaveBeenCalled();
        expect(comp.ResendInterviewID).toBeNull();
        expect(el.textContent).toContain('This interview has changed. Check its status and try again.');
    });

    it('asks before cancelling or sending again when In progress or Status unavailable, with Keep the interview', async () => {
        vi.useFakeTimers();
        const cancelSpy = vi.spyOn(CancelVisitInterviewOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Status: 'Cancelled', LinkOff: false },
        });
        const resendSpy = vi.spyOn(ResendVisitInterviewOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Outcome: 'Failed' },
        });

        const cases: Array<{ label: VisitInterviewLabel; cancelText: string; sendText: string }> = [
            {
                label: 'In progress',
                cancelText: 'Rosa Diaz is being interviewed now. If you cancel, their link stops working and this interview is not used.',
                sendText: 'Rosa Diaz is being interviewed now. If you send a new link, this one stops working.',
            },
            {
                label: 'Status unavailable',
                cancelText: 'We cannot tell whether Rosa Diaz is being interviewed now. If you cancel, their link stops working and this interview is not used.',
                sendText: 'We cannot tell whether Rosa Diaz is being interviewed now. If you send a new link, this one stops working.',
            },
        ];

        for (const c of cases) {
            const row = makeInterview({ Label: c.label });
            const { getInterviewsComp, el, show, fixture } = render({ Interviews: [row] });
            const comp = getInterviewsComp();

            comp.RequestCancel(row);
            show();
            expect(cancelSpy).not.toHaveBeenCalled();
            expect(el.textContent).toContain(c.cancelText);
            expect(el.textContent).toContain('Keep the interview');

            comp.CloseConfirm();
            show();
            expect(comp.ConfirmDialog).toBeNull();

            comp.RequestCancel(row);
            await comp.ConfirmAction();
            show();
            expect(cancelSpy).toHaveBeenCalledWith({ SiteVisitInterviewID: 'INT-1' }, expect.anything());
            expect(el.textContent).toContain('The interview is cancelled. Its link is still being turned off.');

            comp.OpenResendForm(row);
            show();
            vi.runAllTimers();
            expect(comp.ResendDueAtLocal).not.toBe('');
            const expectedDueAt = new Date(comp.ResendDueAtLocal).toISOString();
            await comp.SubmitResend();
            show();
            expect(resendSpy).not.toHaveBeenCalled();
            expect(el.textContent).toContain(c.sendText);
            expect(el.textContent).toContain('Keep the interview');

            await comp.ConfirmAction();
            show();
            expect(resendSpy).toHaveBeenCalledWith(
                { SiteVisitInterviewID: 'INT-1', DueAt: expectedDueAt },
                expect.anything(),
            );
            expect(el.textContent).toContain('1 of 1 email could not be sent. Use Send again on this person.');

            cancelSpy.mockClear();
            resendSpy.mockClear();
            fixture.destroy();
        }
    });

    it.each([true, false])('after "Cancel interview" (allowed: %s) focus is on the title or back on the button', async (allowed) => {
        vi.useFakeTimers();
        vi.spyOn(CancelVisitInterviewOperation.prototype, 'Execute').mockImplementation(async () => {
            button.blur();
            show();
            return allowed
                ? { Success: true, ResultCode: 'SUCCESS', Output: { Status: 'Cancelled', LinkOff: true } }
                : { Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Not now.' };
        });
        const { el, show } = render({ Interviews: [makeInterview({ Label: 'Sent' })] });
        const button = el.querySelector<HTMLButtonElement>('button[aria-label="Cancel interview, Rosa Diaz"]')!;
        button.focus();
        button.click();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        show();
        vi.runAllTimers();
        expect(document.activeElement).toBe(allowed ? el.querySelector('.cred-sv-card__title') : button);
    });

    it.each(['refused', 'thrown'])('reloads the list and keeps the message and the typed text when a request is %s', async (how) => {
        vi.useFakeTimers();
        const fail = async (): Promise<never | { Success: false; ResultCode: string; ErrorMessage: string }> => {
            if (how === 'thrown') {
                throw new Error('Not now.');
            }
            return { Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Not now.' };
        };
        vi.spyOn(RequestVisitInterviewsOperation.prototype, 'Execute').mockImplementation(fail);
        vi.spyOn(ResendVisitInterviewOperation.prototype, 'Execute').mockImplementation(fail);
        vi.spyOn(CancelVisitInterviewOperation.prototype, 'Execute').mockImplementation(fail);
        const row = makeInterview({ Label: 'Sent' });
        const { panel, getInterviewsComp, el, show } = render({ Interviews: [row] });
        const changed = vi.fn();
        panel.Changed.subscribe(changed);
        const comp = getInterviewsComp();
        const flush = async (): Promise<void> => {
            await vi.advanceTimersByTimeAsync(0);
            show();
        };

        panel.BeginAsk(panel.TeamCards[0]);
        show();
        comp.SelectedStandardID = 'STD-42';
        comp.DueAtLocal = futureLocal();
        comp.People[0].Name = 'Ben Cole';
        comp.People[0].Email = 'ben@example.test';
        await comp.SubmitAsk();
        await flush();
        expect(changed).toHaveBeenCalledTimes(1);
        expect(comp.People[0].Name).toBe('Ben Cole');
        expect(comp.AskFormOpen).toBe(true);
        expect(panel.ErrorMessage).not.toBe('');

        comp.OpenResendForm(row);
        show();
        comp.ResendDueAtLocal = futureLocal();
        await comp.SubmitResend();
        await flush();
        expect(changed).toHaveBeenCalledTimes(2);
        expect(comp.ResendDueAtLocal).toBe(futureLocal());
        expect(panel.ErrorMessage).not.toBe('');

        comp.RequestCancel(row);
        await flush();
        expect(changed).toHaveBeenCalledTimes(3);
        expect(el.querySelector('mj-alert')).not.toBeNull();
    });

    it('refuses to ask or send again for a team that is not active when hosted outside the panel', async () => {
        const askSpy = vi.spyOn(RequestVisitInterviewsOperation.prototype, 'Execute');
        const resendSpy = vi.spyOn(ResendVisitInterviewOperation.prototype, 'Execute');
        const row = makeInterview({ Label: 'Sent' });
        const fixture = TestBed.createComponent(VisitInterviewsComponent);
        const set = (name: string, value: unknown): void => fixture.componentRef.setInput(name, value);
        set('ReviewTeamID', 'TEAM-1');
        set('TeamStatus', 'Dissolved');
        set('ApplicationStatus', 'Site Visit');
        set('SiteVisitEnabled', true);
        set('CanManage', true);
        set('Topics', [makeTopic()]);
        set('Interviews', [row]);
        set('ActiveFormKey', 'ask:TEAM-1');
        fixture.detectChanges();
        const comp = fixture.componentInstance;
        const messages: string[] = [];
        comp.ResultMessage.subscribe((m) => {
            if (m) messages.push(m.Message);
        });
        comp.SelectedStandardID = 'STD-42';
        comp.DueAtLocal = futureLocal();
        comp.People[0].Name = 'Ben Cole';
        comp.People[0].Email = 'ben@example.test';
        await comp.SubmitAsk();
        set('ActiveFormKey', 'resend:INT-1');
        comp.ResendDueAtLocal = futureLocal();
        await comp.SubmitResend();
        expect(messages).toHaveLength(2);
        expect(askSpy).not.toHaveBeenCalled();
        expect(resendSpy).not.toHaveBeenCalled();
    });

    it('leaves resend due date empty when the existing due date is in the past', () => {
        vi.useFakeTimers();
        const { getInterviewsComp, show } = render({
            Interviews: [makeInterview({ Label: 'Did not take part', DueAt: '2020-01-01T12:00:00.000Z' })],
        });
        const comp = getInterviewsComp();
        comp.OpenResendForm(makeInterview({ Label: 'Did not take part', DueAt: '2020-01-01T12:00:00.000Z' }));
        show();
        vi.runAllTimers();
        expect(comp.ResendDueAtLocal).toBe('');
    });
});
