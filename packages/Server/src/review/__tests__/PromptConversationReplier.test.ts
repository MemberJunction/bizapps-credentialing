import { describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import type { ReplyPacket } from '@mj-biz-apps/credentialing-core-entities-server';
import type { StoredPromptRequest, StoredPromptRun, StoredPromptRunner } from '../../reading/PromptRunner.js';
import { CONVERSATION_REPLY_PROMPT, LaneNote, PromptConversationReplier, ReplyPromptData } from '../PromptConversationReplier.js';

const PACKET: ReplyPacket = {
    Lane: 'With Applicant',
    Program: { Name: 'Sample Program', OrganizationName: 'Sample Body', SubjectNoun: 'practice', ProgramType: 'Recognition' },
    Standard: { Code: '1.1', Statement: 'A written policy.', Guidance: null },
    Answer: 'Our policy.',
    Messages: [{ AuthorLabel: 'Staff', Body: 'Please add the date.', CreatedAt: '2026-11-18T00:00:00Z' }],
    Question: 'Where should the date go?',
};

class RecordingRunner implements StoredPromptRunner {
    public Requests: { Name: string; Request: StoredPromptRequest }[] = [];
    public constructor(private readonly answer: StoredPromptRun) {}
    public async Run(promptName: string, request: StoredPromptRequest): Promise<StoredPromptRun> {
        this.Requests.push({ Name: promptName, Request: request });
        return this.answer;
    }
}

describe('PromptConversationReplier', () => {
    it('passes only the packet as template data, one line per message', () => {
        const data = ReplyPromptData(PACKET);
        expect(data.Conversation).toBe('Staff: Please add the date.');
        expect(data.Question).toBe('Where should the date go?');
        expect(data.LaneNote).toBe(LaneNote('With Applicant'));
        expect(data.LaneNote).toContain('shown to the applicant');
        expect(LaneNote('Internal')).toContain('the applicant never sees it');
    });

    it('returns the trimmed reply with its prompt run, or a retryable failure', async () => {
        const ok = new RecordingRunner({ Kind: 'Ran', Text: '  The date goes at the top. ', PromptRunID: 'P1' });
        expect(await new PromptConversationReplier(ok).Reply(PACKET, new UserInfo())).toEqual({ Kind: 'Reply', Text: 'The date goes at the top.', PromptRunID: 'P1' });
        expect(ok.Requests[0].Name).toBe(CONVERSATION_REPLY_PROMPT);
        const failed = new RecordingRunner({ Kind: 'Failed', ErrorMessage: 'timeout', PromptRunID: null });
        expect((await new PromptConversationReplier(failed).Reply(PACKET, new UserInfo())).Kind).toBe('Failed');
        const none = new RecordingRunner({ Kind: 'NoModel', ErrorMessage: 'No suitable model found', PromptRunID: null });
        expect((await new PromptConversationReplier(none).Reply(PACKET, new UserInfo())).Kind).toBe('CouldNotRun');
    });
});
