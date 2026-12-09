import { LogError, type UserInfo } from '@memberjunction/core';
import { StandardAuthoringRules, type IntakeMode, type ResponseType } from '@mj-biz-apps/credentialing-core';
import type {
    HandbookProposalSection,
    HandbookProposalStandard,
    HandbookReader,
    HandbookReaderRequest,
    HandbookReaderResult,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { TextWindows, WindowNote } from '../reading/PromptEvidenceReader.js';
import { FailedRunResult, MJStoredPromptRunner, type StoredPromptRunner } from '../reading/PromptRunner.js';

/** The stored prompt that proposes sections and standards from handbook text (`metadata/prompts/.credentialing-authoring-prompts.json`). */
export const HANDBOOK_READER_PROMPT = 'Credentialing: Handbook Reader';

/** Why a reply that does not match the handbook proposal schema fails. */
export const HANDBOOK_ANSWER_SHAPE_REASON = 'The handbook reader did not answer in the required proposal form.';

const VALID_RESPONSE_TYPES: ReadonlySet<ResponseType> = new Set<ResponseType>(['Attestation', 'Narrative', 'Evidence', 'Composite']);
const VALID_INTAKE_MODES: ReadonlySet<IntakeMode> = new Set<IntakeMode>(['Manual', 'Locate', 'Prefill']);

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value != null && !Array.isArray(value);
}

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
            // try the next candidate
        }
    }
    return null;
}

function optionalString(value: unknown): string | null | undefined {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function parseStandard(raw: unknown): HandbookProposalStandard | null {
    if (!isRecord(raw)) return null;
    if (typeof raw.code !== 'string' || typeof raw.statement !== 'string') return null;
    const code = StandardAuthoringRules.NormalizeCode(raw.code);
    const statement = raw.statement.trim();
    if (code.length === 0 || statement.length === 0) return null;
    if (typeof raw.responseType !== 'string' || !VALID_RESPONSE_TYPES.has(raw.responseType as ResponseType)) return null;
    if (typeof raw.intakeMode !== 'string' || !VALID_INTAKE_MODES.has(raw.intakeMode as IntakeMode)) return null;
    const guidance = optionalString(raw.guidance);
    const evidenceHint = optionalString(raw.evidenceHint);
    if (guidance === undefined || evidenceHint === undefined) return null;
    return {
        Code: code,
        Statement: statement,
        Guidance: guidance,
        ResponseType: raw.responseType as ResponseType,
        IntakeMode: raw.intakeMode as IntakeMode,
        EvidenceHint: evidenceHint,
    };
}

function parseSection(raw: unknown): HandbookProposalSection | null {
    if (!isRecord(raw)) return null;
    if (typeof raw.number !== 'string' || typeof raw.name !== 'string' || !Array.isArray(raw.standards)) return null;
    const number = raw.number.trim();
    const name = raw.name.trim();
    if (number.length === 0 || name.length === 0) return null;
    const standards: HandbookProposalStandard[] = [];
    for (const item of raw.standards) {
        const parsed = parseStandard(item);
        if (parsed == null) return null;
        standards.push(parsed);
    }
    return { Number: number, Name: name, Standards: standards };
}

/**
 * Parses `{ sections, notUsed }` returned by `Credentialing: Handbook Reader` against the strict
 * proposal schema. Any malformed section, invalid response type or intake mode, or non-JSON reply
 * fails with {@link HANDBOOK_ANSWER_SHAPE_REASON}.
 */
export function ParseHandbookProposal(raw: string, promptRunID: string | null): HandbookReaderResult {
    const obj = jsonObjectIn(raw);
    if (obj == null || !Array.isArray(obj.sections) || !Array.isArray(obj.notUsed)) {
        return { Kind: 'Failed', Reason: HANDBOOK_ANSWER_SHAPE_REASON };
    }
    const sections: HandbookProposalSection[] = [];
    for (const rawSection of obj.sections) {
        const parsed = parseSection(rawSection);
        if (parsed == null) {
            return { Kind: 'Failed', Reason: HANDBOOK_ANSWER_SHAPE_REASON };
        }
        sections.push(parsed);
    }
    const notUsed: string[] = [];
    for (const item of obj.notUsed) {
        if (typeof item !== 'string') {
            return { Kind: 'Failed', Reason: HANDBOOK_ANSWER_SHAPE_REASON };
        }
        const trimmed = item.trim();
        if (trimmed.length > 0) {
            notUsed.push(trimmed);
        }
    }
    return { Kind: 'Proposed', Sections: sections, NotUsed: notUsed, PromptRunID: promptRunID };
}

function mergeProposalParts(parts: Array<{ Sections: HandbookProposalSection[]; NotUsed: string[] }>): {
    Sections: HandbookProposalSection[];
    NotUsed: string[];
} {
    const mergedSections: HandbookProposalSection[] = [];
    const byNumber = new Map<string, HandbookProposalSection>();
    const seenCodes = new Set<string>();
    const notUsed: string[] = [];
    const seenNotUsed = new Set<string>();

    for (const part of parts) {
        for (const sec of part.Sections) {
            const numKey = sec.Number.trim().toLowerCase();
            let target = byNumber.get(numKey);
            if (target == null) {
                target = { Number: sec.Number, Name: sec.Name, Standards: [] };
                byNumber.set(numKey, target);
                mergedSections.push(target);
            }
            for (const std of sec.Standards) {
                const codeKey = StandardAuthoringRules.NormalizeCode(std.Code).toLowerCase();
                if (seenCodes.has(codeKey)) {
                    continue;
                }
                seenCodes.add(codeKey);
                target.Standards.push(std);
            }
        }
        for (const note of part.NotUsed) {
            if (!seenNotUsed.has(note)) {
                seenNotUsed.add(note);
                notUsed.push(note);
            }
        }
    }

    return { Sections: mergedSections.filter((s) => s.Standards.length > 0), NotUsed: notUsed };
}

/**
 * {@link HandbookReader} over the stored prompt `Credentialing: Handbook Reader` (review plan Task 19,
 * FR-2.8). Text longer than a single read window is processed in overlapping windows and merged by
 * section number and standard code. Writes nothing to credentialing tables.
 */
export class PromptHandbookReader implements HandbookReader {
    public constructor(private readonly runner: StoredPromptRunner = new MJStoredPromptRunner()) {}

    public async Read(request: HandbookReaderRequest, contextUser: UserInfo): Promise<HandbookReaderResult> {
        const windows = TextWindows(request.Text);
        const parts: Array<{ Sections: HandbookProposalSection[]; NotUsed: string[] }> = [];
        let lastRunID: string | null = null;

        for (const window of windows) {
            const run = await this.runner.Run(
                HANDBOOK_READER_PROMPT,
                {
                    Data: {
                        ProgramName: request.Program.Name,
                        OrganizationName: request.Program.OrganizationName,
                        SubjectNoun: request.Program.SubjectNoun,
                        ProgramType: request.Program.ProgramType,
                        FileName: request.FileName,
                        WindowNote: WindowNote(window),
                        HandbookText: window.Text,
                    },
                    Messages: null,
                },
                contextUser,
            );
            if (run.Kind !== 'Ran') {
                LogError(`Credentialing: reading handbook ${request.FileName} could not run: ${run.ErrorMessage}`);
                return FailedRunResult(run);
            }
            const parsed = ParseHandbookProposal(run.Text, run.PromptRunID);
            if (parsed.Kind !== 'Proposed') {
                LogError(`Credentialing: handbook reader reply (prompt run ${run.PromptRunID ?? 'none'}) did not parse: ${parsed.Reason}`);
                return parsed;
            }
            parts.push({ Sections: parsed.Sections, NotUsed: parsed.NotUsed });
            lastRunID = parsed.PromptRunID;
        }

        const merged = mergeProposalParts(parts);
        return { Kind: 'Proposed', Sections: merged.Sections, NotUsed: merged.NotUsed, PromptRunID: lastRunID };
    }
}
