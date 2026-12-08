import { LogError, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { ExcerptLocator, type ApplicationStatus } from '@mj-biz-apps/credentialing-core';
import type {
    EvidenceReader,
    ReadingResult,
    RecognitionResult,
    SweepStep,
    TextRecognizer,
} from '../services/CredentialingServices.js';
import { DrainCutoff, DrainSelection, PostSwitchIDs } from '../queue/LiveWork.js';
import type {
    DocumentCandidate,
    DocumentLockScope,
    DocumentReadingStatus,
    NewExtraction,
    ReadingCommitScope,
    ReadingData,
    ReadingDocument,
    RecognizedTextChange,
    StandardToRead,
} from './ReadingData.js';

/** The note stored with the text of a scan the assistant read. */
export const RECOGNIZED_TEXT_NOTE = 'This text was read from a scan by the assistant and may contain errors.';
/** Appended to {@link RECOGNIZED_TEXT_NOTE} when the transcription was cut at the stored-text limit (`Truncated`). */
export const RECOGNIZED_TRUNCATED_NOTE = ' Only the first part of this scan was read because it is very long.';
/** The note of a scan in which the assistant found no text. */
export const NO_TEXT_FOUND_NOTE = 'No readable text was found in this scan. It is stored, but nothing can be drafted from it.';
/** The reading note of a document whose reading threw, while attempts remain. */
export const READING_FAILED_RETRY_NOTE = 'The assistant could not finish reading this document. It will try again.';
/** The reading note of a document whose reading failed on its last attempt. */
export const READING_FAILED_FINAL_NOTE = 'The assistant could not read this document.';

/** The reading note of a completed reading: `{n} passages found for {m} standards.` plus the discarded count when any. */
export function CompleteReadingNote(found: number, standards: number, discarded: number): string {
    const note = `${found} ${found === 1 ? 'passage' : 'passages'} found for ${standards} ${standards === 1 ? 'standard' : 'standards'}.`;
    if (discarded === 0) {
        return note;
    }
    return discarded === 1
        ? `${note} 1 passage the assistant quoted was not in the document and was discarded.`
        : `${note} ${discarded} passages the assistant quoted were not in the document and were discarded.`;
}

/** What one drain pass (or one `DrainOnce`, summed over its passes) did. */
export interface DrainCounts {
    Claimed: number;
    Completed: number;
    Failed: number;
    Discarded: number;
}

/** Test seams of the queue. Every field is read at the moment it is needed, so a test may set it at any time. */
export interface ReadingQueueSeams {
    /** Awaited before the commit transaction begins (before any lock), with the document's ID. */
    BeforeCommit?: (documentID: string) => Promise<void>;
    /** The queue's clock; the real time when unset. */
    Now?: () => Date;
    /** When set, the queue sees only the documents of these subjects (a check's own scratch subjects). */
    OnlySubjectIDs?: readonly string[];
    /** Overrides `ReadingLimits.RetrySpacingMinutes` (a check sets 0 so it need not wait out the spacing, which is unit-tested). */
    RetrySpacingMinutes?: number;
    /**
     * Stands in for the switch marker (checks only): documents created before it are the drain-only sweep's.
     * A check that drains its own documents in-process (their messages held back) sets it after them.
     */
    SwitchedAt?: () => Date;
}

/** What the work queue says about one delivery of a document's message (`WorkContext`). */
export interface ReadingDelivery {
    /**
     * 1-based. Informational only: a delivery's count also rises on deliveries that did no work (one that waited
     * out another worker's live claim), so whether a claim is taken over and whether an attempt is the reading's
     * last are decided from the document's own claim age and `ReadingAttempts`, never from this.
     */
    Attempt: number;
    /** The subscription's `MaxAttempts` (informational, see `Attempt`). */
    MaxAttempts: number;
}

/** What one delivery of a document's message did; the handler maps it onto the queue's outcome. */
export type ReadingDeliveryResult =
    /** The reading ended on this delivery (`Failed` here is the final failure). */
    | { Kind: 'Done'; Status: DocumentReadingStatus }
    /** The attempt failed and attempts are left: the document waits, claimable, for the queue to deliver again. */
    | { Kind: 'Retry'; Reason: string; DelaySeconds: number }
    /** Nothing to do: the document is gone or its reading already ended (a redelivered message), or the claim was lost. */
    | { Kind: 'NoOp'; Reason: 'Missing' | 'Finished' | 'Lost' };

/** The limits of the queue (`ReadingQueue.StaleAfterMinutes`, `MaxAttempts`, `PrefillLookBackMinutes`). */
export interface ReadingLimits {
    StaleAfterMinutes: number;
    MaxAttempts: number;
    /** How far back the boot sweep looks for finished readings whose reading-committed hook a crash may have skipped. */
    PrefillLookBackMinutes: number;
    /**
     * Minutes a `Failed` document waits, per attempt already made, before the sweep reads it again
     * (attempt 2 waits this long after the first failure, attempt 3 twice as long after the second),
     * so three attempts outlast a model outage of several minutes instead of being spent back to back.
     */
    RetrySpacingMinutes: number;
}

/** What a worker needs; the server's come from `CredentialingServices`, the unit tests' from memory. */
export interface ReadingWorkerOptions {
    Data: ReadingData;
    Recognizer: () => TextRecognizer;
    Reader: () => EvidenceReader;
    /** The stored bytes of a file. */
    Bytes: (fileID: string) => Promise<Buffer>;
    /** The user the model calls run as (the system user on the server). */
    ContextUser: () => UserInfo;
    NewClaimID: () => string;
    Seams: ReadingQueueSeams;
    Limits: ReadingLimits;
    /**
     * Runs after a reading committed (the prefill runner's hook). When it throws, the worker logs it
     * and runs it again for that subject from the next sweep, until it succeeds.
     */
    Committed: (subjectID: string) => Promise<void>;
    /** The sweep steps other parts of the app contribute. */
    SweepSteps: () => readonly SweepStep[];
    /** Removes stored files no document references; returns how many. */
    RemoveOrphans: () => Promise<number>;
}

/** A claim this worker holds on a document. */
interface Claim {
    ClaimID: string;
    Document: ReadingDocument;
    /** This attempt is the document's last: a failure is final (`READING_FAILED_FINAL_NOTE`). */
    Final: boolean;
}

type ClaimOutcome = { Kind: 'Claimed'; Claim: Claim } | { Kind: 'GaveUp' } | { Kind: 'Skipped' };

/** How a delivery's claim went. */
type DeliveredClaim =
    | { Kind: 'Claimed'; Claim: Claim }
    | { Kind: 'GaveUp' }
    | { Kind: 'NoOp'; Reason: 'Missing' | 'Finished' }
    | { Kind: 'Held'; DelaySeconds: number };

/** How a claimed reading ended: its committed status, or `Lost` when another worker took the claim. */
type ReadEnd = { Kind: 'Lost' } | { Kind: 'Committed'; Status: DocumentReadingStatus };

/** One standard's reading. */
interface StandardReading {
    ApplicationID: string;
    StandardID: string;
    Result: ReadingResult;
}

/** What the work outside any transaction produced, or `Lost` when the claim went to another worker. */
type WorkOutcome =
    | { Kind: 'Lost' }
    | { Kind: 'Recognition'; Text: RecognizedTextChange | null; Status: DocumentReadingStatus; Note: string | null }
    | { Kind: 'Read'; Text: RecognizedTextChange | null; ReadText: string; Readings: StandardReading[] };

/** What a committed reading counts as in {@link DrainCounts}. */
type CommitOutcome = { Kind: 'Discarded' } | { Kind: 'Committed'; Status: DocumentReadingStatus };

/** The writes a commit decided, after dropping what non-Draft applications must not receive. */
interface CommitPlan {
    Status: DocumentReadingStatus;
    Note: string | null;
    SupersedeStandardIDs: string[];
    Inserts: NewExtraction[];
}

function zeroCounts(): DrainCounts {
    return { Claimed: 0, Completed: 0, Failed: 0, Discarded: 0 };
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/**
 * The reading queue of one process (plan Task 9; on MJ's work queue since Task 40): claims documents
 * through the database, recognizes scans, reads each document once per bound standard, and commits the
 * results in one short transaction. Two workers over one database (two processes) are arbitrated by the
 * claim.
 *
 * - {@link Deliver}: the `credentialing.reading` handler's, one document per message. The queue owns the
 *   retry: a failed attempt leaves the document `Failed` (claimable by the next delivery) and answers
 *   `Retry` with `RetrySpacingMinutes` × attempts; the last attempt's failure is final, as before.
 * - {@link DrainOnce} / {@link Sweep}: drain-only for documents created before the switch marker (they
 *   have no message), with the old requeue rules; each single-flight. The sweep still runs the contributed
 *   steps, orphan removal and the reading-committed hook's recovery.
 */
export class ReadingWorker {
    private running: Promise<DrainCounts> | null = null;
    private again = false;
    private sweeping: Promise<void> | null = null;
    /** Subjects whose reading-committed hook threw, by lower-case ID; the sweep runs the hook for them again. */
    private readonly hookPending = new Map<string, string>();

    public constructor(private readonly options: ReadingWorkerOptions) {}

    /**
     * Runs one delivery of `documentID`'s message: under the document's lock the row is re-read and claimed
     * when it may be read now; a redelivered message for a reading that ended does nothing. A claim another
     * worker holds is taken over only once it is stale (`StaleAfterMinutes`); until then the delivery waits it
     * out. The attempt is the reading's last when the document's own `ReadingAttempts` reach `MaxAttempts`; a
     * message whose deliveries run out first is dead-lettered with the document still owed, and the sweep's
     * safety net reads it once no live message names it.
     */
    public async Deliver(documentID: string, delivery: ReadingDelivery): Promise<ReadingDeliveryResult> {
        const claimed = await this.claimDelivered(documentID, delivery);
        if (claimed.Kind === 'NoOp') {
            return { Kind: 'NoOp', Reason: claimed.Reason };
        }
        if (claimed.Kind === 'GaveUp') {
            return { Kind: 'Done', Status: 'Failed' };
        }
        if (claimed.Kind === 'Held') {
            return { Kind: 'Retry', Reason: 'Another worker holds a live claim on this document.', DelaySeconds: claimed.DelaySeconds };
        }
        const claim = claimed.Claim;
        const end = await this.readClaimed(claim);
        if (end.Kind === 'Lost') {
            return { Kind: 'NoOp', Reason: 'Lost' };
        }
        if (end.Status === 'Failed' && !claim.Final) {
            return { Kind: 'Retry', Reason: READING_FAILED_RETRY_NOTE, DelaySeconds: this.retrySpacingMinutes() * 60 * claim.Document.ReadingAttempts };
        }
        return { Kind: 'Done', Status: end.Status };
    }

    /**
     * Claims and reads every candidate. A call that arrives while a drain runs sets a "run again"
     * flag and returns the running drain's promise; the drain loops while the flag is set.
     */
    public DrainOnce(): Promise<DrainCounts> {
        if (this.running != null) {
            this.again = true;
            return this.running;
        }
        this.running = this.drainLoop();
        return this.running;
    }

    /**
     * Runs the sweep: contributed `BeforeQueue` steps, the requeue rules, orphan removal, the drain,
     * then contributed `AfterQueue` steps — each in its own try/catch. A sweep that arrives while one
     * runs is dropped (it gets the running sweep's promise).
     */
    public Sweep(atBoot: boolean): Promise<void> {
        if (this.sweeping != null) {
            return this.sweeping;
        }
        const run = this.sweepSteps(atBoot).finally(() => {
            this.sweeping = null;
        });
        this.sweeping = run;
        return run;
    }

    private async drainLoop(): Promise<DrainCounts> {
        const total = zeroCounts();
        try {
            for (;;) {
                this.again = false;
                const pass = await this.drainPass();
                total.Claimed += pass.Claimed;
                total.Completed += pass.Completed;
                total.Failed += pass.Failed;
                total.Discarded += pass.Discarded;
                if (!this.again) {
                    this.running = null;
                    return total;
                }
            }
        } catch (err: unknown) {
            this.running = null;
            LogError(`ReadingQueue: the drain stopped: ${errorText(err)}`);
            return total;
        }
    }

    private async drainPass(): Promise<DrainCounts> {
        const counts = zeroCounts();
        const switchedAt = await this.switchedAt();
        const found = await this.options.Data.FindCandidates(this.staleBefore(), this.options.Seams.OnlySubjectIDs ?? null, DrainCutoff(switchedAt, this.now()));
        for (const documentID of await this.drainable(found, switchedAt)) {
            await this.processCandidate(documentID, counts);
        }
        return counts;
    }

    private async processCandidate(documentID: string, counts: DrainCounts): Promise<void> {
        let claimed: ClaimOutcome;
        try {
            claimed = await this.claim(documentID);
        } catch (err: unknown) {
            LogError(`ReadingQueue: claiming document ${documentID} failed: ${errorText(err)}`);
            return;
        }
        if (claimed.Kind === 'GaveUp') {
            counts.Failed++;
            return;
        }
        if (claimed.Kind === 'Skipped') {
            return;
        }
        counts.Claimed++;
        const end = await this.readClaimed(claimed.Claim);
        if (end.Kind === 'Lost') {
            counts.Discarded++;
        } else if (end.Status === 'Failed') {
            counts.Failed++;
        } else {
            counts.Completed++;
        }
    }

    /** Reads a claimed document to its commit and runs the reading-committed hook; a throw records `Failed`. */
    private async readClaimed(claim: Claim): Promise<ReadEnd> {
        try {
            const outcome = await this.work(claim);
            const committed: CommitOutcome = outcome.Kind === 'Lost' ? { Kind: 'Discarded' } : await this.commit(claim, outcome);
            if (committed.Kind === 'Discarded') {
                return { Kind: 'Lost' };
            }
            await this.runCommittedHook(claim.Document.SubjectID);
            return { Kind: 'Committed', Status: committed.Status };
        } catch (err: unknown) {
            LogError(`ReadingQueue: reading document ${claim.Document.ID} failed: ${errorText(err)}`);
            await this.markFailed(claim);
            return { Kind: 'Committed', Status: 'Failed' };
        }
    }

    /** Runs the reading-committed hook; a failure is logged and the subject is kept for the next sweep. */
    private async runCommittedHook(subjectID: string): Promise<void> {
        try {
            await this.options.Committed(subjectID);
            this.hookPending.delete(subjectID.toLowerCase());
        } catch (err: unknown) {
            this.hookPending.set(subjectID.toLowerCase(), subjectID);
            LogError(`ReadingQueue: the reading-committed hook failed for subject ${subjectID}; the next sweep runs it again: ${errorText(err)}`);
        }
    }

    // ─── Claim ─────────────────────────────────────────────────────────────────

    private now(): Date {
        return this.options.Seams.Now?.() ?? new Date();
    }

    private staleBefore(): Date {
        return new Date(this.now().getTime() - this.options.Limits.StaleAfterMinutes * 60_000);
    }

    private retrySpacingMinutes(): number {
        return this.options.Seams.RetrySpacingMinutes ?? this.options.Limits.RetrySpacingMinutes;
    }

    /** The switch to the work queue (the seam's, else the marker's); null before the marker's migration. */
    /**
     * Of `found` (already limited to `DrainCutoff`), the IDs the drain-only sweep works: every document created
     * before the switch, and a later one only when no live message names it (its message ended with the reading
     * still owed, or a server still on the code before the switch created it with no message).
     */
    private async drainable(found: readonly DocumentCandidate[], switchedAt: Date | null): Promise<string[]> {
        const rows = found.map((c) => ({ ID: c.ID, WrittenAt: c.CreatedAt }));
        const later = PostSwitchIDs(rows, switchedAt);
        const live = later.length === 0 ? new Set<string>() : await this.options.Data.LiveMessages(later);
        return DrainSelection(rows, switchedAt, live).map((row) => row.ID);
    }

    private async switchedAt(): Promise<Date | null> {
        const seam = this.options.Seams.SwitchedAt;
        return seam != null ? seam() : this.options.Data.SwitchedAt();
    }

    /**
     * Under the document's lock: re-reads the row and, if it is still a candidate, takes it. A stale
     * `Running` row that has used every attempt is set to `Failed` in the same save instead.
     */
    private claim(documentID: string): Promise<ClaimOutcome> {
        return this.options.Data.UnderDocumentLock(documentID, async (scope): Promise<ClaimOutcome> => {
            const current = await scope.Read();
            if (current == null || !this.isCandidate(current)) {
                return { Kind: 'Skipped' };
            }
            if (current.ReadingStatus === 'Running' && current.ReadingAttempts >= this.options.Limits.MaxAttempts) {
                await scope.Save({ ReadingStatus: 'Failed', ReadingNote: READING_FAILED_FINAL_NOTE, ReadingClaimID: null, ReadingClaimedAt: null });
                return { Kind: 'GaveUp' };
            }
            return { Kind: 'Claimed', Claim: await this.take(scope, current) };
        });
    }

    /**
     * A delivery's claim, under the document's lock (see {@link Deliver}). A `Failed` document with attempts
     * left is claimable on a redelivery: it is the queue's retry of that reading.
     */
    private claimDelivered(documentID: string, delivery: ReadingDelivery): Promise<DeliveredClaim> {
        return this.options.Data.UnderDocumentLock(documentID, async (scope): Promise<DeliveredClaim> => {
            const current = await scope.Read();
            if (current == null) {
                return { Kind: 'NoOp', Reason: 'Missing' };
            }
            const max = this.options.Limits.MaxAttempts;
            if (current.ReadingStatus === 'Running') {
                const staleBefore = this.staleBefore();
                if (current.ReadingClaimedAt != null && current.ReadingClaimedAt.getTime() >= staleBefore.getTime()) {
                    return { Kind: 'Held', DelaySeconds: Math.max(1, Math.ceil((current.ReadingClaimedAt.getTime() - staleBefore.getTime()) / 1000)) };
                }
                if (current.ReadingAttempts >= max) {
                    await scope.Save({ ReadingStatus: 'Failed', ReadingNote: READING_FAILED_FINAL_NOTE, ReadingClaimID: null, ReadingClaimedAt: null });
                    return { Kind: 'GaveUp' };
                }
            } else if (!(current.ReadingStatus === 'Pending' || (current.ReadingStatus === 'Failed' && current.ReadingAttempts < max))) {
                // A `Failed` document with attempts left is waiting for its retry: any delivery is that retry.
                return { Kind: 'NoOp', Reason: 'Finished' };
            }
            return { Kind: 'Claimed', Claim: await this.take(scope, current) };
        });
    }

    /** Takes the claim on `current` under the document's lock. */
    private async take(scope: DocumentLockScope, current: ReadingDocument): Promise<Claim> {
        const claimID = this.options.NewClaimID();
        const claimedAt = this.now();
        const attempts = current.ReadingAttempts + 1;
        await scope.Save({ ReadingStatus: 'Running', ReadingNote: null, ReadingClaimID: claimID, ReadingClaimedAt: claimedAt, ReadingAttempts: attempts });
        const document: ReadingDocument = { ...current, ReadingStatus: 'Running', ReadingNote: null, ReadingClaimID: claimID, ReadingClaimedAt: claimedAt, ReadingAttempts: attempts };
        return { ClaimID: claimID, Document: document, Final: attempts >= this.options.Limits.MaxAttempts };
    }

    private isCandidate(document: ReadingDocument): boolean {
        if (document.ReadingStatus === 'Pending') {
            return true;
        }
        if (document.ReadingStatus !== 'Running') {
            return false;
        }
        return document.ReadingClaimedAt == null || document.ReadingClaimedAt.getTime() < this.staleBefore().getTime();
    }

    private ownsClaim(document: ReadingDocument | null, claim: Claim): document is ReadingDocument {
        return document != null && document.ReadingClaimID != null && UUIDsEqual(document.ReadingClaimID, claim.ClaimID);
    }

    /** Renews the claim between model calls; false when the claim is no longer this worker's. */
    private renew(claim: Claim): Promise<boolean> {
        return this.options.Data.UnderDocumentLock(claim.Document.ID, async (scope) => {
            const current = await scope.Read();
            if (!this.ownsClaim(current, claim)) {
                return false;
            }
            await scope.Save({ ReadingClaimedAt: this.now() });
            return true;
        });
    }

    /** Records a reading that threw as `Failed`, only while the claim is still this worker's. */
    private async markFailed(claim: Claim): Promise<void> {
        try {
            await this.options.Data.UnderDocumentLock(claim.Document.ID, async (scope) => {
                const current = await scope.Read();
                if (!this.ownsClaim(current, claim)) {
                    return;
                }
                await scope.Save({ ReadingStatus: 'Failed', ReadingNote: this.failedNote(claim), ReadingClaimID: null, ReadingClaimedAt: null });
            });
        } catch (err: unknown) {
            LogError(`ReadingQueue: recording the failure of document ${claim.Document.ID} failed: ${errorText(err)}`);
        }
    }

    /** The note of a `Failed` reading: it will be tried again, or (its last attempt) it will not. */
    private failedNote(claim: Claim): string {
        return claim.Final ? READING_FAILED_FINAL_NOTE : READING_FAILED_RETRY_NOTE;
    }

    // ─── Work (outside any transaction) ────────────────────────────────────────

    private async work(claim: Claim): Promise<WorkOutcome> {
        const document = claim.Document;
        let text: RecognizedTextChange | null = null;
        let readText = document.ExtractedText;
        let calls = 0;
        if (document.TextStatus === 'Awaiting Recognition') {
            const recognized = await this.recognize(document);
            calls++;
            if (recognized.Kind !== 'Recognized') {
                return this.recognitionOutcome(claim, recognized);
            }
            text = this.recognizedText(document, recognized);
            readText = recognized.Text;
        }
        if (readText == null) {
            return { Kind: 'Recognition', Text: null, Status: 'Not Applicable', Note: null };
        }
        const readings: StandardReading[] = [];
        for (const standard of await this.options.Data.StandardsToRead(document)) {
            if (calls > 0 && !(await this.renew(claim))) {
                return { Kind: 'Lost' };
            }
            calls++;
            readings.push(await this.read(document, readText, standard));
        }
        return { Kind: 'Read', Text: text, ReadText: readText, Readings: readings };
    }

    private async recognize(document: ReadingDocument): Promise<RecognitionResult> {
        const bytes = await this.options.Bytes(document.FileID);
        return this.options.Recognizer().Recognize({ Bytes: bytes, ContentType: document.ContentType, FileName: document.FileName }, this.options.ContextUser());
    }

    private recognitionOutcome(claim: Claim, result: Exclude<RecognitionResult, { Kind: 'Recognized' }>): WorkOutcome {
        const document = claim.Document;
        if (result.Kind === 'CouldNotRun') {
            return { Kind: 'Recognition', Text: null, Status: 'Could Not Run', Note: result.Reason };
        }
        if (result.Kind === 'Failed') {
            // A failure a retry can cure: the text stays `Awaiting Recognition` and the queue delivers it again.
            return { Kind: 'Recognition', Text: null, Status: 'Failed', Note: this.failedNote(claim) };
        }
        const text: RecognizedTextChange = { ExtractedText: null, TextStatus: 'No Text Found', TextNote: NO_TEXT_FOUND_NOTE, PageCount: document.PageCount };
        return { Kind: 'Recognition', Text: text, Status: 'Not Applicable', Note: null };
    }

    private recognizedText(document: ReadingDocument, result: Extract<RecognitionResult, { Kind: 'Recognized' }>): RecognizedTextChange {
        return {
            ExtractedText: result.Text,
            TextStatus: 'Recognized',
            TextNote: result.Truncated ? RECOGNIZED_TEXT_NOTE + RECOGNIZED_TRUNCATED_NOTE : RECOGNIZED_TEXT_NOTE,
            PageCount: result.PageCount ?? document.PageCount,
        };
    }

    private async read(document: ReadingDocument, text: string, standard: StandardToRead): Promise<StandardReading> {
        const result = await this.options.Reader().Read(
            { Document: { ID: document.ID, FileName: document.FileName, Text: text }, Standard: standard.Standard },
            this.options.ContextUser(),
        );
        return { ApplicationID: standard.ApplicationID, StandardID: standard.Standard.ID, Result: result };
    }

    // ─── Commit ────────────────────────────────────────────────────────────────

    /**
     * One short transaction (subject lock, then document lock): discards everything when the claim is
     * no longer this worker's; otherwise writes the scan's text (once), supersedes and inserts the
     * extractions of applications still in Draft, and sets the final state.
     */
    private async commit(claim: Claim, outcome: Exclude<WorkOutcome, { Kind: 'Lost' }>): Promise<CommitOutcome> {
        const document = claim.Document;
        await this.options.Seams.BeforeCommit?.(document.ID);
        return this.options.Data.Commit(document.SubjectID, document.ID, async (scope): Promise<CommitOutcome> => {
            const current = await scope.ReadDocument();
            if (!this.ownsClaim(current, claim)) {
                return { Kind: 'Discarded' };
            }
            const plan = outcome.Kind === 'Read' ? await this.planReadings(scope, claim, outcome) : this.planRecognition(outcome);
            await this.writePlan(scope, current, outcome.Text, plan);
            return { Kind: 'Committed', Status: plan.Status };
        });
    }

    private planRecognition(outcome: Extract<WorkOutcome, { Kind: 'Recognition' }>): CommitPlan {
        return { Status: outcome.Status, Note: outcome.Note, SupersedeStandardIDs: [], Inserts: [] };
    }

    /**
     * Decides the writes from the readings of applications that are still `Draft`, re-read inside the
     * locks. Every answered standard (Found or NothingFound) is superseded and its extraction written.
     * A standard that did not answer keeps its current extraction. The document is `Could Not Run` only
     * when every read returned `CouldNotRun`; any other unanswered read makes it `Failed`, so it is read
     * again on the queue's next delivery (re-reading every standard: an answered one is superseded again, so each standard
     * keeps exactly one current extraction).
     */
    private async planReadings(scope: ReadingCommitScope, claim: Claim, outcome: Extract<WorkOutcome, { Kind: 'Read' }>): Promise<CommitPlan> {
        const applicationIDs = [...new Set(outcome.Readings.map((r) => r.ApplicationID.toLowerCase()))];
        const statuses = applicationIDs.length > 0 ? await scope.ApplicationStatuses(applicationIDs) : new Map<string, ApplicationStatus>();
        const kept = outcome.Readings.filter((r) => statuses.get(r.ApplicationID.toLowerCase()) === 'Draft');
        const plan: CommitPlan = { Status: 'Complete', Note: null, SupersedeStandardIDs: [], Inserts: [] };
        let discarded = 0;
        let couldNotRun: string | null = null;
        let unanswered = 0;
        for (const reading of kept) {
            const result = reading.Result;
            if (result.Kind === 'CouldNotRun' || result.Kind === 'Failed') {
                unanswered++;
                if (result.Kind === 'CouldNotRun') couldNotRun = couldNotRun ?? result.Reason;
                continue;
            }
            plan.SupersedeStandardIDs.push(reading.StandardID);
            if (result.Kind === 'Found') {
                const row = this.locatedExtraction(outcome.ReadText, reading.StandardID, result);
                if (row == null) discarded++;
                else plan.Inserts.push(row);
            }
        }
        if (couldNotRun != null && kept.every((r) => r.Result.Kind === 'CouldNotRun')) {
            plan.Status = 'Could Not Run';
            plan.Note = couldNotRun;
        } else if (unanswered > 0) {
            plan.Status = 'Failed';
            plan.Note = this.failedNote(claim);
        } else {
            plan.Status = 'Complete';
            plan.Note = CompleteReadingNote(plan.Inserts.length, kept.length, discarded);
        }
        return plan;
    }

    /** The extraction for a `Found` answer whose excerpt is verbatim in the text, or null (BR-15). */
    private locatedExtraction(text: string, standardID: string, result: Extract<ReadingResult, { Kind: 'Found' }>): NewExtraction | null {
        const span = ExcerptLocator.Locate(text, result.Excerpt);
        if ('Reason' in span) {
            return null;
        }
        return {
            EvidenceDocumentID: '',
            StandardID: standardID,
            Value: result.Value.trim().length > 0 ? result.Value : text.slice(span.Start, span.End),
            Excerpt: text.slice(span.Start, span.End),
            StartOffset: span.Start,
            EndOffset: span.End,
            PageReference: result.PageReference,
            HeadingPath: result.HeadingPath,
            Confidence: Math.min(1, Math.max(0, result.Confidence)),
            Reasoning: result.Reasoning.trim().length > 0 ? result.Reasoning : null,
            AIPromptRunID: result.PromptRunID,
        };
    }

    private async writePlan(scope: ReadingCommitScope, current: ReadingDocument, text: RecognizedTextChange | null, plan: CommitPlan): Promise<void> {
        const textToWrite = text != null && current.TextStatus === 'Awaiting Recognition' ? text : {};
        await scope.SaveDocument({ ...textToWrite, ReadingStatus: plan.Status, ReadingNote: plan.Note, ReadingClaimID: null, ReadingClaimedAt: null });
        if (plan.SupersedeStandardIDs.length > 0) {
            const documents = current.SupersedesDocumentID != null ? [current.ID, current.SupersedesDocumentID] : [current.ID];
            await scope.SupersedeExtractions(documents, plan.SupersedeStandardIDs);
        }
        for (const row of plan.Inserts) {
            await scope.InsertExtraction({ ...row, EvidenceDocumentID: current.ID });
        }
    }

    // ─── Sweep ─────────────────────────────────────────────────────────────────

    private async sweepSteps(atBoot: boolean): Promise<void> {
        const contributed = this.options.SweepSteps();
        for (const step of contributed.filter((s) => s.Phase === 'BeforeQueue')) {
            await this.step(step.Name, step.Run, atBoot);
        }
        await this.step('requeue', () => this.requeue(atBoot));
        await this.step('orphan removal', async () => {
            await this.options.RemoveOrphans();
        });
        await this.step('drain', async () => {
            await this.DrainOnce();
        });
        await this.step('prefill recovery', () => this.recoverCommittedHooks(atBoot));
        for (const step of contributed.filter((s) => s.Phase === 'AfterQueue')) {
            await this.step(step.Name, step.Run, atBoot);
        }
    }

    private async step(name: string, run: (atBoot: boolean) => Promise<void>, atBoot = false): Promise<void> {
        try {
            await run(atBoot);
        } catch (err: unknown) {
            LogError(`ReadingQueue: the sweep step "${name}" failed: ${errorText(err)}`);
        }
    }

    /**
     * Runs the reading-committed hook again for every subject whose hook threw and, at boot, for every
     * subject with a Draft application and a reading finished within `PrefillLookBackMinutes` (a crash
     * between a commit and its hook leaves no in-memory record). The prefill runner writes nothing for
     * a row that is already up to date, so running it again is harmless.
     */
    private async recoverCommittedHooks(atBoot: boolean): Promise<void> {
        if (atBoot) {
            const since = new Date(this.now().getTime() - this.options.Limits.PrefillLookBackMinutes * 60_000);
            for (const subjectID of await this.options.Data.FindRecentlyReadSubjects(since, this.options.Seams.OnlySubjectIDs ?? null)) {
                this.hookPending.set(subjectID.toLowerCase(), subjectID);
            }
        }
        for (const subjectID of [...this.hookPending.values()]) {
            await this.runCommittedHook(subjectID);
        }
    }

    /**
     * Drain-only: documents created before the switch marker, and later ones only past the safety net's grace
     * with no live message (`drainable`; the queue retries the others itself).
     * Sets back to `Pending` each `Failed` document with attempts left whose retry wait has passed
     * (`ReadingLimits.RetrySpacingMinutes`). At boot only, it also resets, with attempts back to zero,
     * each `Could Not Run` document (a model may have been configured since) and each `Failed` document
     * that had used its last attempt (the outage that failed it may be over): a restart is the one
     * automatic second chance those get. Each is an entity save under the document's lock after a re-read.
     */
    private async requeue(atBoot: boolean): Promise<void> {
        const limits = this.options.Limits;
        const switchedAt = await this.switchedAt();
        const found = await this.options.Data.FindRequeueable(
            { MaxAttempts: limits.MaxAttempts, AtBoot: atBoot, Now: this.now(), RetrySpacingMinutes: this.retrySpacingMinutes(), CreatedBefore: DrainCutoff(switchedAt, this.now()) },
            this.options.Seams.OnlySubjectIDs ?? null,
        );
        for (const documentID of await this.drainable(found, switchedAt)) {
            await this.options.Data.UnderDocumentLock(documentID, async (scope) => {
                const current = await scope.Read();
                if (current?.ReadingStatus === 'Failed' && current.ReadingAttempts < limits.MaxAttempts) {
                    await scope.Save({ ReadingStatus: 'Pending', ReadingNote: null });
                } else if (atBoot && (current?.ReadingStatus === 'Could Not Run' || current?.ReadingStatus === 'Failed')) {
                    await scope.Save({ ReadingStatus: 'Pending', ReadingNote: null, ReadingAttempts: 0 });
                }
            });
        }
    }
}
