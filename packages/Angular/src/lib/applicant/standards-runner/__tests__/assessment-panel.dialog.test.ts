// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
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

it('ends the interview when the browser closes the dialog itself, as it does on a second Escape, and can start again', async () => {
    const fixture = TestBed.createComponent(AssessmentPanelComponent);
    fixture.componentRef.setInput('ApplicationID', 'app');
    fixture.componentRef.setInput('StandardID', 'std');
    fixture.componentRef.setInput('Title', '2.2');
    fixture.componentRef.setInput('Session', 'Ready');
    fixture.detectChanges();
    const closed = vi.fn();
    fixture.componentInstance.Closed.subscribe(closed);
    const element: HTMLElement = fixture.nativeElement;
    const start = async (): Promise<void> => {
        await fixture.componentInstance.Start();
        fixture.changeDetectorRef.markForCheck();
        fixture.detectChanges();
    };

    await start();
    const dialog = element.querySelector('dialog');
    expect(element.querySelector('iframe')).not.toBeNull();
    dialog?.close();
    fixture.detectChanges();
    expect(element.querySelector('iframe')).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);

    await start();
    expect(dialog?.open).toBe(true);
    expect(element.querySelector('iframe')).not.toBeNull();
});
