import '@angular/compiler';
import { Component, ElementRef, EventEmitter, Injector, runInInjectionContext } from '@angular/core';
import { MJGlobal } from '@memberjunction/global';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@mj-biz-apps/caliber-ng', () => {
    @Component({ standalone: true, selector: 'caliber-assessment-review', template: '' })
    class AssessmentReviewComponent {}
    return { AssessmentReviewComponent };
});
// The whole client package would load Explorer; the build checks the panel against the real base class.
vi.mock('@mj-biz-apps/credentialing-ng', () => {
    abstract class BaseAssessmentReviewPanel {
        public Reference = '';
        public readonly Failed = new EventEmitter<void>();
    }
    return { ASSESSMENT_REVIEW_KEY: 'Assessment Review', BaseAssessmentReviewPanel };
});

const { ASSESSMENT_REVIEW_KEY, BaseAssessmentReviewPanel } = await import('@mj-biz-apps/credentialing-ng');
const { InterviewReviewPanelComponent } = await import('../interview-review-panel.component');

type Panel = InstanceType<typeof InterviewReviewPanelComponent>;
type Review = NonNullable<Panel['Review']>;

function create(review: Partial<Review>, host: Partial<HTMLElement> = {}): Panel {
    const injector = Injector.create({ providers: [{ provide: ElementRef, useValue: new ElementRef(host) }] });
    const component = runInInjectionContext(injector, () => new InterviewReviewPanelComponent());
    component.Review = review as Review;
    return component;
}

function panel(data: object | null, error: string | null) {
    const component = create({ data: (() => data) as Review['data'], error: (() => error) as Review['error'] });
    const failed = vi.fn();
    component.Failed.subscribe(failed);
    component.OnLoaded();
    return failed;
}

/** The review's own tab strip, down to what the panel uses: it moves, then says where to. */
function tabbedPanel() {
    const focus = vi.fn();
    const querySelector = vi.fn((_selector: string) => ({ focus }));
    const setTab = vi.fn((tab: string) => component.OnTab(tab));
    const tabs = () => ['summary', 'evidence', 'criteria', 'integrity', 'narrative', 'prompt'].map(key => ({ key, label: key, icon: '' }));
    const component = create({ tabs: tabs as Review['tabs'], setTab: setTab as Review['setTab'] },
        { querySelector: querySelector as unknown as HTMLElement['querySelector'] });
    return { component, setTab, querySelector, focus };
}

describe('InterviewReviewPanelComponent', () => {
    it('is what Credentialing finds when staff open an interview', () => {
        expect(MJGlobal.Instance.ClassFactory.GetRegistration(BaseAssessmentReviewPanel, ASSESSMENT_REVIEW_KEY)?.SubClass).toBe(InterviewReviewPanelComponent);
    });

    it('reports an interview that did not open', () => {
        expect(panel(null, 'Access denied')).toHaveBeenCalledTimes(1);
    });

    it('leaves a loaded interview on screen, also when reading it again after a decision fails', () => {
        expect(panel({}, null)).not.toHaveBeenCalled();
        expect(panel({}, 'timeout')).not.toHaveBeenCalled();
    });

    it('leaves a tab staff may read alone', () => {
        const { component, setTab } = tabbedPanel();
        component.OnTab('evidence');
        expect(setTab).not.toHaveBeenCalled();
    });

    it.each([['criteria', 'narrative'], ['summary', 'narrative'], ['narrative', 'summary']])(
        'the arrow keys never stop on the hidden instructions tab: from %s they reach %s', (from, to) => {
            const { component, setTab, querySelector, focus } = tabbedPanel();
            component.OnTab(from);
            component.OnTab('prompt');
            expect(setTab.mock.calls).toEqual([[to]]);
            expect(querySelector).toHaveBeenCalledWith(`#review-tab-${to}`);
            expect(focus).toHaveBeenCalledTimes(1);
        });
});
