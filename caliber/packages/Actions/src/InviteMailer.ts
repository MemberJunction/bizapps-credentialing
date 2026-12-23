import { CommunicationEngine, ProcessedMessageServer } from '@memberjunction/communication-engine';
import { Message, type MessageResult, type ProcessedMessage } from '@memberjunction/communication-types';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import type { MJCommunicationLogEntity } from '@memberjunction/core-entities';
import { SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { WithholdFromLog, type InvitationEmail } from './InviteMapping.js';

/**
 * How invitations are mailed, from the environment (a host setting, never a credential):
 *
 * - `CREDENTIALING_CALIBER_MAIL_PROVIDER` — the `MJ: Communication Providers` row (default `SendGrid`). The host
 *   must import that provider's package so its class is registered (MJAPI imports SendGrid).
 * - `CREDENTIALING_CALIBER_MAIL_MESSAGE_TYPE` — that provider's message type (default `Email`, the seeded name).
 * - `CREDENTIALING_CALIBER_MAIL_FROM` — the sender address; falls back to Caliber's `CALIBER_COMMS_DEFAULT_FROM`.
 * - `CREDENTIALING_CALIBER_MAIL_DRY_RUN=true` — MJ Communication's dry run: the message is processed and its
 *   Communication Log written (marked `DryRun`), and the provider builds its payload but never contacts its service.
 *   For development hosts with no mail service.
 */
export interface MailSettings {
    Provider: string;
    MessageType: string;
    From: string | null;
    DryRun: boolean;
}

/** What a send reports. */
export interface MailOutcome {
    Recipients: string[];
    DryRun: boolean;
}

/** Reads {@link MailSettings} from `env` (pure). */
export function ReadMailSettings(env: Readonly<Record<string, string | undefined>>): MailSettings {
    const text = (name: string): string | null => {
        const value = env[name]?.trim();
        return value != null && value.length > 0 ? value : null;
    };
    return {
        Provider: text('CREDENTIALING_CALIBER_MAIL_PROVIDER') ?? 'SendGrid',
        MessageType: text('CREDENTIALING_CALIBER_MAIL_MESSAGE_TYPE') ?? 'Email',
        From: text('CREDENTIALING_CALIBER_MAIL_FROM') ?? text('CALIBER_COMMS_DEFAULT_FROM'),
        DryRun: (text('CREDENTIALING_CALIBER_MAIL_DRY_RUN') ?? '').toLowerCase() === 'true',
    };
}

/** The fields of a processed message a Communication Log records. */
export interface LoggedMessage {
    To: string;
    From: string;
    ProcessedSubject: string;
    ProcessedHTMLBody: string;
    ProcessedBody: string;
    DryRun?: boolean;
}

/**
 * The `MessageContent` of the invitation's Communication Log: MJ Communication's own layout (`StartLog`: To, From,
 * Subject, HTMLBody, TextBody, DryRun) with every withheld string, the link that carries the invite token, replaced.
 */
export function BuildLogContent(message: LoggedMessage, withheld: readonly string[]): string {
    return JSON.stringify({
        To: message.To,
        From: message.From,
        Subject: WithholdFromLog(message.ProcessedSubject ?? '', withheld),
        HTMLBody: WithholdFromLog(message.ProcessedHTMLBody ?? '', withheld),
        TextBody: WithholdFromLog(message.ProcessedBody ?? '', withheld),
        ...(message.DryRun === true ? { DryRun: true } : {}),
    });
}

/** One Communication Log row the mailer opened, to be finished with the send's outcome. */
export interface OpenMailLog {
    Finish(success: boolean, error: string | null): Promise<void>;
}

/**
 * The MJ Communication boundary the mailer drives. MJ Communication's `SendSingleMessage` writes the processed body
 * (and so the invite link and its token) into `MJ: Communication Logs` and has no option to leave it out, so the
 * mailer takes its three steps itself: process the message, log it with the link withheld, send it with the provider.
 */
export interface MailGateway {
    Process(message: Message, settings: MailSettings, contextUser: UserInfo, provider: IMetadataProvider): Promise<ProcessedMessage>;
    OpenLog(message: ProcessedMessage, content: string, provider: IMetadataProvider): Promise<OpenMailLog>;
    Send(settings: MailSettings, message: ProcessedMessage): Promise<MessageResult>;
}

/** The {@link MailGateway} over MJ Communication's engine, its provider classes and `MJ: Communication Logs`. */
export class CommunicationMailGateway implements MailGateway {
    public async Process(message: Message, settings: MailSettings, contextUser: UserInfo, provider: IMetadataProvider): Promise<ProcessedMessage> {
        const engine = CommunicationEngine.Instance;
        await engine.Config(false, contextUser, provider);
        const providerRow = engine.Providers.find((p) => p.Name === settings.Provider);
        if (providerRow == null) {
            throw new Error(`The communication provider ${settings.Provider} is not configured.`);
        }
        const type = providerRow.MessageTypes.find((t) => t.Name.trim().toLowerCase() === settings.MessageType.trim().toLowerCase());
        if (type == null) {
            throw new Error(`The communication provider ${settings.Provider} has no message type ${settings.MessageType}.`);
        }
        message.MessageType = type;
        const processed = new ProcessedMessageServer(message);
        const result = await processed.Process(false, contextUser);
        if (!result.Success) {
            throw new Error(`The interview invitation could not be processed: ${result.Message ?? 'no reason was given'}`);
        }
        return processed;
    }

    public async OpenLog(message: ProcessedMessage, content: string, provider: IMetadataProvider): Promise<OpenMailLog> {
        // A platform audit row: written as the system user, as MJ Communication writes it as its engine's user. The
        // add-on's service user holds no permission on MJ: Communication Logs.
        const system = SystemUser.Get('Logging a Caliber interview invitation');
        const log = await provider.GetEntityObject<MJCommunicationLogEntity>('MJ: Communication Logs', system);
        log.NewRecord();
        log.Status = 'Pending';
        log.CommunicationProviderID = message.MessageType.CommunicationProviderID;
        log.CommunicationProviderMessageTypeID = message.MessageType.ID;
        log.MessageDate = new Date();
        log.Direction = 'Sending';
        log.MessageContent = content;
        if (!(await log.Save())) {
            throw new Error(`The interview invitation's communication log could not be written: ${log.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
        return {
            Finish: async (success, error) => {
                log.Status = success ? 'Complete' : 'Failed';
                log.ErrorMessage = error;
                if (!(await log.Save())) {
                    throw new Error(`The interview invitation's communication log could not be completed: ${log.LatestResult?.CompleteMessage ?? 'unknown error'}`);
                }
            },
        };
    }

    public Send(settings: MailSettings, message: ProcessedMessage): Promise<MessageResult> {
        return CommunicationEngine.Instance.GetProvider(settings.Provider).SendSingleMessage(message);
    }
}

/**
 * Mails an invitation through MJ Communication, one message per recipient. Throws when nothing can be sent
 * (no sender, no recipient, or the provider refused), so the calling Action fails and the invitation is not
 * recorded as sent. Each message gets a Communication Log row like MJ Communication's own, except that the link
 * carrying the invite token is withheld from it (`InvitationEmail.WithheldFromLog`).
 */
export class InviteMailer {
    public constructor(
        private readonly settings: MailSettings = ReadMailSettings(process.env),
        private readonly gateway: MailGateway = new CommunicationMailGateway(),
    ) {}

    public async Send(email: InvitationEmail, recipients: readonly string[], contextUser: UserInfo, provider: IMetadataProvider): Promise<MailOutcome> {
        if (this.settings.From == null) {
            throw new Error('No sender is configured for interview invitations: set CREDENTIALING_CALIBER_MAIL_FROM (or CALIBER_COMMS_DEFAULT_FROM).');
        }
        if (recipients.length === 0) {
            throw new Error('The subject has no contact with an email address, so the interview invitation cannot be sent.');
        }
        for (const to of recipients) {
            const message = new Message();
            message.From = this.settings.From;
            message.To = to;
            message.Subject = email.Subject;
            message.Body = email.Body;
            message.HTMLBody = email.HTMLBody;
            message.DryRun = this.settings.DryRun;
            const processed = await this.gateway.Process(message, this.settings, contextUser, provider);
            const log = await this.gateway.OpenLog(processed, BuildLogContent(processed, email.WithheldFromLog), provider);
            const result = await this.gateway.Send(this.settings, processed);
            await log.Finish(result.Success === true, result.Error || null);
            if (result.Success !== true) {
                // The recipient is personal data: the message names the provider and its reason only.
                throw new Error(`${this.settings.Provider} did not send the interview invitation: ${result.Error || 'no reason was given'}.`);
            }
        }
        return { Recipients: [...recipients], DryRun: this.settings.DryRun };
    }
}
