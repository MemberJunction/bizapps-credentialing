/**
 * `cred-panel` — server-transport checks for layering plan Task 33 (`CRD-42 - Panel vote`):
 *
 * - `cred-panel.1` and `.12`-`.15` run on the registered provider, BizApps Voting: real elections, ballots, tally and
 *   certification. `.2`-`.11` run on a fixture `BasePanelVoteProvider` (`PanelVotes.Seams.OverrideProvider`), so they
 *   can count provider calls and certify outcomes directly.
 * - `.15` votes from the docket and closes the vote from the application (`Credentialing.ClosePanelVote`).
 * - Activation refused without a registered provider (`PanelVotes.Seams.OverrideProvider = null`),
 *   and `GetDecisionModes` reflects provider registration.
 * - `GetPanelRoster` and durable `Open Panel Vote` filter out conflicted committee members, pass
 *   `IdempotencyKey = StageChangeID`, `Threshold`, and `ClosesAt`, and Docket displays status.
 * - `CommitteeWindow.AdvanceDue` holds while `Open`, advances `Passed` + drafted decision at
 *   window close (`Executive Sign-Off` when configured or `ReadyToRecord`), holds and notifies staff
 *   once on `Failed` / `Tied`.
 * - `PanelVotes.RecordResult` is idempotent and ignored once withdrawn/Void.
 * - Crash-retry after `Provider.Open` creates no second election (`IdempotencyKey` reuse).
 * - Withdrawal before open trigger runs, withdrawal during open vote, interleaved withdrawal race
 *   between `Open` and row insert, and rolled-back withdrawal.
 * - Empty conflict-free roster opens no election and notifies staff.
 */
import { randomUUID } from 'node:crypto';
import { ActionEngineServer } from '@memberjunction/actions';
import type { ActionParam, ActionResult } from '@memberjunction/actions-base';
import { CompositeKey, RunView, type BaseEntity, type IMetadataProvider, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AdvanceApplicationOperation,
    CREDENTIALING_AUTOMATION_USER_EMAIL,
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_STAFF_ROLE,
    ClosePanelVoteOperation,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetDecisionModesOperation,
    GetDocketOperation,
    GetDocketSummaryOperation,
    GetPanelRosterOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PanelVoteRules,
    SaveStagePlanOperation,
    WithdrawApplicationOperation,
    type DetailPanelVoteView,
    type PanelVoteThreshold,
} from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    BasePanelVoteProvider,
    CommitteeWindow,
    HookTriggers,
    OperationWrite,
    PanelVotes,
    SystemUser,
    type PanelVoteOpenInput,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingPanelVoteEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { VotingPanelProvider } from '@mj-biz-apps/credentialing-server';
import {
    VotingCastBallotOperation,
    VotingCertifyOperation,
    VotingCloseElectionOperation,
    VotingGetMyBallotOperation,
    VotingTallyOperation,
    type mjBizAppsVotingElectionEntity,
} from '@mj-biz-apps/voting-entities';
import { ExpectSaveRefused, FindRows, LoadEntity, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { EnsureCommitteeMembership } from '../world/review-world.js';
import { AddScratchStaffMembership, RegisterScratchStaffCleanup } from '../world/scratch-staff.js';
import type { CredentialingWorld } from '../world/world.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type PanelVoteEntity = mjBizAppsCredentialingPanelVoteEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const DAY_MS = 86_400_000;

interface CapturedDurableTask {
    ActionName: string;
    Params: Record<string, string>;
}

/** What {@link FixturePanelVoteProvider} was asked to do. */
const FixturePanelStore = {
    Opened: [] as PanelVoteOpenInput[],
    Voided: [] as string[],
    ByKey: new Map<string, string>(),
    Seq: 0,
    Reset(): void {
        FixturePanelStore.Opened = [];
        FixturePanelStore.Voided = [];
        FixturePanelStore.ByKey.clear();
        FixturePanelStore.Seq = 0;
    },
};

/**
 * Integration-only fixture provider, put in place of the registered one by {@link onFixtureProvider}.
 */
export class FixturePanelVoteProvider extends BasePanelVoteProvider {
    public readonly Name = 'Fixture Panel Vote Provider';

    public async Open(
        input: PanelVoteOpenInput,
        _system: UserInfo,
        _provider: IMetadataProvider,
    ): Promise<{ ExternalElectionID: string }> {
        FixturePanelStore.Opened.push(input);
        let electionID = FixturePanelStore.ByKey.get(input.IdempotencyKey);
        if (electionID == null) {
            electionID = `FIXTURE-ELEC-${++FixturePanelStore.Seq}-${randomUUID().slice(0, 6)}`;
            FixturePanelStore.ByKey.set(input.IdempotencyKey, electionID);
        }
        return { ExternalElectionID: electionID };
    }

    public async Void(
        externalElectionID: string,
        _system: UserInfo,
        _provider: IMetadataProvider,
    ): Promise<void> {
        FixturePanelStore.Voided.push(externalElectionID);
    }

    public async Turnout(): Promise<{ Cast: number; Eligible: number }> {
        return { Cast: 0, Eligible: 0 };
    }

    public async CloseAndCertify(): Promise<void> {
        throw new Error('The fixture provider certifies through PanelVotes.RecordResult.');
    }
}

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-panel checks');
}

async function automationUser(ctx: IntegrationCheckContext): Promise<UserInfo> {
    return LoadUserInfo(ctx, CREDENTIALING_AUTOMATION_USER_EMAIL);
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

function expectRefused<T>(res: RemoteOpResult<T>, expectedMessage: string, label: string): void {
    Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, `${label} refused (${res.ResultCode ?? ''}: ${res.ErrorMessage ?? ''})`);
    AssertEqual(res.ErrorMessage, expectedMessage, `${label} refusal sentence`);
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo = sys()): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

async function personIDOfUser(ctx: IntegrationCheckContext, userID: string): Promise<string> {
    const rows = await FindRows<{ ID: string }>(ctx, PEOPLE_ENTITY, `LinkedUserID = '${Quote(userID)}'`, ['ID'], sys());
    Assert(rows.length > 0, `Common Person row exists for user ${userID}`);
    return rows[0].ID;
}

type TaskGraphSubmitReq = Parameters<NonNullable<typeof HookTriggers.Seams.Submit>>[0];

function extractTasks(req: TaskGraphSubmitReq): CapturedDurableTask[] {
    const tasks: CapturedDurableTask[] = [];
    for (const t of req.Spec.tasks) {
        const actionName = t.name;
        const params: Record<string, string> = {};
        for (const [k, v] of Object.entries(t.inputPayload ?? {})) {
            if (v != null) {
                params[k] = String(v);
            }
        }
        tasks.push({ ActionName: actionName, Params: params });
    }
    return tasks;
}

async function runAction(
    ctx: IntegrationCheckContext,
    actionName: string,
    caller: UserInfo,
    input: Record<string, unknown>,
): Promise<ActionResult> {
    await ActionEngineServer.Instance.Config(false, sys(), ctx.Provider);
    const action = ActionEngineServer.Instance.GetActionByName(actionName);
    Assert(action != null, `action '${actionName}' is registered in ActionEngineServer`);
    const params: ActionParam[] = Object.entries(input).map(([Name, Value]) => ({
        Name,
        Type: 'Input' as const,
        Value,
    }));
    return ActionEngineServer.Instance.RunAction({
        Action: action,
        Params: params,
        ContextUser: caller,
        Filters: [],
        Provider: ctx.Provider,
    });
}

async function scratchPanelProgram(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    opts?: {
        Activate?: boolean;
        RequiresExecutiveApproval?: boolean;
        Threshold?: PanelVoteThreshold;
        WindowDays?: number;
    },
): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Panel Vote Program ${h}`,
                ProgramType: 'Certification',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `PV${h.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2027', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Panel standard 1.1 (${h}).`,
                            ResponseType: 'Narrative',
                            Sequence: 1,
                        },
                    ],
                },
            ],
            DocumentRequirements: [],
        },
        ctx.User,
    );

    const ver = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, ctx.User);
    ver.RequiresScreening = false;
    ver.RequiresExecutiveApproval = opts?.RequiresExecutiveApproval ?? false;
    ver.DecisionMode = 'Panel Vote';
    ver.PanelVoteThreshold = opts?.Threshold ?? 'Majority';
    ver.PassiveApprovalWindowDays = opts?.WindowDays ?? 7;
    if (opts?.Activate) {
        ver.Status = 'Active';
    }
    await RequireSave(ver, 'configuring scratch Panel Vote version');
    tree.Version = ver;
    return tree;
}

async function scratchCommitteeMember(
    ctx: IntegrationCheckContext,
    committee: { ID: string; Name: string },
    tag: string,
): Promise<{ User: UserInfo; PersonID: string }> {
    const h = hex();
    const user = await EnsureUser(ctx, `panel.cm.${tag}.${h}@example.test`, `Panel${h}`, [CREDENTIALING_COMMITTEE_ROLE], `Voter${tag}`);
    await EnsureCommitteeMembership(ctx, user, committee);
    const loaded = await LoadUserInfo(ctx, user.Email);
    const personID = await personIDOfUser(ctx, loaded.ID);
    return { User: loaded, PersonID: personID };
}

async function ensureActiveSignatory(ctx: IntegrationCheckContext, orgID: string): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `panel.sig.${h}@example.test`, `Signer${h}`, [CREDENTIALING_COMMITTEE_ROLE], 'Signatory');
    const system = sys();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const sig = await newRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(
            ctx,
            CredentialingEntity.OrganizationSignatory,
            system,
        );
        sig.AccreditingOrganizationID = orgID;
        sig.UserID = user.ID;
        sig.Title = 'Executive Director';
        sig.IsActive = true;
        await scope.Save(sig);
    });
    return LoadUserInfo(ctx, user.Email);
}

async function scratchApplication(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tree: ProgramTree,
    status: ApplicationEntity['Status'],
    opts?: { ExtraContacts?: readonly UserInfo[]; ClosesAt?: Date | null },
): Promise<{ SubjectID: string; ApplicationID: string; Applicant: UserInfo }> {
    const h = hex();
    const applicant = await EnsureUser(ctx, `panel.app.${h}@example.test`, `App${h}`, [APPLICANT_ROLE], 'PanelApp');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = 'Panel';
    person.LastName = `Org${h}`;
    person.Email = `panel.org.${h}@example.test`;
    await RequireSave(person, 'panel scratch person');
    const system = sys();

    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Panel Subject ${h}`;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const primary = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(
            ctx,
            CredentialingEntity.SubjectContact,
            system,
        );
        primary.SubjectID = subject.ID;
        primary.UserID = applicant.ID;
        primary.ContactRole = 'Primary';
        primary.InvitedByUserID = system.ID;
        primary.LastInvitedAt = new Date();
        await scope.Save(primary);

        for (const extra of opts?.ExtraContacts ?? []) {
            const c = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(
                ctx,
                CredentialingEntity.SubjectContact,
                system,
            );
            c.SubjectID = subject.ID;
            c.UserID = extra.ID;
            c.ContactRole = 'Staff';
            c.InvitedByUserID = system.ID;
            c.LastInvitedAt = new Date();
            await scope.Save(c);
        }

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = status;
        app.Kind = 'Initial';
        app.IsHistorical = false;
        app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
        app.SubmittedByUserID = applicant.ID;
        app.StageEnteredAt = new Date(Date.now() - 2 * DAY_MS);
        app.CommitteeWindowClosesAt = opts?.ClosesAt ?? null;
        await scope.Save(app);

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(
                ctx,
                CredentialingEntity.StandardResponse,
                system,
            );
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.ResponseText = `Confirmed answer for ${std.Code}.`;
            resp.SelfAssessment = 'Met';
            resp.Status = 'Confirmed';
            resp.AuthorType = 'Human';
            resp.LastEditedByUserID = applicant.ID;
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);
        }

        return { SubjectID: subject.ID, ApplicationID: app.ID };
    });

    return {
        SubjectID: created.SubjectID,
        ApplicationID: created.ApplicationID,
        Applicant: await LoadUserInfo(ctx, applicant.Email),
    };
}

async function writeDecision(
    ctx: IntegrationCheckContext,
    applicationID: string,
    subjectID: string,
    status: DecisionEntity['Status'] = 'Draft',
): Promise<string> {
    const system = sys();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        await AuthoringLock.ForSubject(subjectID, ctx.Provider, system);
        await AuthoringLock.ForApplication(applicationID, ctx.Provider, system);
        const decision = await newRecord<DecisionEntity>(ctx, CredentialingEntity.Decision, system);
        decision.ApplicationID = applicationID;
        decision.SubjectID = subjectID;
        decision.Outcome = 'Approved';
        decision.LetterText = 'Panel approval decision letter.';
        decision.EffectiveDate = new Date();
        decision.Status = status;
        await scope.Save(decision);
        return decision.ID;
    });
}

async function loadVotesForApp(ctx: IntegrationCheckContext, applicationID: string): Promise<PanelVoteEntity[]> {
    const res = await RunView.FromMetadataProvider(ctx.Provider).RunView<PanelVoteEntity>(
        {
            EntityName: CredentialingEntity.PanelVote,
            ExtraFilter: `ApplicationID = '${Quote(applicationID)}'`,
            OrderBy: 'OpenedAt DESC, __mj_CreatedAt DESC',
            ResultType: 'entity_object',
        },
        sys(),
    );
    Assert(res.Success, `loadVotesForApp failed: ${res.ErrorMessage ?? ''}`);
    return res.Results ?? [];
}

type ElectionRow = Pick<mjBizAppsVotingElectionEntity, 'ID' | 'Name' | 'Status' | 'SecrecyMode' | 'ElectionType' | 'Configuration'>;

const VOTING_ADMINISTRATOR_ROLE = 'Voting Administrator';

/** `check` run with {@link FixturePanelVoteProvider} in place of the registered provider. */
function onFixtureProvider(check: NamedCheck): NamedCheck {
    return {
        ...check,
        Fn: async (ctx: IntegrationCheckContext) => {
            PanelVotes.Seams.OverrideProvider = new FixturePanelVoteProvider();
            try {
                await check.Fn(ctx);
            } finally {
                PanelVotes.Seams.OverrideProvider = undefined;
            }
        },
    };
}

/** A Voting operation's own outcome (`Output.Success`), which the transport result does not carry. */
function expectVotingOk<T extends { Success: boolean; Message?: string }>(res: RemoteOpResult<T>, label: string): T {
    const output = expectOk(res, label);
    Assert(output.Success, `${label} refused: ${output.Message ?? 'no message'}`);
    return output;
}

/** Runs `move` and returns the durable tasks its hook triggers submitted. */
async function capturingTasks(move: () => Promise<void>): Promise<CapturedDurableTask[]> {
    const captured: CapturedDurableTask[] = [];
    HookTriggers.Seams.Submit = async (req) => {
        captured.push(...extractTasks(req));
        return { Success: true, ParentTaskID: randomUUID() };
    };
    try {
        await move();
    } finally {
        HookTriggers.Seams.Submit = undefined;
    }
    return captured;
}

/** One application entered into Committee, with the panel vote the durable action opened on BizApps Voting. */
interface VotingPanelCase {
    ApplicationID: string;
    SubjectID: string;
    StageChangeID: string;
    ElectionID: string;
    Voters: ReadonlyArray<{ User: UserInfo; PersonID: string }>;
}

async function openOnVoting(ctx: IntegrationCheckContext, world: CredentialingWorld, tag: string): Promise<VotingPanelCase> {
    const voters = [await scratchCommitteeMember(ctx, world.CommitteeA, `${tag}A`), await scratchCommitteeMember(ctx, world.CommitteeA, `${tag}B`)];
    const tree = await scratchPanelProgram(ctx, world, { Activate: true, RequiresExecutiveApproval: true });
    const app = await scratchApplication(ctx, world, tree, 'In Review');
    const tasks = await capturingTasks(async () => {
        expectOk(
            await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            ),
            'advance In Review -> Committee',
        );
    });
    const stageChangeID = tasks.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
    Assert(stageChangeID != null, 'the Open Panel Vote task carries a StageChangeID');
    await openByAction(ctx, stageChangeID);
    const votes = await loadVotesForApp(ctx, app.ApplicationID);
    AssertEqual(votes.length, 1, 'one PanelVote row');
    AssertEqual(votes[0].Status, 'Open', 'PanelVote is Open');
    AssertEqual(votes[0].ProviderName, 'BizApps Voting', 'PanelVote names BizApps Voting');
    return { ApplicationID: app.ApplicationID, SubjectID: app.SubjectID, StageChangeID: stageChangeID, ElectionID: votes[0].ExternalElectionID, Voters: voters };
}

async function openByAction(ctx: IntegrationCheckContext, stageChangeID: string): Promise<void> {
    const res = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: stageChangeID });
    Assert(res.Success && res.Result?.ResultCode === 'SUCCESS', `Open Panel Vote succeeded: ${res.Message ?? ''}`);
}

async function loadElection(ctx: IntegrationCheckContext, electionID: string): Promise<ElectionRow> {
    const rows = await FindRows<ElectionRow>(
        ctx,
        'MJ_BizApps_Voting: Elections',
        `ID = '${Quote(electionID)}'`,
        ['ID', 'Name', 'Status', 'SecrecyMode', 'ElectionType', 'Configuration'],
        sys(),
    );
    AssertEqual(rows.length, 1, `election ${electionID} exists`);
    return rows[0];
}

/** Casts a Yes ballot as `voter` through Voting's own operations. */
async function castYes(ctx: IntegrationCheckContext, electionID: string, voter: UserInfo): Promise<void> {
    const as = { provider: ctx.Provider, user: voter };
    const ballot = expectVotingOk(await new VotingGetMyBallotOperation().Execute({ ElectionID: electionID }, as), `GetMyBallot as ${voter.Email}`);
    Assert(ballot.Style != null && ballot.HasVoted !== true, `${voter.Email} has a ballot and has not voted`);
    AssertEqual(ballot.Style.Contests.length, 1, 'the ballot has one contest');
    const contest = ballot.Style.Contests[0];
    const yes = contest.Options.find((o) => o.Label === 'Yes');
    Assert(yes != null, 'the motion offers Yes');
    const cast = expectVotingOk(
        await new VotingCastBallotOperation().Execute(
            {
                ElectionID: electionID,
                BallotStyleHash: ballot.Style.Hash,
                Submission: { Contests: [{ ContestID: contest.ContestID, Selections: [{ OptionID: yes.OptionID }] }] },
            },
            as,
        ),
        `CastBallot as ${voter.Email}`,
    );
    Assert(cast.ReceiptCode != null && cast.ReceiptCode.length > 0, `${voter.Email} got a receipt`);
}

/** Staff of `orgID` with `roles` besides Credentialing Staff, and a linked Person. */
async function scratchPanelStaff(ctx: IntegrationCheckContext, orgID: string, tag: string, roles: readonly string[] = []): Promise<UserInfo> {
    const user = await EnsureUser(ctx, `panel.staff.${tag}.${hex()}@example.test`, 'Panel', [CREDENTIALING_STAFF_ROLE, ...roles], `Staff${tag}`);
    await AddScratchStaffMembership(ctx, orgID, user, `panel staff ${tag}`);
    return ensurePerson(ctx, user, `Staff${tag}`);
}

/** The user who closes, tallies and certifies in Voting itself: Voting asks its administrators for a linked Person. */
async function votingAdministrator(ctx: IntegrationCheckContext): Promise<UserInfo> {
    const user = await EnsureUser(ctx, 'panel.voting.admin@example.test', 'Panel', [VOTING_ADMINISTRATOR_ROLE], 'VotingAdmin');
    return ensurePerson(ctx, user, 'VotingAdmin');
}

async function ensurePerson(ctx: IntegrationCheckContext, user: UserInfo, lastName: string): Promise<UserInfo> {
    const people = await FindRows<{ ID: string }>(ctx, PEOPLE_ENTITY, `LinkedUserID = '${Quote(user.ID)}'`, ['ID'], sys());
    if (people.length === 0) {
        const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
        person.FirstName = 'Panel';
        person.LastName = lastName;
        person.Email = user.Email;
        person.LinkedUserID = user.ID;
        await RequireSave(person, `the person of ${user.Email}`);
    }
    return LoadUserInfo(ctx, user.Email);
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-panel.1',
        Name: 'activation of a Panel Vote version is refused without a registered provider and allowed with one; GetDecisionModes reflects registration',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchPanelProgram(ctx, world, { Activate: false });

            // Simulate a server with no provider registered
            PanelVotes.Seams.OverrideProvider = null;
            try {
                const disabledModes = expectOk(
                    await new GetDecisionModesOperation().Execute({}, { provider: ctx.Provider, user: world.StaffA }),
                    'GetDecisionModes without provider',
                );
                const panelOpt = disabledModes.Modes.find((m) => m.Mode === 'Panel Vote');
                AssertEqual(panelOpt?.Enabled, false, 'Panel Vote option disabled when no provider registered');
                Assert(panelOpt?.DisabledReason != null && panelOpt.DisabledReason.length > 0, 'DisabledReason provided');

                const draft = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, ctx.User);
                draft.Status = 'Active';
                await ExpectSaveRefused(draft, PanelVoteRules.NoProviderActivationReason);

                const [stillDraft] = await FindRows<{ Status: string }>(
                    ctx,
                    CredentialingEntity.ProgramVersion,
                    `ID = '${Quote(tree.Version.ID)}'`,
                    ['Status'],
                    sys(),
                );
                AssertEqual(stillDraft?.Status, 'Draft', 'version stayed Draft when provider missing');
            } finally {
                PanelVotes.Seams.OverrideProvider = undefined;
            }

            // The provider this package registers
            Assert(PanelVotes.GetProvider() instanceof VotingPanelProvider, 'the registered provider is BizApps Voting');
            const enabledModes = expectOk(
                await new GetDecisionModesOperation().Execute({}, { provider: ctx.Provider, user: world.StaffA }),
                'GetDecisionModes with provider',
            );
            const panelEnabledOpt = enabledModes.Modes.find((m) => m.Mode === 'Panel Vote');
            AssertEqual(panelEnabledOpt?.Enabled, true, 'Panel Vote option enabled when provider registered');

            const stageSaved = expectOk(
                await new SaveStagePlanOperation().Execute(
                    {
                        ProgramVersionID: tree.Version.ID,
                        Stages: [],
                        DecisionMode: 'Panel Vote',
                        AIPreReviewOnSubmit: false,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveStagePlan in Panel Vote mode',
            );
            AssertEqual(stageSaved.Plan.DecisionMode, 'Panel Vote', 'SaveStagePlan saved Panel Vote mode');

            const draftReady = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, ctx.User);
            draftReady.Status = 'Active';
            await RequireSave(draftReady, 'activating Panel Vote version once provider is registered');
            AssertEqual(draftReady.Status, 'Active', 'version activated');
        },
    },
    {
        Id: 'cred-panel.2',
        Name: 'entering Committee opens one vote with the conflict-free roster and Docket shows Panel vote open',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchPanelProgram(ctx, world, {
                Activate: true,
                Threshold: 'Two Thirds',
                WindowDays: 5,
            });
            const cleanMember = await scratchCommitteeMember(ctx, world.CommitteeA, 'Clean2');
            const conflictedMember = await scratchCommitteeMember(ctx, world.CommitteeA, 'Conflicted2');
            const app = await scratchApplication(ctx, world, tree, 'In Review', {
                ExtraContacts: [conflictedMember.User],
            });

            // GetPanelRoster enforces conflict exclusion & cross-org isolation
            const rosterRes = expectOk(
                await new GetPanelRosterOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetPanelRoster as StaffA',
            );
            Assert(
                rosterRes.PersonIDs.some((id) => UUIDsEqual(id, cleanMember.PersonID)),
                'GetPanelRoster includes unconflicted active committee member',
            );
            Assert(
                !rosterRes.PersonIDs.some((id) => UUIDsEqual(id, conflictedMember.PersonID)),
                'GetPanelRoster excludes conflicted committee member',
            );
            const crossOrg = await new GetPanelRosterOperation().Execute(
                { ApplicationID: app.ApplicationID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            expectRefused(crossOrg, NOT_FOUND_REASON, 'GetPanelRoster cross-org refused');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                const adv = expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'advance In Review -> Committee',
                );
                AssertEqual(adv.Status, 'Committee', 'application entered Committee');
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }

            const openTasks = captured.filter((t) => t.ActionName === 'Credentialing: Open Panel Vote');
            AssertEqual(openTasks.length, 1, 'one Open Panel Vote task enqueued');
            const stageChangeID = openTasks[0].Params.StageChangeID;
            Assert(stageChangeID != null && stageChangeID.length > 0, 'StageChangeID param captured');

            const actionRes = await runAction(
                ctx,
                'Credentialing: Open Panel Vote',
                await automationUser(ctx),
                { StageChangeID: stageChangeID },
            );
            Assert(actionRes.Success && actionRes.Result?.ResultCode === 'SUCCESS', `OpenPanelVote action succeeded: ${actionRes.Message ?? ''}`);

            AssertEqual(FixturePanelStore.Opened.length, 1, 'provider.Open called once');
            const openInput = FixturePanelStore.Opened[0];
            AssertEqual(openInput.IdempotencyKey.toLowerCase(), stageChangeID.toLowerCase(), 'IdempotencyKey equals stage change ID');
            AssertEqual(openInput.Threshold, 'Two Thirds', 'Threshold forwarded from ProgramVersion');
            Assert(
                openInput.VoterPersonIDs.some((id) => UUIDsEqual(id, cleanMember.PersonID)) &&
                    !openInput.VoterPersonIDs.some((id) => UUIDsEqual(id, conflictedMember.PersonID)),
                'provider.Open received conflict-free voter roster',
            );

            const votes = await loadVotesForApp(ctx, app.ApplicationID);
            AssertEqual(votes.length, 1, 'one PanelVote row written');
            AssertEqual(votes[0].Status, 'Open', 'PanelVote status Open');
            AssertEqual(votes[0].ProviderName, 'Fixture Panel Vote Provider', 'ProviderName stamped');
            const expectedElectionID = FixturePanelStore.ByKey.get(openInput.IdempotencyKey) ?? '';
            Assert(expectedElectionID.length > 0, 'ExternalElectionID minted by provider');
            AssertEqual(votes[0].ExternalElectionID, expectedElectionID, 'ExternalElectionID stored');

            const docket = expectOk(
                await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: cleanMember.User }),
                'docket for Committee panel vote',
            );
            const row = docket.Applications.find((r) => UUIDsEqual(r.ApplicationID, app.ApplicationID));
            Assert(row != null, 'application appears on committee docket');
            AssertEqual(row?.DecisionMode, 'Panel Vote', 'docket DecisionMode');
            AssertEqual(row?.PanelVoteStatus, 'Open', 'docket PanelVoteStatus');
            AssertEqual(row?.WindowSentence, 'Panel vote open.', 'docket WindowSentence');
        },
    },
    {
        Id: 'cred-panel.3',
        Name: 'Passed + drafted decision holds until window close and advances at window close (Executive Sign-Off and ReadyToRecord)',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            const member = await scratchCommitteeMember(ctx, world.CommitteeA, 'Advance3');
            await ensureActiveSignatory(ctx, world.OrgA.ID);

            const closesAt = new Date('2026-12-08T12:00:00Z');
            const pastClose = new Date('2026-12-08T12:05:00Z');

            // Case A: RequiresExecutiveApproval = true -> advances to Executive Sign-Off
            const execTree = await scratchPanelProgram(ctx, world, { Activate: true, RequiresExecutiveApproval: true });
            const appExec = await scratchApplication(ctx, world, execTree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: appExec.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'advance exec app to Committee',
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }
            const scExec = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
            Assert(scExec != null, 'exec StageChangeID captured');
            await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scExec });

            // Stamp ClosesAt to known date and draft decision
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const entity = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, sys());
                Assert(await entity.InnerLoad(CompositeKey.FromID(appExec.ApplicationID)), 'load exec app');
                entity.CommitteeWindowClosesAt = closesAt;
                await scope.Save(entity);
            });
            const decID = await writeDecision(ctx, appExec.ApplicationID, appExec.SubjectID, 'Draft');
            const [voteExec] = await loadVotesForApp(ctx, appExec.ApplicationID);
            Assert(voteExec != null, 'vote row exists');

            CommitteeWindow.Seams.OnlyApplicationIDs = [appExec.ApplicationID];
            try {
                // Past close while still Open -> holds as Waiting
                const stillOpenCounts = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(stillOpenCounts.Waiting, 1, 'Open vote at window close waits');
                AssertEqual(stillOpenCounts.SentToExecutive, 0, 'Open vote does not send to executive');

                // Non-system caller refused from RecordResult
                let nonSystemRefused = false;
                try {
                    await PanelVotes.RecordResult(
                        { ApplicationID: appExec.ApplicationID, ExternalElectionID: voteExec.ExternalElectionID, Result: 'Passed' },
                        world.StaffA,
                        ctx.Provider,
                    );
                } catch {
                    nonSystemRefused = true;
                }
                Assert(nonSystemRefused, 'RecordResult refuses non-system callers');

                // Certify Passed
                await PanelVotes.RecordResult(
                    { ApplicationID: appExec.ApplicationID, ExternalElectionID: voteExec.ExternalElectionID, Result: 'Passed' },
                    sys(),
                    ctx.Provider,
                );

                CommitteeWindow.Seams.Now = () => pastClose;
                const docketPassed = expectOk(
                    await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: member.User }),
                    'docket after Passed certification',
                );
                const passedRow = docketPassed.Applications.find((r) => UUIDsEqual(r.ApplicationID, appExec.ApplicationID));
                AssertEqual(passedRow?.PanelVoteStatus, 'Passed', 'docket PanelVoteStatus Passed');
                AssertEqual(passedRow?.WindowSentence, 'Panel vote passed. Advancing to executive sign-off.', 'docket Passed window sentence');

                // CommitteeWindow advances to Executive Sign-Off (with registered move handler like Server boot)
                const advanceCounts = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(advanceCounts.SentToExecutive, 1, 'Passed + drafted decision sent to executive');

                const [movedApp] = await FindRows<{ Status: string }>(
                    ctx,
                    CredentialingEntity.Application,
                    `ID = '${Quote(appExec.ApplicationID)}'`,
                    ['Status'],
                    sys(),
                );
                const [movedDec] = await FindRows<{ Status: string }>(
                    ctx,
                    CredentialingEntity.Decision,
                    `ID = '${Quote(decID)}'`,
                    ['Status'],
                    sys(),
                );
                AssertEqual(movedApp?.Status, 'Executive Sign-Off', 'application moved to Executive Sign-Off');
                AssertEqual(movedDec?.Status, 'With Executive', 'decision moved to With Executive');

                // Case B: RequiresExecutiveApproval = false -> ReadyToRecord
                const directTree = await scratchPanelProgram(ctx, world, { Activate: true, RequiresExecutiveApproval: false });
                const appDirect = await scratchApplication(ctx, world, directTree, 'In Review');
                captured.length = 0;
                HookTriggers.Seams.Submit = async (req) => {
                    captured.push(...extractTasks(req));
                    return { Success: true, ParentTaskID: randomUUID() };
                };
                try {
                    expectOk(
                        await new AdvanceApplicationOperation().Execute(
                            { ApplicationID: appDirect.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'advance direct app to Committee',
                    );
                } finally {
                    HookTriggers.Seams.Submit = undefined;
                }
                const scDirect = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
                Assert(scDirect != null, 'direct StageChangeID captured');
                await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scDirect });
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const entity = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, sys());
                    Assert(await entity.InnerLoad(CompositeKey.FromID(appDirect.ApplicationID)), 'load direct app');
                    entity.CommitteeWindowClosesAt = closesAt;
                    await scope.Save(entity);
                });
                await writeDecision(ctx, appDirect.ApplicationID, appDirect.SubjectID, 'Draft');
                const [voteDirect] = await loadVotesForApp(ctx, appDirect.ApplicationID);
                await PanelVotes.RecordResult(
                    { ApplicationID: appDirect.ApplicationID, ExternalElectionID: voteDirect.ExternalElectionID, Result: 'Passed' },
                    sys(),
                    ctx.Provider,
                );

                CommitteeWindow.Seams.OnlyApplicationIDs = [appDirect.ApplicationID];
                const directCounts = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(directCounts.ReadyToRecord, 1, 'no-exec Passed + drafted decision reaches ReadyToRecord');
            } finally {
                CommitteeWindow.Seams.Now = undefined;
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-panel.4',
        Name: 'Failed and Tied votes hold at window close, display the result on the docket, and notify staff',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            const member = await scratchCommitteeMember(ctx, world.CommitteeA, 'FailTied4');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true, RequiresExecutiveApproval: true });
            const pastClose = new Date('2026-12-08T12:05:00Z');

            for (const outcome of ['Failed', 'Tied'] as const) {
                const app = await scratchApplication(ctx, world, tree, 'In Review');
                const captured: CapturedDurableTask[] = [];
                HookTriggers.Seams.Submit = async (req) => {
                    captured.push(...extractTasks(req));
                    return { Success: true, ParentTaskID: randomUUID() };
                };
                try {
                    expectOk(
                        await new AdvanceApplicationOperation().Execute(
                            { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        `advance ${outcome} app`,
                    );
                } finally {
                    HookTriggers.Seams.Submit = undefined;
                }
                const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
                Assert(scID != null, `${outcome} StageChangeID`);
                await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const entity = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, sys());
                    Assert(await entity.InnerLoad(CompositeKey.FromID(app.ApplicationID)), 'load fail/tied app');
                    entity.CommitteeWindowClosesAt = new Date('2026-12-08T12:00:00Z');
                    await scope.Save(entity);
                });
                await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');

                const [vote] = await loadVotesForApp(ctx, app.ApplicationID);
                await PanelVotes.RecordResult(
                    { ApplicationID: app.ApplicationID, ExternalElectionID: vote.ExternalElectionID, Result: outcome },
                    sys(),
                    ctx.Provider,
                );

                CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];
                CommitteeWindow.Seams.Now = () => pastClose;
                try {
                    const counts = await CommitteeWindow.AdvanceDue(pastClose);
                    AssertEqual(counts.SentToExecutive, 0, `${outcome} holds (does not advance to executive)`);
                    AssertEqual(counts.Waiting, 1, `${outcome} counted as waiting`);

                    const docket = expectOk(
                        await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: member.User }),
                        `docket for ${outcome}`,
                    );
                    const row = docket.Applications.find((r) => UUIDsEqual(r.ApplicationID, app.ApplicationID));
                    AssertEqual(row?.PanelVoteStatus, outcome, `docket shows ${outcome}`);
                    AssertEqual(row?.WindowSentence, PanelVoteRules.DidNotPassReason, `${outcome} WindowSentence`);
                } finally {
                    CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
                    CommitteeWindow.Seams.Now = undefined;
                }

                const [storedApp] = await FindRows<{ Status: string }>(
                    ctx,
                    CredentialingEntity.Application,
                    `ID = '${Quote(app.ApplicationID)}'`,
                    ['Status'],
                    sys(),
                );
                AssertEqual(storedApp?.Status, 'Committee', `${outcome} application stays in Committee`);

                const notifRows = await FindRows<{ EventKey: string; UserID: string; TypeName: string; Body: string }>(
                    ctx,
                    CredentialingEntity.NotificationLog,
                    `EventKey LIKE 'panel-vote-did-not-pass:${Quote(vote.ID.toLowerCase())}:%'`,
                    ['EventKey', 'UserID', 'TypeName', 'Body'],
                    sys(),
                );
                Assert(notifRows.some((n) => UUIDsEqual(n.UserID, world.StaffA.ID)), `StaffA notified on ${outcome}`);
                Assert(
                    notifRows.every((n) => n.Body.includes('The panel did not pass this application') && n.Body.includes('Record the decision by hand.')),
                    `Staff notification body matches specification for ${outcome}`,
                );
            }
        },
    },
    {
        Id: 'cred-panel.5',
        Name: 'a second RecordResult call is an idempotent no-op',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            await scratchCommitteeMember(ctx, world.CommitteeA, 'Idem5');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, tree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'advance app for idempotent RecordResult',
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }
            const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
            Assert(scID != null, 'StageChangeID captured');
            await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });

            const [initialVote] = await loadVotesForApp(ctx, app.ApplicationID);
            await PanelVotes.RecordResult(
                { ApplicationID: app.ApplicationID, ExternalElectionID: initialVote.ExternalElectionID, Result: 'Failed' },
                sys(),
                ctx.Provider,
            );
            const [afterFirst] = await loadVotesForApp(ctx, app.ApplicationID);
            const firstRecordedAt = afterFirst.RecordedAt?.toISOString() ?? '';
            AssertEqual(afterFirst.Status, 'Failed', 'first RecordResult sets Failed');

            const notifsBefore = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'panel-vote-did-not-pass:${Quote(initialVote.ID.toLowerCase())}:%'`,
                ['ID'],
                sys(),
            );

            // Second call (even with a different result) must be a no-op
            await PanelVotes.RecordResult(
                { ApplicationID: app.ApplicationID, ExternalElectionID: initialVote.ExternalElectionID, Result: 'Passed' },
                sys(),
                ctx.Provider,
            );
            const [afterSecond] = await loadVotesForApp(ctx, app.ApplicationID);
            AssertEqual(afterSecond.Status, 'Failed', 'second RecordResult does not overwrite Status');
            AssertEqual(afterSecond.RecordedAt?.toISOString() ?? '', firstRecordedAt, 'RecordedAt unchanged');

            const notifsAfter = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'panel-vote-did-not-pass:${Quote(initialVote.ID.toLowerCase())}:%'`,
                ['ID'],
                sys(),
            );
            AssertEqual(notifsAfter.length, notifsBefore.length, 'no duplicate notifications queued');
        },
    },
    {
        Id: 'cred-panel.6',
        Name: 'retrying Open Panel Vote after a crash creates no second election',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            await scratchCommitteeMember(ctx, world.CommitteeA, 'CrashRetry6');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, tree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'advance app for crash retry test',
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }
            const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
            Assert(scID != null, 'StageChangeID captured');

            PanelVotes.Seams.AfterOpenFail = () => {
                PanelVotes.Seams.AfterOpenFail = undefined;
                throw new Error('simulated worker crash after Open returned');
            };
            try {
                const attempt1 = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
                Assert(!attempt1.Success, 'first attempt failed as simulated');
                AssertEqual((await loadVotesForApp(ctx, app.ApplicationID)).length, 0, 'no PanelVote row persisted before crash');

                // Retry reuses the same stageChangeID -> provider returns same ExternalElectionID
                const attempt2 = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
                Assert(attempt2.Success && attempt2.Result?.ResultCode === 'SUCCESS', 'retry succeeded');

                const distinctElections = new Set(FixturePanelStore.ByKey.values());
                AssertEqual(distinctElections.size, 1, 'provider created only one distinct election across retry');
                AssertEqual(FixturePanelStore.Opened.length, 2, 'provider.Open was invoked twice with identical IdempotencyKey');
                AssertEqual(
                    FixturePanelStore.Opened[0].IdempotencyKey.toLowerCase(),
                    FixturePanelStore.Opened[1].IdempotencyKey.toLowerCase(),
                    'IdempotencyKey matches across attempts',
                );

                const votes = await loadVotesForApp(ctx, app.ApplicationID);
                AssertEqual(votes.length, 1, 'exactly one PanelVote row written');
                AssertEqual(votes[0].Status, 'Open', 'PanelVote row is Open');
            } finally {
                PanelVotes.Seams.AfterOpenFail = undefined;
            }
        },
    },
    {
        Id: 'cred-panel.7',
        Name: 'a withdrawal before the open trigger runs opens no ballot',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            await scratchCommitteeMember(ctx, world.CommitteeA, 'WithdrawBefore7');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, tree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'enter Committee',
                );
                // Withdraw BEFORE running the captured Open Panel Vote durable task
                expectOk(
                    await new WithdrawApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, Reason: 'Withdrawn before panel ballot opened.' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'withdraw before Open runs',
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }

            const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
            Assert(scID != null, 'Open Panel Vote StageChangeID captured');
            const actionRes = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
            Assert(
                actionRes.Success && (actionRes.Message ?? '').includes('Skipped'),
                `Open Panel Vote skips withdrawn application (${actionRes.Message ?? ''})`,
            );
            AssertEqual(FixturePanelStore.Opened.length, 0, 'provider.Open was never called');
            AssertEqual((await loadVotesForApp(ctx, app.ApplicationID)).length, 0, 'zero PanelVote rows written');
        },
    },
    {
        Id: 'cred-panel.8',
        Name: 'withdrawing during an open vote voids it and a later certification changes nothing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            await scratchCommitteeMember(ctx, world.CommitteeA, 'WithdrawDuring8');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, tree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'enter Committee',
                );
                const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
                Assert(scID != null, 'Open Panel Vote StageChangeID captured');
                const openRes = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
                Assert(openRes.Success && openRes.Result?.ResultCode === 'SUCCESS', 'panel vote opened');

                const [openVote] = await loadVotesForApp(ctx, app.ApplicationID);
                AssertEqual(openVote?.Status, 'Open', 'vote initially Open');

                captured.length = 0;
                expectOk(
                    await new WithdrawApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, Reason: 'Staff withdrew application during open vote.' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'withdraw during open vote',
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }

            const cleanupTask = captured.find((t) => t.ActionName === 'Credentialing: Clean Up After Withdrawal');
            Assert(cleanupTask != null, 'Clean Up After Withdrawal enqueued on withdrawal');
            const cleanupRes = await runAction(
                ctx,
                'Credentialing: Clean Up After Withdrawal',
                sys(),
                { ApplicationID: app.ApplicationID },
            );
            Assert(cleanupRes.Success, `cleanup action succeeded: ${cleanupRes.Message ?? ''}`);

            const [voidVote] = await loadVotesForApp(ctx, app.ApplicationID);
            AssertEqual(voidVote?.Status, 'Void', 'PanelVote marked Void');
            Assert(voidVote?.RecordedAt != null, 'RecordedAt stamped on Void');
            Assert(
                FixturePanelStore.Voided.includes(voidVote.ExternalElectionID),
                'provider.Void called with ExternalElectionID',
            );

            // Later certification changes nothing
            await PanelVotes.RecordResult(
                { ApplicationID: app.ApplicationID, ExternalElectionID: voidVote.ExternalElectionID, Result: 'Passed' },
                sys(),
                ctx.Provider,
            );
            const [afterCert] = await loadVotesForApp(ctx, app.ApplicationID);
            AssertEqual(afterCert?.Status, 'Void', 'later certification leaves PanelVote Void');
        },
    },
    {
        Id: 'cred-panel.9',
        Name: 'a withdrawal interleaved between Open and the row insert leaves no open election',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            await scratchCommitteeMember(ctx, world.CommitteeA, 'Race9');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, tree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            PanelVotes.Seams.AfterOpenBeforeInsert = async () => {
                // Simulate concurrent withdrawal committing right before Check 2 takes the application lock
                PanelVotes.Seams.AfterOpenBeforeInsert = undefined;
                expectOk(
                    await new WithdrawApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, Reason: 'Interleaved withdrawal.' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'interleaved withdrawal commits',
                );
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'enter Committee',
                );
                const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
                Assert(scID != null, 'StageChangeID captured');

                const openRes = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
                Assert(
                    openRes.Success && (openRes.Message ?? '').includes('VoidedAfterRace'),
                    `OpenPanelVote detected withdrawal race and voided (${openRes.Message ?? ''})`,
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
                PanelVotes.Seams.AfterOpenBeforeInsert = undefined;
            }

            AssertEqual(FixturePanelStore.Opened.length, 1, 'Open had run once');
            const openedID = Array.from(FixturePanelStore.ByKey.values())[0];
            Assert(openedID != null && FixturePanelStore.Voided.includes(openedID), 'just-opened election was Voided immediately');
            AssertEqual((await loadVotesForApp(ctx, app.ApplicationID)).length, 0, 'no Open PanelVote row left in database');
        },
    },
    {
        Id: 'cred-panel.10',
        Name: 'a withdrawal that rolls back voids nothing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            await scratchCommitteeMember(ctx, world.CommitteeA, 'Rollback10');
            const tree = await scratchPanelProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, tree, 'In Review');

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'enter Committee',
                );
                const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
                Assert(scID != null, 'StageChangeID captured');
                const openRes = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
                Assert(openRes.Success && openRes.Result?.ResultCode === 'SUCCESS', 'panel vote opened');
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }

            // Force DurableSteps.Submit to fail during WithdrawApplication's transaction so the withdrawal rolls back
            HookTriggers.Seams.Submit = async () => {
                throw new Error('simulated enqueue failure rolling back withdrawal');
            };
            let threw = false;
            try {
                const withdrawRes = await new WithdrawApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, Reason: 'Rolled-back withdrawal.' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                threw = !withdrawRes.Success;
            } catch {
                threw = true;
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }
            Assert(threw, 'WithdrawApplication failed and rolled back');

            // Even if cleanup were invoked against the still-Committee application, nothing is voided
            await PanelVotes.VoidOpenForApplication(app.ApplicationID, ctx.Provider, sys());

            const [storedApp] = await FindRows<{ Status: string }>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(app.ApplicationID)}'`,
                ['Status'],
                sys(),
            );
            AssertEqual(storedApp?.Status, 'Committee', 'application rolled back to Committee');
            const [vote] = await loadVotesForApp(ctx, app.ApplicationID);
            AssertEqual(vote?.Status, 'Open', 'PanelVote stays Open');
            AssertEqual(FixturePanelStore.Voided.length, 0, 'provider.Void was never called');
        },
    },
    {
        Id: 'cred-panel.11',
        Name: 'an empty conflict-free roster opens no election and notifies staff',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            FixturePanelStore.Reset();
            const world = await GetOrLoadWorld(ctx);
            // Isolate with a dedicated committee holding only one conflicted member so other tests' members are not on it
            const h = hex();
            const committeeEntity = await ctx.Provider.GetEntityObject<BaseEntity & { ID: string; Name: string; OrganizationID: string; TypeID: string; Status: string; IsPublic: boolean }>(
                'Committees: Committees',
                sys(),
            );
            const types = await FindRows<{ ID: string }>(ctx, 'Committees: Types', '', ['ID'], sys());
            Assert(types.length > 0, 'Committees: Types exists');
            committeeEntity.NewRecord();
            committeeEntity.Name = `Empty Roster Committee ${h}`;
            committeeEntity.OrganizationID = world.OrgA.OrganizationID;
            committeeEntity.TypeID = types[0].ID;
            committeeEntity.Status = 'Active';
            committeeEntity.IsPublic = false;
            await RequireSave(committeeEntity, 'create isolated panel committee');

            const onlyMember = await scratchCommitteeMember(
                ctx,
                { ID: committeeEntity.ID, Name: committeeEntity.Name },
                'ConflictedOnly11',
            );

            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `Empty Roster Panel Program ${h}`,
                        ProgramType: 'Certification',
                        SubjectType: 'Organization',
                        SubjectNoun: 'organization',
                        CredentialPrefix: `ER${h.slice(0, 6).toUpperCase()}`,
                    },
                    Version: { Label: '2027', CommitteeID: committeeEntity.ID },
                    Sections: [
                        {
                            Number: '1',
                            Name: 'Governance',
                            Sequence: 1,
                            Standards: [
                                {
                                    Code: '1.1',
                                    Statement: `Empty roster standard 1.1 (${h}).`,
                                    ResponseType: 'Narrative',
                                    Sequence: 1,
                                },
                            ],
                        },
                    ],
                    DocumentRequirements: [],
                },
                ctx.User,
            );
            const ver = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, ctx.User);
            ver.RequiresScreening = false;
            ver.RequiresExecutiveApproval = false;
            ver.DecisionMode = 'Panel Vote';
            ver.Status = 'Active';
            await RequireSave(ver, 'activate empty-roster Panel Vote version');
            tree.Version = ver;

            // Mark the sole committee member conflicted as a SubjectContact on this application's subject
            const app = await scratchApplication(ctx, world, tree, 'In Review', {
                ExtraContacts: [onlyMember.User],
            });

            const captured: CapturedDurableTask[] = [];
            HookTriggers.Seams.Submit = async (req) => {
                captured.push(...extractTasks(req));
                return { Success: true, ParentTaskID: randomUUID() };
            };
            try {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'enter Committee with conflicted sole member',
                );
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }

            const scID = captured.find((t) => t.ActionName === 'Credentialing: Open Panel Vote')?.Params.StageChangeID;
            Assert(scID != null, 'StageChangeID captured');

            const actionRes = await runAction(ctx, 'Credentialing: Open Panel Vote', await automationUser(ctx), { StageChangeID: scID });
            Assert(
                actionRes.Success && (actionRes.Message ?? '').includes('EmptyRoster'),
                `empty roster skips opening election (${actionRes.Message ?? ''})`,
            );
            AssertEqual(FixturePanelStore.Opened.length, 0, 'provider.Open not called when roster is empty');
            AssertEqual((await loadVotesForApp(ctx, app.ApplicationID)).length, 0, 'zero PanelVote rows created');

            const notifRows = await FindRows<{ EventKey: string; UserID: string; Body: string }>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'panel-vote-empty-roster:${Quote(scID.toLowerCase())}:%'`,
                ['EventKey', 'UserID', 'Body'],
                sys(),
            );
            Assert(notifRows.some((n) => UUIDsEqual(n.UserID, world.StaffA.ID)), 'StaffA notified on empty roster');
            Assert(
                notifRows.every(
                    (n) => n.Body.includes('No committee member can vote on this application') && n.Body.includes('Record the decision by hand.'),
                ),
                'empty roster notification wording matches specification',
            );
        },
    },
    {
        Id: 'cred-panel.12',
        Name: 'on BizApps Voting, entering Committee opens one secret election on the conflict-free roster, and a retried open reuses it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const vote = await openOnVoting(ctx, world, 'Voting12');
            const [subject] = await FindRows<{ DisplayName: string }>(ctx, CredentialingEntity.Subject, `ID = '${Quote(vote.SubjectID)}'`, ['DisplayName'], sys());
            Assert(subject != null, 'the subject is readable');

            const election = await loadElection(ctx, vote.ElectionID);
            AssertEqual(election.Status, 'Open', 'the election is Open');
            AssertEqual(election.SecrecyMode, 'Secret', 'the election is Secret');
            AssertEqual(election.ElectionType, 'Credentialing Panel', 'the election is a Credentialing Panel election');
            Assert(!election.Name.includes(subject.DisplayName), 'the election name, which any signed-in user can read, does not name the subject');

            const anchors = await FindRows<{ ElectionID: string; IsPrimary: boolean }>(
                ctx, 'MJ_BizApps_Voting: Election Anchors', `RecordID = N'${Quote(vote.ApplicationID)}'`, ['ElectionID', 'IsPrimary'], sys());
            Assert(anchors.length === 1 && UUIDsEqual(anchors[0].ElectionID, election.ID) && Boolean(anchors[0].IsPrimary), 'the election is anchored to the application');

            const roster = expectOk(
                await new GetPanelRosterOperation().Execute({ ApplicationID: vote.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'GetPanelRoster',
            );
            const roll = await FindRows<{ PersonID: string }>(ctx, 'MJ_BizApps_Voting: Eligible Voters', `ElectionID = '${Quote(election.ID)}'`, ['PersonID'], sys());
            AssertEqual(roll.length, roster.PersonIDs.length, 'the roll is as long as the conflict-free roster');
            Assert(roster.PersonIDs.every((id) => roll.some((r) => UUIDsEqual(r.PersonID, id))), 'the roll holds exactly the conflict-free roster');

            // The durable action again: Credentialing sees its open vote and opens nothing.
            await openByAction(ctx, vote.StageChangeID);
            AssertEqual((await loadVotesForApp(ctx, vote.ApplicationID)).length, 1, 'a retried Open Panel Vote writes no second PanelVote');
            // The provider again with the same key: a crash after Voting's commit, before the PanelVote insert.
            const again = await new VotingPanelProvider().Open(
                {
                    ApplicationID: vote.ApplicationID,
                    IdempotencyKey: vote.StageChangeID,
                    Title: 'retry',
                    VoterPersonIDs: roster.PersonIDs,
                    Threshold: 'Majority',
                    ClosesAt: new Date(Date.now() + 7 * DAY_MS),
                },
                sys(),
                ctx.Provider,
            );
            Assert(UUIDsEqual(again.ExternalElectionID, election.ID), 'Open with the same idempotency key returns the same election');
            const anchored = await FindRows<{ ID: string }>(ctx, 'MJ_BizApps_Voting: Election Anchors', `RecordID = N'${Quote(vote.ApplicationID)}'`, ['ID'], sys());
            AssertEqual(anchored.length, 1, 'no second election is anchored to the application');
        },
    },
    {
        Id: 'cred-panel.13',
        Name: 'on BizApps Voting, two members vote in secret, certification records Passed, and the application advances at window close',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await ensureActiveSignatory(ctx, world.OrgA.ID);
            const vote = await openOnVoting(ctx, world, 'Voting13');
            for (const voter of vote.Voters) {
                await castYes(ctx, vote.ElectionID, voter.User);
            }
            const ofElection = `ElectionID = '${Quote(vote.ElectionID)}'`;
            const participations = await FindRows<{ ID: string }>(ctx, 'MJ_BizApps_Voting: Participations', ofElection, ['ID'], sys());
            AssertEqual(participations.length, 2, 'two participations in the poll book');
            const attributions = await FindRows<{ ID: string }>(
                ctx,
                'MJ_BizApps_Voting: Ballot Attributions',
                `ParticipationID IN (${participations.map((p) => `'${Quote(p.ID)}'`).join(', ')})`,
                ['ID'],
                sys(),
            );
            AssertEqual(attributions.length, 0, 'a secret election links no ballot to its voter');

            const admin = { provider: ctx.Provider, user: await votingAdministrator(ctx) };
            expectVotingOk(await new VotingCloseElectionOperation().Execute({ ElectionID: vote.ElectionID }, admin), 'CloseElection');
            const tally = expectVotingOk(await new VotingTallyOperation().Execute({ ElectionID: vote.ElectionID }, admin), 'Tally');
            AssertEqual(tally.Contests?.[0]?.Outcome, 'Passed', 'the motion passed');
            AssertEqual((await loadVotesForApp(ctx, vote.ApplicationID))[0]?.Status, 'Open', 'a tally alone records nothing');

            const certified = expectVotingOk(await new VotingCertifyOperation().Execute({ ElectionID: vote.ElectionID }, admin), 'Certify');
            AssertEqual(certified.Status, 'Certified', 'the election is Certified');
            const [recorded] = await loadVotesForApp(ctx, vote.ApplicationID);
            AssertEqual(recorded?.Status, 'Passed', 'certification recorded Passed');
            Assert(recorded?.RecordedAt != null, 'RecordedAt stamped');

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const entity = await LoadEntity<ApplicationEntity>(ctx, CredentialingEntity.Application, vote.ApplicationID, sys());
                entity.CommitteeWindowClosesAt = new Date(Date.now() - 60_000);
                await scope.Save(entity);
            });
            await writeDecision(ctx, vote.ApplicationID, vote.SubjectID, 'Draft');
            CommitteeWindow.Seams.OnlyApplicationIDs = [vote.ApplicationID];
            try {
                const counts = await CommitteeWindow.AdvanceDue(new Date());
                AssertEqual(counts.SentToExecutive, 1, 'the Passed application was sent to executive sign-off');
            } finally {
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-panel.15',
        Name: 'on BizApps Voting, a member votes from the docket and staff close the vote from the application, which records the result',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const vote = await openOnVoting(ctx, world, 'Voting15');
            const [member] = vote.Voters;
            const summary = expectOk(
                await new GetDocketSummaryOperation().Execute({ ApplicationID: vote.ApplicationID }, { provider: ctx.Provider, user: member.User }),
                'GetDocketSummary as a member',
            );
            AssertEqual(summary.PanelVote?.Status, 'Open', 'the docket offers the open vote');
            Assert(UUIDsEqual(summary.PanelVote?.ExternalElectionID, vote.ElectionID), 'the docket names the election the ballot is for');
            await castYes(ctx, vote.ElectionID, member.User);

            const plainStaff = await scratchPanelStaff(ctx, world.OrgA.ID, 'Plain15');
            const closer = await scratchPanelStaff(ctx, world.OrgA.ID, 'Closer15', [VOTING_ADMINISTRATOR_ROLE]);
            const read = async (): Promise<DetailPanelVoteView | null> =>
                expectOk(await new GetApplicationDetailOperation().Execute({ ApplicationID: vote.ApplicationID }, { provider: ctx.Provider, user: plainStaff }), 'GetApplicationDetail').PanelVote;
            const open = await read();
            Assert(open != null, 'staff see the vote');
            const roll = await FindRows<{ ID: string }>(ctx, 'MJ_BizApps_Voting: Eligible Voters', `ElectionID = '${Quote(vote.ElectionID)}'`, ['ID'], sys());
            Assert(roll.length >= vote.Voters.length, 'the roll holds the committee');
            AssertEqual(`${open.Status} ${open.Turnout?.Cast}/${open.Turnout?.Eligible}`, `Open 1/${roll.length}`, 'staff see how many voted');

            const input = { ApplicationID: vote.ApplicationID, PanelVoteID: open.PanelVoteID };
            const refused = await new ClosePanelVoteOperation().Execute(input, { provider: ctx.Provider, user: plainStaff });
            Assert(!refused.Success && refused.ResultCode === OPERATION_REFUSED, `staff who may not run votes are refused (${refused.ErrorMessage ?? ''})`);
            AssertEqual((await loadElection(ctx, vote.ElectionID)).Status, 'Open', 'a refused close leaves the vote open');

            const closed = expectOk(await new ClosePanelVoteOperation().Execute(input, { provider: ctx.Provider, user: closer }), 'ClosePanelVote');
            AssertEqual(closed.Result, 'Passed', 'one Yes and no No pass the motion');
            AssertEqual((await loadElection(ctx, vote.ElectionID)).Status, 'Certified', 'the election is Certified');
            const [recorded] = await loadVotesForApp(ctx, vote.ApplicationID);
            AssertEqual(recorded?.Status, 'Passed', 'the application holds the result');

            const again = expectOk(await new ClosePanelVoteOperation().Execute(input, { provider: ctx.Provider, user: closer }), 'ClosePanelVote again');
            AssertEqual(again.Result, 'Passed', 'closing again returns the same result');
            const after = await read();
            Assert(after?.Status === 'Passed' && after.Turnout == null, 'staff see the result');
        },
    },
    {
        Id: 'cred-panel.14',
        Name: 'on BizApps Voting, withdrawing during the vote voids the PanelVote and cancels the election',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const vote = await openOnVoting(ctx, world, 'Voting14');
            const tasks = await capturingTasks(async () => {
                expectOk(
                    await new WithdrawApplicationOperation().Execute(
                        { ApplicationID: vote.ApplicationID, Reason: 'Withdrawn during the panel vote.' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'withdraw during the vote',
                );
            });
            const cleanup = tasks.find((t) => t.ActionName === 'Credentialing: Clean Up After Withdrawal');
            Assert(cleanup != null, 'Clean Up After Withdrawal was queued');
            const res = await runAction(ctx, cleanup.ActionName, sys(), cleanup.Params);
            Assert(res.Success, `cleanup succeeded: ${res.Message ?? ''}`);
            AssertEqual((await loadVotesForApp(ctx, vote.ApplicationID))[0]?.Status, 'Void', 'the PanelVote is Void');
            AssertEqual((await loadElection(ctx, vote.ElectionID)).Status, 'Cancelled', 'the election is Cancelled');
        },
    },
];

/** The checks that run on the registered provider, BizApps Voting; the others run on the fixture. */
const ON_REGISTERED_PROVIDER: ReadonlySet<string> = new Set(['cred-panel.1', 'cred-panel.12', 'cred-panel.13', 'cred-panel.14', 'cred-panel.15']);

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(ON_REGISTERED_PROVIDER.has(check.Id) ? check : onFixtureProvider(check));
}
// Scratch staff of OrgA leave it when the bundle ends (world/scratch-staff.ts).
RegisterScratchStaffCleanup(['cred-panel']);
