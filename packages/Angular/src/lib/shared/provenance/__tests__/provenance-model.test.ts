import { describe, expect, it } from 'vitest';
import { DescribeProvenanceStep, DescribeRun, PROVENANCE_NOT_RECORDED } from '../provenance-model';

describe('provenance-model', () => {
    it('describes a model call with tokens, latency and cost', () => {
        expect(DescribeProvenanceStep({ Prompt: 'Credentialing: Standards Reviewer', TemplateVersion: 'af708d8d1310', Model: 'Gemini 3.8 Flash', Tokens: 1234, LatencyMs: 2400, Cost: 0.0012345 })).toEqual({
            Prompt: 'Credentialing: Standards Reviewer',
            Template: 'af708d8d1310',
            Model: 'Gemini 3.8 Flash',
            Tokens: '1,234 tokens',
            Latency: '2.4 s',
            Cost: '$0.0012',
        });
    });

    it('says a missing cost was not recorded, never $0', () => {
        const step = DescribeProvenanceStep({ Prompt: 'P', TemplateVersion: null, Model: null, Tokens: null, LatencyMs: null, Cost: null });
        expect(step).toEqual({ Prompt: 'P', Template: 'Version not recorded', Model: PROVENANCE_NOT_RECORDED, Tokens: PROVENANCE_NOT_RECORDED, Latency: PROVENANCE_NOT_RECORDED, Cost: 'Cost not recorded' });
    });

    it('keeps a real zero cost as $0.0000', () => {
        expect(DescribeProvenanceStep({ Prompt: 'P', TemplateVersion: null, Model: 'M', Tokens: 0, LatencyMs: 350, Cost: 0 }).Cost).toBe('$0.0000');
        expect(DescribeProvenanceStep({ Prompt: 'P', TemplateVersion: null, Model: 'M', Tokens: 0, LatencyMs: 350, Cost: 0 }).Latency).toBe('350 ms');
    });

    it('names the run, or says the row came from reading a document', () => {
        expect(DescribeRun({ RunID: 'ABCDEF12-0000-4000-8000-000000000001', StartedAt: '2026-11-18T12:00:00.000Z', Steps: [] })).toContain('AI review run ABCDEF12');
        expect(DescribeRun({ RunID: null, StartedAt: null, Steps: [] })).toBe('Written while the assistant read an uploaded document.');
    });
});
