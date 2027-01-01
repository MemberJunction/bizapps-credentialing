// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, expect, it, vi, type Mock } from 'vitest';
import { StartAssessmentOperation } from '@mj-biz-apps/credentialing-core';
import { AssessmentPanelComponent } from '../assessment-panel.component';

const TEMPLATE = resolve(dirname(fileURLToPath(import.meta.url)), '../assessment-panel.component.html');

beforeAll(() => {
    getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void { this.open = true; };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement): void {
        this.open = false;
        this.dispatchEvent(new Event('close'));
    };
});

beforeEach(() => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } });
    type StartResult = Awaited<ReturnType<StartAssessmentOperation['Execute']>>;
    vi.spyOn(StartAssessmentOperation.prototype, 'Execute').mockResolvedValue(
        { Success: true, ResultCode: 'SUCCESS', Output: { Url: 'https://api.example.test/interview', ExpiresAt: '2026-12-24T00:00:00.000Z' } } as StartResult,
    );
    // No Angular compiler runs here: the template is read from its file.
    TestBed.overrideComponent(AssessmentPanelComponent, {
        set: { template: readFileSync(TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
    });
});
afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

interface OpenPanel {
    Element: HTMLElement;
    Closed: Mock;
    Start: () => Promise<void>;
    Show: () => void;
}

function render(): OpenPanel {
    const fixture = TestBed.createComponent(AssessmentPanelComponent);
    fixture.componentRef.setInput('ApplicationID', 'app');
    fixture.componentRef.setInput('StandardID', 'std');
    fixture.componentRef.setInput('Title', '2.2');
    fixture.componentRef.setInput('Session', 'Ready');
    fixture.detectChanges();
    const closed = vi.fn();
    fixture.componentInstance.Closed.subscribe(closed);
    const show = (): void => { fixture.changeDetectorRef.markForCheck(); fixture.detectChanges(); };
    return { Element: fixture.nativeElement, Closed: closed, Show: show, Start: async () => { await fixture.componentInstance.Start(); show(); } };
}

it('ends the interview when the browser closes the dialog itself, as it does on a second Escape, and can start again', async () => {
    const panel = render();
    await panel.Start();
    const dialog = panel.Element.querySelector('dialog');
    expect(panel.Element.querySelector('iframe')).not.toBeNull();
    dialog?.close();
    panel.Show();
    expect(panel.Element.querySelector('iframe')).toBeNull();
    expect(panel.Closed).toHaveBeenCalledTimes(1);

    await panel.Start();
    expect(dialog?.open).toBe(true);
    expect(panel.Element.querySelector('iframe')).not.toBeNull();
});

it('keeps the keyboard in the heading when Escape asks to close, and after Stay', async () => {
    const panel = render();
    document.body.append(panel.Element);
    await panel.Start();
    panel.Element.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }));
    panel.Show();
    expect(document.activeElement?.textContent?.trim()).toBe('Stay');
    panel.Element.querySelector<HTMLButtonElement>('header button')?.click();
    panel.Show();
    expect(document.activeElement?.textContent?.trim()).toBe('Close');
    panel.Element.remove();
});

it('gives the keyboard back to the button that opened the interview', async () => {
    const panel = render();
    document.body.append(panel.Element);
    const button = panel.Element.querySelector('button');
    button?.focus();
    await panel.Start();
    button?.blur(); // A browser drops the focus of a button that gets disabled; jsdom does not.
    panel.Element.querySelector('dialog')?.close();
    panel.Show();
    expect(document.activeElement).toBe(button);
    panel.Element.remove();
});
