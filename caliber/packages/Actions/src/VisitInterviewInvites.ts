import { CompositeKey, LogError, LogStatus, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCaliberInviteScopeEntity } from '@mj-biz-apps/caliber-entities';
import { EngineConfigGateway, RunOnCallerOrIsolatedProvider } from '@mj-biz-apps/caliber-server';
import { CredentialingEntity, type VisitInterviewSendOutcome, type VisitInterviewStatus } from '@mj-biz-apps/credentialing-core';
import { QuoteSql, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import type { mjBizAppsCredentialingCaliberVisitInterviewInviteEntity } from '@mj-biz-apps/credentialing-caliber-entities';
import {
    CALIBER_INVITE_SCOPE_ENTITY,
    INTERVIEW_STANDARD_ENTITY,
    VISIT_INTERVIEW_INVITE_ENTITY,
} from './constants.js';
import { InterviewInvites, SimpleRead } from './InterviewInvites.js';
import type { MailOutcome } from './InviteMailer.js';
import {
    ComposeVisitInvitationEmail,
    type InvitationEmail,
    type MintInviteRequest,
    type MintedInvite,
} from './InviteMapping.js';

/** What a second caller is told when another send or turn-off holds the interview's lock past the wait. */
export const VISIT_INVITE_LOCK_BUSY_REASON = 'This staff interview is being updated right now. Try again in a moment.';

/** Per-email timeout so one hanging mail provider never stalls the rest of a batch. */
export const VISIT_MAIL_TIMEOUT_MS = 30_000;

/** Total time budget for `SendFirst`; checked before each person starts. */
export const VISIT_BATCH_BUDGET_MS = 90_000;

/** Maximum cancelled interviews turned off in one scheduled sweep. */
export const TURN_OFF_CANCELLED_PER_RUN = 100;

/** Fields of a `SiteVisitInterview` row needed for sending and turning off links. */
export interface VisitInterviewRecord {
    ID: string;
    ApplicationID: string;
    StandardID: string;
    PersonEmail: string;
    DueAt: Date;
    Status: VisitInterviewStatus;
    /** When the row last changed. Every request and resend saves it, so an older invite belongs to an earlier request. */
    UpdatedAt: Date;
}

/** One `Credentialing Caliber: Visit Interview Invites` row. */
export interface VisitInviteRow {
    ID: string;
    SiteVisitInterviewID: string;
    CaliberStepID: string;
    InviteScopeID: string | null;
    SentAt: Date | null;
    CreatedAt: Date;
}

/** Organization, applicant and program names for a visit interview email (read once per application). */
export interface VisitApplicationEmailInfo {
    Organization: string;
    Applicant: string;
    Program: string;
}

/** Standard and mapped Caliber Step info needed before claiming an invite. */
export interface VisitStandardInfo {
    ID: string;
    Code: string;
    Statement: string;
    ResponseType: string;
    CaliberStepID: string;
}

/** Resolved Caliber Step limits needed to validate and describe a staff interview. */
export interface ResolvedStepLimits {
    maxAttempts: number | null;
    maxDurationSeconds: number | null;
}

/** Outcome of turning off cancelled visit interview links. */
export interface TurnOffCancelledSummary {
    LinksTurnedOff: number;
    FailedCount: number;
    FailedInterviewIDs: string[];
}

/** Test seams for {@link VisitInterviewInvites}. */
export interface VisitInterviewInviteSeams {
    Now?: () => Date;
    /** Schedules `fn` after `ms` and returns a callback that cancels the timer. */
    ScheduleTimeout?: (fn: () => void, ms: number) => () => void;
    ResolveProtocol?: (stepID: string, provider: IMetadataProvider) => Promise<ResolvedStepLimits>;
    RunWithLock?: <T>(
        interviewID: string,
        user: UserInfo,
        provider: IMetadataProvider,
        work: (txProvider: IMetadataProvider) => Promise<T>,
    ) => Promise<T>;
    RunMailIsolated?: <T>(purpose: string, work: (mailProvider: IMetadataProvider) => Promise<T>) => Promise<T>;
    LoadInterview?: (interviewID: string, provider: IMetadataProvider) => Promise<VisitInterviewRecord | null>;
    LoadApplicationEmailInfo?: (applicationID: string, provider: IMetadataProvider) => Promise<VisitApplicationEmailInfo>;
    LoadStandardInfo?: (standardID: string, provider: IMetadataProvider) => Promise<VisitStandardInfo | null>;
    LoadInvitesForInterview?: (interviewID: string, provider: IMetadataProvider) => Promise<VisitInviteRow[]>;
    CreateInvite?: (interviewID: string, stepID: string, user: UserInfo, provider: IMetadataProvider) => Promise<VisitInviteRow>;
    UpdateInviteScope?: (inviteID: string, inviteScopeID: string, user: UserInfo, provider: IMetadataProvider) => Promise<void>;
    MarkInviteSent?: (inviteID: string, sentAt: Date, user: UserInfo, provider: IMetadataProvider) => Promise<void>;
    DeleteInvite?: (inviteID: string, user: UserInfo, provider: IMetadataProvider) => Promise<void>;
    RevokeScopesForInvites?: (inviteIDs: readonly string[], user: UserInfo, provider: IMetadataProvider) => Promise<number>;
    FindCancelledWithActiveLinks?: (provider: IMetadataProvider) => Promise<string[]>;
    Mint?: (
        request: MintInviteRequest,
        base: string,
        principal: UserInfo,
        provider: IMetadataProvider,
    ) => Promise<{ Invite: MintedInvite; Link: string }>;
    Mail?: (
        email: InvitationEmail,
        recipients: readonly string[],
        principal: UserInfo,
        provider: IMetadataProvider,
    ) => Promise<MailOutcome>;
}

interface ClaimedVisitInvite {
    Interview: VisitInterviewRecord;
    Invite: VisitInviteRow;
    Standard: VisitStandardInfo;
    Limits: ResolvedStepLimits;
}

/** What every person of one send shares; the caches keep a batch from reading the same rows again. */
interface SendContext {
    Base: string;
    Principal: UserInfo;
    Provider: IMetadataProvider;
    Standards: Map<string, VisitStandardInfo | null>;
    Limits: Map<string, ResolvedStepLimits>;
    EmailInfo: Map<string, VisitApplicationEmailInfo>;
}

/** Where a send stands, so a failure names its step and cleans up what exists. */
interface SendProgress {
    Step: string;
    MayHaveLink: boolean;
}

type ClaimResult =
    | { Kind: 'Claimed'; Value: ClaimedVisitInvite }
    | { Kind: 'Superseded' }
    | { Kind: 'Failed' };

class VisitMailTimeoutError extends Error {
    public constructor() {
        super('Visit interview invitation email timed out.');
        this.name = 'VisitMailTimeoutError';
    }
}

/** Returns only an error's class name, never message text (mail errors may contain email addresses). */
function errorClassName(err: unknown): string {
    if (err instanceof Error) {
        return err.constructor?.name || err.name || 'Error';
    }
    return typeof err;
}

/** Orders timestamped rows oldest-to-newest by `CreatedAt`, then `ID` (case-insensitive). */
export function CompareByCreatedAtThenID(
    a: { ID: string; CreatedAt: Date },
    b: { ID: string; CreatedAt: Date },
): number {
    const timeDiff = a.CreatedAt.getTime() - b.CreatedAt.getTime();
    if (timeDiff !== 0) {
        return timeDiff;
    }
    return a.ID.toLowerCase().localeCompare(b.ID.toLowerCase());
}

/** Returns the newest row according to {@link CompareByCreatedAtThenID}, or `null` when empty. */
export function NewestByCreatedAtThenID<T extends { ID: string; CreatedAt: Date }>(rows: readonly T[]): T | null {
    if (rows.length === 0) {
        return null;
    }
    let newest = rows[0];
    for (let i = 1; i < rows.length; i++) {
        if (CompareByCreatedAtThenID(newest, rows[i]) < 0) {
            newest = rows[i];
        }
    }
    return newest;
}

/** Returns `ids` deduplicated case-insensitively, keeping each ID's first spelling and order. */
export function DeduplicateIDs(ids: readonly string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of ids) {
        const lower = id.toLowerCase();
        if (!seen.has(lower)) {
            seen.add(lower);
            out.push(id);
        }
    }
    return out;
}

/**
 * Coordinates sending, resending and turning off Caliber interview links for site-visit staff interviews:
 *
 * - One transaction-owned application lock per interview (`credcal-visit-invite:<SiteVisitInterviewID>`).
 * - `SendFirst` claims every person first, then mints, records scope, checks, mails and records `SentAt`
 *   one person at a time within a 90-second budget.
 * - `SendAgain` revokes every active link of earlier invites under the lock, inserts a new invite row,
 *   then runs the same mint/record/check/mail/SentAt pipeline. When it cannot claim, it turns off the
 *   links of the earlier request, so a failed send leaves no working link.
 * - Mail runs on an isolated provider with a 30-second timeout; late completions or rejections never
 *   pollute another person's transaction or surface as unhandled rejections.
 * - `TurnOffCancelled` revokes every active link by subject (`VisitInterviewInvite.ID`), only while the
 *   interview is still `Cancelled`.
 */
export class VisitInterviewInvites {
    public static readonly Seams: VisitInterviewInviteSeams = {};

    /**
     * Claims every requested interview first, then mints and mails them one by one.
     * Throws before the first claim only when a host-wide setting (`MJAPI_PUBLIC_URL` or service user)
     * is missing; never throws for one person's failure. Keyed by lower-case ID, one entry per ID asked.
     */
    public static async SendFirst(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewSendOutcome>> {
        const outcomes = new Map<string, VisitInterviewSendOutcome>();
        if (interviewIDs.length === 0) {
            return outcomes;
        }
        const batchStartMs = VisitInterviewInvites.now().getTime();
        // Host-wide settings stop everybody; fail fast before the first claim.
        const context = VisitInterviewInvites.newContext(provider);

        // Claim everybody first so waiting people appear as 'Sending', not 'Not Sent'.
        const claimedList: ClaimedVisitInvite[] = [];
        for (const id of DeduplicateIDs(interviewIDs)) {
            const claim = await VisitInterviewInvites.claimOrFail(id, 'first', context);
            if (claim.Kind === 'Claimed') {
                claimedList.push(claim.Value);
            } else {
                outcomes.set(id.toLowerCase(), claim.Kind);
            }
        }

        // Then mint, record scope, check, mail and save SentAt one person at a time, within the budget.
        for (const claimed of claimedList) {
            const outOfTime = VisitInterviewInvites.now().getTime() - batchStartMs >= VISIT_BATCH_BUDGET_MS;
            const outcome = outOfTime
                ? await VisitInterviewInvites.giveUp(claimed, false, context)
                : await VisitInterviewInvites.finishClaimedInvite(claimed, context);
            outcomes.set(claimed.Interview.ID.toLowerCase(), outcome);
        }
        return outcomes;
    }

    /** Claims a new invite for one interview (revoking earlier active links), then mints, checks and mails it. */
    public static async SendAgain(
        interviewID: string,
        provider: IMetadataProvider,
    ): Promise<VisitInterviewSendOutcome> {
        const context = VisitInterviewInvites.newContext(provider);
        const claim = await VisitInterviewInvites.claimOrFail(interviewID, 'again', context);
        if (claim.Kind === 'Claimed') {
            return VisitInterviewInvites.finishClaimedInvite(claim.Value, context);
        }
        if (claim.Kind === 'Failed') {
            await VisitInterviewInvites.turnOffEarlierRequest(interviewID, context);
        }
        return claim.Kind;
    }

    /**
     * For each interview ID: locks, re-reads, and only while `Cancelled` revokes every active link
     * of all its invite rows (matched by subject ID, not `InviteScopeID`). Continues after a failure
     * and throws one error naming how many interviews failed.
     */
    public static async TurnOffCancelled(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<void> {
        const summary = await VisitInterviewInvites.TurnOffCancelledWithSummary(interviewIDs, provider);
        if (summary.FailedCount > 0) {
            throw new Error(
                `Turning off cancelled visit interview links failed for ${summary.FailedCount} interview${summary.FailedCount === 1 ? '' : 's'}.`,
            );
        }
    }

    /** Same as {@link TurnOffCancelled}, returning counts of turned-off links and failed interviews. */
    public static async TurnOffCancelledWithSummary(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<TurnOffCancelledSummary> {
        const uniqueIDs = DeduplicateIDs(interviewIDs);
        if (uniqueIDs.length === 0) {
            return { LinksTurnedOff: 0, FailedCount: 0, FailedInterviewIDs: [] };
        }
        const principal = InterviewInvites.ResolveServicePrincipal();
        let linksTurnedOff = 0;
        const failedInterviewIDs: string[] = [];

        for (const id of uniqueIDs) {
            try {
                const count = await VisitInterviewInvites.runWithLock(id, principal, provider, async (txProvider) => {
                    const interview = await VisitInterviewInvites.loadInterview(id, txProvider);
                    if (interview == null || interview.Status !== 'Cancelled') {
                        return 0;
                    }
                    const invites = await VisitInterviewInvites.loadInvitesForInterview(id, txProvider);
                    if (invites.length === 0) {
                        return 0;
                    }
                    return VisitInterviewInvites.revokeScopesForInvites(
                        invites.map((inv) => inv.ID),
                        principal,
                        txProvider,
                    );
                });
                linksTurnedOff += count;
            } catch (err: unknown) {
                failedInterviewIDs.push(id);
                LogError(`Credentialing Caliber: turning off cancelled visit interview ${id} failed (${errorClassName(err)}).`);
            }
        }

        return {
            LinksTurnedOff: linksTurnedOff,
            FailedCount: failedInterviewIDs.length,
            FailedInterviewIDs: failedInterviewIDs,
        };
    }

    /** Finds up to {@link TURN_OFF_CANCELLED_PER_RUN} oldest `Cancelled` interviews with an active link and turns them off. */
    public static async TurnOffCancelledSweep(provider: IMetadataProvider): Promise<TurnOffCancelledSummary> {
        const ids = await (VisitInterviewInvites.Seams.FindCancelledWithActiveLinks ?? VisitInterviewInvites.findCancelledWithActiveLinks)(provider);
        return VisitInterviewInvites.TurnOffCancelledWithSummary(ids, provider);
    }

    /** Reads the host-wide settings; throws when `MJAPI_PUBLIC_URL` or the service user is missing. */
    private static newContext(provider: IMetadataProvider): SendContext {
        return {
            Base: InterviewInvites.RequiredBase(),
            Principal: InterviewInvites.ResolveServicePrincipal(),
            Provider: provider,
            Standards: new Map(),
            Limits: new Map(),
            EmailInfo: new Map(),
        };
    }

    /** {@link claim}, with an error logged and answered as `Failed`. */
    private static async claimOrFail(
        interviewID: string,
        mode: 'first' | 'again',
        context: SendContext,
    ): Promise<ClaimResult> {
        try {
            return await VisitInterviewInvites.claim(interviewID, mode, context);
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: claiming visit interview ${interviewID} failed (${errorClassName(err)}).`);
            return { Kind: 'Failed' };
        }
    }

    private static async claim(
        interviewID: string,
        mode: 'first' | 'again',
        context: SendContext,
    ): Promise<ClaimResult> {
        // Check the standard's mapping and MaxAttempts === 1 before taking the lock.
        const initial = await VisitInterviewInvites.loadInterview(interviewID, context.Provider);
        if (initial == null) {
            return { Kind: 'Failed' };
        }
        const topic = await VisitInterviewInvites.eligibleTopic(initial, context);
        if (topic == null) {
            return { Kind: 'Failed' };
        }
        const { Principal: principal } = context;
        return VisitInterviewInvites.runWithLock(interviewID, principal, context.Provider, async (txProvider) => {
            const fresh = await VisitInterviewInvites.loadInterview(interviewID, txProvider);
            if (fresh == null) {
                return { Kind: 'Failed' };
            }
            if (fresh.Status !== 'Open' || fresh.DueAt.getTime() <= VisitInterviewInvites.now().getTime()) {
                return { Kind: 'Superseded' };
            }
            const existing = await VisitInterviewInvites.loadInvitesForInterview(fresh.ID, txProvider);
            if (mode === 'first' && existing.length > 0) {
                return { Kind: 'Superseded' };
            }
            const existingIDs = existing.map((e) => e.ID);
            await VisitInterviewInvites.revokeScopesForInvites(existingIDs, principal, txProvider);
            const invite = await VisitInterviewInvites.createInvite(
                fresh.ID,
                topic.Standard.CaliberStepID,
                principal,
                txProvider,
            );
            return { Kind: 'Claimed', Value: { Interview: fresh, Invite: invite, ...topic } };
        });
    }

    /** The interview's standard and Step limits when it can be sent (never an Assessment, one attempt), else null. */
    private static async eligibleTopic(
        interview: VisitInterviewRecord,
        context: SendContext,
    ): Promise<Pick<ClaimedVisitInvite, 'Standard' | 'Limits'> | null> {
        const standardKey = interview.StandardID.toLowerCase();
        let standard = context.Standards.get(standardKey);
        if (standard === undefined) {
            standard = await VisitInterviewInvites.loadStandardInfo(interview.StandardID, context.Provider);
            context.Standards.set(standardKey, standard);
        }
        if (standard == null || standard.ResponseType === 'Assessment') {
            LogError(`Credentialing Caliber: visit interview ${interview.ID} standard has no eligible Caliber Step.`);
            return null;
        }
        const stepKey = standard.CaliberStepID.toLowerCase();
        let limits = context.Limits.get(stepKey);
        if (limits === undefined) {
            limits = await VisitInterviewInvites.resolveProtocol(standard.CaliberStepID, context.Provider);
            context.Limits.set(stepKey, limits);
        }
        if (limits.maxAttempts !== 1) {
            LogError(`Credentialing Caliber: visit interview ${interview.ID} Step does not enforce MaxAttempts = 1.`);
            return null;
        }
        return { Standard: standard, Limits: limits };
    }

    /**
     * After a resend that could not claim: turns off, under the lock, the links of invites made before the
     * interview last changed. A later request's link is newer and stays. Never throws.
     */
    private static async turnOffEarlierRequest(interviewID: string, context: SendContext): Promise<void> {
        const { Principal: principal } = context;
        try {
            await VisitInterviewInvites.runWithLock(interviewID, principal, context.Provider, async (txProvider) => {
                const interview = await VisitInterviewInvites.loadInterview(interviewID, txProvider);
                if (interview == null) {
                    return;
                }
                const invites = await VisitInterviewInvites.loadInvitesForInterview(interviewID, txProvider);
                const earlier = invites.filter((i) => i.CreatedAt.getTime() < interview.UpdatedAt.getTime());
                await VisitInterviewInvites.revokeScopesForInvites(
                    earlier.map((i) => i.ID),
                    principal,
                    txProvider,
                );
            });
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: turning off the earlier link of visit interview ${interviewID} failed (${errorClassName(err)}).`);
        }
    }

    /** Mints and mails a claimed invite. A failure is logged with its step, cleaned up, and never thrown. */
    private static async finishClaimedInvite(
        claimed: ClaimedVisitInvite,
        context: SendContext,
    ): Promise<VisitInterviewSendOutcome> {
        const progress: SendProgress = { Step: 'checking the interview', MayHaveLink: false };
        try {
            return await VisitInterviewInvites.mintAndMail(claimed, context, progress);
        } catch (err: unknown) {
            LogError(
                `Credentialing Caliber: ${progress.Step} for visit interview ${claimed.Interview.ID} failed (${errorClassName(err)}).`,
            );
            return VisitInterviewInvites.giveUp(claimed, progress.MayHaveLink, context);
        }
    }

    private static async mintAndMail(
        claimed: ClaimedVisitInvite,
        context: SendContext,
        progress: SendProgress,
    ): Promise<VisitInterviewSendOutcome> {
        const { Principal: principal, Provider: provider } = context;
        const interviewID = claimed.Interview.ID;
        // A person can wait while others are mailed: make no link for someone cancelled or sent again meanwhile.
        if (!(await VisitInterviewInvites.isCurrent(claimed, provider))) {
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, claimed.Invite.ID, false, principal, provider);
            return 'Superseded';
        }

        progress.Step = 'loading email details';
        const emailInfo = await VisitInterviewInvites.emailInfoFor(claimed.Interview.ApplicationID, context);

        // The link lives until the DueAt read in the claim.
        const remainingMs = claimed.Interview.DueAt.getTime() - VisitInterviewInvites.now().getTime();
        if (remainingMs <= 0) {
            return VisitInterviewInvites.giveUp(claimed, false, context);
        }

        progress.Step = 'minting the link';
        progress.MayHaveLink = true;
        const minted = await VisitInterviewInvites.mintLink(claimed, remainingMs / 3_600_000, context);

        progress.Step = 'recording the scope';
        await VisitInterviewInvites.updateInviteScope(claimed.Invite.ID, minted.Invite.InviteScopeID, principal, provider);

        progress.Step = 'the pre-mail check';
        if (!(await VisitInterviewInvites.confirmOrGiveWay(claimed, context))) {
            return 'Superseded';
        }

        progress.Step = 'mailing the invitation';
        const mailOutcome = await VisitInterviewInvites.mailLink(claimed, minted, emailInfo, principal);
        await VisitInterviewInvites.recordSent(claimed, context);
        LogStatus(
            `Credentialing Caliber: visit interview ${interviewID} invitation sent on invite scope ${minted.Invite.InviteScopeID}${mailOutcome.DryRun ? ' (mail dry run)' : ''}.`,
        );
        return 'Sent';
    }

    /** True while the interview is `Open` and this invite is its newest one. */
    private static async isCurrent(claimed: ClaimedVisitInvite, provider: IMetadataProvider): Promise<boolean> {
        const interview = await VisitInterviewInvites.loadInterview(claimed.Interview.ID, provider);
        if (interview == null || interview.Status !== 'Open') {
            return false;
        }
        const invites = await VisitInterviewInvites.loadInvitesForInterview(claimed.Interview.ID, provider);
        const newest = NewestByCreatedAtThenID(invites);
        return newest != null && UUIDsEqual(newest.ID, claimed.Invite.ID);
    }

    /** Under the lock: true while this invite is current; otherwise turns off and removes ONLY this send's link and row. */
    private static confirmOrGiveWay(claimed: ClaimedVisitInvite, context: SendContext): Promise<boolean> {
        const { Principal: principal } = context;
        return VisitInterviewInvites.runWithLock(claimed.Interview.ID, principal, context.Provider, async (txProvider) => {
            if (await VisitInterviewInvites.isCurrent(claimed, txProvider)) {
                return true;
            }
            await VisitInterviewInvites.revokeScopesForInvites([claimed.Invite.ID], principal, txProvider);
            await VisitInterviewInvites.deleteInvite(claimed.Invite.ID, principal, txProvider);
            return false;
        });
    }

    /**
     * Removes a send that did not go out, turning off its link first when it may have one. Answers
     * `Superseded` when the interview was cancelled or sent again meanwhile, else `Failed`.
     */
    private static async giveUp(
        claimed: ClaimedVisitInvite,
        mayHaveLink: boolean,
        context: SendContext,
    ): Promise<VisitInterviewSendOutcome> {
        const interviewID = claimed.Interview.ID;
        let current = true;
        try {
            // Read before the cleanup removes this send's row.
            current = await VisitInterviewInvites.isCurrent(claimed, context.Provider);
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: checking visit interview ${interviewID} after a failed send failed (${errorClassName(err)}).`);
        }
        await VisitInterviewInvites.cleanupOwnInvite(
            interviewID,
            claimed.Invite.ID,
            mayHaveLink,
            context.Principal,
            context.Provider,
        );
        return current ? 'Failed' : 'Superseded';
    }

    /** Names for the email, read once per application. */
    private static async emailInfoFor(applicationID: string, context: SendContext): Promise<VisitApplicationEmailInfo> {
        const key = applicationID.toLowerCase();
        const cached = context.EmailInfo.get(key);
        if (cached != null) {
            return cached;
        }
        const info = await VisitInterviewInvites.loadApplicationEmailInfo(applicationID, context.Provider);
        context.EmailInfo.set(key, info);
        return info;
    }

    /** Mints outside the lock, with this invite row as the Caliber subject. */
    private static mintLink(
        claimed: ClaimedVisitInvite,
        ttlHours: number,
        context: SendContext,
    ): Promise<{ Invite: MintedInvite; Link: string }> {
        const mint = VisitInterviewInvites.Seams.Mint ?? InterviewInvites.MintInvite;
        return mint(
            {
                StepID: claimed.Standard.CaliberStepID,
                Subject: { EntityName: VISIT_INTERVIEW_INVITE_ENTITY, ID: claimed.Invite.ID },
                Label: `Site visit interview ${claimed.Standard.Code}`,
                TTLHours: ttlHours,
            },
            context.Base,
            context.Principal,
            context.Provider,
        );
    }

    private static mailLink(
        claimed: ClaimedVisitInvite,
        minted: { Invite: MintedInvite; Link: string },
        emailInfo: VisitApplicationEmailInfo,
        principal: UserInfo,
    ): Promise<MailOutcome> {
        const email = ComposeVisitInvitationEmail({
            Organization: emailInfo.Organization,
            Applicant: emailInfo.Applicant,
            Program: emailInfo.Program,
            StandardStatement: claimed.Standard.Statement,
            MaxDurationSeconds: claimed.Limits.maxDurationSeconds,
            DueAt: claimed.Interview.DueAt,
            Link: minted.Link,
            InviteToken: minted.Invite.InviteToken,
        });
        return VisitInterviewInvites.sendMailWithTimeout(
            claimed.Interview.ID,
            email,
            claimed.Interview.PersonEmail,
            principal,
        );
    }

    /** Saves `SentAt`. The mail is already out, so a failure is only logged and the row stays. */
    private static async recordSent(claimed: ClaimedVisitInvite, context: SendContext): Promise<void> {
        try {
            await VisitInterviewInvites.markInviteSent(
                claimed.Invite.ID,
                VisitInterviewInvites.now(),
                context.Principal,
                context.Provider,
            );
        } catch (err: unknown) {
            LogError(
                `Credentialing Caliber: recording SentAt for visit interview ${claimed.Interview.ID} failed (${errorClassName(err)}).`,
            );
        }
    }

    private static async sendMailWithTimeout(
        interviewID: string,
        email: InvitationEmail,
        recipient: string,
        principal: UserInfo,
    ): Promise<MailOutcome> {
        const runIsolated = VisitInterviewInvites.Seams.RunMailIsolated
            ?? ((purpose, work) => RunOnCallerOrIsolatedProvider(purpose, undefined, work));
        const mail = VisitInterviewInvites.Seams.Mail ?? InterviewInvites.MailInvitation;
        const scheduleTimeout = VisitInterviewInvites.Seams.ScheduleTimeout ?? ((fn, ms) => {
            const handle = setTimeout(fn, ms);
            return () => clearTimeout(handle);
        });

        let timedOut = false;
        let cancelTimer: () => void = () => undefined;

        const mailPromise = Promise.resolve().then(() =>
            runIsolated('Credentialing Caliber visit interview mail', (mailProvider) =>
                mail(email, [recipient], principal, mailProvider),
            ),
        );

        // Attach a rejection handler so a late failure after timeout never becomes an unhandled rejection.
        mailPromise.catch((err: unknown) => {
            if (timedOut) {
                LogError(`Credentialing Caliber: late mail failure for visit interview ${interviewID} (${errorClassName(err)}).`);
            }
        });

        const timeoutPromise = new Promise<never>((_resolve, reject) => {
            cancelTimer = scheduleTimeout(() => {
                timedOut = true;
                reject(new VisitMailTimeoutError());
            }, VISIT_MAIL_TIMEOUT_MS);
        });

        try {
            return await Promise.race([mailPromise, timeoutPromise]);
        } finally {
            cancelTimer();
        }
    }

    private static async cleanupOwnInvite(
        interviewID: string,
        inviteID: string,
        revokeFirst: boolean,
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        if (revokeFirst) {
            try {
                await VisitInterviewInvites.revokeScopesForInvites([inviteID], principal, provider);
            } catch (err: unknown) {
                LogError(`Credentialing Caliber: turning off failed link for visit interview ${interviewID} failed (${errorClassName(err)}).`);
                // Keep the invite row when its link could not be turned off.
                return;
            }
        }
        try {
            await VisitInterviewInvites.deleteInvite(inviteID, principal, provider);
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: deleting failed invite row for visit interview ${interviewID} failed (${errorClassName(err)}).`);
        }
    }

    private static now(): Date {
        return (VisitInterviewInvites.Seams.Now ?? (() => new Date()))();
    }

    private static resolveProtocol(
        stepID: string,
        provider: IMetadataProvider,
    ): Promise<ResolvedStepLimits> {
        if (VisitInterviewInvites.Seams.ResolveProtocol != null) {
            return VisitInterviewInvites.Seams.ResolveProtocol(stepID, provider);
        }
        const system = SystemUser.Get('Checking Caliber Step limits for a site visit interview');
        return new EngineConfigGateway().ResolveProtocol(stepID, system, provider);
    }

    private static runWithLock<T>(
        interviewID: string,
        user: UserInfo,
        provider: IMetadataProvider,
        work: (txProvider: IMetadataProvider) => Promise<T>,
    ): Promise<T> {
        if (VisitInterviewInvites.Seams.RunWithLock != null) {
            return VisitInterviewInvites.Seams.RunWithLock(interviewID, user, provider, work);
        }
        const resource = `credcal-visit-invite:${interviewID.trim().toLowerCase()}`;
        return InterviewInvites.WithAppLock(resource, VISIT_INVITE_LOCK_BUSY_REASON, user, provider, () => work(provider));
    }

    private static async loadInterview(
        interviewID: string,
        provider: IMetadataProvider,
    ): Promise<VisitInterviewRecord | null> {
        if (VisitInterviewInvites.Seams.LoadInterview != null) {
            return VisitInterviewInvites.Seams.LoadInterview(interviewID, provider);
        }
        const system = SystemUser.Get('Reading a site visit interview for invitation');
        const rows = await SimpleRead<{
            ID: string;
            ApplicationID: string;
            StandardID: string;
            PersonEmail: string;
            DueAt: Date | string;
            Status: VisitInterviewStatus;
            __mj_UpdatedAt: Date | string;
        }>(
            provider,
            system,
            CredentialingEntity.SiteVisitInterview,
            `ID = '${QuoteSql(interviewID)}'`,
            ['ID', 'ApplicationID', 'StandardID', 'PersonEmail', 'DueAt', 'Status', '__mj_UpdatedAt'],
            undefined,
            1,
        );
        const row = rows[0];
        if (row == null) {
            return null;
        }
        return {
            ID: row.ID,
            ApplicationID: row.ApplicationID,
            StandardID: row.StandardID,
            PersonEmail: row.PersonEmail,
            DueAt: new Date(row.DueAt),
            Status: row.Status,
            UpdatedAt: new Date(row.__mj_UpdatedAt),
        };
    }

    private static async loadApplicationEmailInfo(
        applicationID: string,
        provider: IMetadataProvider,
    ): Promise<VisitApplicationEmailInfo> {
        if (VisitInterviewInvites.Seams.LoadApplicationEmailInfo != null) {
            return VisitInterviewInvites.Seams.LoadApplicationEmailInfo(applicationID, provider);
        }
        const system = SystemUser.Get('Reading application names for a site visit interview email');
        const applications = VisitInterviewInvites.viewOf(CredentialingEntity.Application, provider);
        const versions = VisitInterviewInvites.viewOf(CredentialingEntity.ProgramVersion, provider);
        const idSql = QuoteSql(applicationID);
        const [subjects, programs] = await Promise.all([
            SimpleRead<{ DisplayName: string }>(
                provider,
                system,
                CredentialingEntity.Subject,
                `ID IN (SELECT a.SubjectID FROM ${applications} AS a WHERE a.ID = '${idSql}')`,
                ['DisplayName'],
                undefined,
                1,
            ),
            SimpleRead<{ Name: string; AccreditingOrganization: string }>(
                provider,
                system,
                CredentialingEntity.Program,
                `ID IN (SELECT pv.ProgramID FROM ${versions} AS pv INNER JOIN ${applications} AS a ` +
                    `ON a.ProgramVersionID = pv.ID WHERE a.ID = '${idSql}')`,
                ['Name', 'AccreditingOrganization'],
                undefined,
                1,
            ),
        ]);
        const subject = subjects[0];
        const program = programs[0];
        if (subject == null || program == null) {
            throw new Error(`Subject or program for application ${applicationID} was not found.`);
        }
        return {
            Organization: program.AccreditingOrganization,
            Applicant: subject.DisplayName,
            Program: program.Name,
        };
    }

    /** The bracketed base view of an entity, for a subquery in a filter. */
    private static viewOf(entityName: string, provider: IMetadataProvider): string {
        const entity = provider.EntityByName(entityName);
        if (entity == null) {
            throw new Error(`The entity ${entityName} is not in this server's metadata.`);
        }
        return `[${entity.SchemaName}].[${entity.BaseView}]`;
    }

    private static async loadStandardInfo(
        standardID: string,
        provider: IMetadataProvider,
    ): Promise<VisitStandardInfo | null> {
        if (VisitInterviewInvites.Seams.LoadStandardInfo != null) {
            return VisitInterviewInvites.Seams.LoadStandardInfo(standardID, provider);
        }
        const system = SystemUser.Get('Reading standard and interview mapping for a site visit interview');
        const idSql = QuoteSql(standardID);
        const [standards, mappings] = await Promise.all([
            SimpleRead<{ ID: string; Code: string; Statement: string; ResponseType: string }>(
                provider,
                system,
                CredentialingEntity.Standard,
                `ID = '${idSql}'`,
                ['ID', 'Code', 'Statement', 'ResponseType'],
                undefined,
                1,
            ),
            SimpleRead<{ CaliberStepID: string }>(
                provider,
                system,
                INTERVIEW_STANDARD_ENTITY,
                `StandardID = '${idSql}'`,
                ['CaliberStepID'],
                undefined,
                1,
            ),
        ]);
        const standard = standards[0];
        const mapping = mappings[0];
        if (standard == null || mapping == null) {
            return null;
        }
        return {
            ID: standard.ID,
            Code: standard.Code,
            Statement: standard.Statement,
            ResponseType: standard.ResponseType,
            CaliberStepID: mapping.CaliberStepID,
        };
    }

    private static async loadInvitesForInterview(
        interviewID: string,
        provider: IMetadataProvider,
    ): Promise<VisitInviteRow[]> {
        if (VisitInterviewInvites.Seams.LoadInvitesForInterview != null) {
            return VisitInterviewInvites.Seams.LoadInvitesForInterview(interviewID, provider);
        }
        const system = SystemUser.Get('Reading visit interview invite rows');
        const rows = await SimpleRead<{
            ID: string;
            SiteVisitInterviewID: string;
            CaliberStepID: string;
            InviteScopeID: string | null;
            SentAt: Date | string | null;
            __mj_CreatedAt: Date | string;
        }>(
            provider,
            system,
            VISIT_INTERVIEW_INVITE_ENTITY,
            `SiteVisitInterviewID = '${QuoteSql(interviewID)}'`,
            ['ID', 'SiteVisitInterviewID', 'CaliberStepID', 'InviteScopeID', 'SentAt', '__mj_CreatedAt'],
            '__mj_CreatedAt ASC, ID ASC',
        );
        return rows.map((r) => ({
            ID: r.ID,
            SiteVisitInterviewID: r.SiteVisitInterviewID,
            CaliberStepID: r.CaliberStepID,
            InviteScopeID: r.InviteScopeID ?? null,
            SentAt: r.SentAt == null ? null : new Date(r.SentAt),
            CreatedAt: new Date(r.__mj_CreatedAt),
        }));
    }

    private static async createInvite(
        interviewID: string,
        stepID: string,
        user: UserInfo,
        provider: IMetadataProvider,
    ): Promise<VisitInviteRow> {
        if (VisitInterviewInvites.Seams.CreateInvite != null) {
            return VisitInterviewInvites.Seams.CreateInvite(interviewID, stepID, user, provider);
        }
        const row = await provider.GetEntityObject<mjBizAppsCredentialingCaliberVisitInterviewInviteEntity>(
            VISIT_INTERVIEW_INVITE_ENTITY,
            user,
        );
        row.NewRecord();
        row.SiteVisitInterviewID = interviewID;
        row.CaliberStepID = stepID;
        row.InviteScopeID = null;
        row.SentAt = null;
        if (!(await row.Save())) {
            throw new Error(`Recording the visit interview invite failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
        return {
            ID: row.ID,
            SiteVisitInterviewID: row.SiteVisitInterviewID,
            CaliberStepID: row.CaliberStepID,
            InviteScopeID: row.InviteScopeID,
            SentAt: row.SentAt,
            CreatedAt: row.__mj_CreatedAt ?? VisitInterviewInvites.now(),
        };
    }

    private static async updateInviteScope(
        inviteID: string,
        inviteScopeID: string,
        user: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        if (VisitInterviewInvites.Seams.UpdateInviteScope != null) {
            return VisitInterviewInvites.Seams.UpdateInviteScope(inviteID, inviteScopeID, user, provider);
        }
        const row = await VisitInterviewInvites.loadInviteEntity(inviteID, user, provider);
        if (row == null) {
            throw new Error(`Visit interview invite ${inviteID} was not found.`);
        }
        row.InviteScopeID = inviteScopeID;
        if (!(await row.Save())) {
            throw new Error(`Saving InviteScopeID failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
    }

    private static async markInviteSent(
        inviteID: string,
        sentAt: Date,
        user: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        if (VisitInterviewInvites.Seams.MarkInviteSent != null) {
            return VisitInterviewInvites.Seams.MarkInviteSent(inviteID, sentAt, user, provider);
        }
        const row = await VisitInterviewInvites.loadInviteEntity(inviteID, user, provider);
        if (row == null) {
            throw new Error(`Visit interview invite ${inviteID} was not found.`);
        }
        row.SentAt = sentAt;
        if (!(await row.Save())) {
            throw new Error(`Saving SentAt failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
    }

    private static async deleteInvite(
        inviteID: string,
        user: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        if (VisitInterviewInvites.Seams.DeleteInvite != null) {
            return VisitInterviewInvites.Seams.DeleteInvite(inviteID, user, provider);
        }
        const row = await VisitInterviewInvites.loadInviteEntity(inviteID, user, provider);
        if (row != null && !(await row.Delete())) {
            throw new Error(`Deleting visit interview invite failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
    }

    private static async loadInviteEntity(
        inviteID: string,
        user: UserInfo,
        provider: IMetadataProvider,
    ): Promise<mjBizAppsCredentialingCaliberVisitInterviewInviteEntity | null> {
        const row = await provider.GetEntityObject<mjBizAppsCredentialingCaliberVisitInterviewInviteEntity>(
            VISIT_INTERVIEW_INVITE_ENTITY,
            user,
        );
        return (await row.InnerLoad(CompositeKey.FromID(inviteID))) ? row : null;
    }

    private static async revokeScopesForInvites(
        inviteIDs: readonly string[],
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<number> {
        if (inviteIDs.length === 0) {
            return 0;
        }
        if (VisitInterviewInvites.Seams.RevokeScopesForInvites != null) {
            return VisitInterviewInvites.Seams.RevokeScopesForInvites(inviteIDs, principal, provider);
        }
        const uniqueIDs = DeduplicateIDs(inviteIDs);
        const subjectList = uniqueIDs.map((id) => `N'${QuoteSql(id)}'`).join(',');
        // Read the active scope list as the system user so no filter can silently omit an active link;
        // load and update each scope as the service principal (whose Update RLS restricts it to this entity).
        const system = SystemUser.Get('Finding active Caliber invite scopes to turn off');
        // SubjectID is text (nvarchar): compare against text literals, never convert SubjectID.
        const scopes = await SimpleRead<{ ID: string }>(
            provider,
            system,
            CALIBER_INVITE_SCOPE_ENTITY,
            `SubjectEntityName = N'${QuoteSql(VISIT_INTERVIEW_INVITE_ENTITY)}' AND Status = N'Active' AND SubjectID IN (${subjectList})`,
            ['ID'],
        );
        let turnedOff = 0;
        for (const s of scopes) {
            const entity = await provider.GetEntityObject<mjBizAppsCaliberInviteScopeEntity>(
                CALIBER_INVITE_SCOPE_ENTITY,
                principal,
            );
            if (!(await entity.InnerLoad(CompositeKey.FromID(s.ID)))) {
                throw new Error(`Invite scope ${s.ID} could not be loaded to turn off.`);
            }
            if (entity.Status === 'Revoked') {
                continue;
            }
            entity.Status = 'Revoked';
            if (!(await entity.Save())) {
                throw new Error(`Revoking invite scope ${s.ID} failed: ${entity.LatestResult?.CompleteMessage ?? 'unknown error'}`);
            }
            turnedOff++;
        }
        return turnedOff;
    }

    /**
     * One query: `Cancelled` interviews that have an invite row whose Caliber invite scope is still `Active`,
     * oldest `__mj_UpdatedAt` first, at most {@link TURN_OFF_CANCELLED_PER_RUN}.
     */
    private static async findCancelledWithActiveLinks(provider: IMetadataProvider): Promise<string[]> {
        const system = SystemUser.Get('Finding cancelled site visit interviews with active links');
        const invites = VisitInterviewInvites.viewOf(VISIT_INTERVIEW_INVITE_ENTITY, provider);
        const scopes = VisitInterviewInvites.viewOf(CALIBER_INVITE_SCOPE_ENTITY, provider);
        const filter =
            `Status = N'Cancelled' AND ID IN (` +
            `SELECT vii.SiteVisitInterviewID ` +
            `FROM ${invites} AS vii ` +
            `INNER JOIN ${scopes} AS sc ` +
            `ON sc.SubjectEntityName = N'${QuoteSql(VISIT_INTERVIEW_INVITE_ENTITY)}' ` +
            `AND sc.SubjectID = CAST(vii.ID AS NVARCHAR(36)) ` +
            `AND sc.Status = N'Active')`;
        const rows = await SimpleRead<{ ID: string }>(
            provider,
            system,
            CredentialingEntity.SiteVisitInterview,
            filter,
            ['ID'],
            '__mj_UpdatedAt ASC, ID ASC',
            TURN_OFF_CANCELLED_PER_RUN,
        );
        return rows.map((r) => r.ID);
    }
}
