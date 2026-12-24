/**
 * The docket's executive sign-off panel (FR-11.5, review plan Task 14): the letter as it will print,
 * above the signature block the server stamps, with `Sign and issue — as {name}, {title}` and
 * `Return to staff` (a note is required). Shown only to the active signatory while the decision
 * awaits sign-off (`DocketSummary.Signing`).
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJDialogActionsComponent, MJDialogComponent } from '@memberjunction/ng-ui-components';
import { ReturnToStaffOperation, SignDecisionOperation, type DocketSigningView } from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { SignButtonLabel, SignedNotice } from './sign-panel-model';


@Component({
    standalone: true,
    selector: 'bizapps-cred-sign-panel',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective, MJDialogComponent, MJDialogActionsComponent],
    templateUrl: './sign-panel.component.html',
    styleUrls: ['./sign-panel.component.scss'],
})
export class SignPanelComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);

    @Input() public Signing: DocketSigningView | null = null;
    /** Emitted with a sentence after a signature or a return, so the docket reloads. */
    @Output() public Done = new EventEmitter<string>();

    public Busy: 'sign' | 'return' | null = null;
    public ErrorMessage = '';
    public ConfirmOpen = false;
    public ReturnOpen = false;
    public ReturnNote = '';

    public get SignLabel(): string {
        return this.Signing != null ? SignButtonLabel(this.Signing) : '';
    }

    public OpenConfirm(): void {
        this.ErrorMessage = '';
        this.ConfirmOpen = true;
        this.cdr.detectChanges();
    }

    public CloseDialogs(): void {
        if (this.Busy != null) {
            return;
        }
        this.ConfirmOpen = false;
        this.ReturnOpen = false;
        this.cdr.detectChanges();
    }

    public OpenReturn(): void {
        this.ErrorMessage = '';
        this.ReturnNote = '';
        this.ReturnOpen = true;
        this.cdr.detectChanges();
    }

    public async Sign(): Promise<void> {
        const signing = this.Signing;
        if (signing == null || this.Busy != null) {
            return;
        }
        await this.run('sign', async () => {
            const res = await new SignDecisionOperation().Execute({ DecisionID: signing.DecisionID }, { provider: this.ProviderToUse });
            if (!res.Success || res.Output == null) {
                throw new Error(res.ErrorMessage || 'The decision could not be signed.');
            }
            this.ConfirmOpen = false;
            this.Done.emit(SignedNotice(res.Output));
        });
    }

    public async Return(): Promise<void> {
        const signing = this.Signing;
        if (signing == null || this.Busy != null) {
            return;
        }
        if (this.ReturnNote.trim().length === 0) {
            this.ErrorMessage = 'Say what staff should change before you return this decision.';
            this.cdr.detectChanges();
            return;
        }
        await this.run('return', async () => {
            const res = await new ReturnToStaffOperation().Execute({ DecisionID: signing.DecisionID, Note: this.ReturnNote.trim() }, { provider: this.ProviderToUse });
            if (!res.Success) {
                throw new Error(res.ErrorMessage || 'The decision could not be returned.');
            }
            this.ReturnOpen = false;
            this.Done.emit('Returned to staff with your note.');
        });
    }

    private async run(kind: 'sign' | 'return', work: () => Promise<void>): Promise<void> {
        this.Busy = kind;
        this.ErrorMessage = '';
        this.cdr.detectChanges();
        try {
            await work();
        } catch (err: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.Busy = null;
            this.cdr.detectChanges();
        }
    }
}
