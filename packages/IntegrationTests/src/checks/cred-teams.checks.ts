/**
 * `cred-teams` — server-transport checks for layering plan Task 19 (`CRD-38 - Review teams`):
 * `CreateReviewTeam` stage-plan and Phase 7 Oral Board gating, single active Chair per team via
 * `AssignReviewer` and `SetAssignmentRole`, Collaboration sub-space seating (`site-visit-team` vs
 * `review-panel` for `Desk Review`), `GetApplicationDetail` teams by role, `GetMyAssignments` team
 * name/role, applicant workspace isolation, `DissolveReviewTeam` closing the sub-space, site visits
 * and oral board sessions as their team space's BizApps Tasks meetings (`cred-teams.11`, `cred-teams.12`),
 * and the Site Visit stage completion gate across multiple visit parts (`cred-teams.13`).
 */
import { randomUUID } from 'node:crypto';
import type { BaseEntity, UserInfo } from '@memberjunction/core';
import type { MJRubricEntity } from '@memberjunction/core-entities';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type {
    mjBizAppsCollaborationSpaceEntity,
    mjBizAppsCollaborationSpaceMemberEntity,
} from '@mj-biz-apps/collaboration-entities';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    CREDENTIALING_SPACE_TYPES,
    CancelOralBoardSessionOperation,
    CancelSiteVisitOperation,
    CancelVisitInterviewOperation,
    CompleteSiteVisitOperation,
    CreateCommitteeOperation,
    CreateReviewTeamOperation,
    CredentialingEntity,
    DissolveReviewTeamOperation,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    GetMyAssignmentsOperation,
    GetMySubjectsOperation,
    GetTeamSpacesOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    SaveStagePlanOperation,
    ScheduleOralBoardSessionOperation,
    ScheduleSiteVisitOperation,
    SetAssignmentRoleOperation,
    SubmitApplicationOperation,
    UpdateOralBoardSessionOperation,
    UpdateSiteVisitOperation,
    WithdrawApplicationOperation,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import { OperationWrite, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingNotificationLogEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingReviewTeamEntity,
    mjBizAppsCredentialingSiteVisitEntity,
    mjBizAppsCredentialingSiteVisitInterviewEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave, View } from '../wire.js';
import {
    APPLICANT_ROLE,
    COMMITTEE_TYPE_NAME,
    COMMITTEE_TYPES_ENTITY,
    EnsureUser,
    GetOrLoadWorld,
} from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { REVIEWER_ROLE } from '../world/review-world.js';
import { IdentityNeedles, LeaksIn } from './anonymity.js';

type SpaceEntity = mjBizAppsCollaborationSpaceEntity;
type SpaceMemberEntity = mjBizAppsCollaborationSpaceMemberEntity;

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';
const SPACE_TYPES_ENTITY = 'MJ_BizApps_Collaboration: Space Types';
const SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';
const TASKS_MEETINGS_ENTITY = 'MJ_BizApps_Tasks: Meetings';
const TASKS_MEETING_LINKS_ENTITY = 'MJ_BizApps_Tasks: Meeting Links';
const TASKS_MEETING_ATTENDEES_ENTITY = 'MJ_BizApps_Tasks: Meeting Attendees';

/** The Tasks meeting columns cred-teams.11 and cred-teams.12 read. */
interface TasksMeetingRow {
    ID: string;
    Name: string;
    StartsAt: string | Date;
    EndsAt: string | Date;
    LocationType: string;
    Location: string | null;
    Status: string;
    Visibility: string;
}

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-teams checks');
}

function expectOk<T>(res: { Success: boolean; ResultCode?: string; ErrorMessage?: string; Output?: T | null }, label: string): T {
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

async function newRecord<T extends BaseEntity>(
    ctx: IntegrationCheckContext,
    entityName: string,
    user: UserInfo = sys(),
): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

async function scratchTeamProgram(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    staff: UserInfo,
    opts: { SiteVisitEnabled: boolean; OralBoardEnabled?: boolean },
): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: accreditingOrganizationID,
            Program: {
                Name: `Teams Program ${h}`,
                ProgramType: 'Accreditation',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `TM${h.slice(0, 6).toUpperCase()}`,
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
                            Statement: `Teams check standard 1.1 (${h}).`,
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
                Name: `Teams Deciding Committee ${h}`,
                CommitteeTypeID: types[0].ID,
            },
            { provider: ctx.Provider, user: staff },
        ),
        'CreateCommittee for scratch teams ProgramVersion',
    );

    if (opts.SiteVisitEnabled) {
        expectOk(
            await new SaveStagePlanOperation().Execute(
                {
                    ProgramVersionID: tree.Version.ID,
                    Stages: [{ StageCode: 'Site Visit', WindowDays: null }],
                    DecisionMode: 'Passive Window',
                    AIPreReviewOnSubmit: false,
                },
                { provider: ctx.Provider, user: staff },
            ),
            'SaveStagePlan with Site Visit enabled',
        );
    } else {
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
            'SaveStagePlan without Site Visit',
        );
    }

    if (opts.OralBoardEnabled) {
        // An Oral Board team needs a During Review assessment standard scored by a rubric (CreateReviewTeam)
        const rubric = await newRecord<MJRubricEntity>(ctx, 'MJ: Rubrics', sys());
        rubric.Name = `Teams Oral Board Rubric ${h}`;
        rubric.Status = 'Active';
        await RequireSave(rubric, 'create oral board rubric');
        const oralStd = await newRecord<mjBizAppsCredentialingStandardEntity>(ctx, CredentialingEntity.Standard, ctx.User);
        oralStd.SectionID = tree.Sections[0].Section.ID;
        oralStd.ProgramVersionID = tree.Version.ID;
        oralStd.Code = '1.2';
        oralStd.Statement = `Teams oral board standard 1.2 (${h}).`;
        oralStd.ResponseType = 'Assessment';
        oralStd.AssessmentTiming = 'During Review';
        oralStd.PassingScore = 0.8;
        oralStd.RubricID = rubric.ID;
        oralStd.Sequence = 2;
        await RequireSave(oralStd, 'create oral board standard');
    }

    Assert(await tree.Version.Load(tree.Version.ID), 'Reload ProgramVersion after SaveStagePlan');
    tree.Version.CommitteeID = createdCommittee.CommitteeID;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating scratch teams ProgramVersion');
    return tree;
}

async function scratchSubmittedApp(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    staff: UserInfo,
    tree: ProgramTree,
): Promise<{ SubjectID: string; ApplicationID: string; Applicant: UserInfo }> {
    const h = hex();
    const applicant = await EnsureUser(
        ctx,
        `team.app.${h}@example.test`,
        `TeamApp${h}`,
        [APPLICANT_ROLE],
        'TeamCheck',
    );
    const system = sys();

    let subjectID = '';
    let applicationID = '';
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(
            ctx,
            CredentialingEntity.Subject,
            system,
        );
        subject.AccreditingOrganizationID = accreditingOrganizationID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Team Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(
            ctx,
            CredentialingEntity.SubjectContact,
            system,
        );
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = staff.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<mjBizAppsCredentialingApplicationEntity>(
            ctx,
            CredentialingEntity.Application,
            system,
        );
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = 'Draft' as ApplicationStatus;
        app.Kind = 'Initial';
        await scope.Save(app);
        applicationID = app.ID;

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(
                ctx,
                CredentialingEntity.StandardResponse,
                system,
            );
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.Status = 'Confirmed';
            resp.ResponseText = `Confirmed teams check answer ${h}.`;
            resp.SelfAssessment = 'Met';
            resp.AuthorType = 'Human';
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);
        }
    });

    expectOk(
        await new SubmitApplicationOperation().Execute(
            { ApplicationID: applicationID, Attestation: null },
            { provider: ctx.Provider, user: applicant },
        ),
        'SubmitApplication for scratch teams app',
    );

    return { SubjectID: subjectID, ApplicationID: applicationID, Applicant: applicant };
}

async function scratchOrgReviewer(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    label: string,
    invitedByUserID: string,
): Promise<UserInfo> {
    const h = hex();
    const reviewer = await EnsureUser(
        ctx,
        `team.rev.${label}.${h}@example.test`,
        `${label} ${h}`,
        [REVIEWER_ROLE],
        'TeamCheck',
    );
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

interface TeamSubSpaceSnapshot {
    /** The application space's child of type `review-panel`. */
    ReviewPanelSpace: SpaceEntity | null;
    /** The team's own space: the `Spaces` row whose ID is the Review Team's (IS-A). */
    TeamSpace: SpaceEntity | null;
    /** The code of the team space's type (`desk-review-team`, `site-visit-team` or `oral-board`), or null. */
    TeamSpaceTypeCode: string | null;
    PanelMembers: SpaceMemberEntity[];
    TeamMembers: SpaceMemberEntity[];
}

/** The review panel of `applicationID` and the space of `reviewTeamID`, read by ID with their seats. */
async function loadTeamSubSpaceSnapshot(
    ctx: IntegrationCheckContext,
    applicationID: string,
    reviewTeamID: string,
): Promise<TeamSubSpaceSnapshot> {
    const system = sys();
    const spaceTypes = await FindRows<{ ID: string; Code: string }>(
        ctx,
        SPACE_TYPES_ENTITY,
        `Code IN ('${CREDENTIALING_SPACE_TYPES.ReviewPanel}', '${CREDENTIALING_SPACE_TYPES.DeskReviewTeam}', '${CREDENTIALING_SPACE_TYPES.SiteVisitTeam}', '${CREDENTIALING_SPACE_TYPES.OralBoard}')`,
        ['ID', 'Code'],
        system,
    );
    const panelTypeID = spaceTypes.find((t) => t.Code === CREDENTIALING_SPACE_TYPES.ReviewPanel)?.ID;
    Assert(panelTypeID != null, 'review-panel space type exists');

    const spaces = await FindRows<SpaceEntity>(
        ctx,
        SPACES_ENTITY,
        `(ParentID = '${Quote(applicationID)}' AND SpaceTypeID = '${Quote(panelTypeID)}') OR ID = '${Quote(reviewTeamID)}'`,
        ['ID', 'Name', 'SpaceTypeID', 'ParentID', 'ClosedAt', 'InheritsMembership'],
        system,
    );
    const panel = spaces.find((s) => UUIDsEqual(s.SpaceTypeID, panelTypeID) && !UUIDsEqual(s.ID, reviewTeamID)) ?? null;
    const team = spaces.find((s) => UUIDsEqual(s.ID, reviewTeamID)) ?? null;

    let members: SpaceMemberEntity[] = [];
    if (spaces.length > 0) {
        members = await FindRows<SpaceMemberEntity>(
            ctx,
            SPACE_MEMBERS_ENTITY,
            `SpaceID IN (${spaces.map((s) => `'${Quote(s.ID)}'`).join(', ')})`,
            ['ID', 'SpaceID', 'UserID', 'Status', 'SyncSource'],
            system,
        );
    }

    return {
        ReviewPanelSpace: panel,
        TeamSpace: team,
        TeamSpaceTypeCode: team != null ? (spaceTypes.find((t) => UUIDsEqual(t.ID, team.SpaceTypeID))?.Code ?? null) : null,
        PanelMembers: panel != null ? members.filter((m) => UUIDsEqual(m.SpaceID, panel.ID)) : [],
        TeamMembers: team != null ? members.filter((m) => UUIDsEqual(m.SpaceID, team.ID)) : [],
    };
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-teams.1',
        Name: 'CreateReviewTeam enforces Site Visit stage gating and refuses Oral Board until Phase 7',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: false });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            const oral = await new CreateReviewTeamOperation().Execute(
                { ApplicationID: app.ApplicationID, Kind: 'Oral Board', Name: 'Board 1' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!oral.Success && oral.ResultCode === OPERATION_REFUSED, 'Oral Board is refused');
            AssertEqual(
                oral.ErrorMessage,
                'Add a During Review assessment standard with a rubric to this version first.',
                'Oral Board refusal message',
            );

            const siteVisit = await new CreateReviewTeamOperation().Execute(
                { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Visit 1' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!siteVisit.Success && siteVisit.ResultCode === OPERATION_REFUSED, 'Site Visit refused when disabled');
            AssertEqual(
                siteVisit.ErrorMessage,
                'Turn on the Site Visit stage for this version first.',
                'Site Visit disabled message',
            );

            const desk = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: 'Desk Team 1' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Desk Review team',
            );
            Assert(desk.ReviewTeamID.length > 0, 'Desk Review team created');
        },
    },
    {
        Id: 'cred-teams.2',
        Name: 'two chairs refused on AssignReviewer and SetAssignmentRole; changing chair role lets another become chair; GetApplicationDetail returns teams by role',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const rev1 = await scratchOrgReviewer(ctx, world.OrgA.ID, 'ChairOne', world.StaffA.ID);
            const rev2 = await scratchOrgReviewer(ctx, world.OrgA.ID, 'MemberTwo', world.StaffA.ID);

            const created = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'East Visit Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );

            const a1 = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev1.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign first reviewer as Chair',
            );

            const secondChairAssign = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewerUserID: rev2.ID,
                    SectionIDs: [tree.Sections[0].Section.ID],
                    DueAt: null,
                    ReviewTeamID: created.ReviewTeamID,
                    Role: 'Chair',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!secondChairAssign.Success && secondChairAssign.ResultCode === OPERATION_REFUSED, 'Second chair refused at assign');
            AssertEqual(
                secondChairAssign.ErrorMessage,
                "This team already has a chair. Change the current chair's role first.",
                'Two chairs refused message',
            );

            const a2 = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev2.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign second reviewer as Member',
            );

            const secondChairRole = await new SetAssignmentRoleOperation().Execute(
                { ReviewAssignmentID: a2.ReviewAssignmentID, Role: 'Chair' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!secondChairRole.Success && secondChairRole.ResultCode === OPERATION_REFUSED, 'Second chair refused at SetAssignmentRole');
            AssertEqual(
                secondChairRole.ErrorMessage,
                "This team already has a chair. Change the current chair's role first.",
                'SetAssignmentRole two chairs refused message',
            );

            expectOk(
                await new SetAssignmentRoleOperation().Execute(
                    { ReviewAssignmentID: a1.ReviewAssignmentID, Role: 'Member' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Demote previous chair to Member',
            );
            expectOk(
                await new SetAssignmentRoleOperation().Execute(
                    { ReviewAssignmentID: a2.ReviewAssignmentID, Role: 'Chair' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Promote second member to Chair',
            );

            const detail = expectOk(
                await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetApplicationDetail after role swap',
            );
            AssertEqual(detail.Application.SiteVisitEnabled, true, 'Detail exposes SiteVisitEnabled');
            AssertEqual(detail.Teams?.length, 1, 'Detail lists one team');
            AssertEqual(detail.Teams?.[0]?.Name, 'East Visit Team', 'Team name in detail');
            AssertEqual(
                JSON.stringify(detail.Teams?.[0]?.Members.map((m) => ({ ID: m.ReviewAssignmentID, Role: m.Role }))),
                JSON.stringify([
                    { ID: a2.ReviewAssignmentID, Role: 'Chair' },
                    { ID: a1.ReviewAssignmentID, Role: 'Member' },
                ]),
                'Team members ordered Chair first then Member',
            );
        },
    },
    {
        Id: 'cred-teams.3',
        Name: 'assigning into a Site Visit team seats the reviewer in the team sub-space and not in the review panel; GetMyAssignments shows team name and role',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const rev = await scratchOrgReviewer(ctx, world.OrgA.ID, 'SiteVisitRev', world.StaffA.ID);

            const created = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Midwest Site Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );

            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer into Site Visit team',
            );

            const snap = await pollUntil(
                async () => {
                    const s = await loadTeamSubSpaceSnapshot(ctx, app.ApplicationID, created.ReviewTeamID);
                    if (s.TeamSpace == null) return null;
                    const revSeated = s.TeamMembers.some((m) => UUIDsEqual(m.UserID, rev.ID) && m.Status === 'Active');
                    const staffSeated = s.TeamMembers.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active');
                    return revSeated && staffSeated ? s : null;
                },
                20_000,
                'site-visit-team space and seats reconciled',
            );

            Assert(snap.ReviewPanelSpace != null, 'review-panel space exists');
            AssertEqual(
                snap.PanelMembers.some((m) => UUIDsEqual(m.UserID, rev.ID) && m.Status === 'Active'),
                false,
                'Site Visit team reviewer is NOT seated in review-panel',
            );
            Assert(
                snap.PanelMembers.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active'),
                'StaffA remains seated in review-panel',
            );

            const spaces = expectOk(
                await new GetTeamSpacesOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: rev },
                ),
                'GetTeamSpaces as Site Visit reviewer',
            );
            AssertEqual(JSON.stringify(spaces.Spaces.map((s) => s.Kind)), JSON.stringify(['Site visit team']), 'Reviewer sees only Site visit team space');

            const myAssignments = expectOk(
                await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: rev }),
                'GetMyAssignments as Site Visit reviewer',
            );
            const mine = myAssignments.Assignments.find((a) => UUIDsEqual(a.ApplicationID, app.ApplicationID));
            Assert(mine != null, 'Assignment returned in GetMyAssignments');
            AssertEqual(mine.TeamName, 'Midwest Site Team', 'TeamName in GetMyAssignments');
            AssertEqual(mine.TeamRole, 'Chair', 'TeamRole in GetMyAssignments');
        },
    },
    {
        Id: 'cred-teams.4',
        Name: 'a Desk Review team has its sealed space under the panel, seats its members there, and gives team name and role in GetMyAssignments',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: false });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const rev = await scratchOrgReviewer(ctx, world.OrgA.ID, 'DeskRev', world.StaffA.ID);

            const created = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: 'Desk Panel Alpha' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Desk Review team',
            );

            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Observer',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer into Desk Review team',
            );

            const snap = await pollUntil(
                async () => {
                    const s = await loadTeamSubSpaceSnapshot(ctx, app.ApplicationID, created.ReviewTeamID);
                    const seated = s.TeamMembers.some((m) => UUIDsEqual(m.UserID, rev.ID) && m.Status === 'Active');
                    return seated ? s : null;
                },
                20_000,
                'Desk Review reviewer seated in the Desk Review team space',
            );

            // The team is its space (IS-A): a sealed desk-review-team space under the application's review panel.
            Assert(snap.ReviewPanelSpace != null && snap.TeamSpace != null, 'review-panel and Desk Review team spaces exist');
            AssertEqual(snap.TeamSpaceTypeCode, CREDENTIALING_SPACE_TYPES.DeskReviewTeam, 'the team space is a desk-review-team space');
            Assert(UUIDsEqual(snap.TeamSpace.ParentID, snap.ReviewPanelSpace.ID), 'the Desk Review team space sits under the review panel');
            Assert(!snap.TeamSpace.InheritsMembership, 'the Desk Review team space is sealed (InheritsMembership = false)');
            Assert(
                snap.TeamMembers.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active'),
                'StaffA is seated in the Desk Review team space',
            );
            AssertEqual(
                snap.PanelMembers.some((m) => UUIDsEqual(m.UserID, rev.ID) && m.Status === 'Active'),
                false,
                'the Desk Review team reviewer is not seated in the review panel',
            );

            const myAssignments = expectOk(
                await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: rev }),
                'GetMyAssignments as Desk Review reviewer',
            );
            const mine = myAssignments.Assignments.find((a) => UUIDsEqual(a.ApplicationID, app.ApplicationID));
            Assert(mine != null, 'Desk Review assignment returned');
            AssertEqual(mine.TeamName, 'Desk Panel Alpha', 'TeamName on Desk Review assignment');
            AssertEqual(mine.TeamRole, 'Observer', 'TeamRole on Desk Review assignment');
        },
    },
    {
        Id: 'cred-teams.5',
        Name: 'the applicant workspace never names a team, team member, or role, and unauthorized callers are refused as not found',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const revChair = await scratchOrgReviewer(ctx, world.OrgA.ID, 'UniqueChairMarker', world.StaffA.ID);
            const revTrainee = await scratchOrgReviewer(ctx, world.OrgA.ID, 'UniqueTraineeMarker', world.StaffA.ID);

            const created = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Confidential Site Team 991' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team for anonymity check',
            );
            const assigned = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: revChair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign Chair',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: revTrainee.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Trainee',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign Trainee',
            );

            const workspace = expectOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace as applicant',
            );

            const needles = [
                ...IdentityNeedles(revChair, revTrainee),
                created.ReviewTeamID,
                assigned.ReviewAssignmentID,
                'Confidential Site Team 991',
                'Chair',
                'Trainee',
                'Observer',
            ];
            const leaks = LeaksIn(workspace, needles);
            AssertEqual(leaks.length, 0, `Applicant workspace leaks no team name, member identity, or role: ${leaks.join(', ')}`);

            const staffBCreate = await new CreateReviewTeamOperation().Execute(
                { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: 'Cross Org' },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBCreate.Success && staffBCreate.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused CreateReviewTeam');

            const staffBRole = await new SetAssignmentRoleOperation().Execute(
                { ReviewAssignmentID: assigned.ReviewAssignmentID, Role: 'Member' },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBRole.Success && staffBRole.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused SetAssignmentRole');

            const staffBDissolve = await new DissolveReviewTeamOperation().Execute(
                { ReviewTeamID: created.ReviewTeamID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBDissolve.Success && staffBDissolve.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused DissolveReviewTeam');
        },
    },
    {
        Id: 'cred-teams.6',
        Name: 'DissolveReviewTeam refuses future role/assignment changes and closes the team sub-space on reconcile; staff keep reading it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const rev1 = await scratchOrgReviewer(ctx, world.OrgA.ID, 'DissolveOne', world.StaffA.ID);
            const rev2 = await scratchOrgReviewer(ctx, world.OrgA.ID, 'DissolveTwo', world.StaffA.ID);

            const created = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Dissolvable Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );
            const a1 = expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev1.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: created.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer into Site Visit team',
            );

            await pollUntil(
                async () => {
                    const s = await loadTeamSubSpaceSnapshot(ctx, app.ApplicationID, created.ReviewTeamID);
                    if (s.TeamSpace == null) return null;
                    return s.TeamMembers.some((m) => UUIDsEqual(m.UserID, rev1.ID) && m.Status === 'Active') ? s : null;
                },
                20_000,
                'Site Visit team sub-space active before dissolve',
            );

            const dissolved = expectOk(
                await new DissolveReviewTeamOperation().Execute(
                    { ReviewTeamID: created.ReviewTeamID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'DissolveReviewTeam',
            );
            AssertEqual(dissolved.Status, 'Dissolved', 'Dissolved status returned');

            const roleAfterDissolve = await new SetAssignmentRoleOperation().Execute(
                { ReviewAssignmentID: a1.ReviewAssignmentID, Role: 'Member' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!roleAfterDissolve.Success && roleAfterDissolve.ResultCode === OPERATION_REFUSED, 'SetAssignmentRole refused on dissolved team');
            AssertEqual(roleAfterDissolve.ErrorMessage, 'A dissolved team cannot change.', 'Dissolved role refusal message');

            const assignAfterDissolve = await new AssignReviewerOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewerUserID: rev2.ID,
                    SectionIDs: [tree.Sections[0].Section.ID],
                    DueAt: null,
                    ReviewTeamID: created.ReviewTeamID,
                    Role: 'Member',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!assignAfterDissolve.Success && assignAfterDissolve.ResultCode === OPERATION_REFUSED, 'AssignReviewer refused on dissolved team');
            AssertEqual(assignAfterDissolve.ErrorMessage, 'A dissolved team cannot change.', 'Dissolved assign refusal message');

            const afterSnap = await pollUntil(
                async () => {
                    const s = await loadTeamSubSpaceSnapshot(ctx, app.ApplicationID, created.ReviewTeamID);
                    if (s.TeamSpace?.ClosedAt == null) return null;
                    const panelSeated = s.PanelMembers.some((m) => UUIDsEqual(m.UserID, rev1.ID) && m.Status === 'Active');
                    return panelSeated ? s : null;
                },
                20_000,
                'Dissolved team sub-space closed and reviewer moved back to review-panel',
            );

            Assert(
                afterSnap.TeamMembers.filter((m) => UUIDsEqual(m.UserID, rev1.ID)).every((m) => m.Status === 'Removed'),
                "Dissolved team sub-space: the reviewer's seat removed",
            );
            // Staff read the organization's review teams through their seat on the team's space, so it stays.
            Assert(
                afterSnap.TeamMembers.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active'),
                "Dissolved team sub-space: staff-a's seat kept",
            );
            const staffReads = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewTeam, `ID = '${Quote(created.ReviewTeamID)}'`, ['ID'], world.StaffA);
            AssertEqual(staffReads.length, 1, 'staff-a still reads the dissolved team');

            const dbTeamRows = await FindRows<mjBizAppsCredentialingReviewTeamEntity>(
                ctx,
                CredentialingEntity.ReviewTeam,
                `ID = '${Quote(created.ReviewTeamID)}'`,
                ['ID', 'Status'],
                sys(),
            );
            AssertEqual(dbTeamRows[0]?.Status, 'Dissolved', 'Database ReviewTeam row persisted as Dissolved');
        },
    },
    {
        Id: 'cred-teams.7',
        Name: 'ScheduleSiteVisit requires an active Site Visit team and end after start, and notifies subject contacts and assigned team only',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const revVisit = await scratchOrgReviewer(ctx, world.OrgA.ID, 'VisitMember', world.StaffA.ID);
            const revDesk = await scratchOrgReviewer(ctx, world.OrgA.ID, 'DeskMember', world.StaffA.ID);

            const deskTeam = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: 'Desk Team SV7' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Desk Review team',
            );
            const visitTeam = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Active Visit Team SV7' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );
            const dissolvedVisitTeam = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Dissolved Visit Team SV7' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create dissolved Site Visit team',
            );
            expectOk(
                await new DissolveReviewTeamOperation().Execute(
                    { ReviewTeamID: dissolvedVisitTeam.ReviewTeamID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Dissolve second Site Visit team',
            );

            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: revVisit.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer to Site Visit team',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: revDesk.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: deskTeam.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer to Desk Review team',
            );

            const badTeam = await new ScheduleSiteVisitOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: deskTeam.ReviewTeamID,
                    StartsAt: '2027-05-10T14:00:00.000Z',
                    EndsAt: '2027-05-10T17:00:00.000Z',
                    Format: 'On Site',
                    Location: '100 Center Ave',
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!badTeam.Success && badTeam.ResultCode === OPERATION_REFUSED, 'Desk Review team refused for site visit');

            const badDissolved = await new ScheduleSiteVisitOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: dissolvedVisitTeam.ReviewTeamID,
                    StartsAt: '2027-05-10T14:00:00.000Z',
                    EndsAt: '2027-05-10T17:00:00.000Z',
                    Format: 'On Site',
                    Location: null,
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!badDissolved.Success && badDissolved.ResultCode === OPERATION_REFUSED, 'Dissolved team refused for site visit');

            const badWindow = await new ScheduleSiteVisitOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: visitTeam.ReviewTeamID,
                    StartsAt: '2027-05-10T17:00:00.000Z',
                    EndsAt: '2027-05-10T14:00:00.000Z',
                    Format: 'On Site',
                    Location: null,
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!badWindow.Success && badWindow.ResultCode === OPERATION_REFUSED, 'End before start refused');
            AssertEqual(badWindow.ErrorMessage, 'The visit must end after it starts.', 'End before start message');

            const scheduled = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        StartsAt: '2027-05-10T14:00:00.000Z',
                        EndsAt: '2027-05-10T17:00:00.000Z',
                        Format: 'On Site',
                        Location: '100 Center Ave',
                        Agenda: 'Governance interviews',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'ScheduleSiteVisit',
            );

            const notes = await FindRows<mjBizAppsCredentialingNotificationLogEntity>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'site-visit-scheduled:${Quote(scheduled.SiteVisitID.toLowerCase())}:%'`,
                ['UserID', 'TypeName', 'Body', 'Target'],
                sys(),
            );
            const notifiedUsers = new Set(notes.map((n) => n.UserID.toLowerCase()));
            AssertEqual(notes.length, 2, 'Exactly subject contact and assigned Site Visit team member notified');
            Assert(notifiedUsers.has(app.Applicant.ID.toLowerCase()), 'Applicant contact notified');
            Assert(notifiedUsers.has(revVisit.ID.toLowerCase()), 'Site Visit team member notified');
            Assert(!notifiedUsers.has(revDesk.ID.toLowerCase()), 'Desk Review team member not notified');
            Assert(!notifiedUsers.has(world.StaffA.ID.toLowerCase()), 'Acting staff user not notified');
            const applicantNote = notes.find((n) => UUIDsEqual(n.UserID, app.Applicant.ID));
            AssertEqual(applicantNote?.TypeName, 'Site visit scheduled', 'Notification type matches metadata');
            Assert(
                applicantNote != null && !applicantNote.Body.includes('Active Visit Team SV7'),
                'Applicant notification body never names the team',
            );
        },
    },
    {
        Id: 'cred-teams.8',
        Name: 'cannot leave Site Visit without a completed visit; completing unlocks AdvanceApplication; withdrawing still works',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const appWithdraw = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            const visitTeam = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Gate Visit Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );

            // Advance both apps from Submitted -> In Review -> Site Visit.
            for (const targetApp of [app, appWithdraw]) {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: targetApp.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'Advance to In Review',
                );
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: targetApp.ApplicationID, To: 'Site Visit', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'Advance to Site Visit',
                );
            }

            // No visits yet: cannot leave Site Visit.
            const leaveNoVisit = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!leaveNoVisit.Success && leaveNoVisit.ResultCode === OPERATION_REFUSED, 'Refused leaving Site Visit with no visits');
            AssertEqual(
                leaveNoVisit.ErrorMessage,
                'Complete at least one part of the site visit before moving on.',
                'CanLeaveStage refusal message',
            );

            // Schedule a Planned visit and cancel it: Cancelled does not satisfy CanLeaveStage.
            const cancelledVisit = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        StartsAt: '2027-06-01T14:00:00.000Z',
                        EndsAt: '2027-06-01T17:00:00.000Z',
                        Format: 'Virtual',
                        Location: null,
                        Agenda: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule first visit',
            );
            expectOk(
                await new CancelSiteVisitOperation().Execute(
                    { SiteVisitID: cancelledVisit.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Cancel first visit',
            );

            const leaveCancelledOnly = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!leaveCancelledOnly.Success && leaveCancelledOnly.ResultCode === OPERATION_REFUSED, 'Cancelled-only visit cannot leave Site Visit');

            // Schedule second visit (Planned): still cannot leave until completed.
            const activeVisit = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        StartsAt: '2027-06-02T14:00:00.000Z',
                        EndsAt: '2027-06-02T17:00:00.000Z',
                        Format: 'On Site',
                        Location: 'HQ',
                        Agenda: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule second visit',
            );
            const leavePlanned = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!leavePlanned.Success && leavePlanned.ResultCode === OPERATION_REFUSED, 'Planned visit cannot leave Site Visit');

            const completed = expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: activeVisit.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CompleteSiteVisit',
            );
            AssertEqual(completed.Status, 'Completed', 'Visit marked Completed');
            Assert(completed.CompletedAt.length > 0, 'CompletedAt stamped');

            const advanced = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Advance out of Site Visit after completing visit',
            );
            AssertEqual(advanced.Status, 'Committee', 'Application moved to Committee');

            // Withdrawing from Site Visit still works without a completed visit.
            const withdrawn = expectOk(
                await new WithdrawApplicationOperation().Execute(
                    { ApplicationID: appWithdraw.ApplicationID, Reason: 'Applicant withdrew during site visit.' },
                    { provider: ctx.Provider, user: appWithdraw.Applicant },
                ),
                'Withdraw from Site Visit',
            );
            AssertEqual(withdrawn.Status, 'Withdrawn', 'Withdrawal from Site Visit allowed');
        },
    },
    {
        Id: 'cred-teams.9',
        Name: 'rescheduling notifies once, repeat identical save sends no duplicate, and terminal visits refuse edits',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const rev = await scratchOrgReviewer(ctx, world.OrgA.ID, 'ReschedRev', world.StaffA.ID);

            const visitTeam = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Reschedule Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: rev.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );

            const scheduled = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: visitTeam.ReviewTeamID,
                        StartsAt: '2027-07-10T14:00:00.000Z',
                        EndsAt: '2027-07-10T17:00:00.000Z',
                        Format: 'On Site',
                        Location: 'Room 101',
                        Agenda: 'Initial agenda',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule visit',
            );

            const updatePayload = {
                SiteVisitID: scheduled.SiteVisitID,
                StartsAt: '2027-07-12T15:00:00.000Z',
                EndsAt: '2027-07-12T18:00:00.000Z',
                Format: 'Virtual' as const,
                Location: 'Video Room B',
                Agenda: 'Updated virtual agenda',
                Status: 'Confirmed' as const,
            };
            const updated = expectOk(
                await new UpdateSiteVisitOperation().Execute(updatePayload, { provider: ctx.Provider, user: world.StaffA }),
                'Reschedule visit',
            );
            AssertEqual(updated.Status, 'Confirmed', 'Visit confirmed');
            AssertEqual(updated.Format, 'Virtual', 'Format updated');

            // Exact repeat with same values produces no additional notifications.
            expectOk(
                await new UpdateSiteVisitOperation().Execute(updatePayload, { provider: ctx.Provider, user: world.StaffA }),
                'Repeat identical update',
            );

            const changeNotes = await FindRows<mjBizAppsCredentialingNotificationLogEntity>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'site-visit-changed:${Quote(scheduled.SiteVisitID.toLowerCase())}:%'`,
                ['UserID', 'TypeName', 'EventKey'],
                sys(),
            );
            AssertEqual(changeNotes.length, 2, 'Rescheduling notifies once per recipient (applicant + team member)');
            AssertEqual(changeNotes[0]?.TypeName, 'Site visit changed', 'Changed notification type matches metadata');

            // Completing the visit locks out UpdateSiteVisit and CancelSiteVisit.
            expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: scheduled.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Complete visit',
            );
            const editCompleted = await new UpdateSiteVisitOperation().Execute(
                { ...updatePayload, StartsAt: '2027-07-13T15:00:00.000Z', EndsAt: '2027-07-13T18:00:00.000Z' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!editCompleted.Success && editCompleted.ResultCode === OPERATION_REFUSED, 'Completed visit refuses update');

            const cancelCompleted = await new CancelSiteVisitOperation().Execute(
                { SiteVisitID: scheduled.SiteVisitID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!cancelCompleted.Success && cancelCompleted.ResultCode === OPERATION_REFUSED, 'Completed visit refuses cancel');
        },
    },
    {
        Id: 'cred-teams.10',
        Name: 'the applicant sees dates and format but no team member; staff detail exposes visits; unauthorized callers refused',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const revChair = await scratchOrgReviewer(ctx, world.OrgA.ID, 'ApplicantVisitChair', world.StaffA.ID);
            const revObserver = await scratchOrgReviewer(ctx, world.OrgA.ID, 'ApplicantVisitObs', world.StaffA.ID);

            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Secret Visit Squad 884' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: revChair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: revObserver.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Observer',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign observer',
            );

            const activeVisit = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        StartsAt: '2027-08-05T14:00:00.000Z',
                        EndsAt: '2027-08-05T18:00:00.000Z',
                        Format: 'On Site',
                        Location: 'Main Hall 200',
                        Agenda: 'Internal team notes on agenda',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule active visit',
            );
            const cancelledVisit = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        StartsAt: '2027-08-01T14:00:00.000Z',
                        EndsAt: '2027-08-01T16:00:00.000Z',
                        Format: 'Virtual',
                        Location: null,
                        Agenda: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule second visit to cancel',
            );
            expectOk(
                await new CancelSiteVisitOperation().Execute(
                    { SiteVisitID: cancelledVisit.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Cancel second visit',
            );

            const detail = expectOk(
                await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetApplicationDetail as StaffA',
            );
            AssertEqual(detail.SiteVisits?.length ?? 0, 2, 'Staff detail returns both scheduled and cancelled visits');
            Assert(
                detail.SiteVisits?.some((v) => UUIDsEqual(v.SiteVisitID, activeVisit.SiteVisitID) && v.ReviewTeamName === 'Secret Visit Squad 884') ?? false,
                'Staff detail includes team name on site visit',
            );

            const mySubjects = expectOk(
                await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: app.Applicant }),
                'GetMySubjects as applicant',
            );
            const myApp = mySubjects.Subjects.flatMap((s) => s.Applications).find((a) => UUIDsEqual(a.ApplicationID, app.ApplicationID));
            Assert(myApp != null, 'Applicant sees their application');
            AssertEqual(myApp?.SiteVisits?.length ?? 0, 1, 'Applicant sees only the non-cancelled visit');
            AssertEqual(myApp?.SiteVisits?.[0]?.Format, 'On Site', 'Applicant sees format');
            AssertEqual(myApp?.SiteVisits?.[0]?.StartsAt, '2027-08-05T14:00:00.000Z', 'Applicant sees start date');
            AssertEqual(myApp?.SiteVisits?.[0]?.EndsAt, '2027-08-05T18:00:00.000Z', 'Applicant sees end date');

            const needles = [
                ...IdentityNeedles(revChair, revObserver, world.StaffA),
                team.ReviewTeamID,
                activeVisit.SiteVisitID,
                cancelledVisit.SiteVisitID,
                'Secret Visit Squad 884',
                'Internal team notes on agenda',
                'Chair',
                'Observer',
            ];
            const leaks = LeaksIn(mySubjects, needles);
            AssertEqual(leaks.length, 0, `Applicant My Applications leaks no team name, member identity, or visit ID: ${leaks.join(', ')}`);

            const staffBSchedule = await new ScheduleSiteVisitOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: team.ReviewTeamID,
                    StartsAt: '2027-08-06T14:00:00.000Z',
                    EndsAt: '2027-08-06T16:00:00.000Z',
                    Format: 'Virtual',
                    Location: null,
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBSchedule.Success && staffBSchedule.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused ScheduleSiteVisit');

            const staffBUpdate = await new UpdateSiteVisitOperation().Execute(
                {
                    SiteVisitID: activeVisit.SiteVisitID,
                    StartsAt: '2027-08-06T14:00:00.000Z',
                    EndsAt: '2027-08-06T16:00:00.000Z',
                    Format: 'Virtual',
                    Location: null,
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBUpdate.Success && staffBUpdate.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused UpdateSiteVisit');

            const staffBComplete = await new CompleteSiteVisitOperation().Execute(
                { SiteVisitID: activeVisit.SiteVisitID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBComplete.Success && staffBComplete.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused CompleteSiteVisit');

            const staffBCancel = await new CancelSiteVisitOperation().Execute(
                { SiteVisitID: activeVisit.SiteVisitID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            Assert(!staffBCancel.Success && staffBCancel.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused CancelSiteVisit');

            const applicantComplete = await new CompleteSiteVisitOperation().Execute(
                { SiteVisitID: activeVisit.SiteVisitID },
                { provider: ctx.Provider, user: app.Applicant },
            );
            Assert(!applicantComplete.Success, 'Applicant refused CompleteSiteVisit');

            const dbVisits = await FindRows<mjBizAppsCredentialingSiteVisitEntity>(
                ctx,
                CredentialingEntity.SiteVisit,
                `ApplicationID = '${Quote(app.ApplicationID)}'`,
                ['ID', 'Status'],
                sys(),
            );
            AssertEqual(dbVisits.length, 2, 'Two SiteVisit rows persisted in DB');
        },
    },
    {
        Id: 'cred-teams.11',
        Name: 'a scheduled site visit is a private Tasks meeting linked to its team space; rescheduling moves it, cancelling cancels it; the applicant cannot read it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const reviewer = await scratchOrgReviewer(ctx, world.OrgA.ID, 'MeetingMember', world.StaffA.ID);
            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Site Visit', Name: 'Meeting Visit Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: reviewer.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer to Site Visit team',
            );

            const scheduled = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        StartsAt: '2027-06-10T14:00:00.000Z',
                        EndsAt: '2027-06-10T17:00:00.000Z',
                        Format: 'On Site',
                        Location: '200 Visit Way',
                        Agenda: 'Facility tour',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'ScheduleSiteVisit',
            );

            const teamEntityID = ctx.Provider.EntityByName(CredentialingEntity.ReviewTeam)?.ID;
            const spacesEntityID = ctx.Provider.EntityByName(SPACES_ENTITY)?.ID;
            const visitEntityID = ctx.Provider.EntityByName(CredentialingEntity.SiteVisit)?.ID;
            Assert(teamEntityID != null && spacesEntityID != null && visitEntityID != null, 'Review Teams, Spaces and Site Visits entities registered');

            const teamLinks = await FindRows<{ MeetingID: string | null }>(
                ctx,
                TASKS_MEETING_LINKS_ENTITY,
                `EntityID = '${Quote(teamEntityID)}' AND RecordID = '${Quote(team.ReviewTeamID)}'`,
                ['MeetingID'],
                sys(),
            );
            AssertEqual(teamLinks.length, 1, 'One Meeting Link names the review team');
            const meetingID = teamLinks[0].MeetingID;
            Assert(meetingID != null, 'The review team link names a meeting');

            const links = await FindRows<{ EntityID: string; RecordID: string }>(
                ctx,
                TASKS_MEETING_LINKS_ENTITY,
                `MeetingID = '${Quote(meetingID)}'`,
                ['EntityID', 'RecordID'],
                sys(),
            );
            Assert(
                links.some((l) => UUIDsEqual(l.EntityID, spacesEntityID) && UUIDsEqual(l.RecordID, team.ReviewTeamID)),
                'The meeting is linked to the team space',
            );
            Assert(
                links.some((l) => UUIDsEqual(l.EntityID, visitEntityID) && UUIDsEqual(l.RecordID, scheduled.SiteVisitID)),
                'The meeting is linked to the site visit',
            );
            const visitRows = await FindRows<{ MeetingID: string | null }>(
                ctx,
                CredentialingEntity.SiteVisit,
                `ID = '${Quote(scheduled.SiteVisitID)}'`,
                ['MeetingID'],
                sys(),
            );
            AssertEqual(visitRows.length, 1, 'The site visit row exists');
            Assert(
                visitRows[0].MeetingID != null && UUIDsEqual(visitRows[0].MeetingID, meetingID),
                'The site visit persists its direct MeetingID FK to the Tasks meeting',
            );

            const readMeeting = async (): Promise<TasksMeetingRow> => {
                const rows = await FindRows<TasksMeetingRow>(
                    ctx,
                    TASKS_MEETINGS_ENTITY,
                    `ID = '${Quote(meetingID)}'`,
                    ['ID', 'Name', 'StartsAt', 'EndsAt', 'LocationType', 'Location', 'Status', 'Visibility'],
                    sys(),
                );
                AssertEqual(rows.length, 1, 'The meeting row exists');
                return rows[0];
            };
            const created = await readMeeting();
            AssertEqual(created.Status, 'Scheduled', 'The meeting is Scheduled');
            AssertEqual(created.Visibility, 'Private', 'The meeting is Private');
            AssertEqual(new Date(created.StartsAt).toISOString(), '2027-06-10T14:00:00.000Z', 'The meeting starts with the visit');
            AssertEqual(new Date(created.EndsAt).toISOString(), '2027-06-10T17:00:00.000Z', 'The meeting ends with the visit');
            AssertEqual(created.LocationType, 'InPerson', 'On Site is an in-person meeting');
            AssertEqual(created.Location, '200 Visit Way', 'The meeting carries the visit location');

            const attendees = await FindRows<{ UserID: string | null; Role: string }>(
                ctx,
                TASKS_MEETING_ATTENDEES_ENTITY,
                `MeetingID = '${Quote(meetingID)}'`,
                ['UserID', 'Role'],
                sys(),
            );
            Assert(attendees.some((a) => a.UserID != null && UUIDsEqual(a.UserID, reviewer.ID)), 'The team reviewer attends');
            Assert(
                attendees.some((a) => a.Role === 'Organizer' && a.UserID != null && UUIDsEqual(a.UserID, world.StaffA.ID)),
                'The scheduling staff member organizes',
            );
            Assert(!attendees.some((a) => a.UserID != null && UUIDsEqual(a.UserID, app.Applicant.ID)), 'The applicant does not attend');

            expectOk(
                await new UpdateSiteVisitOperation().Execute(
                    {
                        SiteVisitID: scheduled.SiteVisitID,
                        StartsAt: '2027-07-01T09:00:00.000Z',
                        EndsAt: '2027-07-01T12:00:00.000Z',
                        Format: 'Virtual',
                        Location: null,
                        Agenda: 'Facility tour',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'UpdateSiteVisit (reschedule)',
            );
            const moved = await readMeeting();
            AssertEqual(new Date(moved.StartsAt).toISOString(), '2027-07-01T09:00:00.000Z', 'Rescheduling moves the meeting start');
            AssertEqual(new Date(moved.EndsAt).toISOString(), '2027-07-01T12:00:00.000Z', 'Rescheduling moves the meeting end');
            AssertEqual(moved.LocationType, 'Virtual', 'Rescheduling changes the meeting format');
            AssertEqual(moved.Status, 'Scheduled', 'The moved meeting stays Scheduled');
            const stillOne = await FindRows<{ MeetingID: string | null }>(
                ctx,
                TASKS_MEETING_LINKS_ENTITY,
                `EntityID = '${Quote(teamEntityID)}' AND RecordID = '${Quote(team.ReviewTeamID)}'`,
                ['MeetingID'],
                sys(),
            );
            AssertEqual(stillOne.length, 1, 'Rescheduling makes no second meeting');

            const applicantRead = await View(ctx).RunView<{ ID: string }>(
                { EntityName: TASKS_MEETINGS_ENTITY, ExtraFilter: `ID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                app.Applicant,
            );
            Assert(!applicantRead.Success || (applicantRead.Results ?? []).length === 0, 'The applicant cannot read the team meeting');
            const applicantLinks = await View(ctx).RunView<{ ID: string }>(
                { EntityName: TASKS_MEETING_LINKS_ENTITY, ExtraFilter: `MeetingID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                app.Applicant,
            );
            Assert(!applicantLinks.Success || (applicantLinks.Results ?? []).length === 0, "The applicant cannot read the team meeting's links");

            expectOk(
                await new CancelSiteVisitOperation().Execute(
                    { SiteVisitID: scheduled.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CancelSiteVisit',
            );
            AssertEqual((await readMeeting()).Status, 'Cancelled', 'Cancelling the visit cancels the meeting');
        },
    },
    {
        Id: 'cred-teams.12',
        Name: 'a scheduled oral board session is a private Tasks meeting linked to its team space; the seated reviewer and staff read it, moving moves it, cancelling cancels it; the applicant cannot read it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: false, OralBoardEnabled: true });
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const reviewer = await scratchOrgReviewer(ctx, world.OrgA.ID, 'BoardMember', world.StaffA.ID);
            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Oral Board', Name: 'Meeting Oral Board' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Oral Board team',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: reviewer.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign reviewer to Oral Board team',
            );

            const foreignTeam = await new ScheduleOralBoardSessionOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: randomUUID(),
                    StartsAt: '2027-08-10T14:00:00.000Z',
                    EndsAt: '2027-08-10T16:00:00.000Z',
                    Format: 'Virtual',
                    Location: null,
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!foreignTeam.Success && foreignTeam.ErrorMessage === NOT_FOUND_REASON, 'A team not of the application is not found');

            const scheduled = expectOk(
                await new ScheduleOralBoardSessionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        StartsAt: '2027-08-10T14:00:00.000Z',
                        EndsAt: '2027-08-10T16:00:00.000Z',
                        Format: 'Hybrid',
                        Location: 'Board Room 2',
                        Agenda: 'Case defense',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'ScheduleOralBoardSession',
            );

            const teamEntityID = ctx.Provider.EntityByName(CredentialingEntity.ReviewTeam)?.ID;
            const spacesEntityID = ctx.Provider.EntityByName(SPACES_ENTITY)?.ID;
            const sessionEntityID = ctx.Provider.EntityByName(CredentialingEntity.OralBoardSession)?.ID;
            Assert(teamEntityID != null && spacesEntityID != null && sessionEntityID != null, 'Review Teams, Spaces and Oral Board Sessions entities registered');

            const teamLinks = await FindRows<{ MeetingID: string | null }>(
                ctx,
                TASKS_MEETING_LINKS_ENTITY,
                `EntityID = '${Quote(teamEntityID)}' AND RecordID = '${Quote(team.ReviewTeamID)}'`,
                ['MeetingID'],
                sys(),
            );
            AssertEqual(teamLinks.length, 1, 'One Meeting Link names the review team');
            const meetingID = teamLinks[0].MeetingID;
            Assert(meetingID != null, 'The review team link names a meeting');

            const links = await FindRows<{ EntityID: string; RecordID: string }>(
                ctx,
                TASKS_MEETING_LINKS_ENTITY,
                `MeetingID = '${Quote(meetingID)}'`,
                ['EntityID', 'RecordID'],
                sys(),
            );
            Assert(
                links.some((l) => UUIDsEqual(l.EntityID, spacesEntityID) && UUIDsEqual(l.RecordID, team.ReviewTeamID)),
                'The meeting is linked to the team space',
            );
            Assert(
                links.some((l) => UUIDsEqual(l.EntityID, sessionEntityID) && UUIDsEqual(l.RecordID, scheduled.OralBoardSessionID)),
                'The meeting is linked to the oral board session',
            );
            const sessionRows = await FindRows<{ MeetingID: string | null }>(
                ctx,
                CredentialingEntity.OralBoardSession,
                `ID = '${Quote(scheduled.OralBoardSessionID)}'`,
                ['MeetingID'],
                sys(),
            );
            AssertEqual(sessionRows.length, 1, 'The oral board session row exists');
            Assert(
                sessionRows[0].MeetingID != null && UUIDsEqual(sessionRows[0].MeetingID, meetingID),
                'The oral board session persists its direct MeetingID FK to the Tasks meeting',
            );

            const readMeeting = async (): Promise<TasksMeetingRow> => {
                const rows = await FindRows<TasksMeetingRow>(
                    ctx,
                    TASKS_MEETINGS_ENTITY,
                    `ID = '${Quote(meetingID)}'`,
                    ['ID', 'Name', 'StartsAt', 'EndsAt', 'LocationType', 'Location', 'Status', 'Visibility'],
                    sys(),
                );
                AssertEqual(rows.length, 1, 'The meeting row exists');
                return rows[0];
            };
            const created = await readMeeting();
            AssertEqual(created.Status, 'Scheduled', 'The meeting is Scheduled');
            AssertEqual(created.Visibility, 'Private', 'The meeting is Private');
            Assert(created.Name.startsWith('Oral board: '), 'The meeting is titled as an oral board');
            AssertEqual(new Date(created.StartsAt).toISOString(), '2027-08-10T14:00:00.000Z', 'The meeting starts with the session');
            AssertEqual(new Date(created.EndsAt).toISOString(), '2027-08-10T16:00:00.000Z', 'The meeting ends with the session');
            AssertEqual(created.LocationType, 'Hybrid', 'A Hybrid session is a hybrid meeting');
            AssertEqual(created.Location, 'Board Room 2', 'The meeting carries the session location');

            const attendees = await FindRows<{ UserID: string | null; Role: string }>(
                ctx,
                TASKS_MEETING_ATTENDEES_ENTITY,
                `MeetingID = '${Quote(meetingID)}'`,
                ['UserID', 'Role'],
                sys(),
            );
            Assert(attendees.some((a) => a.UserID != null && UUIDsEqual(a.UserID, reviewer.ID)), 'The board reviewer attends');
            Assert(
                attendees.some((a) => a.Role === 'Organizer' && a.UserID != null && UUIDsEqual(a.UserID, world.StaffA.ID)),
                'The scheduling staff member organizes',
            );
            Assert(!attendees.some((a) => a.UserID != null && UUIDsEqual(a.UserID, app.Applicant.ID)), 'The applicant does not attend');

            // The Meetings tab reads the meeting, its links and its attendees as the seated reviewer and staff member
            await pollUntil(
                async () => {
                    const s = await loadTeamSubSpaceSnapshot(ctx, app.ApplicationID, team.ReviewTeamID);
                    const revSeated = s.TeamMembers.some((m) => UUIDsEqual(m.UserID, reviewer.ID) && m.Status === 'Active');
                    const staffSeated = s.TeamMembers.some((m) => UUIDsEqual(m.UserID, world.StaffA.ID) && m.Status === 'Active');
                    return revSeated && staffSeated ? s : null;
                },
                20_000,
                'oral board team space seats reconciled',
            );
            for (const [label, reader] of [['reviewer', reviewer], ['staff member', world.StaffA]] as const) {
                const meetingRead = await View(ctx).RunView<{ ID: string }>(
                    { EntityName: TASKS_MEETINGS_ENTITY, ExtraFilter: `ID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                    reader,
                );
                Assert(meetingRead.Success && (meetingRead.Results ?? []).length === 1, `The seated ${label} reads the team meeting: ${meetingRead.ErrorMessage ?? ''}`);
                const linkRead = await View(ctx).RunView<{ ID: string }>(
                    { EntityName: TASKS_MEETING_LINKS_ENTITY, ExtraFilter: `MeetingID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                    reader,
                );
                Assert(linkRead.Success && (linkRead.Results ?? []).length === links.length, `The seated ${label} reads the meeting's links: ${linkRead.ErrorMessage ?? ''}`);
                const attendeeRead = await View(ctx).RunView<{ ID: string }>(
                    { EntityName: TASKS_MEETING_ATTENDEES_ENTITY, ExtraFilter: `MeetingID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                    reader,
                );
                Assert(
                    attendeeRead.Success && (attendeeRead.Results ?? []).length === attendees.length,
                    `The seated ${label} reads the meeting's attendees: ${attendeeRead.ErrorMessage ?? ''}`,
                );
            }

            expectOk(
                await new UpdateOralBoardSessionOperation().Execute(
                    {
                        OralBoardSessionID: scheduled.OralBoardSessionID,
                        StartsAt: '2027-09-01T09:00:00.000Z',
                        EndsAt: '2027-09-01T11:00:00.000Z',
                        Format: 'Virtual',
                        Location: null,
                        Agenda: 'Case defense',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'UpdateOralBoardSession (reschedule)',
            );
            const moved = await readMeeting();
            AssertEqual(new Date(moved.StartsAt).toISOString(), '2027-09-01T09:00:00.000Z', 'Rescheduling moves the meeting start');
            AssertEqual(new Date(moved.EndsAt).toISOString(), '2027-09-01T11:00:00.000Z', 'Rescheduling moves the meeting end');
            AssertEqual(moved.LocationType, 'Virtual', 'Rescheduling changes the meeting format');
            AssertEqual(moved.Status, 'Scheduled', 'The moved meeting stays Scheduled');
            const stillOne = await FindRows<{ MeetingID: string | null }>(
                ctx,
                TASKS_MEETING_LINKS_ENTITY,
                `EntityID = '${Quote(teamEntityID)}' AND RecordID = '${Quote(team.ReviewTeamID)}'`,
                ['MeetingID'],
                sys(),
            );
            AssertEqual(stillOne.length, 1, 'Rescheduling makes no second meeting');

            const applicantRead = await View(ctx).RunView<{ ID: string }>(
                { EntityName: TASKS_MEETINGS_ENTITY, ExtraFilter: `ID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                app.Applicant,
            );
            Assert(!applicantRead.Success || (applicantRead.Results ?? []).length === 0, 'The applicant cannot read the team meeting');
            const applicantLinks = await View(ctx).RunView<{ ID: string }>(
                { EntityName: TASKS_MEETING_LINKS_ENTITY, ExtraFilter: `MeetingID = '${Quote(meetingID)}'`, Fields: ['ID'], ResultType: 'simple' },
                app.Applicant,
            );
            Assert(!applicantLinks.Success || (applicantLinks.Results ?? []).length === 0, "The applicant cannot read the team meeting's links");

            expectOk(
                await new CancelOralBoardSessionOperation().Execute(
                    { OralBoardSessionID: scheduled.OralBoardSessionID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CancelOralBoardSession',
            );
            AssertEqual((await readMeeting()).Status, 'Cancelled', 'Cancelling the session cancels the meeting');
            const again = await new UpdateOralBoardSessionOperation().Execute(
                {
                    OralBoardSessionID: scheduled.OralBoardSessionID,
                    StartsAt: '2027-09-02T09:00:00.000Z',
                    EndsAt: '2027-09-02T11:00:00.000Z',
                    Format: 'Virtual',
                    Location: null,
                    Agenda: null,
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !again.Success && again.ErrorMessage === 'A cancelled oral board session cannot be changed.',
                'A cancelled session cannot be moved',
            );
        },
    },
    {
        Id: 'cred-teams.13',
        Name: 'with one site visit part completed and another part or a staff interview still open, leaving Site Visit is refused; completing or cancelling them, or dissolving their team, allows it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchTeamProgram(ctx, world.OrgA.ID, world.StaffA, { SiteVisitEnabled: true });
            const appComplete = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const appCancel = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const appDissolve = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            for (const targetApp of [appComplete, appCancel, appDissolve]) {
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: targetApp.ApplicationID, To: 'In Review', ExpectedStatus: 'Submitted' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'Advance to In Review',
                );
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: targetApp.ApplicationID, To: 'Site Visit', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'Advance to Site Visit',
                );
            }

            // Case 1: complete the second part to allow leaving Site Visit.
            const teamComplete = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: appComplete.ApplicationID, Kind: 'Site Visit', Name: 'Multi-Part Complete Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team for complete case',
            );
            const firstComplete = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: appComplete.ApplicationID,
                        ReviewTeamID: teamComplete.ReviewTeamID,
                        StartsAt: '2027-09-10T14:00:00.000Z',
                        EndsAt: '2027-09-10T17:00:00.000Z',
                        Format: 'On Site',
                        Location: '100 Alder Way',
                        Agenda: 'On-site walkthrough',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule first part (complete case)',
            );
            const secondComplete = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: appComplete.ApplicationID,
                        ReviewTeamID: teamComplete.ReviewTeamID,
                        StartsAt: '2027-09-11T14:00:00.000Z',
                        EndsAt: '2027-09-11T15:00:00.000Z',
                        Format: 'Virtual',
                        Location: null,
                        Agenda: 'Follow-up call',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule second part (complete case)',
            );
            expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: firstComplete.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Complete first part (complete case)',
            );
            const blockedComplete = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: appComplete.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !blockedComplete.Success && blockedComplete.ResultCode === OPERATION_REFUSED,
                'Refused leaving Site Visit while a second part is still open',
            );
            AssertEqual(
                blockedComplete.ErrorMessage,
                'Complete or cancel every part of the site visit before moving on.',
                'CanLeaveStage open-part refusal message (complete case)',
            );
            expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: secondComplete.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Complete second part',
            );
            const movedAfterComplete = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appComplete.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Advance out of Site Visit after completing second part',
            );
            AssertEqual(movedAfterComplete.Status, 'Committee', 'Application moved to Committee after completing both parts');

            // Case 2: cancel the second part to allow leaving Site Visit.
            const teamCancel = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: appCancel.ApplicationID, Kind: 'Site Visit', Name: 'Multi-Part Cancel Team' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Create Site Visit team for cancel case',
            );
            const firstCancel = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: appCancel.ApplicationID,
                        ReviewTeamID: teamCancel.ReviewTeamID,
                        StartsAt: '2027-09-12T14:00:00.000Z',
                        EndsAt: '2027-09-12T17:00:00.000Z',
                        Format: 'On Site',
                        Location: '200 Birch Lane',
                        Agenda: 'On-site walkthrough',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule first part (cancel case)',
            );
            const secondCancel = expectOk(
                await new ScheduleSiteVisitOperation().Execute(
                    {
                        ApplicationID: appCancel.ApplicationID,
                        ReviewTeamID: teamCancel.ReviewTeamID,
                        StartsAt: '2027-09-13T14:00:00.000Z',
                        EndsAt: '2027-09-13T15:00:00.000Z',
                        Format: 'Virtual',
                        Location: null,
                        Agenda: 'Optional call',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Schedule second part (cancel case)',
            );
            expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: firstCancel.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Complete first part (cancel case)',
            );
            const blockedCancel = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: appCancel.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !blockedCancel.Success && blockedCancel.ResultCode === OPERATION_REFUSED,
                'Refused leaving Site Visit while a second part is still open (cancel case)',
            );
            AssertEqual(
                blockedCancel.ErrorMessage,
                'Complete or cancel every part of the site visit before moving on.',
                'CanLeaveStage open-part refusal message (cancel case)',
            );
            expectOk(
                await new CancelSiteVisitOperation().Execute(
                    { SiteVisitID: secondCancel.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Cancel second part',
            );

            // An open staff interview blocks too. No interview provider is registered in this process, so its state
            // cannot be read and the move must be refused rather than allowed.
            const interviewID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const interview = await newRecord<mjBizAppsCredentialingSiteVisitInterviewEntity>(ctx, CredentialingEntity.SiteVisitInterview);
                interview.ApplicationID = appCancel.ApplicationID;
                interview.ReviewTeamID = teamCancel.ReviewTeamID;
                interview.StandardID = tree.Sections[0].Standards[0].ID;
                interview.PersonName = 'Teams Check Person';
                interview.PersonEmail = `teams-${hex()}@example.test`;
                interview.DueAt = new Date('2027-09-14T10:00:00Z');
                await scope.Save(interview);
                return interview.ID;
            });
            const blockedByInterview = await new AdvanceApplicationOperation().Execute(
                { ApplicationID: appCancel.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(
                !blockedByInterview.Success && blockedByInterview.ResultCode === OPERATION_REFUSED,
                'Refused leaving Site Visit while a staff interview is open',
            );
            AssertEqual(
                blockedByInterview.ErrorMessage,
                'Staff interviews could not be checked. Try again in a few minutes.',
                'CanLeaveStage refusal message for an interview whose state cannot be read',
            );
            const cancelledInterview = expectOk(
                await new CancelVisitInterviewOperation().Execute(
                    { SiteVisitInterviewID: interviewID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Cancel staff interview',
            );
            AssertEqual(cancelledInterview.Status, 'Cancelled', 'Staff interview cancelled');
            AssertEqual(cancelledInterview.LinkOff, false, 'Without a provider the link is not reported as turned off');
            const movedAfterCancel = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appCancel.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Advance out of Site Visit after cancelling second part',
            );
            AssertEqual(movedAfterCancel.Status, 'Committee', 'Application moved to Committee after cancelling open part');

            // Case 3: dissolving a team cancels its open visit and meeting, so it cannot hold the application back.
            const visitOf = async (teamName: string, day: string) => {
                const team = expectOk(
                    await new CreateReviewTeamOperation().Execute(
                        { ApplicationID: appDissolve.ApplicationID, Kind: 'Site Visit', Name: teamName },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `Create ${teamName}`,
                );
                const visit = expectOk(
                    await new ScheduleSiteVisitOperation().Execute(
                        {
                            ApplicationID: appDissolve.ApplicationID,
                            ReviewTeamID: team.ReviewTeamID,
                            StartsAt: `${day}T14:00:00.000Z`,
                            EndsAt: `${day}T15:00:00.000Z`,
                            Format: 'Virtual',
                            Location: null,
                            Agenda: null,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    `Schedule the visit of ${teamName}`,
                );
                return { ReviewTeamID: team.ReviewTeamID, SiteVisitID: visit.SiteVisitID };
            };
            const kept = await visitOf('Multi-Part Kept Team', '2027-09-15');
            const dissolved = await visitOf('Multi-Part Dissolved Team', '2027-09-16');
            const meetingStatuses = async (): Promise<string[]> => {
                const links = await FindRows<{ MeetingID: string }>(
                    ctx,
                    TASKS_MEETING_LINKS_ENTITY,
                    `RecordID = '${Quote(dissolved.SiteVisitID)}'`,
                    ['MeetingID'],
                    sys(),
                );
                Assert(links.length === 1, `one meeting for the visit of the dissolved team (got ${links.length})`);
                const meetings = await FindRows<TasksMeetingRow>(
                    ctx,
                    TASKS_MEETINGS_ENTITY,
                    `ID = '${Quote(links[0].MeetingID)}'`,
                    ['ID', 'Status'],
                    sys(),
                );
                return meetings.map((m) => m.Status);
            };
            Assert(!(await meetingStatuses()).includes('Cancelled'), 'the meeting is on before the team is dissolved');
            expectOk(
                await new CompleteSiteVisitOperation().Execute(
                    { SiteVisitID: kept.SiteVisitID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Complete the visit of the kept team',
            );
            expectOk(
                await new DissolveReviewTeamOperation().Execute(
                    { ReviewTeamID: dissolved.ReviewTeamID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Dissolve the second team',
            );
            const visits = await FindRows<{ ID: string; Status: string }>(
                ctx,
                CredentialingEntity.SiteVisit,
                `ApplicationID = '${Quote(appDissolve.ApplicationID)}'`,
                ['ID', 'Status'],
            );
            AssertEqual(
                visits.find((v) => UUIDsEqual(v.ID, dissolved.SiteVisitID))?.Status,
                'Cancelled',
                'Dissolving the team cancelled its open visit',
            );
            AssertEqual(
                visits.find((v) => UUIDsEqual(v.ID, kept.SiteVisitID))?.Status,
                'Completed',
                'The other team keeps its completed visit',
            );
            AssertEqual((await meetingStatuses()).join(), 'Cancelled', 'Dissolving the team cancelled the meeting of its visit');
            const movedAfterDissolve = expectOk(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appDissolve.ApplicationID, To: 'Committee', ExpectedStatus: 'Site Visit' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Advance out of Site Visit after dissolving the team with the open visit',
            );
            AssertEqual(movedAfterDissolve.Status, 'Committee', 'Application moved to Committee after the team was dissolved');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
