import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.GetProvenance`: one AI-written observation, or one extraction. */
export type GetProvenanceInput = { ObservationID: string } | { ExtractionID: string };

/** One model call behind an AI row (FR-8.4). */
export interface ProvenanceStep {
    /** The stored prompt's name. */
    Prompt: string;
    /** The composed template's version as recorded in the run; null when the run predates version stamping. */
    TemplateVersion: string | null;
    Model: string | null;
    Tokens: number | null;
    LatencyMs: number | null;
    /** Null when the platform recorded no cost for the call; never 0 for "unknown". */
    Cost: number | null;
}

/** How an AI row came to be: its run and the model calls. */
export interface ProvenanceHow {
    /** The review run that wrote an observation; null for an extraction (the reading queue keeps no run row). */
    RunID: string | null;
    StartedAt: string | null;
    Steps: ProvenanceStep[];
}

/** The What / Why / How panel of an AI row. */
export interface ProvenanceView {
    What: string;
    Why: string;
    How: ProvenanceHow;
}

/**
 * Returns the What / Why / How of an AI-written observation or extraction (FR-8.4): the row's text,
 * its reasoning, and the run and model calls behind it (template version, model, tokens, latency,
 * cost). Staff, an assigned reviewer for a standard in scope, the committee and the signatory;
 * applicants keep the What / Why / How text of their own workspace and have no call here.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetProvenance)
export class GetProvenanceOperation extends BaseRemotableOperation<GetProvenanceInput, ProvenanceView> {
    public readonly OperationKey: string = CredentialingOperation.GetProvenance;
}
