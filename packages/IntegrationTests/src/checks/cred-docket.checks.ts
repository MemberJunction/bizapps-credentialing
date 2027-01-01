/**
 * `cred-docket` — server-transport checks for review plan Task 12 (`CRD-26 - Docket`):
 * Committee Docket listing, passive approval window (`CommitteeWindow.AdvanceDue`), objections
 * (`RaiseObjection`, `ResolveObjection`), staff notification on objection, concurrency between
 * the sweep and an objection or two sweeps, interruption recovery, and summary anonymity.
 *
 * Every check creates scratch programs, subjects, committee members, signatories, and reviewers; no
 * world persona is attached to scratch data.
 */
import { randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { CompositeKey } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AssignReviewerOperation,
    AttestNoConflictOperation,
    CompleteAssignmentOperation,
    CREDENTIALING_COMMITTEE_ROLE,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    GetDocketOperation,
    GetDocketSummaryOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PostMessageOperation,
    PostObservationOperation,
    RaiseObjectionOperation,
    ResolveObjectionOperation,
} from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    CommitteeWindow,
    CredentialingServices,
    DecisionMoves,
    OperationSupport,
    OperationWrite,
    SystemUser,
    type ExternalCredentialingRole,
    type InvitationIssuer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCommitteeObjectionEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingRecommendationEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingReviewRunEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { EnsureCommitteeMembership } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';
import { LeaksIn } from './anonymity.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type ObjectionEntity = mjBizAppsCredentialingCommitteeObjectionEntity;

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const DAY_MS = 86_400_000;

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(r: RemoteOpResult<T>): string {
    return `${r.Success ? 'Success' : 'Failure'} ${r.ResultCode ?? ''}: ${r.ErrorMessage ?? ''}`;
}

function system(): UserInfo {
    return SystemUser.Get('cred-docket checks');
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

function expectOk<T>(r: RemoteOpResult<T>, label: string): T {
    Assert(r.Success && r.Output != null, `${label} (${describe(r)})`);
    return r.Output;
}

function expectRefused<T>(r: RemoteOpResult<T>, sentence: string, label: string): void {
    Assert(!r.Success, `${label}: refused (${describe(r)})`);
    AssertEqual(r.ResultCode, OPERATION_REFUSED, `${label}: refusal code`);
    Assert((r.ErrorMessage ?? '').includes(sentence), `${label}: "${sentence}" (got "${r.ErrorMessage ?? ''}")`);
}

function fixtureIssuer(): InvitationIssuer {
    const link = (email: string) => ({
        EmailSent: false,
        InvitationUrl: `https://example.test/magic-link/redeem?token=docket_${encodeURIComponent(email)}`,
        ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000),
    });
    return {
        IssueApplicantLink: async (email: string) => link(email),
        IssueRoleLink: async (email: string, _role: ExternalCredentialingRole) => link(email),
    };
}

interface ScratchProgramOptions {
    RequiresExecutiveApproval?: boolean;
    CommitteeID?: string;
    OrgID?: string;
}

async function scratchProgram(ctx: IntegrationCheckContext, world: CredentialingWorld, opts: ScratchProgramOptions = {}): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: opts.OrgID ?? world.OrgA.ID,
            Program: {
                Name: `Docket Program ${h}`,
                ProgramType: 'Recognition',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `DK${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: opts.CommitteeID ?? world.CommitteeA.ID,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        { Code: '1.1', Statement: `Docket standard 1.1 (${h}).`, ResponseType: 'Narrative', Sequence: 1 },
                        { Code: '1.2', Statement: `Docket standard 1.2 (${h}).`, ResponseType: 'Narrative', Sequence: 2 },
                    ],
                },
            ],
            DocumentRequirements: [{ Name: 'Policy Document', Sequence: 1 }],
        },
        ctx.User,
    );
    if (tree.Version.Status === 'Draft') {
        tree.Version.RequiresExecutiveApproval = opts.RequiresExecutiveApproval ?? true;
        tree.Version.PassiveApprovalWindowDays = 7;
        tree.Version.AgentObservationsVisibleToReviewers = true;
        tree.Version.Status = 'Active';
        await RequireSave(tree.Version, 'activating docket check version');
    }
    return tree;
}

interface ScratchSubjectApp {
    SubjectID: string;
    SubjectName: string;
    ApplicationID: string;
    Applicant: UserInfo;
}

async function scratchApplication(
    ctx: IntegrationCheckContext,
    tree: ProgramTree,
    orgID: string,
    status: ApplicationEntity['Status'],
    closesAt: Date | null,
    extraContacts: readonly UserInfo[] = [],
): Promise<ScratchSubjectApp> {
    const h = hex();
    const applicant = await EnsureUser(ctx, `docket.app.${h}@example.test`, `App${h}`, [APPLICANT_ROLE], 'Docket');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = 'Docket';
    person.LastName = `Subject${h}`;
    person.Email = `docket.org.${h}@example.test`;
    await RequireSave(person, 'docket scratch person');
    const sys = system();
    const subjectName = `Docket Subject ${h}`;

    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
        subject.AccreditingOrganizationID = orgID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = subjectName;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const primary = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
        primary.SubjectID = subject.ID;
        primary.UserID = applicant.ID;
        primary.ContactRole = 'Primary';
        primary.InvitedByUserID = sys.ID;
        primary.LastInvitedAt = new Date();
        await scope.Save(primary);

        for (const extra of extraContacts) {
            const c = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
            c.SubjectID = subject.ID;
            c.UserID = extra.ID;
            c.ContactRole = 'Staff';
            c.InvitedByUserID = sys.ID;
            c.LastInvitedAt = new Date();
            await scope.Save(c);
        }

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = status;
        app.IsHistorical = false;
        app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
        app.SubmittedByUserID = applicant.ID;
        app.StageEnteredAt = new Date();
        app.CommitteeWindowClosesAt = closesAt;
        await scope.Save(app);

        for (const std of tree.Sections.flatMap((s) => s.Standards)) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
            resp.ApplicationID = app.ID;
            resp.StandardID = std.ID;
            resp.SubjectID = subject.ID;
            resp.ResponseText = `Confirmed response for ${std.Code}`;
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
        SubjectName: subjectName,
        ApplicationID: created.ApplicationID,
        Applicant: await LoadUserInfo(ctx, applicant.Email),
    };
}

async function scratchCommitteeMember(
    ctx: IntegrationCheckContext,
    committee: { ID: string; Name: string },
    tag: string,
): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `docket.cm.${tag}.${h}@example.test`, `Member${h}`, [CREDENTIALING_COMMITTEE_ROLE], `Committee${tag}`);
    await EnsureCommitteeMembership(ctx, user, committee);
    return LoadUserInfo(ctx, user.Email);
}

async function scratchSignatory(ctx: IntegrationCheckContext, orgID: string, tag: string): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `docket.sig.${tag}.${h}@example.test`, `Signer${h}`, [CREDENTIALING_COMMITTEE_ROLE], `Signatory${tag}`);
    const sys = system();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const sig = await newRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(ctx, CredentialingEntity.OrganizationSignatory, sys);
        sig.AccreditingOrganizationID = orgID;
        sig.UserID = user.ID;
        sig.Title = 'Executive Director';
        sig.IsActive = true;
        await scope.Save(sig);
    });
    return LoadUserInfo(ctx, user.Email);
}

async function scratchReviewer(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<UserInfo> {
    const h = hex();
    const email = `docket.rev.${h}@example.test`;
    CredentialingServices.Register({ Invitations: fixtureIssuer() });
    expectOk(
        await new InviteReviewerOperation().Execute(
            { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Docket', LastName: `Reviewer${h}` },
            { provider: ctx.Provider, user: world.StaffA },
        ),
        'invite scratch reviewer',
    );
    return LoadUserInfo(ctx, email);
}

async function writeDecision(
    ctx: IntegrationCheckContext,
    applicationID: string,
    subjectID: string,
    status: DecisionEntity['Status'],
    outcome: DecisionEntity['Outcome'] = 'Approved',
    letterText: string | null = 'Draft decision letter body.',
): Promise<string> {
    const sys = system();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        await AuthoringLock.ForSubject(subjectID, ctx.Provider, sys);
        await AuthoringLock.ForApplication(applicationID, ctx.Provider, sys);
        const decision = await newRecord<DecisionEntity>(ctx, CredentialingEntity.Decision, sys);
        decision.ApplicationID = applicationID;
        decision.SubjectID = subjectID;
        decision.Outcome = outcome;
        decision.LetterText = letterText;
        decision.EffectiveDate = new Date();
        decision.Status = status;
        await scope.Save(decision);
        return decision.ID;
    });
}

async function setDecisionStatus(ctx: IntegrationCheckContext, decisionID: string, status: DecisionEntity['Status']): Promise<void> {
    const sys = system();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const decision = await ctx.Provider.GetEntityObject<DecisionEntity>(CredentialingEntity.Decision, sys);
        Assert(await decision.InnerLoad(CompositeKey.FromID(decisionID)), 'load decision');
        decision.Status = status;
        await scope.Save(decision);
    });
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-docket.1',
        Name: 'docket lists only the caller committee and signatory org applications at committee stages; other committee and conflicted members see none',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const treeA = await scratchProgram(ctx, world, { CommitteeID: world.CommitteeA.ID, OrgID: world.OrgA.ID });
            const treeB = await scratchProgram(ctx, world, { CommitteeID: world.CommitteeB.ID, OrgID: world.OrgB.ID });

            const memberA = await scratchCommitteeMember(ctx, world.CommitteeA, 'A');
            const memberB = await scratchCommitteeMember(ctx, world.CommitteeB, 'B');
            const conflictedA = await scratchCommitteeMember(ctx, world.CommitteeA, 'Conflicted');
            const signatoryA = await scratchSignatory(ctx, world.OrgA.ID, 'A');

            const closesAt = new Date(Date.now() + 3 * DAY_MS);
            const appCommittee = await scratchApplication(ctx, treeA, world.OrgA.ID, 'Committee', closesAt, [conflictedA]);
            const appInReview = await scratchApplication(ctx, treeA, world.OrgA.ID, 'In Review', null);
            const appExec = await scratchApplication(ctx, treeA, world.OrgA.ID, 'Executive Sign-Off', new Date(Date.now() - DAY_MS));
            await writeDecision(ctx, appExec.ApplicationID, appExec.SubjectID, 'With Executive');
            const appOrgB = await scratchApplication(ctx, treeB, world.OrgB.ID, 'Committee', closesAt);

            const docketA = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: memberA }), 'committee member A docket');
            const rowCommittee = docketA.Applications.find((r) => UUIDsEqual(r.ApplicationID, appCommittee.ApplicationID));
            const rowExec = docketA.Applications.find((r) => UUIDsEqual(r.ApplicationID, appExec.ApplicationID));
            Assert(rowCommittee != null, 'member A sees the Committee application');
            Assert(rowExec != null, 'member A sees the Executive Sign-Off application');
            Assert(!docketA.Applications.some((r) => UUIDsEqual(r.ApplicationID, appInReview.ApplicationID)), 'In Review application is absent');
            Assert(!docketA.Applications.some((r) => UUIDsEqual(r.ApplicationID, appOrgB.ApplicationID)), 'Org B committee application is absent');
            Assert(rowCommittee.WindowSentence.startsWith('No action is needed. This application advances when the window closes on '), `open window sentence (got "${rowCommittee.WindowSentence}")`);
            AssertEqual(rowCommittee.AwaitingMySignature, false, 'committee member is not awaiting signature');
            AssertEqual(rowExec.AwaitingMySignature, false, 'committee member who is not signatory has AwaitingMySignature false');

            const docketB = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: memberB }), 'committee member B docket');
            Assert(!docketB.Applications.some((r) => UUIDsEqual(r.ApplicationID, appCommittee.ApplicationID)), 'member of another committee sees none of Org A');
            Assert(docketB.Applications.some((r) => UUIDsEqual(r.ApplicationID, appOrgB.ApplicationID)), 'member B sees Org B application');

            const docketConflicted = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: conflictedA }), 'conflicted member docket');
            Assert(!docketConflicted.Applications.some((r) => UUIDsEqual(r.ApplicationID, appCommittee.ApplicationID)), 'conflicted member does not see conflicted subject application');

            const docketSig = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: signatoryA }), 'signatory A docket');
            const sigExec = docketSig.Applications.find((r) => UUIDsEqual(r.ApplicationID, appExec.ApplicationID));
            const sigComm = docketSig.Applications.find((r) => UUIDsEqual(r.ApplicationID, appCommittee.ApplicationID));
            Assert(sigExec != null && sigExec.AwaitingMySignature === true, 'signatory sees AwaitingMySignature = true on With Executive app');
            Assert(sigComm != null && sigComm.AwaitingMySignature === false, 'signatory sees AwaitingMySignature = false on Committee app');

            const docketApplicant = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: appCommittee.Applicant }), 'applicant docket');
            AssertEqual(docketApplicant.Applications.length, 0, 'applicant sees empty docket');
        },
    },
    {
        Id: 'cred-docket.2',
        Name: 'raising and resolving objections: note required, non-committee refused identically to random UUID, staff notification queued and resolved by staff',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world);
            const memberA = await scratchCommitteeMember(ctx, world.CommitteeA, 'ObjA');
            const memberB = await scratchCommitteeMember(ctx, world.CommitteeB, 'ObjB');
            const conflicted = await scratchCommitteeMember(ctx, world.CommitteeA, 'ObjConf');
            const signatory = await scratchSignatory(ctx, world.OrgA.ID, 'ObjSig');

            const closesAt = new Date(Date.now() + 2 * DAY_MS);
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', closesAt, [conflicted]);

            // Blank note refused
            expectRefused(
                await new RaiseObjectionOperation().Execute({ ApplicationID: app.ApplicationID, Note: '   ' }, { provider: ctx.Provider, user: memberA }),
                'Explain the objection.',
                'blank note refused',
            );

            // Non-committee callers refused as Record not found., identical to random UUID
            const randomErr = (await new RaiseObjectionOperation().Execute({ ApplicationID: randomUUID(), Note: 'No' }, { provider: ctx.Provider, user: memberA })).ErrorMessage;
            for (const [label, caller] of [
                ['other committee member', memberB],
                ['conflicted member', conflicted],
                ['non-committee signatory', signatory],
                ['staff', world.StaffA],
                ['applicant', app.Applicant],
            ] as const) {
                const res = await new RaiseObjectionOperation().Execute({ ApplicationID: app.ApplicationID, Note: 'Unauthorized' }, { provider: ctx.Provider, user: caller });
                expectRefused(res, NOT_FOUND_REASON, label);
                AssertEqual(res.ErrorMessage, randomErr, `${label} identical to random UUID`);
            }

            // Valid objection
            const raised = expectOk(
                await new RaiseObjectionOperation().Execute({ ApplicationID: app.ApplicationID, Note: 'Board minutes missing.' }, { provider: ctx.Provider, user: memberA }),
                'raise valid objection',
            );
            Assert(raised.ObjectionID.length > 0, 'ObjectionID returned');

            // Notification outbox row queued for OrgA staff, never for author or staff-b
            const notifRows = await FindRows<{ EventKey: string; UserID: string; TypeName: string }>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'objection:${Quote(raised.ObjectionID.toLowerCase())}:%'`,
                ['EventKey', 'UserID', 'TypeName'],
                system(),
            );
            Assert(notifRows.some((n) => UUIDsEqual(n.UserID, world.StaffA.ID)), 'staff-a queued notification');
            Assert(!notifRows.some((n) => UUIDsEqual(n.UserID, memberA.ID)), 'author not notified');
            Assert(!notifRows.some((n) => UUIDsEqual(n.UserID, world.StaffB.ID)), 'staff-b not notified');

            // Docket reflects open objection
            const docketOpen = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: memberA }), 'docket with open objection');
            const openRow = docketOpen.Applications.find((r) => UUIDsEqual(r.ApplicationID, app.ApplicationID));
            AssertEqual(openRow?.OpenObjections, 1, 'OpenObjections is 1');
            AssertEqual(openRow?.WindowSentence, 'An objection is open. This application will not advance until it is resolved.', 'open objection window sentence');

            // Staff-b and committee member cannot resolve
            const resMember = await new ResolveObjectionOperation().Execute({ ObjectionID: raised.ObjectionID, Outcome: 'Cleared' }, { provider: ctx.Provider, user: memberA });
            Assert(!resMember.Success && resMember.ResultCode === 'FORBIDDEN', 'committee member cannot resolve objection');
            expectRefused(
                await new ResolveObjectionOperation().Execute({ ObjectionID: raised.ObjectionID, Outcome: 'Cleared' }, { provider: ctx.Provider, user: world.StaffB }),
                NOT_FOUND_REASON,
                'staff-b cannot resolve OrgA objection',
            );

            // Blank outcome refused
            expectRefused(
                await new ResolveObjectionOperation().Execute({ ObjectionID: raised.ObjectionID, Outcome: '  ' }, { provider: ctx.Provider, user: world.StaffA }),
                'Record the outcome of the objection.',
                'blank outcome refused',
            );

            // Staff-a resolves
            expectOk(
                await new ResolveObjectionOperation().Execute({ ObjectionID: raised.ObjectionID, Outcome: 'Applicant supplied signed minutes.' }, { provider: ctx.Provider, user: world.StaffA }),
                'staff-a resolves objection',
            );

            // Second resolve refused
            expectRefused(
                await new ResolveObjectionOperation().Execute({ ObjectionID: raised.ObjectionID, Outcome: 'Again' }, { provider: ctx.Provider, user: world.StaffA }),
                'already been resolved',
                'double resolve refused',
            );

            // Staff detail shows objection & outcome
            const detail = expectOk(
                await new GetApplicationDetailOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'staff detail shows objections',
            );
            AssertEqual(detail.Objections.length, 1, 'detail has 1 objection');
            AssertEqual(detail.Objections[0].Status, 'Resolved', 'objection status resolved');
            AssertEqual(detail.Objections[0].Outcome, 'Applicant supplied signed minutes.', 'objection outcome recorded');
        },
    },
    {
        Id: 'cred-docket.3',
        Name: 'clock moved past window with an open objection does not advance; closed window without decision reads waiting for draft',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { RequiresExecutiveApproval: true });
            const memberA = await scratchCommitteeMember(ctx, world.CommitteeA, 'OpenObj');
            const t0 = new Date('2026-12-01T12:00:00Z');
            const closesAt = new Date('2026-12-08T12:00:00Z');
            const pastClose = new Date('2026-12-08T12:05:00Z');
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', closesAt);

            CommitteeWindow.Seams.Now = () => t0;
            CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];
            try {
                // Check closed-window without decision sentence
                CommitteeWindow.Seams.Now = () => pastClose;
                const dNoDecision = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: memberA }), 'docket past close without decision');
                const rNoDecision = dNoDecision.Applications.find((r) => UUIDsEqual(r.ApplicationID, app.ApplicationID));
                AssertEqual(rNoDecision?.WindowSentence, 'The window has closed. Waiting for staff to draft the decision.', 'closed without decision sentence');

                // Draft decision while window was open + raise objection before close
                CommitteeWindow.Seams.Now = () => t0;
                await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');
                expectOk(
                    await new RaiseObjectionOperation().Execute({ ApplicationID: app.ApplicationID, Note: 'Need clarity on audit.' }, { provider: ctx.Provider, user: memberA }),
                    'raise objection before close',
                );

                // Move clock past window close: open objection blocks advancement
                CommitteeWindow.Seams.Now = () => pastClose;
                const counts = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(counts.SentToExecutive, 0, 'not sent to executive while objection is open');
                AssertEqual(counts.Waiting, 1, 'counted as waiting');

                const appRows = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(app.ApplicationID)}'`, ['Status'], system());
                AssertEqual(appRows[0]?.Status, 'Committee', 'application remains at Committee');
            } finally {
                CommitteeWindow.Seams.Now = undefined;
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-docket.4',
        Name: 'resolved objection + drafted decision advances to executive sign-off once across two concurrent sweeps, and returned decisions stay untouched',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { RequiresExecutiveApproval: true });
            const memberA = await scratchCommitteeMember(ctx, world.CommitteeA, 'Concurrent');
            const t0 = new Date('2026-12-01T12:00:00Z');
            const closesAt = new Date('2026-12-08T12:00:00Z');
            const pastClose = new Date('2026-12-08T12:05:00Z');
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', closesAt);

            CommitteeWindow.Seams.Now = () => t0;
            CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];
            try {
                const { ObjectionID } = expectOk(
                    await new RaiseObjectionOperation().Execute({ ApplicationID: app.ApplicationID, Note: 'Hold for clarification.' }, { provider: ctx.Provider, user: memberA }),
                    'raise objection',
                );
                const decisionID = await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');
                expectOk(
                    await new ResolveObjectionOperation().Execute({ ObjectionID, Outcome: 'Clarified.' }, { provider: ctx.Provider, user: world.StaffA }),
                    'resolve objection',
                );

                CommitteeWindow.Seams.Now = () => pastClose;
                const [c1, c2] = await Promise.all([CommitteeWindow.AdvanceDue(pastClose), CommitteeWindow.AdvanceDue(pastClose)]);
                AssertEqual(c1.SentToExecutive + c2.SentToExecutive, 1, 'sent to executive exactly once across two concurrent sweeps');

                const [appRow] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(app.ApplicationID)}'`, ['Status'], system());
                const [decRow] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Decision, `ID = '${Quote(decisionID)}'`, ['Status'], system());
                const changes = await FindRows<{ FromStatus: string; ToStatus: string; ChangedByUserID: string | null }>(
                    ctx,
                    CredentialingEntity.ApplicationStageChange,
                    `ApplicationID = '${Quote(app.ApplicationID)}'`,
                    ['FromStatus', 'ToStatus', 'ChangedByUserID'],
                    system(),
                );
                AssertEqual(appRow?.Status, 'Executive Sign-Off', 'application moved to Executive Sign-Off');
                AssertEqual(decRow?.Status, 'With Executive', 'decision moved to With Executive');
                AssertEqual(changes.length, 1, 'exactly one stage-change row');
                AssertEqual(changes[0].ChangedByUserID, null, 'stage-change row has null actor');

                // Returned decision: Draft decision while application sits at Executive Sign-Off is never touched by AdvanceDue
                await setDecisionStatus(ctx, decisionID, 'Draft');
                const afterReturn = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(afterReturn.SentToExecutive, 0, 'returned decision is not re-sent by the sweep');
                const [decAfterReturn] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Decision, `ID = '${Quote(decisionID)}'`, ['Status'], system());
                AssertEqual(decAfterReturn?.Status, 'Draft', 'returned decision remains Draft');
            } finally {
                CommitteeWindow.Seams.Now = undefined;
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-docket.5',
        Name: 'version without executive approval writes zero rows across two passes after the window closes',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { RequiresExecutiveApproval: false });
            const closesAt = new Date('2026-12-08T12:00:00Z');
            const pastClose = new Date('2026-12-08T12:05:00Z');
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', closesAt);
            const decisionID = await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');

            CommitteeWindow.Seams.Now = () => pastClose;
            CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];
            try {
                const p1 = await CommitteeWindow.AdvanceDue(pastClose);
                const p2 = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(p1.ReadyToRecord, 1, 'first pass counts ReadyToRecord');
                AssertEqual(p1.SentToExecutive, 0, 'first pass sends nothing');
                AssertEqual(p2.ReadyToRecord, 1, 'second pass counts ReadyToRecord');
                AssertEqual(p2.SentToExecutive, 0, 'second pass sends nothing');

                const [appRow] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(app.ApplicationID)}'`, ['Status'], system());
                const [decRow] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Decision, `ID = '${Quote(decisionID)}'`, ['Status'], system());
                const changes = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ApplicationStageChange, `ApplicationID = '${Quote(app.ApplicationID)}'`, ['ID'], system());
                AssertEqual(appRow?.Status, 'Committee', 'application stays at Committee');
                AssertEqual(decRow?.Status, 'Draft', 'decision stays Draft');
                AssertEqual(changes.length, 0, 'zero stage-change rows written');
            } finally {
                CommitteeWindow.Seams.Now = undefined;
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-docket.6',
        Name: 'objection raised while the window step holds the lock is refused with window-closed sentence',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { RequiresExecutiveApproval: true });
            const memberA = await scratchCommitteeMember(ctx, world.CommitteeA, 'LockRace');
            const closesAt = new Date('2026-12-08T12:00:00Z');
            const pastClose = new Date('2026-12-08T12:05:00Z');
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', closesAt);
            await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');

            CommitteeWindow.Seams.Now = () => pastClose;
            CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];

            let racePromise: Promise<RemoteOpResult<{ ObjectionID: string }>> | null = null;
            CommitteeWindow.Seams.WhileHoldingLock = async (appID: string) => {
                if (UUIDsEqual(appID, app.ApplicationID) && racePromise == null) {
                    racePromise = new RaiseObjectionOperation().Execute(
                        { ApplicationID: app.ApplicationID, Note: 'Racing the window lock.' },
                        { provider: ctx.Provider, user: memberA },
                    );
                    await new Promise((resolve) => setTimeout(resolve, 60));
                }
            };
            try {
                const counts = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(counts.SentToExecutive, 1, 'step won the lock and advanced');
                Assert(racePromise != null, 'concurrent objection was started while lock held');
                const raceResult = await racePromise!;
                expectRefused(raceResult, "The committee's window has closed.", 'raced objection refused with window closed');

                const objections = await FindRows<{ ID: string }>(ctx, CredentialingEntity.CommitteeObjection, `ApplicationID = '${Quote(app.ApplicationID)}'`, ['ID'], system());
                AssertEqual(objections.length, 0, 'no objection row written');
            } finally {
                CommitteeWindow.Seams.WhileHoldingLock = undefined;
                CommitteeWindow.Seams.Now = undefined;
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-docket.7',
        Name: 'step interrupted mid-move rolls back cleanly, completes on the next pass, and does nothing on the third pass',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { RequiresExecutiveApproval: true });
            const closesAt = new Date('2026-12-08T12:00:00Z');
            const pastClose = new Date('2026-12-08T12:05:00Z');
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', closesAt);
            const decisionID = await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');

            let shouldThrow = true;
            const previousHook = CredentialingServices.SendToExecutiveHook() ?? ((context) => DecisionMoves.SendToExecutive(context));
            CommitteeWindow.Seams.Now = () => pastClose;
            CommitteeWindow.Seams.OnlyApplicationIDs = [app.ApplicationID];
            CredentialingServices.Register({
                SendToExecutive: async (context) => {
                    await previousHook(context);
                    if (shouldThrow) {
                        throw new Error('Simulated crash after stage change.');
                    }
                },
            });
            try {
                const interrupted = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(interrupted.SentToExecutive, 0, 'interrupted pass counted 0 sent');

                const [appAfterFail] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(app.ApplicationID)}'`, ['Status'], system());
                const [decAfterFail] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Decision, `ID = '${Quote(decisionID)}'`, ['Status'], system());
                const changesAfterFail = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ApplicationStageChange, `ApplicationID = '${Quote(app.ApplicationID)}'`, ['ID'], system());
                AssertEqual(appAfterFail?.Status, 'Committee', 'application rolled back to Committee');
                AssertEqual(decAfterFail?.Status, 'Draft', 'decision rolled back to Draft');
                AssertEqual(changesAfterFail.length, 0, 'stage change rolled back');

                shouldThrow = false;
                const recovered = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(recovered.SentToExecutive, 1, 'next pass completes the move');

                const thirdPass = await CommitteeWindow.AdvanceDue(pastClose);
                AssertEqual(thirdPass.SentToExecutive + thirdPass.ReadyToRecord + thirdPass.Waiting, 0, 'third pass does nothing more');

                const changesAfterThird = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ApplicationStageChange, `ApplicationID = '${Quote(app.ApplicationID)}'`, ['ID'], system());
                AssertEqual(changesAfterThird.length, 1, 'still exactly one stage-change row');
            } finally {
                CommitteeWindow.Seams.Now = undefined;
                CommitteeWindow.Seams.OnlyApplicationIDs = undefined;
                CredentialingServices.Register({ SendToExecutive: previousHook });
            }
        },
    },
    {
        Id: 'cred-docket.8',
        Name: 'docket summary passes anonymity rules for committee and signatory, shows fellow objectors and notes for committee, and hides objections from applicants',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world);
            const memberA = await scratchCommitteeMember(ctx, world.CommitteeA, 'SumA');
            const memberFellow = await scratchCommitteeMember(ctx, world.CommitteeA, 'SumFellow');
            const memberOrgB = await scratchCommitteeMember(ctx, world.CommitteeB, 'SumB');
            const conflicted = await scratchCommitteeMember(ctx, world.CommitteeA, 'SumConf');
            const signatory = await scratchSignatory(ctx, world.OrgA.ID, 'SumSig');
            const rev1 = await scratchReviewer(ctx, world);
            const rev2 = await scratchReviewer(ctx, world);

            const closesAt = new Date(Date.now() + 2 * DAY_MS);
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'In Review', closesAt, [conflicted]);
            const std1 = tree.Sections[0].Standards[0];

            // Assign two reviewers; complete rev1, leave rev2 In Progress; post internal finding, held message, and run summary
            const a1 = expectOk(
                await new AssignReviewerOperation().Execute({ ApplicationID: app.ApplicationID, ReviewerUserID: rev1.ID, SectionIDs: [tree.Sections[0].Section.ID], DueAt: null }, { provider: ctx.Provider, user: world.StaffA }),
                'assign rev1',
            );
            const a2 = expectOk(
                await new AssignReviewerOperation().Execute({ ApplicationID: app.ApplicationID, ReviewerUserID: rev2.ID, SectionIDs: [tree.Sections[0].Section.ID], DueAt: null }, { provider: ctx.Provider, user: world.StaffA }),
                'assign rev2',
            );
            expectOk(await new AttestNoConflictOperation().Execute({ ReviewAssignmentID: a1.ReviewAssignmentID }, { provider: ctx.Provider, user: rev1 }), 'attest rev1');
            expectOk(await new AttestNoConflictOperation().Execute({ ReviewAssignmentID: a2.ReviewAssignmentID }, { provider: ctx.Provider, user: rev2 }), 'attest rev2');
            expectOk(await new PostObservationOperation().Execute({ ApplicationID: app.ApplicationID, StandardID: std1.ID, Body: 'Internal reviewer comment.' }, { provider: ctx.Provider, user: rev2 }), 'post internal comment');
            expectOk(await new PostMessageOperation().Execute({ ApplicationID: app.ApplicationID, StandardID: null, Lane: 'Internal', Channel: 'Reviewers', Body: 'INTERNAL-ONLY-REVIEW-NOTE' }, { provider: ctx.Provider, user: rev1 }), 'post internal message');
            expectOk(await new PostMessageOperation().Execute({ ApplicationID: app.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'HELD-REVIEWER-MESSAGE' }, { provider: ctx.Provider, user: rev1 }), 'post held message');
            expectOk(await new CompleteAssignmentOperation().Execute({ ReviewAssignmentID: a1.ReviewAssignmentID }, { provider: ctx.Provider, user: rev1 }), 'complete rev1');

            const sys = system();
            const decisionID = await writeDecision(ctx, app.ApplicationID, app.SubjectID, 'Draft');
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const flag = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
                flag.ApplicationID = app.ApplicationID;
                flag.SubjectID = app.SubjectID;
                flag.StandardID = std1.ID;
                flag.AuthorType = 'Agent';
                flag.AgentName = 'Standards Reviewer';
                flag.ObservationType = 'Flag';
                flag.Severity = 'High';
                flag.Body = 'Missing signature on policy.';
                flag.Lane = 'Internal';
                flag.Status = 'Open';
                await scope.Save(flag);

                const rec = await newRecord<mjBizAppsCredentialingRecommendationEntity>(ctx, CredentialingEntity.Recommendation, sys);
                rec.DecisionID = decisionID;
                rec.SubjectID = app.SubjectID;
                rec.Body = 'Adopt annual board review calendar.';
                rec.IsIncluded = true;
                rec.Sequence = 1;
                await scope.Save(rec);

                const run = await newRecord<mjBizAppsCredentialingReviewRunEntity>(ctx, CredentialingEntity.ReviewRun, sys);
                run.ApplicationID = app.ApplicationID;
                run.SubjectID = app.SubjectID;
                run.Kind = 'Review';
                run.Status = 'Complete';
                run.Summary = 'One unresolved flag on governance policy; all other standards met.';
                run.StartedAt = new Date();
                run.FinishedAt = new Date();
                await scope.Save(run);

                const appRow = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, sys);
                Assert(await appRow.InnerLoad(CompositeKey.FromID(app.ApplicationID)), 'load app to move to Committee');
                appRow.Status = 'Committee';
                await scope.Save(appRow);
            });

            // Applicant posts a note for the committee on Standard 1.1; fellow committee member raises an objection
            expectOk(
                await new PostMessageOperation().Execute(
                    { ApplicationID: app.ApplicationID, StandardID: std1.ID, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Board reviewed this in Q4.', IsForCommittee: true },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'applicant note for committee',
            );
            expectOk(
                await new PostMessageOperation().Execute(
                    { ApplicationID: app.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'General question for the committee.' },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'applicant general conversation message',
            );
            const { ObjectionID: objID } = expectOk(
                await new RaiseObjectionOperation().Execute({ ApplicationID: app.ApplicationID, Note: 'Need Q4 minutes.' }, { provider: ctx.Provider, user: memberFellow }),
                'fellow member raises objection',
            );

            // Refusals for unauthorized audiences
            const randomRes = await new GetDocketSummaryOperation().Execute({ ApplicationID: randomUUID() }, { provider: ctx.Provider, user: memberA });
            for (const [label, caller] of [
                ['applicant', app.Applicant],
                ['reviewer', rev1],
                ['staff-b', world.StaffB],
                ['other committee member', memberOrgB],
                ['conflicted member', conflicted],
            ] as const) {
                const r = await new GetDocketSummaryOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: caller });
                expectRefused(r, NOT_FOUND_REASON, `${label} summary refused`);
                AssertEqual(r.ErrorMessage, randomRes.ErrorMessage, `${label} summary refusal identical to random UUID`);
            }

            // Summary for committee member and signatory
            for (const [label, reader] of [
                ['committee member', memberA],
                ['signatory', signatory],
            ] as const) {
                const summary = expectOk(
                    await new GetDocketSummaryOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: reader }),
                    `${label} reads summary`,
                );
                AssertEqual(summary.Recommendations.length, 1, `${label} recommendations count`);
                AssertEqual(summary.Recommendations[0], 'Adopt annual board review calendar.', `${label} recommendations`);
                AssertEqual(summary.UnresolvedFlags.length, 1, `${label} unresolved flags count`);
                AssertEqual(summary.UnresolvedFlags[0].StandardCode, '1.1', `${label} flag standard code`);
                AssertEqual(summary.UnresolvedFlags[0].Body, 'Missing signature on policy.', `${label} flag body`);
                AssertEqual(typeof summary.ConcurringReviewers, 'number', `${label} ConcurringReviewers is a number`);
                AssertEqual(summary.ConcurringReviewers, 1, `${label} ConcurringReviewers count`);
                AssertEqual(summary.ReviewerCount, 2, `${label} ReviewerCount`);
                AssertEqual(summary.NotesForCommittee.length, 1, `${label} NotesForCommittee`);
                AssertEqual(summary.NotesForCommittee[0].Body, 'Board reviewed this in Q4.', `${label} committee note body`);
                AssertEqual(summary.Conversation.length, 1, `${label} Conversation (app-level only, no held/internal)`);
                AssertEqual(summary.Conversation[0].Body, 'General question for the committee.', `${label} conversation body`);
                AssertEqual(summary.Objections.length, 1, `${label} objections`);
                AssertEqual(summary.Objections[0].ObjectionID, objID, `${label} objection ID`);
                Assert(summary.Objections[0].RaisedBy.length > 0, `${label} fellow objector name present`);
                AssertEqual(summary.RunSummary, 'One unresolved flag on governance policy; all other standards met.', `${label} run summary`);

                const forbidden = [
                    rev1.ID,
                    rev1.Email,
                    rev1.Name,
                    rev1.LastName,
                    rev2.ID,
                    rev2.Email,
                    rev2.Name,
                    rev2.LastName,
                    'Reviewer 1',
                    'Reviewer 2',
                    'INTERNAL-ONLY-REVIEW-NOTE',
                    'HELD-REVIEWER-MESSAGE',
                ].filter((s): s is string => s != null && s.trim().length > 2);
                const hits = LeaksIn(summary, forbidden);
                AssertEqual(hits.length, 0, `${label} summary passes anonymity and lane scan: ${hits.join(', ')}`);
            }

            // Applicant never sees objections in GetApplicationWorkspace
            const appWorkspace = expectOk(
                await new GetApplicationWorkspaceOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: app.Applicant }),
                'applicant workspace',
            );
            const appHits = LeaksIn(appWorkspace, ['Need Q4 minutes.', memberFellow.Name ?? '', memberFellow.Email]);
            AssertEqual(appHits.length, 0, `applicant never sees objections: ${appHits.join(', ')}`);
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
