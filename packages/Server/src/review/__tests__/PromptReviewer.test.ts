import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import type { ContextPacket } from '@mj-biz-apps/credentialing-core-entities-server';
import type { StoredPromptConfiguration, StoredPromptConfigurationReader, StoredPromptRequest, StoredPromptRun, StoredPromptRunner } from '../../reading/PromptRunner.js';
import { APPLICATION_SUMMARY_PROMPT, ParseReviewerAnswer, PromptReviewer, ReviewerTemplateData, STANDARDS_REVIEWER_PROMPT } from '../PromptReviewer.js';

const RUN = 'B1B1B1B1-0000-4000-8000-000000000001';
const DOC = 'D0000000-0000-4000-8000-000000000001';
const user = new UserInfo(null, { ID: '0F0E0D0C-0000-4000-8000-0000000000AA' });
const VALID = {
    verdict: 'Deficient',
    body: 'The answer does not say who approves the policy.',
    reasoning: 'The standard asks for board approval; the minutes do not record it.',
    confidence: 0.72,
    boardAction: false,
    excerpt: 'The policy was last updated in 2024.',
    documentId: DOC,
};

const PACKET: ContextPacket = {
    Application: { SubmittedOn: '2026-11-18' },
    Program: { Name: 'Program Under Test', OrganizationName: 'Body Under Test', SubjectNoun: 'clinic', ProgramType: 'Recognition' },
    Standard: { Code: '1.1', Statement: 'The clinic has a policy.', Guidance: 'Upload it.', EvidenceHint: 'Policy document.', ResponseType: 'Evidence' },
    Response: { Text: 'We have one.', SelfAssessment: 'Met', SourceLabel: null, IsCarriedForward: true },
    Citations: [{ DocumentName: 'policy.pdf', Excerpt: 'The policy was last updated in 2024.' }],
    Passages: [{ DocumentID: DOC, DocumentName: 'policy.pdf', Text: 'Policy text. The policy was last updated in 2024.' }],
    UnreadableDocuments: [{ DocumentName: 'license-scan.png', Requirement: 'Operating license', Reason: 'No text could be found in this document.' }],
    OpenDiscrepancies: [{ Expected: '12', Found: '10' }],
    Comparables: ['[applicant] has a policy.'],
    StaffInterviews: { Interviews: [], LeftOut: 0 },
};

/** A runner that answers from a list and records what it was asked. */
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

describe('ParseReviewerAnswer', () => {
    it('parses a valid answer', () => {
        expect(ParseReviewerAnswer(JSON.stringify(VALID), RUN)).toEqual({
            Kind: 'Verdict',
            Verdict: 'Deficient',
            Body: VALID.body,
            Reasoning: VALID.reasoning,
            Confidence: 0.72,
            BoardAction: false,
            Excerpt: VALID.excerpt,
            DocumentID: DOC,
            PromptRunID: RUN,
        });
    });

    it('parses an answer wrapped in prose or a fence', () => {
        const wrapped = `Here is my review:\n\`\`\`json\n${JSON.stringify(VALID)}\n\`\`\`\nThank you.`;
        expect(ParseReviewerAnswer(wrapped, RUN)).toMatchObject({ Kind: 'Verdict', Verdict: 'Deficient' });
        expect(ParseReviewerAnswer(`Sure. ${JSON.stringify(VALID)} Done.`, RUN)).toMatchObject({ Kind: 'Verdict', Verdict: 'Deficient' });
    });

    it('fails an answer whose verdict is outside the set', () => {
        expect(ParseReviewerAnswer(JSON.stringify({ ...VALID, verdict: 'Excellent' }), RUN)).toEqual({ Kind: 'Failed', Reason: 'The assistant answered with a verdict that is not one of the allowed verdicts.' });
    });

    it('fails a reply that is not the answer shape', () => {
        expect(ParseReviewerAnswer('I could not decide.', RUN).Kind).toBe('Failed');
        expect(ParseReviewerAnswer(JSON.stringify({ verdict: 'Met' }), RUN).Kind).toBe('Failed');
    });

    it('ignores a severity, a type or a lane in the answer', () => {
        const answer = ParseReviewerAnswer(JSON.stringify({ ...VALID, severity: 'High', type: 'Flag', lane: 'With Applicant' }), RUN);
        expect(answer.Kind).toBe('Verdict');
        expect(Object.keys(answer).sort()).toEqual(['BoardAction', 'Body', 'Confidence', 'DocumentID', 'Excerpt', 'Kind', 'PromptRunID', 'Reasoning', 'Verdict']);
    });

    it('treats an empty excerpt or document as none, and clamps the confidence', () => {
        const answer = ParseReviewerAnswer(JSON.stringify({ ...VALID, excerpt: '  ', documentId: '', confidence: 3 }), RUN);
        expect(answer).toMatchObject({ Excerpt: null, DocumentID: null, Confidence: 1 });
    });

    it('accepts the injection-attempt verdict', () => {
        expect(ParseReviewerAnswer(JSON.stringify({ ...VALID, verdict: 'Injection Attempt' }), RUN)).toMatchObject({ Kind: 'Verdict', Verdict: 'Injection Attempt' });
    });
});

describe('PromptReviewer', () => {
    it('runs the Standards Reviewer with every program word as a parameter', async () => {
        const runner = new ScriptedRunner([{ Kind: 'Ran', Text: JSON.stringify(VALID), PromptRunID: RUN }]);
        const answer = await new PromptReviewer(runner).Review(PACKET, user);
        expect(answer).toMatchObject({ Kind: 'Verdict', PromptRunID: RUN });
        expect(runner.Requests[0].Prompt).toBe(STANDARDS_REVIEWER_PROMPT);
        const data = runner.Requests[0].Request.Data;
        expect(data).toMatchObject({ ProgramName: 'Program Under Test', OrganizationName: 'Body Under Test', SubjectNoun: 'clinic', ProgramType: 'Recognition', StandardCode: '1.1' });
        expect(data.Passages).toContain(`<passage document-id="${DOC}" name="policy.pdf">`);
        expect(data.UnreadableDocuments).toBe('- license-scan.png (requirement: Operating license): No text could be found in this document.');
        expect(ReviewerTemplateData({ ...PACKET, UnreadableDocuments: [] }).UnreadableDocuments).toBe('(none)');
        expect(data.CarriedForward).toBe('yes');
        expect(data.SubmittedOn).toBe('2026-11-18');
    });

    it('passes staff interviews as numbered, delimited text, and says when some could not be included', () => {
        const interviews = [
            [{ Point: 'Place', Note: 'Names a place.', Quotes: ['In the front office.', 'By the door.'] }],
            [{ Point: 'Place', Note: null, Quotes: [] }],
        ];
        expect(ReviewerTemplateData({ ...PACKET, StaffInterviews: { Interviews: interviews, LeftOut: 0 } }).StaffInterviews).toBe(
            [
                '<interview number="1" of="2">',
                '- Place: "In the front office." "By the door." (scorer\'s note: Names a place.)',
                '</interview>',
                '<interview number="2" of="2">',
                '- Place: (no answer recorded)',
                '</interview>',
            ].join('\n'),
        );
        expect(ReviewerTemplateData(PACKET).StaffInterviews).toBe('(none)');
        expect(ReviewerTemplateData({ ...PACKET, StaffInterviews: { Interviews: [], LeftOut: 3 } }).StaffInterviews).toBe('(3 finished interviews could not be included here. Do not treat them as missing.)');
    });

    it('maps no model to CouldNotRun and any other failure to Failed', async () => {
        const noModel = await new PromptReviewer(new ScriptedRunner([{ Kind: 'NoModel', ErrorMessage: 'No suitable model found', PromptRunID: null }])).Review(PACKET, user);
        expect(noModel).toEqual({ Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' });
        const failed = await new PromptReviewer(new ScriptedRunner([{ Kind: 'Failed', ErrorMessage: 'timeout', PromptRunID: null }])).Review(PACKET, user);
        expect(failed).toEqual({ Kind: 'Failed', Reason: 'The assistant service could not be reached.' });
    });

    it('summarizes findings with the program words as parameters', async () => {
        const runner = new ScriptedRunner([{ Kind: 'Ran', Text: '  Two gaps were found.  ', PromptRunID: RUN }]);
        const summary = await new PromptReviewer(runner).Summarize(['A', 'B'], PACKET.Program, user);
        expect(summary).toEqual({ Kind: 'Summary', Text: 'Two gaps were found.', PromptRunID: RUN });
        expect(runner.Requests[0].Prompt).toBe(APPLICATION_SUMMARY_PROMPT);
        expect(runner.Requests[0].Request.Data).toMatchObject({ ProgramName: 'Program Under Test', SubjectNoun: 'clinic' });
    });

    it('builds the same template data from the same packet', () => {
        expect(ReviewerTemplateData(PACKET)).toEqual(ReviewerTemplateData(structuredClone(PACKET)));
    });
});

describe('prompt templates carry no program vocabulary (FR-8.6)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const promptsRoot = join(here, '..', '..', '..', '..', '..', 'metadata', 'prompts');
    const files = [
        ...readdirSync(join(promptsRoot, 'templates')).map((f) => join(promptsRoot, 'templates', f)),
        ...readdirSync(join(promptsRoot, 'sources')).filter((f) => f.endsWith('.md')).map((f) => join(promptsRoot, 'sources', f)),
        ...readdirSync(join(promptsRoot, 'sources', 'partials')).map((f) => join(promptsRoot, 'sources', 'partials', f)),
    ];
    const sampleWords = [
        'Sample Program',
        'Sample Applicant Program',
        'Sample Large Program',
        'Sample Evidence Program',
        'Sample Reading Program',
        'Sample Review Program',
        'Placeholder Organization Program',
        'Sample Accrediting Body',
        'Accreditation',
        'Certification',
        'License',
        'Recognition',
        'professional',
        'practice',
    ];

    it('finds the templates', () => {
        expect(files.some((f) => f.endsWith('standards-reviewer.template.md'))).toBe(true);
        expect(files.some((f) => f.endsWith('application-summary.template.md'))).toBe(true);
    });

    for (const word of sampleWords) {
        it(`no template names "${word}"`, () => {
            for (const file of files.filter((f) => f.includes('standards-reviewer') || f.includes('application-summary') || f.includes('partials'))) {
                expect(readFileSync(file, 'utf8').toLowerCase(), file).not.toContain(word.toLowerCase());
            }
        });
    }
});

describe('PromptReviewer.Configuration', () => {
    const user = new UserInfo(null, { ID: '0F0E0D0C-0000-4000-8000-0000000000AA' });
    const unused: StoredPromptRunner = { Run: async () => ({ Kind: 'Failed', ErrorMessage: 'unused', PromptRunID: null }) };

    it("reads the Standards Reviewer prompt's configuration", async () => {
        const asked: string[] = [];
        const configuration: StoredPromptConfiguration = { Template: 'T', Models: ['Gemini 3.8 Flash@10'] };
        const reader: StoredPromptConfigurationReader = { Read: async (name) => (asked.push(name), configuration) };
        expect(await new PromptReviewer(unused, reader).Configuration(user)).toEqual(configuration);
        expect(asked).toEqual([STANDARDS_REVIEWER_PROMPT]);
    });

    it('is null when the prompt is not installed or the read throws', async () => {
        expect(await new PromptReviewer(unused, { Read: async () => null }).Configuration(user)).toBeNull();
        expect(await new PromptReviewer(unused, { Read: async () => { throw new Error('down'); } }).Configuration(user)).toBeNull();
    });
});
