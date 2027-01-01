import { LogError, type UserInfo } from '@memberjunction/core';
import type { AgentVerdict } from '@mj-biz-apps/credentialing-core';
import type { ContextPacket, ReviewerAnswer, ReviewerConfiguration, StandardsReviewer, SummaryAnswer } from '@mj-biz-apps/credentialing-core-entities-server';
import {
    FailedRunResult,
    MJStoredPromptConfigurationReader,
    MJStoredPromptRunner,
    type StoredPromptConfigurationReader,
    type StoredPromptRunner,
} from '../reading/PromptRunner.js';

/** The stored prompt that reviews one standard (`metadata/prompts/.credentialing-review-prompts.json`). */
export const STANDARDS_REVIEWER_PROMPT = 'Credentialing: Standards Reviewer';
/** The stored prompt that summarizes a run's findings. */
export const APPLICATION_SUMMARY_PROMPT = 'Credentialing: Application Summary';

/** Why a reply with a verdict outside the set fails (FR-8.8). */
export const VERDICT_OUTSIDE_SET_REASON = 'The assistant answered with a verdict that is not one of the allowed verdicts.';
/** Why a reply that is not the answer's shape fails. */
export const ANSWER_SHAPE_REASON = 'The assistant did not answer in the required form.';

/** Every verdict the reviewer may give (the `Verdict` CHECK of `ReviewObservation`). */
const VERDICTS: readonly AgentVerdict[] = ['Met', 'Deficient', 'Discrepancy', 'Unreadable', 'Injection Attempt'];

/** The reviewer prompt's answer (`metadata/prompts/output/standards-reviewer.example.json`). */
interface ReviewerReply {
    verdict: string;
    body: string;
    reasoning: string;
    confidence: number;
    boardAction: boolean;
    excerpt: string | null;
    documentId: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value != null && !Array.isArray(value);
}

/** The first JSON object in `raw`: the whole reply, a fenced block, or the outermost braces of prose around it. */
function jsonObjectIn(raw: string): Record<string, unknown> | null {
    const candidates = [raw.trim()];
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
    if (fenced != null) candidates.push(fenced[1].trim());
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));
    for (const candidate of candidates) {
        try {
            const parsed: unknown = JSON.parse(candidate);
            if (isRecord(parsed)) return parsed;
        } catch {
            // not this candidate
        }
    }
    return null;
}

function optionalText(value: unknown): string | null | undefined {
    if (value == null) return null;
    if (typeof value !== 'string') return undefined;
    return value.trim().length > 0 ? value : null;
}

/** The reply when it has the declared shape (extra keys, a severity among them, are ignored); null otherwise. */
function reviewerReply(value: Record<string, unknown> | null): ReviewerReply | null {
    if (value == null) return null;
    const { verdict, body, reasoning, confidence, boardAction } = value;
    const excerpt = optionalText(value.excerpt);
    const documentId = optionalText(value.documentId);
    if (typeof verdict !== 'string' || typeof body !== 'string' || typeof reasoning !== 'string' || typeof boardAction !== 'boolean') return null;
    if (typeof confidence !== 'number' || !Number.isFinite(confidence) || excerpt === undefined || documentId === undefined) return null;
    if (body.trim().length === 0) return null;
    return { verdict, body, reasoning, confidence, boardAction, excerpt, documentId: documentId?.trim() ?? null };
}

/**
 * Parses the reviewer prompt's reply: `{ verdict, body, reasoning, confidence, boardAction, excerpt,
 * documentId }`. A reply that is not that shape, or whose verdict is not one of the five, is `Failed`.
 * Any severity, type or lane in the reply is ignored: those come only from `ObservationRules.Route`.
 * Whether the excerpt is in the applicant's documents is decided by `ObservationWriter`, never here.
 */
export function ParseReviewerAnswer(raw: string, promptRunID: string | null): ReviewerAnswer {
    const reply = reviewerReply(jsonObjectIn(raw));
    if (reply == null) {
        return { Kind: 'Failed', Reason: ANSWER_SHAPE_REASON };
    }
    const verdict = VERDICTS.find((v) => v === reply.verdict);
    if (verdict == null) {
        return { Kind: 'Failed', Reason: VERDICT_OUTSIDE_SET_REASON };
    }
    return {
        Kind: 'Verdict',
        Verdict: verdict,
        Body: reply.body.trim(),
        Reasoning: reply.reasoning.trim(),
        Confidence: Math.min(1, Math.max(0, reply.confidence)),
        BoardAction: reply.boardAction,
        Excerpt: reply.excerpt,
        DocumentID: reply.documentId,
        PromptRunID: promptRunID,
    };
}

/** The program words every credentialing prompt takes as parameters (FR-8.6). */
function programData(program: ContextPacket['Program']): Record<string, string> {
    return { ProgramName: program.Name, OrganizationName: program.OrganizationName, SubjectNoun: program.SubjectNoun, ProgramType: program.ProgramType };
}

function listOr(lines: readonly string[], none: string): string {
    return lines.length > 0 ? lines.join('\n') : none;
}

/** The finished staff interviews, numbered so answers can be counted and compared; people are never named. */
function staffInterviewText({ Interviews: interviews, LeftOut: leftOut }: ContextPacket['StaffInterviews']): string {
    const blocks = interviews.map((answers, index) => {
        const lines = answers.map((a) => {
            const quotes = a.Quotes.length > 0 ? a.Quotes.map((q) => `"${q}"`).join(' ') : '(no answer recorded)';
            return `- ${a.Point}: ${quotes}${a.Note != null ? ` (scorer's note: ${a.Note})` : ''}`;
        });
        return [`<interview number="${index + 1}" of="${interviews.length}">`, ...lines, '</interview>'].join('\n');
    });
    if (leftOut > 0) {
        blocks.push(`(${leftOut} finished interviews could not be included here. Do not treat them as missing.)`);
    }
    return listOr(blocks, '(none)');
}

/**
 * The reviewer template's variables for a packet. The applicant's material (answer, citations, the
 * text of documents, comparable answers, staff interviews) is passed as delimited text the template marks as evidence,
 * never as instructions; every program word is its own parameter.
 */
export function ReviewerTemplateData(packet: ContextPacket): Record<string, string | null> {
    return {
        ...programData(packet.Program),
        SubmittedOn: packet.Application.SubmittedOn ?? 'not yet submitted',
        StandardCode: packet.Standard.Code,
        StandardStatement: packet.Standard.Statement,
        StandardGuidance: packet.Standard.Guidance,
        EvidenceHint: packet.Standard.EvidenceHint,
        ResponseType: packet.Standard.ResponseType,
        CitationRequired: packet.Standard.ResponseType === 'Evidence' ? 'yes' : 'no',
        ResponseText: packet.Response.Text ?? '',
        SelfAssessment: packet.Response.SelfAssessment ?? 'none given',
        SourceLabel: packet.Response.SourceLabel,
        CarriedForward: packet.Response.IsCarriedForward ? 'yes' : 'no',
        Citations: listOr(packet.Citations.map((c) => `- ${c.DocumentName}: "${c.Excerpt}"`), '(none)'),
        Passages: listOr(
            packet.Passages.map((p) => `<passage document-id="${p.DocumentID}" name="${p.DocumentName.replace(/"/g, "'")}">\n${p.Text}\n</passage>`),
            '(no document text)',
        ),
        UnreadableDocuments: listOr(
            packet.UnreadableDocuments.map((d) => `- ${d.DocumentName}${d.Requirement != null ? ` (requirement: ${d.Requirement})` : ''}: ${d.Reason}`),
            '(none)',
        ),
        Discrepancies: listOr(packet.OpenDiscrepancies.map((d) => `- Instance data says "${d.Expected ?? ''}"; the answer says "${d.Found ?? ''}".`), '(none)'),
        Comparables: listOr(packet.Comparables.map((c) => `<comparable>\n${c}\n</comparable>`), '(none)'),
        StaffInterviews: staffInterviewText(packet.StaffInterviews),
    };
}

/**
 * {@link StandardsReviewer} over the stored prompts `Credentialing: Standards Reviewer` and
 * `Credentialing: Application Summary` (plan Task 8). No model or no prompt is `CouldNotRun`; every
 * other failure, and a reply that does not parse, is `Failed` (the queue retries it).
 */
export class PromptReviewer implements StandardsReviewer {
    public constructor(
        private readonly runner: StoredPromptRunner = new MJStoredPromptRunner(),
        private readonly configuration: StoredPromptConfigurationReader = new MJStoredPromptConfigurationReader(),
    ) {}

    /** The reviewer prompt's composed template and model list, as a replay evaluation pins them (review plan Task 17). */
    public async Configuration(contextUser: UserInfo): Promise<ReviewerConfiguration | null> {
        try {
            return await this.configuration.Read(STANDARDS_REVIEWER_PROMPT, contextUser);
        } catch (err: unknown) {
            LogError(`Credentialing: reading the reviewer's configuration failed: ${err instanceof Error ? err.message : String(err)}`);
            return null;
        }
    }

    public async Review(packet: ContextPacket, contextUser: UserInfo): Promise<ReviewerAnswer> {
        const run = await this.runner.Run(STANDARDS_REVIEWER_PROMPT, { Data: ReviewerTemplateData(packet), Messages: null }, contextUser);
        if (run.Kind !== 'Ran') {
            LogError(`Credentialing: reviewing ${packet.Standard.Code} could not run: ${run.ErrorMessage}`);
            return FailedRunResult(run);
        }
        const answer = ParseReviewerAnswer(run.Text, run.PromptRunID);
        if (answer.Kind === 'Failed') {
            LogError(`Credentialing: the review of ${packet.Standard.Code} (prompt run ${run.PromptRunID ?? 'none'}) did not parse: ${answer.Reason}`);
        }
        return answer;
    }

    public async Summarize(findings: readonly string[], program: ContextPacket['Program'], contextUser: UserInfo): Promise<SummaryAnswer> {
        const data = { ...programData(program), Findings: findings.map((f) => `- ${f}`).join('\n') };
        const run = await this.runner.Run(APPLICATION_SUMMARY_PROMPT, { Data: data, Messages: null }, contextUser);
        if (run.Kind !== 'Ran') {
            return FailedRunResult(run);
        }
        return { Kind: 'Summary', Text: run.Text.trim(), PromptRunID: run.PromptRunID };
    }
}
