/**
 * `cred-assign` — server-transport checks for Task 6 (`AssignReviewer`, `WithdrawAssignment`,
 * `GetMyAssignments`, `AttestNoConflict`, `CompleteAssignment`, `Notifications.Queue` `Review assigned`,
 * `GetPipeline` unmeasured median KPI, and `ReviewAccess` conflict gate) (`CRD-20 - Assignments`).
 */
import { randomUUID } from 'node:crypto';
import type { RemoteOpResult, UserInfo } from '@memberjunction/core';
import { GenericDatabaseProvider } from '@memberjunction/generic-database-provider';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type {
    mjBizAppsCommonOrganizationEntity,
    mjBizAppsCommonRelationshipEntity,
} from '@mj-biz-apps/common-entities';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    AssignmentRules,
    AttestNoConflictOperation,
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CompleteAssignmentOperation,
    CreateOrganizationOperation,
    CredentialingEntity,
    GetMyAssignmentsOperation,
    GetPipelineOperation,
    InviteApplicantOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    RaiseObjectionOperation,
    WithdrawAssignmentOperation,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    AssignSeams,
    CredentialingServices,
    OperationWrite,
    PersonUserLink,
    ReviewAccess,
    SystemUser,
    type ExternalCredentialingRole,
    type InvitationIssuer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingObservationReactionEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingReviewMessageEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { WithActors } from '../actors.js';
import { CountRows, FindRows, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, EnsureUserRole, GetOrLoadWorld, STAFF_ROLE } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { EnsureCommitteeMembership } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';
import { LeaksIn } from './anonymity.js';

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

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeFixtureIssuer(): InvitationIssuer {
    return {
        async IssueApplicantLink(email: string) {
            return {
                EmailSent: false,
                InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_assign_${encodeURIComponent(email)}`,
                ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000),
            };
        },
        async IssueRoleLink(email: string, role: ExternalCredentialingRole) {
            return {
                EmailSent: false,
                InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_assign_${encodeURIComponent(role)}_${encodeURIComponent(email)}`,
                ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000),
            };
        },
    };
}

async function createScratchTree(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    options?: {
        AgentObservationsVisibleToReviewers?: boolean;
        PeerReviewerCount?: number;
    },
): Promise<ProgramTree> {
    const suffix = runHex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Assign Check Program ${suffix}`,
                ProgramType: 'Recognition',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `AC${suffix.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: 'The governing body meets quarterly.',
                            ResponseType: 'Attestation',
                            IntakeMode: 'Manual',
                            Sequence: 1,
                        },
                        {
                            Code: '1.2',
                            Statement: 'Conflict policies are reviewed annually.',
                            ResponseType: 'Narrative',
                            IntakeMode: 'Manual',
                            Sequence: 2,
                        },
                    ],
                },
                {
                    Number: '2',
                    Name: 'Operations',
                    Sequence: 2,
                    Standards: [
                        {
                            Code: '2.1',
                            Statement: 'Operational procedures are documented.',
                            ResponseType: 'Narrative',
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
    version.AgentObservationsVisibleToReviewers = options?.AgentObservationsVisibleToReviewers ?? false;
    if (options?.PeerReviewerCount != null) {
        version.PeerReviewerCount = options.PeerReviewerCount;
    }
    version.Status = 'Active';
    await RequireSave(version, 'activating scratch assign version');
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
    },
): Promise<{ SubjectID: string; ApplicationID: string; ContactUser: UserInfo }> {
    const system = SystemUser.Get('Creating scratch assign application');
    const hex = runHex();
    const contactUser =
        options.ContactUser ??
        (await EnsureUser(ctx, `assign.contact.${hex}@example.test`, `Assign${hex}`, [APPLICANT_ROLE], 'Applicant'));
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await ctx.Provider.GetEntityObject<SubjectEntity>(CredentialingEntity.Subject, system);
        subject.NewRecord();
        subject.AccreditingOrganizationID = options.AccreditingOrganizationID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = options.SubjectName ?? `Assign Subject ${hex}`;
        subject.PrimaryEmail = `assign.subj.${hex}@example.test`;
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
        app.Status = options.Status ?? 'In Review';
        app.IsHistorical = false;
        app.SubmittedAt = new Date('2026-11-01T00:00:00Z');
        app.SubmittedByUserID = contactUser.ID;
        app.StageEnteredAt = new Date('2026-11-01T00:00:00Z');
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
                resp.Status = 'Confirmed';
                resp.AuthorType = 'Human';
                resp.ResponseText = 'Confirmed answer.';
                resp.SelfAssessment = 'Met';
                resp.ConfirmedByUserID = contactUser.ID;
                resp.ConfirmedAt = new Date('2026-11-01T00:00:00Z');
                await scope.Save(resp);
            }
        }

        return { SubjectID: subject.ID, ApplicationID: app.ID, ContactUser: contactUser };
    });
}

async function createScratchReviewer(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
): Promise<{ UserID: string; Email: string; Name: string }> {
    const hex = runHex();
    const email = `scratch.rev.${hex}@example.test`;
    const firstName = 'Scratch';
    const lastName = `Reviewer${hex}`;
    CredentialingServices.Register({ Invitations: makeFixtureIssuer() });
    const invited = await new InviteReviewerOperation().Execute(
        { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: firstName, LastName: lastName },
        { provider: ctx.Provider, user: world.StaffA },
    );
    Assert(invited.Success && invited.Output != null, `InviteReviewer succeeded (${describe(invited)})`);
    return { UserID: invited.Output.UserID, Email: email, Name: `${firstName} ${lastName}` };
}

interface AssignmentRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    ReviewerUserID: string;
    DueAt: Date | string | null;
    Status: string;
    ConflictAttestedAt: Date | string | null;
    AssignedByUserID: string;
    ReviewerNumber: number;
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
        Id: 'cred-assign.1',
        Name: 'assign creates ReviewAssignment, ReviewAssignmentSection rows, ReviewerNumber 1, and Review assigned NotificationLog entry; attest and withdraw update state',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: false });
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
            });
            const section1ID = tree.Sections[0].Section.ID;
            const section2ID = tree.Sections[1].Section.ID;
            const dueAt = '2026-12-15T23:59:59.000Z';

            const assigned = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: world.Review.ReviewerA.ID,
                    SectionIDs: [section1ID, section2ID],
                    DueAt: dueAt,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(assigned.Success && assigned.Output != null, `AssignReviewer succeeded (${describe(assigned)})`);
            AssertEqual(assigned.Output.ReviewerNumber, 1, 'First reviewer receives ReviewerNumber 1');

            const rows = await FindRows<AssignmentRow>(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ID = '${Quote(assigned.Output.ReviewAssignmentID)}'`,
                ['ID', 'ApplicationID', 'SubjectID', 'ReviewerUserID', 'DueAt', 'Status', 'ConflictAttestedAt', 'AssignedByUserID', 'ReviewerNumber'],
            );
            AssertEqual(rows.length, 1, 'One ReviewAssignment row created');
            Assert(UUIDsEqual(rows[0].ApplicationID, scratch.ApplicationID), 'ApplicationID matches');
            Assert(UUIDsEqual(rows[0].SubjectID, scratch.SubjectID), 'SubjectID server-set from application');
            Assert(UUIDsEqual(rows[0].ReviewerUserID, world.Review.ReviewerA.ID), 'ReviewerUserID matches');
            Assert(UUIDsEqual(rows[0].AssignedByUserID, world.StaffA.ID), 'AssignedByUserID matches caller');
            AssertEqual(rows[0].Status, 'Assigned', 'Initial status is Assigned');
            AssertEqual(rows[0].ConflictAttestedAt, null, 'ConflictAttestedAt starts null');
            AssertEqual(rows[0].ReviewerNumber, 1, 'Stored ReviewerNumber is 1');

            const sectionRows = await FindRows<{ SectionID: string; SubjectID: string }>(
                ctx,
                CredentialingEntity.ReviewAssignmentSection,
                `ReviewAssignmentID = '${Quote(assigned.Output.ReviewAssignmentID)}'`,
                ['SectionID', 'SubjectID'],
            );
            AssertEqual(sectionRows.length, 2, 'Two ReviewAssignmentSection rows created');
            Assert(
                sectionRows.every((s) => UUIDsEqual(s.SubjectID, scratch.SubjectID)),
                'Section rows carry SubjectID',
            );

            const expectedKey = `review-assigned:${assigned.Output.ReviewAssignmentID.toLowerCase()}`;
            const logs = await FindRows<NotificationLogRow>(
                ctx,
                CredentialingEntity.NotificationLog,
                `LOWER(EventKey) = '${Quote(expectedKey)}'`,
                ['ID', 'EventKey', 'UserID', 'TypeName', 'Title', 'Body', 'Target', 'DeliveredAt'],
            );
            AssertEqual(logs.length, 1, 'One Review assigned NotificationLog outbox row created');
            AssertEqual(logs[0].TypeName, 'Review assigned', 'NotificationLog TypeName is Review assigned');
            Assert(UUIDsEqual(logs[0].UserID, world.Review.ReviewerA.ID), 'NotificationLog UserID is reviewer');
            AssertEqual(logs[0].DeliveredAt, null, 'Outbox row starts undelivered');

            // GetMyAssignments lists it for reviewer-a with AwaitingReaction = 0 (rollout flag off).
            const myBefore = await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: world.Review.ReviewerA });
            Assert(myBefore.Success && myBefore.Output != null, `GetMyAssignments succeeded (${describe(myBefore)})`);
            const card = myBefore.Output.Assignments.find((a) => UUIDsEqual(a.ReviewAssignmentID, assigned.Output!.ReviewAssignmentID));
            Assert(card != null, 'Assignment listed in GetMyAssignments');
            AssertEqual(card.Sections.length, 2, 'Card lists both assigned sections');
            AssertEqual(card.Sections[0].AwaitingReaction, 0, 'AwaitingReaction is 0 while rollout flag is off');
            AssertEqual(card.ConflictAttestedAt, null, 'ConflictAttestedAt is null before attestation');

            // AttestNoConflict stamps ConflictAttestedAt and moves Assigned -> In Progress.
            const attested = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(attested.Success && attested.Output != null, `AttestNoConflict succeeded (${describe(attested)})`);
            Assert(attested.Output.ConflictAttestedAt.length > 0, 'ConflictAttestedAt timestamp returned');
            AssertEqual(attested.Output.Status, 'In Progress', 'AttestNoConflict moves status to In Progress');

            // WithdrawAssignment sets Status = Withdrawn; a second withdraw refuses.
            const withdrawn = await new WithdrawAssignmentOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(withdrawn.Success && withdrawn.Output != null, `WithdrawAssignment succeeded (${describe(withdrawn)})`);
            AssertEqual(withdrawn.Output.Status, 'Withdrawn', 'WithdrawAssignment sets Withdrawn');

            const withdrawAgain = await new WithdrawAssignmentOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!withdrawAgain.Success && withdrawAgain.ResultCode === OPERATION_REFUSED, 'Second withdraw refuses');
        },
    },
    {
        Id: 'cred-assign.2',
        Name: 'assigning a second reviewer allocates ReviewerNumber 2 and exceeding PeerReviewerCount is allowed',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { PeerReviewerCount: 1 });
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
            });
            const section1ID = tree.Sections[0].Section.ID;

            const first = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: world.Review.ReviewerA.ID,
                    SectionIDs: [section1ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(first.Success && first.Output != null, `First assign succeeded (${describe(first)})`);
            AssertEqual(first.Output.ReviewerNumber, 1, 'First reviewer gets number 1');

            const second = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: world.Review.ReviewerB.ID,
                    SectionIDs: [section1ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(second.Success && second.Output != null, `Second assign (above target 1) succeeded (${describe(second)})`);
            AssertEqual(second.Output.ReviewerNumber, 2, 'Second reviewer gets number 2');
        },
    },
    {
        Id: 'cred-assign.3',
        Name: 'assigning a conflicted reviewer refuses with the conflict sentence and writes no row',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const beforeCount = await CountRows(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ApplicationID = '${Quote(world.Review.InReviewApplicationID)}' AND ReviewerUserID = '${Quote(world.Review.ReviewerConflicted.ID)}'`,
            );
            const tree = await createScratchTree(ctx, world);
            const conflictedScratchReviewer = await createScratchReviewer(ctx, world);
            const conflictedContactUser = await LoadUserInfo(ctx, conflictedScratchReviewer.Email);
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
                ContactUser: conflictedContactUser,
            });
            const res = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: conflictedScratchReviewer.UserID,
                    SectionIDs: [tree.Sections[0].Section.ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!res.Success && res.ResultCode === OPERATION_REFUSED, 'Conflicted reviewer assignment refused');
            AssertEqual(
                res.ErrorMessage,
                'This reviewer is connected to the applicant and cannot review this application.',
                'Exact conflict refusal sentence',
            );
            const created = await CountRows(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ApplicationID = '${Quote(scratch.ApplicationID)}' AND ReviewerUserID = '${Quote(conflictedScratchReviewer.UserID)}'`,
            );
            AssertEqual(created, 0, 'No ReviewAssignment row created for conflicted reviewer');
            const afterWorldCount = await CountRows(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ApplicationID = '${Quote(world.Review.InReviewApplicationID)}' AND ReviewerUserID = '${Quote(world.Review.ReviewerConflicted.ID)}'`,
            );
            AssertEqual(afterWorldCount, beforeCount, 'World conflicted assignment untouched');
        },
    },
    {
        Id: 'cred-assign.4',
        Name: 'when an assigned reviewer becomes a subject contact via InviteApplicant, GetMyAssignments hides it and ReviewAccess answers Record not found.',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const treeA = await createScratchTree(ctx, world);
            const treeB = await createScratchTree(ctx, world);
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: treeA,
            });
            const rev = await createScratchReviewer(ctx, world);

            const assigned = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: rev.UserID,
                    SectionIDs: [treeA.Sections[0].Section.ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(assigned.Success && assigned.Output != null, `AssignReviewer succeeded (${describe(assigned)})`);

            const revUser = (await WithActors(ctx, 1, async () => {
                const { LoadUserInfo } = await import('../wire.js');
                return LoadUserInfo(ctx, rev.Email);
            }));

            const beforeList = await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: revUser });
            Assert(beforeList.Success && beforeList.Output != null, 'GetMyAssignments succeeded before invite');
            Assert(
                beforeList.Output.Assignments.some((a) => UUIDsEqual(a.ReviewAssignmentID, assigned.Output!.ReviewAssignmentID)),
                'Assignment is visible before reviewer becomes a contact',
            );

            CredentialingServices.Register({ Invitations: makeFixtureIssuer() });
            const invited = await new InviteApplicantOperation().Execute(
                {
                    ProgramVersionID: treeB.Version.ID,
                    Subject: { ExistingSubjectID: scratch.SubjectID },
                    Contact: { FirstName: 'New', LastName: 'Contact', Email: rev.Email },
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(invited.Success, `InviteApplicant succeeded (${describe(invited)})`);

            const afterList = await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: revUser });
            Assert(afterList.Success && afterList.Output != null, 'GetMyAssignments succeeded after invite');
            Assert(
                !afterList.Output.Assignments.some((a) => UUIDsEqual(a.ReviewAssignmentID, assigned.Output!.ReviewAssignmentID)),
                'Assignment excluded from GetMyAssignments once reviewer becomes a subject contact',
            );

            let accessRefused = false;
            let accessMessage = '';
            try {
                await ReviewAccess.Application(scratch.ApplicationID, ctx.Provider, revUser);
            } catch (err: unknown) {
                accessRefused = true;
                accessMessage = err instanceof Error ? err.message : String(err);
            }
            Assert(accessRefused, 'ReviewAccess.Application refuses after reviewer becomes a contact');
            AssertEqual(accessMessage, NOT_FOUND_REASON, 'ReviewAccess answers Record not found.');

            const attest = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: revUser },
            );
            Assert(!attest.Success && attest.ResultCode === OPERATION_REFUSED, 'AttestNoConflict refused once conflicted');
            AssertEqual(attest.ErrorMessage, NOT_FOUND_REASON, 'AttestNoConflict answers Record not found.');
        },
    },
    {
        Id: 'cred-assign.5',
        Name: 'conflict check and insert are atomic under subject->application locks: assignment commits first or is refused when contact arrives first',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            CredentialingServices.Register({ Invitations: makeFixtureIssuer() });

            // Part A: AssignReviewer takes subject -> application locks and pauses at BeforeInsert;
            // InviteApplicant on the same subject must wait for the subject lock so AssignReviewer commits first.
            const treeA = await createScratchTree(ctx, world);
            const treeB = await createScratchTree(ctx, world);
            const scratchA = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: treeA,
            });
            const revA = await createScratchReviewer(ctx, world);

            let paused = false;
            let pausedResolve!: () => void;
            const pausedPromise = new Promise<void>((r) => (pausedResolve = r));
            let resumeResolve!: () => void;
            const resumePromise = new Promise<void>((r) => (resumeResolve = r));

            AssignSeams.Seams.BeforeInsert = async (appID, reviewerUserID) => {
                if (UUIDsEqual(appID, scratchA.ApplicationID) && UUIDsEqual(reviewerUserID, revA.UserID)) {
                    paused = true;
                    pausedResolve();
                    await Promise.race([resumePromise, delay(8000)]);
                }
            };

            const completionOrder: string[] = [];
            let inviteSettled = false;

            try {
                const results = await WithActors(ctx, 2, async (actors) => {
                    const assignPromise = new AssignReviewerOperation()
                        .Execute(
                            {
                                ApplicationID: scratchA.ApplicationID,
                                ReviewerUserID: revA.UserID,
                                SectionIDs: [treeA.Sections[0].Section.ID],
                                DueAt: null,
                            },
                            { provider: actors[0], user: world.StaffA },
                        )
                        .then((r) => {
                            completionOrder.push('assign');
                            return r;
                        });

                    await Promise.race([pausedPromise, assignPromise]);
                    if (!paused) {
                        const early = await assignPromise;
                        throw new Error(`AssignReviewer finished before BeforeInsert seam fired (${describe(early)})`);
                    }

                    const invitePromise = new InviteApplicantOperation()
                        .Execute(
                            {
                                ProgramVersionID: treeB.Version.ID,
                                Subject: { ExistingSubjectID: scratchA.SubjectID },
                                Contact: { FirstName: 'Race', LastName: 'One', Email: revA.Email },
                            },
                            { provider: actors[1], user: world.StaffA },
                        )
                        .then((r) => {
                            inviteSettled = true;
                            completionOrder.push('invite');
                            return r;
                        });

                    await delay(350);
                    Assert(!inviteSettled, 'InviteApplicant waits on the subject lock while AssignReviewer holds it');
                    const contactsWhilePaused = await CountRows(
                        ctx,
                        CredentialingEntity.SubjectContact,
                        `SubjectID = '${Quote(scratchA.SubjectID)}' AND UserID = '${Quote(revA.UserID)}'`,
                    );
                    AssertEqual(contactsWhilePaused, 0, 'No contact row exists while AssignReviewer is inside BeforeInsert');

                    resumeResolve();
                    return Promise.all([assignPromise, invitePromise]);
                });

                const [assignRes, inviteRes] = results;
                Assert(inviteRes.Success, `InviteApplicant eventually succeeded (${describe(inviteRes)})`);
                Assert(
                    (assignRes.Success && completionOrder[0] === 'assign') || !assignRes.Success,
                    'Invariant: AssignReviewer commits first OR is refused',
                );
                Assert(assignRes.Success && completionOrder[0] === 'assign', 'AssignReviewer committed before InviteApplicant');
            } finally {
                AssignSeams.Seams.BeforeInsert = undefined;
                AssignSeams.Seams.BeforeLock = undefined;
            }

            // Part B: If AssignReviewer pauses before acquiring locks and InviteApplicant commits the contact first,
            // AssignReviewer re-reads conflicts under the subject lock and is refused with zero assignment rows.
            const scratchB = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: treeA,
            });
            const revB = await createScratchReviewer(ctx, world);

            let beforeLockFired = false;
            let beforeLockPaused!: () => void;
            const beforeLockPromise = new Promise<void>((r) => (beforeLockPaused = r));
            let beforeLockResume!: () => void;
            const beforeLockResumePromise = new Promise<void>((r) => (beforeLockResume = r));

            AssignSeams.Seams.BeforeLock = async (appID, reviewerUserID) => {
                if (UUIDsEqual(appID, scratchB.ApplicationID) && UUIDsEqual(reviewerUserID, revB.UserID)) {
                    beforeLockFired = true;
                    beforeLockPaused();
                    await Promise.race([beforeLockResumePromise, delay(8000)]);
                }
            };

            try {
                const [assignResB, inviteResB] = await WithActors(ctx, 2, async (actors) => {
                    const assignPromise = new AssignReviewerOperation().Execute(
                        {
                            ApplicationID: scratchB.ApplicationID,
                            ReviewerUserID: revB.UserID,
                            SectionIDs: [treeA.Sections[0].Section.ID],
                            DueAt: null,
                        },
                        { provider: actors[0], user: world.StaffA },
                    );

                    await Promise.race([beforeLockPromise, assignPromise]);
                    if (!beforeLockFired) {
                        const early = await assignPromise;
                        throw new Error(`AssignReviewer finished before BeforeLock seam fired (${describe(early)})`);
                    }

                    const inv = await new InviteApplicantOperation().Execute(
                        {
                            ProgramVersionID: treeB.Version.ID,
                            Subject: { ExistingSubjectID: scratchB.SubjectID },
                            Contact: { FirstName: 'Race', LastName: 'Two', Email: revB.Email },
                        },
                        { provider: actors[1], user: world.StaffA },
                    );

                    beforeLockResume();
                    return [await assignPromise, inv] as const;
                });

                Assert(inviteResB.Success, `Second InviteApplicant succeeded (${describe(inviteResB)})`);
                Assert(!assignResB.Success && assignResB.ResultCode === OPERATION_REFUSED, 'AssignReviewer refused when contact committed first');
                AssertEqual(
                    assignResB.ErrorMessage,
                    'This reviewer is connected to the applicant and cannot review this application.',
                    'Exact conflict refusal sentence after re-read under lock',
                );
                const assignmentCountB = await CountRows(
                    ctx,
                    CredentialingEntity.ReviewAssignment,
                    `ApplicationID = '${Quote(scratchB.ApplicationID)}' AND ReviewerUserID = '${Quote(revB.UserID)}'`,
                );
                AssertEqual(assignmentCountB, 0, 'No assignment row exists alongside contact when contact won first');
            } finally {
                AssignSeams.Seams.BeforeLock = undefined;
                AssignSeams.Seams.BeforeInsert = undefined;
            }
        },
    },
    {
        Id: 'cred-assign.6',
        Name: 'refuses sections belonging to another version and empty section selections with the exact sentence',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const treeA = await createScratchTree(ctx, world);
            const treeOther = await createScratchTree(ctx, world);
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: treeA,
            });

            const wrongSection = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: world.Review.ReviewerA.ID,
                    SectionIDs: [treeOther.Sections[0].Section.ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!wrongSection.Success && wrongSection.ResultCode === OPERATION_REFUSED, 'Other version section refused');
            AssertEqual(wrongSection.ErrorMessage, 'Choose at least one section of this program.', 'Exact section refusal sentence');

            const emptySections = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: world.Review.ReviewerA.ID,
                    SectionIDs: [],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!emptySections.Success && emptySections.ResultCode === OPERATION_REFUSED, 'Empty section list refused');
            AssertEqual(emptySections.ErrorMessage, 'Choose at least one section of this program.', 'Exact empty section sentence');
        },
    },
    {
        Id: 'cred-assign.7',
        Name: 'refuses staff-b, applicant, and reviewer on staff assignment operations, and enforces caller-only standing on reviewer operations',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const appID = world.Review.InReviewApplicationID;
            const sectionID = world.Review.ReviewerASectionIDs[0];

            // staff-b gets Record not found.
            const staffBAssign = await new AssignReviewerOperation().Execute(
                { ApplicationID: appID, ReviewerUserID: world.Review.ReviewerB.ID, SectionIDs: [sectionID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBAssign.Success && staffBAssign.ResultCode === OPERATION_REFUSED, 'staff-b AssignReviewer refused');
            AssertEqual(staffBAssign.ErrorMessage, NOT_FOUND_REASON, 'staff-b gets Record not found.');

            const staffBWithdraw = await new WithdrawAssignmentOperation().Execute(
                { ReviewAssignmentID: world.Review.ReviewerAAssignmentID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBWithdraw.Success && staffBWithdraw.ResultCode === OPERATION_REFUSED, 'staff-b WithdrawAssignment refused');
            AssertEqual(staffBWithdraw.ErrorMessage, NOT_FOUND_REASON, 'staff-b withdraw gets Record not found.');

            // applicant-a and reviewer-a cannot call AssignReviewer or WithdrawAssignment.
            for (const caller of [world.ApplicantA, world.Review.ReviewerA]) {
                const resAssign = await new AssignReviewerOperation().Execute(
                    { ApplicationID: appID, ReviewerUserID: world.Review.ReviewerB.ID, SectionIDs: [sectionID], DueAt: null },
                    { provider: ctx.Provider, user: caller },
                );
                Assert(!resAssign.Success, `${caller.Email} refused AssignReviewer`);

                const resWithdraw = await new WithdrawAssignmentOperation().Execute(
                    { ReviewAssignmentID: world.Review.ReviewerAAssignmentID },
                    { provider: ctx.Provider, user: caller },
                );
                Assert(!resWithdraw.Success, `${caller.Email} refused WithdrawAssignment`);
            }

            // reviewer-b cannot attest or complete reviewer-a's assignment.
            const otherAttest = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: world.Review.ReviewerAAssignmentID },
                { provider: ctx.Provider, user: world.Review.ReviewerB },
            );
            Assert(!otherAttest.Success && otherAttest.ResultCode === OPERATION_REFUSED, 'reviewer-b refused AttestNoConflict on reviewer-a assignment');
            AssertEqual(otherAttest.ErrorMessage, NOT_FOUND_REASON, 'reviewer-b gets Record not found.');

            const otherComplete = await new CompleteAssignmentOperation().Execute(
                { ReviewAssignmentID: world.Review.ReviewerAAssignmentID },
                { provider: ctx.Provider, user: world.Review.ReviewerB },
            );
            Assert(!otherComplete.Success && otherComplete.ResultCode === OPERATION_REFUSED, 'reviewer-b refused CompleteAssignment on reviewer-a assignment');
            AssertEqual(otherComplete.ErrorMessage, NOT_FOUND_REASON, 'reviewer-b complete gets Record not found.');

            // staff-a and applicant-a cannot call reviewer operations.
            for (const caller of [world.StaffA, world.ApplicantA]) {
                const resList = await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: caller });
                Assert(!resList.Success, `${caller.Email} refused GetMyAssignments`);
            }
        },
    },
    {
        Id: 'cred-assign.8',
        Name: 'GetMyAssignments exposes nothing of another reviewer, computes section progress/unread messages/cycle count in one batch after the two narrow reads of the conflict rule, and GetPipeline returns null medians when unmeasured',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: true });
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
            });
            const rev1 = await createScratchReviewer(ctx, world);
            const rev2 = await createScratchReviewer(ctx, world);
            const { LoadUserInfo } = await import('../wire.js');
            const rev1User = await LoadUserInfo(ctx, rev1.Email);
            const rev2User = await LoadUserInfo(ctx, rev2.Email);

            const sec1ID = tree.Sections[0].Section.ID;
            const std1ID = tree.Sections[0].Standards[0].ID;
            const std2ID = tree.Sections[0].Standards[1].ID;

            const assign1 = await new AssignReviewerOperation().Execute(
                { ApplicationID: scratch.ApplicationID, ReviewerUserID: rev1.UserID, SectionIDs: [sec1ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            const assign2 = await new AssignReviewerOperation().Execute(
                { ApplicationID: scratch.ApplicationID, ReviewerUserID: rev2.UserID, SectionIDs: [sec1ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(assign1.Success && assign1.Output != null && assign2.Success && assign2.Output != null, 'Both reviewers assigned');

            // Seed two Agent observations on section 1, one reaction by rev1, and two Internal messages (one by rev2, one by rev1).
            const system = SystemUser.Get('Seeding observations, reaction, and internal messages for GetMyAssignments check');
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const obs1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                    CredentialingEntity.ReviewObservation,
                    system,
                );
                obs1.NewRecord();
                obs1.ApplicationID = scratch.ApplicationID;
                obs1.SubjectID = scratch.SubjectID;
                obs1.StandardID = std1ID;
                obs1.AuthorType = 'Agent';
                obs1.AgentName = 'Standards Reviewer';
                obs1.ObservationType = 'Finding';
                obs1.Severity = 'Medium';
                obs1.Body = 'Finding one.';
                obs1.Lane = 'Internal';
                await scope.Save(obs1);

                const obs2 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewObservationEntity>(
                    CredentialingEntity.ReviewObservation,
                    system,
                );
                obs2.NewRecord();
                obs2.ApplicationID = scratch.ApplicationID;
                obs2.SubjectID = scratch.SubjectID;
                obs2.StandardID = std2ID;
                obs2.AuthorType = 'Agent';
                obs2.AgentName = 'Standards Reviewer';
                obs2.ObservationType = 'Comment';
                obs2.Severity = 'Low';
                obs2.Body = 'Finding two.';
                obs2.Lane = 'Internal';
                await scope.Save(obs2);

                const react1 = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingObservationReactionEntity>(
                    CredentialingEntity.ObservationReaction,
                    system,
                );
                react1.NewRecord();
                react1.ReviewObservationID = obs1.ID;
                react1.SubjectID = scratch.SubjectID;
                react1.ReviewerUserID = rev1.UserID;
                react1.Reaction = 'Agree';
                react1.IsCurrent = true;
                await scope.Save(react1);

                const msgOther = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewMessageEntity>(
                    CredentialingEntity.ReviewMessage,
                    system,
                );
                msgOther.NewRecord();
                msgOther.ApplicationID = scratch.ApplicationID;
                msgOther.SubjectID = scratch.SubjectID;
                msgOther.AuthorType = 'Reviewer';
                msgOther.AuthorUserID = rev2.UserID;
                msgOther.Lane = 'Internal';
                msgOther.Channel = 'Everyone';
                msgOther.Body = 'Note from reviewer 2';
                await scope.Save(msgOther);

                const msgSelf = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewMessageEntity>(
                    CredentialingEntity.ReviewMessage,
                    system,
                );
                msgSelf.NewRecord();
                msgSelf.ApplicationID = scratch.ApplicationID;
                msgSelf.SubjectID = scratch.SubjectID;
                msgSelf.AuthorType = 'Reviewer';
                msgSelf.AuthorUserID = rev1.UserID;
                msgSelf.Lane = 'Internal';
                msgSelf.Channel = 'Everyone';
                msgSelf.Body = 'Note from self';
                await scope.Save(msgSelf);
            });

            // Count round trips on GetMyAssignments: the list is one RunViews batch. Before it, the relationship-conflict
            // rule makes its own narrow reads (the reviewer's subjects, then those subjects' parties), each needing the last.
            const provider = ctx.Provider;
            if (!(provider instanceof GenericDatabaseProvider)) {
                throw new Error('server transport provider is not GenericDatabaseProvider');
            }
            const origRunView = provider.RunView;
            const origRunViews = provider.RunViews;
            let batches = 0;
            const singleReads: string[] = [];
            const calls: string[] = [];
            provider.RunView = ((...args: Parameters<GenericDatabaseProvider['RunView']>) => {
                singleReads.push(args[0].EntityName ?? args[0].ViewName ?? args[0].ViewID ?? '?');
                calls.push(`RunView ${args[0].EntityName ?? args[0].ViewName ?? args[0].ViewID ?? '?'}`);
                return origRunView.apply(provider, args);
            }) as GenericDatabaseProvider['RunView'];
            provider.RunViews = ((...args: Parameters<GenericDatabaseProvider['RunViews']>) => {
                batches++;
                calls.push(`RunViews [${args[0].map((p) => p.EntityName ?? p.ViewName ?? '?').join(', ')}]`);
                return origRunViews.apply(provider, args);
            }) as GenericDatabaseProvider['RunViews'];

            let myOut;
            try {
                myOut = await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: rev1User });
            } finally {
                provider.RunView = origRunView;
                provider.RunViews = origRunViews;
            }
            Assert(myOut.Success && myOut.Output != null, `GetMyAssignments succeeded (${describe(myOut)})`);
            Assert(batches <= 1, `GetMyAssignments ran in ${batches} batch(es) (limit 1): ${calls.join('; ')}`);
            const conflictRuleReads: readonly string[] = [CredentialingEntity.ReviewAssignment, CredentialingEntity.Subject];
            const otherReads = singleReads.filter((name) => !conflictRuleReads.includes(name));
            Assert(
                singleReads.length <= conflictRuleReads.length && otherReads.length === 0,
                `GetMyAssignments made single reads beyond the conflict rule's two: ${calls.join('; ')}`,
            );

            const card = myOut.Output.Assignments.find((a) => UUIDsEqual(a.ReviewAssignmentID, assign1.Output!.ReviewAssignmentID));
            Assert(card != null, 'rev1 sees own assignment');
            AssertEqual(card.Sections[0].StandardCount, 2, 'Section standard count is 2');
            AssertEqual(card.Sections[0].ReactedCount, 1, 'ReactedCount is 1');
            AssertEqual(card.Sections[0].AwaitingReaction, 1, 'AwaitingReaction is 1');
            AssertEqual(card.InternalMessagesSinceLastVisit, 1, 'Counts internal message from other author, excludes self');
            AssertEqual(myOut.Output.ReactionsThisCycle, 1, 'ReactionsThisCycle is 1');

            // Anonymity scan against rev2 and world ReviewerB.
            const hits = LeaksIn(myOut.Output, [
                rev2.Name,
                rev2.Email,
                rev2.UserID,
                world.Review.ReviewerB.Name,
                world.Review.ReviewerB.Email,
                world.Review.ReviewerB.ID,
                rev2User.Name,
            ]);
            AssertEqual(hits.length, 0, `Anonymity scan found no forbidden reviewer strings: ${hits.join('; ')}`);

            // Also verify GetPipeline returns null medians on an organization with no decided applications:
            // a scratch organization of its own (a world organization accumulates the decisions other checks record).
            const medianTag = randomUUID().replace(/-/g, '').slice(0, 8);
            const medianStaff = await EnsureUser(ctx, `assign.median.${medianTag}@example.test`, `AssignMedian${medianTag}`, [STAFF_ROLE], 'Staff');
            const medianOrg = await new CreateOrganizationOperation().Execute(
                { Name: `Assign Median Org ${medianTag}`, FirstStaffEmail: medianStaff.Email },
                { provider: ctx.Provider, user: world.Admin },
            );
            Assert(medianOrg.Success && medianOrg.Output != null, `CreateOrganization succeeded (${describe(medianOrg)})`);
            const pipeRes = await new GetPipelineOperation().Execute(
                { AccreditingOrganizationID: medianOrg.Output.AccreditingOrganizationID, Page: 1 },
                { provider: ctx.Provider, user: medianStaff },
            );
            Assert(pipeRes.Success && pipeRes.Output != null, `GetPipeline for the scratch organization succeeded (${describe(pipeRes)})`);
            AssertEqual(pipeRes.Output.Kpis.MedianCycleDays, null, 'MedianCycleDays is null when no application has been decided');
            AssertEqual(pipeRes.Output.Kpis.MedianCycleDaysPriorYear, null, 'MedianCycleDaysPriorYear is null when no application was decided prior year');
        },
    },
    {
        Id: 'cred-assign.9',
        Name: 'CompleteAssignment marks assignment Complete, after which AssignmentRules.CanPost and repeated CompleteAssignment refuse',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world);
            const scratch = await createScratchApplication(ctx, {
                AccreditingOrganizationID: world.OrgA.ID,
                Tree: tree,
            });
            const rev = await createScratchReviewer(ctx, world);
            const { LoadUserInfo } = await import('../wire.js');
            const revUser = await LoadUserInfo(ctx, rev.Email);

            const assigned = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    ReviewerUserID: rev.UserID,
                    SectionIDs: [tree.Sections[0].Section.ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(assigned.Success && assigned.Output != null, `AssignReviewer succeeded (${describe(assigned)})`);

            const attested = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: revUser },
            );
            Assert(attested.Success, `AttestNoConflict succeeded (${describe(attested)})`);

            const completed = await new CompleteAssignmentOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: revUser },
            );
            Assert(completed.Success && completed.Output != null, `CompleteAssignment succeeded (${describe(completed)})`);
            AssertEqual(completed.Output.Status, 'Complete', 'Status becomes Complete');

            const postCheck = AssignmentRules.CanPost({ Status: completed.Output.Status });
            Assert(!postCheck.Allowed, 'AssignmentRules.CanPost refuses Complete assignment');
            AssertEqual(
                'Reason' in postCheck ? postCheck.Reason : '',
                'Your review of this application is complete.',
                'Exact CanPost refusal sentence',
            );

            const repeatComplete = await new CompleteAssignmentOperation().Execute(
                { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: revUser },
            );
            Assert(!repeatComplete.Success && repeatComplete.ResultCode === OPERATION_REFUSED, 'Repeated CompleteAssignment refused');
            AssertEqual(repeatComplete.ErrorMessage, 'Your review of this application is complete.', 'Exact complete refusal sentence');
        },
    },
    {
        Id: 'cred-assign.10',
        Name: 'AssignReviewer refuses a reviewer employed by the subject (or parent/child org) with the conflict sentence, and the same user cannot hold committee standing on that application',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world);
            const hex = runHex();
            const system = SystemUser.Get('Creating Common orgs and relationships for conflict check');
            const commonOrgsEntity = ctx.Provider.EntityByName('MJ_BizApps_Common: Organizations');
            Assert(commonOrgsEntity != null, 'MJ_BizApps_Common: Organizations entity is registered');

            const parentOrg = await ctx.Provider.GetEntityObject<mjBizAppsCommonOrganizationEntity>(
                'MJ_BizApps_Common: Organizations',
                ctx.User,
            );
            parentOrg.NewRecord();
            parentOrg.Name = `Conflict Parent Org ${hex}`;
            await RequireSave(parentOrg, 'creating parent Common organization');

            const subjectOrg = await ctx.Provider.GetEntityObject<mjBizAppsCommonOrganizationEntity>(
                'MJ_BizApps_Common: Organizations',
                ctx.User,
            );
            subjectOrg.NewRecord();
            subjectOrg.Name = `Conflict Subject Org ${hex}`;
            subjectOrg.ParentID = parentOrg.ID;
            await RequireSave(subjectOrg, 'creating subject Common organization');

            const childOrg = await ctx.Provider.GetEntityObject<mjBizAppsCommonOrganizationEntity>(
                'MJ_BizApps_Common: Organizations',
                ctx.User,
            );
            childOrg.NewRecord();
            childOrg.Name = `Conflict Child Org ${hex}`;
            childOrg.ParentID = subjectOrg.ID;
            await RequireSave(childOrg, 'creating child Common organization');

            const contactUser = await EnsureUser(
                ctx,
                `conflict.contact.${hex}@example.test`,
                `ConflictContact${hex}`,
                [APPLICANT_ROLE],
                'Conflict',
            );
            const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subject = await ctx.Provider.GetEntityObject<SubjectEntity>(CredentialingEntity.Subject, system);
                subject.NewRecord();
                subject.AccreditingOrganizationID = world.OrgA.ID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = `Conflict Org Subject ${hex}`;
                subject.PrimaryEmail = `conflict.org.${hex}@example.test`;
                subject.Status = 'Active';
                subject.PartyEntityID = commonOrgsEntity.ID;
                subject.PartyRecordID = subjectOrg.ID;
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
                app.ProgramVersionID = tree.Version.ID;
                app.Status = 'In Review';
                app.IsHistorical = false;
                app.SubmittedAt = new Date('2026-11-01T00:00:00Z');
                app.SubmittedByUserID = contactUser.ID;
                app.StageEnteredAt = new Date('2026-11-01T00:00:00Z');
                await scope.Save(app);

                for (const section of tree.Sections) {
                    for (const std of section.Standards) {
                        const resp = await ctx.Provider.GetEntityObject<StandardResponseEntity>(
                            CredentialingEntity.StandardResponse,
                            system,
                        );
                        resp.NewRecord();
                        resp.ApplicationID = app.ID;
                        resp.StandardID = std.ID;
                        resp.SubjectID = subject.ID;
                        resp.Status = 'Confirmed';
                        resp.AuthorType = 'Human';
                        resp.ResponseText = 'Confirmed answer.';
                        resp.SelfAssessment = 'Met';
                        resp.ConfirmedByUserID = contactUser.ID;
                        resp.ConfirmedAt = new Date('2026-11-01T00:00:00Z');
                        await scope.Save(resp);
                    }
                }

                return { SubjectID: subject.ID, ApplicationID: app.ID };
            });

            // Reviewer + Committee member user (same user tested for both gates), plus an unconflicted committee control.
            const conflictedActor = await createScratchReviewer(ctx, world);
            await EnsureUserRole(ctx, conflictedActor.UserID, CREDENTIALING_COMMITTEE_ROLE);
            const conflictedUser = await LoadUserInfo(ctx, conflictedActor.Email);
            await EnsureCommitteeMembership(ctx, conflictedUser, world.CommitteeA);
            const conflictedPersonID = await PersonUserLink.PersonIDForUser(conflictedUser.ID, ctx.Provider, system);
            Assert(conflictedPersonID != null, 'conflicted actor has a linked Common person');

            const controlUser = await EnsureUser(
                ctx,
                `conflict.ctrl.${hex}@example.test`,
                `Ctrl${hex}`,
                [CREDENTIALING_COMMITTEE_ROLE],
                'Committee',
            );
            await EnsureCommitteeMembership(ctx, controlUser, world.CommitteeA);

            const relTypes = await FindRows<{ ID: string; Name: string }>(
                ctx,
                'MJ_BizApps_Common: Relationship Types',
                `Name IN ('Employee', 'Board Member', 'Consultant', 'Member', 'Customer')`,
                ['ID', 'Name'],
            );
            const typeByName = new Map(relTypes.map((r) => [r.Name, r.ID]));
            const employeeTypeID = typeByName.get('Employee');
            const boardTypeID = typeByName.get('Board Member');
            const consultantTypeID = typeByName.get('Consultant');
            const memberTypeID = typeByName.get('Member');
            Assert(
                employeeTypeID != null && boardTypeID != null && consultantTypeID != null && memberTypeID != null,
                'Common relationship types Employee, Board Member, Consultant, Member exist',
            );

            // Non-conflicting Member relationship and Ended Employee relationship do not create a conflict.
            const memberRel = await ctx.Provider.GetEntityObject<mjBizAppsCommonRelationshipEntity>(
                'MJ_BizApps_Common: Relationships',
                ctx.User,
            );
            memberRel.NewRecord();
            memberRel.RelationshipTypeID = memberTypeID;
            memberRel.FromPersonID = conflictedPersonID;
            memberRel.ToOrganizationID = subjectOrg.ID;
            memberRel.Status = 'Active';
            await RequireSave(memberRel, 'creating Member relationship');

            const endedRel = await ctx.Provider.GetEntityObject<mjBizAppsCommonRelationshipEntity>(
                'MJ_BizApps_Common: Relationships',
                ctx.User,
            );
            endedRel.NewRecord();
            endedRel.RelationshipTypeID = employeeTypeID;
            endedRel.FromPersonID = conflictedPersonID;
            endedRel.ToOrganizationID = subjectOrg.ID;
            endedRel.Status = 'Ended';
            await RequireSave(endedRel, 'creating Ended Employee relationship');

            const beforeConflicted = await ReviewAccess.ConflictedUserIDs(created.SubjectID, ctx.Provider);
            Assert(
                !beforeConflicted.has(conflictedUser.ID.toLowerCase()),
                'Member and Ended Employee relationships are not conflicted',
            );

            // Active Employee relationship on subjectOrg creates conflict.
            const empRel = await ctx.Provider.GetEntityObject<mjBizAppsCommonRelationshipEntity>(
                'MJ_BizApps_Common: Relationships',
                ctx.User,
            );
            empRel.NewRecord();
            empRel.RelationshipTypeID = employeeTypeID;
            empRel.FromPersonID = conflictedPersonID;
            empRel.ToOrganizationID = subjectOrg.ID;
            empRel.Status = 'Active';
            await RequireSave(empRel, 'creating Active Employee relationship');

            const assignRes = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: created.ApplicationID,
                    ReviewerUserID: conflictedUser.ID,
                    SectionIDs: [tree.Sections[0].Section.ID],
                    DueAt: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!assignRes.Success && assignRes.ResultCode === OPERATION_REFUSED, 'AssignReviewer refuses employee of subject');
            AssertEqual(
                assignRes.ErrorMessage,
                'This reviewer is connected to the applicant and cannot review this application.',
                'AssignReviewer returns the existing conflict sentence for employee',
            );
            const assignmentRows = await CountRows(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ApplicationID = '${Quote(created.ApplicationID)}' AND ReviewerUserID = '${Quote(conflictedUser.ID)}'`,
            );
            AssertEqual(assignmentRows, 0, 'No ReviewAssignment row written for employed reviewer');

            // Advance application to Committee; control member holds Committee standing, employed user does not.
            const advanced = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: created.ApplicationID, ExpectedStatus: 'In Review', To: 'Committee', Note: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(advanced.Success, `AdvanceApplication to Committee succeeded (${describe(advanced)})`);

            const controlAccess = await ReviewAccess.Application(created.ApplicationID, ctx.Provider, controlUser);
            Assert(
                controlAccess.Standings.some((s) => s.Audience === 'Committee'),
                'non-conflicted committee member holds Committee standing on the application',
            );

            let committeeRefused = false;
            let committeeErr = '';
            try {
                await ReviewAccess.Application(created.ApplicationID, ctx.Provider, conflictedUser);
            } catch (err: unknown) {
                committeeRefused = true;
                committeeErr = err instanceof Error ? err.message : String(err);
            }
            Assert(committeeRefused, 'employed user cannot hold committee standing on that application');
            AssertEqual(committeeErr, NOT_FOUND_REASON, 'employed committee member gets Record not found.');

            const objRes = await new RaiseObjectionOperation().Execute(
                { ApplicationID: created.ApplicationID, Note: 'Conflict probe objection.' },
                { provider: ctx.Provider, user: conflictedUser },
            );
            Assert(!objRes.Success && objRes.ResultCode === OPERATION_REFUSED, 'employed user refused RaiseObjection');
            AssertEqual(objRes.ErrorMessage, NOT_FOUND_REASON, 'RaiseObjection returns Record not found.');

            // End Employee, test Board Member on parentOrg and Consultant on childOrg.
            empRel.Status = 'Ended';
            await RequireSave(empRel, 'ending Employee relationship');
            const afterEndConflicted = await ReviewAccess.ConflictedUserIDs(created.SubjectID, ctx.Provider);
            Assert(!afterEndConflicted.has(conflictedUser.ID.toLowerCase()), 'Ended Employee removes conflict');

            const boardRel = await ctx.Provider.GetEntityObject<mjBizAppsCommonRelationshipEntity>(
                'MJ_BizApps_Common: Relationships',
                ctx.User,
            );
            boardRel.NewRecord();
            boardRel.RelationshipTypeID = boardTypeID;
            boardRel.FromPersonID = conflictedPersonID;
            boardRel.ToOrganizationID = parentOrg.ID;
            boardRel.Status = 'Active';
            await RequireSave(boardRel, 'creating Board Member relationship on parentOrg');

            const parentBoardConflicted = await ReviewAccess.ConflictedUserIDs(created.SubjectID, ctx.Provider);
            Assert(
                parentBoardConflicted.has(conflictedUser.ID.toLowerCase()),
                'Board Member of parent organization is conflicted',
            );

            boardRel.Status = 'Ended';
            await RequireSave(boardRel, 'ending Board Member relationship');

            const consultantRel = await ctx.Provider.GetEntityObject<mjBizAppsCommonRelationshipEntity>(
                'MJ_BizApps_Common: Relationships',
                ctx.User,
            );
            consultantRel.NewRecord();
            consultantRel.RelationshipTypeID = consultantTypeID;
            consultantRel.FromPersonID = conflictedPersonID;
            consultantRel.ToOrganizationID = childOrg.ID;
            consultantRel.Status = 'Active';
            await RequireSave(consultantRel, 'creating Consultant relationship on childOrg');

            const childConsultConflicted = await ReviewAccess.ConflictedUserIDs(created.SubjectID, ctx.Provider);
            Assert(
                childConsultConflicted.has(conflictedUser.ID.toLowerCase()),
                'Consultant of child organization is conflicted',
            );
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
