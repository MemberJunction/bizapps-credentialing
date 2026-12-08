import type { UserInfo } from '@memberjunction/core';
import type { ApplicationStatus, EvaluationMode } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewRunEntity, mjBizAppsCredentialingReviewRunStandardEntity } from '@mj-biz-apps/credentialing-entities';
import type { EquivalenceJudge, ReplyPacket, ReviewerAnswer } from '../services/CredentialingServices.js';
import type { VerifierEvaluation } from '../bindings/Verifier.js';
import type { DiscrepancyDraft } from './ObservationWriter.js';
import type { ContextPacket } from './ContextPacket.js';

type ReviewRunEntity = mjBizAppsCredentialingReviewRunEntity;

/** A run's kind (its CHECK constraint). */
export type ReviewRunKind = ReviewRunEntity['Kind'];

/** A run's status (its CHECK constraint). */
export type ReviewRunStatus = ReviewRunEntity['Status'];

/** A checkpoint's outcome (its CHECK constraint). */
export type ReviewRunStandardOutcome = mjBizAppsCredentialingReviewRunStandardEntity['Outcome'];

/** The columns of a review run the queue reads. */
export interface ReviewRunRecord {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    Kind: ReviewRunKind;
    SectionID: string | null;
    TriggerObservationID: string | null;
    TriggerMessageID: string | null;
    IsSubmissionRun: boolean;
    EvaluationRunID: string | null;
    RequestedByUserID: string | null;
    Status: ReviewRunStatus;
    ClaimID: string | null;
    ClaimedAt: Date | null;
    Attempts: number;
    StandardsRead: number;
    RowsWritten: number;
    RowsRefused: number;
    Note: string | null;
    Summary: string | null;
    StartedAt: Date | null;
    FinishedAt: Date | null;
    CreatedAt: Date;
}

/** The columns of a run the queue changes. */
export type ReviewRunPatch = Partial<
    Pick<
        ReviewRunRecord,
        | 'Status'
        | 'ClaimID'
        | 'ClaimedAt'
        | 'Attempts'
        | 'StandardsRead'
        | 'RowsWritten'
        | 'RowsRefused'
        | 'Note'
        | 'Summary'
        | 'StartedAt'
        | 'FinishedAt'
        | 'IsSubmissionRun'
    >
>;

/** What `ReviewRunQueue.Enqueue` is asked for. */
export interface ReviewRunRequest {
    ApplicationID: string;
    Kind: ReviewRunKind;
    SectionID?: string | null;
    RequestedByUserID?: string | null;
    TriggerObservationID?: string | null;
    /** The conversation message that addressed an agent (a `Reply` run). */
    TriggerMessageID?: string | null;
    EvaluationRunID?: string | null;
    /** Set only by the submission subscriber (`ApplicationEvents`). */
    IsSubmissionRun?: boolean;
}

/** A run to insert. */
export interface NewReviewRun {
    ApplicationID: string;
    Kind: ReviewRunKind;
    SectionID: string | null;
    RequestedByUserID: string | null;
    TriggerObservationID: string | null;
    TriggerMessageID: string | null;
    EvaluationRunID: string | null;
    IsSubmissionRun: boolean;
}

/** The application a run belongs to, as the queue needs it. */
export interface RunApplicationState {
    ID: string;
    SubjectID: string;
    Status: ApplicationStatus;
    IsHistorical: boolean;
}

/** One standard of a run's scope, in tree order. */
export interface RunStandard {
    StandardID: string;
    Code: string;
    Mode: EvaluationMode;
    /** An interpretive standard is always reviewed by people; a `Replay` run skips it (its mode is never raised, so no floor is needed). */
    IsInterpretive?: boolean;
}

/** A standard's checkpoint within a run. */
export interface RunCheckpoint {
    StandardID: string;
    Outcome: ReviewRunStandardOutcome;
}

/** The staff notification a finished run raises. */
export type RunNotificationKind = 'Agent run completed' | 'Agent run failed';

/** What one locked unit of work (subject lock, then application lock) may do. */
export interface RunLockScope {
    /** The application, re-read inside the locks; null when it no longer exists. */
    Application(): Promise<RunApplicationState | null>;
    /** Every run of the application, re-read inside the locks. */
    Runs(): Promise<ReviewRunRecord[]>;
    /** Saves the queue's columns of a run. */
    SaveRun(runID: string, patch: ReviewRunPatch): Promise<void>;
    /**
     * Inserts a run and publishes its `credentialing.review-runs` message in this transaction (the run and its
     * message commit or roll back together); returns its ID.
     */
    InsertRun(run: NewReviewRun): Promise<string>;
    /**
     * Publishes a message for each of `runs` in this transaction: runs that were waiting on the one that just
     * stopped (a `Review` behind a `Verify`, a run behind a running one), whose own message found them waiting.
     */
    Wake(runs: readonly ReviewRunRecord[]): Promise<void>;
    /** Supersedes and writes one standard's Agent rows (`ObservationWriter`, the only writer of Agent rows). */
    WriteStandard(run: ReviewRunRecord, standard: RunStandard, answer: ReviewerAnswer): Promise<{ Written: number; Refused: number }>;
    /** Supersedes `Response Verifier` rows and writes discrepancies for a `Verify` run. */
    CommitVerify?(
        run: ReviewRunRecord,
        updates: ReadonlyArray<{ StandardID: string; Drafts: readonly DiscrepancyDraft[] }>,
    ): Promise<void>;
    /** Inserts the standard's checkpoint. */
    InsertCheckpoint(run: ReviewRunRecord, standardID: string, outcome: ReviewRunStandardOutcome): Promise<void>;
    /** The run's checkpoints, read inside the locks. */
    Checkpoints(runID: string): Promise<RunCheckpoint[]>;
    /** How many observations name the run (`ReviewRunID`). */
    CountRows(runID: string): Promise<number>;
    /** Queues the staff notification of a finished run in this transaction. */
    Notify(run: ReviewRunRecord, kind: RunNotificationKind, note: string | null): Promise<void>;
    /**
     * Writes a `Reply` run's answer: an Agent message in the trigger's conversation and lane, carrying
     * the run and the prompt run, and its notifications. Returns false when the trigger is gone.
     */
    WriteReply?(run: ReviewRunRecord, text: string, promptRunID: string | null): Promise<boolean>;
}

/** A run the queue may look at: its ID and its application. */
export interface RunCandidate {
    ID: string;
    ApplicationID: string;
}

/** A run the sweep found, with when it was created (the safety net tells pre-switch runs from later ones by it). */
export interface DrainCandidate extends RunCandidate {
    CreatedAt: Date;
}

/** What {@link ReviewRunData.FindRequeueable} selects by. */
export interface RunRequeueQuery {
    MaxAttempts: number;
    AtBoot: boolean;
    Now: Date;
    RetrySpacingMinutes: number;
    /** Only runs created before this (`DrainCutoff`: the switch, or the safety net's grace); null for every run. */
    CreatedBefore: Date | null;
}

/**
 * Everything the review run queue reads and writes. `DatabaseReviewRunData` is the server's: each
 * unit of work on a fresh isolated provider, every write an entity save inside `OperationWrite` under
 * the subject's and the application's locks after a re-read, as the system user. Unit tests give an
 * in-memory implementation.
 */
export interface ReviewRunData {
    /**
     * Runs the drain may take: `Pending`, or `Running` with a claim taken before `staleBefore` (or none), created
     * before `createdBefore` (`DrainCutoff`; null for every run), oldest first.
     */
    FindCandidates(staleBefore: Date, applicationIDs: readonly string[] | null, createdBefore: Date | null): Promise<DrainCandidate[]>;
    /**
     * Runs the sweep may set back to `Pending`: between boots, `Failed` and unfinished (`FinishedAt`
     * null) with attempts left whose last write is at least `Attempts * RetrySpacingMinutes` minutes old;
     * at boot, every unfinished `Failed` or `Could Not Run` run.
     */
    FindRequeueable(query: RunRequeueQuery, applicationIDs: readonly string[] | null): Promise<DrainCandidate[]>;
    /** The lower-cased IDs among `runIDs` that a `credentialing.review-runs` message still Pending or InFlight names. */
    LiveMessages(runIDs: readonly string[]): Promise<Set<string>>;
    /**
     * When the queue switched to MJ's work queue (the `SweepRun` marker), or null before that migration: runs
     * created before it are the drain-only sweep's, later ones the work queue's.
     */
    SwitchedAt(): Promise<Date | null>;
    /** Runs `work` in one short transaction holding the subject's lock, then the application's. */
    UnderApplicationLock<T>(applicationID: string, work: (scope: RunLockScope) => Promise<T>): Promise<T>;
    /** The run as stored now, outside any lock (a cheap ownership check before a model call). */
    ReadRun(runID: string): Promise<ReviewRunRecord | null>;
    /** Every standard of the run's scope (its section, or the whole version), in tree order, with its mode. */
    Standards(run: ReviewRunRecord): Promise<RunStandard[]>;
    /** The run's checkpoints. */
    Checkpoints(runID: string): Promise<RunCheckpoint[]>;
    /** The context packet of one standard of the application. */
    BuildPacket(applicationID: string, standardID: string): Promise<ContextPacket>;
    /** The bodies of the current rows the run wrote (the summary's input). */
    Findings(runID: string): Promise<string[]>;
    /** The program words of the application (the summary's parameters). */
    Program(applicationID: string): Promise<ContextPacket['Program']>;
    /**
     * The packet a `Reply` run answers from, outside any transaction: only rows of the trigger's lane
     * (in the applicant lane, only what the applicant can read and the applicant's own answer). Null
     * when the trigger message no longer exists.
     */
    BuildReplyPacket?(run: ReviewRunRecord): Promise<ReplyPacket | null>;
    /** Evaluates a `Verify` run outside any transaction. */
    EvaluateVerify?(run: ReviewRunRecord, judge: EquivalenceJudge | null, contextUser: UserInfo): Promise<VerifierEvaluation>;
}

/** What {@link ReviewRunPlanning.DecideEnqueue} decided. */
export type EnqueueDecision =
    | { Kind: 'Existing'; RunID: string; Adopt: boolean }
    | { Kind: 'Insert'; Run: NewReviewRun };

/** The kinds this release runs. */
export const RUNNABLE_KINDS: readonly ReviewRunKind[] = ['Review', 'Verify', 'Reply', 'Replay'];

/** Statuses of an application on which a run writes nothing (outside an evaluation, a historical one too). */
const NOT_REVIEWABLE: ReadonlySet<ApplicationStatus> = new Set<ApplicationStatus>(['Draft', 'Withdrawn', 'Closed']);

function sameID(a: string | null, b: string | null): boolean {
    return (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
}

/**
 * The queue's pure decisions (plan Task 8), shared by the server and the unit tests. Each is one
 * function so a later task extends it in one place (Task 10: a `Review` run waits for the
 * application's `Verify` run).
 */
export class ReviewRunPlanning {
    /** Whether a run of this kind may be enqueued in this release. */
    public static IsRunnableKind(kind: ReviewRunKind): boolean {
        return RUNNABLE_KINDS.includes(kind);
    }

    /**
     * Whether a run on an application in this state may write. A historical application is written on
     * only by a `Replay` run of an evaluation (plan Task 17: the evaluation lane), and a `Replay` run
     * writes on nothing else. A `Reply` answers a conversation, which stays open at every status of a
     * live application (an applicant may write on a closed one).
     */
    public static IsReviewable(application: RunApplicationState, evaluationRunID: string | null, kind: ReviewRunKind = 'Review'): boolean {
        if (kind === 'Replay' || application.IsHistorical) {
            return kind === 'Replay' && application.IsHistorical && evaluationRunID != null;
        }
        return kind === 'Reply' || !NOT_REVIEWABLE.has(application.Status);
    }

    /**
     * The standards a run reviews, in tree order. A production run skips `Human Only` standards; a
     * `Replay` run measures what the reviewer would have said, so it reads every standard whatever its
     * mode except the interpretive ones (always reviewed by people, never promoted).
     */
    public static StandardsToReview(run: Pick<ReviewRunRecord, 'Kind'>, standards: readonly RunStandard[]): RunStandard[] {
        if (run.Kind === 'Replay') {
            return standards.filter((s) => s.IsInterpretive !== true);
        }
        return standards.filter((s) => s.Mode !== 'Human Only');
    }

    /**
     * Decides an enqueue from the application's runs, read inside its lock (the unique indexes are a
     * backstop, never the mechanism):
     *
     * - a submission request when a submission run of that kind exists in any status → that run (the
     *   subscriber is idempotent for the life of the application);
     * - a `Pending` run of the same kind and scope exists → that run (`AlreadyQueued`); a submission
     *   request adopts it, so a later redispatch still finds a submission run;
     * - otherwise a new `Pending` run — also when one of that scope is `Running`: it starts when the
     *   running one ends ({@link IsClaimable}), so a re-run asked for mid-run is never swallowed.
     */
    public static DecideEnqueue(runs: readonly ReviewRunRecord[], request: ReviewRunRequest): EnqueueDecision {
        const sectionID = request.SectionID ?? null;
        const evaluationRunID = request.EvaluationRunID ?? null;
        const triggerID = request.TriggerObservationID ?? null;
        const triggerMessageID = request.TriggerMessageID ?? null;
        const isSubmission = request.IsSubmissionRun === true;
        if (isSubmission) {
            const submitted = runs.find((r) => r.Kind === request.Kind && r.IsSubmissionRun);
            if (submitted != null) {
                return { Kind: 'Existing', RunID: submitted.ID, Adopt: false };
            }
        }
        if (evaluationRunID == null && triggerID == null && triggerMessageID == null) {
            const pending = runs.find(
                (r) =>
                    r.Status === 'Pending' &&
                    r.Kind === request.Kind &&
                    sameID(r.SectionID, sectionID) &&
                    r.EvaluationRunID == null &&
                    r.TriggerObservationID == null &&
                    r.TriggerMessageID == null,
            );
            if (pending != null) {
                return { Kind: 'Existing', RunID: pending.ID, Adopt: isSubmission && !pending.IsSubmissionRun };
            }
        }
        return {
            Kind: 'Insert',
            Run: {
                ApplicationID: request.ApplicationID,
                Kind: request.Kind,
                SectionID: sectionID,
                RequestedByUserID: request.RequestedByUserID ?? null,
                TriggerObservationID: triggerID,
                TriggerMessageID: triggerMessageID,
                EvaluationRunID: evaluationRunID,
                IsSubmissionRun: isSubmission,
            },
        };
    }

    /**
     * Whether a claim may take `run` now, given every run of its application. A `Pending` run waits
     * while another production run of the application is `Running` under a live claim, so two runs of
     * one application never write at once and the later request's rows end current. A production `Review`
     * run also waits while the application has any `Pending` or `Running` `Verify` run (plan Task 10).
     * A `Running` run is taken over only when its claim is stale. The one place claimability is decided.
     */
    public static IsClaimable(run: ReviewRunRecord, applicationRuns: readonly ReviewRunRecord[], staleBefore: Date): boolean {
        if (run.Status === 'Running') {
            return ReviewRunPlanning.isStale(run, staleBefore);
        }
        if (run.Status !== 'Pending') {
            return false;
        }
        if (run.Kind === 'Reply') {
            // A reply writes one message and no review rows: it never waits behind a review, and no review waits for it.
            return true;
        }
        if (
            run.Kind === 'Review' &&
            run.EvaluationRunID == null &&
            applicationRuns.some(
                (other) =>
                    !sameID(other.ID, run.ID) &&
                    other.EvaluationRunID == null &&
                    other.Kind === 'Verify' &&
                    (other.Status === 'Pending' || other.Status === 'Running'),
            )
        ) {
            return false;
        }
        return !applicationRuns.some(
            (other) =>
                !sameID(other.ID, run.ID) &&
                other.Status === 'Running' &&
                other.Kind !== 'Reply' &&
                (other.EvaluationRunID == null) === (run.EvaluationRunID == null) &&
                !ReviewRunPlanning.isStale(other, staleBefore),
        );
    }

    private static isStale(run: ReviewRunRecord, staleBefore: Date): boolean {
        return run.ClaimedAt == null || run.ClaimedAt.getTime() < staleBefore.getTime();
    }
}
