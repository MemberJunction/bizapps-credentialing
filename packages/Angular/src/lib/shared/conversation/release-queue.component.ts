import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJButtonDirective } from '@memberjunction/ng-ui-components';
import { DecideReleaseOperation, GetReleaseQueueOperation, type HeldMessageView, type ReleaseDecision } from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { MessageTime } from './conversation-model';
import { UUIDsEqual } from '@memberjunction/global';

/** One held message and what staff are deciding about it. */
interface QueueItem {
    Message: HeldMessageView;
    Mode: 'Idle' | 'Rewrite' | 'ConfirmDecline';
    Rewritten: string;
    Note: string;
    Busy: boolean;
    Error: string;
}

/**
 * The staff release queue of one organization (review plan Task 11, FR-10.3): every reviewer
 * message to an applicant still waiting. Release sends it as written, Rewrite sends staff's wording
 * instead, Decline (two steps) keeps it from the applicant. Whatever is sent reaches the applicant as
 * a message from `Staff`; the reviewer is never named to them.
 */
@Component({
    standalone: true,
    selector: 'bizapps-cred-release-queue',
    imports: [FormsModule, SharedGenericModule, MJButtonDirective],
    templateUrl: './release-queue.component.html',
    styleUrls: ['./release-queue.component.scss'],
})
export class ReleaseQueueComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _organizationID: string | null = null;

    /** Asks the screen to open an application's detail. */
    @Output() public OpenApplication = new EventEmitter<string>();

    @Input()
    public get AccreditingOrganizationID(): string | null {
        return this._organizationID;
    }
    public set AccreditingOrganizationID(value: string | null) {
        if (!UUIDsEqual(value, this._organizationID)) {
            this._organizationID = value;
            void this.Load();
        }
    }

    public Items: QueueItem[] = [];
    public IsLoading = false;
    public ErrorMessage = '';
    public readonly MessageTime = MessageTime;

    public async Load(): Promise<void> {
        if (this._organizationID == null) {
            this.Items = [];
            return;
        }
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.detectChanges();
        try {
            const result = await new GetReleaseQueueOperation().Execute({ AccreditingOrganizationID: this._organizationID }, { provider: this.ProviderToUse });
            if (!result.Success || result.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(result.ErrorMessage || 'The release queue could not be loaded.', 'load');
                return;
            }
            this.Items = result.Output.Held.map((m) => ({ Message: m, Mode: 'Idle', Rewritten: m.Body, Note: '', Busy: false, Error: '' }));
        } catch (err: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.detectChanges();
        }
    }

    public StartRewrite(item: QueueItem): void {
        item.Mode = 'Rewrite';
        item.Error = '';
    }

    public StartDecline(item: QueueItem): void {
        item.Mode = 'ConfirmDecline';
        item.Error = '';
    }

    public Cancel(item: QueueItem): void {
        item.Mode = 'Idle';
        item.Rewritten = item.Message.Body;
        item.Error = '';
    }

    public async Decide(item: QueueItem, decision: ReleaseDecision): Promise<void> {
        item.Busy = true;
        item.Error = '';
        this.cdr.detectChanges();
        try {
            const result = await new DecideReleaseOperation().Execute(
                {
                    ReviewMessageID: item.Message.MessageID,
                    Decision: decision,
                    RewrittenBody: decision === 'Rewritten' ? item.Rewritten : undefined,
                    Note: item.Note.trim() || undefined,
                },
                { provider: this.ProviderToUse },
            );
            if (!result.Success) {
                item.Error = ApplicantMessages.ForUser(result.ErrorMessage || 'The decision could not be saved.', 'save');
                return;
            }
            this.Items = this.Items.filter((i) => i !== item);
        } catch (err: unknown) {
            item.Error = ApplicantMessages.FromError(err, 'save');
        } finally {
            item.Busy = false;
            this.cdr.detectChanges();
        }
    }
}
