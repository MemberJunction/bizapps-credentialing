import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import type { StoredPromptRequest, StoredPromptRun, StoredPromptRunner } from '../../reading/PromptRunner.js';
import {
    EQUIVALENCE_ANSWER_SHAPE_REASON,
    EQUIVALENCE_JUDGE_PROMPT,
    ParseEquivalenceAnswer,
    PromptEquivalenceJudge,
} from '../PromptEquivalenceJudge.js';

const RUN = 'B1B1B1B1-0000-4000-8000-000000000002';
const user = new UserInfo(null, { ID: '0F0E0D0C-0000-4000-8000-0000000000AA' });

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

describe('ParseEquivalenceAnswer', () => {
    it('parses a valid boolean and confidence', () => {
        expect(ParseEquivalenceAnswer(JSON.stringify({ same: true, confidence: 0.91 }), RUN)).toEqual({
            Same: true,
            Confidence: 0.91,
            PromptRunID: RUN,
        });
        expect(ParseEquivalenceAnswer('```json\n{"same": false, "confidence": 0.85}\n```', RUN)).toEqual({
            Same: false,
            Confidence: 0.85,
            PromptRunID: RUN,
        });
    });

    it('clamps confidence to 0..1 and fails invalid shapes', () => {
        expect(ParseEquivalenceAnswer('{"same": false, "confidence": 2.5}', RUN)).toEqual({
            Same: false,
            Confidence: 1,
            PromptRunID: RUN,
        });
        expect(ParseEquivalenceAnswer('not json', RUN)).toEqual({
            Kind: 'Failed',
            Reason: EQUIVALENCE_ANSWER_SHAPE_REASON,
        });
        expect(ParseEquivalenceAnswer('{"same": "yes", "confidence": 0.9}', RUN)).toEqual({
            Kind: 'Failed',
            Reason: EQUIVALENCE_ANSWER_SHAPE_REASON,
        });
    });
});

describe('PromptEquivalenceJudge', () => {
    it('runs Credentialing: Equivalence Judge with delimited statements and standard statement', async () => {
        const runner = new ScriptedRunner([{ Kind: 'Ran', Text: '{"same": false, "confidence": 0.89}', PromptRunID: RUN }]);
        const result = await new PromptEquivalenceJudge(runner).SameFact(
            'Board meets annually',
            'Board meets quarterly',
            { Statement: 'Board review cadence.' },
            user,
        );
        expect(result).toEqual({ Same: false, Confidence: 0.89, PromptRunID: RUN });
        expect(runner.Requests[0].Prompt).toBe(EQUIVALENCE_JUDGE_PROMPT);
        expect(runner.Requests[0].Request.Data).toEqual({
            StatementA: 'Board meets annually',
            StatementB: 'Board meets quarterly',
            StandardStatement: 'Board review cadence.',
        });
    });

    it('maps NoModel/NotInstalled to CouldNotRun and transient errors to Failed', async () => {
        const noModel = await new PromptEquivalenceJudge(
            new ScriptedRunner([{ Kind: 'NoModel', ErrorMessage: 'No suitable model found', PromptRunID: null }]),
        ).SameFact('A', 'B', { Statement: 'S' }, user);
        expect(noModel).toEqual({ Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' });

        const failed = await new PromptEquivalenceJudge(
            new ScriptedRunner([{ Kind: 'Failed', ErrorMessage: 'timeout', PromptRunID: null }]),
        ).SameFact('A', 'B', { Statement: 'S' }, user);
        expect(failed).toEqual({ Kind: 'Failed', Reason: 'The assistant service could not be reached.' });
    });
});

describe('equivalence-judge prompt carries no program or customer vocabulary (FR-8.6)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const promptsRoot = join(here, '..', '..', '..', '..', '..', 'metadata', 'prompts');
    const files = [
        join(promptsRoot, 'sources', 'equivalence-judge.md'),
        join(promptsRoot, 'templates', 'equivalence-judge.template.md'),
    ];
    const forbidden = [
        'Sample Program',
        'Accreditation',
        'Certification',
        'License',
        'Recognition',
        'professional',
        'practice',
        'pool',
        'pools',
    ];

    for (const file of files) {
        it(`${file} omits program vocabulary`, () => {
            const text = readFileSync(file, 'utf8').toLowerCase();
            for (const word of forbidden) {
                expect(text).not.toContain(word.toLowerCase());
            }
        });
    }
});
