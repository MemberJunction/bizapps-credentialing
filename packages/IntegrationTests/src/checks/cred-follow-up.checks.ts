/**
 * `cred-follow-up` — server-transport checks for layering plan Task 25 (`CRD-40 - Follow-up`):
 * - StartFollowUpApplication refusals (non-active credential, missing condition/section, already-linked condition) and cross-org isolation.
 * - Follow-up workspace scoping across GetMySubjects, GetApplicationWorkspace (with Monitoring banner), GetSubmissionGate, ContextPacketBuilder, and GetReviewWorkspace + Review Focus 5 anonymity scan.
 * - Monitoring report running concurrently alongside an open Renewal application.
 * - Direct ResolveFollowUp (`FollowUpRequiresCommittee = 0`): `Met` closes conditions, `Not Met` leaves credential standing unchanged and queues staff `Condition not met` notification.
 * - `FollowUpRequiresCommittee = 1`: advancing `In Review -> Committee` and `SignAndIssue` resolving linked conditions (`Approved` -> `Met`, `Denied` -> `Not Met`, `Deferred` -> stays `Submitted`) without issuing a new credential.
 * - Two concurrent monitoring reports for distinct conditions; withdrawing a monitoring report clears links and returns conditions to `Open`.
 */
import { randomUUID } from 'node:crypto';
import { UserInfo } from '@memberjunction/core';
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
    ChangeCredentialStatusOperation,
    CloneVersionToDraftOperation,
    ConfirmResponseOperation,
    CreateCommitteeOperation,
    CredentialingEntity,
    FollowUpRules,
    GetApplicationWorkspaceOperation,
    GetMySubjectsOperation,
    GetPipelineOperation,
    GetReviewWorkspaceOperation,
    GetSubmissionGateOperation,
    InviteApplicantOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    PostObservationOperation,
    RecordDecisionOperation,
    ResolveFollowUpOperation,
    SaveConditionsOperation,
    SaveDecisionOperation,
    SaveResponseOperation,
    SaveStagePlanOperation,
    StartFollowUpApplicationOperation,
    SubmitApplicationOperation,
    WithdrawApplicationOperation,
} from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    ContextPacketBuilder,
    OperationWrite,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingNotificationLogEntity,
    mjBizAppsCredentialingProgramOutcomeEntity,
    mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import {
    APPLICANT_ROLE,
    COMMITTEE_TYPE_NAME,
    COMMITTEE_TYPES_ENTITY,
    EnsureUser,
    GetOrLoadWorld,
} from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { AssertNoLeaks, IdentityNeedles } from './anonymity.js';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-follow-up checks');
}

function expectOk<T>(
    res: { Success: boolean; ResultCode?: string; ErrorMessage?: string; Output?: T | null },
    label: string,
): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

function expectRefused(
    res: { Success: boolean; ResultCode?: string; ErrorMessage?: string },
    label: string,
    expectedSubstring?: string,
): string {
    Assert(!res.Success, `${label}: expected refusal, but succeeded`);
    const msg = res.ErrorMessage ?? '';
    if (expectedSubstring !== undefined) {
        Assert(
            msg.includes(expectedSubstring),
            `${label}: expected "${expectedSubstring}" in error "${msg}"`,
        );
    }
    return msg;
}

async function loadUserInfo(ctx: IntegrationCheckContext, userID: string): Promise<UserInfo> {
    const rows = await FindRows<{ ID: string; Email: string; Name: string; FirstName: string; LastName: string }>(
        ctx,
        'MJ: Users',
        `ID = '${Quote(userID)}'`,
        ['ID', 'Email', 'Name', 'FirstName', 'LastName'],
        sys(),
    );
    Assert(rows.length === 1, `MJ: Users row ${userID} exists`);
    const r = rows[0];
    return new UserInfo(ctx.Provider, {
        ID: r.ID,
        Email: r.Email,
        Name: r.Name,
        FirstName: r.FirstName,
        LastName: r.LastName,
        UserRoles: [],
    });
}

interface IssuedFixture {
    Tree: ProgramTree;
    CommitteeID: string;
    Section1ID: string;
    Section2ID: string;
    Section3ID: string;
    Std1ID: string;
    Std2ID: string;
    Std3ID: string;
    Lin1: string;
    Lin2: string;
    Lin3: string;
    SubjectID: string;
    ApplicantUser: UserInfo;
    ApplicantEmail: string;
    CredentialID: string;
    CredentialNumber: string;
    Condition1ID: string;
    Condition2ID: string;
    Condition3ID: string;
}

/**
 * Creates a scratch program (3 sections, 3 standards) with a configurable `FollowUpRequiresCommittee`
 * flag, issues an initial credential with 3 open conditions (one per standard lineage), and returns
 * all IDs cleanly isolated from the world fixtures.
 */
async function buildIssuedCredentialFixture(
    ctx: IntegrationCheckContext,
    organizationID: string,
    staff: UserInfo,
    options: { FollowUpRequiresCommittee: boolean },
): Promise<IssuedFixture> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: organizationID,
            Program: {
                Name: `Follow-up Program ${h}`,
                ProgramType: 'Accreditation',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `FU${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: null,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Governance standard 1.1 (${h}).`,
                            ResponseType: 'Narrative',
                            Sequence: 1,
                        },
                    ],
                },
                {
                    Number: '2',
                    Name: 'Quality Assurance',
                    Sequence: 2,
                    Standards: [
                        {
                            Code: '2.1',
                            Statement: `Quality standard 2.1 (${h}).`,
                            ResponseType: 'Narrative',
                            Sequence: 1,
                        },
                    ],
                },
                {
                    Number: '3',
                    Name: 'Safety Controls',
                    Sequence: 3,
                    Standards: [
                        {
                            Code: '3.1',
                            Statement: `Safety standard 3.1 (${h}).`,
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
    const lin1 = tree.Sections[0].Standards[0].LineageKey;
    const lin2 = tree.Sections[1].Standards[0].LineageKey;
    const lin3 = tree.Sections[2].Standards[0].LineageKey;

    const types = await FindRows<{ ID: string }>(
        ctx,
        COMMITTEE_TYPES_ENTITY,
        `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`,
        ['ID'],
    );
    Assert(types.length > 0, `committee type '${COMMITTEE_TYPE_NAME}' exists`);
    const createdCommittee = expectOk(
        await new CreateCommitteeOperation().Execute(
            {
                ProgramID: tree.Program.ID,
                Name: `Follow-Up Committee ${h}`,
                CommitteeTypeID: types[0].ID,
            },
            { provider: ctx.Provider, user: staff },
        ),
        'CreateCommittee for scratch follow-up program',
    );

    expectOk(
        await new SaveStagePlanOperation().Execute(
            {
                ProgramVersionID: tree.Version.ID,
                Stages: [],
                DecisionMode: 'Passive Window',
                AIPreReviewOnSubmit: false,
            },
            { provider: ctx.Provider, user: staff },
        ),
        'SaveStagePlan',
    );

    const ver = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
        CredentialingEntity.ProgramVersion,
        ctx.User,
    );
    Assert(await ver.Load(tree.Version.ID), 'reload scratch version');
    ver.CommitteeID = createdCommittee.CommitteeID;
    ver.RequiresScreening = false;
    ver.RequiresExecutiveApproval = false;
    ver.FollowUpRequiresCommittee = options.FollowUpRequiresCommittee;
    ver.PeerReviewerCount = 0;
    await RequireSave(ver, 'configuring follow-up version settings');
    ver.Status = 'Active';
    await RequireSave(ver, 'activating scratch version');

    const applicantEmail = `fu.applicant.${h}@example.test`;
    const applicantUser = await EnsureUser(ctx, applicantEmail, 'Follow', [APPLICANT_ROLE], `Applicant${h}`);
    const inviteOut = expectOk(
        await new InviteApplicantOperation().Execute(
            {
                ProgramVersionID: tree.Version.ID,
                Subject: { DisplayName: `Follow-up Org ${h}`, PrimaryEmail: applicantEmail },
                Contact: {
                    Email: applicantEmail,
                    FirstName: 'Follow',
                    LastName: `Applicant${h}`,
                },
            },
            { provider: ctx.Provider, user: staff },
        ),
        'InviteApplicant for follow-up fixture',
    );

    await fillConfirmAndSubmit(ctx, applicantUser, inviteOut.ApplicationID, `Initial answer ${h}`);

    expectOk(
        await new AdvanceApplicationOperation().Execute(
            { ApplicationID: inviteOut.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
            { provider: ctx.Provider, user: staff },
        ),
        'initial Submitted -> In Review',
    );
    expectOk(
        await new AdvanceApplicationOperation().Execute(
            { ApplicationID: inviteOut.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
            { provider: ctx.Provider, user: staff },
        ),
        'initial In Review -> Committee',
    );

    const outcomeRows = await FindRows<mjBizAppsCredentialingProgramOutcomeEntity>(
        ctx,
        CredentialingEntity.ProgramOutcome,
        `ProgramID = '${Quote(tree.Program.ID)}' AND Code = 'accredited-with-conditions'`,
        ['ID'],
        sys(),
    );
    const savedDecision = expectOk(
        await new SaveDecisionOperation().Execute(
            {
                ApplicationID: inviteOut.ApplicationID,
                Outcome: 'Approved',
                ProgramOutcomeID: outcomeRows[0]?.ID ?? null,
                Conditions: null,
                EffectiveDate: '2026-01-15',
                LetterText: `Congratulations {{SubjectName}} ({{CredentialNumber}})`,
            },
            { provider: ctx.Provider, user: staff },
        ),
        'SaveDecision for initial application',
    );
    const condOut = expectOk(
        await new SaveConditionsOperation().Execute(
            {
                DecisionID: savedDecision.DecisionID,
                Conditions: [
                    { ID: null, Body: `Cond 1 governance (${h})`, DueOn: '2027-06-01', StandardLineageKeys: [lin1] },
                    { ID: null, Body: `Cond 2 quality (${h})`, DueOn: '2027-07-01', StandardLineageKeys: [lin2] },
                    { ID: null, Body: `Cond 3 safety (${h})`, DueOn: '2027-08-01', StandardLineageKeys: [lin3] },
                ],
            },
            { provider: ctx.Provider, user: staff },
        ),
        'SaveConditions for initial decision',
    );
    AssertEqual(condOut.Conditions.length, 3, '3 conditions created on initial decision');

    await closeCommitteeWindow(ctx, inviteOut.ApplicationID);
    const rec = expectOk(
        await new RecordDecisionOperation().Execute(
            { DecisionID: savedDecision.DecisionID },
            { provider: ctx.Provider, user: staff },
        ),
        'RecordDecision to issue credential',
    );
    Assert(rec.CredentialID != null && rec.CredentialNumber != null, 'initial credential issued');

    return {
        Tree: tree,
        CommitteeID: createdCommittee.CommitteeID,
        Section1ID: tree.Sections[0].Section.ID,
        Section2ID: tree.Sections[1].Section.ID,
        Section3ID: tree.Sections[2].Section.ID,
        Std1ID: tree.Sections[0].Standards[0].ID,
        Std2ID: tree.Sections[1].Standards[0].ID,
        Std3ID: tree.Sections[2].Standards[0].ID,
        Lin1: lin1,
        Lin2: lin2,
        Lin3: lin3,
        SubjectID: inviteOut.SubjectID,
        ApplicantUser: applicantUser,
        ApplicantEmail: applicantEmail,
        CredentialID: rec.CredentialID,
        CredentialNumber: rec.CredentialNumber,
        Condition1ID: condOut.Conditions[0].ConditionID,
        Condition2ID: condOut.Conditions[1].ConditionID,
        Condition3ID: condOut.Conditions[2].ConditionID,
    };
}

async function fillConfirmAndSubmit(
    ctx: IntegrationCheckContext,
    applicant: UserInfo,
    applicationID: string,
    answerPrefix: string,
): Promise<void> {
    const ws = expectOk(
        await new GetApplicationWorkspaceOperation().Execute(
            { ApplicationID: applicationID },
            { provider: ctx.Provider, user: applicant },
        ),
        'GetApplicationWorkspace for fillConfirmAndSubmit',
    );
    for (const section of ws.Sections) {
        for (const std of section.Standards) {
            const saved = expectOk(
                await new SaveResponseOperation().Execute(
                    {
                        ResponseID: std.Response.ResponseID,
                        ResponseText: `${answerPrefix} for ${std.Code}.`,
                        SelfAssessment: 'Met',
                        ExpectedUpdatedAt: std.Response.UpdatedAt,
                    },
                    { provider: ctx.Provider, user: applicant },
                ),
                `SaveResponse ${std.Code}`,
            );
            expectOk(
                await new ConfirmResponseOperation().Execute(
                    { ResponseID: std.Response.ResponseID, ExpectedUpdatedAt: saved.Response.UpdatedAt },
                    { provider: ctx.Provider, user: applicant },
                ),
                `ConfirmResponse ${std.Code}`,
            );
        }
    }
    expectOk(
        await new SubmitApplicationOperation().Execute(
            { ApplicationID: applicationID, Attestation: null },
            { provider: ctx.Provider, user: applicant },
        ),
        'SubmitApplication',
    );
}

async function closeCommitteeWindow(ctx: IntegrationCheckContext, applicationID: string): Promise<void> {
    const system = sys();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const app = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
            CredentialingEntity.Application,
            system,
        );
        Assert(await app.Load(applicationID), 'load application to backdate CommitteeWindowClosesAt');
        app.CommitteeWindowClosesAt = new Date(Date.now() - 60_000);
        await scope.Save(app);
        scope.CacheParentSubject(CredentialingEntity.Application, app.ID, app.SubjectID);
    });
}

async function loadConditionRow(
    ctx: IntegrationCheckContext,
    conditionID: string,
): Promise<mjBizAppsCredentialingDecisionConditionEntity> {
    const cond = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionEntity>(
        CredentialingEntity.DecisionCondition,
        sys(),
    );
    Assert(await cond.Load(conditionID), `load condition ${conditionID}`);
    return cond;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-follow-up.1',
        Name: 'StartFollowUpApplication enforces Active credential, non-empty selection, and cross-org isolation refusals',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: false,
            });

            expectRefused(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Monitoring Report with 0 conditions',
                'Choose at least one condition.',
            );
            expectRefused(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Interim Report',
                        ConditionIDs: [],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Interim Report with 0 sections',
                'Choose at least one section.',
            );

            expectRefused(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Interim Report',
                        ConditionIDs: [],
                        SectionIDs: [fix.Section1ID],
                    },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                'OrgB staff starting OrgA follow-up',
                NOT_FOUND_REASON,
            );

            expectOk(
                await new ChangeCredentialStatusOperation().Execute(
                    { CredentialID: fix.CredentialID, To: 'Suspended', Reason: 'Temporary audit freeze.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Suspend credential',
            );
            expectRefused(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Interim Report',
                        ConditionIDs: [],
                        SectionIDs: [fix.Section1ID],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'StartFollowUpApplication on Suspended credential',
                'This credential is not active.',
            );
        },
    },
    {
        Id: 'cred-follow-up.2',
        Name: 'Review Focus 5: follow-up workspace, gate, ContextPacket, and ReviewWorkspace expose only scoped standards, surface monitoring banner, and pass anonymity scan',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: false,
            });
            const h = hex();

            const interim = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Interim Report',
                        ConditionIDs: [],
                        SectionIDs: [fix.Section2ID],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Start Interim Report on Section 2',
            );
            const interimWs = expectOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: interim.ApplicationID },
                    { provider: ctx.Provider, user: fix.ApplicantUser },
                ),
                'Applicant loads Interim Report workspace',
            );
            AssertEqual(interimWs.Sections.length, 1, 'Interim workspace contains only chosen section');
            AssertEqual(interimWs.Sections[0].Standards.length, 1, 'Interim workspace contains only chosen section standard');
            AssertEqual(interimWs.Sections[0].Standards[0].StandardID, fix.Std2ID, 'Interim scoped standard is 2.1');
            AssertEqual(interimWs.Application.StandardCount, 1, 'Interim StandardCount = 1');

            const mon = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition1ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Start Monitoring Report for Condition 1',
            );

            expectRefused(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition1ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Second monitoring report for already-linked condition',
                'This condition already has a monitoring report in progress.',
            );

            const expectedBanner = FollowUpRules.Banner('Monitoring Report', fix.CredentialNumber);
            const mySubjects = expectOk(
                await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: fix.ApplicantUser }),
                'GetMySubjects returns follow-up summary',
            );
            const monSummary = mySubjects.Subjects.flatMap((s) => s.Applications).find((a) =>
                UUIDsEqual(a.ApplicationID, mon.ApplicationID),
            );
            Assert(monSummary != null, 'Monitoring Report listed on GetMySubjects');
            AssertEqual(monSummary.StandardCount, 1, 'GetMySubjects StandardCount = 1 (scoped)');
            AssertEqual(monSummary.FollowUpBanner, expectedBanner, 'GetMySubjects includes monitoring banner');

            const monWs = expectOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: mon.ApplicationID },
                    { provider: ctx.Provider, user: fix.ApplicantUser },
                ),
                'Applicant loads Monitoring Report workspace',
            );
            AssertEqual(monWs.Sections.length, 1, 'Monitoring workspace lists only scoped section');
            AssertEqual(monWs.Sections[0].Standards.length, 1, 'Monitoring workspace lists only scoped standard');
            AssertEqual(monWs.Sections[0].Standards[0].StandardID, fix.Std1ID, 'Monitoring scoped standard is 1.1');
            AssertEqual(
                monWs.Application.FollowUpBanner,
                `This is a monitoring report for the conditions of ${fix.CredentialNumber}.`,
                'Banner matches required text',
            );

            await fillConfirmAndSubmit(ctx, fix.ApplicantUser, mon.ApplicationID, `Monitoring response ${h}`);
            const condAfterSubmit = await loadConditionRow(ctx, fix.Condition1ID);
            AssertEqual(condAfterSubmit.Status, 'Submitted', 'Condition 1 moved to Submitted upon monitoring submission');

            const gateAfter = expectOk(
                await new GetSubmissionGateOperation().Execute(
                    { ApplicationID: mon.ApplicationID },
                    { provider: ctx.Provider, user: fix.ApplicantUser },
                ),
                'GetSubmissionGate on follow-up',
            );
            AssertEqual(gateAfter.Gaps.length, 0, 'Only scoped standard evaluated by SubmissionGate');

            expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: mon.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Monitoring Submitted -> In Review',
            );

            const packet = await ContextPacketBuilder.Build(mon.ApplicationID, fix.Std1ID, ctx.Provider, sys());
            AssertEqual(packet.Standard.Code, '1.1', 'ContextPacket built for scoped standard 1.1');
            let threwUnscoped = false;
            try {
                await ContextPacketBuilder.Build(mon.ApplicationID, fix.Std2ID, ctx.Provider, sys());
            } catch (err: unknown) {
                threwUnscoped = err instanceof Error && err.message === NOT_FOUND_REASON;
            }
            Assert(threwUnscoped, 'ContextPacketBuilder refuses out-of-scope standard with NOT_FOUND_REASON');

            const revWs = expectOk(
                await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID: mon.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetReviewWorkspace on follow-up',
            );
            AssertEqual(revWs.Sections.length, 1, 'ReviewWorkspace lists only scoped section');
            AssertEqual(revWs.Standards.length, 1, 'ReviewWorkspace lists only scoped standard');
            AssertEqual(revWs.Standards[0].StandardID, fix.Std1ID, 'ReviewWorkspace standard is 1.1');

            const revEmail = `fu.rev.${h}@example.test`;
            const revFirst = `FollowRevFirst${h}`;
            const revLast = `FollowRevLast${h}`;
            const revInvite = expectOk(
                await new InviteReviewerOperation().Execute(
                    {
                        AccreditingOrganizationID: world.OrgA.ID,
                        Email: revEmail,
                        FirstName: revFirst,
                        LastName: revLast,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Invite scratch reviewer',
            );
            const revUser = await loadUserInfo(ctx, revInvite.UserID);
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: mon.ApplicationID,
                        ReviewerUserID: revInvite.UserID,
                        SectionIDs: [fix.Section1ID],
                        DueAt: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer to follow-up',
            );
            expectOk(
                await new PostObservationOperation().Execute(
                    {
                        ApplicationID: mon.ApplicationID,
                        StandardID: fix.Std1ID,
                        Body: 'Internal review note mentioning staff or reviewer only.',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Post internal review observation',
            );

            const scanWs = expectOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: mon.ApplicationID },
                    { provider: ctx.Provider, user: fix.ApplicantUser },
                ),
                'Re-read applicant follow-up workspace after review activity',
            );
            const needles = [
                ...IdentityNeedles(
                    {
                        ID: world.StaffA.ID,
                        Email: world.StaffA.Email,
                        Name: world.StaffA.Name,
                        FirstName: world.StaffA.FirstName,
                        LastName: world.StaffA.LastName,
                    },
                    {
                        ID: revUser.ID,
                        Email: revUser.Email,
                        Name: revUser.Name,
                        FirstName: revFirst,
                        LastName: revLast,
                    },
                ),
                fix.Std2ID,
                fix.Std3ID,
                fix.Section2ID,
                fix.Section3ID,
            ];
            AssertNoLeaks(scanWs, needles, 'Follow-up GetApplicationWorkspace (Review Focus 5)');
            AssertNoLeaks(mySubjects, needles, 'Follow-up GetMySubjects (Review Focus 5)');
            AssertNoLeaks(gateAfter, needles, 'Follow-up GetSubmissionGate (Review Focus 5)');
        },
    },
    {
        Id: 'cred-follow-up.3',
        Name: 'A monitoring report runs beside an open renewal application for the same subject and program',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: false,
            });
            const h = hex();

            const existingCycles = await FindRows<mjBizAppsCredentialingCycleEntity>(
                ctx,
                CredentialingEntity.Cycle,
                `CredentialID = '${Quote(fix.CredentialID)}' AND Status <> 'Closed'`,
                ['ID', 'Status'],
                sys(),
            );
            let cycleID = existingCycles[0]?.ID ?? '';
            let renewalAppID = '';
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                await AuthoringLock.ForSubject(fix.SubjectID, ctx.Provider, sys());
                await AuthoringLock.ForCredential(fix.CredentialID, ctx.Provider, sys());

                if (!cycleID) {
                    const cycle = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCycleEntity>(
                        CredentialingEntity.Cycle,
                        sys(),
                    );
                    cycle.NewRecord();
                    cycle.CredentialID = fix.CredentialID;
                    cycle.SubjectID = fix.SubjectID;
                    cycle.WindowOpensOn = new Date('2026-01-01T00:00:00Z');
                    cycle.WindowClosesOn = new Date('2028-01-01T00:00:00Z');
                    cycle.Status = 'Open';
                    await scope.Save(cycle);
                    scope.CacheParentSubject(CredentialingEntity.Cycle, cycle.ID, fix.SubjectID);
                    cycleID = cycle.ID;
                }

                const app = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    sys(),
                );
                app.NewRecord();
                app.SubjectID = fix.SubjectID;
                app.ProgramVersionID = fix.Tree.Version.ID;
                app.Status = 'Draft';
                app.Kind = 'Renewal';
                app.IsRenewal = true;
                app.IsHistorical = false;
                app.CycleID = cycleID;
                await scope.Save(app);
                scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fix.SubjectID);
                renewalAppID = app.ID;
            });

            const mon = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition1ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                `Start monitoring report alongside renewal (${h})`,
            );

            const mySubjects = expectOk(
                await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: fix.ApplicantUser }),
                'GetMySubjects shows both Renewal and Monitoring Report',
            );
            const apps = mySubjects.Subjects.flatMap((s) => s.Applications);
            Assert(
                apps.some((a) => UUIDsEqual(a.ApplicationID, renewalAppID) && a.Kind === 'Renewal' && a.Status === 'Draft'),
                'Open Draft Renewal stays live',
            );
            Assert(
                apps.some((a) => UUIDsEqual(a.ApplicationID, mon.ApplicationID) && a.Kind === 'Monitoring Report' && a.Status === 'Draft'),
                'Draft Monitoring Report coexists beside open Renewal',
            );
        },
    },
    {
        Id: 'cred-follow-up.4',
        Name: 'Resolving FollowUpRequiresCommittee=0 monitoring report Met closes conditions, records Decided stage change, and refuses AdvanceApplication',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: false,
            });

            const mon = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition1ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Start Monitoring Report',
            );
            await fillConfirmAndSubmit(ctx, fix.ApplicantUser, mon.ApplicationID, 'Remediation complete');

            expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: mon.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Submitted -> In Review',
            );

            const pipelineBefore = expectOk(
                await new GetPipelineOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Page: 1 },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetPipeline before resolve',
            );
            const row = pipelineBefore.Rows.find((r) => UUIDsEqual(r.ApplicationID, mon.ApplicationID));
            Assert(row != null, 'Monitoring application appears on Pipeline');
            AssertEqual(row.PrimaryAction, 'Resolve follow-up', 'Pipeline offers Resolve follow-up primary action');

            expectRefused(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: mon.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Direct In Review -> Committee refused when FollowUpRequiresCommittee=0',
            );
            expectRefused(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: mon.ApplicationID, To: 'Decided', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Direct In Review -> Decided refused without ResolveFollowUp',
                'Resolve follow-up',
            );

            expectOk(
                await new ResolveFollowUpOperation().Execute(
                    {
                        ApplicationID: mon.ApplicationID,
                        Resolutions: [{ ConditionID: fix.Condition1ID, Outcome: 'Met', Note: 'Verified policy adoption.' }],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'ResolveFollowUp Met',
            );

            const condAfter = await loadConditionRow(ctx, fix.Condition1ID);
            AssertEqual(condAfter.Status, 'Met', 'Condition 1 marked Met');
            AssertEqual(condAfter.ResolutionNote, 'Verified policy adoption.', 'ResolutionNote stored');
            Assert(condAfter.ResolvedAt != null && UUIDsEqual(condAfter.ResolvedByUserID, world.StaffA.ID), 'ResolvedByUserID/ResolvedAt recorded');

            const apps = await FindRows<mjBizAppsCredentialingApplicationEntity>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(mon.ApplicationID)}'`,
                ['ID', 'Status', 'DecidedAt'],
                sys(),
            );
            AssertEqual(apps[0]?.Status, 'Decided', 'Follow-up moved to Decided');

            const credsForSubject = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Credential,
                `SubjectID = '${Quote(fix.SubjectID)}'`,
                ['ID'],
                sys(),
            );
            AssertEqual(credsForSubject.length, 1, 'Resolving follow-up issues no extra credential');
        },
    },
    {
        Id: 'cred-follow-up.5',
        Name: 'Resolving a monitoring report Not Met marks conditions Not Met, leaves credential standing unchanged, and notifies staff',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: false,
            });

            const mon = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition2ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Start Monitoring Report for Condition 2',
            );
            await fillConfirmAndSubmit(ctx, fix.ApplicantUser, mon.ApplicationID, 'Partial evidence submitted');
            expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: mon.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Submitted -> In Review',
            );

            const credBefore = await FindRows<mjBizAppsCredentialingCredentialEntity>(
                ctx,
                CredentialingEntity.Credential,
                `ID = '${Quote(fix.CredentialID)}'`,
                ['ID', 'Status', 'Standing'],
                sys(),
            );
            const standingBefore = credBefore[0]?.Standing;
            AssertEqual(standingBefore, 'Conditional', 'Credential initially issued with Conditional standing');

            expectOk(
                await new ResolveFollowUpOperation().Execute(
                    {
                        ApplicationID: mon.ApplicationID,
                        Resolutions: [{ ConditionID: fix.Condition2ID, Outcome: 'Not Met', Note: 'Audit logs missing.' }],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'ResolveFollowUp Not Met',
            );

            const condAfter = await loadConditionRow(ctx, fix.Condition2ID);
            AssertEqual(condAfter.Status, 'Not Met', 'Condition 2 marked Not Met');
            AssertEqual(condAfter.ResolutionNote, 'Audit logs missing.', 'Not Met note stored');

            const credRows = await FindRows<mjBizAppsCredentialingCredentialEntity>(
                ctx,
                CredentialingEntity.Credential,
                `ID = '${Quote(fix.CredentialID)}'`,
                ['ID', 'Status', 'Standing'],
                sys(),
            );
            AssertEqual(credRows[0]?.Status, 'Active', 'Credential Status stays Active');
            AssertEqual(credRows[0]?.Standing, standingBefore, 'Credential Standing stays unchanged after Not Met resolution');

            const notifs = await FindRows<mjBizAppsCredentialingNotificationLogEntity>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'condition-not-met:${Quote(mon.ApplicationID.toLowerCase())}:%'`,
                ['ID', 'UserID', 'TypeName', 'Title', 'Body'],
                sys(),
            );
            Assert(notifs.length >= 1, 'Staff notification queued for Condition not met');
            AssertEqual(notifs[0]?.TypeName, 'Condition not met', 'Notification TypeName matches');
        },
    },
    {
        Id: 'cred-follow-up.6',
        Name: 'A follow-up on FollowUpRequiresCommittee=1 version moves In Review -> Committee and SignAndIssue resolves linked conditions',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: true,
            });

            const h = hex();
            const cloned = expectOk(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: fix.Tree.Version.ID, NewLabel: `2027-${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CloneVersionToDraft copies FollowUpRequiresCommittee',
            );
            const clonedVers = await FindRows<mjBizAppsCredentialingProgramVersionEntity>(
                ctx,
                CredentialingEntity.ProgramVersion,
                `ID = '${Quote(cloned.VersionID)}'`,
                ['ID', 'FollowUpRequiresCommittee'],
                sys(),
            );
            AssertEqual(Boolean(clonedVers[0]?.FollowUpRequiresCommittee), true, 'CloneVersionToDraft preserved FollowUpRequiresCommittee=true');

            const draftVer = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                sys(),
            );
            if (await draftVer.Load(cloned.VersionID)) {
                await draftVer.Delete();
            }

            const moveAndSign = async (
                condID: string,
                outcome: 'Approved' | 'Denied' | 'Deferred',
            ): Promise<string> => {
                const startRes = expectOk(
                    await new StartFollowUpApplicationOperation().Execute(
                        {
                            CredentialID: fix.CredentialID,
                            Kind: 'Monitoring Report',
                            ConditionIDs: [condID],
                            SectionIDs: [],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `Start monitoring for ${outcome}`,
                );
                await fillConfirmAndSubmit(ctx, fix.ApplicantUser, startRes.ApplicationID, `Response ${outcome}`);
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: startRes.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `${outcome} Submitted -> In Review`,
                );

                expectRefused(
                    await new ResolveFollowUpOperation().Execute(
                        {
                            ApplicationID: startRes.ApplicationID,
                            Resolutions: [{ ConditionID: condID, Outcome: 'Met', Note: null }],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'ResolveFollowUp refused when FollowUpRequiresCommittee=1',
                    'require a committee decision',
                );

                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: startRes.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `${outcome} In Review -> Committee`,
                );

                const dec = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: startRes.ApplicationID,
                            Outcome: outcome,
                            ProgramOutcomeID: null,
                            Conditions: null,
                            EffectiveDate: '2026-02-01',
                            LetterText: `Decision ${outcome} for {{SubjectName}}`,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `SaveDecision ${outcome}`,
                );
                await closeCommitteeWindow(ctx, startRes.ApplicationID);
                const rec = expectOk(
                    await new RecordDecisionOperation().Execute(
                        { DecisionID: dec.DecisionID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `RecordDecision ${outcome}`,
                );
                Assert(rec.CredentialID == null, `Follow-up ${outcome} decision issued no credential`);
                return startRes.ApplicationID;
            };

            await moveAndSign(fix.Condition1ID, 'Approved');
            AssertEqual((await loadConditionRow(ctx, fix.Condition1ID)).Status, 'Met', 'Approved follow-up decision -> Condition Met');

            await moveAndSign(fix.Condition2ID, 'Denied');
            AssertEqual((await loadConditionRow(ctx, fix.Condition2ID)).Status, 'Not Met', 'Denied follow-up decision -> Condition Not Met');

            await moveAndSign(fix.Condition3ID, 'Deferred');
            AssertEqual((await loadConditionRow(ctx, fix.Condition3ID)).Status, 'Submitted', 'Deferred follow-up decision -> Condition stays Submitted');

            const credsForSubject = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Credential,
                `SubjectID = '${Quote(fix.SubjectID)}'`,
                ['ID'],
                sys(),
            );
            AssertEqual(credsForSubject.length, 1, 'No additional credentials issued across Approved/Denied/Deferred follow-ups');
        },
    },
    {
        Id: 'cred-follow-up.7',
        Name: 'Two concurrent monitoring reports run on distinct conditions; withdrawing one returns its conditions to Open',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const fix = await buildIssuedCredentialFixture(ctx, world.OrgA.ID, world.StaffA, {
                FollowUpRequiresCommittee: false,
            });

            const mon1 = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition1ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Start first concurrent Monitoring Report (Condition 1)',
            );
            const mon2 = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition2ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Start second concurrent Monitoring Report (Condition 2)',
            );

            Assert(!UUIDsEqual(mon1.ApplicationID, mon2.ApplicationID), 'Two distinct monitoring applications created');
            const c1Live = await loadConditionRow(ctx, fix.Condition1ID);
            const c2Live = await loadConditionRow(ctx, fix.Condition2ID);
            Assert(UUIDsEqual(c1Live.MonitoringApplicationID, mon1.ApplicationID), 'Condition 1 linked to mon1');
            Assert(UUIDsEqual(c2Live.MonitoringApplicationID, mon2.ApplicationID), 'Condition 2 linked to mon2');

            await fillConfirmAndSubmit(ctx, fix.ApplicantUser, mon1.ApplicationID, 'Drafting before withdraw');
            AssertEqual((await loadConditionRow(ctx, fix.Condition1ID)).Status, 'Submitted', 'Condition 1 is Submitted before withdrawal');

            expectOk(
                await new WithdrawApplicationOperation().Execute(
                    { ApplicationID: mon1.ApplicationID, Reason: 'Withdrawn to consolidate evidence.' },
                    { provider: ctx.Provider, user: fix.ApplicantUser },
                ),
                'Withdraw mon1',
            );

            const c1AfterWithdraw = await loadConditionRow(ctx, fix.Condition1ID);
            AssertEqual(c1AfterWithdraw.MonitoringApplicationID, null, 'Withdrawn monitoring clears MonitoringApplicationID');
            AssertEqual(c1AfterWithdraw.Status, 'Open', 'Withdrawn monitoring returns condition to Open');

            const c2Unchanged = await loadConditionRow(ctx, fix.Condition2ID);
            Assert(UUIDsEqual(c2Unchanged.MonitoringApplicationID, mon2.ApplicationID), 'Condition 2 link unaffected');

            const mon1Retry = expectOk(
                await new StartFollowUpApplicationOperation().Execute(
                    {
                        CredentialID: fix.CredentialID,
                        Kind: 'Monitoring Report',
                        ConditionIDs: [fix.Condition1ID],
                        SectionIDs: [],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Restart Monitoring Report on reopened Condition 1',
            );
            Assert(
                UUIDsEqual((await loadConditionRow(ctx, fix.Condition1ID)).MonitoringApplicationID, mon1Retry.ApplicationID),
                'Condition 1 re-linked to new monitoring report',
            );
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
