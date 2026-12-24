/**
 * `cred-assessment` — server-transport checks for layering plan Task 36 (`CRD-43 - Assessment`):
 *
 * - `StandardAuthoringRules` / `StandardEntityServer`: `Assessment` requires `AssessmentTiming`,
 *   `PassingScore` in `[0, 1]`, non-Assessment refuses assessment fields; `CloneVersionToDraft`
 *   copies `AssessmentTiming` and `PassingScore`.
 * - `Before Submission` assessment: gates `GetSubmissionGate` and `SubmitApplication`, ignores
 *   `During Review` assessments on submit, refuses applicant `SaveResponse` and `ConfirmResponse`.
 * - `During Review` assessment: gates leaving `In Review` via `AdvanceApplication` with
 *   `AssessmentRules.CanLeaveReview`, respects `ApplicationStandardScope`.
 * - `Assessments.RecordResult`: server helper for add-ons, system-user-only, refuses historical and
 *   past-`In Review` applications, replaces prior `IsCurrent` result cleanly.
 * - `RecordAssessmentResultOperation`: staff-with-reason operation, refuses blank reason/source,
 *   invalid score, non-staff, cross-org `StaffB`, historical and past-`In Review` applications.
 * - `Credentialing: Record Assessment Result` action: `HookRunAccess` guards (`Running` run +
 *   `Credentialing Automation`), leaves `HookRun.Status` `Running`, replaces prior `IsCurrent`.
 * - Applicant privacy vs review workspace: `GetApplicationWorkspace` hides `Score` (`null`) while
 *   not decided and reveals `Score` in `Decided` and `Closed`; `GetReviewWorkspace` and
 *   `GetApplicationDetail` expose `Score`, `Source`, and `ExternalReference`.
 */
import { randomUUID } from 'node:crypto';
import { ActionEngineServer } from '@memberjunction/actions';
import type { ActionParam, ActionResult } from '@memberjunction/actions-base';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    CREDENTIALING_AUTOMATION_USER_EMAIL,
    CREDENTIALING_SPACE_TYPES,
    CloneVersionToDraftOperation,
    CloseOralBoardOperation,
    ConfirmResponseOperation,
    CreateReviewTeamOperation,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    GetReviewWorkspaceOperation,
    GetSubmissionGateOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON,
    RecordAssessmentResultOperation,
    SaveResponseOperation,
    SubmitApplicationOperation,
    SubmitOralBoardScoreOperation,
    type ApplicationStatus,
    type ApplicationWorkspace,
    type AssessmentTiming,
} from '@mj-biz-apps/credentialing-core';
import {
    Assessments,
    OperationWrite,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    MJRubricCriterionEntity,
    MJRubricEntity,
    MJRubricEvaluationEntity,
    MJRubricScaleEntity,
    MJRubricScaleLevelEntity,
    MJRubricVersionEntity,
} from '@memberjunction/core-entities';
import type {
    mjBizAppsCollaborationSpaceEntity,
    mjBizAppsCollaborationSpaceMemberEntity,
} from '@mj-biz-apps/collaboration-entities';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStandardScopeEntity,
    mjBizAppsCredentialingAssessmentResultEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { ExpectSaveRefused, FindRows, LoadEntity, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { REVIEWER_ROLE } from '../world/review-world.js';
import { IdentityNeedles, LeaksIn } from './anonymity.js';
import type { CredentialingWorld } from '../world/world.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type AssessmentResultEntity = mjBizAppsCredentialingAssessmentResultEntity;
type HookRunEntity = mjBizAppsCredentialingHookRunEntity;
type StandardEntity = mjBizAppsCredentialingStandardEntity;
type StandardResponseEntity = mjBizAppsCredentialingStandardResponseEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type VersionHookEntity = mjBizAppsCredentialingProgramVersionHookEntity;

const ACTION_RECORD_ASSESSMENT = 'Credentialing: Record Assessment Result';
const DAY_MS = 86_400_000;

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-assessment checks');
}

async function newRecord<T extends BaseEntity>(
    ctx: IntegrationCheckContext,
    entityName: string,
    user: UserInfo = sys(),
): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/** Whether a direct save went through. A save refused for want of permission throws; either way it did not save. */
async function savedDirectly(entity: BaseEntity): Promise<boolean> {
    try {
        return await entity.Save();
    } catch {
        return false;
    }
}

function assertOpRefused<T>(res: RemoteOpResult<T>, fragment: string, label: string): void {
    Assert(!res.Success, `${label}: expected failure but succeeded`);
    const msg = res.ErrorMessage ?? '';
    Assert(msg.includes(fragment), `${label}: expected "${fragment}", got "${msg}"`);
}

function assertOpOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success, `${label}: expected success, got "${res.ErrorMessage ?? 'unknown'}"`);
    Assert(res.Output !== undefined, `${label}: missing Output`);
    return res.Output;
}

function findWorkspaceStandard(
    ws: Pick<ApplicationWorkspace, 'Sections'>,
    standardID: string,
): ApplicationWorkspace['Sections'][number]['Standards'][number] {
    for (const sec of ws.Sections) {
        const hit = sec.Standards.find((s) => UUIDsEqual(s.StandardID, standardID));
        if (hit) {
            return hit;
        }
    }
    throw new Error(`Standard ${standardID} not found in ApplicationWorkspace`);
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

interface AssessmentFixtureProgram {
    Tree: ProgramTree;
    NarrativeStd: StandardEntity;
    BeforeStd: StandardEntity;
    DuringStd: StandardEntity;
    ExtraDuringStd: StandardEntity;
    Hook: VersionHookEntity | null;
}

async function scratchAssessmentProgram(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    opts?: { Activate?: boolean; AttachHook?: boolean; PassingScore?: number | null },
): Promise<AssessmentFixtureProgram> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Assessment Program ${h}`,
                ProgramType: 'Certification',
                SubjectType: 'Person',
                SubjectNoun: 'professional',
                CredentialPrefix: `AS${h.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2027', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Foundations',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Narrative standard 1.1 (${h}).`,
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

    const addAssessmentStd = async (
        code: string,
        timing: AssessmentTiming,
        passingScore: number | null,
        sequence: number,
    ): Promise<StandardEntity> => {
        const std = await newRecord<StandardEntity>(ctx, CredentialingEntity.Standard, ctx.User);
        std.SectionID = tree.Sections[0].Section.ID;
        std.ProgramVersionID = tree.Version.ID;
        std.Code = code;
        std.Statement = `Assessment ${code} (${timing}, ${h}).`;
        std.ResponseType = 'Assessment';
        std.AssessmentTiming = timing;
        std.PassingScore = passingScore;
        std.Sequence = sequence;
        await RequireSave(std, `creating assessment standard ${code}`);
        return std;
    };

    const passingScore = opts?.PassingScore === undefined ? 0.8 : opts.PassingScore;
    const beforeStd = await addAssessmentStd('1.2', 'Before Submission', passingScore, 2);
    const duringStd = await addAssessmentStd('2.1', 'During Review', passingScore, 3);
    const extraDuringStd = await addAssessmentStd('2.2', 'During Review', passingScore, 4);

    let hook: VersionHookEntity | null = null;
    if (opts?.AttachHook) {
        await ActionEngineServer.Instance.Config(false, sys(), ctx.Provider);
        const action = ActionEngineServer.Instance.GetActionByName(ACTION_RECORD_ASSESSMENT);
        Assert(action != null, `${ACTION_RECORD_ASSESSMENT} metadata exists`);
        hook = await newRecord<VersionHookEntity>(ctx, CredentialingEntity.ProgramVersionHook, ctx.User);
        hook.ProgramVersionID = tree.Version.ID;
        hook.Name = `Assessment Hook ${h}`;
        hook.HookPoint = 'Gate';
        hook.StageCode = 'In Review';
        hook.TargetKind = 'Action';
        hook.ActionID = action.ID;
        hook.IsBlocking = true;
        hook.TimeoutHours = 24;
        hook.OnFailure = 'Hold';
        hook.Sequence = 1;
        // A hook is written only inside an operation's write scope (ProgramVersionHookEntityServer).
        const assessmentHook = hook;
        await OperationWrite.Run(ctx.Provider, (scope) => scope.Save(assessmentHook));
    }

    const ver = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, ctx.User);
    ver.RequiresScreening = false;
    ver.RequiresExecutiveApproval = false;
    if (opts?.Activate ?? true) {
        ver.Status = 'Active';
    }
    await RequireSave(ver, 'saving assessment ProgramVersion');
    tree.Version = ver;

    return {
        Tree: tree,
        NarrativeStd: tree.Sections[0].Standards[0],
        BeforeStd: beforeStd,
        DuringStd: duringStd,
        ExtraDuringStd: extraDuringStd,
        Hook: hook,
    };
}

interface ScratchAppResult {
    SubjectID: string;
    ApplicationID: string;
    Applicant: UserInfo;
    NarrativeResponseID: string;
    BeforeAssessmentResponseID: string;
}

async function scratchApplication(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    fixture: AssessmentFixtureProgram,
    status: ApplicationStatus,
    opts?: {
        ScopedStandardIDs?: readonly string[];
        IsHistorical?: boolean;
        IncludeExtraDuring?: boolean;
    },
): Promise<ScratchAppResult> {
    const h = hex();
    const applicant = await EnsureUser(ctx, `asmt.app.${h}@example.test`, `App${h}`, [APPLICANT_ROLE], 'Asmt');
    const system = sys();

    let subjectID = '';
    let applicationID = '';
    let narrativeResponseID = '';
    let beforeAssessmentResponseID = '';

    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Assessment Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(
            ctx,
            CredentialingEntity.SubjectContact,
            system,
        );
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = world.StaffA.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = fixture.Tree.Version.ID;
        app.Status = status;
        app.Kind = 'Initial';
        app.IsHistorical = opts?.IsHistorical ?? false;
        app.SubmittedAt = status === 'Draft' ? null : new Date(Date.now() - 2 * DAY_MS);
        app.StageEnteredAt = status === 'Draft' ? null : new Date(Date.now() - DAY_MS);
        await scope.Save(app);
        applicationID = app.ID;

        const allStandards = [
            fixture.NarrativeStd,
            fixture.BeforeStd,
            fixture.DuringStd,
            ...(opts?.IncludeExtraDuring ? [fixture.ExtraDuringStd] : []),
        ];
        const scopedSet = opts?.ScopedStandardIDs ? new Set(opts.ScopedStandardIDs.map((s) => s.toLowerCase())) : null;

        const scopeTarget = scopedSet
            ? allStandards.filter((std) => scopedSet.has(std.ID.toLowerCase()))
            : allStandards;
        for (const std of scopeTarget) {
            const sc = await newRecord<mjBizAppsCredentialingApplicationStandardScopeEntity>(
                ctx,
                CredentialingEntity.ApplicationStandardScope,
                system,
            );
            sc.ApplicationID = app.ID;
            sc.SubjectID = subject.ID;
            sc.StandardID = std.ID;
            await scope.Save(sc);
        }

        for (const std of scopeTarget) {
            const resp = await newRecord<StandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            if (std.ResponseType === 'Narrative') {
                resp.Status = 'Confirmed';
                resp.ResponseText = `Confirmed answer ${h} for ${std.Code}.`;
                resp.SelfAssessment = 'Met';
                resp.ConfirmedByUserID = applicant.ID;
                resp.ConfirmedAt = new Date();
                narrativeResponseID = resp.ID;
            } else {
                resp.Status = 'Empty';
                if (UUIDsEqual(std.ID, fixture.BeforeStd.ID)) {
                    beforeAssessmentResponseID = resp.ID;
                }
            }
            resp.AuthorType = 'Human';
            await scope.Save(resp);
        }
    });

    return {
        SubjectID: subjectID,
        ApplicationID: applicationID,
        Applicant: applicant,
        NarrativeResponseID: narrativeResponseID,
        BeforeAssessmentResponseID: beforeAssessmentResponseID,
    };
}

async function createRunningHookRun(
    ctx: IntegrationCheckContext,
    hookID: string,
    subjectID: string,
    applicationID: string,
    status: HookRunEntity['Status'] = 'Running',
): Promise<HookRunEntity> {
    const system = sys();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const run = await newRecord<HookRunEntity>(ctx, CredentialingEntity.HookRun, system);
        run.ProgramVersionHookID = hookID;
        run.SubjectID = subjectID;
        run.ApplicationID = applicationID;
        run.TriggerKey = `test:${randomUUID()}`;
        run.Status = status;
        run.StartedAt = new Date();
        run.FinishedAt = status === 'Running' ? null : new Date();
        await scope.Save(run);
        return run;
    });
}

async function listAssessmentResults(
    ctx: IntegrationCheckContext,
    applicationID: string,
    standardID?: string,
): Promise<AssessmentResultEntity[]> {
    const filter = standardID
        ? `ApplicationID = '${Quote(applicationID)}' AND StandardID = '${Quote(standardID)}'`
        : `ApplicationID = '${Quote(applicationID)}'`;
    return FindRows<AssessmentResultEntity>(ctx, CredentialingEntity.AssessmentResult, filter, undefined, sys());
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-assessment.1',
        Name: 'Authoring validation and CloneVersionToDraft propagation for Assessment standards',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: false, PassingScore: 0.75 });

            // Refuses Assessment without AssessmentTiming
            const missingTiming = await newRecord<StandardEntity>(ctx, CredentialingEntity.Standard, world.StaffA);
            missingTiming.SectionID = fixture.Tree.Sections[0].Section.ID;
            missingTiming.ProgramVersionID = fixture.Tree.Version.ID;
            missingTiming.Code = '9.1';
            missingTiming.Statement = 'Missing timing';
            missingTiming.ResponseType = 'Assessment';
            missingTiming.Sequence = 10;
            await ExpectSaveRefused(missingTiming, 'Choose when this assessment is completed (Before Submission or During Review).');

            // Refuses invalid PassingScore > 1 and < 0
            const badScoreHigh = await newRecord<StandardEntity>(ctx, CredentialingEntity.Standard, world.StaffA);
            badScoreHigh.SectionID = fixture.Tree.Sections[0].Section.ID;
            badScoreHigh.ProgramVersionID = fixture.Tree.Version.ID;
            badScoreHigh.Code = '9.2';
            badScoreHigh.Statement = 'Bad passing score high';
            badScoreHigh.ResponseType = 'Assessment';
            badScoreHigh.AssessmentTiming = 'Before Submission';
            badScoreHigh.PassingScore = 1.25;
            badScoreHigh.Sequence = 11;
            await ExpectSaveRefused(badScoreHigh, 'Passing score must be between 0 and 1.');

            const badScoreLow = await newRecord<StandardEntity>(ctx, CredentialingEntity.Standard, world.StaffA);
            badScoreLow.SectionID = fixture.Tree.Sections[0].Section.ID;
            badScoreLow.ProgramVersionID = fixture.Tree.Version.ID;
            badScoreLow.Code = '9.3';
            badScoreLow.Statement = 'Bad passing score low';
            badScoreLow.ResponseType = 'Assessment';
            badScoreLow.AssessmentTiming = 'During Review';
            badScoreLow.PassingScore = -0.1;
            badScoreLow.Sequence = 12;
            await ExpectSaveRefused(badScoreLow, 'Passing score must be between 0 and 1.');

            // Activate and clone to Draft: PassingScore & AssessmentTiming must copy cleanly
            const ver = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, fixture.Tree.Version.ID, world.StaffA);
            ver.Status = 'Active';
            await RequireSave(ver, 'activating version for clone');

            const cloned = assertOpOk(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: fixture.Tree.Version.ID, NewLabel: '2028-Draft' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CloneVersionToDraft',
            );
            const clonedStds = await FindRows<StandardEntity>(
                ctx,
                CredentialingEntity.Standard,
                `ProgramVersionID = '${Quote(cloned.VersionID)}'`,
                undefined,
                world.StaffA,
            );
            const clonedBefore = clonedStds.find((s) => s.Code === '1.2');
            const clonedDuring = clonedStds.find((s) => s.Code === '2.1');
            Assert(clonedBefore != null && clonedDuring != null, 'cloned version retains assessment standards');
            AssertEqual(clonedBefore.AssessmentTiming, 'Before Submission', 'cloned Before Submission timing');
            AssertEqual(clonedDuring.AssessmentTiming, 'During Review', 'cloned During Review timing');
            Assert(Math.abs(Number(clonedBefore.PassingScore) - 0.75) < 1e-4, 'cloned PassingScore matches 0.75');
        },
    },
    {
        Id: 'cred-assessment.2',
        Name: 'Before Submission assessment gates submit and blocks SaveResponse/ConfirmResponse',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, fixture, 'Draft');

            // Applicant cannot SaveResponse or ConfirmResponse on Assessment standard
            const saveRefused = await new SaveResponseOperation().Execute(
                {
                    ResponseID: app.BeforeAssessmentResponseID,
                    ResponseText: 'Attempted answer',
                    SelfAssessment: 'Met',
                    ExpectedUpdatedAt: new Date(Date.now() + 60_000).toISOString(),
                },
                { provider: ctx.Provider, user: app.Applicant },
            );
            assertOpRefused(saveRefused, 'Assessment', 'SaveResponse refused on Assessment standard');

            const confirmRefused = await new ConfirmResponseOperation().Execute(
                {
                    ResponseID: app.BeforeAssessmentResponseID,
                    ExpectedUpdatedAt: new Date(Date.now() + 60_000).toISOString(),
                },
                { provider: ctx.Provider, user: app.Applicant },
            );
            assertOpRefused(confirmRefused, 'Assessment', 'ConfirmResponse refused on Assessment standard');

            // Pending Before Submission gates submission, During Review does NOT
            const gatePending = assertOpOk(
                await new GetSubmissionGateOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetSubmissionGate (Pending)',
            );
            AssertEqual(gatePending.CanSubmit, false, 'Before Submission pending blocks CanSubmit');
            Assert(
                gatePending.Gaps.some((g) => g.Kind === 'Assessment' && g.Label.includes('1.2')),
                'Gate gaps include Assessment 1.2',
            );
            Assert(
                !gatePending.Items.some((g) => g.Label.includes('2.1')),
                'During Review Assessment 2.1 is excluded from submission gate',
            );

            const submitPending = await new SubmitApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, Attestation: null },
                { provider: ctx.Provider, user: app.Applicant },
            );
            assertOpRefused(submitPending, 'still needs attention before you can submit.', 'SubmitApplication blocked while Before Submission assessment pending');

            // Failing Before Submission still blocks submit
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.BeforeStd.ID,
                    Passed: false,
                    Score: 0.45,
                    Source: 'Exam Vendor',
                    ExternalReference: 'FAIL-1',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );
            const gateFailed = assertOpOk(
                await new GetSubmissionGateOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetSubmissionGate (Failed)',
            );
            AssertEqual(gateFailed.CanSubmit, false, 'Before Submission failing blocks CanSubmit');

            // Passing Before Submission unblocks submit (even with During Review still Pending)
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.BeforeStd.ID,
                    Passed: true,
                    Score: 0.85,
                    Source: 'Exam Vendor',
                    ExternalReference: 'PASS-1',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );
            const gatePassed = assertOpOk(
                await new GetSubmissionGateOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetSubmissionGate (Passed)',
            );
            AssertEqual(gatePassed.CanSubmit, true, 'Passing Before Submission allows CanSubmit');

            assertOpOk(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, Attestation: null },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'SubmitApplication succeeds once Before Submission passes',
            );
        },
    },
    {
        Id: 'cred-assessment.3',
        Name: 'During Review assessment gates leaving In Review via AdvanceApplication',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, fixture, 'In Review');

            const refusedPending = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            assertOpRefused(
                refusedPending,
                'Assessment 2.1 has no passing result yet.',
                'AdvanceApplication blocked while During Review 2.1 pending',
            );

            // Failed 2.1 still blocks
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: false,
                    Score: 0.5,
                    Source: 'Caliber',
                    ExternalReference: 'CAL-FAIL',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );
            const refusedFailed = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            assertOpRefused(
                refusedFailed,
                'Assessment 2.1 has no passing result yet.',
                'AdvanceApplication blocked while During Review 2.1 failed',
            );

            // Passing 2.1 now requires 2.2 (all Initial During Review assessments are in scope)
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 0.91,
                    Source: 'Caliber',
                    ExternalReference: 'CAL-PASS-21',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );
            const refusedNext = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            assertOpRefused(
                refusedNext,
                'Assessment 2.2 has no passing result yet.',
                'AdvanceApplication blocked on second During Review 2.2',
            );

            // Passing 2.2 unblocks advancing to Committee
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.ExtraDuringStd.ID,
                    Passed: true,
                    Score: 0.93,
                    Source: 'Caliber',
                    ExternalReference: 'CAL-PASS-22',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );
            const advanced = assertOpOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AdvanceApplication to Committee succeeds once in-scope 2.1 and 2.2 pass',
            );
            AssertEqual(advanced.Status, 'Committee', 'application advanced to Committee');
        },
    },
    {
        Id: 'cred-assessment.4',
        Name: 'Assessments.RecordResult server helper guards and IsCurrent rotation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, fixture, 'In Review');

            // Refuses non-system caller cleanly without leaking
            let errMsg = '';
            try {
                await Assessments.RecordResult(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Passed: true,
                        Score: 0.8,
                        Source: 'Add-on',
                        ExternalReference: null,
                        RubricEvaluationID: null,
                    },
                    world.StaffA,
                    ctx.Provider,
                );
            } catch (e) {
                errMsg = e instanceof Error ? e.message : String(e);
            }
            Assert(errMsg.includes(NOT_FOUND_REASON), `Assessments.RecordResult refused non-system caller: got "${errMsg}"`);

            // Refuses invalid RubricEvaluationID format
            let rubricErr = '';
            try {
                await Assessments.RecordResult(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Passed: true,
                        Score: 0.8,
                        Source: 'Add-on',
                        ExternalReference: null,
                        RubricEvaluationID: 'not-a-uuid',
                    },
                    sys(),
                    ctx.Provider,
                );
            } catch (e) {
                rubricErr = e instanceof Error ? e.message : String(e);
            }
            Assert(rubricErr.includes(NOT_FOUND_REASON), `Assessments.RecordResult refused invalid RubricEvaluationID: got "${rubricErr}"`);

            // Succeeds as system user and rotates prior IsCurrent
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: false,
                    Score: 0.4,
                    Source: 'Add-on v1',
                    ExternalReference: 'REF-1',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );
            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 0.95,
                    Source: 'Add-on v2',
                    ExternalReference: 'REF-2',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );

            const rows = await listAssessmentResults(ctx, app.ApplicationID, fixture.DuringStd.ID);
            AssertEqual(rows.length, 2, 'two AssessmentResult rows persisted');
            const current = rows.filter((r) => Boolean(r.IsCurrent));
            AssertEqual(current.length, 1, 'exactly one IsCurrent AssessmentResult');
            AssertEqual(current[0].Source, 'Add-on v2', 'current result carries updated Source');
            AssertEqual(current[0].ExternalReference, 'REF-2', 'current result carries ExternalReference');
            AssertEqual(current[0].RubricEvaluationID, null, 'RubricEvaluationID preserved as null');

            // Refuses past In Review (Committee) and Historical
            const committeeApp = await scratchApplication(ctx, world, fixture, 'Committee');
            let committeeErr = '';
            try {
                await Assessments.RecordResult(
                    {
                        ApplicationID: committeeApp.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Passed: true,
                        Score: 0.9,
                        Source: 'Late',
                        ExternalReference: null,
                        RubricEvaluationID: null,
                    },
                    sys(),
                    ctx.Provider,
                );
            } catch (e) {
                committeeErr = e instanceof Error ? e.message : String(e);
            }
            Assert(committeeErr.length > 0, 'Assessments.RecordResult refused past-In Review application');

            const histApp = await scratchApplication(ctx, world, fixture, 'In Review', { IsHistorical: true });
            let histErr = '';
            try {
                await Assessments.RecordResult(
                    {
                        ApplicationID: histApp.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Passed: true,
                        Score: 0.9,
                        Source: 'Hist',
                        ExternalReference: null,
                        RubricEvaluationID: null,
                    },
                    sys(),
                    ctx.Provider,
                );
            } catch (e) {
                histErr = e instanceof Error ? e.message : String(e);
            }
            Assert(histErr.length > 0, 'Assessments.RecordResult refused historical application');
        },
    },
    {
        Id: 'cred-assessment.5',
        Name: 'RecordAssessmentResultOperation enforces reason, score bounds, role, and org isolation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: true });
            const app = await scratchApplication(ctx, world, fixture, 'In Review');

            // Refuses blank reason & invalid score
            const blankReason = await new RecordAssessmentResultOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 0.85,
                    Source: 'Manual board review',
                    ExternalReference: null,
                    Reason: '   ',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            assertOpRefused(blankReason, 'reason', 'blank Reason refused');

            const badScore = await new RecordAssessmentResultOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 1.5,
                    Source: 'Manual board review',
                    ExternalReference: null,
                    Reason: 'Exam verified',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            assertOpRefused(badScore, 'between 0 and 1', 'invalid Score > 1 refused');

            // Cross-org StaffB & applicant refused cleanly
            const staffBRes = await new RecordAssessmentResultOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 0.9,
                    Source: 'Cross org',
                    ExternalReference: null,
                    Reason: 'Cross org attempt',
                },
                { provider: ctx.Provider, user: world.StaffB },
            );
            assertOpRefused(staffBRes, NOT_FOUND_REASON, 'StaffB refused with Record not found');

            const applicantRes = await new RecordAssessmentResultOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 0.9,
                    Source: 'Self',
                    ExternalReference: null,
                    Reason: 'Self report',
                },
                { provider: ctx.Provider, user: app.Applicant },
            );
            Assert(!applicantRes.Success, 'Applicant refused RecordAssessmentResult');

            // StaffA succeeds
            const ok = assertOpOk(
                await new RecordAssessmentResultOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Passed: true,
                        Score: 0.88,
                        Source: 'Board Exam Import',
                        ExternalReference: 'EXAM-88',
                        Reason: 'Official score transcript uploaded',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'StaffA RecordAssessmentResult succeeds',
            );
            Assert(ok.AssessmentResultID.length > 0 && ok.RecordedAt.length > 0, 'operation returns ID and timestamp');

            const rows = await listAssessmentResults(ctx, app.ApplicationID, fixture.DuringStd.ID);
            AssertEqual(rows.length, 1, 'one AssessmentResult recorded');
            Assert(UUIDsEqual(rows[0].RecordedByUserID, world.StaffA.ID), 'RecordedByUserID tracks StaffA');
            AssertEqual(rows[0].HookRunID, null, 'HookRunID is null for staff operation');
        },
    },
    {
        Id: 'cred-assessment.6',
        Name: 'Credentialing: Record Assessment Result hook action binds to Running HookRun via HookRunAccess',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: true, AttachHook: true });
            Assert(fixture.Hook != null, 'scratch hook attached');
            const app = await scratchApplication(ctx, world, fixture, 'In Review');
            const automation = await LoadUserInfo(ctx, CREDENTIALING_AUTOMATION_USER_EMAIL);
            const liveRun = await createRunningHookRun(ctx, fixture.Hook.ID, app.SubjectID, app.ApplicationID, 'Running');
            const endedRun = await createRunningHookRun(ctx, fixture.Hook.ID, app.SubjectID, app.ApplicationID, 'Complete');

            // Non-automation caller refused
            const staffRun = await runAction(ctx, ACTION_RECORD_ASSESSMENT, world.StaffA, {
                HookRunID: liveRun.ID,
                StandardCode: '2.1',
                Passed: true,
            });
            Assert(!staffRun.Success, 'non-automation caller refused');

            // Complete HookRun refused by HookRunAccess
            const staleRun = await runAction(ctx, ACTION_RECORD_ASSESSMENT, automation, {
                HookRunID: endedRun.ID,
                StandardCode: '2.1',
                Passed: true,
            });
            Assert(!staleRun.Success, 'complete HookRun refused');

            // Non-Assessment standard refused
            const wrongStd = await runAction(ctx, ACTION_RECORD_ASSESSMENT, automation, {
                HookRunID: liveRun.ID,
                StandardCode: '1.1',
                Passed: true,
            });
            Assert(!wrongStd.Success, 'non-Assessment StandardCode refused');

            // Valid call with string Passed + omitted Source (defaults to Hook Name)
            const ok = await runAction(ctx, ACTION_RECORD_ASSESSMENT, automation, {
                HookRunID: liveRun.ID,
                StandardCode: '2.1',
                Passed: 'true',
                Score: 0.92,
                ExternalReference: 'HOOK-92',
            });
            Assert(ok.Success, `hook action failed: ${ok.Message ?? 'unknown'}`);

            const rows = await listAssessmentResults(ctx, app.ApplicationID, fixture.DuringStd.ID);
            AssertEqual(rows.length, 1, 'hook action wrote AssessmentResult');
            Assert(UUIDsEqual(rows[0].HookRunID, liveRun.ID), 'AssessmentResult linked to HookRunID');
            AssertEqual(rows[0].Source, fixture.Hook.Name, 'Source defaults to Hook Name');
            AssertEqual(rows[0].RubricEvaluationID, null, 'RubricEvaluationID null when omitted');

            const refreshedRun = await LoadEntity<HookRunEntity>(ctx, CredentialingEntity.HookRun, liveRun.ID, sys());
            AssertEqual(refreshedRun.Status, 'Running', 'action leaves HookRun.Status Running');
        },
    },
    {
        Id: 'cred-assessment.7',
        Name: 'Applicant hides Assessment score until Decided/Closed while ReviewWorkspace shows score and source',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: true, PassingScore: 0.8 });
            const app = await scratchApplication(ctx, world, fixture, 'In Review');

            await Assessments.RecordResult(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: fixture.DuringStd.ID,
                    Passed: true,
                    Score: 0.875,
                    Source: 'National Assessment Board',
                    ExternalReference: 'NAB-42',
                    RubricEvaluationID: null,
                },
                sys(),
                ctx.Provider,
            );

            // Applicant in 'In Review' sees state/source, NEVER score
            const applicantWsReview = assertOpOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace In Review',
            );
            AssertEqual(applicantWsReview.Application.StandardCount, 1, 'StandardCount excludes Assessment standards');
            AssertEqual(applicantWsReview.Application.ConfirmedCount, 1, 'ConfirmedCount excludes Assessment standards');
            const duringApplicant = findWorkspaceStandard(applicantWsReview, fixture.DuringStd.ID);
            Assert(duringApplicant.Assessment != null, 'Assessment projection populated for applicant');
            AssertEqual(duringApplicant.Assessment.Status, 'Passed', 'applicant sees Passed status');
            AssertEqual(duringApplicant.Assessment.Source, 'National Assessment Board', 'applicant sees Source');
            AssertEqual(duringApplicant.Assessment.Score, null, 'applicant score withheld while In Review');

            // Review workspace & staff detail see score, passing score, source, external reference
            const reviewWs = assertOpOk(
                await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID, SectionID: fixture.Tree.Sections[0].Section.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetReviewWorkspace as StaffA',
            );
            const reviewDuring = reviewWs.Standards.find((s) => UUIDsEqual(s.StandardID, fixture.DuringStd.ID));
            Assert(reviewDuring?.Assessment != null, 'GetReviewWorkspace carries Assessment detail');
            AssertEqual(reviewDuring.Assessment.Status, 'Passed', 'review status Passed');
            Assert(Math.abs(Number(reviewDuring.Assessment.Score) - 0.875) < 1e-4, 'review sees Score 0.875');
            AssertEqual(reviewDuring.Assessment.Source, 'National Assessment Board', 'review sees Source');
            AssertEqual(reviewDuring.Assessment.ExternalReference, 'NAB-42', 'review sees ExternalReference');

            const staffDetail = assertOpOk(
                await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetApplicationDetail as StaffA',
            );
            const detailDuring = findWorkspaceStandard(staffDetail, fixture.DuringStd.ID);
            Assert(
                detailDuring.Assessment != null && Math.abs(Number(detailDuring.Assessment.Score) - 0.875) < 1e-4,
                'Staff detail sees Score 0.875',
            );

            // Decided & Closed reveal score to applicant
            const setStatus = async (status: ApplicationStatus): Promise<void> => {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const entity = await LoadEntity<ApplicationEntity>(ctx, CredentialingEntity.Application, app.ApplicationID, sys());
                    entity.Status = status;
                    await scope.Save(entity);
                });
            };

            await setStatus('Committee');
            await setStatus('Decided');
            const applicantWsDecided = assertOpOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace Decided',
            );
            const decidedScore = findWorkspaceStandard(applicantWsDecided, fixture.DuringStd.ID).Assessment?.Score;
            Assert(decidedScore != null && Math.abs(decidedScore - 0.875) < 1e-4, 'Decided reveals score to applicant');

            await setStatus('Closed');
            const applicantWsClosed = assertOpOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace Closed',
            );
            const closedScore = findWorkspaceStandard(applicantWsClosed, fixture.DuringStd.ID).Assessment?.Score;
            Assert(closedScore != null && Math.abs(closedScore - 0.875) < 1e-4, 'Closed reveals score to applicant');
        },
    },
    {
        Id: 'cred-assessment.8',
        Name: 'oral boards scored by several examiners via Submit Human Rubric, oral-board sub-space, <2 refused, consensus pass, applicant isolation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const h = hex();

            // 1. Create a scratch MJ Rubric + Scale + Levels + Published RubricVersion + Criterion
            const scale = await newRecord<MJRubricScaleEntity>(ctx, 'MJ: Rubric Scales', sys());
            scale.Name = `Oral Scale ${h}`;
            scale.ScaleType = 'Levels';
            scale.HigherIsBetter = true;
            scale.Status = 'Active';
            await RequireSave(scale, 'create rubric scale');

            const addLevel = async (label: string, value: number, seq: number): Promise<string> => {
                const lvl = await newRecord<MJRubricScaleLevelEntity>(ctx, 'MJ: Rubric Scale Levels', sys());
                lvl.ScaleID = scale.ID;
                lvl.Label = label;
                lvl.Value = value;
                lvl.NormalizedValue = value;
                lvl.Sequence = seq;
                await RequireSave(lvl, `create rubric scale level ${label}`);
                return lvl.ID;
            };
            const lvlFailId = await addLevel('Not met', 0.4, 1);
            const lvl60Id = await addLevel('Adequate', 0.6, 2);
            const lvl80Id = await addLevel('Strong', 0.8, 3);

            const rubric = await newRecord<MJRubricEntity>(ctx, 'MJ: Rubrics', sys());
            rubric.Name = `Oral Board Rubric ${h}`;
            rubric.Status = 'Active';
            await RequireSave(rubric, 'create rubric');

            const rubVer = await newRecord<MJRubricVersionEntity>(ctx, 'MJ: Rubric Versions', sys());
            rubVer.RubricID = rubric.ID;
            rubVer.NotApplicablePolicy = 'ExcludeAndRedistribute';
            rubVer.ScoreDisplayMin = 0;
            rubVer.ScoreDisplayMax = 1;
            rubVer.Status = 'Draft';
            await RequireSave(rubVer, 'create draft rubric version');

            const crit = await newRecord<MJRubricCriterionEntity>(ctx, 'MJ: Rubric Criteria', sys());
            crit.RubricVersionID = rubVer.ID;
            crit.Key = `oral_${h}`;
            crit.Name = 'Case defense';
            crit.NodeType = 'Criterion';
            crit.ScaleID = scale.ID;
            crit.Weight = 1;
            crit.Sequence = 1;
            await RequireSave(crit, 'create rubric criterion');

            rubVer.Status = 'Published';
            await RequireSave(rubVer, 'publish rubric version');

            // 2. Scratch program with a During Review assessment standard linked to the rubric (PassingScore = 0.7)
            const fixture = await scratchAssessmentProgram(ctx, world, { Activate: false, PassingScore: 0.7 });
            const oralStd = await LoadEntity<StandardEntity>(ctx, CredentialingEntity.Standard, fixture.DuringStd.ID, world.StaffA);
            oralStd.RubricID = rubric.ID;
            await RequireSave(oralStd, 'attach RubricID to During Review standard');
            // Drop ExtraDuringStd so AdvanceApplication isn't needed or stays clean
            const ver = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, fixture.Tree.Version.ID, world.StaffA);
            ver.Status = 'Active';
            await RequireSave(ver, 'activate oral board version');

            const app = await scratchApplication(ctx, world, fixture, 'In Review');

            // Staff can list rubrics and GetApplicationDetail reports OralBoardEnabled
            const staffDetailPre = assertOpOk(
                await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetApplicationDetail pre-team',
            );
            AssertEqual(staffDetailPre.Application.OralBoardEnabled, true, 'OralBoardEnabled is true');
            Assert(
                (staffDetailPre.OralBoardStandards?.length ?? 0) === 1 &&
                    UUIDsEqual(staffDetailPre.OralBoardStandards![0].StandardID, fixture.DuringStd.ID),
                'GetApplicationDetail lists the rubric-backed During Review standard',
            );

            // 3. Create Oral Board team and invite two examiners + one observer
            const teamOut = assertOpOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Oral Board', Name: `Oral Panel ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Oral Board team',
            );

            const makeReviewer = async (tag: string): Promise<UserInfo> => {
                const email = `cred.oral.${tag}.${h}@example.test`;
                assertOpOk(
                    await new InviteReviewerOperation().Execute(
                        {
                            AccreditingOrganizationID: world.OrgA.ID,
                            Email: email,
                            FirstName: 'Oral',
                            LastName: tag,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `invite reviewer ${tag}`,
                );
                return LoadUserInfo(ctx, email);
            };
            const examinerA = await makeReviewer('exA');
            const examinerB = await makeReviewer('exB');
            const observerC = await makeReviewer('obsC');
            const deskD = await makeReviewer('deskD');

            const deskTeamOut = assertOpOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Desk Panel ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Desk Review team',
            );

            const sectionId = fixture.Tree.Sections[0].Section.ID;
            await assertOpOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: examinerA.ID,
                        SectionIDs: [sectionId],
                        DueAt: null,
                        ReviewTeamID: teamOut.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign examiner A (Chair)',
            );
            await assertOpOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: examinerB.ID,
                        SectionIDs: [sectionId],
                        DueAt: null,
                        ReviewTeamID: teamOut.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign examiner B (Member)',
            );
            await assertOpOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: observerC.ID,
                        SectionIDs: [sectionId],
                        DueAt: null,
                        ReviewTeamID: teamOut.ReviewTeamID,
                        Role: 'Observer',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign observer C (Observer)',
            );
            await assertOpOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: deskD.ID,
                        SectionIDs: [sectionId],
                        DueAt: null,
                        ReviewTeamID: deskTeamOut.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign desk D (Desk Review)',
            );

            // 4. Verify RosterRules / Collaboration sub-space seating: oral-board seats examiners A & B, NOT review-panel
            const spaceTypes = await FindRows<{ ID: string; Code: string }>(
                ctx,
                'MJ_BizApps_Collaboration: Space Types',
                `Code IN ('${CREDENTIALING_SPACE_TYPES.ReviewPanel}', '${CREDENTIALING_SPACE_TYPES.OralBoard}')`,
                ['ID', 'Code'],
            );
            const oralTypeID = spaceTypes.find((t) => t.Code === CREDENTIALING_SPACE_TYPES.OralBoard)?.ID ?? '';
            const panelTypeID = spaceTypes.find((t) => t.Code === CREDENTIALING_SPACE_TYPES.ReviewPanel)?.ID ?? '';
            Assert(oralTypeID.length > 0 && panelTypeID.length > 0, 'oral-board and review-panel Space Types exist');

            const pollMembers = async (): Promise<mjBizAppsCollaborationSpaceEntity> => {
                // Seating rides a durable reconcile: dispatcher pickup is up to a poll interval or two, and a superseded
                // reconcile is skipped for the newer one, so allow what the other dispatcher waits in this suite allow.
                const deadline = Date.now() + 30_000;
                while (Date.now() < deadline) {
                    const spaces = await FindRows<mjBizAppsCollaborationSpaceEntity>(
                        ctx,
                        'MJ_BizApps_Collaboration: Spaces',
                        `Name LIKE '%${Quote(`Oral Panel ${h}`)}%'`,
                        ['ID', 'Name', 'SpaceTypeID', 'ParentID'],
                    );
                    if (spaces.length > 0) {
                        const members = await FindRows<mjBizAppsCollaborationSpaceMemberEntity>(
                            ctx,
                            'MJ_BizApps_Collaboration: Space Members',
                            `SpaceID = '${Quote(spaces[0].ID)}' AND Status = 'Active'`,
                            ['UserID'],
                        );
                        const ids = members.map((m) => m.UserID.toLowerCase());
                        if (ids.includes(examinerA.ID.toLowerCase()) && ids.includes(examinerB.ID.toLowerCase())) {
                            return spaces[0];
                        }
                    }
                    await new Promise((r) => setTimeout(r, 200));
                }
                throw new Error('Timed out waiting for oral-board Collaboration sub-space seating');
            };
            const oralSpace = await pollMembers();
            Assert(UUIDsEqual(oralSpace.SpaceTypeID, oralTypeID), 'sub-space carries oral-board space type');

            const panelSpaces = await FindRows<mjBizAppsCollaborationSpaceEntity>(
                ctx,
                'MJ_BizApps_Collaboration: Spaces',
                `ParentID = '${Quote(oralSpace.ParentID ?? '')}' AND SpaceTypeID = '${Quote(panelTypeID)}'`,
                ['ID'],
            );
            if (panelSpaces.length > 0) {
                const panelMembers = await FindRows<mjBizAppsCollaborationSpaceMemberEntity>(
                    ctx,
                    'MJ_BizApps_Collaboration: Space Members',
                    `SpaceID = '${Quote(panelSpaces[0].ID)}' AND Status = 'Active'`,
                    ['UserID'],
                );
                const panelMemberIds = panelMembers.map((m) => m.UserID.toLowerCase());
                Assert(!panelMemberIds.includes(examinerA.ID.toLowerCase()), 'Examiner A NOT in review-panel');
                Assert(!panelMemberIds.includes(examinerB.ID.toLowerCase()), 'Examiner B NOT in review-panel');
                Assert(panelMemberIds.includes(deskD.ID.toLowerCase()), 'Desk Review member D stays in review-panel');
            }

            // 5. Non-examiner refusals
            assertOpRefused(
                await new SubmitOralBoardScoreOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Answers: [{ CriterionID: crit.ID, ScaleLevelID: lvl80Id, RawValue: null, Rationale: null }],
                    },
                    { provider: ctx.Provider, user: observerC },
                ),
                'Only oral board chairs and members can score.',
                'Observer refused from scoring',
            );
            assertOpRefused(
                await new SubmitOralBoardScoreOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Answers: [{ CriterionID: crit.ID, ScaleLevelID: lvl80Id, RawValue: null, Rationale: null }],
                    },
                    { provider: ctx.Provider, user: deskD },
                ),
                'Only active oral board team members can score.',
                'Desk Review member refused from scoring',
            );
            const unassignedRev = await makeReviewer('unassigned');
            assertOpRefused(
                await new SubmitOralBoardScoreOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Answers: [{ CriterionID: crit.ID, ScaleLevelID: lvl80Id, RawValue: null, Rationale: null }],
                    },
                    { provider: ctx.Provider, user: unassignedRev },
                ),
                NOT_FOUND_REASON,
                'Unassigned reviewer refused as not found',
            );

            // 6. Examiner A scores 0.8 (the operation writes it as the system user, with Examiner A as the evaluator)
            const scoreAOut = assertOpOk(
                await new SubmitOralBoardScoreOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Answers: [{ CriterionID: crit.ID, ScaleLevelID: lvl80Id, RawValue: null, Rationale: 'Strong defense' }],
                    },
                    { provider: ctx.Provider, user: examinerA },
                ),
                'Examiner A submits 0.8',
            );
            AssertEqual(scoreAOut.Status, 'Submitted', 'Evaluation status Submitted');
            Assert(scoreAOut.NormalizedScore != null && Math.abs(scoreAOut.NormalizedScore - 0.8) < 1e-4, 'Examiner A normalized score 0.8');

            // The operation is the only way a score is written: an examiner reads their own evaluation and can neither change it nor add one.
            const ownEvaluation = await ctx.Provider.GetEntityObject<MJRubricEvaluationEntity>('MJ: Rubric Evaluations', examinerA);
            Assert(await ownEvaluation.Load(scoreAOut.EvaluationID), 'Examiner A reads their own evaluation');
            ownEvaluation.NormalizedScore = 1;
            Assert(!(await savedDirectly(ownEvaluation)), 'An examiner cannot change their own evaluation with a direct save');
            const strayEvaluation = await ctx.Provider.GetEntityObject<MJRubricEvaluationEntity>('MJ: Rubric Evaluations', examinerA);
            strayEvaluation.NewRecord();
            strayEvaluation.RubricVersionID = ownEvaluation.RubricVersionID;
            strayEvaluation.SubjectEntityID = ownEvaluation.SubjectEntityID;
            strayEvaluation.SubjectRecordID = ownEvaluation.SubjectRecordID;
            strayEvaluation.ContextEntityID = ownEvaluation.ContextEntityID;
            strayEvaluation.ContextRecordID = ownEvaluation.ContextRecordID;
            strayEvaluation.EvaluatorType = 'Human';
            strayEvaluation.EvaluatorUserID = examinerA.ID;
            strayEvaluation.Status = 'Submitted';
            Assert(!(await savedDirectly(strayEvaluation)), 'An examiner cannot add an evaluation with a direct save');

            // Member cannot close; Staff cannot close with fewer than two evaluations
            assertOpRefused(
                await new CloseOralBoardOperation().Execute(
                    { ApplicationID: app.ApplicationID, StandardID: fixture.DuringStd.ID },
                    { provider: ctx.Provider, user: examinerB },
                ),
                'Only staff or the oral board chair can close an oral board.',
                'Oral board member cannot close',
            );
            assertOpRefused(
                await new CloseOralBoardOperation().Execute(
                    { ApplicationID: app.ApplicationID, StandardID: fixture.DuringStd.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON,
                'Refuses closing with < 2 evaluations',
            );

            // 7. Examiner B scores 0.4 first, then updates to 0.6 (verifying SupersedesEvaluationID!)
            await assertOpOk(
                await new SubmitOralBoardScoreOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Answers: [{ CriterionID: crit.ID, ScaleLevelID: lvlFailId, RawValue: null, Rationale: 'Initial draft' }],
                    },
                    { provider: ctx.Provider, user: examinerB },
                ),
                'Examiner B initial 0.4',
            );
            const scoreBOut = assertOpOk(
                await new SubmitOralBoardScoreOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        StandardID: fixture.DuringStd.ID,
                        Answers: [{ CriterionID: crit.ID, ScaleLevelID: lvl60Id, RawValue: null, Rationale: 'Clarified answer' }],
                    },
                    { provider: ctx.Provider, user: examinerB },
                ),
                'Examiner B updates to 0.6',
            );
            Assert(scoreBOut.NormalizedScore != null && Math.abs(scoreBOut.NormalizedScore - 0.6) < 1e-4, 'Examiner B updated score 0.6');

            // Review workspace shows each examiner only their own score + count=2, never the other's identity
            const wsExA = assertOpOk(
                await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID, SectionID: sectionId },
                    { provider: ctx.Provider, user: examinerA },
                ),
                'GetReviewWorkspace as Examiner A',
            );
            const oralWsA = wsExA.Standards.find((s) => UUIDsEqual(s.StandardID, fixture.DuringStd.ID))?.OralBoard;
            Assert(oralWsA != null, 'GetReviewWorkspace returns OralBoard metadata');
            AssertEqual(oralWsA.SubmittedEvaluationCount, 2, 'SubmittedEvaluationCount is 2 after superseding');
            Assert(Math.abs((oralWsA.MyNormalizedScore ?? 0) - 0.8) < 1e-4, 'Examiner A sees own score 0.8');
            const leaksExB = LeaksIn(wsExA, IdentityNeedles(examinerB, observerC, deskD));
            AssertEqual(leaksExB.length, 0, 'Examiner A workspace leaks no other examiner identity');

            // 8. CloseOralBoard computes mean consensus (0.8 + 0.6)/2 = 0.7 -> Passed (>= 0.7)
            const closedOut = assertOpOk(
                await new CloseOralBoardOperation().Execute(
                    { ApplicationID: app.ApplicationID, StandardID: fixture.DuringStd.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CloseOralBoard as StaffA',
            );
            AssertEqual(closedOut.SampleSize, 2, 'Consensus SampleSize is 2');
            Assert(Math.abs(closedOut.Score - 0.7) < 1e-4, `Consensus Score is 0.7, got ${closedOut.Score}`);
            AssertEqual(closedOut.Passed, true, 'Consensus 0.7 passes threshold 0.7');

            const storedRows = await FindRows<AssessmentResultEntity>(
                ctx,
                CredentialingEntity.AssessmentResult,
                `ID = '${Quote(closedOut.AssessmentResultID)}'`,
                ['Source', 'Score', 'Passed'],
            );
            AssertEqual(storedRows.length, 1, 'AssessmentResult row written');
            AssertEqual(storedRows[0].Source, 'Oral Board', 'AssessmentResult Source is Oral Board');
            AssertEqual(Boolean(storedRows[0].Passed), true, 'AssessmentResult Passed = true');

            // 9. Applicant sees state-only while In Review and zero examiner names/individual scores
            const appWsReview = assertOpOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace while In Review',
            );
            const applicantOralReview = findWorkspaceStandard(appWsReview, fixture.DuringStd.ID).Assessment;
            AssertEqual(applicantOralReview?.Status, 'Passed', 'Applicant sees Passed status');
            AssertEqual(applicantOralReview?.Source, 'Oral Board', 'Applicant sees Oral Board source');
            AssertEqual(applicantOralReview?.Score, null, 'Applicant score stays null until decided');
            const applicantLeaks = LeaksIn(appWsReview, IdentityNeedles(examinerA, examinerB, observerC, deskD));
            AssertEqual(applicantLeaks.length, 0, 'Applicant workspace never leaks examiner names/IDs');

            // Reveal score once Decided
            const setStatus = async (status: ApplicationStatus): Promise<void> => {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const entity = await LoadEntity<ApplicationEntity>(ctx, CredentialingEntity.Application, app.ApplicationID, sys());
                    entity.Status = status;
                    await scope.Save(entity);
                });
            };
            await setStatus('Committee');
            await setStatus('Decided');
            const appWsDecided = assertOpOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace Decided',
            );
            const decidedOralScore = findWorkspaceStandard(appWsDecided, fixture.DuringStd.ID).Assessment?.Score;
            Assert(decidedOralScore != null && Math.abs(decidedOralScore - 0.7) < 1e-4, 'Decided reveals consensus 0.7 to applicant');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
