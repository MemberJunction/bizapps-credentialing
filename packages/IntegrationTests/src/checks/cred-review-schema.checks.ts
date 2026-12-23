import { randomUUID } from 'node:crypto';
import type { BaseEntity } from '@memberjunction/core';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import { CredentialingEntity, OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationCheckEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingObservationReactionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStaffTaskEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    ApplicationCreation,
    OperationWrite,
    type OperationWriteScope,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { ScratchTaskID } from '../scratch-task.js';
import { AssertBrokenKey, FindRows, Quote, UniqueKey, type BrokenKey } from '../wire.js';
import { GetOrLoadWorld } from '../world/load-world.js';

type SubjectEntity = mjBizAppsCredentialingSubjectEntity;
type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;
type ObservationReactionEntity = mjBizAppsCredentialingObservationReactionEntity;
type CredentialEntity = mjBizAppsCredentialingCredentialEntity;
type CycleEntity = mjBizAppsCredentialingCycleEntity;
type VersionStageEntity = mjBizAppsCredentialingProgramVersionStageEntity;
type VersionHookEntity = mjBizAppsCredentialingProgramVersionHookEntity;
type HookRunEntity = mjBizAppsCredentialingHookRunEntity;
type ApplicationCheckEntity = mjBizAppsCredentialingApplicationCheckEntity;
type StaffTaskEntity = mjBizAppsCredentialingStaffTaskEntity;

const NEW_ENTITY_NAMES: readonly string[] = [
    CredentialingEntity.OrganizationSignatory,
    CredentialingEntity.OrganizationReviewer,
    CredentialingEntity.OrganizationTemplate,
    CredentialingEntity.ReviewAssignment,
    CredentialingEntity.ReviewAssignmentSection,
    CredentialingEntity.ReviewRun,
    CredentialingEntity.ReviewRunStandard,
    CredentialingEntity.ReviewObservation,
    CredentialingEntity.ObservationReaction,
    CredentialingEntity.ReviewMessage,
    CredentialingEntity.MessageRelease,
    CredentialingEntity.ApplicationClockPause,
    CredentialingEntity.ApplicationStageChange,
    CredentialingEntity.CommitteeObjection,
    CredentialingEntity.Decision,
    CredentialingEntity.Recommendation,
    CredentialingEntity.Credential,
    CredentialingEntity.CredentialStatusChange,
    CredentialingEntity.Cycle,
    CredentialingEntity.AgreementStatistic,
    CredentialingEntity.ModeChange,
    CredentialingEntity.EvaluationRun,
    CredentialingEntity.EvaluationMatch,
    CredentialingEntity.SweepRun,
    CredentialingEntity.ImportBatch,
    CredentialingEntity.NotificationLog,
];

/** Thrown at the end of a {@link rolledBack} unit so its transaction rolls back. */
class RolledBack extends Error {
    constructor() {
        super('The schema check rolls its rows back.');
        this.name = 'RolledBack';
    }
}

/**
 * Runs `work` in one operation write on the context provider and rolls it back: the review tables are
 * written only through `OperationWrite`, and their append-only rows can never be deleted, so a schema
 * check leaves nothing behind by never committing.
 */
async function rolledBack(ctx: IntegrationCheckContext, work: (save: (entity: BaseEntity, label: string) => Promise<void>, scope: OperationWriteScope) => Promise<void>): Promise<void> {
    try {
        await OperationWrite.Run(ctx.Provider, async (scope) => {
            const save = async (entity: BaseEntity, label: string): Promise<void> => {
                try {
                    await scope.Save(entity);
                } catch (err: unknown) {
                    throw new Error(`${label}: ${err instanceof Error ? err.message : String(err)}`);
                }
            };
            await work(save, scope);
            throw new RolledBack();
        });
    } catch (err: unknown) {
        if (!(err instanceof RolledBack)) {
            throw err;
        }
    }
}

/** Asserts that saving `entity` through `scope` is refused: for breaking a key, or with a message containing a text. */
async function saveRefused(scope: OperationWriteScope, entity: BaseEntity, expected: string | BrokenKey): Promise<void> {
    let message: string | null = null;
    try {
        await scope.Save(entity);
    } catch (err: unknown) {
        message = err instanceof Error ? err.message : String(err);
    }
    Assert(message != null, `expected the ${entity.EntityInfo.Name} save to be refused, but it succeeded`);
    if (typeof expected === 'string') {
        Assert(message.includes(expected), `expected a refusal containing "${expected}", got "${message}"`);
    } else {
        AssertBrokenKey(entity, expected, entity.EntityInfo.Name);
    }
}

/** A new, unsaved scratch subject of `accreditingOrganizationID`. */
async function scratchSubject(ctx: IntegrationCheckContext, accreditingOrganizationID: string): Promise<SubjectEntity> {
    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
    const subject = await ctx.Provider.GetEntityObject<SubjectEntity>(CredentialingEntity.Subject, ctx.User);
    subject.NewRecord();
    subject.AccreditingOrganizationID = accreditingOrganizationID;
    subject.SubjectType = 'Person';
    subject.DisplayName = `Review Schema Subject ${hex}`;
    subject.PrimaryEmail = `review-schema-${hex}@example.test`;
    subject.Status = 'Active';
    return subject;
}

/** A new, unsaved scratch credential of `subjectID` on the applicant program. */
async function scratchCredential(ctx: IntegrationCheckContext, subjectID: string, programID: string, number: string, sequence: number): Promise<CredentialEntity> {
    const cred = await ctx.Provider.GetEntityObject<CredentialEntity>(CredentialingEntity.Credential, ctx.User);
    cred.NewRecord();
    cred.SubjectID = subjectID;
    cred.ProgramID = programID;
    cred.CredentialNumber = number;
    cred.SequenceNumber = sequence;
    cred.VersionLabel = '2026';
    cred.Status = 'Active';
    cred.IssuedOn = new Date('2026-01-01T00:00:00Z');
    cred.ExpiresOn = new Date('2029-01-01T00:00:00Z');
    cred.IssuingSource = 'Application';
    return cred;
}

/** A new, unsaved scratch cycle of `credentialID`. */
async function scratchCycle(ctx: IntegrationCheckContext, credentialID: string, subjectID: string, status: CycleEntity['Status']): Promise<CycleEntity> {
    const cycle = await ctx.Provider.GetEntityObject<CycleEntity>(CredentialingEntity.Cycle, ctx.User);
    cycle.NewRecord();
    cycle.CredentialID = credentialID;
    cycle.SubjectID = subjectID;
    cycle.WindowOpensOn = new Date('2028-07-01T00:00:00Z');
    cycle.WindowClosesOn = new Date('2029-01-01T00:00:00Z');
    cycle.Status = status;
    return cycle;
}

/** A new, unsaved scratch application of `subjectID` on the applicant program's Active version. */
async function scratchApplication(ctx: IntegrationCheckContext, subjectID: string, versionID: string, status: ApplicationEntity['Status'], cycleID: string | null): Promise<ApplicationEntity> {
    const app = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, ctx.User);
    app.NewRecord();
    app.SubjectID = subjectID;
    app.ProgramVersionID = versionID;
    app.Status = status;
    app.IsHistorical = false;
    if (cycleID != null) {
        app.CycleID = cycleID;
        app.IsRenewal = true;
    }
    return app;
}

function randomSeq(): number {
    return 100000 + Math.floor(Math.random() * 900000);
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-review-schema.1',
        Name: 'every CredentialingEntity value is registered (64 entities)',
        Fn: async (ctx: IntegrationCheckContext) => {
            const names = Object.values(CredentialingEntity);
            AssertEqual(names.length, 64, 'CredentialingEntity count');
            for (const name of names) {
                Assert(ctx.Provider.EntityByName(name) != null, `entity registered: ${name}`);
            }
        },
    },
    {
        Id: 'cred-review-schema.2',
        Name: 'a second current reaction by one reviewer on one observation fails on its unique index',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await rolledBack(ctx, async (save, scope) => {
                const subject = await scratchSubject(ctx, world.OrgA.ID);
                await save(subject, 'scratch subject');
                const app = await scratchApplication(ctx, subject.ID, world.ApplicantProgram.Version.ID, 'In Review', null);
                await save(app, 'scratch application');
                const obs = await ctx.Provider.GetEntityObject<ReviewObservationEntity>(CredentialingEntity.ReviewObservation, ctx.User);
                obs.NewRecord();
                obs.ApplicationID = app.ID;
                obs.SubjectID = subject.ID;
                obs.AuthorType = 'Agent';
                obs.AgentName = 'Reviewer';
                obs.ObservationType = 'Finding';
                obs.Severity = 'Medium';
                obs.Body = 'Schema check finding.';
                obs.Lane = 'Internal';
                obs.Status = 'Open';
                await save(obs, 'scratch observation');
                const reaction = async (kind: ObservationReactionEntity['Reaction'], rationale: string | null): Promise<ObservationReactionEntity> => {
                    const r = await ctx.Provider.GetEntityObject<ObservationReactionEntity>(CredentialingEntity.ObservationReaction, ctx.User);
                    r.NewRecord();
                    r.ReviewObservationID = obs.ID;
                    r.SubjectID = subject.ID;
                    r.ReviewerUserID = world.StaffA.ID;
                    r.Reaction = kind;
                    r.Rationale = rationale;
                    r.IsCurrent = true;
                    return r;
                };
                await save(await reaction('Agree', null), 'first current reaction');
                await saveRefused(scope, await reaction('Disagree', 'Second current reaction should collide.'), UniqueKey('ReviewObservationID', 'ReviewerUserID'));
            });
        },
    },
    {
        Id: 'cred-review-schema.3',
        Name: 'a second non-closed cycle for one credential fails on its unique index',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await rolledBack(ctx, async (save, scope) => {
                const subject = await scratchSubject(ctx, world.OrgA.ID);
                await save(subject, 'scratch subject');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const cred = await scratchCredential(ctx, subject.ID, world.ApplicantProgram.Program.ID, `TEST-${hex}-C`, randomSeq());
                await save(cred, 'scratch credential');
                await save(await scratchCycle(ctx, cred.ID, subject.ID, 'Pending'), 'first cycle');
                await saveRefused(scope, await scratchCycle(ctx, cred.ID, subject.ID, 'Open'), UniqueKey('CredentialID'));
            });
        },
    },
    {
        Id: 'cred-review-schema.4',
        Name: 'two credentials with one number fail on UQ_Credential_CredentialNumber',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await rolledBack(ctx, async (save, scope) => {
                const s1 = await scratchSubject(ctx, world.OrgA.ID);
                await save(s1, 'scratch subject 1');
                const s2 = await scratchSubject(ctx, world.OrgA.ID);
                await save(s2, 'scratch subject 2');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const sharedNumber = `DUP-${hex}`;
                const seqBase = randomSeq();
                await save(await scratchCredential(ctx, s1.ID, world.ApplicantProgram.Program.ID, sharedNumber, seqBase), 'first credential');
                await saveRefused(scope, await scratchCredential(ctx, s2.ID, world.ApplicantProgram.Program.ID, sharedNumber, seqBase + 1), UniqueKey('CredentialNumber'));
            });
        },
    },
    {
        Id: 'cred-review-schema.5',
        Name: 'a renewal application may be live for a subject, version and cycle, and a second one fails on UQ_Application_OneLive',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await rolledBack(ctx, async (save, scope) => {
                const subject = await scratchSubject(ctx, world.OrgA.ID);
                await save(subject, 'scratch subject');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const cred = await scratchCredential(ctx, subject.ID, world.ApplicantProgram.Program.ID, `TEST-${hex}-R`, randomSeq());
                await save(cred, 'scratch credential');
                const cycle = await scratchCycle(ctx, cred.ID, subject.ID, 'Open');
                await save(cycle, 'scratch cycle');
                const versionID = world.ApplicantProgram.Version.ID;
                await save(await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID), 'first renewal application');
                await saveRefused(scope, await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID), UniqueKey('SubjectID', 'ProgramVersionID', 'CycleID', 'Kind'));
            });
        },
    },
    {
        Id: 'cred-review-schema.6',
        Name: 'no UI permission row exists on any new entity',
        Fn: async (ctx: IntegrationCheckContext) => {
            AssertEqual(NEW_ENTITY_NAMES.length, 26, 'new entity count');
            const quoted = NEW_ENTITY_NAMES.map((n) => `'${Quote(n)}'`).join(', ');
            const rows = await FindRows<{ ID: string; Entity: string }>(
                ctx,
                'MJ: Entity Permissions',
                `RoleName = 'UI' AND Entity IN (${quoted})`,
                ['ID', 'Entity'],
            );
            AssertEqual(
                rows.length,
                0,
                `UI permission rows found on new entities: ${rows.map((r) => r.Entity).join(', ')}`,
            );
        },
    },
    {
        Id: 'cred-review-schema.7',
        Name: 'application kind defaults to Initial, renewals backfill to Renewal, and a renewal Draft is created with Kind Renewal',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const existingRenewals = await FindRows<{ ID: string; Kind: string; IsRenewal: boolean }>(
                ctx,
                CredentialingEntity.Application,
                'IsRenewal = 1',
                ['ID', 'Kind', 'IsRenewal'],
            );
            for (const row of existingRenewals) {
                AssertEqual(row.Kind, 'Renewal', `backfilled renewal application ${row.ID} has Kind Renewal`);
            }

            await rolledBack(ctx, async (save, scope) => {
                const subject = await scratchSubject(ctx, world.OrgA.ID);
                await save(subject, 'scratch subject');
                const versionID = world.ApplicantProgram.Version.ID;

                const rawApp = await scratchApplication(ctx, subject.ID, versionID, 'Draft', null);
                await save(rawApp, 'application without explicit Kind');
                AssertEqual(rawApp.Kind, 'Initial', 'Application.Kind defaults to Initial');

                const subject2 = await scratchSubject(ctx, world.OrgA.ID);
                await save(subject2, 'second scratch subject');
                const initial = await ApplicationCreation.CreateDraft({ SubjectID: subject2.ID, ProgramVersionID: versionID }, ctx.Provider, ctx.User, scope);
                AssertEqual(initial.IsRenewal, false, 'first Draft IsRenewal is false');
                AssertEqual(initial.Kind, 'Initial', 'first Draft Kind is Initial');

                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const cred = await scratchCredential(ctx, subject.ID, world.ApplicantProgram.Program.ID, `TEST-${hex}-K`, randomSeq());
                await save(cred, 'scratch credential');
                const cycle = await scratchCycle(ctx, cred.ID, subject.ID, 'Open');
                await save(cycle, 'scratch cycle');

                const renewal = await ApplicationCreation.CreateDraft(
                    { SubjectID: subject.ID, ProgramVersionID: versionID, CycleID: cycle.ID },
                    ctx.Provider,
                    ctx.User,
                    scope,
                );
                AssertEqual(renewal.IsRenewal, true, 'renewal Draft IsRenewal is true');
                AssertEqual(renewal.Kind, 'Renewal', 'renewal Draft Kind is Renewal');
            });
        },
    },
    {
        Id: 'cred-review-schema.8',
        Name: 'a monitoring report can be live beside a renewal on the same version and cycle, and two monitoring reports can be live at once',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await rolledBack(ctx, async (save, scope) => {
                const subject = await scratchSubject(ctx, world.OrgA.ID);
                await save(subject, 'scratch subject');
                const hex = randomUUID().replace(/-/g, '').slice(0, 8);
                const cred = await scratchCredential(ctx, subject.ID, world.ApplicantProgram.Program.ID, `TEST-${hex}-M`, randomSeq());
                await save(cred, 'scratch credential');
                const cycle = await scratchCycle(ctx, cred.ID, subject.ID, 'Open');
                await save(cycle, 'scratch cycle');
                const versionID = world.ApplicantProgram.Version.ID;

                const renewal1 = await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID);
                renewal1.Kind = 'Renewal';
                await save(renewal1, 'first renewal');

                const renewal2 = await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID);
                renewal2.Kind = 'Renewal';
                await saveRefused(scope, renewal2, UniqueKey('SubjectID', 'ProgramVersionID', 'CycleID', 'Kind'));

                const monitoring1 = await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID);
                monitoring1.IsRenewal = false;
                monitoring1.Kind = 'Monitoring Report';
                await save(monitoring1, 'first monitoring report beside renewal');

                const monitoring2 = await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID);
                monitoring2.IsRenewal = false;
                monitoring2.Kind = 'Monitoring Report';
                await save(monitoring2, 'second monitoring report live at the same time');

                const interim = await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID);
                interim.IsRenewal = false;
                interim.Kind = 'Interim Report';
                await save(interim, 'interim report live at the same time');

                const substantive = await scratchApplication(ctx, subject.ID, versionID, 'Draft', cycle.ID);
                substantive.IsRenewal = false;
                substantive.Kind = 'Substantive Change';
                await save(substantive, 'substantive change live at the same time');
            });
        },
    },
    {
        Id: 'cred-review-schema.9',
        Name: 'stage and hook rows are Draft-only and hook, run, check and staff task rows require an operation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const activeVersionID = world.ApplicantProgram.Version.ID;
            const draftVersionID = world.SampleProgram.Version.ID;
            const actions = await FindRows<{ ID: string }>(ctx, 'MJ: Actions', '', ['ID']);
            Assert(actions.length > 0, 'at least one MJ: Actions row exists');
            const actionID = actions[0].ID;

            const activeStage = await ctx.Provider.GetEntityObject<VersionStageEntity>(CredentialingEntity.ProgramVersionStage, ctx.User);
            activeStage.NewRecord();
            activeStage.ProgramVersionID = activeVersionID;
            activeStage.StageCode = 'Site Visit';
            AssertEqual(await activeStage.Save(), false, 'stage save on Active version is refused');
            Assert((activeStage.LatestResult?.CompleteMessage ?? '').includes('Draft version'), 'stage refusal names Draft version');

            const activeHook = await ctx.Provider.GetEntityObject<VersionHookEntity>(CredentialingEntity.ProgramVersionHook, ctx.User);
            activeHook.NewRecord();
            activeHook.ProgramVersionID = activeVersionID;
            activeHook.Name = 'Active hook';
            activeHook.HookPoint = 'On Enter';
            activeHook.StageCode = 'In Review';
            activeHook.TargetKind = 'Action';
            activeHook.ActionID = actionID;
            AssertEqual(await activeHook.Save(), false, 'ProgramVersionHook direct save is refused');
            AssertEqual(activeHook.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, 'ProgramVersionHook direct refusal');
            await rolledBack(ctx, async (_save, scope) => {
                await saveRefused(scope, activeHook, 'Draft version');
            });

            const directRun = await ctx.Provider.GetEntityObject<HookRunEntity>(CredentialingEntity.HookRun, ctx.User);
            directRun.NewRecord();
            directRun.ProgramVersionHookID = randomUUID();
            directRun.ApplicationID = world.Review.InReviewApplicationID;
            directRun.TriggerKey = 'stage-change:direct';
            AssertEqual(await directRun.Save(), false, 'HookRun direct save is refused');
            AssertEqual(directRun.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, 'HookRun direct refusal');

            const directCheck = await ctx.Provider.GetEntityObject<ApplicationCheckEntity>(CredentialingEntity.ApplicationCheck, ctx.User);
            directCheck.NewRecord();
            directCheck.ApplicationID = world.Review.InReviewApplicationID;
            directCheck.StageCode = 'In Review';
            directCheck.Name = 'Direct check';
            directCheck.Result = 'Passed';
            AssertEqual(await directCheck.Save(), false, 'ApplicationCheck direct save is refused');
            AssertEqual(directCheck.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, 'ApplicationCheck direct refusal');

            const directTask = await ctx.Provider.GetEntityObject<StaffTaskEntity>(CredentialingEntity.StaffTask, ctx.User);
            directTask.NewRecord();
            directTask.ApplicationID = world.Review.InReviewApplicationID;
            directTask.TaskGraphTaskID = randomUUID();
            directTask.Name = 'Direct task';
            AssertEqual(await directTask.Save(), false, 'StaffTask direct save is refused');
            AssertEqual(directTask.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, 'StaffTask direct refusal');

            await rolledBack(ctx, async (save, scope) => {
                const hook = await ctx.Provider.GetEntityObject<VersionHookEntity>(CredentialingEntity.ProgramVersionHook, ctx.User);
                hook.NewRecord();
                hook.ProgramVersionID = draftVersionID;
                hook.Name = `Schema Check Hook ${randomUUID().slice(0, 8)}`;
                hook.HookPoint = 'Gate';
                hook.StageCode = 'In Review';
                hook.TargetKind = 'Action';
                hook.ActionID = actionID;
                hook.IsBlocking = true;
                hook.TimeoutHours = 24;
                await save(hook, 'Draft hook saved');

                const makeRun = async (triggerKey: string): Promise<HookRunEntity> => {
                    const run = await ctx.Provider.GetEntityObject<HookRunEntity>(CredentialingEntity.HookRun, ctx.User);
                    run.NewRecord();
                    run.ProgramVersionHookID = hook.ID;
                    run.ApplicationID = world.Review.InReviewApplicationID;
                    run.TriggerKey = triggerKey;
                    run.Status = 'Running';
                    run.StartedAt = new Date();
                    return run;
                };
                const run1 = await makeRun(`stage-change:${randomUUID()}`);
                await save(run1, 'first HookRun');
                await saveRefused(scope, await makeRun(run1.TriggerKey), UniqueKey('ProgramVersionHookID', 'TriggerKey'));

                const makeCheck = async (isCurrent: boolean, hookID: string | null): Promise<ApplicationCheckEntity> => {
                    const check = await ctx.Provider.GetEntityObject<ApplicationCheckEntity>(CredentialingEntity.ApplicationCheck, ctx.User);
                    check.NewRecord();
                    check.ApplicationID = world.Review.InReviewApplicationID;
                    check.ProgramVersionHookID = hookID;
                    check.HookRunID = hookID != null ? run1.ID : null;
                    check.StageCode = 'In Review';
                    check.Name = hook.Name;
                    check.Result = 'Needs Review';
                    check.Summary = 'Schema check.';
                    check.RecordedAt = new Date();
                    check.IsCurrent = isCurrent;
                    return check;
                };
                const check1 = await makeCheck(true, hook.ID);
                await save(check1, 'first current check');
                await saveRefused(scope, await makeCheck(true, hook.ID), UniqueKey('ApplicationID', 'ProgramVersionHookID'));
                check1.IsCurrent = false;
                await save(check1, 'mark first check non-current');
                await save(await makeCheck(true, hook.ID), 'second current check after superseding first');

                const tgTaskID = await ScratchTaskID(ctx.Provider, ctx.User, 'Schema staff task');
                const makeTask = async (): Promise<StaffTaskEntity> => {
                    const task = await ctx.Provider.GetEntityObject<StaffTaskEntity>(CredentialingEntity.StaffTask, ctx.User);
                    task.NewRecord();
                    task.ApplicationID = world.Review.InReviewApplicationID;
                    task.TaskGraphTaskID = tgTaskID;
                    task.Name = 'Schema staff task';
                    return task;
                };
                await save(await makeTask(), 'first StaffTask');
                await saveRefused(scope, await makeTask(), UniqueKey('TaskGraphTaskID'));
            });
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
