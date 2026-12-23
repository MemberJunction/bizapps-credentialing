import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, Output, ViewChild, ViewContainerRef, inject, type Type } from '@angular/core';
import { LogError } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import { ASSESSMENT_REVIEW_KEY, BaseAssessmentReviewPanel } from './base-assessment-review-panel';

const OPEN_FAILED_MESSAGE = 'The interview could not be opened. Ask an administrator for access to interview results.';

/** Opens a finished assessment over the application, for staff to read and decide. Shows nothing when no add-on can. */
@Component({
    standalone: true,
    selector: 'bizapps-cred-assessment-review',
    imports: [MJAlertComponent, MJButtonDirective],
    templateUrl: './assessment-review.component.html',
    styleUrls: ['./assessment-dialog.scss'],
})
export class AssessmentReviewComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly panelClass: Type<BaseAssessmentReviewPanel> | null =
        MJGlobal.Instance.ClassFactory.GetRegistration(BaseAssessmentReviewPanel, ASSESSMENT_REVIEW_KEY)?.SubClass ?? null;

    @ViewChild('panel') public PanelRef?: ElementRef<HTMLDialogElement>;
    @ViewChild('review', { read: ViewContainerRef }) public ReviewRef?: ViewContainerRef;

    @Input({ required: true }) public Reference!: string;
    /** Names the assessment in the heading: the standard's code. */
    @Input({ required: true }) public Title!: string;

    /** Staff are done; a decision may have been recorded. */
    @Output() public readonly Closed = new EventEmitter<void>();

    public readonly IsAvailable = this.panelClass != null;
    public ErrorMessage = '';

    public Open(): void {
        if (this.panelClass == null || this.ReviewRef == null || this.ReviewRef.length > 0) {
            return;
        }
        this.ErrorMessage = '';
        this.PanelRef?.nativeElement.showModal();
        try {
            const panel = this.ReviewRef.createComponent(this.panelClass);
            panel.setInput('Reference', this.Reference);
            panel.setInput('Provider', this.ProviderToUse);
            panel.instance.Failed.subscribe(() => this.fail());
        } catch (error: unknown) {
            LogError(`Opening the assessment review failed: ${error instanceof Error ? error.message : String(error)}`);
            this.fail();
        }
    }

    /** Runs however the dialog closed: Done or Escape. */
    public OnClosed(): void {
        this.ReviewRef?.clear();
        this.Closed.emit();
    }

    private fail(): void {
        this.ErrorMessage = OPEN_FAILED_MESSAGE;
        this.cdr.markForCheck();
    }
}
