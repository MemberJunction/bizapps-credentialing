import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { RegisterClass } from '@memberjunction/global';
import { AssessmentReviewComponent } from '@mj-biz-apps/caliber-ng';
import { ASSESSMENT_REVIEW_KEY, BaseAssessmentReviewPanel } from '@mj-biz-apps/credentialing-ng';

type ReviewTab = Parameters<AssessmentReviewComponent['setTab']>[0];

/** The interviewer's own instructions. They are not evidence about the applicant, so staff do not get this tab. */
const HIDDEN_TAB: ReviewTab = 'prompt';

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
    template: `<caliber-assessment-review [assessmentId]="Reference" (loaded)="OnLoaded()" (tabChange)="OnTab($event)"></caliber-assessment-review>`,
    styles: [`
        /* !important: Caliber's page sets the form's display with a more specific rule. */
        :host ::ng-deep caliber-outcome-capture,
        :host ::ng-deep #review-tab-prompt { display: none !important; }

        /* Caliber's notice names itself. The reader needs the fact, and where the quotes are. */
        :host ::ng-deep .transcript__empty--unavailable > span { display: none; }
        :host ::ng-deep .transcript__empty--unavailable::after {
            content: 'The full transcript cannot be shown here. The quotes the score is based on are listed on this page.';
        }
    `],
})
export class InterviewReviewPanelComponent extends BaseAssessmentReviewPanel {
    @ViewChild(AssessmentReviewComponent) public Review?: Pick<AssessmentReviewComponent, 'data' | 'error' | 'tabs' | 'setTab'>;

    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private tab = 'summary';

    /** The arrow keys walk Caliber's whole tab list, the hidden tab included. Carry on to the tab after it. */
    public OnTab(tab: string): void {
        if (tab !== HIDDEN_TAB) {
            this.tab = tab;
            return;
        }
        const shown = (this.Review?.tabs() ?? []).filter(t => t.key !== HIDDEN_TAB);
        const last = shown.at(-1);
        const next = last?.key === this.tab ? shown[0] : last;
        if (next) {
            this.Review?.setTab(next.key);
            this.host.nativeElement.querySelector<HTMLElement>(`#review-tab-${next.key}`)?.focus();
        }
    }

    /** The review reports every read this way, failed ones included. Once it is on screen it shows its own errors. */
    public OnLoaded(): void {
        if (this.Review?.data() == null && this.Review?.error() != null) {
            this.Failed.emit();
        }
    }
}
