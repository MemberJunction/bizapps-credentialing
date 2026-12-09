import { ChangeDetectorRef, Component, Input, inject, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    GetConversationOperation,
    PostMessageOperation,
    type ConversationComposer,
    type MessageChannel,
    type MessageLane,
    type MessageView,
} from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import {
    AgentsFor,
    BuildPostInput,
    ChannelLabel,
    CollapsedSummary,
    DefaultChannel,
    DefaultLane,
    LaneLabel,
    MessageTime,
    ReleaseBadge,
    type ConversationDraft,
} from './conversation-model';
import { UUIDsEqual } from '@memberjunction/global';

/**
 * One conversation of an application — the application's own (`StandardID` null) or one standard's
 * (review plan Task 11, FR-4.15, FR-10.1–10.6). It shows exactly what `Credentialing.GetConversation`
 * returns for the signed-in user (the server decides lanes, labels and release states) and a composer
 * offering only what the user may write. Starts collapsed with a count; loads on first open.
 */
@Component({
    standalone: true,
    selector: 'bizapps-cred-conversation',
    imports: [FormsModule, SharedGenericModule, MJButtonDirective],
    templateUrl: './conversation.component.html',
    styleUrls: ['./conversation.component.scss'],
})
export class ConversationComponent extends BaseAngularComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private _applicationID: string | null = null;
    private _standardID: string | null = null;

    /** The heading of the collapsed conversation. */
    @Input() public Title = 'Conversation';
    /** The count to show while collapsed (from the screen's own read model). */
    @Input() public Count = 0;
    /** Opens expanded (a screen with nothing else to show). */
    @Input() public StartOpen = false;

    @Input()
    public get ApplicationID(): string | null {
        return this._applicationID;
    }
    public set ApplicationID(value: string | null) {
        if (!UUIDsEqual(value, this._applicationID)) {
            this._applicationID = value;
            this.reset();
        }
    }

    @Input()
    public get StandardID(): string | null {
        return this._standardID;
    }
    public set StandardID(value: string | null) {
        if (!UUIDsEqual(value, this._standardID)) {
            this._standardID = value;
            this.reset();
        }
    }

    public IsOpen = false;
    public IsLoading = false;
    public IsSending = false;
    public Loaded = false;
    public ErrorMessage = '';
    public SendError = '';
    public Messages: MessageView[] = [];
    public Composer: ConversationComposer | null = null;
    public Draft: ConversationDraft = { Body: '', Lane: null, Channel: null, IsForCommittee: false, ReviewerNumbers: [], Agents: [] };

    public readonly LaneLabel = LaneLabel;
    public readonly ChannelLabel = ChannelLabel;
    public readonly ReleaseBadge = ReleaseBadge;
    public readonly MessageTime = MessageTime;

    public async ngOnInit(): Promise<void> {
        if (this.StartOpen) {
            this.IsOpen = true;
            await this.Load();
        }
    }

    public get RegionID(): string {
        return `cred-conv-${(this._applicationID ?? 'none').toLowerCase()}-${(this._standardID ?? 'app').toLowerCase()}`;
    }

    public get Summary(): string {
        return CollapsedSummary(this.Loaded ? this.Messages.length : this.Count);
    }

    public get Agents(): string[] {
        return this.Composer == null ? [] : AgentsFor(this.Composer, this.Draft.Lane);
    }

    public get CanSend(): boolean {
        return this.Composer != null && BuildPostInput(this._applicationID ?? '', this._standardID, this.Draft, this.Composer) != null && !this.IsSending;
    }

    public async Toggle(): Promise<void> {
        this.IsOpen = !this.IsOpen;
        if (this.IsOpen && !this.Loaded && !this.IsLoading) {
            await this.Load();
        }
        this.cdr.detectChanges();
    }

    /** Inserts a blockquoted committee note into the draft and opens the conversation. */
    public QuoteNote(body: string, authorLabel?: string): void {
        const lines = body.split(/\r?\n/).map((line) => `> ${line}`);
        const header = authorLabel ? `> ${authorLabel} wrote:\n` : '';
        const quoted = `${header}${lines.join('\n')}\n\n`;
        const current = this.Draft.Body.trimEnd();
        this.Draft = {
            ...this.Draft,
            Body: current ? `${current}\n\n${quoted}` : quoted,
        };
        this.IsOpen = true;
        if (!this.Loaded && !this.IsLoading) {
            void this.Load();
        }
        this.cdr.detectChanges();
    }

    public async Load(): Promise<void> {
        if (this._applicationID == null) {
            return;
        }
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.detectChanges();
        try {
            const result = await new GetConversationOperation().Execute({ ApplicationID: this._applicationID, StandardID: this._standardID }, { provider: this.ProviderToUse });
            if (!result.Success || result.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(result.ErrorMessage || 'The conversation could not be loaded.', 'load');
                return;
            }
            this.Messages = result.Output.Messages;
            this.Composer = result.Output.CanWrite;
            this.Loaded = true;
            if (this.Draft.Lane == null || !this.Composer.Lanes.includes(this.Draft.Lane)) {
                this.Draft.Lane = DefaultLane(this.Composer);
            }
            if (this.Draft.Channel == null || !this.Composer.Channels.includes(this.Draft.Channel)) {
                this.Draft.Channel = DefaultChannel(this.Composer);
            }
        } catch (err: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.detectChanges();
        }
    }

    public SetLane(lane: MessageLane): void {
        this.Draft.Lane = lane;
        this.Draft.Agents = this.Draft.Agents.filter((a) => this.Agents.includes(a));
        if (lane !== 'Internal') {
            this.Draft.ReviewerNumbers = [];
        }
    }

    public SetChannel(channel: MessageChannel): void {
        this.Draft.Channel = channel;
    }

    public ToggleReviewer(number: number, on: boolean): void {
        this.Draft.ReviewerNumbers = on ? [...new Set([...this.Draft.ReviewerNumbers, number])] : this.Draft.ReviewerNumbers.filter((n) => n !== number);
    }

    public ToggleAgent(agent: string, on: boolean): void {
        this.Draft.Agents = on ? [...new Set([...this.Draft.Agents, agent])] : this.Draft.Agents.filter((a) => a !== agent);
    }

    public HasReviewer(number: number): boolean {
        return this.Draft.ReviewerNumbers.includes(number);
    }

    public HasAgent(agent: string): boolean {
        return this.Draft.Agents.includes(agent);
    }

    public async Send(): Promise<void> {
        if (this.Composer == null || this._applicationID == null) {
            return;
        }
        const input = BuildPostInput(this._applicationID, this._standardID, this.Draft, this.Composer);
        if (input == null) {
            return;
        }
        this.IsSending = true;
        this.SendError = '';
        this.cdr.detectChanges();
        try {
            const result = await new PostMessageOperation().Execute(input, { provider: this.ProviderToUse });
            if (!result.Success || result.Output == null) {
                this.SendError = ApplicantMessages.ForUser(result.ErrorMessage || 'The message could not be sent.', 'save');
                return;
            }
            this.Messages = [...this.Messages, result.Output];
            this.Draft = { ...this.Draft, Body: '', IsForCommittee: false, ReviewerNumbers: [], Agents: [] };
        } catch (err: unknown) {
            this.SendError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsSending = false;
            this.cdr.detectChanges();
        }
    }

    private reset(): void {
        this.Loaded = false;
        this.Messages = [];
        this.Composer = null;
        this.ErrorMessage = '';
        this.SendError = '';
        if (this.IsOpen) {
            void this.Load();
        }
    }
}
