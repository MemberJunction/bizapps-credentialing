import { ActionEngineServer } from '@memberjunction/actions';
import type { ActionParam } from '@memberjunction/actions-base';
import { CompositeKey, DatabaseProviderBase, LogError, LogStatus, RunInEntityTransaction, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';
import { EscapeSQLString } from '@memberjunction/global';
import { ComposeSessionLink, ComposeSubjectLink, getSessionHostConfig, ORIGINAL_HOST_ROUTE, REDEEMED_MARKER_PARAM } from '@mj-biz-apps/caliber-server';
import { CredentialingEntity, type StartAssessmentOutput } from '@mj-biz-apps/credentialing-core';
import { ApplicationScopeSupport, QuoteSql, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import type { mjBizAppsCredentialingCaliberInterviewInviteEntity } from '@mj-biz-apps/credentialing-caliber-entities';
import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import {
    APPLICATIONS_ENTITY,
    INTERVIEW_INVITE_ENTITY,
    INTERVIEW_STANDARD_ENTITY,
    MINT_WIDGET_INVITE_ACTION,
    SERVICE_USER_EMAIL,
    SERVICE_USER_ID,
} from './constants.js';
import { InviteMailer, type MailOutcome } from './InviteMailer.js';
import {
    BuildMintParamsFor,
    ComposeInvitationEmail,
    GroupTargetsByStep,
    MergeStepTargets,
    PlanPendingInvites,
    ReadMintOutput,
    ResolveRecipients,
    SelectInviteTargets,
    type AssessmentTiming,
    type ExistingInvite,
    type InterviewStandardRow,
    type InvitationEmail,
    type InviteTarget,
    type MintInviteRequest,
    type MintedInvite,
    type StandardRow,
} from './InviteMapping.js';

/** The outcome of one Action run the add-on starts. */
export interface ActionRunOutcome {
    Success: boolean;
    Message: string | null;
    Params: ActionParam[];
}

/** Everything an invitation run needs to know about one application, read as the system user. */
export interface ApplicationInviteContext {
    ApplicationID: string;
    SubjectID: string;
    Status: mjBizAppsCredentialingApplicationEntity['Status'];
    IsHistorical: boolean;
    ProgramName: string;
    Targets: InviteTarget[];
    /** Standard IDs (lower case) this application already has an `InterviewInvite` for. */
    AlreadyInvited: ReadonlySet<string>;
    Recipients: string[];
}

/** One invitation sent. Never carries the token. */
export interface SentInvite {
    StandardID: string;
    StandardCode: string;
    CaliberStepID: string;
    InviteScopeID: string;
    InterviewInviteID: string;
    DryRun: boolean;
}

/** A pending `InterviewInvite` row this run recorded, before minting and mailing, for one standard. */
export interface PendingInvite {
    InterviewInviteID: string;
    Target: InviteTarget;
}

/** A pending row older than this is a run that stopped before marking it sent; the next run replaces it. */
export const STALE_PENDING_INVITE_MINUTES = 30;

/** Drafts one sweep invites at most; the next sweep, five minutes later, takes the rest. */
export const DUE_DRAFTS_PER_SWEEP = 100;

/** What {@link InterviewInvites.SendForDueDrafts} did. */
export interface DueDraftsOutcome {
    Sent: SentInvite[];
    /** One sentence per application whose invitation failed; the others were still sent. */
    Failures: string[];
}

/** What a second run is told when another run held the application's invitation lock past the wait. */
export const INVITE_LOCK_BUSY_REASON = 'Interview invitations for this application are being sent right now. Try again in a moment.';

/** Below mssql's default 15 000 ms request timeout, as Credentialing's `LOCK_TIMEOUT_MS`. */
const INVITE_LOCK_TIMEOUT_MS = 14000;

/** Test seams: each replaces one boundary (the database, an Action run, MJ Communication). */
export interface InterviewInviteSeams {
    LoadContext?: (applicationID: string, timing: AssessmentTiming, provider: IMetadataProvider) => Promise<ApplicationInviteContext>;
    RunAction?: (actionName: string, params: ActionParam[], user: UserInfo, provider: IMetadataProvider) => Promise<ActionRunOutcome>;
    ServicePrincipal?: () => UserInfo;
    InviteBase?: () => string | null;
    Mail?: (email: InvitationEmail, recipients: readonly string[], user: UserInfo, provider: IMetadataProvider) => Promise<MailOutcome>;
    /** Under the application's lock: records a pending row for each of `targets` that may be invited, and returns them. */
    ClaimPending?: (applicationID: string, targets: readonly InviteTarget[], user: UserInfo, provider: IMetadataProvider) => Promise<PendingInvite[]>;
    /** Marks pending rows sent on the minted invite scope. */
    MarkSent?: (pending: readonly PendingInvite[], inviteScopeID: string, sentAt: Date, user: UserInfo, provider: IMetadataProvider) => Promise<void>;
    /** The live Drafts with a mapped `Before Submission` standard that has no invitation yet, newest first. */
    FindDueDrafts?: (now: Date, provider: IMetadataProvider) => Promise<string[]>;
    /** Removes pending rows whose mint or mail failed, so a retry invites them again. */
    ReleasePending?: (pending: readonly PendingInvite[], user: UserInfo, provider: IMetadataProvider) => Promise<void>;
}

interface AppHeader {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: mjBizAppsCredentialingApplicationEntity['Status'];
    Kind: mjBizAppsCredentialingApplicationEntity['Kind'];
    IsHistorical: boolean | number;
}

/**
 * Sends Caliber interview invitations for an application's mapped Assessment standards, at most once per standard:
 *
 * 1. under the application's lock, records a pending `InterviewInvite` row for each standard that has none (a
 *    standard with any row, sent or being sent, is skipped; a pending row a stopped run left is replaced after
 *    {@link STALE_PENDING_INVITE_MINUTES});
 * 2. mints one Caliber invite per Caliber Step (the application is the invite's subject; standards mapped to one
 *    Step share its single interview) and mails the link to the subject's contacts through MJ Communication;
 * 3. marks the rows sent on the minted invite scope. A failed mint or mail removes the pending rows, so a retry
 *    sends them (the sweep leaves them, and retries once they are stale).
 *
 * The token goes only into the emailed link; the mint runs without an action log, and the mail's Communication Log
 * withholds the link (`InviteMailer`), so the token is not persisted either.
 */
export class InterviewInvites {
    public static readonly Seams: InterviewInviteSeams = {};

    /**
     * Sends invitations for `timing`'s mapped standards that have no `InterviewInvite` yet. `RequireLiveDraft` sends
     * nothing unless the application is a non-historical Draft (checked before any mint).
     * `RetryWhenStale` leaves the pending rows of a failed send in place, so the next attempt waits
     * {@link STALE_PENDING_INVITE_MINUTES}: a sweep would otherwise mint a new invite on every pass while mail is down.
     */
    public static async SendForApplication(
        input: { ApplicationID: string; Timing: AssessmentTiming; RequireLiveDraft?: boolean; RetryWhenStale?: boolean },
        provider: IMetadataProvider,
    ): Promise<{ Context: ApplicationInviteContext; Sent: SentInvite[] }> {
        const context = await (InterviewInvites.Seams.LoadContext ?? InterviewInvites.loadContext)(input.ApplicationID, input.Timing, provider);
        if (input.RequireLiveDraft === true && (context.IsHistorical || context.Status !== 'Draft')) {
            return { Context: context, Sent: [] };
        }
        // A first cut without the lock; ClaimPending decides again under it.
        const targets = context.Targets.filter((t) => !context.AlreadyInvited.has(t.StandardID.toLowerCase()));
        if (targets.length === 0) {
            return { Context: context, Sent: [] };
        }
        const base = InterviewInvites.RequiredBase();
        const principal = InterviewInvites.ResolveServicePrincipal();
        const claim = InterviewInvites.Seams.ClaimPending ?? InterviewInvites.claimPending;
        const sent: SentInvite[] = [];
        for (const group of GroupTargetsByStep(targets)) {
            const pending = await claim(context.ApplicationID, group, principal, provider);
            if (pending.length > 0) {
                sent.push(...(await InterviewInvites.sendGroup(context, pending, base, principal, provider, input.RetryWhenStale === true)));
            }
        }
        return { Context: context, Sent: sent };
    }

    /**
     * Sends the `Before Submission` invitations of every live Draft still waiting for one ({@link DUE_DRAFTS_PER_SWEEP}
     * at a time). It reads what is missing rather than reacting to the application's creation, so an application
     * created while the server was down, or before its standard was mapped, is invited too.
     */
    public static async SendForDueDrafts(provider: IMetadataProvider, now: Date = new Date()): Promise<DueDraftsOutcome> {
        const due = await (InterviewInvites.Seams.FindDueDrafts ?? InterviewInvites.findDueDrafts)(now, provider);
        const outcome: DueDraftsOutcome = { Sent: [], Failures: [] };
        for (const applicationID of due) {
            try {
                const { Sent } = await InterviewInvites.SendForApplication(
                    { ApplicationID: applicationID, Timing: 'Before Submission', RequireLiveDraft: true, RetryWhenStale: true },
                    provider,
                );
                outcome.Sent.push(...Sent);
            } catch (err: unknown) {
                outcome.Failures.push(`Application ${applicationID}: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        return outcome;
    }

    /** The default `FindDueDrafts`, as the system user: one query per mapped `Before Submission` standard. */
    private static async findDueDrafts(now: Date, provider: IMetadataProvider): Promise<string[]> {
        const system = SystemUser.Get('Finding applications waiting for a Caliber interview invitation');
        const mappings = await SimpleRead<{ StandardID: string }>(provider, system, INTERVIEW_STANDARD_ENTITY, '', ['StandardID']);
        if (mappings.length === 0) {
            return [];
        }
        const invites = provider.EntityByName(INTERVIEW_INVITE_ENTITY);
        if (invites == null) {
            throw new Error(`The entity ${INTERVIEW_INVITE_ENTITY} is not in this server's metadata.`);
        }
        const standards = await SimpleRead<{ ID: string; ProgramVersionID: string }>(provider, system, CredentialingEntity.Standard,
            `ResponseType = N'Assessment' AND AssessmentTiming = N'Before Submission' AND ID IN (${mappings.map((m) => `'${QuoteSql(m.StandardID)}'`).join(',')})`,
            ['ID', 'ProgramVersionID']);
        const staleBefore = new Date(now.getTime() - STALE_PENDING_INVITE_MINUTES * 60_000).toISOString();
        const found = await Promise.all(standards.map((s) =>
            SimpleRead<{ ID: string; __mj_CreatedAt: Date | string }>(provider, system, CredentialingEntity.Application,
                `Status = N'Draft' AND IsHistorical = 0 AND ProgramVersionID = '${QuoteSql(s.ProgramVersionID)}' AND ID NOT IN (` +
                    `SELECT ApplicationID FROM [${invites.SchemaName}].[${invites.BaseView}] ` +
                    `WHERE StandardID = '${QuoteSql(s.ID)}' AND (SentAt IS NOT NULL OR __mj_CreatedAt >= '${staleBefore}'))`,
                ['ID', '__mj_CreatedAt'], '__mj_CreatedAt DESC', DUE_DRAFTS_PER_SWEEP)));
        const newestFirst = found.flat().sort((a, b) => new Date(b.__mj_CreatedAt).getTime() - new Date(a.__mj_CreatedAt).getTime());
        return Array.from(new Map(newestFirst.map((a) => [a.ID.toLowerCase(), a.ID])).values()).slice(0, DUE_DRAFTS_PER_SWEEP);
    }

    /** Mints one invite for a Step's pending standards, mails it, and marks the rows sent. */
    private static async sendGroup(
        context: ApplicationInviteContext,
        pending: readonly PendingInvite[],
        base: string,
        principal: UserInfo,
        provider: IMetadataProvider,
        retryWhenStale: boolean,
    ): Promise<SentInvite[]> {
        const target = MergeStepTargets(pending.map((p) => p.Target));
        let invite: MintedInvite;
        let outcome: MailOutcome;
        try {
            const minted = await InterviewInvites.mint(target, context.ApplicationID, base, principal, provider);
            invite = minted.Invite;
            const link = minted.Link;
            const email = ComposeInvitationEmail({
                ProgramName: context.ProgramName,
                StandardCode: target.StandardCode,
                StandardStatement: target.StandardStatement,
                Link: link,
                ExpiresAt: invite.ExpiresAt,
            });
            outcome = await InterviewInvites.MailInvitation(email, context.Recipients, principal, provider);
        } catch (err: unknown) {
            if (!retryWhenStale) {
                await InterviewInvites.releaseQuietly(pending, principal, provider);
            }
            throw err;
        }
        // The mail went out: from here a failure leaves the rows pending, never sends again until they go stale.
        await (InterviewInvites.Seams.MarkSent ?? InterviewInvites.markSent)(pending, invite.InviteScopeID, new Date(), principal, provider);
        LogStatus(
            `Credentialing Caliber: invitation for assessment ${target.StandardCode} of application ${context.ApplicationID} ` +
                `sent on invite scope ${invite.InviteScopeID}${outcome.DryRun ? ' (mail dry run)' : ''}.`,
        );
        return pending.map((p) => ({
            StandardID: p.Target.StandardID,
            StandardCode: p.Target.StandardCode,
            CaliberStepID: p.Target.CaliberStepID,
            InviteScopeID: invite.InviteScopeID,
            InterviewInviteID: p.InterviewInviteID,
            DryRun: outcome.DryRun,
        }));
    }

    /**
     * A new link to an already invited standard's interview, for the applicant's own screen: no mail, and no new
     * `InterviewInvite` row. The returned `Url` holds the token; the caller hands it to the applicant and keeps nothing.
     */
    public static async MintLink(target: InviteTarget, applicationID: string, provider: IMetadataProvider): Promise<Pick<StartAssessmentOutput, 'Url' | 'ExpiresAt'>> {
        const base = InterviewInvites.RequiredBase();
        const principal = InterviewInvites.ResolveServicePrincipal();
        const { Invite, Link } = await InterviewInvites.mint(target, applicationID, base, principal, provider);
        return { Url: Link, ExpiresAt: Invite.ExpiresAt.toISOString() };
    }

    /**
     * The address of an interview the applicant's browser tab already opened. It carries no credential: Caliber's page
     * finds the interview by what it kept in that tab, and shows an expired link anywhere else.
     */
    public static ContinueLink(stepID: string): string {
        const link = ComposeSessionLink(InterviewInvites.RequiredBase(), stepID);
        if (link == null) {
            throw new Error('No address could be composed for the interview in progress.');
        }
        const url = new URL(link);
        url.searchParams.set(REDEEMED_MARKER_PARAM, '1');
        return url.toString();
    }

    /** Mints one invite for any subject (application or visit interview invite) and composes its link. */
    public static async MintInvite(
        request: MintInviteRequest,
        base: string,
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<{ Invite: MintedInvite; Link: string }> {
        const run = InterviewInvites.Seams.RunAction ?? InterviewInvites.runAction;
        const minted = await run(MINT_WIDGET_INVITE_ACTION, BuildMintParamsFor(request), principal, provider);
        if (!minted.Success) {
            throw new Error(`Caliber did not mint an interview invite (${request.Label}): ${minted.Message ?? 'no reason was given'}`);
        }
        const invite = ReadMintOutput(minted.Params);
        const link = ComposeSubjectLink(base, request.StepID, invite.InviteToken);
        if (link == null) {
            throw new Error('No interview link could be composed for the invitation.');
        }
        return { Invite: invite, Link: link };
    }

    /** Mails an invitation email through MJ Communication (or the configured mail test seam). */
    public static MailInvitation(
        email: InvitationEmail,
        recipients: readonly string[],
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<MailOutcome> {
        const mail = InterviewInvites.Seams.Mail ?? ((e, r, u, p) => new InviteMailer().Send(e, r, u, p));
        return mail(email, recipients, principal, provider);
    }

    /** Mints one invite for `target` with the application as its subject, and composes its link. */
    private static mint(
        target: InviteTarget,
        applicationID: string,
        base: string,
        principal: UserInfo,
        provider: IMetadataProvider,
    ): Promise<{ Invite: MintedInvite; Link: string }> {
        return InterviewInvites.MintInvite(
            {
                StepID: target.CaliberStepID,
                Subject: { EntityName: APPLICATIONS_ENTITY, ID: applicationID },
                Label: `Credentialing assessment ${target.StandardCode}`,
                TTLHours: target.InviteTTLHours,
            },
            base,
            principal,
            provider,
        );
    }

    /** Returns the public interview base URL, or throws if `MJAPI_PUBLIC_URL` is not configured. */
    public static RequiredBase(): string {
        const base = (InterviewInvites.Seams.InviteBase ?? InterviewInvites.inviteBase)();
        if (base == null) {
            throw new Error('MJAPI_PUBLIC_URL is not set, so no interview link can be composed for the invitation.');
        }
        return base;
    }

    /** Returns the active service principal, honoring the test seam when set. */
    public static ResolveServicePrincipal(): UserInfo {
        return (InterviewInvites.Seams.ServicePrincipal ?? InterviewInvites.ServicePrincipal)();
    }

    private static async releaseQuietly(pending: readonly PendingInvite[], principal: UserInfo, provider: IMetadataProvider): Promise<void> {
        try {
            await (InterviewInvites.Seams.ReleasePending ?? InterviewInvites.releasePending)(pending, principal, provider);
        } catch (err: unknown) {
            // The send's own error is the one to report; the rows go stale and the next run replaces them.
            LogError(`Credentialing Caliber: removing pending interview invitations failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    /** Runs a registered Action as `user`. Used for Caliber's mint (without an action log) and Credentialing's hook Actions. */
    public static async RunAction(
        actionName: string,
        params: ActionParam[],
        user: UserInfo,
        provider: IMetadataProvider,
        skipActionLog: boolean,
    ): Promise<ActionRunOutcome> {
        await ActionEngineServer.Instance.Config(false, user, provider);
        const action = ActionEngineServer.Instance.GetActionByName(actionName);
        if (action == null) {
            throw new Error(`The Action '${actionName}' is not registered on this server.`);
        }
        const result = await ActionEngineServer.Instance.RunAction({
            Action: action,
            ContextUser: user,
            Params: params,
            Filters: [],
            Provider: provider,
            SkipActionLog: skipActionLog,
        });
        return { Success: result.Success, Message: result.Message ?? null, Params: result.Params ?? params };
    }

    private static runAction(actionName: string, params: ActionParam[], user: UserInfo, provider: IMetadataProvider): Promise<ActionRunOutcome> {
        // Only the mint goes through here, and its output carries the raw invite token: no action log.
        return InterviewInvites.RunAction(actionName, params, user, provider, true);
    }

    private static inviteBase(): string | null {
        const publicUrl = getSessionHostConfig().publicUrl;
        return publicUrl == null ? null : `${publicUrl}${ORIGINAL_HOST_ROUTE}`;
    }

    /** The add-on's service principal, which holds Caliber Operator and the `InterviewInvite` grants. */
    public static ServicePrincipal(): UserInfo {
        const principal = UserCache.Instance.UserByID(SERVICE_USER_ID);
        if (principal == null || !principal.IsActive) {
            throw new Error(`The Credentialing Caliber service user (${SERVICE_USER_EMAIL}) is missing or inactive; push this add-on's metadata.`);
        }
        return principal;
    }

    /**
     * Runs `work` inside a single entity transaction holding a transaction-owned SQL Server application lock
     * (`sp_getapplock`). Shared by certification and site-visit invitation flows.
     */
    public static async WithAppLock<T>(
        resource: string,
        busyReason: string,
        user: UserInfo,
        provider: IMetadataProvider,
        work: () => Promise<T>,
    ): Promise<T> {
        if (!(provider instanceof DatabaseProviderBase) || !provider.SupportsEntityTransactions) {
            throw new Error('Interview invitations need a database provider; this run is not on the server.');
        }
        return RunInEntityTransaction(provider, async () => {
            const rows = await provider.ExecuteSQL<{ Result: number }>(
                `DECLARE @Result INT;
                 EXEC @Result = sp_getapplock @Resource = N'${EscapeSQLString(resource)}', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = ${INVITE_LOCK_TIMEOUT_MS};
                 SELECT @Result AS Result;`,
                undefined,
                { description: `Interview invitation lock ${resource}` },
                user,
            );
            const result = rows?.[0]?.Result;
            if (result == null || result < 0) {
                throw new Error(result === -1 ? busyReason : `The interview invitation lock could not be taken (sp_getapplock returned ${result ?? 'nothing'}).`);
            }
            return work();
        });
    }

    /**
     * The default `ClaimPending`: in an entity transaction on `provider`, takes the application's invitation lock
     * (`sp_getapplock`, transaction-owned, Credentialing's `AuthoringLock` pattern), re-reads the application's
     * `InterviewInvite` rows, and inserts a pending row for each standard {@link PlanPendingInvites} admits.
     */
    private static async claimPending(applicationID: string, targets: readonly InviteTarget[], user: UserInfo, provider: IMetadataProvider): Promise<PendingInvite[]> {
        const resource = `credcal-invite:${applicationID.trim().toLowerCase()}`;
        return InterviewInvites.WithAppLock(resource, INVITE_LOCK_BUSY_REASON, user, provider, async () => {
            const existing = await SimpleRead<{ ID: string; StandardID: string; SentAt: Date | string | null; __mj_CreatedAt: Date | string }>(
                provider, user, INTERVIEW_INVITE_ENTITY, `ApplicationID = '${QuoteSql(applicationID)}'`, ['ID', 'StandardID', 'SentAt', '__mj_CreatedAt']);
            const plan = PlanPendingInvites(
                targets,
                existing.map((e): ExistingInvite => ({
                    ID: e.ID,
                    StandardID: e.StandardID,
                    SentAt: e.SentAt == null ? null : new Date(e.SentAt),
                    CreatedAt: new Date(e.__mj_CreatedAt),
                })),
                new Date(),
                STALE_PENDING_INVITE_MINUTES,
            );
            for (const id of plan.ReplaceIDs) {
                const stale = await InterviewInvites.loadInvite(id, user, provider);
                if (stale != null && !(await stale.Delete())) {
                    throw new Error(`Replacing a stale pending interview invitation failed: ${stale.LatestResult?.CompleteMessage ?? 'unknown error'}`);
                }
            }
            const claimed: PendingInvite[] = [];
            for (const target of plan.Claim) {
                const row = await provider.GetEntityObject<mjBizAppsCredentialingCaliberInterviewInviteEntity>(INTERVIEW_INVITE_ENTITY, user);
                row.NewRecord();
                row.ApplicationID = applicationID;
                row.StandardID = target.StandardID;
                row.CaliberStepID = target.CaliberStepID;
                // InviteScopeID and SentAt stay NULL: the row is pending until the invitation is mailed.
                if (!(await row.Save())) {
                    throw new Error(`Recording the interview invitation failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
                }
                claimed.push({ InterviewInviteID: row.ID, Target: target });
            }
            return claimed;
        });
    }

    private static async markSent(pending: readonly PendingInvite[], inviteScopeID: string, sentAt: Date, user: UserInfo, provider: IMetadataProvider): Promise<void> {
        for (const p of pending) {
            const row = await InterviewInvites.loadInvite(p.InterviewInviteID, user, provider);
            if (row == null) {
                throw new Error(`The pending interview invitation ${p.InterviewInviteID} is gone; it could not be marked sent.`);
            }
            row.InviteScopeID = inviteScopeID;
            row.SentAt = sentAt;
            if (!(await row.Save())) {
                throw new Error(`Marking the interview invitation sent failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
            }
        }
    }

    private static async releasePending(pending: readonly PendingInvite[], user: UserInfo, provider: IMetadataProvider): Promise<void> {
        for (const p of pending) {
            const row = await InterviewInvites.loadInvite(p.InterviewInviteID, user, provider);
            if (row != null && !(await row.Delete())) {
                throw new Error(`Removing the pending interview invitation failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`);
            }
        }
    }

    private static async loadInvite(id: string, user: UserInfo, provider: IMetadataProvider): Promise<mjBizAppsCredentialingCaliberInterviewInviteEntity | null> {
        const row = await provider.GetEntityObject<mjBizAppsCredentialingCaliberInterviewInviteEntity>(INTERVIEW_INVITE_ENTITY, user);
        return (await row.InnerLoad(CompositeKey.FromID(id))) ? row : null;
    }

    /** Reads the application, its mapped standards and its recipients as the system user. */
    private static async loadContext(applicationID: string, timing: AssessmentTiming, provider: IMetadataProvider): Promise<ApplicationInviteContext> {
        const system = SystemUser.Get('Reading an application for Caliber interview invitations');
        const app = (await SimpleRead<AppHeader>(provider, system, CredentialingEntity.Application, `ID = '${QuoteSql(applicationID)}'`, [
            'ID', 'SubjectID', 'ProgramVersionID', 'Status', 'Kind', 'IsHistorical',
        ]))[0];
        if (app == null) {
            throw new Error(`Application ${applicationID} was not found.`);
        }
        const [versions, standards, invited, subjects, contacts] = await Promise.all([
            SimpleRead<{ ProgramID: string }>(provider, system, CredentialingEntity.ProgramVersion, `ID = '${QuoteSql(app.ProgramVersionID)}'`, ['ProgramID']),
            SimpleRead<StandardRow>(provider, system, CredentialingEntity.Standard, `ProgramVersionID = '${QuoteSql(app.ProgramVersionID)}' AND ResponseType = N'Assessment'`, [
                'ID', 'Code', 'Statement', 'ResponseType', 'AssessmentTiming',
            ], 'Sequence'),
            SimpleRead<{ StandardID: string }>(provider, system, INTERVIEW_INVITE_ENTITY, `ApplicationID = '${QuoteSql(app.ID)}'`, ['StandardID']),
            SimpleRead<{ PrimaryEmail: string | null }>(provider, system, CredentialingEntity.Subject, `ID = '${QuoteSql(app.SubjectID)}'`, ['PrimaryEmail']),
            SimpleRead<{ UserID: string }>(provider, system, CredentialingEntity.SubjectContact, `SubjectID = '${QuoteSql(app.SubjectID)}' AND UserID IS NOT NULL`, ['UserID']),
        ]);
        const programs = versions[0] == null
            ? []
            : await SimpleRead<{ Name: string }>(provider, system, CredentialingEntity.Program, `ID = '${QuoteSql(versions[0].ProgramID)}'`, ['Name']);
        const mappings = standards.length === 0
            ? []
            : await SimpleRead<InterviewStandardRow>(provider, system, INTERVIEW_STANDARD_ENTITY,
                `StandardID IN (${standards.map((s) => `'${QuoteSql(s.ID)}'`).join(',')})`, ['StandardID', 'CaliberStepID', 'InviteTTLHours']);
        const users = contacts.length === 0
            ? []
            : await SimpleRead<{ Email: string | null }>(provider, system, 'MJ: Users',
                `IsActive = 1 AND ID IN (${contacts.map((c) => `'${QuoteSql(c.UserID)}'`).join(',')})`, ['Email']);
        const scoped = await ApplicationScopeSupport.LoadScopedStandardIDs(app.ID, app.Kind ?? 'Initial', provider);
        return {
            ApplicationID: app.ID,
            SubjectID: app.SubjectID,
            Status: app.Status,
            IsHistorical: Boolean(app.IsHistorical),
            ProgramName: programs[0]?.Name ?? 'your credentialing program',
            Targets: SelectInviteTargets(standards, mappings, timing, scoped),
            AlreadyInvited: new Set(invited.map((i) => i.StandardID.toLowerCase())),
            Recipients: ResolveRecipients(users.map((u) => u.Email), subjects[0]?.PrimaryEmail ?? null),
        };
    }
}

/** Reads rows from `entityName` with `ResultType: 'simple'`, `BypassCache: true`, and explicit `fields`. Throws on failure. */
export async function SimpleRead<T>(
    provider: IMetadataProvider,
    user: UserInfo,
    entityName: string,
    filter: string,
    fields: string[],
    orderBy?: string,
    maxRows?: number,
): Promise<T[]> {
    const res = await RunView.FromMetadataProvider(provider).RunView<T>(
        {
            EntityName: entityName,
            ExtraFilter: filter,
            Fields: fields,
            OrderBy: orderBy,
            ...(maxRows == null ? { IgnoreMaxRows: true } : { MaxRows: maxRows }),
            SkipTotalRowCount: true,
            BypassCache: true,
            ResultType: 'simple',
        },
        user,
    );
    if (!res.Success) {
        throw new Error(`Reading ${entityName} failed: ${res.ErrorMessage ?? 'unknown error'}`);
    }
    return res.Results ?? [];
}
