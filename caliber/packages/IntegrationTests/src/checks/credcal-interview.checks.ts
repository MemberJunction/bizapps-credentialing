/**
 * `credcal-interview` — server-transport checks for layering plan Task 38 (`CRDC-01 - Caliber interview as an
 * assessment`).
 *
 * With this add-on and BizApps Caliber loaded, a Credentialing assessment standard is satisfied by a Caliber
 * interview end to end:
 * - the hook target, run as Credentialing's automation principal on a live hook run, mints a Caliber invite for the
 *   application, mails the link through MJ Communication, records the invite scope in `InterviewInvite`, and marks
 *   the hook's check `Needs Review`; the token is in no database row of Credentialing or the add-on;
 * - an interview session starts on that invite scope the way Caliber's widget starts one, closes, and Caliber's
 *   evaluation writes an assessment awaiting human review (the LLM scorer is the one stubbed boundary);
 * - a reviewer's `Advance` through Caliber's `Caliber.SubmitReviewDecision` operation reaches
 *   `CredentialingReviewAdvanceDriver`, which records a passed `AssessmentResult` (Source `Interview`), and the
 *   application can then leave In Review;
 * - an invited applicant starts the same interview from the application itself and returns to it while it is in
 *   progress; staff open it from the application once it is evaluated;
 * - a new live Draft gets its Before Submission invitations from the add-on's scheduled job, run as the
 *   add-on's service user; a historical application gets none.
 *
 * Every check runs in the add-on's own scratch organization, company, personas, Steps and programs (`scratch.ts`).
 */
import { randomUUID } from 'node:crypto';
import { ActionEngineServer } from '@memberjunction/actions';
import { SchedulingEngine } from '@memberjunction/scheduling-engine';
import type { ActionResult } from '@memberjunction/actions-base';
import { DatabaseProviderBase, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { MJGlobal, UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import {
    CreateSessionLifecycleDriver,
    CreateSessionStartDriver,
    ReviewAdvanceDriverBase,
    SubmitReviewDecisionServerOperation,
    type CallerInviteScope,
} from '@mj-biz-apps/caliber-server';
import type { mjBizAppsCaliberAssessmentSessionEntity, mjBizAppsCaliberInviteScopeEntity } from '@mj-biz-apps/caliber-entities';
import {
    APPLICATIONS_ENTITY,
    INTERVIEW_INVITE_ENTITY,
    SEND_INTERVIEW_INVITE_ACTION,
    SEND_PRE_SUBMISSION_INVITES_ACTION,
    SERVICE_USER_EMAIL,
    SERVICE_USER_ID,
    WITHHELD_LINK_TEXT,
} from '@mj-biz-apps/credentialing-caliber-actions';
import { CREDENTIALING_REVIEW_ADVANCE_DRIVER, CredentialingReviewAdvanceDriver } from '@mj-biz-apps/credentialing-caliber-server';
import {
    AdvanceApplicationOperation,
    CREDENTIALING_AUTOMATION_USER_EMAIL,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    StartAssessmentOperation,
    type AssessmentSessionState,
} from '@mj-biz-apps/credentialing-core';
import { HookTriggers } from '@mj-biz-apps/credentialing-core-entities-server';
import {
    EnsureInterviewWorld,
    MakeInterviewApplication,
    MakeInterviewProgram,
    MakeInterviewStep,
    MakeRunningHookRun,
    Sys,
    type InterviewApplication,
    type InterviewWorld,
} from '../scratch.js';
import { FindRows, LoadEntity, LoadUserInfo, Quote, RequireSave } from '../wire.js';

const INVITE_SCOPE_ENTITY = 'Caliber: Invite Scopes';
const ASSESSMENT_ENTITY = 'Caliber: Assessments';
const TOKEN_PATTERN = /ct=(mj_ml_[A-Za-z0-9_-]+)/;
/** The prefix every magic-link invite token carries. */
const INVITE_TOKEN_PREFIX = 'mj_ml_';

interface InterviewInviteRow {
    ID: string;
    StandardID: string;
    InviteScopeID: string;
    CaliberStepID: string;
    SentAt: Date;
}

interface EvaluatedAssessmentRow {
    ID: string;
    Status: string;
    RubricEvaluationID: string | null;
    OverallScore: number | null;
    ReviewStatus: string | null;
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

async function runAction(ctx: IntegrationCheckContext, actionName: string, caller: UserInfo, input: Record<string, string>): Promise<ActionResult> {
    await ActionEngineServer.Instance.Config(false, Sys(), ctx.Provider);
    const action = ActionEngineServer.Instance.GetActionByName(actionName);
    Assert(action != null, `action '${actionName}' is registered`);
    return ActionEngineServer.Instance.RunAction({
        Action: action,
        Params: Object.entries(input).map(([Name, Value]) => ({ Name, Type: 'Input' as const, Value })),
        ContextUser: caller,
        Filters: [],
        Provider: ctx.Provider,
    });
}

async function invitesOf(ctx: IntegrationCheckContext, applicationID: string): Promise<InterviewInviteRow[]> {
    return FindRows<InterviewInviteRow>(ctx, INTERVIEW_INVITE_ENTITY, `ApplicationID = '${Quote(applicationID)}'`,
        ['ID', 'StandardID', 'InviteScopeID', 'CaliberStepID', 'SentAt'], Sys());
}

/** Moves the application between stages as staff; captures (and does not run) the hook graph it would submit. */
async function advance(ctx: IntegrationCheckContext, world: InterviewWorld, app: InterviewApplication, to: 'Committee'): Promise<RemoteOpResult<{ Status: string }>> {
    HookTriggers.Seams.Submit = async () => ({ Success: true, ParentTaskID: randomUUID() });
    try {
        return await new AdvanceApplicationOperation().Execute(
            { ApplicationID: app.ApplicationID, To: to, ExpectedStatus: 'In Review' },
            { provider: ctx.Provider, user: world.Staff },
        );
    } finally {
        HookTriggers.Seams.Submit = undefined;
    }
}

/**
 * The newest Communication Log the add-on's mailer wrote for `recipientEmail` since `since`. The mailer writes it itself
 * with the link that carries the invite token withheld (`WITHHELD_LINK_TEXT`), so the log never holds the token.
 */
async function invitationLog(ctx: IntegrationCheckContext, recipientEmail: string, since: Date): Promise<{ Content: string; DryRun: boolean }> {
    const rows = await FindRows<{ ID: string; MessageContent: string | null }>(
        ctx,
        'MJ: Communication Logs',
        `MessageContent LIKE '%${Quote(recipientEmail)}%' AND MessageDate >= '${since.toISOString()}'`,
        ['ID', 'MessageContent'],
        Sys(),
    );
    Assert(rows.length > 0, 'MJ Communication logged the invitation');
    const content = rows[rows.length - 1].MessageContent ?? '';
    return { Content: content, DryRun: content.includes('DryRun') };
}

/** Counts text columns in the Credentialing and add-on schemas that contain `needle`. */
async function rowsContaining(ctx: IntegrationCheckContext, needle: string): Promise<number> {
    if (!(ctx.Provider instanceof DatabaseProviderBase)) {
        throw new Error('the token scan runs on a database provider');
    }
    const columns = await ctx.Provider.ExecuteSQL<{ TableSchema: string; TableName: string; ColumnName: string }>(
        `SELECT c.TABLE_SCHEMA AS TableSchema, c.TABLE_NAME AS TableName, c.COLUMN_NAME AS ColumnName
         FROM INFORMATION_SCHEMA.COLUMNS c
         JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
         WHERE c.TABLE_SCHEMA IN ('__mj_BizAppsCredentialing', '__mj_BizAppsCredentialingCaliber')
           AND c.DATA_TYPE IN ('nvarchar', 'varchar', 'ntext', 'text')`,
        undefined, undefined, Sys());
    Assert(columns.length > 0, 'the scan found text columns to search');
    const literal = `N'%${Quote(needle)}%'`;
    const counts = columns.map((c) => `SELECT COUNT(*) AS Hits FROM [${c.TableSchema}].[${c.TableName}] WHERE CAST([${c.ColumnName}] AS NVARCHAR(MAX)) LIKE ${literal}`);
    const rows = await ctx.Provider.ExecuteSQL<{ Hits: number }>(`SELECT SUM(Hits) AS Hits FROM (${counts.join(' UNION ALL ')}) x`, undefined, undefined, Sys());
    return rows[0]?.Hits ?? -1;
}

/** Starts a session on the invite scope exactly as Caliber's widget resolver does after redeeming the invite. */
async function startOnScope(ctx: IntegrationCheckContext, scopeID: string): Promise<mjBizAppsCaliberAssessmentSessionEntity> {
    const scope = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, scopeID, Sys());
    Assert(scope.Status === 'Active', 'the invite scope is Active');
    // What Caliber's widget resolver hands down for a redeemed invite (`callerInviteScopeFor(scopeRecord)`): the
    // start is bounded by the scope's subject and engagement.
    const bounded: CallerInviteScope = {
        kind: 'scope',
        subjectEntityName: scope.SubjectEntityName,
        subjectId: scope.SubjectID,
        engagementId: scope.EngagementID,
        intakeSubmissionId: scope.IntakeSubmissionID,
        scopeKind: scope.Kind,
        scopeId: scope.ID,
    };
    const started = await CreateSessionStartDriver().StartSession(
        {
            protocolId: scope.StepID,
            subjectEntityName: scope.SubjectEntityName,
            subjectId: scope.SubjectID,
            recordingConsent: false,
            callerInviteScope: bounded,
            callerOrigin: { kind: 'unchecked' },
        },
        Sys(),
        ctx.Provider,
    );
    return started.session;
}

/** Closes the session, which runs Caliber's evaluation (stub scorer only), and returns the completed assessment. */
async function closeAndEvaluate(ctx: IntegrationCheckContext, sessionID: string): Promise<EvaluatedAssessmentRow> {
    await CreateSessionLifecycleDriver().CloseSession(sessionID, Sys(), ctx.Provider);
    return waitFor('Caliber wrote a completed assessment', async () => {
        const rows = await FindRows<EvaluatedAssessmentRow>(
            ctx, ASSESSMENT_ENTITY, `AssessmentSessionID = '${Quote(sessionID)}'`, ['ID', 'Status', 'RubricEvaluationID', 'OverallScore', 'ReviewStatus'], Sys());
        return rows.find((r) => r.Status === 'Completed') ?? null;
    });
}

async function waitFor<T>(label: string, probe: () => Promise<T | null>, timeoutMs = 60_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const value = await probe();
        if (value != null) {
            return value;
        }
        Assert(Date.now() < deadline, `${label} within ${timeoutMs / 1000}s`);
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
}

/** The add-on's one scheduled job. */
async function preSubmissionJob(ctx: IntegrationCheckContext): Promise<{ ID: string; Status: string; OwnerUserID: string | null }> {
    const jobs = await FindRows<{ ID: string; Status: string; OwnerUserID: string | null }>(
        ctx, 'MJ: Scheduled Jobs', "Name = N'Credentialing Caliber: Pre-Submission Invites'", ['ID', 'Status', 'OwnerUserID'], Sys());
    AssertEqual(jobs.length, 1, 'one scheduled job for pre-submission invitations');
    return jobs[0];
}

const checks: NamedCheck[] = [
    {
        Id: 'credcal-interview.1',
        Name: "the add-on's Actions, review driver and scheduled job are installed",
        Fn: async (ctx: IntegrationCheckContext) => {
            Assert(MJGlobal.Instance.ClassFactory.GetRegistration(ReviewAdvanceDriverBase, CREDENTIALING_REVIEW_ADVANCE_DRIVER) != null,
                "a ReviewAdvance driver is registered as 'Credentialing'");
            Assert(CredentialingReviewAdvanceDriver != null, 'the driver class is loaded');
            await ActionEngineServer.Instance.Config(false, Sys(), ctx.Provider);
            for (const name of [SEND_INTERVIEW_INVITE_ACTION, SEND_PRE_SUBMISSION_INVITES_ACTION]) {
                Assert(ActionEngineServer.Instance.GetActionByName(name) != null, `the Action '${name}' exists`);
            }
            const job = await preSubmissionJob(ctx);
            AssertEqual(job.Status, 'Active', 'the job is active');
            Assert(UUIDsEqual(job.OwnerUserID, SERVICE_USER_ID), 'the job runs as the add-on service user');
        },
    },
    {
        Id: 'credcal-interview.2',
        Name: 'invite -> Caliber session -> human review Advance records a passed AssessmentResult and In Review can be left',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const startedAt = new Date(Date.now() - 5_000);
            const world = await EnsureInterviewWorld(ctx);
            const step = await MakeInterviewStep(ctx, world);
            const program = await MakeInterviewProgram(ctx, world, step, { Timing: 'During Review', BindHook: true });
            Assert(program.HookID != null, 'the hook is bound');
            const app = await MakeInterviewApplication(ctx, program, world, { Status: 'In Review', IsHistorical: false });

            const blocked = await advance(ctx, world, app, 'Committee');
            Assert(!blocked.Success && (blocked.ErrorMessage ?? '').includes(`Assessment ${program.AssessmentCode} has no passing result yet.`),
                `In Review cannot be left before the interview: ${blocked.ErrorMessage ?? 'it advanced'}`);

            // 1. The hook target, as the automation principal the task graph runs hook targets as.
            const hookRunID = await MakeRunningHookRun(ctx, program.HookID, app);
            const automation = await LoadUserInfo(ctx, CREDENTIALING_AUTOMATION_USER_EMAIL);
            const sent = await runAction(ctx, SEND_INTERVIEW_INVITE_ACTION, automation, { HookRunID: hookRunID, ApplicationID: app.ApplicationID });
            Assert(sent.Success && sent.Result?.ResultCode === 'SUCCESS', `Send Interview Invite succeeded: ${sent.Message ?? ''}`);

            const invites = await invitesOf(ctx, app.ApplicationID);
            AssertEqual(invites.length, 1, 'one InterviewInvite');
            Assert(UUIDsEqual(invites[0].StandardID, program.AssessmentStandardID), 'the invite is for the assessment standard');
            Assert(UUIDsEqual(invites[0].CaliberStepID, step.StepID), 'the invite is for the mapped Step');
            const scope = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, invites[0].InviteScopeID, Sys());
            Assert(UUIDsEqual(scope.StepID, step.StepID) && scope.SubjectEntityName === APPLICATIONS_ENTITY && UUIDsEqual(scope.SubjectID, app.ApplicationID),
                'Caliber minted the scope for the Step with the application as subject');
            const checksRows = await FindRows<{ Result: string; Summary: string | null }>(ctx, CredentialingEntity.ApplicationCheck,
                `ApplicationID = '${Quote(app.ApplicationID)}' AND IsCurrent = 1`, ['Result', 'Summary'], Sys());
            AssertEqual(checksRows.length, 1, 'one current check');
            AssertEqual(checksRows[0].Result, 'Needs Review', 'the check is Needs Review');
            AssertEqual(checksRows[0].Summary, 'Interview invitation sent.', 'the check says the invitation was sent');

            const log = await invitationLog(ctx, app.Applicant.Email, startedAt);
            Assert(log.DryRun, 'the local mail ran as an MJ Communication dry run');
            Assert(log.Content.includes(WITHHELD_LINK_TEXT), 'the logged invitation names the withheld link');
            Assert(TOKEN_PATTERN.exec(log.Content) == null, 'the logged invitation carries no interview link token');
            AssertEqual(await rowsContaining(ctx, INVITE_TOKEN_PREFIX), 0, 'no Credentialing or add-on row holds an invite token');

            // 2. Caliber's session on that scope; closing it runs Caliber's evaluation (stub scorer only).
            const session = await startOnScope(ctx, invites[0].InviteScopeID);
            Assert(UUIDsEqual(session.SubjectID, app.ApplicationID) && session.SubjectEntityName === APPLICATIONS_ENTITY, 'the session is about the application');
            await CreateSessionLifecycleDriver().Transition(session, 'Active', Sys(), ctx.Provider);
            const assessment = await closeAndEvaluate(ctx, session.ID);
            Assert(assessment.RubricEvaluationID != null, 'the assessment cites its core rubric evaluation');
            AssertEqual(assessment.ReviewStatus, null, 'the assessment awaits human review');
            AssertEqual((await FindRows<{ ID: string }>(ctx, CredentialingEntity.AssessmentResult,
                `ApplicationID = '${Quote(app.ApplicationID)}'`, ['ID'], Sys())).length, 0, 'evaluation alone records nothing on Credentialing');

            // 3. The reviewer's decision through Caliber's own operation.
            const decision = expectOk(await new SubmitReviewDecisionServerOperation().Execute(
                { assessmentId: assessment.ID, reviewStatus: 'Confirmed', reviewerDisposition: 'Advance', reviewNotes: 'Strong defense.', decisionKey: randomUUID() },
                { provider: ctx.Provider, user: world.Reviewer },
            ), 'Caliber.SubmitReviewDecision');
            Assert(decision.success, `the decision was recorded: ${decision.message ?? ''}`);
            AssertEqual(decision.advanceOutcome, 'advanced', 'the Credentialing driver moved the application');
            Assert(UUIDsEqual(decision.advancedRecordId, app.ApplicationID), 'the driver names the application');

            const results = await FindRows<{ Passed: boolean; Source: string; Score: number | null; RubricEvaluationID: string | null; ExternalReference: string | null; StandardID: string }>(
                ctx, CredentialingEntity.AssessmentResult, `ApplicationID = '${Quote(app.ApplicationID)}' AND IsCurrent = 1`,
                ['Passed', 'Source', 'Score', 'RubricEvaluationID', 'ExternalReference', 'StandardID'], Sys());
            AssertEqual(results.length, 1, 'one current AssessmentResult');
            Assert(Boolean(results[0].Passed), 'the result passed');
            AssertEqual(results[0].Source, 'Interview', 'the result source is Interview');
            Assert(UUIDsEqual(results[0].StandardID, program.AssessmentStandardID), 'on the assessment standard');
            Assert(UUIDsEqual(results[0].RubricEvaluationID, assessment.RubricEvaluationID), 'citing the rubric evaluation');
            Assert(UUIDsEqual(results[0].ExternalReference, assessment.ID), 'referencing the Caliber assessment');

            // 4. In Review can now be left.
            const moved = expectOk(await advance(ctx, world, app, 'Committee'), 'advance In Review -> Committee after the interview');
            AssertEqual(moved.Status, 'Committee', 'the application left In Review');
        },
    },
    {
        Id: 'credcal-interview.3',
        Name: 'the scheduled job invites a live Draft as the service user, once; a historical one gets none',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await EnsureInterviewWorld(ctx);
            const step = await MakeInterviewStep(ctx, world);
            const program = await MakeInterviewProgram(ctx, world, step, { Timing: 'Before Submission', BindHook: false });
            const live = await MakeInterviewApplication(ctx, program, world, { Status: 'Draft', IsHistorical: false });
            const historical = await MakeInterviewApplication(ctx, program, world, { Status: 'Draft', IsHistorical: true });

            const job = await preSubmissionJob(ctx);
            const started = new Date();
            await SchedulingEngine.Instance.Config(true, Sys(), ctx.Provider);
            const run = await SchedulingEngine.Instance.ExecuteScheduledJob(job.ID, Sys());
            Assert(run.Success === true, `the job succeeded: ${run.ErrorMessage ?? run.Status}`);
            const invites = await invitesOf(ctx, live.ApplicationID);
            AssertEqual(invites.length, 1, 'one invitation for the one mapped Before Submission standard');
            Assert(UUIDsEqual(invites[0].StandardID, program.AssessmentStandardID), 'for the Before Submission standard');
            Assert(invites[0].SentAt != null, 'the invitation is marked sent');
            const logs = await FindRows<{ UserID: string }>(ctx, 'MJ: Action Execution Logs',
                `ActionID IN (SELECT ID FROM __mj.Action WHERE Name = N'${Quote(SEND_PRE_SUBMISSION_INVITES_ACTION)}') AND StartedAt >= '${started.toISOString()}'`,
                ['UserID'], Sys());
            Assert(logs.length > 0 && logs.every((l) => UUIDsEqual(l.UserID, SERVICE_USER_ID)), 'the job ran the Action as the add-on service user');

            const again = await runAction(ctx, SEND_PRE_SUBMISSION_INVITES_ACTION, await LoadUserInfo(ctx, SERVICE_USER_EMAIL), { ApplicationID: live.ApplicationID });
            AssertEqual(again.Result?.ResultCode, 'NOTHING_TO_SEND', 'a second run sends nothing');
            AssertEqual((await invitesOf(ctx, live.ApplicationID)).length, 1, 'still one invitation');
            AssertEqual((await invitesOf(ctx, historical.ApplicationID)).length, 0, 'a historical application is never invited');
        },
    },
    {
        Id: 'credcal-interview.4',
        Name: 'an invited applicant starts the interview from the application, returns to it, and staff open it once it is evaluated',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await EnsureInterviewWorld(ctx);
            const step = await MakeInterviewStep(ctx, world);
            const program = await MakeInterviewProgram(ctx, world, step, { Timing: 'Before Submission', BindHook: false });
            const app = await MakeInterviewApplication(ctx, program, world, { Status: 'Draft', IsHistorical: false });
            const start = (user: UserInfo, Continue: boolean) => new StartAssessmentOperation().Execute(
                { ApplicationID: app.ApplicationID, StandardID: program.AssessmentStandardID, Continue }, { provider: ctx.Provider, user });
            const startURL = async (Continue: boolean) => new URL(expectOk(await start(app.Applicant, Continue), 'StartAssessment').Url);
            const state = async (): Promise<AssessmentSessionState | null> => {
                const workspace = expectOk(await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: app.Applicant }), 'GetApplicationWorkspace');
                const standards = workspace.Sections.flatMap((section) => section.Standards);
                return standards.find((standard) => UUIDsEqual(standard.StandardID, program.AssessmentStandardID))?.Assessment?.Session ?? null;
            };

            // 1. Only an invited applicant.
            AssertEqual(await state(), null, 'nothing to start before the invitation');
            Assert(!(await start(app.Applicant, false)).Success, 'starting before the invitation is refused');
            const sent = await runAction(ctx, SEND_PRE_SUBMISSION_INVITES_ACTION, await LoadUserInfo(ctx, SERVICE_USER_EMAIL), { ApplicationID: app.ApplicationID });
            Assert(sent.Success, `the invitation was sent: ${sent.Message ?? ''}`);
            AssertEqual(await state(), 'Ready', 'the invited interview can be started');
            AssertEqual((await start(world.Staff, false)).ResultCode, 'FORBIDDEN', 'staff may not take it');

            // 2. The link is for this Step, and its credential stays out of the database.
            Assert(TOKEN_PATTERN.test((await startURL(false)).search), 'a first start gives a link with its own credential');
            Assert(TOKEN_PATTERN.test((await startURL(true)).search), 'with no interview in progress, continuing gives a new link too');
            AssertEqual((await invitesOf(ctx, app.ApplicationID)).length, 1, 'starting adds no invitation');
            AssertEqual(await rowsContaining(ctx, INVITE_TOKEN_PREFIX), 0, 'no Credentialing or add-on row holds an invite token');

            // 3. While an interview is in progress, the same browser tab returns to it.
            const scopes = await FindRows<{ ID: string }>(
                ctx, INVITE_SCOPE_ENTITY, `StepID = '${Quote(step.StepID)}' AND SubjectID = '${Quote(app.ApplicationID)}' AND Status = N'Active'`, ['ID'], Sys());
            Assert(scopes.length > 0, 'the links have invite scopes');
            const session = await startOnScope(ctx, scopes[0].ID);
            await CreateSessionLifecycleDriver().Transition(session, 'Active', Sys(), ctx.Provider);
            // Caliber's widget keeps this when the visitor connects; the check has no browser to connect with.
            session.ResumeTokenExpiresAt = new Date(Date.now() + 3_600_000);
            await RequireSave(session, 'the resumable session');
            AssertEqual(await state(), 'In Progress', 'the applicant can return to it');
            const back = await startURL(true);
            Assert(back.searchParams.get('redeemed') === '1' && !TOKEN_PATTERN.test(back.search), 'continuing returns to the interview, without a credential');
            Assert(UUIDsEqual(back.searchParams.get('blueprint'), step.StepID), 'the address is for the same Step');
            Assert(TOKEN_PATTERN.test((await startURL(false)).search), 'another browser gets a link of its own');

            // 4. Left for too long: it is about to be scored, so nothing new starts beside it.
            session.ResumeTokenExpiresAt = new Date(Date.now() - 60_000);
            await RequireSave(session, 'the lapsed session');
            AssertEqual(await state(), 'Awaiting Review', 'an interview left for too long is over');
            Assert(!(await start(app.Applicant, true)).Success, 'it cannot be started again');

            // 5. Evaluated: the applicant waits, staff open it from the application.
            const assessment = await closeAndEvaluate(ctx, session.ID);
            AssertEqual(await state(), 'Awaiting Review', 'the applicant sees that staff are reviewing it');
            Assert(!(await start(app.Applicant, true)).Success, 'a finished interview cannot be started again');
            const detail = expectOk(await new GetApplicationDetailOperation().Execute(
                { ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.Staff }), 'GetApplicationDetail');
            const reviews = detail.AssessmentReviews.filter((r) => UUIDsEqual(r.StandardID, program.AssessmentStandardID));
            Assert(reviews.length === 1 && UUIDsEqual(reviews[0].Reference, assessment.ID), 'the application opens the evaluated interview');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
