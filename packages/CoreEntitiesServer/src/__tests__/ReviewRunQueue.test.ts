import { beforeEach, describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import {
    RUN_APPLICATION_NOT_IN_REVIEW_NOTE,
    RUN_FAILED_FINAL_NOTE,
    RUN_FAILED_RETRY_NOTE,
    RefusedFindingsNote,
    STANDARDS_REVIEWER_AGENT,
    StandardsCapNote,
    type ApplicationStatus,
    type EvaluationMode,
} from '@mj-biz-apps/credentialing-core';
import type { ContextPacket } from '../review/ContextPacket.js';
import { ObservationWriter, type AgentRowDraft, type SupersedeCandidate } from '../review/ObservationWriter.js';
import {
    ReviewRunPlanning,
    type NewReviewRun,
    type ReviewRunData,
    type ReviewRunPatch,
    type ReviewRunRecord,
    type ReviewRunStandardOutcome,
    type RunApplicationState,
    type RunCandidate,
    type RunCheckpoint,
    type RunLockScope,
    type RunNotificationKind,
    type RunRequeueQuery,
    type DrainCandidate,
    type RunStandard,
} from '../review/ReviewRunData.js';
import { ReviewRunWorker, type ReviewRunQueueSeams, type RunDeliveryResult } from '../review/ReviewRunWorker.js';
import type { ConversationReplier, ReplyAnswer, ReplyPacket, ReviewerAnswer, StandardsReviewer, SummaryAnswer } from '../services/CredentialingServices.js';
import { UUIDsEqual } from '@memberjunction/global';

const APP = 'A0000000-0000-4000-8000-0000000000A1';
const SUBJECT = '50000000-0000-4000-8000-000000000001';
const SECTION_ONE = '5E000000-0000-4000-8000-000000000001';
const SECTION_TWO = '5E000000-0000-4000-8000-000000000002';
const DOC = 'D0000000-0000-4000-8000-000000000001';
const TEXT = 'The board approved the written governance policy on 3 March.\nComplaints are logged the same day.';
const QUOTE = 'The board approved the written governance policy on 3 March.';
const BASE = new Date('2026-11-18T12:00:00Z');

function standardID(n: number): string {
    return `51000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** A promise and the function that settles it. */
function gate(): { Promise: Promise<void>; Open: () => void } {
    let open!: () => void;
    const promise = new Promise<void>((resolve) => (open = resolve));
    return { Promise: promise, Open: open };
}

/** A mutex per key, so in-memory locks exclude each other as the database's application locks do. */
class Locks {
    private readonly tails = new Map<string, Promise<void>>();

    public async Run<T>(key: string, work: () => Promise<T>): Promise<T> {
        const previous = this.tails.get(key) ?? Promise.resolve();
        let release!: () => void;
        const mine = new Promise<void>((resolve) => (release = resolve));
        this.tails.set(key, previous.then(() => mine));
        await previous;
        try {
            return await work();
        } finally {
            release();
        }
    }
}

interface StoredRow extends AgentRowDraft {
    ID: string;
    ApplicationID: string;
    ReviewRunID: string;
    EvaluationRunID: string | null;
    IsSuperseded: boolean;
}

/** One message on the fake work queue: the run it names and the delivery attempt it is on. */
interface QueuedMessage {
    Candidate: RunCandidate;
    Attempt: number;
    Via: 'Insert' | 'Wake';
}

/** The queue's data in memory: runs, checkpoints, rows, one application, and the messages its transactions published. */
class MemoryData implements ReviewRunData {
    /** The switch to the work queue: runs created before it are the drain-only sweep's. Default: before every run. */
    public Switched: Date | null = new Date(BASE.getTime() - 60_000);
    /** Every message published, in order (the fake queue takes from {@link Queue}). */
    public readonly Published: QueuedMessage[] = [];
    public readonly Queue: QueuedMessage[] = [];
    public readonly Runs: ReviewRunRecord[] = [];
    public readonly Checkpoints_: Array<RunCheckpoint & { RunID: string }> = [];
    public readonly Rows: StoredRow[] = [];
    public readonly Notifications: Array<{ RunID: string; Kind: RunNotificationKind; Note: string | null }> = [];
    public Application: RunApplicationState = { ID: APP, SubjectID: SUBJECT, Status: 'In Review', IsHistorical: false };
    public StandardList: Array<RunStandard & { SectionID: string; ResponseType: 'Evidence' | 'Narrative' }> = [];
    public Updated = new Map<string, Date>();
    public readonly Replies: Array<{ RunID: string; Text: string; PromptRunID: string | null }> = [];
    public ReplyPacket: ReplyPacket | null = {
        Lane: 'With Applicant',
        Program: { Name: 'P', OrganizationName: 'O', SubjectNoun: 'practice', ProgramType: 'Recognition' },
        Standard: null,
        Answer: null,
        Messages: [],
        Question: 'Q?',
    };
    private readonly locks = new Locks();
    private next = 1;

    public constructor(private readonly clock: () => Date) {}

    public async FindCandidates(staleBefore: Date, applicationIDs: readonly string[] | null, createdBefore: Date | null): Promise<DrainCandidate[]> {
        return this.Runs.filter(
            (r) =>
                (applicationIDs == null || applicationIDs.includes(r.ApplicationID)) &&
                (createdBefore == null || r.CreatedAt < createdBefore) &&
                (r.Status === 'Pending' || (r.Status === 'Running' && (r.ClaimedAt == null || r.ClaimedAt < staleBefore))),
        ).map((r) => ({ ID: r.ID, ApplicationID: r.ApplicationID, CreatedAt: r.CreatedAt }));
    }

    /** Lower-cased run IDs a live message still names (default: every message on the fake queue). */
    public LiveOverride: Set<string> | null = null;

    public async LiveMessages(runIDs: readonly string[]): Promise<Set<string>> {
        const live = this.LiveOverride ?? new Set(this.Queue.map((m) => m.Candidate.ID.toLowerCase()));
        return new Set(runIDs.map((id) => id.toLowerCase()).filter((id) => live.has(id)));
    }

    public async SwitchedAt(): Promise<Date | null> {
        return this.Switched;
    }

    public async FindRequeueable(query: RunRequeueQuery): Promise<DrainCandidate[]> {
        return this.Runs.filter((r) => {
            if (r.FinishedAt != null) return false;
            if (query.CreatedBefore != null && r.CreatedAt >= query.CreatedBefore) return false;
            if (query.AtBoot) return r.Status === 'Failed' || r.Status === 'Could Not Run';
            const updated = this.Updated.get(r.ID) ?? BASE;
            return r.Status === 'Failed' && r.Attempts < query.MaxAttempts && updated.getTime() + r.Attempts * query.RetrySpacingMinutes * 60_000 <= query.Now.getTime();
        }).map((r) => ({ ID: r.ID, ApplicationID: r.ApplicationID, CreatedAt: r.CreatedAt }));
    }

    public UnderApplicationLock<T>(applicationID: string, work: (scope: RunLockScope) => Promise<T>): Promise<T> {
        return this.locks.Run(applicationID, () => work(this.scope()));
    }

    public async ReadRun(runID: string): Promise<ReviewRunRecord | null> {
        const run = this.Runs.find((r) => UUIDsEqual(r.ID, runID));
        return run == null ? null : { ...run };
    }

    public async Standards(run: ReviewRunRecord): Promise<RunStandard[]> {
        return this.StandardList.filter((s) => run.SectionID == null || s.SectionID === run.SectionID).map((s) => ({ StandardID: s.StandardID, Code: s.Code, Mode: s.Mode, IsInterpretive: s.IsInterpretive ?? false }));
    }

    public async Checkpoints(runID: string): Promise<RunCheckpoint[]> {
        return this.Checkpoints_.filter((c) => UUIDsEqual(c.RunID, runID)).map((c) => ({ StandardID: c.StandardID, Outcome: c.Outcome }));
    }

    public async BuildPacket(_applicationID: string, id: string): Promise<ContextPacket> {
        const standard = this.StandardList.find((s) => UUIDsEqual(s.StandardID, id))!;
        return {
            Application: { SubmittedOn: '2026-11-18' },
            Program: { Name: 'P', OrganizationName: 'O', SubjectNoun: 'practice', ProgramType: 'Recognition' },
            Standard: { Code: standard.Code, Statement: 'S', Guidance: null, EvidenceHint: null, ResponseType: standard.ResponseType },
            Response: { Text: 'A', SelfAssessment: 'Met', SourceLabel: null, IsCarriedForward: false },
            Citations: [],
            Passages: [{ DocumentID: DOC, DocumentName: 'policy.pdf', Text: TEXT }],
            UnreadableDocuments: [],
            OpenDiscrepancies: [],
            Comparables: [],
        };
    }

    public async Findings(runID: string): Promise<string[]> {
        return this.Rows.filter((r) => UUIDsEqual(r.ReviewRunID, runID) && !r.IsSuperseded).map((r) => r.Body);
    }

    public async Program(): Promise<ContextPacket['Program']> {
        return { Name: 'P', OrganizationName: 'O', SubjectNoun: 'practice', ProgramType: 'Recognition' };
    }

    public async BuildReplyPacket(): Promise<ReplyPacket | null> {
        return this.ReplyPacket;
    }

    public async EvaluateVerify() {
        return {
            Reviewable: true,
            Compared: 0,
            Discrepancies: 0,
            CouldNotJudge: 0,
            Note: null,
            FailureKind: null,
            FailureReason: null,
            Updates: [],
        };
    }

    public Run(id: string): ReviewRunRecord {
        return this.Runs.find((r) => UUIDsEqual(r.ID, id))!;
    }

    public Current(standard: string): StoredRow[] {
        return this.Rows.filter((r) => UUIDsEqual(r.StandardID, standard) && !r.IsSuperseded);
    }

    private scope(): RunLockScope {
        return {
            Application: async () => ({ ...this.Application }),
            Runs: async () => this.Runs.map((r) => ({ ...r })),
            SaveRun: async (runID: string, patch: ReviewRunPatch) => {
                Object.assign(this.Run(runID), patch);
                this.Updated.set(runID, this.clock());
            },
            InsertRun: async (run: NewReviewRun) => {
                const id = `R${this.next++}`;
                this.Runs.push({
                    ...run,
                    ID: id,
                    SubjectID: SUBJECT,
                    Status: 'Pending',
                    ClaimID: null,
                    ClaimedAt: null,
                    Attempts: 0,
                    StandardsRead: 0,
                    RowsWritten: 0,
                    RowsRefused: 0,
                    Note: null,
                    Summary: null,
                    StartedAt: null,
                    FinishedAt: null,
                    CreatedAt: this.clock(),
                });
                this.publish({ ID: id, ApplicationID: run.ApplicationID }, 'Insert');
                return id;
            },
            Wake: async (runs) => {
                for (const run of runs) this.publish({ ID: run.ID, ApplicationID: run.ApplicationID }, 'Wake');
            },
            WriteStandard: async (run, standard, answer) => this.write(run, standard, answer),
            InsertCheckpoint: async (run, id: string, outcome: ReviewRunStandardOutcome) => {
                if (this.Checkpoints_.some((c) => UUIDsEqual(c.RunID, run.ID) && UUIDsEqual(c.StandardID, id))) throw new Error('UNIQUE (ReviewRunID, StandardID) violated');
                this.Checkpoints_.push({ RunID: run.ID, StandardID: id, Outcome: outcome });
            },
            Checkpoints: (runID) => this.Checkpoints(runID),
            CountRows: async (runID) => this.Rows.filter((r) => UUIDsEqual(r.ReviewRunID, runID)).length,
            Notify: async (run, kind, note) => {
                this.Notifications.push({ RunID: run.ID, Kind: kind, Note: note });
            },
            WriteReply: async (run, text, promptRunID) => {
                this.Replies.push({ RunID: run.ID, Text: text, PromptRunID: promptRunID });
                return true;
            },
        };
    }

    private publish(candidate: RunCandidate, via: QueuedMessage['Via']): void {
        const message: QueuedMessage = { Candidate: candidate, Attempt: 1, Via: via };
        this.Published.push(message);
        this.Queue.push({ ...message });
    }

    private write(run: ReviewRunRecord, standard: RunStandard, answer: ReviewerAnswer): { Written: number; Refused: number } {
        if (answer.Kind !== 'Verdict') return { Written: 0, Refused: 0 };
        const spec = this.StandardList.find((s) => UUIDsEqual(s.StandardID, standard.StandardID))!;
        const plan = ObservationWriter.Plan({ StandardID: standard.StandardID, Answer: answer, Mode: standard.Mode, ResponseType: spec.ResponseType, Documents: [{ ID: DOC, Text: TEXT }] });
        if (plan.Refused > 0) return { Written: 0, Refused: plan.Refused };
        const candidates: SupersedeCandidate[] = this.Rows.map((r) => ({
            ID: r.ID,
            ApplicationID: r.ApplicationID,
            StandardID: r.StandardID,
            AuthorType: 'Agent',
            AgentName: r.AgentName,
            EvaluationRunID: r.EvaluationRunID,
            IsSuperseded: r.IsSuperseded,
            ParentObservationID: null,
            IsImported: false,
        }));
        for (const id of ObservationWriter.ToSupersede(candidates, run, standard.StandardID)) {
            this.Rows.find((r) => UUIDsEqual(r.ID, id))!.IsSuperseded = true;
        }
        for (const row of plan.Rows) {
            this.Rows.push({ ...row, ID: `O${this.next++}`, ApplicationID: run.ApplicationID, ReviewRunID: run.ID, EvaluationRunID: run.EvaluationRunID, IsSuperseded: false });
        }
        return { Written: plan.Rows.length, Refused: 0 };
    }
}

/** A reviewer whose answers are keyed by standard code; counts its calls. */
class FixtureReviewer implements StandardsReviewer {
    public Calls: string[] = [];
    public Answers = new Map<string, ReviewerAnswer>();

    public async Review(packet: ContextPacket): Promise<ReviewerAnswer> {
        this.Calls.push(packet.Standard.Code);
        return (
            this.Answers.get(packet.Standard.Code) ?? {
                Kind: 'Verdict',
                Verdict: 'Deficient',
                Body: `Finding on ${packet.Standard.Code}.`,
                Reasoning: 'Fixture.',
                Confidence: 0.8,
                BoardAction: false,
                Excerpt: null,
                DocumentID: null,
                PromptRunID: null,
            }
        );
    }

    public SummarizeCalls = 0;

    public async Summarize(findings: readonly string[]): Promise<SummaryAnswer> {
        this.SummarizeCalls++;
        return { Kind: 'Summary', Text: `${findings.length} findings.`, PromptRunID: null };
    }
}

/** An assistant that echoes the question; `Next` overrides one answer. */
class FixtureReplier implements ConversationReplier {
    public Packets: ReplyPacket[] = [];
    public Next: ReplyAnswer | null = null;

    public async Reply(packet: ReplyPacket): Promise<ReplyAnswer> {
        this.Packets.push(packet);
        return this.Next ?? { Kind: 'Reply', Text: `Echo: ${packet.Question}`, PromptRunID: 'P1' };
    }
}

/** What the fake queue did with one delivery. */
interface Delivered {
    RunID: string;
    Attempt: number;
    Result: RunDeliveryResult;
}

/** The subscription's `MaxAttempts` (`ReviewRunQueue.MaxAttempts`). */
const QUEUE_MAX_ATTEMPTS = 3;

interface Harness {
    Data: MemoryData;
    Reviewer: FixtureReviewer;
    Replier: FixtureReplier;
    Clock: { Now: Date };
    Worker: (seams?: ReviewRunQueueSeams, now?: () => Date) => ReviewRunWorker;
    /**
     * The work queue, one delivery at a time in publish order (an `Exclusive` partition of one application): a
     * `Retry` is delivered again with the next attempt (its delay is recorded, not waited); a `Retry` on the last
     * attempt is dead-lettered. Returns every delivery.
     */
    Deliver: (worker: ReviewRunWorker) => Promise<Delivered[]>;
    DeadLettered: Delivered[];
}

function harness(standards: Array<{ Code: string; Mode?: EvaluationMode; Section?: string; ResponseType?: 'Evidence' | 'Narrative'; IsInterpretive?: boolean }>): Harness {
    const clock = { Now: new Date(BASE) };
    const data = new MemoryData(() => clock.Now);
    data.StandardList = standards.map((s, i) => ({
        StandardID: standardID(i + 1),
        Code: s.Code,
        Mode: s.Mode ?? 'AI Assisted',
        SectionID: s.Section ?? SECTION_ONE,
        ResponseType: s.ResponseType ?? 'Narrative',
        IsInterpretive: s.IsInterpretive ?? false,
    }));
    const reviewer = new FixtureReviewer();
    const replier = new FixtureReplier();
    let claims = 0;
    const deadLettered: Delivered[] = [];
    return {
        DeadLettered: deadLettered,
        Deliver: async (worker) => {
            const delivered: Delivered[] = [];
            for (let guard = 0; guard < 200 && data.Queue.length > 0; guard++) {
                const message = data.Queue.shift()!;
                const result = await worker.Deliver(message.Candidate, { Attempt: message.Attempt, MaxAttempts: QUEUE_MAX_ATTEMPTS });
                const record = { RunID: message.Candidate.ID, Attempt: message.Attempt, Result: result };
                delivered.push(record);
                if (result.Kind === 'Retry') {
                    if (message.Attempt >= QUEUE_MAX_ATTEMPTS) deadLettered.push(record);
                    else data.Queue.push({ ...message, Attempt: message.Attempt + 1 });
                }
            }
            return delivered;
        },
        Data: data,
        Reviewer: reviewer,
        Replier: replier,
        Clock: clock,
        Worker: (seams = {}, now) =>
            new ReviewRunWorker({
                Data: data,
                Reviewer: () => reviewer,
                Replier: () => replier,
                ContextUser: () => new UserInfo(undefined, { ID: 'U1', Name: 'system' }),
                NewClaimID: () => `C${++claims}`,
                Seams: { Now: now ?? (() => clock.Now), RetrySpacingMinutes: 0, ...seams },
                Limits: { StaleAfterMinutes: 30, MaxAttempts: 3, MaxStandardsPerRun: 200, RetrySpacingMinutes: 10 },
            }),
    };
}

describe('ReviewRunPlanning', () => {
    it('admits Review, Verify, Reply and Replay', () => {
        expect(ReviewRunPlanning.IsRunnableKind('Review')).toBe(true);
        expect(ReviewRunPlanning.IsRunnableKind('Verify')).toBe(true);
        expect(ReviewRunPlanning.IsRunnableKind('Reply')).toBe(true);
        expect(ReviewRunPlanning.IsRunnableKind('Replay')).toBe(true);
    });

    it('a Replay run writes only on a historical application inside an evaluation, and no other kind writes on a historical one', () => {
        const historical = { ID: APP, SubjectID: SUBJECT, Status: 'Decided' as const, IsHistorical: true };
        const live = { ...historical, Status: 'In Review' as const, IsHistorical: false };
        expect(ReviewRunPlanning.IsReviewable(historical, 'E1', 'Replay')).toBe(true);
        expect(ReviewRunPlanning.IsReviewable(historical, null, 'Replay')).toBe(false);
        expect(ReviewRunPlanning.IsReviewable(live, 'E1', 'Replay')).toBe(false);
        expect(ReviewRunPlanning.IsReviewable(historical, 'E1', 'Review')).toBe(false);
        expect(ReviewRunPlanning.IsReviewable(historical, 'E1', 'Verify')).toBe(false);
    });

    it('a Reply never waits behind a review and no review waits for a Reply', () => {
        const run = (id: string, kind: ReviewRunRecord['Kind'], status: ReviewRunRecord['Status']): ReviewRunRecord => ({
            ID: id, ApplicationID: APP, SubjectID: SUBJECT, Kind: kind, SectionID: null, TriggerObservationID: null, TriggerMessageID: kind === 'Reply' ? 'M1' : null,
            IsSubmissionRun: false, EvaluationRunID: null, RequestedByUserID: null, Status: status, ClaimID: status === 'Running' ? 'C' : null,
            ClaimedAt: status === 'Running' ? BASE : null, Attempts: 0, StandardsRead: 0, RowsWritten: 0, RowsRefused: 0, Note: null, Summary: null,
            StartedAt: null, FinishedAt: null, CreatedAt: BASE,
        });
        const staleBefore = new Date(BASE.getTime() - 60_000);
        const reply = run('R1', 'Reply', 'Pending');
        const review = run('R2', 'Review', 'Running');
        expect(ReviewRunPlanning.IsClaimable(reply, [reply, review], staleBefore)).toBe(true);
        const pendingReview = run('R3', 'Review', 'Pending');
        const runningReply = run('R4', 'Reply', 'Running');
        expect(ReviewRunPlanning.IsClaimable(pendingReview, [pendingReview, runningReply], staleBefore)).toBe(true);
    });

    it('a Reply is enqueued for every trigger, never folded into a waiting run', () => {
        const first = ReviewRunPlanning.DecideEnqueue([], { ApplicationID: APP, Kind: 'Reply', TriggerMessageID: 'M1' });
        expect(first).toMatchObject({ Kind: 'Insert', Run: { TriggerMessageID: 'M1' } });
    });

    it('a Reply runs on a closed application but never on a historical one', () => {
        const app = { ID: APP, SubjectID: SUBJECT, Status: 'Closed' as const, IsHistorical: false };
        expect(ReviewRunPlanning.IsReviewable(app, null, 'Reply')).toBe(true);
        expect(ReviewRunPlanning.IsReviewable(app, null, 'Review')).toBe(false);
        expect(ReviewRunPlanning.IsReviewable({ ...app, IsHistorical: true }, 'E1', 'Reply')).toBe(false);
    });

    it('holds a Review run until the application has no Pending or Running Verify run', () => {
        const baseRun = (id: string, kind: 'Verify' | 'Review', status: ReviewRunRecord['Status']): ReviewRunRecord => ({
            ID: id,
            ApplicationID: APP,
            SubjectID: SUBJECT,
            Kind: kind,
            SectionID: null,
            TriggerObservationID: null,
            TriggerMessageID: null,
            IsSubmissionRun: true,
            EvaluationRunID: null,
            RequestedByUserID: null,
            Status: status,
            ClaimID: status === 'Running' ? 'C1' : null,
            ClaimedAt: status === 'Running' ? BASE : null,
            Attempts: status === 'Pending' ? 0 : 1,
            StandardsRead: 0,
            RowsWritten: 0,
            RowsRefused: 0,
            Note: null,
            Summary: null,
            StartedAt: null,
            FinishedAt: null,
            CreatedAt: BASE,
        });
        const review = baseRun('R1', 'Review', 'Pending');
        expect(ReviewRunPlanning.IsClaimable(review, [baseRun('V1', 'Verify', 'Pending'), review], BASE)).toBe(false);
        expect(ReviewRunPlanning.IsClaimable(review, [baseRun('V1', 'Verify', 'Running'), review], BASE)).toBe(false);
        expect(ReviewRunPlanning.IsClaimable(review, [baseRun('V1', 'Verify', 'Complete'), review], BASE)).toBe(true);
        expect(ReviewRunPlanning.IsClaimable(review, [baseRun('V1', 'Verify', 'Could Not Run'), review], BASE)).toBe(true);
        expect(ReviewRunPlanning.IsClaimable(review, [baseRun('V1', 'Verify', 'Failed'), review], BASE)).toBe(true);
    });

    it('writes nothing on a Draft, Withdrawn, Closed or historical application outside an evaluation', () => {
        const app = (status: ApplicationStatus, historical = false): RunApplicationState => ({ ID: APP, SubjectID: SUBJECT, Status: status, IsHistorical: historical });
        for (const status of ['Draft', 'Withdrawn', 'Closed'] as ApplicationStatus[]) {
            expect(ReviewRunPlanning.IsReviewable(app(status), null)).toBe(false);
        }
        expect(ReviewRunPlanning.IsReviewable(app('In Review'), null)).toBe(true);
        expect(ReviewRunPlanning.IsReviewable(app('Closed', true), null)).toBe(false);
        expect(ReviewRunPlanning.IsReviewable(app('Closed', true), 'E1')).toBe(false);
        expect(ReviewRunPlanning.IsReviewable(app('Closed', true), 'E1', 'Replay')).toBe(true);
    });
});

function done(status: 'Complete' | 'Failed' | 'Could Not Run'): RunDeliveryResult {
    return { Kind: 'Done', Status: status };
}

describe('ReviewRunWorker on the work queue', () => {
    let h: Harness;

    beforeEach(() => {
        h = harness([{ Code: '1.1' }, { Code: '1.2' }, { Code: '2.1', Section: SECTION_TWO }]);
    });

    it('an inserted run publishes one message naming the run and its application; a run already waiting publishes none', async () => {
        const worker = h.Worker();
        const first = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const again = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        expect(again).toEqual({ ReviewRunID: first.ReviewRunID, AlreadyQueued: true });
        expect(h.Data.Published).toEqual([{ Candidate: { ID: first.ReviewRunID, ApplicationID: APP }, Attempt: 1, Via: 'Insert' }]);
    });

    it('runs Verify before Review even when Review\'s message comes first: Review waits, and the Verify run wakes it when it ends', async () => {
        const worker = h.Worker();
        const verify = await worker.Enqueue({ ApplicationID: APP, Kind: 'Verify', IsSubmissionRun: true });
        const review = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', IsSubmissionRun: true });
        h.Data.Queue.reverse();
        const delivered = await h.Deliver(worker);
        expect(delivered.map((d) => [d.RunID, d.Result])).toEqual([
            [review.ReviewRunID, { Kind: 'NoOp', Reason: 'Waiting' }],
            [verify.ReviewRunID, done('Complete')],
            [review.ReviewRunID, done('Complete')],
        ]);
        expect(h.Data.Published.at(-1)).toMatchObject({ Candidate: { ID: review.ReviewRunID }, Via: 'Wake' });
        expect(h.Data.Run(review.ReviewRunID).StartedAt!.getTime()).toBeGreaterThanOrEqual(h.Data.Run(verify.ReviewRunID).FinishedAt!.getTime());
    });

    it('enqueues once per scope while a run is pending', async () => {
        const worker = h.Worker();
        const first = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const second = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        expect(first.AlreadyQueued).toBe(false);
        expect(second).toEqual({ ReviewRunID: first.ReviewRunID, AlreadyQueued: true });
        const section = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', SectionID: SECTION_ONE });
        expect(section.ReviewRunID).not.toBe(first.ReviewRunID);
    });

    it('refuses a Replay run outside an evaluation, and publishes nothing', async () => {
        await expect(h.Worker().Enqueue({ ApplicationID: APP, Kind: 'Replay' })).rejects.toThrow('This kind of AI run is not available.');
        expect(h.Data.Published).toEqual([]);
    });

    it('reviews every standard once, writes routed rows linked to the run, checkpoints, summarizes and notifies', async () => {
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', IsSubmissionRun: true });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([done('Complete')]);
        const run = h.Data.Run(ReviewRunID);
        expect(run).toMatchObject({ Status: 'Complete', StandardsRead: 3, RowsWritten: 3, RowsRefused: 0, ClaimID: null, Summary: '3 findings.', Note: null, Attempts: 1 });
        expect(run.FinishedAt).not.toBeNull();
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '2.1']);
        expect(h.Data.Rows.every((r) => UUIDsEqual(r.ReviewRunID, ReviewRunID) && r.AgentName === STANDARDS_REVIEWER_AGENT && r.ObservationType === 'Finding')).toBe(true);
        expect(await h.Data.Checkpoints(ReviewRunID)).toHaveLength(3);
        expect(h.Data.Notifications).toEqual([{ RunID: ReviewRunID, Kind: 'Agent run completed', Note: null }]);
    });

    it('a redelivered message for a finished run does nothing', async () => {
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        const again = await worker.Deliver({ ID: ReviewRunID, ApplicationID: APP }, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS });
        expect(again).toEqual({ Kind: 'NoOp', Reason: 'Finished' });
        expect(h.Reviewer.Calls).toHaveLength(3);
        expect(h.Data.Run(ReviewRunID).Attempts).toBe(1);
        expect(await worker.Deliver({ ID: 'R404', ApplicationID: APP }, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual({ Kind: 'NoOp', Reason: 'Missing' });
    });

    it('a Reply run answers once from its packet, writes one message with the run and prompt run, and reports its end to the scope', async () => {
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Reply', TriggerMessageID: 'M1', RequestedByUserID: 'U9' });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([done('Complete')]);
        expect(h.Replier.Packets).toHaveLength(1);
        expect(h.Data.Replies).toEqual([{ RunID: ReviewRunID, Text: 'Echo: Q?', PromptRunID: 'P1' }]);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', RowsWritten: 1, StandardsRead: 0, ClaimID: null });
        expect(h.Reviewer.Calls).toEqual([]);
        expect(h.Data.Notifications).toEqual([{ RunID: ReviewRunID, Kind: 'Agent run completed', Note: null }]);
    });

    it('a Reply whose assistant cannot run ends Could Not Run and its message completes', async () => {
        h.Replier.Next = { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' };
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Reply', TriggerMessageID: 'M1' });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([done('Could Not Run')]);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Could Not Run', Note: 'No AI model is available on this server.' });
        expect(h.Data.Replies).toEqual([]);
        // The boot sweep is drain-only: a run from after the switch is not its to retry.
        h.Replier.Next = null;
        await worker.Sweep(true);
        expect(h.Data.Run(ReviewRunID).Status).toBe('Could Not Run');
    });

    it('a Reply whose trigger is gone writes nothing', async () => {
        h.Data.ReplyPacket = null;
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Reply', TriggerMessageID: 'M1' });
        await h.Deliver(worker);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Could Not Run' });
        expect(h.Data.Replies).toEqual([]);
        expect(h.Replier.Packets).toEqual([]);
    });

    it('is idempotent for submission: a redispatched submission after completion adds no run, no message and supersedes nothing', async () => {
        const worker = h.Worker();
        const first = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', IsSubmissionRun: true });
        await h.Deliver(worker);
        const again = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', IsSubmissionRun: true });
        expect(again).toEqual({ ReviewRunID: first.ReviewRunID, AlreadyQueued: true });
        expect(await h.Deliver(worker)).toEqual([]);
        expect(h.Data.Runs).toHaveLength(1);
        expect(h.Data.Rows.some((r) => r.IsSuperseded)).toBe(false);
    });

    it('a submission adopts a pending run of the same scope', async () => {
        const worker = h.Worker();
        const staff = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', RequestedByUserID: 'S1' });
        const submitted = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', IsSubmissionRun: true });
        expect(submitted).toEqual({ ReviewRunID: staff.ReviewRunID, AlreadyQueued: true });
        expect(h.Data.Run(staff.ReviewRunID).IsSubmissionRun).toBe(true);
    });

    it('a re-run asked for while one is running is queued, waits on another server, and is woken when the running one ends', async () => {
        const rival = h.Worker();
        let rivalResult: RunDeliveryResult | null = null;
        const worker = h.Worker({
            BeforeStandard: async (_run, id) => {
                if (UUIDsEqual(id, standardID(2)) && h.Data.Runs.length === 1) {
                    const extra = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
                    expect(extra.AlreadyQueued).toBe(false);
                    const message = h.Data.Queue.shift()!;
                    rivalResult = await rival.Deliver(message.Candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS });
                }
            },
        });
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        expect(rivalResult).toEqual({ Kind: 'NoOp', Reason: 'Waiting' });
        expect(h.Data.Runs.map((r) => r.Status)).toEqual(['Complete', 'Complete']);
        expect(h.Data.Runs[1].StartedAt!.getTime()).toBeGreaterThanOrEqual(h.Data.Runs[0].FinishedAt!.getTime());
    });

    it('re-running a section supersedes only that section\'s rows', async () => {
        const worker = h.Worker();
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', SectionID: SECTION_TWO });
        await h.Deliver(worker);
        expect(h.Data.Rows.filter((r) => r.IsSuperseded).map((r) => r.StandardID)).toEqual([standardID(3)]);
        expect(h.Data.Current(standardID(3))).toHaveLength(1);
    });

    it('skips Human Only standards and writes the automated result of an AI Automated one', async () => {
        h = harness([{ Code: '1.1', Mode: 'Human Only' }, { Code: '1.2', Mode: 'AI Automated' }]);
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        expect(h.Reviewer.Calls).toEqual(['1.2']);
        expect(h.Data.Rows.filter((r) => r.IsAutomatedResult)).toHaveLength(1);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ StandardsRead: 1, RowsWritten: 2 });
    });

    it('reads at most MaxStandardsPerRun standards and says so in the note', async () => {
        h = harness(Array.from({ length: 5 }, (_, i) => ({ Code: `1.${i + 1}` })));
        const worker = new ReviewRunWorker({
            Data: h.Data,
            Reviewer: () => h.Reviewer,
            ContextUser: () => new UserInfo(undefined, { ID: 'U1' }),
            NewClaimID: () => 'C1',
            Seams: { Now: () => h.Clock.Now },
            Limits: { StaleAfterMinutes: 30, MaxAttempts: 3, MaxStandardsPerRun: 3, RetrySpacingMinutes: 10 },
        });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.3']);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 3, Note: StandardsCapNote(3, 5) });
    });

    it('counts refused findings, keeps the earlier rows, and ends Failed with the sentence (FR-8.12); the message completes', async () => {
        h = harness([{ Code: '1.1', ResponseType: 'Evidence' }, { Code: '1.2', ResponseType: 'Evidence' }]);
        const worker = h.Worker();
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        h.Reviewer.Answers.set('1.1', { Kind: 'Verdict', Verdict: 'Met', Body: 'Met.', Reasoning: 'R', Confidence: 0.9, BoardAction: false, Excerpt: 'A sentence that is not in the document at all.', DocumentID: DOC, PromptRunID: null });
        h.Reviewer.Answers.set('1.2', { Kind: 'Verdict', Verdict: 'Met', Body: 'Met.', Reasoning: 'R', Confidence: 0.9, BoardAction: false, Excerpt: QUOTE, DocumentID: DOC, PromptRunID: null });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([done('Failed')]);
        const run = h.Data.Run(ReviewRunID);
        expect(run).toMatchObject({ Status: 'Failed', StandardsRead: 2, RowsWritten: 1, RowsRefused: 1, Note: RefusedFindingsNote(1) });
        expect(run.FinishedAt).not.toBeNull();
        expect(h.Data.Current(standardID(1))).toHaveLength(1);
        expect(h.Data.Current(standardID(1))[0].ReviewRunID).not.toBe(ReviewRunID);
        expect(h.Data.Notifications.at(-1)).toMatchObject({ RunID: ReviewRunID, Kind: 'Agent run failed' });
    });

    it('fences every commit with the claim: a run whose claim was taken commits nothing more and its delivery does nothing', async () => {
        const worker = h.Worker({
            BeforeCommit: async (runID, id) => {
                if (UUIDsEqual(id, standardID(2))) {
                    Object.assign(h.Data.Run(runID), { ClaimID: 'SOMEONE-ELSE', ClaimedAt: h.Clock.Now });
                }
            },
        });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([{ Kind: 'NoOp', Reason: 'Lost' }]);
        expect((await h.Data.Checkpoints(ReviewRunID)).map((c) => c.StandardID)).toEqual([standardID(1)]);
        expect(h.Data.Run(ReviewRunID).Status).toBe('Running');
    });

    it('renews the claim after every standard', async () => {
        const claimedAt: number[] = [];
        const worker = h.Worker({
            BeforeStandard: async (runID) => {
                claimedAt.push(h.Data.Run(runID).ClaimedAt!.getTime());
                h.Clock.Now = new Date(h.Clock.Now.getTime() + 60_000);
            },
        });
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        expect(claimedAt).toEqual([BASE.getTime(), BASE.getTime() + 60_000, BASE.getTime() + 120_000]);
    });

    it('two servers never run the same run: a first delivery that finds a live claim waits it out (Retry until stale) and calls no model', async () => {
        h = harness(Array.from({ length: 3 }, (_, i) => ({ Code: `1.${i + 1}` })));
        const paused = gate();
        const reached = gate();
        const first = h.Worker({
            BeforeStandard: async (_runID, id) => {
                if (UUIDsEqual(id, standardID(2))) {
                    reached.Open();
                    await paused.Promise;
                }
            },
        });
        const second = h.Worker();
        const { ReviewRunID } = await first.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const candidate = h.Data.Queue.shift()!.Candidate;
        const running = first.Deliver(candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS });
        await reached.Promise;
        const held = await second.Deliver(candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS });
        expect(held).toEqual({ Kind: 'Retry', Reason: 'Another worker holds a live claim on this run.', DelaySeconds: 30 * 60 });
        paused.Open();
        expect(await running).toEqual(done('Complete'));
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.3']);
        expect(await second.Deliver(candidate, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual({ Kind: 'NoOp', Reason: 'Finished' });
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', Attempts: 1 });
    });

    it('a redelivery takes over a claim a dead server left (its lease expired), resumes from the checkpoints and pays for nothing twice', async () => {
        h = harness(Array.from({ length: 5 }, (_, i) => ({ Code: `1.${i + 1}` })));
        const crash = gate();
        const first = h.Worker({
            BeforeStandard: async (_runID, id) => {
                if (UUIDsEqual(id, standardID(3))) await crash.Promise;
            },
        });
        const { ReviewRunID } = await first.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const candidate = h.Data.Queue.shift()!.Candidate;
        const abandoned = first.Deliver(candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS });
        while ((await h.Data.Checkpoints(ReviewRunID)).length < 2) {
            await new Promise<void>((resolve) => setImmediate(resolve));
        }
        const reacted = h.Data.Current(standardID(1))[0].ID;
        // The queue's lease ran out after a minute, but the run's claim is still live: the redelivery waits it out.
        h.Clock.Now = new Date(BASE.getTime() + 60_000);
        expect((await h.Worker().Deliver(candidate, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS })).Kind).toBe('Retry');
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2']);
        // Once the claim is stale (it stopped being renewed), the next delivery takes it over.
        h.Clock.Now = new Date(BASE.getTime() + 31 * 60_000);
        expect(await h.Worker().Deliver(candidate, { Attempt: 3, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual(done('Complete'));
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.3', '1.4', '1.5']);
        crash.Open();
        expect(await abandoned).toEqual({ Kind: 'NoOp', Reason: 'Lost' });
        expect(h.Reviewer.Calls).toHaveLength(5);
        expect(h.Data.Current(standardID(1)).map((r) => r.ID)).toEqual([reacted]);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 5, RowsWritten: 5, Attempts: 2 });
    });

    it('a 40-standard run with the clock moving two minutes per standard is never taken over by a first delivery elsewhere', async () => {
        h = harness(Array.from({ length: 40 }, (_, i) => ({ Code: `1.${i + 1}` })));
        const rival = h.Worker({}, () => h.Clock.Now);
        const rivalResults: RunDeliveryResult[] = [];
        let candidate: RunCandidate | null = null;
        const worker = h.Worker({
            BeforeStandard: async () => {
                h.Clock.Now = new Date(h.Clock.Now.getTime() + 2 * 60_000);
                rivalResults.push(await rival.Deliver(candidate!, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS }));
            },
        });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        candidate = h.Data.Queue[0].Candidate;
        await h.Deliver(worker);
        expect(rivalResults.slice(1).every((r) => r.Kind === 'Retry')).toBe(true);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 40, Attempts: 1 });
    });

    it('the queue owns the retry: a failed attempt leaves the run Failed, unfinished and claimable, retried after RetrySpacingMinutes x attempts, and it resumes', async () => {
        h.Reviewer.Answers.set('1.2', { Kind: 'Failed', Reason: 'The assistant service could not be reached.' });
        const worker = h.Worker({ RetrySpacingMinutes: undefined });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const candidate = h.Data.Queue.shift()!.Candidate;
        expect(await worker.Deliver(candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual({ Kind: 'Retry', Reason: RUN_FAILED_RETRY_NOTE, DelaySeconds: 600 });
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', Note: RUN_FAILED_RETRY_NOTE, FinishedAt: null, ClaimID: null, Attempts: 1 });
        expect(h.Data.Notifications).toEqual([]);
        // The drain-only sweep leaves it alone: it is the queue's.
        await worker.Sweep(false);
        expect(h.Data.Run(ReviewRunID).Attempts).toBe(1);
        h.Reviewer.Answers.delete('1.2');
        expect(await worker.Deliver(candidate, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual(done('Complete'));
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 3, Attempts: 2 });
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.2', '2.1']);
    });

    it('the second retry waits twice as long, and the last attempt ends the run Failed with the final note and one failure notification', async () => {
        h.Reviewer.Answers.set('1.1', { Kind: 'Failed', Reason: 'rate limit' });
        const worker = h.Worker({ RetrySpacingMinutes: undefined });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const delivered = await h.Deliver(worker);
        expect(delivered.map((d) => d.Result)).toEqual([
            { Kind: 'Retry', Reason: RUN_FAILED_RETRY_NOTE, DelaySeconds: 600 },
            { Kind: 'Retry', Reason: RUN_FAILED_RETRY_NOTE, DelaySeconds: 1200 },
            done('Failed'),
        ]);
        expect(h.DeadLettered).toEqual([]);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', Note: RUN_FAILED_FINAL_NOTE, Attempts: 3 });
        expect(h.Data.Run(ReviewRunID).FinishedAt).not.toBeNull();
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.1', '1.1']);
        expect(h.Data.Notifications).toEqual([{ RunID: ReviewRunID, Kind: 'Agent run failed', Note: RUN_FAILED_FINAL_NOTE }]);
    });

    it('a delivery count raised by deliveries that did no work does not end the run early: Final comes from the run\'s own attempts', async () => {
        h.Reviewer.Answers.set('1.1', { Kind: 'Failed', Reason: 'rate limit' });
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const candidate = h.Data.Queue.shift()!.Candidate;
        expect((await worker.Deliver(candidate, { Attempt: QUEUE_MAX_ATTEMPTS, MaxAttempts: QUEUE_MAX_ATTEMPTS })).Kind).toBe('Retry');
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', Note: RUN_FAILED_RETRY_NOTE, Attempts: 1, FinishedAt: null });
    });

    it('a later delivery does not take over a live claim: only a stale claim is taken', async () => {
        h = harness(Array.from({ length: 3 }, (_, i) => ({ Code: `1.${i + 1}` })));
        const paused = gate();
        const reached = gate();
        const first = h.Worker({
            BeforeStandard: async (_runID, id) => {
                if (UUIDsEqual(id, standardID(2))) {
                    reached.Open();
                    await paused.Promise;
                }
            },
        });
        const { ReviewRunID } = await first.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const candidate = h.Data.Queue.shift()!.Candidate;
        const running = first.Deliver(candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS });
        await reached.Promise;
        // A delivery numbered 2 (its count rose on an earlier delivery that did no work) finds the live claim.
        expect((await h.Worker().Deliver(candidate, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS })).Kind).toBe('Retry');
        paused.Open();
        expect(await running).toEqual(done('Complete'));
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.3']);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', Attempts: 1 });
    });

    it('the safety net: the sweep drains a post-switch run past the grace that no live message names, and leaves one a message still works', async () => {
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        // Its message is still queued: inside the grace and while it is live, the drain leaves it.
        expect((await worker.DrainOnce()).Claimed).toBe(0);
        h.Clock.Now = new Date(BASE.getTime() + 11 * 60_000);
        expect((await worker.DrainOnce()).Claimed).toBe(0);
        // The message is gone (dead-lettered, or a server on the old code never published one).
        h.Data.LiveOverride = new Set();
        expect(await worker.DrainOnce()).toMatchObject({ Claimed: 1, Completed: 1 });
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', Attempts: 1 });
    });

    it('a delivery the queue asks to stop keeps its checkpoints and is retried', async () => {
        let stop = false;
        const worker = h.Worker({ BeforeCommit: async () => { stop = true; } });
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const candidate = h.Data.Queue.shift()!.Candidate;
        const result = await worker.Deliver(candidate, { Attempt: 1, MaxAttempts: QUEUE_MAX_ATTEMPTS, Aborted: () => stop });
        expect(result.Kind).toBe('Retry');
        expect(await h.Data.Checkpoints(ReviewRunID)).toHaveLength(1);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', FinishedAt: null });
        expect(await worker.Deliver(candidate, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual(done('Complete'));
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '2.1']);
    });

    it('a stale claim that has used every attempt ends Failed instead of being taken again', async () => {
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        Object.assign(h.Data.Run(ReviewRunID), { Status: 'Running', ClaimID: 'GONE', ClaimedAt: new Date(BASE.getTime() - 60 * 60_000), Attempts: 3 });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([done('Failed')]);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', Note: RUN_FAILED_FINAL_NOTE, ClaimID: null });
        expect(h.Reviewer.Calls).toEqual([]);
    });

    it('no model: the run is Could Not Run and its message completes', async () => {
        h.Reviewer.Answers.set('1.1', { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' });
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        expect((await h.Deliver(worker)).map((d) => d.Result)).toEqual([done('Could Not Run')]);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Could Not Run', Note: 'No AI model is available on this server.', FinishedAt: null });
        expect(h.Data.Notifications.at(-1)).toMatchObject({ Kind: 'Agent run failed' });
        expect(await worker.Deliver({ ID: ReviewRunID, ApplicationID: APP }, { Attempt: 2, MaxAttempts: QUEUE_MAX_ATTEMPTS })).toEqual({ Kind: 'NoOp', Reason: 'Finished' });
    });

    it('a run on an application that is not in review writes nothing', async () => {
        h.Data.Application = { ...h.Data.Application, Status: 'Withdrawn' };
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await h.Deliver(worker);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Could Not Run', Note: RUN_APPLICATION_NOT_IN_REVIEW_NOTE });
        expect(h.Data.Run(ReviewRunID).FinishedAt).not.toBeNull();
        expect(h.Reviewer.Calls).toEqual([]);
        expect(h.Data.Rows).toEqual([]);
    });

    it('a Replay run reviews every non-interpretive standard whatever its mode, in its own lane, with no automated result, summary or notification', async () => {
        h = harness([
            { Code: '1.1', Mode: 'Human Only' },
            { Code: '1.2', Mode: 'AI Automated' },
            { Code: '1.3', Mode: 'Human Only', IsInterpretive: true },
        ]);
        h.Data.Application = { ...h.Data.Application, Status: 'Decided', IsHistorical: true };
        h.Data.Rows.push({
            ID: 'PROD1', ApplicationID: APP, ReviewRunID: 'R0', EvaluationRunID: null, IsSuperseded: false, StandardID: standardID(1), AgentName: STANDARDS_REVIEWER_AGENT,
            ObservationType: 'Finding', Severity: 'Medium', Lane: 'Internal', Verdict: 'Deficient', Body: 'Production row.', Reasoning: null, Confidence: 0.5,
            IsBoardAction: false, IsAutomatedResult: false, EvidenceDocumentID: null, Excerpt: null, StartOffset: null, EndOffset: null, AIPromptRunID: null,
        });
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Replay', EvaluationRunID: 'E1' });
        await h.Deliver(worker);
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2']);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 2, RowsWritten: 2, Summary: null });
        const lane = h.Data.Rows.filter((r) => UUIDsEqual(r.ReviewRunID, ReviewRunID));
        expect(lane.every((r) => UUIDsEqual(r.EvaluationRunID, 'E1') && !r.IsAutomatedResult)).toBe(true);
        expect(h.Data.Rows.find((r) => UUIDsEqual(r.ID, 'PROD1'))!.IsSuperseded).toBe(false);
        expect(h.Reviewer.SummarizeCalls).toBe(0);
        expect(h.Data.Notifications.filter((n) => UUIDsEqual(n.RunID, ReviewRunID))).toEqual([]);
    });

    it('two Replay runs of different evaluations on one application are both enqueued and never supersede each other', async () => {
        h.Data.Application = { ...h.Data.Application, Status: 'Decided', IsHistorical: true };
        const worker = h.Worker();
        const first = await worker.Enqueue({ ApplicationID: APP, Kind: 'Replay', EvaluationRunID: 'E1' });
        const second = await worker.Enqueue({ ApplicationID: APP, Kind: 'Replay', EvaluationRunID: 'E2' });
        expect(first.ReviewRunID).not.toBe(second.ReviewRunID);
        await h.Deliver(worker);
        expect(h.Data.Rows.filter((r) => UUIDsEqual(r.EvaluationRunID, 'E1') && !r.IsSuperseded)).toHaveLength(3);
        expect(h.Data.Rows.filter((r) => UUIDsEqual(r.EvaluationRunID, 'E2') && !r.IsSuperseded)).toHaveLength(3);
    });

    it('a Replay run on a live application writes nothing', async () => {
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Replay', EvaluationRunID: 'E1' });
        await h.Deliver(worker);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Could Not Run', Note: RUN_APPLICATION_NOT_IN_REVIEW_NOTE });
        expect(h.Reviewer.Calls).toEqual([]);
        expect(h.Data.Rows).toEqual([]);
    });
});

describe('ReviewRunWorker drain-only sweep (runs from before the switch)', () => {
    let h: Harness;

    /** Runs created now count as before the switch, as rows from before the migration do. */
    function preSwitch(): void {
        h.Data.Switched = new Date(BASE.getTime() + 60 * 60_000);
        h.Data.Queue.length = 0;
    }

    beforeEach(() => {
        h = harness([{ Code: '1.1' }, { Code: '1.2' }, { Code: '2.1', Section: SECTION_TWO }]);
    });

    it('drains a pre-switch run once and leaves a post-switch run to the queue', async () => {
        const worker = h.Worker();
        const old = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        // A run from before the migration published no message.
        h.Data.Queue.length = 0;
        h.Data.Switched = new Date(BASE.getTime() + 1);
        h.Clock.Now = new Date(BASE.getTime() + 2);
        const fresh = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review', SectionID: SECTION_TWO });
        const first = await worker.DrainOnce();
        expect(first).toMatchObject({ Claimed: 1, Completed: 1 });
        expect(h.Data.Run(old.ReviewRunID).Status).toBe('Complete');
        expect(h.Data.Run(fresh.ReviewRunID).Status).toBe('Pending');
        expect((await worker.DrainOnce()).Claimed).toBe(0);
        // The pre-switch run ending wakes the post-switch run it held back; its own message already waits too.
        expect(h.Data.Published.filter((m) => UUIDsEqual(m.Candidate.ID, fresh.ReviewRunID)).map((m) => m.Via)).toEqual(['Insert', 'Wake']);
        const delivered = await h.Deliver(worker);
        expect(delivered.map((d) => d.Result)).toEqual([done('Complete'), { Kind: 'NoOp', Reason: 'Finished' }]);
        expect(h.Data.Run(fresh.ReviewRunID)).toMatchObject({ Status: 'Complete', Attempts: 1 });
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '2.1', '2.1']);
    });

    it('the requeue rules apply only to pre-switch runs', async () => {
        preSwitch();
        h.Reviewer.Answers.set('1.2', { Kind: 'Failed', Reason: 'The assistant service could not be reached.' });
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await worker.DrainOnce();
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', Note: RUN_FAILED_RETRY_NOTE, FinishedAt: null, ClaimID: null });
        h.Reviewer.Answers.delete('1.2');
        await worker.Sweep(false);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 3, Attempts: 2 });
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.2', '2.1']);
    });

    it('stops a pre-switch run after MaxAttempts failures with the final note', async () => {
        preSwitch();
        h.Reviewer.Answers.set('1.1', { Kind: 'Failed', Reason: 'rate limit' });
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        for (let i = 0; i < 5; i++) {
            await worker.Sweep(false);
        }
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Failed', Note: RUN_FAILED_FINAL_NOTE, Attempts: 3 });
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.1', '1.1']);
        expect(h.Data.Notifications).toEqual([{ RunID: ReviewRunID, Kind: 'Agent run failed', Note: RUN_FAILED_FINAL_NOTE }]);
    });

    it('the boot sweep tries a pre-switch Could Not Run run again', async () => {
        preSwitch();
        h.Reviewer.Answers.set('1.1', { Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' });
        const worker = h.Worker();
        const { ReviewRunID } = await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await worker.DrainOnce();
        expect(h.Data.Run(ReviewRunID).Status).toBe('Could Not Run');
        await worker.Sweep(false);
        expect(h.Data.Run(ReviewRunID).Status).toBe('Could Not Run');
        h.Reviewer.Answers.delete('1.1');
        await worker.Sweep(true);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 3 });
    });

    it('a pre-switch run abandoned mid-run is finished by the sweep once its claim is stale, from its checkpoints', async () => {
        h = harness(Array.from({ length: 5 }, (_, i) => ({ Code: `1.${i + 1}` })));
        preSwitch();
        const crash = gate();
        const first = h.Worker({
            BeforeStandard: async (_runID, id) => {
                if (UUIDsEqual(id, standardID(3))) await crash.Promise;
            },
        });
        const { ReviewRunID } = await first.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const abandoned = first.DrainOnce();
        while ((await h.Data.Checkpoints(ReviewRunID)).length < 2) {
            await new Promise<void>((resolve) => setImmediate(resolve));
        }
        const later = new Date(BASE.getTime() + 31 * 60_000);
        await h.Worker({}, () => later).Sweep(false);
        crash.Open();
        expect((await abandoned).Lost).toBe(1);
        expect(h.Reviewer.Calls).toEqual(['1.1', '1.2', '1.3', '1.4', '1.5']);
        expect(h.Data.Run(ReviewRunID)).toMatchObject({ Status: 'Complete', StandardsRead: 5, Attempts: 2 });
    });

    it('a single drain is single-flight: a second call joins the running drain', async () => {
        preSwitch();
        const worker = h.Worker();
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        const [a, b] = await Promise.all([worker.DrainOnce(), worker.DrainOnce()]);
        expect(a).toBe(b);
        expect(h.Reviewer.Calls).toHaveLength(3);
    });

    it('with no switch marker (the migration not applied) the drain takes every run and wakes none', async () => {
        h.Data.Switched = null;
        const worker = h.Worker();
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Verify' });
        await worker.Enqueue({ ApplicationID: APP, Kind: 'Review' });
        await worker.DrainOnce();
        expect(h.Data.Runs.map((r) => r.Status)).toEqual(['Complete', 'Complete']);
        expect(h.Data.Published.filter((m) => m.Via === 'Wake')).toEqual([]);
    });
});
