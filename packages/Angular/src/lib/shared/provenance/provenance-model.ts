import type { ProvenanceHow, ProvenanceStep } from '@mj-biz-apps/credentialing-core';

/** Shown for a value the platform did not record. */
export const PROVENANCE_NOT_RECORDED = 'Not recorded';

/** One model call, in words for the How panel. */
export interface ProvenanceStepText {
    Prompt: string;
    Template: string;
    Model: string;
    Tokens: string;
    Latency: string;
    Cost: string;
}

/** A model call in words: a missing cost reads "Cost not recorded", never `$0` (FR-8.4). */
export function DescribeProvenanceStep(step: ProvenanceStep): ProvenanceStepText {
    return {
        Prompt: step.Prompt,
        Template: step.TemplateVersion != null ? step.TemplateVersion : 'Version not recorded',
        Model: step.Model ?? PROVENANCE_NOT_RECORDED,
        Tokens: step.Tokens != null ? `${step.Tokens.toLocaleString('en-US')} tokens` : PROVENANCE_NOT_RECORDED,
        Latency: step.LatencyMs == null ? PROVENANCE_NOT_RECORDED : step.LatencyMs < 1000 ? `${step.LatencyMs} ms` : `${(step.LatencyMs / 1000).toFixed(1)} s`,
        Cost: step.Cost != null ? `$${step.Cost.toFixed(4)}` : 'Cost not recorded',
    };
}

/** The run line of the How panel. */
export function DescribeRun(how: ProvenanceHow): string {
    if (how.RunID == null) {
        return 'Written while the assistant read an uploaded document.';
    }
    const started = how.StartedAt != null ? ` started ${new Date(how.StartedAt).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}` : '';
    return `AI review run ${how.RunID.slice(0, 8).toUpperCase()}${started}.`;
}
