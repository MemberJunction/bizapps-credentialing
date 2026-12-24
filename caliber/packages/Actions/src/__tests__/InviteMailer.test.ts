import { describe, expect, it } from 'vitest';
import { Message, MessageResult, type ProcessedMessage } from '@memberjunction/communication-types';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { BuildLogContent, InviteMailer, type MailGateway, type MailSettings, type OpenMailLog } from '../InviteMailer.js';
import { ComposeInvitationEmail, WITHHELD_LINK_TEXT } from '../InviteMapping.js';

const TOKEN = 'mj_ml_secret_token';
const LINK = `http://localhost:4810/interview?blueprint=s&ct=${TOKEN}`;
const user = { ID: 'service' } as UserInfo;
const provider = {} as IMetadataProvider;
const settings: MailSettings = { Provider: 'SendGrid', MessageType: 'Email', From: 'from@x.test', DryRun: true };

/** A processed message as MJ Communication's ProcessedMessageServer leaves it (no templates: the bodies as given). */
function processed(message: Message): ProcessedMessage {
    const out = message as ProcessedMessage;
    out.ProcessedSubject = message.Subject ?? '';
    out.ProcessedBody = message.Body ?? '';
    out.ProcessedHTMLBody = message.HTMLBody ?? '';
    return out;
}

class FakeGateway implements MailGateway {
    public Logs: Array<{ Content: string; Finished: { Success: boolean; Error: string | null } | null }> = [];
    public Sent: ProcessedMessage[] = [];
    public SendSucceeds = true;

    public async Process(message: Message): Promise<ProcessedMessage> {
        return processed(message);
    }
    public async OpenLog(_message: ProcessedMessage, content: string): Promise<OpenMailLog> {
        const entry: { Content: string; Finished: { Success: boolean; Error: string | null } | null } = { Content: content, Finished: null };
        this.Logs.push(entry);
        return { Finish: async (success, error) => { entry.Finished = { Success: success, Error: error }; } };
    }
    public async Send(_settings: MailSettings, message: ProcessedMessage): Promise<MessageResult> {
        this.Sent.push(message);
        const result = new MessageResult();
        result.Success = this.SendSucceeds;
        result.Error = this.SendSucceeds ? '' : 'rejected';
        result.Message = message;
        return result;
    }
}

function email() {
    return ComposeInvitationEmail({ ProgramName: 'Sample Program', StandardCode: '2.1', StandardStatement: 'Explain', Link: LINK, ExpiresAt: new Date('2026-12-01T00:00:00Z') });
}

describe('InviteMailer', () => {
    it('mails the link but writes a Communication Log without the token', async () => {
        const gateway = new FakeGateway();
        await new InviteMailer(settings, gateway).Send(email(), ['a@x.test', 'b@x.test'], user, provider);

        expect(gateway.Sent).toHaveLength(2);
        expect(gateway.Sent[0].ProcessedBody).toContain(TOKEN);
        expect(gateway.Sent[0].ProcessedHTMLBody).toContain(TOKEN);
        expect(gateway.Logs).toHaveLength(2);
        for (const log of gateway.Logs) {
            expect(log.Content).not.toContain(TOKEN);
            expect(log.Content).toContain(WITHHELD_LINK_TEXT);
            expect(log.Finished).toEqual({ Success: true, Error: null });
        }
        expect(JSON.parse(gateway.Logs[1].Content)).toMatchObject({ To: 'b@x.test', From: 'from@x.test', Subject: 'Your interview for Sample Program', DryRun: true });
    });

    it('marks the log Failed and throws when the provider refuses', async () => {
        const gateway = new FakeGateway();
        gateway.SendSucceeds = false;
        await expect(new InviteMailer(settings, gateway).Send(email(), ['a@x.test'], user, provider)).rejects.toThrow('SendGrid did not send the interview invitation: rejected.');
        expect(gateway.Logs[0].Finished).toEqual({ Success: false, Error: 'rejected' });
    });

    it('refuses with no sender or no recipient before touching MJ Communication', async () => {
        const gateway = new FakeGateway();
        await expect(new InviteMailer({ ...settings, From: null }, gateway).Send(email(), ['a@x.test'], user, provider)).rejects.toThrow('No sender');
        await expect(new InviteMailer(settings, gateway).Send(email(), [], user, provider)).rejects.toThrow('no contact');
        expect(gateway.Logs).toEqual([]);
    });
});

describe('BuildLogContent', () => {
    it("keeps MJ Communication's log layout with the withheld strings replaced", () => {
        const content = JSON.parse(BuildLogContent(
            { To: 't', From: 'f', ProcessedSubject: 's', ProcessedBody: `go ${LINK}`, ProcessedHTMLBody: `<a href="${LINK}">x</a>`, DryRun: false },
            [LINK],
        ));
        expect(content).toEqual({ To: 't', From: 'f', Subject: 's', TextBody: `go ${WITHHELD_LINK_TEXT}`, HTMLBody: `<a href="${WITHHELD_LINK_TEXT}">x</a>` });
    });
});
