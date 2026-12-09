import { describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import type { StoredPromptRequest, StoredPromptRun, StoredPromptRunner } from '../../reading/PromptRunner.js';
import {
    HANDBOOK_ANSWER_SHAPE_REASON,
    HANDBOOK_READER_PROMPT,
    ParseHandbookProposal,
    PromptHandbookReader,
} from '../PromptHandbookReader.js';

const RUN = 'C2C2C2C2-0000-4000-8000-000000000019';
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

const VALID_JSON = JSON.stringify({
    sections: [
        {
            number: '1',
            name: 'Governance',
            standards: [
                {
                    code: ' 1.1 ',
                    statement: 'Adopt a board conflict policy.',
                    guidance: 'Review annually.',
                    responseType: 'Evidence',
                    intakeMode: 'Locate',
                    evidenceHint: 'Board minutes',
                },
            ],
        },
    ],
    notUsed: ['Cover page'],
});

describe('ParseHandbookProposal', () => {
    it('parses bare, fenced, or prose-wrapped JSON and trims strings', () => {
        const parsed = ParseHandbookProposal(`Here is the proposal:\n\`\`\`json\n${VALID_JSON}\n\`\`\``, RUN);
        expect(parsed).toEqual({
            Kind: 'Proposed',
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: 'Adopt a board conflict policy.',
                            Guidance: 'Review annually.',
                            ResponseType: 'Evidence',
                            IntakeMode: 'Locate',
                            EvidenceHint: 'Board minutes',
                        },
                    ],
                },
            ],
            NotUsed: ['Cover page'],
            PromptRunID: RUN,
        });
    });

    it('rejects invalid responseType, invalid intakeMode, missing notUsed, and non-JSON', () => {
        const badType = VALID_JSON.replace('"Evidence"', '"Checkbox"');
        const badMode = VALID_JSON.replace('"Locate"', '"Auto"');
        const blankCode = VALID_JSON.replace('" 1.1 "', '"   "');
        for (const raw of [badType, badMode, blankCode, '{"sections":[]}', 'not json']) {
            expect(ParseHandbookProposal(raw, RUN)).toEqual({ Kind: 'Failed', Reason: HANDBOOK_ANSWER_SHAPE_REASON });
        }
    });
});

describe('PromptHandbookReader', () => {
    const program = { Name: 'Certified Practice', OrganizationName: 'Org A', SubjectNoun: 'practice', ProgramType: 'Recognition' };

    it('runs the handbook reader prompt with delimited text and merges duplicate codes safely', async () => {
        const dupJson = JSON.stringify({
            sections: [
                {
                    number: '1',
                    name: 'Governance',
                    standards: [
                        { code: '1.1', statement: 'First.', guidance: null, responseType: 'Narrative', intakeMode: 'Manual', evidenceHint: null },
                        { code: '1.1', statement: 'Duplicate.', guidance: null, responseType: 'Narrative', intakeMode: 'Manual', evidenceHint: null },
                    ],
                },
            ],
            notUsed: [],
        });
        const runner = new ScriptedRunner([{ Kind: 'Ran', Text: dupJson, PromptRunID: RUN }]);
        const result = await new PromptHandbookReader(runner).Read({ Program: program, FileName: 'hb.md', Text: '# Handbook\n1.1 First.' }, user);
        expect(result.Kind).toBe('Proposed');
        if (result.Kind === 'Proposed') {
            expect(result.Sections[0]?.Standards).toHaveLength(1);
            expect(result.Sections[0]?.Standards[0]?.Statement).toBe('First.');
        }
        expect(runner.Requests[0]?.Prompt).toBe(HANDBOOK_READER_PROMPT);
    });

    it('maps NoModel to CouldNotRun and transport failures to Failed', async () => {
        const runner = new ScriptedRunner([
            { Kind: 'NoModel', ErrorMessage: 'No suitable model found', PromptRunID: null },
            { Kind: 'Failed', ErrorMessage: 'timeout', PromptRunID: null },
        ]);
        const reader = new PromptHandbookReader(runner);
        expect(await reader.Read({ Program: program, FileName: 'hb.md', Text: 'text' }, user)).toEqual({
            Kind: 'CouldNotRun',
            Reason: 'No AI model is available on this server.',
        });
        expect(await reader.Read({ Program: program, FileName: 'hb.md', Text: 'text' }, user)).toEqual({
            Kind: 'Failed',
            Reason: 'The assistant service could not be reached.',
        });
    });
});
