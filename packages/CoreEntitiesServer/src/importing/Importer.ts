/**
 * Historical import (review plan Task 18, FR-18, BR-16): a versioned JSON bundle plus a folder of files
 * becomes subjects, historical applications with their confirmed answers, past reviewers' commentary,
 * signed imported decisions, documents, and credentials with a `Pending` renewal cycle.
 *
 * The importer knows nothing of any source system (FR-18.1). It is an instance administrator's act,
 * run from the operator command `import:bundle` (`packages/Server/src/importing/import-cli.ts`), and
 * writes as the system user, only through {@link OperationWrite} and entity saves.
 *
 * Nothing is written until the whole bundle has passed validation: the bundle's shape
 * (`ImportBundle.Validate`), every version label, every credential number against the numbers that
 * exist, and every document file. Then the run is resumable, not one giant transaction: the
 * `ImportBatch` for the bundle's content hash is inserted or found (`Complete` → nothing to do;
 * `Running` → resume), and each subject, each application and each credential is its own transaction,
 * keyed by (`ImportBatchID`, `ImportKey`), that also records its counts on the batch row, so a stop at
 * any point continues where it left off on the next run of the same bundle. Files are stored and
 * text-extracted before their application's transaction; an interrupted one leaves objects that the
 * evidence orphan sweep removes (and the importer removes itself when it sees the failure).
 */
import { createHash } from 'node:crypto';
import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    CycleRules,
    EvidenceFileRules,
    ImportBundle,
    type CredentialStatus,
    type EvidenceFileKind,
    type ImportApplication,
    type ImportBundleV1,
    type ImportCredential,
    type ImportSubject,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingImportBatchEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CredentialNumbers } from '../decisions/CredentialNumbers.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';

const IMPORT_REASON = 'Importing historical records';

/** Commentary types a bundle may name; `Comment` when it names none. */
type ObservationType = mjBizAppsCredentialingReviewObservationEntity['ObservationType'];
/** A self-assessment a bundle may give an answer. */
type SelfAssessment = mjBizAppsCredentialingStandardResponseEntity['SelfAssessment'];
/** The text status of a stored document. */
type TextStatus = mjBizAppsCredentialingEvidenceDocumentEntity['TextStatus'];

/** An answer or a comment whose `lineageKey` matched no standard of its application's version: listed, never guessed. */
export interface SkippedImportItem {
    ApplicationKey: string;
    LineageKey: string;
}

/** A bundle subject matched to a subject that already existed in the organization (by display name). */
export interface MatchedImportSubject {
    Key: string;
    SubjectID: string;
}

/**
 * Who wrote an imported comment and when. Kept only here, on the batch's own record: the observation
 * row carries no author (imported commentary is ground truth for replay, not an identity record).
 */
export interface ImportedCommentaryAuthor {
    ObservationID: string;
    ApplicationKey: string;
    Author: string;
    WrittenOn: string;
}

/** The counts an `ImportBatch` records (its `Counts` column, as JSON). Each item adds to them in its own transaction. */
export interface ImportBatchCounts {
    SubjectsCreated: number;
    SubjectsMatched: number;
    ApplicationsCreated: number;
    ResponsesCreated: number;
    ResponsesSkipped: number;
    ObservationsCreated: number;
    CommentarySkipped: number;
    DecisionsCreated: number;
    DocumentsCreated: number;
    CredentialsCreated: number;
    CyclesCreated: number;
    MatchedSubjects: MatchedImportSubject[];
    SkippedResponses: SkippedImportItem[];
    SkippedCommentary: SkippedImportItem[];
    CommentaryAuthors: ImportedCommentaryAuthor[];
}

/** What {@link Importer.Run} returns: the batch, whether this run imported it or found it complete, and its counts. */
export interface ImportCounts extends ImportBatchCounts {
    BatchID: string;
    Outcome: 'Imported' | 'Already Imported';
}

/** A bundle refused before anything was written; `Problems` holds every reason, together. */
export class ImportRefusedError extends Error {
    public readonly Problems: readonly string[];

    public constructor(problems: readonly string[]) {
        super(`The bundle was not imported: ${problems.join(' ')}`);
        this.name = 'ImportRefusedError';
        this.Problems = problems;
    }
}

/** One run's input. */
export interface ImportRunInput {
    Bundle: ImportBundleV1;
    /** Reads a file named by a bundle document's `file`, relative to the bundle's folder. */
    Files: (name: string) => Promise<Buffer>;
    OrganizationID: string;
    /** The instance administrator running the import, recorded on the batch. */
    ImportedBy: UserInfo;
    /** SHA-256 of the bundle file; the batch is keyed by (organization, hash). */
    ContentHash: string;
    /** The bundle's file name, recorded on the batch. */
    FileName?: string;
}

/** Test seams: deterministic stops at the points a server can stop mid-import. */
export interface ImporterSeams {
    /** Inside an application's transaction, after its files were stored and before any row is written. */
    AfterApplicationFilesStored?: (applicationKey: string) => Promise<void>;
    /** After an application's transaction committed. */
    AfterApplication?: (applicationKey: string) => Promise<void>;
}

/** A version of the bundle's program, with what an import resolves against it. */
export interface ImportVersionContext {
    ID: string;
    Label: string;
    RenewalLeadDays: number;
    Standards: { ID: string; LineageKey: string }[];
    Requirements: { ID: string; Name: string }[];
}

/** The bundle's program. */
export interface ImportProgramContext {
    ID: string;
    Name: string;
    CredentialPrefix: string;
    Versions: ImportVersionContext[];
}

/** The batch row for a bundle. */
export interface ImportBatchState {
    ID: string;
    Status: 'Running' | 'Complete';
    Counts: ImportBatchCounts;
}

/** What a batch has already written, by bundle key. */
export interface ImportProgress {
    SubjectIDsByKey: Map<string, string>;
    ApplicationIDsByKey: Map<string, string>;
    CredentialKeys: Set<string>;
}

/** A document stored and text-extracted, ready to be recorded inside its application's transaction. */
export interface ImportStoredFile {
    FileID: string;
    DocumentRequirementID: string | null;
    FileName: string;
    ContentType: string;
    SizeBytes: number;
    ContentHash: string;
    ExtractedText: string | null;
    TextStatus: TextStatus;
    TextNote: string | null;
    PageCount: number | null;
    /** A later document of the bundle (or a current one of the subject) answers the same requirement. */
    Superseded: boolean;
}

/** An answer matched to a standard. */
export interface ImportPreparedResponse {
    StandardID: string;
    ResponseText: string;
    SelfAssessment: SelfAssessment;
}

/** A comment matched to a standard (or to the application when it names no lineage). */
export interface ImportPreparedComment {
    StandardID: string | null;
    Author: string;
    WrittenOn: string;
    Body: string;
    ObservationType: ObservationType;
}

/** One application's transaction. */
export interface ImportApplicationWrite {
    BatchID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Application: ImportApplication;
    Responses: ImportPreparedResponse[];
    SkippedResponses: SkippedImportItem[];
    Commentary: ImportPreparedComment[];
    SkippedCommentary: SkippedImportItem[];
    Files: ImportStoredFile[];
}

/** One credential's transaction. */
export interface ImportCredentialWrite {
    BatchID: string;
    SubjectID: string;
    Program: ImportProgramContext;
    Version: ImportVersionContext;
    IssuingApplicationID: string | null;
    Credential: ImportCredential;
}

/** Text extracted from a stored document. */
export interface ImportExtractedText {
    ExtractedText: string | null;
    TextStatus: TextStatus;
    TextNote: string | null;
    PageCount: number | null;
}

/** The persistence the importer needs: {@link DatabaseImportData} on the database, an in-memory double in unit tests. */
export interface ImportData {
    FindOrganization(organizationID: string): Promise<{ ID: string; Name: string } | null>;
    FindProgram(organizationID: string, name: string): Promise<ImportProgramContext | null>;
    FindBatch(organizationID: string, contentHash: string): Promise<ImportBatchState | null>;
    /** The numbers among `numbers` that exist on a credential not written by `excludeBatchID`. */
    FindCredentialNumberCollisions(numbers: readonly string[], excludeBatchID: string | null): Promise<string[]>;
    StartOrResumeBatch(params: { OrganizationID: string; FileName: string; ContentHash: string; FormatVersion: string; ImportedByUserID: string }): Promise<ImportBatchState>;
    LoadBatchProgress(batch: ImportBatchState): Promise<ImportProgress>;
    /** One subject's transaction: found by key, matched by display name, or created; the batch's counts in the same transaction. */
    SaveSubject(params: { OrganizationID: string; BatchID: string; Subject: ImportSubject; Status: 'Active' | 'Inactive' }): Promise<{ SubjectID: string }>;
    SubjectHasCurrentRequirement(subjectID: string, requirementID: string): Promise<boolean>;
    PutFile(bytes: Buffer, fileName: string, contentType: string): Promise<{ FileID: string }>;
    RemoveFile(fileID: string): Promise<void>;
    ExtractText(kind: EvidenceFileKind, bytes: Buffer): Promise<ImportExtractedText>;
    /** One application's transaction; `Created` false when the batch already holds it (nothing is written). */
    SaveApplication(params: ImportApplicationWrite, seams: ImporterSeams): Promise<{ ApplicationID: string; Created: boolean }>;
    /** One credential's transaction with its cycle; `Created` false when the batch already holds it. */
    SaveCredential(params: ImportCredentialWrite): Promise<{ Created: boolean }>;
    /** Marks the batch `Complete` and returns its counts. */
    CompleteBatch(batchID: string): Promise<ImportBatchCounts>;
}

/** A document of the bundle, read and checked before anything is written. */
interface CheckedDocument {
    FileName: string;
    ContentType: string;
    Bytes: Buffer;
    Kind: EvidenceFileKind;
    RequirementID: string | null;
}

/** Everything resolved before the first write. */
interface Plan {
    Bundle: ImportBundleV1;
    Program: ImportProgramContext;
    Versions: Map<string, ImportVersionContext>;
    Applications: ImportApplication[];
    Documents: Map<string, CheckedDocument[]>;
}

/** Credential statuses that make a party's credential current (the subject is created `Active`). */
const CURRENT_STATUSES: readonly CredentialStatus[] = ['Active', 'Suspended'];

/** Counts of a batch that has written nothing. */
export function EmptyImportCounts(): ImportBatchCounts {
    return {
        SubjectsCreated: 0,
        SubjectsMatched: 0,
        ApplicationsCreated: 0,
        ResponsesCreated: 0,
        ResponsesSkipped: 0,
        ObservationsCreated: 0,
        CommentarySkipped: 0,
        DecisionsCreated: 0,
        DocumentsCreated: 0,
        CredentialsCreated: 0,
        CyclesCreated: 0,
        MatchedSubjects: [],
        SkippedResponses: [],
        SkippedCommentary: [],
        CommentaryAuthors: [],
    };
}

/** Parses a batch's stored counts; a missing or unreadable value is the empty counts. */
export function ParseImportCounts(raw: string | null): ImportBatchCounts {
    const counts = EmptyImportCounts();
    if (raw == null || raw.trim() === '') {
        return counts;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed == null || Array.isArray(parsed)) {
        return counts;
    }
    const source = new Map<string, unknown>(Object.entries(parsed));
    const numberOf = (key: keyof ImportBatchCounts): number => {
        const value = source.get(key);
        return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    };
    const listOf = <T>(key: keyof ImportBatchCounts, guard: (item: unknown) => item is T): T[] => {
        const value = source.get(key);
        return Array.isArray(value) ? value.filter(guard) : [];
    };
    return {
        SubjectsCreated: numberOf('SubjectsCreated'),
        SubjectsMatched: numberOf('SubjectsMatched'),
        ApplicationsCreated: numberOf('ApplicationsCreated'),
        ResponsesCreated: numberOf('ResponsesCreated'),
        ResponsesSkipped: numberOf('ResponsesSkipped'),
        ObservationsCreated: numberOf('ObservationsCreated'),
        CommentarySkipped: numberOf('CommentarySkipped'),
        DecisionsCreated: numberOf('DecisionsCreated'),
        DocumentsCreated: numberOf('DocumentsCreated'),
        CredentialsCreated: numberOf('CredentialsCreated'),
        CyclesCreated: numberOf('CyclesCreated'),
        MatchedSubjects: listOf('MatchedSubjects', isMatchedSubject),
        SkippedResponses: listOf('SkippedResponses', isSkippedItem),
        SkippedCommentary: listOf('SkippedCommentary', isSkippedItem),
        CommentaryAuthors: listOf('CommentaryAuthors', isCommentaryAuthor),
    };
}

function isObjectWith(item: unknown, keys: readonly string[]): item is Record<string, unknown> {
    if (typeof item !== 'object' || item == null) {
        return false;
    }
    const record = new Map<string, unknown>(Object.entries(item));
    return keys.every((k) => typeof record.get(k) === 'string');
}

function isMatchedSubject(item: unknown): item is MatchedImportSubject {
    return isObjectWith(item, ['Key', 'SubjectID']);
}

function isSkippedItem(item: unknown): item is SkippedImportItem {
    return isObjectWith(item, ['ApplicationKey', 'LineageKey']);
}

function isCommentaryAuthor(item: unknown): item is ImportedCommentaryAuthor {
    return isObjectWith(item, ['ObservationID', 'ApplicationKey', 'Author', 'WrittenOn']);
}

/**
 * Saves a new imported application through `save` (the operation scope's save). An application is a Collaboration
 * space, and Collaboration refuses a space created closed, so an application imported already closed is saved open
 * first and its `ClosedAt` set by a second save, which changes nothing else (spec, "Write boundary").
 */
export async function SaveImportedApplication(
    application: mjBizAppsCredentialingApplicationEntity,
    closedAt: Date | null,
    save: (application: mjBizAppsCredentialingApplicationEntity) => Promise<void>,
): Promise<void> {
    application.ClosedAt = null;
    await save(application);
    if (closedAt != null) {
        application.ClosedAt = closedAt;
        await save(application);
    }
}

/**
 * The import's decisions, over an {@link ImportData}: validation (every problem, together, before any
 * write), then the resumable run.
 */
export class ImporterWorker {
    public constructor(
        private readonly data: ImportData,
        private readonly seams: ImporterSeams = {},
    ) {}

    /** Validates and imports one bundle, or resumes its batch; throws {@link ImportRefusedError} when nothing may be written. */
    public async Run(input: ImportRunInput): Promise<ImportCounts> {
        const validation = ImportBundle.Validate(input.Bundle);
        if ('Problems' in validation) {
            throw new ImportRefusedError(validation.Problems);
        }
        const bundle = validation.Bundle;
        const organization = await this.data.FindOrganization(input.OrganizationID);
        if (organization == null) {
            throw new ImportRefusedError(['The organization named for the import does not exist.']);
        }
        if (normalized(organization.Name) !== normalized(bundle.organization)) {
            throw new ImportRefusedError([`This bundle is for "${bundle.organization}", not "${organization.Name}".`]);
        }
        const program = await this.data.FindProgram(organization.ID, bundle.program);
        if (program == null) {
            throw new ImportRefusedError([`No program named ${bundle.program} exists in ${organization.Name}.`]);
        }
        const existing = await this.data.FindBatch(organization.ID, input.ContentHash);
        if (existing?.Status === 'Complete') {
            return { ...existing.Counts, BatchID: existing.ID, Outcome: 'Already Imported' };
        }
        const plan = await this.plan(bundle, program, existing, input.Files);
        const batch = await this.data.StartOrResumeBatch({
            OrganizationID: organization.ID,
            FileName: input.FileName ?? 'bundle.json',
            ContentHash: input.ContentHash,
            FormatVersion: bundle.formatVersion,
            ImportedByUserID: input.ImportedBy.ID,
        });
        if (batch.Status === 'Complete') {
            return { ...batch.Counts, BatchID: batch.ID, Outcome: 'Already Imported' };
        }
        const progress = await this.data.LoadBatchProgress(batch);
        await this.importSubjects(plan, organization.ID, batch.ID, progress);
        await this.importApplications(plan, batch.ID, progress);
        await this.importCredentials(plan, batch.ID, progress);
        const counts = await this.data.CompleteBatch(batch.ID);
        return { ...counts, BatchID: batch.ID, Outcome: 'Imported' };
    }

    /** Every check that needs the database, collected together; refuses the whole bundle on any problem. */
    private async plan(bundle: ImportBundleV1, program: ImportProgramContext, existing: ImportBatchState | null, files: (name: string) => Promise<Buffer>): Promise<Plan> {
        const problems: string[] = [];
        const versions = new Map(program.Versions.map((v) => [v.Label, v]));
        const labels = new Set([...bundle.applications.map((a) => a.versionLabel), ...bundle.credentials.map((c) => c.versionLabel)]);
        for (const label of labels) {
            if (!versions.has(label)) {
                problems.push(`No version ${label} of ${program.Name} exists.`);
            }
        }
        const current = new Set<string>();
        for (const credential of bundle.credentials) {
            if (CURRENT_STATUSES.includes(credential.status ?? 'Active')) {
                if (current.has(credential.subjectKey)) {
                    problems.push(`Subject ${credential.subjectKey} has more than one current credential.`);
                }
                current.add(credential.subjectKey);
            }
        }
        const collisions = await this.data.FindCredentialNumberCollisions(
            bundle.credentials.map((c) => c.credentialNumber),
            existing?.ID ?? null,
        );
        for (const number of collisions) {
            problems.push(`Credential number ${number} already exists.`);
        }
        const documents = await this.checkDocuments(bundle, versions, files, problems);
        if (problems.length > 0) {
            throw new ImportRefusedError(problems);
        }
        const applications = [...bundle.applications].sort((a, b) => a.submittedOn.localeCompare(b.submittedOn) || a.key.localeCompare(b.key));
        return { Bundle: bundle, Program: program, Versions: versions, Applications: applications, Documents: documents };
    }

    private async checkDocuments(
        bundle: ImportBundleV1,
        versions: ReadonlyMap<string, ImportVersionContext>,
        files: (name: string) => Promise<Buffer>,
        problems: string[],
    ): Promise<Map<string, CheckedDocument[]>> {
        const byApplication = new Map<string, CheckedDocument[]>();
        for (const application of bundle.applications) {
            const version = versions.get(application.versionLabel);
            const checked: CheckedDocument[] = [];
            for (const document of application.documents) {
                let bytes: Buffer;
                try {
                    bytes = await files(document.file);
                } catch {
                    problems.push(`Application ${application.key}: the file ${document.file} could not be read.`);
                    continue;
                }
                const fileName = EvidenceFileRules.SanitizeName(baseName(document.file));
                const verdict = EvidenceFileRules.Validate({ FileName: fileName, SizeBytes: bytes.length, FirstBytes: bytes.subarray(0, 8192) });
                if ('Reason' in verdict || verdict.Kind == null) {
                    problems.push(`Application ${application.key}: ${document.file}: ${'Reason' in verdict ? verdict.Reason : 'This kind of file is not accepted.'}`);
                    continue;
                }
                let requirementID: string | null = null;
                if (document.requirement != null && version != null) {
                    const wanted = normalized(document.requirement);
                    const requirement = version.Requirements.find((r) => normalized(r.Name) === wanted);
                    if (requirement == null) {
                        problems.push(`Application ${application.key}: no document requirement named ${document.requirement} exists in version ${version.Label}.`);
                        continue;
                    }
                    requirementID = requirement.ID;
                }
                checked.push({
                    FileName: fileName,
                    ContentType: EvidenceFileRules.ContentTypeFor(fileName) ?? 'application/octet-stream',
                    Bytes: bytes,
                    Kind: verdict.Kind,
                    RequirementID: requirementID,
                });
            }
            byApplication.set(application.key, checked);
        }
        return byApplication;
    }

    private async importSubjects(plan: Plan, organizationID: string, batchID: string, progress: ImportProgress): Promise<void> {
        const current = new Set(plan.Bundle.credentials.filter((c) => CURRENT_STATUSES.includes(c.status ?? 'Active')).map((c) => c.subjectKey));
        for (const subject of plan.Bundle.subjects) {
            if (progress.SubjectIDsByKey.has(subject.key)) {
                continue;
            }
            const saved = await this.data.SaveSubject({
                OrganizationID: organizationID,
                BatchID: batchID,
                Subject: subject,
                Status: current.has(subject.key) ? 'Active' : 'Inactive',
            });
            progress.SubjectIDsByKey.set(subject.key, saved.SubjectID);
        }
    }

    private async importApplications(plan: Plan, batchID: string, progress: ImportProgress): Promise<void> {
        for (let index = 0; index < plan.Applications.length; index++) {
            const application = plan.Applications[index];
            if (progress.ApplicationIDsByKey.has(application.key)) {
                continue;
            }
            const subjectID = progress.SubjectIDsByKey.get(application.subjectKey);
            const version = plan.Versions.get(application.versionLabel);
            if (subjectID == null || version == null) {
                throw new Error(`Application ${application.key} has no imported subject or version.`);
            }
            const standards = new Map(version.Standards.map((s) => [s.LineageKey.toLowerCase(), s.ID]));
            const responses: ImportPreparedResponse[] = [];
            const skippedResponses: SkippedImportItem[] = [];
            for (const response of application.responses) {
                const standardID = standards.get(response.lineageKey.toLowerCase());
                if (standardID == null) {
                    skippedResponses.push({ ApplicationKey: application.key, LineageKey: response.lineageKey });
                    continue;
                }
                responses.push({ StandardID: standardID, ResponseText: response.text, SelfAssessment: selfAssessment(response.selfAssessment) });
            }
            const commentary: ImportPreparedComment[] = [];
            const skippedCommentary: SkippedImportItem[] = [];
            for (const comment of application.commentary) {
                let standardID: string | null = null;
                if (comment.lineageKey != null) {
                    standardID = standards.get(comment.lineageKey.toLowerCase()) ?? null;
                    if (standardID == null) {
                        skippedCommentary.push({ ApplicationKey: application.key, LineageKey: comment.lineageKey });
                        continue;
                    }
                }
                commentary.push({ StandardID: standardID, Author: comment.author, WrittenOn: comment.writtenOn, Body: comment.text, ObservationType: observationType(comment.type) });
            }
            const files = await this.storeFiles(plan, index, subjectID);
            let created: boolean;
            try {
                const saved = await this.data.SaveApplication(
                    {
                        BatchID: batchID,
                        SubjectID: subjectID,
                        ProgramVersionID: version.ID,
                        Application: application,
                        Responses: responses,
                        SkippedResponses: skippedResponses,
                        Commentary: commentary,
                        SkippedCommentary: skippedCommentary,
                        Files: files,
                    },
                    this.seams,
                );
                progress.ApplicationIDsByKey.set(application.key, saved.ApplicationID);
                created = saved.Created;
            } catch (err: unknown) {
                await this.removeFiles(files);
                throw err;
            }
            if (!created) {
                // Another run of the same bundle wrote it first: these copies are referenced by nothing.
                await this.removeFiles(files);
            }
            await this.seams.AfterApplication?.(application.key);
        }
    }

    /** Stores and text-extracts one application's documents before its transaction. */
    private async storeFiles(plan: Plan, index: number, subjectID: string): Promise<ImportStoredFile[]> {
        const application = plan.Applications[index];
        const stored: ImportStoredFile[] = [];
        try {
            for (const document of plan.Documents.get(application.key) ?? []) {
                const superseded =
                    document.RequirementID != null &&
                    (this.laterDocumentAnswers(plan, index, document.RequirementID) || (await this.data.SubjectHasCurrentRequirement(subjectID, document.RequirementID)));
                const file = await this.data.PutFile(document.Bytes, document.FileName, document.ContentType);
                stored.push({
                    FileID: file.FileID,
                    DocumentRequirementID: document.RequirementID,
                    FileName: document.FileName,
                    ContentType: document.ContentType,
                    SizeBytes: document.Bytes.length,
                    ContentHash: createHash('sha256').update(document.Bytes).digest('hex'),
                    ExtractedText: null,
                    TextStatus: 'No Text Found',
                    TextNote: null,
                    PageCount: null,
                    Superseded: superseded,
                });
                const text = await this.data.ExtractText(document.Kind, document.Bytes);
                const last = stored[stored.length - 1];
                last.ExtractedText = text.ExtractedText;
                last.TextStatus = text.TextStatus;
                last.TextNote = text.TextNote;
                last.PageCount = text.PageCount;
            }
        } catch (err: unknown) {
            await this.removeFiles(stored);
            throw err;
        }
        return stored;
    }

    /** True when a later application of the same subject in the bundle has a document for the requirement. */
    private laterDocumentAnswers(plan: Plan, index: number, requirementID: string): boolean {
        const subjectKey = plan.Applications[index].subjectKey;
        return plan.Applications.slice(index + 1).some(
            (later) => later.subjectKey === subjectKey && (plan.Documents.get(later.key) ?? []).some((d) => UUIDsEqual(d.RequirementID, requirementID)),
        );
    }

    private async removeFiles(files: readonly ImportStoredFile[]): Promise<void> {
        for (const file of files) {
            try {
                await this.data.RemoveFile(file.FileID);
            } catch {
                // The evidence orphan sweep removes a stored object no document references.
            }
        }
    }

    private async importCredentials(plan: Plan, batchID: string, progress: ImportProgress): Promise<void> {
        for (const credential of plan.Bundle.credentials) {
            if (progress.CredentialKeys.has(credential.key)) {
                continue;
            }
            const subjectID = progress.SubjectIDsByKey.get(credential.subjectKey);
            const version = plan.Versions.get(credential.versionLabel);
            if (subjectID == null || version == null) {
                throw new Error(`Credential ${credential.key} has no imported subject or version.`);
            }
            await this.data.SaveCredential({
                BatchID: batchID,
                SubjectID: subjectID,
                Program: plan.Program,
                Version: version,
                IssuingApplicationID: credential.applicationKey != null ? (progress.ApplicationIDsByKey.get(credential.applicationKey) ?? null) : null,
                Credential: credential,
            });
            progress.CredentialKeys.add(credential.key);
        }
    }
}

function normalized(text: string): string {
    return text.trim().toLowerCase();
}

function baseName(file: string): string {
    const parts = file.split(/[\\/]/);
    return parts[parts.length - 1] || file;
}

function selfAssessment(value: string | undefined): SelfAssessment {
    return value === 'Met' || value === 'Partially Met' || value === 'Not Met' ? value : null;
}

function observationType(value: string | undefined): ObservationType {
    return value === 'Finding' || value === 'Discrepancy' || value === 'Comment' || value === 'Flag' || value === 'Recommendation' ? value : 'Comment';
}

/** A bundle date (`YYYY-MM-DD` or an ISO timestamp) as a UTC instant. */
export function ImportDate(text: string): Date {
    return new Date(text.includes('T') ? text : `${text}T00:00:00.000Z`);
}

/** The address recorded for a created subject that the bundle gives none: a reserved, undeliverable domain. */
export function ImportSubjectEmail(key: string): string {
    const slug = key.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'subject';
    return `imported.${slug.slice(0, 120)}@example.invalid`;
}

interface OrganizationRow {
    ID: string;
    Name: string;
}

interface ProgramRow {
    ID: string;
    Name: string;
    CredentialPrefix: string;
}

interface VersionRow {
    ID: string;
    Label: string;
    RenewalLeadDays: number | null;
}

interface StandardRow {
    ID: string;
    ProgramVersionID: string;
    LineageKey: string;
}

interface RequirementRow {
    ID: string;
    ProgramVersionID: string;
    Name: string;
}

interface BatchRow {
    ID: string;
    Status: 'Running' | 'Complete';
    Counts: string | null;
}

interface KeyRow {
    ID: string;
    ImportKey: string | null;
}

interface NumberRow {
    CredentialNumber: string;
    ImportBatchID: string | null;
}

interface IDRow {
    ID: string;
}

/**
 * {@link ImportData} on the database. Reads run as the system user on an isolated provider
 * ({@link CredentialingServices.InBackground}); each write is one {@link OperationWrite.Run} transaction
 * under its locks, in the plan's lock order (organization → subject → … → program sequence).
 */
export class DatabaseImportData implements ImportData {
    private get system(): UserInfo {
        return SystemUser.Get(IMPORT_REASON);
    }

    public FindOrganization(organizationID: string): Promise<{ ID: string; Name: string } | null> {
        return CredentialingServices.InBackground(async (provider) => {
            const [row] = await this.read<OrganizationRow>(provider, CredentialingEntity.AccreditingOrganization, `ID = '${EscapeSQLString(organizationID)}'`, ['ID', 'Name']);
            return row ?? null;
        });
    }

    public FindProgram(organizationID: string, name: string): Promise<ImportProgramContext | null> {
        return CredentialingServices.InBackground(async (provider) => {
            const [program] = await this.read<ProgramRow>(
                provider,
                CredentialingEntity.Program,
                `AccreditingOrganizationID = '${EscapeSQLString(organizationID)}' AND Name = '${EscapeSQLString(name)}'`,
                ['ID', 'Name', 'CredentialPrefix'],
            );
            if (program == null) {
                return null;
            }
            const versions = await this.read<VersionRow>(provider, CredentialingEntity.ProgramVersion, `ProgramID = '${EscapeSQLString(program.ID)}'`, ['ID', 'Label', 'RenewalLeadDays']);
            const ofProgram = `ProgramVersionID IN (SELECT v.ID FROM ${view(provider, CredentialingEntity.ProgramVersion)} v WHERE v.ProgramID = '${EscapeSQLString(program.ID)}')`;
            const standards = await this.read<StandardRow>(provider, CredentialingEntity.Standard, ofProgram, ['ID', 'ProgramVersionID', 'LineageKey']);
            const requirements = await this.read<RequirementRow>(provider, CredentialingEntity.DocumentRequirement, ofProgram, ['ID', 'ProgramVersionID', 'Name']);
            const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
            return {
                ID: program.ID,
                Name: program.Name,
                CredentialPrefix: program.CredentialPrefix,
                Versions: versions.map((v) => ({
                    ID: v.ID,
                    Label: v.Label,
                    RenewalLeadDays: v.RenewalLeadDays ?? 180,
                    Standards: standards.filter((s) => same(s.ProgramVersionID, v.ID)).map((s) => ({ ID: s.ID, LineageKey: s.LineageKey })),
                    Requirements: requirements.filter((r) => same(r.ProgramVersionID, v.ID)).map((r) => ({ ID: r.ID, Name: r.Name })),
                })),
            };
        });
    }

    public FindBatch(organizationID: string, contentHash: string): Promise<ImportBatchState | null> {
        return CredentialingServices.InBackground((provider) => this.readBatch(provider, organizationID, contentHash));
    }

    public FindCredentialNumberCollisions(numbers: readonly string[], excludeBatchID: string | null): Promise<string[]> {
        if (numbers.length === 0) {
            return Promise.resolve([]);
        }
        return CredentialingServices.InBackground(async (provider) => {
            const list = numbers.map((n) => `'${EscapeSQLString(n)}'`).join(', ');
            const rows = await this.read<NumberRow>(provider, CredentialingEntity.Credential, `CredentialNumber IN (${list})`, ['CredentialNumber', 'ImportBatchID']);
            return rows.filter((r) => excludeBatchID == null || r.ImportBatchID?.toLowerCase() !== excludeBatchID.toLowerCase()).map((r) => r.CredentialNumber);
        });
    }

    public StartOrResumeBatch(params: { OrganizationID: string; FileName: string; ContentHash: string; FormatVersion: string; ImportedByUserID: string }): Promise<ImportBatchState> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForOrganization(params.OrganizationID, provider, this.system);
                const existing = await this.readBatch(provider, params.OrganizationID, params.ContentHash);
                if (existing != null) {
                    return existing;
                }
                const batch = await OperationSupport.NewRecord<mjBizAppsCredentialingImportBatchEntity>(provider, CredentialingEntity.ImportBatch, this.system);
                batch.AccreditingOrganizationID = params.OrganizationID;
                batch.FileName = params.FileName.slice(0, 255);
                batch.ContentHash = params.ContentHash;
                batch.FormatVersion = params.FormatVersion;
                batch.Status = 'Running';
                batch.ImportedByUserID = params.ImportedByUserID;
                batch.StartedAt = new Date();
                batch.Counts = JSON.stringify(EmptyImportCounts());
                await scope.Save(batch);
                return { ID: batch.ID, Status: 'Running', Counts: EmptyImportCounts() };
            }),
        );
    }

    public LoadBatchProgress(batch: ImportBatchState): Promise<ImportProgress> {
        return CredentialingServices.InBackground(async (provider) => {
            const filter = `ImportBatchID = '${EscapeSQLString(batch.ID)}' AND ImportKey IS NOT NULL`;
            const subjects = await this.read<KeyRow>(provider, CredentialingEntity.Subject, filter, ['ID', 'ImportKey']);
            const applications = await this.read<KeyRow>(provider, CredentialingEntity.Application, filter, ['ID', 'ImportKey']);
            const credentials = await this.read<KeyRow>(provider, CredentialingEntity.Credential, filter, ['ID', 'ImportKey']);
            const progress: ImportProgress = { SubjectIDsByKey: new Map(), ApplicationIDsByKey: new Map(), CredentialKeys: new Set() };
            for (const row of subjects) {
                if (row.ImportKey != null) progress.SubjectIDsByKey.set(row.ImportKey, row.ID);
            }
            for (const matched of batch.Counts.MatchedSubjects) {
                progress.SubjectIDsByKey.set(matched.Key, matched.SubjectID);
            }
            for (const row of applications) {
                if (row.ImportKey != null) progress.ApplicationIDsByKey.set(row.ImportKey, row.ID);
            }
            for (const row of credentials) {
                if (row.ImportKey != null) progress.CredentialKeys.add(row.ImportKey);
            }
            return progress;
        });
    }

    public SaveSubject(params: { OrganizationID: string; BatchID: string; Subject: ImportSubject; Status: 'Active' | 'Inactive' }): Promise<{ SubjectID: string }> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForOrganization(params.OrganizationID, provider, this.system);
                const counts = await this.batchCounts(provider, params.BatchID);
                const [mine] = await this.read<IDRow>(
                    provider,
                    CredentialingEntity.Subject,
                    `ImportBatchID = '${EscapeSQLString(params.BatchID)}' AND ImportKey = '${EscapeSQLString(params.Subject.key)}'`,
                    ['ID'],
                );
                const matchedBefore = counts.Counts.MatchedSubjects.find((m) => m.Key === params.Subject.key);
                if (mine != null) {
                    return { SubjectID: mine.ID };
                }
                if (matchedBefore != null) {
                    return { SubjectID: matchedBefore.SubjectID };
                }
                const [existing] = await this.read<IDRow>(
                    provider,
                    CredentialingEntity.Subject,
                    `AccreditingOrganizationID = '${EscapeSQLString(params.OrganizationID)}' AND DisplayName = '${EscapeSQLString(params.Subject.displayName)}'`,
                    ['ID'],
                    'ImportBatchID, __mj_CreatedAt',
                );
                if (existing != null) {
                    counts.Counts.SubjectsMatched++;
                    counts.Counts.MatchedSubjects.push({ Key: params.Subject.key, SubjectID: existing.ID });
                    await this.saveCounts(scope, counts);
                    return { SubjectID: existing.ID };
                }
                const subject = await OperationSupport.NewRecord<mjBizAppsCredentialingSubjectEntity>(provider, CredentialingEntity.Subject, this.system);
                subject.AccreditingOrganizationID = params.OrganizationID;
                subject.SubjectType = params.Subject.subjectType ?? 'Organization';
                subject.DisplayName = params.Subject.displayName;
                subject.PrimaryEmail = params.Subject.primaryEmail ?? ImportSubjectEmail(params.Subject.key);
                subject.Status = params.Status;
                subject.ImportBatchID = params.BatchID;
                subject.ImportKey = params.Subject.key;
                await scope.Save(subject);
                counts.Counts.SubjectsCreated++;
                await this.saveCounts(scope, counts);
                return { SubjectID: subject.ID };
            }),
        );
    }

    public SubjectHasCurrentRequirement(subjectID: string, requirementID: string): Promise<boolean> {
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await this.read<IDRow>(
                provider,
                CredentialingEntity.EvidenceDocument,
                `SubjectID = '${EscapeSQLString(subjectID)}' AND DocumentRequirementID = '${EscapeSQLString(requirementID)}' AND Status = 'Current'`,
                ['ID'],
            );
            return rows.length > 0;
        });
    }

    public PutFile(bytes: Buffer, fileName: string, contentType: string): Promise<{ FileID: string }> {
        return CredentialingServices.Store.Put(bytes, fileName, contentType);
    }

    public async RemoveFile(fileID: string): Promise<void> {
        await CredentialingServices.Store.Remove(fileID);
    }

    public async ExtractText(kind: EvidenceFileKind, bytes: Buffer): Promise<ImportExtractedText> {
        const extracted = await CredentialingServices.Text.Extract(kind, bytes);
        return { ExtractedText: extracted.Text, TextStatus: extracted.Status, TextNote: extracted.Note, PageCount: extracted.PageCount };
    }

    public SaveApplication(params: ImportApplicationWrite, seams: ImporterSeams): Promise<{ ApplicationID: string; Created: boolean }> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForSubject(params.SubjectID, provider, this.system);
                const [existing] = await this.read<IDRow>(
                    provider,
                    CredentialingEntity.Application,
                    `ImportBatchID = '${EscapeSQLString(params.BatchID)}' AND ImportKey = '${EscapeSQLString(params.Application.key)}'`,
                    ['ID'],
                );
                if (existing != null) {
                    return { ApplicationID: existing.ID, Created: false };
                }
                await seams.AfterApplicationFilesStored?.(params.Application.key);
                const counts = await this.batchCounts(provider, params.BatchID);
                const submittedAt = ImportDate(params.Application.submittedOn);
                const decidedAt = params.Application.decidedOn != null ? ImportDate(params.Application.decidedOn) : null;
                const outcome = params.Application.outcome;

                const application = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationEntity>(provider, CredentialingEntity.Application, this.system);
                application.SubjectID = params.SubjectID;
                application.ProgramVersionID = params.ProgramVersionID;
                application.IsHistorical = true;
                application.Status = outcome != null ? 'Decided' : 'Closed';
                application.SubmittedAt = submittedAt;
                application.StageEnteredAt = decidedAt ?? submittedAt;
                application.DecidedAt = outcome != null ? decidedAt : null;
                application.ImportBatchID = params.BatchID;
                application.ImportKey = params.Application.key;
                await SaveImportedApplication(application, outcome == null ? (decidedAt ?? submittedAt) : null, (entity) => scope.Save(entity));
                scope.CacheParentSubject(CredentialingEntity.Application, application.ID, params.SubjectID);

                for (const item of params.Responses) {
                    const response = await OperationSupport.NewRecord<mjBizAppsCredentialingStandardResponseEntity>(provider, CredentialingEntity.StandardResponse, this.system);
                    response.ApplicationID = application.ID;
                    response.StandardID = item.StandardID;
                    response.SubjectID = params.SubjectID;
                    response.ResponseText = item.ResponseText;
                    response.SelfAssessment = item.SelfAssessment;
                    response.Status = 'Confirmed';
                    response.AuthorType = 'Human';
                    response.ConfirmedAt = submittedAt;
                    await scope.Save(response);
                }

                if (outcome != null && decidedAt != null) {
                    const decision = await OperationSupport.NewRecord<mjBizAppsCredentialingDecisionEntity>(provider, CredentialingEntity.Decision, this.system);
                    decision.ApplicationID = application.ID;
                    decision.SubjectID = params.SubjectID;
                    decision.Outcome = outcome;
                    decision.EffectiveDate = decidedAt;
                    decision.Status = 'Signed';
                    decision.SignedAt = decidedAt;
                    decision.IsImported = true;
                    await scope.Save(decision);
                    counts.Counts.DecisionsCreated++;
                }

                for (const comment of params.Commentary) {
                    const observation = await OperationSupport.NewRecord<mjBizAppsCredentialingReviewObservationEntity>(provider, CredentialingEntity.ReviewObservation, this.system);
                    observation.ApplicationID = application.ID;
                    observation.SubjectID = params.SubjectID;
                    observation.StandardID = comment.StandardID;
                    observation.AuthorType = 'Human';
                    observation.AuthorUserID = null;
                    observation.ObservationType = comment.ObservationType;
                    observation.Severity = 'Medium';
                    observation.Body = comment.Body;
                    observation.Lane = 'Internal';
                    observation.Status = 'Open';
                    observation.IsImported = true;
                    await scope.Save(observation);
                    counts.Counts.CommentaryAuthors.push({ ObservationID: observation.ID, ApplicationKey: params.Application.key, Author: comment.Author, WrittenOn: comment.WrittenOn });
                }

                for (const file of params.Files) {
                    const document = await OperationSupport.NewRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(provider, CredentialingEntity.EvidenceDocument, this.system);
                    document.SubjectID = params.SubjectID;
                    document.DocumentRequirementID = file.DocumentRequirementID;
                    document.FileID = file.FileID;
                    document.FileName = file.FileName;
                    document.ContentType = file.ContentType;
                    document.SizeBytes = file.SizeBytes;
                    document.ContentHash = file.ContentHash;
                    document.ExtractedText = file.ExtractedText;
                    document.TextStatus = file.TextStatus;
                    document.TextNote = file.TextNote;
                    document.PageCount = file.PageCount;
                    // Imported documents never enter the reading queue.
                    document.ReadingStatus = 'Not Applicable';
                    document.Status = file.Superseded ? 'Superseded' : 'Current';
                    document.UploadedByUserID = this.system.ID;
                    document.UploadedAt = submittedAt;
                    await scope.Save(document);

                    const link = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationDocumentEntity>(provider, CredentialingEntity.ApplicationDocument, this.system);
                    link.ApplicationID = application.ID;
                    link.SubjectID = params.SubjectID;
                    link.EvidenceDocumentID = document.ID;
                    link.FrozenAt = submittedAt;
                    await scope.Save(link);
                }

                counts.Counts.ApplicationsCreated++;
                counts.Counts.ResponsesCreated += params.Responses.length;
                counts.Counts.ResponsesSkipped += params.SkippedResponses.length;
                counts.Counts.SkippedResponses.push(...params.SkippedResponses);
                counts.Counts.ObservationsCreated += params.Commentary.length;
                counts.Counts.CommentarySkipped += params.SkippedCommentary.length;
                counts.Counts.SkippedCommentary.push(...params.SkippedCommentary);
                counts.Counts.DocumentsCreated += params.Files.length;
                await this.saveCounts(scope, counts);
                return { ApplicationID: application.ID, Created: true };
            }),
        );
    }

    public SaveCredential(params: ImportCredentialWrite): Promise<{ Created: boolean }> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                // Lock order: subject → program sequence (CredentialNumbers.Next takes the sequence and number-stem locks).
                await AuthoringLock.ForSubject(params.SubjectID, provider, this.system);
                const [existing] = await this.read<IDRow>(
                    provider,
                    CredentialingEntity.Credential,
                    `ImportBatchID = '${EscapeSQLString(params.BatchID)}' AND ImportKey = '${EscapeSQLString(params.Credential.key)}'`,
                    ['ID'],
                );
                if (existing != null) {
                    return { Created: false };
                }
                // The next sequence of the program; the credential keeps the number string it was issued with.
                const allocated = await CredentialNumbers.Next({ ID: params.Program.ID, CredentialPrefix: params.Program.CredentialPrefix }, params.Credential.versionLabel, provider, this.system);
                const counts = await this.batchCounts(provider, params.BatchID);
                const status: CredentialStatus = params.Credential.status ?? 'Active';
                const issuedOn = ImportDate(params.Credential.issuedOn);
                const expiresOn = ImportDate(params.Credential.expiresOn);

                const credential = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialEntity>(provider, CredentialingEntity.Credential, this.system);
                credential.SubjectID = params.SubjectID;
                credential.ProgramID = params.Program.ID;
                credential.IssuingApplicationID = params.IssuingApplicationID;
                credential.CredentialNumber = params.Credential.credentialNumber;
                credential.SequenceNumber = allocated.Sequence;
                credential.VersionLabel = params.Credential.versionLabel;
                credential.Status = status;
                credential.IssuedOn = issuedOn;
                credential.ExpiresOn = expiresOn;
                credential.IssuingSource = 'Import';
                credential.ImportBatchID = params.BatchID;
                credential.ImportKey = params.Credential.key;
                await scope.Save(credential);
                counts.Counts.CredentialsCreated++;

                // FR-18.3: cycles like any other credential, so its first renewal opens normally. A revoked one is never renewed.
                if (status !== 'Revoked') {
                    const window = CycleRules.Window(expiresOn, params.Version.RenewalLeadDays, issuedOn);
                    const cycle = await OperationSupport.NewRecord<mjBizAppsCredentialingCycleEntity>(provider, CredentialingEntity.Cycle, this.system);
                    cycle.CredentialID = credential.ID;
                    cycle.SubjectID = params.SubjectID;
                    cycle.WindowOpensOn = window.OpensOn;
                    cycle.WindowClosesOn = window.ClosesOn;
                    cycle.Status = 'Pending';
                    await scope.Save(cycle);
                    counts.Counts.CyclesCreated++;
                }
                await this.saveCounts(scope, counts);
                return { Created: true };
            }),
        );
    }

    public CompleteBatch(batchID: string): Promise<ImportBatchCounts> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const counts = await this.batchCounts(provider, batchID);
                counts.Entity.Status = 'Complete';
                counts.Entity.FinishedAt = new Date();
                await scope.Save(counts.Entity);
                return counts.Counts;
            }),
        );
    }

    /** The batch row and its parsed counts, loaded inside the caller's transaction. */
    private async batchCounts(provider: IMetadataProvider, batchID: string): Promise<{ Entity: mjBizAppsCredentialingImportBatchEntity; Counts: ImportBatchCounts }> {
        const batch = await provider.GetEntityObject<mjBizAppsCredentialingImportBatchEntity>(CredentialingEntity.ImportBatch, this.system);
        if (!(await batch.Load(batchID))) {
            throw new Error(`Import batch ${batchID} could not be loaded.`);
        }
        return { Entity: batch, Counts: ParseImportCounts(batch.Counts) };
    }

    private async saveCounts(scope: OperationWriteScope, counts: { Entity: mjBizAppsCredentialingImportBatchEntity; Counts: ImportBatchCounts }): Promise<void> {
        counts.Entity.Counts = JSON.stringify(counts.Counts);
        await scope.Save(counts.Entity);
    }

    private async readBatch(provider: IMetadataProvider, organizationID: string, contentHash: string): Promise<ImportBatchState | null> {
        const [row] = await this.read<BatchRow>(
            provider,
            CredentialingEntity.ImportBatch,
            `AccreditingOrganizationID = '${EscapeSQLString(organizationID)}' AND ContentHash = '${EscapeSQLString(contentHash)}'`,
            ['ID', 'Status', 'Counts'],
        );
        return row == null ? null : { ID: row.ID, Status: row.Status, Counts: ParseImportCounts(row.Counts) };
    }

    private async read<T extends object>(provider: IMetadataProvider, entityName: string, filter: string, fields: string[], orderBy?: string): Promise<T[]> {
        const result = await RunView.FromMetadataProvider(provider).RunView<T>(
            { EntityName: entityName, ExtraFilter: filter, Fields: fields, OrderBy: orderBy, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
            this.system,
        );
        if (!result.Success) {
            throw new Error(`Reading ${entityName} for the import failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return result.Results ?? [];
    }
}

function view(provider: IMetadataProvider, entityName: string): string {
    const info = provider.EntityByName(entityName);
    if (info == null) {
        throw new Error(`The importer needs the entity ${entityName}, and this server's metadata does not hold it.`);
    }
    return `[${info.SchemaName}].[${info.BaseView}]`;
}

/** The sentence for someone who is not an instance administrator. */
export const IMPORT_ADMINISTRATOR_REASON = 'Only an instance administrator (an active user of type Owner) may import historical records.';

/** The importer's entry point on the database (the operator command calls it once per bundle). */
export class Importer {
    /**
     * The instance administrator an import runs for: the active user of type `Owner` with this email,
     * from the server's user cache. An import is an instance administrator's act, never a credentialing
     * role's; throws {@link IMPORT_ADMINISTRATOR_REASON} for anyone else.
     */
    public static Administrator(email: string): UserInfo {
        const wanted = email.trim().toLowerCase();
        const user = UserCache.Instance.Users.find((u) => (u.Email ?? '').trim().toLowerCase() === wanted);
        if (user == null || !user.IsActive || (user.Type ?? '').trim().toLowerCase() !== 'owner') {
            throw new Error(IMPORT_ADMINISTRATOR_REASON);
        }
        return user;
    }

    /** The organization with this name, read as the system user; null when there is none. */
    public static async OrganizationID(name: string): Promise<string | null> {
        return CredentialingServices.InBackground(async (provider) => {
            const result = await RunView.FromMetadataProvider(provider).RunView<IDRow>(
                { EntityName: CredentialingEntity.AccreditingOrganization, ExtraFilter: `Name = '${EscapeSQLString(name.trim())}'`, Fields: ['ID'], ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
                SystemUser.Get(IMPORT_REASON),
            );
            if (!result.Success) {
                throw new Error(`Reading the organization for the import failed: ${result.ErrorMessage ?? 'unknown error'}`);
            }
            const rows = result.Results ?? [];
            return rows.length === 1 ? rows[0].ID : null;
        });
    }

    /**
     * Imports one bundle for an organization, or resumes the batch an earlier run of the same bundle
     * (same content hash) left `Running`. Throws {@link ImportRefusedError} with every problem when the
     * bundle cannot be imported; nothing is written then.
     */
    public static Run(
        bundle: ImportBundleV1,
        files: (name: string) => Promise<Buffer>,
        organizationID: string,
        importedBy: UserInfo,
        hash: string,
        seams: ImporterSeams = {},
        fileName?: string,
    ): Promise<ImportCounts> {
        return new ImporterWorker(new DatabaseImportData(), seams).Run({ Bundle: bundle, Files: files, OrganizationID: organizationID, ImportedBy: importedBy, ContentHash: hash, FileName: fileName });
    }
}
