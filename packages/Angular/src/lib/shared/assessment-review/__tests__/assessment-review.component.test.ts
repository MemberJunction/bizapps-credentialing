// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Component } from '@angular/core';
import { TestBed, getTestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { MJGlobal } from '@memberjunction/global';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssessmentReviewComponent } from '../assessment-review.component';
import { ASSESSMENT_REVIEW_KEY, BaseAssessmentReviewPanel } from '../base-assessment-review-panel';

const TEMPLATE = resolve(dirname(fileURLToPath(import.meta.url)), '../assessment-review.component.html');

@Component({ standalone: true, selector: 'fake-review', template: 'Reviewing {{ Reference }}' })
class FakeReviewPanel extends BaseAssessmentReviewPanel {
    public static Last: FakeReviewPanel | null = null;
    public constructor() {
        super();
        FakeReviewPanel.Last = this;
    }
}

function render(): ComponentFixture<AssessmentReviewComponent> {
    const fixture = TestBed.createComponent(AssessmentReviewComponent);
    fixture.componentRef.setInput('Reference', 'review-1');
    fixture.componentRef.setInput('Title', '2.2');
    fixture.detectChanges();
    return fixture;
}

function press(fixture: ComponentFixture<AssessmentReviewComponent>, label: string): void {
    const element: HTMLElement = fixture.nativeElement;
    const button = Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
    if (button == null) {
        throw new Error(`No button "${label}"`);
    }
    button.click();
    fixture.detectChanges();
}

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
    FakeReviewPanel.Last = null;
    // No Angular compiler runs here: the template is read from its file.
    TestBed.overrideComponent(AssessmentReviewComponent, {
        set: { template: readFileSync(TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
    });
});
afterEach(() => { TestBed.resetTestingModule(); });

describe('AssessmentReviewComponent', () => {
    // First: the ClassFactory has no way to take a registration back.
    it('shows nothing when no assessment system is installed', () => {
        expect(render().nativeElement.textContent.trim()).toBe('');
    });

    describe('with an assessment system', () => {
        beforeAll(() => { MJGlobal.Instance.ClassFactory.Register(BaseAssessmentReviewPanel, FakeReviewPanel, ASSESSMENT_REVIEW_KEY); });

        it('opens the registered review with the reference', () => {
            const fixture = render();
            expect(FakeReviewPanel.Last).toBeNull();
            press(fixture, 'Review the interview');
            expect(fixture.nativeElement.querySelector('dialog').open).toBe(true);
            expect(fixture.nativeElement.textContent).toContain('Reviewing review-1');
        });

        it('says what to do when the review cannot be opened', () => {
            const fixture = render();
            press(fixture, 'Review the interview');
            FakeReviewPanel.Last?.Failed.emit();
            fixture.detectChanges();
            expect(fixture.componentInstance.ErrorMessage).toBe('The interview could not be opened. Ask an administrator for access to interview results.');
        });

        it('removes the review and tells the page when staff are done, and opens clean again', () => {
            const fixture = render();
            const closed = vi.fn();
            fixture.componentInstance.Closed.subscribe(closed);
            press(fixture, 'Review the interview');
            FakeReviewPanel.Last?.Failed.emit();
            press(fixture, 'Done');
            expect(closed).toHaveBeenCalledTimes(1);
            expect(fixture.nativeElement.textContent).not.toContain('Reviewing');
            press(fixture, 'Review the interview');
            expect(fixture.componentInstance.ErrorMessage).toBe('');
        });

        it.each(['closed', 'taken off the page'])('Escape reaches only the review while it is open, wherever the keyboard is, and the page once it is %s', (end) => {
            const page = vi.fn();
            document.addEventListener('keydown', page);
            const escape = (): boolean => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            const fixture = render();
            press(fixture, 'Review the interview');
            escape(); // Recording a decision removes the button that had the keyboard: the page body has it now.
            expect(page).not.toHaveBeenCalled();
            if (end === 'closed') {
                press(fixture, 'Done');
            } else {
                fixture.destroy();
            }
            escape();
            expect(page).toHaveBeenCalledTimes(1);
            document.removeEventListener('keydown', page);
        });
    });
});
