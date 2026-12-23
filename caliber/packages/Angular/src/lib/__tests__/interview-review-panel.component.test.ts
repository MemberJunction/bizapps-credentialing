import '@angular/compiler';
import { Component, EventEmitter, Injector, runInInjectionContext } from '@angular/core';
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

function panel(data: object | null, error: string | null) {
    const component = runInInjectionContext(Injector.create({ providers: [] }), () => new InterviewReviewPanelComponent());
    const failed = vi.fn();
    component.Failed.subscribe(failed);
    component.Review = { data: () => data, error: () => error };
    component.OnLoaded();
    return failed;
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
});
