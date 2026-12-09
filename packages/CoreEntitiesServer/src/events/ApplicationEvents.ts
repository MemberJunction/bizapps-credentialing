import { randomUUID } from 'node:crypto';
import { CompositeKey, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { BaseSingleton, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, SUBMISSION_DISPATCH_GAVE_UP_NOTE } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { DurableSteps, type DurableEnqueueScope } from '../hooks/HookTriggers.js';
import { DrainCutoff, DrainSelection, LiveWork, PostSwitchIDs } from '../queue/LiveWork.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;

const PURPOSE = 'Dispatching application submission events';

/** Event payload passed to registered `ApplicationEvents.OnSubmitted` subscribers. */
export interface ApplicationSubmittedEvent {
    ApplicationID: string;
    SubjectID: string;
    ProgramVersionID: string;
    SubmittedAt: Date;
}

/** Result of one `ApplicationEvents.Dispatch` attempt. */
export type DispatchResult = 'Dispatched' | 'Busy' | 'Failed' | 'GaveUp';

/** Registered `OnSubmitted` handler callback. */
export type ApplicationSubmittedHandler = (event: ApplicationSubmittedEvent) => Promise<void>;

/** Named subscriber registration. */
export interface ApplicationSubmittedSubscriber {
    Name: string;
    Handler: ApplicationSubmittedHandler;
}

/** Test seams for controlling `ApplicationEvents.Dispatch` and `Redispatch`. */
export interface ApplicationEventsSeams {
    InHandler?: () => Promise<void>;
    Now?: () => Date;
    OnlyApplicationIDs?: readonly string[];
}

/** Minimal application fields read and updated during durable submission dispatch. */
export interface DispatchApplicationRecord {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    SubmittedAt: Date | null;
    SubmissionDispatchedAt: Date | null;
    SubmissionDispatchClaimID: string | null;
    SubmissionDispatchClaimedAt: Date | null;
    SubmissionDispatchAttempts: number;
    SubmissionDispatchNote: string | null;
    /** An imported historical application: never dispatched (its rows refuse every update, BR-16). */
    IsHistorical?: boolean;
}

/** Patch saved to the application row inside the lock. */
export type DispatchApplicationPatch = Partial<
    Pick<
        DispatchApplicationRecord,
        | 'SubmissionDispatchedAt'
        | 'SubmissionDispatchClaimID'
        | 'SubmissionDispatchClaimedAt'
        | 'SubmissionDispatchAttempts'
        | 'SubmissionDispatchNote'
    >
>;

/** Transactional lock scope over one application row. */
export interface DispatchLockScope {
    Read(): Promise<DispatchApplicationRecord | null>;
    Save(patch: DispatchApplicationPatch): Promise<void>;
}

/** An application the sweep may dispatch, with when it was submitted. */
export interface RedispatchCandidate {
    ID: string;
    SubmittedAt: Date;
}

/** Data adapter separating locking/persistence from the dispatch state machine for unit tests. */
export interface ApplicationEventsData {
    UnderApplicationLock<T>(applicationID: string, work: (scope: DispatchLockScope) => Promise<T>): Promise<T>;
    /**
     * `submittedBefore`, when set, limits the result to applications submitted before it (`DrainCutoff`): after
     * the switch to the durable `Credentialing: Dispatch Submission` step, the sweep takes what was submitted
     * before the switch, and later applications only once they are older than the safety net's grace.
     */
    FindPendingRedispatch(
        staleBefore: Date,
        maxAttempts: number,
        onlyApplicationIDs: readonly string[] | null,
        submittedBefore: Date | null,
    ): Promise<RedispatchCandidate[]>;
    /** The lower-cased IDs among `applicationIDs` whose dispatch step still has a graph that has not ended. */
    LiveDispatchSteps(applicationIDs: readonly string[]): Promise<Set<string>>;
    /** When submission dispatch switched to the durable step (the `SweepRun` marker its migration wrote), or null before. */
    SwitchedAt(): Promise<Date | null>;
}

/**
 * Whether `Redispatch` selects an application: submitted, not dispatched, holding no live claim, and
 * either with attempts left or at the cap without its gave-up note yet (a process that crashed during
 * the final attempt raised the attempts in `claim()` and never reached `finish()`; `claim()` then
 * writes the note). {@link ApplicationEventsData.FindPendingRedispatch} applies the same rule in SQL.
 */
export function IsRedispatchCandidate(record: DispatchApplicationRecord, staleBefore: Date, maxAttempts: number): boolean {
    if (record.SubmittedAt == null || record.SubmissionDispatchedAt != null || record.IsHistorical === true) {
        return false;
    }
    const liveClaim =
        record.SubmissionDispatchClaimID != null &&
        record.SubmissionDispatchClaimedAt != null &&
        record.SubmissionDispatchClaimedAt.getTime() >= staleBefore.getTime();
    if (liveClaim) {
        return false;
    }
    return (
        record.SubmissionDispatchAttempts < maxAttempts ||
        record.SubmissionDispatchClaimID != null ||
        record.SubmissionDispatchNote !== SUBMISSION_DISPATCH_GAVE_UP_NOTE
    );
}

class ApplicationEventsStore extends BaseSingleton<ApplicationEventsStore> {
    public Subscribers: ApplicationSubmittedSubscriber[] = [];

    protected constructor() {
        super();
    }

    public static get Instance(): ApplicationEventsStore {
        return super.getInstance<ApplicationEventsStore>();
    }
}

type ClaimStepOutcome =
    | { Kind: 'Busy' }
    | { Kind: 'GaveUp' }
    | { Kind: 'Claimed'; ClaimID: string; Event: ApplicationSubmittedEvent };

/**
 * Pure orchestration for durable post-submission dispatch (`ApplicationEvents`).
 * Tested in memory by `ApplicationEvents.test.ts` and backed by `DatabaseEventsData` on the server.
 */
export class ApplicationEventsWorker {
    public constructor(
        private readonly data: ApplicationEventsData,
        private readonly subscribers: () => readonly ApplicationSubmittedSubscriber[],
        private readonly limits: { MaxAttempts: number; ClaimStaleAfterMinutes: number; StepLeaseSeconds: number },
        private readonly newClaimID: () => string,
        private readonly seams: ApplicationEventsSeams = {},
    ) {}

    /**
     * Claims, runs the subscribers and finishes one dispatch. `ownClaimID` names a dispatch that may be
     * resumed: a claim holding that same ID that is older than the step's lease (`StepLeaseSeconds`) is this
     * dispatch's own earlier attempt, which died before finishing (MJ runs a step again only once its lease
     * lapsed), so it is taken over instead of waiting out the stale window. A younger claim with the same ID is
     * a duplicate execution of the step still running, and any other live claim is another dispatch's: both
     * return `Busy` without counting an attempt.
     */
    public async Dispatch(applicationID: string, ownClaimID?: string): Promise<DispatchResult> {
        const claim = await this.claim(applicationID, ownClaimID);
        if (claim.Kind === 'Busy') return 'Busy';
        if (claim.Kind === 'GaveUp') return 'GaveUp';

        const failedNames = await this.runSubscribers(claim.Event);
        return this.finish(applicationID, claim.ClaimID, failedNames);
    }

    /**
     * The sweep. Once dispatch has switched to the durable step it is drain-only, with a safety net: it
     * dispatches applications submitted before the switch (whose submissions enqueued no step), and a later one
     * only when it was submitted more than `SAFETY_NET_GRACE_MINUTES` ago, is still owed, and no dispatch step
     * graph of it is still live — its step used its fast retries and failed, or a server still on the code before
     * the switch submitted it with no step. One attempt per pass, so the attempts the step left are spread out.
     */
    public async Redispatch(): Promise<number> {
        const switchedAt = await this.data.SwitchedAt();
        const candidates = await this.data.FindPendingRedispatch(
            this.staleBefore(),
            this.limits.MaxAttempts,
            this.seams.OnlyApplicationIDs ?? null,
            DrainCutoff(switchedAt, this.now()),
        );
        const rows = candidates.map((c) => ({ ID: c.ID, WrittenAt: c.SubmittedAt }));
        const later = PostSwitchIDs(rows, switchedAt);
        const live = later.length === 0 ? new Set<string>() : await this.data.LiveDispatchSteps(later);
        let processed = 0;
        for (const { ID: id } of DrainSelection(rows, switchedAt, live)) {
            const res = await this.Dispatch(id);
            if (res !== 'Busy') {
                processed++;
            }
        }
        return processed;
    }

    private now(): Date {
        return this.seams.Now?.() ?? new Date();
    }

    private staleBefore(): Date {
        return new Date(this.now().getTime() - this.limits.ClaimStaleAfterMinutes * 60_000);
    }

    private claim(applicationID: string, ownClaimID?: string): Promise<ClaimStepOutcome> {
        return this.data.UnderApplicationLock(applicationID, async (scope): Promise<ClaimStepOutcome> => {
            const current = await scope.Read();
            if (current == null || current.SubmittedAt == null || current.SubmissionDispatchedAt != null || current.IsHistorical === true) {
                return { Kind: 'Busy' };
            }
            const staleBefore = this.staleBefore();
            const leaseBefore = this.now().getTime() - this.limits.StepLeaseSeconds * 1000;
            // Only an own claim older than the step's lease is resumed: a younger one is a duplicate run of the step.
            const ownDeadClaim =
                ownClaimID != null &&
                current.SubmissionDispatchClaimID != null &&
                UUIDsEqual(current.SubmissionDispatchClaimID, ownClaimID) &&
                (current.SubmissionDispatchClaimedAt == null || current.SubmissionDispatchClaimedAt.getTime() < leaseBefore);
            if (
                !ownDeadClaim &&
                current.SubmissionDispatchClaimID != null &&
                current.SubmissionDispatchClaimedAt != null &&
                current.SubmissionDispatchClaimedAt.getTime() >= staleBefore.getTime()
            ) {
                return { Kind: 'Busy' };
            }
            if (current.SubmissionDispatchAttempts >= this.limits.MaxAttempts) {
                if (
                    current.SubmissionDispatchClaimID != null ||
                    current.SubmissionDispatchNote !== SUBMISSION_DISPATCH_GAVE_UP_NOTE
                ) {
                    await scope.Save({
                        SubmissionDispatchClaimID: null,
                        SubmissionDispatchClaimedAt: null,
                        SubmissionDispatchNote: SUBMISSION_DISPATCH_GAVE_UP_NOTE,
                    });
                }
                return { Kind: 'GaveUp' };
            }
            const claimID = ownClaimID ?? this.newClaimID();
            const claimedAt = this.now();
            await scope.Save({
                SubmissionDispatchClaimID: claimID,
                SubmissionDispatchClaimedAt: claimedAt,
                SubmissionDispatchAttempts: current.SubmissionDispatchAttempts + 1,
            });
            return {
                Kind: 'Claimed',
                ClaimID: claimID,
                Event: {
                    ApplicationID: current.ID,
                    SubjectID: current.SubjectID,
                    ProgramVersionID: current.ProgramVersionID,
                    SubmittedAt: current.SubmittedAt,
                },
            };
        });
    }

    private async runSubscribers(event: ApplicationSubmittedEvent): Promise<string[]> {
        const failed: string[] = [];
        const snapshot = [...this.subscribers()];
        for (const sub of snapshot) {
            try {
                await sub.Handler(event);
            } catch (err: unknown) {
                failed.push(sub.Name);
                const msg = err instanceof Error ? err.message : String(err);
                LogError(`ApplicationEvents: subscriber "${sub.Name}" failed for application ${event.ApplicationID}: ${msg}`);
            }
        }
        try {
            await this.seams.InHandler?.();
        } catch (err: unknown) {
            failed.push('Seams.InHandler');
            const msg = err instanceof Error ? err.message : String(err);
            LogError(`ApplicationEvents: seam InHandler failed for application ${event.ApplicationID}: ${msg}`);
        }
        return failed;
    }

    private finish(
        applicationID: string,
        claimID: string,
        failedNames: readonly string[],
    ): Promise<DispatchResult> {
        return this.data.UnderApplicationLock(applicationID, async (scope): Promise<DispatchResult> => {
            const current = await scope.Read();
            if (current == null || current.SubmissionDispatchClaimID == null || !UUIDsEqual(current.SubmissionDispatchClaimID, claimID)) {
                return 'Busy';
            }
            if (failedNames.length === 0) {
                await scope.Save({
                    SubmissionDispatchedAt: this.now(),
                    SubmissionDispatchClaimID: null,
                    SubmissionDispatchClaimedAt: null,
                });
                return 'Dispatched';
            }
            const patch: DispatchApplicationPatch = {
                SubmissionDispatchClaimID: null,
                SubmissionDispatchClaimedAt: null,
            };
            if (current.SubmissionDispatchAttempts >= this.limits.MaxAttempts) {
                patch.SubmissionDispatchNote = SUBMISSION_DISPATCH_GAVE_UP_NOTE;
            }
            await scope.Save(patch);
            return 'Failed';
        });
    }
}

function toDispatchRecord(entity: ApplicationEntity): DispatchApplicationRecord {
    return {
        ID: entity.ID,
        SubjectID: entity.SubjectID,
        ProgramVersionID: entity.ProgramVersionID,
        SubmittedAt: entity.SubmittedAt,
        SubmissionDispatchedAt: entity.SubmissionDispatchedAt,
        SubmissionDispatchClaimID: entity.SubmissionDispatchClaimID,
        SubmissionDispatchClaimedAt: entity.SubmissionDispatchClaimedAt,
        SubmissionDispatchAttempts: entity.SubmissionDispatchAttempts,
        SubmissionDispatchNote: entity.SubmissionDispatchNote,
        IsHistorical: Boolean(entity.IsHistorical),
    };
}

function applyDispatchPatch(entity: ApplicationEntity, patch: DispatchApplicationPatch): void {
    if (patch.SubmissionDispatchedAt !== undefined) entity.SubmissionDispatchedAt = patch.SubmissionDispatchedAt;
    if (patch.SubmissionDispatchClaimID !== undefined) entity.SubmissionDispatchClaimID = patch.SubmissionDispatchClaimID;
    if (patch.SubmissionDispatchClaimedAt !== undefined) entity.SubmissionDispatchClaimedAt = patch.SubmissionDispatchClaimedAt;
    if (patch.SubmissionDispatchAttempts !== undefined) entity.SubmissionDispatchAttempts = patch.SubmissionDispatchAttempts;
    if (patch.SubmissionDispatchNote !== undefined) entity.SubmissionDispatchNote = patch.SubmissionDispatchNote;
}

class DatabaseEventsData implements ApplicationEventsData {
    public UnderApplicationLock<T>(applicationID: string, work: (scope: DispatchLockScope) => Promise<T>): Promise<T> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get(PURPOSE);
                await AuthoringLock.ForApplication(applicationID, provider, system);
                let loaded: ApplicationEntity | null = null;
                return work({
                    Read: async () => {
                        if (!IsValidUUID(applicationID)) return null;
                        const entity = await provider.GetEntityObject<ApplicationEntity>(
                            CredentialingEntity.Application,
                            system,
                        );
                        loaded = (await entity.InnerLoad(CompositeKey.FromID(applicationID))) ? entity : null;
                        return loaded == null ? null : toDispatchRecord(loaded);
                    },
                    Save: async (patch) => {
                        if (loaded == null) {
                            throw new Error(`Application ${applicationID} was saved before it was read.`);
                        }
                        applyDispatchPatch(loaded, patch);
                        await scope.Save(loaded);
                    },
                });
            }),
        );
    }

    public SwitchedAt(): Promise<Date | null> {
        return CredentialingServices.InBackground(async (provider) => {
            const res = await RunView.FromMetadataProvider(provider).RunView<{ StartedAt: Date | string }>(
                {
                    EntityName: CredentialingEntity.SweepRun,
                    ExtraFilter: `StepName = N'${SUBMISSION_DISPATCH_SWITCH.StepName}' AND Slot = N'${SUBMISSION_DISPATCH_SWITCH.Slot}'`,
                    Fields: ['StartedAt'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                SystemUser.Get(PURPOSE),
            );
            if (!res.Success) {
                throw new Error(`Reading the submission dispatch switch failed: ${res.ErrorMessage ?? 'unknown error'}`);
            }
            const row = res.Results?.[0];
            return row == null ? null : new Date(row.StartedAt);
        });
    }

    public FindPendingRedispatch(
        staleBefore: Date,
        maxAttempts: number,
        onlyApplicationIDs: readonly string[] | null,
        submittedBefore: Date | null,
    ): Promise<RedispatchCandidate[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const staleIso = staleBefore.toISOString();
            let idFilter = '';
            if (onlyApplicationIDs != null) {
                if (onlyApplicationIDs.length === 0) return [];
                for (const id of onlyApplicationIDs) {
                    if (!IsValidUUID(id)) throw new Error(`Not a UUID: ${id}`);
                }
                idFilter = ` AND ID IN (${onlyApplicationIDs.map((id) => `'${id}'`).join(', ')})`;
            }
            const gaveUpNote = SUBMISSION_DISPATCH_GAVE_UP_NOTE.replace(/'/g, "''");
            // The rule of IsRedispatchCandidate: no live claim, and attempts left or (at the cap) the gave-up note not yet written.
            const filter =
                `SubmittedAt IS NOT NULL AND SubmissionDispatchedAt IS NULL AND IsHistorical = 0` +
                ` AND (SubmissionDispatchClaimID IS NULL OR SubmissionDispatchClaimedAt IS NULL OR SubmissionDispatchClaimedAt < '${staleIso}')` +
                ` AND (SubmissionDispatchAttempts < ${Math.trunc(maxAttempts)} OR SubmissionDispatchClaimID IS NOT NULL` +
                ` OR SubmissionDispatchNote IS NULL OR SubmissionDispatchNote <> N'${gaveUpNote}')` +
                (submittedBefore != null ? ` AND SubmittedAt < '${submittedBefore.toISOString()}'` : '') +
                idFilter;
            const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; SubmittedAt: Date | string }>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: filter,
                    Fields: ['ID', 'SubmittedAt'],
                    OrderBy: 'SubmittedAt ASC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                SystemUser.Get(PURPOSE),
            );
            if (!res.Success) {
                throw new Error(`Finding applications to redispatch failed: ${res.ErrorMessage ?? 'unknown error'}`);
            }
            return (res.Results ?? []).map((r) => ({ ID: r.ID, SubmittedAt: new Date(r.SubmittedAt) }));
        });
    }

    public LiveDispatchSteps(applicationIDs: readonly string[]): Promise<Set<string>> {
        return CredentialingServices.InBackground(async (provider) => {
            const byName = new Map(applicationIDs.map((id) => [DispatchWorkflowName(id).toLowerCase(), id.toLowerCase()]));
            const live = await LiveWork.Graphs([...byName.keys()], provider, SystemUser.Get(PURPOSE));
            return new Set([...live].map((name) => byName.get(name)).filter((id): id is string => id != null));
        });
    }
}

/** The workflow name of an application's dispatch step (the safety net looks for a live graph by it). */
export function DispatchWorkflowName(applicationID: string): string {
    return `Credentialing dispatch submission ${applicationID}`;
}

/** The durable step a submission enqueues. */
export const DISPATCH_SUBMISSION_ACTION = 'Credentialing: Dispatch Submission';

/** The `SweepRun` row whose `StartedAt` is when submission dispatch switched to the durable step. */
export const SUBMISSION_DISPATCH_SWITCH = { StepName: 'ApplicationEvents.Redispatch', Slot: 'SwitchedAt' } as const;

/**
 * Durable post-submission event dispatcher (plan Task 11, Decision 11).
 *
 * Subscribers register with {@link OnSubmitted} and must be idempotent per `ApplicationID`.
 * `Dispatch` claims the application row under `AuthoringLock.ForApplication` inside an isolated
 * background provider before running subscribers outside any transaction, then marks
 * `SubmissionDispatchedAt` (or clears the claim and records `SubmissionDispatchNote` after
 * `MaxAttempts`) under the lock again only if the claim is still its own.
 */
export class ApplicationEvents {
    public static readonly MaxAttempts = 5;
    public static readonly ClaimStaleAfterMinutes = 15;
    /**
     * How many times the dispatcher retries the step after a failure. MJ's backoff is about a second doubling, so
     * these run within seconds; they are fewer than `MaxAttempts - 1` so the sweep's safety net, one attempt per
     * pass, has attempts left to spread out over minutes.
     */
    public static readonly StepRetryCount = 2;
    /** The durable step's lease (MJ's `ClaimTTLSeconds` default): only a claim older than it is resumed by its own step. */
    public static readonly StepLeaseSeconds = 300;
    public static readonly Seams: ApplicationEventsSeams = {};

    /** Registers a named idempotent subscriber; re-registering the same name replaces the earlier handler. */
    public static OnSubmitted(name: string, handler: ApplicationSubmittedHandler): void {
        const store = ApplicationEventsStore.Instance;
        store.Subscribers = [...store.Subscribers.filter((s) => s.Name !== name), { Name: name, Handler: handler }];
    }

    /** Unregisters a named subscriber (used in tests). */
    public static OffSubmitted(name: string): void {
        const store = ApplicationEventsStore.Instance;
        store.Subscribers = store.Subscribers.filter((s) => s.Name !== name);
    }

    /**
     * Attempts one claimed dispatch of `applicationID`. `dispatchID` identifies a dispatch that may run more
     * than once (the durable step's retries carry the same one), so it resumes its own claim; see
     * {@link ApplicationEventsWorker.Dispatch}.
     */
    public static Dispatch(applicationID: string, dispatchID?: string): Promise<DispatchResult> {
        return ApplicationEvents.worker().Dispatch(applicationID, dispatchID);
    }

    /**
     * Enqueues the durable `Credentialing: Dispatch Submission` step inside the submitting operation's
     * transaction, so it commits or rolls back with the submission. The dispatcher retries a failed dispatch
     * with backoff; the step's `DispatchID` lets each retry resume the claim the previous attempt left.
     */
    public static EnqueueDispatch(scope: DurableEnqueueScope, applicationID: string): Promise<string | null> {
        return DurableSteps.Enqueue(
            scope,
            DISPATCH_SUBMISSION_ACTION,
            { ApplicationID: applicationID, DispatchID: randomUUID().toUpperCase() },
            {
                WorkflowName: DispatchWorkflowName(applicationID),
                Purpose: 'Dispatching an application submission',
                RetryCount: ApplicationEvents.StepRetryCount,
            },
        );
    }

    /**
     * Dispatches every submitted application whose dispatch has not succeeded and has no live claim,
     * including one at the attempt cap that has no gave-up note yet (so the note gets written).
     */
    public static Redispatch(): Promise<number> {
        return ApplicationEvents.worker().Redispatch();
    }

    private static worker(): ApplicationEventsWorker {
        return new ApplicationEventsWorker(
            new DatabaseEventsData(),
            () => ApplicationEventsStore.Instance.Subscribers,
            {
                MaxAttempts: ApplicationEvents.MaxAttempts,
                ClaimStaleAfterMinutes: ApplicationEvents.ClaimStaleAfterMinutes,
                StepLeaseSeconds: ApplicationEvents.StepLeaseSeconds,
            },
            () => randomUUID().toUpperCase(),
            ApplicationEvents.Seams,
        );
    }
}
