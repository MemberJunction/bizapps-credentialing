import { createHash } from 'node:crypto';
import { CompositeKey, LogError, RunView, type BaseEntity, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialRules,
    CycleRules,
    DecisionRules,
    FollowUpRules,
    NOT_FOUND_REASON,
    type ApplicationKind,
    type ApplicationStatus,
    type CredentialStatus,
    type DecisionOutcome,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialScopeEntity,
    mjBizAppsCredentialingCredentialStatusChangeEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramOutcomeEntity,
    mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps, HookTriggers } from '../hooks/HookTriggers.js';
import { DrainSelection, LiveWork, PostSwitchIDs } from '../queue/LiveWork.js';
import { StageGates } from '../hooks/StageGates.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { RequireRule } from '../operations/ResponseWorkspaceHelper.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { RenewalCycles } from '../renewal/RenewalCycles.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { CredentialNumbers } from './CredentialNumbers.js';
import { MintVerificationToken } from './CredentialSupport.js';
import { FormatLetterDate } from './DecisionSupport.js';

type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type CredentialEntity = mjBizAppsCredentialingCredentialEntity;
type CycleEntity = mjBizAppsCredentialingCycleEntity;

/** Object prefix of stored decision letters: never listed by the evidence orphan pass (`EVIDENCE_OBJECT_PREFIX`). */
export const LETTER_OBJECT_PREFIX = 'credentialing-letters/';
/** A signed decision whose letter is still missing this long after signature is completed by the sweep. */
export const LETTER_COMPLETION_DELAY_MINUTES = 10;

/** The durable step a signing enqueues to make sure its letter is stored. */
export const COMPLETE_LETTER_ACTION = 'Credentialing: Complete Letter';

/** The `SweepRun` row whose `StartedAt` is when letter completion switched to the durable step. */
export const LETTER_COMPLETION_SWITCH = { StepName: 'SignAndIssue.CompleteLetters', Slot: 'SwitchedAt' } as const;
/**
 * How many times the dispatcher retries the letter step after a failure. MJ's backoff is about a second doubling,
 * so these cover a store or renderer that is down for seconds; a longer outage is left to the sweep's safety net.
 */
export const LETTER_STEP_RETRY_COUNT = 4;

/** The workflow name of a decision's letter step (the safety net looks for a live graph by it). */
export function LetterWorkflowName(decisionID: string): string {
    return `Credentialing complete letter ${decisionID}`;
}

/** A letter file no decision names is removed once it is this old. */
export const LETTER_ORPHAN_AGE_MINUTES = 24 * 60;

/** Refusal when a version that requires executive sign-off is recorded by staff. */
export const REQUIRES_EXECUTIVE_REASON = 'This program version requires executive sign-off. Send the decision to the executive.';
/** Refusal when a first application is approved for a subject that already holds a current credential of the program. */
export const ALREADY_CREDENTIALED_REASON = 'This applicant already holds a current credential for this program.';
/** Reason recorded on the status change of an expired credential reinstated by its renewal. */
export const RENEWAL_APPROVED_REASON = 'Renewal approved.';

/** `Sign`: the active signatory of a version with executive approval. `Record`: staff, on a version without it. */
export type SignMode = 'Sign' | 'Record';

/** Who signs: the signed-in user and the path they sign by. Name and title are stamped by the server. */
export interface SignAndIssueSigner {
    User: UserInfo;
    Mode: SignMode;
}

/** What signing produced. */
export interface SignAndIssueResult {
    DecisionID: string;
    CredentialID: string | null;
    CredentialNumber: string | null;
}

/** Deterministic seams for the checks (all unset in production). */
export interface SignAndIssueSeams {
    /** The clock signing and letter completion read. */
    Now?: () => Date;
    /** Inside the signing transaction, after its locks and fresh reads, before any write. */
    AfterLocks?: () => Promise<void>;
    /** After the signing transaction committed, before the letter is rendered (a stop there). */
    AfterCommitBeforeLetter?: () => Promise<void>;
    /** After a letter file was stored, before it is recorded on the decision. */
    AfterPutLetter?: (fileID: string) => Promise<void>;
    /** Stands in for the letter-completion switch marker (checks only): decisions signed before it are the drain's. */
    LetterSwitchedAt?: () => Date;
    /** Limits `CompleteLetters` to these decisions (checks only). */
    OnlyDecisionIDs?: readonly string[];
    /**
     * Stands in for the live Complete Letter step lookup (checks only): a check that holds back the steps it enqueues
     * (so the server's dispatcher never runs them) reports the held ones as the live graphs they are on a server.
     */
    LiveLetterSteps?: (decisionIDs: readonly string[]) => Promise<Set<string>>;
}

/** What a signed decision's outcome does to credentials and cycles. */
export type IssuePlan =
    | { Kind: 'Issue' }
    | { Kind: 'Renew'; NewStatus: CredentialStatus; RecordStatusChange: boolean; Reason: string | null }
    | { Kind: 'CloseCycle' }
    | { Kind: 'Nothing' }
    | { Kind: 'Refuse'; Reason: string };

/** The steps one letter completion takes; the database and store implement them, tests fake them. */
export interface LetterSteps {
    /** Whether the decision still has no letter recorded. */
    Needed(): Promise<boolean>;
    Render(): Promise<Buffer>;
    Put(bytes: Buffer): Promise<string>;
    AfterPut(fileID: string): Promise<void>;
    /** Records the file on the decision only while both letter columns are still empty; false when another writer got there first. */
    Record(fileID: string, hash: string): Promise<boolean>;
    Remove(fileID: string): Promise<void>;
}

/** How one letter completion ended. */
export type LetterOutcome = 'Recorded' | 'AlreadyRecorded';

/** A decision awaiting its letter, with when it was signed. */
export interface PendingLetter {
    ID: string;
    SignedAt: Date;
}

/** What the letter sweep reads and does; the database implements it, the unit tests fake it. */
export interface LetterSweepData {
    /** The letter-completion switch marker's time, or null before its migration. */
    SwitchedAt(): Promise<Date | null>;
    /** Signed, not imported decisions with no letter, signed before `signedBefore`. */
    Pending(signedBefore: Date): Promise<PendingLetter[]>;
    /** The lower-cased IDs among `decisionIDs` whose letter step still has a graph that has not ended. */
    LiveSteps(decisionIDs: readonly string[]): Promise<Set<string>>;
    /** One letter completion (`StoreLetter`). */
    Store(decisionID: string): Promise<LetterOutcome>;
    /** Removes letter files older than `olderThan` that no decision names. */
    RemoveOrphans(olderThan: Date): Promise<void>;
}

/** A letter file a decision names. */
interface LetterFileRow {
    LetterFileID: string;
}

/** An application's cycle reference. */
interface ApplicationCycleRow {
    ID: string;
    SubjectID: string;
    CycleID: string | null;
}

/** A cycle's credential reference. */
interface CycleCredentialRow {
    CredentialID: string;
}

/** A credential's ID. */
interface IDRow {
    ID: string;
}

/** The rows a signing transaction works on, fresh under its locks. */
interface SigningContext {
    Decision: DecisionEntity;
    Outcome: DecisionOutcome;
    Standing: Standing;
    Application: ApplicationEntity;
    Version: mjBizAppsCredentialingProgramVersionEntity;
    Program: mjBizAppsCredentialingProgramEntity;
    SignerName: string;
    SignerTitle: string;
    Cycle: CycleEntity | null;
    Credential: CredentialEntity | null;
}

/** What `Run` read before taking any lock: which locks it needs. */
interface LockPlan {
    ApplicationID: string;
    SubjectID: string;
    CycleID: string | null;
    CredentialID: string | null;
}

/** The letter's inputs, read as the system user. */
interface LetterSource {
    Text: string;
    OrganizationName: string;
    SignerName: string;
    SignerTitle: string;
    SignedAt: Date;
}

/**
 * Signing and issuing (FR-11.5, FR-12.1–12.5, BR-9, BR-10; review plan Task 14).
 *
 * {@link Run} is one transaction under the subject lock, the application lock and, for a renewal, the
 * credential lock (Task 3's order), on fresh reads: the signer's standing and the decision rule, the
 * decision `Signed` with the server's signer, name, title and time, the application `Decided` with a
 * stage change, the `Decision issued` notifications, and the credential issued or renewed with its
 * cycles. After the commit the letter is rendered once from `LetterText` and stored under
 * {@link LETTER_OBJECT_PREFIX}; it is recorded on the decision only while the decision names none, so a
 * second writer removes the file it stored. {@link CompleteLetters} (a sweep step) finishes any letter a
 * stop left missing and removes letter files no decision names once they are a day old.
 */
export class SignAndIssue {
    public static readonly Seams: SignAndIssueSeams = {};

    /** The clock signing reads (UTC). */
    public static Now(): Date {
        return SignAndIssue.Seams.Now?.() ?? new Date();
    }

    /**
     * Signs (or records) the decision `decisionID` in one transaction on `provider`, writing as `writer`
     * (the system user for a signatory, who holds no entity permission; the staff member for `Record`),
     * then stores its letter. A refusal throws as an operation refusal; a letter that could not be
     * stored is logged and left to {@link CompleteLetters}.
     */
    public static async Run(decisionID: string, signer: SignAndIssueSigner, provider: IMetadataProvider, writer: UserInfo): Promise<SignAndIssueResult> {
        const plan = await SignAndIssue.lockPlan(decisionID, provider);
        // Standing first, before any lock: a caller with none takes no lock on someone else's application.
        ReviewAccess.Require(await ReviewAccess.Application(plan.ApplicationID, provider, signer.User), signer.Mode === 'Sign' ? 'Signatory' : 'Staff');
        const result = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(plan.SubjectID, provider, writer);
            await AuthoringLock.ForApplication(plan.ApplicationID, provider, writer);
            if (plan.CredentialID != null) {
                await AuthoringLock.ForCredential(plan.CredentialID, provider, writer);
            }
            const context = await SignAndIssue.freshContext(decisionID, plan, signer, provider, writer);
            await SignAndIssue.Seams.AfterLocks?.();
            const written = await SignAndIssue.write(scope, context, signer, provider, writer);
            // Committed with the signature: the letter is stored even if this process stops before the attempt
            // below. Both store through StoreLetter, which records one letter and removes a second writer's file.
            await DurableSteps.Enqueue(scope, COMPLETE_LETTER_ACTION, { DecisionID: decisionID }, {
                WorkflowName: LetterWorkflowName(decisionID),
                Purpose: 'Completing a signed decision letter',
                RetryCount: LETTER_STEP_RETRY_COUNT,
            });
            return written;
        });
        await SignAndIssue.letterAfterCommit(decisionID);
        return result;
    }

    /**
     * The durable `Credentialing: Complete Letter` step's work: stores `decisionID`'s letter unless it already
     * has one. A failure throws, so the dispatcher retries the step.
     */
    public static CompleteLetter(decisionID: string): Promise<LetterOutcome> {
        return SignAndIssue.StoreLetter(SignAndIssue.databaseLetterSteps(decisionID));
    }

    /**
     * The sweep, drain-only once letter completion switched to the durable step, with a safety net: stores the
     * letter of every decision signed more than {@link LETTER_COMPLETION_DELAY_MINUTES} ago that still has none
     * and was either signed before the switch (its signing enqueued no step) or has no letter step graph still
     * live — its step used its retries and failed, or a server still on the code before the switch signed it with
     * no step. Then removes letter files older than {@link LETTER_ORPHAN_AGE_MINUTES} that no decision names.
     * Returns how many letters it recorded.
     */
    public static CompleteLetters(): Promise<number> {
        return SignAndIssue.CompleteLettersWith(SignAndIssue.databaseLetterSweep());
    }

    /** {@link CompleteLetters} over `data`. */
    public static async CompleteLettersWith(data: LetterSweepData): Promise<number> {
        const now = SignAndIssue.Now();
        const delayed = new Date(now.getTime() - LETTER_COMPLETION_DELAY_MINUTES * 60_000);
        const switchedAt = await data.SwitchedAt();
        const rows = (await data.Pending(delayed)).map((p) => ({ ID: p.ID, WrittenAt: p.SignedAt }));
        const later = PostSwitchIDs(rows, switchedAt);
        const live = later.length === 0 ? new Set<string>() : await data.LiveSteps(later);
        let recorded = 0;
        for (const { ID: decisionID } of DrainSelection(rows, switchedAt, live)) {
            try {
                if ((await data.Store(decisionID)) === 'Recorded') {
                    recorded++;
                }
            } catch (err: unknown) {
                LogError(`SignAndIssue: completing the letter of decision ${decisionID} failed: ${SignAndIssue.errorText(err)}`);
            }
        }
        await data.RemoveOrphans(new Date(now.getTime() - LETTER_ORPHAN_AGE_MINUTES * 60_000));
        return recorded;
    }

    /** The IDs among `candidateIDs` that a decision names as its letter (lower-cased), read as the system user. */
    public static ReferencedLetterFileIDs(candidateIDs: readonly string[]): Promise<Set<string>> {
        const valid = candidateIDs.filter((id) => IsValidUUID(id));
        if (valid.length === 0) {
            return Promise.resolve(new Set<string>());
        }
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await SignAndIssue.read<LetterFileRow>(provider, CredentialingEntity.Decision, `LetterFileID IN (${valid.map((id) => `'${id}'`).join(', ')})`, ['LetterFileID']);
            return new Set(rows.map((r) => r.LetterFileID.toLowerCase()));
        });
    }

    /** What the outcome of a signed decision does: issue, renew, close the renewal's cycle, nothing, or refuse. */
    public static PlanIssue(input: {
        Outcome: DecisionOutcome;
        IsRenewal: boolean;
        CredentialStatus: CredentialStatus | null;
        Kind?: ApplicationKind;
    }): IssuePlan {
        if (input.Kind != null && FollowUpRules.IsFollowUpKind(input.Kind)) {
            return { Kind: 'Nothing' };
        }
        if (!input.IsRenewal) {
            return input.Outcome === 'Approved' ? { Kind: 'Issue' } : { Kind: 'Nothing' };
        }
        if (input.CredentialStatus == null) {
            return { Kind: 'Refuse', Reason: NOT_FOUND_REASON };
        }
        if (input.Outcome !== 'Approved') {
            return { Kind: 'CloseCycle' };
        }
        const renewal = CredentialRules.OnRenewalApproved(input.CredentialStatus);
        if (!renewal.Allowed) {
            return { Kind: 'Refuse', Reason: renewal.Reason };
        }
        return { Kind: 'Renew', NewStatus: renewal.NewStatus, RecordStatusChange: renewal.RecordStatusChange, Reason: renewal.Reason };
    }

    /**
     * One letter completion: nothing when a letter is already recorded; otherwise render, store, and
     * record only while the decision names no letter — when another writer recorded one first, the file
     * just stored is removed, so exactly one file is kept.
     */
    public static async StoreLetter(steps: LetterSteps): Promise<LetterOutcome> {
        if (!(await steps.Needed())) {
            return 'AlreadyRecorded';
        }
        const bytes = await steps.Render();
        const fileID = await steps.Put(bytes);
        await steps.AfterPut(fileID);
        if (await steps.Record(fileID, SignAndIssue.Hash(bytes))) {
            return 'Recorded';
        }
        await steps.Remove(fileID);
        return 'AlreadyRecorded';
    }

    /** The SHA-256 of a letter's bytes, lower-case hex (64 characters, `Decision.LetterHash`). */
    public static Hash(bytes: Buffer): string {
        return createHash('sha256').update(bytes).digest('hex');
    }

    // ─── The transaction ──────────────────────────────────────────────────────

    /** Reads, without a lock, the application, subject and (for a renewal) credential the transaction must lock. */
    private static async lockPlan(decisionID: string, provider: IMetadataProvider): Promise<LockPlan> {
        if (decisionID == null || !IsValidUUID(decisionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const decisions = await SignAndIssue.read<{ ApplicationID: string }>(provider, CredentialingEntity.Decision, `ID = '${decisionID}'`, ['ApplicationID']);
        const applicationID = decisions[0]?.ApplicationID;
        if (applicationID == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const [application] = await SignAndIssue.read<ApplicationCycleRow>(provider, CredentialingEntity.Application, `ID = '${applicationID}'`, ['ID', 'SubjectID', 'CycleID']);
        if (application == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        let credentialID: string | null = null;
        if (application.CycleID != null) {
            const [cycle] = await SignAndIssue.read<CycleCredentialRow>(provider, CredentialingEntity.Cycle, `ID = '${application.CycleID}'`, ['CredentialID']);
            credentialID = cycle?.CredentialID ?? null;
        }
        return { ApplicationID: application.ID, SubjectID: application.SubjectID, CycleID: application.CycleID, CredentialID: credentialID };
    }

    /** The signer's standing and every row the write needs, read fresh under the locks; refuses when the rules do. */
    private static async freshContext(decisionID: string, plan: LockPlan, signer: SignAndIssueSigner, provider: IMetadataProvider, writer: UserInfo): Promise<SigningContext> {
        const access = await ReviewAccess.Application(plan.ApplicationID, provider, signer.User);
        const standing = ReviewAccess.Require(access, signer.Mode === 'Sign' ? 'Signatory' : 'Staff');
        const decision = await SignAndIssue.load<DecisionEntity>(provider, CredentialingEntity.Decision, decisionID, writer);
        const application = await SignAndIssue.load<ApplicationEntity>(provider, CredentialingEntity.Application, plan.ApplicationID, writer);
        if (application.IsHistorical || decision.IsImported) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }
        if (signer.Mode === 'Sign') {
            RequireRule(DecisionRules.CanSign({ DecisionStatus: decision.Status, ApplicationStatus: application.Status, IsActiveSignatory: standing.Audience === 'Signatory' }));
        } else {
            await SignAndIssue.requireRecordable(decision, application, provider, writer);
        }
        const gateCheck = await StageGates.Check(application.ID, application.ProgramVersionID, application.Status, provider, writer);
        if ('Reason' in gateCheck) {
            OperationSupport.Refuse(gateCheck.Reason);
        }
        const outcome = decision.Outcome;
        if (outcome == null) {
            OperationSupport.Refuse('Choose an outcome for this decision.');
        }
        let standingFromOutcome: Standing = 'Full';
        if (decision.ProgramOutcomeID != null && IsValidUUID(decision.ProgramOutcomeID)) {
            const [po] = await SignAndIssue.read<Pick<mjBizAppsCredentialingProgramOutcomeEntity, 'Standing'>>(
                provider,
                CredentialingEntity.ProgramOutcome,
                `ID = '${decision.ProgramOutcomeID}'`,
                ['Standing'],
            );
            standingFromOutcome = po?.Standing ?? 'Full';
        }
        const cycle = plan.CycleID != null ? await SignAndIssue.load<CycleEntity>(provider, CredentialingEntity.Cycle, plan.CycleID, writer) : null;
        const credential = plan.CredentialID != null ? await SignAndIssue.load<CredentialEntity>(provider, CredentialingEntity.Credential, plan.CredentialID, writer) : null;
        return {
            Decision: decision,
            Outcome: outcome,
            Standing: standingFromOutcome,
            Application: application,
            Version: access.Version,
            Program: access.Program,
            SignerName: SignAndIssue.NameOf(signer.User),
            SignerTitle: standing.Audience === 'Signatory' ? standing.Title : SignAndIssue.StaffTitleOf(signer.User),
            Cycle: cycle,
            Credential: credential,
        };
    }

    /** `RecordDecision`: a Draft decision that `CanLeaveDraft` sends to `Record` (no executive approval on the version). */
    private static async requireRecordable(decision: DecisionEntity, application: ApplicationEntity, provider: IMetadataProvider, writer: UserInfo): Promise<void> {
        RequireRule(DecisionRules.CanEdit({ Status: decision.Status }));
        const [plan, objections, conditions, outcomes] = await Promise.all([
            StagePlanLoader.ForApplication(application, provider, writer),
            SignAndIssue.read<IDRow>(provider, CredentialingEntity.CommitteeObjection, `ApplicationID = '${application.ID}' AND Status = 'Open'`, ['ID']),
            SignAndIssue.read<IDRow>(provider, CredentialingEntity.DecisionCondition, `DecisionID = '${decision.ID}'`, ['ID']),
            decision.ProgramOutcomeID != null && IsValidUUID(decision.ProgramOutcomeID)
                ? SignAndIssue.read<{ RequiresConditions: boolean | number }>(
                      provider,
                      CredentialingEntity.ProgramOutcome,
                      `ID = '${decision.ProgramOutcomeID}'`,
                      ['RequiresConditions'],
                  )
                : Promise.resolve([]),
        ]);
        const requiresConditions = outcomes[0]?.RequiresConditions === true || outcomes[0]?.RequiresConditions === 1;
        const now = SignAndIssue.Now();
        const closesAt = ParseDateOrNull(application.CommitteeWindowClosesAt);
        const leave = DecisionRules.CanLeaveDraft({
            ApplicationStatus: application.Status,
            Outcome: decision.Outcome ?? null,
            LetterText: decision.LetterText ?? null,
            EffectiveDate: ParseDateOrNull(decision.EffectiveDate),
            RequiresExecutiveApproval: plan.Enabled.has('Executive Sign-Off'),
            OpenObjections: objections.length,
            WindowClosed: closesAt != null && now.getTime() >= closesAt.getTime(),
            WindowClosesAt: closesAt,
            RequiresConditions: requiresConditions,
            ConditionCount: conditions.length,
        });
        if ('Reason' in leave) {
            OperationSupport.Refuse(leave.Reason);
        }
        if (!('Next' in leave) || leave.Next !== 'Record') {
            OperationSupport.Refuse(REQUIRES_EXECUTIVE_REASON);
        }
    }

    /** Every write of the transaction, in order. */
    private static async write(scope: OperationWriteScope, context: SigningContext, signer: SignAndIssueSigner, provider: IMetadataProvider, writer: UserInfo): Promise<SignAndIssueResult> {
        const { Decision, Application, Credential, Version } = context;
        const kind = Application.Kind ?? 'Initial';
        const plan = SignAndIssue.PlanIssue({
            Outcome: context.Outcome,
            IsRenewal: Application.CycleID != null,
            CredentialStatus: Credential?.Status ?? null,
            Kind: kind,
        });
        if (plan.Kind === 'Refuse') {
            OperationSupport.Refuse(plan.Reason);
        }
        const now = SignAndIssue.Now();
        await SignAndIssue.signDecision(scope, context, signer, now);
        await SignAndIssue.decideApplication(scope, Application, signer, now, provider, writer);
        if (FollowUpRules.IsFollowUpKind(kind) && Boolean(Version.FollowUpRequiresCommittee)) {
            await SignAndIssue.resolveMonitoringConditions(scope, context, signer, now, provider, writer);
        }
        await Notifications.Queue(scope, { Kind: 'Decision issued', ApplicationID: Application.ID, ActorUserID: signer.User.ID, DecisionID: Decision.ID });

        switch (plan.Kind) {
            case 'Issue':
                return SignAndIssue.issue(scope, context, provider, writer, now);
            case 'Renew':
                return SignAndIssue.renew(scope, context, plan, signer, provider, writer, now);
            case 'CloseCycle':
                if (Credential != null) {
                    Credential.VerificationToken = MintVerificationToken();
                    await scope.Save(Credential);
                    scope.CacheParentSubject(CredentialingEntity.Credential, Credential.ID, Credential.SubjectID);
                }
                await SignAndIssue.closeCycle(scope, context.Cycle, now);
                return { DecisionID: Decision.ID, CredentialID: Credential?.ID ?? null, CredentialNumber: Credential?.CredentialNumber ?? null };
            case 'Nothing':
                return { DecisionID: Decision.ID, CredentialID: null, CredentialNumber: null };
        }
    }

    /**
     * Resolves conditions linked to a `FollowUpRequiresCommittee` follow-up in the same transaction
     * as signing its decision: `Approved` -> `Met`, `Denied` -> `Not Met`, `Deferred` -> unchanged.
     */
    private static async resolveMonitoringConditions(
        scope: OperationWriteScope,
        context: SigningContext,
        signer: SignAndIssueSigner,
        now: Date,
        provider: IMetadataProvider,
        writer: UserInfo,
    ): Promise<void> {
        if (context.Outcome === 'Deferred') {
            return;
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingDecisionConditionEntity>(
            {
                EntityName: CredentialingEntity.DecisionCondition,
                ExtraFilter: `MonitoringApplicationID = '${EscapeSQLString(context.Application.ID)}'`,
                ResultType: 'entity_object',
            },
            writer,
        );
        if (!res.Success) {
            throw new Error(res.ErrorMessage || 'Could not resolve follow-up conditions.');
        }
        const targetStatus = context.Outcome === 'Approved' ? 'Met' : 'Not Met';
        let updatedCount = 0;
        for (const condition of res.Results ?? []) {
            scope.CacheParentSubject(CredentialingEntity.Decision, condition.DecisionID, context.Application.SubjectID);
            condition.Status = targetStatus;
            condition.ResolvedByUserID = signer.User.ID;
            condition.ResolvedAt = now;
            await scope.Save(condition);
            updatedCount += 1;
        }
        if (targetStatus === 'Not Met' && updatedCount > 0) {
            await Notifications.Queue(scope, {
                Kind: 'Condition not met',
                ApplicationID: context.Application.ID,
                ActorUserID: SystemUser.Get('Alerting staff of denied monitoring decision').ID,
                ConditionCount: updatedCount,
            });
        }
    }

    private static async signDecision(scope: OperationWriteScope, context: SigningContext, signer: SignAndIssueSigner, now: Date): Promise<void> {
        const decision = context.Decision;
        decision.Status = 'Signed';
        decision.SignedByUserID = signer.User.ID;
        decision.SignedAt = now;
        decision.SignerName = context.SignerName.slice(0, 255);
        decision.SignerTitle = context.SignerTitle.slice(0, 255);
        decision.ReturnedAt = null;
        await scope.Save(decision);
        await HookTriggers.Enqueue(scope, {
            TriggerEntity: 'Decisions',
            RecordID: decision.ID,
            Point: 'On Signed',
        });
    }

    /** The application → `Decided`, with `DecidedAt` and its stage change by the signer. */
    private static async decideApplication(scope: OperationWriteScope, application: ApplicationEntity, signer: SignAndIssueSigner, now: Date, provider: IMetadataProvider, writer: UserInfo): Promise<void> {
        const from: ApplicationStatus = application.Status;
        application.Status = 'Decided';
        application.DecidedAt = now;
        application.StageEnteredAt = now;
        await scope.Save(application);
        scope.CacheParentSubject(CredentialingEntity.Application, application.ID, application.SubjectID);
        const change = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(provider, CredentialingEntity.ApplicationStageChange, writer);
        change.ApplicationID = application.ID;
        change.SubjectID = application.SubjectID;
        change.FromStatus = from;
        change.ToStatus = 'Decided';
        change.ChangedByUserID = signer.User.ID;
        change.ChangedAt = now;
        change.Note = null;
        await scope.Save(change);
        await HookTriggers.Enqueue(scope, {
            TriggerEntity: 'Application Stage Changes',
            RecordID: change.ID,
            Point: 'On Enter',
        });
        await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
            ApplicationID: application.ID,
        });
    }

    /** A first application approved: the next number, the credential from the effective date, and its Pending cycle. */
    private static async issue(scope: OperationWriteScope, context: SigningContext, provider: IMetadataProvider, writer: UserInfo, now: Date): Promise<SignAndIssueResult> {
        const { Application, Version, Program, Decision } = context;
        const current = await SignAndIssue.read<IDRow>(
            provider,
            CredentialingEntity.Credential,
            `SubjectID = '${Application.SubjectID}' AND ProgramID = '${Program.ID}' AND Status IN ('Active', 'Suspended')`,
            ['ID'],
        );
        if (current.length > 0) {
            OperationSupport.Refuse(ALREADY_CREDENTIALED_REASON);
        }
        const issuedOn = SignAndIssue.issueDate(Decision, now);
        const expiresOn = CredentialRules.ExpiresOn(issuedOn, Version.CredentialTermMonths);
        const allocated = await CredentialNumbers.Next({ ID: Program.ID, CredentialPrefix: Program.CredentialPrefix }, Version.Label, provider, writer);
        const credential = await OperationSupport.NewRecord<CredentialEntity>(provider, CredentialingEntity.Credential, writer);
        credential.SubjectID = Application.SubjectID;
        credential.ProgramID = Program.ID;
        credential.IssuingApplicationID = Application.ID;
        credential.CredentialNumber = allocated.Number;
        credential.SequenceNumber = allocated.Sequence;
        credential.VersionLabel = Version.Label;
        credential.Status = 'Active';
        credential.Standing = context.Standing;
        credential.IssuedOn = issuedOn;
        credential.ExpiresOn = expiresOn;
        credential.IssuingSource = 'Application';
        credential.VerificationToken = MintVerificationToken();
        await scope.Save(credential);
        await HookTriggers.Enqueue(scope, {
            TriggerEntity: 'Credentials',
            RecordID: credential.ID,
            Point: 'On Issued',
        });
        scope.CacheParentSubject(CredentialingEntity.Credential, credential.ID, credential.SubjectID);
        await SignAndIssue.syncCredentialScope(scope, Decision.ID, credential, issuedOn, false, provider, writer);
        await SignAndIssue.insertPendingCycle(scope, credential, Version.RenewalLeadDays, provider, writer);
        return { DecisionID: Decision.ID, CredentialID: credential.ID, CredentialNumber: credential.CredentialNumber };
    }

    /** A renewal approved: the same credential and number with new dates and label, its cycle closed and the next one Pending. */
    private static async renew(
        scope: OperationWriteScope,
        context: SigningContext,
        plan: Extract<IssuePlan, { Kind: 'Renew' }>,
        signer: SignAndIssueSigner,
        provider: IMetadataProvider,
        writer: UserInfo,
        now: Date,
    ): Promise<SignAndIssueResult> {
        const { Credential, Version, Decision, Application } = context;
        if (Credential == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const from = Credential.Status;
        const fromStanding = Credential.Standing;
        const toStanding = context.Standing;
        const issuedOn = SignAndIssue.issueDate(Decision, now);
        Credential.IssuedOn = issuedOn;
        Credential.ExpiresOn = CredentialRules.ExpiresOn(issuedOn, Version.CredentialTermMonths);
        Credential.VersionLabel = Version.Label;
        Credential.Status = plan.NewStatus;
        Credential.Standing = toStanding;
        Credential.VerificationToken = MintVerificationToken();
        await scope.Save(Credential);
        scope.CacheParentSubject(CredentialingEntity.Credential, Credential.ID, Credential.SubjectID);
        await SignAndIssue.syncCredentialScope(scope, Decision.ID, Credential, issuedOn, true, provider, writer);
        if (plan.RecordStatusChange) {
            const change = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialStatusChangeEntity>(provider, CredentialingEntity.CredentialStatusChange, writer);
            change.CredentialID = Credential.ID;
            change.SubjectID = Credential.SubjectID;
            change.FromStatus = from;
            change.ToStatus = plan.NewStatus;
            change.ChangeKind = 'Status';
            change.Reason = plan.Reason ?? RENEWAL_APPROVED_REASON;
            change.ChangedByUserID = signer.User.ID;
            change.ChangedAt = now;
            await scope.Save(change);
            await Notifications.Queue(scope, {
                Kind: 'Credential status changed',
                ApplicationID: Application.ID,
                ActorUserID: signer.User.ID,
                StatusChangeID: change.ID,
                CredentialID: Credential.ID,
                NewStatus: plan.NewStatus,
            });
        }
        if (fromStanding !== toStanding) {
            const standingChange = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialStatusChangeEntity>(provider, CredentialingEntity.CredentialStatusChange, writer);
            standingChange.CredentialID = Credential.ID;
            standingChange.SubjectID = Credential.SubjectID;
            standingChange.FromStatus = fromStanding;
            standingChange.ToStatus = toStanding;
            standingChange.ChangeKind = 'Standing';
            standingChange.Reason = RENEWAL_APPROVED_REASON;
            standingChange.ChangedByUserID = signer.User.ID;
            standingChange.ChangedAt = now;
            await scope.Save(standingChange);
        }
        await SignAndIssue.closeCycle(scope, context.Cycle, now);
        await SignAndIssue.insertPendingCycle(scope, Credential, Version.RenewalLeadDays, provider, writer);
        return { DecisionID: Decision.ID, CredentialID: Credential.ID, CredentialNumber: Credential.CredentialNumber };
    }

    private static async closeCycle(scope: OperationWriteScope, cycle: CycleEntity | null, now: Date): Promise<void> {
        if (cycle == null || cycle.Status === 'Closed') {
            return;
        }
        cycle.Status = 'Closed';
        cycle.ClosedAt = now;
        await scope.Save(cycle);
    }

    /** Copies `DecisionScope` rows onto `CredentialScope` inside the signing transaction. */
    private static async syncCredentialScope(
        scope: OperationWriteScope,
        decisionID: string,
        credential: CredentialEntity,
        issuedOn: Date,
        isRenewal: boolean,
        provider: IMetadataProvider,
        writer: UserInfo,
    ): Promise<void> {
        const decisionScopes = await SignAndIssue.read<{ OrganizationID: string; Label: string }>(
            provider,
            CredentialingEntity.DecisionScope,
            `DecisionID = '${EscapeSQLString(decisionID)}'`,
            ['OrganizationID', 'Label'],
        );
        if (decisionScopes.length === 0) {
            return;
        }
        if (!isRenewal) {
            for (const ds of decisionScopes) {
                const cs = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialScopeEntity>(
                    provider,
                    CredentialingEntity.CredentialScope,
                    writer,
                );
                cs.CredentialID = credential.ID;
                cs.SubjectID = credential.SubjectID;
                cs.OrganizationID = ds.OrganizationID;
                cs.Label = ds.Label;
                cs.RemovedOn = null;
                await scope.Save(cs);
            }
            return;
        }
        const existingRes = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingCredentialScopeEntity>(
            {
                EntityName: CredentialingEntity.CredentialScope,
                ExtraFilter: `CredentialID = '${EscapeSQLString(credential.ID)}'`,
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'entity_object',
            },
            writer,
        );
        if (!existingRes.Success) {
            throw new Error(`Loading existing credential scope failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
        }
        const existingRows = existingRes.Results ?? [];
        const desiredByLower = new Map(decisionScopes.map((d) => [d.OrganizationID.toLowerCase(), d]));
        const existingByLower = new Map(existingRows.map((r) => [r.OrganizationID.toLowerCase(), r]));
        for (const row of existingRows) {
            const match = desiredByLower.get(row.OrganizationID.toLowerCase());
            if (match != null) {
                if (row.RemovedOn != null || row.Label !== match.Label) {
                    row.RemovedOn = null;
                    row.Label = match.Label;
                    await scope.Save(row);
                }
            } else if (row.RemovedOn == null) {
                row.RemovedOn = issuedOn;
                await scope.Save(row);
            }
        }
        for (const ds of decisionScopes) {
            if (!existingByLower.has(ds.OrganizationID.toLowerCase())) {
                const cs = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialScopeEntity>(
                    provider,
                    CredentialingEntity.CredentialScope,
                    writer,
                );
                cs.CredentialID = credential.ID;
                cs.SubjectID = credential.SubjectID;
                cs.OrganizationID = ds.OrganizationID;
                cs.Label = ds.Label;
                cs.RemovedOn = null;
                await scope.Save(cs);
            }
        }
    }

    private static async insertPendingCycle(scope: OperationWriteScope, credential: CredentialEntity, leadDays: number, provider: IMetadataProvider, writer: UserInfo): Promise<void> {
        await RenewalCycles.CreatePending(scope, credential, leadDays, provider, writer);
    }

    /** The credential's issue date: the decision's effective date (UTC day), or the signing day when none was set. */
    private static issueDate(decision: DecisionEntity, now: Date): Date {
        const effective = ParseDateOrNull(decision.EffectiveDate) ?? now;
        return new Date(Date.UTC(effective.getUTCFullYear(), effective.getUTCMonth(), effective.getUTCDate()));
    }

    // ─── The letter ───────────────────────────────────────────────────────────

    /** After the commit: the seam, then the letter. A failure is logged; the sweep completes the letter later. */
    private static async letterAfterCommit(decisionID: string): Promise<void> {
        try {
            await SignAndIssue.Seams.AfterCommitBeforeLetter?.();
            await SignAndIssue.StoreLetter(SignAndIssue.databaseLetterSteps(decisionID));
        } catch (err: unknown) {
            LogError(`SignAndIssue: the letter of decision ${decisionID} was not stored; the sweep will complete it: ${SignAndIssue.errorText(err)}`);
        }
    }

    /** The letter steps against the database and the registered store and renderer. */
    private static databaseLetterSteps(decisionID: string): LetterSteps {
        return {
            Needed: () => CredentialingServices.InBackground(async (provider) => (await SignAndIssue.letterSource(decisionID, provider)) != null),
            Render: async () => {
                const source = await CredentialingServices.InBackground((provider) => SignAndIssue.letterSource(decisionID, provider));
                if (source == null) {
                    throw new Error(`Decision ${decisionID} is not a signed decision awaiting its letter.`);
                }
                return CredentialingServices.Documents.RenderLetter({
                    Text: source.Text,
                    OrganizationName: source.OrganizationName,
                    SignerName: source.SignerName,
                    SignerTitle: source.SignerTitle,
                    SignedOn: FormatLetterDate(source.SignedAt),
                });
            },
            Put: async (bytes) => (await CredentialingServices.Store.PutLetter(bytes, `decision-letter-${decisionID.toLowerCase()}.pdf`)).FileID,
            AfterPut: async (fileID) => {
                await SignAndIssue.Seams.AfterPutLetter?.(fileID);
            },
            Record: (fileID, hash) => SignAndIssue.recordLetter(decisionID, fileID, hash),
            Remove: (fileID) => CredentialingServices.Store.RemoveLetter(fileID),
        };
    }

    /**
     * Under the subject and application locks, on a provider of its own: the decision re-read, and its
     * letter columns set only while both are empty (the system user writes them: the letter is the
     * server's record of a signature, not any person's edit).
     */
    private static recordLetter(decisionID: string, fileID: string, hash: string): Promise<boolean> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get('Recording a signed decision letter');
                const [row] = await SignAndIssue.read<{ ApplicationID: string; SubjectID: string }>(provider, CredentialingEntity.Decision, `ID = '${decisionID}'`, ['ApplicationID', 'SubjectID']);
                if (row == null) {
                    return false;
                }
                await AuthoringLock.ForSubject(row.SubjectID, provider, system);
                await AuthoringLock.ForApplication(row.ApplicationID, provider, system);
                const decision = await SignAndIssue.load<DecisionEntity>(provider, CredentialingEntity.Decision, decisionID, system);
                if (decision.Status !== 'Signed' || decision.LetterFileID != null || decision.LetterHash != null) {
                    return false;
                }
                decision.LetterFileID = fileID;
                decision.LetterHash = hash;
                await scope.Save(decision);
                return true;
            }),
        );
    }

    /** The letter's inputs when `decisionID` is signed and names no letter yet; null otherwise. */
    private static async letterSource(decisionID: string, provider: IMetadataProvider): Promise<LetterSource | null> {
        const [decision] = await SignAndIssue.read<{ Status: string; LetterFileID: string | null; LetterText: string | null; SignerName: string | null; SignerTitle: string | null; SignedAt: Date | string | null; ApplicationID: string }>(
            provider,
            CredentialingEntity.Decision,
            `ID = '${decisionID}'`,
            ['Status', 'LetterFileID', 'LetterText', 'SignerName', 'SignerTitle', 'SignedAt', 'ApplicationID'],
        );
        if (decision == null || decision.Status !== 'Signed' || decision.LetterFileID != null) {
            return null;
        }
        const subjects = SignAndIssue.view(CredentialingEntity.Subject, provider);
        const applications = SignAndIssue.view(CredentialingEntity.Application, provider);
        const [organization] = await SignAndIssue.read<{ Name: string }>(
            provider,
            CredentialingEntity.AccreditingOrganization,
            `ID IN (SELECT s.AccreditingOrganizationID FROM ${subjects} s INNER JOIN ${applications} a ON a.SubjectID = s.ID WHERE a.ID = '${decision.ApplicationID}')`,
            ['Name'],
        );
        return {
            Text: decision.LetterText ?? '',
            OrganizationName: organization?.Name ?? '',
            SignerName: decision.SignerName ?? '',
            SignerTitle: decision.SignerTitle ?? '',
            SignedAt: ParseDateOrNull(decision.SignedAt) ?? SignAndIssue.Now(),
        };
    }

    /** The letter sweep against the database and the registered store. */
    private static databaseLetterSweep(): LetterSweepData {
        return {
            SwitchedAt: () => SignAndIssue.letterSwitchedAt(),
            Pending: (signedBefore) => SignAndIssue.pendingLetterDecisions(signedBefore),
            LiveSteps: (decisionIDs) =>
                SignAndIssue.Seams.LiveLetterSteps?.(decisionIDs) ??
                CredentialingServices.InBackground(async (provider) => {
                    const byName = new Map(decisionIDs.map((id) => [LetterWorkflowName(id).toLowerCase(), id.toLowerCase()]));
                    const live = await LiveWork.Graphs([...byName.keys()], provider, SystemUser.Get('Looking for live letter steps'));
                    return new Set([...live].map((name) => byName.get(name)).filter((id): id is string => id != null));
                }),
            Store: (decisionID) => SignAndIssue.StoreLetter(SignAndIssue.databaseLetterSteps(decisionID)),
            RemoveOrphans: async (olderThan) => {
                await CredentialingServices.Store.RemoveLetterOrphans(olderThan, (ids) => SignAndIssue.ReferencedLetterFileIDs(ids));
            },
        };
    }

    /** When letter completion switched to the durable step (the `SweepRun` marker its migration wrote), or null before. */
    private static letterSwitchedAt(): Promise<Date | null> {
        const seam = SignAndIssue.Seams.LetterSwitchedAt;
        if (seam != null) {
            return Promise.resolve(seam());
        }
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await SignAndIssue.read<{ StartedAt: Date | string }>(
                provider,
                CredentialingEntity.SweepRun,
                `StepName = N'${LETTER_COMPLETION_SWITCH.StepName}' AND Slot = N'${LETTER_COMPLETION_SWITCH.Slot}'`,
                ['StartedAt'],
            );
            return rows.length === 0 ? null : new Date(rows[0].StartedAt);
        });
    }

    /** Signed decisions with no letter, signed before `signedBefore`, read as the system user. */
    private static pendingLetterDecisions(signedBefore: Date): Promise<PendingLetter[]> {
        const only = SignAndIssue.Seams.OnlyDecisionIDs;
        const scoped = only != null ? ` AND ID IN (${only.filter((id) => IsValidUUID(id)).map((id) => `'${id}'`).join(', ') || 'NULL'})` : '';
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await SignAndIssue.read<{ ID: string; SignedAt: Date | string }>(
                provider,
                CredentialingEntity.Decision,
                `Status = 'Signed' AND IsImported = 0 AND LetterFileID IS NULL AND SignedAt < '${signedBefore.toISOString()}'${scoped}`,
                ['ID', 'SignedAt'],
            );
            return rows.map((r) => ({ ID: r.ID, SignedAt: new Date(r.SignedAt) }));
        });
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    /** How a signer's name prints: first and last name, else the account's name. */
    public static NameOf(user: UserInfo): string {
        const full = `${user.FirstName ?? ''} ${user.LastName ?? ''}`.trim();
        return full.length > 0 ? full : (user.Name ?? '').trim();
    }

    /** A staff member's printed title: their account's title, else `Credentialing Staff`. */
    public static StaffTitleOf(user: UserInfo): string {
        const title = (user.Title ?? '').trim();
        return title.length > 0 ? title : 'Credentialing Staff';
    }

    private static async load<T extends BaseEntity>(provider: IMetadataProvider, entityName: string, id: string, user: UserInfo): Promise<T> {
        const entity = await provider.GetEntityObject<T>(entityName, user);
        if (!(await entity.InnerLoad(CompositeKey.FromID(id)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return entity;
    }

    /** Simple rows of `entityName`, read as the system user on `provider` (inside its transaction when one is open). */
    private static async read<T extends object>(provider: IMetadataProvider, entityName: string, filter: string, fields: string[]): Promise<T[]> {
        const result = await RunView.FromMetadataProvider(provider).RunView<T>(
            { EntityName: entityName, ExtraFilter: filter, Fields: fields, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
            SystemUser.Get('Signing and issuing credentials'),
        );
        if (!result.Success) {
            throw new Error(`Reading ${entityName} failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return result.Results ?? [];
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`SignAndIssue needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }

    private static errorText(err: unknown): string {
        return err instanceof Error ? err.message : String(err);
    }
}
