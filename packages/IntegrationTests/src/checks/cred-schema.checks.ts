import { randomUUID } from 'node:crypto';
import { DatabaseProviderBase, type BaseEntity } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import { CREDENTIALING_SPACE_TYPES, CredentialingEntity, DecisionRules, NOT_FOUND_REASON, OPERATION_ONLY_REASON, ProgramRules, type ProgramType } from '@mj-biz-apps/credentialing-core';
import { FormAuthoringEngine } from '@mj-biz-apps/forms-core-entities-server';
import type { mjBizAppsFormsFormResponseEntity } from '@mj-biz-apps/forms-entities';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStandardScopeEntity,
    mjBizAppsCredentialingAssessmentResultEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialScopeEntity,
    mjBizAppsCredentialingCredentialStatusChangeEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingDecisionConditionStandardEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingDecisionScopeEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramOutcomeEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingReportResponseEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingReviewTeamEntity,
    mjBizAppsCredentialingSectionEntity,
    mjBizAppsCredentialingSiteVisitEntity,
    mjBizAppsCredentialingSiteVisitInterviewEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingSubjectEntity,
    mjBizAppsCredentialingTeamReportEntity,
    mjBizAppsCredentialingTeamReportFindingEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AssertBrokenKey, FindRows, MissingReference, Quote, RequireDelete, RequireSave, UniqueKey, type BrokenKey } from '../wire.js';
import { GetApplicantWorldWriter, type ApplicantWorldScope } from '../world/applicant-world.js';

type ProgramEntity = mjBizAppsCredentialingProgramEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type VersionStageEntity = mjBizAppsCredentialingProgramVersionStageEntity;
type VersionHookEntity = mjBizAppsCredentialingProgramVersionHookEntity;

class SchemaRolledBack extends Error {
    constructor() {
        super('Schema check rolls its rows back.');
        this.name = 'SchemaRolledBack';
    }
}

async function rolledBack(
    ctx: IntegrationCheckContext,
    work: (scope: ApplicantWorldScope, system: IntegrationCheckContext['User']) => Promise<void>,
): Promise<void> {
    const writer = GetApplicantWorldWriter();
    Assert(writer != null, 'server-side OperationWrite writer is required');
    try {
        await writer.Run(ctx.Provider, async (scope) => {
            await work(scope, writer.WriterUser());
            throw new SchemaRolledBack();
        });
    } catch (err: unknown) {
        if (!(err instanceof SchemaRolledBack)) {
            throw err;
        }
    }
}

/** What a refusal must show: one of these texts, or the key the save broke. */
type ExpectedRefusal = string | readonly string[] | BrokenKey;

function isBrokenKey(expected: ExpectedRefusal | undefined): expected is BrokenKey {
    return typeof expected === 'object' && 'Kind' in expected;
}

/**
 * Saves through the scope and requires a refusal. `expected` is the key the save breaks, or what the refusal may
 * contain: a CHECK constraint's name, and the sentence of the validator CodeGen generates from it, which refuses first.
 */
async function expectScopeRefused(scope: ApplicantWorldScope, entity: BaseEntity, label: string, expected?: ExpectedRefusal): Promise<void> {
    let message: string | null = null;
    try {
        await scope.Save(entity);
    } catch (err: unknown) {
        message = err instanceof Error ? err.message : String(err);
    }
    assertEntityRefusal(entity, message, label, expected);
}

interface ScratchVersion {
    Program: ProgramEntity;
    Version: VersionEntity;
}

async function createScratchDraftVersion(ctx: IntegrationCheckContext): Promise<ScratchVersion> {
    const orgs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID']);
    Assert(orgs.length > 0, 'at least one AccreditingOrganization exists');
    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
    const program = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, ctx.User);
    program.NewRecord();
    program.AccreditingOrganizationID = orgs[0].ID;
    program.Name = `Schema Stage Check ${hex}`;
    program.ProgramType = 'Certification';
    program.SubjectType = 'Person';
    program.SubjectNoun = 'professional';
    program.CredentialPrefix = `S${hex.toUpperCase()}`;
    await RequireSave(program, 'scratch program');

    const version = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, ctx.User);
    version.NewRecord();
    version.ProgramID = program.ID;
    version.Label = '2027';
    version.Status = 'Draft';
    await RequireSave(version, 'scratch version');
    return { Program: program, Version: version };
}

async function findAnyActionID(ctx: IntegrationCheckContext): Promise<string> {
    const actions = await FindRows<{ ID: string }>(ctx, 'MJ: Actions', '', ['ID']);
    Assert(actions.length > 0, 'at least one MJ: Actions row exists');
    return actions[0].ID;
}

async function newStage(ctx: IntegrationCheckContext, versionID: string, stageCode: VersionStageEntity['StageCode'], windowDays: number | null): Promise<VersionStageEntity> {
    const stage = await ctx.Provider.GetEntityObject<VersionStageEntity>(CredentialingEntity.ProgramVersionStage, ctx.User);
    stage.NewRecord();
    stage.ProgramVersionID = versionID;
    stage.StageCode = stageCode;
    stage.WindowDays = windowDays;
    return stage;
}

async function newHook(
    ctx: IntegrationCheckContext,
    versionID: string,
    fields: Partial<Pick<VersionHookEntity, 'Name' | 'HookPoint' | 'StageCode' | 'TargetKind' | 'ActionID' | 'AgentID' | 'IsBlocking' | 'TimeoutHours' | 'OnFailure' | 'Sequence'>>,
): Promise<VersionHookEntity> {
    const hook = await ctx.Provider.GetEntityObject<VersionHookEntity>(CredentialingEntity.ProgramVersionHook, ctx.User);
    hook.NewRecord();
    hook.ProgramVersionID = versionID;
    hook.Name = fields.Name ?? 'Schema check hook';
    hook.HookPoint = fields.HookPoint ?? 'On Enter';
    hook.StageCode = fields.StageCode !== undefined ? fields.StageCode : 'In Review';
    hook.TargetKind = fields.TargetKind ?? 'Action';
    hook.ActionID = fields.ActionID !== undefined ? fields.ActionID : null;
    hook.AgentID = fields.AgentID !== undefined ? fields.AgentID : null;
    hook.IsBlocking = fields.IsBlocking ?? false;
    hook.TimeoutHours = fields.TimeoutHours !== undefined ? fields.TimeoutHours : null;
    hook.OnFailure = fields.OnFailure ?? 'Hold';
    hook.Sequence = fields.Sequence ?? 0;
    return hook;
}

/**
 * Saves `entity` and asserts the save is refused. `expected` is the key the save breaks, or texts of which the refusal
 * must contain one: a rule can be refused by the database's CHECK constraint or, first, by the validator CodeGen
 * generates from it.
 */
async function expectRefusedSave(entity: BaseEntity, label: string, expected?: ExpectedRefusal): Promise<void> {
    let message: string | null = null;
    try {
        const saved = await entity.Save();
        if (!saved) {
            message = entity.LatestResult?.CompleteMessage ?? '';
        }
    } catch (err: unknown) {
        message = err instanceof Error ? err.message : String(err);
    }
    assertEntityRefusal(entity, message, label, expected);
}

/**
 * True where this process can open an operation's write scope (the server transport, `mj test run`). The client
 * harness has no writer: over the wire a hook is never saved, so its checks assert the refusal a client gets.
 */
function canSaveHooks(): boolean {
    return GetApplicantWorldWriter() != null;
}

/**
 * Saves `hook` inside an operation's write scope, the only place a hook is written
 * (ProgramVersionHookEntityServer); throws the hook's refusal.
 */
async function saveHook(ctx: IntegrationCheckContext, hook: VersionHookEntity): Promise<void> {
    const writer = GetApplicantWorldWriter();
    Assert(writer != null, 'server-side OperationWrite writer is required');
    await writer.Run(ctx.Provider, (scope) => scope.Save(hook));
}

/**
 * {@link expectRefusedSave} for a hook. On the server transport the save runs inside an operation's write scope, so
 * the hook's own rules answer. On the client transport there is no write scope: the generated validator answers
 * first, and a hook that passes it is refused by the server as operation-only.
 */
async function expectRefusedHookSave(
    ctx: IntegrationCheckContext,
    hook: VersionHookEntity,
    label: string,
    expectedFragments?: string | readonly string[],
): Promise<void> {
    if (!canSaveHooks()) {
        await expectRefusedSave(hook, label, clientHookRefusals(expectedFragments));
        return;
    }
    let message: string | null = null;
    try {
        await saveHook(ctx, hook);
    } catch (err: unknown) {
        message = err instanceof Error ? err.message : String(err);
    }
    assertRefusal(message, label, expectedFragments);
}

/** A hook's stage outside the stages a hook may sit on: the generated value-list validator, or the CHECK constraint behind it. */
const HOOK_STAGE_REFUSALS: readonly string[] = ['Stage Code must be one of', 'CK_ProgramVersionHook_StageCode'];

/** The refusals a client accepts for a hook save: the rule's own, or the server's operation-only refusal. */
function clientHookRefusals(expectedFragments?: string | readonly string[]): readonly string[] {
    const own: readonly string[] = expectedFragments == null ? [] : typeof expectedFragments === 'string' ? [expectedFragments] : expectedFragments;
    return [...own, OPERATION_ONLY_REASON];
}

/** {@link assertRefusal} for a save of `entity` that may be expected to break a key. */
function assertEntityRefusal(entity: BaseEntity, message: string | null, label: string, expected?: ExpectedRefusal): void {
    if (isBrokenKey(expected)) {
        assertRefusal(message, label);
        AssertBrokenKey(entity, expected, label);
        return;
    }
    assertRefusal(message, label, expected);
}

/** Asserts a save was refused (`message` is its refusal) and, with `expectedFragments`, that the refusal contains one of them. */
function assertRefusal(message: string | null, label: string, expectedFragments?: string | readonly string[]): asserts message is string {
    Assert(message != null, `${label}: expected save to be refused, but it succeeded`);
    if (expectedFragments != null) {
        const fragments: readonly string[] = typeof expectedFragments === 'string' ? [expectedFragments] : expectedFragments;
        const refusal = message;
        Assert(
            fragments.some((fragment) => refusal.includes(fragment)),
            `${label}: expected refusal containing ${fragments.map((f) => `"${f}"`).join(' or ')}, got "${message}"`,
        );
    }
}

async function cleanupScratch(scratch: ScratchVersion | null, extras: BaseEntity[] = []): Promise<void> {
    for (const row of extras) {
        if (row.IsSaved) {
            await RequireDelete(row, `cleanup ${row.EntityInfo.Name}`);
        }
    }
    if (scratch?.Version.IsSaved) {
        await RequireDelete(scratch.Version, 'cleanup scratch version');
    }
    if (scratch?.Program.IsSaved) {
        await RequireDelete(scratch.Program, 'cleanup scratch program');
    }
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-schema.1',
        Name: 'all 64 entities are registered',
        Fn: async (ctx: IntegrationCheckContext) => {
            const names = Object.values(CredentialingEntity);
            AssertEqual(names.length, 64, 'CredentialingEntity count');
            for (const name of names) {
                Assert(ctx.Provider.EntityByName(name) != null, `entity registered: ${name}`);
            }
        },
    },
    {
        Id: 'cred-schema.2',
        Name: 'stage plan tables exist with their constraints',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const versionInfo = ctx.Provider.EntityByName(CredentialingEntity.ProgramVersion);
            Assert(versionInfo?.Fields.some((f) => f.Name === 'DecisionMode') === true, 'ProgramVersion.DecisionMode exists');
            Assert(versionInfo?.Fields.some((f) => f.Name === 'AIPreReviewOnSubmit') === true, 'ProgramVersion.AIPreReviewOnSubmit exists');
            const appInfo = ctx.Provider.EntityByName(CredentialingEntity.Application);
            Assert(appInfo?.Fields.some((f) => f.Name === 'Kind') === true, 'Application.Kind exists');

            const actionID = await findAnyActionID(ctx);
            const scratch = await createScratchDraftVersion(ctx);
            const created: BaseEntity[] = [];
            try {
                AssertEqual(scratch.Version.DecisionMode, 'Passive Window', 'DecisionMode defaults to Passive Window');
                AssertEqual(scratch.Version.AIPreReviewOnSubmit, true, 'AIPreReviewOnSubmit defaults to true');

                await expectRefusedHookSave(
                    ctx,
                    await newHook(ctx, scratch.Version.ID, { HookPoint: 'Gate', StageCode: null, TimeoutHours: 24, ActionID: actionID }),
                    'Gate hook with NULL StageCode is refused',
                    ['CK_ProgramVersionHook_StageRequired', 'StageCode is required when HookPoint is Gate or On Enter.'],
                );
                await expectRefusedHookSave(
                    ctx,
                    await newHook(ctx, scratch.Version.ID, { HookPoint: 'On Enter', StageCode: 'In Review', IsBlocking: true, ActionID: actionID }),
                    'IsBlocking=1 on On Enter is refused',
                    ['CK_ProgramVersionHook_BlockingGate', "Blocking is only allowed when HookPoint is set to 'Gate'."],
                );
                await expectRefusedHookSave(
                    ctx,
                    await newHook(ctx, scratch.Version.ID, { HookPoint: 'On Signed', StageCode: 'Committee', ActionID: actionID }),
                    'On Signed hook with StageCode is refused',
                    ['CK_ProgramVersionHook_StageRequired', 'StageCode must be empty unless HookPoint is Gate or On Enter.'],
                );
                await expectRefusedHookSave(
                    ctx,
                    await newHook(ctx, scratch.Version.ID, { HookPoint: 'On Enter', StageCode: 'In Review', TargetKind: 'Action', ActionID: null }),
                    'Action hook without ActionID is refused',
                    ['CK_ProgramVersionHook_Target', "ActionID is required when TargetKind is 'Action'."],
                );

                await expectRefusedSave(
                    await newStage(ctx, scratch.Version.ID, 'Screening', 0),
                    'ProgramVersionStage with WindowDays=0 is refused',
                    ['CK_ProgramVersionStage_WindowDays', 'Window days must be at least 1.'],
                );
                const stage = await newStage(ctx, scratch.Version.ID, 'Screening', null);
                await RequireSave(stage, 'valid ProgramVersionStage');
                created.push(stage);

                await expectRefusedSave(
                    await newStage(ctx, scratch.Version.ID, 'Screening', 5),
                    'duplicate (ProgramVersionID, StageCode) is refused',
                    UniqueKey('ProgramVersionID', 'StageCode'),
                );
            } finally {
                await cleanupScratch(scratch, created);
            }
        },
    },
    {
        Id: 'cred-schema.3',
        Name: 'a hook on Draft or a terminal stage is refused',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const actionID = await findAnyActionID(ctx);
            const scratch = await createScratchDraftVersion(ctx);
            try {
                for (const forbidden of ['Draft', 'Decided', 'Closed', 'Withdrawn'] as const) {
                    const hook = await newHook(ctx, scratch.Version.ID, {
                        HookPoint: 'On Enter',
                        StageCode: forbidden as VersionHookEntity['StageCode'],
                        ActionID: actionID,
                    });
                    await expectRefusedHookSave(ctx, hook, `hook on ${forbidden} is refused`, HOOK_STAGE_REFUSALS);
                }
            } finally {
                await cleanupScratch(scratch);
            }
        },
    },
    {
        Id: 'cred-schema.4',
        Name: 'a Gate hook without TimeoutHours is refused',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const actionID = await findAnyActionID(ctx);
            const scratch = await createScratchDraftVersion(ctx);
            const created: BaseEntity[] = [];
            try {
                await expectRefusedHookSave(
                    ctx,
                    await newHook(ctx, scratch.Version.ID, { HookPoint: 'Gate', StageCode: 'In Review', TimeoutHours: null, IsBlocking: true, ActionID: actionID }),
                    'Gate hook without TimeoutHours is refused',
                    ['CK_ProgramVersionHook_GateTimeout', "TimeoutHours is required when HookPoint is set to 'Gate'."],
                );
                const validGate = await newHook(ctx, scratch.Version.ID, { HookPoint: 'Gate', StageCode: 'In Review', TimeoutHours: 24, IsBlocking: true, ActionID: actionID });
                // Not added to `created`: deleting the scratch version removes its hooks.
                if (canSaveHooks()) {
                    await saveHook(ctx, validGate);
                } else {
                    await expectRefusedSave(validGate, 'a valid Gate hook saved over the wire is refused', OPERATION_ONLY_REASON);
                }
            } finally {
                await cleanupScratch(scratch, created);
            }
        },
    },
    {
        Id: 'cred-schema.5',
        Name: "every version's stage rows match its RequiresScreening and RequiresExecutiveApproval",
        Fn: async (ctx: IntegrationCheckContext) => {
            const versions = await FindRows<{
                ID: string;
                RequiresScreening: boolean;
                RequiresExecutiveApproval: boolean;
                DecisionMode: string;
                AIPreReviewOnSubmit: boolean;
            }>(ctx, CredentialingEntity.ProgramVersion, '', ['ID', 'RequiresScreening', 'RequiresExecutiveApproval', 'DecisionMode', 'AIPreReviewOnSubmit']);
            Assert(versions.length > 0, 'at least one ProgramVersion exists');
            const stages = await FindRows<{ ProgramVersionID: string; StageCode: string }>(
                ctx,
                CredentialingEntity.ProgramVersionStage,
                '',
                ['ProgramVersionID', 'StageCode'],
            );
            const stagesByVersion = new Map<string, Set<string>>();
            for (const row of stages) {
                const key = row.ProgramVersionID.toLowerCase();
                const set = stagesByVersion.get(key) ?? new Set<string>();
                set.add(row.StageCode);
                stagesByVersion.set(key, set);
            }
            for (const v of versions) {
                const set = stagesByVersion.get(v.ID.toLowerCase()) ?? new Set<string>();
                AssertEqual(set.has('Screening'), Boolean(v.RequiresScreening), `version ${v.ID} Screening stage matches RequiresScreening`);
                AssertEqual(set.has('Executive Sign-Off'), Boolean(v.RequiresExecutiveApproval), `version ${v.ID} Executive Sign-Off stage matches RequiresExecutiveApproval`);
                Assert(v.DecisionMode === 'Passive Window' || v.DecisionMode === 'Panel Vote', `version ${v.ID} DecisionMode is valid (${v.DecisionMode})`);
            }
        },
    },
    {
        Id: 'cred-schema.6',
        Name: 'deleting a Draft version with stage and hook rows succeeds',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const actionID = await findAnyActionID(ctx);
            const scratch = await createScratchDraftVersion(ctx);
            try {
                const stage = await newStage(ctx, scratch.Version.ID, 'Screening', null);
                await RequireSave(stage, 'stage row on scratch Draft');
                const hook = await newHook(ctx, scratch.Version.ID, { HookPoint: 'On Enter', StageCode: 'In Review', ActionID: actionID });
                AssertEqual(await hook.Save(), false, 'a hook saved outside an operation is refused');
                Assert((hook.LatestResult?.CompleteMessage ?? '').includes(OPERATION_ONLY_REASON), `hook direct-save refusal: got "${hook.LatestResult?.CompleteMessage ?? ''}"`);
                if (canSaveHooks()) {
                    await saveHook(ctx, hook);
                }

                await RequireDelete(scratch.Version, 'delete Draft version with stage and hook rows');
                const versionFilter = `ProgramVersionID = '${Quote(scratch.Version.ID)}'`;
                const remainingStages = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ProgramVersionStage, versionFilter, ['ID']);
                const remainingHooks = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ProgramVersionHook, versionFilter, ['ID']);
                const remainingVersions = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ProgramVersion, `ID = '${Quote(scratch.Version.ID)}'`, ['ID']);
                AssertEqual(remainingStages.length, 0, 'stage rows deleted with Draft version');
                AssertEqual(remainingHooks.length, 0, 'hook rows deleted with Draft version');
                AssertEqual(remainingVersions.length, 0, 'Draft version deleted');
            } finally {
                // The version goes first when a failed assertion left it in place, so the program delete cannot hide that failure.
                await cleanupScratch(scratch);
            }
        },
    },
    {
        Id: 'cred-schema.7',
        Name: 'a team has one active chair',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const teamInfo = ctx.Provider.EntityByName(CredentialingEntity.ReviewTeam);
            Assert(teamInfo != null, 'ReviewTeam entity is registered');
            const assignInfo = ctx.Provider.EntityByName(CredentialingEntity.ReviewAssignment);
            Assert(assignInfo?.Fields.some((f) => f.Name === 'ReviewTeamID') === true, 'ReviewAssignment.ReviewTeamID exists');
            Assert(assignInfo?.Fields.some((f) => f.Name === 'Role') === true, 'ReviewAssignment.Role exists');

            const directTeam = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewTeamEntity>(
                CredentialingEntity.ReviewTeam,
                ctx.User,
            );
            directTeam.NewRecord();
            directTeam.ApplicationID = randomUUID();
            directTeam.SubjectID = randomUUID();
            directTeam.Kind = 'Site Visit';
            directTeam.Name = 'Direct guard probe';
            // The team's IS-A Space parent validates its own required fields before any write. Fill them, so the
            // save reaches the server and the guard under test refuses it (the client sends the whole chain in
            // the leaf's one mutation, so a refused save leaves no Space row).
            const siteVisitTypes = await FindRows<{ ID: string }>(
                ctx,
                'MJ_BizApps_Collaboration: Space Types',
                `Code = '${CREDENTIALING_SPACE_TYPES.SiteVisitTeam}'`,
                ['ID'],
            );
            Assert(siteVisitTypes.length === 1, 'the site visit team space type exists');
            directTeam.SpaceTypeID = siteVisitTypes[0].ID;
            directTeam.OwnerID = ctx.User.ID;
            await expectRefusedSave(directTeam, 'direct ReviewTeam save outside OperationWrite', "changed only through the application's own actions");

            if (GetApplicantWorldWriter() == null) {
                return;
            }

            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID'], system);
                const versions = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ProgramVersion, "Status = 'Active'", ['ID'], system);
                const users = await FindRows<{ ID: string }>(ctx, 'MJ: Users', '', ['ID'], system);
                Assert(orgs.length > 0 && versions.length > 0 && users.length >= 2, 'world org, active version and users exist');

                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                subject.NewRecord();
                subject.AccreditingOrganizationID = orgs[0].ID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = `Chair Check Org ${hex}`;
                subject.PrimaryEmail = `chair-${hex}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);

                const app = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(CredentialingEntity.Application, system);
                app.NewRecord();
                app.SubjectID = subject.ID;
                app.ProgramVersionID = versions[0].ID;
                app.Status = 'In Review';
                app.IsHistorical = false;
                await scope.Save(app);

                const team = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewTeamEntity>(CredentialingEntity.ReviewTeam, system);
                team.NewRecord();
                team.ApplicationID = app.ID;
                team.Kind = 'Site Visit';
                team.Name = `Visit Team ${hex}`;
                await scope.Save(team);
                AssertEqual(team.Status, 'Active', 'ReviewTeam.Status defaults to Active');
                Assert(UUIDsEqual(team.SubjectID, subject.ID), 'ReviewTeam.SubjectID copied from Application');

                const chair1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewAssignmentEntity>(
                    CredentialingEntity.ReviewAssignment,
                    system,
                );
                chair1.NewRecord();
                chair1.ApplicationID = app.ID;
                chair1.ReviewerUserID = users[0].ID;
                chair1.AssignedByUserID = users[0].ID;
                chair1.ReviewerNumber = 1;
                chair1.ReviewTeamID = team.ID;
                chair1.Role = 'Chair';
                chair1.Status = 'Assigned';
                await scope.Save(chair1);

                const chair2 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewAssignmentEntity>(
                    CredentialingEntity.ReviewAssignment,
                    system,
                );
                chair2.NewRecord();
                chair2.ApplicationID = app.ID;
                chair2.ReviewerUserID = users[1].ID;
                chair2.AssignedByUserID = users[0].ID;
                chair2.ReviewerNumber = 2;
                chair2.ReviewTeamID = team.ID;
                chair2.Role = 'Chair';
                chair2.Status = 'Assigned';
                await expectScopeRefused(scope, chair2, 'second active chair on team', UniqueKey('ReviewTeamID'));

                chair1.Status = 'Withdrawn';
                await scope.Save(chair1);
                await scope.Save(chair2);
            });
        },
    },
    {
        Id: 'cred-schema.8',
        Name: 'a standing needs an Approved disposition',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const outcomeInfo = ctx.Provider.EntityByName(CredentialingEntity.ProgramOutcome);
            Assert(outcomeInfo != null, 'ProgramOutcome entity is registered');
            const credInfo = ctx.Provider.EntityByName(CredentialingEntity.Credential);
            Assert(credInfo?.Fields.some((f) => f.Name === 'Standing') === true, 'Credential.Standing exists');
            const cscInfo = ctx.Provider.EntityByName(CredentialingEntity.CredentialStatusChange);
            Assert(cscInfo?.Fields.some((f) => f.Name === 'ChangeKind') === true, 'CredentialStatusChange.ChangeKind exists');

            if (GetApplicantWorldWriter() == null) {
                return;
            }

            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID'], system);
                Assert(orgs.length > 0, 'at least one AccreditingOrganization exists');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);

                const program = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                program.NewRecord();
                program.AccreditingOrganizationID = orgs[0].ID;
                program.Name = `Outcome Check ${hex}`;
                program.ProgramType = 'Accreditation';
                program.SubjectType = 'Organization';
                program.SubjectNoun = 'organization';
                program.CredentialPrefix = `O${hex.toUpperCase()}`;
                await scope.Save(program);

                const badDeferred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramOutcomeEntity>(
                    CredentialingEntity.ProgramOutcome,
                    system,
                );
                badDeferred.NewRecord();
                badDeferred.ProgramID = program.ID;
                badDeferred.Code = 'bad-deferred';
                badDeferred.Label = 'Bad Deferred';
                badDeferred.Disposition = 'Deferred';
                badDeferred.Standing = 'Full';
                await expectScopeRefused(scope, badDeferred, 'Deferred with Standing', ['CK_ProgramOutcome_StandingApproved', 'Standing can only be set when Disposition is Approved.']);

                const badDenied = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramOutcomeEntity>(
                    CredentialingEntity.ProgramOutcome,
                    system,
                );
                badDenied.NewRecord();
                badDenied.ProgramID = program.ID;
                badDenied.Code = 'bad-denied';
                badDenied.Label = 'Bad Denied';
                badDenied.Disposition = 'Denied';
                badDenied.Standing = 'Probation';
                await expectScopeRefused(scope, badDenied, 'Denied with Standing', ['CK_ProgramOutcome_StandingApproved', 'Standing can only be set when Disposition is Approved.']);

                const good = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramOutcomeEntity>(
                    CredentialingEntity.ProgramOutcome,
                    system,
                );
                good.NewRecord();
                good.ProgramID = program.ID;
                good.Code = 'cond-check';
                good.Label = 'Accredited with conditions';
                good.Disposition = 'Approved';
                good.Standing = 'Conditional';
                good.RequiresConditions = true;
                good.Sequence = 1;
                await scope.Save(good);
                AssertEqual(good.IsActive, true, 'ProgramOutcome.IsActive defaults to true');

                const dup = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramOutcomeEntity>(
                    CredentialingEntity.ProgramOutcome,
                    system,
                );
                dup.NewRecord();
                dup.ProgramID = program.ID;
                dup.Code = 'cond-check';
                dup.Label = 'Duplicate';
                dup.Disposition = 'Approved';
                await expectScopeRefused(scope, dup, 'duplicate (ProgramID, Code)', UniqueKey('ProgramID', 'Code'));

                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                subject.NewRecord();
                subject.AccreditingOrganizationID = orgs[0].ID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = `Standing Subject ${hex}`;
                subject.PrimaryEmail = `standing-${hex}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);

                const cred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                cred.NewRecord();
                cred.SubjectID = subject.ID;
                cred.ProgramID = program.ID;
                cred.CredentialNumber = `ST-${hex.toUpperCase()}`;
                cred.SequenceNumber = 1;
                cred.VersionLabel = '2027';
                cred.Status = 'Active';
                cred.IssuedOn = new Date('2026-01-01T00:00:00Z');
                cred.ExpiresOn = new Date('2029-01-01T00:00:00Z');
                cred.IssuingSource = 'Application';
                await scope.Save(cred);
                AssertEqual(cred.Standing, 'Full', 'Credential.Standing defaults to Full');

                const csc = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialStatusChangeEntity>(
                    CredentialingEntity.CredentialStatusChange,
                    system,
                );
                csc.NewRecord();
                csc.CredentialID = cred.ID;
                csc.FromStatus = 'Active';
                csc.ToStatus = 'Active';
                csc.Reason = 'Default ChangeKind check.';
                csc.ChangedAt = new Date();
                await scope.Save(csc);
                AssertEqual(csc.ChangeKind, 'Status', 'CredentialStatusChange.ChangeKind defaults to Status');

                const standingCsc = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialStatusChangeEntity>(
                    CredentialingEntity.CredentialStatusChange,
                    system,
                );
                standingCsc.NewRecord();
                standingCsc.CredentialID = cred.ID;
                standingCsc.FromStatus = 'Full';
                standingCsc.ToStatus = 'Conditional';
                standingCsc.ChangeKind = 'Standing';
                standingCsc.Reason = 'Placed on conditional standing.';
                standingCsc.ChangedAt = new Date();
                await scope.Save(standingCsc);
                AssertEqual(standingCsc.ChangeKind, 'Standing', 'CredentialStatusChange accepts Standing ChangeKind');
            });
        },
    },
    {
        Id: 'cred-schema.9',
        Name: "existing decisions map to their program's outcome rows",
        Fn: async (ctx: IntegrationCheckContext) => {
            const programs = await FindRows<{ ID: string; ProgramType: ProgramType }>(
                ctx,
                CredentialingEntity.Program,
                '',
                ['ID', 'ProgramType'],
            );
            Assert(programs.length > 0, 'at least one Program exists');

            const outcomes = await FindRows<{
                ID: string;
                ProgramID: string;
                Code: string;
                Label: string;
                Disposition: string;
                Standing: string | null;
                RequiresConditions: boolean;
                IsActive: boolean;
            }>(ctx, CredentialingEntity.ProgramOutcome, '', ['ID', 'ProgramID', 'Code', 'Label', 'Disposition', 'Standing', 'RequiresConditions', 'IsActive']);

            const outcomesByProgram = new Map<string, typeof outcomes>();
            const outcomeById = new Map<string, (typeof outcomes)[number]>();
            for (const o of outcomes) {
                outcomeById.set(o.ID.toLowerCase(), o);
                const key = o.ProgramID.toLowerCase();
                const list = outcomesByProgram.get(key) ?? [];
                list.push(o);
                outcomesByProgram.set(key, list);
            }

            const programById = new Map(programs.map((p) => [p.ID.toLowerCase(), p]));
            for (const p of programs) {
                const list = outcomesByProgram.get(p.ID.toLowerCase()) ?? [];
                const byCode = new Map(list.map((o) => [o.Code, o]));
                for (const expected of ProgramRules.DefaultOutcomes(p.ProgramType)) {
                    const row = byCode.get(expected.Code);
                    Assert(row != null, `${p.ProgramType} program ${p.ID} has default outcome '${expected.Code}'`);
                    AssertEqual(row.Disposition, expected.Disposition, `${p.ID}/${expected.Code} Disposition`);
                }
                for (const outcome of list) {
                    if (outcome.Disposition !== 'Approved') {
                        AssertEqual(outcome.Standing, null, `Non-approved outcome ${outcome.ID} has null Standing`);
                    }
                }
            }

            const decisions = await FindRows<{ ID: string; ApplicationID: string; Outcome: string | null; ProgramOutcomeID: string | null }>(
                ctx,
                CredentialingEntity.Decision,
                '',
                ['ID', 'ApplicationID', 'Outcome', 'ProgramOutcomeID'],
            );
            const apps = await FindRows<{ ID: string; ProgramVersionID: string }>(
                ctx,
                CredentialingEntity.Application,
                '',
                ['ID', 'ProgramVersionID'],
            );
            const versions = await FindRows<{ ID: string; ProgramID: string }>(
                ctx,
                CredentialingEntity.ProgramVersion,
                '',
                ['ID', 'ProgramID'],
            );
            const versionProgram = new Map(versions.map((v) => [v.ID.toLowerCase(), v.ProgramID.toLowerCase()]));
            const appProgram = new Map(apps.map((a) => [a.ID.toLowerCase(), versionProgram.get(a.ProgramVersionID.toLowerCase()) ?? '']));

            for (const d of decisions) {
                if (d.Outcome == null) {
                    continue;
                }
                Assert(d.ProgramOutcomeID != null, `Decision ${d.ID} has ProgramOutcomeID populated`);
                const outcome = outcomeById.get(d.ProgramOutcomeID.toLowerCase());
                Assert(outcome != null, `Decision ${d.ID} ProgramOutcomeID resolves`);
                const programId = appProgram.get(d.ApplicationID.toLowerCase());
                const program = programId != null ? programById.get(programId) : undefined;
                Assert(program != null, `Decision ${d.ID} resolves to its Program`);
                Assert(UUIDsEqual(outcome.ProgramID, program.ID), `Decision ${d.ID} outcome belongs to its Program`);
                AssertEqual(d.Outcome, outcome.Disposition, `Decision ${d.ID} Outcome matches outcome.Disposition`);
            }
        },
    },
    {
        Id: 'cred-schema.10',
        Name: 'a scope site must be a Common organization',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const versionInfo = ctx.Provider.EntityByName(CredentialingEntity.ProgramVersion);
            Assert(versionInfo?.Fields.some((f) => f.Name === 'FollowUpRequiresCommittee') === true, 'ProgramVersion.FollowUpRequiresCommittee exists');
            const appDocInfo = ctx.Provider.EntityByName(CredentialingEntity.ApplicationDocument);
            Assert(appDocInfo?.Fields.some((f) => f.Name === 'ReportResponseID') === true, 'ApplicationDocument.ReportResponseID exists');

            if (GetApplicantWorldWriter() == null) {
                return;
            }

            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string; OrganizationID: string }>(
                    ctx,
                    CredentialingEntity.AccreditingOrganization,
                    '',
                    ['ID', 'OrganizationID'],
                    system,
                );
                const versions = await FindRows<{ ID: string; FollowUpRequiresCommittee: boolean }>(
                    ctx,
                    CredentialingEntity.ProgramVersion,
                    "Status = 'Active'",
                    ['ID', 'FollowUpRequiresCommittee'],
                    system,
                );
                const programs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Program, '', ['ID'], system);
                const users = await FindRows<{ ID: string }>(ctx, 'MJ: Users', '', ['ID'], system);
                Assert(orgs.length > 0 && versions.length > 0 && programs.length > 0 && users.length > 0, 'world rows exist');
                AssertEqual(versions[0].FollowUpRequiresCommittee, false, 'FollowUpRequiresCommittee defaults to false');

                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                subject.NewRecord();
                subject.AccreditingOrganizationID = orgs[0].ID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = `Scope Check Org ${hex}`;
                subject.PrimaryEmail = `scope-${hex}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);

                const app = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(CredentialingEntity.Application, system);
                app.NewRecord();
                app.SubjectID = subject.ID;
                app.ProgramVersionID = versions[0].ID;
                app.Status = 'Committee';
                app.IsHistorical = false;
                await scope.Save(app);

                const decision = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(CredentialingEntity.Decision, system);
                decision.NewRecord();
                decision.ApplicationID = app.ID;
                decision.Status = 'Draft';
                await scope.Save(decision);

                const badDecisionScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionScopeEntity>(
                    CredentialingEntity.DecisionScope,
                    system,
                );
                badDecisionScope.NewRecord();
                badDecisionScope.DecisionID = decision.ID;
                badDecisionScope.OrganizationID = randomUUID();
                badDecisionScope.Label = 'Non-existent site';
                await expectScopeRefused(scope, badDecisionScope, 'DecisionScope with non-Common OrganizationID', MissingReference('OrganizationID'));

                const goodDecisionScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionScopeEntity>(
                    CredentialingEntity.DecisionScope,
                    system,
                );
                goodDecisionScope.NewRecord();
                goodDecisionScope.DecisionID = decision.ID;
                goodDecisionScope.OrganizationID = orgs[0].OrganizationID;
                goodDecisionScope.Label = 'Main site';
                await scope.Save(goodDecisionScope);
                Assert(UUIDsEqual(goodDecisionScope.SubjectID, subject.ID), 'DecisionScope.SubjectID copied from Decision');

                const dupDecisionScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionScopeEntity>(
                    CredentialingEntity.DecisionScope,
                    system,
                );
                dupDecisionScope.NewRecord();
                dupDecisionScope.DecisionID = decision.ID;
                dupDecisionScope.OrganizationID = orgs[0].OrganizationID;
                dupDecisionScope.Label = 'Main site dup';
                await expectScopeRefused(scope, dupDecisionScope, 'duplicate DecisionScope', UniqueKey('DecisionID', 'OrganizationID'));

                const cred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                cred.NewRecord();
                cred.SubjectID = subject.ID;
                cred.ProgramID = programs[0].ID;
                cred.CredentialNumber = `SC-${hex.toUpperCase()}`;
                cred.SequenceNumber = 900001;
                cred.VersionLabel = '2027';
                cred.Status = 'Active';
                cred.IssuedOn = new Date('2026-01-01T00:00:00Z');
                cred.ExpiresOn = new Date('2029-01-01T00:00:00Z');
                cred.IssuingSource = 'Application';
                await scope.Save(cred);

                const badCredScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialScopeEntity>(
                    CredentialingEntity.CredentialScope,
                    system,
                );
                badCredScope.NewRecord();
                badCredScope.CredentialID = cred.ID;
                badCredScope.OrganizationID = randomUUID();
                badCredScope.Label = 'Non-existent site';
                await expectScopeRefused(scope, badCredScope, 'CredentialScope with non-Common OrganizationID', MissingReference('OrganizationID'));

                const goodCredScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialScopeEntity>(
                    CredentialingEntity.CredentialScope,
                    system,
                );
                goodCredScope.NewRecord();
                goodCredScope.CredentialID = cred.ID;
                goodCredScope.OrganizationID = orgs[0].OrganizationID;
                goodCredScope.Label = 'Main site';
                await scope.Save(goodCredScope);
                Assert(UUIDsEqual(goodCredScope.SubjectID, subject.ID), 'CredentialScope.SubjectID copied from Credential');

                // Exercise SiteVisit, TeamReport, TeamReportFinding, ReportResponse, DecisionCondition,
                // DecisionConditionStandard, and ApplicationStandardScope constraints in the same rolled-back txn.
                const team = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewTeamEntity>(CredentialingEntity.ReviewTeam, system);
                team.NewRecord();
                team.ApplicationID = app.ID;
                team.Kind = 'Site Visit';
                team.Name = `Site Visit ${hex}`;
                await scope.Save(team);

                const badVisit = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSiteVisitEntity>(CredentialingEntity.SiteVisit, system);
                badVisit.NewRecord();
                badVisit.ApplicationID = app.ID;
                badVisit.ReviewTeamID = team.ID;
                badVisit.StartsAt = new Date('2027-02-02T10:00:00Z');
                badVisit.EndsAt = new Date('2027-02-01T10:00:00Z');
                badVisit.Format = 'On Site';
                await expectScopeRefused(scope, badVisit, 'SiteVisit EndsAt before StartsAt', ['CK_SiteVisit_EndsAfterStarts', 'End date and time must be on or after the start date and time.']);

                const visit = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSiteVisitEntity>(CredentialingEntity.SiteVisit, system);
                visit.NewRecord();
                visit.ApplicationID = app.ID;
                visit.ReviewTeamID = team.ID;
                visit.StartsAt = new Date('2027-02-01T10:00:00Z');
                visit.EndsAt = new Date('2027-02-02T10:00:00Z');
                visit.Format = 'On Site';
                await scope.Save(visit);
                AssertEqual(visit.Status, 'Planned', 'SiteVisit.Status defaults to Planned');

                const report = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingTeamReportEntity>(CredentialingEntity.TeamReport, system);
                report.NewRecord();
                report.ApplicationID = app.ID;
                report.ReviewTeamID = team.ID;
                report.Body = 'Site visit findings summary.';
                await scope.Save(report);
                AssertEqual(report.Status, 'Draft', 'TeamReport.Status defaults to Draft');

                const sections = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.Section,
                    `ProgramVersionID = '${Quote(versions[0].ID)}'`,
                    ['ID'],
                    system,
                );
                const standards = await FindRows<{ ID: string; LineageKey: string }>(
                    ctx,
                    CredentialingEntity.Standard,
                    `ProgramVersionID = '${Quote(versions[0].ID)}'`,
                    ['ID', 'LineageKey'],
                    system,
                );
                if (sections.length > 0 && standards.length > 0) {
                    const newInterview = async (email: string): Promise<mjBizAppsCredentialingSiteVisitInterviewEntity> => {
                        const row = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                            CredentialingEntity.SiteVisitInterview,
                            system,
                        );
                        row.NewRecord();
                        row.ApplicationID = app.ID;
                        row.ReviewTeamID = team.ID;
                        row.StandardID = standards[0].ID;
                        row.PersonName = 'Schema Person';
                        row.PersonEmail = email;
                        row.DueAt = new Date('2027-02-01T10:00:00Z');
                        return row;
                    };
                    const interview = await newInterview(`schema-${hex}@example.test`);
                    await scope.Save(interview);
                    AssertEqual(interview.Status, 'Open', 'SiteVisitInterview.Status defaults to Open');
                    Assert(UUIDsEqual(interview.SubjectID, subject.ID), 'SiteVisitInterview.SubjectID copied from Application');

                    const dupInterview = await newInterview(interview.PersonEmail);
                    await expectScopeRefused(
                        scope,
                        dupInterview,
                        'the same person asked twice about one standard',
                        UniqueKey('ReviewTeamID', 'StandardID', 'PersonEmail'),
                    );

                    const unsignedRead = await newInterview(`schema-read-${hex}@example.test`);
                    unsignedRead.Status = 'Read';
                    await expectScopeRefused(scope, unsignedRead, 'SiteVisitInterview Read without a reader and time', 'CK_SiteVisitInterview_Read');

                    const obs = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    obs.NewRecord();
                    obs.ApplicationID = app.ID;
                    obs.StandardID = standards[0].ID;
                    obs.AuthorType = 'Human';
                    obs.AuthorUserID = users[0].ID;
                    obs.ObservationType = 'Finding';
                    obs.Severity = 'Low';
                    obs.Body = 'Observed.';
                    obs.Lane = 'Internal';
                    obs.Status = 'Open';
                    await scope.Save(obs);

                    const finding = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingTeamReportFindingEntity>(
                        CredentialingEntity.TeamReportFinding,
                        system,
                    );
                    finding.NewRecord();
                    finding.TeamReportID = report.ID;
                    finding.ReviewObservationID = obs.ID;
                    finding.Sequence = 1;
                    await scope.Save(finding);

                    const appScope = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationStandardScopeEntity>(
                        CredentialingEntity.ApplicationStandardScope,
                        system,
                    );
                    appScope.NewRecord();
                    appScope.ApplicationID = app.ID;
                    appScope.StandardID = standards[0].ID;
                    await scope.Save(appScope);

                    const cond = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionEntity>(
                        CredentialingEntity.DecisionCondition,
                        system,
                    );
                    cond.NewRecord();
                    cond.DecisionID = decision.ID;
                    cond.Sequence = 1;
                    cond.Body = 'Submit corrective plan.';
                    cond.DueOn = new Date('2027-06-01T00:00:00Z');
                    await scope.Save(cond);
                    AssertEqual(cond.Status, 'Open', 'DecisionCondition.Status defaults to Open');

                    const condStd = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionStandardEntity>(
                        CredentialingEntity.DecisionConditionStandard,
                        system,
                    );
                    condStd.NewRecord();
                    condStd.DecisionConditionID = cond.ID;
                    condStd.StandardLineageKey = standards[0].LineageKey;
                    await scope.Save(condStd);
                }

                const response = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReportResponseEntity>(
                    CredentialingEntity.ReportResponse,
                    system,
                );
                response.NewRecord();
                response.TeamReportID = report.ID;
                response.ApplicationID = app.ID;
                response.Body = 'Applicant response to report.';
                response.SubmittedByUserID = users[0].ID;
                response.SubmittedAt = new Date();
                await scope.Save(response);
            });
        },
    },
    {
        Id: 'cred-schema.11',
        Name: 'ProgramEntityServer writes exact default ProgramOutcomes on create and DecisionEntityServer resolves ProgramOutcomeID',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            if (GetApplicantWorldWriter() == null) {
                return;
            }
            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.AccreditingOrganization,
                    '',
                    ['ID'],
                    system,
                );
                Assert(orgs.length > 0, 'at least one AccreditingOrganization exists');
                const orgID = orgs[0].ID;

                const createProgram = async (programType: ProgramType, prefix: string): Promise<ProgramEntity> => {
                    const p = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                    p.NewRecord();
                    p.AccreditingOrganizationID = orgID;
                    p.Name = `Fresh ${programType} ${randomUUID().slice(0, 8)}`;
                    p.ProgramType = programType;
                    p.SubjectType = 'Organization';
                    p.SubjectNoun = 'organization';
                    p.CredentialPrefix = prefix;
                    p.Status = 'Active';
                    await scope.Save(p);
                    return p;
                };

                const accredProg = await createProgram('Accreditation', `AC${randomUUID().slice(0, 4).toUpperCase()}`);
                const accredOutcomes = await FindRows<mjBizAppsCredentialingProgramOutcomeEntity>(
                    ctx,
                    CredentialingEntity.ProgramOutcome,
                    `ProgramID = '${Quote(accredProg.ID)}'`,
                    undefined,
                    system,
                );
                const expectedAccred = ProgramRules.DefaultOutcomes('Accreditation');
                AssertEqual(accredOutcomes.length, expectedAccred.length, 'fresh Accreditation program has exact 5 default outcomes');
                const accredByCode = new Map(accredOutcomes.map((o) => [o.Code, o]));
                for (const spec of expectedAccred) {
                    const row = accredByCode.get(spec.Code);
                    Assert(row != null, `Accreditation default ${spec.Code} exists`);
                    AssertEqual(row.Label, spec.Label, `${spec.Code} Label`);
                    AssertEqual(row.Disposition, spec.Disposition, `${spec.Code} Disposition`);
                    AssertEqual(row.Standing ?? null, spec.Standing, `${spec.Code} Standing`);
                    AssertEqual(Boolean(row.RequiresConditions), spec.RequiresConditions, `${spec.Code} RequiresConditions`);
                }

                const certProg = await createProgram('Certification', `CT${randomUUID().slice(0, 4).toUpperCase()}`);
                const certOutcomes = await FindRows<mjBizAppsCredentialingProgramOutcomeEntity>(
                    ctx,
                    CredentialingEntity.ProgramOutcome,
                    `ProgramID = '${Quote(certProg.ID)}'`,
                    undefined,
                    system,
                );
                const expectedCert = ProgramRules.DefaultOutcomes('Certification');
                AssertEqual(certOutcomes.length, expectedCert.length, 'fresh Certification program has exact 3 default outcomes');

                // Verify DecisionEntityServer fills ProgramOutcomeID when Outcome is set and ProgramOutcomeID is null.
                const ver = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, system);
                ver.NewRecord();
                ver.ProgramID = accredProg.ID;
                ver.Label = '2026';
                ver.Status = 'Draft';
                await scope.Save(ver);

                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(
                    CredentialingEntity.Subject,
                    system,
                );
                subject.NewRecord();
                subject.AccreditingOrganizationID = orgID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = `Default Outcome Subject ${randomUUID().slice(0, 6)}`;
                subject.PrimaryEmail = `default-outcome-${randomUUID().slice(0, 6)}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);

                const app = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                app.NewRecord();
                app.SubjectID = subject.ID;
                app.ProgramVersionID = ver.ID;
                app.Status = 'Committee';
                app.IsHistorical = false;
                await scope.Save(app);

                const dec = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(
                    CredentialingEntity.Decision,
                    system,
                );
                dec.NewRecord();
                dec.ApplicationID = app.ID;
                dec.Status = 'Draft';
                dec.Outcome = 'Approved';
                dec.ProgramOutcomeID = null;
                await scope.Save(dec);

                Assert(dec.ProgramOutcomeID != null, 'DecisionEntityServer fills ProgramOutcomeID when Outcome is set');
                Assert(
                    UUIDsEqual(dec.ProgramOutcomeID, accredByCode.get('accredited')?.ID ?? null),
                    'DecisionEntityServer picks the plain accredited outcome for Approved',
                );
            });
        },
    },
    {
        Id: 'cred-schema.12',
        Name: 'one application per form response',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const versionInfo = ctx.Provider.EntityByName(CredentialingEntity.ProgramVersion);
            Assert(versionInfo?.Fields.some((f) => f.Name === 'IntakeFormID') === true, 'ProgramVersion.IntakeFormID exists');
            const appInfo = ctx.Provider.EntityByName(CredentialingEntity.Application);
            Assert(appInfo?.Fields.some((f) => f.Name === 'IntakeFormResponseID') === true, 'Application.IntakeFormResponseID exists');

            if (GetApplicantWorldWriter() == null) {
                return;
            }

            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.AccreditingOrganization,
                    '',
                    ['ID'],
                    system,
                );
                Assert(orgs.length > 0, 'at least one AccreditingOrganization exists');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);

                Assert(ctx.Provider instanceof DatabaseProviderBase, 'DatabaseProviderBase required for Forms authoring');
                const dbProvider = ctx.Provider as DatabaseProviderBase;
                const built = await FormAuthoringEngine.Instance.BuildFromBlueprint(
                    {
                        name: `Intake Schema Check ${hex}`,
                        onSubmitMode: 'Configured',
                        pages: [
                            {
                                title: 'Check',
                                questions: [{ type: 'ShortText', prompt: 'Full Name', isRequired: true }],
                            },
                        ],
                    },
                    dbProvider,
                    system,
                    { ownerUserId: system.ID, publishImmediately: true },
                );
                Assert(built.published != null, 'scratch intake form published');

                const r1 = await ctx.Provider.GetEntityObject<mjBizAppsFormsFormResponseEntity>(
                    'MJ_BizApps_Forms: Form Responses',
                    system,
                );
                r1.NewRecord();
                r1.FormID = built.formId;
                r1.FormVersionID = built.published.formVersionId;
                r1.Status = 'Complete';
                await RequireSave(r1, 'scratch intake response 1');

                const r2 = await ctx.Provider.GetEntityObject<mjBizAppsFormsFormResponseEntity>(
                    'MJ_BizApps_Forms: Form Responses',
                    system,
                );
                r2.NewRecord();
                r2.FormID = built.formId;
                r2.FormVersionID = built.published.formVersionId;
                r2.Status = 'Complete';
                await RequireSave(r2, 'scratch intake response 2');

                const program = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                program.NewRecord();
                program.AccreditingOrganizationID = orgs[0].ID;
                program.Name = `Intake Schema Program ${hex}`;
                program.ProgramType = 'Certification';
                program.SubjectType = 'Person';
                program.SubjectNoun = 'professional';
                program.CredentialPrefix = `F${hex.toUpperCase()}`;
                program.Status = 'Active';
                await scope.Save(program);

                const intakeField = versionInfo?.Fields.find((f) => f.Name === 'IntakeFormID');
                AssertEqual(intakeField?.RelatedEntity, 'MJ_BizApps_Forms: Forms', 'ProgramVersion.IntakeFormID relates to MJ_BizApps_Forms: Forms');

                const badVer = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, system);
                badVer.NewRecord();
                badVer.ProgramID = program.ID;
                badVer.Label = '2026-bad';
                badVer.Status = 'Draft';
                badVer.IntakeFormID = randomUUID();
                await expectScopeRefused(scope, badVer, 'ProgramVersion with unknown IntakeFormID', NOT_FOUND_REASON);

                const ver = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, system);
                ver.NewRecord();
                ver.ProgramID = program.ID;
                ver.Label = '2026';
                ver.Status = 'Draft';
                ver.IntakeFormID = built.formId;
                await scope.Save(ver);
                Assert(UUIDsEqual(ver.IntakeFormID, built.formId), 'ProgramVersion.IntakeFormID persisted');

                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(
                    CredentialingEntity.Subject,
                    system,
                );
                subject.NewRecord();
                subject.AccreditingOrganizationID = orgs[0].ID;
                subject.SubjectType = 'Person';
                subject.DisplayName = `Intake Subject ${hex}`;
                subject.PrimaryEmail = `intake-${hex}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);

                const nullApp1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                nullApp1.NewRecord();
                nullApp1.SubjectID = subject.ID;
                nullApp1.ProgramVersionID = ver.ID;
                nullApp1.Kind = 'Monitoring Report';
                nullApp1.Status = 'Draft';
                nullApp1.IsHistorical = false;
                nullApp1.IntakeFormResponseID = null;
                await scope.Save(nullApp1);

                const nullApp2 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                nullApp2.NewRecord();
                nullApp2.SubjectID = subject.ID;
                nullApp2.ProgramVersionID = ver.ID;
                nullApp2.Kind = 'Monitoring Report';
                nullApp2.Status = 'Draft';
                nullApp2.IsHistorical = false;
                nullApp2.IntakeFormResponseID = null;
                await scope.Save(nullApp2);

                const badApp = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                badApp.NewRecord();
                badApp.SubjectID = subject.ID;
                badApp.ProgramVersionID = ver.ID;
                badApp.Kind = 'Monitoring Report';
                badApp.Status = 'Draft';
                badApp.IsHistorical = false;
                badApp.IntakeFormResponseID = randomUUID();
                await expectScopeRefused(scope, badApp, 'Application with unknown IntakeFormResponseID', MissingReference('IntakeFormResponseID'));

                const app1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                app1.NewRecord();
                app1.SubjectID = subject.ID;
                app1.ProgramVersionID = ver.ID;
                app1.Kind = 'Monitoring Report';
                app1.Status = 'Draft';
                app1.IsHistorical = false;
                app1.IntakeFormResponseID = r1.ID;
                await scope.Save(app1);
                Assert(UUIDsEqual(app1.IntakeFormResponseID, r1.ID), 'Application.IntakeFormResponseID persisted');

                const dupApp = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                dupApp.NewRecord();
                dupApp.SubjectID = subject.ID;
                dupApp.ProgramVersionID = ver.ID;
                dupApp.Kind = 'Monitoring Report';
                dupApp.Status = 'Draft';
                dupApp.IsHistorical = false;
                dupApp.IntakeFormResponseID = r1.ID;
                await expectScopeRefused(
                    scope,
                    dupApp,
                    'second Application for the same IntakeFormResponseID',
                    UniqueKey('IntakeFormResponseID'),
                );

                const app2 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                app2.NewRecord();
                app2.SubjectID = subject.ID;
                app2.ProgramVersionID = ver.ID;
                app2.Kind = 'Monitoring Report';
                app2.Status = 'Draft';
                app2.IsHistorical = false;
                app2.IntakeFormResponseID = r2.ID;
                await scope.Save(app2);
                Assert(UUIDsEqual(app2.IntakeFormResponseID, r2.ID), 'second distinct IntakeFormResponseID succeeds');
            });
        },
    },
    {
        Id: 'cred-schema.13',
        Name: 'registry view exposes credential fields without OrganizationID or a verification link, reports every status as it is, excludes org subjects, and enforces external issuer constraint',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const credInfo = ctx.Provider.EntityByName(CredentialingEntity.Credential);
            Assert(credInfo?.Fields.some((f) => f.Name === 'ExternalIssuerName') === true, 'Credential.ExternalIssuerName exists');
            Assert(credInfo?.Fields.some((f) => f.Name === 'ExternalReference') === true, 'Credential.ExternalReference exists');

            // BizApps Referrals reads the registry by this exact entity name (CREDENTIALING_REGISTRY_ENTITY in its CredentialVerification.ts).
            const registryInfo = ctx.Provider.EntityByName(CredentialingEntity.AccreditedCredential);
            Assert(registryInfo != null, 'AccreditedCredential entity is registered');
            AssertEqual(registryInfo.VirtualEntity, true, 'registry entity is a virtual entity');
            AssertEqual(registryInfo.AllowCreateAPI, false, 'registry entity disallows create API');
            AssertEqual(registryInfo.AllowUpdateAPI, false, 'registry entity disallows update API');
            AssertEqual(registryInfo.AllowDeleteAPI, false, 'registry entity disallows delete API');

            const fieldNames = new Set(registryInfo.Fields.map((f) => f.Name));
            for (const required of ['ID', 'PersonID', 'ProgramID', 'CredentialCode', 'CredentialName', 'IssuerName', 'Status', 'IssuedAt', 'ExpiresAt']) {
                Assert(fieldNames.has(required), `registry entity has ${required}`);
            }
            Assert(!fieldNames.has('OrganizationID'), 'registry entity has no OrganizationID column');
            Assert(!fieldNames.has('EvidenceURL'), 'registry entity carries no verification link');

            if (GetApplicantWorldWriter() == null) {
                return;
            }

            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string; Name: string; OrganizationID: string }>(
                    ctx,
                    CredentialingEntity.AccreditingOrganization,
                    '',
                    ['ID', 'Name', 'OrganizationID'],
                    system,
                );
                Assert(orgs.length > 0, 'at least one AccreditingOrganization exists');
                const peopleEntity = ctx.Provider.EntityByName('MJ_BizApps_Common: People');
                const commonOrgsEntity = ctx.Provider.EntityByName('MJ_BizApps_Common: Organizations');
                Assert(peopleEntity != null && commonOrgsEntity != null, 'Common People and Organizations entities exist');
                const people = await FindRows<{ ID: string }>(ctx, 'MJ_BizApps_Common: People', '', ['ID'], system);
                Assert(people.length > 0, 'at least one Common Person exists');

                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const personProgram = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                personProgram.NewRecord();
                personProgram.AccreditingOrganizationID = orgs[0].ID;
                personProgram.Name = `Registry Person Program ${hex}`;
                personProgram.ProgramType = 'Certification';
                personProgram.SubjectType = 'Person';
                personProgram.SubjectNoun = 'professional';
                personProgram.CredentialPrefix = `RP${hex.toUpperCase()}`;
                personProgram.Status = 'Active';
                await scope.Save(personProgram);

                const orgProgram = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                orgProgram.NewRecord();
                orgProgram.AccreditingOrganizationID = orgs[0].ID;
                orgProgram.Name = `Registry Org Program ${hex}`;
                orgProgram.ProgramType = 'Accreditation';
                orgProgram.SubjectType = 'Organization';
                orgProgram.SubjectNoun = 'facility';
                orgProgram.CredentialPrefix = `RO${hex.toUpperCase()}`;
                orgProgram.Status = 'Active';
                await scope.Save(orgProgram);

                const personSubj = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                personSubj.NewRecord();
                personSubj.AccreditingOrganizationID = orgs[0].ID;
                personSubj.SubjectType = 'Person';
                personSubj.DisplayName = `Registry Person ${hex}`;
                personSubj.PrimaryEmail = `reg-person-${hex}@example.test`;
                personSubj.Status = 'Active';
                personSubj.PartyEntityID = peopleEntity.ID;
                personSubj.PartyRecordID = people[0].ID;
                await scope.Save(personSubj);

                const unlinkedPersonSubj = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                unlinkedPersonSubj.NewRecord();
                unlinkedPersonSubj.AccreditingOrganizationID = orgs[0].ID;
                unlinkedPersonSubj.SubjectType = 'Person';
                unlinkedPersonSubj.DisplayName = `Registry Unlinked ${hex}`;
                unlinkedPersonSubj.PrimaryEmail = `reg-unlinked-${hex}@example.test`;
                unlinkedPersonSubj.Status = 'Active';
                unlinkedPersonSubj.PartyEntityID = null;
                unlinkedPersonSubj.PartyRecordID = null;
                await scope.Save(unlinkedPersonSubj);

                const orgSubj = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                orgSubj.NewRecord();
                orgSubj.AccreditingOrganizationID = orgs[0].ID;
                orgSubj.SubjectType = 'Organization';
                orgSubj.DisplayName = `Registry Org ${hex}`;
                orgSubj.PrimaryEmail = `reg-org-${hex}@example.test`;
                orgSubj.Status = 'Active';
                orgSubj.PartyEntityID = commonOrgsEntity.ID;
                orgSubj.PartyRecordID = orgs[0].OrganizationID;
                await scope.Save(orgSubj);

                const badExternal = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                badExternal.NewRecord();
                badExternal.SubjectID = personSubj.ID;
                badExternal.ProgramID = personProgram.ID;
                badExternal.CredentialNumber = `REGBAD-${hex.toUpperCase()}`;
                badExternal.SequenceNumber = 910001;
                badExternal.VersionLabel = '2027';
                badExternal.Status = 'Active';
                badExternal.IssuedOn = new Date('2026-01-01T00:00:00Z');
                badExternal.ExpiresOn = new Date('2029-01-01T00:00:00Z');
                badExternal.IssuingSource = 'External Issuer' as mjBizAppsCredentialingCredentialEntity['IssuingSource'];
                badExternal.ExternalIssuerName = null;
                await expectScopeRefused(scope, badExternal, 'External Issuer without ExternalIssuerName', ['CK_Credential_ExternalIssuerName', 'External issuer name is required when the issuing source is External Issuer.']);

                const suspendedCred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                suspendedCred.NewRecord();
                suspendedCred.SubjectID = personSubj.ID;
                suspendedCred.ProgramID = personProgram.ID;
                suspendedCred.CredentialNumber = `REGSUSP-${hex.toUpperCase()}`;
                suspendedCred.SequenceNumber = 910002;
                suspendedCred.VersionLabel = '2027';
                suspendedCred.Status = 'Suspended';
                suspendedCred.IssuedOn = new Date('2026-01-15T00:00:00Z');
                suspendedCred.ExpiresOn = new Date('2029-01-15T00:00:00Z');
                suspendedCred.IssuingSource = 'Import';
                await scope.Save(suspendedCred);

                const extCred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                extCred.NewRecord();
                extCred.SubjectID = personSubj.ID;
                extCred.ProgramID = personProgram.ID;
                extCred.CredentialNumber = `REGEXT-${hex.toUpperCase()}`;
                extCred.SequenceNumber = 910003;
                extCred.VersionLabel = '2027';
                extCred.Status = 'Revoked';
                extCred.IssuedOn = new Date('2025-02-01T00:00:00Z');
                extCred.ExpiresOn = new Date('2028-02-01T00:00:00Z');
                extCred.IssuingSource = 'External Issuer' as mjBizAppsCredentialingCredentialEntity['IssuingSource'];
                extCred.ExternalIssuerName = 'External Licensing Board';
                extCred.ExternalReference = 'EXT-991';
                await scope.Save(extCred);

                const orgCred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                orgCred.NewRecord();
                orgCred.SubjectID = orgSubj.ID;
                orgCred.ProgramID = orgProgram.ID;
                orgCred.CredentialNumber = `REGORG-${hex.toUpperCase()}`;
                orgCred.SequenceNumber = 910004;
                orgCred.VersionLabel = '2027';
                orgCred.Status = 'Active';
                orgCred.IssuedOn = new Date('2026-03-01T00:00:00Z');
                orgCred.ExpiresOn = new Date('2029-03-01T00:00:00Z');
                orgCred.IssuingSource = 'Application';
                await scope.Save(orgCred);

                const unlinkedCred = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, system);
                unlinkedCred.NewRecord();
                unlinkedCred.SubjectID = unlinkedPersonSubj.ID;
                unlinkedCred.ProgramID = personProgram.ID;
                unlinkedCred.CredentialNumber = `REGUNL-${hex.toUpperCase()}`;
                unlinkedCred.SequenceNumber = 910005;
                unlinkedCred.VersionLabel = '2027';
                unlinkedCred.Status = 'Active';
                unlinkedCred.IssuedOn = new Date('2026-03-01T00:00:00Z');
                unlinkedCred.ExpiresOn = new Date('2029-03-01T00:00:00Z');
                unlinkedCred.IssuingSource = 'Application';
                await scope.Save(unlinkedCred);

                interface RegistryRow {
                    ID: string;
                    PersonID: string;
                    ProgramID: string;
                    CredentialCode: string;
                    CredentialName: string;
                    IssuerName: string;
                    Status: string;
                    IssuedAt: Date | string;
                    ExpiresAt: Date | string;
                }

                const suspRows = await FindRows<RegistryRow>(
                    ctx,
                    CredentialingEntity.AccreditedCredential,
                    `ID = '${Quote(suspendedCred.ID)}'`,
                    ['ID', 'PersonID', 'ProgramID', 'CredentialCode', 'CredentialName', 'IssuerName', 'Status', 'IssuedAt', 'ExpiresAt'],
                    system,
                );
                AssertEqual(suspRows.length, 1, 'suspended person credential appears in registry view');
                Assert(UUIDsEqual(suspRows[0].PersonID, people[0].ID), 'PersonID matches Common Person ID');
                Assert(UUIDsEqual(suspRows[0].ProgramID, personProgram.ID), 'ProgramID matches Program ID');
                AssertEqual(suspRows[0].CredentialCode, personProgram.CredentialPrefix, 'CredentialCode matches Program.CredentialPrefix');
                AssertEqual(suspRows[0].CredentialName, personProgram.Name, 'CredentialName matches Program.Name');
                AssertEqual(suspRows[0].IssuerName, orgs[0].Name, 'IssuerName matches AccreditingOrganization.Name');
                AssertEqual(suspRows[0].Status, 'Suspended', 'Suspended credential reads Suspended in registry view');
                Assert(!('EvidenceURL' in suspRows[0]), 'row has no EvidenceURL property');
                Assert(!('OrganizationID' in suspRows[0]), 'row has no OrganizationID property');

                const extRows = await FindRows<RegistryRow>(
                    ctx,
                    CredentialingEntity.AccreditedCredential,
                    `ID = '${Quote(extCred.ID)}'`,
                    ['ID', 'IssuerName', 'Status'],
                    system,
                );
                AssertEqual(extRows.length, 1, 'external issuer person credential appears in registry view');
                AssertEqual(extRows[0].IssuerName, 'External Licensing Board', 'IssuerName uses ExternalIssuerName for External Issuer credentials');
                AssertEqual(extRows[0].Status, 'Revoked', 'Revoked credential reads Revoked');

                const orgRows = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.AccreditedCredential,
                    `ID = '${Quote(orgCred.ID)}'`,
                    ['ID'],
                    system,
                );
                AssertEqual(orgRows.length, 0, 'organization subject credential is not in the registry view');

                const unlinkedRows = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.AccreditedCredential,
                    `ID = '${Quote(unlinkedCred.ID)}'`,
                    ['ID'],
                    system,
                );
                AssertEqual(unlinkedRows.length, 0, 'person subject without Common People link is not in the registry view');
            });
        },
    },
    {
        Id: 'cred-schema.14',
        Name: 'assessment standard columns and AssessmentResult constraints hold',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const standardInfo = ctx.Provider.EntityByName(CredentialingEntity.Standard);
            Assert(standardInfo?.Fields.some((f) => f.Name === 'AssessmentTiming') === true, 'Standard.AssessmentTiming exists');
            Assert(standardInfo?.Fields.some((f) => f.Name === 'PassingScore') === true, 'Standard.PassingScore exists');
            Assert(standardInfo?.Fields.some((f) => f.Name === 'RubricID') === true, 'Standard.RubricID exists');

            const resultInfo = ctx.Provider.EntityByName(CredentialingEntity.AssessmentResult);
            Assert(resultInfo != null, 'AssessmentResult entity is registered');

            const directResult = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                CredentialingEntity.AssessmentResult,
                ctx.User,
            );
            directResult.NewRecord();
            directResult.ApplicationID = randomUUID();
            // Required on the row, and the client transport validates it before the request leaves, so
            // without it this probe would stop at the client and never reach the server's guard.
            directResult.SubjectID = randomUUID();
            directResult.StandardID = randomUUID();
            directResult.Source = 'Direct Guard Probe';
            directResult.Passed = true;
            await expectRefusedSave(directResult, 'direct AssessmentResult save outside OperationWrite', OPERATION_ONLY_REASON);

            if (GetApplicantWorldWriter() == null) {
                return;
            }

            await rolledBack(ctx, async (scope, system) => {
                const orgs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, '', ['ID'], system);
                Assert(orgs.length > 0, 'at least one AccreditingOrganization exists');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);

                const program = await ctx.Provider.GetEntityObject<ProgramEntity>(CredentialingEntity.Program, system);
                program.NewRecord();
                program.AccreditingOrganizationID = orgs[0].ID;
                program.Name = `Assessment Schema ${hex}`;
                program.ProgramType = 'Certification';
                program.SubjectType = 'Person';
                program.SubjectNoun = 'professional';
                program.CredentialPrefix = `AS${hex.toUpperCase()}`;
                await RequireSave(program, 'scratch program for assessment schema');

                const version = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, system);
                version.NewRecord();
                version.ProgramID = program.ID;
                version.Label = '2027';
                version.Status = 'Draft';
                await RequireSave(version, 'scratch version for assessment schema');

                const section = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSectionEntity>(CredentialingEntity.Section, system);
                section.NewRecord();
                section.ProgramVersionID = version.ID;
                section.Number = '1';
                section.Name = 'Assessments';
                section.Sequence = 1;
                await RequireSave(section, 'scratch section for assessment schema');

                const newAssessmentStd = async (
                    code: string,
                    overrides: Partial<Pick<mjBizAppsCredentialingStandardEntity, 'ResponseType' | 'AssessmentTiming' | 'PassingScore' | 'RubricID'>>,
                ): Promise<mjBizAppsCredentialingStandardEntity> => {
                    const std = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardEntity>(CredentialingEntity.Standard, system);
                    std.NewRecord();
                    std.SectionID = section.ID;
                    std.Code = code;
                    std.Statement = `Assessment standard ${code}`;
                    std.ResponseType = overrides.ResponseType !== undefined ? overrides.ResponseType : 'Assessment';
                    std.AssessmentTiming = overrides.AssessmentTiming !== undefined ? overrides.AssessmentTiming : 'Before Submission';
                    std.PassingScore = overrides.PassingScore !== undefined ? overrides.PassingScore : null;
                    std.RubricID = overrides.RubricID !== undefined ? overrides.RubricID : null;
                    std.Sequence = 1;
                    return std;
                };

                // The Standard's authoring rule (StandardAuthoringRules.CheckAssessment, layering plan Task 36)
                // refuses this save before it reaches CK_Standard_AssessmentRequiresTiming, which stays as the
                // database backstop; the person sees the rule's sentence, not the constraint name.
                await expectRefusedSave(
                    await newAssessmentStd('AS-NO-TIMING', { AssessmentTiming: null }),
                    'Assessment standard without AssessmentTiming',
                    'Choose when this assessment is completed (Before Submission or During Review).',
                );
                await expectRefusedSave(
                    await newAssessmentStd('AS-BAD-TIMING', {
                        AssessmentTiming: 'After Decision' as mjBizAppsCredentialingStandardEntity['AssessmentTiming'],
                    }),
                    'Assessment standard with invalid AssessmentTiming',
                );
                await expectRefusedSave(
                    await newAssessmentStd('AS-NEG-SCORE', { PassingScore: -0.01 }),
                    'Assessment standard with PassingScore < 0',
                    'Passing score must be between 0 and 1.', // the authoring rule, before CK_Standard_PassingScore
                );
                await expectRefusedSave(
                    await newAssessmentStd('AS-HIGH-SCORE', { PassingScore: 1.01 }),
                    'Assessment standard with PassingScore > 1',
                    'Passing score must be between 0 and 1.', // the authoring rule, before CK_Standard_PassingScore
                );
                await expectRefusedSave(
                    await newAssessmentStd('AS-BAD-RUBRIC', { RubricID: randomUUID() }),
                    'Assessment standard with unknown RubricID',
                    MissingReference('RubricID'),
                );

                const rubrics = await FindRows<{ ID: string }>(ctx, 'MJ: Rubrics', '', ['ID'], system);
                const validStd = await newAssessmentStd('AS-1', {
                    AssessmentTiming: 'During Review',
                    PassingScore: 0.75,
                    RubricID: rubrics[0]?.ID ?? null,
                });
                await RequireSave(validStd, 'valid Assessment standard');

                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                subject.NewRecord();
                subject.AccreditingOrganizationID = orgs[0].ID;
                subject.SubjectType = 'Person';
                subject.DisplayName = `Assessment Subject ${hex}`;
                subject.PrimaryEmail = `assess-${hex}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);

                const app = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(CredentialingEntity.Application, system);
                app.NewRecord();
                app.SubjectID = subject.ID;
                app.ProgramVersionID = version.ID;
                app.Status = 'In Review';
                app.IsHistorical = false;
                await scope.Save(app);

                const badEval = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                    CredentialingEntity.AssessmentResult,
                    system,
                );
                badEval.NewRecord();
                badEval.ApplicationID = app.ID;
                badEval.StandardID = validStd.ID;
                badEval.Source = 'Oral Board';
                badEval.RubricEvaluationID = randomUUID();
                badEval.Passed = true;
                await expectScopeRefused(scope, badEval, 'AssessmentResult with unknown RubricEvaluationID', MissingReference('RubricEvaluationID'));

                const badHook = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                    CredentialingEntity.AssessmentResult,
                    system,
                );
                badHook.NewRecord();
                badHook.ApplicationID = app.ID;
                badHook.StandardID = validStd.ID;
                badHook.Source = 'External Hook';
                badHook.HookRunID = randomUUID();
                badHook.Passed = true;
                await expectScopeRefused(scope, badHook, 'AssessmentResult with unknown HookRunID', MissingReference('HookRunID'));

                const res1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                    CredentialingEntity.AssessmentResult,
                    system,
                );
                res1.NewRecord();
                res1.ApplicationID = app.ID;
                res1.SubjectID = randomUUID(); // Overwritten from Application by AssessmentResultEntityServer
                res1.StandardID = validStd.ID;
                res1.Source = 'Oral Board';
                res1.Score = 0.825;
                res1.Passed = true;
                res1.RecordedAt = new Date();
                await scope.Save(res1);
                AssertEqual(res1.IsCurrent, true, 'AssessmentResult.IsCurrent defaults to true');
                Assert(UUIDsEqual(res1.SubjectID, subject.ID), 'AssessmentResult.SubjectID copied from Application');

                const dupCurrent = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                    CredentialingEntity.AssessmentResult,
                    system,
                );
                dupCurrent.NewRecord();
                dupCurrent.ApplicationID = app.ID;
                dupCurrent.StandardID = validStd.ID;
                dupCurrent.Source = 'Oral Board';
                dupCurrent.Passed = false;
                dupCurrent.IsCurrent = true;
                await expectScopeRefused(scope, dupCurrent, 'second current AssessmentResult for same (ApplicationID, StandardID)', UniqueKey('ApplicationID', 'StandardID'));

                res1.IsCurrent = false;
                await scope.Save(res1);

                const res2 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAssessmentResultEntity>(
                    CredentialingEntity.AssessmentResult,
                    system,
                );
                res2.NewRecord();
                res2.ApplicationID = app.ID;
                res2.StandardID = validStd.ID;
                res2.Source = 'Caliber';
                res2.ExternalReference = 'caliber-session-42';
                res2.Score = 0.9;
                res2.Passed = true;
                res2.RecordedAt = new Date();
                res2.IsCurrent = true;
                await scope.Save(res2);
                Assert(UUIDsEqual(res2.SubjectID, subject.ID), 'second AssessmentResult succeeds after superseding first');
            });
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
