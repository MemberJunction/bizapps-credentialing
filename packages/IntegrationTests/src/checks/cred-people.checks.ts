/**
 * `cred-people` — server-transport checks for Task 4 (`InviteReviewer`, `SetCommitteeMember`,
 * `SetSignatory`, `SendReviewLink`, `GetPeople`) and the `ReviewAccess.IsCommitteeMember` person-link
 * fix (`CRD-18 - People`).
 *
 * Runs with a fixture `InvitationIssuer` registered on `CredentialingServices`. Live link issuance,
 * redemption (`POST /magic-link/redeem`), invite role/application checks, and Review-area landing
 * over MJAPI run in `cred-people-wire` on the client transport.
 */
import { randomUUID } from 'node:crypto';
import type { IMetadataProvider, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';
import { UUIDsEqual } from '@memberjunction/global';
import type {
    mjBizAppsCommitteesCommitteeEntity,
    mjBizAppsCommitteesMembershipEntity,
    mjBizAppsCommitteesTermEntity,
} from '@mj-biz-apps/committees-entities';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CreateCommitteeOperation,
    CredentialingEntity,
    GetPeopleOperation,
    INTERNAL_SIGN_IN_NOTE,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    REVIEW_INVITATION_FAILED_NOTE,
    SendReviewLinkOperation,
    SetCommitteeMemberOperation,
    SetSignatoryOperation,
    type GetPeopleOutput,
    type PeopleInvitationOutput,
    type PeopleLinkResult,
    type ReviewLinkAudience,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    ReviewAccess,
    type ExternalCredentialingRole,
    type InvitationIssuer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { WithActors } from '../actors.js';
import { CountRows, FindRows, LoadUserInfo, Quote } from '../wire.js';
import { COMMITTEE_TYPE_NAME, COMMITTEE_TYPES_ENTITY, COMMITTEES_ENTITY, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import type { CredentialingWorld } from '../world/world.js';

const USERS_ENTITY = 'MJ: Users';
const USER_ROLES_ENTITY = 'MJ: User Roles';
const USER_APPLICATIONS_ENTITY = 'MJ: User Applications';
const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const TERMS_ENTITY = 'Committees: Terms';
const MEMBERSHIPS_ENTITY = 'Committees: Memberships';
const ROLES_ENTITY = 'Committees: Roles';
const CREDENTIALING_APPLICATION = 'Credentialing';

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(result: RemoteOpResult<T>): string {
    return `${result.Success ? 'Success' : 'Failure'} ${result.ResultCode ?? ''}: ${result.ErrorMessage ?? ''}`;
}

interface FixtureRecorder {
    Calls: Array<{ Email: string; Role: ExternalCredentialingRole }>;
    Issuer: InvitationIssuer;
}

function makeFixtureIssuer(mode: 'ok' | 'throw' = 'ok'): FixtureRecorder {
    const Calls: Array<{ Email: string; Role: ExternalCredentialingRole }> = [];
    const Issuer: InvitationIssuer = {
        async IssueApplicantLink(email: string) {
            return Issuer.IssueRoleLink!(email, 'Credentialing Applicant');
        },
        async IssueRoleLink(email: string, role: ExternalCredentialingRole) {
            Calls.push({ Email: email, Role: role });
            if (mode === 'throw') {
                throw new Error('simulated invitation service outage');
            }
            return {
                EmailSent: false,
                InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_fixture_${Calls.length}_${encodeURIComponent(role)}`,
                ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000),
            };
        },
    };
    return { Calls, Issuer };
}

async function withFixtureIssuer<T>(mode: 'ok' | 'throw', work: (recorder: FixtureRecorder) => Promise<T>): Promise<T> {
    const recorder = makeFixtureIssuer(mode);
    CredentialingServices.Register({ Invitations: recorder.Issuer });
    return work(recorder);
}

async function createScratchCommittee(ctx: IntegrationCheckContext, world: CredentialingWorld, name: string): Promise<string> {
    const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`, ['ID']);
    Assert(types.length === 1, `committee type '${COMMITTEE_TYPE_NAME}' exists`);
    const res = await new CreateCommitteeOperation().Execute(
        { ProgramID: world.ReviewProgram.Program.ID, Name: name, CommitteeTypeID: types[0].ID },
        { provider: ctx.Provider, user: world.StaffA },
    );
    Assert(res.Success && res.Output != null, `CreateCommittee succeeded (${describe(res)})`);
    return res.Output.CommitteeID;
}

async function cleanupScratchCommittee(ctx: IntegrationCheckContext, committeeID: string): Promise<void> {
    const terms = await FindRows<{ ID: string }>(ctx, TERMS_ENTITY, `ParentID = '${Quote(committeeID)}'`, ['ID']);
    for (const term of terms) {
        const memberships = await FindRows<{ ID: string }>(ctx, MEMBERSHIPS_ENTITY, `TermID = '${Quote(term.ID)}'`, ['ID']);
        for (const m of memberships) {
            const entity = await ctx.Provider.GetEntityObject<mjBizAppsCommitteesMembershipEntity>(MEMBERSHIPS_ENTITY, ctx.User);
            if (await entity.Load(m.ID)) {
                await entity.Delete();
            }
        }
        const termEntity = await ctx.Provider.GetEntityObject<mjBizAppsCommitteesTermEntity>(TERMS_ENTITY, ctx.User);
        if (await termEntity.Load(term.ID)) {
            await termEntity.Delete();
        }
    }
    const committeeEntity = await ctx.Provider.GetEntityObject<mjBizAppsCommitteesCommitteeEntity>(COMMITTEES_ENTITY, ctx.User);
    if (await committeeEntity.Load(committeeID)) {
        await committeeEntity.Delete();
    }
}

function expectOutput<T>(result: RemoteOpResult<T>, label: string): T {
    Assert(result.Success && result.Output != null, `${label} succeeded (${describe(result)})`);
    return result.Output;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-people.1',
        Name: 'InviteReviewer creates Common Person, external User linked by LinkedEntityID/RecordID, Credentialing Reviewer role + app row, OrganizationReviewer row, and issues Reviewer link',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const email = `reviewer.${hex}@example.test`;

            await withFixtureIssuer('ok', async (recorder) => {
                const res = await new InviteReviewerOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Riley', LastName: `Reviewer${hex}` },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                const out: PeopleInvitationOutput = expectOutput(res, 'InviteReviewer');
                AssertEqual(out.EmailSent, false, 'EmailSent');
                Assert(out.InvitationUrl != null, 'InvitationUrl returned');
                AssertEqual(out.InvitationNote, null, 'InvitationNote is null');
                AssertEqual(recorder.Calls.length, 1, 'issuer called once');
                AssertEqual(recorder.Calls[0].Email, email.toLowerCase(), 'issuer email');
                AssertEqual(recorder.Calls[0].Role, CREDENTIALING_REVIEWER_ROLE, 'issuer role');

                const peopleEntity = ctx.Provider.EntityByName(PEOPLE_ENTITY);
                Assert(peopleEntity != null, 'People entity exists');
                const users = await FindRows<{
                    ID: string;
                    Email: string;
                    Type: string;
                    LinkedEntityID: string | null;
                    LinkedEntityRecordID: string | null;
                }>(ctx, USERS_ENTITY, `ID = '${Quote(out.UserID)}'`, ['ID', 'Email', 'Type', 'LinkedEntityID', 'LinkedEntityRecordID']);
                AssertEqual(users.length, 1, 'one MJ: Users row created');
                AssertEqual(users[0].Type.trim(), 'User', 'User Type is User');
                Assert(UUIDsEqual(users[0].LinkedEntityID ?? '', peopleEntity.ID), 'User.LinkedEntityID points to Common People');
                Assert(users[0].LinkedEntityRecordID != null, 'User.LinkedEntityRecordID set');
                AssertEqual(
                    await CountRows(ctx, PEOPLE_ENTITY, `ID = '${Quote(users[0].LinkedEntityRecordID ?? '')}'`),
                    1,
                    'linked Common Person exists',
                );

                const roles = await FindRows<{ Role: string }>(ctx, USER_ROLES_ENTITY, `UserID = '${Quote(out.UserID)}'`, ['Role']);
                AssertEqual(roles.map((r) => r.Role).join(','), CREDENTIALING_REVIEWER_ROLE, 'holds Credentialing Reviewer role only');
                const apps = await FindRows<{ Application: string }>(ctx, USER_APPLICATIONS_ENTITY, `UserID = '${Quote(out.UserID)}'`, ['Application']);
                AssertEqual(apps.map((a) => a.Application).join(','), CREDENTIALING_APPLICATION, 'holds Credentialing application row');

                const orgReviewers = await FindRows<{
                    ID: string;
                    AccreditingOrganizationID: string;
                    UserID: string;
                    IsActive: boolean;
                    InvitedByUserID: string;
                }>(
                    ctx,
                    CredentialingEntity.OrganizationReviewer,
                    `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND UserID = '${Quote(out.UserID)}'`,
                    ['ID', 'AccreditingOrganizationID', 'UserID', 'IsActive', 'InvitedByUserID'],
                );
                AssertEqual(orgReviewers.length, 1, 'one OrganizationReviewer row created');
                AssertEqual(orgReviewers[0].IsActive, true, 'OrganizationReviewer IsActive is true');
                Assert(UUIDsEqual(orgReviewers[0].InvitedByUserID, world.StaffA.ID), 'InvitedByUserID is caller');

                const again = expectOutput(
                    await new InviteReviewerOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Riley', LastName: `Reviewer${hex}` },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'second InviteReviewer',
                );
                Assert(UUIDsEqual(again.UserID, out.UserID), 're-inviting same email reuses same UserID');
                AssertEqual(
                    await CountRows(ctx, CredentialingEntity.OrganizationReviewer, `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND UserID = '${Quote(out.UserID)}'`),
                    1,
                    'still one OrganizationReviewer row',
                );
            });
        },
    },
    {
        Id: 'cred-people.2',
        Name: "SetCommitteeMember creates Person, User, and (through Committees.SetCommitteeMember) an Active term named for its years + Active Member membership, and grants Committee standing via User.LinkedEntityID while legacy People.LinkedUserID also keeps working",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const scratchCommitteeID = await createScratchCommittee(ctx, world, `People Scratch Committee ${hex}`);
            const email1 = `cm.scratch.${hex}@example.test`;
            const email2 = `cm.world.${hex}@example.test`;

            try {
                await withFixtureIssuer('ok', async (recorder) => {
                    const out = expectOutput(
                        await new SetCommitteeMemberOperation().Execute(
                            { CommitteeID: scratchCommitteeID, Email: email1, FirstName: 'Casey', LastName: `Member${hex}`, Active: true },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'SetCommitteeMember on scratch committee',
                    );
                    AssertEqual(recorder.Calls.length, 1, 'issuer called once');
                    AssertEqual(recorder.Calls[0].Role, CREDENTIALING_COMMITTEE_ROLE, 'issuer role is Credentialing Committee');

                    const terms = await FindRows<{ ID: string; Name: string; Status: string; StartedAt: Date | null }>(
                        ctx,
                        TERMS_ENTITY,
                        `ParentID = '${Quote(scratchCommitteeID)}' AND Status = 'Active'`,
                        ['ID', 'Name', 'Status', 'StartedAt'],
                    );
                    AssertEqual(terms.length, 1, 'one Active term created');
                    // BizApps Committees names the term it creates for the years it spans (`2026`, `2026-2027`).
                    const startYear = String(new Date().getUTCFullYear());
                    Assert(
                        /^\d{4}(-\d{4})?$/.test(terms[0].Name) && terms[0].Name.startsWith(startYear),
                        `term named for the years it spans, starting ${startYear} (got '${terms[0].Name}')`,
                    );

                    const memberRoles = await FindRows<{ ID: string }>(ctx, ROLES_ENTITY, `Name = 'Member'`, ['ID']);
                    AssertEqual(memberRoles.length, 1, 'Committees Member role exists');

                    const peopleEntity = ctx.Provider.EntityByName(PEOPLE_ENTITY)!;
                    const users = await FindRows<{ LinkedEntityID: string | null; LinkedEntityRecordID: string | null }>(
                        ctx,
                        USERS_ENTITY,
                        `ID = '${Quote(out.UserID)}'`,
                        ['LinkedEntityID', 'LinkedEntityRecordID'],
                    );
                    Assert(UUIDsEqual(users[0]?.LinkedEntityID ?? '', peopleEntity.ID), 'User.LinkedEntityID points to Common People');
                    const personID = users[0]?.LinkedEntityRecordID ?? '';
                    Assert(personID.length > 0, 'User.LinkedEntityRecordID populated');

                    const memberships = await FindRows<{ ID: string; RoleID: string; Status: string; EndDate: Date | null }>(
                        ctx,
                        MEMBERSHIPS_ENTITY,
                        `TermID = '${Quote(terms[0].ID)}' AND PersonID = '${Quote(personID)}'`,
                        ['ID', 'RoleID', 'Status', 'EndDate'],
                    );
                    AssertEqual(memberships.length, 1, 'one Membership row created');
                    AssertEqual(memberships[0].Status, 'Active', 'Membership is Active');
                    Assert(UUIDsEqual(memberships[0].RoleID, memberRoles[0].ID), 'Membership role is Member');
                    AssertEqual(memberships[0].EndDate, null, 'Active membership has null EndDate');

                    const memberUserInfo = await LoadUserInfo(ctx, email1);
                    Assert(
                        await ReviewAccess.IsCommitteeMember(memberUserInfo, scratchCommitteeID, ctx.Provider),
                        'member created by SetCommitteeMember (linked via User.LinkedEntityID) has IsCommitteeMember = true',
                    );
                    // Verify legacy People.LinkedUserID link (world.Review.CommitteeMemberA) still works.
                    Assert(
                        await ReviewAccess.IsCommitteeMember(world.Review.CommitteeMemberA, world.CommitteeA.ID, ctx.Provider),
                        'legacy People.LinkedUserID member still has IsCommitteeMember = true',
                    );

                    // Also add to CommitteeA and verify ReviewAccess.Application gives Committee standing, then deactivate.
                    const worldOut = expectOutput(
                        await new SetCommitteeMemberOperation().Execute(
                            { CommitteeID: world.CommitteeA.ID, Email: email2, FirstName: 'Morgan', LastName: `Committee${hex}`, Active: true },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'SetCommitteeMember on CommitteeA',
                    );
                    const worldMemberInfo = await LoadUserInfo(ctx, email2);
                    Assert(
                        await ReviewAccess.IsCommitteeMember(worldMemberInfo, world.CommitteeA.ID, ctx.Provider),
                        'member added to CommitteeA via SetCommitteeMember has IsCommitteeMember = true',
                    );
                    const access = await ReviewAccess.Application(world.Review.CommitteeApplicationID, ctx.Provider, worldMemberInfo);
                    Assert(access.Standings.some((s) => s.Audience === 'Committee'), 'ReviewAccess.Application grants Committee standing');

                    // Deactivate and confirm membership ends and ReviewAccess turns false.
                    const deactivated = expectOutput(
                        await new SetCommitteeMemberOperation().Execute(
                            { CommitteeID: world.CommitteeA.ID, Email: email2, FirstName: 'Morgan', LastName: `Committee${hex}`, Active: false },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'SetCommitteeMember Active=false',
                    );
                    Assert(UUIDsEqual(deactivated.UserID, worldOut.UserID), 'same UserID returned');
                    AssertEqual(deactivated.InvitationUrl, null, 'no link issued on deactivation');
                    AssertEqual(recorder.Calls.length, 2, 'no extra link issued on deactivation');

                    const worldUsers = await FindRows<{ LinkedEntityRecordID: string | null }>(
                        ctx,
                        USERS_ENTITY,
                        `ID = '${Quote(worldOut.UserID)}'`,
                        ['LinkedEntityRecordID'],
                    );
                    const worldPersonID = worldUsers[0]?.LinkedEntityRecordID ?? '';
                    const ended = await FindRows<{ Status: string; EndDate: Date | null }>(
                        ctx,
                        MEMBERSHIPS_ENTITY,
                        `PersonID = '${Quote(worldPersonID)}'`,
                        ['Status', 'EndDate'],
                    );
                    AssertEqual(ended.length, 1, 'one membership row');
                    AssertEqual(ended[0].Status, 'Ended', 'membership Status is Ended');
                    Assert(ended[0].EndDate != null, 'EndDate stamped');
                    Assert(
                        !(await ReviewAccess.IsCommitteeMember(worldMemberInfo, world.CommitteeA.ID, ctx.Provider)),
                        'ReviewAccess.IsCommitteeMember turns false after deactivation',
                    );
                });
            } finally {
                await cleanupScratchCommittee(ctx, scratchCommitteeID);
            }
        },
    },
    {
        Id: 'cred-people.3',
        Name: 'SetSignatory creates OrganizationSignatory + Credentialing Committee role, updates title, and deactivates',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const email = `signatory.${hex}@example.test`;

            await withFixtureIssuer('ok', async (recorder) => {
                const out = expectOutput(
                    await new SetSignatoryOperation().Execute(
                        {
                            AccreditingOrganizationID: world.OrgA.ID,
                            Email: email,
                            FirstName: 'Sam',
                            LastName: `Signer${hex}`,
                            Title: 'Chief Executive',
                            Active: true,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SetSignatory Active=true',
                );
                AssertEqual(recorder.Calls.length, 1, 'issuer called once');
                AssertEqual(recorder.Calls[0].Role, CREDENTIALING_COMMITTEE_ROLE, 'signatory gets Credentialing Committee link');

                const signerInfo = await LoadUserInfo(ctx, email);
                const activeSig = await ReviewAccess.ActiveSignatory(signerInfo, world.OrgA.ID, ctx.Provider);
                AssertEqual(activeSig?.Title ?? null, 'Chief Executive', 'ReviewAccess.ActiveSignatory returns title');

                const sigAccess = await ReviewAccess.Application(world.Review.CommitteeApplicationID, ctx.Provider, signerInfo);
                Assert(sigAccess.Standings.some((s) => s.Audience === 'Signatory' && s.Title === 'Chief Executive'), 'ReviewAccess.Application grants Signatory standing');

                expectOutput(
                    await new SetSignatoryOperation().Execute(
                        {
                            AccreditingOrganizationID: world.OrgA.ID,
                            Email: email,
                            FirstName: 'Sam',
                            LastName: `Signer${hex}`,
                            Title: 'Board Chair',
                            Active: false,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SetSignatory Active=false',
                );
                AssertEqual(
                    await ReviewAccess.ActiveSignatory(signerInfo, world.OrgA.ID, ctx.Provider),
                    null,
                    'deactivated signatory has no ActiveSignatory standing',
                );
                const rows = await FindRows<{ IsActive: boolean }>(
                    ctx,
                    CredentialingEntity.OrganizationSignatory,
                    `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND UserID = '${Quote(out.UserID)}'`,
                    ['IsActive'],
                );
                AssertEqual(rows.length, 1, 'one OrganizationSignatory row');
                AssertEqual(rows[0].IsActive, false, 'OrganizationSignatory IsActive is false');
            });
        },
    },
    {
        Id: 'cred-people.4',
        Name: 'GetPeople returns OrgA reviewers with open assignment counts, committees with active members, and signatories, and nothing from OrgB',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const reviewerEmail = `gp.reviewer.${hex}@example.test`;
            const signatoryEmail = `gp.signatory.${hex}@example.test`;
            const committeeEmail = `gp.committee.${hex}@example.test`;

            await withFixtureIssuer('ok', async () => {
                const rev = expectOutput(
                    await new InviteReviewerOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: reviewerEmail, FirstName: 'Grace', LastName: `Reviewer${hex}` },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'InviteReviewer',
                );
                const sig = expectOutput(
                    await new SetSignatoryOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: signatoryEmail, FirstName: 'Grace', LastName: `Signer${hex}`, Title: 'President', Active: true },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SetSignatory',
                );
                const cm = expectOutput(
                    await new SetCommitteeMemberOperation().Execute(
                        { CommitteeID: world.CommitteeA.ID, Email: committeeEmail, FirstName: 'Grace', LastName: `Member${hex}`, Active: true },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SetCommitteeMember',
                );

                const people: GetPeopleOutput = expectOutput(
                    await new GetPeopleOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetPeople',
                );
                const foundRev = people.Reviewers.find((r) => UUIDsEqual(r.UserID, rev.UserID));
                Assert(foundRev != null, 'invited reviewer listed in Reviewers');
                AssertEqual(foundRev.Email.toLowerCase(), reviewerEmail.toLowerCase(), 'reviewer email');
                AssertEqual(foundRev.OpenAssignments, 0, 'new reviewer has 0 open assignments');

                const committeeA = people.Committees.find((c) => UUIDsEqual(c.CommitteeID, world.CommitteeA.ID));
                Assert(committeeA != null, 'CommitteeA listed');
                Assert(committeeA.Members.some((m) => UUIDsEqual(m.UserID, cm.UserID)), 'added committee member listed');
                Assert(
                    !people.Committees.some((c) => UUIDsEqual(c.CommitteeID, world.CommitteeB.ID)),
                    'OrgB CommitteeB absent from OrgA GetPeople',
                );

                const foundSig = people.Signatories.find((s) => UUIDsEqual(s.UserID, sig.UserID));
                Assert(foundSig != null, 'signatory listed in Signatories');
                AssertEqual(foundSig.Title, 'President', 'signatory Title');
                AssertEqual(foundSig.IsActive, true, 'signatory IsActive');

                // Deactivate the committee member so world.CommitteeA stays clean of extra active members.
                expectOutput(
                    await new SetCommitteeMemberOperation().Execute(
                        { CommitteeID: world.CommitteeA.ID, Email: committeeEmail, FirstName: 'Grace', LastName: `Member${hex}`, Active: false },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'cleanup deactivate committee member',
                );
                const afterDeactivate = expectOutput(
                    await new GetPeopleOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetPeople after deactivate',
                );
                const committeeAAfter = afterDeactivate.Committees.find((c) => UUIDsEqual(c.CommitteeID, world.CommitteeA.ID))!;
                Assert(!committeeAAfter.Members.some((m) => UUIDsEqual(m.UserID, cm.UserID)), 'deactivated member no longer listed as active');
            });
        },
    },
    {
        Id: 'cred-people.5',
        Name: 'SendReviewLink grants only the named role checked against what the person actually is in that organization',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const revEmail = `sendlink.rev.${hex}@example.test`;
            const sigEmail = `sendlink.sig.${hex}@example.test`;

            await withFixtureIssuer('ok', async (recorder) => {
                const rev = expectOutput(
                    await new InviteReviewerOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: revEmail, FirstName: 'Link', LastName: 'Reviewer' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'InviteReviewer',
                );
                const sig = expectOutput(
                    await new SetSignatoryOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: sigEmail, FirstName: 'Link', LastName: 'Signatory', Title: 'Chair', Active: true },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SetSignatory',
                );

                // Wrong As: reviewer asked As: 'Committee' -> Record not found.
                const wrongRoleForRev = await new SendReviewLinkOperation().Execute(
                    { UserID: rev.UserID, AccreditingOrganizationID: world.OrgA.ID, As: 'Committee' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!wrongRoleForRev.Success && wrongRoleForRev.ErrorMessage === NOT_FOUND_REASON, 'reviewer cannot get Committee link');

                // Wrong As: signatory asked As: 'Reviewer' -> Record not found.
                const wrongRoleForSig = await new SendReviewLinkOperation().Execute(
                    { UserID: sig.UserID, AccreditingOrganizationID: world.OrgA.ID, As: 'Reviewer' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!wrongRoleForSig.Success && wrongRoleForSig.ErrorMessage === NOT_FOUND_REASON, 'signatory cannot get Reviewer link');

                // Correct As
                const revLink: PeopleLinkResult = expectOutput(
                    await new SendReviewLinkOperation().Execute(
                        { UserID: rev.UserID, AccreditingOrganizationID: world.OrgA.ID, As: 'Reviewer' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SendReviewLink Reviewer',
                );
                Assert(revLink.InvitationUrl != null, 'reviewer link issued');
                AssertEqual(recorder.Calls[recorder.Calls.length - 1].Role, CREDENTIALING_REVIEWER_ROLE, 'issued Reviewer role');

                const sigLink: PeopleLinkResult = expectOutput(
                    await new SendReviewLinkOperation().Execute(
                        { UserID: sig.UserID, AccreditingOrganizationID: world.OrgA.ID, As: 'Committee' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SendReviewLink Committee for signatory',
                );
                Assert(sigLink.InvitationUrl != null, 'signatory Committee link issued');
                AssertEqual(recorder.Calls[recorder.Calls.length - 1].Role, CREDENTIALING_COMMITTEE_ROLE, 'issued Committee role');

                // Deactivated signatory refused
                expectOutput(
                    await new SetSignatoryOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: sigEmail, FirstName: 'Link', LastName: 'Signatory', Title: 'Chair', Active: false },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'deactivate signatory',
                );
                const deactivatedLink = await new SendReviewLinkOperation().Execute(
                    { UserID: sig.UserID, AccreditingOrganizationID: world.OrgA.ID, As: 'Committee' },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!deactivatedLink.Success && deactivatedLink.ErrorMessage === NOT_FOUND_REASON, 'deactivated signatory cannot get link');
            });
        },
    },
    {
        Id: 'cred-people.6',
        Name: 'staff-b on OrgA organization or committee gets Record not found. across all 5 operations and creates nothing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const email = `crossorg.person.${hex}@example.test`;

            await withFixtureIssuer('ok', async (recorder) => {
                const calls: Array<{ Name: string; Run: Promise<RemoteOpResult<unknown>> }> = [
                    {
                        Name: 'InviteReviewer',
                        Run: new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Cross', LastName: 'Reviewer' },
                            { provider: ctx.Provider, user: world.StaffB },
                        ),
                    },
                    {
                        Name: 'SetCommitteeMember',
                        Run: new SetCommitteeMemberOperation().Execute(
                            { CommitteeID: world.CommitteeA.ID, Email: email, FirstName: 'Cross', LastName: 'Member', Active: true },
                            { provider: ctx.Provider, user: world.StaffB },
                        ),
                    },
                    {
                        Name: 'SetSignatory',
                        Run: new SetSignatoryOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Cross', LastName: 'Signer', Title: 'Director', Active: true },
                            { provider: ctx.Provider, user: world.StaffB },
                        ),
                    },
                    {
                        Name: 'GetPeople',
                        Run: new GetPeopleOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID }, { provider: ctx.Provider, user: world.StaffB }),
                    },
                    {
                        Name: 'SendReviewLink',
                        Run: new SendReviewLinkOperation().Execute(
                            { UserID: world.Review.ReviewerA.ID, AccreditingOrganizationID: world.OrgA.ID, As: 'Reviewer' },
                            { provider: ctx.Provider, user: world.StaffB },
                        ),
                    },
                ];

                for (const call of calls) {
                    const res = await call.Run;
                    Assert(!res.Success, `${call.Name} as staff-b on OrgA refused`);
                    AssertEqual(res.ResultCode, OPERATION_REFUSED, `${call.Name} ResultCode`);
                    AssertEqual(res.ErrorMessage, NOT_FOUND_REASON, `${call.Name} ErrorMessage`);
                }

                AssertEqual(recorder.Calls.length, 0, 'issuer never called');
                AssertEqual(await CountRows(ctx, USERS_ENTITY, `LOWER(Email) = '${Quote(email)}'`), 0, 'no User created');
            });
        },
    },
    {
        Id: 'cred-people.7',
        Name: 'an internal email passed to InviteReviewer, SetCommitteeMember, or SetSignatory grants the role and row, issues no magic link, and returns the usual-account note',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const internalEmail = `internal.exec.${hex}@example.test`;
            const internalUser = await EnsureUser(ctx, internalEmail, `Exec${hex}`, [CREDENTIALING_STAFF_ROLE], 'Internal');
            await UserCache.Instance.RefreshNow();
            const scratchCommitteeID = await createScratchCommittee(ctx, world, `Internal Member Committee ${hex}`);

            try {
                await withFixtureIssuer('ok', async (recorder) => {
                    const revOut = expectOutput(
                        await new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: internalEmail, FirstName: 'Internal', LastName: `Exec${hex}` },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'InviteReviewer for internal user',
                    );
                    Assert(UUIDsEqual(revOut.UserID, internalUser.ID), 'existing internal UserID returned');
                    AssertEqual(revOut.EmailSent, false, 'EmailSent false');
                    AssertEqual(revOut.InvitationUrl, null, 'no link issued');
                    AssertEqual(revOut.ExpiresAt, null, 'ExpiresAt null');
                    AssertEqual(revOut.InvitationNote, INTERNAL_SIGN_IN_NOTE, 'usual-account note');

                    const cmOut = expectOutput(
                        await new SetCommitteeMemberOperation().Execute(
                            { CommitteeID: scratchCommitteeID, Email: internalEmail, FirstName: 'Internal', LastName: `Exec${hex}`, Active: true },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'SetCommitteeMember for internal user',
                    );
                    AssertEqual(cmOut.InvitationUrl, null, 'no link issued for committee member');
                    AssertEqual(cmOut.InvitationNote, INTERNAL_SIGN_IN_NOTE, 'usual-account note');

                    const sigOut = expectOutput(
                        await new SetSignatoryOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: internalEmail, FirstName: 'Internal', LastName: `Exec${hex}`, Title: 'CEO', Active: true },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'SetSignatory for internal user',
                    );
                    AssertEqual(sigOut.InvitationUrl, null, 'no link issued for signatory');
                    AssertEqual(sigOut.InvitationNote, INTERNAL_SIGN_IN_NOTE, 'usual-account note');

                    const sendLinkOut = expectOutput(
                        await new SendReviewLinkOperation().Execute(
                            { UserID: internalUser.ID, AccreditingOrganizationID: world.OrgA.ID, As: 'Reviewer' },
                            { provider: ctx.Provider, user: world.StaffA },
                        ),
                        'SendReviewLink for internal user',
                    );
                    AssertEqual(sendLinkOut.InvitationUrl, null, 'SendReviewLink issues no link for internal user');
                    AssertEqual(sendLinkOut.InvitationNote, INTERNAL_SIGN_IN_NOTE, 'SendReviewLink returns usual-account note');

                    AssertEqual(recorder.Calls.length, 0, 'magic-link issuer never called for internal account');

                    const roles = await FindRows<{ Role: string }>(ctx, USER_ROLES_ENTITY, `UserID = '${Quote(internalUser.ID)}'`, ['Role']);
                    const roleNames = new Set(roles.map((r) => r.Role));
                    Assert(roleNames.has(CREDENTIALING_STAFF_ROLE), 'kept existing internal role');
                    Assert(roleNames.has(CREDENTIALING_REVIEWER_ROLE), 'granted Credentialing Reviewer role');
                    Assert(roleNames.has(CREDENTIALING_COMMITTEE_ROLE), 'granted Credentialing Committee role');

                    const reloaded = await LoadUserInfo(ctx, internalEmail);
                    Assert(
                        await ReviewAccess.IsCommitteeMember(reloaded, scratchCommitteeID, ctx.Provider),
                        'internal user added via SetCommitteeMember has IsCommitteeMember = true',
                    );
                    AssertEqual(
                        (await ReviewAccess.ActiveSignatory(reloaded, world.OrgA.ID, ctx.Provider))?.Title ?? null,
                        'CEO',
                        'internal user added via SetSignatory has ActiveSignatory',
                    );
                });
            } finally {
                await cleanupScratchCommittee(ctx, scratchCommitteeID);
            }
        },
    },
    {
        Id: 'cred-people.8',
        Name: 'two members added to one committee at once create exactly one Active term and two Active memberships',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const scratchCommitteeID = await createScratchCommittee(ctx, world, `Concurrent Term Committee ${hex}`);
            const email1 = `cm.race1.${hex}@example.test`;
            const email2 = `cm.race2.${hex}@example.test`;

            try {
                await withFixtureIssuer('ok', async () => {
                    const results = await WithActors(ctx, 2, (actors: IMetadataProvider[]) =>
                        Promise.all([
                            new SetCommitteeMemberOperation().Execute(
                                { CommitteeID: scratchCommitteeID, Email: email1, FirstName: 'First', LastName: `Race${hex}`, Active: true },
                                { provider: actors[0], user: world.StaffA },
                            ),
                            new SetCommitteeMemberOperation().Execute(
                                { CommitteeID: scratchCommitteeID, Email: email2, FirstName: 'Second', LastName: `Race${hex}`, Active: true },
                                { provider: actors[1], user: world.StaffA },
                            ),
                        ]),
                    );
                    expectOutput(results[0], 'concurrent SetCommitteeMember 1');
                    expectOutput(results[1], 'concurrent SetCommitteeMember 2');

                    const terms = await FindRows<{ ID: string }>(
                        ctx,
                        TERMS_ENTITY,
                        `ParentID = '${Quote(scratchCommitteeID)}' AND Status = 'Active'`,
                        ['ID'],
                    );
                    AssertEqual(terms.length, 1, 'exactly one Active term created');
                    const memberships = await FindRows<{ ID: string }>(
                        ctx,
                        MEMBERSHIPS_ENTITY,
                        `TermID = '${Quote(terms[0].ID)}' AND Status = 'Active'`,
                        ['ID'],
                    );
                    AssertEqual(memberships.length, 2, 'two Active memberships in that single term');
                });
            } finally {
                await cleanupScratchCommittee(ctx, scratchCommitteeID);
            }
        },
    },
    {
        Id: 'cred-people.9',
        Name: 'two organizations inviting one new reviewer email at once create one MJ: Users row and one OrganizationReviewer row each',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const sharedEmail = `shared.reviewer.race.${hex}@example.test`;

            await withFixtureIssuer('ok', async () => {
                const [resA, resB] = await WithActors(ctx, 2, (actors: IMetadataProvider[]) =>
                    Promise.all([
                        new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: sharedEmail, FirstName: 'Shared', LastName: `Reviewer${hex}` },
                            { provider: actors[0], user: world.StaffA },
                        ),
                        new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: world.OrgB.ID, Email: sharedEmail, FirstName: 'Shared', LastName: `Reviewer${hex}` },
                            { provider: actors[1], user: world.StaffB },
                        ),
                    ]),
                );
                const outA = expectOutput(resA, 'OrgA InviteReviewer');
                const outB = expectOutput(resB, 'OrgB InviteReviewer');
                Assert(UUIDsEqual(outA.UserID, outB.UserID), 'both orgs point to the same UserID');
                AssertEqual(await CountRows(ctx, USERS_ENTITY, `LOWER(Email) = '${Quote(sharedEmail)}'`), 1, 'exactly one MJ: Users row');
                AssertEqual(
                    await CountRows(ctx, CredentialingEntity.OrganizationReviewer, `UserID = '${Quote(outA.UserID)}' AND IsActive = 1`),
                    2,
                    'two OrganizationReviewer rows (one per org)',
                );
            });
        },
    },
    {
        Id: 'cred-people.10',
        Name: 'an applicant or reviewer calling any of the 5 operations is refused with FORBIDDEN',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const email = `forbidden.person.${hex}@example.test`;

            await withFixtureIssuer('ok', async (recorder) => {
                for (const caller of [world.ApplicantA, world.Review.ReviewerA]) {
                    const ops: Array<Promise<RemoteOpResult<unknown>>> = [
                        new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'No', LastName: 'Access' },
                            { provider: ctx.Provider, user: caller },
                        ),
                        new SetCommitteeMemberOperation().Execute(
                            { CommitteeID: world.CommitteeA.ID, Email: email, FirstName: 'No', LastName: 'Access', Active: true },
                            { provider: ctx.Provider, user: caller },
                        ),
                        new SetSignatoryOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'No', LastName: 'Access', Title: 'Director', Active: true },
                            { provider: ctx.Provider, user: caller },
                        ),
                        new GetPeopleOperation().Execute(
                            { AccreditingOrganizationID: world.OrgA.ID },
                            { provider: ctx.Provider, user: caller },
                        ),
                        new SendReviewLinkOperation().Execute(
                            { UserID: world.Review.ReviewerA.ID, AccreditingOrganizationID: world.OrgA.ID, As: 'Reviewer' },
                            { provider: ctx.Provider, user: caller },
                        ),
                    ];
                    for (const run of ops) {
                        const res = await run;
                        Assert(!res.Success, `non-staff ${caller.Email} refused`);
                        AssertEqual(res.ResultCode, 'FORBIDDEN', 'ResultCode is FORBIDDEN');
                    }
                }
                AssertEqual(recorder.Calls.length, 0, 'issuer never called');
            });
        },
    },
    {
        Id: 'cred-people.11',
        Name: 'if issuing fails, InviteReviewer commits the OrganizationReviewer row with REVIEW_INVITATION_FAILED_NOTE and SendReviewLink later returns a link',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const hex = runHex();
            const email = `outage.reviewer.${hex}@example.test`;

            const invited = await withFixtureIssuer('throw', async () => {
                const out = expectOutput(
                    await new InviteReviewerOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Outage', LastName: `Reviewer${hex}` },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'InviteReviewer under issuer outage',
                );
                AssertEqual(out.EmailSent, false, 'EmailSent');
                AssertEqual(out.InvitationUrl, null, 'InvitationUrl null');
                AssertEqual(out.ExpiresAt, null, 'ExpiresAt null');
                AssertEqual(out.InvitationNote, REVIEW_INVITATION_FAILED_NOTE, 'failed note');
                return out;
            });

            AssertEqual(
                await CountRows(
                    ctx,
                    CredentialingEntity.OrganizationReviewer,
                    `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND UserID = '${Quote(invited.UserID)}' AND IsActive = 1`,
                ),
                1,
                'OrganizationReviewer row committed despite outage',
            );

            await withFixtureIssuer('ok', async (recorder) => {
                const link = expectOutput(
                    await new SendReviewLinkOperation().Execute(
                        { UserID: invited.UserID, AccreditingOrganizationID: world.OrgA.ID, As: 'Reviewer' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SendReviewLink after outage',
                );
                Assert(link.InvitationUrl != null, 'link returned');
                AssertEqual(link.InvitationNote, null, 'note cleared');
                AssertEqual(recorder.Calls.length, 1, 'issuer called once');
                AssertEqual(recorder.Calls[0].Role, CREDENTIALING_REVIEWER_ROLE, 'Reviewer role');
            });
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
