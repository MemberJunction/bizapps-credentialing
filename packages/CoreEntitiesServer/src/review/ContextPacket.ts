import { createHash } from 'node:crypto';
import type { IMetadataProvider, RunViewParams, UserInfo } from '@memberjunction/core';
import { CredentialingEntity, FollowUpRules, NOT_FOUND_REASON, type ApplicationKind, type VisitInterviewAnswer, type VisitInterviewStatus } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingEvidenceDocumentEntity, mjBizAppsCredentialingProgramEntity, mjBizAppsCredentialingStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { ApplicationScopeSupport } from '../operations/ApplicationScopeSupport.js';
import { LoadComparableAnswers } from '../operations/ComparableAnswers.js';
import { AssertUuid, QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { UUIDsEqual } from '@memberjunction/global';
import type { VisitInterviewResult } from '../visits/BaseVisitInterviewProvider.js';
import { VisitInterviews } from '../visits/VisitInterviews.js';

/** The longest stretch of one document's text a packet carries. */
export const MAX_PASSAGE_CHARACTERS = 60_000;
/** The most document text one packet carries in all. */
export const MAX_PACKET_PASSAGE_CHARACTERS = 150_000;
/** The most staff interview text one packet carries in all. */
export const MAX_INTERVIEW_CHARACTERS = 60_000;
/** Appended to a passage that was cut at a limit. */
export const PASSAGE_CUT_NOTE = '\n[The rest of this document is not included.]';

/**
 * Everything the Standards Reviewer reads for one standard of one application (FR-8.5): the program's
 * words (every one reaches the prompt as a parameter), the standard, the applicant's answer with its
 * citations, the text of the applicant's own documents, open discrepancies, anonymized comparable
 * answers and what the applicant's staff said in site visit interviews. Assembled deterministically: identical data yields an identical packet and hash.
 */
export interface ContextPacket {
    /** When the application was submitted (`YYYY-MM-DD`, UTC): the date the file speaks for, so "current" or "each year" can be judged without the model's own clock. */
    Application: { SubmittedOn: string | null };
    Program: { Name: string; OrganizationName: string; SubjectNoun: string; ProgramType: mjBizAppsCredentialingProgramEntity['ProgramType'] };
    Standard: { Code: string; Statement: string; Guidance: string | null; EvidenceHint: string | null; ResponseType: mjBizAppsCredentialingStandardEntity['ResponseType'] };
    Response: { Text: string | null; SelfAssessment: string | null; SourceLabel: string | null; IsCarriedForward: boolean };
    Citations: { DocumentName: string; Excerpt: string }[];
    Passages: { DocumentID: string; DocumentName: string; Text: string }[];
    /**
     * Documents the applicant supplied for this standard whose text could not be read (an image-only scan,
     * a file the extractor could not open, one not yet recognized): the reviewer knows evidence exists that
     * no one could read, which is not the same as no evidence (review plan Task 17, FR-8.5).
     */
    UnreadableDocuments: { DocumentName: string; Requirement: string | null; Reason: string }[];
    OpenDiscrepancies: { Expected: string | null; Found: string | null }[];
    Comparables: string[];
    /**
     * What the applicant's staff said about this standard in site visit interviews, one entry per finished
     * interview. No name or job title: more reviewers read a finding than may read the interviews.
     */
    StaffInterviews: {
        Interviews: Pick<VisitInterviewAnswer, 'Point' | 'Note' | 'Quotes'>[][];
        /** Finished interviews not included: past {@link MAX_INTERVIEW_CHARACTERS}, or not readable on this server. */
        LeftOut: number;
    };
}

/** The rows a packet is assembled from, as read; {@link ContextPacketBuilder.Assemble} filters and orders them. */
export interface PacketRows {
    ApplicationID: string;
    SubjectID: string;
    SubmittedAt: Date | string | null;
    Program: ContextPacket['Program'];
    Standard: ContextPacket['Standard'] & { ID: string };
    Response: { ID: string; SubjectID: string; ResponseText: string | null; SelfAssessment: string | null; SourceLabel: string | null; SourceType: string | null } | null;
    Citations: { StandardResponseID: string; SubjectID: string; EvidenceDocumentID: string; Excerpt: string }[];
    /** The documents frozen on the application (`ApplicationDocument`). */
    Documents: {
        ID: string;
        SubjectID: string;
        FileName: string;
        ExtractedText: string | null;
        TextStatus: mjBizAppsCredentialingEvidenceDocumentEntity['TextStatus'];
        TextNote: string | null;
        DocumentRequirementID: string | null;
        DocumentRequirement: string | null;
    }[];
    /** Documents with a current extraction for this standard. */
    ExtractedDocumentIDs: string[];
    /** Document requirements a source of this standard reads (`ResponseSource`). */
    BoundRequirementIDs: string[];
    Discrepancies: { SubjectID: string; ExpectedValue: string | null; FoundValue: string | null }[];
    /** Already redacted (`ComparableRedaction`). */
    Comparables: string[];
    /** The standard's staff interviews (`VisitInterviews.FinishedResults`). */
    Interviews: { Finished: VisitInterviewResult[]; Unavailable: number };
}

function lower(id: string): string {
    return id.toLowerCase();
}

function compareText(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

/** A JSON text with object keys in sorted order, so equal values always serialize alike. */
function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
    }
    if (value != null && typeof value === 'object') {
        const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => compareText(a, b));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
    }
    return JSON.stringify(value ?? null);
}

interface ApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Kind: ApplicationKind | null;
    SubmittedAt: Date | string | null;
}

interface ProgramRow {
    Name: string;
    AccreditingOrganizationID: string;
    AccreditingOrganization: string | null;
    SubjectNoun: string;
    ProgramType: ContextPacket['Program']['ProgramType'];
}

interface StandardRow {
    ID: string;
    ProgramVersionID: string;
    Code: string;
    Statement: string;
    Guidance: string | null;
    EvidenceHint: string | null;
    ResponseType: ContextPacket['Standard']['ResponseType'];
    LineageKey: string;
}

/**
 * Builds the Standards Reviewer's context packet (plan Task 8, FR-8.5). {@link Build} reads, as the
 * system user, only rows keyed by the application, its subject and the standard; {@link Assemble}
 * keeps only the subject's own rows and orders everything, so the packet holds nothing of another
 * subject and identical data yields an identical packet.
 */
export class ContextPacketBuilder {
    /** Reads the rows of one standard of one application and assembles its packet. */
    public static async Build(applicationID: string, standardID: string, provider: IMetadataProvider, system: UserInfo): Promise<ContextPacket> {
        return ContextPacketBuilder.Assemble(await ContextPacketBuilder.read(AssertUuid(applicationID), AssertUuid(standardID), provider, system));
    }

    /** The packet of `rows`: the subject's own rows only, in a fixed order. */
    public static Assemble(rows: PacketRows): ContextPacket {
        const subject = lower(rows.SubjectID);
        const documents = rows.Documents.filter((d) => UUIDsEqual(d.SubjectID, subject)).sort((a, b) => compareText(a.FileName, b.FileName) || compareText(lower(a.ID), lower(b.ID)));
        const documentByID = new Map(documents.map((d) => [lower(d.ID), d]));
        const response = rows.Response != null && UUIDsEqual(rows.Response.SubjectID, subject) ? rows.Response : null;
        const citations = response == null ? [] : rows.Citations.filter((c) => lower(c.SubjectID) === subject && lower(c.StandardResponseID) === lower(response.ID) && documentByID.has(lower(c.EvidenceDocumentID)));
        return {
            Application: { SubmittedOn: ContextPacketBuilder.dateOnly(rows.SubmittedAt) },
            Program: { ...rows.Program },
            Standard: {
                Code: rows.Standard.Code,
                Statement: rows.Standard.Statement,
                Guidance: rows.Standard.Guidance,
                EvidenceHint: rows.Standard.EvidenceHint,
                ResponseType: rows.Standard.ResponseType,
            },
            Response: {
                Text: response?.ResponseText ?? null,
                SelfAssessment: response?.SelfAssessment ?? null,
                SourceLabel: response?.SourceLabel ?? null,
                IsCarriedForward: response?.SourceType === 'Prior Response',
            },
            Citations: citations
                .map((c) => ({ DocumentName: documentByID.get(lower(c.EvidenceDocumentID))!.FileName, Excerpt: c.Excerpt }))
                .sort((a, b) => compareText(a.DocumentName, b.DocumentName) || compareText(a.Excerpt, b.Excerpt)),
            Passages: ContextPacketBuilder.passages(documents, citations, rows.ExtractedDocumentIDs),
            UnreadableDocuments: ContextPacketBuilder.unreadable(documents, citations, rows.ExtractedDocumentIDs, rows.BoundRequirementIDs),
            OpenDiscrepancies: rows.Discrepancies.filter((d) => UUIDsEqual(d.SubjectID, subject) && (d.ExpectedValue != null || d.FoundValue != null))
                .map((d) => ({ Expected: d.ExpectedValue, Found: d.FoundValue }))
                .sort((a, b) => compareText(a.Expected ?? '', b.Expected ?? '') || compareText(a.Found ?? '', b.Found ?? '')),
            Comparables: [...rows.Comparables],
            StaffInterviews: ContextPacketBuilder.staffInterviews(rows.Interviews),
        };
    }

    private static dateOnly(value: Date | string | null): string | null {
        if (value == null) return null;
        const date = value instanceof Date ? value : new Date(value);
        return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
    }

    /** The SHA-256 of the packet's canonical JSON. */
    public static Hash(packet: ContextPacket): string {
        return createHash('sha256').update(canonicalJson(packet), 'utf8').digest('hex');
    }

    /**
     * The documents the reviewer reads: those the answer cites and those with a current extraction for
     * the standard; when there are none, every document frozen on the application. Each is cut at
     * {@link MAX_PASSAGE_CHARACTERS}, and the packet's passages at {@link MAX_PACKET_PASSAGE_CHARACTERS}.
     */
    private static passages(documents: PacketRows['Documents'], citations: PacketRows['Citations'], extracted: readonly string[]): ContextPacket['Passages'] {
        const chosen = new Set([...citations.map((c) => lower(c.EvidenceDocumentID)), ...extracted.map(lower)]);
        const withText = documents.filter((d) => ContextPacketBuilder.hasText(d));
        const selected = chosen.size > 0 ? withText.filter((d) => chosen.has(lower(d.ID))) : withText;
        const passages: ContextPacket['Passages'] = [];
        let budget = MAX_PACKET_PASSAGE_CHARACTERS;
        for (const document of selected) {
            if (budget <= 0) break;
            const limit = Math.min(MAX_PASSAGE_CHARACTERS, budget);
            const text = document.ExtractedText!;
            const cut = text.length > limit;
            passages.push({ DocumentID: document.ID, DocumentName: document.FileName, Text: cut ? text.slice(0, limit) + PASSAGE_CUT_NOTE : text });
            budget -= Math.min(text.length, limit);
        }
        return passages;
    }

    /**
     * The documents without usable text the reviewer is told about: those the answer cites, those of a
     * requirement a source of this standard reads, and — when nothing is cited or extracted, so the
     * passages are every document — every one. Ordered as the documents are (by name).
     */
    private static unreadable(documents: PacketRows['Documents'], citations: PacketRows['Citations'], extracted: readonly string[], boundRequirementIDs: readonly string[]): ContextPacket['UnreadableDocuments'] {
        const chosen = new Set([...citations.map((c) => lower(c.EvidenceDocumentID)), ...extracted.map(lower)]);
        const bound = new Set(boundRequirementIDs.map(lower));
        return documents
            .filter((d) => !ContextPacketBuilder.hasText(d))
            .filter((d) => chosen.size === 0 || chosen.has(lower(d.ID)) || (d.DocumentRequirementID != null && bound.has(lower(d.DocumentRequirementID))))
            .map((d) => ({ DocumentName: d.FileName, Requirement: d.DocumentRequirement, Reason: ContextPacketBuilder.unreadableReason(d) }));
    }

    /** The interviews in a fixed order, whole ones only, up to {@link MAX_INTERVIEW_CHARACTERS}. */
    private static staffInterviews(rows: PacketRows['Interviews']): ContextPacket['StaffInterviews'] {
        const interviews: ContextPacket['StaffInterviews']['Interviews'] = [];
        let leftOut = rows.Unavailable;
        let budget = MAX_INTERVIEW_CHARACTERS;
        for (const result of [...rows.Finished].sort((a, b) => compareText(lower(a.SiteVisitInterviewID), lower(b.SiteVisitInterviewID)))) {
            const answers = result.Answers.map(({ Point, Note, Quotes }) => ({ Point, Note, Quotes: [...Quotes] }));
            const length = answers.reduce((sum, a) => sum + a.Point.length + (a.Note?.length ?? 0) + a.Quotes.join('').length, 0);
            if (length > budget) {
                leftOut++;
                continue;
            }
            interviews.push(answers);
            budget -= length;
        }
        return { Interviews: interviews, LeftOut: leftOut };
    }

    private static hasText(document: PacketRows['Documents'][number]): boolean {
        return document.ExtractedText != null && document.ExtractedText.trim().length > 0;
    }

    /** Why a document has no usable text, in plain words: the extractor's own note when it left one. */
    private static unreadableReason(document: PacketRows['Documents'][number]): string {
        const note = document.TextNote?.trim() ?? '';
        if (note.length > 0) {
            return note;
        }
        switch (document.TextStatus) {
            case 'No Text Found':
                return 'No text could be found in this document.';
            case 'Could Not Read':
                return 'This document could not be read.';
            case 'Awaiting Recognition':
                return 'The text of this document has not been read yet.';
            default:
                return 'This document contains no text.';
        }
    }

    private static async read(applicationID: string, standardID: string, provider: IMetadataProvider, system: UserInfo): Promise<PacketRows> {
        const [first, second] = ContextPacketBuilder.params(applicationID, standardID);
        const [apps, programs, standards] = (await RunSimpleViews(provider, system, first, 'ContextPacket.Batch1')) as [ApplicationRow[], ProgramRow[], StandardRow[]];
        const application = apps[0];
        const program = programs[0];
        const standard = standards[0];
        if (application == null || program == null || standard == null || lower(standard.ProgramVersionID) !== lower(application.ProgramVersionID)) {
            throw new Error(NOT_FOUND_REASON);
        }
        const kind = application.Kind ?? 'Initial';
        if (FollowUpRules.IsFollowUpKind(kind)) {
            const scoped = await ApplicationScopeSupport.LoadScopedStandardIDs(application.ID, kind, provider);
            if (scoped != null && !scoped.has(lower(standard.ID))) {
                throw new Error(NOT_FOUND_REASON);
            }
        }
        const [responses, citations, documents, extractions, discrepancies, sources, interviews] = (await RunSimpleViews(provider, system, second, 'ContextPacket.Batch2')) as [
            NonNullable<PacketRows['Response']>[],
            PacketRows['Citations'],
            PacketRows['Documents'],
            { EvidenceDocumentID: string }[],
            PacketRows['Discrepancies'],
            { DocumentRequirementID: string | null }[],
            { ID: string; Status: VisitInterviewStatus }[],
        ];
        const [comparables, results] = await Promise.all([
            LoadComparableAnswers(provider, system, {
                OrganizationID: program.AccreditingOrganizationID,
                SubjectID: application.SubjectID,
                LineageKey: standard.LineageKey,
            }),
            VisitInterviews.FinishedResults(interviews, provider),
        ]);
        return {
            ApplicationID: application.ID,
            SubjectID: application.SubjectID,
            SubmittedAt: application.SubmittedAt,
            Program: { Name: program.Name, OrganizationName: program.AccreditingOrganization ?? '', SubjectNoun: program.SubjectNoun, ProgramType: program.ProgramType },
            Standard: standard,
            Response: responses[0] ?? null,
            Citations: citations,
            Documents: documents,
            ExtractedDocumentIDs: extractions.map((e) => e.EvidenceDocumentID),
            BoundRequirementIDs: sources.map((r) => r.DocumentRequirementID).filter((id): id is string => id != null),
            Discrepancies: discrepancies,
            Comparables: comparables.map((c) => c.Text),
            Interviews: results,
        };
    }

    /** The two batches of reads; every filter is keyed by the application or the standard, never by caller text. */
    private static params(applicationID: string, standardID: string): [RunViewParams[], RunViewParams[]] {
        const app = `'${QuoteSql(applicationID)}'`;
        const std = `'${QuoteSql(standardID)}'`;
        const responses = `(SELECT r.ID FROM [__mj_BizAppsCredentialing].[vwStandardResponses] r WHERE r.ApplicationID = ${app} AND r.StandardID = ${std})`;
        const frozen = `(SELECT d.EvidenceDocumentID FROM [__mj_BizAppsCredentialing].[vwApplicationDocuments] d WHERE d.ApplicationID = ${app} AND d.EvidenceDocumentID IS NOT NULL)`;
        const simple = (EntityName: string, ExtraFilter: string, Fields: string[], OrderBy?: string): RunViewParams => ({
            EntityName,
            ExtraFilter,
            Fields,
            OrderBy,
            ResultType: 'simple',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
        });
        return [
            [
                simple(CredentialingEntity.Application, `ID = ${app}`, ['ID', 'SubjectID', 'ProgramVersionID', 'Kind', 'SubmittedAt']),
                simple(
                    CredentialingEntity.Program,
                    `ID IN (SELECT v.ProgramID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] v INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ProgramVersionID = v.ID WHERE a.ID = ${app})`,
                    ['Name', 'AccreditingOrganizationID', 'AccreditingOrganization', 'SubjectNoun', 'ProgramType'],
                ),
                simple(CredentialingEntity.Standard, `ID = ${std}`, ['ID', 'ProgramVersionID', 'Code', 'Statement', 'Guidance', 'EvidenceHint', 'ResponseType', 'LineageKey']),
            ],
            [
                simple(CredentialingEntity.StandardResponse, `ApplicationID = ${app} AND StandardID = ${std}`, ['ID', 'SubjectID', 'ResponseText', 'SelfAssessment', 'SourceLabel', 'SourceType']),
                simple(CredentialingEntity.ResponseCitation, `StandardResponseID IN ${responses}`, ['StandardResponseID', 'SubjectID', 'EvidenceDocumentID', 'Excerpt'], 'ID'),
                simple(CredentialingEntity.EvidenceDocument, `ID IN ${frozen}`, ['ID', 'SubjectID', 'FileName', 'ExtractedText', 'TextStatus', 'TextNote', 'DocumentRequirementID', 'DocumentRequirement'], 'ID'),
                simple(CredentialingEntity.Extraction, `StandardID = ${std} AND IsSuperseded = 0 AND EvidenceDocumentID IN ${frozen}`, ['EvidenceDocumentID'], 'ID'),
                simple(
                    CredentialingEntity.ReviewObservation,
                    `ApplicationID = ${app} AND StandardID = ${std} AND ObservationType = 'Discrepancy' AND Status = 'Open' AND IsSuperseded = 0 AND EvaluationRunID IS NULL`,
                    ['SubjectID', 'ExpectedValue', 'FoundValue'],
                    'ID',
                ),
                simple(CredentialingEntity.ResponseSource, `StandardID = ${std} AND DocumentRequirementID IS NOT NULL`, ['DocumentRequirementID'], 'ID'),
                { ...simple(CredentialingEntity.SiteVisitInterview, `ApplicationID = ${app} AND StandardID = ${std} AND Status <> 'Cancelled'`, ['ID', 'Status'], 'ID'), BypassCache: true },
            ],
        ];
    }
}
