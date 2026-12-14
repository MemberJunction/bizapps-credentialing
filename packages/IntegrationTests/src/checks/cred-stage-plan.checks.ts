/**
 * `cred-stage-plan` — server-transport checks for layering plan Task 4 (`CRD-35 - Stage plan`):
 * every application transition reads the version's stage plan (`ProgramVersionStage`), activation
 * validates the plan, cloning copies stage and hook rows, Active versions refuse stage/hook edits,
 * `ApplicationEntityServer` enforces `IsLegalEdge` on updates inside `OperationWrite`, signing/
 * withdrawal/import keep working, and docket/pipeline preserve screening-off behavior.
 */
import { randomUUID } from 'node:crypto';
import { CompositeKey, type BaseEntity, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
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
    CloneVersionToDraftOperation,
    CommitteeWindowRules,
    CompleteSiteVisitOperation,
    CreateReviewTeamOperation,
    CredentialingEntity,
    GetDocketOperation,
    GetPipelineOperation,
    OPERATION_REFUSED,
    PipelineRules,
    SaveStagePlanOperation,
    ScheduleSiteVisitOperation,
    SignDecisionOperation,
    WithdrawApplicationOperation,
    type ApplicationStatus,
    type OptionalStage,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    Importer,
    OperationWrite,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { StorageEvidenceStore, WorkerTextExtractor } from '@mj-biz-apps/credentialing-server';
import { ExpectSaveRefused, FindRows, LoadEntity, Quote, RequireDelete, RequireSave, View } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { ReadSampleFile, RetargetSample, SampleImportBundle } from '../world/sample-import.js';
import type { CredentialingWorld } from '../world/world.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type VersionStageEntity = mjBizAppsCredentialingProgramVersionStageEntity;
type VersionHookEntity = mjBizAppsCredentialingProgramVersionHookEntity;

const DAY_MS = 86_400_000;

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-stage-plan checks');
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo = sys()): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

async function addStageRow(
    ctx: IntegrationCheckContext,
    versionID: string,
    stageCode: OptionalStage,
    windowDays: number | null = null,
    user: UserInfo = ctx.User,
): Promise<VersionStageEntity> {
    const stage = await newRecord<VersionStageEntity>(ctx, CredentialingEntity.ProgramVersionStage, user);
    stage.ProgramVersionID = versionID;
    stage.StageCode = stageCode;
    stage.WindowDays = windowDays;
    await RequireSave(stage, `adding stage ${stageCode}`);
    return stage;
}

async function findAnyActionID(ctx: IntegrationCheckContext): Promise<string> {
    const actions = await FindRows<{ ID: string }>(ctx, 'MJ: Actions', '', ['ID'], sys());
    Assert(actions.length > 0, 'at least one MJ: Actions row exists');
    return actions[0].ID;
}

async function scratchDraftTree(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    opts?: { Prefix?: string; CommitteeID?: string },
): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Stage Plan Program ${h}`,
                ProgramType: 'Recognition',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: opts?.Prefix ?? `SP${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: opts?.CommitteeID ?? world.CommitteeA.ID,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Stage plan standard 1.1 (${h}).`,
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
    // ProgramVersion defaults RequiresExecutiveApproval = 1 in SQL; clear optional stages unless a check enables them.
    tree.Version.RequiresScreening = false;
    tree.Version.RequiresExecutiveApproval = false;
    await RequireSave(tree.Version, 'clearing default optional stage flags on scratch Draft version');
    return tree;
}

async function activateVersion(
    ctx: IntegrationCheckContext,
    tree: ProgramTree,
    opts: { Stages?: Array<{ StageCode: OptionalStage; WindowDays?: number | null }> } = {},
): Promise<VersionEntity> {
    for (const s of opts.Stages ?? []) {
        if (s.StageCode === 'Screening') {
            tree.Version.RequiresScreening = true;
        } else if (s.StageCode === 'Executive Sign-Off') {
            tree.Version.RequiresExecutiveApproval = true;
        } else {
            await addStageRow(ctx, tree.Version.ID, s.StageCode, s.WindowDays ?? null);
        }
    }
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating scratch stage-plan version');
    return tree.Version;
}

async function scratchAppAtStatus(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tree: ProgramTree,
    status: ApplicationStatus,
    opts?: { ClosesAt?: Date | null },
): Promise<{ SubjectID: string; ApplicationID: string; Applicant: UserInfo }> {
    const h = hex();
    const applicant = await EnsureUser(ctx, `sp.app.${h}@example.test`, `SpApp${h}`, [APPLICANT_ROLE], 'StagePlan');
    let subjectID = '';
    let applicationID = '';
    const system = sys();

    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Stage Plan Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = ctx.User.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = status;
        app.Kind = 'Initial';
        app.SubmittedAt = status === 'Draft' ? null : new Date(Date.now() - 5 * DAY_MS);
        app.StageEnteredAt = new Date(Date.now() - 2 * DAY_MS);
        app.CommitteeWindowClosesAt = opts?.ClosesAt ?? null;
        await scope.Save(app);
        applicationID = app.ID;

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.Status = status === 'Draft' ? 'Empty' : 'Confirmed';
            resp.ResponseText = status === 'Draft' ? null : `Answer for ${std.Code}.`;
            resp.SelfAssessment = status === 'Draft' ? null : 'Met';
            resp.AuthorType = 'Human';
            resp.ConfirmedByUserID = status === 'Draft' ? null : applicant.ID;
            resp.ConfirmedAt = status === 'Draft' ? null : new Date();
            await scope.Save(resp);
        }
    });

    return { SubjectID: subjectID, ApplicationID: applicationID, Applicant: applicant };
}

async function stageChangesOf(ctx: IntegrationCheckContext, applicationID: string): Promise<Array<{ FromStatus: string; ToStatus: string }>> {
    return FindRows<{ FromStatus: string; ToStatus: string }>(
        ctx,
        CredentialingEntity.ApplicationStageChange,
        `ApplicationID = '${Quote(applicationID)}'`,
        ['FromStatus', 'ToStatus'],
        sys(),
    );
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-stage-plan.1',
        Name: 'an application on a version with Site Visit enabled cannot go from In Review to Committee',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Site Visit' }] });
            const app = await scratchAppAtStatus(ctx, world, tree, 'In Review');

            const res = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, 'In Review -> Committee is refused when Site Visit is enabled');
            AssertEqual(res.ErrorMessage, 'An application cannot move from In Review to Committee.', 'refusal sentence');

            const [stored] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(app.ApplicationID)}'`, ['Status'], sys());
            AssertEqual(stored?.Status, 'In Review', 'application remains In Review');
        },
    },
    {
        Id: 'cred-stage-plan.2',
        Name: 'it goes In Review -> Site Visit -> Committee when only Site Visit is enabled',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Site Visit' }] });
            const app = await scratchAppAtStatus(ctx, world, tree, 'In Review');

            const toSiteVisit = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'Site Visit', ExpectedStatus: 'In Review', Note: 'Schedule site visit.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'In Review -> Site Visit',
            );
            AssertEqual(toSiteVisit.Status, 'Site Visit', 'status becomes Site Visit');
            Assert(toSiteVisit.StageEnteredAt.length > 0, 'StageEnteredAt stamped');

            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Stage Plan Visit Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );
            const visit = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        StartsAt: '2027-01-10T14:00:00.000Z',
                        EndsAt: '2027-01-10T17:00:00.000Z',
                        Format: 'On Site',
                        Location: null,
                        Agenda: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule site visit',
            );
            expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: visit.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Complete site visit',
            );

            const toCommittee = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit', Note: 'Visit complete.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Site Visit -> Committee',
            );
            AssertEqual(toCommittee.Status, 'Committee', 'status becomes Committee');
            Assert(toCommittee.CommitteeWindowClosesAt != null, 'CommitteeWindowClosesAt set');

            const changes = await stageChangesOf(ctx, app.ApplicationID);
            Assert(changes.some((c) => c.FromStatus === 'In Review' && c.ToStatus === 'Site Visit'), 'recorded In Review -> Site Visit');
            Assert(changes.some((c) => c.FromStatus === 'Site Visit' && c.ToStatus === 'Committee'), 'recorded Site Visit -> Committee');
        },
    },
    {
        Id: 'cred-stage-plan.3',
        Name: "activation refuses Response to Report without Team Report with the rule's sentence",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await addStageRow(ctx, tree.Version.ID, 'Response to Report', 14);

            tree.Version.Status = 'Active';
            await ExpectSaveRefused(tree.Version, 'Response to Report needs the Team Report stage.');

            await addStageRow(ctx, tree.Version.ID, 'Team Report', null);
            const reloaded = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, ctx.User);
            reloaded.Status = 'Active';
            await RequireSave(reloaded, 'activating once Team Report is added');
            AssertEqual(reloaded.Status, 'Active', 'version is now Active');
        },
    },
    {
        Id: 'cred-stage-plan.4',
        Name: 'cloning a version copies its stage and hook rows',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const actionID = await findAnyActionID(ctx);
            const tree = await scratchDraftTree(ctx, world);
            tree.Version.DecisionMode = 'Panel Vote';
            tree.Version.AIPreReviewOnSubmit = false;
            await RequireSave(tree.Version, 'setting DecisionMode and AIPreReviewOnSubmit');

            await addStageRow(ctx, tree.Version.ID, 'Site Visit', null);
            await addStageRow(ctx, tree.Version.ID, 'Team Report', null);
            await addStageRow(ctx, tree.Version.ID, 'Response to Report', 21);

            const hook = await newRecord<VersionHookEntity>(ctx, CredentialingEntity.ProgramVersionHook, ctx.User);
            hook.ProgramVersionID = tree.Version.ID;
            hook.Name = 'Pre-committee gate';
            hook.HookPoint = 'Gate';
            hook.StageCode = 'In Review';
            hook.TargetKind = 'Action';
            hook.ActionID = actionID;
            hook.IsBlocking = true;
            hook.TimeoutHours = 48;
            hook.OnFailure = 'Hold';
            hook.Sequence = 3;
            // A hook is written only inside an operation's write scope (ProgramVersionHookEntityServer).
            await OperationWrite.Run(ctx.Provider, (scope) => scope.Save(hook));

            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Screening' }] });

            const cloned = expectOk(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: tree.Version.ID, NewLabel: '2027' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CloneVersionToDraft',
            );

            const draft = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, cloned.VersionID, world.StaffA);
            AssertEqual(draft.DecisionMode, 'Panel Vote', 'DecisionMode copied');
            AssertEqual(draft.AIPreReviewOnSubmit, false, 'AIPreReviewOnSubmit copied');

            const stages = await FindRows<{ StageCode: string; WindowDays: number | null }>(
                ctx,
                CredentialingEntity.ProgramVersionStage,
                `ProgramVersionID = '${Quote(cloned.VersionID)}'`,
                ['StageCode', 'WindowDays'],
                world.StaffA,
            );
            AssertEqual(stages.length, 4, 'all 4 stage rows copied');
            const respStage = stages.find((s) => s.StageCode === 'Response to Report');
            AssertEqual(respStage?.WindowDays, 21, 'Response to Report WindowDays copied');
            Assert(stages.some((s) => s.StageCode === 'Screening'), 'Screening stage copied');
            Assert(stages.some((s) => s.StageCode === 'Site Visit'), 'Site Visit stage copied');
            Assert(stages.some((s) => s.StageCode === 'Team Report'), 'Team Report stage copied');

            const hooks = await FindRows<{
                Name: string;
                HookPoint: string;
                StageCode: string | null;
                TargetKind: string;
                ActionID: string | null;
                IsBlocking: boolean | number;
                TimeoutHours: number | null;
                OnFailure: string;
                Sequence: number;
            }>(
                ctx,
                CredentialingEntity.ProgramVersionHook,
                `ProgramVersionID = '${Quote(cloned.VersionID)}'`,
                ['Name', 'HookPoint', 'StageCode', 'TargetKind', 'ActionID', 'IsBlocking', 'TimeoutHours', 'OnFailure', 'Sequence'],
                world.StaffA,
            );
            AssertEqual(hooks.length, 1, '1 hook row copied');
            AssertEqual(hooks[0].Name, 'Pre-committee gate', 'hook Name copied');
            AssertEqual(hooks[0].HookPoint, 'Gate', 'hook HookPoint copied');
            AssertEqual(hooks[0].StageCode, 'In Review', 'hook StageCode copied');
            AssertEqual(hooks[0].TargetKind, 'Action', 'hook TargetKind copied');
            Assert(hooks[0].ActionID != null && UUIDsEqual(hooks[0].ActionID, actionID), 'hook ActionID copied');
            AssertEqual(Boolean(hooks[0].IsBlocking), true, 'hook IsBlocking copied');
            AssertEqual(hooks[0].TimeoutHours, 48, 'hook TimeoutHours copied');
            AssertEqual(hooks[0].OnFailure, 'Hold', 'hook OnFailure copied');
            AssertEqual(hooks[0].Sequence, 3, 'hook Sequence copied');
        },
    },
    {
        Id: 'cred-stage-plan.5',
        Name: "editing a Draft clone's plan leaves an application on the Active version on its old path",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree);
            const app = await scratchAppAtStatus(ctx, world, tree, 'In Review');

            const cloned = expectOk(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: tree.Version.ID, NewLabel: '2027' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CloneVersionToDraft',
            );
            await addStageRow(ctx, cloned.VersionID, 'Site Visit', null, world.StaffA);

            const adv = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'In Review -> Committee on Active version unaffected by Draft clone stage plan edit',
            );
            AssertEqual(adv.Status, 'Committee', 'application on Active version advances straight to Committee');
        },
    },
    {
        Id: 'cred-stage-plan.6',
        Name: 'stage rows refuse writes on an Active version',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            const existingStage = await addStageRow(ctx, tree.Version.ID, 'Team Report', null);
            await activateVersion(ctx, tree);

            const newStage = await newRecord<VersionStageEntity>(ctx, CredentialingEntity.ProgramVersionStage, world.StaffA);
            newStage.ProgramVersionID = tree.Version.ID;
            newStage.StageCode = 'Site Visit';
            await ExpectSaveRefused(newStage, 'Draft');

            const loadedStage = await LoadEntity<VersionStageEntity>(ctx, CredentialingEntity.ProgramVersionStage, existingStage.ID, world.StaffA);
            loadedStage.WindowDays = 7;
            await ExpectSaveRefused(loadedStage, 'Draft');

            const deleted = await loadedStage.Delete();
            Assert(!deleted, 'deleting stage row on Active version is refused');
            const deleteMsg = loadedStage.LatestResult?.CompleteMessage ?? '';
            Assert(deleteMsg.includes('Draft'), `expected Draft-only delete refusal, got "${deleteMsg}"`);
        },
    },
    {
        Id: 'cred-stage-plan.7',
        Name: 'an entity save inside OperationWrite that sets an illegal edge is refused by the entity',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Site Visit' }] });
            const appInfo = await scratchAppAtStatus(ctx, world, tree, 'In Review');

            let caughtMessage: string | null = null;
            try {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const app = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, sys());
                    Assert(await app.InnerLoad(CompositeKey.FromID(appInfo.ApplicationID)), 'load app inside OperationWrite');
                    app.Status = 'Committee';
                    await scope.Save(app);
                });
            } catch (err: unknown) {
                caughtMessage = err instanceof Error ? err.message : String(err);
            }
            Assert(caughtMessage != null, 'illegal edge save inside OperationWrite was refused');
            AssertEqual(
                caughtMessage,
                'An application cannot move from In Review to Committee.',
                'entity refusal sentence',
            );

            const [stored] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(appInfo.ApplicationID)}'`, ['Status'], sys());
            AssertEqual(stored?.Status, 'In Review', 'DB status stayed In Review');
        },
    },
    {
        Id: 'cred-stage-plan.8',
        Name: 'signing still moves Executive Sign-Off -> Decided',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Executive Sign-Off' }] });
            const appInfo = await scratchAppAtStatus(ctx, world, tree, 'Executive Sign-Off', {
                ClosesAt: new Date(Date.now() - DAY_MS),
            });

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const dec = await newRecord<mjBizAppsCredentialingDecisionEntity>(ctx, CredentialingEntity.Decision, sys());
                dec.ApplicationID = appInfo.ApplicationID;
                dec.Status = 'With Executive';
                dec.Outcome = 'Approved';
                dec.EffectiveDate = new Date('2026-12-01T00:00:00.000Z');
                dec.LetterText = 'Approved for stage plan signing check.';
                await scope.Save(dec);
            });

            const [decRow] = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Decision,
                `ApplicationID = '${Quote(appInfo.ApplicationID)}'`,
                ['ID'],
                sys(),
            );
            Assert(decRow != null, 'decision created');

            const signed = expectOk(
                await new SignDecisionOperation().Execute(
                    { DecisionID: decRow.ID },
                    { provider: ctx.Provider, user: world.Review.SignatoryA },
                ),
                'SignDecisionOperation',
            );
            Assert(signed.CredentialID != null, 'credential issued');

            const [stored] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(appInfo.ApplicationID)}'`, ['Status'], sys());
            AssertEqual(stored?.Status, 'Decided', 'application moved to Decided');
            const changes = await stageChangesOf(ctx, appInfo.ApplicationID);
            Assert(changes.some((c) => c.FromStatus === 'Executive Sign-Off' && c.ToStatus === 'Decided'), 'Executive Sign-Off -> Decided stage change recorded');
        },
    },
    {
        Id: 'cred-stage-plan.9',
        Name: 'withdrawal from every live stage still works',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, {
                Stages: [
                    { StageCode: 'Screening' },
                    { StageCode: 'Site Visit' },
                    { StageCode: 'Team Report' },
                    { StageCode: 'Response to Report', WindowDays: 14 },
                    { StageCode: 'Executive Sign-Off' },
                ],
            });

            const liveStages: readonly ApplicationStatus[] = [
                'Draft',
                'Submitted',
                'Screening',
                'In Review',
                'Info Requested',
                'Site Visit',
                'Team Report',
                'Response to Report',
                'Committee',
                'Executive Sign-Off',
            ];

            for (const stage of liveStages) {
                const appInfo = await scratchAppAtStatus(ctx, world, tree, stage);
                const withdrawn = expectOk(
                    await new WithdrawApplicationOperation().Execute(
                        { ApplicationID: appInfo.ApplicationID, Reason: `Withdrawn from ${stage}.` },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `WithdrawApplication from ${stage}`,
                );
                AssertEqual(withdrawn.Status, 'Withdrawn', `withdrawn from ${stage}`);
                const changes = await stageChangesOf(ctx, appInfo.ApplicationID);
                Assert(
                    changes.some((c) => c.FromStatus === stage && c.ToStatus === 'Withdrawn'),
                    `stage change recorded for ${stage} -> Withdrawn`,
                );
            }
        },
    },
    {
        Id: 'cred-stage-plan.10',
        Name: 'importing historical Decided applications still works',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const account = process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim();
            Assert(account != null && account.length > 0, 'CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT is configured');
            CredentialingServices.Register({ Store: new StorageEvidenceStore(account), Text: new WorkerTextExtractor() });

            const h = hex();
            const prefix = `IM${h.slice(0, 6).toUpperCase()}`;
            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `Stage Plan Import ${h}`,
                        ProgramType: 'Recognition',
                        SubjectType: 'Person',
                        SubjectNoun: 'professional',
                        CredentialPrefix: prefix,
                    },
                    Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
                    Sections: [
                        {
                            Number: 'R',
                            Name: 'Practice records',
                            Sequence: 1,
                            Standards: [
                                { Code: 'R.1', Statement: `Incident log (${h}).`, ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 1 },
                                { Code: 'R.2', Statement: `Safety training (${h}).`, ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 2 },
                                { Code: 'R.3', Statement: `Complaints procedure (${h}).`, ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 3 },
                            ],
                        },
                    ],
                    DocumentRequirements: [],
                },
                ctx.User,
            );
            await activateVersion(ctx, tree);

            const sample = await SampleImportBundle();
            const standards = tree.Sections.flatMap((s) => s.Standards);
            const lineage = (code: 'R.1' | 'R.2' | 'R.3'): string => {
                const std = standards.find((s) => s.Code === code);
                Assert(std != null, `standard ${code} exists`);
                return std.LineageKey;
            };
            const bundle = RetargetSample(sample, {
                Tag: h,
                Organization: world.OrgA.Name,
                Program: tree.Program.Name,
                Lineage: { 'R.1': lineage('R.1'), 'R.2': lineage('R.2'), 'R.3': lineage('R.3') },
                CredentialPrefix: prefix,
            });

            const hash = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
            const counts = await Importer.Run(
                bundle,
                ReadSampleFile,
                world.OrgA.ID,
                ctx.User,
                hash,
                {},
                `stage-plan-import-${h}.json`,
            );
            AssertEqual(counts.Outcome, 'Imported', 'historical bundle imported');
            Assert(counts.ApplicationsCreated > 0, 'historical applications created');

            const appsView = View(ctx);
            const subjectsView = `[${ctx.Provider.EntityByName(CredentialingEntity.Subject)!.SchemaName}].[${ctx.Provider.EntityByName(CredentialingEntity.Subject)!.BaseView}]`;
            const importedApps = await appsView.RunView<{ ID: string; Status: string; IsHistorical: boolean | number }>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ProgramVersionID = '${Quote(tree.Version.ID)}' AND IsHistorical = 1 AND SubjectID IN (SELECT ID FROM ${subjectsView} WHERE AccreditingOrganizationID = '${Quote(world.OrgA.ID)}')`,
                    Fields: ['ID', 'Status', 'IsHistorical'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
                sys(),
            );
            Assert(importedApps.Success && (importedApps.Results?.length ?? 0) === counts.ApplicationsCreated, 'imported historical Decided applications stored');
            for (const row of importedApps.Results ?? []) {
                AssertEqual(row.Status, 'Decided', 'imported historical application is Decided');
            }
        },
    },
    {
        Id: 'cred-stage-plan.11',
        Name: 'the docket and pipeline still list screening-off versions exactly as before',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Executive Sign-Off' }] });
            const submittedApp = await scratchAppAtStatus(ctx, world, tree, 'Submitted');
            const committeeApp = await scratchAppAtStatus(ctx, world, tree, 'Committee', {
                ClosesAt: new Date(Date.now() + 7 * DAY_MS),
            });

            const pipeline = expectOk(
                await new GetPipelineOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, ProgramID: tree.Program.ID, Page: 1 },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetPipeline',
            );
            const pipeSub = pipeline.Rows.find((r) => UUIDsEqual(r.ApplicationID, submittedApp.ApplicationID));
            Assert(pipeSub != null, 'pipeline lists Submitted app on screening-off version');
            AssertEqual(pipeSub.RequiresScreening, false, 'pipeline RequiresScreening is false');
            AssertEqual(pipeSub.RequiresExecutiveApproval, true, 'pipeline RequiresExecutiveApproval is true');
            AssertEqual(pipeSub.PrimaryAction, 'Start review', 'pipeline PrimaryAction is Start review');
            AssertEqual(PipelineRules.AdvanceTarget(pipeSub.Status, pipeSub.RequiresScreening), 'In Review', 'AdvanceTarget is In Review');

            const docket = expectOk(
                await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: world.Review.CommitteeMemberA }),
                'GetDocket',
            );
            const docketRow = docket.Applications.find((r) => UUIDsEqual(r.ApplicationID, committeeApp.ApplicationID));
            Assert(docketRow != null, 'docket lists Committee app on screening-off version');
            AssertEqual(docketRow.Status, 'Committee', 'docket status is Committee');
            Assert(docketRow.WindowSentence.includes('advances when the window closes'), `unexpected docket WindowSentence: ${docketRow.WindowSentence}`);
        },
    },
    {
        Id: 'cred-stage-plan.12',
        Name: 'SaveStagePlan writes rows and the legacy booleans',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);

            const invalid = await new SaveStagePlanOperation().Execute(
                {
                    ProgramVersionID: tree.Version.ID,
                    Stages: [{ StageCode: 'Response to Report', WindowDays: 14 }],
                    DecisionMode: 'Passive Window',
                    AIPreReviewOnSubmit: true,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!invalid.Success && invalid.ResultCode === OPERATION_REFUSED, 'invalid stage plan refused');
            AssertEqual(invalid.ErrorMessage, 'Response to Report needs the Team Report stage.', 'invalid stage plan sentence');

            const first = expectOk(
                await new SaveStagePlanOperation().Execute(
                    {
                        ProgramVersionID: tree.Version.ID,
                        Stages: [
                            { StageCode: 'Screening', WindowDays: null },
                            { StageCode: 'Site Visit', WindowDays: null },
                            { StageCode: 'Team Report', WindowDays: null },
                            { StageCode: 'Response to Report', WindowDays: 21 },
                        ],
                        DecisionMode: 'Passive Window',
                        AIPreReviewOnSubmit: false,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveStagePlan first save',
            );
            AssertEqual(first.Plan.AIPreReviewOnSubmit, false, 'returned AIPreReviewOnSubmit');
            AssertEqual(first.Plan.DecisionMode, 'Passive Window', 'returned DecisionMode');
            AssertEqual(first.Plan.Stages.length, 4, 'returned 4 stages');

            const v1 = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, world.StaffA);
            AssertEqual(Boolean(v1.RequiresScreening), true, 'RequiresScreening set to true');
            AssertEqual(Boolean(v1.RequiresExecutiveApproval), false, 'RequiresExecutiveApproval set to false');
            AssertEqual(v1.DecisionMode, 'Passive Window', 'DecisionMode stored');
            AssertEqual(Boolean(v1.AIPreReviewOnSubmit), false, 'AIPreReviewOnSubmit stored as false');

            const rows1 = await FindRows<{ StageCode: string; WindowDays: number | null }>(
                ctx,
                CredentialingEntity.ProgramVersionStage,
                `ProgramVersionID = '${Quote(tree.Version.ID)}'`,
                ['StageCode', 'WindowDays'],
                world.StaffA,
            );
            AssertEqual(rows1.length, 4, '4 ProgramVersionStage rows written');
            AssertEqual(rows1.find((r) => r.StageCode === 'Response to Report')?.WindowDays, 21, 'Response to Report WindowDays stored');

            const second = expectOk(
                await new SaveStagePlanOperation().Execute(
                    {
                        ProgramVersionID: tree.Version.ID,
                        Stages: [{ StageCode: 'Executive Sign-Off', WindowDays: null }],
                        DecisionMode: 'Passive Window',
                        AIPreReviewOnSubmit: true,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveStagePlan second save',
            );
            AssertEqual(second.Plan.Stages.length, 1, 'returned 1 stage after replacement');

            const v2 = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, world.StaffA);
            AssertEqual(Boolean(v2.RequiresScreening), false, 'RequiresScreening updated to false');
            AssertEqual(Boolean(v2.RequiresExecutiveApproval), true, 'RequiresExecutiveApproval updated to true');
            AssertEqual(Boolean(v2.AIPreReviewOnSubmit), true, 'AIPreReviewOnSubmit updated to true');

            const rows2 = await FindRows<{ StageCode: string; WindowDays: number | null }>(
                ctx,
                CredentialingEntity.ProgramVersionStage,
                `ProgramVersionID = '${Quote(tree.Version.ID)}'`,
                ['StageCode', 'WindowDays'],
                world.StaffA,
            );
            AssertEqual(rows2.length, 1, 'replaced with 1 ProgramVersionStage row');
            AssertEqual(rows2[0].StageCode, 'Executive Sign-Off', 'only Executive Sign-Off remains');
        },
    },
    {
        Id: 'cred-stage-plan.13',
        Name: 'SaveStagePlan on an Active version is refused with "Only a draft version can be changed."',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree, { Stages: [{ StageCode: 'Screening' }] });

            const res = await new SaveStagePlanOperation().Execute(
                {
                    ProgramVersionID: tree.Version.ID,
                    Stages: [{ StageCode: 'Site Visit', WindowDays: null }],
                    DecisionMode: 'Passive Window',
                    AIPreReviewOnSubmit: true,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, 'SaveStagePlan on Active version refused');
            AssertEqual(res.ErrorMessage, 'Only a draft version can be changed.', 'Active version refusal sentence');
        },
    },
    {
        Id: 'cred-stage-plan.14',
        Name: "staff-b cannot save org A's plan (Record not found.)",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);

            const res = await new SaveStagePlanOperation().Execute(
                {
                    ProgramVersionID: tree.Version.ID,
                    Stages: [{ StageCode: 'Site Visit', WindowDays: null }],
                    DecisionMode: 'Passive Window',
                    AIPreReviewOnSubmit: true,
                },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, 'staff-b SaveStagePlan on org A refused');
            AssertEqual(res.ErrorMessage, 'Record not found.', 'cross-org refusal sentence');
        },
    },
    {
        Id: 'cred-stage-plan.15',
        Name: 'a direct save of DecisionMode on an Active version is refused by VersionSettingsRules',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchDraftTree(ctx, world);
            await activateVersion(ctx, tree);

            const activeMode = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, world.StaffA);
            activeMode.DecisionMode = 'Panel Vote';
            await ExpectSaveRefused(
                activeMode,
                'DecisionMode can only be changed on a Draft version. It defines what a review means for applications already in progress.',
            );

            const activePreReview = await LoadEntity<VersionEntity>(ctx, CredentialingEntity.ProgramVersion, tree.Version.ID, world.StaffA);
            activePreReview.AIPreReviewOnSubmit = false;
            await ExpectSaveRefused(
                activePreReview,
                'AIPreReviewOnSubmit can only be changed on a Draft version. It defines what a review means for applications already in progress.',
            );
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
