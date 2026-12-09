/**
 * `cred-pipeline` — server-transport checks for Task 5 (`AdvanceApplication`, `RequestInformation`,
 * `ResumeReview`, `CloseApplication`, `GetPipeline`, `GetApplicationDetail`), plus `SubmitApplication`
 * and `WithdrawApplication` stage-history updates (`CRD-19 - Pipeline`).
 */
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type IMetadataProvider, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { type MJAIPromptRunEntity } from '@memberjunction/core-entities';
import { GenericDatabaseProvider } from '@memberjunction/generic-database-provider';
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
    CloseApplicationOperation,
    CommitteeWindowRules,
    ConfirmResponseOperation,
    CreateCommitteeOperation,
    CreateOrganizationOperation,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetDashboardOperation,
    GetPipelineOperation,
    INVALID_PIPELINE_SEARCH_REASON,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    RequestInformationOperation,
    ResumeReviewOperation,
    STALE_RECORD_REASON,
    SaveResponseOperation,
    SubmitApplicationOperation,
    WithdrawApplicationOperation,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    IMPORTED_RECORD_REASON,
    OperationWrite,
    PipelineSeams,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingEvaluationRunEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingExtractionEntity,
    mjBizAppsCredentialingOrganizationMembershipEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { mjBizAppsCommitteesCommitteeEntity } from '@mj-biz-apps/committees-entities';
import { WithActors } from '../actors.js';
import { FindRows, Quote, RequireSave, View } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type SubjectEntity = mjBizAppsCredentialingSubjectEntity;
type SubjectContactEntity = mjBizAppsCredentialingSubjectContactEntity;
type StandardResponseEntity = mjBizAppsCredentialingStandardResponseEntity;

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(result: RemoteOpResult<T>): string {
    return `${result.Success ? 'Success' : 'Failure'} ${result.ResultCode ?? ''}: ${result.ErrorMessage ?? ''}`;
}

function toIsoString(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : String(value);
}

async function createScratchTree(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    options: {
        AccreditingOrganizationID: string;
        CommitteeID: string;
        RequiresScreening: boolean;
        RequiresExecutiveApproval: boolean;
        PassiveApprovalWindowDays?: number;
        NameSuffix?: string;
    },
): Promise<ProgramTree> {
    const suffix = options.NameSuffix ?? runHex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: options.AccreditingOrganizationID,
            Program: {
                Name: `Pipeline Check Program ${suffix}`,
                ProgramType: 'Recognition',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `PC${suffix.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: options.CommitteeID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: 'The governing body meets regularly.',
                            ResponseType: 'Attestation',
                            IntakeMode: 'Manual',
                            Sequence: 1,
                        },
                    ],
                },
            ],
            DocumentRequirements: [],
        },
        ctx.User,
    );
    const version = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
        CredentialingEntity.ProgramVersion,
        ctx.User,
    );
    Assert(await version.Load(tree.Version.ID), 'loading scratch version');
    version.RequiresScreening = options.RequiresScreening;
    version.RequiresExecutiveApproval = options.RequiresExecutiveApproval;
    if (options.PassiveApprovalWindowDays != null) {
        version.PassiveApprovalWindowDays = options.PassiveApprovalWindowDays;
    }
    version.Status = 'Active';
    await RequireSave(version, 'activating scratch pipeline version');
    tree.Version = version;
    return tree;
}

async function createScratchApplication(
    ctx: IntegrationCheckContext,
    options: {
        AccreditingOrganizationID: string;
        Tree: ProgramTree;
        ContactUser?: UserInfo;
        SubjectName?: string;
        Status?: ApplicationStatus;
        SubmittedAt?: Date | null;
        IsHistorical?: boolean;
    },
): Promise<{ SubjectID: string; ApplicationID: string; ContactUser: UserInfo }> {
    const system = SystemUser.Get('Creating scratch pipeline application');
    const hex = runHex();
    const contactUser =
        options.ContactUser ??
        (await EnsureUser(ctx, `pipeline.contact.${hex}@example.test`, `Pipeline${hex}`, [APPLICANT_ROLE], 'Applicant'));
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await ctx.Provider.GetEntityObject<SubjectEntity>(CredentialingEntity.Subject, system);
        subject.NewRecord();
        subject.AccreditingOrganizationID = options.AccreditingOrganizationID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = options.SubjectName ?? `Pipeline Subject ${hex}`;
        subject.PrimaryEmail = contactUser.Email;
        subject.Status = 'Active';
        await scope.Save(subject);

        const contact = await ctx.Provider.GetEntityObject<SubjectContactEntity>(
            CredentialingEntity.SubjectContact,
            system,
        );
        contact.NewRecord();
        contact.SubjectID = subject.ID;
        contact.UserID = contactUser.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = system.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, system);
        app.NewRecord();
        app.SubjectID = subject.ID;
        app.ProgramVersionID = options.Tree.Version.ID;
        app.Status = options.Status ?? 'Draft';
        app.IsHistorical = options.IsHistorical ?? false;
        if (options.SubmittedAt !== undefined) {
            app.SubmittedAt = options.SubmittedAt;
        } else if (app.Status !== 'Draft') {
            app.SubmittedAt = new Date('2026-11-01T00:00:00Z');
        }
        if (app.Status !== 'Draft') {
            app.SubmittedByUserID = contactUser.ID;
            app.StageEnteredAt = app.SubmittedAt;
        }
        await scope.Save(app);

        for (const section of options.Tree.Sections) {
            for (const std of section.Standards) {
                const resp = await ctx.Provider.GetEntityObject<StandardResponseEntity>(
                    CredentialingEntity.StandardResponse,
                    system,
                );
                resp.NewRecord();
                resp.ApplicationID = app.ID;
                resp.StandardID = std.ID;
                resp.SubjectID = subject.ID;
                resp.Status = app.Status === 'Draft' ? 'Empty' : 'Confirmed';
                resp.AuthorType = 'Human';
                if (app.Status !== 'Draft') {
                    resp.ResponseText = 'Confirmed for test.';
                    resp.SelfAssessment = 'Met';
                    resp.ConfirmedByUserID = contactUser.ID;
                    resp.ConfirmedAt = app.SubmittedAt;
                }
                await scope.Save(resp);
            }
        }
        return { SubjectID: subject.ID, ApplicationID: app.ID, ContactUser: contactUser };
    });
}

async function submitScratchApplication(
    ctx: IntegrationCheckContext,
    tree: ProgramTree,
    applicationID: string,
    applicant: UserInfo,
): Promise<void> {
    const standardID = tree.Sections[0].Standards[0].ID;
    const responses = await FindRows<{ ID: string; __mj_UpdatedAt: Date | string }>(
        ctx,
        CredentialingEntity.StandardResponse,
        `ApplicationID = '${Quote(applicationID)}' AND StandardID = '${Quote(standardID)}'`,
        ['ID', '__mj_UpdatedAt'],
    );
    Assert(responses.length === 1, 'scratch response exists');
    const saved = await new SaveResponseOperation().Execute(
        {
            ResponseID: responses[0].ID,
            ResponseText: 'Board meets quarterly.',
            SelfAssessment: 'Met',
            ExpectedUpdatedAt: toIsoString(responses[0].__mj_UpdatedAt),
        },
        { provider: ctx.Provider, user: applicant },
    );
    Assert(saved.Success && saved.Output != null, `SaveResponse succeeded (${describe(saved)})`);
    const confirmed = await new ConfirmResponseOperation().Execute(
        {
            ResponseID: saved.Output.Response.ResponseID,
            ExpectedUpdatedAt: saved.Output.Response.UpdatedAt,
        },
        { provider: ctx.Provider, user: applicant },
    );
    Assert(confirmed.Success, `ConfirmResponse succeeded (${describe(confirmed)})`);
    const submitted = await new SubmitApplicationOperation().Execute(
        { ApplicationID: applicationID, Attestation: null },
        { provider: ctx.Provider, user: applicant },
    );
    Assert(submitted.Success, `SubmitApplication succeeded (${describe(submitted)})`);
}

interface StageChangeRow {
    ID: string;
    FromStatus: string;
    ToStatus: string;
    ChangedByUserID: string | null;
    Note: string | null;
}

interface ClockPauseRow {
    ID: string;
    Reason: string;
    PausedAt: Date | string;
    ResumedAt: Date | string | null;
}

interface NotificationLogRow {
    ID: string;
    EventKey: string;
    UserID: string;
    TypeName: string;
    Title: string;
    Body: string;
    Target: string;
    DeliveredAt: Date | string | null;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-pipeline.1',
        Name: 'walks the staff review lifecycle with screening enabled, records stage history, closes Decided, and logs Withdraw',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, {
                AccreditingOrganizationID: world.OrgA.ID,
                CommitteeID: world.CommitteeA.ID,
                RequiresScreening: true,
                RequiresExecutiveApproval: true,
                PassiveApprovalWindowDays: 14,
            });
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
            });

            // AdvanceApplication from Draft is refused.
            const fromDraft = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, To: 'Screening', ExpectedStatus: 'Draft' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!fromDraft.Success && fromDraft.ResultCode === OPERATION_REFUSED, 'AdvanceApplication from Draft refused');

            await submitScratchApplication(ctx, tree, scratch.ApplicationID, scratch.ContactUser);

            const submittedApps = await FindRows<{ Status: string; StageEnteredAt: Date | string | null }>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(scratch.ApplicationID)}'`,
                ['Status', 'StageEnteredAt'],
            );
            AssertEqual(submittedApps[0]?.Status, 'Submitted', 'Status is Submitted');
            Assert(submittedApps[0]?.StageEnteredAt != null, 'SubmitApplication sets StageEnteredAt');

            const screening = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, To: 'Screening', ExpectedStatus: 'Submitted', Note: 'Begin screening' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(screening.Success && screening.Output != null, `Submitted -> Screening (${describe(screening)})`);
            AssertEqual(screening.Output.Status, 'Screening', 'Moved to Screening');

            const inReview = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, To: 'In Review', ExpectedStatus: 'Screening' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(inReview.Success && inReview.Output != null, `Screening -> In Review (${describe(inReview)})`);
            AssertEqual(inReview.Output.Status, 'In Review', 'Moved to In Review');

            const committee = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(committee.Success && committee.Output != null, `In Review -> Committee (${describe(committee)})`);
            AssertEqual(committee.Output.Status, 'Committee', 'Moved to Committee');
            Assert(committee.Output.CommitteeWindowClosesAt != null, 'Entering Committee sets CommitteeWindowClosesAt');
            const expectedClose = CommitteeWindowRules.ClosesAt(new Date(committee.Output.StageEnteredAt), 14);
            AssertEqual(
                new Date(committee.Output.CommitteeWindowClosesAt).getTime(),
                expectedClose.getTime(),
                'CommitteeWindowClosesAt matches CommitteeWindowRules.ClosesAt',
            );

            // AdvanceApplication never moves out of Committee or Executive Sign-Off.
            const outOfCommittee = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, To: 'Executive Sign-Off', ExpectedStatus: 'Committee' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!outOfCommittee.Success && outOfCommittee.ResultCode === OPERATION_REFUSED, 'AdvanceApplication refuses moving out of Committee');

            // Set to Decided (via OperationWrite, since Task 14 signing builds Decisions) and verify CloseApplication.
            const system = SystemUser.Get('Setting scratch application to Decided for CloseApplication check');
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const app = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, system);
                Assert(await app.Load(scratch.ApplicationID), 'loading scratch app');
                for (const nextStatus of ['Executive Sign-Off', 'Decided'] as const) {
                    app.Status = nextStatus;
                    if (nextStatus === 'Decided') {
                        app.DecidedAt = new Date();
                    }
                    await scope.Save(app);
                }
            });
            const closed = await new CloseApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, Note: 'Archived after decision.' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(closed.Success && closed.Output != null, `CloseApplication succeeded (${describe(closed)})`);
            AssertEqual(closed.Output.Status, 'Closed', 'Application closed');

            const changesRes = await View(ctx).RunView<StageChangeRow>(
                {
                    EntityName: CredentialingEntity.ApplicationStageChange,
                    ExtraFilter: `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
                    Fields: ['ID', 'FromStatus', 'ToStatus', 'ChangedByUserID', 'Note'],
                    OrderBy: 'ChangedAt ASC',
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
                ctx.User,
            );
            Assert(changesRes.Success, `RunView stage changes failed: ${changesRes.ErrorMessage ?? ''}`);
            const changes = changesRes.Results ?? [];
            AssertEqual(
                changes.map((c) => `${c.FromStatus}->${c.ToStatus}`).join(','),
                'Draft->Submitted,Submitted->Screening,Screening->In Review,In Review->Committee,Decided->Closed',
                'Stage history records every transition in order',
            );

            // Also verify WithdrawApplication writes ApplicationStageChange.
            const withdrawScratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
                Status: 'In Review',
            });
            const withdrawn = await new WithdrawApplicationOperation().Execute(
                { ApplicationID: withdrawScratch.ApplicationID, Reason: 'Withdrawn in test.' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(withdrawn.Success, `WithdrawApplication succeeded (${describe(withdrawn)})`);
            const withdrawChanges = await FindRows<StageChangeRow>(
                ctx,
                CredentialingEntity.ApplicationStageChange,
                `ApplicationID = '${Quote(withdrawScratch.ApplicationID)}'`,
                ['ID', 'FromStatus', 'ToStatus', 'ChangedByUserID', 'Note'],
            );
            AssertEqual(withdrawChanges.length, 1, 'Withdraw writes one stage change');
            AssertEqual(withdrawChanges[0].FromStatus, 'In Review', 'Withdraw stage change records FromStatus');
            AssertEqual(withdrawChanges[0].ToStatus, 'Withdrawn', 'Withdraw stage change records ToStatus');
        },
    },
    {
        Id: 'cred-pipeline.2',
        Name: 'walks without screening and refuses skipped stage transitions with the transition sentence',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const noScreeningTree = await createScratchTree(ctx, world, {
                AccreditingOrganizationID: world.OrgA.ID,
                CommitteeID: world.CommitteeA.ID,
                RequiresScreening: false,
                RequiresExecutiveApproval: false,
            });
            const withScreeningTree = await createScratchTree(ctx, world, {
                AccreditingOrganizationID: world.OrgA.ID,
                CommitteeID: world.CommitteeA.ID,
                RequiresScreening: true,
                RequiresExecutiveApproval: false,
            });

            const appNoScreen = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: noScreeningTree,
                Status: 'Submitted',
            });
            const badScreen = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: appNoScreen.ApplicationID, To: 'Screening', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!badScreen.Success && badScreen.ResultCode === OPERATION_REFUSED, 'Submitted -> Screening refused when RequiresScreening=false');
            AssertEqual(
                badScreen.ErrorMessage,
                'An application cannot move from Submitted to Screening.',
                'Skipped/disallowed screening gives exact transition sentence',
            );

            const goodInReview = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: appNoScreen.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(goodInReview.Success, `Submitted -> In Review succeeded when RequiresScreening=false (${describe(goodInReview)})`);

            const appWithScreen = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: withScreeningTree,
                Status: 'Submitted',
            });
            const skipScreen = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: appWithScreen.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!skipScreen.Success && skipScreen.ResultCode === OPERATION_REFUSED, 'Skipping Screening refused');
            AssertEqual(
                skipScreen.ErrorMessage,
                'An application cannot move from Submitted to In Review.',
                'Skipped stage refuses with exact transition sentence',
            );
        },
    },
    {
        Id: 'cred-pipeline.3',
        Name: 'refuses staff-b with Record not found. and refuses external roles on every pipeline operation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const appID = world.Review.InReviewApplicationID;

            const staffBResults: RemoteOpResult<unknown>[] = await Promise.all([
                new GetPipelineOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffB }),
                new GetApplicationDetailOperation().Execute({ ApplicationID: appID }, { provider: ctx.Provider, user: world.StaffB }),
                new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appID, To: 'Committee', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                new RequestInformationOperation().Execute(
                    { ApplicationID: appID, Reason: 'Need info' },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                new ResumeReviewOperation().Execute({ ApplicationID: appID }, { provider: ctx.Provider, user: world.StaffB }),
                new CloseApplicationOperation().Execute({ ApplicationID: appID }, { provider: ctx.Provider, user: world.StaffB }),
            ]);
            for (const res of staffBResults) {
                Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, `staff-b refused (${describe(res)})`);
                AssertEqual(res.ErrorMessage, 'Record not found.', 'staff-b gets Record not found.');
            }

            for (const externalUser of [world.ApplicantA, world.Review.ReviewerA, world.Review.CommitteeMemberA]) {
                const extGet = await new GetPipelineOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Page: 1 },
                    { provider: ctx.Provider, user: externalUser },
                );
                Assert(!extGet.Success, `External user ${externalUser.Email} refused GetPipeline`);
                const extDetail = await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: appID },
                    { provider: ctx.Provider, user: externalUser },
                );
                Assert(!extDetail.Success, `External user ${externalUser.Email} refused GetApplicationDetail`);
                const extAdv = await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appID, To: 'Committee', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: externalUser },
                );
                Assert(!extAdv.Success, `External user ${externalUser.Email} refused AdvanceApplication`);
            }
        },
    },
    {
        Id: 'cred-pipeline.4',
        Name: 'refuses a stale ExpectedStatus with STALE_RECORD_REASON',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const stale = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: world.Review.InReviewApplicationID, To: 'Committee', ExpectedStatus: 'Submitted' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!stale.Success && stale.ResultCode === OPERATION_REFUSED, 'Stale ExpectedStatus refused');
            AssertEqual(stale.ErrorMessage, STALE_RECORD_REASON, 'Stale ExpectedStatus returns STALE_RECORD_REASON');
        },
    },
    {
        Id: 'cred-pipeline.5',
        Name: 'two parallel AdvanceApplication calls race under the application lock and exactly one wins',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, {
                AccreditingOrganizationID: world.OrgA.ID,
                CommitteeID: world.CommitteeA.ID,
                RequiresScreening: false,
                RequiresExecutiveApproval: false,
            });
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
                Status: 'Submitted',
            });

            const [first, second] = await WithActors(ctx, 2, (actors) =>
                Promise.all([
                    new AdvanceApplicationOperation().Execute(
                        { ApplicationID: scratch.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                        { provider: actors[0], user: world.StaffA },
                    ),
                    new AdvanceApplicationOperation().Execute(
                        { ApplicationID: scratch.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                        { provider: actors[1], user: world.StaffA },
                    ),
                ]),
            );

            const successes = [first, second].filter((r) => r.Success);
            const failures = [first, second].filter((r) => !r.Success);
            AssertEqual(successes.length, 1, 'Exactly one parallel advance succeeds');
            AssertEqual(failures.length, 1, 'Exactly one parallel advance fails');
            AssertEqual(failures[0].ResultCode, OPERATION_REFUSED, 'Loser receives OPERATION_REFUSED');
            AssertEqual(failures[0].ErrorMessage, STALE_RECORD_REASON, 'Loser receives stale record sentence');

            const changes = await FindRows<StageChangeRow>(
                ctx,
                CredentialingEntity.ApplicationStageChange,
                `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
                ['ID', 'FromStatus', 'ToStatus', 'ChangedByUserID', 'Note'],
            );
            AssertEqual(changes.length, 1, 'Only one ApplicationStageChange row was written');
        },
    },
    {
        Id: 'cred-pipeline.6',
        Name: 'pause, resume, pause again writes two pauses, posts messages, queues outbox notifications, and excludes both pauses from RunningDays',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, {
                AccreditingOrganizationID: world.OrgA.ID,
                CommitteeID: world.CommitteeA.ID,
                RequiresScreening: false,
                RequiresExecutiveApproval: false,
            });
            const t0 = new Date('2026-11-01T00:00:00.000Z');
            const t1 = new Date('2026-11-03T00:00:00.000Z');
            const t2 = new Date('2026-11-06T00:00:00.000Z');
            const t3 = new Date('2026-11-10T00:00:00.000Z');
            const t4 = new Date('2026-11-12T00:00:00.000Z');
            const t5 = new Date('2026-11-15T00:00:00.000Z');

            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
                Status: 'In Review',
                SubmittedAt: t0,
            });

            try {
                // Pause 1: Nov 3 -> Nov 6 (3 days)
                PipelineSeams.Seams.Now = () => t1;
                const pause1 = await new RequestInformationOperation().Execute(
                    { ApplicationID: scratch.ApplicationID, Reason: 'Provide board minutes.' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(pause1.Success && pause1.Output != null, `First pause succeeded (${describe(pause1)})`);
                AssertEqual(pause1.Output.Status, 'Info Requested', 'Status moved to Info Requested');

                PipelineSeams.Seams.Now = () => t2;
                const resume1 = await new ResumeReviewOperation().Execute(
                    { ApplicationID: scratch.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(resume1.Success && resume1.Output != null, `First resume succeeded (${describe(resume1)})`);
                AssertEqual(resume1.Output.Status, 'In Review', 'Status returned to In Review');

                // Pause 2: Nov 10 -> Nov 12 (2 days)
                PipelineSeams.Seams.Now = () => t3;
                const pause2 = await new RequestInformationOperation().Execute(
                    { ApplicationID: scratch.ApplicationID, Reason: 'Provide audit letter.' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(pause2.Success && pause2.Output != null, `Second pause succeeded (${describe(pause2)})`);

                PipelineSeams.Seams.Now = () => t4;
                const resume2 = await new ResumeReviewOperation().Execute(
                    { ApplicationID: scratch.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(resume2.Success, `Second resume succeeded (${describe(resume2)})`);

                // At T5 = Nov 15: total 14 days, paused 5 days -> RunningDays = 9, PausedDays = 5.
                PipelineSeams.Seams.Now = () => t5;
                const detail = await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: scratch.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(detail.Success && detail.Output != null, `GetApplicationDetail succeeded (${describe(detail)})`);
                AssertEqual(detail.Output.Application.RunningDays, 9, 'RunningDays excludes both pauses (14 - 3 - 2 = 9)');
                AssertEqual(detail.Output.Application.PausedDays, 5, 'PausedDays equals sum of both pauses (3 + 2 = 5)');
                AssertEqual(detail.Output.Pauses.length, 2, 'Detail contains two pause rows');
                AssertEqual(detail.Output.Pauses[0].PausedDays, 3, 'First pause is 3 days');
                AssertEqual(detail.Output.Pauses[1].PausedDays, 2, 'Second pause is 2 days');

                const pipeline = await new GetPipelineOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, ProgramID: tree.Program.ID, Page: 1 },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(pipeline.Success && pipeline.Output != null, `GetPipeline succeeded (${describe(pipeline)})`);
                const row = pipeline.Output.Rows.find((r) => UUIDsEqual(r.ApplicationID, scratch.ApplicationID));
                Assert(row != null, 'Scratch application appears in GetPipeline');
                AssertEqual(row.RunningDays, 9, 'PipelineRow RunningDays excludes both pauses');
                AssertEqual(row.PausedDays, 5, 'PipelineRow PausedDays totals both pauses');

                // Verify pause rows, staff With Applicant messages, and NotificationLog outbox rows.
                const pausesRes = await View(ctx).RunView<ClockPauseRow>(
                    {
                        EntityName: CredentialingEntity.ApplicationClockPause,
                        ExtraFilter: `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
                        Fields: ['ID', 'Reason', 'PausedAt', 'ResumedAt'],
                        OrderBy: 'PausedAt ASC',
                        IgnoreMaxRows: true,
                        ResultType: 'simple',
                    },
                    ctx.User,
                );
                Assert(pausesRes.Success, `RunView clock pauses failed: ${pausesRes.ErrorMessage ?? ''}`);
                const pauses = pausesRes.Results ?? [];
                AssertEqual(pauses.length, 2, 'Two ApplicationClockPause rows stored');

                const messages = await FindRows<{ ID: string; AuthorType: string; Lane: string; Body: string }>(
                    ctx,
                    CredentialingEntity.ReviewMessage,
                    `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
                    ['ID', 'AuthorType', 'Lane', 'Body'],
                );
                AssertEqual(messages.length, 2, 'Two staff With Applicant messages posted');
                Assert(
                    messages.every((m) => m.AuthorType === 'Staff' && m.Lane === 'With Applicant'),
                    'Messages are Staff / With Applicant',
                );

                const logs = await FindRows<NotificationLogRow>(
                    ctx,
                    CredentialingEntity.NotificationLog,
                    `EventKey IN ('info-requested:${Quote(pause1.Output.ClockPauseID.toLowerCase())}:${Quote(scratch.ContactUser.ID.toLowerCase())}', ` +
                        `'info-requested:${Quote(pause2.Output.ClockPauseID.toLowerCase())}:${Quote(scratch.ContactUser.ID.toLowerCase())}', ` +
                        `'info-requested:${Quote(pause1.Output.ClockPauseID)}:${Quote(scratch.ContactUser.ID)}', ` +
                        `'info-requested:${Quote(pause2.Output.ClockPauseID)}:${Quote(scratch.ContactUser.ID)}')`,
                    ['ID', 'EventKey', 'UserID', 'TypeName', 'Title', 'Body', 'Target', 'DeliveredAt'],
                );
                AssertEqual(logs.length, 2, 'Two NotificationLog outbox rows queued (one per pause)');
                // Queued in the outbox is what the operation owes; delivery is asynchronous (the settled-transaction
                // signal or MJAPI's sweep, measured from under a second to minutes later), so a row may already be
                // delivered by the time this reads it.
                Assert(logs.every((l) => l.TypeName === 'Info requested'), 'NotificationLog rows are Info requested');
            } finally {
                PipelineSeams.Seams.Now = undefined;
            }
        },
    },
    {
        Id: 'cred-pipeline.7',
        Name: 'excludes historical applications from GetPipeline and refuses advance, pause, resume and close on them',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, {
                AccreditingOrganizationID: world.OrgA.ID,
                CommitteeID: world.CommitteeA.ID,
                RequiresScreening: false,
                RequiresExecutiveApproval: false,
            });
            const uniqueName = `Historical Subject ${runHex()}`;
            const historical = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
                SubjectName: uniqueName,
                Status: 'In Review',
                IsHistorical: true,
            });

            const pipeline = await new GetPipelineOperation().Execute(
                { AccreditingOrganizationID: world.OrgA.ID, Search: uniqueName, Page: 1 },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(pipeline.Success && pipeline.Output != null, `GetPipeline succeeded (${describe(pipeline)})`);
            AssertEqual(pipeline.Output.Rows.length, 0, 'Historical application absent from GetPipeline');

            const adv = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: historical.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!adv.Success && adv.ResultCode === OPERATION_REFUSED, 'AdvanceApplication refuses historical application');
            AssertEqual(adv.ErrorMessage, IMPORTED_RECORD_REASON, 'AdvanceApplication gives imported record reason');

            const pause = await new RequestInformationOperation().Execute(
                { ApplicationID: historical.ApplicationID, Reason: 'Should refuse' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!pause.Success && pause.ResultCode === OPERATION_REFUSED, 'RequestInformation refuses historical application');

            const resume = await new ResumeReviewOperation().Execute(
                { ApplicationID: historical.ApplicationID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!resume.Success && resume.ResultCode === OPERATION_REFUSED, 'ResumeReview refuses historical application');

            const close = await new CloseApplicationOperation().Execute(
                { ApplicationID: historical.ApplicationID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!close.Success && close.ResultCode === OPERATION_REFUSED, 'CloseApplication refuses historical application');
        },
    },
    {
        Id: 'cred-pipeline.8',
        Name: 'refuses unsafe search input before executing any database read',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const provider = ctx.Provider;
            if (!(provider instanceof GenericDatabaseProvider)) {
                throw new Error('server transport provider is not GenericDatabaseProvider');
            }
            const origRunView = provider.RunView;
            const origRunViews = provider.RunViews;
            let providerCalls = 0;
            provider.RunView = ((...args: Parameters<GenericDatabaseProvider['RunView']>) => {
                providerCalls++;
                return origRunView.apply(provider, args);
            }) as GenericDatabaseProvider['RunView'];
            provider.RunViews = ((...args: Parameters<GenericDatabaseProvider['RunViews']>) => {
                providerCalls++;
                return origRunViews.apply(provider, args);
            }) as GenericDatabaseProvider['RunViews'];

            const sqlLogPath = join(tmpdir(), `cred-pipeline-search-sql-${randomUUID()}.log`);
            const logger = await provider.CreateSqlLogger(sqlLogPath);
            let res;
            let sqlStatements = 0;
            try {
                res = await new GetPipelineOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Search: "'; DROP", Page: 1 },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                sqlStatements = logger.statementCount;
            } finally {
                await logger.dispose();
                await unlink(sqlLogPath).catch(() => undefined);
                provider.RunView = origRunView;
                provider.RunViews = origRunViews;
            }

            Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, 'Unsafe search refused');
            AssertEqual(res.ErrorMessage, INVALID_PIPELINE_SEARCH_REASON, 'Unsafe search returns validation sentence');
            AssertEqual(providerCalls, 0, 'Zero RunView/RunViews calls executed on invalid search');
            AssertEqual(sqlStatements, 0, 'Zero SQL statements executed on invalid search');
        },
    },
    {
        Id: 'cred-pipeline.9',
        Name: 'loads GetPipeline for 500 applications in at most 6 database round trips',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const createdOrg = await new CreateOrganizationOperation().Execute(
                { Name: `Scale Pipeline Org ${hex}`, FirstStaffEmail: world.StaffA.Email },
                { provider: ctx.Provider, user: world.Admin },
            );
            Assert(createdOrg.Success && createdOrg.Output != null, `CreateOrganization succeeded (${describe(createdOrg)})`);
            const orgID = createdOrg.Output.AccreditingOrganizationID;

            try {
                const orgRows = await FindRows<{ OrganizationID: string }>(
                    ctx,
                    CredentialingEntity.AccreditingOrganization,
                    `ID = '${Quote(orgID)}'`,
                    ['OrganizationID'],
                );
                Assert(orgRows.length === 1, 'scratch accrediting org loaded');
                const commonOrgID = orgRows[0].OrganizationID;
                const committees = await FindRows<{ ID: string }>(
                    ctx,
                    'Committees: Committees',
                    `OrganizationID = '${Quote(commonOrgID)}'`,
                    ['ID'],
                );
                let committeeID = committees[0]?.ID ?? null;
                if (committeeID == null) {
                    const types = await FindRows<{ ID: string }>(ctx, 'Committees: Types', "Name = 'Standing Committee'", ['ID']);
                    const c = await ctx.Provider.GetEntityObject<mjBizAppsCommitteesCommitteeEntity>('Committees: Committees', ctx.User);
                    c.NewRecord();
                    c.Name = `Scale Committee ${hex}`;
                    c.OrganizationID = commonOrgID;
                    c.TypeID = types[0].ID;
                    await RequireSave(c, 'creating scale test committee');
                    committeeID = c.ID;
                }
                const tree = await createScratchTree(ctx, world, {
                    AccreditingOrganizationID: orgID,
                    CommitteeID: committeeID,
                    RequiresScreening: false,
                    RequiresExecutiveApproval: false,
                    NameSuffix: `Scale-${hex}`,
                });

                const system = SystemUser.Get('Seeding 500 applications for pipeline scale check');
                const scaleSubmitter = await EnsureUser(
                    ctx,
                    `pipeline.scale.${hex}@example.test`,
                    `Scale${hex}`,
                    [APPLICANT_ROLE],
                    'Applicant',
                );
                const submittedAt = new Date('2026-11-10T00:00:00Z');
                const provider = ctx.Provider;
                if (!(provider instanceof GenericDatabaseProvider)) {
                    throw new Error('server transport provider is not GenericDatabaseProvider');
                }
                // The 500 applications are read inside the transaction that seeds them, and that transaction rolls
                // back. Each application is a space with seats; a run that committed them left 500 spaces behind,
                // and every later run of this check seeded more slowly until it ran out of time.
                const measured: { Result: Awaited<ReturnType<GetPipelineOperation['Execute']>> | null; ProviderCalls: number } = {
                    Result: null,
                    ProviderCalls: 0,
                };
                const rolledBack = new Error('the scale fixtures were rolled back');
                try {
                    await OperationWrite.Run(provider, async (scope) => {
                        for (let i = 0; i < 500; i++) {
                            const subject = await provider.GetEntityObject<SubjectEntity>(CredentialingEntity.Subject, system);
                            subject.NewRecord();
                            subject.AccreditingOrganizationID = orgID;
                            subject.SubjectType = 'Organization';
                            subject.DisplayName = `Scale Applicant ${String(i).padStart(3, '0')} ${hex}`;
                            subject.PrimaryEmail = `scale.${i}.${hex}@example.test`;
                            subject.Status = 'Active';
                            await scope.Save(subject);

                            const app = await provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, system);
                            app.NewRecord();
                            app.SubjectID = subject.ID;
                            app.ProgramVersionID = tree.Version.ID;
                            app.Status = i % 5 === 0 ? 'Info Requested' : i % 3 === 0 ? 'Committee' : 'In Review';
                            app.IsHistorical = false;
                            app.SubmittedAt = submittedAt;
                            app.StageEnteredAt = submittedAt;
                            app.SubmittedByUserID = scaleSubmitter.ID;
                            await scope.Save(app);
                        }

                        const origRunView = provider.RunView;
                        const origRunViews = provider.RunViews;
                        provider.RunView = ((...args: Parameters<GenericDatabaseProvider['RunView']>) => {
                            measured.ProviderCalls++;
                            return origRunView.apply(provider, args);
                        }) as GenericDatabaseProvider['RunView'];
                        provider.RunViews = ((...args: Parameters<GenericDatabaseProvider['RunViews']>) => {
                            measured.ProviderCalls++;
                            return origRunViews.apply(provider, args);
                        }) as GenericDatabaseProvider['RunViews'];
                        try {
                            measured.Result = await new GetPipelineOperation().Execute(
                                { AccreditingOrganizationID: orgID, Page: 1 },
                                { provider, user: world.StaffA },
                            );
                        } finally {
                            provider.RunView = origRunView;
                            provider.RunViews = origRunViews;
                        }
                        throw rolledBack;
                    });
                } catch (e) {
                    if (e !== rolledBack) {
                        throw e;
                    }
                }

                const res = measured.Result;
                const providerCalls = measured.ProviderCalls;
                Assert(res != null && res.Success && res.Output != null, `GetPipeline for 500 apps succeeded (${res == null ? 'not run' : describe(res)})`);
                AssertEqual(res.Output.Total, 500, 'Total is 500');
                AssertEqual(res.Output.Rows.length, 50, 'Page 1 returns 50 rows');
                AssertEqual(res.Output.Kpis.Active, 500, 'Active KPI counts all 500');
                Assert(providerCalls <= 6, `GetPipeline for 500 applications ran in ${providerCalls} round trips (limit 6)`);
            } finally {
                // Remove StaffA's membership to the scale scratch org so StaffA's UI stays scoped to OrgA.
                const memberships = await View(ctx).RunView<mjBizAppsCredentialingOrganizationMembershipEntity>(
                    {
                        EntityName: CredentialingEntity.OrganizationMembership,
                        ExtraFilter: `AccreditingOrganizationID = '${Quote(orgID)}' AND UserID = '${Quote(world.StaffA.ID)}'`,
                        ResultType: 'entity_object',
                    },
                    ctx.User,
                );
                    if (memberships.Success) {
                        for (const m of memberships.Results ?? []) {
                            await m.Delete();
                        }
                    }
                }
            },
        },
        {
            Id: 'cred-pipeline.10',
            Name: 'GetDashboard figures match direct SQL queries on the world and filter by ProgramID',
            RequiresMutation: false,
            Fn: async (ctx: IntegrationCheckContext) => {
                const world = await GetOrLoadWorld(ctx);
                if (!(ctx.Provider instanceof GenericDatabaseProvider)) {
                    throw new Error('server transport provider is not GenericDatabaseProvider');
                }
                const db = ctx.Provider;
                const orgID = Quote(world.OrgA.ID);

                const res = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(res.Success && res.Output != null, `GetDashboard succeeded (${describe(res)})`);
                const out = res.Output;
                AssertEqual(out.IncludesHistorical, false, 'IncludesHistorical is always false');

                const sqlPipeline = await db.ExecuteSQL<{ Status: string; Cnt: number }>(
                    `SELECT a.Status, COUNT(*) AS Cnt
                     FROM [__mj_BizAppsCredentialing].[vwApplications] a
                     INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
                     WHERE s.AccreditingOrganizationID = '${orgID}' AND a.IsHistorical = 0
                     GROUP BY a.Status`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                const expectedStage = new Map(sqlPipeline.map((r) => [r.Status, Number(r.Cnt)]));
                const actualStage = new Map(out.PipelineByStage.map((r) => [r.Status, r.Count]));
                AssertEqual(actualStage.size, expectedStage.size, 'PipelineByStage stage count matches SQL');
                for (const [status, cnt] of expectedStage) {
                    AssertEqual(actualStage.get(status as ApplicationStatus) ?? 0, cnt, `Stage ${status} count matches SQL`);
                }

                const sqlDecisions = await db.ExecuteSQL<{
                    Month: string;
                    Approved: number;
                    Deferred: number;
                    Denied: number;
                }>(
                    `SELECT FORMAT(CAST(COALESCE(d.SignedAt, a.DecidedAt) AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM') AS [Month],
                            SUM(CASE WHEN d.Outcome = 'Approved' THEN 1 ELSE 0 END) AS Approved,
                            SUM(CASE WHEN d.Outcome = 'Deferred' THEN 1 ELSE 0 END) AS Deferred,
                            SUM(CASE WHEN d.Outcome = 'Denied' THEN 1 ELSE 0 END) AS Denied
                     FROM [__mj_BizAppsCredentialing].[vwDecisions] d
                     INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = d.ApplicationID
                     INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
                     WHERE s.AccreditingOrganizationID = '${orgID}'
                       AND a.IsHistorical = 0 AND d.IsImported = 0
                       AND d.Status = 'Signed' AND d.Outcome IS NOT NULL
                       AND COALESCE(d.SignedAt, a.DecidedAt) IS NOT NULL
                     GROUP BY FORMAT(CAST(COALESCE(d.SignedAt, a.DecidedAt) AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM')
                     ORDER BY [Month]`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                AssertEqual(
                    JSON.stringify(out.DecisionsPerMonth),
                    JSON.stringify(
                        sqlDecisions.map((r) => ({
                            Month: r.Month,
                            Approved: Number(r.Approved),
                            Deferred: Number(r.Deferred),
                            Denied: Number(r.Denied),
                        })),
                    ),
                    'DecisionsPerMonth matches SQL',
                );

                const sqlAgreement = await db.ExecuteSQL<{
                    Month: string;
                    AgreeTotal: number;
                    ReactionTotal: number;
                }>(
                    `SELECT RTRIM(st.Period) AS [Month],
                            SUM(st.AgreeCount) AS AgreeTotal,
                            SUM(st.AgreeCount + st.DisagreeCount) AS ReactionTotal
                     FROM [__mj_BizAppsCredentialing].[vwAgreementStatistics] st
                     INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = st.ProgramID
                     WHERE p.AccreditingOrganizationID = '${orgID}' AND RTRIM(st.Period) <> 'ALL'
                     GROUP BY RTRIM(st.Period)
                     ORDER BY [Month]`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                const expectedAgreement = sqlAgreement.map((r) => {
                    const total = Number(r.ReactionTotal);
                    return {
                        Month: r.Month,
                        AgreeRate: total > 0 ? Math.round((Number(r.AgreeTotal) / total) * 10_000) / 10_000 : null,
                    };
                });
                AssertEqual(JSON.stringify(out.AgreementTrend), JSON.stringify(expectedAgreement), 'AgreementTrend matches SQL');

                const sqlAiCost = await db.ExecuteSQL<{
                    Month: string;
                    PricedSum: number;
                    PricedApps: number;
                    UnpricedRuns: number;
                }>(
                    `WITH LiveApps AS (
                         SELECT a.ID
                         FROM [__mj_BizAppsCredentialing].[vwApplications] a
                         INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
                         WHERE s.AccreditingOrganizationID = '${orgID}' AND a.IsHistorical = 0
                     ),
                     AppPromptRuns AS (
                         SELECT DISTINCT o.ApplicationID, o.AIPromptRunID
                         FROM [__mj_BizAppsCredentialing].[vwReviewObservations] o
                         INNER JOIN LiveApps la ON la.ID = o.ApplicationID
                         WHERE o.EvaluationRunID IS NULL AND o.IsImported = 0 AND o.AIPromptRunID IS NOT NULL
                         UNION
                         SELECT DISTINCT ad.ApplicationID, e.AIPromptRunID
                         FROM [__mj_BizAppsCredentialing].[vwApplicationDocuments] ad
                         INNER JOIN LiveApps la ON la.ID = ad.ApplicationID
                         INNER JOIN [__mj_BizAppsCredentialing].[vwExtractions] e ON e.EvidenceDocumentID = ad.EvidenceDocumentID
                         WHERE ad.EvidenceDocumentID IS NOT NULL AND e.AIPromptRunID IS NOT NULL
                     ),
                     RunDetails AS (
                         SELECT apr.ApplicationID,
                                apr.AIPromptRunID,
                                FORMAT(CAST(p.RunAt AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM') AS [Month],
                                CASE WHEN p.Cost IS NULL AND p.DescendantCost IS NULL THEN NULL
                                     ELSE COALESCE(p.TotalCost, ISNULL(p.Cost, 0) + ISNULL(p.DescendantCost, 0))
                                END AS EffectiveCost
                         FROM AppPromptRuns apr
                         INNER JOIN [__mj].[vwAIPromptRuns] p ON p.ID = apr.AIPromptRunID
                     )
                     SELECT [Month],
                            SUM(CASE WHEN EffectiveCost IS NOT NULL THEN EffectiveCost ELSE 0 END) AS PricedSum,
                            COUNT(DISTINCT CASE WHEN EffectiveCost IS NOT NULL THEN ApplicationID END) AS PricedApps,
                            SUM(CASE WHEN EffectiveCost IS NULL THEN 1 ELSE 0 END) AS UnpricedRuns
                     FROM RunDetails
                     GROUP BY [Month]
                     ORDER BY [Month]`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                const expectedAiCost = sqlAiCost.map((r) => {
                    const pricedApps = Number(r.PricedApps);
                    return {
                        Month: r.Month,
                        // The costs are decimal(19,8), summed exactly by SQL: the exact mean in 1e-8 units, rounded half up
                        // to six decimals (the operation's rule; a float mean on a half of the sixth decimal rounds either way).
                        Cost: pricedApps > 0 ? Math.round(Math.round(Number(r.PricedSum) * 100_000_000) / (pricedApps * 100)) / 1_000_000 : null,
                        UnpricedRuns: Number(r.UnpricedRuns),
                    };
                });
                AssertEqual(JSON.stringify(out.AiCostPerApplication), JSON.stringify(expectedAiCost), 'AiCostPerApplication matches SQL');

                const sqlCreds = await db.ExecuteSQL<{
                    ProgramName: string;
                    Status: string;
                    Cnt: number;
                }>(
                    `SELECT p.Name AS ProgramName, c.Status, COUNT(*) AS Cnt
                     FROM [__mj_BizAppsCredentialing].[vwCredentials] c
                     INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = c.SubjectID
                     INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = c.ProgramID
                     WHERE s.AccreditingOrganizationID = '${orgID}'
                     GROUP BY p.Name, c.Status
                     ORDER BY p.Name, c.Status`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                AssertEqual(
                    JSON.stringify(out.CredentialsByStatus),
                    JSON.stringify(
                        sqlCreds.map((r) => ({
                            ProgramName: r.ProgramName,
                            Status: r.Status,
                            Count: Number(r.Cnt),
                        })),
                    ),
                    'CredentialsByStatus matches SQL',
                );

                const sqlRenewals = await db.ExecuteSQL<{
                    DueNext90Days: number;
                    CompletedThisYear: number;
                }>(
                    `DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);
                     DECLARE @Cutoff DATE = DATEADD(day, 90, @Today);
                     SELECT
                         (SELECT COUNT(*)
                          FROM [__mj_BizAppsCredentialing].[vwCredentials] c
                          INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = c.SubjectID
                          WHERE s.AccreditingOrganizationID = '${orgID}'
                            AND c.Status = 'Active'
                            AND c.ExpiresOn >= @Today AND c.ExpiresOn <= @Cutoff) AS DueNext90Days,
                         (SELECT COUNT(*)
                          FROM [__mj_BizAppsCredentialing].[vwApplications] a
                          INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
                          WHERE s.AccreditingOrganizationID = '${orgID}'
                            AND a.IsHistorical = 0 AND a.IsRenewal = 1
                            AND a.Status IN ('Decided', 'Closed')
                            AND YEAR(CAST(COALESCE(a.DecidedAt, a.ClosedAt) AS DATETIMEOFFSET) AT TIME ZONE 'UTC') = YEAR(SYSUTCDATETIME())) AS CompletedThisYear`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                AssertEqual(
                    JSON.stringify(out.Renewals),
                    JSON.stringify({
                        DueNext90Days: Number(sqlRenewals[0].DueNext90Days),
                        CompletedThisYear: Number(sqlRenewals[0].CompletedThisYear),
                    }),
                    'Renewals summary matches SQL',
                );

                // ProgramID narrows all figures to that program.
                const progID = Quote(world.ApplicantProgram.Program.ID);
                const progRes = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, ProgramID: world.ApplicantProgram.Program.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(progRes.Success && progRes.Output != null, `GetDashboard filtered by ProgramID succeeded (${describe(progRes)})`);
                const sqlProgApps = await db.ExecuteSQL<{ Cnt: number }>(
                    `SELECT COUNT(*) AS Cnt
                     FROM [__mj_BizAppsCredentialing].[vwApplications] a
                     INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] v ON v.ID = a.ProgramVersionID
                     INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
                     WHERE s.AccreditingOrganizationID = '${orgID}' AND v.ProgramID = '${progID}' AND a.IsHistorical = 0`,
                    undefined,
                    undefined,
                    ctx.User,
                );
                const progStageSum = progRes.Output.PipelineByStage.reduce((acc, s) => acc + s.Count, 0);
                AssertEqual(progStageSum, Number(sqlProgApps[0].Cnt), 'ProgramID filter scopes PipelineByStage to that program');
            },
        },
        {
            Id: 'cred-pipeline.11',
            Name: 'GetDashboard excludes historical applications and evaluation-lane observations',
            RequiresMutation: true,
            Fn: async (ctx: IntegrationCheckContext) => {
                const world = await GetOrLoadWorld(ctx);
                const tree = await createScratchTree(ctx, world, {
                    AccreditingOrganizationID: world.OrgA.ID,
                    CommitteeID: world.CommitteeA.ID,
                    RequiresScreening: false,
                    RequiresExecutiveApproval: false,
                });
                const live = await createScratchApplication(ctx, {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Tree: tree,
                    Status: 'Decided',
                    SubmittedAt: new Date('2026-10-01T00:00:00Z'),
                    IsHistorical: false,
                });
                const historical = await createScratchApplication(ctx, {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Tree: tree,
                    Status: 'In Review',
                    SubmittedAt: new Date('2024-03-01T00:00:00Z'),
                    IsHistorical: true,
                });

                const system = SystemUser.Get('Seeding historical vs live dashboard check');
                const promptRuns = await FindRows<{ ID: string; TotalCost: number | null; RunAt: Date | string }>(
                    ctx,
                    'MJ: AI Prompt Runs',
                    `Prompt LIKE 'Credentialing:%' AND Cost IS NOT NULL AND Cost > 0`,
                    ['ID', 'TotalCost', 'RunAt'],
                    system,
                );
                Assert(promptRuns.length > 0, 'at least one priced Credentialing prompt run exists');
                const livePrompt = promptRuns[0];
                const evalPrompt = promptRuns[promptRuns.length - 1];

                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const liveDecision = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(
                        CredentialingEntity.Decision,
                        system,
                    );
                    liveDecision.NewRecord();
                    liveDecision.ApplicationID = live.ApplicationID;
                    liveDecision.SubjectID = live.SubjectID;
                    liveDecision.Status = 'Signed';
                    liveDecision.Outcome = 'Approved';
                    liveDecision.EffectiveDate = new Date('2026-10-15T00:00:00Z');
                    liveDecision.SignedByUserID = world.StaffA.ID;
                    liveDecision.SignedAt = new Date('2026-10-15T12:00:00Z');
                    liveDecision.SignerName = 'Dashboard Signer';
                    liveDecision.SignerTitle = 'Chair';
                    liveDecision.IsImported = false;
                    await scope.Save(liveDecision);

                    const histDecision = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(
                        CredentialingEntity.Decision,
                        system,
                    );
                    histDecision.NewRecord();
                    histDecision.ApplicationID = historical.ApplicationID;
                    histDecision.SubjectID = historical.SubjectID;
                    histDecision.Status = 'Signed';
                    histDecision.Outcome = 'Denied';
                    histDecision.EffectiveDate = new Date('2024-04-01T00:00:00Z');
                    histDecision.SignedAt = new Date('2024-04-01T00:00:00Z');
                    histDecision.IsImported = true;
                    await scope.Save(histDecision);

                    // Evaluation run on the live application (must be excluded from AiCostPerApplication).
                    const evalRun = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingEvaluationRunEntity>(
                        CredentialingEntity.EvaluationRun,
                        system,
                    );
                    evalRun.NewRecord();
                    evalRun.ProgramVersionID = tree.Version.ID;
                    evalRun.StartedByUserID = world.StaffA.ID;
                    evalRun.Status = 'Complete';
                    evalRun.ConfigurationHash = 'a'.repeat(64);
                    await scope.Save(evalRun);

                    const liveObs = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    liveObs.NewRecord();
                    liveObs.ApplicationID = live.ApplicationID;
                    liveObs.SubjectID = live.SubjectID;
                    liveObs.StandardID = tree.Sections[0].Standards[0].ID;
                    liveObs.AuthorType = 'Agent';
                    liveObs.AgentName = 'Standards Reviewer';
                    liveObs.ObservationType = 'Finding';
                    liveObs.Severity = 'Medium';
                    liveObs.Body = 'Live observation';
                    liveObs.Lane = 'Internal';
                    liveObs.AIPromptRunID = livePrompt.ID;
                    await scope.Save(liveObs);

                    const evalObs = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    evalObs.NewRecord();
                    evalObs.ApplicationID = live.ApplicationID;
                    evalObs.SubjectID = live.SubjectID;
                    evalObs.StandardID = tree.Sections[0].Standards[0].ID;
                    evalObs.AuthorType = 'Agent';
                    evalObs.AgentName = 'Standards Reviewer';
                    evalObs.ObservationType = 'Finding';
                    evalObs.Severity = 'Medium';
                    evalObs.Body = 'Evaluation lane observation';
                    evalObs.Lane = 'Internal';
                    evalObs.EvaluationRunID = evalRun.ID;
                    evalObs.AIPromptRunID = evalPrompt.ID;
                    await scope.Save(evalObs);

                    const histObs = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    histObs.NewRecord();
                    histObs.ApplicationID = historical.ApplicationID;
                    histObs.SubjectID = historical.SubjectID;
                    histObs.StandardID = tree.Sections[0].Standards[0].ID;
                    histObs.AuthorType = 'Agent';
                    histObs.AgentName = 'Standards Reviewer';
                    histObs.ObservationType = 'Finding';
                    histObs.Severity = 'Medium';
                    histObs.Body = 'Historical observation';
                    histObs.Lane = 'Internal';
                    histObs.AIPromptRunID = evalPrompt.ID;
                    await scope.Save(histObs);
                });

                const res = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, ProgramID: tree.Program.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(res.Success && res.Output != null, `GetDashboard succeeded (${describe(res)})`);
                AssertEqual(res.Output.IncludesHistorical, false, 'IncludesHistorical is false');
                AssertEqual(
                    JSON.stringify(res.Output.PipelineByStage),
                    JSON.stringify([{ Status: 'Decided', Count: 1 }]),
                    'Historical In Review app is excluded',
                );
                AssertEqual(
                    JSON.stringify(res.Output.DecisionsPerMonth),
                    JSON.stringify([{ Month: '2026-10', Approved: 1, Deferred: 0, Denied: 0 }]),
                    'Historical Denied decision is excluded',
                );
                const liveMonth = new Date(livePrompt.RunAt).toISOString().slice(0, 7);
                // Rounded as the operation rounds: half up on whole 1e-8 units. `TotalCost * 1_000_000` as a float puts a
                // cost that ends on a half of the sixth decimal (0.00197250) just below it and rounds the other way.
                const liveCost = Math.round(Math.round(Number(livePrompt.TotalCost) * 100_000_000) / 100) / 1_000_000;
                AssertEqual(
                    JSON.stringify(res.Output.AiCostPerApplication),
                    JSON.stringify([{ Month: liveMonth, Cost: liveCost, UnpricedRuns: 0 }]),
                    'Only live non-evaluation prompt run is counted in AiCostPerApplication',
                );
            },
        },
        {
            Id: 'cred-pipeline.12',
            Name: 'GetDashboard surfaces unpriced AI runs as null Cost (never 0) with UnpricedRuns count',
            RequiresMutation: true,
            Fn: async (ctx: IntegrationCheckContext) => {
                const world = await GetOrLoadWorld(ctx);
                const tree = await createScratchTree(ctx, world, {
                    AccreditingOrganizationID: world.OrgA.ID,
                    CommitteeID: world.CommitteeA.ID,
                    RequiresScreening: false,
                    RequiresExecutiveApproval: false,
                });
                const app = await createScratchApplication(ctx, {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Tree: tree,
                    Status: 'In Review',
                    SubmittedAt: new Date('2026-09-01T00:00:00Z'),
                    IsHistorical: false,
                });

                const system = SystemUser.Get('Seeding unpriced AI prompt run check');
                const templates = await FindRows<{
                    ID: string;
                    PromptID: string;
                    ModelID: string;
                    VendorID: string;
                    RunType: string;
                    Status: string;
                }>(
                    ctx,
                    'MJ: AI Prompt Runs',
                    `Prompt LIKE 'Credentialing:%'`,
                    ['ID', 'PromptID', 'ModelID', 'VendorID', 'RunType', 'Status'],
                    system,
                );
                Assert(templates.length > 0, 'template prompt run exists');
                const tpl = templates[0];

                const makePromptRun = async (runAtIso: string, cost: number | null): Promise<string> => {
                    const pr = await ctx.Provider.GetEntityObject<MJAIPromptRunEntity>('MJ: AI Prompt Runs', ctx.User);
                    pr.NewRecord();
                    pr.PromptID = tpl.PromptID;
                    pr.ModelID = tpl.ModelID;
                    pr.VendorID = tpl.VendorID;
                    pr.RunAt = new Date(runAtIso);
                    pr.Success = true;
                    pr.RunType = tpl.RunType as MJAIPromptRunEntity['RunType'];
                    pr.Status = tpl.Status as MJAIPromptRunEntity['Status'];
                    if (cost != null) {
                        pr.Cost = cost;
                        pr.CostCurrency = 'USD';
                    } else {
                        pr.Cost = null;
                    }
                    await RequireSave(pr, 'creating scratch AI prompt run');
                    return pr.ID;
                };

                const unpricedOnlyId = await makePromptRun('2026-08-15T12:00:00Z', null);
                const pricedOctId = await makePromptRun('2026-09-15T12:00:00Z', 0.05);
                const unpricedOctId = await makePromptRun('2026-09-16T12:00:00Z', null);

                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const obs1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    obs1.NewRecord();
                    obs1.ApplicationID = app.ApplicationID;
                    obs1.SubjectID = app.SubjectID;
                    obs1.StandardID = tree.Sections[0].Standards[0].ID;
                    obs1.AuthorType = 'Agent';
                    obs1.AgentName = 'Standards Reviewer';
                    obs1.ObservationType = 'Finding';
                    obs1.Severity = 'Medium';
                    obs1.Body = 'Unpriced review finding';
                    obs1.Lane = 'Internal';
                    obs1.AIPromptRunID = unpricedOnlyId;
                    await scope.Save(obs1);

                    const obs2 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                        CredentialingEntity.ReviewObservation,
                        system,
                    );
                    obs2.NewRecord();
                    obs2.ApplicationID = app.ApplicationID;
                    obs2.SubjectID = app.SubjectID;
                    obs2.StandardID = tree.Sections[0].Standards[0].ID;
                    obs2.AuthorType = 'Agent';
                    obs2.AgentName = 'Standards Reviewer';
                    obs2.ObservationType = 'Finding';
                    obs2.Severity = 'Medium';
                    obs2.Body = 'Priced review finding';
                    obs2.Lane = 'Internal';
                    obs2.AIPromptRunID = pricedOctId;
                    await scope.Save(obs2);

                    // Also exercise reading extraction path via ApplicationDocument -> Extraction.AIPromptRunID.
                    const files = await FindRows<{ ID: string }>(ctx, 'MJ: Files', '1=1', ['ID'], system);
                    Assert(files.length > 0, 'a file row exists');
                    const doc = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingEvidenceDocumentEntity>(
                        CredentialingEntity.EvidenceDocument,
                        system,
                    );
                    doc.NewRecord();
                    doc.SubjectID = app.SubjectID;
                    doc.FileID = files[0].ID;
                    doc.FileName = 'unpriced-reading.txt';
                    doc.ContentType = 'text/plain';
                    doc.SizeBytes = 100;
                    doc.ContentHash = 'b'.repeat(64);
                    doc.TextStatus = 'Extracted';
                    doc.ReadingStatus = 'Complete';
                    doc.UploadedByUserID = app.ContactUser.ID;
                    doc.UploadedAt = new Date('2026-09-01T00:00:00Z');
                    await scope.Save(doc);

                    const appDoc = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationDocumentEntity>(
                        CredentialingEntity.ApplicationDocument,
                        system,
                    );
                    appDoc.NewRecord();
                    appDoc.ApplicationID = app.ApplicationID;
                    appDoc.SubjectID = app.SubjectID;
                    appDoc.EvidenceDocumentID = doc.ID;
                    appDoc.FrozenAt = new Date('2026-09-01T00:00:00Z');
                    await scope.Save(appDoc);

                    const ext = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingExtractionEntity>(
                        CredentialingEntity.Extraction,
                        system,
                    );
                    ext.NewRecord();
                    ext.EvidenceDocumentID = doc.ID;
                    ext.StandardID = tree.Sections[0].Standards[0].ID;
                    ext.SubjectID = app.SubjectID;
                    ext.Value = 'Extracted value';
                    ext.Excerpt = 'Extracted';
                    ext.StartOffset = 0;
                    ext.EndOffset = 9;
                    ext.Confidence = 0.9;
                    ext.Status = 'Proposed';
                    ext.AIPromptRunID = unpricedOctId;
                    await scope.Save(ext);
                });

                const res = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, ProgramID: tree.Program.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(res.Success && res.Output != null, `GetDashboard succeeded (${describe(res)})`);
                AssertEqual(
                    JSON.stringify(res.Output.AiCostPerApplication),
                    JSON.stringify([
                        { Month: '2026-08', Cost: null, UnpricedRuns: 1 },
                        { Month: '2026-09', Cost: 0.05, UnpricedRuns: 1 },
                    ]),
                    'Unpriced run alone yields null Cost (never 0) and beside a priced run keeps UnpricedRuns count',
                );
            },
        },
        {
            Id: 'cred-pipeline.13',
            Name: 'GetDashboard enforces organization isolation for staff-b and refuses external roles',
            RequiresMutation: false,
            Fn: async (ctx: IntegrationCheckContext) => {
                const world = await GetOrLoadWorld(ctx);

                // staff-b reads OrgB cleanly.
                const ownRes = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgB.ID },
                    { provider: ctx.Provider, user: world.StaffB },
                );
                Assert(ownRes.Success && ownRes.Output != null, `staff-b gets OrgB dashboard (${describe(ownRes)})`);
                AssertEqual(ownRes.Output.IncludesHistorical, false, 'OrgB dashboard excludes historical');

                // staff-b asking for OrgA gets Record not found (identical to random UUID).
                const crossRes = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID },
                    { provider: ctx.Provider, user: world.StaffB },
                );
                const randomRes = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: randomUUID() },
                    { provider: ctx.Provider, user: world.StaffB },
                );
                Assert(!crossRes.Success && crossRes.ResultCode === OPERATION_REFUSED, 'staff-b on OrgA refused');
                AssertEqual(crossRes.ErrorMessage, NOT_FOUND_REASON, 'staff-b on OrgA returns Record not found.');
                AssertEqual(crossRes.ErrorMessage, randomRes.ErrorMessage, 'cross-org refusal matches nonexistent UUID');

                // staff-a asking for OrgA with ProgramB gets Record not found.
                const crossProgRes = await new GetDashboardOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, ProgramID: world.ProgramB.Program.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!crossProgRes.Success && crossProgRes.ResultCode === OPERATION_REFUSED, 'cross-org ProgramID refused');
                AssertEqual(crossProgRes.ErrorMessage, NOT_FOUND_REASON, 'cross-org ProgramID returns Record not found.');

                // External roles are refused by Authorize.
                for (const actor of [world.ApplicantA, world.Review.ReviewerA, world.Review.CommitteeMemberA, world.Review.SignatoryA]) {
                    const extRes = await new GetDashboardOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID },
                        { provider: ctx.Provider, user: actor },
                    );
                    Assert(!extRes.Success && extRes.ResultCode === 'FORBIDDEN', `${actor.Email} refused on GetDashboard`);
                }
            },
        },
        {
            Id: 'cred-pipeline.14',
            Name: 'loads GetDashboard in at most 6 database round trips',
            RequiresMutation: false,
            Fn: async (ctx: IntegrationCheckContext) => {
                const world = await GetOrLoadWorld(ctx);
                const provider = ctx.Provider;
                if (!(provider instanceof GenericDatabaseProvider)) {
                    throw new Error('server transport provider is not GenericDatabaseProvider');
                }
                const origRunView = provider.RunView;
                const origRunViews = provider.RunViews;
                let providerCalls = 0;
                provider.RunView = ((...args: Parameters<GenericDatabaseProvider['RunView']>) => {
                    providerCalls++;
                    return origRunView.apply(provider, args);
                }) as GenericDatabaseProvider['RunView'];
                provider.RunViews = ((...args: Parameters<GenericDatabaseProvider['RunViews']>) => {
                    providerCalls++;
                    return origRunViews.apply(provider, args);
                }) as GenericDatabaseProvider['RunViews'];

                let res;
                try {
                    res = await new GetDashboardOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID },
                        { provider: ctx.Provider, user: world.StaffA },
                    );
                } finally {
                    provider.RunView = origRunView;
                    provider.RunViews = origRunViews;
                }
                Assert(res.Success && res.Output != null, `GetDashboard succeeded (${describe(res)})`);
                Assert(providerCalls <= 6, `GetDashboard ran in ${providerCalls} round trips (limit 6)`);
            },
        },
    ];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
