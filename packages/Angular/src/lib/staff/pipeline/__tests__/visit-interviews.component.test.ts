// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CancelVisitInterviewOperation,
    RequestVisitInterviewsOperation,
    ResendVisitInterviewOperation,
    type VisitInterviewLabel,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';
import { VisitInterviewsComponent } from '../visit-interviews.component';

const TEMPLATE = resolve(dirname(fileURLToPath(import.meta.url)), '../visit-interviews.component.html');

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

describe('VisitInterviewsComponent', () => {
    beforeAll(() => {
        try {
            getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
        } catch {
            // Already initialized in this worker.
        }
    });

    beforeEach(() => {
        TestBed.overrideComponent(VisitInterviewsComponent, {
            set: { template: readFileSync(TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
        });
    });

    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    function render(inputs: {
        ReviewTeamID?: string;
        Interviews?: readonly VisitInterviewView[];
        Topics?: readonly VisitInterviewTopic[];
        CanManage?: boolean;
        Busy?: boolean;
    } = {}) {
        const fixture = TestBed.createComponent(VisitInterviewsComponent);
        fixture.componentRef.setInput('ReviewTeamID', inputs.ReviewTeamID ?? 'TEAM-1');
        fixture.componentRef.setInput('Interviews', inputs.Interviews ?? []);
        fixture.componentRef.setInput('Topics', inputs.Topics ?? [makeTopic()]);
        fixture.componentRef.setInput('CanManage', inputs.CanManage ?? true);
        if (inputs.Busy !== undefined) {
            fixture.componentRef.setInput('Busy', inputs.Busy);
        }
        fixture.detectChanges();
        document.body.append(fixture.nativeElement);
        const show = (): void => {
            fixture.changeDetectorRef.markForCheck();
            fixture.detectChanges();
        };
        return { fixture, comp: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, show };
    }

    it('hides "Interview staff" when there are no topics', () => {
        const { el } = render({ Topics: [], Interviews: [makeInterview()] });
        expect(el.textContent).not.toContain('Interview staff');
        expect(el.textContent).toContain('4.2');
        expect(el.textContent).not.toContain('Send again');
        expect(el.textContent).toContain('Cancel');
    });

    it('adds and removes people, moves focus properly, and keeps screen-reader labels with person numbers', async () => {
        const { comp, el, show } = render();
        const openBtn = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Interview staff')!;
        openBtn.click();
        show();
        await Promise.resolve();

        expect(el.textContent).toContain(
            'Each person gets an email with a link that works until the due date. They need no account.',
        );
        expect(el.textContent).toContain(comp.TimeZoneName);
        expect(el.textContent).toContain('Person 1 name');
        expect(el.textContent).toContain('Person 1 job (optional)');
        expect(el.textContent).toContain('Person 1 email');

        const removeFirst = el.querySelector<HTMLButtonElement>('button[aria-label="Remove person 1"]')!;
        expect(removeFirst.disabled).toBe(true);

        const addBtn = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Add person')!;
        addBtn.click();
        show();
        await Promise.resolve();

        expect(comp.People.length).toBe(2);
        expect(el.textContent).toContain('Person 2 name');
        const nameInputs = el.querySelectorAll<HTMLInputElement>('input[data-role="person-name"]');
        expect(document.activeElement).toBe(nameInputs[1]);

        const removeSecond = el.querySelector<HTMLButtonElement>('button[aria-label="Remove person 2"]')!;
        removeSecond.click();
        show();
        await Promise.resolve();

        expect(comp.People.length).toBe(1);
        const remainingNames = el.querySelectorAll<HTMLInputElement>('input[data-role="person-name"]');
        expect(document.activeElement).toBe(remainingNames[0]);
    });

    it('sends DueAt as an ISO moment converted from local time and reports partial send failures', async () => {
        const spy = vi.spyOn(RequestVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Interviews: [
                    { SiteVisitInterviewID: 'I1', Sent: true },
                    { SiteVisitInterviewID: 'I2', Sent: false },
                ],
            },
        });
        const { comp, el, show } = render();
        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        comp.OpenAskForm();
        show();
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
        expect(comp.AskFormOpen).toBe(false);
        expect(el.textContent).toContain('1 of 2 emails could not be sent. Use Send again on those people.');
    });

    it('shows the server refusal as-is and keeps everything typed', async () => {
        vi.spyOn(RequestVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Rosa Diaz has already been asked about this standard. Use Ask again.',
        });
        const { comp, el, show } = render();
        comp.OpenAskForm();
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
        expect(asha.textContent).toContain('Cancel');
        expect(ben.textContent).toContain('Sending');
        expect(ben.querySelectorAll('button').length).toBe(0);
    });

    it('asks before cancelling or sending again when In progress or Status unavailable, with Keep the interview', async () => {
        const cancelSpy = vi.spyOn(CancelVisitInterviewOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Status: 'Cancelled', LinkOff: false },
        });
        const resendSpy = vi.spyOn(ResendVisitInterviewOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Sent: false },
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
            const { comp, el, show, fixture } = render({
                Interviews: [makeInterview({ Label: c.label })],
            });
            const row = makeInterview({ Label: c.label });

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

    it('leaves resend due date empty when the existing due date is in the past', () => {
        const { comp, show } = render({
            Interviews: [makeInterview({ Label: 'Did not take part', DueAt: '2020-01-01T12:00:00.000Z' })],
        });
        comp.OpenResendForm(makeInterview({ Label: 'Did not take part', DueAt: '2020-01-01T12:00:00.000Z' }));
        show();
        expect(comp.ResendDueAtLocal).toBe('');
    });

    it('disables controls when external Busy is true and keeps errors visible until dismissed', () => {
        const { comp, el, show } = render({
            Busy: true,
            Interviews: [makeInterview({ Label: 'Sent' })],
        });
        for (const btn of Array.from(el.querySelectorAll('button'))) {
            expect(btn.disabled).toBe(true);
        }

        comp.ErrorMessage = 'Something went wrong.';
        show();
        expect(el.textContent).toContain('Something went wrong.');
        comp.DismissError();
        show();
        expect(el.textContent).not.toContain('Something went wrong.');
    });
});
