/**
 * `credcal-interview.5`–`.7` — server-transport checks for site visits made of parts (interviews-only
 * end-to-end flow, real-database send/resend/withdraw/sweep races, and per-role visibility and direct
 * entity permission isolation). Registered under the same `credcal-interview` check type (`CRDC-01`).
 */
import { randomUUID } from 'node:crypto';
import { CompositeKey, DatabaseProviderBase, UserInfo, type RemoteOpResult } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { SchedulingEngine } from '@memberjunction/scheduling-engine';
import {
    Assert,
    AssertEqual,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCaliberInviteScopeEntity } from '@mj-biz-apps/caliber-entities';
import {
    CaliberRuntimeError,
    CaliberWidgetResolver,
    CreateSessionLifecycleDriver,
} from '@mj-biz-apps/caliber-server';
import {
    InterviewInvites,
    SERVICE_USER_ID,
    TURN_OFF_CANCELLED_VISIT_LINKS_ACTION,
    VISIT_INTERVIEW_INVITE_ENTITY,
    VisitInterviewInvites,
    WITHHELD_LINK_TEXT,
} from '@mj-biz-apps/credentialing-caliber-actions';
import { VisitInterviewProvider } from '@mj-biz-apps/credentialing-caliber-server';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    AttestNoConflictOperation,
    CancelVisitInterviewOperation,
    CreateReviewTeamOperation,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetMySubjectsOperation,
    GetVisitInterviewsOperation,
    MarkVisitInterviewReadOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PostObservationOperation,
    RequestVisitInterviewsOperation,
    ResendVisitInterviewOperation,
    STALE_RECORD_REASON,
    WithdrawApplicationOperation,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import { HookTriggers, PipelineSeams } from '@mj-biz-apps/credentialing-core-entities-server';
import {
    ASSESSMENT_SESSION_ENTITY,
    CloseAndEvaluate,
    EnsureInterviewWorld,
    ExpectOk,
    Hex,
    INVITE_SCOPE_ENTITY,
    INVITE_TOKEN_PREFIX,
    InvitationLog,
    MakeCommitteeMember,
    MakeOrgReviewer,
    MakeVisitApplication,
    MakeVisitInterviewProgram,
    MakeVisitInterviewStep,
    RowsContaining,
    StartOnScope,
    Sys,
    TOKEN_PATTERN,
    WaitFor,
    type InterviewApplication,
    type InterviewWorld,
} from '../scratch.js';
import { FindRows, LoadEntity, Quote, View } from '../wire.js';

interface VisitInviteDbRow {
    ID: string;
    SiteVisitInterviewID: string;
    CaliberStepID: string;
    InviteScopeID: string | null;
    SentAt: Date | string | null;
}

interface Deferred<T = void> {
    readonly Promise: Promise<T>;
    Resolve: (value: T) => void;
    Reject: (reason: unknown) => void;
}

function makeDeferred<T = void>(): Deferred<T> {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { Promise: promise, Resolve: resolve, Reject: reject };
}

type WidgetAppContext = Parameters<CaliberWidgetResolver['PrepareCaliberWidgetSession']>[1];
type WidgetPool = WidgetAppContext['dataSource'];

function hasDatabaseConnection(
    provider: DatabaseProviderBase,
): provider is DatabaseProviderBase & { DatabaseConnection: WidgetPool } {
    return 'DatabaseConnection' in provider && provider.DatabaseConnection != null;
}

/** Builds the anonymous magic-link AppContext Caliber's widget resolver sees after redeeming a scope link. */
function anonymousWidgetContext(ctx: IntegrationCheckContext, scopeID: string): WidgetAppContext {
    if (!(ctx.Provider instanceof DatabaseProviderBase) || !hasDatabaseConnection(ctx.Provider)) {
        throw new Error('anonymousWidgetContext requires a DatabaseProviderBase with a live DatabaseConnection');
    }
    const visitor = new UserInfo(ctx.Provider, {
        ID: randomUUID(),
        Name: 'Anonymous Visitor',
        Email: 'anonymous.visitor@visit.example',
        Type: 'User',
        IsActive: true,
        UserRoles: [],
    });
    visitor.IsMagicLinkAnonymous = true;
    visitor.MagicLinkScope = { ResourceID: scopeID, ResourceType: INVITE_SCOPE_ENTITY };
    return {
        dataSource: ctx.Provider.DatabaseConnection,
        dataSources: [],
        providers: [{ provider: ctx.Provider, type: 'Read-Write' }],
        userPayload: {
            email: visitor.Email,
            userRecord: visitor,
            sessionId: randomUUID(),
        },
    };
}

/** Moves an application between stages as staff while capturing any hook submit. */
async function advanceStage(
    ctx: IntegrationCheckContext,
    world: InterviewWorld,
    app: InterviewApplication,
    from: ApplicationStatus,
    to: ApplicationStatus,
): Promise<RemoteOpResult<{ Status: string }>> {
    HookTriggers.Seams.Submit = async () => ({ Success: true, ParentTaskID: randomUUID() });
    try {
        return await new AdvanceApplicationOperation().Execute(
            { ApplicationID: app.ApplicationID, To: to, ExpectedStatus: from },
            { provider: ctx.Provider, user: world.Staff },
        );
    } finally {
        HookTriggers.Seams.Submit = undefined;
    }
}

async function visitInvitesOf(ctx: IntegrationCheckContext, interviewID: string): Promise<VisitInviteDbRow[]> {
    return FindRows<VisitInviteDbRow>(
        ctx,
        VISIT_INTERVIEW_INVITE_ENTITY,
        `SiteVisitInterviewID = '${Quote(interviewID)}'`,
        ['ID', 'SiteVisitInterviewID', 'CaliberStepID', 'InviteScopeID', 'SentAt'],
        Sys(),
    );
}

/** Starts a Caliber session on `scopeID`, activates it, closes and evaluates it, and waits until `Status = 'Evaluated'`. */
async function finishInterviewOnScope(ctx: IntegrationCheckContext, scopeID: string, expectedInviteID: string): Promise<string> {
    const session = await StartOnScope(ctx, scopeID);
    AssertEqual(session.SubjectEntityName, VISIT_INTERVIEW_INVITE_ENTITY, 'the session subject is the VisitInterviewInvite entity');
    Assert(UUIDsEqual(session.SubjectID, expectedInviteID), 'the session subject ID is the VisitInterviewInvite row');
    await CreateSessionLifecycleDriver().Transition(session, 'Active', Sys(), ctx.Provider);
    const assessment = await CloseAndEvaluate(ctx, session.ID);
    Assert(assessment.RubricEvaluationID != null, 'the completed assessment cites a core rubric evaluation');
    await WaitFor('Caliber marked the session Evaluated', async () => {
        const rows = await FindRows<{ Status: string }>(
            ctx,
            ASSESSMENT_SESSION_ENTITY,
            `ID = '${Quote(session.ID)}'`,
            ['Status'],
            Sys(),
        );
        return rows[0]?.Status === 'Evaluated' ? rows[0] : null;
    });
    return session.ID;
}

/** Runs an entity RunView directly as `user`; returns row count when permitted, or `null` when refused. */
async function directReadRows<T extends object>(
    ctx: IntegrationCheckContext,
    entityName: string,
    filter: string,
    fields: string[],
    user: UserInfo,
): Promise<T[] | null> {
    try {
        const res = await View(ctx).RunView<T>(
            { EntityName: entityName, ExtraFilter: filter, Fields: fields, IgnoreMaxRows: true, BypassCache: true, ResultType: 'simple' },
            user,
        );
        return res.Success ? (res.Results ?? []) : null;
    } catch {
        return null;
    }
}

async function withIndependentProviders<T>(
    ctx: IntegrationCheckContext,
    count: number,
    work: (providers: DatabaseProviderBase[]) => Promise<T>,
): Promise<T> {
    if (!(ctx.Provider instanceof DatabaseProviderBase)) {
        throw new Error('Independent providers require a DatabaseProviderBase');
    }
    const providers: DatabaseProviderBase[] = [];
    try {
        for (let i = 0; i < count; i++) {
            providers.push(await ctx.Provider.CreateIndependentInstance());
        }
        return await work(providers);
    } finally {
        for (const p of providers) {
            await p.ReleaseIndependentInstance();
        }
    }
}

/** The scheduled job that turns off active links on cancelled site visit interviews. */
async function turnOffCancelledJob(
    ctx: IntegrationCheckContext,
): Promise<{ ID: string; Status: string; OwnerUserID: string | null }> {
    const jobs = await FindRows<{ ID: string; Status: string; OwnerUserID: string | null }>(
        ctx,
        'MJ: Scheduled Jobs',
        `Name = N'${Quote(TURN_OFF_CANCELLED_VISIT_LINKS_ACTION)}'`,
        ['ID', 'Status', 'OwnerUserID'],
        Sys(),
    );
    AssertEqual(jobs.length, 1, 'one scheduled job for turning off cancelled visit links');
    return jobs[0];
}

export const VisitInterviewChecks: NamedCheck[] = [
    {
        Id: 'credcal-interview.5',
        Name: 'interviews-only site visit runs end to end: ask two, finish one, note outside sections, mark read, refuse stale ref, cancel other, revoked link refuses to start, leave stage, no AssessmentResult',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const startedAt = new Date(Date.now() - 5_000);
            const h = Hex();
            const world = await EnsureInterviewWorld(ctx);
            const step = await MakeVisitInterviewStep(ctx, world);
            const program = await MakeVisitInterviewProgram(ctx, world, { Standard21Step: step });
            const app = await MakeVisitApplication(ctx, program, world);

            const visitTeam = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: `Visit Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Site Visit team',
            );
            const visitingRev = await MakeOrgReviewer(ctx, world, 'visit5');
            const assignment = ExpectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: visitingRev.ID,
                        SectionIDs: [program.Section1ID],
                        DueAt: null,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Assign visiting reviewer to Section 1 only',
            );
            ExpectOk(
                await new AttestNoConflictOperation().Execute(
                    { ReviewAssignmentID: assignment.ReviewAssignmentID },
                    { provider: ctx.Provider, user: visitingRev },
                ),
                'Visiting reviewer attests no conflict',
            );

            // Enter Site Visit stage with zero scheduled SiteVisit parts (interviews-only visit).
            ExpectOk(await advanceStage(ctx, world, app, 'In Review', 'Site Visit'), 'Advance to Site Visit');

            const detailBefore = ExpectOk(
                await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'GetApplicationDetail exposes visit interview topic',
            );
            Assert(
                detailBefore.VisitInterviewTopics.some((t) => UUIDsEqual(t.StandardID, program.Standard21ID)),
                'Standard 2.1 appears in VisitInterviewTopics',
            );

            const blockedEmpty = await advanceStage(ctx, world, app, 'Site Visit', 'Committee');
            Assert(
                !blockedEmpty.Success && blockedEmpty.ErrorMessage === 'Complete at least one part of the site visit before moving on.',
                `Cannot leave Site Visit with no parts: ${blockedEmpty.ErrorMessage ?? 'advanced'}`,
            );

            // 1. Staff ask two people on standard 2.1 (in Section 2, outside visitingRev's Section 1).
            const rosaEmail = `rosa.diaz.${h}@visit.example`;
            const benEmail = `ben.cole.${h}@visit.example`;
            const dueAt = new Date(Date.now() + 48 * 3_600_000).toISOString();
            const requested = ExpectOk(
                await new RequestVisitInterviewsOperation().Execute(
                    {
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        StandardID: program.Standard21ID,
                        DueAt: dueAt,
                        People: [
                            { Name: 'Rosa Diaz', Title: 'Shift Lead', Email: rosaEmail },
                            { Name: 'Ben Cole', Title: 'Night Nurse', Email: benEmail },
                        ],
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'RequestVisitInterviews for two people',
            );
            AssertEqual(requested.Interviews.length, 2, 'two interviews created');
            Assert(requested.Interviews.every((i) => i.Outcome === 'Sent'), 'both first invitations were sent');
            const [rosaReq, benReq] = requested.Interviews;

            // Two emails logged, withheld link text present, no invite token in logs or either schema.
            for (const [label, email] of [['Rosa', rosaEmail], ['Ben', benEmail]] as const) {
                const log = await InvitationLog(ctx, email, startedAt);
                Assert(log.DryRun, `${label} mail ran as an MJ Communication dry run`);
                Assert(log.Content.includes(WITHHELD_LINK_TEXT), `${label} log withholds the interview link`);
                Assert(TOKEN_PATTERN.exec(log.Content) == null, `${label} log carries no ct= token`);
                Assert(!log.Content.includes(INVITE_TOKEN_PREFIX), `${label} log carries no invite token prefix`);
            }
            AssertEqual(await RowsContaining(ctx, INVITE_TOKEN_PREFIX), 0, 'no Credentialing or add-on row holds an invite token');

            const rosaInvites = await visitInvitesOf(ctx, rosaReq.SiteVisitInterviewID);
            const benInvites = await visitInvitesOf(ctx, benReq.SiteVisitInterviewID);
            AssertEqual(rosaInvites.length, 1, 'one VisitInterviewInvite for Rosa');
            AssertEqual(benInvites.length, 1, 'one VisitInterviewInvite for Ben');
            Assert(rosaInvites[0].InviteScopeID != null && rosaInvites[0].SentAt != null, 'Rosa invite has scope and SentAt');
            Assert(benInvites[0].InviteScopeID != null && benInvites[0].SentAt != null, 'Ben invite has scope and SentAt');

            // 2. Rosa starts on her scope and finishes with the stub scorer.
            const rosaSessionID = await finishInterviewOnScope(ctx, rosaInvites[0].InviteScopeID, rosaInvites[0].ID);

            // 3. Staff and the visiting reviewer read the answers.
            const staffRead = ExpectOk(
                await new GetVisitInterviewsOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Staff reads visit interviews',
            );
            const revRead = ExpectOk(
                await new GetVisitInterviewsOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: visitingRev },
                ),
                'Visiting reviewer reads visit interviews',
            );
            for (const [who, readOut] of [['Staff', staffRead], ['Visiting reviewer', revRead]] as const) {
                AssertEqual(readOut.Interviews.length, 2, `${who} sees both interviews`);
                const rosa = readOut.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, rosaReq.SiteVisitInterviewID));
                const ben = readOut.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, benReq.SiteVisitInterviewID));
                Assert(rosa != null && ben != null, `${who} sees Rosa and Ben`);
                AssertEqual(rosa.Label, 'Finished', `${who} sees Rosa as Finished`);
                Assert(UUIDsEqual(rosa.AnswersReference, rosaSessionID), `${who} sees Rosa's AnswersReference`);
                Assert(rosa.Answers != null && rosa.Answers.length === step.Criteria.length, `${who} sees one answer per rubric criterion`);
                AssertEqual(rosa.Answers[0].Point, step.Criteria[0].Name, `${who} sees first criterion in rubric order`);
                AssertEqual(rosa.Answers[0].Level, 'Exceeds', `${who} sees scored level`);
                AssertEqual(rosa.Answers[0].LevelRank, 2, `${who} sees 0-based level rank`);
                Assert(rosa.Answers[0].Note != null && rosa.Answers[0].Note.length > 0, `${who} sees AI rationale note`);
                AssertEqual(ben.Label, 'Sent', `${who} sees Ben as Sent`);
                AssertEqual(ben.Answers, null, `${who} sees no answers for Ben`);
            }

            // 4. The visiting reviewer writes a note on standard 2.1 though it is outside their assigned Section 1.
            const note = ExpectOk(
                await new PostObservationOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: program.Standard21ID,
                        Body: 'Day-shift staff described the drill escalation path clearly.',
                    },
                    { provider: ctx.Provider, user: visitingRev },
                ),
                'Visiting reviewer posts note on interviewed standard outside assigned sections',
            );
            const noteRows = await FindRows<{ StandardID: string | null; AuthorUserID: string | null }>(
                ctx,
                CredentialingEntity.ReviewObservation,
                `ID = '${Quote(note.ObservationID)}'`,
                ['StandardID', 'AuthorUserID'],
                Sys(),
            );
            AssertEqual(noteRows.length, 1, 'observation row persisted');
            Assert(UUIDsEqual(noteRows[0].StandardID, program.Standard21ID), 'observation saved against standard 2.1');
            Assert(UUIDsEqual(noteRows[0].AuthorUserID, visitingRev.ID), 'observation authored by visiting reviewer');

            // 5. An old reference is refused; the reference on screen marks Rosa's interview as Read.
            const staleMark = await new MarkVisitInterviewReadOperation().Execute(
                { SiteVisitInterviewID: rosaReq.SiteVisitInterviewID, AnswersReference: randomUUID() },
                { provider: ctx.Provider, user: visitingRev },
            );
            Assert(
                !staleMark.Success && staleMark.ResultCode === OPERATION_REFUSED && staleMark.ErrorMessage === STALE_RECORD_REASON,
                `Old AnswersReference refused with STALE_RECORD_REASON: ${staleMark.ErrorMessage ?? 'succeeded'}`,
            );

            const rosaOnScreen = revRead.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, rosaReq.SiteVisitInterviewID));
            Assert(rosaOnScreen?.AnswersReference != null, 'Rosa AnswersReference on screen');
            const marked = ExpectOk(
                await new MarkVisitInterviewReadOperation().Execute(
                    { SiteVisitInterviewID: rosaReq.SiteVisitInterviewID, AnswersReference: rosaOnScreen.AnswersReference },
                    { provider: ctx.Provider, user: visitingRev },
                ),
                'Visiting reviewer marks Rosa interview read',
            );
            AssertEqual(marked.Label, 'Read', 'Rosa interview is now Read');

            const rosaRows = await FindRows<{ Status: string; ReadByUserID: string | null; ReadAt: Date | string | null }>(
                ctx,
                CredentialingEntity.SiteVisitInterview,
                `ID = '${Quote(rosaReq.SiteVisitInterviewID)}'`,
                ['Status', 'ReadByUserID', 'ReadAt'],
                Sys(),
            );
            AssertEqual(rosaRows[0]?.Status, 'Read', 'DB row Status is Read');
            Assert(UUIDsEqual(rosaRows[0]?.ReadByUserID, visitingRev.ID), 'ReadByUserID stamped from visiting reviewer');
            Assert(rosaRows[0]?.ReadAt != null, 'ReadAt stamped');

            // Still cannot leave Site Visit while Ben's interview is Open (Sent).
            const blockedOpen = await advanceStage(ctx, world, app, 'Site Visit', 'Committee');
            Assert(
                !blockedOpen.Success && blockedOpen.ErrorMessage === 'Read or cancel every staff interview before moving on.',
                `Cannot leave Site Visit with an open interview: ${blockedOpen.ErrorMessage ?? 'advanced'}`,
            );

            // 6. Staff cancel Ben's interview; its link refuses to start with Caliber's own refusal.
            const cancelled = ExpectOk(
                await new CancelVisitInterviewOperation().Execute(
                    { SiteVisitInterviewID: benReq.SiteVisitInterviewID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Staff cancels Ben interview',
            );
            AssertEqual(cancelled.Status, 'Cancelled', 'Ben interview cancelled');
            AssertEqual(cancelled.LinkOff, true, 'Ben link turned off immediately');

            const benScopeAfter = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(
                ctx,
                INVITE_SCOPE_ENTITY,
                benInvites[0].InviteScopeID,
                Sys(),
            );
            AssertEqual(benScopeAfter.Status, 'Revoked', 'Ben invite scope is Revoked');

            let widgetRefusal: unknown = null;
            try {
                await new CaliberWidgetResolver().PrepareCaliberWidgetSession(
                    { protocolId: step.StepID },
                    anonymousWidgetContext(ctx, benInvites[0].InviteScopeID),
                );
            } catch (err: unknown) {
                widgetRefusal = err;
            }
            Assert(
                widgetRefusal instanceof CaliberRuntimeError &&
                    widgetRefusal.Code === 'ROUTE_INVALID' &&
                    widgetRefusal.message.includes('SCOPE_REVOKED'),
                `Revoked link refused by CaliberWidgetResolver with SCOPE_REVOKED (got ${widgetRefusal instanceof Error ? widgetRefusal.message : String(widgetRefusal)})`,
            );

            // 7. Site Visit stage can now be left (interviews-only visit — zero SiteVisit rows).
            const moved = ExpectOk(
                await advanceStage(ctx, world, app, 'Site Visit', 'Committee'),
                'Advance out of Site Visit after reading one and cancelling the other',
            );
            AssertEqual(moved.Status, 'Committee', 'interviews-only application left Site Visit for Committee');

            // 8. No AssessmentResult was written.
            const assessmentResults = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.AssessmentResult,
                `ApplicationID = '${Quote(app.ApplicationID)}'`,
                ['ID'],
                Sys(),
            );
            AssertEqual(assessmentResults.length, 0, 'staff interviews never write an AssessmentResult');
        },
    },
    {
        Id: 'credcal-interview.6',
        Name: 'real-database races: concurrent resends keep only the later link, withdraw mid-send leaves no active link, 5-minute job revokes stray links as service user, two standards tracked separately, ask again keeps finished answers',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const h = Hex();
            const world = await EnsureInterviewWorld(ctx);
            const step1 = await MakeVisitInterviewStep(ctx, world);
            const step2 = await MakeVisitInterviewStep(ctx, world);
            const program = await MakeVisitInterviewProgram(ctx, world, {
                Standard21Step: step1,
                Standard22Step: step2,
            });

            // --- Scenario A: Two resends at once for one person leave exactly one active link, the later one's ---
            const appResend = await MakeVisitApplication(ctx, program, world);
            const teamResend = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: appResend.ApplicationID, Kind: 'Site Visit', Name: `Race Resend Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Site Visit team for resend race',
            );
            ExpectOk(await advanceStage(ctx, world, appResend, 'In Review', 'Site Visit'), 'Advance appResend to Site Visit');

            const resendEmail = `nora.bell.${h}@visit.example`;
            const resendStartedAt = new Date(Date.now() - 2_000);
            const initialReq = ExpectOk(
                await new RequestVisitInterviewsOperation().Execute(
                    {
                        ReviewTeamID: teamResend.ReviewTeamID,
                        StandardID: program.Standard21ID,
                        DueAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                        People: [{ Name: 'Nora Bell', Title: 'Supervisor', Email: resendEmail }],
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Initial request for resend race',
            );
            const resendInterviewID = initialReq.Interviews[0].SiteVisitInterviewID;
            AssertEqual(initialReq.Interviews[0].Outcome, 'Sent', 'initial link sent');
            const origInvites = await visitInvitesOf(ctx, resendInterviewID);
            AssertEqual(origInvites.length, 1, 'one initial invite');
            const origScopeID = origInvites[0].InviteScopeID;
            Assert(origScopeID != null, 'initial invite has scope');

            await withIndependentProviders(ctx, 2, async ([p1, p2]) => {
                // Hold Resend 1 after Claim (before Mint) so Resend 2 finishes completely first;
                // Resend 1 then mints after Resend 2 and its own pre-mail Check under the DB lock
                // must detect the newer invite, revoke its freshly minted scope, delete its row,
                // and skip mailing.
                const firstAtMint = makeDeferred<void>();
                const releaseFirst = makeDeferred<void>();
                let mintCall = 0;
                let firstScopeID: string | null = null;
                let secondScopeID: string | null = null;

                VisitInterviewInvites.Seams.Mint = async (req, base, principal, provider) => {
                    const callNumber = ++mintCall;
                    if (callNumber === 1) {
                        firstAtMint.Resolve();
                        await releaseFirst.Promise;
                        const minted = await InterviewInvites.MintInvite(req, base, principal, provider);
                        firstScopeID = minted.Invite.InviteScopeID;
                        return minted;
                    }
                    const minted = await InterviewInvites.MintInvite(req, base, principal, provider);
                    if (callNumber === 2) {
                        secondScopeID = minted.Invite.InviteScopeID;
                    }
                    return minted;
                };
                try {
                    const resend1Promise = new ResendVisitInterviewOperation().Execute(
                        { SiteVisitInterviewID: resendInterviewID, DueAt: new Date(Date.now() + 36 * 3_600_000).toISOString() },
                        { provider: p1, user: world.Staff },
                    );
                    await firstAtMint.Promise;
                    const resend2Result = ExpectOk(
                        await new ResendVisitInterviewOperation().Execute(
                            { SiteVisitInterviewID: resendInterviewID, DueAt: new Date(Date.now() + 48 * 3_600_000).toISOString() },
                            { provider: p2, user: world.Staff },
                        ),
                        'Second concurrent resend completes',
                    );
                    releaseFirst.Resolve();
                    const resend1Result = ExpectOk(await resend1Promise, 'First concurrent resend settles');

                    AssertEqual(resend1Result.Outcome, 'Superseded', 'earlier resend gave way (Superseded)');
                    AssertEqual(resend2Result.Outcome, 'Sent', 'later resend won and sent');
                    Assert(firstScopeID != null && secondScopeID != null, 'both resends minted scopes before check');

                    const origScope = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, origScopeID, Sys());
                    const firstScope = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, firstScopeID, Sys());
                    const secondScope = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, secondScopeID, Sys());
                    AssertEqual(origScope.Status, 'Revoked', 'original link is Revoked');
                    AssertEqual(firstScope.Status, 'Revoked', 'superseded earlier resend link was revoked by its own pre-mail check');
                    AssertEqual(secondScope.Status, 'Active', 'later resend link is Active');

                    const invitesAfter = await visitInvitesOf(ctx, resendInterviewID);
                    const subjectList = invitesAfter.map((inv) => `N'${Quote(inv.ID)}'`).join(',');
                    const activeScopes = await FindRows<{ ID: string }>(
                        ctx,
                        INVITE_SCOPE_ENTITY,
                        `SubjectEntityName = N'${Quote(VISIT_INTERVIEW_INVITE_ENTITY)}' AND Status = N'Active' AND SubjectID IN (${subjectList})`,
                        ['ID'],
                        Sys(),
                    );
                    AssertEqual(activeScopes.length, 1, 'exactly one active link remains for the interview');
                    Assert(UUIDsEqual(activeScopes[0].ID, secondScopeID), 'the one active link belongs to the later resend');

                    const resendMailLogs = await FindRows<{ ID: string }>(
                        ctx,
                        'MJ: Communication Logs',
                        `MessageContent LIKE '%${Quote(resendEmail)}%' AND MessageDate >= '${resendStartedAt.toISOString()}'`,
                        ['ID'],
                        Sys(),
                    );
                    AssertEqual(resendMailLogs.length, 2, 'only the initial send and the winning resend were mailed');
                } finally {
                    releaseFirst.Resolve();
                    VisitInterviewInvites.Seams.Mint = undefined;
                }
            });

            // --- Scenario B: Withdrawing the application while a send is between minting and mailing leaves no active link ---
            const appWithdraw = await MakeVisitApplication(ctx, program, world);
            const teamWithdraw = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: appWithdraw.ApplicationID, Kind: 'Site Visit', Name: `Race Withdraw Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Site Visit team for withdraw race',
            );
            ExpectOk(await advanceStage(ctx, world, appWithdraw, 'In Review', 'Site Visit'), 'Advance appWithdraw to Site Visit');

            const withdrawPersonEmail = `omar.hassan.${h}@visit.example`;
            const withdrawStart = new Date(Date.now() - 2_000);
            await withIndependentProviders(ctx, 2, async ([pSend, pWithdraw]) => {
                const mintedSignal = makeDeferred<void>();
                const releaseSend = makeDeferred<void>();
                let mintedScopeID: string | null = null;
                let mintedInviteID: string | null = null;

                VisitInterviewInvites.Seams.Mint = async (req, base, principal, provider) => {
                    const minted = await InterviewInvites.MintInvite(req, base, principal, provider);
                    mintedScopeID = minted.Invite.InviteScopeID;
                    mintedInviteID = req.Subject.ID;
                    mintedSignal.Resolve();
                    await releaseSend.Promise;
                    return minted;
                };
                try {
                    const sendPromise = new RequestVisitInterviewsOperation().Execute(
                        {
                            ReviewTeamID: teamWithdraw.ReviewTeamID,
                            StandardID: program.Standard21ID,
                            DueAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                            People: [{ Name: 'Omar Hassan', Title: 'Coordinator', Email: withdrawPersonEmail }],
                        },
                        { provider: pSend, user: world.Staff },
                    );
                    await mintedSignal.Promise;

                    const withdrawn = ExpectOk(
                        await new WithdrawApplicationOperation().Execute(
                            { ApplicationID: appWithdraw.ApplicationID, Reason: 'Withdrawn during staff interview send.' },
                            { provider: pWithdraw, user: appWithdraw.Applicant },
                        ),
                        'Applicant withdraws application while send is between minting and mailing',
                    );
                    AssertEqual(withdrawn.Status, 'Withdrawn', 'application is Withdrawn');

                    releaseSend.Resolve();
                    const sendOut = ExpectOk(await sendPromise, 'In-flight send settles after withdrawal');
                    AssertEqual(sendOut.Interviews.length, 1, 'one interview row returned');
                    AssertEqual(sendOut.Interviews[0].Outcome, 'Superseded', 'in-flight send did not mail after withdrawal');

                    const ivRows = await FindRows<{ Status: string }>(
                        ctx,
                        CredentialingEntity.SiteVisitInterview,
                        `ID = '${Quote(sendOut.Interviews[0].SiteVisitInterviewID)}'`,
                        ['Status'],
                        Sys(),
                    );
                    AssertEqual(ivRows[0]?.Status, 'Cancelled', 'interview was cancelled by withdrawal');
                    Assert(mintedScopeID != null && mintedInviteID != null, 'mint occurred before withdrawal');

                    const scopeAfter = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(
                        ctx,
                        INVITE_SCOPE_ENTITY,
                        mintedScopeID,
                        Sys(),
                    );
                    AssertEqual(scopeAfter.Status, 'Revoked', 'minted link was revoked');

                    const activeForSubject = await FindRows<{ ID: string }>(
                        ctx,
                        INVITE_SCOPE_ENTITY,
                        `SubjectEntityName = N'${Quote(VISIT_INTERVIEW_INVITE_ENTITY)}' AND SubjectID = N'${Quote(mintedInviteID)}' AND Status = N'Active'`,
                        ['ID'],
                        Sys(),
                    );
                    AssertEqual(activeForSubject.length, 0, 'zero active links remain after withdrawal');

                    const mailLogs = await FindRows<{ ID: string }>(
                        ctx,
                        'MJ: Communication Logs',
                        `MessageContent LIKE '%${Quote(withdrawPersonEmail)}%' AND MessageDate >= '${withdrawStart.toISOString()}'`,
                        ['ID'],
                        Sys(),
                    );
                    AssertEqual(mailLogs.length, 0, 'no email was logged after withdrawal superseded the send');
                } finally {
                    releaseSend.Resolve();
                    VisitInterviewInvites.Seams.Mint = undefined;
                }
            });

            // --- Scenario C: 5-minute scheduled job turns off a cancelled interview's link left active, as service user ---
            const sweepReq = ExpectOk(
                await new RequestVisitInterviewsOperation().Execute(
                    {
                        ReviewTeamID: teamResend.ReviewTeamID,
                        StandardID: program.Standard22ID ?? program.Standard21ID,
                        DueAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                        People: [{ Name: 'Toby Grant', Title: 'Analyst', Email: `toby.grant.${h}@visit.example` }],
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Request interview for sweep job check',
            );
            const sweepInterviewID = sweepReq.Interviews[0].SiteVisitInterviewID;
            AssertEqual(sweepReq.Interviews[0].Outcome, 'Sent', 'sweep interview link sent');
            const sweepInvites = await visitInvitesOf(ctx, sweepInterviewID);
            AssertEqual(sweepInvites.length, 1, 'one invite row for sweep interview');
            const sweepScopeID = sweepInvites[0].InviteScopeID;
            Assert(sweepScopeID != null, 'sweep invite has scope');

            VisitInterviewInvites.Seams.RevokeScopesForInvites = async () => {
                throw new Error('Simulated revoke outage during cancel');
            };
            try {
                const cancelOut = ExpectOk(
                    await new CancelVisitInterviewOperation().Execute(
                        { SiteVisitInterviewID: sweepInterviewID },
                        { provider: ctx.Provider, user: world.Staff },
                    ),
                    'Cancel interview while revoke is temporarily down',
                );
                AssertEqual(cancelOut.Status, 'Cancelled', 'interview cancelled even when link turn-off failed');
                AssertEqual(cancelOut.LinkOff, false, 'LinkOff is false when immediate turn-off failed');
            } finally {
                VisitInterviewInvites.Seams.RevokeScopesForInvites = undefined;
            }

            const scopeBeforeJob = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, sweepScopeID, Sys());
            AssertEqual(scopeBeforeJob.Status, 'Active', 'link is still Active before the scheduled job runs');

            const job = await turnOffCancelledJob(ctx);
            const jobStarted = new Date();
            await SchedulingEngine.Instance.Config(true, Sys(), ctx.Provider);
            const jobRun = await SchedulingEngine.Instance.ExecuteScheduledJob(job.ID, Sys());
            Assert(jobRun.Success === true, `Turn Off Cancelled Visit Links job succeeded: ${jobRun.ErrorMessage ?? jobRun.Status}`);

            const scopeAfterJob = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, sweepScopeID, Sys());
            AssertEqual(scopeAfterJob.Status, 'Revoked', 'scheduled job turned off the cancelled interview link');

            const actionLogs = await FindRows<{ UserID: string }>(
                ctx,
                'MJ: Action Execution Logs',
                `ActionID IN (SELECT ID FROM __mj.Action WHERE Name = N'${Quote(TURN_OFF_CANCELLED_VISIT_LINKS_ACTION)}') AND StartedAt >= '${jobStarted.toISOString()}'`,
                ['UserID'],
                Sys(),
            );
            Assert(
                actionLogs.length > 0 && actionLogs.every((l) => UUIDsEqual(l.UserID, SERVICE_USER_ID)),
                'scheduled job ran Turn Off Cancelled Visit Links as the add-on service user',
            );

            // --- Scenario D & E: Same person asked about two standards tracked separately; asking again after finished keeps finished answers ---
            const appTwoStd = await MakeVisitApplication(ctx, program, world);
            const teamTwoStd = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: appTwoStd.ApplicationID, Kind: 'Site Visit', Name: `Two Standards Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Site Visit team for two-standard check',
            );
            ExpectOk(await advanceStage(ctx, world, appTwoStd, 'In Review', 'Site Visit'), 'Advance appTwoStd to Site Visit');

            const sameEmail = `alex.patel.${h}@visit.example`;
            const std22ID = program.Standard22ID;
            Assert(std22ID != null, 'program has standard 2.2');
            const reqStd21 = ExpectOk(
                await new RequestVisitInterviewsOperation().Execute(
                    {
                        ReviewTeamID: teamTwoStd.ReviewTeamID,
                        StandardID: program.Standard21ID,
                        DueAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                        People: [{ Name: 'Alex Patel', Title: 'Operations Lead', Email: sameEmail }],
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Ask Alex Patel about standard 2.1',
            );
            const reqStd22 = ExpectOk(
                await new RequestVisitInterviewsOperation().Execute(
                    {
                        ReviewTeamID: teamTwoStd.ReviewTeamID,
                        StandardID: std22ID,
                        DueAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                        People: [{ Name: 'Alex Patel', Title: 'Operations Lead', Email: sameEmail }],
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Ask Alex Patel about standard 2.2',
            );
            AssertEqual(reqStd21.Interviews[0].Outcome, 'Sent', '2.1 invitation sent');
            AssertEqual(reqStd22.Interviews[0].Outcome, 'Sent', '2.2 invitation sent');
            const iv21ID = reqStd21.Interviews[0].SiteVisitInterviewID;
            const iv22ID = reqStd22.Interviews[0].SiteVisitInterviewID;
            Assert(!UUIDsEqual(iv21ID, iv22ID), 'two separate SiteVisitInterview rows for the two standards');

            const inv21 = await visitInvitesOf(ctx, iv21ID);
            const inv22 = await visitInvitesOf(ctx, iv22ID);
            Assert(inv21[0]?.InviteScopeID != null && inv22[0]?.InviteScopeID != null, 'both standards have distinct scopes');
            Assert(!UUIDsEqual(inv21[0].InviteScopeID, inv22[0].InviteScopeID), 'distinct InviteScopeIDs');

            // Cancel only 2.2: 2.1's link stays Active.
            ExpectOk(
                await new CancelVisitInterviewOperation().Execute(
                    { SiteVisitInterviewID: iv22ID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Cancel only 2.2 interview',
            );
            AssertEqual(
                (await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, inv22[0].InviteScopeID, Sys())).Status,
                'Revoked',
                '2.2 link is Revoked',
            );
            AssertEqual(
                (await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, inv21[0].InviteScopeID, Sys())).Status,
                'Active',
                '2.1 link stays Active',
            );

            // Finish 2.1 interview; verify 2.1 is Finished and 2.2 is Cancelled.
            const firstSessionID = await finishInterviewOnScope(ctx, inv21[0].InviteScopeID, inv21[0].ID);
            const afterFirst = ExpectOk(
                await new GetVisitInterviewsOperation().Execute(
                    { ApplicationID: appTwoStd.ApplicationID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'GetVisitInterviews after finishing 2.1 and cancelling 2.2',
            );
            const view21Before = afterFirst.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, iv21ID));
            const view22Before = afterFirst.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, iv22ID));
            AssertEqual(view21Before?.Label, 'Finished', '2.1 is Finished');
            Assert(UUIDsEqual(view21Before?.AnswersReference, firstSessionID), '2.1 AnswersReference matches finished session');
            Assert(view21Before?.Answers != null && view21Before.Answers.length === step1.Criteria.length, '2.1 has scored answers');
            AssertEqual(view22Before?.Label, 'Cancelled', '2.2 is Cancelled');
            AssertEqual(view22Before?.Answers, null, '2.2 has no answers');

            // Ask Alex again on 2.1; with no new answer after the new due date passes, the finished answers still return.
            const askAgainDue = new Date(Date.now() + 12 * 3_600_000);
            const askedAgain = ExpectOk(
                await new ResendVisitInterviewOperation().Execute(
                    { SiteVisitInterviewID: iv21ID, DueAt: askAgainDue.toISOString() },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Ask again after a finished interview',
            );
            AssertEqual(askedAgain.Outcome, 'Sent', 'ask-again link sent');

            const afterAskAgainInvites = await visitInvitesOf(ctx, iv21ID);
            AssertEqual(afterAskAgainInvites.length, 2, 'asking again added a second VisitInterviewInvite row');
            AssertEqual(
                (await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, inv21[0].InviteScopeID, Sys())).Status,
                'Revoked',
                'first link revoked on ask again',
            );

            // While the new request is still active and before its due date, it shows as Sent.
            const whileWaiting = ExpectOk(
                await new GetVisitInterviewsOperation().Execute(
                    { ApplicationID: appTwoStd.ApplicationID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'GetVisitInterviews while ask-again link is still pending',
            );
            const waitingView = whileWaiting.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, iv21ID));
            AssertEqual(waitingView?.Label, 'Sent', 'shows Sent while the new link is active before its due date');

            // Once the new request lapses without an answer, States and Results fall back to the earlier finished interview.
            const afterDue = () => new Date(askAgainDue.getTime() + 60_000);
            VisitInterviewProvider.Seams.Now = afterDue;
            PipelineSeams.Now = afterDue;
            try {
                const afterLapse = ExpectOk(
                    await new GetVisitInterviewsOperation().Execute(
                        { ApplicationID: appTwoStd.ApplicationID },
                        { provider: ctx.Provider, user: world.Staff },
                    ),
                    'GetVisitInterviews after ask-again lapses with no new answer',
                );
                const view21After = afterLapse.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, iv21ID));
                AssertEqual(view21After?.Label, 'Finished', 'still Finished when ask-again has no new answer');
                Assert(UUIDsEqual(view21After?.AnswersReference, firstSessionID), 'still returns the finished AnswersReference');
                AssertEqual(
                    JSON.stringify(view21After?.Answers ?? null),
                    JSON.stringify(view21Before.Answers),
                    'still returns the finished answers',
                );
            } finally {
                VisitInterviewProvider.Seams.Now = undefined;
                PipelineSeams.Now = () => new Date();
            }
        },
    },
    {
        Id: 'credcal-interview.7',
        Name: 'who sees what: only staff and attested visiting reviewer read answers; other roles refused with NOT_FOUND_REASON; applicant sees names and finished only; direct entity reads enforce permissions and hide emails',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const h = Hex();
            const world = await EnsureInterviewWorld(ctx);
            const step = await MakeVisitInterviewStep(ctx, world);
            const program = await MakeVisitInterviewProgram(ctx, world, { Standard21Step: step });
            const app = await MakeVisitApplication(ctx, program, world);
            const otherApp = await MakeVisitApplication(ctx, program, world);

            const visitTeam = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: `Visibility Visit Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Site Visit team',
            );
            const deskTeam = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Visibility Desk Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Desk Review team',
            );
            const otherTeam = ExpectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: otherApp.ApplicationID, Kind: 'Site Visit', Name: `Other App Visit Team ${h}` },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Create Site Visit team on other application',
            );

            // 7 personas: staff, attested visiting reviewer, Desk Review reviewer, unattested visiting reviewer,
            // reviewer of another application, committee member, and applicant.
            const visitingRev = await MakeOrgReviewer(ctx, world, 'vis7');
            const deskRev = await MakeOrgReviewer(ctx, world, 'desk7');
            const unattestedRev = await MakeOrgReviewer(ctx, world, 'unatt7');
            const otherAppRev = await MakeOrgReviewer(ctx, world, 'other7');
            const committeeMember = await MakeCommitteeMember(ctx, world, 'comm7');

            const visitingAssign = ExpectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: visitingRev.ID,
                        SectionIDs: [program.Section1ID],
                        DueAt: null,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Assign attested visiting reviewer',
            );
            ExpectOk(
                await new AttestNoConflictOperation().Execute(
                    { ReviewAssignmentID: visitingAssign.ReviewAssignmentID },
                    { provider: ctx.Provider, user: visitingRev },
                ),
                'Visiting reviewer attests',
            );

            const deskAssign = ExpectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: deskRev.ID,
                        SectionIDs: [program.Section1ID, program.Section2ID],
                        DueAt: null,
                        ReviewTeamID: deskTeam.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Assign Desk Review reviewer',
            );
            ExpectOk(
                await new AttestNoConflictOperation().Execute(
                    { ReviewAssignmentID: deskAssign.ReviewAssignmentID },
                    { provider: ctx.Provider, user: deskRev },
                ),
                'Desk Review reviewer attests',
            );

            ExpectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: unattestedRev.ID,
                        SectionIDs: [program.Section1ID],
                        DueAt: null,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Assign unattested visiting reviewer (deliberately no AttestNoConflict)',
            );

            const otherAssign = ExpectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: otherApp.ApplicationID,
                        ReviewerUserID: otherAppRev.ID,
                        SectionIDs: [program.Section1ID, program.Section2ID],
                        DueAt: null,
                        ReviewTeamID: otherTeam.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Assign reviewer on other application',
            );
            ExpectOk(
                await new AttestNoConflictOperation().Execute(
                    { ReviewAssignmentID: otherAssign.ReviewAssignmentID },
                    { provider: ctx.Provider, user: otherAppRev },
                ),
                'Other-application reviewer attests',
            );

            ExpectOk(await advanceStage(ctx, world, app, 'In Review', 'Site Visit'), 'Advance app to Site Visit');

            const finishedEmail = `claire.wu.${h}@visit.example`;
            const openEmail = `derek.shaw.${h}@visit.example`;
            const req = ExpectOk(
                await new RequestVisitInterviewsOperation().Execute(
                    {
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        StandardID: program.Standard21ID,
                        DueAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                        People: [
                            { Name: 'Claire Wu', Title: 'Unit Manager', Email: finishedEmail },
                            { Name: 'Derek Shaw', Title: 'Safety Lead', Email: openEmail },
                        ],
                    },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Request two interviews for visibility check',
            );
            const [claireReq, derekReq] = req.Interviews;
            const claireInvites = await visitInvitesOf(ctx, claireReq.SiteVisitInterviewID);
            Assert(claireInvites[0]?.InviteScopeID != null, 'Claire invite has scope');
            await finishInterviewOnScope(ctx, claireInvites[0].InviteScopeID, claireInvites[0].ID);

            // 1. Staff and attested visiting reviewer read answers.
            for (const [label, reader] of [['staff', world.Staff], ['visiting reviewer', visitingRev]] as const) {
                const res = ExpectOk(
                    await new GetVisitInterviewsOperation().Execute(
                        { ApplicationID: app.ApplicationID },
                        { provider: ctx.Provider, user: reader },
                    ),
                    `${label} reads GetVisitInterviews`,
                );
                const claire = res.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, claireReq.SiteVisitInterviewID));
                Assert(claire?.Answers != null && claire.Answers.length === step.Criteria.length, `${label} receives Claire's answers`);
            }

            // 2. The other five personas are refused with NOT_FOUND_REASON.
            const refusedCallers: Array<[string, UserInfo]> = [
                ['Desk Review reviewer', deskRev],
                ['unattested visiting reviewer', unattestedRev],
                ['other-application reviewer', otherAppRev],
                ['committee member (at Site Visit)', committeeMember],
                ['applicant', app.Applicant],
            ];
            for (const [label, caller] of refusedCallers) {
                const res = await new GetVisitInterviewsOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: caller },
                );
                Assert(
                    !res.Success && res.ResultCode === OPERATION_REFUSED && res.ErrorMessage === NOT_FOUND_REASON,
                    `${label} refused GetVisitInterviews with NOT_FOUND_REASON (got ${res.ResultCode ?? 'ok'} ${res.ErrorMessage ?? ''})`,
                );
            }

            // 3. The applicant sees names and finished or not, never answers, standard, or email addresses.
            const mySubjects = ExpectOk(
                await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: app.Applicant }),
                'Applicant calls GetMySubjects',
            );
            const myApp = mySubjects.Subjects.flatMap((s) => s.Applications).find((a) =>
                UUIDsEqual(a.ApplicationID, app.ApplicationID),
            );
            Assert(myApp != null, 'Applicant sees their application');
            const applicantInterviews = myApp.VisitInterviews ?? [];
            AssertEqual(applicantInterviews.length, 2, 'Applicant sees both non-cancelled staff interviews');
            const claireSummary = applicantInterviews.find((v) => v.PersonName === 'Claire Wu');
            const derekSummary = applicantInterviews.find((v) => v.PersonName === 'Derek Shaw');
            AssertEqual(claireSummary?.Finished, true, 'Applicant sees Claire finished');
            AssertEqual(derekSummary?.Finished, false, 'Applicant sees Derek not finished');

            const serialized = JSON.stringify(mySubjects);
            for (const forbidden of [
                finishedEmail,
                openEmail,
                claireReq.SiteVisitInterviewID,
                derekReq.SiteVisitInterviewID,
                step.Criteria[0].Name,
                'Stubbed score',
                'Exceeds',
            ]) {
                Assert(!serialized.includes(forbidden), `Applicant GetMySubjects never exposes '${forbidden}'`);
            }

            // 4. Direct entity reads on SiteVisitInterview and VisitInterviewInvite as each of the 7 personas.
            const ivFilter = `ApplicationID = '${Quote(app.ApplicationID)}'`;
            const inviteFilter = `SiteVisitInterviewID IN ('${Quote(claireReq.SiteVisitInterviewID)}', '${Quote(derekReq.SiteVisitInterviewID)}')`;

            // Staff: reads SiteVisitInterview (Staff Rows By Subject), refused on VisitInterviewInvite.
            const staffIvRows = await directReadRows<{ ID: string; PersonEmail: string }>(
                ctx,
                CredentialingEntity.SiteVisitInterview,
                ivFilter,
                ['ID', 'PersonEmail'],
                world.Staff,
            );
            AssertEqual(staffIvRows?.length ?? -1, 2, 'Staff direct RunView reads own org SiteVisitInterview rows');
            const staffInviteRows = await directReadRows<{ ID: string }>(
                ctx,
                VISIT_INTERVIEW_INVITE_ENTITY,
                inviteFilter,
                ['ID'],
                world.Staff,
            );
            AssertEqual(staffInviteRows, null, 'Staff direct RunView on VisitInterviewInvite is refused');

            // All six non-staff personas: refused on both entities, and never an email address to the applicant.
            const nonStaffPersonas: Array<[string, UserInfo]> = [
                ['visiting reviewer', visitingRev],
                ['Desk Review reviewer', deskRev],
                ['unattested visiting reviewer', unattestedRev],
                ['other-application reviewer', otherAppRev],
                ['committee member', committeeMember],
                ['applicant', app.Applicant],
            ];
            for (const [label, persona] of nonStaffPersonas) {
                const ivRows = await directReadRows<{ ID: string; PersonEmail: string }>(
                    ctx,
                    CredentialingEntity.SiteVisitInterview,
                    ivFilter,
                    ['ID', 'PersonEmail'],
                    persona,
                );
                AssertEqual(ivRows, null, `${label} direct RunView on SiteVisitInterview is refused`);
                const invRows = await directReadRows<{ ID: string }>(
                    ctx,
                    VISIT_INTERVIEW_INVITE_ENTITY,
                    inviteFilter,
                    ['ID'],
                    persona,
                );
                AssertEqual(invRows, null, `${label} direct RunView on VisitInterviewInvite is refused`);
            }

            // Also verify direct InnerLoad as the applicant fails/refuses on both entities (never returns an email).
            for (const [entityName, recordID] of [
                [CredentialingEntity.SiteVisitInterview, claireReq.SiteVisitInterviewID],
                [VISIT_INTERVIEW_INVITE_ENTITY, claireInvites[0].ID],
            ] as const) {
                let loaded = false;
                try {
                    const obj = await ctx.Provider.GetEntityObject(entityName, app.Applicant);
                    loaded = await obj.InnerLoad(CompositeKey.FromID(recordID));
                } catch {
                    loaded = false;
                }
                AssertEqual(loaded, false, `Applicant direct InnerLoad on ${entityName} is refused`);
            }

            // 5. Advance to Committee so the committee member holds real Committee standing; GetVisitInterviews is still refused.
            const staffView = ExpectOk(
                await new GetVisitInterviewsOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Staff gets Claire reference before advancing to Committee',
            );
            const claireRef = staffView.Interviews.find((i) => UUIDsEqual(i.SiteVisitInterviewID, claireReq.SiteVisitInterviewID))?.AnswersReference;
            Assert(claireRef != null, 'Claire AnswersReference present');
            ExpectOk(
                await new MarkVisitInterviewReadOperation().Execute(
                    { SiteVisitInterviewID: claireReq.SiteVisitInterviewID, AnswersReference: claireRef },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Staff marks Claire read',
            );
            ExpectOk(
                await new CancelVisitInterviewOperation().Execute(
                    { SiteVisitInterviewID: derekReq.SiteVisitInterviewID },
                    { provider: ctx.Provider, user: world.Staff },
                ),
                'Staff cancels Derek',
            );
            ExpectOk(await advanceStage(ctx, world, app, 'Site Visit', 'Committee'), 'Advance app to Committee');

            const commAtCommittee = await new GetVisitInterviewsOperation().Execute(
                { ApplicationID: app.ApplicationID },
                { provider: ctx.Provider, user: committeeMember },
            );
            Assert(
                !commAtCommittee.Success &&
                    commAtCommittee.ResultCode === OPERATION_REFUSED &&
                    commAtCommittee.ErrorMessage === NOT_FOUND_REASON,
                `Committee member with Committee standing still refused GetVisitInterviews with NOT_FOUND_REASON (got ${commAtCommittee.ResultCode ?? 'ok'} ${commAtCommittee.ErrorMessage ?? ''})`,
            );
        },
    },
];
