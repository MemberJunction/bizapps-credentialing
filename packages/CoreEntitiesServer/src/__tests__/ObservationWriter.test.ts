import { describe, expect, it } from 'vitest';
import { ObservationRules, RESPONSE_VERIFIER_AGENT, STANDARDS_REVIEWER_AGENT } from '@mj-biz-apps/credentialing-core';
import { DiscrepancyBody, ObservationWriter, type SupersedeCandidate, type VerdictAnswer } from '../review/ObservationWriter.js';

const APP = 'A0000000-0000-4000-8000-0000000000A1';
const STANDARD = '51000000-0000-4000-8000-000000000001';
const OTHER_STANDARD = '51000000-0000-4000-8000-000000000002';
const DOC = 'D0000000-0000-4000-8000-000000000001';
const EVAL = 'E0000000-0000-4000-8000-000000000001';
const TEXT = 'Board minutes.\nThe board approved the written governance policy on 3 March.\nNothing else.';
const QUOTE = 'The board approved the written governance policy on 3 March.';

function answer(overrides: Partial<VerdictAnswer> = {}): VerdictAnswer {
    return {
        Kind: 'Verdict',
        Verdict: 'Met',
        Body: 'The policy was approved.',
        Reasoning: 'The minutes record the approval.',
        Confidence: 0.9,
        BoardAction: false,
        Excerpt: QUOTE,
        DocumentID: DOC,
        PromptRunID: 'F0000000-0000-4000-8000-000000000001',
        ...overrides,
    };
}

const DOCUMENTS = [{ ID: DOC, Text: TEXT }];

describe('ObservationWriter.Plan', () => {
    it('routes a verdict through ObservationRules.Route and locates the excerpt in the stored text', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ Verdict: 'Deficient' }), Mode: 'AI Assisted', ResponseType: 'Narrative', Documents: DOCUMENTS });
        expect(plan.Refused).toBe(0);
        expect(plan.Rows).toHaveLength(1);
        const [row] = plan.Rows;
        const routed = ObservationRules.Route('Deficient', false)[0];
        expect([row.ObservationType, row.Severity, row.Lane]).toEqual([routed.Type, routed.Severity, routed.Lane]);
        expect(row.Verdict).toBe('Deficient');
        expect(row.EvidenceDocumentID).toBe(DOC);
        expect(TEXT.slice(row.StartOffset!, row.EndOffset!)).toBe(QUOTE);
        expect(row.Excerpt).toBe(QUOTE);
        expect(row.AgentName).toBe(STANDARDS_REVIEWER_AGENT);
    });

    it('refuses an Evidence finding whose quote is not in the document, and writes nothing for it', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ Excerpt: 'The board never met in 2025 at all.', BoardAction: true }), Mode: 'AI Automated', ResponseType: 'Evidence', Documents: DOCUMENTS });
        expect(plan).toEqual({ Rows: [], Refused: 1 });
    });

    it('stores a non-Evidence finding without the excerpt or locator when the quote is not in the document', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ Excerpt: 'The board never met in 2025 at all.' }), Mode: 'AI Assisted', ResponseType: 'Narrative', Documents: DOCUMENTS });
        expect(plan.Refused).toBe(0);
        expect(plan.Rows[0]).toMatchObject({ Excerpt: null, EvidenceDocumentID: null, StartOffset: null, EndOffset: null });
    });

    it('refuses a Met verdict on an Evidence standard that cites nothing', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ Excerpt: null, DocumentID: null }), Mode: 'AI Assisted', ResponseType: 'Evidence', Documents: DOCUMENTS });
        expect(plan).toEqual({ Rows: [], Refused: 1 });
    });

    it('never locates a quote in a document that is not one of the application\'s', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ DocumentID: 'D0000000-0000-4000-8000-0000000000FF' }), Mode: 'AI Assisted', ResponseType: 'Evidence', Documents: DOCUMENTS });
        expect(plan.Refused).toBe(1);
    });

    it('adds the applicant-visible board-action flag, which asserts no defect', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ BoardAction: true }), Mode: 'AI Assisted', ResponseType: 'Narrative', Documents: DOCUMENTS });
        expect(plan.Rows).toHaveLength(2);
        const flag = plan.Rows[1];
        expect(flag).toMatchObject({ ObservationType: 'Flag', Lane: 'With Applicant', IsBoardAction: true, Verdict: null, Body: ObservationRules.BoardActionBody, Reasoning: null });
    });

    it('adds one automated-result row carrying the verdict for an AI Automated standard', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer(), Mode: 'AI Automated', ResponseType: 'Narrative', Documents: DOCUMENTS });
        expect(plan.Rows.filter((r) => r.IsAutomatedResult)).toHaveLength(1);
        expect(plan.Rows.find((r) => r.IsAutomatedResult)).toMatchObject({ Verdict: 'Met', Lane: 'Internal' });
    });

    it('routes an injection attempt to a High Internal flag', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ Verdict: 'Injection Attempt', Excerpt: null, DocumentID: null }), Mode: 'AI Assisted', ResponseType: 'Evidence', Documents: DOCUMENTS });
        expect(plan.Rows[0]).toMatchObject({ ObservationType: 'Flag', Severity: 'High', Lane: 'Internal' });
    });

    it('clamps the confidence to 0..1', () => {
        const plan = ObservationWriter.Plan({ StandardID: STANDARD, Answer: answer({ Confidence: 7 }), Mode: 'AI Assisted', ResponseType: 'Narrative', Documents: DOCUMENTS });
        expect(plan.Rows[0].Confidence).toBe(1);
    });
});

describe('ObservationWriter.ToSupersede', () => {
    const row = (id: string, overrides: Partial<SupersedeCandidate> = {}): SupersedeCandidate => ({
        ID: id,
        ApplicationID: APP,
        StandardID: STANDARD,
        AuthorType: 'Agent',
        AgentName: STANDARDS_REVIEWER_AGENT,
        EvaluationRunID: null,
        IsSuperseded: false,
        ParentObservationID: null,
        IsImported: false,
        ...overrides,
    });

    it('supersedes only the same application, standard, agent and lane', () => {
        const current = [
            row('own'),
            row('other-agent', { AgentName: 'Response Verifier' }),
            row('other-standard', { StandardID: OTHER_STANDARD }),
            row('evaluation', { EvaluationRunID: EVAL }),
            row('human', { AuthorType: 'Human', AgentName: null }),
            row('already', { IsSuperseded: true }),
            row('reply', { ParentObservationID: 'own' }),
            row('imported', { IsImported: true }),
        ];
        expect(ObservationWriter.ToSupersede(current, { ApplicationID: APP, EvaluationRunID: null }, STANDARD)).toEqual(['own']);
    });

    it('an evaluation run never touches production rows', () => {
        const current = [row('production'), row('evaluation', { EvaluationRunID: EVAL })];
        expect(ObservationWriter.ToSupersede(current, { ApplicationID: APP, EvaluationRunID: EVAL }, STANDARD)).toEqual(['evaluation']);
    });

    it('scopes Response Verifier supersession to its own agent rows and formats fixed discrepancy body', () => {
        const current = [
            row('reviewer-row'),
            row('verifier-row', { AgentName: RESPONSE_VERIFIER_AGENT }),
        ];
        expect(
            ObservationWriter.ToSupersede(current, { ApplicationID: APP, EvaluationRunID: null }, STANDARD, RESPONSE_VERIFIER_AGENT),
        ).toEqual(['verifier-row']);
        expect(DiscrepancyBody('9', '12')).toBe('Instance data says "9". The confirmed answer says "12".');
    });
});
