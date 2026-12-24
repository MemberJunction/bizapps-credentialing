import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartAssessmentOperation } from '@mj-biz-apps/credentialing-core';
import { AssessmentPanelComponent } from '../assessment-panel.component';

const URL_OK = 'https://api.example.test/interview?ct=secret';
type StartResult = Awaited<ReturnType<StartAssessmentOperation['Execute']>>;

let stopped: number;
let tab: Map<string, string>;
let microphone: () => Promise<{ getTracks: () => Array<{ stop: () => void }> }>;

function createPanel(standardID = 'std'): AssessmentPanelComponent {
    const cdr = { markForCheck: vi.fn(), detach: vi.fn(), detectChanges: vi.fn(), checkNoChanges: vi.fn(), reattach: vi.fn() };
    const injector = Injector.create({ providers: [
        { provide: ChangeDetectorRef, useValue: cdr },
        { provide: DomSanitizer, useValue: { bypassSecurityTrustResourceUrl: (url: string) => ({ trusted: url }) } },
    ] });
    const panel = runInInjectionContext(injector, () => new AssessmentPanelComponent());
    panel.ApplicationID = 'app';
    panel.StandardID = standardID;
    panel.Title = '2.2';
    panel.Session = 'Ready';
    return panel;
}

function answer(url: string) {
    const result = { Success: true, ResultCode: 'SUCCESS', Output: { Url: url, ExpiresAt: '2026-12-24T00:00:00.000Z', ReturnWithinMinutes: 10 } } as StartResult;
    return vi.spyOn(StartAssessmentOperation.prototype, 'Execute').mockResolvedValue(result);
}

beforeEach(() => {
    stopped = 0;
    tab = new Map();
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => tab.get(key) ?? null, setItem: (key: string, value: string) => { tab.set(key, value); } });
    microphone = async () => ({ getTracks: () => [{ stop: () => { stopped++; } }] });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => microphone() } });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('AssessmentPanelComponent', () => {
    it('opens the interview in the panel, and lets go of the microphone it tested', async () => {
        const start = answer(URL_OK);
        const panel = createPanel();
        await panel.Start();
        expect(start.mock.calls[0][0]).toEqual({ ApplicationID: 'app', StandardID: 'std', Continue: false });
        expect(panel.FrameUrl).toEqual({ trusted: URL_OK });
        expect(panel.ErrorMessage).toBe('');
        expect(stopped).toBe(1);
    });

    it('asks to continue the interview this tab opened last, also after a reload, and keeps no link', async () => {
        const start = answer(URL_OK);
        await createPanel().Start();
        await createPanel().Start();
        await createPanel('other').Start();
        await createPanel().Start();
        expect(start.mock.calls.map(([input]) => input.Continue)).toEqual([false, true, false, false]);
        expect([...tab.values()].join()).not.toContain('secret');
    });

    it('says how long the applicant has to come back, and offers to continue only what this tab opened', async () => {
        answer(URL_OK);
        const panel = createPanel();
        panel.Session = 'In Progress';
        expect(panel.Action.Label).toBe('Start interview');
        await panel.Start();
        expect(panel.ReturnWithinMinutes).toBe(10);
        expect(panel.Action.Label).toBe('Continue interview');
    });

    it('still starts when the browser refuses storage', async () => {
        const start = answer(URL_OK);
        const refuse = (): never => { throw new DOMException('x', 'SecurityError'); };
        vi.stubGlobal('sessionStorage', { getItem: refuse, setItem: refuse });
        const panel = createPanel();
        await panel.Start();
        expect(start.mock.calls[0][0].Continue).toBe(false);
        expect(panel.FrameUrl).not.toBeNull();
        expect(panel.ErrorMessage).toBe('');
    });

    it('makes one request for two quick clicks', async () => {
        const start = answer(URL_OK);
        const panel = createPanel();
        await Promise.all([panel.Start(), panel.Start()]);
        expect(start).toHaveBeenCalledTimes(1);
        expect(panel.IsStarting).toBe(false);
    });

    it.each([
        ['NotAllowedError', 'Your browser is blocking the microphone. Allow it for this site, then try again.'],
        ['NotFoundError', 'No microphone was found. Connect one, then try again.'],
        ['NotReadableError', 'The microphone could not be used. Close other apps that use it, then try again.'],
    ])('explains a %s before anything starts, so no attempt is used', async (name, message) => {
        const start = answer(URL_OK);
        microphone = async () => { throw new DOMException('x', name); };
        const panel = createPanel();
        await panel.Start();
        expect(panel.ErrorMessage).toBe(message);
        expect(start).not.toHaveBeenCalled();
        expect(panel.FrameUrl).toBeNull();
    });

    it('explains a browser with no microphone access at all', async () => {
        vi.stubGlobal('navigator', {});
        const panel = createPanel();
        await panel.Start();
        expect(panel.ErrorMessage).toBe('This browser cannot use a microphone on this page. Open it in a current browser over a secure (https) address.');
    });

    it('shows a refusal and opens nothing', async () => {
        const refused = { Success: false, ResultCode: 'REFUSED', ErrorMessage: 'You have finished this assessment. Staff are reviewing it.' } as StartResult;
        vi.spyOn(StartAssessmentOperation.prototype, 'Execute').mockResolvedValue(refused);
        const panel = createPanel();
        await panel.Start();
        expect(panel.ErrorMessage).toBe('You have finished this assessment. Staff are reviewing it.');
        expect(panel.FrameUrl).toBeNull();
    });

    it.each(['javascript:alert(1)', 'data:text/html,x', 'not a url'])('never puts %s in the panel', async (url) => {
        answer(url);
        const panel = createPanel();
        await panel.Start();
        expect(panel.FrameUrl).toBeNull();
        expect(panel.ErrorMessage).toBe('The interview could not be opened. Try again; if it keeps happening, tell the program\'s staff.');
    });

    it('asks before closing, then drops the link and tells the page once', async () => {
        answer(URL_OK);
        const panel = createPanel();
        const closed = vi.fn();
        panel.Closed.subscribe(closed);
        await panel.Start();
        panel.AskToClose();
        expect(panel.IsAskingToClose).toBe(true);
        expect(panel.FrameUrl).not.toBeNull();
        panel.KeepGoing();
        expect(panel.IsAskingToClose).toBe(false);
        panel.AskToClose();
        panel.Close();
        panel.Close();
        expect(panel.FrameUrl).toBeNull();
        expect(closed).toHaveBeenCalledTimes(1);
    });
});
