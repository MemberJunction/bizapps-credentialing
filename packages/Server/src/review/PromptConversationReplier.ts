import type { UserInfo } from '@memberjunction/core';
import type { ConversationReplier, ReplyAnswer, ReplyPacket } from '@mj-biz-apps/credentialing-core-entities-server';
import { FailedRunResult, MJStoredPromptRunner, type StoredPromptRunner } from '../reading/PromptRunner.js';

/** The stored prompt that answers a mention in a conversation (`metadata/prompts/.credentialing-review-prompts.json`). */
export const CONVERSATION_REPLY_PROMPT = 'Credentialing: Conversation Reply';

/** What the prompt is told about the lane it answers in. */
export function LaneNote(lane: ReplyPacket['Lane']): string {
    return lane === 'With Applicant'
        ? 'This is the conversation between the applicant and the accrediting organization, and your reply is shown to the applicant. Explain what the standard asks for and how an applicant can show it; never say what the reviewers or the committee think, never predict or promise a decision, and never ask for anything staff have not asked for.'
        : 'This is the internal discussion of the review team; the applicant never sees it. Help the reviewers with what the standard asks for and what the answer and the discussion say.';
}

/**
 * The template data of a reply: every program word and every row is a parameter, never part of the
 * template. The conversation is one line per message, `Label: body`, oldest first — only the rows
 * the packet holds, which `ReplyPacketBuilder` confined to the addressed lane.
 */
export function ReplyPromptData(packet: ReplyPacket): Record<string, string> {
    return {
        OrganizationName: packet.Program.OrganizationName,
        ProgramName: packet.Program.Name,
        ProgramType: packet.Program.ProgramType,
        SubjectNoun: packet.Program.SubjectNoun,
        LaneNote: LaneNote(packet.Lane),
        Standard: packet.Standard == null ? 'This is the conversation about the whole application, not one standard.' : `${packet.Standard.Code}: ${packet.Standard.Statement}${packet.Standard.Guidance ? `\nGuidance: ${packet.Standard.Guidance}` : ''}`,
        Answer: packet.Answer ?? 'No answer has been written yet.',
        Conversation: packet.Messages.length === 0 ? 'No earlier messages.' : packet.Messages.map((m) => `${m.AuthorLabel}: ${m.Body}`).join('\n'),
        Question: packet.Question,
    };
}

/** {@link ConversationReplier} over the stored prompt `Credentialing: Conversation Reply` (review plan Task 11). */
export class PromptConversationReplier implements ConversationReplier {
    public constructor(private readonly runner: StoredPromptRunner = new MJStoredPromptRunner()) {}

    public async Reply(packet: ReplyPacket, contextUser: UserInfo): Promise<ReplyAnswer> {
        const run = await this.runner.Run(CONVERSATION_REPLY_PROMPT, { Data: ReplyPromptData(packet), Messages: null }, contextUser);
        if (run.Kind !== 'Ran') {
            return FailedRunResult(run);
        }
        return { Kind: 'Reply', Text: run.Text.trim(), PromptRunID: run.PromptRunID };
    }
}
