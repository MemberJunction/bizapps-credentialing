/**
 * `cred-collaboration` — server-transport checks for layering plan Task 14 (`CRD-37 - Collaboration`):
 * desired-state Collaboration team space reconciliation via `CollaborationSync`, durable task-graph
 * triggers on submission, assignment create/withdraw, organization membership create/delete, and
 * application status change, plus the nightly `Credentialing: Repair Team Spaces` Record Process.
 */
import { randomUUID } from 'node:crypto';
import type { ActionParam, ActionResult } from '@memberjunction/actions-base';
import { ActionEngineServer } from '@memberjunction/actions';
import { CompositeKey, type BaseEntity, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type {
    mjBizAppsCollaborationSpaceAnchorEntity,
    mjBizAppsCollaborationSpaceEntity,
    mjBizAppsCollaborationSpaceMemberEntity,
} from '@mj-biz-apps/collaboration-entities';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    CloseApplicationOperation,
    CREDENTIALING_SPACE_TYPES,
    CREDENTIALING_SYNC_SOURCE,
    CreateCommitteeOperation,
    CreateOrganizationOperation,
    CredentialingEntity,
    GetTeamSpacesOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    RecordDecisionOperation,
    SaveDecisionOperation,
    SubmitApplicationOperation,
    WithdrawApplicationOperation,
    WithdrawAssignmentOperation,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    CollaborationSync,
    OperationWrite,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingOrganizationMembershipEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, COMMITTEE_TYPE_NAME, COMMITTEE_TYPES_ENTITY, EnsureUser, GetOrLoadWorld, STAFF_ROLE } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { REVIEWER_ROLE } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';

type SpaceEntity = mjBizAppsCollaborationSpaceEntity;
type SpaceAnchorEntity = mjBizAppsCollaborationSpaceAnchorEntity;
type SpaceMemberEntity = mjBizAppsCollaborationSpaceMemberEntity;

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';
const SPACE_TYPES_ENTITY = 'MJ_BizApps_Collaboration: Space Types';
const SPACE_ANCHORS_ENTITY = 'MJ_BizApps_Collaboration: Space Anchors';
const SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';
const SPACE_ROLE_TYPES_ENTITY = 'MJ_BizApps_Collaboration: Space Role Types';
const RECORD_PROCESSES_ENTITY = 'MJ: Record Processes';
const SCHEDULED_JOBS_ENTITY = 'MJ: Scheduled Jobs';

const ACTION_RECONCILE_APP = 'Credentialing: Reconcile Team Spaces';
const ACTION_RECONCILE_ORG = 'Credentialing: Reconcile Organization Team Spaces';
const REPAIR_RECORD_PROCESS_ID = 'A33E0183-4BAE-4989-A7B4-342BB90315BC';
const DAY_MS = 86_400_000;

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-collaboration checks');
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

async function delayMs(ms: number): Promise<void> {
    await new Promise((r) => setTimeout(r, ms));
}

async function pollUntil<T>(fn: () => Promise<T | null>, timeoutMs: number, label: string): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const result = await fn();
        if (result != null) {
            return result;
        }
        await delayMs(250);
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${label}`);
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

interface ApplicationSpacesSnapshot {
    /** The application's own space: the `Spaces` row whose ID is the application's (IS-A). */
    ApplicationSpace: SpaceEntity | null;
    /** The application space's children of type `review-panel` (one at most once reconciled). */
    ReviewPanelSpaces: SpaceEntity[];
    ReviewPanelSpace: SpaceEntity | null;
    /** Anchors on the application space: none, since the space is its record. */
    ApplicationAnchors: SpaceAnchorEntity[];
    /** Primary anchors on the review panel, which stays anchored to its application. */
    PanelAnchors: SpaceAnchorEntity[];
    ApplicationMembers: SpaceMemberEntity[];
    PanelMembers: SpaceMemberEntity[];
    OwnerRoleID: string;
    MemberRoleID: string;
    ClientMemberRoleID: string;
}

/**
 * The application's spaces, read by ID: the `Spaces` row whose ID is the application's (IS-A), its review panel (the
 * child of type `review-panel`), their anchors and their seats.
 */
async function loadApplicationSpaces(ctx: IntegrationCheckContext, applicationID: string): Promise<ApplicationSpacesSnapshot> {
    const system = sys();
    const spaceTypes = await FindRows<{ ID: string; Code: string }>(
        ctx,
        SPACE_TYPES_ENTITY,
        `Code IN ('${CREDENTIALING_SPACE_TYPES.Application}', '${CREDENTIALING_SPACE_TYPES.ReviewPanel}')`,
        ['ID', 'Code'],
        system,
    );
    const roleTypes = await FindRows<{ ID: string; Code: string }>(
        ctx,
        SPACE_ROLE_TYPES_ENTITY,
        `Code IN ('owner', 'member', 'client-member')`,
        ['ID', 'Code'],
        system,
    );
    const appTypeID = spaceTypes.find((t) => t.Code === CREDENTIALING_SPACE_TYPES.Application)?.ID;
    const panelTypeID = spaceTypes.find((t) => t.Code === CREDENTIALING_SPACE_TYPES.ReviewPanel)?.ID;
    const ownerRoleID = roleTypes.find((r) => r.Code === 'owner')?.ID ?? '';
    const memberRoleID = roleTypes.find((r) => r.Code === 'member')?.ID ?? '';
    const clientMemberRoleID = roleTypes.find((r) => r.Code === 'client-member')?.ID ?? '';
    Assert(
        appTypeID != null && panelTypeID != null && ownerRoleID !== '' && memberRoleID !== '' && clientMemberRoleID !== '',
        'Collaboration space types and role types exist',
    );

    const appID = Quote(applicationID);
    const spaces = await FindRows<SpaceEntity>(
        ctx,
        SPACES_ENTITY,
        `ID = '${appID}' OR (ParentID = '${appID}' AND SpaceTypeID = '${Quote(panelTypeID)}')`,
        ['ID', 'Name', 'SpaceTypeID', 'ParentID', 'InheritsMembership', 'OwnerID', 'ClosedAt'],
        system,
    );
    const appSpace = spaces.find((s) => UUIDsEqual(s.ID, applicationID)) ?? null;
    if (appSpace != null) {
        Assert(UUIDsEqual(appSpace.SpaceTypeID, appTypeID), `space ${applicationID} is a credential-application space`);
    }
    const panelSpaces = spaces.filter((s) => UUIDsEqual(s.SpaceTypeID, panelTypeID));

    let anchors: SpaceAnchorEntity[] = [];
    let members: SpaceMemberEntity[] = [];
    if (spaces.length > 0) {
        const list = spaces.map((s) => `'${Quote(s.ID)}'`).join(', ');
        anchors = await FindRows<SpaceAnchorEntity>(
            ctx,
            SPACE_ANCHORS_ENTITY,
            `SpaceID IN (${list})`,
            ['ID', 'SpaceID', 'SpaceTypeID', 'EntityID', 'RecordID', 'Role', 'IsPrimary'],
            system,
        );
        members = await FindRows<SpaceMemberEntity>(
            ctx,
            SPACE_MEMBERS_ENTITY,
            `SpaceID IN (${list})`,
            ['ID', 'SpaceID', 'UserID', 'SpaceRoleTypeID', 'Status', 'SyncSource'],
            system,
        );
    }

    const panelSpace = panelSpaces[0] ?? null;
    return {
        ApplicationSpace: appSpace,
        ReviewPanelSpaces: panelSpaces,
        ReviewPanelSpace: panelSpace,
        ApplicationAnchors: appSpace ? anchors.filter((a) => UUIDsEqual(a.SpaceID, appSpace.ID)) : [],
        PanelAnchors: anchors.filter((a) => panelSpaces.some((p) => UUIDsEqual(p.ID, a.SpaceID)) && Boolean(a.IsPrimary)),
        ApplicationMembers: appSpace ? members.filter((m) => UUIDsEqual(m.SpaceID, appSpace.ID)) : [],
        PanelMembers: panelSpace ? members.filter((m) => UUIDsEqual(m.SpaceID, panelSpace.ID)) : [],
        OwnerRoleID: ownerRoleID,
        MemberRoleID: memberRoleID,
        ClientMemberRoleID: clientMemberRoleID,
    };
}

/**
 * Asserts that every seat `user` holds (any not Removed) is a `client-member` seat on an application space of a
 * subject it is a contact of, and that it holds at least one such seat.
 */
async function assertOnlyOwnClientMemberSeats(ctx: IntegrationCheckContext, user: UserInfo, label: string): Promise<void> {
    const system = sys();
    const contactSubjects = await FindRows<{ SubjectID: string }>(
        ctx,
        CredentialingEntity.SubjectContact,
        `UserID = '${Quote(user.ID)}'`,
        ['SubjectID'],
        system,
    );
    Assert(contactSubjects.length > 0, `${label} is a contact of a subject`);
    const subjectList = contactSubjects.map((c) => `'${Quote(c.SubjectID)}'`).join(', ');
    const ownApplications = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Application, `SubjectID IN (${subjectList})`, ['ID'], system);
    const clientMember = await FindRows<{ ID: string }>(ctx, SPACE_ROLE_TYPES_ENTITY, `Code = 'client-member'`, ['ID'], system);
    Assert(clientMember.length === 1, 'the client-member seat role exists');

    const seats = await FindRows<{ ID: string; SpaceID: string; SpaceRoleTypeID: string; Status: string }>(
        ctx,
        SPACE_MEMBERS_ENTITY,
        `UserID = '${Quote(user.ID)}' AND Status <> 'Removed'`,
        ['ID', 'SpaceID', 'SpaceRoleTypeID', 'Status'],
        system,
    );
    Assert(seats.length > 0, `${label} holds a seat on its own application`);
    for (const seat of seats) {
        Assert(
            UUIDsEqual(seat.SpaceRoleTypeID, clientMember[0].ID),
            `${label}'s seat ${seat.ID} is client-member (got role ${seat.SpaceRoleTypeID})`,
        );
        Assert(
            ownApplications.some((a) => UUIDsEqual(a.ID, seat.SpaceID)),
            `${label}'s seat ${seat.ID} is on one of its own application spaces (space ${seat.SpaceID})`,
        );
    }
}

async function scratchCollaborationTree(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    committeeID: string | null,
    opts?: { RequiresScreening?: boolean; RequiresExecutiveApproval?: boolean; CommitteeCaller?: UserInfo },
): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: accreditingOrganizationID,
            Program: {
                Name: `Collab Program ${h}`,
                ProgramType: 'Certification',
                SubjectType: 'Person',
                SubjectNoun: 'professional',
                CredentialPrefix: `CL${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: committeeID,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Core',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Collab check standard 1.1 (${h}).`,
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
    if (tree.Version.CommitteeID == null && opts?.CommitteeCaller != null) {
        const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`, ['ID']);
        Assert(types.length > 0, `committee type '${COMMITTEE_TYPE_NAME}' exists`);
        const createdCommittee = expectOk(
            await new CreateCommitteeOperation().Execute(
                {
                    ProgramID: tree.Program.ID,
                    Name: `Collab Deciding Committee ${h}`,
                    CommitteeTypeID: types[0].ID,
                },
                { provider: ctx.Provider, user: opts.CommitteeCaller },
            ),
            'CreateCommittee for scratch collaboration ProgramVersion',
        );
        tree.Version.CommitteeID = createdCommittee.CommitteeID;
    }
    tree.Version.RequiresScreening = opts?.RequiresScreening ?? false;
    tree.Version.RequiresExecutiveApproval = opts?.RequiresExecutiveApproval ?? false;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating scratch collaboration ProgramVersion');
    return tree;
}

async function scratchApplication(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    staffUserID: string,
    tree: ProgramTree,
    status: ApplicationStatus = 'Draft',
): Promise<{ SubjectID: string; ApplicationID: string; Applicant: UserInfo }> {
    const h = hex();
    const applicant = await EnsureUser(ctx, `collab.app.${h}@example.test`, `CollabApp${h}`, [APPLICANT_ROLE], 'CollabCheck');
    const system = sys();

    let subjectID = '';
    let applicationID = '';
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = accreditingOrganizationID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Collab Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = staffUserID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = status;
        app.Kind = 'Initial';
        app.SubmittedAt = status === 'Draft' ? null : new Date(Date.now() - DAY_MS);
        app.StageEnteredAt = status === 'Draft' ? null : new Date(Date.now() - DAY_MS);
        await scope.Save(app);
        applicationID = app.ID;

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.Status = 'Confirmed';
            resp.ResponseText = `Confirmed collaboration check answer ${h}.`;
            resp.SelfAssessment = 'Met';
            resp.AuthorType = 'Human';
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);
        }
    });

    return { SubjectID: subjectID, ApplicationID: applicationID, Applicant: applicant };
}

async function scratchOrgReviewer(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    emailPrefix: string,
    invitedByUserID: string,
): Promise<UserInfo> {
    const h = hex();
    const reviewer = await EnsureUser(ctx, `${emailPrefix}.${h}@example.test`, `CollabRev${h}`, [REVIEWER_ROLE], 'CollabRev');
    const system = sys();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const orgRev = await newRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(
            ctx,
            CredentialingEntity.OrganizationReviewer,
            system,
        );
        orgRev.AccreditingOrganizationID = accreditingOrganizationID;
        orgRev.UserID = reviewer.ID;
        orgRev.IsActive = true;
        orgRev.InvitedByUserID = invitedByUserID;
        await scope.Save(orgRev);
    });
    return reviewer;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-collaboration.1',
        Name: 'submission creates the application space and the review panel with staff seated',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Draft');

            // The application is its space (IS-A): a Draft has it from creation, with the contact in the Shared band.
            const before = await loadApplicationSpaces(ctx, app.ApplicationID);
            Assert(before.ApplicationSpace != null, 'Draft application has its application space');
            AssertEqual(before.ReviewPanelSpace, null, 'Draft application has no review-panel space');
            Assert(
                before.ApplicationMembers.some(
                    (m) =>
                        UUIDsEqual(m.UserID, app.Applicant.ID) &&
                        UUIDsEqual(m.SpaceRoleTypeID, before.ClientMemberRoleID) &&
                        m.Status === 'Active' &&
                        m.SyncSource === CREDENTIALING_SYNC_SOURCE,
                ),
                "Draft application space seats the subject's contact as client-member",
            );

            const submitted = expectOk(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, Attestation: null },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'SubmitApplication',
            );
            Assert(submitted.SubmittedAt != null, 'application submitted');

            const after = await pollUntil(
                async () => {
                    const snap = await loadApplicationSpaces(ctx, app.ApplicationID);
                    const staffInApp = snap.ApplicationMembers.some(
                        (m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active',
                    );
                    const staffInPanel = snap.PanelMembers.some(
                        (m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active',
                    );
                    return snap.ApplicationSpace != null && snap.ReviewPanelSpace != null && staffInApp && staffInPanel
                        ? snap
                        : null;
                },
                30_000,
                'submission durable reconcile creates application and review-panel spaces with staff seated',
            );

            AssertEqual(after.ApplicationAnchors.length, 0, 'the application space is its record and takes no anchor');
            AssertEqual(after.PanelAnchors.length, 1, 'one primary anchor for review-panel space');
            Assert(
                UUIDsEqual(after.ReviewPanelSpace!.ParentID, after.ApplicationSpace!.ID),
                'review-panel space is a child of application space',
            );
            Assert(!after.ReviewPanelSpace!.InheritsMembership, 'review-panel space is sealed (InheritsMembership = false)');

            const system = sys();
            const sysOwnerApp = after.ApplicationMembers.find(
                (m) => UUIDsEqual(m.UserID, system.ID) && UUIDsEqual(m.SpaceRoleTypeID, after.OwnerRoleID) && m.Status === 'Active',
            );
            const sysOwnerPanel = after.PanelMembers.find(
                (m) => UUIDsEqual(m.UserID, system.ID) && UUIDsEqual(m.SpaceRoleTypeID, after.OwnerRoleID) && m.Status === 'Active',
            );
            Assert(sysOwnerApp != null && sysOwnerPanel != null, 'system user holds active owner seat in both spaces');
        },
    },
    {
        Id: 'cred-collaboration.2',
        Name: 'assigning reviewer-a seats them in the panel only',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Draft');

            expectOk(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, Attestation: null },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'SubmitApplication',
            );
            expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AdvanceApplication to In Review',
            );
            const assigned = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: world.Review.ReviewerA.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AssignReviewer reviewer-a',
            );
            Assert(assigned.ReviewAssignmentID != null, 'assignment created');

            const snap = await pollUntil(
                async () => {
                    const s = await loadApplicationSpaces(ctx, app.ApplicationID);
                    const seatedInPanel = s.PanelMembers.find(
                        (m) => UUIDsEqual(m.UserID, world.Review.ReviewerA.ID) && m.Status === 'Active',
                    );
                    return seatedInPanel != null ? s : null;
                },
                30_000,
                'reviewer-a seated in review-panel space',
            );

            const revInPanel = snap.PanelMembers.find((m) => UUIDsEqual(m.UserID, world.Review.ReviewerA.ID));
            Assert(revInPanel != null && revInPanel.Status === 'Active', 'reviewer-a Active in review-panel');
            AssertEqual(revInPanel.SyncSource, CREDENTIALING_SYNC_SOURCE, 'reviewer-a seat SyncSource = credentialing');
            Assert(
                UUIDsEqual(revInPanel.SpaceRoleTypeID, snap.MemberRoleID),
                'reviewer-a holds member role in review-panel',
            );
            const revInApp = snap.ApplicationMembers.find((m) => UUIDsEqual(m.UserID, world.Review.ReviewerA.ID));
            AssertEqual(revInApp, undefined, 'reviewer-a holds no SpaceMember row in application space');
        },
    },
    {
        Id: 'cred-collaboration.3',
        Name: 'withdrawing the assignment removes the seat on the next reconcile and leaves manual seats alone',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'In Review');

            const assigned = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: world.Review.ReviewerA.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AssignReviewer',
            );

            const initialSnap = await pollUntil(
                async () => {
                    const s = await loadApplicationSpaces(ctx, app.ApplicationID);
                    return s.PanelMembers.some((m) => UUIDsEqual(m.UserID, world.Review.ReviewerA.ID) && m.Status === 'Active')
                        ? s
                        : null;
                },
                30_000,
                'initial reviewer seat active',
            );

            // Add a manual seat (SyncSource = null) as system user and verify reconcile preserves it.
            const manualUser = await EnsureUser(ctx, `collab.manual.${hex()}@example.test`, 'ManualSeat', [STAFF_ROLE], 'Collab');
            const manualSeat = await newRecord<SpaceMemberEntity>(ctx, SPACE_MEMBERS_ENTITY, sys());
            manualSeat.SpaceID = initialSnap.ReviewPanelSpace!.ID;
            manualSeat.UserID = manualUser.ID;
            manualSeat.SpaceRoleTypeID = initialSnap.MemberRoleID;
            manualSeat.Band = 'Team';
            manualSeat.Status = 'Active';
            manualSeat.SyncSource = null;
            await RequireSave(manualSeat, 'adding hand-added seat');

            expectOk(
                await new WithdrawAssignmentOperation().Execute(
                    { ReviewAssignmentID: assigned.ReviewAssignmentID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'WithdrawAssignment',
            );

            const afterSnap = await pollUntil(
                async () => {
                    const s = await loadApplicationSpaces(ctx, app.ApplicationID);
                    const revSeat = s.PanelMembers.find((m) => UUIDsEqual(m.UserID, world.Review.ReviewerA.ID));
                    return revSeat != null && revSeat.Status === 'Removed' ? s : null;
                },
                30_000,
                'withdrawn reviewer seat marked Removed',
            );

            const keptManual = afterSnap.PanelMembers.find((m) => UUIDsEqual(m.UserID, manualUser.ID));
            Assert(keptManual != null && keptManual.Status === 'Active', 'hand-added seat left Active');
        },
    },
    {
        Id: 'cred-collaboration.4',
        Name: 'staff-b is never seated in an org A space',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'In Review');

            await CollaborationSync.ReconcileApplication(app.ApplicationID);

            const snap = await loadApplicationSpaces(ctx, app.ApplicationID);
            Assert(snap.ApplicationSpace != null && snap.ReviewPanelSpace != null, 'spaces created');
            const staffBApp = snap.ApplicationMembers.find((m) => UUIDsEqual(m.UserID, world.StaffB.ID));
            const staffBPanel = snap.PanelMembers.find((m) => UUIDsEqual(m.UserID, world.StaffB.ID));
            AssertEqual(staffBApp, undefined, 'staff-b holds no SpaceMember row in OrgA application space');
            AssertEqual(staffBPanel, undefined, 'staff-b holds no SpaceMember row in OrgA review-panel space');
        },
    },
    {
        Id: 'cred-collaboration.5',
        Name: "the applicant contact holds only client-member seats on its own applications and a conflicted reviewer is seated only as the contact it is",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'In Review');
            await CollaborationSync.ReconcileApplication(app.ApplicationID);

            await assertOnlyOwnClientMemberSeats(ctx, app.Applicant, 'scratch applicant');

            // Reconcile the world In Review application (which has ReviewerA and ReviewerConflicted assigned).
            await CollaborationSync.ReconcileApplication(world.Review.InReviewApplicationID);
            const worldSnap = await loadApplicationSpaces(ctx, world.Review.InReviewApplicationID);
            Assert(worldSnap.ApplicationSpace != null && worldSnap.ReviewPanelSpace != null, 'world InReview application has spaces');
            const worldReviewerA = worldSnap.PanelMembers.find(
                (m) => UUIDsEqual(m.UserID, world.Review.ReviewerA.ID) && m.Status === 'Active',
            );
            Assert(worldReviewerA != null, 'world reviewer-a is seated in world review-panel');
            const conflictedPanel = worldSnap.PanelMembers.find((m) => UUIDsEqual(m.UserID, world.Review.ReviewerConflicted.ID));
            const conflictedApp = worldSnap.ApplicationMembers.find((m) => UUIDsEqual(m.UserID, world.Review.ReviewerConflicted.ID));
            AssertEqual(conflictedPanel, undefined, 'conflicted reviewer holds no SpaceMember row in review-panel');
            // The conflicted reviewer is a contact of the application's subject: it sits in the application space as that
            // contact (client-member, Shared band), never as a reviewer.
            Assert(
                conflictedApp != null && conflictedApp.Status === 'Active' && conflictedApp.SyncSource === 'credentialing',
                'conflicted reviewer holds its contact seat in the application space',
            );
            await assertOnlyOwnClientMemberSeats(ctx, world.Review.ReviewerConflicted, 'conflicted reviewer');

            await assertOnlyOwnClientMemberSeats(ctx, world.Applicants.SubjectOne.Contacts[0], 'world applicant-a');
        },
    },
    {
        Id: 'cred-collaboration.6',
        Name: 'closing or withdrawing an application closes its spaces',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID, {
                RequiresScreening: false,
                RequiresExecutiveApproval: false,
            });
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Draft');

            expectOk(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, Attestation: null },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'SubmitApplication',
            );
            expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AdvanceApplication In Review',
            );
            expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AdvanceApplication Committee',
            );

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const appRow = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    sys(),
                );
                Assert(await appRow.InnerLoad(CompositeKey.FromID(app.ApplicationID)), 'load committee application');
                appRow.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                await scope.Save(appRow);
            });

            const decision = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Denied',
                        Conditions: null,
                        EffectiveDate: new Date().toISOString().slice(0, 10),
                        LetterText: 'Application denied for collaboration close check.',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveDecision',
            );
            expectOk(
                await new RecordDecisionOperation().Execute(
                    { DecisionID: decision.DecisionID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'RecordDecision',
            );

            // Wait until spaces exist and are open before closing.
            await pollUntil(
                async () => {
                    const s = await loadApplicationSpaces(ctx, app.ApplicationID);
                    return s.ApplicationSpace != null && s.ReviewPanelSpace != null ? s : null;
                },
                30_000,
                'spaces exist before CloseApplication',
            );

            expectOk(
                await new CloseApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, Note: 'Closing check.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CloseApplication',
            );

            const closedSnap = await pollUntil(
                async () => {
                    const s = await loadApplicationSpaces(ctx, app.ApplicationID);
                    return s.ApplicationSpace?.ClosedAt != null && s.ReviewPanelSpace?.ClosedAt != null ? s : null;
                },
                30_000,
                'CloseApplication durable reconcile sets ClosedAt on application and review-panel spaces',
            );
            Assert(closedSnap.ApplicationSpace!.ClosedAt != null, 'application space ClosedAt set');
            Assert(closedSnap.ReviewPanelSpace!.ClosedAt != null, 'review-panel space ClosedAt set');

            // Also verify withdrawing a submitted application closes its spaces.
            const withdrawApp = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Submitted');
            await CollaborationSync.ReconcileApplication(withdrawApp.ApplicationID);
            expectOk(
                await new WithdrawApplicationOperation().Execute(
                    { ApplicationID: withdrawApp.ApplicationID, Reason: 'Applicant withdrew.' },
                    { provider: ctx.Provider, user: withdrawApp.Applicant },
                ),
                'WithdrawApplication',
            );
            await pollUntil(
                async () => {
                    const s = await loadApplicationSpaces(ctx, withdrawApp.ApplicationID);
                    return s.ApplicationSpace?.ClosedAt != null && s.ReviewPanelSpace?.ClosedAt != null ? s : null;
                },
                30_000,
                'WithdrawApplication durable reconcile sets ClosedAt',
            );
        },
    },
    {
        Id: 'cred-collaboration.7',
        Name: 'two reconciles in parallel leave one review panel under the application space',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Submitted');

            await Promise.all([
                CollaborationSync.ReconcileApplication(app.ApplicationID),
                CollaborationSync.ReconcileApplication(app.ApplicationID),
            ]);

            const snap = await loadApplicationSpaces(ctx, app.ApplicationID);
            AssertEqual(snap.ApplicationAnchors.length, 0, 'the application space takes no anchor');
            AssertEqual(snap.ReviewPanelSpaces.length, 1, 'exactly one review-panel space under the application space');
            AssertEqual(snap.PanelAnchors.length, 1, 'exactly one anchor for review-panel');
            Assert(snap.ApplicationSpace != null && snap.ReviewPanelSpace != null, 'both spaces exist once');
        },
    },
    {
        Id: 'cred-collaboration.8',
        Name: 'a reconcile that read the roster before a withdrawal cannot re-seat the reviewer',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'In Review');
            const rev = await scratchOrgReviewer(ctx, world.OrgA.ID, 'collab.race', world.StaffA.ID);

            const assigned = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AssignReviewer for race test',
            );

            await CollaborationSync.ReconcileApplication(app.ApplicationID);

            let paused = false;
            let resolvePaused!: () => void;
            const pausedPromise = new Promise<void>((r) => (resolvePaused = r));
            let resolveResume!: () => void;
            const resumePromise = new Promise<void>((r) => (resolveResume = r));

            let armed = true;
            CollaborationSync.Seams.AfterInitialRead = async (appID: string) => {
                if (armed && UUIDsEqual(appID, app.ApplicationID)) {
                    armed = false;
                    paused = true;
                    resolvePaused();
                    await Promise.race([resumePromise, delayMs(10_000)]);
                }
            };

            try {
                // Start A: reads the roster while reviewer is Assigned, then pauses before lock.
                const reconcileA = CollaborationSync.ReconcileApplication(app.ApplicationID);
                await Promise.race([pausedPromise, reconcileA]);
                Assert(paused, 'reconcile A paused after initial roster read');

                // Withdraw the assignment and run reconcile B to completion while A is paused.
                expectOk(
                    await new WithdrawAssignmentOperation().Execute(
                        { ReviewAssignmentID: assigned.ReviewAssignmentID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'WithdrawAssignment while reconcile A paused',
                );
                await CollaborationSync.ReconcileApplication(app.ApplicationID);

                const midSnap = await loadApplicationSpaces(ctx, app.ApplicationID);
                const midSeat = midSnap.PanelMembers.find((m) => UUIDsEqual(m.UserID, rev.ID));
                Assert(midSeat != null && midSeat.Status === 'Removed', 'reconcile B removed the seat');

                // Resume A: A acquires AuthoringLock.ForApplication, re-reads fresh roster, and does NOT re-seat rev.
                resolveResume();
                await reconcileA;

                const finalSnap = await loadApplicationSpaces(ctx, app.ApplicationID);
                const finalSeat = finalSnap.PanelMembers.find((m) => UUIDsEqual(m.UserID, rev.ID));
                Assert(finalSeat != null && finalSeat.Status === 'Removed', 'resumed reconcile A did not re-seat withdrawn reviewer');
            } finally {
                CollaborationSync.Seams.AfterInitialRead = undefined;
            }
        },
    },
    {
        Id: 'cred-collaboration.9',
        Name: 'adding a staff membership seats them and deleting it removes their seats without waiting for the nightly repair',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const h = hex();
            const firstStaff = await EnsureUser(ctx, `collab.org1.${h}@example.test`, `OrgStaffOne${h}`, [STAFF_ROLE], 'Collab');
            const secondStaff = await EnsureUser(ctx, `collab.org2.${h}@example.test`, `OrgStaffTwo${h}`, [STAFF_ROLE], 'Collab');
            const world = await GetOrLoadWorld(ctx);

            const createdOrg = expectOk(
                await new CreateOrganizationOperation().Execute(
                    { Name: `Collab Scratch Org ${h}`, FirstStaffEmail: firstStaff.Email },
                    { provider: ctx.Provider, user: world.Admin },
                ),
                'CreateOrganization for membership trigger test',
            );

            const tree = await scratchCollaborationTree(ctx, createdOrg.AccreditingOrganizationID, null, {
                CommitteeCaller: firstStaff,
            });
            const app = await scratchApplication(ctx, createdOrg.AccreditingOrganizationID, firstStaff.ID, tree, 'Submitted');
            await CollaborationSync.ReconcileApplication(app.ApplicationID);

            const membership = await newRecord<mjBizAppsCredentialingOrganizationMembershipEntity>(
                ctx,
                CredentialingEntity.OrganizationMembership,
                sys(),
            );
            membership.AccreditingOrganizationID = createdOrg.AccreditingOrganizationID;
            membership.UserID = secondStaff.ID;
            await RequireSave(membership, 'adding second staff membership');

            try {
                await pollUntil(
                    async () => {
                        const snap = await loadApplicationSpaces(ctx, app.ApplicationID);
                        const inApp = snap.ApplicationMembers.some(
                            (m) => UUIDsEqual(m.UserID, secondStaff.ID) && m.Status === 'Active',
                        );
                        const inPanel = snap.PanelMembers.some(
                            (m) => UUIDsEqual(m.UserID, secondStaff.ID) && m.Status === 'Active',
                        );
                        return inApp && inPanel ? snap : null;
                    },
                    30_000,
                    'OrganizationMembership create durable reconcile seats secondStaff in both spaces',
                );
            } finally {
                if (membership.IsSaved) {
                    const reloaded = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingOrganizationMembershipEntity>(
                        CredentialingEntity.OrganizationMembership,
                        sys(),
                    );
                    if (await reloaded.InnerLoad(CompositeKey.FromID(membership.ID))) {
                        Assert(await reloaded.Delete(), `deleting scratch OrganizationMembership: ${reloaded.LatestResult?.CompleteMessage ?? ''}`);
                    }
                }
            }

            const afterDelete = await pollUntil(
                async () => {
                    const snap = await loadApplicationSpaces(ctx, app.ApplicationID);
                    const appSeat = snap.ApplicationMembers.find((m) => UUIDsEqual(m.UserID, secondStaff.ID));
                    const panelSeat = snap.PanelMembers.find((m) => UUIDsEqual(m.UserID, secondStaff.ID));
                    return appSeat?.Status === 'Removed' && panelSeat?.Status === 'Removed' ? snap : null;
                },
                30_000,
                'OrganizationMembership delete durable reconcile marks secondStaff Removed in both spaces',
            );
            Assert(
                afterDelete.ApplicationMembers.some((m) => UUIDsEqual(m.UserID, firstStaff.ID) && m.Status === 'Active'),
                'first staff member remains Active',
            );
        },
    },
    {
        Id: 'cred-collaboration.10',
        Name: 'nightly Repair Team Spaces Record Process covers every application and repairs drift',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = sys();

            const rps = await FindRows<{
                ID: string;
                Name: string;
                Status: string;
                WorkType: string;
                ActionID: string;
                ScopeType: string;
                ScopeFilter: string;
                InputMapping: string;
                ScheduleEnabled: boolean | number;
                CronExpression: string;
                SkipUnchanged: boolean | number;
            }>(
                ctx,
                RECORD_PROCESSES_ENTITY,
                `ID = '${REPAIR_RECORD_PROCESS_ID}'`,
                ['ID', 'Name', 'Status', 'WorkType', 'ActionID', 'ScopeType', 'ScopeFilter', 'InputMapping', 'ScheduleEnabled', 'CronExpression', 'SkipUnchanged'],
                system,
            );
            AssertEqual(rps.length, 1, 'Credentialing: Repair Team Spaces Record Process row exists');
            const rp = rps[0];
            AssertEqual(rp.Name, 'Credentialing: Repair Team Spaces', 'Record Process name');
            AssertEqual(rp.Status, 'Active', 'Record Process is Active');
            AssertEqual(rp.WorkType, 'Action', 'Record Process WorkType is Action');
            AssertEqual(rp.ScopeType, 'Filter', 'Record Process ScopeType is Filter');
            Assert(Boolean(rp.ScheduleEnabled), 'Record Process ScheduleEnabled is true');
            Assert(!rp.SkipUnchanged, 'Record Process SkipUnchanged is false so roster drift is always repaired');

            const jobs = await FindRows<{ ID: string; Status: string; CronExpression: string; Configuration: string }>(
                ctx,
                SCHEDULED_JOBS_ENTITY,
                `Configuration LIKE '%${REPAIR_RECORD_PROCESS_ID}%'`,
                ['ID', 'Status', 'CronExpression', 'Configuration'],
                system,
            );
            AssertEqual(jobs.length, 1, 'owned Scheduled Job row exists');
            AssertEqual(jobs[0].Status, 'Active', 'owned Scheduled Job is Active');

            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const liveApp = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Submitted');
            const draftApp = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Draft');
            const closedApp = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'Closed');

            const scopedRows = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Application,
                `ID IN ('${Quote(liveApp.ApplicationID)}', '${Quote(draftApp.ApplicationID)}', '${Quote(closedApp.ApplicationID)}') AND (${rp.ScopeFilter})`,
                ['ID'],
                system,
            );
            // Reads follow seats, so the nightly repair covers every application: Draft, closed and withdrawn included.
            AssertEqual(scopedRows.length, 3, 'ScopeFilter matches every application, whatever its status');
            for (const app of [liveApp, draftApp, closedApp]) {
                Assert(scopedRows.some((r) => UUIDsEqual(r.ID, app.ApplicationID)), `ScopeFilter selected application ${app.ApplicationID}`);
            }

            const res = await runAction(ctx, ACTION_RECONCILE_APP, system, {
                ApplicationID: liveApp.ApplicationID,
            });
            Assert(res.Success, `Repair Action succeeded: ${res.Message ?? ''}`);

            const repaired = await loadApplicationSpaces(ctx, liveApp.ApplicationID);
            // The application space exists from creation (IS-A); the repair adds the review panel beneath it.
            Assert(repaired.ApplicationSpace != null && repaired.ReviewPanelSpace != null, 'repair created the missing review panel under the application space');
            Assert(
                repaired.ApplicationMembers.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active'),
                'repair seated StaffA',
            );
        },
    },
    {
        Id: 'cred-collaboration.11',
        Name: 'Reconcile actions refuse non-system and non-developer callers',
        RequiresMutation: false,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            for (const caller of [world.StaffA, world.Applicants.SubjectOne.Contacts[0], world.Review.ReviewerA]) {
                const appRes = await runAction(ctx, ACTION_RECONCILE_APP, caller, {
                    ApplicationID: world.Review.InReviewApplicationID,
                });
                Assert(!appRes.Success && appRes.ResultCode === OPERATION_REFUSED, `${caller.Email} refused on ${ACTION_RECONCILE_APP}`);
                Assert((appRes.Message ?? '').includes(NOT_FOUND_REASON), `expected NOT_FOUND_REASON, got '${appRes.Message ?? ''}'`);

                const orgRes = await runAction(ctx, ACTION_RECONCILE_ORG, caller, {
                    AccreditingOrganizationID: world.OrgA.ID,
                });
                Assert(!orgRes.Success && orgRes.ResultCode === OPERATION_REFUSED, `${caller.Email} refused on ${ACTION_RECONCILE_ORG}`);
                Assert((orgRes.Message ?? '').includes(NOT_FOUND_REASON), `expected NOT_FOUND_REASON, got '${orgRes.Message ?? ''}'`);
            }
        },
    },
    {
        Id: 'cred-collaboration.12',
        Name: 'GetTeamSpaces returns active spaces for staff and reviewer, nothing for the applicant, and refuses callers without standing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchCollaborationTree(ctx, world.OrgA.ID, world.CommitteeA.ID);
            const app = await scratchApplication(ctx, world.OrgA.ID, world.StaffA.ID, tree, 'In Review');

            const assigned = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: world.Review.ReviewerA.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'AssignReviewer for GetTeamSpaces check',
            );

            await CollaborationSync.ReconcileApplication(app.ApplicationID);
            const snap = await loadApplicationSpaces(ctx, app.ApplicationID);
            Assert(snap.ApplicationSpace != null && snap.ReviewPanelSpace != null, 'spaces created');

            // StaffA holds active seats on both Application and Review panel.
            const staffSpaces = expectOk(
                await new GetTeamSpacesOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetTeamSpaces as StaffA',
            );
            AssertEqual(staffSpaces.Spaces.length, 2, 'StaffA gets 2 spaces');
            AssertEqual(staffSpaces.Spaces[0].Kind, 'Application', 'first space is Application');
            Assert(UUIDsEqual(staffSpaces.Spaces[0].SpaceID, snap.ApplicationSpace!.ID), 'first SpaceID matches Application space');
            AssertEqual(staffSpaces.Spaces[1].Kind, 'Review panel', 'second space is Review panel');
            Assert(UUIDsEqual(staffSpaces.Spaces[1].SpaceID, snap.ReviewPanelSpace!.ID), 'second SpaceID matches Review panel space');

            // ReviewerA holds an active seat on Review panel only.
            const reviewerSpaces = expectOk(
                await new GetTeamSpacesOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.Review.ReviewerA },
                ),
                'GetTeamSpaces as ReviewerA',
            );
            AssertEqual(reviewerSpaces.Spaces.length, 1, 'ReviewerA gets 1 space');
            AssertEqual(reviewerSpaces.Spaces[0].Kind, 'Review panel', 'ReviewerA space Kind is Review panel');
            Assert(UUIDsEqual(reviewerSpaces.Spaces[0].SpaceID, snap.ReviewPanelSpace!.ID), 'ReviewerA SpaceID matches Review panel space');

            // Applicant receives an empty list even on their own application.
            const applicantSpaces = expectOk(
                await new GetTeamSpacesOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetTeamSpaces as Applicant',
            );
            AssertEqual(applicantSpaces.Spaces.length, 0, 'GetTeamSpaces returns nothing for the applicant');

            // Callers without standing are refused with Record not found.
            for (const stranger of [world.StaffB, world.Review.ReviewerB, world.ApplicantA]) {
                const refused = await new GetTeamSpacesOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: stranger },
                );
                Assert(
                    !refused.Success && refused.ResultCode === OPERATION_REFUSED && refused.ErrorMessage === NOT_FOUND_REASON,
                    `stranger ${stranger.Email} refused with NOT_FOUND_REASON (got ${refused.ResultCode ?? ''} ${refused.ErrorMessage ?? ''})`,
                );
            }

            // Removing StaffA's seat on Review panel leaves only the Active Application seat.
            const panelMember = snap.PanelMembers.find((m) => UUIDsEqual(m.UserID, world.StaffA.ID));
            Assert(panelMember != null, 'StaffA has panel seat');
            const panelMemberEntity = await ctx.Provider.GetEntityObject<SpaceMemberEntity>(SPACE_MEMBERS_ENTITY, sys());
            Assert(await panelMemberEntity.InnerLoad(CompositeKey.FromID(panelMember.ID)), 'load panel member seat');
            panelMemberEntity.Status = 'Removed';
            await RequireSave(panelMemberEntity, 'mark StaffA panel seat Removed');

            const activeOnly = expectOk(
                await new GetTeamSpacesOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetTeamSpaces as StaffA with panel seat Removed',
            );
            AssertEqual(activeOnly.Spaces.length, 1, 'only Active seat space returned');
            AssertEqual(activeOnly.Spaces[0].Kind, 'Application', 'remaining Active space is Application');

            // Withdrawing the reviewer's assignment removes standing, so GetTeamSpaces refuses with Record not found.
            expectOk(
                await new WithdrawAssignmentOperation().Execute(
                    { ReviewAssignmentID: assigned.ReviewAssignmentID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'WithdrawAssignment for GetTeamSpaces check',
            );
            await CollaborationSync.ReconcileApplication(app.ApplicationID);

            const afterWithdraw = await new GetTeamSpacesOperation().Execute(
                { ApplicationID: app.ApplicationID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(
                !afterWithdraw.Success && afterWithdraw.ResultCode === OPERATION_REFUSED && afterWithdraw.ErrorMessage === NOT_FOUND_REASON,
                'withdrawn reviewer loses standing and is refused with Record not found.',
            );
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
