import { CompositeKey, LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { BaseSingleton, IsValidUUID } from '@memberjunction/global';
import {
    CredentialingEntity,
    FindCredentialingNotificationType,
    ParseNotificationTarget,
    type NotificationTarget,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingNotificationLogEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import {
    BindCatalogueRow,
    NOTIFICATION_TYPE_PREFIX,
    type NotificationContext,
    type NotificationEvent,
    type RecipientAudience,
    type RecipientSet,
} from './NotificationCatalogue.js';
import { OutboxSignal } from './OutboxSignal.js';
import { NotificationActionCompletion } from './NotificationActionCompletion.js';
import { CREDENTIALING_TOPICS, CredentialingWorkQueue } from '../queue/CredentialingWorkQueue.js';
import { LiveWork, SafetyNetCutoff, SafetyNetSelection } from '../queue/LiveWork.js';

export type { NotificationEvent, NotificationContext, RecipientAudience } from './NotificationCatalogue.js';

type NotificationLogEntity = mjBizAppsCredentialingNotificationLogEntity;

/** BizApps Committees' membership and term entities (the committee recipients). */
const MEMBERSHIPS_ENTITY = 'Committees: Memberships';
const TERMS_ENTITY = 'Committees: Terms';
/** BizApps Common's people: a committee seat names a person, and a person names its user. */
const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';

/** Application statuses at which the committee is notified (and has standing). */
const COMMITTEE_STAGES: ReadonlySet<string> = new Set(['Committee', 'Executive Sign-Off']);

/** The longest `LastError` the outbox keeps (its column width). */
const LAST_ERROR_LIMIT = 500;

/** A user ID row. */
interface UserRow {
    UserID: string;
}

/** A person's linked user. */
interface LinkedUserRow {
    LinkedUserID: string | null;
}

/** An existing outbox key. */
interface ExistingKeyRow {
    EventKey: string;
}

/** The application row the context reads. */
interface ContextApplicationRow {
    ID: string;
    SubjectID: string;
    Status: string;
    ProgramVersionID: string;
}

/** The subject row the context reads. */
interface ContextSubjectRow {
    DisplayName: string;
    AccreditingOrganizationID: string;
}

/** The version row the context reads. */
interface ContextVersionRow {
    Label: string;
    Program: string | null;
    CommitteeID: string | null;
}

/** An outbox row awaiting delivery. */
interface PendingRow {
    ID: string;
}

/** What a sweep pass does with one page: the rows it delivers, and the rows a live message still works. */
export interface NotificationPagePlan {
    Deliver: string[];
    /** Left out of this pass's later pages (their message delivers them). */
    Skip: string[];
}

/** Every row shape the reads of this class return. */
type NotificationReadRow = UserRow | LinkedUserRow | ExistingKeyRow | ContextApplicationRow | ContextSubjectRow | ContextVersionRow | PendingRow;

/** What a delivery seam may tell the outbox to do with the row it is about to send. */
export type DeliverySeamAnswer = 'Send' | 'Stop';

/** Test seams of the outbox. Every field is read when it is needed, so a check may set it at any time. */
export interface NotificationSeams {
    /**
     * Awaited after a row is claimed and before it is sent. `Stop` abandons the delivery pass at that
     * row with nothing stamped and nothing counted — what a server stopping between the commit and the
     * delivery leaves behind.
     */
    BeforeSend?: (eventKey: string) => Promise<DeliverySeamAnswer>;
    /** When set, `Deliver` sees only the rows addressed to these users (a check's own scratch users). */
    OnlyUserIDs?: readonly string[];
    /** The outbox's clock; the real time when unset. */
    Now?: () => Date;
    /** Rows one page reads; {@link Notifications.PageSize} when unset. */
    PageSize?: number;
    /** Rows one pass tries; {@link Notifications.PassRowBudget} when unset. */
    PassRowBudget?: number;
    /** Called with each page's row count after the page is read and before it is sent (a check counts the pages). */
    OnPage?: (rows: number) => void;
}

/** What one delivery pass did. */
export interface DeliveryCounts {
    Delivered: number;
    Failed: number;
}

/** Why a delivery pass ended. */
type PassEnd = 'Drained' | 'Budget' | 'Stopped';

/** Signals that a pass was abandoned by the `Stop` seam (never thrown past `Deliver`). */
class DeliveryStopped extends Error {
    public constructor() {
        super('Delivery stopped by the seam.');
    }
}

/** The process's delivery state, in a `BaseSingleton` so a second loaded copy of this module shares it. */
class DeliveryStore extends BaseSingleton<DeliveryStore> {
    public Running: Promise<DeliveryCounts> | null = null;
    public Again = false;
    public NudgeEnabled = false;

    protected constructor() {
        super();
    }

    public static get Instance(): DeliveryStore {
        return super.getInstance<DeliveryStore>();
    }
}

/**
 * The notification outbox (`NotificationLog`, plan Task 11, NFR-4.2).
 *
 * - {@link Queue}: inside the transaction of the write that caused the event, one outbox row per
 *   recipient and `EventKey` (the catalogue, `NotificationCatalogue.ts`, decides the recipients, the
 *   words, the target and the key). An existing key inserts nothing; the author is never a recipient.
 *   Each new row gets one delivery message on the `credentialing.notifications` topic in the same
 *   transaction. A notification is therefore owed, and its delivery queued, exactly when its cause commits.
 * - {@link DeliverOne}: the topic handler's work for one message. The row is claimed under a lock on its
 *   row after a re-read, sent through the registered `Notifier`, then stamped, in one short transaction.
 *   A failure stamps `Attempts` and `LastError`; after {@link MaxAttempts} the row stays undelivered and
 *   staff see it among the Pipeline's notices.
 * - {@link Deliver}: the sweep, a safety net behind the messages. It takes rows with `DeliveredAt` null
 *   and attempts left that were written more than `SAFETY_NET_GRACE_MINUTES` ago and that no live message
 *   names, newest first, a page of {@link PageSize} IDs at a time, and delivers each as `DeliverOne` does.
 *   One pass tries at most {@link PassRowBudget} rows and runs at most {@link PassTimeBudgetMs}; what is
 *   left waits for the next pass, so a backlog of any size is delivered in bounded memory
 *   (`docs/dev-instance.md`, "Delivering a backlog").
 *
 * A younger row, or one a live message names, is left to its message. `Deliver` runs from the app's sweep
 * (and from the post-commit nudge when {@link EnableDelivery} turned it on), so a message that ended with
 * its row still owed loses nothing. A stop between sending and stamping can deliver one notification
 * twice; that is accepted (at least once, `docs/dev-instance.md`). Delivery never fails or blocks the
 * write that caused it.
 */
export class Notifications {
    /** A row is tried this many times; then its `LastError` stays and it is not tried again. */
    public static readonly MaxAttempts = 5;
    /** The most owed rows one page reads (IDs only). */
    public static readonly PageSize = 50;
    /** The most rows one pass tries; the next pass continues with the rest. */
    public static readonly PassRowBudget = 2000;
    /** How long one pass may run before it stops at the end of a page. */
    public static readonly PassTimeBudgetMs = 120_000;
    /** Test seams (see {@link NotificationSeams}). */
    public static readonly Seams: NotificationSeams = {};

    /**
     * Inserts the outbox rows of `event` inside the caller's transaction (`scope`). An already-existing
     * `EventKey` inserts nothing, and the acting user is never a recipient.
     */
    public static async Queue(scope: OperationWriteScope, event: NotificationEvent): Promise<void> {
        const system = SystemUser.Get('Queueing credentialing notification outbox rows');
        const context = await Notifications.ReadContext(scope.Provider, event.ApplicationID, system);
        if (context == null) {
            return;
        }
        const row = BindCatalogueRow(event);
        const recipients = await Notifications.resolveRecipients(scope.Provider, row.Recipients, context, event.ActorUserID, system);
        if (recipients.length === 0) {
            return;
        }
        const items = recipients.map((r) => ({ UserID: r.UserID, Item: row.Item(context, r.UserID, r.Audience) }));

        const keyFilter = items.map((i) => `'${Notifications.quote(i.Item.EventKey)}'`).join(', ');
        const existing = await Notifications.read<ExistingKeyRow>(
            scope.Provider,
            system,
            { EntityName: CredentialingEntity.NotificationLog, ExtraFilter: `EventKey IN (${keyFilter})`, Fields: ['EventKey'] },
        );
        const existingKeys = new Set(existing.map((r) => r.EventKey.toLowerCase()));

        let inserted = 0;
        const published: { NotificationLogID: string; EventKey: string }[] = [];
        for (const { UserID, Item } of items) {
            if (existingKeys.has(Item.EventKey.toLowerCase())) {
                continue;
            }
            const log = await OperationSupport.NewRecord<NotificationLogEntity>(scope.Provider, CredentialingEntity.NotificationLog, system);
            log.EventKey = Item.EventKey;
            log.UserID = UserID;
            log.TypeName = Item.TypeName;
            log.Title = Item.Title.slice(0, 255);
            log.Body = Item.Body;
            log.Target = JSON.stringify(Item.Target);
            log.DeliveredAt = null;
            log.Attempts = 0;
            log.LastError = null;
            await scope.Save(log);
            existingKeys.add(Item.EventKey.toLowerCase());
            published.push({ NotificationLogID: log.ID, EventKey: Item.EventKey });
            inserted++;
        }
        // One delivery message per new row, in this transaction: the row and its message commit (or roll back)
        // together, and the EventKey dedupes a second publish of the same event.
        await CredentialingWorkQueue.Publish(
            scope.Provider,
            system,
            CREDENTIALING_TOPICS.Notifications,
            published.map((p) => ({ Payload: { NotificationLogID: p.NotificationLogID }, DeduplicationKey: p.EventKey })),
        );
        if (inserted > 0) {
            OutboxSignal.MarkQueued(scope.Provider);
        }
    }

    /**
     * Lets the post-commit hook start deliveries in this process. Called when the server starts its
     * background work (as the review queue's nudge); a process that never calls it (a check run)
     * delivers only through an explicit {@link Deliver} or the sweep.
     */
    public static EnableDelivery(): void {
        DeliveryStore.Instance.NudgeEnabled = true;
        OutboxSignal.OnCommitted(() => Notifications.Nudge());
    }

    /** Starts a delivery without waiting for it, when enabled and a notifier is registered; never throws. */
    public static Nudge(): void {
        try {
            if (!DeliveryStore.Instance.NudgeEnabled || !CredentialingServices.IsRegistered('Notifier') || !CredentialingServices.IsRegistered('Providers')) {
                return;
            }
            void Notifications.Deliver().catch((err: unknown) => LogError(`Notifications: a nudged delivery failed: ${Notifications.errorText(err)}`));
        } catch (err: unknown) {
            LogError(`Notifications: the nudge failed: ${Notifications.errorText(err)}`);
        }
    }

    /**
     * The safety-net sweep: delivers owed rows past the grace that no live message names, newest first, one
     * bounded pass at a time (see the class comment). Single-flight
     * per process: a call that arrives while a pass runs asks for one more pass and gets the running
     * one's promise.
     */
    public static Deliver(): Promise<DeliveryCounts> {
        const store = DeliveryStore.Instance;
        if (store.Running != null) {
            store.Again = true;
            return store.Running;
        }
        const run = Notifications.deliverLoop().finally(() => {
            store.Running = null;
        });
        store.Running = run;
        return run;
    }

    /**
     * The application an event is about, read as the system user on `provider` (inside the caller's
     * transaction, so it sees that transaction's own writes); null when it does not exist.
     */
    public static async ReadContext(provider: IMetadataProvider, applicationID: string, system: UserInfo): Promise<NotificationContext | null> {
        if (!IsValidUUID(applicationID)) {
            return null;
        }
        const id = `'${applicationID}'`;
        const applications = Notifications.view(CredentialingEntity.Application, provider);
        const [apps, subjects, versions] = (await RunView.FromMetadataProvider(provider).RunViews<NotificationReadRow>(
            [
                Notifications.simple(CredentialingEntity.Application, `ID = ${id}`, ['ID', 'SubjectID', 'Status', 'ProgramVersionID']),
                Notifications.simple(CredentialingEntity.Subject, `ID IN (SELECT a.SubjectID FROM ${applications} a WHERE a.ID = ${id})`, ['DisplayName', 'AccreditingOrganizationID']),
                Notifications.simple(
                    CredentialingEntity.ProgramVersion,
                    `ID IN (SELECT a.ProgramVersionID FROM ${applications} a WHERE a.ID = ${id})`,
                    ['Label', 'Program', 'CommitteeID'],
                ),
            ],
            system,
        )).map((r, i) => {
            if (!r.Success) {
                throw new Error(`Reading the notification context (${i}) failed: ${r.ErrorMessage ?? 'unknown error'}`);
            }
            return r.Results;
        });
        const app = apps[0] as ContextApplicationRow | undefined;
        const subject = subjects[0] as ContextSubjectRow | undefined;
        const version = versions[0] as ContextVersionRow | undefined;
        if (app == null || subject == null || version == null) {
            return null;
        }
        return {
            ApplicationID: app.ID,
            SubjectID: app.SubjectID,
            SubjectName: subject.DisplayName,
            ProgramName: version.Program ?? '',
            VersionLabel: version.Label,
            AccreditingOrganizationID: subject.AccreditingOrganizationID,
            ApplicationStatus: app.Status,
            CommitteeID: version.CommitteeID,
        };
    }

    /**
     * The recipients of `sets`, each once with the audience of the first set naming them, never the
     * actor. Reviewers and committee members who are contacts of the subject are never recipients.
     */
    private static async resolveRecipients(
        provider: IMetadataProvider,
        sets: readonly RecipientSet[],
        context: NotificationContext,
        actorUserID: string,
        system: UserInfo,
    ): Promise<{ UserID: string; Audience: RecipientAudience }[]> {
        const result: { UserID: string; Audience: RecipientAudience }[] = [];
        const seen = new Set<string>([actorUserID.trim().toLowerCase()]);
        const add = (userID: string | null | undefined, audience: RecipientAudience): void => {
            if (userID == null || !IsValidUUID(userID)) return;
            const key = userID.toLowerCase();
            if (seen.has(key)) return;
            seen.add(key);
            result.push({ UserID: userID, Audience: audience });
        };
        const subject = `'${context.SubjectID}'`;
        let contacts: Set<string> | null = null;
        const contactSet = async (): Promise<Set<string>> => {
            if (contacts == null) {
                const rows = await Notifications.read<UserRow>(provider, system, { EntityName: CredentialingEntity.SubjectContact, ExtraFilter: `SubjectID = ${subject}`, Fields: ['UserID'] });
                contacts = new Set(rows.map((r) => r.UserID.toLowerCase()));
            }
            return contacts;
        };
        for (const set of sets) {
            switch (set.Kind) {
                case 'SubjectContacts':
                    for (const id of await contactSet()) add(id, 'Applicant');
                    break;
                case 'OrganizationStaff': {
                    const rows = await Notifications.read<UserRow>(provider, system, {
                        EntityName: CredentialingEntity.OrganizationMembership,
                        ExtraFilter: `AccreditingOrganizationID = '${context.AccreditingOrganizationID}'`,
                        Fields: ['UserID'],
                    });
                    for (const r of rows) add(r.UserID, 'Staff');
                    break;
                }
                case 'AssignedReviewers': {
                    const rows = await Notifications.read<{ ReviewerUserID: string }>(provider, system, {
                        EntityName: CredentialingEntity.ReviewAssignment,
                        ExtraFilter: `ApplicationID = '${context.ApplicationID}' AND Status <> 'Withdrawn'`,
                        Fields: ['ReviewerUserID'],
                    });
                    const conflicted = await contactSet();
                    for (const r of rows) {
                        if (!conflicted.has(r.ReviewerUserID.toLowerCase())) add(r.ReviewerUserID, 'Reviewer');
                    }
                    break;
                }
                case 'CommitteeMembers': {
                    if (!COMMITTEE_STAGES.has(context.ApplicationStatus) || context.CommitteeID == null) break;
                    const conflicted = await contactSet();
                    for (const id of await Notifications.committeeUserIDs(provider, context.CommitteeID, system)) {
                        if (!conflicted.has(id.toLowerCase())) add(id, 'Committee');
                    }
                    break;
                }
                case 'Users':
                    for (const u of set.Users) add(u.UserID, u.Audience);
                    break;
            }
        }
        return result;
    }

    /** The users of the active members of `committeeID`, read as the system user (as `ReviewAccess.IsCommitteeMember` decides membership). */
    private static async committeeUserIDs(provider: IMetadataProvider, committeeID: string, system: UserInfo): Promise<string[]> {
        if (provider.EntityByName(MEMBERSHIPS_ENTITY) == null || provider.EntityByName(TERMS_ENTITY) == null || !IsValidUUID(committeeID)) {
            return [];
        }
        const memberships = Notifications.view(MEMBERSHIPS_ENTITY, provider);
        const terms = Notifications.view(TERMS_ENTITY, provider);
        const rows = await Notifications.read<LinkedUserRow>(provider, system, {
            EntityName: PEOPLE_ENTITY,
            ExtraFilter:
                `LinkedUserID IS NOT NULL AND ID IN (SELECT m.PersonID FROM ${memberships} m WHERE m.Status = 'Active' ` +
                `AND (m.EndDate IS NULL OR m.EndDate >= CAST(GETUTCDATE() AS DATE)) ` +
                `AND m.TermID IN (SELECT t.ID FROM ${terms} t WHERE t.ParentID = '${committeeID}' AND t.Status = 'Active'))`,
            Fields: ['LinkedUserID'],
        });
        return rows.map((r) => r.LinkedUserID).filter((id): id is string => id != null);
    }

    private static async deliverLoop(): Promise<DeliveryCounts> {
        const store = DeliveryStore.Instance;
        const total: DeliveryCounts = { Delivered: 0, Failed: 0 };
        try {
            for (;;) {
                store.Again = false;
                const pass = await Notifications.deliverPass();
                total.Delivered += pass.Counts.Delivered;
                total.Failed += pass.Counts.Failed;
                if (pass.End === 'Stopped' || !store.Again) {
                    return total;
                }
            }
        } catch (err: unknown) {
            LogError(`Notifications: the delivery stopped: ${Notifications.errorText(err)}`);
            return total;
        }
    }

    /**
     * One pass over the owed rows past the safety net's grace, newest first, a page at a time: each page reads at most
     * {@link PageSize} IDs on a provider of its own (released before the page is sent). A row this
     * pass delivered, or found delivered or out of attempts, leaves the owed filter by itself; only a
     * row that failed or threw is left out of the next pages by ID, so it waits for the next pass and
     * the page read stays the same query (one RunView fingerprint) while nothing fails. The pass ends
     * when nothing is owed, after {@link PassRowBudget} rows, or once {@link PassTimeBudgetMs} has
     * passed. Nothing of a page is kept once the next is read.
     */
    private static async deliverPass(): Promise<{ Counts: DeliveryCounts; End: PassEnd }> {
        const counts: DeliveryCounts = { Delivered: 0, Failed: 0 };
        if (!CredentialingServices.IsRegistered('Notifier')) {
            return { Counts: counts, End: 'Drained' };
        }
        const seams = Notifications.Seams;
        const pageSize = Math.max(1, seams.PageSize ?? Notifications.PageSize);
        const budget = Math.max(1, seams.PassRowBudget ?? Notifications.PassRowBudget);
        const deadline = Date.now() + Notifications.PassTimeBudgetMs;
        /** Rows tried this pass that are still owed (failed or threw), and rows a live message still works. */
        const stillOwed: string[] = [];
        let tried = 0;
        const cutoff = SafetyNetCutoff(Notifications.now());
        try {
            while (tried < budget) {
                if (Date.now() >= deadline) {
                    return { Counts: counts, End: 'Budget' };
                }
                const owed = await Notifications.readPage(Math.min(pageSize, budget - tried), stillOwed, cutoff);
                if (owed.length === 0) {
                    return { Counts: counts, End: 'Drained' };
                }
                seams.OnPage?.(owed.length);
                const plan = Notifications.PlanPage(owed, await Notifications.liveMessages(owed));
                stillOwed.push(...plan.Skip);
                for (const id of plan.Deliver) {
                    tried++;
                    try {
                        const outcome = await Notifications.deliverOne(id);
                        if (outcome === 'Delivered') {
                            counts.Delivered++;
                        } else if (outcome === 'Failed') {
                            counts.Failed++;
                            stillOwed.push(id);
                        }
                    } catch (err: unknown) {
                        if (err instanceof DeliveryStopped) {
                            return { Counts: counts, End: 'Stopped' };
                        }
                        stillOwed.push(id);
                        LogError(`Notifications: delivering ${id} failed: ${Notifications.errorText(err)}`);
                    }
                }
                Notifications.releaseNotifier();
            }
            return { Counts: counts, End: 'Budget' };
        } finally {
            Notifications.releaseNotifier();
        }
    }

    /**
     * The safety net over one page of owed rows (`owed`, their IDs; the page holds only rows past the safety net's
     * grace): a row no live message names is delivered, because its message ended with the row still owed. A row a
     * live message names is skipped for the rest of the pass.
     */
    public static PlanPage(owed: readonly string[], live: ReadonlySet<string>): NotificationPagePlan {
        const deliver = SafetyNetSelection(owed.map((id) => ({ ID: id })), live).map((row) => row.ID);
        const kept = new Set(deliver);
        return { Deliver: deliver, Skip: owed.filter((id) => !kept.has(id)) };
    }

    private static liveMessages(ids: readonly string[]): Promise<Set<string>> {
        return CredentialingServices.InBackground((provider) =>
            LiveWork.Messages(CREDENTIALING_TOPICS.Notifications, 'NotificationLogID', ids, provider, SystemUser.Get('Looking for live notification messages')),
        );
    }

    /** The IDs of at most `size` owed rows written before `cutoff` (`SafetyNetCutoff`), newest first, leaving out `exclude`; read on a provider of its own. */
    private static readPage(size: number, exclude: readonly string[], cutoff: Date): Promise<string[]> {
        const notIn = exclude.length === 0 ? '' : ` AND ID NOT IN (${exclude.map((id) => `'${id}'`).join(', ')})`;
        const before = ` AND __mj_CreatedAt < '${cutoff.toISOString()}'`;
        return CredentialingServices.InBackground(async (provider) => {
            const result = await RunView.FromMetadataProvider(provider).RunView<PendingRow>(
                {
                    EntityName: CredentialingEntity.NotificationLog,
                    ExtraFilter: `DeliveredAt IS NULL AND Attempts < ${Notifications.MaxAttempts}${Notifications.userClause()}${before}${notIn}`,
                    Fields: ['ID'],
                    OrderBy: '__mj_CreatedAt DESC, ID',
                    MaxRows: size,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                SystemUser.Get('Reading owed notifications'),
            );
            if (!result.Success) {
                throw new Error(`Reading owed notifications failed: ${result.ErrorMessage ?? 'unknown error'}`);
            }
            return (result.Results ?? []).map((r) => r.ID);
        });
    }

    /** Lets the notifier drop what it holds of the notifications it sent (never throws). */
    private static releaseNotifier(): void {
        try {
            CredentialingServices.Notifier.Release?.();
        } catch (err: unknown) {
            LogError(`Notifications: releasing the notifier failed: ${Notifications.errorText(err)}`);
        }
    }

    /**
     * Claims one row under the lock on it, re-reads it, sends it and stamps it, in one transaction on a
     * provider of its own. A row another delivery stamped meanwhile is skipped.
     */
    /**
     * The `credentialing.notifications` handler's work: delivers one row under its lock, only if it is not yet
     * delivered and has attempts left, and records the attempt. `Failed` means the send failed and the row is
     * still owed, so the message is retried.
     */
    public static DeliverOne(notificationID: string): Promise<'Delivered' | 'Failed' | 'Skipped'> {
        return Notifications.deliverOne(notificationID);
    }

    private static deliverOne(notificationID: string): Promise<'Delivered' | 'Failed' | 'Skipped'> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = SystemUser.Get('Delivering a credentialing notification');
            const delivery = await OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForNotification(notificationID, provider, system);
                const log = await provider.GetEntityObject<NotificationLogEntity>(CredentialingEntity.NotificationLog, system);
                if (!(await log.InnerLoad(CompositeKey.FromID(notificationID)))) {
                    return { Outcome: 'Skipped' as const, RecheckAfterCommit: null };
                }
                if (log.DeliveredAt != null || log.Attempts >= Notifications.MaxAttempts) {
                    return { Outcome: 'Skipped' as const, RecheckAfterCommit: null };
                }
                const answer = (await Notifications.Seams.BeforeSend?.(log.EventKey)) ?? 'Send';
                if (answer === 'Stop') {
                    throw new DeliveryStopped();
                }
                const target: NotificationTarget = ParseNotificationTarget(log.Target) ?? { Screen: 'My Applications' };
                const fullTypeName = `${NOTIFICATION_TYPE_PREFIX}${log.TypeName}`;
                const descriptor = FindCredentialingNotificationType(fullTypeName);
                const sentAsActionNeeded =
                    descriptor?.DefaultNeedsAction === true &&
                    !(await NotificationActionCompletion.IsCauseAlreadyResolved(
                        fullTypeName,
                        target,
                        log.UserID,
                        provider,
                        system,
                    ));
                let error: string | null = null;
                try {
                    const sendOptions =
                        descriptor != null
                            ? {
                                  Priority: descriptor.DefaultPriority,
                                  NeedsAction: sentAsActionNeeded,
                              }
                            : undefined;
                    if (sendOptions != null) {
                        await CredentialingServices.Notifier.Send(log.UserID, fullTypeName, log.Title, log.Body, target, sendOptions);
                    } else {
                        await CredentialingServices.Notifier.Send(log.UserID, fullTypeName, log.Title, log.Body, target);
                    }
                } catch (err: unknown) {
                    error = Notifications.errorText(err);
                }
                log.Attempts = log.Attempts + 1;
                if (error == null) {
                    log.DeliveredAt = Notifications.now();
                    log.LastError = null;
                } else {
                    log.LastError = error.slice(0, LAST_ERROR_LIMIT);
                }
                await scope.Save(log);
                return {
                    Outcome: error == null ? ('Delivered' as const) : ('Failed' as const),
                    RecheckAfterCommit:
                        error == null && sentAsActionNeeded
                            ? { FullTypeName: fullTypeName, Target: target, UserID: log.UserID }
                            : null,
                };
            });

            // Close the narrow race where the domain cause resolved between pre-Send check and Send insert:
            // re-check post-commit and stamp ActionCompletedAt immediately if now resolved.
            if (delivery.RecheckAfterCommit != null) {
                const { FullTypeName, Target, UserID } = delivery.RecheckAfterCommit;
                const resolvedDuringSend = await NotificationActionCompletion.IsCauseAlreadyResolved(
                    FullTypeName,
                    Target,
                    UserID,
                    provider,
                    system,
                );
                const recordId = Target.ApplicationID ?? Target.CredentialID;
                if (resolvedDuringSend && recordId != null) {
                    await NotificationActionCompletion.StampCompleted({
                        ResourceRecordID: recordId,
                        NotificationTypeNames: [FullTypeName],
                        UserID,
                        Provider: provider,
                        ContextUser: system,
                    });
                }
            }

            return delivery.Outcome;
        });
    }

    private static now(): Date {
        return Notifications.Seams.Now?.() ?? new Date();
    }

    private static userClause(): string {
        const only = Notifications.Seams.OnlyUserIDs;
        if (only == null) {
            return '';
        }
        const ids = only.filter((id) => IsValidUUID(id));
        return ids.length === 0 ? ' AND 1 = 0' : ` AND UserID IN (${ids.map((id) => `'${id}'`).join(', ')})`;
    }

    private static async read<T extends NotificationReadRow | { ReviewerUserID: string }>(provider: IMetadataProvider, user: UserInfo, params: RunViewParams): Promise<T[]> {
        const result = await RunView.FromMetadataProvider(provider).RunView<T>({ ...params, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true }, user);
        if (!result.Success) {
            throw new Error(`Reading ${params.EntityName} for notifications failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return result.Results ?? [];
    }

    private static simple(entityName: string, filter: string, fields: string[]): RunViewParams {
        return { EntityName: entityName, ExtraFilter: filter, Fields: fields, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true };
    }

    /** The qualified base view of an entity, from the provider's metadata. */
    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`Notifications need the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }

    private static quote(value: string): string {
        return value.replace(/'/g, "''");
    }

    private static errorText(err: unknown): string {
        return err instanceof Error ? err.message : String(err);
    }
}
