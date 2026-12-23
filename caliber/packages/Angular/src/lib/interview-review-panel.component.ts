import { Component, ViewChild } from '@angular/core';
import { RegisterClass } from '@memberjunction/global';
import { AssessmentReviewComponent } from '@mj-biz-apps/caliber-ng';
import { ASSESSMENT_REVIEW_KEY, BaseAssessmentReviewPanel } from '@mj-biz-apps/credentialing-ng';

/**
 * Caliber's review of one interview, inside the Credentialing application. A decision made here reaches the standard
 * through this add-on's `CredentialingReviewAdvanceDriver`. The outcome form is hidden: Credentialing keeps its own
 * decision and appeal records.
 */
@RegisterClass(BaseAssessmentReviewPanel, ASSESSMENT_REVIEW_KEY)
@Component({
    standalone: true,
    selector: 'credentialing-interview-review',
    imports: [AssessmentReviewComponent],
    template: '<caliber-assessment-review [assessmentId]="Reference" (loaded)="OnLoaded()"></caliber-assessment-review>',
    // !important: Caliber's page sets the form's display with a more specific rule.
    styles: [':host ::ng-deep caliber-outcome-capture { display: none !important; }'],
})
export class InterviewReviewPanelComponent extends BaseAssessmentReviewPanel {
    @ViewChild(AssessmentReviewComponent) public Review?: Pick<AssessmentReviewComponent, 'data' | 'error'>;

    /** The review reports every read this way, failed ones included. Once it is on screen it shows its own errors. */
    public OnLoaded(): void {
        if (this.Review?.data() == null && this.Review?.error() != null) {
            this.Failed.emit();
        }
    }
}
