import { beforeEach, describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import type { ApplicationStatus } from '@mj-biz-apps/credentialing-core';
import type {
    DocumentLockScope,
    NewExtraction,
    ReadingCommitScope,
    ReadingData,
    ReadingDocument,
    ReadingStateChange,
    RecognizedTextChange,
    RequeueQuery,
    StandardToRead,
} from '../reading/ReadingData.js';
import { RequeueFilter } from '../reading/DatabaseReadingData.js';
import {
    CompleteReadingNote,
    NO_TEXT_FOUND_NOTE,
    READING_FAILED_FINAL_NOTE,
    READING_FAILED_RETRY_NOTE,
    RECOGNIZED_TEXT_NOTE,
    ReadingWorker,
    type ReadingDeliveryResult,
    type ReadingQueueSeams,
} from '../reading/ReadingWorker.js';
import { ReadingQueue } from '../reading/ReadingQueue.js';
import type { EvidenceReader, ReadingRequest, ReadingResult, RecognitionResult, SweepStep, TextRecognizer } from '../services/CredentialingServices.js';
import { UUIDsEqual } from '@memberjunction/global';

const SUBJECT = 'A0000000-0000-4000-8000-000000000001';
const APP_ONE = 'A0000000-0000-4000-8000-0000000000A1';
const APP_TWO = 'A0000000-0000-4000-8000-0000000000A2';
const DOC = 'D0000000-0000-4000-8000-000000000001';
const TEXT = '[Page 1]\nSafety policy\nThe practice reviews its written safety policy every twelve months.\nSigned minutes are kept for seven years.';
const EXCERPT_ONE = 'The practice reviews its written safety policy every twelve months.';
const EXCERPT_TWO = 'Signed minutes are kept for seven years.';
const EXCERPT_THREE = 'Signed minutes are kept';
const UNREACHABLE = 'The assistant service could not be reached.';
const NO_MODEL = 'No AI model is available on this server.';

/** A promise and the function that settles it. */
function gate(): { Promise: Promise<void>; Open: () => void } {
    let open!: () => void;
    const promise = new Promise<void>((resolve) => (open = resolve));
    return { Promise: promise, Open: open };
}

/** Lets every pending promise continuation run. */
async function settle(): Promise<void> {
    for (let i = 0; i < 20; i++) {
        await new Promise<void>((resolve) => setImmediate(resolve));
    }
}

/** A mutex per key, so the in-memory locks exclude each other as the database's application locks do. */
class Locks {
    private readonly tails = new Map<string, Promise<void>>();

    public async Run<T>(keys: string[], work: () => Promise<T>): Promise<T> {
        const releases: Array<() => void> = [];
        for (const key of keys) {
            const previous = this.tails.get(key) ?? Promise.resolve();
            const held = gate();
            this.tails.set(key, previous.then(() => held.Promise));
            await previous;
            releases.push(held.Open);
        }
        try {
            return await work();
        } finally {
            releases.reverse().forEach((release) => release());
        }
    }
}

interface StoredExtraction extends NewExtraction {
    ID: number;
    IsSuperseded: boolean;
}

/** The in-memory database both "processes" share. */
class MemoryData implements ReadingData {
    public readonly Documents = new Map<string, ReadingDocument>();
    public readonly Applications = new Map<string, ApplicationStatus>();
    public readonly Extractions: StoredExtraction[] = [];
    public Standards: StandardToRead[] = [];
    public FindCandidateCalls = 0;
    public FailRequeue = false;
    public CommitCount = 0;
    /** When each document last reached a final reading state (the database's `__mj_UpdatedAt`). */
    public readonly ReadAt = new Map<string, Date>();
    public Clock: { Now: Date } = { Now: new Date() };
    /** When each document was created (the database's `__mj_CreatedAt`). */
    public readonly CreatedAt = new Map<string, Date>();
    /** How long before the clock `AddDocument` dates a new document (past the safety net's grace when above it). */
    public CreatedMinutesAgo = 0;
    private readonly locks = new Locks();
    private nextExtraction = 1;

    public async FindCandidates(staleBefore: Date, _subjectIDs: readonly string[] | null, createdBefore: Date): Promise<string[]> {
        this.FindCandidateCalls++;
        return [...this.Documents.values()]
            .filter((d) => this.before(d, createdBefore))
            .filter((d) => d.ReadingStatus === 'Pending' || (d.ReadingStatus === 'Running' && (d.ReadingClaimedAt == null || d.ReadingClaimedAt < staleBefore)))
            .map((d) => d.ID);
    }

    /** Lower-cased IDs a live message still names; null: every document has one (its message is on the queue). */
    public Live: Set<string> | null = null;

    public async LiveMessages(documentIDs: readonly string[]): Promise<Set<string>> {
        const live = this.Live;
        return new Set(documentIDs.map((id) => id.toLowerCase()).filter((id) => live == null || live.has(id)));
    }

    public async FindRequeueable(query: RequeueQuery): Promise<string[]> {
        if (this.FailRequeue) {
            throw new Error('requeue read failed');
        }
        const due = (d: ReadingDocument): boolean =>
            (this.ReadAt.get(d.ID)?.getTime() ?? 0) + d.ReadingAttempts * query.RetrySpacingMinutes * 60_000 <= query.Now.getTime();
        return [...this.Documents.values()]
            .filter((d) => this.before(d, query.CreatedBefore))
            .filter((d) =>
                query.AtBoot
                    ? d.ReadingStatus === 'Failed' || d.ReadingStatus === 'Could Not Run'
                    : d.ReadingStatus === 'Failed' && d.ReadingAttempts < query.MaxAttempts && due(d),
            )
            .map((d) => d.ID);
    }

    public async FindRecentlyReadSubjects(since: Date): Promise<string[]> {
        const subjects = [...this.Documents.values()]
            .filter((d) => (d.ReadingStatus === 'Complete' || d.ReadingStatus === 'Failed') && (this.ReadAt.get(d.ID)?.getTime() ?? 0) >= since.getTime())
            .map((d) => d.SubjectID);
        return [...new Set(subjects)];
    }

    public UnderDocumentLock<T>(documentID: string, work: (scope: DocumentLockScope) => Promise<T>): Promise<T> {
        return this.locks.Run([`document:${documentID}`], () =>
            work({
                Read: async () => this.copy(documentID),
                Save: async (change: ReadingStateChange) => this.apply(documentID, change),
            }),
        );
    }

    public async StandardsToRead(): Promise<StandardToRead[]> {
        return this.Standards.filter((s) => this.Applications.get(s.ApplicationID) === 'Draft');
    }

    public Commit<T>(subjectID: string, documentID: string, work: (scope: ReadingCommitScope) => Promise<T>): Promise<T> {
        return this.locks.Run([`subject:${subjectID}`, `document:${documentID}`], async () => {
            const pending: Array<() => void> = [];
            const result = await work({
                ReadDocument: async () => this.copy(documentID),
                ApplicationStatuses: async (ids) => new Map(ids.map((id) => [id.toLowerCase(), this.Applications.get(id.toUpperCase()) ?? 'Draft'])),
                SaveDocument: async (change) => {
                    pending.push(() => this.apply(documentID, change));
                },
                SupersedeExtractions: async (documentIDs, standardIDs) => {
                    const hits = this.Extractions.filter((e) => !e.IsSuperseded && documentIDs.includes(e.EvidenceDocumentID) && standardIDs.includes(e.StandardID));
                    pending.push(() => hits.forEach((e) => (e.IsSuperseded = true)));
                    return hits.length;
                },
                InsertExtraction: async (row) => {
                    pending.push(() => {
                        const duplicate = this.Extractions.some((e) => !e.IsSuperseded && UUIDsEqual(e.EvidenceDocumentID, row.EvidenceDocumentID) && UUIDsEqual(e.StandardID, row.StandardID));
                        if (duplicate) throw new Error('UQ_Extraction_OneCurrent');
                        this.Extractions.push({ ...row, ID: this.nextExtraction++, IsSuperseded: false });
                    });
                },
            });
            pending.forEach((write) => write());
            this.CommitCount++;
            return result;
        });
    }

    public AddDocument(overrides: Partial<ReadingDocument> = {}): ReadingDocument {
        const document: ReadingDocument = {
            ID: DOC,
            SubjectID: SUBJECT,
            DocumentRequirementID: 'R0000000-0000-4000-8000-000000000001',
            SupersedesDocumentID: null,
            FileID: 'F0000000-0000-4000-8000-000000000001',
            FileName: 'policy.pdf',
            ContentType: 'application/pdf',
            SizeBytes: 1000,
            PageCount: 1,
            ExtractedText: TEXT,
            TextStatus: 'Extracted',
            TextNote: null,
            ReadingStatus: 'Pending',
            ReadingNote: null,
            ReadingClaimID: null,
            ReadingClaimedAt: null,
            ReadingAttempts: 0,
            ...overrides,
        };
        this.Documents.set(document.ID, document);
        this.CreatedAt.set(document.ID, new Date(this.Clock.Now.getTime() - this.CreatedMinutesAgo * 60_000));
        return document;
    }

    public Doc(id: string = DOC): ReadingDocument {
        const document = this.Documents.get(id);
        if (document == null) throw new Error(`no document ${id}`);
        return document;
    }

    public Current(documentID: string = DOC): StoredExtraction[] {
        return this.Extractions.filter((e) => UUIDsEqual(e.EvidenceDocumentID, documentID) && !e.IsSuperseded);
    }

    private before(document: ReadingDocument, createdBefore: Date): boolean {
        return (this.CreatedAt.get(document.ID)?.getTime() ?? 0) < createdBefore.getTime();
    }

    private copy(documentID: string): ReadingDocument | null {
        const document = this.Documents.get(documentID);
        return document == null ? null : { ...document };
    }

    private apply(documentID: string, change: ReadingStateChange & Partial<RecognizedTextChange>): void {
        const document = this.Documents.get(documentID);
        if (document == null) throw new Error(`no document ${documentID}`);
        this.Documents.set(documentID, { ...document, ...change });
        this.ReadAt.set(documentID, this.Clock.Now);
    }
}

function standard(code: string, applicationID: string = APP_ONE): StandardToRead {
    return {
        ApplicationID: applicationID,
        Standard: { ID: `S-${code}`, Code: code, Statement: `Standard ${code}.`, Guidance: null, EvidenceHint: null, IntakeMode: 'Prefill' },
    };
}

/** A reader that answers from a table keyed by standard code; a gate can hold every call. */
class TableReader implements EvidenceReader {
    public Calls: string[] = [];
    public Hold: Promise<void> | null = null;
    public Throw = false;
    /** Answers given once, before {@link Answers}, keyed by standard code. */
    public Once: Record<string, ReadingResult> = {};
    public constructor(public Answers: Record<string, ReadingResult>) {}

    public async Read(request: ReadingRequest): Promise<ReadingResult> {
        this.Calls.push(request.Standard.Code);
        if (this.Hold != null) await this.Hold;
        if (this.Throw) throw new Error('reader exploded');
        const once = this.Once[request.Standard.Code];
        if (once != null) {
            delete this.Once[request.Standard.Code];
            return once;
        }
        return this.Answers[request.Standard.Code] ?? { Kind: 'NothingFound', PromptRunID: null };
    }
}

class FixedRecognizer implements TextRecognizer {
    public Calls = 0;
    /** Answered once, before {@link Result}. */
    public Once: RecognitionResult | null = null;
    public constructor(public Result: RecognitionResult) {}

    public async Recognize(): Promise<RecognitionResult> {
        this.Calls++;
        const once = this.Once;
        if (once != null) {
            this.Once = null;
            return once;
        }
        return this.Result;
    }
}

function found(excerpt: string, value = 'Drafted answer.'): ReadingResult {
    return { Kind: 'Found', Value: value, Excerpt: excerpt, PageReference: '1', HeadingPath: 'Safety policy', Confidence: 0.9, Reasoning: 'It says so.', PromptRunID: null };
}

/** One "process": a worker over the shared in-memory data, with its own seams and a shared fake clock. */
class Process {
    public readonly Worker: ReadingWorker;
    public readonly Seams: ReadingQueueSeams = {};
    public Committed: string[] = [];
    /** How many of the next reading-committed hook calls throw. */
    public CommittedFailures = 0;
    public CommittedAttempts = 0;
    public OrphanRuns = 0;
    public Steps: SweepStep[] = [];
    private claims = 0;

    public constructor(data: MemoryData, clock: { Now: Date }, reader: EvidenceReader, recognizer: TextRecognizer, name: string, retrySpacingMinutes = 0) {
        this.Seams.Now = () => clock.Now;
        this.Worker = new ReadingWorker({
            Data: data,
            Recognizer: () => recognizer,
            Reader: () => reader,
            Bytes: async () => Buffer.from('%PDF-1.4 scan'),
            ContextUser: () => new UserInfo(null, { ID: 'U0000000-0000-4000-8000-000000000001' }),
            NewClaimID: () => `C${name}000000-0000-4000-8000-${String(++this.claims).padStart(12, '0')}`,
            Seams: this.Seams,
            Limits: { StaleAfterMinutes: 15, MaxAttempts: 3, PrefillLookBackMinutes: 24 * 60, RetrySpacingMinutes: retrySpacingMinutes },
            Committed: async (subjectID) => {
                this.CommittedAttempts++;
                if (this.CommittedFailures > 0) {
                    this.CommittedFailures--;
                    throw new Error('prefill exploded');
                }
                this.Committed.push(subjectID);
            },
            SweepSteps: () => this.Steps,
            RemoveOrphans: async () => {
                this.OrphanRuns++;
                return 0;
            },
        });
    }
}

describe('ReadingQueue safety-net sweep (documents past the grace that no live message names)', () => {
    let data: MemoryData;
    let clock: { Now: Date };
    let reader: TableReader;
    let recognizer: FixedRecognizer;
    let one: Process;

    function minutes(n: number): void {
        clock.Now = new Date(clock.Now.getTime() + n * 60_000);
    }

    beforeEach(() => {
        data = new MemoryData();
        data.Applications.set(APP_ONE, 'Draft');
        data.Standards = [standard('R.1'), standard('R.2')];
        clock = { Now: new Date('2026-11-17T10:00:00Z') };
        data.Clock = clock;
        // Every document these tests add is past the safety net's grace with no live message: the sweep's to take.
        data.CreatedMinutesAgo = 60;
        data.Live = new Set();
        reader = new TableReader({ 'R.1': found(EXCERPT_ONE), 'R.2': found(EXCERPT_TWO) });
        recognizer = new FixedRecognizer({ Kind: 'Recognized', Text: TEXT, PageCount: 1, Truncated: false, PromptRunID: 'P-1' });
        one = new Process(data, clock, reader, recognizer, '1');
    });

    describe('limits', () => {
        it('declares the plan\'s limits', () => {
            expect(ReadingQueue.StaleAfterMinutes).toBe(15);
            expect(ReadingQueue.SweepEveryMinutes).toBe(5);
            expect(ReadingQueue.MaxAttempts).toBe(3);
        });
    });

    describe('DrainOnce', () => {
        it('reads a pending document into one located extraction per bound standard', async () => {
            data.AddDocument();
            const counts = await one.Worker.DrainOnce();
            expect(counts).toEqual({ Claimed: 1, Completed: 1, Failed: 0, Discarded: 0 });
            const document = data.Doc();
            expect(document.ReadingStatus).toBe('Complete');
            expect(document.ReadingNote).toBe('2 passages found for 2 standards.');
            expect(document.ReadingClaimID).toBeNull();
            expect(document.ReadingAttempts).toBe(1);
            const current = data.Current();
            expect(current.map((e) => e.StandardID).sort()).toEqual(['S-R.1', 'S-R.2']);
            for (const e of current) {
                expect(TEXT.slice(e.StartOffset, e.EndOffset)).toBe(e.Excerpt);
            }
            expect(one.Committed).toEqual([SUBJECT]);
        });

        it('a second DrainOnce during a drain starts no second read, and the drain runs again once', async () => {
            data.AddDocument();
            const held = gate();
            reader.Hold = held.Promise;
            const first = one.Worker.DrainOnce();
            await settle();
            const second = one.Worker.DrainOnce();
            expect(second).toBe(first);
            await settle();
            expect(reader.Calls).toEqual(['R.1']);
            held.Open();
            const counts = await first;
            expect(reader.Calls).toEqual(['R.1', 'R.2']);
            expect(counts.Claimed).toBe(1);
            expect(data.FindCandidateCalls).toBe(2);
        });

        it('a second DrainOnce after the drain finished drains again', async () => {
            data.AddDocument();
            await one.Worker.DrainOnce();
            const again = await one.Worker.DrainOnce();
            expect(again).toEqual({ Claimed: 0, Completed: 0, Failed: 0, Discarded: 0 });
            expect(data.Current()).toHaveLength(2);
        });

        it('two queues over one store (two processes) take one claim', async () => {
            data.AddDocument();
            const two = new Process(data, clock, reader, recognizer, '2');
            const held = gate();
            reader.Hold = held.Promise;
            const drains = [one.Worker.DrainOnce(), two.Worker.DrainOnce()];
            await settle();
            held.Open();
            const [a, b] = await Promise.all(drains);
            expect(a.Claimed + b.Claimed).toBe(1);
            expect(reader.Calls).toHaveLength(2);
            expect(data.Current()).toHaveLength(2);
        });

        it('a document with no bound standards is Complete with 0 passages found for 0 standards', async () => {
            data.Standards = [];
            data.AddDocument();
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(data.Doc().ReadingNote).toBe('0 passages found for 0 standards.');
            expect(reader.Calls).toEqual([]);
        });

        it('drops an excerpt that is not in the text and counts it', async () => {
            reader.Answers['R.2'] = found('The board approved a policy that does not appear anywhere.');
            data.AddDocument();
            await one.Worker.DrainOnce();
            expect(data.Current().map((e) => e.StandardID)).toEqual(['S-R.1']);
            expect(data.Doc().ReadingNote).toBe(
                '1 passage found for 2 standards. 1 passage the assistant quoted was not in the document and was discarded.',
            );
            expect(CompleteReadingNote(1, 2, 3)).toBe('1 passage found for 2 standards. 3 passages the assistant quoted were not in the document and were discarded.');
        });

        it('every read CouldNotRun → Could Not Run with the reason', async () => {
            reader.Answers = {
                'R.1': { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' },
                'R.2': { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' },
            };
            data.AddDocument();
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Could Not Run');
            expect(data.Doc().ReadingNote).toBe('No AI model is available on this server.');
            expect(data.Current()).toHaveLength(0);
        });

        it('an exception → Failed with attempts 1, and Sweep requeues it until the third attempt', async () => {
            reader.Throw = true;
            data.AddDocument();
            const counts = await one.Worker.DrainOnce();
            expect(counts.Failed).toBe(1);
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Doc().ReadingAttempts).toBe(1);
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_RETRY_NOTE);
            await one.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(2);
            expect(data.Doc().ReadingStatus).toBe('Failed');
            await one.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(3);
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_FINAL_NOTE);
            await one.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(3);
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(reader.Calls).toHaveLength(3);
        });
    });

    describe('RequeueFilter', () => {
        const now = new Date('2026-11-17T10:00:00.000Z');
        it('between boots selects Failed with attempts left whose wait has passed', () => {
            expect(RequeueFilter({ MaxAttempts: 3, AtBoot: false, Now: now, RetrySpacingMinutes: 10, CreatedBefore: now })).toBe(
                "(ReadingStatus = 'Failed' AND ReadingAttempts < 3 AND DATEADD(minute, ReadingAttempts * 10, __mj_UpdatedAt) <= '2026-11-17T10:00:00.000Z')",
            );
        });
        it('with no spacing leaves the date out', () => {
            expect(RequeueFilter({ MaxAttempts: 3, AtBoot: false, Now: now, RetrySpacingMinutes: 0, CreatedBefore: now })).toBe("(ReadingStatus = 'Failed' AND ReadingAttempts < 3)");
        });
        it('at boot selects every Failed and Could Not Run document', () => {
            expect(RequeueFilter({ MaxAttempts: 3, AtBoot: true, Now: now, RetrySpacingMinutes: 10, CreatedBefore: now })).toBe("(ReadingStatus IN ('Failed', 'Could Not Run'))");
        });
    });

    describe('transient failures', () => {
        it('one of three reads failing transiently keeps the two found, marks the document Failed, and the next Sweep re-reads it to Complete', async () => {
            data.Standards = [standard('R.1'), standard('R.2'), standard('R.3')];
            reader.Answers['R.3'] = found(EXCERPT_THREE);
            reader.Once['R.3'] = { Kind: 'Failed', Reason: UNREACHABLE };
            data.AddDocument();
            const counts = await one.Worker.DrainOnce();
            expect(counts).toEqual({ Claimed: 1, Completed: 0, Failed: 1, Discarded: 0 });
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_RETRY_NOTE);
            expect(data.Doc().ReadingAttempts).toBe(1);
            expect(data.Doc().ReadingClaimID).toBeNull();
            expect(data.Current().map((e) => e.StandardID).sort()).toEqual(['S-R.1', 'S-R.2']);
            expect(one.Committed).toEqual([SUBJECT]);

            await one.Worker.Sweep(false);
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(data.Doc().ReadingNote).toBe('3 passages found for 3 standards.');
            expect(data.Doc().ReadingAttempts).toBe(2);
            const current = data.Current();
            expect(current.map((e) => e.StandardID).sort()).toEqual(['S-R.1', 'S-R.2', 'S-R.3']);
            for (const id of ['S-R.1', 'S-R.2', 'S-R.3']) {
                expect(current.filter((e) => UUIDsEqual(e.StandardID, id))).toHaveLength(1);
            }
        });

        it('a transient failure keeps the earlier extraction of the standard it could not read', async () => {
            data.AddDocument();
            await one.Worker.DrainOnce();
            const before = data.Current().find((e) => UUIDsEqual(e.StandardID, 'S-R.2'));
            data.Documents.set(DOC, { ...data.Doc(), ReadingStatus: 'Pending' });
            reader.Once['R.2'] = { Kind: 'Failed', Reason: UNREACHABLE };
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Current().find((e) => UUIDsEqual(e.StandardID, 'S-R.2'))?.ID).toBe(before?.ID);
            expect(data.Current()).toHaveLength(2);
        });

        it('retries are spaced: a model outage of ten minutes does not use up the attempts, and a restart gives a final failure another chance', async () => {
            const spaced = new Process(data, clock, reader, recognizer, 'spaced', 10);
            reader.Answers['R.2'] = { Kind: 'Failed', Reason: UNREACHABLE };
            data.AddDocument();
            await spaced.Worker.DrainOnce();
            expect(data.Doc().ReadingAttempts).toBe(1);
            minutes(5);
            await spaced.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(1);
            minutes(5);
            await spaced.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(2);
            minutes(15);
            await spaced.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(2);
            minutes(5);
            await spaced.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(3);
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_FINAL_NOTE);
            minutes(60);
            await spaced.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(3);
            reader.Answers['R.2'] = found(EXCERPT_TWO);
            await spaced.Worker.Sweep(true);
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(data.Doc().ReadingAttempts).toBe(1);
        });

        it('a transient failure on the last attempt gives the final note and is not requeued', async () => {
            reader.Answers['R.2'] = { Kind: 'Failed', Reason: UNREACHABLE };
            data.AddDocument({ ReadingAttempts: 2 });
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Doc().ReadingAttempts).toBe(3);
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_FINAL_NOTE);
            await one.Worker.Sweep(false);
            expect(data.Doc().ReadingAttempts).toBe(3);
            expect(reader.Calls).toEqual(['R.1', 'R.2']);
        });

        it('some reads with no model and others answered → Failed (retried), not Could Not Run', async () => {
            reader.Answers['R.2'] = { Kind: 'CouldNotRun', Reason: NO_MODEL };
            data.AddDocument();
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_RETRY_NOTE);
            expect(data.Current().map((e) => e.StandardID)).toEqual(['S-R.1']);
        });

        it('recognizer failing transiently → Failed with the retry note, text still awaiting recognition, recognized on the retry', async () => {
            recognizer.Once = { Kind: 'Failed', Reason: UNREACHABLE };
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
            const counts = await one.Worker.DrainOnce();
            expect(counts.Failed).toBe(1);
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_RETRY_NOTE);
            expect(data.Doc().TextStatus).toBe('Awaiting Recognition');
            expect(reader.Calls).toEqual([]);
            await one.Worker.Sweep(false);
            expect(recognizer.Calls).toBe(2);
            expect(data.Doc().TextStatus).toBe('Recognized');
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(data.Current()).toHaveLength(2);
        });
    });

    describe('prefill after a reading', () => {
        it('a reading-committed hook that throws is run again by the next Sweep, and a further Sweep runs nothing', async () => {
            one.CommittedFailures = 1;
            data.AddDocument();
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(one.CommittedAttempts).toBe(1);
            expect(one.Committed).toEqual([]);
            await one.Worker.Sweep(false);
            expect(one.Committed).toEqual([SUBJECT]);
            await one.Worker.Sweep(false);
            expect(one.CommittedAttempts).toBe(2);
            expect(one.Committed).toEqual([SUBJECT]);
        });

        it('a hook that keeps failing stays pending until it succeeds', async () => {
            one.CommittedFailures = 2;
            data.AddDocument();
            await one.Worker.DrainOnce();
            await one.Worker.Sweep(false);
            expect(one.Committed).toEqual([]);
            await one.Worker.Sweep(false);
            expect(one.Committed).toEqual([SUBJECT]);
            expect(one.CommittedAttempts).toBe(3);
        });

        it('at boot (a new process after a crash) the hook runs for subjects read within the look-back, not for older readings', async () => {
            data.AddDocument({ ReadingStatus: 'Complete' });
            data.ReadAt.set(DOC, new Date(clock.Now.getTime() - 60 * 60_000));
            data.AddDocument({ ID: 'D0000000-0000-4000-8000-000000000002', SubjectID: 'A0000000-0000-4000-8000-000000000002', ReadingStatus: 'Complete' });
            data.ReadAt.set('D0000000-0000-4000-8000-000000000002', new Date(clock.Now.getTime() - 25 * 60 * 60_000));
            const rebooted = new Process(data, clock, reader, recognizer, '2');
            await rebooted.Worker.Sweep(false);
            expect(rebooted.Committed).toEqual([]);
            await rebooted.Worker.Sweep(true);
            expect(rebooted.Committed).toEqual([SUBJECT]);
        });
    });

    describe('claims', () => {
        it('a stale Running row is reclaimed; the first worker\'s late commit is discarded and the second worker\'s results stand', async () => {
            data.AddDocument();
            const two = new Process(data, clock, reader, recognizer, '2');
            const held = gate();
            const reached = gate();
            one.Seams.BeforeCommit = async () => {
                reached.Open();
                await held.Promise;
            };
            const firstDrain = one.Worker.DrainOnce();
            await reached.Promise;
            minutes(16);
            const secondCounts = await two.Worker.DrainOnce();
            expect(secondCounts).toEqual({ Claimed: 1, Completed: 1, Failed: 0, Discarded: 0 });
            held.Open();
            const firstCounts = await firstDrain;
            expect(firstCounts.Discarded).toBe(1);
            expect(firstCounts.Completed).toBe(0);
            const current = data.Current();
            expect(current).toHaveLength(2);
            expect(new Set(current.map((e) => e.StandardID)).size).toBe(2);
            expect(data.Doc().ReadingAttempts).toBe(2);
            expect(data.Doc().ReadingStatus).toBe('Complete');
        });

        it('a worker that renews its claim is not reclaimed', async () => {
            data.AddDocument();
            const two = new Process(data, clock, reader, recognizer, '2');
            const held = gate();
            let reads = 0;
            const slow: EvidenceReader = {
                Read: async (request) => {
                    reads++;
                    if (reads === 1) {
                        minutes(10);
                    }
                    if (reads === 2) {
                        await held.Promise;
                    }
                    return reader.Read(request);
                },
            };
            const renewing = new Process(data, clock, slow, recognizer, '3');
            const drain = renewing.Worker.DrainOnce();
            await settle();
            // The renewal before the second read set ReadingClaimedAt to the 10-minute mark.
            minutes(10);
            const counts = await two.Worker.DrainOnce();
            expect(counts.Claimed).toBe(0);
            held.Open();
            const finished = await drain;
            expect(finished.Completed).toBe(1);
            expect(data.Doc().ReadingAttempts).toBe(1);
        });

        it('three crash-reclaims, then the fourth pass marks the row Failed without reading', async () => {
            data.AddDocument();
            const crash = gate();
            const crashing: EvidenceReader = { Read: async () => crash.Promise.then((): ReadingResult => ({ Kind: 'NothingFound', PromptRunID: null })) };
            for (let attempt = 1; attempt <= 3; attempt++) {
                const worker = new Process(data, clock, crashing, recognizer, `${attempt}`);
                void worker.Worker.DrainOnce();
                await settle();
                expect(data.Doc().ReadingStatus).toBe('Running');
                expect(data.Doc().ReadingAttempts).toBe(attempt);
                minutes(16);
            }
            const fresh = new TableReader({});
            const fourth = new Process(data, clock, fresh, recognizer, '4');
            const counts = await fourth.Worker.DrainOnce();
            expect(counts).toEqual({ Claimed: 0, Completed: 0, Failed: 1, Discarded: 0 });
            expect(fresh.Calls).toEqual([]);
            expect(data.Doc().ReadingStatus).toBe('Failed');
            expect(data.Doc().ReadingNote).toBe(READING_FAILED_FINAL_NOTE);
            expect(data.Doc().ReadingClaimID).toBeNull();
        });
    });

    describe('scans', () => {
        it('Awaiting Recognition + Recognized → the text is stored with its note, then read', async () => {
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition', TextNote: 'This is a scan.' });
            await one.Worker.DrainOnce();
            const document = data.Doc();
            expect(recognizer.Calls).toBe(1);
            expect(document.TextStatus).toBe('Recognized');
            expect(document.ExtractedText).toBe(TEXT);
            expect(document.TextNote).toBe(RECOGNIZED_TEXT_NOTE);
            expect(document.ReadingStatus).toBe('Complete');
            expect(data.Current()).toHaveLength(2);
        });

        it('recognized text is stored even when every read could not run', async () => {
            reader.Answers = { 'R.1': { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' }, 'R.2': { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' } };
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
            await one.Worker.DrainOnce();
            expect(data.Doc().TextStatus).toBe('Recognized');
            expect(data.Doc().ReadingStatus).toBe('Could Not Run');
        });

        it('recognizer Unreadable → No Text Found and Not Applicable', async () => {
            recognizer.Result = { Kind: 'Unreadable', PromptRunID: 'P-2' };
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
            await one.Worker.DrainOnce();
            expect(data.Doc().TextStatus).toBe('No Text Found');
            expect(data.Doc().TextNote).toBe(NO_TEXT_FOUND_NOTE);
            expect(data.Doc().ReadingStatus).toBe('Not Applicable');
            expect(reader.Calls).toEqual([]);
        });

        it('recognizer CouldNotRun → Could Not Run with the reason, text still awaiting recognition', async () => {
            recognizer.Result = { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' };
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
            await one.Worker.DrainOnce();
            expect(data.Doc().ReadingStatus).toBe('Could Not Run');
            expect(data.Doc().ReadingNote).toBe('No AI model is available on this server.');
            expect(data.Doc().TextStatus).toBe('Awaiting Recognition');
        });

        it('a recognized scan is not recognized again when it is read again', async () => {
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
            await one.Worker.DrainOnce();
            data.Documents.set(DOC, { ...data.Doc(), ReadingStatus: 'Pending' });
            await one.Worker.DrainOnce();
            expect(recognizer.Calls).toBe(1);
            expect(data.Doc().ExtractedText).toBe(TEXT);
            expect(data.Current()).toHaveLength(2);
            expect(data.Extractions.filter((e) => e.IsSuperseded)).toHaveLength(2);
        });
    });

    describe('a submission that commits during the reading', () => {
        it('drops the submitted application\'s results, keeps the Draft one\'s, and still stores the scan\'s text', async () => {
            data.Applications.set(APP_TWO, 'Draft');
            data.Standards = [standard('R.1', APP_ONE), standard('R.2', APP_TWO)];
            data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
            data.Extractions.push({
                ID: 999, EvidenceDocumentID: DOC, StandardID: 'S-R.1', Value: 'old', Excerpt: EXCERPT_ONE, StartOffset: 0, EndOffset: 1,
                PageReference: null, HeadingPath: null, Confidence: 0.5, Reasoning: null, AIPromptRunID: null, IsSuperseded: false,
            });
            const held = gate();
            const reached = gate();
            one.Seams.BeforeCommit = async () => {
                reached.Open();
                await held.Promise;
            };
            const drain = one.Worker.DrainOnce();
            await reached.Promise;
            data.Applications.set(APP_ONE, 'Submitted');
            held.Open();
            await drain;
            const current = data.Current();
            expect(current.find((e) => UUIDsEqual(e.StandardID, 'S-R.1'))?.ID).toBe(999);
            expect(current.filter((e) => UUIDsEqual(e.StandardID, 'S-R.1'))).toHaveLength(1);
            expect(current.filter((e) => UUIDsEqual(e.StandardID, 'S-R.2'))).toHaveLength(1);
            expect(data.Doc().TextStatus).toBe('Recognized');
            expect(data.Doc().ExtractedText).toBe(TEXT);
            expect(data.Doc().ReadingNote).toBe('1 passage found for 1 standard.');
        });
    });

    describe('Sweep', () => {
        it('a second Sweep during a sweep does nothing', async () => {
            const held = gate();
            let runs = 0;
            one.Steps = [{ Name: 'redispatch', Phase: 'BeforeQueue', Run: async () => { runs++; await held.Promise; } }];
            const first = one.Worker.Sweep(false);
            const second = one.Worker.Sweep(false);
            expect(second).toBe(first);
            held.Open();
            await first;
            expect(runs).toBe(1);
            expect(one.OrphanRuns).toBe(1);
        });

        it('a sweep whose requeue step throws still runs redispatch, orphan removal and the drain', async () => {
            const order: string[] = [];
            one.Steps = [
                { Name: 'redispatch', Phase: 'BeforeQueue', Run: async () => { order.push('redispatch'); } },
                { Name: 'after', Phase: 'AfterQueue', Run: async () => { order.push('after'); } },
            ];
            data.FailRequeue = true;
            data.AddDocument();
            await one.Worker.Sweep(false);
            expect(order).toEqual(['redispatch', 'after']);
            expect(one.OrphanRuns).toBe(1);
            expect(data.Doc().ReadingStatus).toBe('Complete');
        });

        it('sets every Could Not Run back to Pending with attempts reset at boot only', async () => {
            data.AddDocument({ ReadingStatus: 'Could Not Run', ReadingNote: 'No AI model is available on this server.', ReadingAttempts: 2 });
            data.Standards = [];
            const two = new Process(data, clock, reader, recognizer, '2');
            // Not at boot: untouched.
            await two.Worker.Sweep(false);
            expect(data.Doc().ReadingStatus).toBe('Could Not Run');
            await two.Worker.Sweep(true);
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(data.Doc().ReadingAttempts).toBe(1);
        });

        it('a Running row a crash left behind is read by the sweep once the clock passes StaleAfterMinutes', async () => {
            data.AddDocument({ ReadingStatus: 'Running', ReadingClaimID: 'CDEAD000-0000-4000-8000-000000000000', ReadingClaimedAt: new Date(clock.Now.getTime() - 60_000), ReadingAttempts: 1 });
            expect((await one.Worker.DrainOnce()).Claimed).toBe(0);
            minutes(15);
            await one.Worker.Sweep(false);
            expect(data.Doc().ReadingStatus).toBe('Complete');
            expect(data.Doc().ReadingAttempts).toBe(2);
        });
    });
});

describe('ReadingQueue on the work queue (each document has its message)', () => {
    let data: MemoryData;
    let clock: { Now: Date };
    let reader: TableReader;
    let recognizer: FixedRecognizer;
    let one: Process;
    const MAX = 3;

    function minutes(n: number): void {
        clock.Now = new Date(clock.Now.getTime() + n * 60_000);
    }

    /** The queue's deliveries of DOC's message, attempt after attempt while the handler asks for a retry. */
    async function deliverAll(process: Process): Promise<ReadingDeliveryResult[]> {
        const results: ReadingDeliveryResult[] = [];
        for (let attempt = 1; attempt <= MAX; attempt++) {
            const result = await process.Worker.Deliver(DOC, { Attempt: attempt, MaxAttempts: MAX });
            results.push(result);
            if (result.Kind !== 'Retry') break;
        }
        return results;
    }

    beforeEach(() => {
        data = new MemoryData();
        data.Applications.set(APP_ONE, 'Draft');
        data.Standards = [standard('R.1'), standard('R.2')];
        clock = { Now: new Date('2026-11-17T10:00:00Z') };
        data.Clock = clock;
        reader = new TableReader({ 'R.1': found(EXCERPT_ONE), 'R.2': found(EXCERPT_TWO) });
        recognizer = new FixedRecognizer({ Kind: 'Recognized', Text: TEXT, PageCount: 1, Truncated: false, PromptRunID: 'P-1' });
        one = new Process(data, clock, reader, recognizer, '1');
    });

    it('a delivery reads the document into one located extraction per bound standard and runs the reading-committed hook', async () => {
        data.AddDocument();
        expect(await one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX })).toEqual({ Kind: 'Done', Status: 'Complete' });
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Complete', ReadingNote: '2 passages found for 2 standards.', ReadingClaimID: null, ReadingAttempts: 1 });
        expect(data.Current().map((e) => e.StandardID).sort()).toEqual(['S-R.1', 'S-R.2']);
        expect(one.Committed).toEqual([SUBJECT]);
    });

    it('a redelivered message for a finished reading does nothing', async () => {
        data.AddDocument();
        await one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX });
        expect(await one.Worker.Deliver(DOC, { Attempt: 2, MaxAttempts: MAX })).toEqual({ Kind: 'NoOp', Reason: 'Finished' });
        expect(reader.Calls).toHaveLength(2);
        expect(data.Doc().ReadingAttempts).toBe(1);
        expect(await one.Worker.Deliver('D0000000-0000-4000-8000-00000000FFFF', { Attempt: 1, MaxAttempts: MAX })).toEqual({ Kind: 'NoOp', Reason: 'Missing' });
    });

    it('the sweep leaves a document inside the grace to its message, even one no live message names', async () => {
        data.AddDocument();
        data.Live = new Set();
        expect((await one.Worker.DrainOnce()).Claimed).toBe(0);
        await one.Worker.Sweep(true);
        expect(data.Doc().ReadingStatus).toBe('Pending');
        expect(reader.Calls).toEqual([]);
    });

    it('the queue owns the retry: a transient failure keeps what was found, leaves the document Failed and claimable, and the next delivery reads it to Complete', async () => {
        data.Standards = [standard('R.1'), standard('R.2'), standard('R.3')];
        reader.Answers['R.3'] = found(EXCERPT_THREE);
        reader.Once['R.3'] = { Kind: 'Failed', Reason: UNREACHABLE };
        const spaced = new Process(data, clock, reader, recognizer, 'spaced', 10);
        data.AddDocument();
        expect(await deliverAll(spaced)).toEqual([
            { Kind: 'Retry', Reason: READING_FAILED_RETRY_NOTE, DelaySeconds: 600 },
            { Kind: 'Done', Status: 'Complete' },
        ]);
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Complete', ReadingNote: '3 passages found for 3 standards.', ReadingAttempts: 2 });
        for (const id of ['S-R.1', 'S-R.2', 'S-R.3']) {
            expect(data.Current().filter((e) => UUIDsEqual(e.StandardID, id))).toHaveLength(1);
        }
    });

    it('between deliveries the document reads Failed with the retry sentence, and the sweep does not requeue it', async () => {
        reader.Answers['R.2'] = { Kind: 'Failed', Reason: UNREACHABLE };
        data.AddDocument();
        expect((await one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX })).Kind).toBe('Retry');
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Failed', ReadingNote: READING_FAILED_RETRY_NOTE, ReadingAttempts: 1, ReadingClaimID: null });
        minutes(60);
        await one.Worker.Sweep(false);
        expect(data.Doc().ReadingAttempts).toBe(1);
        // Whatever its number, the next delivery is the document's retry.
        expect((await one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX })).Kind).toBe('Retry');
        expect(data.Doc().ReadingAttempts).toBe(2);
    });

    it('retries are spaced RetrySpacingMinutes x attempts, and the last attempt ends Failed with the final sentence', async () => {
        reader.Answers['R.2'] = { Kind: 'Failed', Reason: UNREACHABLE };
        const spaced = new Process(data, clock, reader, recognizer, 'spaced', 10);
        data.AddDocument();
        expect(await deliverAll(spaced)).toEqual([
            { Kind: 'Retry', Reason: READING_FAILED_RETRY_NOTE, DelaySeconds: 600 },
            { Kind: 'Retry', Reason: READING_FAILED_RETRY_NOTE, DelaySeconds: 1200 },
            { Kind: 'Done', Status: 'Failed' },
        ]);
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Failed', ReadingNote: READING_FAILED_FINAL_NOTE, ReadingAttempts: 3 });
        expect(data.Current().map((e) => e.StandardID)).toEqual(['S-R.1']);
    });

    it('an exception is a failed attempt the queue retries', async () => {
        reader.Throw = true;
        data.AddDocument();
        const results = await deliverAll(one);
        expect(results.map((r) => r.Kind)).toEqual(['Retry', 'Retry', 'Done']);
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Failed', ReadingNote: READING_FAILED_FINAL_NOTE, ReadingAttempts: 3 });
    });

    it('a delivery count raised by deliveries that did no work does not end the reading early: Final comes from its own attempts', async () => {
        reader.Answers['R.2'] = { Kind: 'Failed', Reason: UNREACHABLE };
        data.AddDocument();
        expect((await one.Worker.Deliver(DOC, { Attempt: MAX, MaxAttempts: MAX })).Kind).toBe('Retry');
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Failed', ReadingNote: READING_FAILED_RETRY_NOTE, ReadingAttempts: 1 });
    });

    it('the safety net: the sweep reads a document past the grace that no live message names, and leaves one a message still works', async () => {
        data.AddDocument();
        minutes(11);
        await one.Worker.DrainOnce();
        expect(data.Doc().ReadingStatus).toBe('Pending');
        data.Live = new Set();
        await one.Worker.DrainOnce();
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Complete', ReadingAttempts: 1 });
    });

    it('the SafetyNetGraceMinutes seam replaces the grace: the sweep still leaves a document a live message names', async () => {
        data.AddDocument();
        one.Seams.SafetyNetGraceMinutes = -1;
        expect((await one.Worker.DrainOnce()).Claimed).toBe(0);
        data.Live = new Set();
        await one.Worker.DrainOnce();
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Complete', ReadingAttempts: 1 });
    });

    it('recognizer failing transiently → retried by the queue, recognized on the retry', async () => {
        recognizer.Once = { Kind: 'Failed', Reason: UNREACHABLE };
        data.AddDocument({ ExtractedText: null, TextStatus: 'Awaiting Recognition' });
        const results = await deliverAll(one);
        expect(results.map((r) => r.Kind)).toEqual(['Retry', 'Done']);
        expect(recognizer.Calls).toBe(2);
        expect(data.Doc()).toMatchObject({ TextStatus: 'Recognized', ReadingStatus: 'Complete' });
    });

    it('every read CouldNotRun ends Could Not Run and the message completes', async () => {
        reader.Answers = { 'R.1': { Kind: 'CouldNotRun', Reason: NO_MODEL }, 'R.2': { Kind: 'CouldNotRun', Reason: NO_MODEL } };
        data.AddDocument();
        expect(await one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX })).toEqual({ Kind: 'Done', Status: 'Could Not Run' });
        expect(data.Doc().ReadingNote).toBe(NO_MODEL);
    });

    it('two servers never read the same document: a first delivery that finds a live claim waits it out, and calls no model', async () => {
        data.AddDocument();
        const two = new Process(data, clock, reader, recognizer, '2');
        const held = gate();
        const reached = gate();
        one.Seams.BeforeCommit = async () => {
            reached.Open();
            await held.Promise;
        };
        const first = one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX });
        await reached.Promise;
        expect(await two.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX })).toEqual({ Kind: 'Retry', Reason: 'Another worker holds a live claim on this document.', DelaySeconds: 15 * 60 });
        held.Open();
        expect(await first).toEqual({ Kind: 'Done', Status: 'Complete' });
        expect(reader.Calls).toEqual(['R.1', 'R.2']);
    });

    it('a redelivery takes over the claim of a server that died (its lease expired); the dead server\'s late commit is discarded', async () => {
        data.AddDocument();
        const two = new Process(data, clock, reader, recognizer, '2');
        const held = gate();
        const reached = gate();
        one.Seams.BeforeCommit = async () => {
            reached.Open();
            await held.Promise;
        };
        const first = one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX });
        await reached.Promise;
        // The queue's lease ran out, but the document's claim is still live: the redelivery waits it out.
        minutes(5);
        expect((await two.Worker.Deliver(DOC, { Attempt: 2, MaxAttempts: MAX })).Kind).toBe('Retry');
        expect(data.Doc().ReadingAttempts).toBe(1);
        // Once the claim is stale, the next delivery takes it over.
        minutes(11);
        expect(await two.Worker.Deliver(DOC, { Attempt: 3, MaxAttempts: MAX })).toEqual({ Kind: 'Done', Status: 'Complete' });
        held.Open();
        expect(await first).toEqual({ Kind: 'NoOp', Reason: 'Lost' });
        expect(data.Current()).toHaveLength(2);
        expect(data.Doc()).toMatchObject({ ReadingStatus: 'Complete', ReadingAttempts: 2 });
    });

    it('a reading-committed hook that throws after a delivery is run again by the next sweep', async () => {
        one.CommittedFailures = 1;
        data.AddDocument();
        expect(await one.Worker.Deliver(DOC, { Attempt: 1, MaxAttempts: MAX })).toEqual({ Kind: 'Done', Status: 'Complete' });
        expect(one.Committed).toEqual([]);
        await one.Worker.Sweep(false);
        expect(one.Committed).toEqual([SUBJECT]);
    });
});
