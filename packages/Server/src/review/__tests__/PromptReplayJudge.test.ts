import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import type { StoredPromptRequest, StoredPromptRun, StoredPromptRunner } from '../../reading/PromptRunner.js';
import { ParseReplayVerdict, PromptReplayJudge, REPLAY_ANSWER_SHAPE_REASON, REPLAY_JUDGE_PROMPT } from '../PromptReplayJudge.js';
import { STANDARDS_REVIEWER_PROMPT } from '../PromptReviewer.js';

const RUN = 'B1B1B1B1-0000-4000-8000-000000000003';
const user = new UserInfo(null, { ID: '0F0E0D0C-0000-4000-8000-0000000000AA' });
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');

class ScriptedRunner implements StoredPromptRunner {
    public Requests: Array<{ Prompt: string; Request: StoredPromptRequest }> = [];
    public constructor(private readonly answers: StoredPromptRun[]) {}

    public async Run(promptName: string, request: StoredPromptRequest): Promise<StoredPromptRun> {
        this.Requests.push({ Prompt: promptName, Request: request });
        const next = this.answers.shift();
        if (next == null) throw new Error('no scripted answer left');
        return next;
    }
}

interface PromptRecord {
    fields: { Name: string };
    relatedEntities?: { 'MJ: AI Prompt Models'?: Array<{ fields: { ModelID: string } }> };
}

function modelsOf(name: string): string[] {
    const records = JSON.parse(readFileSync(join(repoRoot, 'metadata', 'prompts', '.credentialing-review-prompts.json'), 'utf8')) as PromptRecord[];
    const record = records.find((r) => r.fields.Name === name);
    if (record == null) throw new Error(`prompt ${name} not in metadata`);
    return (record.relatedEntities?.['MJ: AI Prompt Models'] ?? []).map((m) => m.fields.ModelID);
}

describe('ParseReplayVerdict', () => {
    it('accepts each verdict of the set, bare, fenced or wrapped in prose', () => {
        expect(ParseReplayVerdict('{"verdict":"Same Issue"}', RUN)).toEqual({ Verdict: 'Same Issue', PromptRunID: RUN });
        expect(ParseReplayVerdict('```json\n{"verdict": "Related Issue"}\n```', RUN)).toEqual({ Verdict: 'Related Issue', PromptRunID: RUN });
        expect(ParseReplayVerdict('Here it is: {"verdict": "No Match"} done', null)).toEqual({ Verdict: 'No Match', PromptRunID: null });
    });

    it('fails a verdict outside the set, a missing verdict and prose', () => {
        for (const raw of ['{"verdict":"Accurate"}', '{"verdict":"same issue"}', '{"match": true}', 'They match.']) {
            expect(ParseReplayVerdict(raw, RUN)).toEqual({ Kind: 'Failed', Reason: REPLAY_ANSWER_SHAPE_REASON });
        }
    });
});

describe('PromptReplayJudge', () => {
    it('runs the replay judge prompt with the two comments and the statement as data', async () => {
        const runner = new ScriptedRunner([{ Kind: 'Ran', Text: '{"verdict":"Same Issue"}', PromptRunID: RUN }]);
        const answer = await new PromptReplayJudge(runner).Compare('No board approval.', 'Board approval missing.', { Statement: 'The board approves the plan.' }, user);
        expect(answer).toEqual({ Verdict: 'Same Issue', PromptRunID: RUN });
        expect(runner.Requests[0]).toEqual({
            Prompt: REPLAY_JUDGE_PROMPT,
            Request: { Data: { AgentFinding: 'No board approval.', ReviewerComment: 'Board approval missing.', StandardStatement: 'The board approves the plan.' }, Messages: null },
        });
    });

    it('reports no model as CouldNotRun and a transport failure as Failed', async () => {
        const runner = new ScriptedRunner([
            { Kind: 'NoModel', ErrorMessage: 'No suitable model found', PromptRunID: null },
            { Kind: 'Failed', ErrorMessage: 'timeout', PromptRunID: null },
        ]);
        const judge = new PromptReplayJudge(runner);
        expect(await judge.Compare('a', 'b', { Statement: 's' }, user)).toEqual({ Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' });
        expect(await judge.Compare('a', 'b', { Statement: 's' }, user)).toEqual({ Kind: 'Failed', Reason: 'The assistant service could not be reached.' });
    });

    it('is routed to models the Standards Reviewer does not use', () => {
        const judge = modelsOf(REPLAY_JUDGE_PROMPT);
        const reviewer = modelsOf(STANDARDS_REVIEWER_PROMPT);
        expect(judge.length).toBeGreaterThan(0);
        expect(judge.filter((m) => reviewer.includes(m))).toEqual([]);
    });
});
