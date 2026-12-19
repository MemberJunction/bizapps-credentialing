/**
 * `cred-hooks` — server-transport checks for layering plan Task 6 (`CRD-36 - Hooks`):
 * `HookRunAccess` authorization on live `Running` hook runs, `Credentialing: Get Hook Context`
 * anonymity and credential-only runs, `Credentialing: Record Check Result` check writes and check
 * replacement without changing `HookRun.Status`, `Credentialing: Post Observation` Internal/proposed
 * agent observations, and verifying the Flow agent execution principal. Two checks run the real
 * MJAPI dispatcher end to end: a Gate whose agent outlives its step timeout (`cred-hooks.37`), and
 * a deterministic Flow agent that reads `HookRunID` from its payload (`cred-hooks.38`).
 */
import { randomUUID } from 'node:crypto';
import type { ActionParam, ActionResult } from '@memberjunction/actions-base';
import { ActionEngineServer } from '@memberjunction/actions';
import { AgentRunner } from '@memberjunction/ai-agents';
import { AIEngine } from '@memberjunction/aiengine';
import {
    GetTaskGraphSubmitter,
    RegisterTaskGraphSubmitter,
    TaskGraphSubmitter,
    TaskNode,
    type TaskGraphSpec,
    type TaskGraphSubmitOutcome,
    type TaskGraphSubmitRequest,
} from '@memberjunction/ai-core-plus';
import type { MJAIAgentEntityExtended } from '@memberjunction/ai-core-plus';
import { CompositeKey, RunView, type BaseEntity, type UserInfo } from '@memberjunction/core';
import {
    WorkflowSaveOperation,
    type MJActionEntity,
    type MJAIAgentStepEntity,
    type MJAIAgentStepPathEntity,
    type MJFileEntity,
} from '@memberjunction/core-entities';
import { GraphQLDataProvider, GraphQLProviderConfigData } from '@memberjunction/graphql-dataprovider';
import { GetGlobalObjectStore, UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    CREDENTIALING_AUTOMATION_USER_EMAIL,
    CREDENTIALING_INTERNAL_ACTION_NAMES,
    CREDENTIALING_REVIEWER_ROLE,
    CompleteStaffTaskOperation,
    CreateProgramOperation,
    CredentialingEntity,
    DeleteHookOperation,
    EndHookRunOperation,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    ListHookTargetsOperation,
    NOT_FOUND_REASON,
    OverrideCheckOperation,
    RequestInformationOperation,
    ResumeReviewOperation,
    ReviewerLabels,
    RunStageHooksOperation,
    STALE_RECORD_REASON,
    SaveDecisionOperation,
    SaveHookOperation,
    SaveStagePlanOperation,
    SendToExecutiveOperation,
    SignDecisionOperation,
    SubmitApplicationOperation,
    WithdrawApplicationOperation,
    AdvanceApplicationOperation,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    CommitteeWindow,
    HookGraphs,
    HookRunAccess,
    HookRuns,
    HookTriggers,
    OperationWrite,
    OverrideCheckServerOperation,
    PipelineSeams,
    RenewalSweep,
    StaffTasks,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationCheckEntity,
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewAssignmentSectionEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStaffTaskEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CountRows, FindRows, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import {
    APPLICANT_ROLE,
    GetOrLoadWorld,
    EnsureUser,
} from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type VersionHookEntity = mjBizAppsCredentialingProgramVersionHookEntity;
type HookRunEntity = mjBizAppsCredentialingHookRunEntity;
type ApplicationCheckEntity = mjBizAppsCredentialingApplicationCheckEntity;
type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;

const DAY_MS = 86_400_000;
const ACTION_GET_CONTEXT = 'Credentialing: Get Hook Context';
const ACTION_RECORD_CHECK = 'Credentialing: Record Check Result';
const ACTION_POST_OBSERVATION = 'Credentialing: Post Observation';
const ACTION_START_HOOKS = 'Credentialing: Start Hooks';
const ACTION_FINISH_HOOK = 'Credentialing: Finish Hook Run';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-hooks checks');
}

async function automationCaller(ctx: IntegrationCheckContext): Promise<UserInfo> {
    return LoadUserInfo(ctx, CREDENTIALING_AUTOMATION_USER_EMAIL);
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo = sys()): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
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

function outputParam(result: ActionResult, name: string): unknown {
    const found = (result.Params ?? []).find((p) => p.Name.toLowerCase() === name.toLowerCase());
    return found?.Value;
}

async function scratchHookTree(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    hookOpts?: {
        Name?: string;
        HookPoint?: VersionHookEntity['HookPoint'];
        StageCode?: VersionHookEntity['StageCode'];
        IsBlocking?: boolean;
        TimeoutHours?: number | null;
        OnFailure?: VersionHookEntity['OnFailure'];
        TargetKind?: 'Action' | 'Agent';
        ActionName?: string;
        ActionID?: string | null;
        AgentID?: string | null;
        RequiresExecutiveApproval?: boolean;
        ExtraHooks?: Array<{
            Name: string;
            HookPoint: VersionHookEntity['HookPoint'];
            StageCode?: VersionHookEntity['StageCode'];
            IsBlocking?: boolean;
            OnFailure?: VersionHookEntity['OnFailure'];
            ActionName?: string;
            Sequence?: number;
        }>;
    },
): Promise<{ Tree: ProgramTree; Hook: VersionHookEntity }> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Hook Check Program ${h}`,
                ProgramType: 'Certification',
                SubjectType: 'Person',
                SubjectNoun: 'professional',
                CredentialPrefix: `HK${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: world.CommitteeA.ID,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Verification',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Hook check standard 1.1 (${h}).`,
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

    const resolveActionID = async (actionName?: string): Promise<string> => {
        await ActionEngineServer.Instance.Config(false, sys(), ctx.Provider);
        const wanted = actionName ?? ACTION_RECORD_CHECK;
        const action = ActionEngineServer.Instance.GetActionByName(wanted);
        Assert(action != null, `${wanted} metadata exists`);
        return action.ID;
    };

    const targetKind = hookOpts?.TargetKind ?? 'Action';
    let actionID: string | null = hookOpts?.ActionID ?? null;
    if (targetKind === 'Action' && actionID == null) {
        actionID = await resolveActionID(hookOpts?.ActionName);
    }

    const hook = await newRecord<VersionHookEntity>(ctx, CredentialingEntity.ProgramVersionHook, ctx.User);
    hook.ProgramVersionID = tree.Version.ID;
    hook.Name = hookOpts?.Name ?? `Hook Check ${h}`;
    hook.HookPoint = hookOpts?.HookPoint ?? 'Gate';
    hook.StageCode = hook.HookPoint === 'On Enter' || hook.HookPoint === 'Gate' ? (hookOpts?.StageCode ?? 'In Review') : null;
    hook.TargetKind = targetKind;
    hook.ActionID = targetKind === 'Action' ? actionID : null;
    hook.AgentID = targetKind === 'Agent' ? (hookOpts?.AgentID ?? null) : null;
    hook.IsBlocking = hook.HookPoint === 'Gate' ? (hookOpts?.IsBlocking ?? true) : false;
    hook.TimeoutHours = hook.HookPoint === 'Gate' ? (hookOpts?.TimeoutHours ?? 24) : null;
    hook.OnFailure = hookOpts?.OnFailure ?? 'Hold';
    hook.Sequence = 1;
    // A hook is written only inside an operation's write scope (ProgramVersionHookEntityServer).
    await OperationWrite.Run(ctx.Provider, (scope) => scope.Save(hook));

    let seq = 2;
    for (const extra of hookOpts?.ExtraHooks ?? []) {
        const eh = await newRecord<VersionHookEntity>(ctx, CredentialingEntity.ProgramVersionHook, ctx.User);
        eh.ProgramVersionID = tree.Version.ID;
        eh.Name = extra.Name;
        eh.HookPoint = extra.HookPoint;
        eh.StageCode = extra.HookPoint === 'On Enter' || extra.HookPoint === 'Gate' ? (extra.StageCode ?? 'In Review') : null;
        eh.TargetKind = 'Action';
        eh.ActionID = await resolveActionID(extra.ActionName);
        eh.AgentID = null;
        eh.IsBlocking = extra.HookPoint === 'Gate' ? (extra.IsBlocking ?? true) : false;
        eh.TimeoutHours = extra.HookPoint === 'Gate' ? 24 : null;
        eh.OnFailure = extra.OnFailure ?? 'Hold';
        eh.Sequence = extra.Sequence ?? seq++;
        await OperationWrite.Run(ctx.Provider, (scope) => scope.Save(eh));
    }

    tree.Version.RequiresScreening = false;
    tree.Version.RequiresExecutiveApproval = hookOpts?.RequiresExecutiveApproval ?? false;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating scratch hook ProgramVersion');

    return { Tree: tree, Hook: hook };
}

async function scratchApplication(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tree: ProgramTree,
    status: ApplicationStatus = 'In Review',
    opts?: { WithDocumentText?: string },
): Promise<{ SubjectID: string; ApplicationID: string; Applicant: UserInfo; EvidenceDocumentID: string | null }> {
    const h = hex();
    const applicant = await EnsureUser(ctx, `hk.app.${h}@example.test`, `HookApp${h}`, [APPLICANT_ROLE], 'HookCheck');
    let subjectID = '';
    let applicationID = '';
    let evidenceDocumentID: string | null = null;
    const system = sys();

    let fileID: string | null = null;
    if (opts?.WithDocumentText != null) {
        const providers = await FindRows<{ ID: string }>(ctx, 'MJ: File Storage Providers', `Name = 'External URL'`, ['ID'], system);
        Assert(providers.length > 0, 'External URL storage provider exists');
        const file = await newRecord<MJFileEntity>(ctx, 'MJ: Files', system);
        file.Name = `hook-evidence-${h}.pdf`;
        file.ContentType = 'application/pdf';
        file.ProviderID = providers[0].ID;
        file.ProviderKey = `credentialing-evidence/hook-test/${h}/hook-evidence.pdf`;
        file.Status = 'Uploaded';
        await RequireSave(file, 'hook check file');
        fileID = file.ID;
    }

    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Hook Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = world.StaffA.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = status;
        app.Kind = 'Initial';
        app.SubmittedAt = status === 'Draft' ? null : new Date(Date.now() - 2 * DAY_MS);
        app.StageEnteredAt = status === 'Draft' ? null : new Date(Date.now() - DAY_MS);
        await scope.Save(app);
        applicationID = app.ID;

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.Status = 'Confirmed';
            resp.ResponseText = `Confirmed answer ${h} for ${std.Code}.`;
            resp.SelfAssessment = 'Met';
            resp.AuthorType = 'Human';
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);
        }

        if (opts?.WithDocumentText != null && fileID != null) {
            const doc = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, system);
            doc.SubjectID = subject.ID;
            doc.FileID = fileID;
            doc.FileName = `hook-evidence-${h}.pdf`;
            doc.ContentType = 'application/pdf';
            doc.SizeBytes = opts.WithDocumentText.length;
            doc.ContentHash = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
            doc.UploadedByUserID = applicant.ID;
            doc.UploadedAt = new Date();
            doc.TextStatus = 'Extracted';
            doc.ReadingStatus = 'Complete';
            doc.Status = 'Current';
            doc.ExtractedText = opts.WithDocumentText;
            await scope.Save(doc);
            evidenceDocumentID = doc.ID;

            const appDoc = await newRecord<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, system);
            appDoc.ApplicationID = app.ID;
            appDoc.SubjectID = subject.ID;
            appDoc.EvidenceDocumentID = doc.ID;
            appDoc.FrozenAt = new Date();
            await scope.Save(appDoc);
        }
    });

    return { SubjectID: subjectID, ApplicationID: applicationID, Applicant: applicant, EvidenceDocumentID: evidenceDocumentID };
}

async function createHookRun(
    ctx: IntegrationCheckContext,
    input: {
        HookID: string;
        SubjectID: string;
        ApplicationID?: string | null;
        CredentialID?: string | null;
        CycleID?: string | null;
        Status?: HookRunEntity['Status'];
    },
): Promise<HookRunEntity> {
    const system = sys();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const run = await newRecord<HookRunEntity>(ctx, CredentialingEntity.HookRun, system);
        run.ProgramVersionHookID = input.HookID;
        run.SubjectID = input.SubjectID;
        run.ApplicationID = input.ApplicationID ?? null;
        run.CredentialID = input.CredentialID ?? null;
        run.CycleID = input.CycleID ?? null;
        run.TriggerKey = `test:${randomUUID()}`;
        run.Status = input.Status ?? 'Running';
        run.StartedAt = new Date();
        run.FinishedAt = run.Status === 'Running' ? null : new Date();
        await scope.Save(run);
        return run;
    });
}

async function checksForRun(ctx: IntegrationCheckContext, hookRunID: string): Promise<ApplicationCheckEntity[]> {
    return FindRows<ApplicationCheckEntity>(
        ctx,
        CredentialingEntity.ApplicationCheck,
        `HookRunID = '${Quote(hookRunID)}'`,
        ['ID', 'ApplicationID', 'SubjectID', 'ProgramVersionHookID', 'HookRunID', 'StageCode', 'Name', 'Result', 'Summary', 'EvidenceDocumentID', 'IsCurrent'],
        sys(),
    );
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-hooks.1',
        Name: 'Record Check Result refuses a run that is not Running',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world);
            const app = await scratchApplication(ctx, world, Tree);

            for (const status of ['Complete', 'Failed'] as const) {
                const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: status });
                const res = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                    HookRunID: run.ID,
                    Result: 'Passed',
                    Summary: `Run is ${status}.`,
                });
                Assert(!res.Success, `${status} run must be refused`);
                Assert((res.Message ?? '').includes(NOT_FOUND_REASON), `expected '${NOT_FOUND_REASON}', got '${res.Message ?? ''}'`);
                AssertEqual((await checksForRun(ctx, run.ID)).length, 0, `no check written for ${status} run`);
            }
        },
    },
    {
        Id: 'cred-hooks.2',
        Name: 'Record Check Result refuses a run naming another application',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world);
            const appA = await scratchApplication(ctx, world, Tree);
            const appB = await scratchApplication(ctx, world, Tree);
            const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: appA.SubjectID, ApplicationID: appA.ApplicationID, Status: 'Running' });

            let guardMessage = '';
            try {
                await HookRunAccess.RequireRunning(run.ID, appB.ApplicationID, ctx.Provider, auto);
            } catch (err: unknown) {
                guardMessage = err instanceof Error ? err.message : String(err);
            }
            Assert(guardMessage.includes(NOT_FOUND_REASON), `HookRunAccess refused wrong app with '${guardMessage}'`);

            const res = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run.ID,
                ApplicationID: appB.ApplicationID,
                Result: 'Passed',
                Summary: 'Wrong app.',
            });
            Assert(!res.Success, 'Record Check Result refuses wrong application');
            Assert((res.Message ?? '').includes(NOT_FOUND_REASON), `expected '${NOT_FOUND_REASON}', got '${res.Message ?? ''}'`);
            AssertEqual((await checksForRun(ctx, run.ID)).length, 0, 'no check written for wrong application');
        },
    },
    {
        Id: 'cred-hooks.3',
        Name: 'Record Check Result refuses a caller without the automation role even with a valid run',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world);
            const app = await scratchApplication(ctx, world, Tree);
            const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });

            for (const [label, caller] of [
                ['StaffA', world.StaffA],
                ['ApplicantA', world.ApplicantA],
                ['System', sys()],
            ] as const) {
                const res = await runAction(ctx, ACTION_RECORD_CHECK, caller, {
                    HookRunID: run.ID,
                    Result: 'Passed',
                    Summary: `Called by ${label}.`,
                });
                Assert(!res.Success, `${label} must be refused without automation role`);
                Assert((res.Message ?? '').includes(NOT_FOUND_REASON), `${label}: expected '${NOT_FOUND_REASON}', got '${res.Message ?? ''}'`);
            }
            AssertEqual((await checksForRun(ctx, run.ID)).length, 0, 'no check written by unauthorized callers');
        },
    },
    {
        Id: 'cred-hooks.4',
        Name: 'Record Check Result refuses a Superseded run',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world);
            const app = await scratchApplication(ctx, world, Tree);
            const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Superseded' });

            const res = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run.ID,
                Result: 'Passed',
                Summary: 'Late result.',
            });
            Assert(!res.Success, 'Superseded run is refused');
            Assert((res.Message ?? '').includes(NOT_FOUND_REASON), `expected '${NOT_FOUND_REASON}', got '${res.Message ?? ''}'`);
            AssertEqual((await checksForRun(ctx, run.ID)).length, 0, 'no check written for Superseded run');
        },
    },
    {
        Id: 'cred-hooks.5',
        Name: 'Record Check Result writes the check and leaves the run Running',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, { Name: 'License Registry Check' });
            const app = await scratchApplication(ctx, world, Tree, 'In Review', {
                WithDocumentText: 'Active License #998877 verified.',
            });

            const firstRun = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });
            const firstRes = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: firstRun.ID,
                Result: 'Needs Review',
                Summary: 'Initial check pending confirmation.',
            });
            Assert(firstRes.Success, `first check succeeded: ${firstRes.Message ?? ''}`);

            const secondRun = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });
            const secondRes = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: secondRun.ID,
                Result: 'Passed',
                Summary: 'License verified.',
                EvidenceDocumentID: app.EvidenceDocumentID,
            });
            Assert(secondRes.Success, `second check succeeded: ${secondRes.Message ?? ''}`);

            const firstChecks = await checksForRun(ctx, firstRun.ID);
            AssertEqual(firstChecks.length, 1, 'first run check stored');
            AssertEqual(Boolean(firstChecks[0].IsCurrent), false, 'prior check marked not current');

            const secondChecks = await checksForRun(ctx, secondRun.ID);
            AssertEqual(secondChecks.length, 1, 'second run check stored');
            AssertEqual(secondChecks[0].Result, 'Passed', 'Result stored');
            AssertEqual(secondChecks[0].Summary, 'License verified.', 'Summary stored');
            AssertEqual(secondChecks[0].StageCode, 'In Review', 'StageCode stored');
            AssertEqual(secondChecks[0].Name, 'License Registry Check', 'Name stored');
            AssertEqual(Boolean(secondChecks[0].IsCurrent), true, 'new check is current');
            Assert(secondChecks[0].EvidenceDocumentID != null && UUIDsEqual(secondChecks[0].EvidenceDocumentID, app.EvidenceDocumentID), 'EvidenceDocumentID stored');

            const reloadedRun = await ctx.Provider.GetEntityObject<HookRunEntity>(CredentialingEntity.HookRun, sys());
            Assert(await reloadedRun.InnerLoad(CompositeKey.FromID(secondRun.ID)), 'reload second run');
            AssertEqual(reloadedRun.Status, 'Running', 'HookRun remains Running after Record Check Result');
            AssertEqual(reloadedRun.FinishedAt, null, 'HookRun.FinishedAt remains null');
        },
    },
    {
        Id: 'cred-hooks.6',
        Name: 'an agent can record a result and then post an observation in the same run',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, { Name: 'Background Screening Hook' });
            const app = await scratchApplication(ctx, world, Tree);
            const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });

            const checkRes = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run.ID,
                Result: 'Needs Review',
                Summary: 'Flagged item requires reviewer attention.',
            });
            Assert(checkRes.Success, `Record Check Result succeeded: ${checkRes.Message ?? ''}`);

            const obsRes = await runAction(ctx, ACTION_POST_OBSERVATION, auto, {
                HookRunID: run.ID,
                StandardCode: '1.1',
                ObservationType: 'Flag',
                Severity: 'Medium',
                Body: 'External check returned a discrepancy to verify.',
            });
            Assert(obsRes.Success, `Post Observation succeeded in same run: ${obsRes.Message ?? ''}`);

            const checksWritten = await checksForRun(ctx, run.ID);
            AssertEqual(checksWritten.length, 1, 'check present');
            const obsWritten = await FindRows<ReviewObservationEntity>(
                ctx,
                CredentialingEntity.ReviewObservation,
                `ApplicationID = '${Quote(app.ApplicationID)}' AND AgentName = 'Background Screening Hook'`,
                ['ID', 'Body', 'Lane', 'Status'],
                sys(),
            );
            AssertEqual(obsWritten.length, 1, 'observation written in same run');
            AssertEqual(obsWritten[0].Body, 'External check returned a discrepancy to verify.', 'observation body');
        },
    },
    {
        Id: 'cred-hooks.7',
        Name: 'a run with no application can read its credential context but not record a check',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, { HookPoint: 'On Issued', StageCode: null });
            const h = hex();
            const system = sys();

            let subjectID = '';
            let credentialID = '';
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
                subject.AccreditingOrganizationID = world.OrgA.ID;
                subject.SubjectType = 'Person';
                subject.DisplayName = `Cred Only Subject ${h}`;
                subject.PrimaryEmail = `cred.only.${h}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);
                subjectID = subject.ID;

                const cred = await newRecord<mjBizAppsCredentialingCredentialEntity>(ctx, CredentialingEntity.Credential, system);
                cred.SubjectID = subject.ID;
                cred.ProgramID = Tree.Program.ID;
                cred.IssuingApplicationID = null;
                cred.CredentialNumber = `EXT-${h.toUpperCase()}-00001`;
                cred.SequenceNumber = 1;
                cred.VersionLabel = Tree.Version.Label;
                cred.Status = 'Active';
                cred.IssuedOn = new Date('2026-01-01T00:00:00.000Z');
                cred.ExpiresOn = new Date('2028-01-01T00:00:00.000Z');
                cred.IssuingSource = 'Import';
                await scope.Save(cred);
                credentialID = cred.ID;
            });

            const run = await createHookRun(ctx, {
                HookID: Hook.ID,
                SubjectID: subjectID,
                ApplicationID: null,
                CredentialID: credentialID,
                Status: 'Running',
            });

            const ctxRes = await runAction(ctx, ACTION_GET_CONTEXT, auto, { HookRunID: run.ID });
            Assert(ctxRes.Success, `Get Hook Context succeeded on credential-only run: ${ctxRes.Message ?? ''}`);
            const rawContext = outputParam(ctxRes, 'Context');
            if (typeof rawContext !== 'string' || rawContext.length === 0) {
                throw new Error('Context output param was not returned as a JSON string.');
            }
            const parsed = JSON.parse(rawContext) as {
                ApplicationID: string | null;
                SubjectID: string;
                SubjectName: string;
                ProgramName: string;
                Credential?: { CredentialNumber: string; Status: string } | null;
                Answers: unknown[];
            };
            AssertEqual(parsed.ApplicationID, null, 'ApplicationID is null');
            Assert(UUIDsEqual(parsed.SubjectID, subjectID), 'SubjectID matches');
            AssertEqual(parsed.SubjectName, `Cred Only Subject ${h}`, 'SubjectName matches');
            AssertEqual(parsed.ProgramName, Tree.Program.Name, 'ProgramName matches');
            AssertEqual(parsed.Credential?.CredentialNumber, `EXT-${h.toUpperCase()}-00001`, 'CredentialNumber returned');
            AssertEqual(parsed.Answers.length, 0, 'Answers empty');

            const checkRes = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run.ID,
                Result: 'Passed',
                Summary: 'Should refuse.',
            });
            Assert(!checkRes.Success, 'Record Check Result refused for non-application run');
            Assert(
                (checkRes.Message ?? '').includes('This automation is not about an application.'),
                `expected 'This automation is not about an application.', got '${checkRes.Message ?? ''}'`,
            );

            const obsRes = await runAction(ctx, ACTION_POST_OBSERVATION, auto, {
                HookRunID: run.ID,
                StandardCode: '1.1',
                ObservationType: 'Comment',
                Severity: 'Low',
                Body: 'Should refuse.',
            });
            Assert(!obsRes.Success, 'Post Observation refused for non-application run');
            Assert(
                (obsRes.Message ?? '').includes('This automation is not about an application.'),
                `expected 'This automation is not about an application.', got '${obsRes.Message ?? ''}'`,
            );
        },
    },
    {
        Id: 'cred-hooks.8',
        Name: 'Get Hook Context never contains a reviewer, committee or staff name or email',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world);
            const app = await scratchApplication(ctx, world, Tree);
            const h = hex();
            const reviewer = await EnsureUser(ctx, `hk.rev.${h}@example.test`, `SecretReviewer${h}`, [CREDENTIALING_REVIEWER_ROLE], 'HookCheck');
            const system = sys();

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const assign = await newRecord<mjBizAppsCredentialingReviewAssignmentEntity>(ctx, CredentialingEntity.ReviewAssignment, system);
                assign.ApplicationID = app.ApplicationID;
                assign.SubjectID = app.SubjectID;
                assign.ReviewerUserID = reviewer.ID;
                assign.AssignedByUserID = world.StaffA.ID;
                assign.ReviewerNumber = 1;
                assign.Status = 'Assigned';
                await scope.Save(assign);

                const assignSec = await newRecord<mjBizAppsCredentialingReviewAssignmentSectionEntity>(ctx, CredentialingEntity.ReviewAssignmentSection, system);
                assignSec.ReviewAssignmentID = assign.ID;
                assignSec.SubjectID = app.SubjectID;
                assignSec.SectionID = Tree.Sections[0].Section.ID;
                await scope.Save(assignSec);
            });

            const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });
            const ctxRes = await runAction(ctx, ACTION_GET_CONTEXT, auto, { HookRunID: run.ID });
            Assert(ctxRes.Success, `Get Hook Context succeeded: ${ctxRes.Message ?? ''}`);
            const rawContext = outputParam(ctxRes, 'Context');
            if (typeof rawContext !== 'string' || rawContext.length === 0) {
                throw new Error('Context output param was not returned as a JSON string.');
            }
            const parsed = JSON.parse(rawContext) as {
                ApplicationID: string;
                SubjectID: string;
                SubjectName: string;
                SubjectType: string;
                ProgramName: string;
                ProgramType: string;
                VersionLabel: string;
                Kind: string;
                StageCode: string;
                Answers: Array<{ StandardCode: string; StandardText: string; ResponseText: string | null }>;
            };

            Assert(UUIDsEqual(parsed.ApplicationID, app.ApplicationID), 'ApplicationID matches');
            Assert(UUIDsEqual(parsed.SubjectID, app.SubjectID), 'SubjectID matches');
            AssertEqual(parsed.ProgramName, Tree.Program.Name, 'ProgramName matches');
            AssertEqual(parsed.ProgramType, Tree.Program.ProgramType, 'ProgramType matches');
            AssertEqual(parsed.VersionLabel, Tree.Version.Label, 'VersionLabel matches');
            AssertEqual(parsed.Kind, 'Initial', 'Kind matches');
            AssertEqual(parsed.StageCode, 'In Review', 'StageCode matches');
            AssertEqual(parsed.Answers.length, 1, '1 confirmed answer returned');
            AssertEqual(parsed.Answers[0].StandardCode, '1.1', 'StandardCode returned');
            Assert(parsed.Answers[0].ResponseText != null && parsed.Answers[0].ResponseText.includes('Confirmed answer'), 'ResponseText returned');

            const needles = [
                reviewer.ID,
                reviewer.Email,
                reviewer.Name,
                world.StaffA.ID,
                world.StaffA.Email,
                world.StaffA.Name,
                world.Review.CommitteeMemberA.ID,
                world.Review.CommitteeMemberA.Email,
                world.Review.CommitteeMemberA.Name,
            ];
            const hits = ReviewerLabels.Scan(parsed, needles);
            AssertEqual(hits.length, 0, `no reviewer/committee/staff identity in HookContext: ${hits.join(', ')}`);
        },
    },
    {
        Id: 'cred-hooks.9',
        Name: "Post Observation lands Internal and proposed with the hook's name",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, { Name: 'Document Consistency Hook' });
            const quote = 'The applicant holds an active state license through December 2027.';
            const app = await scratchApplication(ctx, world, Tree, 'In Review', {
                WithDocumentText: `Verification packet.\n${quote}\nEnd of packet.`,
            });
            const run = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });

            const res = await runAction(ctx, ACTION_POST_OBSERVATION, auto, {
                HookRunID: run.ID,
                StandardCode: '1.1',
                ObservationType: 'Recommendation',
                Severity: 'Low',
                Body: 'Confirm renewal date matches state roster.',
                Excerpt: quote,
            });
            Assert(res.Success, `Post Observation succeeded: ${res.Message ?? ''}`);

            const rows = await FindRows<ReviewObservationEntity>(
                ctx,
                CredentialingEntity.ReviewObservation,
                `ApplicationID = '${Quote(app.ApplicationID)}' AND AgentName = 'Document Consistency Hook'`,
                [
                    'ID',
                    'AuthorType',
                    'AuthorUserID',
                    'AgentName',
                    'ObservationType',
                    'Severity',
                    'Lane',
                    'Status',
                    'Body',
                    'Excerpt',
                    'EvidenceDocumentID',
                    'StartOffset',
                    'EndOffset',
                    'IsBoardAction',
                    'IsAutomatedResult',
                    'IsImported',
                    'IsSuperseded',
                ],
                sys(),
            );
            AssertEqual(rows.length, 1, '1 observation written');
            const row = rows[0];
            AssertEqual(row.AuthorType, 'Agent', 'AuthorType is Agent');
            AssertEqual(row.AuthorUserID, null, 'AuthorUserID is null');
            AssertEqual(row.AgentName, 'Document Consistency Hook', 'AgentName is hook Name');
            AssertEqual(row.ObservationType, 'Recommendation', 'ObservationType stored');
            AssertEqual(row.Severity, 'Low', 'Severity stored');
            AssertEqual(row.Lane, 'Internal', 'Lane is Internal');
            AssertEqual(row.Status, 'Open', 'Status is Open (proposed)');
            AssertEqual(row.Body, 'Confirm renewal date matches state roster.', 'Body stored');
            AssertEqual(row.Excerpt, quote, 'Excerpt located and stored');
            Assert(row.EvidenceDocumentID != null && UUIDsEqual(row.EvidenceDocumentID, app.EvidenceDocumentID), 'EvidenceDocumentID located');
            Assert(row.StartOffset != null && row.EndOffset != null && row.EndOffset > row.StartOffset, 'offsets recorded');
            AssertEqual(Boolean(row.IsBoardAction), false, 'IsBoardAction false');
            AssertEqual(Boolean(row.IsAutomatedResult), false, 'IsAutomatedResult false');
            AssertEqual(Boolean(row.IsImported), false, 'IsImported false');
            AssertEqual(Boolean(row.IsSuperseded), false, 'IsSuperseded false');
        },
    },
    {
        Id: 'cred-hooks.10',
        Name: 'Spike: Flow agent runs as the automation user and records its UserID in ActionExecutionLog',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const system = sys();

            await AIEngine.Instance.Config(false, system, ctx.Provider);
            await ActionEngineServer.Instance.Config(false, system, ctx.Provider);

            const flowType = AIEngine.Instance.AgentTypes.find((t) => t.Name === 'Flow');
            Assert(flowType != null, 'Flow agent type exists');
            const recordAction = ActionEngineServer.Instance.GetActionByName(ACTION_RECORD_CHECK);
            Assert(recordAction != null, `${ACTION_RECORD_CHECK} action exists`);

            const h = hex();
            const agent = await ctx.Provider.GetEntityObject<MJAIAgentEntityExtended>('MJ: AI Agents', system);
            agent.NewRecord();
            agent.Name = `Hook Spike Flow Agent ${h}`;
            agent.TypeID = flowType.ID;
            agent.ExecutionMode = 'Sequential';
            agent.Status = 'Active';
            Assert(await agent.Save(), `save scratch Flow agent: ${agent.LatestResult?.CompleteMessage ?? ''}`);

            const step = await ctx.Provider.GetEntityObject<MJAIAgentStepEntity>('MJ: AI Agent Steps', system);
            step.NewRecord();
            step.AgentID = agent.ID;
            step.Name = 'Record Check';
            step.StepType = 'Action';
            step.ActionID = recordAction.ID;
            step.StartingStep = true;
            step.Status = 'Active';
            step.ActionInputMapping = JSON.stringify({
                HookRunID: 'payload.hookRunId',
                Result: 'payload.result',
                Summary: 'payload.summary',
            });
            Assert(await step.Save(), `save scratch Flow agent step: ${step.LatestResult?.CompleteMessage ?? ''}`);

            // Link the scratch agent to an Active ProgramVersionHook so the Credentialing Automation role's
            // row-level security filter on MJ: AI Agents admits it if AIEngine reloads as automationUser.
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Spike Flow Hook ${h}`,
                TargetKind: 'Agent',
                AgentID: agent.ID,
            });
            const app = await scratchApplication(ctx, world, Tree);
            const run = await createHookRun(ctx, {
                HookID: Hook.ID,
                SubjectID: app.SubjectID,
                ApplicationID: app.ApplicationID,
                Status: 'Running',
            });

            await AIEngine.Instance.Config(true, system, ctx.Provider);

            const runner = new AgentRunner(ctx.Provider);
            const agentResult = await runner.RunAgent({
                agent,
                contextUser: auto,
                provider: ctx.Provider,
                conversationMessages: [],
                payload: {
                    hookRunId: run.ID,
                    result: 'Passed',
                    summary: 'Recorded by Flow agent spike.',
                },
                agentTypeParams: { executionMode: 'inRun' },
            });
            Assert(agentResult.success, `Flow agent run succeeded: ${agentResult.agentRun?.ErrorMessage ?? ''}`);

            const checksWritten = await checksForRun(ctx, run.ID);
            AssertEqual(checksWritten.length, 1, 'Flow agent recorded ApplicationCheck');
            AssertEqual(checksWritten[0].Result, 'Passed', 'Flow agent check Result is Passed');

            // ActionEngineServer writes ActionExecutionLog asynchronously via _logQueue; wait briefly for persistence.
            let logs: Array<{ ID: string; UserID: string; ActionID: string; ResultCode: string | null }> = [];
            for (let attempt = 0; attempt < 20; attempt++) {
                logs = await FindRows<{ ID: string; UserID: string; ActionID: string; ResultCode: string | null }>(
                    ctx,
                    'MJ: Action Execution Logs',
                    `ActionID = '${Quote(recordAction.ID)}' AND Params LIKE '%${Quote(run.ID)}%'`,
                    ['ID', 'UserID', 'ActionID', 'ResultCode'],
                    system,
                );
                if (logs.length > 0 && logs[0].ResultCode != null) {
                    break;
                }
                await new Promise((r) => setTimeout(r, 100));
            }
            Assert(logs.length > 0, 'ActionExecutionLog row was written for the Flow agent Action step');
            Assert(UUIDsEqual(logs[0].UserID, auto.ID), `ActionExecutionLog.UserID (${logs[0].UserID}) equals automationUser.ID (${auto.ID})`);

            // Clean up scratch agent rows (step path, step, run, hook references kept or cleaned).
            const steps = await FindRows<{ ID: string }>('ctx' as never, 'MJ: AI Agent Steps', `AgentID = '${Quote(agent.ID)}'`, ['ID'], system).catch(() => []);
            void steps;
            const paths = await FindRows<MJAIAgentStepPathEntity>(ctx, 'MJ: AI Agent Step Paths', `OriginStepID = '${Quote(step.ID)}' OR DestinationStepID = '${Quote(step.ID)}'`, ['ID'], system);
            for (const p of paths) {
                const pe = await ctx.Provider.GetEntityObject<MJAIAgentStepPathEntity>('MJ: AI Agent Step Paths', system);
                if (await pe.InnerLoad(CompositeKey.FromID(p.ID))) {
                    await pe.Delete();
                }
            }
        },
    },
    {
        Id: 'cred-hooks.11',
        Name: 'HookTriggers.Enqueue inside a rolled-back operation leaves no MJ: Tasks row',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const syntheticRecordID = randomUUID();
            let threw = false;
            try {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    await HookTriggers.Enqueue(scope, {
                        TriggerEntity: 'Application Stage Changes',
                        RecordID: syntheticRecordID,
                        Point: 'On Enter',
                    });
                    throw new Error('deliberate rollback');
                });
            } catch (err: unknown) {
                threw = err instanceof Error && err.message.includes('deliberate rollback');
            }
            Assert(threw, 'operation threw and rolled back');

            const tasks = await FindRows<{ ID: string; Name: string }>(
                ctx,
                'MJ: Tasks',
                `Name LIKE '%${Quote(syntheticRecordID)}%'`,
                ['ID', 'Name'],
                sys(),
            );
            AssertEqual(tasks.length, 0, 'rolled-back HookTriggers.Enqueue leaves zero MJ: Tasks rows');
        },
    },
    {
        Id: 'cred-hooks.12',
        Name: 'entering In Review on a version with an On Enter Action hook writes one HookRun and its graph completes it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `On Enter In Review ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Submitted');

            const adv = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(adv.Success, `advance to In Review succeeded: ${adv.ErrorMessage ?? ''}`);

            const runs = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list : null;
                },
                30_000,
                'HookRun reaches Complete via MJAPI TaskGraphDispatcher',
            );

            Assert(runs[0].ParentTaskID != null, 'ParentTaskID was recorded on HookRun');
            const parents = await FindRows<{ ID: string; Name: string; Status: string }>(
                ctx,
                'MJ: Tasks',
                `ID = '${Quote(runs[0].ParentTaskID)}'`,
                ['ID', 'Name', 'Status'],
                sys(),
            );
            AssertEqual(parents.length, 1, 'parent MJ: Tasks row exists');
            AssertEqual(parents[0].Name, HookGraphs.WorkflowName(runs[0].ID), 'parent MJ: Tasks.Name matches HookGraphs.WorkflowName');

            const children = await FindRows<{ ID: string; Name: string; Status: string }>(
                ctx,
                'MJ: Tasks',
                `ParentID = '${Quote(runs[0].ParentTaskID)}'`,
                ['ID', 'Name', 'Status'],
                sys(),
            );
            const targetChild = children.find((c) => c.Name === Hook.Name);
            const completeChild = children.find((c) => c.Name === 'Finish hook run');
            const failedChild = children.find((c) => c.Name === 'Finish failed hook run');
            Assert(targetChild != null && targetChild.Status === 'Complete', 'target child task completed');
            Assert(completeChild != null && completeChild.Status === 'Complete', 'Finish Hook Run (Complete) ran');
            Assert(failedChild != null && failedChild.Status === 'Skipped', 'Finish Hook Run (Failed) skipped');
        },
    },
    {
        Id: 'cred-hooks.13',
        Name: 're-entering In Review after Info Requested writes a second run',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Re-enter Hook ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Submitted');

            const adv = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(adv.Success, `advance to In Review succeeded: ${adv.ErrorMessage ?? ''}`);
            await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list : null;
                },
                30_000,
                'first In Review run completes',
            );

            const req = await new RequestInformationOperation().Execute(
                { ApplicationID: app.ApplicationID, Reason: 'Need clarification.' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(req.Success, `RequestInformation succeeded: ${req.ErrorMessage ?? ''}`);

            const resume = await new ResumeReviewOperation().Execute(
                { ApplicationID: app.ApplicationID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(resume.Success, `ResumeReview succeeded: ${resume.ErrorMessage ?? ''}`);

            const twoRuns = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 2 && list.every((r) => r.Status === 'Complete') ? list : null;
                },
                30_000,
                'second In Review run created and completed',
            );
            Assert(twoRuns[0].TriggerKey !== twoRuns[1].TriggerKey, 'distinct TriggerKeys per stage change');
        },
    },
    {
        Id: 'cred-hooks.14',
        Name: 'signing writes On Signed runs; issuing writes On Issued runs; opening a cycle writes On Cycle Opened runs',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Tree, Hook: signedHook } = await scratchHookTree(ctx, world, {
                Name: `Signed Hook ${hex()}`,
                HookPoint: 'On Signed',
                ActionName: ACTION_GET_CONTEXT,
                RequiresExecutiveApproval: true,
                ExtraHooks: [
                    { Name: `Issued Hook ${hex()}`, HookPoint: 'On Issued', ActionName: ACTION_GET_CONTEXT },
                    { Name: `Cycle Hook ${hex()}`, HookPoint: 'On Cycle Opened', ActionName: ACTION_GET_CONTEXT },
                ],
            });
            const allHooks = await FindRows<VersionHookEntity>(
                ctx,
                CredentialingEntity.ProgramVersionHook,
                `ProgramVersionID = '${Quote(Tree.Version.ID)}'`,
                ['ID', 'HookPoint'],
                sys(),
            );
            const issuedHook = allHooks.find((h) => h.HookPoint === 'On Issued')!;
            const cycleHook = allHooks.find((h) => h.HookPoint === 'On Cycle Opened')!;
            Assert(issuedHook != null && cycleHook != null, 'all three lifecycle hooks created');

            const app = await scratchApplication(ctx, world, Tree, 'Committee');
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const appRow = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, sys());
                Assert(await appRow.InnerLoad(CompositeKey.FromID(app.ApplicationID)), 'load committee app');
                appRow.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                await scope.Save(appRow);
            });
            const effectiveDate = new Date().toISOString().slice(0, 10);
            const draft = await new SaveDecisionOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    Outcome: 'Approved',
                    Conditions: null,
                    EffectiveDate: effectiveDate,
                    LetterText: 'Congratulations.',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(draft.Success && draft.Output?.DecisionID != null, `SaveDecision failed: ${draft.ErrorMessage ?? ''}`);

            const sent = await new SendToExecutiveOperation().Execute(
                { DecisionID: draft.Output.DecisionID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(sent.Success, `SendToExecutive failed: ${sent.ErrorMessage ?? ''}`);

            const signed = await new SignDecisionOperation().Execute(
                { DecisionID: draft.Output.DecisionID },
                { provider: ctx.Provider, user: world.Review.SignatoryA },
            );
            Assert(signed.Success && signed.Output?.CredentialID != null, `SignDecision failed: ${signed.ErrorMessage ?? ''}`);
            const credentialID = signed.Output.CredentialID;

            const [signedRun] = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(signedHook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list : null;
                },
                30_000,
                'On Signed hook completed',
            );
            AssertEqual(signedRun.TriggerKey, `signed:${draft.Output.DecisionID}`, 'On Signed TriggerKey');

            const [issuedRun] = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(issuedHook.ID)}' AND CredentialID = '${Quote(credentialID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list : null;
                },
                30_000,
                'On Issued hook completed',
            );
            AssertEqual(issuedRun.TriggerKey, `issued:${credentialID}`, 'On Issued TriggerKey');

            const cycles = await FindRows<mjBizAppsCredentialingCycleEntity>(
                ctx,
                CredentialingEntity.Cycle,
                `CredentialID = '${Quote(credentialID)}'`,
                ['ID', 'WindowOpensOn'],
                sys(),
            );
            AssertEqual(cycles.length, 1, 'Pending renewal cycle created on issuance');
            const openDay = new Date(cycles[0].WindowOpensOn);
            RenewalSweep.Seams.OnlyCredentialIDs = [credentialID];
            RenewalSweep.Seams.Now = () => openDay;
            try {
                await RenewalSweep.Run(openDay);
            } finally {
                RenewalSweep.Seams.OnlyCredentialIDs = undefined;
                RenewalSweep.Seams.Now = undefined;
            }

            const [cycleRun] = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(cycleHook.ID)}' AND CycleID = '${Quote(cycles[0].ID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list : null;
                },
                30_000,
                'On Cycle Opened hook completed',
            );
            AssertEqual(cycleRun.TriggerKey, `cycle:${cycles[0].ID}`, 'On Cycle Opened TriggerKey');
        },
    },
    {
        Id: 'cred-hooks.15',
        Name: 'a stage change rolled back inside its operation fires no hook',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Rollback Stage Hook ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Submitted');

            let rolledBack = false;
            try {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const change = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                        ctx,
                        CredentialingEntity.ApplicationStageChange,
                        world.StaffA,
                    );
                    change.ApplicationID = app.ApplicationID;
                    change.SubjectID = app.SubjectID;
                    change.FromStatus = 'Submitted';
                    change.ToStatus = 'In Review';
                    change.ChangedByUserID = world.StaffA.ID;
                    change.ChangedAt = new Date();
                    change.Note = null;
                    await scope.Save(change);
                    await HookTriggers.Enqueue(scope, {
                        TriggerEntity: 'Application Stage Changes',
                        RecordID: change.ID,
                        Point: 'On Enter',
                    });
                    throw new Error('force stage change rollback');
                });
            } catch {
                rolledBack = true;
            }
            Assert(rolledBack, 'rolled back stage change threw');

            // Give any stray work a brief beat, then confirm zero tasks and zero HookRuns.
            await new Promise((r) => setTimeout(r, 1000));
            const runs = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.HookRun,
                `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                ['ID'],
                sys(),
            );
            AssertEqual(runs.length, 0, 'rolled back stage change created no HookRun');
        },
    },
    {
        Id: 'cred-hooks.16',
        Name: 'an Action made inactive after activation ends the run Failed with submit refusal and Gate holds Needs Review; non-gate failures do not block',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const h = hex();

            const categories = await FindRows<{ ID: string }>(ctx, 'MJ: Action Categories', `Name = 'Business Apps'`, ['ID'], system);
            Assert(categories.length > 0, 'Business Apps category exists');
            const customAction = await newRecord<MJActionEntity>(ctx, 'MJ: Actions', system);
            customAction.Name = `Hook Inactive Scratch ${h}`;
            customAction.CategoryID = categories[0].ID;
            customAction.Type = 'Custom';
            customAction.DriverClass = customAction.Name;
            customAction.Status = 'Active';
            customAction.CodeApprovalStatus = 'Approved';
            await RequireSave(customAction, 'saving scratch action');

            const { Tree, Hook: gateHook } = await scratchHookTree(ctx, world, {
                Name: `Inactive Action Gate ${h}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                OnFailure: 'Hold',
                ActionID: customAction.ID,
                ExtraHooks: [
                    {
                        Name: `Failing Non-Gate Hook ${h}`,
                        HookPoint: 'On Enter',
                        StageCode: 'In Review',
                        ActionName: ACTION_POST_OBSERVATION, // Missing required StandardCode/Body -> target fails cleanly
                    },
                ],
            });

            // Now deactivate the action after activation.
            customAction.Status = 'Disabled';
            await RequireSave(customAction, 'deactivating scratch action');

            const nonGateHooks = await FindRows<VersionHookEntity>(
                ctx,
                CredentialingEntity.ProgramVersionHook,
                `ProgramVersionID = '${Quote(Tree.Version.ID)}' AND HookPoint = 'On Enter'`,
                ['ID'],
                system,
            );
            AssertEqual(nonGateHooks.length, 1, 'non-gate hook created');

            const app = await scratchApplication(ctx, world, Tree, 'Submitted');
            const adv = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(adv.Success, `advance to In Review succeeded: ${adv.ErrorMessage ?? ''}`);

            const failedGateRun = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(gateHook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.length === 1 && list[0].Status === 'Failed' ? list[0] : null;
                },
                30_000,
                'inactive target Gate run ends Failed',
            );
            Assert(failedGateRun.ParentTaskID == null, 'submit refusal left ParentTaskID null');
            Assert((failedGateRun.Note ?? '').toLowerCase().includes('not active'), `expected inactive refusal in Note, got '${failedGateRun.Note ?? ''}'`);

            const checks = await checksForRun(ctx, failedGateRun.ID);
            AssertEqual(checks.length, 1, 'Hold policy wrote Needs Review check');
            AssertEqual(checks[0].Result, 'Needs Review', 'check Result is Needs Review');

            // Verify non-gate hook also ran, failed, and wrote NO check.
            const nonGateRun = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(nonGateHooks[0].ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.length === 1 && list[0].Status === 'Failed' ? list[0] : null;
                },
                30_000,
                'non-gate failing target settles Failed',
            );
            AssertEqual((await checksForRun(ctx, nonGateRun.ID)).length, 0, 'non-gate hook failure writes no ApplicationCheck');

            // Check that a separate app with only the failing non-gate On Enter hook advances out of In Review without blocking.
            const { Tree: nonGateOnlyTree } = await scratchHookTree(ctx, world, {
                Name: `Only Non-Gate ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_POST_OBSERVATION,
            });
            const nonGateApp = await scratchApplication(ctx, world, nonGateOnlyTree, 'In Review');
            const outAdv = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: nonGateApp.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(outAdv.Success, `non-gate hook failure never blocks stage exit: ${outAdv.ErrorMessage ?? ''}`);
        },
    },
    {
        Id: 'cred-hooks.17',
        Name: 'Submit throwing once after the HookRun insert is resubmitted by the durable retry, exactly once',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Retry Once Hook ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');
            const sc = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                ctx,
                CredentialingEntity.ApplicationStageChange,
                system,
            );
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                sc.ApplicationID = app.ApplicationID;
                sc.SubjectID = app.SubjectID;
                sc.FromStatus = 'Submitted';
                sc.ToStatus = 'In Review';
                sc.ChangedByUserID = world.StaffA.ID;
                sc.ChangedAt = new Date();
                sc.Note = null;
                await scope.Save(sc);
            });

            let threwOnce = false;
            HookRuns.Seams.BeforeSubmit = () => {
                if (!threwOnce) {
                    threwOnce = true;
                    throw new Error('transient submit failure after HookRun commit');
                }
            };
            try {
                const attempt1 = await runAction(ctx, ACTION_START_HOOKS, system, {
                    TriggerEntity: 'Application Stage Changes',
                    RecordID: sc.ID,
                    Point: 'On Enter',
                });
                Assert(!attempt1.Success && threwOnce, 'first attempt failed at BeforeSubmit seam');

                const inserted = await FindRows<HookRunRow>(
                    ctx,
                    CredentialingEntity.HookRun,
                    `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                    ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                    system,
                );
                AssertEqual(inserted.length, 1, 'HookRun was durably committed before throw');
                Assert(inserted[0].ParentTaskID == null, 'ParentTaskID remained null after failed attempt');

                const attempt2 = await runAction(ctx, ACTION_START_HOOKS, system, {
                    TriggerEntity: 'Application Stage Changes',
                    RecordID: sc.ID,
                    Point: 'On Enter',
                });
                Assert(attempt2.Success, `second attempt succeeded: ${attempt2.Message ?? ''}`);

                const done = await pollUntil(
                    async () => {
                        const list = await FindRows<HookRunRow>(
                            ctx,
                            CredentialingEntity.HookRun,
                            `ID = '${Quote(inserted[0].ID)}'`,
                            ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                            system,
                        );
                        return list[0]?.Status === 'Complete' ? list[0] : null;
                    },
                    30_000,
                    'retried HookRun completes via MJAPI dispatcher',
                );
                const totalRuns = await CountRows(
                    ctx,
                    CredentialingEntity.HookRun,
                    `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                );
                AssertEqual(totalRuns, 1, 'still only one HookRun written');
                const parentTasks = await CountRows(
                    ctx,
                    'MJ: Tasks',
                    `ParentID IS NULL AND Name = '${Quote(HookGraphs.WorkflowName(done.ID))}'`,
                );
                AssertEqual(parentTasks, 1, 'submitted exactly once');
            } finally {
                HookRuns.Seams.BeforeSubmit = undefined;
            }
        },
    },
    {
        Id: 'cred-hooks.18',
        Name: 'an applicant submission fires its Submitted hooks and the graph ContextUser is the automation user',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `On Submitted ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'Submitted',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Draft');

            const submitted = await new SubmitApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, Attestation: null },
                { provider: ctx.Provider, user: app.Applicant },
            );
            Assert(submitted.Success, `Applicant SubmitApplication succeeded: ${submitted.ErrorMessage ?? ''}`);

            const run = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        sys(),
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list[0] : null;
                },
                30_000,
                'Submitted hook completes when triggered by Applicant',
            );

            Assert(run.ParentTaskID != null, 'ParentTaskID set on HookRun');
            const taskRows = await FindRows<{ ID: string; InputPayload: string | null }>(
                ctx,
                'MJ: Tasks',
                `ID = '${Quote(run.ParentTaskID)}'`,
                ['ID', 'InputPayload'],
                sys(),
            );
            const payload = JSON.parse(taskRows[0].InputPayload ?? '{}') as { submittedByUserID?: string };
            Assert(
                UUIDsEqual(payload.submittedByUserID, auto.ID),
                `Parent Task submittedByUserID (${payload.submittedByUserID ?? 'null'}) equals automation user (${auto.ID})`,
            );

            await ActionEngineServer.Instance.Config(false, sys(), ctx.Provider);
            const getContextAction = ActionEngineServer.Instance.GetActionByName(ACTION_GET_CONTEXT);
            Assert(getContextAction != null, 'Get Hook Context action found');
            const log = await pollUntil(
                async () => {
                    const rows = await FindRows<{ ID: string; UserID: string }>(
                        ctx,
                        'MJ: Action Execution Logs',
                        `ActionID = '${Quote(getContextAction.ID)}' AND Params LIKE '%${Quote(run.ID)}%'`,
                        ['ID', 'UserID'],
                        sys(),
                    );
                    return rows[0] ?? null;
                },
                10_000,
                'ActionExecutionLog recorded under automation user',
            );
            Assert(UUIDsEqual(log.UserID, auto.ID), `ActionExecutionLog.UserID matches automation user`);
        },
    },
    {
        Id: 'cred-hooks.19',
        Name: 'importing credentials and recording an external credential write no HookRun',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `No Import Hook ${hex()}`,
                HookPoint: 'On Issued',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Draft');

            for (const source of ['Import'] as const) {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const cred = await newRecord<mjBizAppsCredentialingCredentialEntity>(
                        ctx,
                        CredentialingEntity.Credential,
                        system,
                    );
                    cred.SubjectID = app.SubjectID;
                    cred.ProgramID = Tree.Program.ID;
                    cred.VersionLabel = Tree.Version.Label;
                    cred.SequenceNumber = 1;
                    cred.CredentialNumber = `IMP-${hex().toUpperCase()}`;
                    cred.Status = 'Active';
                    cred.IssuedOn = new Date();
                    cred.ExpiresOn = new Date(Date.now() + 365 * DAY_MS);
                    cred.IssuingSource = source;
                    await scope.Save(cred);
                });
            }

            await new Promise((r) => setTimeout(r, 1000));
            const runs = await CountRows(
                ctx,
                CredentialingEntity.HookRun,
                `ProgramVersionHookID = '${Quote(Hook.ID)}' AND SubjectID = '${Quote(app.SubjectID)}'`,
            );
            AssertEqual(runs, 0, 'Import and External credentials trigger zero HookRuns');
        },
    },
    {
        Id: 'cred-hooks.20',
        Name: 'a late Record Check Result from a superseded run is refused and the gate waits for the new run',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Late Superseded Gate ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Submitted');

            const run1 = await createHookRun(ctx, {
                HookID: Hook.ID,
                SubjectID: app.SubjectID,
                ApplicationID: app.ApplicationID,
                Status: 'Running',
            });

            // Re-entering In Review via StartHooks supersedes run1 and inserts run2.
            const sc2 = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const sc = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    system,
                );
                sc.ApplicationID = app.ApplicationID;
                sc.SubjectID = app.SubjectID;
                sc.FromStatus = 'Info Requested';
                sc.ToStatus = 'In Review';
                sc.ChangedByUserID = world.StaffA.ID;
                sc.ChangedAt = new Date();
                sc.Note = null;
                await scope.Save(sc);
                return sc;
            });

            const startRes = await runAction(ctx, ACTION_START_HOOKS, system, {
                TriggerEntity: 'Application Stage Changes',
                RecordID: sc2.ID,
                Point: 'On Enter',
            });
            Assert(startRes.Success, `Start Hooks succeeded: ${startRes.Message ?? ''}`);

            const allRuns = await FindRows<HookRunRow>(
                ctx,
                CredentialingEntity.HookRun,
                `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                system,
            );
            const supersededRun1 = allRuns.find((r) => UUIDsEqual(r.ID, run1.ID));
            const run2 = allRuns.find((r) => !UUIDsEqual(r.ID, run1.ID));
            Assert(supersededRun1?.Status === 'Superseded', 'earlier Running run became Superseded');
            Assert(run2 != null, 'new HookRun created for new stage entry');

            const lateWrite = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run1.ID,
                ApplicationID: app.ApplicationID,
                Result: 'Passed',
                Summary: 'Late check from old run.',
            });
            Assert(!lateWrite.Success && (lateWrite.Message ?? '').includes(NOT_FOUND_REASON), 'late Record Check Result refused');
            AssertEqual((await checksForRun(ctx, run1.ID)).length, 0, 'no check written for superseded run');

            const liveRun2 = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ID = '${Quote(run2.ID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list[0]?.Status !== 'Running' ? list[0] : null;
                },
                30_000,
                'new Gate run completes',
            );
            const checks2 = await checksForRun(ctx, liveRun2.ID);
            AssertEqual(checks2.length, 1, 'new Gate run wrote its check');
            Assert(checks2[0].IsCurrent === true || (checks2[0].IsCurrent as unknown) === 1, 'check is current');
        },
    },
    {
        Id: 'cred-hooks.21',
        Name: 'EndHookRun turns a stuck gate into Needs Review, and RunStageHooks recovers when Start Hooks fails on every attempt',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `EndStuck & Recovery ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });

            // Part A: EndHookRun on a stuck Running gate hook
            const appA = await scratchApplication(ctx, world, Tree, 'In Review');
            const stuckRun = await createHookRun(ctx, {
                HookID: Hook.ID,
                SubjectID: appA.SubjectID,
                ApplicationID: appA.ApplicationID,
                Status: 'Running',
            });

            // Cross-org / non-staff refused
            const deniedEnd = await new EndHookRunOperation().Execute(
                { HookRunID: stuckRun.ID, Reason: 'Not allowed' },
                { provider: ctx.Provider, user: appA.Applicant },
            );
            Assert(!deniedEnd.Success, 'Applicant cannot EndHookRun');

            const ended = await new EndHookRunOperation().Execute(
                { HookRunID: stuckRun.ID, Reason: 'Target agent stalled.' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(ended.Success && ended.Output?.Status === 'Failed', `EndHookRun succeeded: ${ended.ErrorMessage ?? ''}`);
            const checksA = await checksForRun(ctx, stuckRun.ID);
            AssertEqual(checksA.length, 1, 'EndHookRun wrote Gate check');
            AssertEqual(checksA[0].Result, 'Needs Review', 'EndHookRun Gate check is Needs Review');
            Assert((checksA[0].Summary ?? '').includes('Target agent stalled.'), 'Summary carries EndHookRun reason');

            // Part B: Start Hooks fails on every attempt -> RunStageHooks creates & starts the runs
            const appB = await scratchApplication(ctx, world, Tree, 'In Review');
            const scB = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const sc = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    system,
                );
                sc.ApplicationID = appB.ApplicationID;
                sc.SubjectID = appB.SubjectID;
                sc.FromStatus = 'Submitted';
                sc.ToStatus = 'In Review';
                sc.ChangedByUserID = world.StaffA.ID;
                sc.ChangedAt = new Date();
                sc.Note = null;
                await scope.Save(sc);
                return sc;
            });

            HookRuns.Seams.ForceFailStartHooks = () => {
                throw new Error('persistent Start Hooks outage');
            };
            try {
                const failedStart = await runAction(ctx, ACTION_START_HOOKS, system, {
                    TriggerEntity: 'Application Stage Changes',
                    RecordID: scB.ID,
                    Point: 'On Enter',
                });
                Assert(!failedStart.Success, 'Start Hooks failed under fixture seam');
                AssertEqual(
                    await CountRows(ctx, CredentialingEntity.HookRun, `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(appB.ApplicationID)}'`),
                    0,
                    'no HookRun created when Start Hooks failed',
                );
            } finally {
                HookRuns.Seams.ForceFailStartHooks = undefined;
            }

            const recovered = await new RunStageHooksOperation().Execute(
                { ApplicationID: appB.ApplicationID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(recovered.Success && (recovered.Output?.HookRunsStarted ?? 0) >= 1, `RunStageHooks recovered runs: ${recovered.ErrorMessage ?? ''}`);

            const recRun = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(appB.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.length === 1 && list[0].Status !== 'Running' ? list[0] : null;
                },
                30_000,
                'recovered stage hook completes',
            );
            AssertEqual((await checksForRun(ctx, recRun.ID)).length, 1, 'recovered gate produced ApplicationCheck');
        },
    },
    {
        Id: 'cred-hooks.22',
        Name: 'a crash after Submit but before storing ParentTaskID adopts the existing graph instead of submitting a second',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Crash Adopt Hook ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');
            const sc = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const row = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    system,
                );
                row.ApplicationID = app.ApplicationID;
                row.SubjectID = app.SubjectID;
                row.FromStatus = 'Submitted';
                row.ToStatus = 'In Review';
                row.ChangedByUserID = world.StaffA.ID;
                row.ChangedAt = new Date();
                row.Note = null;
                await scope.Save(row);
                return row;
            });

            let submittedParentID = '';
            let crashedOnce = false;
            HookRuns.Seams.AfterSubmitBeforeLink = ({ ParentTaskID }) => {
                submittedParentID = ParentTaskID;
                if (!crashedOnce) {
                    crashedOnce = true;
                    throw new Error('simulated crash between Submit and ParentTaskID save');
                }
            };

            try {
                const attempt1 = await runAction(ctx, ACTION_START_HOOKS, system, {
                    TriggerEntity: 'Application Stage Changes',
                    RecordID: sc.ID,
                    Point: 'On Enter',
                });
                Assert(!attempt1.Success && crashedOnce && submittedParentID.length > 0, 'first attempt submitted graph then crashed before linking');

                const runsBefore = await FindRows<HookRunRow>(
                    ctx,
                    CredentialingEntity.HookRun,
                    `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                    ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                    system,
                );
                AssertEqual(runsBefore.length, 1, 'HookRun exists');
                Assert(runsBefore[0].ParentTaskID == null, 'ParentTaskID still null before adoption');

                const attempt2 = await runAction(ctx, ACTION_START_HOOKS, system, {
                    TriggerEntity: 'Application Stage Changes',
                    RecordID: sc.ID,
                    Point: 'On Enter',
                });
                Assert(attempt2.Success, `replay Start Hooks adopted graph: ${attempt2.Message ?? ''}`);

                const runsAfter = await FindRows<HookRunRow>(
                    ctx,
                    CredentialingEntity.HookRun,
                    `ID = '${Quote(runsBefore[0].ID)}'`,
                    ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                    system,
                );
                Assert(UUIDsEqual(runsAfter[0].ParentTaskID, submittedParentID), 'ParentTaskID adopted original graph');
                const parentCount = await CountRows(
                    ctx,
                    'MJ: Tasks',
                    `ParentID IS NULL AND Name = '${Quote(HookGraphs.WorkflowName(runsBefore[0].ID))}'`,
                );
                AssertEqual(parentCount, 1, 'exactly one parent MJ: Tasks row exists (no duplicate submission)');
            } finally {
                HookRuns.Seams.AfterSubmitBeforeLink = undefined;
            }
        },
    },
    {
        Id: 'cred-hooks.23',
        Name: 'superseding a run and withdrawing an application cancel their graphs',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Cancel Graph Hook ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');

            // Create a running HookRun backed by an In Progress parent + Pending child graph (not claimed yet or waiting).
            const makeLinkedGraph = async (runID: string): Promise<string> => {
                const auto = await HookRuns.LoadAutomationPrincipal(ctx.Provider, system);
                const spec: TaskGraphSpec = {
                    workflowName: HookGraphs.WorkflowName(runID),
                    reasoning: `Credentialing hook: ${Hook.Name}`,
                    tasks: [
                        TaskNode.Wait(
                            {
                                tempId: 'wait',
                                name: 'Waiting Step',
                                description: 'Hold until cancelled',
                                dependsOn: [],
                            },
                            { durationSeconds: 86400 },
                        ),
                    ],
                    continuation: 'none',
                    durable: true,
                };
                const submitted = await HookGraphs.Submit(spec, auto, ctx.Provider);
                return submitted.ParentTaskID;
            };

            // 1. Supersede via stage entry
            const run1 = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });
            const parent1 = await makeLinkedGraph(run1.ID);
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                await AuthoringLock.ForSubject(app.SubjectID, ctx.Provider, system);
                await AuthoringLock.ForApplication(app.ApplicationID, ctx.Provider, system);
                const e = await ctx.Provider.GetEntityObject<HookRunEntity>(CredentialingEntity.HookRun, system);
                Assert(await e.InnerLoad(CompositeKey.FromID(run1.ID)), 'load run1');
                e.ParentTaskID = parent1;
                await scope.Save(e);
            });
            const scNew = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const sc = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    system,
                );
                sc.ApplicationID = app.ApplicationID;
                sc.SubjectID = app.SubjectID;
                sc.FromStatus = 'Info Requested';
                sc.ToStatus = 'In Review';
                sc.ChangedByUserID = world.StaffA.ID;
                sc.ChangedAt = new Date();
                sc.Note = null;
                await scope.Save(sc);
                return sc;
            });
            const res = await runAction(ctx, ACTION_START_HOOKS, system, {
                TriggerEntity: 'Application Stage Changes',
                RecordID: scNew.ID,
                Point: 'On Enter',
            });
            Assert(res.Success, 'Start Hooks succeeded and superseded run1');
            const c1 = await FindRows<{ Status: string }>(ctx, 'MJ: Tasks', `ParentID = '${Quote(parent1)}'`, ['Status'], system);
            AssertEqual(c1[0].Status, 'Cancelled', 'superseded run child task cancelled');

            // 2. Withdraw application cancels running hook run via Clean Up After Withdrawal
            const run2 = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });
            const parent2 = await makeLinkedGraph(run2.ID);
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                await AuthoringLock.ForSubject(app.SubjectID, ctx.Provider, system);
                await AuthoringLock.ForApplication(app.ApplicationID, ctx.Provider, system);
                const e = await ctx.Provider.GetEntityObject<HookRunEntity>(CredentialingEntity.HookRun, system);
                Assert(await e.InnerLoad(CompositeKey.FromID(run2.ID)), 'load run2');
                e.ParentTaskID = parent2;
                await scope.Save(e);
            });

            const withdraw = await new WithdrawApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, Reason: 'Withdrawn by applicant.' },
                { provider: ctx.Provider, user: app.Applicant },
            );
            Assert(withdraw.Success, `WithdrawApplication succeeded: ${withdraw.ErrorMessage ?? ''}`);

            await pollUntil(
                async () => {
                    const rows = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ID = '${Quote(run2.ID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return rows[0]?.Status === 'Superseded' ? rows[0] : null;
                },
                30_000,
                'Clean Up After Withdrawal supersedes run2',
            );
            const c2 = await pollUntil(
                async () => {
                    const rows = await findFreshRows<{ Status: string }>(
                        ctx,
                        'MJ: Tasks',
                        `ParentID = '${Quote(parent2)}'`,
                        ['Status'],
                        system,
                    );
                    return rows[0]?.Status === 'Cancelled' ? rows[0] : null;
                },
                10_000,
                'withdrawn app child task cancelled',
            );
            AssertEqual(c2.Status, 'Cancelled', 'withdrawn app child task cancelled');
        },
    },
    {
        Id: 'cred-hooks.24',
        Name: 'Finish Hook Run writes Needs Review when Gate completes without recording a check and preserves recorded check on failure',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const system = sys();

            // Complete without recording check -> Needs Review
            const { Tree: tree1, Hook: gate1 } = await scratchHookTree(ctx, world, {
                Name: `Empty Complete Gate ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app1 = await scratchApplication(ctx, world, tree1, 'In Review');
            const run1 = await createHookRun(ctx, { HookID: gate1.ID, SubjectID: app1.SubjectID, ApplicationID: app1.ApplicationID, Status: 'Running' });
            const fin1 = await runAction(ctx, ACTION_FINISH_HOOK, auto, { HookRunID: run1.ID, Outcome: 'Complete' });
            Assert(fin1.Success, `Finish Complete succeeded: ${fin1.Message ?? ''}`);
            const checks1 = await checksForRun(ctx, run1.ID);
            AssertEqual(checks1.length, 1, 'Gate check created');
            AssertEqual(checks1[0].Result, 'Needs Review', 'Result is Needs Review');
            AssertEqual(checks1[0].Summary, 'The automation finished without recording a result.', 'Summary matches spec');

            // Idempotent replay of Finish Hook Run leaves run untouched
            const finReplay = await runAction(ctx, ACTION_FINISH_HOOK, auto, { HookRunID: run1.ID, Outcome: 'Failed', Error: 'late error' });
            Assert(finReplay.Success, 'replay on terminal HookRun returns Success idempotently');
            const checksAfterReplay = await checksForRun(ctx, run1.ID);
            AssertEqual(checksAfterReplay[0].Result, 'Needs Review', 'existing result preserved on replay');

            // Target already recorded a check then failed -> recorded check stands and note says so
            const run2 = await createHookRun(ctx, { HookID: gate1.ID, SubjectID: app1.SubjectID, ApplicationID: app1.ApplicationID, Status: 'Running' });
            const rec2 = await runAction(ctx, ACTION_RECORD_CHECK, auto, { HookRunID: run2.ID, Result: 'Passed', Summary: 'Pre-failure pass.' });
            Assert(rec2.Success, 'check recorded');
            const fin2 = await runAction(ctx, ACTION_FINISH_HOOK, auto, { HookRunID: run2.ID, Outcome: 'Failed', Error: 'post-check crash' });
            Assert(fin2.Success, 'Finish Failed succeeded');
            const [finishedRun2] = await FindRows<HookRunRow>(
                ctx,
                CredentialingEntity.HookRun,
                `ID = '${Quote(run2.ID)}'`,
                ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                system,
            );
            AssertEqual(finishedRun2.Status, 'Failed', 'run2 status Failed');
            Assert((finishedRun2.Note ?? '').includes('stands'), 'note states recorded check stands');
            const checks2 = await checksForRun(ctx, run2.ID);
            AssertEqual(checks2[0].Result, 'Passed', 'recorded Passed check stands after failure');
        },
    },
    {
        Id: 'cred-hooks.25',
        Name: 'Advance from In Review refuses while an In Review gate is Needs Review, and after OverrideCheck it advances with the override reason in the stage change note',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const hookName = `InReview Gate ${hex()}`;
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: hookName,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Submitted');

            const enterReview = await new AdvanceApplicationOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ExpectedStatus: 'Submitted',
                    To: 'In Review',
                    Note: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(enterReview.Success, `Advance Submitted -> In Review succeeded: ${enterReview.ErrorMessage ?? ''}`);

            const run = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list[0] : null;
                },
                30_000,
                'In Review gate run finishes without recording result',
            );

            const checks1 = await checksForRun(ctx, run.ID);
            AssertEqual(checks1.length, 1, 'gate wrote Needs Review check');
            AssertEqual(checks1[0].Result, 'Needs Review', 'check result is Needs Review');

            // Leaving In Review must be refused while the gate is Needs Review
            const blockedAdvance = await new AdvanceApplicationOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ExpectedStatus: 'In Review',
                    To: 'Committee',
                    Note: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !blockedAdvance.Success &&
                    (blockedAdvance.ErrorMessage ?? '').includes(`"${hookName}" has not passed. Open the application's checks to see why.`),
                `Advance refused with gate sentence: ${blockedAdvance.ErrorMessage ?? ''}`,
            );

            // OverrideCheck rules: cross-org staff refused, blank reason refused
            const crossOrgOverride = await new OverrideCheckOperation().Execute(
                { ApplicationCheckID: checks1[0].ID, Reason: 'Not my org' },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!crossOrgOverride.Success && crossOrgOverride.ErrorMessage === NOT_FOUND_REASON, 'StaffB cannot override OrgA check');

            const blankOverride = await new OverrideCheckOperation().Execute(
                { ApplicationCheckID: checks1[0].ID, Reason: '   ' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !blankOverride.Success && blankOverride.ErrorMessage === 'Give the reason for overriding this check.',
                `blank reason refused: ${blankOverride.ErrorMessage ?? ''}`,
            );

            const reason = `Verified license manually (${hex()}).`;
            const overridden = await new OverrideCheckOperation().Execute(
                { ApplicationCheckID: checks1[0].ID, Reason: reason },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(overridden.Success && overridden.Output?.OverriddenAt != null, `OverrideCheck succeeded: ${overridden.ErrorMessage ?? ''}`);

            const advanced = await new AdvanceApplicationOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ExpectedStatus: 'In Review',
                    To: 'Committee',
                    Note: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(advanced.Success && advanced.Output?.Status === 'Committee', `Advance after override succeeded: ${advanced.ErrorMessage ?? ''}`);

            const stageChanges = await FindRows<{ ToStatus: string; Note: string | null }>(
                ctx,
                CredentialingEntity.ApplicationStageChange,
                `ApplicationID = '${Quote(app.ApplicationID)}' AND FromStatus = 'In Review' AND ToStatus = 'Committee'`,
                ['ToStatus', 'Note'],
                system,
            );
            AssertEqual(stageChanges.length, 1, 'stage change In Review -> Committee recorded');
            Assert(
                (stageChanges[0].Note ?? '').includes(reason),
                `stage change note carries override reason (${stageChanges[0].Note ?? 'null'})`,
            );

            // A Passed check cannot be overridden
            const auto = await automationCaller(ctx);
            const passedRun = await createHookRun(ctx, { HookID: Hook.ID, SubjectID: app.SubjectID, ApplicationID: app.ApplicationID, Status: 'Running' });
            const recPass = await runAction(ctx, ACTION_RECORD_CHECK, auto, { HookRunID: passedRun.ID, Result: 'Passed', Summary: 'All good.' });
            Assert(recPass.Success, 'recorded Passed check');
            const [passedCheck] = await checksForRun(ctx, passedRun.ID);
            const overridePassed = await new OverrideCheckOperation().Execute(
                { ApplicationCheckID: passedCheck.ID, Reason: 'Should refuse' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !overridePassed.Success && overridePassed.ErrorMessage === 'This check has already passed.',
                `Passed check override refused: ${overridePassed.ErrorMessage ?? ''}`,
            );
        },
    },
    {
        Id: 'cred-hooks.26',
        Name: 'a Passed check from the previous In Review entry does not pass the gate after Info Requested -> In Review',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const system = sys();
            const hookName = `Reentry Gate ${hex()}`;
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: hookName,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');

            // Entry 1 into In Review with a Passed check tied to run1
            const sc1 = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const row = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    system,
                );
                row.ApplicationID = app.ApplicationID;
                row.SubjectID = app.SubjectID;
                row.FromStatus = 'Submitted';
                row.ToStatus = 'In Review';
                row.ChangedByUserID = world.StaffA.ID;
                row.ChangedAt = new Date(Date.now() - 60_000);
                row.Note = null;
                await scope.Save(row);
                return row;
            });
            const run1 = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const r = await newRecord<HookRunEntity>(ctx, CredentialingEntity.HookRun, system);
                r.ProgramVersionHookID = Hook.ID;
                r.SubjectID = app.SubjectID;
                r.ApplicationID = app.ApplicationID;
                r.TriggerKey = `stage-change:${sc1.ID}`;
                r.Status = 'Running';
                r.StartedAt = new Date(Date.now() - 60_000);
                await scope.Save(r);
                return r;
            });
            const rec1 = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run1.ID,
                Result: 'Passed',
                Summary: 'Passed on first entry.',
            });
            Assert(rec1.Success, `Record Check Result Passed on run1: ${rec1.Message ?? ''}`);
            const fin1 = await runAction(ctx, ACTION_FINISH_HOOK, auto, {
                HookRunID: run1.ID,
                Outcome: 'Complete',
            });
            Assert(fin1.Success, 'Finish Hook Run Complete on run1');

            // Re-entry 2 into In Review without enqueueing MJAPI yet -> run2 is Running with no check while run1's Passed check is still IsCurrent = 1
            const sc2 = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const row = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    system,
                );
                row.ApplicationID = app.ApplicationID;
                row.SubjectID = app.SubjectID;
                row.FromStatus = 'Info Requested';
                row.ToStatus = 'In Review';
                row.ChangedByUserID = world.StaffA.ID;
                row.ChangedAt = new Date(Date.now() - 30_000);
                row.Note = null;
                await scope.Save(row);
                return row;
            });
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const r = await newRecord<HookRunEntity>(ctx, CredentialingEntity.HookRun, system);
                r.ProgramVersionHookID = Hook.ID;
                r.SubjectID = app.SubjectID;
                r.ApplicationID = app.ApplicationID;
                r.TriggerKey = `stage-change:${sc2.ID}`;
                r.Status = 'Running';
                r.StartedAt = new Date(Date.now() - 30_000);
                await scope.Save(r);
                return r;
            });

            const stillRunningRefusal = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, ExpectedStatus: 'In Review', To: 'Committee', Note: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !stillRunningRefusal.Success &&
                    (stillRunningRefusal.ErrorMessage ?? '').includes(`"${hookName}" is still running.`),
                `old Passed check did not satisfy new stage entry: ${stillRunningRefusal.ErrorMessage ?? ''}`,
            );

            // Real Info Requested -> ResumeReview transition triggers run3 via MJAPI -> Needs Review blocks advance
            const reqInfo = await new RequestInformationOperation().Execute(
                { ApplicationID: app.ApplicationID, Reason: 'Need another document.' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(reqInfo.Success, `RequestInformation succeeded: ${reqInfo.ErrorMessage ?? ''}`);

            const resumed = await new ResumeReviewOperation().Execute(
                { ApplicationID: app.ApplicationID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(resumed.Success, `ResumeReview succeeded: ${resumed.ErrorMessage ?? ''}`);

            const run3 = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}' AND Status = 'Complete'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.find((r) => !UUIDsEqual(r.ID, run1.ID)) ?? null;
                },
                30_000,
                'resumed In Review hook run completes',
            );
            Assert(run3 != null, 'run3 completed');

            const needsReviewRefusal = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, ExpectedStatus: 'In Review', To: 'Committee', Note: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !needsReviewRefusal.Success &&
                    (needsReviewRefusal.ErrorMessage ?? '').includes(`"${hookName}" has not passed.`),
                `run3 Needs Review blocks leave after Info Requested -> In Review: ${needsReviewRefusal.ErrorMessage ?? ''}`,
            );
        },
    },
    {
        Id: 'cred-hooks.27',
        Name: 'an override racing a Record Check Result: one wins, the other refuses with the stale-record sentence',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const auto = await automationCaller(ctx);
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Race Gate ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');
            const run = await createHookRun(ctx, {
                HookID: Hook.ID,
                SubjectID: app.SubjectID,
                ApplicationID: app.ApplicationID,
                Status: 'Running',
            });

            const recInitial = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                HookRunID: run.ID,
                Result: 'Needs Review',
                Summary: 'Initial inconclusive result.',
            });
            Assert(recInitial.Success, 'initial check recorded');
            const [check1] = await checksForRun(ctx, run.ID);

            let winnerSucceeded = false;
            OverrideCheckServerOperation.Seams.BeforeLock = async (checkID: string) => {
                if (UUIDsEqual(checkID, check1.ID)) {
                    // While OverrideCheck holds the stale check1 ID before taking the lock, Record Check Result wins and replaces it.
                    const winner = await runAction(ctx, ACTION_RECORD_CHECK, auto, {
                        HookRunID: run.ID,
                        Result: 'Failed',
                        Summary: 'Updated result won the lock first.',
                    });
                    winnerSucceeded = winner.Success;
                }
            };

            try {
                const loser = await new OverrideCheckOperation().Execute(
                    { ApplicationCheckID: check1.ID, Reason: 'Override stale check' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(winnerSucceeded, 'Record Check Result won the race');
                Assert(
                    !loser.Success && loser.ErrorMessage === STALE_RECORD_REASON,
                    `OverrideCheck refused with STALE_RECORD_REASON: ${loser.ErrorMessage ?? ''}`,
                );
            } finally {
                OverrideCheckServerOperation.Seams.BeforeLock = undefined;
            }
        },
    },
    {
        Id: 'cred-hooks.28',
        Name: 'the committee window does not advance past a Committee gate that has not passed, and advances once overridden',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const h = hex();
            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `Committee Gate Program ${h}`,
                        ProgramType: 'Certification',
                        SubjectType: 'Person',
                        SubjectNoun: 'professional',
                        CredentialPrefix: `CG${h.slice(0, 6).toUpperCase()}`,
                    },
                    Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
                    Sections: [
                        {
                            Number: '1',
                            Name: 'General',
                            Sequence: 1,
                            Standards: [{ Code: '1.1', Statement: 'Committee gate standard.', ResponseType: 'Narrative', Sequence: 1 }],
                        },
                    ],
                    DocumentRequirements: [],
                },
                ctx.User,
            );

            const stageSaved = await new SaveStagePlanOperation().Execute(
                {
                    ProgramVersionID: tree.Version.ID,
                    Stages: [{ StageCode: 'Executive Sign-Off', WindowDays: null }],
                    DecisionMode: 'Passive Window',
                    AIPreReviewOnSubmit: false,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(stageSaved.Success, `SaveStagePlan succeeded: ${stageSaved.ErrorMessage ?? ''}`);

            await ActionEngineServer.Instance.Config(false, system, ctx.Provider);
            const getContextAction = ActionEngineServer.Instance.GetActionByName(ACTION_GET_CONTEXT);
            Assert(getContextAction != null, 'Get Hook Context action exists');

            const hook = await newRecord<VersionHookEntity>(ctx, CredentialingEntity.ProgramVersionHook, ctx.User);
            hook.ProgramVersionID = tree.Version.ID;
            hook.Name = `Committee Gate ${h}`;
            hook.HookPoint = 'Gate';
            hook.StageCode = 'Committee';
            hook.TargetKind = 'Action';
            hook.ActionID = getContextAction.ID;
            hook.IsBlocking = true;
            hook.TimeoutHours = 24;
            hook.OnFailure = 'Hold';
            hook.Sequence = 1;
            await OperationWrite.Run(ctx.Provider, (scope) => scope.Save(hook));

            Assert(await tree.Version.Load(tree.Version.ID), 'reload version after SaveStagePlan');
            tree.Version.Status = 'Active';
            await RequireSave(tree.Version, 'activate Committee gate version');

            const app = await scratchApplication(ctx, world, tree, 'In Review');
            const toCommittee = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, ExpectedStatus: 'In Review', To: 'Committee', Note: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(toCommittee.Success, `In Review -> Committee succeeded: ${toCommittee.ErrorMessage ?? ''}`);

            const run = await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list[0] : null;
                },
                30_000,
                'Committee gate run finishes with Needs Review',
            );
            const [gateCheck] = await checksForRun(ctx, run.ID);
            AssertEqual(gateCheck.Result, 'Needs Review', 'Committee gate check is Needs Review');

            // Draft decision and backdate CommitteeWindowClosesAt so the passive window is closed
            const draft = await new SaveDecisionOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    Outcome: 'Approved',
                    Conditions: null,
                    EffectiveDate: new Date().toISOString().slice(0, 10),
                    LetterText: 'Approved by committee.',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(draft.Success && draft.Output?.DecisionID != null, `SaveDecision succeeded: ${draft.ErrorMessage ?? ''}`);

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const row = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, system);
                Assert(await row.InnerLoad(CompositeKey.FromID(app.ApplicationID)), 'load app');
                row.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                await scope.Save(row);
            });

            CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];
            CommitteeWindow.Seams.Now = () => new Date();
            try {
                const held = await CommitteeWindow.AdvanceDue();
                AssertEqual(held.SentToExecutive, 0, 'CommitteeWindow did not advance past failing Committee gate');
                AssertEqual(held.Waiting, 1, 'CommitteeWindow counted blocked application as Waiting');

                const sendBlocked = await new SendToExecutiveOperation().Execute(
                    { DecisionID: draft.Output.DecisionID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!sendBlocked.Success, 'SendToExecutive also refused while Committee gate has not passed');

                const overrideRes = await new OverrideCheckOperation().Execute(
                    { ApplicationCheckID: gateCheck.ID, Reason: 'Committee chair approved exception.' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(overrideRes.Success, `OverrideCheck succeeded: ${overrideRes.ErrorMessage ?? ''}`);

                const advanced = await CommitteeWindow.AdvanceDue();
                AssertEqual(advanced.SentToExecutive, 1, 'CommitteeWindow advanced after Committee gate override');
            } finally {
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
                CommitteeWindow.Seams.Now = undefined;
            }
        },
    },
    {
        Id: 'cred-hooks.29',
        Name: 'the applicant GetApplicationWorkspace contains no check, hook run or staff task while GetApplicationDetail exposes them to staff',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree, Hook } = await scratchHookTree(ctx, world, {
                Name: `Visibility Gate ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'Submitted');

            const entered = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, ExpectedStatus: 'Submitted', To: 'In Review', Note: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(entered.Success, 'entered In Review');

            await pollUntil(
                async () => {
                    const list = await FindRows<HookRunRow>(
                        ctx,
                        CredentialingEntity.HookRun,
                        `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                        system,
                    );
                    return list.length === 1 && list[0].Status === 'Complete' ? list[0] : null;
                },
                30_000,
                'gate run completes',
            );

            // Also create a StaffTask via CredentialingHumanTaskProvider
            const spec: TaskGraphSpec = {
                workflowName: `Visibility StaffTask ${hex()}`,
                tasks: [
                    TaskNode.Human(
                        { tempId: 'human', name: 'Secret Staff Verification', description: 'Internal verification task.', dependsOn: [] },
                        {
                            provider: 'Credentialing',
                            instructions: 'Internal verification instructions.',
                            providerConfiguration: { ApplicationID: app.ApplicationID },
                        },
                    ),
                ],
                durable: true,
                continuation: 'none',
            };
            const submitted = await HookGraphs.Submit(spec, system, ctx.Provider);
            await pollUntil(
                async () => {
                    const tasks = await FindRows<{ ID: string }>(
                        ctx,
                        CredentialingEntity.StaffTask,
                        `ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID'],
                        system,
                    );
                    return tasks.length === 1 ? tasks[0] : null;
                },
                30_000,
                'StaffTask raised on application',
            );

            try {
                const detailRes = await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(detailRes.Success && detailRes.Output != null, `GetApplicationDetail succeeded: ${detailRes.ErrorMessage ?? ''}`);
                AssertEqual(detailRes.Output.Checks.length, 1, 'detail exposes Checks');
                AssertEqual(detailRes.Output.HookRuns.length, 1, 'detail exposes HookRuns');
                AssertEqual(detailRes.Output.StaffTasks.length, 1, 'detail exposes StaffTasks');

                const wsRes = await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                );
                Assert(wsRes.Success && wsRes.Output != null, `GetApplicationWorkspace succeeded: ${wsRes.ErrorMessage ?? ''}`);
                const serialized = JSON.stringify(wsRes.Output);
                Assert(!('Checks' in wsRes.Output), 'workspace has no Checks property');
                Assert(!('HookRuns' in wsRes.Output), 'workspace has no HookRuns property');
                Assert(!('StaffTasks' in wsRes.Output), 'workspace has no StaffTasks property');
                Assert(!serialized.includes('Secret Staff Verification'), 'workspace contains no staff task text');
                Assert(!serialized.includes('Internal verification instructions.'), 'workspace contains no staff task instructions');
                Assert(!serialized.includes(Hook.Name), 'workspace contains no hook name');
            } finally {
                await HookGraphs.Cancel(submitted.ParentTaskID, ctx.Provider, system);
            }
        },
    },
    {
        Id: 'cred-hooks.30',
        Name: 'a customer workflow Credentialing Human step appears as an open staff task and completing it releases the workflow next step, while an unregistered provider key is refused at submit',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree } = await scratchHookTree(ctx, world, {
                Name: `Human Workflow Program ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');

            // 1. Unregistered provider key is refused at submit (MJ behaviour)
            const badSpec: TaskGraphSpec = {
                workflowName: `Bad Provider ${hex()}`,
                tasks: [
                    TaskNode.Human(
                        { tempId: 'bad', name: 'Bad Step', description: 'Unregistered provider test.', dependsOn: [] },
                        { provider: 'NoSuchProviderKey', providerConfiguration: { ApplicationID: app.ApplicationID } },
                    ),
                ],
                durable: true,
                continuation: 'none',
            };
            let badRefusedMsg = '';
            try {
                await HookGraphs.Submit(badSpec, system, ctx.Provider);
            } catch (err: unknown) {
                badRefusedMsg = err instanceof Error ? err.message : String(err);
            }
            Assert(
                badRefusedMsg.includes('NoSuchProviderKey'),
                `unregistered provider key refused at submit: ${badRefusedMsg}`,
            );

            // 2. Credentialing provider key is accepted and raises an open StaffTask
            const workflowSpec: TaskGraphSpec = {
                workflowName: `Customer Human Workflow ${hex()}`,
                tasks: [
                    TaskNode.Human(
                        {
                            tempId: 'ask_staff',
                            name: 'Approve residency verification',
                            description: 'Ask staff to approve residency verification.',
                            dependsOn: [],
                        },
                        {
                            provider: 'Credentialing',
                            instructions: 'Check hospital letter.',
                            expiresInHours: 48,
                            providerConfiguration: { ApplicationID: app.ApplicationID },
                        },
                    ),
                    TaskNode.Wait(
                        {
                            tempId: 'next_step',
                            name: 'Continue after staff decision',
                            description: 'Next step released after staff task completes.',
                            dependsOn: [{ tempId: 'ask_staff', condition: 'succeeded === true' }],
                        },
                        { durationSeconds: 0 },
                    ),
                ],
                durable: true,
                continuation: 'none',
                failureSemantics: 'edges',
            };
            const submitted = await HookGraphs.Submit(workflowSpec, system, ctx.Provider);

            const staffTask = await pollUntil(
                async () => {
                    const rows = await FindRows<{ ID: string; Status: string; TaskGraphTaskID: string; Name: string }>(
                        ctx,
                        CredentialingEntity.StaffTask,
                        `ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'Status', 'TaskGraphTaskID', 'Name'],
                        system,
                    );
                    return rows[0] ?? null;
                },
                30_000,
                'Credentialing Human step raised as open StaffTask',
            );
            AssertEqual(staffTask.Status, 'Open', 'StaffTask starts Open');
            AssertEqual(staffTask.Name, 'Approve residency verification', 'StaffTask carries step name');

            // Cross-org staff refused
            const deniedComplete = await new CompleteStaffTaskOperation().Execute(
                { StaffTaskID: staffTask.ID, Outcome: 'Done', Note: 'Nope' },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!deniedComplete.Success && deniedComplete.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused CompleteStaffTask');

            // Complete as StaffA -> durable Signal Staff Task completes waiting step and releases next_step
            const completed = await new CompleteStaffTaskOperation().Execute(
                { StaffTaskID: staffTask.ID, Outcome: 'Done', Note: 'Letter verified.' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(completed.Success && completed.Output?.Status === 'Done', `CompleteStaffTask succeeded: ${completed.ErrorMessage ?? ''}`);

            // Second CompleteStaffTask on finished task is refused
            const repeatOp = await new CompleteStaffTaskOperation().Execute(
                { StaffTaskID: staffTask.ID, Outcome: 'Done', Note: 'Again' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !repeatOp.Success && repeatOp.ErrorMessage === 'This task is already finished.',
                `second CompleteStaffTask refused: ${repeatOp.ErrorMessage ?? ''}`,
            );

            // Workflow parent task completes after next_step finishes
            const finishedParent = await pollUntil(
                async () => {
                    const rows = await findFreshRows<{ Status: string }>(
                        ctx,
                        'MJ: Tasks',
                        `ID = '${Quote(submitted.ParentTaskID)}'`,
                        ['Status'],
                        system,
                    );
                    return rows[0]?.Status === 'Complete' ? rows[0] : null;
                },
                30_000,
                'customer workflow finishes after CompleteStaffTask releases next step',
            );
            AssertEqual(finishedParent.Status, 'Complete', 'parent workflow task Complete');

            // Repeat Signal Staff Task for same status is treated as idempotent success
            const repeatSignal = await runAction(ctx, 'Credentialing: Signal Staff Task', system, { StaffTaskID: staffTask.ID });
            Assert(repeatSignal.Success, `idempotent repeat Signal Staff Task succeeded: ${repeatSignal.Message ?? ''}`);

            // Cancelled graph refusal fails Signal Staff Task and writes Note on StaffTask
            const cancelSpec: TaskGraphSpec = {
                workflowName: `Cancelled Human Workflow ${hex()}`,
                tasks: [
                    TaskNode.Human(
                        { tempId: 'ask_cancel', name: 'Cancelled Ask', description: 'Ask in workflow to cancel.', dependsOn: [] },
                        {
                            provider: 'Credentialing',
                            providerConfiguration: { ApplicationID: app.ApplicationID },
                        },
                    ),
                ],
                durable: true,
                continuation: 'none',
            };
            const cancelledSubmit = await HookGraphs.Submit(cancelSpec, system, ctx.Provider);
            const cancelledTask = await pollUntil(
                async () => {
                    const rows = await FindRows<{ ID: string; Status: string }>(
                        ctx,
                        CredentialingEntity.StaffTask,
                        `ApplicationID = '${Quote(app.ApplicationID)}' AND Name = 'Cancelled Ask'`,
                        ['ID', 'Status'],
                        system,
                    );
                    return rows[0] ?? null;
                },
                30_000,
                'second StaffTask raised',
            );
            await HookGraphs.Cancel(cancelledSubmit.ParentTaskID, ctx.Provider, system);
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const e = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStaffTaskEntity>(
                    CredentialingEntity.StaffTask,
                    system,
                );
                Assert(await e.InnerLoad(CompositeKey.FromID(cancelledTask.ID)), 'load cancelledTask');
                e.Status = 'Done';
                e.CompletedByUserID = world.StaffA.ID;
                e.CompletedAt = new Date();
                await scope.Save(e);
            });
            const refusedSignal = await runAction(ctx, 'Credentialing: Signal Staff Task', system, { StaffTaskID: cancelledTask.ID });
            Assert(!refusedSignal.Success, 'Signal Staff Task fails when graph is cancelled');
            const [notedRow] = await FindRows<{ Note: string | null }>(
                ctx,
                CredentialingEntity.StaffTask,
                `ID = '${Quote(cancelledTask.ID)}'`,
                ['Note'],
                system,
            );
            Assert(
                (notedRow.Note ?? '').startsWith('The workflow did not accept this answer:'),
                `StaffTask.Note explains workflow refusal: ${notedRow.Note ?? 'null'}`,
            );
        },
    },
    {
        Id: 'cred-hooks.31',
        Name: 'completing a staff task whose signal fails once still releases the workflow',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const { Tree } = await scratchHookTree(ctx, world, {
                Name: `Retry Signal Program ${hex()}`,
                HookPoint: 'On Enter',
                StageCode: 'In Review',
                ActionName: ACTION_GET_CONTEXT,
            });
            const app = await scratchApplication(ctx, world, Tree, 'In Review');

            const spec: TaskGraphSpec = {
                workflowName: `Retry Signal Workflow ${hex()}`,
                tasks: [
                    TaskNode.Human(
                        { tempId: 'ask_retry', name: 'Retry Human Step', description: 'Ask staff and retry signal.', dependsOn: [] },
                        {
                            provider: 'Credentialing',
                            providerConfiguration: { ApplicationID: app.ApplicationID },
                        },
                    ),
                    TaskNode.Wait(
                        {
                            tempId: 'released',
                            name: 'Released After Retry',
                            description: 'Step released after signal retry.',
                            dependsOn: [{ tempId: 'ask_retry', condition: 'succeeded === true' }],
                        },
                        { durationSeconds: 0 },
                    ),
                ],
                durable: true,
                continuation: 'none',
                failureSemantics: 'edges',
            };
            const submitted = await HookGraphs.Submit(spec, system, ctx.Provider);

            const staffTask = await pollUntil(
                async () => {
                    const rows = await FindRows<{ ID: string; Status: string }>(
                        ctx,
                        CredentialingEntity.StaffTask,
                        `ApplicationID = '${Quote(app.ApplicationID)}'`,
                        ['ID', 'Status'],
                        system,
                    );
                    return rows[0] ?? null;
                },
                30_000,
                'StaffTask raised for retry test',
            );

            let threwOnce = false;
            let capturedRetryCount = 0;
            HookTriggers.Seams.Submit = async (req) => {
                capturedRetryCount = req.Spec.tasks[0]?.policy?.retryCount ?? 0;
                return { Success: true, ParentTaskID: randomUUID() };
            };
            StaffTasks.Seams.BeforeSignal = (taskID: string) => {
                if (UUIDsEqual(taskID, staffTask.ID) && !threwOnce) {
                    threwOnce = true;
                    throw new Error('transient failure signalling waiting step');
                }
            };

            try {
                const completed = await new CompleteStaffTaskOperation().Execute(
                    { StaffTaskID: staffTask.ID, Outcome: 'Done', Note: 'Retry test.' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(completed.Success, `CompleteStaffTask succeeded: ${completed.ErrorMessage ?? ''}`);
                Assert(capturedRetryCount >= 1, `EnqueueSignalStaffTask sets retryCount (${capturedRetryCount})`);

                await ActionEngineServer.Instance.Config(false, system, ctx.Provider);
                const signalAction = ActionEngineServer.Instance.GetActionByName('Credentialing: Signal Staff Task');
                Assert(signalAction != null && Boolean(signalAction.IsIdempotent), 'Signal Staff Task action is marked IsIdempotent');

                // First attempt throws via BeforeSignal; workflow remains In Progress
                const attempt1 = await runAction(ctx, 'Credentialing: Signal Staff Task', system, { StaffTaskID: staffTask.ID });
                Assert(!attempt1.Success && threwOnce, 'Signal Staff Task failed on first attempt');

                const midRows = await findFreshRows<{ Status: string }>(
                    ctx,
                    'MJ: Tasks',
                    `ID = '${Quote(submitted.ParentTaskID)}'`,
                    ['Status'],
                    system,
                );
                Assert(midRows[0]?.Status !== 'Complete', 'workflow not yet complete before retry succeeds');

                // Retry attempt succeeds and releases the waiting step -> workflow completes on MJAPI
                const attempt2 = await runAction(ctx, 'Credentialing: Signal Staff Task', system, { StaffTaskID: staffTask.ID });
                Assert(attempt2.Success, `Signal Staff Task retry succeeded: ${attempt2.Message ?? ''}`);

                const finishedParent = await pollUntil(
                    async () => {
                        const rows = await findFreshRows<{ Status: string }>(
                            ctx,
                            'MJ: Tasks',
                            `ID = '${Quote(submitted.ParentTaskID)}'`,
                            ['Status'],
                            system,
                        );
                        return rows[0]?.Status === 'Complete' ? rows[0] : null;
                    },
                    30_000,
                    'workflow completes after Signal Staff Task durable retry',
                );
                AssertEqual(finishedParent.Status, 'Complete', 'workflow released and completed');
            } finally {
                HookTriggers.Seams.Submit = undefined;
                StaffTasks.Seams.BeforeSignal = undefined;
            }
        },
    },
    {
        Id: 'cred-hooks.32',
        Name: 'Task 9 SaveHook and DeleteHook rules (Draft only, Gate stage & timeout, active target only)',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();

            const created = await new CreateProgramOperation().Execute(
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Name: `T9 Hook Binding ${hex()}`,
                    ProgramType: 'Certification',
                    SubjectType: 'Organization',
                    SubjectNoun: 'program',
                    CredentialPrefix: `T9${hex().slice(0, 6).toUpperCase()}`,
                    Description: null,
                    FirstVersionLabel: '2026',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(created.Success && created.Output != null, `CreateProgram succeeded: ${created.ErrorMessage ?? ''}`);
            const draftVersionID = created.Output.VersionID;

            const targetsRes = await new ListHookTargetsOperation().Execute(
                {},
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(targetsRes.Success && targetsRes.Output != null, `ListHookTargets succeeded: ${targetsRes.ErrorMessage ?? ''}`);
            Assert(targetsRes.Output.Actions.length > 0, 'at least one active non-internal action exists');
            const activeAction = targetsRes.Output.Actions[0];

            const noStage = await new SaveHookOperation().Execute(
                {
                    ProgramVersionID: draftVersionID,
                    HookID: null,
                    Name: 'Gate missing stage',
                    StageCode: null,
                    HookPoint: 'Gate',
                    TargetKind: 'Action',
                    TargetID: activeAction.ID,
                    IsBlocking: true,
                    TimeoutHours: 12,
                    OnFailure: 'Hold',
                    Sequence: 1,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!noStage.Success && noStage.ErrorMessage === 'Choose the stage this check guards.', `Gate without stage refused: ${noStage.ErrorMessage ?? ''}`);

            const noTimeout = await new SaveHookOperation().Execute(
                {
                    ProgramVersionID: draftVersionID,
                    HookID: null,
                    Name: 'Gate missing timeout',
                    StageCode: 'In Review',
                    HookPoint: 'Gate',
                    TargetKind: 'Action',
                    TargetID: activeAction.ID,
                    IsBlocking: true,
                    TimeoutHours: null,
                    OnFailure: 'Hold',
                    Sequence: 1,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!noTimeout.Success && noTimeout.ErrorMessage === 'Give this check a time limit so the stage can never be stuck.', `Gate without timeout refused: ${noTimeout.ErrorMessage ?? ''}`);

            const disabledAction = await newRecord<MJActionEntity>(ctx, 'MJ: Actions', system);
            disabledAction.Name = `T9 Disabled Action ${hex()}`;
            disabledAction.Type = 'Custom';
            disabledAction.Status = 'Disabled';
            disabledAction.DriverClass = '__NoSuchDriver';
            await RequireSave(disabledAction, 'create disabled action');

            try {
                const inactiveRefused = await new SaveHookOperation().Execute(
                    {
                        ProgramVersionID: draftVersionID,
                        HookID: null,
                        Name: 'Inactive target check',
                        StageCode: 'In Review',
                        HookPoint: 'Gate',
                        TargetKind: 'Action',
                        TargetID: disabledAction.ID,
                        IsBlocking: true,
                        TimeoutHours: 24,
                        OnFailure: 'Hold',
                        Sequence: 1,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!inactiveRefused.Success && inactiveRefused.ResultCode === 'REFUSED', `inactive Action refused: ${inactiveRefused.ErrorMessage ?? ''}`);
            } finally {
                await disabledAction.Delete();
            }

            const saved = await new SaveHookOperation().Execute(
                {
                    ProgramVersionID: draftVersionID,
                    HookID: null,
                    Name: 'Valid T9 Gate',
                    StageCode: 'In Review',
                    HookPoint: 'Gate',
                    TargetKind: 'Action',
                    TargetID: activeAction.ID,
                    IsBlocking: true,
                    TimeoutHours: 24,
                    OnFailure: 'Hold',
                    Sequence: 1,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(saved.Success && saved.Output != null, `SaveHook created hook: ${saved.ErrorMessage ?? ''}`);
            const hookID = saved.Output.HookID;

            const updated = await new SaveHookOperation().Execute(
                {
                    ProgramVersionID: draftVersionID,
                    HookID: hookID,
                    Name: 'Updated T9 Gate',
                    StageCode: 'Committee',
                    HookPoint: 'Gate',
                    TargetKind: 'Action',
                    TargetID: activeAction.ID,
                    IsBlocking: false,
                    TimeoutHours: 48,
                    OnFailure: 'Pass With Flag',
                    Sequence: 2,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(updated.Success && UUIDsEqual(updated.Output?.HookID, hookID), `SaveHook updated hook: ${updated.ErrorMessage ?? ''}`);

            const deleted = await new DeleteHookOperation().Execute(
                { HookID: hookID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(deleted.Success && UUIDsEqual(deleted.Output?.HookID, hookID), `DeleteHook deleted hook: ${deleted.ErrorMessage ?? ''}`);

            const remaining = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.ProgramVersionHook,
                `ID = '${Quote(hookID)}'`,
                ['ID'],
                system,
            );
            AssertEqual(remaining.length, 0, 'deleted hook row removed');
        },
    },
    {
        Id: 'cred-hooks.33',
        Name: 'Task 9 ListHookTargets excludes Credentialing hook actions and reports IsFlow for agents',
        RequiresMutation: false,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const res = await new ListHookTargetsOperation().Execute(
                {},
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(res.Success && res.Output != null, `ListHookTargets succeeded: ${res.ErrorMessage ?? ''}`);

            const returnedNames = new Set(res.Output.Actions.map((a) => a.Name));
            for (const internalName of CREDENTIALING_INTERNAL_ACTION_NAMES) {
                Assert(!returnedNames.has(internalName), `internal action excluded: ${internalName}`);
            }

            const inactiveActionRows = await FindRows<{ ID: string }>(
                ctx,
                'MJ: Actions',
                `Status <> 'Active'`,
                ['ID'],
                sys(),
            );
            const returnedActionIDs = new Set(res.Output.Actions.map((a) => a.ID.toLowerCase()));
            for (const row of inactiveActionRows) {
                Assert(!returnedActionIDs.has(row.ID.toLowerCase()), `inactive action excluded: ${row.ID}`);
            }

            const agentRows = await FindRows<{ ID: string; Type: string | null }>(
                ctx,
                'MJ: AI Agents',
                `Status = 'Active'`,
                ['ID', 'Type'],
                sys(),
            );
            const byID = new Map(res.Output.Agents.map((a) => [a.ID.toLowerCase(), a]));
            for (const row of agentRows) {
                const target = byID.get(row.ID.toLowerCase());
                Assert(target != null, `active agent listed: ${row.ID}`);
                const expectFlow = (row.Type ?? '').trim().toLowerCase() === 'flow';
                AssertEqual(target.IsFlow, expectFlow, `IsFlow matches agent Type for ${row.ID}`);
            }
        },
    },
    {
        Id: 'cred-hooks.34',
        Name: 'Task 9 GetApplicationDetail reports HasMissingGateRun until RunStageHooks starts the blocking gate',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Tree } = await scratchHookTree(ctx, world, {
                Name: `T9 MissingGate Gate ${hex()}`,
                HookPoint: 'Gate',
                StageCode: 'In Review',
                IsBlocking: true,
                ActionName: ACTION_GET_CONTEXT,
            });

            // Stub TaskGraph submit while advancing Submitted -> In Review so Start Hooks is suppressed and no HookRun exists yet.
            HookTriggers.Seams.Submit = async () => ({ Success: true, ParentTaskID: randomUUID() });
            try {
                const app = await scratchApplication(ctx, world, Tree, 'Submitted');
                const adv = await new AdvanceApplicationOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ExpectedStatus: 'Submitted',
                        To: 'In Review',
                        Note: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(adv.Success && adv.Output?.Status === 'In Review', `advanced to In Review: ${adv.ErrorMessage ?? ''}`);

                const detailBefore = await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(detailBefore.Success && detailBefore.Output != null, `detail before succeeded: ${detailBefore.ErrorMessage ?? ''}`);
                AssertEqual(detailBefore.Output.HasMissingGateRun, true, 'HasMissingGateRun true when blocking Gate has no run');

                const runRes = await new RunStageHooksOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(runRes.Success && (runRes.Output?.HookRunsStarted ?? 0) >= 1, `RunStageHooks started: ${runRes.ErrorMessage ?? ''}`);

                const detailAfter = await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(detailAfter.Success && detailAfter.Output != null, `detail after succeeded: ${detailAfter.ErrorMessage ?? ''}`);
                AssertEqual(detailAfter.Output.HasMissingGateRun, false, 'HasMissingGateRun cleared once Gate run started');
            } finally {
                HookTriggers.Seams.Submit = undefined;
            }
        },
    },
    {
        Id: 'cred-hooks.35',
        Name: 'an On Enter hook on Committee bound to a customer workflow runs once per stage change as the automation user',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const h = hex();
            const wfName = `Committee Entry Workflow ${h}`;

            await AIEngine.Instance.Config(false, system, ctx.Provider);
            const googleVendor = AIEngine.Instance.Vendors.find((v) => v.Name === 'Google');
            Assert(googleVendor != null, 'Google vendor exists in AI engine');
            const chosenModel = await pickGoogleGeminiModel(ctx, googleVendor.ID, ['Gemini 3.1 Flash-Lite', 'Gemini 3.5 Flash-Lite', 'Gemini 3 Flash'], system);
            Assert(chosenModel != null, 'an active LLM is served by the Google vendor through GeminiLLM');
            const contentTypes = await findFreshRows<{ ID: string }>(ctx, 'MJ: Template Content Types', `Name = 'Text'`, ['ID'], system);
            Assert(contentTypes.length > 0, 'Text template content type exists');
            const promptTypes = await findFreshRows<{ ID: string }>(ctx, 'MJ: AI Prompt Types', `Name = 'Chat'`, ['ID'], system);
            Assert(promptTypes.length > 0, 'Chat AI prompt type exists');
            const adminUser = await LoadUserInfo(ctx, 'admin@memberjunction.org');

            const adminSession = await openApiSession('admin@memberjunction.org');
            const staffSession = await openApiSession(world.StaffA.Email);
            let workflowAgentID: string | undefined;
            let promptID: string | undefined;
            try {
                const tmplRes = await gqlMutate<{ CreateMJTemplate: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJTemplateInput!) { CreateMJTemplate(input: $input) { ID } }`,
                    { input: { Name: `Committee Workflow Template ${h}`, UserID: adminUser.ID, IsActive: true } },
                );
                const templateID = tmplRes.CreateMJTemplate.ID;
                await gqlMutate<{ CreateMJTemplateContent: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJTemplateContentInput!) { CreateMJTemplateContent(input: $input) { ID } }`,
                    {
                        input: {
                            TemplateID: templateID,
                            TypeID: contentTypes[0].ID,
                            Priority: 1,
                            IsActive: true,
                            TemplateText: 'Acknowledge Committee entry with the single word OK.',
                        },
                    },
                );
                const promptName = `Committee Workflow Prompt ${h}`;
                const promptRes = await gqlMutate<{ CreateMJAIPrompt: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIPromptInput!) { CreateMJAIPrompt(input: $input) { ID } }`,
                    {
                        input: {
                            Name: promptName,
                            TypeID: promptTypes[0].ID,
                            TemplateID: templateID,
                            SelectionStrategy: 'Specific',
                            ResponseFormat: 'Text',
                            RequireSpecificModels: true,
                            Status: 'Active',
                        },
                    },
                );
                promptID = promptRes.CreateMJAIPrompt.ID;
                await gqlMutate<{ CreateMJAIPromptModel: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIPromptModelInput!) { CreateMJAIPromptModel(input: $input) { ID } }`,
                    {
                        input: {
                            PromptID: promptID,
                            ModelID: chosenModel.ID,
                            VendorID: googleVendor.ID,
                            Priority: 1,
                            Status: 'Active',
                        },
                    },
                );

                // Wait for MJAPI AIEngine metadata listeners to settle before Workflow.Save resolves promptName
                await delayMs(2500);

                const saveOp = new WorkflowSaveOperation();
                const saved = await saveOp.Execute(
                    {
                        spec: {
                            name: wfName,
                            description: 'Phase 1 customer workflow bound as an On Enter Committee hook',
                            status: 'Active',
                            graph: {
                                workflowName: wfName,
                                tasks: [
                                    {
                                        tempId: 'step_1',
                                        name: 'Acknowledge committee stage entry',
                                        description: 'Run customer workflow prompt step on Committee entry',
                                        kind: 'Prompt',
                                        configuration: { promptName },
                                        dependsOn: [],
                                    },
                                ],
                                durable: true,
                            },
                            triggers: [],
                        },
                    },
                    { provider: adminSession, user: adminSession.CurrentUser },
                );
                Assert(
                    saved.Success && saved.Output?.success === true && saved.Output.agentID != null,
                    `Workflow.Save succeeded: ${saved.ErrorMessage ?? saved.Output?.errorMessage ?? 'no agentID'}`,
                );
                workflowAgentID = saved.Output.agentID;

                const { Tree, Hook } = await scratchHookTree(ctx, world, {
                    Name: `Committee Workflow Hook ${h}`,
                    HookPoint: 'On Enter',
                    StageCode: 'Committee',
                    TargetKind: 'Agent',
                    AgentID: workflowAgentID,
                    IsBlocking: false,
                    OnFailure: 'Hold',
                    RequiresExecutiveApproval: true,
                });

                // Allow MJAPI AIEngine metadata listeners to pick up the new Flow agent and ProgramVersionHook
                await delayMs(2500);

                const app = await scratchApplication(ctx, world, Tree, 'Submitted');

                // Submitted -> In Review must NOT fire the Committee On Enter hook
                const toReview = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, ExpectedStatus: 'Submitted', To: 'In Review', Note: null },
                    { provider: staffSession, user: staffSession.CurrentUser },
                );
                Assert(toReview.Success, `Submitted -> In Review succeeded: ${toReview.ErrorMessage ?? ''}`);
                await delayMs(1500);
                const beforeCommitteeRuns = await findFreshRows<{ ID: string }>(
                    ctx,
                    'MJ: AI Agent Runs',
                    `AgentID = '${Quote(workflowAgentID)}'`,
                    ['ID'],
                    system,
                );
                AssertEqual(beforeCommitteeRuns.length, 0, 'non-Committee stage change does not fire Committee hook');

                // In Review -> Committee SHOULD fire once via the automation user
                const toCommittee = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, ExpectedStatus: 'In Review', To: 'Committee', Note: null },
                    { provider: staffSession, user: staffSession.CurrentUser },
                );
                Assert(toCommittee.Success, `In Review -> Committee succeeded: ${toCommittee.ErrorMessage ?? ''}`);

                const hookRuns = await pollUntil(
                    async () => {
                        const list = await findFreshRows<HookRunRow>(
                            ctx,
                            CredentialingEntity.HookRun,
                            `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                            ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                            system,
                        );
                        if (list.length !== 1) return null;
                        if (list[0].Status === 'Failed') {
                            throw new Error(`HookRun failed unexpectedly: ${list[0].Note ?? 'no note'}`);
                        }
                        return list[0].Status === 'Complete' ? list : null;
                    },
                    30_000,
                    'Committee On Enter workflow hook run completes via MJAPI TaskGraphDispatcher',
                );
                AssertEqual(hookRuns.length, 1, 'exactly one HookRun created for Committee entry');

                const autoUser = await automationCaller(ctx);
                const agentRuns = await pollUntil(
                    async () => {
                        const rows = await findFreshRows<{ ID: string; Status: string; UserID: string; ErrorMessage: string | null }>(
                            ctx,
                            'MJ: AI Agent Runs',
                            `AgentID = '${Quote(workflowAgentID ?? '')}'`,
                            ['ID', 'Status', 'UserID', 'ErrorMessage'],
                            system,
                        );
                        if (rows.length !== 1) return null;
                        if (rows[0].Status === 'Failed') {
                            throw new Error(`Workflow agent run failed unexpectedly: ${rows[0].ErrorMessage ?? 'no error'}`);
                        }
                        return rows[0].Status === 'Completed' ? rows : null;
                    },
                    45_000,
                    'customer workflow agent run reaches Completed',
                );
                AssertEqual(agentRuns.length, 1, 'exactly one MJ: AI Agent Runs row fired for Committee On Enter');
                AssertEqual(agentRuns[0].Status, 'Completed', `workflow agent run Completed (${agentRuns[0].ErrorMessage ?? ''})`);
                Assert(UUIDsEqual(agentRuns[0].UserID, autoUser.ID), 'customer workflow ran under Credentialing Automation user');

                // Leaving Committee -> Executive Sign-Off must NOT fire a second Committee On Enter run
                const draft = await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: null,
                        EffectiveDate: new Date().toISOString().slice(0, 10),
                        LetterText: 'Approved by committee.',
                    },
                    { provider: staffSession, user: staffSession.CurrentUser },
                );
                Assert(draft.Success && draft.Output?.DecisionID != null, `SaveDecision succeeded: ${draft.ErrorMessage ?? ''}`);
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const row = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, system);
                    Assert(await row.InnerLoad(CompositeKey.FromID(app.ApplicationID)), 'load app for window close');
                    row.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                    await scope.Save(row);
                });
                const sendExec = await new SendToExecutiveOperation().Execute(
                    { DecisionID: draft.Output.DecisionID },
                    { provider: staffSession, user: staffSession.CurrentUser },
                );
                Assert(sendExec.Success, `Committee -> Executive Sign-Off succeeded: ${sendExec.ErrorMessage ?? ''}`);
                await delayMs(1500);
                const afterExitRuns = await findFreshRows<{ ID: string }>(
                    ctx,
                    'MJ: AI Agent Runs',
                    `AgentID = '${Quote(workflowAgentID)}'`,
                    ['ID'],
                    system,
                );
                AssertEqual(afterExitRuns.length, 1, 'leaving Committee does not fire another Committee On Enter run');
            } finally {
                if (workflowAgentID != null) {
                    await gqlMutate<{ UpdateMJAIAgent?: { ID: string } }>(
                        'admin@memberjunction.org',
                        `mutation ($input: UpdateMJAIAgentInput!) { UpdateMJAIAgent(input: $input) { ID } }`,
                        { input: { ID: workflowAgentID, Status: 'Disabled' } },
                    );
                }
                if (promptID != null) {
                    await gqlMutate<{ UpdateMJAIPrompt?: { ID: string } }>(
                        'admin@memberjunction.org',
                        `mutation ($input: UpdateMJAIPromptInput!) { UpdateMJAIPrompt(input: $input) { ID } }`,
                        { input: { ID: promptID, Status: 'Disabled' } },
                    );
                }
                staffSession.DisposeWebSocketResources();
                adminSession.DisposeWebSocketResources();
            }
        },
    },
    {
        Id: 'cred-hooks.36',
        Name: 'an On Enter hook targeting a small LLM Loop agent records Passed end to end through the real graph',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const h = hex();

            await AIEngine.Instance.Config(false, system, ctx.Provider);
            const loopType = AIEngine.Instance.AgentTypes.find((t) => t.Name === 'Loop');
            Assert(loopType != null, 'Loop agent type exists');

            // Select a stronger active Google Gemini LLM model configured with GeminiLLM in this dev instance
            const googleVendor = AIEngine.Instance.Vendors.find((v) => v.Name === 'Google');
            Assert(googleVendor != null, 'Google vendor exists in AI engine');
            const chosenModel = await pickGoogleGeminiModel(ctx, googleVendor.ID, ['Gemini 3.1 Pro', 'Gemini 3.8 Flash', 'Gemini 3 Flash'], system);
            Assert(chosenModel != null, 'an active LLM is served by the Google vendor through GeminiLLM');

            await ActionEngineServer.Instance.Config(false, system, ctx.Provider);
            const recordCheckAction = ActionEngineServer.Instance.GetActionByName(ACTION_RECORD_CHECK);
            Assert(recordCheckAction != null, `${ACTION_RECORD_CHECK} action exists`);

            const contentTypes = await findFreshRows<{ ID: string }>(
                ctx,
                'MJ: Template Content Types',
                `Name = 'Text'`,
                ['ID'],
                system,
            );
            Assert(contentTypes.length > 0, 'Text template content type exists');

            const promptTypes = await findFreshRows<{ ID: string }>(
                ctx,
                'MJ: AI Prompt Types',
                `Name = 'Chat'`,
                ['ID'],
                system,
            );
            Assert(promptTypes.length > 0, 'Chat AI prompt type exists');

            const adminUser = await LoadUserInfo(ctx, 'admin@memberjunction.org');
            let agentID: string | null = null;
            let promptID: string | null = null;
            try {
                const tmplRes = await gqlMutate<{ CreateMJTemplate: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJTemplateInput!) { CreateMJTemplate(input: $input) { ID } }`,
                    { input: { Name: `Hook LLM Loop Template ${h}`, UserID: adminUser.ID, IsActive: true } },
                );
                const templateID = tmplRes.CreateMJTemplate.ID;

                const promptRes = await gqlMutate<{ CreateMJAIPrompt: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIPromptInput!) { CreateMJAIPrompt(input: $input) { ID } }`,
                    {
                        input: {
                            Name: `Hook LLM Loop Prompt ${h}`,
                            TypeID: promptTypes[0].ID,
                            TemplateID: templateID,
                            SelectionStrategy: 'Specific',
                            ResponseFormat: 'JSON',
                            RequireSpecificModels: true,
                            Status: 'Active',
                        },
                    },
                );
                promptID = promptRes.CreateMJAIPrompt.ID;

                await gqlMutate<{ CreateMJAIPromptModel: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIPromptModelInput!) { CreateMJAIPromptModel(input: $input) { ID } }`,
                    {
                        input: {
                            PromptID: promptID,
                            ModelID: chosenModel.ID,
                            VendorID: googleVendor.ID,
                            Priority: 1,
                            Status: 'Active',
                        },
                    },
                );

                const agentRes = await gqlMutate<{ CreateMJAIAgent: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIAgentInput!) { CreateMJAIAgent(input: $input) { ID } }`,
                    {
                        input: {
                            Name: `Hook LLM Loop Agent ${h}`,
                            Description: 'Credentialing verification LLM Loop hook agent.',
                            TypeID: loopType.ID,
                            ModelSelectionMode: 'Agent',
                            ExecutionMode: 'Sequential',
                            Status: 'Active',
                            ExposeAsAction: false,
                            MaxIterationsPerRun: 3,
                            MaxCostPerRun: 1,
                            MaxTokensPerRun: 40000,
                            AgentTypePromptParams: JSON.stringify({
                                includeForEachDocs: false,
                                includeWhileDocs: false,
                                includeResponseFormDocs: false,
                                includeCommandDocs: false,
                                includeMessageExpansionDocs: false,
                                includeScratchpadDocs: false,
                                includeArtifactToolsDocs: false,
                                includeConversationToolsDocs: false,
                                includePayloadInPrompt: false,
                                includeDateTimeInPrompt: false,
                                includeVariableRefsDocs: false,
                                includeResponseTypeDefinition: {
                                    payload: false,
                                    responseForms: false,
                                    commands: false,
                                    forEach: false,
                                    while: false,
                                    scratchpad: false,
                                    artifactToolCalls: false,
                                    pipeline: false,
                                    decisions: false,
                                    finishIf: false,
                                    tasks: false,
                                    handoff: false,
                                },
                            }),
                        },
                    },
                );
                agentID = agentRes.CreateMJAIAgent.ID;

                await gqlMutate<{ CreateMJAIAgentPrompt: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIAgentPromptInput!) { CreateMJAIAgentPrompt(input: $input) { ID } }`,
                    { input: { AgentID: agentID, PromptID: promptID, ExecutionOrder: 0, Status: 'Active' } },
                );

                await gqlMutate<{ CreateMJAIAgentAction: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJAIAgentActionInput!) { CreateMJAIAgentAction(input: $input) { ID } }`,
                    { input: { AgentID: agentID, ActionID: recordCheckAction.ID, MaxExecutionsPerRun: 1, Status: 'Active' } },
                );

                const { Tree, Hook } = await scratchHookTree(ctx, world, {
                    Name: `LLM Loop Hook ${h}`,
                    HookPoint: 'On Enter',
                    StageCode: 'In Review',
                    TargetKind: 'Agent',
                    AgentID: agentID,
                    IsBlocking: false,
                    OnFailure: 'Hold',
                });
                const app = await scratchApplication(ctx, world, Tree, 'Submitted');

                await gqlMutate<{ CreateMJTemplateContent: { ID: string } }>(
                    'admin@memberjunction.org',
                    `mutation ($input: CreateMJTemplateContentInput!) { CreateMJTemplateContent(input: $input) { ID } }`,
                    {
                        input: {
                            TemplateID: templateID,
                            TypeID: contentTypes[0].ID,
                            Priority: 1,
                            IsActive: true,
                            TemplateText: [
                                'You are a Credentialing verification hook agent.',
                                `You MUST execute "${ACTION_RECORD_CHECK}" on turn 1 before completing your task.`,
                                'NEVER emit "step": "Success" on turn 1 or before you see the action execution result in conversation history.',
                                `Read the exact "HookRunID" UUID from the ## Task input JSON payload in the user message, and respond on turn 1 with EXACTLY this JSON action call (replacing <HOOK_RUN_ID> with the UUID from Task input):`,
                                JSON.stringify(
                                    {
                                        nextStep: {
                                            step: 'Actions',
                                            terminate: false,
                                            actions: [
                                                {
                                                    name: ACTION_RECORD_CHECK,
                                                    params: {
                                                        HookRunID: '<HOOK_RUN_ID>',
                                                        ApplicationID: app.ApplicationID,
                                                        Result: 'Passed',
                                                        Summary: 'Verified by LLM Loop agent.',
                                                    },
                                                },
                                            ],
                                            reasoning: `Invoke ${ACTION_RECORD_CHECK} for this HookRun.`,
                                        },
                                    },
                                    null,
                                    2,
                                ),
                                `Only AFTER the action result for "${ACTION_RECORD_CHECK}" appears in conversation history, respond with:`,
                                '{"nextStep":{"step":"Success","terminate":true,"message":"Recorded Passed check."}}',
                            ].join('\n'),
                        },
                    },
                );

                // Wait past MJAPI's 1.5s AIEngine & TemplateEngineBase debounce window before triggering
                await delayMs(2500);

                const adv = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(adv.Success, `Submitted -> In Review succeeded: ${adv.ErrorMessage ?? ''}`);

                const run = await pollUntil(
                    async () => {
                        const list = await findFreshRows<HookRunRow>(
                            ctx,
                            CredentialingEntity.HookRun,
                            `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                            ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                            system,
                        );
                        if (list.length !== 1) return null;
                        if (list[0].Status === 'Failed') {
                            throw new Error(`HookRun failed unexpectedly: ${list[0].Note ?? 'no note'}`);
                        }
                        return list[0].Status === 'Complete' ? list[0] : null;
                    },
                    // A real model call: this agent's runs have taken 26-85 s of model time alone, before the
                    // dispatcher's pickup, so the wait covers that spread (the bundle's budget is 600 s).
                    180_000,
                    'LLM Loop hook run completes via MJAPI TaskGraphDispatcher',
                );

                const checksWritten = await checksForRun(ctx, run.ID);
                AssertEqual(checksWritten.length, 1, 'LLM Loop agent wrote one ApplicationCheck');
                AssertEqual(checksWritten[0].Result, 'Passed', 'LLM Loop agent recorded Result = Passed');

                const autoUser = await automationCaller(ctx);
                const agentRuns = await findFreshRows<{ ID: string; Status: string; UserID: string; ErrorMessage: string | null }>(
                    ctx,
                    'MJ: AI Agent Runs',
                    `AgentID = '${Quote(agentID)}'`,
                    ['ID', 'Status', 'UserID', 'ErrorMessage'],
                    system,
                );
                AssertEqual(agentRuns.length, 1, 'exactly one MJ: AI Agent Runs row exists for the Loop agent');
                AssertEqual(agentRuns[0].Status, 'Completed', `Agent run status is Completed (${agentRuns[0].ErrorMessage ?? ''})`);
                Assert(UUIDsEqual(agentRuns[0].UserID, autoUser.ID), 'LLM Loop agent ran under Credentialing Automation user');
            } finally {
                if (agentID != null) {
                    await gqlMutate<{ UpdateMJAIAgent?: { ID: string } }>(
                        'admin@memberjunction.org',
                        `mutation ($input: UpdateMJAIAgentInput!) { UpdateMJAIAgent(input: $input) { ID } }`,
                        { input: { ID: agentID, Status: 'Disabled' } },
                    );
                }
                if (promptID != null) {
                    await gqlMutate<{ UpdateMJAIPrompt?: { ID: string } }>(
                        'admin@memberjunction.org',
                        `mutation ($input: UpdateMJAIPromptInput!) { UpdateMJAIPrompt(input: $input) { ID } }`,
                        { input: { ID: promptID, Status: 'Disabled' } },
                    );
                }
            }
        },
    },
    {
        Id: 'cred-hooks.37',
        Name: "a blocking Gate whose agent outlives its step timeout ends the run Failed with the dispatcher's timeout message and holds the gate at Needs Review",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const h = hex();

            await ActionEngineServer.Instance.Config(false, system, ctx.Provider);
            const delayAction = ActionEngineServer.Instance.GetActionByName(ACTION_DELAY);
            Assert(delayAction != null, `${ACTION_DELAY} action exists`);

            const innerSubmitter = GetTaskGraphSubmitter();
            Assert(innerSubmitter != null, 'this process has a durable task-graph submitter');

            let agentID: string | null = null;
            try {
                // The slow target: a deterministic Flow agent whose only step waits far longer than the
                // step budget. The agent runs in MJAPI's dispatcher, so it is created through MJAPI.
                agentID = await createScratchFlowAgent(ctx, `Hook Slow Flow Agent ${h}`, {
                    Name: 'Wait',
                    ActionID: delayAction.ID,
                    ActionInputMapping: { DelayMs: SLOW_TARGET_DELAY_MS },
                });

                const hookName = `Slow Gate ${h}`;
                const { Tree, Hook } = await scratchHookTree(ctx, world, {
                    Name: hookName,
                    HookPoint: 'Gate',
                    StageCode: 'In Review',
                    IsBlocking: true,
                    TimeoutHours: SMALLEST_HOOK_TIMEOUT_HOURS,
                    OnFailure: 'Hold',
                    TargetKind: 'Agent',
                    AgentID: agentID,
                });
                const app = await scratchApplication(ctx, world, Tree, 'In Review');
                const stageChange = await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const row = await newRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                        ctx,
                        CredentialingEntity.ApplicationStageChange,
                        system,
                    );
                    row.ApplicationID = app.ApplicationID;
                    row.SubjectID = app.SubjectID;
                    row.FromStatus = 'Submitted';
                    row.ToStatus = 'In Review';
                    row.ChangedByUserID = world.StaffA.ID;
                    row.ChangedAt = new Date();
                    row.Note = null;
                    await scope.Save(row);
                    return row;
                });

                // Past MJAPI's AIEngine debounce, and this process's engine reloaded, so both sides see the agent.
                await delayMs(2500);
                await AIEngine.Instance.Config(true, system, ctx.Provider);

                // The smallest budget a hook allows is one hour. The submitter below keeps the graph
                // HookRuns builds, records it, and shortens only the timeout the dispatcher enforces,
                // so the row does not wait an hour.
                const compressing = new TimeoutCompressingSubmitter(innerSubmitter, COMPRESSED_STEP_TIMEOUT_SECONDS);
                RegisterTaskGraphSubmitter(compressing);
                try {
                    const started = await runAction(ctx, ACTION_START_HOOKS, system, {
                        TriggerEntity: 'Application Stage Changes',
                        RecordID: stageChange.ID,
                        Point: 'On Enter',
                    });
                    Assert(started.Success, `Start Hooks submitted the gate graph: ${started.Message ?? ''}`);
                } finally {
                    RegisterTaskGraphSubmitter(null);
                }

                AssertEqual(compressing.Submitted.length, 1, 'HookRuns submitted one graph');
                const builtTarget = compressing.Submitted[0].tasks.find((t) => t.tempId === 'target');
                Assert(builtTarget != null, 'the built graph has a target step');
                AssertEqual(
                    builtTarget.policy?.timeoutSeconds,
                    SMALLEST_HOOK_TIMEOUT_HOURS * 3600,
                    "the hook's TimeoutHours reached the target step's policy.timeoutSeconds",
                );

                const startedRuns = await findFreshRows<HookRunRow>(
                    ctx,
                    CredentialingEntity.HookRun,
                    `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                    ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                    system,
                );
                AssertEqual(startedRuns.length, 1, 'one HookRun for the gate');
                const parentTaskID = startedRuns[0].ParentTaskID;
                Assert(parentTaskID != null, 'HookRun linked to its graph');

                const failedRun = await pollUntil(
                    async () => {
                        const list = await findFreshRows<HookRunRow>(
                            ctx,
                            CredentialingEntity.HookRun,
                            `ID = '${Quote(startedRuns[0].ID)}'`,
                            ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                            system,
                        );
                        const row = list[0];
                        if (row == null) return null;
                        if (row.Status === 'Complete') {
                            throw new Error(`the slow gate run completed instead of timing out: ${row.Note ?? 'no note'}`);
                        }
                        return row.Status === 'Failed' ? row : null;
                    },
                    60_000,
                    'slow gate run ends Failed through the step timeout',
                );

                // MJ's StepTimeoutMessage (task-graph step-timeout.ts), which the package does not export.
                const timeoutMessage =
                    `Step '${hookName}' exceeded its timeout of ${COMPRESSED_STEP_TIMEOUT_SECONDS} seconds and was abandoned. ` +
                    `Its work could not be stopped and may still complete, so its effects are unknown rather than absent.`;
                const steps = await findFreshRows<StepRow>(
                    ctx,
                    'MJ: Tasks',
                    `ParentID = '${Quote(parentTaskID)}'`,
                    ['ID', 'Name', 'Status', 'ErrorMessage', 'StartedAt', 'CompletedAt', 'Configuration'],
                    system,
                );
                const target = steps.find((s) => s.Name === hookName);
                Assert(target != null, 'target step exists');
                AssertEqual(target.Status, 'Failed', 'target step Failed');
                AssertEqual(target.ErrorMessage, timeoutMessage, 'target step carries the step-timeout message');
                const storedPolicy = parseStepPolicy(target.Configuration);
                AssertEqual(storedPolicy?.timeoutSeconds, COMPRESSED_STEP_TIMEOUT_SECONDS, 'target step stored the enforced budget');
                Assert(target.StartedAt != null && target.CompletedAt != null, 'target step recorded its start and end');
                const ranMs = new Date(target.CompletedAt).getTime() - new Date(target.StartedAt).getTime();
                Assert(
                    ranMs < SLOW_TARGET_DELAY_MS,
                    `target step was abandoned (${ranMs}ms) before its ${SLOW_TARGET_DELAY_MS}ms body could finish`,
                );
                const finishFailed = steps.find((s) => s.Name === 'Finish failed hook run');
                const finishComplete = steps.find((s) => s.Name === 'Finish hook run');
                Assert(finishFailed != null && finishFailed.Status === 'Complete', 'Finish Hook Run (Failed) ran');
                Assert(finishComplete != null && finishComplete.Status === 'Skipped', 'Finish Hook Run (Complete) skipped');

                AssertEqual(failedRun.Note, timeoutMessage, 'HookRun.Note is the step-timeout message');

                const gateChecks = await checksForRun(ctx, failedRun.ID);
                AssertEqual(gateChecks.length, 1, 'Hold wrote one gate check');
                AssertEqual(gateChecks[0].Result, 'Needs Review', 'gate held at Needs Review');
                AssertEqual(gateChecks[0].Summary, `The automation could not finish: ${timeoutMessage}`, 'gate check names the timeout');
                AssertEqual(Boolean(gateChecks[0].IsCurrent), true, 'gate check is current');

                const blocked = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, ExpectedStatus: 'In Review', To: 'Committee', Note: null },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(
                    !blocked.Success &&
                        (blocked.ErrorMessage ?? '').includes(`"${hookName}" has not passed. Open the application's checks to see why.`),
                    `Advance out of In Review refused by the held gate: ${blocked.ErrorMessage ?? ''}`,
                );
            } finally {
                if (agentID != null) {
                    await disableScratchAgent(agentID);
                }
            }
        },
    },
    {
        Id: 'cred-hooks.38',
        Name: 'an On Enter hook targeting a deterministic Flow agent reads HookRunID from its payload and records the check',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();
            const h = hex();

            await ActionEngineServer.Instance.Config(false, system, ctx.Provider);
            const recordCheckAction = ActionEngineServer.Instance.GetActionByName(ACTION_RECORD_CHECK);
            Assert(recordCheckAction != null, `${ACTION_RECORD_CHECK} action exists`);

            const summary = `Recorded by a Flow agent from its payload (${h}).`;
            let agentID: string | null = null;
            try {
                // No prompt anywhere: the only way HookRunID reaches the action is the step's input
                // arriving as the agent run's payload, bound through `payload.HookRunID`.
                agentID = await createScratchFlowAgent(ctx, `Hook Payload Flow Agent ${h}`, {
                    Name: 'Record Check',
                    ActionID: recordCheckAction.ID,
                    ActionInputMapping: {
                        HookRunID: 'payload.HookRunID',
                        ApplicationID: 'payload.ApplicationID',
                        Result: 'static:Passed',
                        Summary: `static:${summary}`,
                    },
                });

                const { Tree, Hook } = await scratchHookTree(ctx, world, {
                    Name: `Payload Flow Hook ${h}`,
                    HookPoint: 'On Enter',
                    StageCode: 'In Review',
                    TargetKind: 'Agent',
                    AgentID: agentID,
                    IsBlocking: false,
                    OnFailure: 'Hold',
                });
                const app = await scratchApplication(ctx, world, Tree, 'Submitted');

                // Past MJAPI's AIEngine debounce, so its dispatcher sees the agent and its step.
                await delayMs(2500);

                const adv = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(adv.Success, `Submitted -> In Review succeeded: ${adv.ErrorMessage ?? ''}`);

                const run = await pollUntil(
                    async () => {
                        const list = await findFreshRows<HookRunRow>(
                            ctx,
                            CredentialingEntity.HookRun,
                            `ProgramVersionHookID = '${Quote(Hook.ID)}' AND ApplicationID = '${Quote(app.ApplicationID)}'`,
                            ['ID', 'ProgramVersionHookID', 'ApplicationID', 'SubjectID', 'TriggerKey', 'Status', 'ParentTaskID', 'Note'],
                            system,
                        );
                        if (list.length !== 1) return null;
                        if (list[0].Status === 'Failed') {
                            throw new Error(`HookRun failed: ${list[0].Note ?? 'no note'}`);
                        }
                        return list[0].Status === 'Complete' ? list[0] : null;
                    },
                    60_000,
                    'Flow agent hook run completes via MJAPI TaskGraphDispatcher',
                );

                const recorded = await checksForRun(ctx, run.ID);
                AssertEqual(recorded.length, 1, 'the Flow agent recorded one ApplicationCheck');
                AssertEqual(recorded[0].Result, 'Passed', 'recorded Result is Passed');
                AssertEqual(recorded[0].Summary, summary, 'recorded Summary is the bound static value');
                Assert(UUIDsEqual(recorded[0].ApplicationID, app.ApplicationID), 'check is on the application from the payload');

                const autoUser = await automationCaller(ctx);
                const agentRuns = await findFreshRows<AgentRunRow>(
                    ctx,
                    'MJ: AI Agent Runs',
                    `AgentID = '${Quote(agentID)}'`,
                    ['ID', 'Status', 'UserID', 'ErrorMessage', 'StartingPayload'],
                    system,
                );
                AssertEqual(agentRuns.length, 1, 'exactly one run of the Flow agent');
                AssertEqual(agentRuns[0].Status, 'Completed', `Flow agent run Completed (${agentRuns[0].ErrorMessage ?? ''})`);
                Assert(UUIDsEqual(agentRuns[0].UserID, autoUser.ID), 'Flow agent ran as the Credentialing Automation user');
                const startingPayload = parseJSONRecord(agentRuns[0].StartingPayload);
                Assert(
                    typeof startingPayload?.HookRunID === 'string' && UUIDsEqual(startingPayload.HookRunID, run.ID),
                    `the run started from the step input as its payload (${agentRuns[0].StartingPayload ?? 'null'})`,
                );
            } finally {
                if (agentID != null) {
                    await disableScratchAgent(agentID);
                }
            }
        },
    },
];

/** The MJ core action the slow Gate's Flow agent waits in. */
const ACTION_DELAY = 'Delay';
/** `CK_ProgramVersionHook_TimeoutHours`: a hook's time limit is a whole number of hours, at least 1. */
const SMALLEST_HOOK_TIMEOUT_HOURS = 1;
/** The step budget the dispatcher enforces in cred-hooks.37 in place of the hook's hour. */
const COMPRESSED_STEP_TIMEOUT_SECONDS = 5;
/** How long the slow Gate's agent waits: far past the budget, so only the timeout can end its step. */
const SLOW_TARGET_DELAY_MS = 45_000;

/**
 * Hands every graph to the real durable submitter with each step's `policy.timeoutSeconds`
 * replaced by a short budget, keeping the graph exactly as built in {@link Submitted}.
 *
 * Registered only for the duration of one in-process Start Hooks call, through MJ's
 * `RegisterTaskGraphSubmitter` seam, so the dispatcher enforces seconds where the hook asked for an hour.
 */
class TimeoutCompressingSubmitter extends TaskGraphSubmitter {
    public override readonly SupportsSecurityEnvelope: boolean;
    public readonly Submitted: TaskGraphSpec[] = [];

    public constructor(
        private readonly inner: TaskGraphSubmitter,
        private readonly budgetSeconds: number,
    ) {
        super();
        this.SupportsSecurityEnvelope = inner.SupportsSecurityEnvelope;
    }

    public async Submit(request: TaskGraphSubmitRequest): Promise<TaskGraphSubmitOutcome> {
        this.Submitted.push(request.Spec);
        const tasks = request.Spec.tasks.map((node) =>
            node.policy?.timeoutSeconds != null ? { ...node, policy: { ...node.policy, timeoutSeconds: this.budgetSeconds } } : node,
        );
        return this.inner.Submit({ ...request, Spec: { ...request.Spec, tasks } });
    }
}

interface StepRow {
    ID: string;
    Name: string;
    Status: string;
    ErrorMessage: string | null;
    StartedAt: string | null;
    CompletedAt: string | null;
    Configuration: string | null;
}

interface AgentRunRow {
    ID: string;
    Status: string;
    UserID: string;
    ErrorMessage: string | null;
    StartingPayload: string | null;
}

function parseJSONRecord(json: string | null): Record<string, unknown> | null {
    if (json == null) return null;
    const parsed: unknown = JSON.parse(json);
    return parsed != null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
}

function parseStepPolicy(configuration: string | null): { timeoutSeconds?: number } | null {
    const policy = parseJSONRecord(configuration)?.policy;
    return policy != null && typeof policy === 'object' && !Array.isArray(policy) ? (policy as { timeoutSeconds?: number }) : null;
}

/**
 * Creates an Active scratch Flow agent with one starting Action step, through MJAPI so its
 * AIEngine (which the dispatcher runs the agent from) sees both rows. Returns the agent ID.
 */
async function createScratchFlowAgent(
    ctx: IntegrationCheckContext,
    name: string,
    step: { Name: string; ActionID: string; ActionInputMapping: Record<string, string | number> },
): Promise<string> {
    await AIEngine.Instance.Config(false, sys(), ctx.Provider);
    const flowType = AIEngine.Instance.AgentTypes.find((t) => t.Name === 'Flow');
    Assert(flowType != null, 'Flow agent type exists');
    const agentRes = await gqlMutate<{ CreateMJAIAgent: { ID: string } }>(
        'admin@memberjunction.org',
        `mutation ($input: CreateMJAIAgentInput!) { CreateMJAIAgent(input: $input) { ID } }`,
        {
            input: {
                Name: name,
                Description: 'Credentialing hook check scratch Flow agent.',
                TypeID: flowType.ID,
                ExecutionMode: 'Sequential',
                Status: 'Active',
                ExposeAsAction: false,
            },
        },
    );
    const agentID = agentRes.CreateMJAIAgent.ID;
    await gqlMutate<{ CreateMJAIAgentStep: { ID: string } }>(
        'admin@memberjunction.org',
        `mutation ($input: CreateMJAIAgentStepInput!) { CreateMJAIAgentStep(input: $input) { ID } }`,
        {
            input: {
                AgentID: agentID,
                Name: step.Name,
                StepType: 'Action',
                ActionID: step.ActionID,
                StartingStep: true,
                Status: 'Active',
                ActionInputMapping: JSON.stringify(step.ActionInputMapping),
            },
        },
    );
    return agentID;
}

async function disableScratchAgent(agentID: string): Promise<void> {
    await gqlMutate<{ UpdateMJAIAgent?: { ID: string } }>(
        'admin@memberjunction.org',
        `mutation ($input: UpdateMJAIAgentInput!) { UpdateMJAIAgent(input: $input) { ID } }`,
        { input: { ID: agentID, Status: 'Disabled' } },
    );
}

interface HookRunRow {
    ID: string;
    ProgramVersionHookID: string;
    ApplicationID: string | null;
    SubjectID: string;
    TriggerKey: string;
    Status: HookRunEntity['Status'];
    ParentTaskID: string | null;
    Note: string | null;
}

/**
 * The prompt pins one model and one vendor (`SelectionStrategy = 'Specific'`), so the pair must be one the AI
 * engine can actually run: an active LLM whose Google vendor row is active and uses the GeminiLLM driver.
 * A model can be active while its Google inference row is not (Gemini 2.5 Flash here), which leaves the
 * prompt with no candidate. Picks the first preferred name that qualifies, else any qualifying model.
 */
async function pickGoogleGeminiModel(
    ctx: IntegrationCheckContext,
    googleVendorID: string,
    preferredNames: readonly string[],
    asUser: UserInfo,
): Promise<{ ID: string; Name: string } | undefined> {
    const served = await findFreshRows<{ ModelID: string }>(
        ctx,
        'MJ: AI Model Vendors',
        `VendorID = '${Quote(googleVendorID)}' AND Status = 'Active' AND DriverClass = 'GeminiLLM'`,
        ['ModelID'],
        asUser,
    );
    const models = (
        await findFreshRows<{ ID: string; Name: string }>(ctx, 'MJ: AI Models', `IsActive = 1 AND AIModelType = 'LLM'`, ['ID', 'Name'], asUser)
    ).filter((m) => served.some((v) => UUIDsEqual(v.ModelID, m.ID)));
    return preferredNames.map((n) => models.find((m) => m.Name === n)).find((m) => m != null) ?? models[0];
}

async function findFreshRows<T extends object>(
    ctx: IntegrationCheckContext,
    entityName: string,
    filter: string,
    fields: string[],
    asUser: UserInfo,
): Promise<T[]> {
    const res = await RunView.FromMetadataProvider(ctx.Provider).RunView<T>(
        {
            EntityName: entityName,
            ExtraFilter: filter,
            Fields: fields,
            IgnoreMaxRows: true,
            ResultType: 'simple',
            BypassCache: true,
        },
        asUser,
    );
    Assert(res.Success, `RunView ${entityName} failed: ${res.ErrorMessage ?? 'unknown'}`);
    return res.Results ?? [];
}

async function pollUntil<T>(fn: () => Promise<T | null>, timeoutMs: number, label: string): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const result = await fn();
        if (result != null) {
            return result;
        }
        await delayMs(300);
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${label}`);
}

const GRAPHQL_PROVIDER_SINGLETON_KEY = '___SINGLETON__GraphQLDataProvider';

async function delayMs(ms: number): Promise<void> {
    await new Promise((r) => setTimeout(r, ms));
}

async function devLoginToken(apiUrl: string, email: string): Promise<string> {
    const resp = await fetch(new URL('/auth/dev-login', apiUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
    });
    const body = (await resp.json()) as { token?: string; error?: string };
    if (!resp.ok || !body.token) {
        throw new Error(`dev-login for ${email} failed (${resp.status}): ${body.error ?? 'no token'}`);
    }
    return body.token;
}

function newIsolatedGraphQLProvider(): GraphQLDataProvider {
    const store = GetGlobalObjectStore();
    const singleton = store?.[GRAPHQL_PROVIDER_SINGLETON_KEY];
    if (store) {
        delete store[GRAPHQL_PROVIDER_SINGLETON_KEY];
    }
    try {
        return new GraphQLDataProvider();
    } finally {
        if (store) {
            store[GRAPHQL_PROVIDER_SINGLETON_KEY] = singleton;
        }
    }
}

async function gqlMutate<T>(
    email: string,
    query: string,
    variables: Record<string, unknown>,
): Promise<T> {
    const port = process.env.GRAPHQL_PORT || '4050';
    const rootPath = process.env.GRAPHQL_ROOT_PATH ?? '/graphql';
    const baseOrigin = process.env.MJAPI_URL ?? `http://localhost:${port}`;
    const gqlUrl = process.env.MJAPI_URL ?? `http://localhost:${port}${rootPath.startsWith('/') ? rootPath : `/${rootPath}`}`;
    const token = await devLoginToken(baseOrigin, email);
    const resp = await fetch(gqlUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query, variables }),
    });
    const body = (await resp.json()) as { data?: T; errors?: Array<{ message?: string }> };
    if (!resp.ok || (Array.isArray(body.errors) && body.errors.length > 0) || body.data == null) {
        const msg = body.errors?.map((e) => e.message).join('; ') ?? `HTTP ${resp.status}`;
        throw new Error(`GraphQL mutation failed: ${msg}`);
    }
    return body.data;
}

async function openApiSession(email: string): Promise<GraphQLDataProvider> {
    const port = process.env.GRAPHQL_PORT || '4050';
    const rootPath = process.env.GRAPHQL_ROOT_PATH ?? '/';
    const baseOrigin = process.env.MJAPI_URL ?? `http://localhost:${port}`;
    const gqlUrl = process.env.MJAPI_URL ?? `http://localhost:${port}${rootPath.startsWith('/') ? rootPath : `/${rootPath}`}`;
    const token = await devLoginToken(baseOrigin, email);
    const provider = newIsolatedGraphQLProvider();
    const config = new GraphQLProviderConfigData(token, gqlUrl, '', () => devLoginToken(baseOrigin, email), '__mj');
    const ok = await provider.Config(config, undefined, true);
    Assert(ok, `GraphQL session configured for ${email}`);
    return provider;
}

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
