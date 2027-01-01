import { Directive, EventEmitter, Input, Output } from '@angular/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';

export const ASSESSMENT_REVIEW_KEY = 'Assessment Review';

/**
 * Shows staff one finished online assessment and lets them decide it. The add-on that runs the assessments registers
 * its component with `@RegisterClass(BaseAssessmentReviewPanel, ASSESSMENT_REVIEW_KEY)`; the decision is recorded by
 * that add-on's server, through Credentialing's own result.
 */
@Directive()
export abstract class BaseAssessmentReviewPanel extends BaseAngularComponent {
    /** The finished assessment, as the add-on's server named it. */
    @Input({ required: true }) public Reference!: string;

    /** The assessment could not be opened. */
    @Output() public readonly Failed = new EventEmitter<void>();
}
