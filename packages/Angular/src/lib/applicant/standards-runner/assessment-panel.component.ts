/**
 * Takes an online assessment without leaving the application.
 *
 * The assessment runs in an iframe under its own invitation, so the applicant's sign-in to this app is untouched.
 * The link the server returns carries a credential: it lives only in {@link AssessmentPanelComponent.FrameUrl} while
 * the panel is open.
 */
import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, Output, ViewChild, inject } from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { LogError } from '@memberjunction/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import { StartAssessmentOperation, type AssessmentSessionState } from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../shared/applicant-messages';
import { AssessmentAction } from './runner-model';

const OPEN_FAILED_MESSAGE = 'The interview could not be opened. Try again; if it keeps happening, tell the program\'s staff.';
const NO_MICROPHONE_ACCESS_MESSAGE = 'This browser cannot use a microphone on this page. Open it in a current browser over a secure (https) address.';

function microphoneMessage(error: unknown): string {
    switch (error instanceof DOMException ? error.name : '') {
        case 'NotAllowedError':
            return 'Your browser is blocking the microphone. Allow it for this site, then try again.';
        case 'NotFoundError':
            return 'No microphone was found. Connect one, then try again.';
        default:
            return 'The microphone could not be used. Close other apps that use it, then try again.';
    }
}

/** The assessment this tab opened last. A tab can return to that one only; the value is no link and no credential. */
const LAST_OPENED_KEY = 'credentialing.last-assessment';

function lastOpened(): string | null {
    try {
        return sessionStorage.getItem(LAST_OPENED_KEY);
    } catch {
        return null; // Storage is off: the applicant gets a new link instead.
    }
}

function rememberOpened(assessment: string): void {
    try {
        sessionStorage.setItem(LAST_OPENED_KEY, assessment);
    } catch {
        // Storage is off: nothing to remember.
    }
}

function isWebAddress(address: string): boolean {
    try {
        return ['http:', 'https:'].includes(new URL(address).protocol);
    } catch {
        return false;
    }
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-assessment-panel',
    imports: [MJAlertComponent, MJButtonDirective],
    templateUrl: './assessment-panel.component.html',
    styleUrls: ['../../shared/assessment-review/assessment-dialog.scss'],
})
export class AssessmentPanelComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly sanitizer = inject(DomSanitizer);

    @ViewChild('panel') public PanelRef?: ElementRef<HTMLDialogElement>;
    @ViewChild('opener', { read: ElementRef }) public OpenerRef?: ElementRef<HTMLButtonElement>;

    /** The heading's first button. Asking to close replaces it, so the keyboard moves to the new one. */
    @ViewChild('heading', { read: ElementRef }) public set HeadingButton(button: ElementRef<HTMLButtonElement> | undefined) {
        if (this.FrameUrl != null) {
            button?.nativeElement.focus();
        }
    }

    @Input({ required: true }) public ApplicationID!: string;
    @Input({ required: true }) public StandardID!: string;
    /** Names the assessment in the panel's heading: the standard's code. */
    @Input({ required: true }) public Title!: string;
    @Input({ required: true }) public Session!: AssessmentSessionState | null;

    /** The applicant closed the panel; the application may have changed. */
    @Output() public readonly Closed = new EventEmitter<void>();

    public FrameUrl: SafeResourceUrl | null = null;
    public IsStarting = false;
    public IsAskingToClose = false;
    public ErrorMessage = '';
    /** How long the applicant can come back after closing; set while the panel is open. */
    public ReturnWithinMinutes: number | null = null;

    public get Action(): ReturnType<typeof AssessmentAction> {
        return AssessmentAction(this.Session, lastOpened() === this.assessmentKey);
    }

    public async Start(): Promise<void> {
        if (this.IsStarting || this.FrameUrl != null) {
            return;
        }
        this.IsStarting = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            this.ErrorMessage = (await this.checkMicrophone()) ?? (await this.open()) ?? '';
        } catch (error: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(error, 'load');
        } finally {
            this.IsStarting = false;
            this.cdr.markForCheck();
        }
    }

    /** Closing asks first: the interview may be in progress. */
    public AskToClose(event?: Event): void {
        event?.preventDefault();
        this.IsAskingToClose = true;
        this.cdr.markForCheck();
    }

    public KeepGoing(): void {
        this.IsAskingToClose = false;
        this.cdr.markForCheck();
    }

    /** Also runs when the browser closes the dialog itself: a second Escape cannot be stopped. */
    public Close(): void {
        if (this.FrameUrl == null) {
            return;
        }
        this.FrameUrl = null;
        this.IsAskingToClose = false;
        this.PanelRef?.nativeElement.close();
        // The button was disabled while the interview opened, so the browser has nothing to give the keyboard back to.
        this.OpenerRef?.nativeElement.focus();
        this.Closed.emit();
        this.cdr.markForCheck();
    }

    /**
     * Asks for the microphone before the interview starts. A blocked one would otherwise fail inside the interview,
     * whose message does not say why. Returns what to tell the applicant, or null when it works.
     */
    private async checkMicrophone(): Promise<string | null> {
        if (navigator.mediaDevices?.getUserMedia == null) {
            return NO_MICROPHONE_ACCESS_MESSAGE;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((track) => track.stop());
            return null;
        } catch (error: unknown) {
            return microphoneMessage(error);
        }
    }

    private get assessmentKey(): string {
        return [this.ProviderToUse?.CurrentUser?.ID, this.ApplicationID, this.StandardID].join('|').toLowerCase();
    }

    /** Asks the server for the link and shows it. Returns what to tell the applicant, or null when it opened. */
    private async open(): Promise<string | null> {
        const result = await new StartAssessmentOperation().Execute(
            { ApplicationID: this.ApplicationID, StandardID: this.StandardID, Continue: lastOpened() === this.assessmentKey },
            { provider: this.ProviderToUse },
        );
        if (!result.Success || result.Output == null) {
            return ApplicantMessages.ForUser(result.ErrorMessage || OPEN_FAILED_MESSAGE, 'load');
        }
        if (!isWebAddress(result.Output.Url)) {
            // The address itself is never logged: it carries a credential.
            LogError(`The assessment link for standard ${this.StandardID} is not a web address.`);
            return OPEN_FAILED_MESSAGE;
        }
        this.FrameUrl = this.sanitizer.bypassSecurityTrustResourceUrl(result.Output.Url);
        this.ReturnWithinMinutes = result.Output.ReturnWithinMinutes;
        this.PanelRef?.nativeElement.showModal();
        rememberOpened(this.assessmentKey);
        return null;
    }
}
