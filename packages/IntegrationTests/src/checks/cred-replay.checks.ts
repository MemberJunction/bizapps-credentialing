/**
 * `cred-replay` — server-transport checks for review plan Task 17 (`CRD-31 - Replay`), with a fixture
 * reviewer and a fixture judge (the live model runs in `CRD-32 - Adversarial`):
 * - an evaluation pins its configuration, plans one `Replay` run per historical application carrying
 *   human commentary, and reaches `Complete` through the registered sweep step with no call from a
 *   browser once its runs have finished;
 * - pairing per application and lineage, the match rows, the floors on the `ALL` statistics, the
 *   overall agreement, and `Not measured` (no floor) for a lineage the corpus never covered;
 * - the lane is isolated: production surfaces and statistics read the same after an evaluation, and an
 *   evaluation-lane row on a live application reaches none of them;
 * - a stop during judging resumes without judging or writing a pair twice;
 * - a second evaluation with a changed reviewer prompt pins a different hash; a second start while one
 *   runs is refused; a program with no historical review is refused with its sentence;
 * - staff-b and external roles are refused exactly as a nonexistent ID.
 */
import { randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    CredentialingEntity,
    EVALUATION_ALREADY_RUNNING_REASON,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    GetEvaluationOperation,
    GetReviewWorkspaceOperation,
    GetTrustOperation,
    NOT_FOUND_REASON,
    NO_HISTORICAL_REVIEW_REASON,
    OPERATION_REFUSED,
    REPLAY_AGREEMENT_SENTENCE,
    STANDARDS_REVIEWER_AGENT,
    StartEvaluationOperation,
    type EvaluationPanel,
    type GetTrustOutput,
} from '@mj-biz-apps/credentialing-core';
import {
    AgreementStatistics,
    CredentialingServices,
    OperationWrite,
    Replay,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingObservationReactionEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { DrainReplayRuns, ReplayFixtureJudge, ReplayFixtureReviewer, SweepReplay } from './replay-fixtures.js';
import { EnsureUser, GetOrLoadWorld, STAFF_ROLE } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { WriteHistoricalApplication, type HistoricalApplication, type HistoryWriter } from '../world/replay-world.js';
import { REVIEWER_ROLE } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';
import { AddScratchStaffMembership, RegisterScratchStaffCleanup } from '../world/scratch-staff.js';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function system(): UserInfo {
    return SystemUser.Get('cred-replay checks');
}

function describe<T>(res: RemoteOpResult<T>): string {
    return `${res.Success ? 'Success' : 'Failure'} ${res.ResultCode ?? ''}: ${res.ErrorMessage ?? ''}`;
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label} (${describe(res)})`);
    return res.Output;
}

function expectRefused<T>(res: RemoteOpResult<T>, message: string, label: string): void {
    Assert(!res.Success, `${label}: expected the refusal "${message}", but it succeeded`);
    AssertEqual(res.ResultCode ?? '', OPERATION_REFUSED, `${label} ResultCode`);
    AssertEqual(res.ErrorMessage ?? '', message, `${label} ErrorMessage`);
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

interface ReplayFixture {
    Tag: string;
    Tree: ProgramTree;
    Staff: UserInfo;
    One: HistoricalApplication;
    Two: HistoricalApplication;
    Reviewer: ReplayFixtureReviewer;
    Judge: ReplayFixtureJudge;
}

function code(tree: ProgramTree, c: string): { ID: string; LineageKey: string } {
    const standard = tree.Sections.flatMap((s) => s.Standards).find((s) => s.Code === c);
    Assert(standard != null, `standard ${c}`);
    return standard;
}

async function scratchStaff(ctx: IntegrationCheckContext, orgID: string, tag: string): Promise<UserInfo> {
    const user = await EnsureUser(ctx, `replay.staff.${tag}@example.test`, `ReplayStaff${tag}`, [STAFF_ROLE], 'Staff');
    await AddScratchStaffMembership(ctx, orgID, user, `replay staff ${tag}`);
    return user;
}

async function scratchProgram(ctx: IntegrationCheckContext, world: CredentialingWorld, tag: string): Promise<ProgramTree> {
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: { Name: `Replay Check Program ${tag}`, ProgramType: 'Recognition', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: `RP${tag.slice(0, 6).toUpperCase()}` },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: 'S',
                    Name: 'Records',
                    Sequence: 1,
                    Standards: [
                        { Code: 'S.1', Statement: `Incident log standard (${tag}).`, ResponseType: 'Narrative', Sequence: 1 },
                        { Code: 'S.2', Statement: `Training standard (${tag}).`, ResponseType: 'Narrative', Sequence: 2 },
                        { Code: 'S.3', Statement: `Complaints standard (${tag}).`, ResponseType: 'Narrative', Sequence: 3 },
                        { Code: 'S.4', Statement: `Interpretive standard (${tag}).`, ResponseType: 'Narrative', IsInterpretive: true, Sequence: 4 },
                    ],
                },
            ],
            DocumentRequirements: [],
        },
        ctx.User,
    );
    tree.Version.AgentObservationsVisibleToReviewers = true;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, `activating replay check program ${tag}`);
    return tree;
}

function historyWriter(): HistoryWriter {
    return { User: system(), Run: (provider, work) => OperationWrite.Run(provider, work) };
}

/**
 * A scratch program with two historical applications: past comments on S.1 (both) and S.2 (One);
 * none on S.3; S.4 is interpretive. The fixture judge says One's S.1 is the Same Issue, Two's S.1 a
 * Related Issue, and One's S.2 No Match.
 */
async function replayFixture(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<ReplayFixture> {
    const tag = hex();
    const tree = await scratchProgram(ctx, world, tag);
    const staff = await scratchStaff(ctx, world.OrgA.ID, tag);
    const writer = historyWriter();
    const one = await WriteHistoricalApplication(ctx, writer, {
        Program: tree,
        AccreditingOrganizationID: world.OrgA.ID,
        DisplayName: `Replay History One ${tag}`,
        DecidedAt: new Date('2025-05-01T00:00:00Z'),
        Answers: { 'S.1': `APP1 log ${tag}`, 'S.2': `APP1 training ${tag}`, 'S.3': `APP1 complaints ${tag}`, 'S.4': `APP1 judgment ${tag}` },
        Comments: [
            { Code: 'S.1', Body: `HUMAN1 log missing ${tag}` },
            { Code: 'S.2', Body: `HUMAN1 training gap ${tag}` },
        ],
    });
    const two = await WriteHistoricalApplication(ctx, writer, {
        Program: tree,
        AccreditingOrganizationID: world.OrgA.ID,
        DisplayName: `Replay History Two ${tag}`,
        DecidedAt: new Date('2025-08-01T00:00:00Z'),
        Answers: { 'S.1': `APP2 log ${tag}`, 'S.2': `APP2 training ${tag}`, 'S.3': `APP2 complaints ${tag}`, 'S.4': `APP2 judgment ${tag}` },
        Comments: [{ Code: 'S.1', Body: `HUMAN2 log verbal ${tag}` }],
    });
    const reviewer = new ReplayFixtureReviewer();
    const judge = new ReplayFixtureJudge();
    judge.Rules.push({ Agent: `AGENT S.1 :: APP1`, Human: 'HUMAN1 log', Verdict: 'Same Issue' });
    judge.Rules.push({ Agent: `AGENT S.1 :: APP2`, Human: 'HUMAN2 log', Verdict: 'Related Issue' });
    CredentialingServices.Register({ Reviewer: reviewer, ReplayJudge: judge });
    return { Tag: tag, Tree: tree, Staff: staff, One: one, Two: two, Reviewer: reviewer, Judge: judge };
}

/** Drains the fixture's own Replay runs with the fixture reviewer (never another check's or the world's). */
/** Drains the fixture's Replay runs (see {@link DrainReplayRuns}). */
function drainReplayRuns(ctx: IntegrationCheckContext, f: ReplayFixture): Promise<void> {
    return DrainReplayRuns(ctx, [f.One.ApplicationID, f.Two.ApplicationID]);
}

/** Advances one evaluation through the sweep step (see {@link SweepReplay}). */
function sweepReplay(ctx: IntegrationCheckContext, evaluationRunID: string, settle = true): Promise<void> {
    return SweepReplay(ctx, evaluationRunID, settle);
}

async function startEvaluation(ctx: IntegrationCheckContext, f: ReplayFixture): Promise<string> {
    return expectOk(await new StartEvaluationOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: f.Staff }), 'StartEvaluation').EvaluationRunID;
}

async function panel(ctx: IntegrationCheckContext, f: ReplayFixture, evaluationRunID: string): Promise<EvaluationPanel> {
    return expectOk(await new GetEvaluationOperation().Execute({ EvaluationRunID: evaluationRunID }, { provider: ctx.Provider, user: f.Staff }), 'GetEvaluation');
}

interface StatRow {
    LineageKey: string;
    Period: string;
    AgreeCount: number;
    DisagreeCount: number;
    ObservationCount: number;
    ReviewerCount: number;
    AgreeRate: number | null;
    ReplayFloor: number | null;
}

async function stats(ctx: IntegrationCheckContext, programID: string): Promise<StatRow[]> {
    return FindRows<StatRow>(ctx, CredentialingEntity.AgreementStatistic, `ProgramID = '${Quote(programID)}'`, ['LineageKey', 'Period', 'AgreeCount', 'DisagreeCount', 'ObservationCount', 'ReviewerCount', 'AgreeRate', 'ReplayFloor'], system());
}

function allFloor(rows: readonly StatRow[], lineageKey: string): number | null | undefined {
    const row = rows.find((r) => UUIDsEqual(r.LineageKey, lineageKey) && r.Period.trim() === 'ALL');
    return row == null ? undefined : row.ReplayFloor == null ? null : Number(row.ReplayFloor);
}

/** The production numbers of a Trust payload: everything but the replay floor and the evaluation. */
function productionView(trust: GetTrustOutput): string {
    return JSON.stringify({
        Kpis: trust.Kpis,
        Ledger: trust.Ledger.map((r) => ({ Code: r.Code, Mode: r.Mode, AgreeRate: r.AgreeRate, Observations: r.Observations, Reviewers: r.Reviewers })),
        MonthlyTrend: trust.MonthlyTrend,
        BySection: trust.BySection,
    });
}

/**
 * A live `In Review` application on the fixture's program with one production Agent finding that a
 * scratch reviewer agreed with, and evaluation-lane Agent rows carrying `marker` in both lanes (a
 * finding, an applicant-lane flag): what the lane isolation is proved against.
 */
async function liveApplicationWithLaneRows(ctx: IntegrationCheckContext, world: CredentialingWorld, f: ReplayFixture, evaluationRunID: string, marker: string): Promise<{ ApplicationID: string; ProductionObservationID: string }> {
    const sys = system();
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = 'Live';
    person.LastName = `Replay ${f.Tag}`;
    person.Email = `live.replay.${f.Tag}@example.test`;
    await RequireSave(person, `person of the live replay application ${f.Tag}`);
    const reviewer = await EnsureUser(ctx, `replay.reviewer.${f.Tag}@example.test`, `ReplayReviewer${f.Tag}`, [REVIEWER_ROLE], 'Reviewer');
    const s1 = code(f.Tree, 'S.1');
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Live Replay Subject ${f.Tag}`;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);
        const app = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, sys);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = f.Tree.Version.ID;
        app.Status = 'In Review';
        app.IsHistorical = false;
        app.SubmittedAt = new Date();
        app.SubmissionDispatchedAt = new Date();
        app.StageEnteredAt = new Date();
        await scope.Save(app);
        for (const standard of f.Tree.Sections.flatMap((s) => s.Standards)) {
            const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
            response.ApplicationID = app.ID;
            response.StandardID = standard.ID;
            response.SubjectID = subject.ID;
            response.Status = 'Confirmed';
            response.AuthorType = 'Human';
            response.ResponseText = `Live answer ${standard.Code} ${f.Tag}`;
            response.SelfAssessment = 'Met';
            response.ConfirmedAt = new Date();
            await scope.Save(response);
        }
        const observation = async (lane: 'Internal' | 'With Applicant', body: string, evaluation: string | null, boardAction: boolean): Promise<mjBizAppsCredentialingReviewObservationEntity> => {
            const row = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
            row.ApplicationID = app.ID;
            row.StandardID = s1.ID;
            row.AuthorType = 'Agent';
            row.AgentName = STANDARDS_REVIEWER_AGENT;
            row.ObservationType = boardAction ? 'Flag' : 'Finding';
            row.Severity = 'Medium';
            row.Confidence = 0.8;
            row.Body = body;
            row.Lane = lane;
            row.Status = 'Open';
            row.Verdict = boardAction ? null : 'Deficient';
            row.IsBoardAction = boardAction;
            row.EvaluationRunID = evaluation;
            await scope.Save(row);
            return row;
        };
        const production = await observation('Internal', `Production finding ${f.Tag}`, null, false);
        const reaction = await newRecord<mjBizAppsCredentialingObservationReactionEntity>(ctx, CredentialingEntity.ObservationReaction, sys);
        reaction.ReviewObservationID = production.ID;
        reaction.ReviewerUserID = reviewer.ID;
        reaction.Reaction = 'Agree';
        reaction.IsCurrent = true;
        await scope.Save(reaction);
        await observation('Internal', `${marker} internal finding`, evaluationRunID, false);
        await observation('With Applicant', `${marker} applicant flag`, evaluationRunID, true);
        return { ApplicationID: app.ID, ProductionObservationID: production.ID };
    });
}

/** The read models that list observations, as staff read them; each output as text. */
async function surfaces(ctx: IntegrationCheckContext, f: ReplayFixture, applicationID: string): Promise<Record<string, string>> {
    const opts = { provider: ctx.Provider, user: f.Staff };
    return {
        ReviewWorkspace: JSON.stringify(expectOk(await new GetReviewWorkspaceOperation().Execute({ ApplicationID: applicationID }, opts), 'GetReviewWorkspace as staff')),
        ApplicationDetail: JSON.stringify(expectOk(await new GetApplicationDetailOperation().Execute({ ApplicationID: applicationID }, opts), 'GetApplicationDetail as staff')),
        ApplicantWorkspace: JSON.stringify(expectOk(await new GetApplicationWorkspaceOperation().Execute({ ApplicationID: applicationID }, opts), 'GetApplicationWorkspace as staff')),
        Trust: JSON.stringify(expectOk(await new GetTrustOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, opts), 'GetTrust as staff')),
    };
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-replay.1',
        Name: 'an evaluation pins its configuration, plans one Replay run per historical application with commentary, and reaches Complete through the sweep step with the expected pairs, floors and Not measured lineage',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const f = await replayFixture(ctx, world);
            // A third historical application with no human commentary is not part of the corpus.
            const quiet = await WriteHistoricalApplication(ctx, historyWriter(), { Program: f.Tree, AccreditingOrganizationID: world.OrgA.ID, DisplayName: `Replay History Quiet ${f.Tag}`, DecidedAt: new Date('2025-01-01T00:00:00Z'), Answers: {}, Comments: [] });

            const before = expectOk(await new GetTrustOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: f.Staff }), 'GetTrust before');
            AssertEqual(JSON.stringify(before.EvaluationStart), JSON.stringify({ CanStart: true, Reason: null }), 'an evaluation may start');
            const id = await startEvaluation(ctx, f);
            const [started] = await FindRows<{ Status: string; ConfigurationHash: string; ApplicationsPlanned: number; StartedByUserID: string }>(ctx, CredentialingEntity.EvaluationRun, `ID = '${Quote(id)}'`, ['Status', 'ConfigurationHash', 'ApplicationsPlanned', 'StartedByUserID'], system());
            AssertEqual(started.Status, 'Running', 'the evaluation is Running once planned');
            AssertEqual(started.ApplicationsPlanned, 2, 'two historical applications carry commentary');
            Assert(/^[0-9a-f]{64}$/.test(started.ConfigurationHash), 'the configuration hash is a SHA-256');
            Assert(UUIDsEqual(started.StartedByUserID, f.Staff.ID), 'the evaluation names who started it');
            const runs = await FindRows<{ ApplicationID: string; Kind: string; Status: string }>(ctx, CredentialingEntity.ReviewRun, `EvaluationRunID = '${Quote(id)}'`, ['ApplicationID', 'Kind', 'Status'], system());
            AssertEqual(runs.length, 2, 'one Replay run per corpus application');
            Assert(runs.every((r) => r.Kind === 'Replay' && r.Status === 'Pending'), 'the runs are Pending Replay runs');
            Assert(!runs.some((r) => UUIDsEqual(r.ApplicationID, quiet.ApplicationID)), 'a historical application with no commentary gets no run');

            // Nothing is judged while the runs have not finished.
            await sweepReplay(ctx, id, false);
            AssertEqual((await panel(ctx, f, id)).Status, 'Running', 'still Running before its runs finish');
            AssertEqual(f.Judge.Calls.length, 0, 'no judge call before the runs finish');

            await drainReplayRuns(ctx, f);
            AssertEqual(f.Reviewer.Calls.sort().join(','), 'S.1,S.1,S.2,S.2,S.3,S.3', 'every non-interpretive standard is replayed whatever its mode; S.4 is not');
            const lane = await FindRows<{ ApplicationID: string; IsAutomatedResult: boolean; EvaluationRunID: string | null }>(ctx, CredentialingEntity.ReviewObservation, `EvaluationRunID = '${Quote(id)}'`, ['ApplicationID', 'IsAutomatedResult', 'EvaluationRunID'], system());
            AssertEqual(lane.length, 6, 'six evaluation-lane rows');
            Assert(lane.every((r) => !r.IsAutomatedResult && (UUIDsEqual(r.ApplicationID, f.One.ApplicationID) || UUIDsEqual(r.ApplicationID, f.Two.ApplicationID))), 'lane rows are findings on the corpus applications only');

            await sweepReplay(ctx, id);
            const done = await panel(ctx, f, id);
            AssertEqual(done.Status, 'Complete', 'the sweep step completes the evaluation with no browser call');
            AssertEqual(f.Judge.Calls.length, 3, 'three pairs judged (one agent row and one comment per application and lineage)');
            AssertEqual(done.PairsJudged, 3, 'PairsJudged');
            AssertEqual(done.ApplicationsDone, 2, 'ApplicationsDone');
            AssertEqual(done.Agreement, 0.6667, 'overall agreement: 2 of 3 past comments raised');
            const byCode = new Map(done.Lineages.map((l) => [l.Code, l]));
            AssertEqual(byCode.get('S.1')?.Agreement ?? -1, 1, 'S.1 floor: both past comments raised (Same and Related)');
            AssertEqual(byCode.get('S.2')?.Agreement ?? -1, 0, 'S.2 floor: the one past comment was not raised (zero, measured)');
            Assert(byCode.get('S.3')?.Agreement === null && byCode.get('S.3')?.HumanObservations === 0, 'S.3 has no commentary: Not measured, not zero');
            Assert(byCode.get('S.4')?.Agreement === null, 'S.4 interpretive: Not measured');

            const matches = await FindRows<{ AgentObservationID: string | null; HumanObservationID: string | null; Verdict: string }>(ctx, CredentialingEntity.EvaluationMatch, `EvaluationRunID = '${Quote(id)}'`, ['AgentObservationID', 'HumanObservationID', 'Verdict'], system());
            AssertEqual(matches.length, 3, 'three match rows');
            AssertEqual(matches.map((m) => m.Verdict).sort().join(','), 'No Match,Related Issue,Same Issue', 'the judged verdicts');

            const rows = await stats(ctx, f.Tree.Program.ID);
            AssertEqual(allFloor(rows, code(f.Tree, 'S.1').LineageKey) ?? -1, 1, 'S.1 ALL ReplayFloor');
            AssertEqual(allFloor(rows, code(f.Tree, 'S.2').LineageKey) ?? -1, 0, 'S.2 ALL ReplayFloor is zero');
            Assert(allFloor(rows, code(f.Tree, 'S.3').LineageKey) == null, 'S.3 has no floor');

            const trust = expectOk(await new GetTrustOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: f.Staff }), 'GetTrust after');
            AssertEqual(trust.Evaluation?.EvaluationRunID ?? '', id, 'the Trust screen shows the latest evaluation');
            AssertEqual(trust.Ledger.find((r) => r.Code === 'S.1')?.ReplayFloor ?? -1, 1, 'the ledger reads the floor');
            Assert(trust.Ledger.find((r) => r.Code === 'S.3')?.ReplayFloor === null, 'the ledger shows S.3 Not measured');
            Assert(REPLAY_AGREEMENT_SENTENCE.includes('not accuracy'), 'the panel sentence says agreement, not accuracy');

            await sweepReplay(ctx, id);
            AssertEqual(f.Judge.Calls.length, 3, 'a finished evaluation is never judged again');
        },
    },
    {
        Id: 'cred-replay.2',
        Name: 'the evaluation lane is isolated: production surfaces and statistics read the same after an evaluation, and evaluation-lane rows reach none of them',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const f = await replayFixture(ctx, world);
            // A finished earlier evaluation of the program owns the lane rows written on the live application.
            const earlier = await startEvaluation(ctx, f);
            await drainReplayRuns(ctx, f);
            await sweepReplay(ctx, earlier);
            AssertEqual((await panel(ctx, f, earlier)).Status, 'Complete', 'the earlier evaluation completed');
            const marker = `EVAL-LANE-${f.Tag}`;
            const live = await liveApplicationWithLaneRows(ctx, world, f, earlier, marker);

            await AgreementStatistics.Recompute(f.Tree.Program.ID, new Date());
            const statsBefore = (await stats(ctx, f.Tree.Program.ID)).map((r) => ({ ...r, ReplayFloor: null }));
            const before = await surfaces(ctx, f, live.ApplicationID);
            for (const [name, text] of Object.entries(before)) {
                Assert(!text.includes(marker), `${name} shows no evaluation-lane row`);
            }
            Assert(before.ReviewWorkspace.includes(`Production finding ${f.Tag}`), 'the review workspace shows the production finding');
            const trustBefore = productionView(JSON.parse(before.Trust) as GetTrustOutput);
            const modesBefore = await FindRows<{ ID: string; EvaluationMode: string }>(ctx, CredentialingEntity.Standard, `ProgramVersionID = '${Quote(f.Tree.Version.ID)}'`, ['ID', 'EvaluationMode'], system());
            const productionBefore = await FindRows<{ ID: string; IsSuperseded: boolean }>(ctx, CredentialingEntity.ReviewObservation, `ApplicationID = '${Quote(live.ApplicationID)}' AND EvaluationRunID IS NULL`, ['ID', 'IsSuperseded'], system());

            const second = await startEvaluation(ctx, f);
            await drainReplayRuns(ctx, f);
            await sweepReplay(ctx, second);
            AssertEqual((await panel(ctx, f, second)).Status, 'Complete', 'the second evaluation completed');

            await AgreementStatistics.Recompute(f.Tree.Program.ID, new Date());
            const statsAfter = (await stats(ctx, f.Tree.Program.ID)).map((r) => ({ ...r, ReplayFloor: null }));
            const key = (r: StatRow): string => `${r.LineageKey.toLowerCase()}|${r.Period.trim()}`;
            AssertEqual(
                JSON.stringify([...statsAfter].sort((a, b) => key(a).localeCompare(key(b)))),
                JSON.stringify([...statsBefore].sort((a, b) => key(a).localeCompare(key(b)))),
                'agreement statistics (all but the replay floor) are unchanged by an evaluation',
            );
            const s1All = statsAfter.find((r) => UUIDsEqual(r.LineageKey, code(f.Tree, 'S.1').LineageKey) && r.Period.trim() === 'ALL');
            Assert(s1All != null && s1All.AgreeCount === 1 && s1All.ObservationCount === 1 && s1All.ReviewerCount === 1, 'S.1 counts only the production reaction');
            const after = await surfaces(ctx, f, live.ApplicationID);
            for (const [name, text] of Object.entries(after)) {
                Assert(!text.includes(marker), `${name} still shows no evaluation-lane row`);
            }
            AssertEqual(productionView(JSON.parse(after.Trust) as GetTrustOutput), trustBefore, 'Trust production numbers are unchanged');
            AssertEqual(after.ApplicantWorkspace, before.ApplicantWorkspace, 'the applicant workspace is unchanged');
            AssertEqual(after.ApplicationDetail, before.ApplicationDetail, 'the pipeline detail is unchanged');

            const productionAfter = await FindRows<{ ID: string; IsSuperseded: boolean }>(ctx, CredentialingEntity.ReviewObservation, `ApplicationID = '${Quote(live.ApplicationID)}' AND EvaluationRunID IS NULL`, ['ID', 'IsSuperseded'], system());
            AssertEqual(JSON.stringify(productionAfter), JSON.stringify(productionBefore), 'no production row was written or superseded');
            const modesAfter = await FindRows<{ ID: string; EvaluationMode: string }>(ctx, CredentialingEntity.Standard, `ProgramVersionID = '${Quote(f.Tree.Version.ID)}'`, ['ID', 'EvaluationMode'], system());
            AssertEqual(JSON.stringify(modesAfter), JSON.stringify(modesBefore), 'no mode changed');
            const modeChanges = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ModeChange, `ProgramVersionID = '${Quote(f.Tree.Version.ID)}'`, ['ID'], system());
            AssertEqual(modeChanges.length, 0, 'no ModeChange row');
            const laneReactions = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ObservationReaction, `ReviewObservationID IN (SELECT o.ID FROM [__mj_BizAppsCredentialing].[vwReviewObservations] o WHERE o.EvaluationRunID IN ('${Quote(earlier)}', '${Quote(second)}'))`, ['ID'], system());
            AssertEqual(laneReactions.length, 0, 'no reaction on any evaluation-lane row');
            const runIDs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewRun, `EvaluationRunID IN ('${Quote(earlier)}', '${Quote(second)}')`, ['ID'], system());
            const notices = await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey LIKE 'run:%' AND (${runIDs.map((r) => `EventKey LIKE 'run:${Quote(r.ID)}:%'`).join(' OR ')})`, ['ID'], system());
            AssertEqual(notices.length, 0, 'no notification for any Replay run');
            const firstLane = await FindRows<{ ID: string; IsSuperseded: boolean }>(ctx, CredentialingEntity.ReviewObservation, `EvaluationRunID = '${Quote(earlier)}' AND ApplicationID IN ('${Quote(f.One.ApplicationID)}', '${Quote(f.Two.ApplicationID)}')`, ['ID', 'IsSuperseded'], system());
            Assert(firstLane.length === 6 && firstLane.every((r) => !r.IsSuperseded), "a second evaluation never supersedes the first one's lane");
        },
    },
    {
        Id: 'cred-replay.3',
        Name: 'a stop during judging resumes on the next sweep without judging or writing a pair twice',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const f = await replayFixture(ctx, world);
            const id = await startEvaluation(ctx, f);
            await drainReplayRuns(ctx, f);
            let calls = 0;
            Replay.Seams.BeforeJudge = async (evaluationRunID) => {
                if (!UUIDsEqual(evaluationRunID, id)) return;
                calls++;
                if (calls === 2) throw new Error('the server stopped during judging');
            };
            try {
                await sweepReplay(ctx, id, false);
            } finally {
                Replay.Seams.BeforeJudge = undefined;
            }
            const stopped = await panel(ctx, f, id);
            AssertEqual(stopped.Status, 'Running', 'still Running after the stop');
            AssertEqual(f.Judge.Calls.length, 1, 'one pair was judged before the stop');
            const written = await FindRows<{ ID: string }>(ctx, CredentialingEntity.EvaluationMatch, `EvaluationRunID = '${Quote(id)}'`, ['ID'], system());
            AssertEqual(written.length, 1, 'its match row was committed');

            await sweepReplay(ctx, id);
            const done = await panel(ctx, f, id);
            AssertEqual(done.Status, 'Complete', 'the next sweep completes it');
            AssertEqual(f.Judge.Calls.length, 3, 'each pair judged once in all');
            const matches = await FindRows<{ AgentObservationID: string | null; HumanObservationID: string | null }>(ctx, CredentialingEntity.EvaluationMatch, `EvaluationRunID = '${Quote(id)}'`, ['AgentObservationID', 'HumanObservationID'], system());
            const keys = matches.map((m) => `${m.AgentObservationID ?? ''}|${m.HumanObservationID ?? ''}`.toLowerCase());
            AssertEqual(keys.length, 3, 'three match rows');
            AssertEqual(new Set(keys).size, 3, 'no duplicate match row');
            AssertEqual(done.Agreement, 0.6667, 'the resumed evaluation measures what an uninterrupted one does');
        },
    },
    {
        Id: 'cred-replay.4',
        Name: 'a second start while one runs is refused; a second evaluation with a changed reviewer prompt pins a different hash',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const f = await replayFixture(ctx, world);
            const first = await startEvaluation(ctx, f);
            expectRefused(await new StartEvaluationOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: f.Staff }), EVALUATION_ALREADY_RUNNING_REASON, 'a second start while one runs');
            const trust = expectOk(await new GetTrustOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: f.Staff }), 'GetTrust while running');
            AssertEqual(JSON.stringify(trust.EvaluationStart), JSON.stringify({ CanStart: false, Reason: EVALUATION_ALREADY_RUNNING_REASON }), 'the screen says why it cannot start');
            await drainReplayRuns(ctx, f);
            await sweepReplay(ctx, first);

            const same = await startEvaluation(ctx, f);
            await drainReplayRuns(ctx, f);
            await sweepReplay(ctx, same);
            f.Reviewer.Template = 'Fixture reviewer template v2 (changed).';
            const changed = await startEvaluation(ctx, f);
            await drainReplayRuns(ctx, f);
            await sweepReplay(ctx, changed);
            const hashes = await FindRows<{ ID: string; ConfigurationHash: string }>(ctx, CredentialingEntity.EvaluationRun, `ID IN ('${Quote(first)}', '${Quote(same)}', '${Quote(changed)}')`, ['ID', 'ConfigurationHash'], system());
            const hashOf = (id: string): string => hashes.find((h) => UUIDsEqual(h.ID, id))?.ConfigurationHash ?? '';
            AssertEqual(hashOf(same), hashOf(first), 'the same configuration pins the same hash');
            Assert(hashOf(changed) !== hashOf(first) && hashOf(changed).length === 64, 'a changed prompt pins a different hash');
        },
    },
    {
        Id: 'cred-replay.5',
        Name: 'an evaluation cannot start on a program with no historical review; staff-b and external roles are refused as a nonexistent ID',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const tree = await scratchProgram(ctx, world, tag);
            const staff = await scratchStaff(ctx, world.OrgA.ID, tag);
            CredentialingServices.Register({ Reviewer: new ReplayFixtureReviewer(), ReplayJudge: new ReplayFixtureJudge() });
            await WriteHistoricalApplication(ctx, historyWriter(), { Program: tree, AccreditingOrganizationID: world.OrgA.ID, DisplayName: `Replay No Comments ${tag}`, DecidedAt: new Date('2025-01-01T00:00:00Z'), Answers: {}, Comments: [] });
            expectRefused(await new StartEvaluationOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: staff }), NO_HISTORICAL_REVIEW_REASON, 'no historical review');
            const trust = expectOk(await new GetTrustOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: staff }), 'GetTrust');
            AssertEqual(JSON.stringify(trust.EvaluationStart), JSON.stringify({ CanStart: false, Reason: NO_HISTORICAL_REVIEW_REASON }), 'the screen says why');
            const none = await FindRows<{ ID: string }>(ctx, CredentialingEntity.EvaluationRun, `ProgramVersionID = '${Quote(tree.Version.ID)}'`, ['ID'], system());
            AssertEqual(none.length, 0, 'a refused start writes nothing');

            const f = await replayFixture(ctx, world);
            const id = await startEvaluation(ctx, f);
            const real = await new StartEvaluationOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: world.StaffB });
            const random = await new StartEvaluationOperation().Execute({ ProgramVersionID: randomUUID() }, { provider: ctx.Provider, user: world.StaffB });
            expectRefused(real, NOT_FOUND_REASON, 'staff-b StartEvaluation on an OrgA version');
            expectRefused(random, NOT_FOUND_REASON, 'staff-b StartEvaluation on a random version');
            expectRefused(await new GetEvaluationOperation().Execute({ EvaluationRunID: id }, { provider: ctx.Provider, user: world.StaffB }), NOT_FOUND_REASON, 'staff-b GetEvaluation on an OrgA evaluation');
            expectRefused(await new GetEvaluationOperation().Execute({ EvaluationRunID: randomUUID() }, { provider: ctx.Provider, user: world.StaffB }), NOT_FOUND_REASON, 'staff-b GetEvaluation on a random ID');
            for (const external of [world.ApplicantA, world.Review.ReviewerA, world.Review.CommitteeMemberA]) {
                Assert(!(await new StartEvaluationOperation().Execute({ ProgramVersionID: f.Tree.Version.ID }, { provider: ctx.Provider, user: external })).Success, `${external.Email} StartEvaluation refused`);
                Assert(!(await new GetEvaluationOperation().Execute({ EvaluationRunID: id }, { provider: ctx.Provider, user: external })).Success, `${external.Email} GetEvaluation refused`);
            }
            const runs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.EvaluationRun, `ProgramVersionID = '${Quote(f.Tree.Version.ID)}'`, ['ID'], system());
            AssertEqual(runs.length, 1, 'only the staff member of the organization started an evaluation');
            await drainReplayRuns(ctx, f);
            await sweepReplay(ctx, id);
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
// Scratch staff of OrgA leave it when the bundle ends (world/scratch-staff.ts).
RegisterScratchStaffCleanup(['cred-replay']);
