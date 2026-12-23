import { CompositeKey, LogError, LogStatus, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCaliberInviteScopeEntity } from '@mj-biz-apps/caliber-entities';
import { EngineConfigGateway, RunOnCallerOrIsolatedProvider } from '@mj-biz-apps/caliber-server';
import { CredentialingEntity, type VisitInterviewStatus } from '@mj-biz-apps/credentialing-core';
import { QuoteSql, SystemUser, type VisitInterviewSendOutcome } from '@mj-biz-apps/credentialing-core-entities-server';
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
 *   then runs the same mint/record/check/mail/SentAt pipeline.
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
        const uniqueIDs = DeduplicateIDs(interviewIDs);
        const batchStartMs = VisitInterviewInvites.now().getTime();

        // Host-wide settings stop everybody; fail fast before the first claim.
        const base = InterviewInvites.RequiredBase();
        const principal = InterviewInvites.ResolveServicePrincipal();

        const standardCache = new Map<string, VisitStandardInfo | null>();
        const limitsCache = new Map<string, ResolvedStepLimits>();
        const appInfoCache = new Map<string, VisitApplicationEmailInfo>();
        const claimedList: ClaimedVisitInvite[] = [];

        // Phase 1: claim everybody first so waiting people appear as 'Sending', not 'Not Sent'.
        for (const id of uniqueIDs) {
            const lower = id.toLowerCase();
            try {
                const claim = await VisitInterviewInvites.prepareAndClaim(
                    id,
                    'first',
                    principal,
                    provider,
                    standardCache,
                    limitsCache,
                );
                if (claim.Kind === 'Claimed') {
                    claimedList.push(claim.Value);
                } else {
                    outcomes.set(lower, claim.Kind);
                }
            } catch (err: unknown) {
                LogError(`Credentialing Caliber: claiming visit interview ${id} failed (${errorClassName(err)}).`);
                outcomes.set(lower, 'Failed');
            }
        }

        // Phase 2: mint, record scope, check, mail and save SentAt one person at a time.
        for (let i = 0; i < claimedList.length; i++) {
            const elapsedMs = VisitInterviewInvites.now().getTime() - batchStartMs;
            if (elapsedMs >= VISIT_BATCH_BUDGET_MS) {
                for (let j = i; j < claimedList.length; j++) {
                    const remaining = claimedList[j];
                    await VisitInterviewInvites.cleanupOwnInvite(
                        remaining.Interview.ID,
                        remaining.Invite.ID,
                        false,
                        principal,
                        provider,
                    );
                    outcomes.set(remaining.Interview.ID.toLowerCase(), 'Failed');
                }
                break;
            }
            const claimed = claimedList[i];
            const outcome = await VisitInterviewInvites.finishClaimedInvite(
                claimed,
                appInfoCache,
                base,
                principal,
                provider,
            );
            outcomes.set(claimed.Interview.ID.toLowerCase(), outcome);
        }

        return outcomes;
    }

    /** Claims a new invite for one interview (revoking earlier active links), then mints, checks and mails it. */
    public static async SendAgain(
        interviewID: string,
        provider: IMetadataProvider,
    ): Promise<VisitInterviewSendOutcome> {
        const base = InterviewInvites.RequiredBase();
        const principal = InterviewInvites.ResolveServicePrincipal();
        let claim: ClaimResult;
        try {
            claim = await VisitInterviewInvites.prepareAndClaim(
                interviewID,
                'again',
                principal,
                provider,
                new Map(),
                new Map(),
            );
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: claiming resend for visit interview ${interviewID} failed (${errorClassName(err)}).`);
            return 'Failed';
        }
        if (claim.Kind !== 'Claimed') {
            return claim.Kind;
        }
        return VisitInterviewInvites.finishClaimedInvite(claim.Value, new Map(), base, principal, provider);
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

    private static async prepareAndClaim(
        interviewID: string,
        mode: 'first' | 'again',
        principal: UserInfo,
        provider: IMetadataProvider,
        standardCache: Map<string, VisitStandardInfo | null>,
        limitsCache: Map<string, ResolvedStepLimits>,
    ): Promise<ClaimResult> {
        // Pre-lock reads: check standard mapping and MaxAttempts === 1 before taking the lock.
        const initial = await VisitInterviewInvites.loadInterview(interviewID, provider);
        if (initial == null) {
            return { Kind: 'Failed' };
        }
        const standardKey = initial.StandardID.toLowerCase();
        let standard = standardCache.get(standardKey);
        if (standard === undefined) {
            standard = await VisitInterviewInvites.loadStandardInfo(initial.StandardID, provider);
            standardCache.set(standardKey, standard);
        }
        if (standard == null || standard.ResponseType === 'Assessment') {
            LogError(`Credentialing Caliber: visit interview ${interviewID} standard has no eligible Caliber Step.`);
            return { Kind: 'Failed' };
        }
        const stepKey = standard.CaliberStepID.toLowerCase();
        let limits = limitsCache.get(stepKey);
        if (limits === undefined) {
            limits = await VisitInterviewInvites.resolveProtocol(standard.CaliberStepID, provider);
            limitsCache.set(stepKey, limits);
        }
        if (limits.maxAttempts !== 1) {
            LogError(`Credentialing Caliber: visit interview ${interviewID} Step does not enforce MaxAttempts = 1.`);
            return { Kind: 'Failed' };
        }

        const resolvedStandard = standard;
        const resolvedLimits = limits;
        return VisitInterviewInvites.runWithLock(interviewID, principal, provider, async (txProvider) => {
            const fresh = await VisitInterviewInvites.loadInterview(interviewID, txProvider);
            if (fresh == null) {
                return { Kind: 'Failed' };
            }
            if (fresh.Status !== 'Open' || fresh.DueAt.getTime() <= VisitInterviewInvites.now().getTime()) {
                return { Kind: 'Superseded' };
            }
            const existing = await VisitInterviewInvites.loadInvitesForInterview(fresh.ID, txProvider);
            if (mode === 'first') {
                if (existing.length > 0) {
                    return { Kind: 'Superseded' };
                }
            } else if (existing.length > 0) {
                await VisitInterviewInvites.revokeScopesForInvites(
                    existing.map((e) => e.ID),
                    principal,
                    txProvider,
                );
            }
            const invite = await VisitInterviewInvites.createInvite(
                fresh.ID,
                resolvedStandard.CaliberStepID,
                principal,
                txProvider,
            );
            return {
                Kind: 'Claimed',
                Value: {
                    Interview: fresh,
                    Invite: invite,
                    Standard: resolvedStandard,
                    Limits: resolvedLimits,
                },
            };
        });
    }

    private static async finishClaimedInvite(
        claimed: ClaimedVisitInvite,
        appInfoCache: Map<string, VisitApplicationEmailInfo>,
        base: string,
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<VisitInterviewSendOutcome> {
        const interviewID = claimed.Interview.ID;
        const inviteID = claimed.Invite.ID;

        // Load application email details (once per application) before minting.
        let appInfo: VisitApplicationEmailInfo;
        try {
            const appKey = claimed.Interview.ApplicationID.toLowerCase();
            const cached = appInfoCache.get(appKey);
            if (cached != null) {
                appInfo = cached;
            } else {
                appInfo = await VisitInterviewInvites.loadApplicationEmailInfo(claimed.Interview.ApplicationID, provider);
                appInfoCache.set(appKey, appInfo);
            }
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: loading email details for visit interview ${interviewID} failed (${errorClassName(err)}).`);
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, inviteID, false, principal, provider);
            return 'Failed';
        }

        // Compute TTLHours right before the mint from the DueAt read in the claim.
        const remainingMs = claimed.Interview.DueAt.getTime() - VisitInterviewInvites.now().getTime();
        if (remainingMs <= 0) {
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, inviteID, false, principal, provider);
            return 'Failed';
        }
        const ttlHours = remainingMs / 3_600_000;

        // Mint outside the lock with this invite row as the Caliber subject.
        let minted: { Invite: MintedInvite; Link: string };
        try {
            const mint = VisitInterviewInvites.Seams.Mint ?? InterviewInvites.MintInvite;
            minted = await mint(
                {
                    StepID: claimed.Standard.CaliberStepID,
                    Subject: { EntityName: VISIT_INTERVIEW_INVITE_ENTITY, ID: inviteID },
                    Label: `Site visit interview ${claimed.Standard.Code}`,
                    TTLHours: ttlHours,
                },
                base,
                principal,
                provider,
            );
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: minting link for visit interview ${interviewID} failed (${errorClassName(err)}).`);
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, inviteID, true, principal, provider);
            return 'Failed';
        }

        // Record the scope on this invite row before checking and mailing.
        try {
            await VisitInterviewInvites.updateInviteScope(inviteID, minted.Invite.InviteScopeID, principal, provider);
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: recording scope for visit interview ${interviewID} failed (${errorClassName(err)}).`);
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, inviteID, true, principal, provider);
            return 'Failed';
        }

        // Check under the lock: give way without mailing if no longer Open or a newer invite exists.
        let stillCurrent = false;
        try {
            stillCurrent = await VisitInterviewInvites.runWithLock(interviewID, principal, provider, async (txProvider) => {
                const fresh = await VisitInterviewInvites.loadInterview(interviewID, txProvider);
                const invites = await VisitInterviewInvites.loadInvitesForInterview(interviewID, txProvider);
                const newest = NewestByCreatedAtThenID(invites);
                const current = fresh != null && fresh.Status === 'Open' && newest != null && UUIDsEqual(newest.ID, inviteID);
                if (current) {
                    return true;
                }
                // Give way: turn off and remove ONLY this send's row and link.
                await VisitInterviewInvites.revokeScopesForInvites([inviteID], principal, txProvider);
                await VisitInterviewInvites.deleteInvite(inviteID, principal, txProvider);
                return false;
            });
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: pre-mail check for visit interview ${interviewID} failed (${errorClassName(err)}).`);
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, inviteID, true, principal, provider);
            return 'Failed';
        }
        if (!stillCurrent) {
            return 'Superseded';
        }

        // Compose and mail on an isolated provider with a 30-second timeout.
        const email = ComposeVisitInvitationEmail({
            Organization: appInfo.Organization,
            Applicant: appInfo.Applicant,
            Program: appInfo.Program,
            StandardStatement: claimed.Standard.Statement,
            MaxDurationSeconds: claimed.Limits.maxDurationSeconds,
            DueAt: claimed.Interview.DueAt,
            Link: minted.Link,
            InviteToken: minted.Invite.InviteToken,
        });
        let mailOutcome: MailOutcome;
        try {
            mailOutcome = await VisitInterviewInvites.sendMailWithTimeout(
                interviewID,
                email,
                claimed.Interview.PersonEmail,
                principal,
            );
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: mailing invitation for visit interview ${interviewID} failed (${errorClassName(err)}).`);
            await VisitInterviewInvites.cleanupOwnInvite(interviewID, inviteID, true, principal, provider);
            return 'Failed';
        }

        // The mail went out: if saving SentAt fails, log and answer 'Sent', keeping the row.
        try {
            await VisitInterviewInvites.markInviteSent(inviteID, VisitInterviewInvites.now(), principal, provider);
        } catch (err: unknown) {
            LogError(`Credentialing Caliber: recording SentAt for visit interview ${interviewID} failed (${errorClassName(err)}).`);
        }
        LogStatus(
            `Credentialing Caliber: visit interview ${interviewID} invitation sent on invite scope ${minted.Invite.InviteScopeID}${mailOutcome.DryRun ? ' (mail dry run)' : ''}.`,
        );
        return 'Sent';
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
        }>(
            provider,
            system,
            CredentialingEntity.SiteVisitInterview,
            `ID = '${QuoteSql(interviewID)}'`,
            ['ID', 'ApplicationID', 'StandardID', 'PersonEmail', 'DueAt', 'Status'],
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
        const apps = await SimpleRead<{ SubjectID: string; ProgramVersionID: string }>(
            provider,
            system,
            CredentialingEntity.Application,
            `ID = '${QuoteSql(applicationID)}'`,
            ['SubjectID', 'ProgramVersionID'],
            undefined,
            1,
        );
        const app = apps[0];
        if (app == null) {
            throw new Error(`Application ${applicationID} was not found.`);
        }
        const [subjects, versions] = await Promise.all([
            SimpleRead<{ DisplayName: string }>(
                provider,
                system,
                CredentialingEntity.Subject,
                `ID = '${QuoteSql(app.SubjectID)}'`,
                ['DisplayName'],
                undefined,
                1,
            ),
            SimpleRead<{ ProgramID: string }>(
                provider,
                system,
                CredentialingEntity.ProgramVersion,
                `ID = '${QuoteSql(app.ProgramVersionID)}'`,
                ['ProgramID'],
                undefined,
                1,
            ),
        ]);
        const subject = subjects[0];
        const version = versions[0];
        if (subject == null || version == null) {
            throw new Error(`Subject or program version for application ${applicationID} was not found.`);
        }
        const programs = await SimpleRead<{ Name: string; AccreditingOrganizationID: string }>(
            provider,
            system,
            CredentialingEntity.Program,
            `ID = '${QuoteSql(version.ProgramID)}'`,
            ['Name', 'AccreditingOrganizationID'],
            undefined,
            1,
        );
        const program = programs[0];
        if (program == null) {
            throw new Error(`Program ${version.ProgramID} was not found.`);
        }
        const orgs = await SimpleRead<{ Name: string }>(
            provider,
            system,
            CredentialingEntity.AccreditingOrganization,
            `ID = '${QuoteSql(program.AccreditingOrganizationID)}'`,
            ['Name'],
            undefined,
            1,
        );
        const org = orgs[0];
        if (org == null) {
            throw new Error(`Accrediting organization ${program.AccreditingOrganizationID} was not found.`);
        }
        return {
            Organization: org.Name,
            Applicant: subject.DisplayName,
            Program: program.Name,
        };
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
        const invites = provider.EntityByName(VISIT_INTERVIEW_INVITE_ENTITY);
        if (invites == null) {
            throw new Error(`The entity ${VISIT_INTERVIEW_INVITE_ENTITY} is not in this server's metadata.`);
        }
        const scopes = provider.EntityByName(CALIBER_INVITE_SCOPE_ENTITY);
        if (scopes == null) {
            throw new Error(`The entity ${CALIBER_INVITE_SCOPE_ENTITY} is not in this server's metadata.`);
        }
        const filter =
            `Status = N'Cancelled' AND ID IN (` +
            `SELECT vii.SiteVisitInterviewID ` +
            `FROM [${invites.SchemaName}].[${invites.BaseView}] AS vii ` +
            `INNER JOIN [${scopes.SchemaName}].[${scopes.BaseView}] AS sc ` +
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
