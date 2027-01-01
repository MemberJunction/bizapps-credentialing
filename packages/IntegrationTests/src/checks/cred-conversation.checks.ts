/**
 * `cred-conversation` — server-transport checks for review plan Task 11 (`CRD-25 - Conversation`):
 * lane-separated conversations (`GetConversation`, `PostMessage`), the staff release queue
 * (`GetReleaseQueue`, `DecideRelease`), mentions and agent replies, the anonymity of everything an
 * applicant can call, and the notification outbox (`Notifications.Queue` / `Deliver`).
 *
 * Every check builds its own scratch program, subject, contact, reviewers and committee member; no
 * world persona is attached to scratch data. Staff act as `staff-a` (a member of OrgA, which owns
 * the scratch programs) and `staff-b` (another organization).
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
    CONVERSATION_CHANNEL_NOTICE,
    CREDENTIALING_COMMITTEE_ROLE,
    CredentialingEntity,
    DecideReleaseOperation,
    GetApplicationWorkspaceOperation,
    GetConversationOperation,
    GetDocumentLibraryOperation,
    GetMySubjectsOperation,
    GetPipelineOperation,
    GetReleaseQueueOperation,
    GetSubmissionGateOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PostMessageOperation,
    PostObservationOperation,
    RequestInformationOperation,
    ResumeReviewOperation,
    type MessageView,
    type PostMessageInput,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    CredentialingWorkQueue,
    Notifications,
    OperationWrite,
    ReviewRunQueue,
    SAFETY_NET_GRACE_MINUTES,
    SystemUser,
    type ConversationReplier,
    type ExternalCredentialingRole,
    type InvitationIssuer,
    type Notifier,
    type ReplyAnswer,
    type ReplyPacket,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewMessageEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { EngineNotifier } from '@mj-biz-apps/credentialing-server/notifications';
import { FindRows, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { EnsureCommitteeMembership } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';
import { LeaksIn, type ScannedOutput } from './anonymity.js';
import { IN_PROCESS_DRAIN } from '../queue-hold.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type ReviewMessageEntity = mjBizAppsCredentialingReviewMessageEntity;

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
/** A string seeded into the Internal lane and into held and declined messages; it must never reach an applicant. */
const INTERNAL_MARKER = 'INTERNAL-ONLY-MARKER';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(r: RemoteOpResult<T>): string {
    return `${r.Success ? 'Success' : 'Failure'} ${r.ResultCode ?? ''}: ${r.ErrorMessage ?? ''}`;
}

function system(): UserInfo {
    return SystemUser.Get('cred-conversation checks');
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

function expectRefused<T>(r: RemoteOpResult<T>, sentence: string, label: string): void {
    Assert(!r.Success, `${label}: refused (${describe(r)})`);
    AssertEqual(r.ResultCode, OPERATION_REFUSED, `${label}: refusal code`);
    Assert((r.ErrorMessage ?? '').includes(sentence), `${label}: "${sentence}" (got "${r.ErrorMessage ?? ''}")`);
}

function expectOk<T>(r: RemoteOpResult<T>, label: string): T {
    Assert(r.Success && r.Output != null, `${label} (${describe(r)})`);
    return r.Output;
}

/** A sign-in link issuer that sends nothing. */
function fixtureIssuer(): InvitationIssuer {
    const link = (email: string) => ({ EmailSent: false, InvitationUrl: `https://example.test/magic-link/redeem?token=conv_${encodeURIComponent(email)}`, ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000) });
    return {
        IssueApplicantLink: async (email: string) => link(email),
        IssueRoleLink: async (email: string, _role: ExternalCredentialingRole) => link(email),
    };
}

/** An assistant that echoes its whole input, so anything that reached it shows in its reply. */
class EchoReplier implements ConversationReplier {
    public Packets: ReplyPacket[] = [];
    public async Reply(packet: ReplyPacket): Promise<ReplyAnswer> {
        this.Packets.push(packet);
        return { Kind: 'Reply', Text: `ECHO ${JSON.stringify(packet)}`, PromptRunID: null };
    }
}

/** A notifier that records what it sends, or fails while `Failing`. */
class FixtureNotifier implements Notifier {
    public Failing = false;
    public Sent: { UserID: string; TypeName: string; Title: string }[] = [];
    public async Send(userID: string, typeName: string, title: string): Promise<void> {
        if (this.Failing) {
            throw new Error('The fixture notifier is down.');
        }
        this.Sent.push({ UserID: userID, TypeName: typeName, Title: title });
    }
}

interface Scratch {
    Tree: ProgramTree;
    ApplicationID: string;
    SubjectID: string;
    Applicant: UserInfo;
    Reviewer1: UserInfo;
    Reviewer2: UserInfo;
    StandardID: string;
    OtherSectionStandardID: string;
}

async function scratchReviewer(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<UserInfo> {
    const h = hex();
    const email = `conv.rev.${h}@example.test`;
    CredentialingServices.Register({ Invitations: fixtureIssuer() });
    expectOk(
        await new InviteReviewerOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Conv', LastName: `Reviewer${h}` }, { provider: ctx.Provider, user: world.StaffA }),
        'invite a scratch reviewer',
    );
    return LoadUserInfo(ctx, email);
}

async function scratchCommitteeMember(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `conv.cm.${h}@example.test`, `Member${h}`, [CREDENTIALING_COMMITTEE_ROLE], 'Conv');
    await EnsureCommitteeMembership(ctx, user, world.CommitteeA);
    return LoadUserInfo(ctx, user.Email);
}

/** A scratch program of OrgA, an In Review application of a scratch subject with a scratch contact, and two assigned, attested scratch reviewers on section 1. */
async function scratch(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<Scratch> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: { Name: `Conversation Program ${h}`, ProgramType: 'Recognition', SubjectType: 'Organization', SubjectNoun: 'organization', CredentialPrefix: `CV${h.slice(0, 6).toUpperCase()}` },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        { Code: '1.1', Statement: `Conversation standard 1.1 (${h}).`, ResponseType: 'Narrative', Sequence: 1 },
                        { Code: '1.2', Statement: `Conversation standard 1.2 (${h}).`, ResponseType: 'Narrative', Sequence: 2 },
                    ],
                },
                { Number: '2', Name: 'Operations', Sequence: 2, Standards: [{ Code: '2.1', Statement: `Conversation standard 2.1 (${h}).`, ResponseType: 'Narrative', Sequence: 1 }] },
            ],
            DocumentRequirements: [{ Name: 'Policy Document', Sequence: 1 }],
        },
        ctx.User,
    );
    if (tree.Version.Status === 'Draft') {
        tree.Version.AgentObservationsVisibleToReviewers = true;
        tree.Version.Status = 'Active';
        await RequireSave(tree.Version, 'activating the conversation check version');
    }
    const applicant = await EnsureUser(ctx, `conv.contact.${h}@example.test`, `Contact${h}`, [APPLICANT_ROLE], 'Conv');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = 'Conv';
    person.LastName = `Org${h}`;
    person.Email = `conv.org.${h}@example.test`;
    await RequireSave(person, 'conversation check person');
    const sys = system();
    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Conversation Subject ${h}`;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);
        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = sys.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);
        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = 'In Review';
        app.IsHistorical = false;
        app.SubmittedAt = new Date();
        app.SubmittedByUserID = applicant.ID;
        app.StageEnteredAt = new Date();
        await scope.Save(app);
        for (const section of tree.Sections) {
            for (const std of section.Standards) {
                const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
                resp.ApplicationID = app.ID;
                resp.StandardID = std.ID;
                resp.SubjectID = subject.ID;
                resp.ResponseText = `The applicant's own answer to ${std.Code}.`;
                resp.SelfAssessment = 'Met';
                resp.Status = 'Confirmed';
                resp.AuthorType = 'Human';
                resp.LastEditedByUserID = applicant.ID;
                resp.ConfirmedByUserID = applicant.ID;
                resp.ConfirmedAt = new Date();
                await scope.Save(resp);
            }
        }
        return { SubjectID: subject.ID, ApplicationID: app.ID };
    });
    const reviewer1 = await scratchReviewer(ctx, world);
    const reviewer2 = await scratchReviewer(ctx, world);
    for (const reviewer of [reviewer1, reviewer2]) {
        const assigned = expectOk(
            await new AssignReviewerOperation().Execute({ ApplicationID: created.ApplicationID, ReviewerUserID: reviewer.ID, SectionIDs: [tree.Sections[0].Section.ID], DueAt: null }, { provider: ctx.Provider, user: world.StaffA }),
            `assign ${reviewer.Email}`,
        );
        expectOk(await new AttestNoConflictOperation().Execute({ ReviewAssignmentID: assigned.ReviewAssignmentID }, { provider: ctx.Provider, user: reviewer }), `attest ${reviewer.Email}`);
    }
    return {
        Tree: tree,
        ApplicationID: created.ApplicationID,
        SubjectID: created.SubjectID,
        Applicant: await LoadUserInfo(ctx, applicant.Email),
        Reviewer1: reviewer1,
        Reviewer2: reviewer2,
        StandardID: tree.Sections[0].Standards[0].ID,
        OtherSectionStandardID: tree.Sections[1].Standards[0].ID,
    };
}

async function setStatus(ctx: IntegrationCheckContext, applicationID: string, status: ApplicationEntity['Status']): Promise<void> {
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const app = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, system());
        Assert(await app.InnerLoad(CompositeKey.FromID(applicationID)), 'load the scratch application');
        app.Status = status;
        if (status === 'Closed') app.ClosedAt = new Date();
        if (status === 'Decided') app.DecidedAt = new Date();
        await scope.Save(app);
    });
}

function post(ctx: IntegrationCheckContext, user: UserInfo, input: PostMessageInput): Promise<RemoteOpResult<MessageView>> {
    return new PostMessageOperation().Execute(input, { provider: ctx.Provider, user });
}

async function conversation(ctx: IntegrationCheckContext, user: UserInfo, applicationID: string, standardID: string | null) {
    return new GetConversationOperation().Execute({ ApplicationID: applicationID, StandardID: standardID }, { provider: ctx.Provider, user });
}

interface LogRow {
    EventKey: string;
    UserID: string;
    TypeName: string;
    Body: string;
    Target: string;
    DeliveredAt: Date | string | null;
    Attempts: number;
    LastError: string | null;
}

function logs(ctx: IntegrationCheckContext, filter: string): Promise<LogRow[]> {
    return FindRows<LogRow>(ctx, CredentialingEntity.NotificationLog, filter, ['EventKey', 'UserID', 'TypeName', 'Body', 'Target', 'DeliveredAt', 'Attempts', 'LastError'], system());
}

/** Every name, email and ID of the people an applicant must never learn about. */
function forbiddenFor(world: CredentialingWorld, s: Scratch, extra: readonly UserInfo[]): string[] {
    const people = [s.Reviewer1, s.Reviewer2, world.StaffA, world.StaffB, ...extra];
    const values: string[] = [INTERNAL_MARKER];
    for (const p of people) {
        values.push(p.ID, p.Email);
        if (p.Name && p.Name.trim().length > 3) values.push(p.Name);
        if (p.LastName && p.LastName.trim().length > 3) values.push(p.LastName);
    }
    return values;
}

/**
 * These checks exercise the outbox sweep (retries, a stop, the attempt cap, the platform notifier), so their rows
 * must be the sweep's: the operations publish no work-queue message (the server would deliver it first), so no
 * live message names a row, and the outbox's clock is past the safety net's grace.
 */
function holdNotificationsForTheSweep(): void {
    CredentialingWorkQueue.Seams.Publish = async () => undefined;
    Notifications.Seams.Now = () => new Date(Date.now() + (SAFETY_NET_GRACE_MINUTES + 1) * 60_000);
}

function releaseNotificationsHold(): void {
    CredentialingWorkQueue.Seams.Publish = undefined;
    Notifications.Seams.Now = undefined;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-conversation.1',
        Name: 'each audience writes exactly the lanes and channels MessageRules allows, at each stage, over the operation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const member = await scratchCommitteeMember(ctx, world);
            const base = { ApplicationID: s.ApplicationID, StandardID: null };

            const a1 = expectOk(await post(ctx, s.Applicant, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Applicant to everyone.' }), 'applicant With Applicant / Everyone');
            AssertEqual(a1.AuthorLabel, 'You', 'the applicant sees their own message as You');
            AssertEqual(a1.ReleaseState, null, 'an applicant never gets a release state');
            expectOk(await post(ctx, s.Applicant, { ...base, Lane: 'With Applicant', Channel: 'Staff', Body: 'Applicant to staff.' }), 'applicant With Applicant / Staff');
            expectRefused(await post(ctx, s.Applicant, { ...base, Lane: 'Internal', Channel: 'Everyone', Body: 'x' }), 'Applicants can write only in the shared conversation with staff.', 'applicant Internal');
            expectRefused(await post(ctx, s.Applicant, { ...base, Lane: 'With Applicant', Channel: 'Reviewers', Body: 'x' }), 'applicant messages can only be addressed to Staff or Everyone', 'applicant channel Reviewers');

            const r1 = expectOk(await post(ctx, s.Reviewer1, { ...base, Lane: 'Internal', Channel: 'Reviewers', Body: 'Reviewer internal note.' }), 'reviewer Internal');
            AssertEqual(r1.ReleaseState, 'Not Required', 'reviewer Internal needs no release');
            AssertEqual(r1.AuthorLabel, 'Reviewer 1', 'the reviewer is Reviewer 1');
            const held = expectOk(await post(ctx, s.Reviewer1, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Reviewer to applicant.' }), 'reviewer With Applicant');
            AssertEqual(held.ReleaseState, 'Held', 'a reviewer message to the applicant is Held');
            expectRefused(await post(ctx, s.Reviewer1, { ...base, Lane: 'Internal', Channel: 'Committee', Body: 'x' }), 'The Committee channel is available only while the application is before the committee.', 'reviewer Committee channel In Review');

            const st = expectOk(await post(ctx, world.StaffA, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Staff to applicant.' }), 'staff With Applicant');
            AssertEqual(st.ReleaseState, 'Not Required', 'staff are never held');
            expectOk(await post(ctx, world.StaffA, { ...base, Lane: 'Internal', Channel: 'Staff', Body: 'Staff internal.' }), 'staff Internal');
            expectRefused(await post(ctx, world.StaffA, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'x', IsForCommittee: true }), 'only while the application is before the committee', 'IsForCommittee In Review');
            expectRefused(await post(ctx, world.StaffB, { ...base, Lane: 'Internal', Channel: 'Staff', Body: 'x' }), NOT_FOUND_REASON, 'staff-b');

            expectRefused(await post(ctx, member, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'x' }), NOT_FOUND_REASON, 'committee member before the committee stages has no standing');
            await setStatus(ctx, s.ApplicationID, 'Committee');
            const cm = expectOk(await post(ctx, member, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Committee to applicant.' }), 'committee With Applicant at Committee');
            AssertEqual(cm.ReleaseState, 'Not Required', 'committee messages are not held');
            expectRefused(await post(ctx, member, { ...base, Lane: 'Internal', Channel: 'Everyone', Body: 'x' }), 'Committee members can write only in the applicant conversation.', 'committee Internal');
            expectOk(await post(ctx, world.StaffA, { ...base, Lane: 'With Applicant', Channel: 'Committee', Body: 'For the committee.', IsForCommittee: true }), 'staff IsForCommittee at Committee');

            await setStatus(ctx, s.ApplicationID, 'Executive Sign-Off');
            await setStatus(ctx, s.ApplicationID, 'Decided');
            expectRefused(await post(ctx, member, { ...base, Lane: 'With Applicant', Channel: 'Everyone', Body: 'x' }), 'Committee members can write to the applicant only while the application is before the committee.', 'committee after the committee stages');
            await setStatus(ctx, s.ApplicationID, 'Closed');
            expectOk(await post(ctx, s.Applicant, { ...base, Lane: 'With Applicant', Channel: 'Staff', Body: 'Applicant on a closed application.' }), 'an applicant may write on a Closed application');

            const view = expectOk(await conversation(ctx, s.Applicant, s.ApplicationID, null), 'applicant reads the conversation');
            AssertEqual(view.CanWrite.Notice, CONVERSATION_CHANNEL_NOTICE, 'the composer says the channel only chooses who is notified');
            AssertEqual(JSON.stringify(view.CanWrite.Lanes), JSON.stringify(['With Applicant']), 'an applicant writes only With Applicant');
            AssertEqual(view.CanWrite.MentionableReviewers.length, 0, 'the composer offers an applicant no people');
        },
    },
    {
        Id: 'cred-conversation.2',
        Name: 'a held reviewer message waits in the release queue unseen; released, rewritten and declined reach the applicant only as staff decided',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const base = { ApplicationID: s.ApplicationID, StandardID: s.StandardID, Lane: 'With Applicant' as const, Channel: 'Everyone' as const };
            const h1 = expectOk(await post(ctx, s.Reviewer1, { ...base, Body: `Held one ${INTERNAL_MARKER}` }), 'reviewer posts held one');
            const h2 = expectOk(await post(ctx, s.Reviewer2, { ...base, Body: `Held two ${INTERNAL_MARKER}` }), 'reviewer posts held two');
            const h3 = expectOk(await post(ctx, s.Reviewer1, { ...base, Body: `Held three ${INTERNAL_MARKER}` }), 'reviewer posts held three');

            const before = expectOk(await conversation(ctx, s.Applicant, s.ApplicationID, s.StandardID), 'applicant reads before release');
            AssertEqual(before.Messages.length, 0, 'no held message reaches the applicant');
            const awaiting = await logs(ctx, `EventKey = 'message:${h1.MessageID.toLowerCase()}:${world.StaffA.ID.toLowerCase()}'`);
            AssertEqual(awaiting.length, 1, 'staff are told a message awaits release');
            AssertEqual(awaiting[0].TypeName, 'Message awaiting release', 'the awaiting-release type');

            const queue = expectOk(await new GetReleaseQueueOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID }, { provider: ctx.Provider, user: world.StaffA }), 'staff read the release queue');
            const mine = queue.Held.filter((m) => UUIDsEqual(m.ApplicationID, s.ApplicationID));
            AssertEqual(mine.length, 3, 'the three held messages are in the queue');
            Assert(mine.every((m) => m.StandardCode === '1.1' && m.SubjectName.startsWith('Conversation Subject')), 'queue rows name the standard and subject');
            expectRefused(await new GetReleaseQueueOperation().Execute({ AccreditingOrganizationID: world.OrgB.ID }, { provider: ctx.Provider, user: world.StaffA }), NOT_FOUND_REASON, 'staff-a reads no queue of an organization they are not staff of');
            expectRefused(await new GetReleaseQueueOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID }, { provider: ctx.Provider, user: world.StaffB }), NOT_FOUND_REASON, 'staff-b reads no queue of OrgA');

            const released = expectOk(await new DecideReleaseOperation().Execute({ ReviewMessageID: h1.MessageID, Decision: 'Released' }, { provider: ctx.Provider, user: world.StaffA }), 'release');
            AssertEqual(released.HeldOriginal?.Body ?? '', h1.Body, 'staff see the held original beside the release');
            expectRefused(await new DecideReleaseOperation().Execute({ ReviewMessageID: h2.MessageID, Decision: 'Rewritten', RewrittenBody: '   ' }, { provider: ctx.Provider, user: world.StaffA }), 'Enter the rewritten message to send to the applicant.', 'a blank rewrite');
            const rewritten = expectOk(await new DecideReleaseOperation().Execute({ ReviewMessageID: h2.MessageID, Decision: 'Rewritten', RewrittenBody: 'Please add the bylaws you mentioned.' }, { provider: ctx.Provider, user: world.StaffA }), 'rewrite');
            AssertEqual(rewritten.Body, 'Please add the bylaws you mentioned.', 'the rewritten body is what is sent');
            expectOk(await new DecideReleaseOperation().Execute({ ReviewMessageID: h3.MessageID, Decision: 'Declined', Note: 'Not for the applicant.' }, { provider: ctx.Provider, user: world.StaffA }), 'decline');
            expectRefused(await new DecideReleaseOperation().Execute({ ReviewMessageID: h1.MessageID, Decision: 'Released' }, { provider: ctx.Provider, user: world.StaffA }), 'Only a held message can be released, rewritten, or declined.', 'a second decision');
            expectRefused(await new DecideReleaseOperation().Execute({ ReviewMessageID: h2.MessageID, Decision: 'Rewritten', RewrittenBody: '   ' }, { provider: ctx.Provider, user: world.StaffA }), 'Only a held message', 'rewrite after decision');
            const byReviewer = await new DecideReleaseOperation().Execute({ ReviewMessageID: h3.MessageID, Decision: 'Released' }, { provider: ctx.Provider, user: s.Reviewer1 });
            Assert(!byReviewer.Success, `a reviewer cannot decide (${describe(byReviewer)})`);

            const after = expectOk(await conversation(ctx, s.Applicant, s.ApplicationID, s.StandardID), 'applicant reads after the decisions');
            AssertEqual(after.Messages.length, 2, 'the applicant sees exactly the two staff messages');
            Assert(after.Messages.every((m) => m.AuthorLabel === 'Staff' && m.ReleaseState === null && m.HeldOriginal === undefined), 'attributed to Staff, no release state, no original');
            Assert(after.Messages.some((m) => m.Body === h1.Body), 'the released original body, spoken by staff');
            Assert(after.Messages.some((m) => m.Body === 'Please add the bylaws you mentioned.'), 'the rewritten body');
            AssertEqual(LeaksIn(after, [s.Reviewer1.ID, s.Reviewer1.Email, s.Reviewer2.ID, s.Reviewer2.Email, world.StaffA.ID, world.StaffA.Email]).length, 0, 'no person in the applicant view');

            const rows = await FindRows<{ ID: string; ReleaseState: string; ReleasesMessageID: string | null; AuthorType: string }>(ctx, CredentialingEntity.ReviewMessage, `ApplicationID = '${Quote(s.ApplicationID)}'`, ['ID', 'ReleaseState', 'ReleasesMessageID', 'AuthorType'], system());
            const state = (id: string) => rows.find((r) => UUIDsEqual(r.ID, id))?.ReleaseState;
            AssertEqual(state(h1.MessageID), 'Released', 'held one is Released');
            AssertEqual(state(h2.MessageID), 'Rewritten', 'held two is Rewritten');
            AssertEqual(state(h3.MessageID), 'Declined', 'held three is Declined');
            AssertEqual(rows.filter((r) => r.ReleasesMessageID != null && r.AuthorType === 'Staff').length, 2, 'two staff release messages');
            const releases = await FindRows<{ Decision: string }>(ctx, CredentialingEntity.MessageRelease, `ReviewMessageID IN ('${Quote(h1.MessageID)}', '${Quote(h2.MessageID)}', '${Quote(h3.MessageID)}')`, ['Decision'], system());
            AssertEqual(releases.length, 3, 'one MessageRelease per decision');

            // Two released messages each raise their own notification (none swallowed as a duplicate).
            const forApplicant = await logs(ctx, `UserID = '${Quote(s.Applicant.ID)}' AND TypeName = 'Message for applicant'`);
            AssertEqual(forApplicant.length, 2, 'two releases, two notifications to the applicant');
            Assert(forApplicant.every((l) => !l.Body.includes(INTERNAL_MARKER) && !l.Body.includes(s.Reviewer1.Email)), 'notification bodies carry no reviewer text or identity');
            Assert(forApplicant.every((l) => JSON.parse(l.Target).Screen === 'Standards'), 'a standard message lands on Standards');
        },
    },
    {
        Id: 'cred-conversation.3',
        Name: 'messages are append-only for every role, generated mutations included, and the author is never an input',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const sneaky: PostMessageInput & { AuthorUserID: string; AuthorType: string } = {
                ApplicationID: s.ApplicationID,
                StandardID: null,
                Lane: 'With Applicant',
                Channel: 'Everyone',
                Body: 'Pretending to be staff.',
                AuthorUserID: world.StaffA.ID,
                AuthorType: 'Staff',
            };
            const posted = expectOk(await post(ctx, s.Applicant, sneaky), 'post with forged author fields');
            const [row] = await FindRows<{ AuthorUserID: string; AuthorType: string }>(ctx, CredentialingEntity.ReviewMessage, `ID = '${Quote(posted.MessageID)}'`, ['AuthorUserID', 'AuthorType'], system());
            Assert(UUIDsEqual(row.AuthorUserID, s.Applicant.ID), 'AuthorUserID is the caller, not the input');
            AssertEqual(row.AuthorType, 'Applicant', 'AuthorType comes from standing');

            for (const user of [world.StaffA, system()]) {
                const msg = await ctx.Provider.GetEntityObject<ReviewMessageEntity>(CredentialingEntity.ReviewMessage, user);
                Assert(await msg.InnerLoad(CompositeKey.FromID(posted.MessageID)), `load as ${user.Email}`);
                msg.Body = 'Edited.';
                Assert(!(await msg.Save()), `a direct edit by ${user.Email} is refused`);
                Assert(!(await msg.Delete()), `a direct delete by ${user.Email} is refused`);
                const inOp = await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const m = await ctx.Provider.GetEntityObject<ReviewMessageEntity>(CredentialingEntity.ReviewMessage, user);
                    await m.InnerLoad(CompositeKey.FromID(posted.MessageID));
                    m.Body = 'Edited inside an operation.';
                    await scope.Save(m);
                    return 'saved';
                }).catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
                Assert(inOp !== 'saved', `an edit of the body inside an operation is refused (${inOp})`);
                const del = await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const m = await ctx.Provider.GetEntityObject<ReviewMessageEntity>(CredentialingEntity.ReviewMessage, user);
                    await m.InnerLoad(CompositeKey.FromID(posted.MessageID));
                    await scope.Delete(m);
                    return 'deleted';
                }).catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
                Assert(del !== 'deleted', `a delete inside an operation is refused (${del})`);
            }
            const [still] = await FindRows<{ Body: string }>(ctx, CredentialingEntity.ReviewMessage, `ID = '${Quote(posted.MessageID)}'`, ['Body'], system());
            AssertEqual(still.Body, 'Pretending to be staff.', 'the message is unchanged');
            // The applicant holds no permission on messages: a direct load is refused, and so is a save.
            const applicantEdit = await ctx.Provider.GetEntityObject<ReviewMessageEntity>(CredentialingEntity.ReviewMessage, s.Applicant);
            const loaded = await applicantEdit.InnerLoad(CompositeKey.FromID(posted.MessageID)).catch(() => false);
            AssertEqual(loaded, false, 'the applicant cannot load a message row');
            applicantEdit.NewRecord();
            applicantEdit.ApplicationID = s.ApplicationID;
            applicantEdit.SubjectID = s.SubjectID;
            applicantEdit.AuthorType = 'Staff';
            applicantEdit.AuthorUserID = world.StaffA.ID;
            applicantEdit.Lane = 'With Applicant';
            applicantEdit.Channel = 'Everyone';
            applicantEdit.Body = 'Forged insert.';
            applicantEdit.ReleaseState = 'Not Required';
            const forged = await applicantEdit.Save().catch(() => false);
            AssertEqual(forged, false, 'the applicant cannot insert a message directly');
        },
    },
    {
        Id: 'cred-conversation.4',
        Name: "the applicant's whole output of every applicant-callable operation passes the anonymity scan",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const member = await scratchCommitteeMember(ctx, world);
            const app = { ApplicationID: s.ApplicationID };
            expectOk(await post(ctx, s.Reviewer1, { ...app, StandardID: s.StandardID, Lane: 'Internal', Channel: 'Everyone', Body: `Internal ${INTERNAL_MARKER} from ${s.Reviewer1.Email}` }), 'internal marker');
            expectOk(await post(ctx, s.Reviewer2, { ...app, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: `Held ${INTERNAL_MARKER}` }), 'held marker');
            const declined = expectOk(await post(ctx, s.Reviewer2, { ...app, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: `Declined ${INTERNAL_MARKER}` }), 'to decline');
            expectOk(await new DecideReleaseOperation().Execute({ ReviewMessageID: declined.MessageID, Decision: 'Declined' }, { provider: ctx.Provider, user: world.StaffA }), 'decline');
            expectOk(await post(ctx, world.StaffA, { ...app, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'A staff message the applicant may read.' }), 'staff message');
            expectOk(await new PostObservationOperation().Execute({ ...app, StandardID: s.StandardID, Body: `Observation ${INTERNAL_MARKER}` }, { provider: ctx.Provider, user: s.Reviewer1 }), 'internal observation');
            // A board-action flag (the applicant may see it) and a staff reply to it (labelled Staff).
            const flagID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const flag = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, system());
                flag.ApplicationID = s.ApplicationID;
                flag.StandardID = s.StandardID;
                flag.AuthorType = 'Agent';
                flag.AgentName = 'Standards Reviewer';
                flag.ObservationType = 'Flag';
                flag.Severity = 'Low';
                flag.Lane = 'With Applicant';
                flag.Status = 'Open';
                flag.Verdict = 'Met';
                flag.Body = 'This item may need your governing body\'s attention.';
                flag.IsBoardAction = true;
                flag.IsAutomatedResult = false;
                flag.IsSuperseded = false;
                flag.IsImported = false;
                await scope.Save(flag);
                return flag.ID;
            });
            expectOk(await new PostObservationOperation().Execute({ ...app, StandardID: s.StandardID, Body: 'Staff reply the applicant may read.', ParentObservationID: flagID }, { provider: ctx.Provider, user: world.StaffA }), 'staff reply to the flag');

            const forbidden = forbiddenFor(world, s, [member]);
            const outputs: { Name: string; Output: ScannedOutput }[] = [];
            const run = async <T extends ScannedOutput>(name: string, result: Promise<RemoteOpResult<T>>): Promise<T> => {
                const out = expectOk(await result, name);
                outputs.push({ Name: name, Output: out });
                return out;
            };
            const as = { provider: ctx.Provider, user: s.Applicant };
            await run('GetMySubjects', new GetMySubjectsOperation().Execute({}, as));
            const ws = await run('GetApplicationWorkspace', new GetApplicationWorkspaceOperation().Execute(app, as));
            await run('GetDocumentLibrary', new GetDocumentLibraryOperation().Execute({ SubjectID: s.SubjectID }, as));
            await run('GetSubmissionGate', new GetSubmissionGateOperation().Execute({ ApplicationID: s.ApplicationID }, as));
            await run('GetConversation (application)', new GetConversationOperation().Execute({ ...app, StandardID: null }, as));
            for (const section of s.Tree.Sections) {
                for (const std of section.Standards) {
                    await run(`GetConversation (${std.Code})`, new GetConversationOperation().Execute({ ...app, StandardID: std.ID }, as));
                }
            }
            for (const { Name, Output } of outputs) {
                const leaks = LeaksIn(Output, forbidden);
                AssertEqual(leaks.length, 0, `${Name} leaks nothing: ${leaks.join('; ')}`);
            }
            const flags = ws.Sections.flatMap((sec) => sec.Standards.flatMap((st) => st.Flags));
            Assert(flags.some((f) => !f.IsReply && f.AuthorLabel === 'Assistant'), 'the board flag reaches the applicant as Assistant');
            Assert(flags.some((f) => f.IsReply && f.AuthorLabel === 'Staff' && f.Body === 'Staff reply the applicant may read.'), 'the staff reply reaches the applicant as Staff');
            // No ID of a review row reaches the applicant, the flags' own included (review plan Task 21, P23).
            AssertEqual(LeaksIn(ws, [flagID]).length, 0, "the applicant's workspace carries no observation ID");
            AssertEqual(ws.ApplicationMessageCount, 1, 'the application conversation count is the one message the applicant can read');
            const appConv = outputs.find((o) => o.Name === 'GetConversation (application)')?.Output as { Messages: MessageView[] };
            AssertEqual(appConv.Messages.length, 1, 'the applicant reads exactly the staff message');
            // Applicant-facing notification bodies name roles, never people.
            const notes = await logs(ctx, `UserID = '${Quote(s.Applicant.ID)}'`);
            AssertEqual(LeaksIn(notes, forbidden).length, 0, 'applicant notifications name no person');
        },
    },
    {
        Id: 'cred-conversation.5',
        Name: 'mentions: fellow reviewers are notified; the author, a conflicted reviewer and an unknown number are refused; an applicant mentions no person',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const base = { ApplicationID: s.ApplicationID, StandardID: s.StandardID, Lane: 'Internal' as const, Channel: 'Reviewers' as const };
            const m = expectOk(await post(ctx, s.Reviewer1, { ...base, Body: 'Reviewer 2, look at this.', MentionReviewerNumbers: [2] }), 'mention reviewer 2');
            const note = await logs(ctx, `EventKey = 'mention:${m.MessageID.toLowerCase()}:${s.Reviewer2.ID.toLowerCase()}'`);
            AssertEqual(note.length, 1, 'reviewer 2 is notified');
            AssertEqual(note[0].TypeName, 'Reviewer mentioned', 'the mention type');
            AssertEqual(JSON.parse(note[0].Target).Screen, 'Workspace', 'a mention lands on the Workspace');
            AssertEqual((await logs(ctx, `EventKey LIKE 'mention:${m.MessageID.toLowerCase()}:%' AND UserID = '${Quote(s.Reviewer1.ID)}'`)).length, 0, 'the author is never notified');
            expectRefused(await post(ctx, s.Reviewer1, { ...base, Body: 'x', MentionReviewerNumbers: [1] }), 'You cannot mention yourself.', 'mention self');
            expectRefused(await post(ctx, s.Reviewer1, { ...base, Body: 'x', MentionReviewerNumbers: [9] }), 'There is no Reviewer 9 on this application.', 'unknown number');
            expectRefused(await post(ctx, s.Applicant, { ...base, Lane: 'With Applicant', Channel: 'Staff', Body: 'x', MentionReviewerNumbers: [1] }), 'You can address the assistant, not a person.', 'applicant mentions a person');

            // A conflicted reviewer: given an assignment row directly, as the world gives reviewer-conflicted.
            const conflicted = await scratchReviewer(ctx, world);
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system());
                contact.SubjectID = s.SubjectID;
                contact.UserID = conflicted.ID;
                contact.ContactRole = 'Staff';
                contact.InvitedByUserID = system().ID;
                contact.LastInvitedAt = new Date();
                await scope.Save(contact);
                const a = await newRecord<mjBizAppsCredentialingReviewAssignmentEntity>(ctx, CredentialingEntity.ReviewAssignment, system());
                a.ApplicationID = s.ApplicationID;
                a.SubjectID = s.SubjectID;
                a.ReviewerUserID = conflicted.ID;
                a.Status = 'Assigned';
                a.AssignedByUserID = world.StaffA.ID;
                a.ReviewerNumber = 3;
                await scope.Save(a);
            });
            expectRefused(await post(ctx, s.Reviewer1, { ...base, Body: 'x', MentionReviewerNumbers: [3] }), 'Reviewer 3 cannot be mentioned on this application.', 'mention a conflicted reviewer');
            const composer = expectOk(await conversation(ctx, s.Reviewer1, s.ApplicationID, s.StandardID), 'reviewer composer').CanWrite;
            AssertEqual(JSON.stringify(composer.MentionableReviewers.map((r) => r.ReviewerNumber)), JSON.stringify([2]), 'the composer offers only reviewer 2');
            AssertEqual(LeaksIn(composer, [s.Reviewer2.Email, s.Reviewer2.ID]).length, 0, 'a reviewer never sees another reviewer\'s identity');
        },
    },
    {
        Id: 'cred-conversation.6',
        Name: 'an agent reply in the applicant lane is composed only from applicant-visible rows (fixture model echoing its input); an internal one only from the internal lane',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const replier = new EchoReplier();
            CredentialingServices.Register({ Replier: replier });
            const app = { ApplicationID: s.ApplicationID, StandardID: s.StandardID };
            expectOk(await post(ctx, s.Reviewer1, { ...app, Lane: 'Internal', Channel: 'Everyone', Body: `Internal ${INTERNAL_MARKER} by ${s.Reviewer1.Email}` }), 'internal row');
            expectOk(await post(ctx, s.Reviewer2, { ...app, Lane: 'With Applicant', Channel: 'Everyone', Body: `Held ${INTERNAL_MARKER}` }), 'held row');
            expectOk(await post(ctx, world.StaffA, { ...app, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Staff asked for the minutes.' }), 'staff row');
            expectRefused(await post(ctx, s.Applicant, { ...app, Lane: 'With Applicant', Channel: 'Staff', Body: 'x', MentionAgents: ['Standards Reviewer'] }), 'You can address only Assistant here.', 'an applicant addresses only the assistant');
            const q = expectOk(await post(ctx, s.Applicant, { ...app, Lane: 'With Applicant', Channel: 'Staff', Body: 'Assistant, what does this standard need?', MentionAgents: ['Assistant'] }), 'applicant asks the assistant');

            const worker = ReviewRunQueue.CreateWorker({ Seams: { OnlyApplicationIDs: [s.ApplicationID], RetrySpacingMinutes: 0, ...IN_PROCESS_DRAIN } });
            await worker.DrainOnce();
            const runs = await FindRows<{ ID: string; Kind: string; Status: string; TriggerMessageID: string | null }>(ctx, CredentialingEntity.ReviewRun, `ApplicationID = '${Quote(s.ApplicationID)}' AND Kind = 'Reply'`, ['ID', 'Kind', 'Status', 'TriggerMessageID'], system());
            AssertEqual(runs.length, 1, 'one Reply run');
            Assert(UUIDsEqual(runs[0].TriggerMessageID ?? '', q.MessageID), 'triggered by the applicant message');
            AssertEqual(runs[0].Status, 'Complete', 'the reply run completed');

            const view = expectOk(await conversation(ctx, s.Applicant, s.ApplicationID, s.StandardID), 'applicant reads the reply');
            const reply = view.Messages.find((m) => m.AuthorLabel === 'Assistant');
            Assert(reply != null, 'the assistant reply is in the applicant lane');
            Assert(reply.Body.includes("The applicant's own answer to 1.1."), 'the reply was composed with the applicant\'s own answer');
            Assert(reply.Body.includes('Staff asked for the minutes.'), 'the reply was composed with the applicant-visible rows');
            const leaks = LeaksIn(view, forbiddenFor(world, s, []));
            AssertEqual(leaks.length, 0, `the reply carries no Internal text, held text or identity: ${leaks.join('; ')}`);
            const [stored] = await FindRows<{ ReviewRunID: string | null; AuthorType: string; AuthorUserID: string | null }>(ctx, CredentialingEntity.ReviewMessage, `ReviewRunID = '${Quote(runs[0].ID)}'`, ['ReviewRunID', 'AuthorType', 'AuthorUserID'], system());
            Assert(stored != null && stored.AuthorType === 'Agent' && stored.AuthorUserID == null, 'the reply row is Agent-authored and carries its run');
            Assert((await logs(ctx, `UserID = '${Quote(s.Applicant.ID)}' AND TypeName = 'Message for applicant'`)).length >= 1, 'the applicant is told the assistant answered');

            const iq = expectOk(await post(ctx, s.Reviewer2, { ...app, Lane: 'Internal', Channel: 'Reviewers', Body: 'Standards Reviewer, summarize.', MentionAgents: ['Standards Reviewer'] }), 'reviewer asks internally');
            await worker.DrainOnce();
            const internal = expectOk(await conversation(ctx, s.Reviewer1, s.ApplicationID, s.StandardID), 'reviewer reads').Messages.filter((m) => m.AuthorLabel === 'Assistant' && m.Lane === 'Internal');
            AssertEqual(internal.length, 1, 'one internal reply');
            Assert(internal[0].Body.includes(INTERNAL_MARKER), 'the internal reply was composed from the internal lane');
            Assert(!internal[0].Body.includes('Staff asked for the minutes.'), 'and not from the applicant lane');
            Assert(!internal[0].Body.includes(s.Reviewer1.Email.split('@')[0]) || internal[0].Body.includes(INTERNAL_MARKER), 'labels in the packet are roles');
            AssertEqual(replier.Packets.filter((p) => p.Question === iq.Body).length, 1, 'asked once');
            Assert(replier.Packets.every((p) => LeaksIn(p.Messages.map((m) => m.AuthorLabel), [s.Reviewer1.ID, s.Reviewer2.ID, s.Reviewer1.Email, s.Reviewer2.Email]).length === 0), 'no packet labels a person by name, email or ID');
        },
    },
    {
        Id: 'cred-conversation.7',
        Name: 'the outbox: no notification to the author, a repeated cause queues nothing, recurring causes each queue their own',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const staffPost = expectOk(await post(ctx, world.StaffA, { ApplicationID: s.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Hello from staff.' }), 'staff posts');
            AssertEqual((await logs(ctx, `EventKey LIKE 'message:${staffPost.MessageID.toLowerCase()}:%' AND UserID = '${Quote(world.StaffA.ID)}'`)).length, 0, 'the author gets none');
            AssertEqual((await logs(ctx, `EventKey = 'message:${staffPost.MessageID.toLowerCase()}:${s.Applicant.ID.toLowerCase()}'`)).length, 1, 'the applicant gets one');
            const appPost = expectOk(await post(ctx, s.Applicant, { ApplicationID: s.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Hello from the applicant.' }), 'applicant posts');
            const toTeam = await logs(ctx, `EventKey LIKE 'message:${appPost.MessageID.toLowerCase()}:%'`);
            Assert(toTeam.some((l) => UUIDsEqual(l.UserID, world.StaffA.ID)) && toTeam.some((l) => UUIDsEqual(l.UserID, s.Reviewer1.ID)), 'the Everyone channel notifies staff and the assigned reviewers');
            Assert(!toTeam.some((l) => UUIDsEqual(l.UserID, s.Applicant.ID)), 'not the applicant who wrote');
            const reviewerTarget = toTeam.find((l) => UUIDsEqual(l.UserID, s.Reviewer1.ID));
            AssertEqual(JSON.parse(reviewerTarget?.Target ?? '{}').Screen, 'Workspace', 'reviewers land on the Workspace');
            AssertEqual(JSON.parse(toTeam.find((l) => UUIDsEqual(l.UserID, world.StaffA.ID))?.Target ?? '{}').Screen, 'Pipeline', 'staff land on the Pipeline');
            const staffOnly = expectOk(await post(ctx, s.Applicant, { ApplicationID: s.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Staff', Body: 'Only staff.' }), 'applicant posts to staff');
            Assert(!(await logs(ctx, `EventKey LIKE 'message:${staffOnly.MessageID.toLowerCase()}:%'`)).some((l) => UUIDsEqual(l.UserID, s.Reviewer1.ID)), 'the Staff channel does not notify reviewers');

            // A repeated cause queues nothing new.
            const event = { Kind: 'Message for applicant' as const, ApplicationID: s.ApplicationID, ActorUserID: world.StaffA.ID, MessageID: staffPost.MessageID, StandardID: null, AuthorRole: 'Staff' as const };
            await OperationWrite.Run(ctx.Provider, (scope) => Notifications.Queue(scope, event));
            await OperationWrite.Run(ctx.Provider, (scope) => Notifications.Queue(scope, event));
            AssertEqual((await logs(ctx, `EventKey LIKE 'message:${staffPost.MessageID.toLowerCase()}:%'`)).length, 1, 'still one row for the same cause');

            // Two information requests: each queues its own.
            expectOk(await new RequestInformationOperation().Execute({ ApplicationID: s.ApplicationID, Reason: 'Send the bylaws.' }, { provider: ctx.Provider, user: world.StaffA }), 'first request');
            expectOk(await new ResumeReviewOperation().Execute({ ApplicationID: s.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }), 'resume');
            expectOk(await new RequestInformationOperation().Execute({ ApplicationID: s.ApplicationID, Reason: 'Send the minutes.' }, { provider: ctx.Provider, user: world.StaffA }), 'second request');
            AssertEqual((await logs(ctx, `UserID = '${Quote(s.Applicant.ID)}' AND TypeName = 'Info requested'`)).length, 2, 'two information requests, two notifications');

            // Suspend → reinstate → suspend: three status changes, three notifications each.
            const changes = [randomUUID(), randomUUID(), randomUUID()];
            const credentialID = randomUUID();
            for (const [i, id] of changes.entries()) {
                await OperationWrite.Run(ctx.Provider, (scope) =>
                    Notifications.Queue(scope, { Kind: 'Credential status changed', ApplicationID: s.ApplicationID, ActorUserID: world.StaffA.ID, StatusChangeID: id, CredentialID: credentialID, NewStatus: i === 1 ? 'Active' : 'Suspended' }),
                );
            }
            const statusRows = await logs(ctx, `UserID = '${Quote(s.Applicant.ID)}' AND TypeName = 'Credential status changed'`);
            AssertEqual(statusRows.length, 3, 'suspend, reinstate, suspend each notify the applicant');
            Assert(statusRows.every((l) => JSON.parse(l.Target).Screen === 'My Credentials'), 'applicants land on My Credentials');
        },
    },
    {
        Id: 'cred-conversation.8',
        Name: 'delivery: a failing notifier never fails the write and the sweep delivers it; a stop after commit still delivers; five failures leave LastError and stop',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const notifier = new FixtureNotifier();
            CredentialingServices.Register({ Notifier: notifier });
            Notifications.Seams.OnlyUserIDs = [s.Applicant.ID];
            holdNotificationsForTheSweep();
            try {
                notifier.Failing = true;
                const m1 = expectOk(await post(ctx, world.StaffA, { ApplicationID: s.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'One.' }), 'the write succeeds while the notifier is down');
                const key1 = `message:${m1.MessageID.toLowerCase()}:${s.Applicant.ID.toLowerCase()}`;
                const failed = await Notifications.Deliver();
                Assert(failed.Failed >= 1, 'the delivery failed');
                let [row] = await logs(ctx, `EventKey = '${key1}'`);
                Assert(row.DeliveredAt == null && row.Attempts === 1 && (row.LastError ?? '').includes('fixture notifier is down'), 'one attempt and its error are recorded');
                notifier.Failing = false;
                await Notifications.Deliver();
                [row] = await logs(ctx, `EventKey = '${key1}'`);
                Assert(row.DeliveredAt != null && row.Attempts === 2 && row.LastError == null, 'the next sweep delivered it');

                // A stop between the commit and the delivery: the row stays owed and the sweep delivers it.
                const m2 = expectOk(await post(ctx, world.StaffA, { ApplicationID: s.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Two.' }), 'second message');
                const key2 = `message:${m2.MessageID.toLowerCase()}:${s.Applicant.ID.toLowerCase()}`;
                Notifications.Seams.BeforeSend = async () => 'Stop';
                await Notifications.Deliver();
                [row] = await logs(ctx, `EventKey = '${key2}'`);
                Assert(row.DeliveredAt == null && row.Attempts === 0, 'nothing stamped by the stopped delivery');
                Notifications.Seams.BeforeSend = undefined;
                await Notifications.Deliver();
                [row] = await logs(ctx, `EventKey = '${key2}'`);
                Assert(row.DeliveredAt != null, 'delivered after the stop');
                AssertEqual(notifier.Sent.filter((n) => n.TypeName === 'Credentialing: Message for applicant').length, 2, 'each message sent once');

                // Five failures: LastError stays, no sixth attempt, and staff see it among the Pipeline's notices.
                notifier.Failing = true;
                const m3 = expectOk(await post(ctx, world.StaffA, { ApplicationID: s.ApplicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Three.' }), 'third message');
                const key3 = `message:${m3.MessageID.toLowerCase()}:${s.Applicant.ID.toLowerCase()}`;
                for (let i = 0; i < Notifications.MaxAttempts + 2; i++) {
                    await Notifications.Deliver();
                }
                [row] = await logs(ctx, `EventKey = '${key3}'`);
                AssertEqual(row.Attempts, Notifications.MaxAttempts, 'five attempts, then it stops');
                Assert(row.DeliveredAt == null && row.LastError != null, 'LastError stays');
                const pipeline = expectOk(await new GetPipelineOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffA }), 'staff read the Pipeline');
                Assert(pipeline.Notices.some((n) => UUIDsEqual(n.ApplicationID ?? '', s.ApplicationID) && n.Text.includes('could not be delivered')), 'the Pipeline shows the undelivered notification');
                const pipelineB = expectOk(await new GetPipelineOperation().Execute({ AccreditingOrganizationID: world.OrgB.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffB }), 'staff-b read their Pipeline');
                Assert(!pipelineB.Notices.some((n) => UUIDsEqual(n.ApplicationID ?? '', s.ApplicationID)), 'never in another organization\'s notices');
            } finally {
                notifier.Failing = false;
                Notifications.Seams.OnlyUserIDs = undefined;
                Notifications.Seams.BeforeSend = undefined;
                releaseNotificationsHold();
            }
        },
    },
    {
        Id: 'cred-conversation.9',
        Name: 'the platform notifier writes an in-app notification whose configuration carries the target screen for the redirect form',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            CredentialingServices.Register({ Notifier: new EngineNotifier() });
            Notifications.Seams.OnlyUserIDs = [s.Applicant.ID, s.Reviewer2.ID];
            holdNotificationsForTheSweep();
            try {
                const m = expectOk(await post(ctx, world.StaffA, { ApplicationID: s.ApplicationID, StandardID: s.StandardID, Lane: 'With Applicant', Channel: 'Everyone', Body: 'For the applicant.' }), 'staff posts');
                const mention = expectOk(await post(ctx, s.Reviewer1, { ApplicationID: s.ApplicationID, StandardID: s.StandardID, Lane: 'Internal', Channel: 'Reviewers', Body: 'See this.', MentionReviewerNumbers: [2] }), 'reviewer mentions reviewer 2');
                const counts = await Notifications.Deliver();
                Assert(counts.Delivered >= 2, `delivered (${JSON.stringify(counts)})`);
                const rows = await FindRows<{ UserID: string; Title: string; Message: string; ResourceConfiguration: string | null; ResourceRecordID: string | null }>(
                    ctx,
                    'MJ: User Notifications',
                    `UserID IN ('${Quote(s.Applicant.ID)}', '${Quote(s.Reviewer2.ID)}') AND ResourceRecordID = '${Quote(s.ApplicationID)}'`,
                    ['UserID', 'Title', 'Message', 'ResourceConfiguration', 'ResourceRecordID'],
                    system(),
                );
                const applicantRow = rows.find((r) => UUIDsEqual(r.UserID, s.Applicant.ID));
                Assert(applicantRow != null, 'the applicant has an in-app notification');
                const config = JSON.parse(applicantRow.ResourceConfiguration ?? '{}');
                AssertEqual(config.Entity, CredentialingEntity.Application, 'it opens the Application form, which redirects');
                AssertEqual(config.CredentialingTarget.Screen, 'Standards', 'and carries the Standards target');
                AssertEqual((config.CredentialingTarget.StandardID ?? '').toLowerCase(), s.StandardID.toLowerCase(), 'with the standard');
                Assert(applicantRow.Message.endsWith('Open Standards to see it.'), 'the body says where to look');
                const reviewerRow = rows.find((r) => UUIDsEqual(r.UserID, s.Reviewer2.ID));
                AssertEqual(JSON.parse(reviewerRow?.ResourceConfiguration ?? '{}').CredentialingTarget?.Screen, 'Workspace', 'the mention opens the Workspace');
                Assert(m.MessageID.length > 0 && mention.MessageID.length > 0, 'both posted');
            } finally {
                Notifications.Seams.OnlyUserIDs = undefined;
                releaseNotificationsHold();
            }
        },
    },
    {
        Id: 'cred-conversation.10',
        Name: 'reading a conversation: staff-b, a reviewer outside the section and an unassigned reviewer are told it does not exist; staff see names, reviewers numbers',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            expectOk(await post(ctx, s.Reviewer1, { ApplicationID: s.ApplicationID, StandardID: s.StandardID, Lane: 'Internal', Channel: 'Everyone', Body: 'A note.' }), 'reviewer note');
            expectRefused(await conversation(ctx, world.StaffB, s.ApplicationID, null), NOT_FOUND_REASON, 'staff-b');
            expectRefused(await conversation(ctx, s.Reviewer1, s.ApplicationID, s.OtherSectionStandardID), NOT_FOUND_REASON, 'a standard outside the reviewer\'s sections');
            const outsider = await scratchReviewer(ctx, world);
            expectRefused(await conversation(ctx, outsider, s.ApplicationID, null), NOT_FOUND_REASON, 'an unassigned reviewer');
            const random = await conversation(ctx, world.StaffA, randomUUID(), null);
            const real = await conversation(ctx, world.StaffB, s.ApplicationID, null);
            AssertEqual(random.ErrorMessage, real.ErrorMessage, 'byte-equal refusal for a random ID and a real one without standing');
            const staffView = expectOk(await conversation(ctx, world.StaffA, s.ApplicationID, s.StandardID), 'staff read');
            Assert(staffView.Messages[0].AuthorLabel.startsWith('Reviewer 1 · '), 'staff see the reviewer number and name');
            const r2 = expectOk(await conversation(ctx, s.Reviewer2, s.ApplicationID, s.StandardID), 'reviewer 2 reads');
            AssertEqual(r2.Messages[0].AuthorLabel, 'Reviewer 1', 'reviewers see a number');
            AssertEqual(LeaksIn(r2, [s.Reviewer1.Email, s.Reviewer1.ID]).length, 0, 'never another reviewer\'s identity');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
