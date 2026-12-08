import type { BaseEntity, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import type { MJUserApplicationEntity, MJUserEntity, MJUserRoleEntity } from '@memberjunction/core-entities';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { LoadGeneratedEntities as LoadCommonEntities, type mjBizAppsCommonOrganizationEntity } from '@mj-biz-apps/common-entities';
// Committees' committees and terms are subtypes of Collaboration spaces: their parent rows need Collaboration's classes.
import '@mj-biz-apps/collaboration-entities';
import { LoadGeneratedEntities as LoadCommitteesEntities, type mjBizAppsCommitteesCommitteeEntity } from '@mj-biz-apps/committees-entities';
import { CredentialingEntity, type EvaluationMode } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingOrganizationMembershipEntity,
    mjBizAppsCredentialingResponseSourceEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, LoadUserInfo, Quote, RequireSave, View } from '../wire.js';
import {
    AccreditationProgramSpec,
    ConfigureAccreditationVersion,
    EnsureAccreditationWorld,
} from './accreditation-world.js';
import { EnsureWorldApplication, EnsureWorldSubject, GetApplicantWorldWriter, RepairWorldContactRows } from './applicant-world.js';
import { EnsureWorldBindableQuery } from './bindable-query.js';
import { EnsureReviewWorld } from './review-world.js';
import { ConfigureRenewalWorldVersion, EnsureRenewalWorld, LAPSED_PROGRAM_NAME, RENEWAL_PROGRAM_NAME, RenewalWorldProgramSpec } from './renewal-world.js';
import { EnsureReplayWorld, ReplayProgramSpec } from './replay-world.js';
import { EnsureWalkWorld } from './walk-world.js';
import { PlaceholderOrganizationProgramSpec } from './placeholder-organization-program.js';
import { EnsureProgramTree, type ProgramTree, type ProgramTreeSpec, type SectionSpec, type StandardSpec } from './program-tree.js';
import { RepairWorldMemberships } from './scratch-staff.js';
import {
    GetWorld,
    SetWorld,
    type CredentialingWorld,
    type WorldApplicants,
    type WorldCommittee,
    type WorldData,
    type WorldOrganization,
    type WorldUsers,
} from './world.js';

const USERS_ENTITY = 'MJ: Users';
const ROLES_ENTITY = 'MJ: Roles';
const USER_ROLES_ENTITY = 'MJ: User Roles';
const APPLICATIONS_ENTITY = 'MJ: Applications';
const USER_APPLICATIONS_ENTITY = 'MJ: User Applications';
/** The application organization setup puts in a new staff member's app switcher. */
const CREDENTIALING_APPLICATION = 'Credentialing';
const COMMON_ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';
/** The committees entity, owned by BizApps Committees. */
export const COMMITTEES_ENTITY = 'Committees: Committees';
/** The committee types entity (a catalog), owned by BizApps Committees. */
export const COMMITTEE_TYPES_ENTITY = 'Committees: Types';
/** A committee type shipped in BizApps Committees' own seed data. */
export const COMMITTEE_TYPE_NAME = 'Standing Committee';

// Ensure client entity subclasses for dependency apps are registered even when loaded via client harness.
LoadCommonEntities();
LoadCommitteesEntities();

const STAFF_A_EMAIL = 'staff.a@example.test';
const STAFF_B_EMAIL = 'staff.b@example.test';
const STAFF_NONE_EMAIL = 'staff.none@example.test';
const ADMIN_EMAIL = 'admin@example.test';
const UI_ONLY_EMAIL = 'ui.only@example.test';
const APPLICANT_A_EMAIL = 'applicant.a@example.test';
const APPLICANT_B_EMAIL = 'applicant.b@example.test';
const APPLICANT_TWO_EMAIL = 'applicant.two@example.test';
const APPLICANT_ORG_B_EMAIL = 'applicant.orgb@example.test';
/** The contact of `Sample Evidence Applicant` (evidence checks, plan Task 7). */
export const APPLICANT_EVIDENCE_EMAIL = 'applicant.evidence@example.test';

/** The credentialing role every staff member of an accrediting organization holds. */
export const STAFF_ROLE = 'Credentialing Staff';
/** The credentialing role that sets up organizations. */
export const ADMIN_ROLE = 'Credentialing Admin';
/** The external role of a credentialing subject's contact. */
export const APPLICANT_ROLE = 'Credentialing Applicant';
/** MJ's platform role for interactive users; no credentialing role holds it. */
export const UI_ROLE = 'UI';

const ORG_A_NAME = 'Sample Accrediting Body A';
const ORG_B_NAME = 'Sample Accrediting Body B';
const COMMITTEE_A_NAME = 'Sample Accrediting Body A Standards Committee';
const COMMITTEE_B_NAME = 'Sample Accrediting Body B Standards Committee';

/** Finds the first row of `entityName` matching `filter` as an entity object of the context user, or null. */
async function findEntity<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, filter: string): Promise<T | null> {
    const res = await View(ctx).RunView<T>({ EntityName: entityName, ExtraFilter: filter, ResultType: 'entity_object' }, ctx.User);
    Assert(res.Success, `RunView ${entityName} failed: ${res.ErrorMessage ?? 'unknown'}`);
    return res.Results[0] ?? null;
}

/** Finds a user by email, or creates it as an active `User`, and returns its ID. */
async function ensureUserRow(ctx: IntegrationCheckContext, email: string, firstName: string, lastName: string): Promise<string> {
    const rows = await FindRows<{ ID: string }>(ctx, USERS_ENTITY, `Email = '${Quote(email)}'`, ['ID']);
    if (rows.length > 0) {
        return rows[0].ID;
    }
    const user = await ctx.Provider.GetEntityObject<MJUserEntity>(USERS_ENTITY, ctx.User);
    user.NewRecord();
    user.Name = email;
    user.Email = email;
    user.FirstName = firstName;
    user.LastName = lastName;
    user.Type = 'User';
    user.IsActive = true;
    await RequireSave(user, `user ${email}`);
    return user.ID;
}

/** Finds or creates the `MJ: User Roles` row giving the user `userID` the role named `roleName`. */
export async function EnsureUserRole(ctx: IntegrationCheckContext, userID: string, roleName: string): Promise<void> {
    const roles = await FindRows<{ ID: string }>(ctx, ROLES_ENTITY, `Name = '${Quote(roleName)}'`, ['ID']);
    Assert(roles.length === 1, `expected the role '${roleName}', found ${roles.length}`);
    const grants = await FindRows<{ ID: string }>(ctx, USER_ROLES_ENTITY, `UserID = '${Quote(userID)}' AND RoleID = '${Quote(roles[0].ID)}'`, ['ID']);
    if (grants.length > 0) {
        return;
    }
    const grant = await ctx.Provider.GetEntityObject<MJUserRoleEntity>(USER_ROLES_ENTITY, ctx.User);
    grant.NewRecord();
    grant.UserID = userID;
    grant.RoleID = roles[0].ID;
    await RequireSave(grant, `role ${roleName} for user ${userID}`);
}

/**
 * Finds or creates an active user with `email`, gives it each of `roleNames`, and returns it with its
 * roles (as the context user reads them).
 */
export async function EnsureUser(
    ctx: IntegrationCheckContext,
    email: string,
    lastName: string,
    roleNames: readonly string[] = [],
    firstName: string = 'Staff',
): Promise<UserInfo> {
    const userID = await ensureUserRow(ctx, email, firstName, lastName);
    for (const roleName of roleNames) {
        await EnsureUserRole(ctx, userID, roleName);
    }
    return LoadUserInfo(ctx, email);
}

/**
 * Finds or creates the active `MJ: User Applications` row putting the Credentialing application in
 * the user's app switcher — the row organization setup creates for a new staff member. The
 * credentialing roles read their own User Applications rows but cannot create them, and the
 * application is not `DefaultForNewUser`, so a user made directly here needs it from the loader.
 */
async function ensureCredentialingApplication(ctx: IntegrationCheckContext, user: UserInfo): Promise<void> {
    const apps = await FindRows<{ ID: string }>(ctx, APPLICATIONS_ENTITY, `Name = '${CREDENTIALING_APPLICATION}'`, ['ID']);
    Assert(apps.length === 1, `expected the ${CREDENTIALING_APPLICATION} application, found ${apps.length}`);
    const filter = `UserID = '${Quote(user.ID)}' AND ApplicationID = '${Quote(apps[0].ID)}'`;
    if ((await FindRows<{ ID: string }>(ctx, USER_APPLICATIONS_ENTITY, filter, ['ID'])).length > 0) {
        return;
    }
    const row = await ctx.Provider.GetEntityObject<MJUserApplicationEntity>(USER_APPLICATIONS_ENTITY, ctx.User);
    row.NewRecord();
    row.UserID = user.ID;
    row.ApplicationID = apps[0].ID;
    row.Sequence = 0;
    row.IsActive = true;
    await RequireSave(row, `${CREDENTIALING_APPLICATION} application for ${user.Email}`);
}

/**
 * Creates (or finds) the world's users. Kept apart from {@link EnsureWorldData} so a clean instance
 * can have its users before any organization exists.
 */
export async function EnsureWorldUsers(ctx: IntegrationCheckContext): Promise<WorldUsers> {
    const users: WorldUsers = {
        StaffA: await EnsureUser(ctx, STAFF_A_EMAIL, 'A', [STAFF_ROLE]),
        StaffB: await EnsureUser(ctx, STAFF_B_EMAIL, 'B', [STAFF_ROLE]),
        StaffNoMembership: await EnsureUser(ctx, STAFF_NONE_EMAIL, 'None', [STAFF_ROLE]),
        Admin: await EnsureUser(ctx, ADMIN_EMAIL, 'Admin', [ADMIN_ROLE], 'Credentialing'),
        UIOnly: await EnsureUser(ctx, UI_ONLY_EMAIL, 'Only', [UI_ROLE], 'UI'),
        ApplicantA: await EnsureUser(ctx, APPLICANT_A_EMAIL, 'A', [APPLICANT_ROLE], 'Applicant'),
        ApplicantTwo: await EnsureUser(ctx, APPLICANT_TWO_EMAIL, 'Two', [APPLICANT_ROLE], 'Applicant'),
    };
    for (const user of [users.StaffA, users.StaffB, users.StaffNoMembership, users.Admin, users.ApplicantTwo]) {
        await ensureCredentialingApplication(ctx, user);
    }
    return users;
}

/** Finds or creates the BizApps Common organization and the accrediting organization standing for it, both by name. */
async function ensureAccreditingOrganization(ctx: IntegrationCheckContext, name: string): Promise<WorldOrganization> {
    let common = await findEntity<mjBizAppsCommonOrganizationEntity>(ctx, COMMON_ORGANIZATIONS_ENTITY, `Name = '${Quote(name)}'`);
    if (!common) {
        common = await ctx.Provider.GetEntityObject<mjBizAppsCommonOrganizationEntity>(COMMON_ORGANIZATIONS_ENTITY, ctx.User);
        common.NewRecord();
        common.Name = name;
        await RequireSave(common, `common organization ${name}`);
    }
    let accrediting = await findEntity<mjBizAppsCredentialingAccreditingOrganizationEntity>(
        ctx,
        CredentialingEntity.AccreditingOrganization,
        `Name = '${Quote(name)}'`,
    );
    if (!accrediting) {
        accrediting = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAccreditingOrganizationEntity>(
            CredentialingEntity.AccreditingOrganization,
            ctx.User,
        );
        accrediting.NewRecord();
        accrediting.Name = name;
        accrediting.OrganizationID = common.ID;
        await RequireSave(accrediting, `accrediting organization ${name}`);
    }
    return { ID: accrediting.ID, Name: accrediting.Name, OrganizationID: accrediting.OrganizationID };
}

/** Finds or creates the membership of `user` in `organization`. */
async function ensureMembership(ctx: IntegrationCheckContext, organization: WorldOrganization, user: UserInfo): Promise<void> {
    const filter = `AccreditingOrganizationID = '${Quote(organization.ID)}' AND UserID = '${Quote(user.ID)}'`;
    const rows = await FindRows<{ ID: string }>(ctx, CredentialingEntity.OrganizationMembership, filter, ['ID']);
    if (rows.length > 0) return;
    const membership = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingOrganizationMembershipEntity>(
        CredentialingEntity.OrganizationMembership,
        ctx.User,
    );
    membership.NewRecord();
    membership.AccreditingOrganizationID = organization.ID;
    membership.UserID = user.ID;
    await RequireSave(membership, `membership of ${user.Email} in ${organization.Name}`);
}

/** Finds or creates the committee `name`, owned by `owner`'s Common organization, with a committee type from Committees' seed data. */
async function ensureCommittee(ctx: IntegrationCheckContext, owner: WorldOrganization, name: string): Promise<WorldCommittee> {
    let committee = await findEntity<mjBizAppsCommitteesCommitteeEntity>(ctx, COMMITTEES_ENTITY, `Name = '${Quote(name)}'`);
    if (!committee) {
        const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`, ['ID']);
        Assert(types.length === 1, `expected the Committees seed type '${COMMITTEE_TYPE_NAME}', found ${types.length}`);
        committee = await ctx.Provider.GetEntityObject<mjBizAppsCommitteesCommitteeEntity>(COMMITTEES_ENTITY, ctx.User);
        committee.NewRecord();
        committee.Name = name;
        committee.TypeID = types[0].ID;
        committee.OrganizationID = owner.OrganizationID;
        await RequireSave(committee, `committee ${name}`);
    }
    // A space's organization is fixed when it is created, so a committee saved without one cannot be repaired here.
    Assert(
        UUIDsEqual(committee.OrganizationID, owner.OrganizationID),
        `committee ${name} belongs to organization ${String(committee.OrganizationID)}, expected ${owner.OrganizationID}: rebuild the world database`,
    );
    return { ID: committee.ID, Name: committee.Name };
}

/** The sample program in OrgA: one Draft `2027`, two sections, six standards covering every response type, one document requirement. */
function sampleProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: {
            Name: 'Sample Certified Practitioner',
            ProgramType: 'Certification',
            SubjectType: 'Person',
            SubjectNoun: 'professional',
            CredentialPrefix: 'SCP',
        },
        Version: { Label: '2027', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Eligibility',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The applicant holds a qualifying degree.', ResponseType: 'Evidence', Sequence: 1 },
                    { Code: '1.2', Statement: 'The applicant attests to the code of conduct.', ResponseType: 'Attestation', Sequence: 2 },
                    { Code: '1.3', Statement: 'The applicant describes two years of supervised practice.', ResponseType: 'Narrative', Sequence: 3 },
                ],
            },
            {
                Number: '2',
                Name: 'Practice',
                Sequence: 2,
                Standards: [
                    { Code: '2.1', Statement: 'The applicant documents continuing education.', ResponseType: 'Composite', Sequence: 1 },
                    { Code: '2.2', Statement: 'The applicant provides a reference letter.', ResponseType: 'Evidence', Sequence: 2 },
                    {
                        Code: '2.3',
                        Statement: 'The applicant exercises sound professional judgement.',
                        ResponseType: 'Narrative',
                        IsInterpretive: true,
                        Sequence: 3,
                    },
                ],
            },
        ],
        DocumentRequirements: [{ Name: 'Degree certificate', Sequence: 1 }],
    };
}

/** Sample Program B in OrgB: one Draft `2027`, one section, one standard, one document requirement. */
function programBSpec(orgB: WorldOrganization): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgB.ID,
        Program: {
            Name: 'Sample Program B',
            ProgramType: 'Certification',
            SubjectType: 'Person',
            SubjectNoun: 'professional',
            CredentialPrefix: 'SPB',
        },
        Version: { Label: '2027', CommitteeID: null },
        Sections: [
            {
                Number: '1',
                Name: 'Eligibility',
                Sequence: 1,
                Standards: [{ Code: '1.1', Statement: 'The applicant holds a qualifying credential.', ResponseType: 'Attestation', Sequence: 1 }],
            },
        ],
        DocumentRequirements: [{ Name: 'Proof of credential', Sequence: 1 }],
    };
}

/**
 * `Sample Applicant Program` in OrgA: version `2026`, deciding committee CommitteeA, one section of
 * three standards and one document requirement. The world loader activates it: it is "the sample
 * Active version" applications are started on.
 */
function applicantProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: { Name: 'Sample Applicant Program', ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SAP' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Practice',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The applicant attests to the code of conduct.', ResponseType: 'Attestation', Sequence: 1 },
                    { Code: '1.2', Statement: 'The applicant describes their current practice.', ResponseType: 'Narrative', Sequence: 2 },
                    { Code: '1.3', Statement: 'The applicant provides proof of a qualifying degree.', ResponseType: 'Evidence', Sequence: 3 },
                ],
            },
        ],
        DocumentRequirements: [{ Name: 'Degree certificate', Sequence: 1 }],
    };
}

/** `Sample Program B Applicants` in OrgB: version `2026`, deciding committee CommitteeB, one section of two standards; activated by the loader. */
function applicantProgramBSpec(orgB: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgB.ID,
        Program: { Name: 'Sample Program B Applicants', ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SPA' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Eligibility',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The applicant holds a qualifying credential.', ResponseType: 'Attestation', Sequence: 1 },
                    { Code: '1.2', Statement: 'The applicant describes their supervised practice.', ResponseType: 'Narrative', Sequence: 2 },
                ],
            },
        ],
        DocumentRequirements: [{ Name: 'Proof of credential', Sequence: 1 }],
    };
}

/** `Sample Large Program` in OrgA: Active version `2026`, 10 sections × 15 standards = 150 standards. */
function sampleLargeProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    const sections: SectionSpec[] = [];
    for (let s = 1; s <= 10; s++) {
        const standards: StandardSpec[] = [];
        for (let n = 1; n <= 15; n++) {
            standards.push({
                Code: `${s}.${n}`,
                Statement: `Sample large standard ${s}.${n}.`,
                ResponseType: 'Attestation',
                Sequence: n,
            });
        }
        sections.push({ Number: `${s}`, Name: `Large Section ${s}`, Sequence: s, Standards: standards });
    }
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: {
            Name: 'Sample Large Program',
            ProgramType: 'Certification',
            SubjectType: 'Person',
            SubjectNoun: 'professional',
            CredentialPrefix: 'SLP',
        },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: sections,
        DocumentRequirements: [{ Name: 'Large program document', Sequence: 1 }],
    };
}

/** The program names of the evidence world (plan Task 7). */
export const EVIDENCE_PROGRAM_NAME = 'Sample Evidence Program';
/** Its requirement whose policy is `Normal`: a document must be uploaded. */
export const EVIDENCE_NORMAL_REQUIREMENT = 'Written safety policy';
/** Its requirement whose policy is `Restricted Allowed`: an attestation may stand in for the document. */
export const EVIDENCE_RESTRICTED_REQUIREMENT = 'Confidential board minutes';

/**
 * `Sample Evidence Program` in OrgA: version `2026`, deciding committee CommitteeA, one section of
 * two standards, one `Normal` and one `Restricted Allowed` document requirement; activated by the
 * loader. Evidence checks upload and attest against it.
 */
function evidenceProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: { Name: EVIDENCE_PROGRAM_NAME, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SEP' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Policies',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The practice keeps a written safety policy and reviews it every year.', ResponseType: 'Evidence', Sequence: 1 },
                    { Code: '1.2', Statement: 'The board minutes record the annual policy review.', ResponseType: 'Evidence', Sequence: 2 },
                ],
            },
        ],
        DocumentRequirements: [
            { Name: EVIDENCE_NORMAL_REQUIREMENT, Sequence: 1, SensitivityPolicy: 'Normal' },
            { Name: EVIDENCE_RESTRICTED_REQUIREMENT, Sequence: 2, SensitivityPolicy: 'Restricted Allowed' },
        ],
    };
}

/** The program the reading checks read against (plan Task 9). */
export const READING_PROGRAM_NAME = 'Sample Reading Program';
/** Its requirement that `R.1` (Prefill) and `R.2` (Locate) are bound to. */
export const READING_BOUND_REQUIREMENT = 'Safety policy';
/** Its requirement no standard is bound to. */
export const READING_UNBOUND_REQUIREMENT = 'Other record';
/** The contact of `Sample Reading Applicant`. */
export const APPLICANT_READING_EMAIL = 'applicant.reading@example.test';

/** `Sample Reading Program` in OrgA: version `2026`, one section, R.1 Prefill and R.2 Locate (bound), R.3 Manual. */
function readingProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: { Name: READING_PROGRAM_NAME, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SRP' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Safety',
                Sequence: 1,
                Standards: [
                    {
                        Code: 'R.1',
                        Statement: 'The practice keeps a written safety policy and reviews it every year.',
                        ResponseType: 'Evidence',
                        IntakeMode: 'Prefill',
                        EvidenceHint: 'The safety policy, showing how often it is reviewed.',
                        Sequence: 1,
                    },
                    {
                        Code: 'R.2',
                        Statement: 'Signed minutes of each policy review are kept.',
                        ResponseType: 'Evidence',
                        IntakeMode: 'Locate',
                        EvidenceHint: 'The record of how review minutes are kept.',
                        Sequence: 2,
                    },
                    { Code: 'R.3', Statement: 'The applicant describes how staff learn about the safety policy.', ResponseType: 'Narrative', Sequence: 3 },
                ],
            },
        ],
        DocumentRequirements: [
            { Name: READING_BOUND_REQUIREMENT, Sequence: 1, SensitivityPolicy: 'Normal' },
            { Name: READING_UNBOUND_REQUIREMENT, Sequence: 2, SensitivityPolicy: 'Normal', IsRequired: false },
        ],
    };
}

/**
 * Binds R.1 and R.2 of the reading program to `Safety policy` with one `Document Extraction` source
 * each, through the entity on the version while it is still a Draft (sources change only on a Draft
 * version, Decision 7); a source already there (by standard and requirement) is kept.
 */
async function ensureReadingSources(ctx: IntegrationCheckContext, tree: ProgramTree): Promise<void> {
    const requirement = tree.DocumentRequirements.find((r) => r.Name === READING_BOUND_REQUIREMENT);
    Assert(requirement != null, `${READING_PROGRAM_NAME} has the requirement ${READING_BOUND_REQUIREMENT}`);
    const bound = tree.Sections.flatMap((s) => s.Standards).filter((s) => s.Code === 'R.1' || s.Code === 'R.2');
    for (const standard of bound) {
        const filter = `StandardID = '${Quote(standard.ID)}' AND DocumentRequirementID = '${Quote(requirement.ID)}'`;
        if ((await FindRows<{ ID: string }>(ctx, CredentialingEntity.ResponseSource, filter, ['ID'])).length > 0) {
            continue;
        }
        const source = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingResponseSourceEntity>(CredentialingEntity.ResponseSource, ctx.User);
        source.NewRecord();
        source.StandardID = standard.ID;
        source.ProgramVersionID = tree.Version.ID;
        source.SourceType = 'Document Extraction';
        source.DocumentRequirementID = requirement.ID;
        source.Mode = 'Prefill Only';
        source.Rank = 1;
        source.Sequence = 0;
        await RequireSave(source, `the source binding ${standard.Code} to ${READING_BOUND_REQUIREMENT}`);
    }
}

/** The program the review world's applications are on (plan Task 3). */
export const REVIEW_PROGRAM_NAME = 'Sample Review Program';

/** `Sample Review Program` in OrgA: version `2026`, deciding committee CommitteeA, two sections of two standards; activated by the loader. */
function reviewProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: { Name: REVIEW_PROGRAM_NAME, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SRV' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Governance',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The practice has a written governance policy.', ResponseType: 'Narrative', Sequence: 1 },
                    { Code: '1.2', Statement: 'The board reviews the governance policy each year.', ResponseType: 'Narrative', Sequence: 2 },
                ],
            },
            {
                Number: '2',
                Name: 'Operations',
                Sequence: 2,
                Standards: [
                    { Code: '2.1', Statement: 'The practice records every client complaint.', ResponseType: 'Narrative', Sequence: 1 },
                    { Code: '2.2', Statement: 'Each complaint is answered within thirty days.', ResponseType: 'Narrative', Sequence: 2 },
                ],
            },
        ],
        DocumentRequirements: [{ Name: 'Governance policy', Sequence: 1 }],
    };
}

/** The program of the world's signing walk (review plan Task 14). */
export const ISSUANCE_PROGRAM_NAME = 'Sample Issuance Program';

/**
 * `Sample Issuance Program` in OrgA: version `2026`, deciding committee CommitteeA, executive approval
 * on, one standard. The review world carries one application of `Sample Applicant One` on it to
 * `Executive Sign-Off` with a decision `With Executive`, which signatory-a signs in the browser.
 */
function issuanceProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: { Name: ISSUANCE_PROGRAM_NAME, ProgramType: 'Recognition', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SIS' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Practice',
                Sequence: 1,
                Standards: [{ Code: '1.1', Statement: 'The practice keeps a current written safety policy.', ResponseType: 'Narrative', Sequence: 1 }],
            },
        ],
        DocumentRequirements: [],
    };
}

/** The program of the isolation gate's lifecycle (review plan Task 21, probe P23). */
export const GATE_PROGRAM_NAME = 'Sample Gate Program';
/** The gate program's own deciding committee: no world person sits on it; the probe seats its own scratch member each run. */
export const GATE_COMMITTEE_NAME = 'Sample Gate Committee';

/**
 * `Sample Gate Program` in OrgA: version `2026`, deciding committee `Sample Gate Committee`, executive
 * approval on, two sections (two standards and one). No world subject applies to it: the isolation
 * probe invites its own scratch applicant, reviewers and committee member each run and carries that
 * application through the product's operations. The one step the product cannot take on the day — the
 * committee's passive window passing — is the world's: each load closes the window of every gate
 * application at `Committee` ({@link EnsureReviewWorld}).
 */
function gateProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: { Name: GATE_PROGRAM_NAME, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SGT' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Governance',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The practice has a written governance policy.', ResponseType: 'Narrative', Sequence: 1 },
                    { Code: '1.2', Statement: 'The board reviews the governance policy each year.', ResponseType: 'Narrative', Sequence: 2 },
                ],
            },
            {
                Number: '2',
                Name: 'Operations',
                Sequence: 2,
                Standards: [{ Code: '2.1', Statement: 'The practice records every client complaint.', ResponseType: 'Narrative', Sequence: 1 }],
            },
        ],
        DocumentRequirements: [],
    };
}

/**
 * The evaluation modes of the sample review program, so the AI review has standards to read (review
 * plan Task 8): `1.1` and `2.1` AI Assisted, `1.2` AI Automated, `2.2` Human Only. Set through the
 * sanctioned mode write (`SetEvaluationMode`) after activation, as modes change on an Active version.
 */
export const REVIEW_PROGRAM_MODES: Readonly<Record<string, EvaluationMode>> = { '1.1': 'AI Assisted', '1.2': 'AI Automated', '2.1': 'AI Assisted', '2.2': 'Human Only' };

async function ensureReviewModes(ctx: IntegrationCheckContext, tree: ProgramTree): Promise<void> {
    for (const standard of tree.Sections.flatMap((s) => s.Standards)) {
        const mode = REVIEW_PROGRAM_MODES[standard.Code];
        if (mode == null || standard.EvaluationMode === mode) {
            continue;
        }
        const setMode = GetApplicantWorldWriter()?.SetEvaluationMode;
        if (setMode == null) {
            throw new Error(
                `The review program's evaluation modes are written only on the server transport: run ` +
                    `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-17 - Review isolation" first.`,
            );
        }
        await setMode(ctx, standard.ID, mode);
        standard.EvaluationMode = mode;
    }
}

/** Ensures the tree and activates its version when it is still a Draft (once; later loads find it Active). */
async function ensureActiveProgram(
    ctx: IntegrationCheckContext,
    spec: ProgramTreeSpec,
    beforeActivation?: (tree: ProgramTree) => Promise<void>,
): Promise<ProgramTree> {
    const tree = await EnsureProgramTree(ctx, spec, ctx.User);
    if (tree.Version.Status === 'Draft') {
        await beforeActivation?.(tree);
        tree.Version.Status = 'Active';
        await RequireSave(tree.Version, `activating version ${spec.Version.Label} of ${spec.Program.Name}`);
    }
    Assert(tree.Version.Status === 'Active', `${spec.Program.Name} ${spec.Version.Label} is Active (found ${tree.Version.Status})`);
    return tree;
}

/**
 * Creates (or finds) the organizations, the staff memberships, the committees, the sample program,
 * Program B and the two Active applicant programs.
 * The world's users must exist already ({@link EnsureWorldUsers}).
 */
export async function EnsureWorldData(ctx: IntegrationCheckContext): Promise<WorldData> {
    const orgA = await ensureAccreditingOrganization(ctx, ORG_A_NAME);
    const orgB = await ensureAccreditingOrganization(ctx, ORG_B_NAME);
    const staffA = await LoadUserInfo(ctx, STAFF_A_EMAIL);
    const staffB = await LoadUserInfo(ctx, STAFF_B_EMAIL);
    await ensureMembership(ctx, orgA, staffA);
    await ensureMembership(ctx, orgB, staffB);
    // OrgA's staff is staff-a and OrgB's is staff-b; any other member is a check's leftover scratch
    // staff, and every staff-addressed event fans out to all of them (world/scratch-staff.ts).
    // Server transport only, like the contact repair (the client harness only finds the world).
    if (GetApplicantWorldWriter() != null) {
        await RepairWorldMemberships(ctx, [
            { OrganizationID: orgA.ID, Label: orgA.Name, UserIDs: [staffA.ID] },
            { OrganizationID: orgB.ID, Label: orgB.Name, UserIDs: [staffB.ID] },
        ]);
    }
    const committeeA = await ensureCommittee(ctx, orgA, COMMITTEE_A_NAME);
    const committeeB = await ensureCommittee(ctx, orgB, COMMITTEE_B_NAME);
    const sampleProgram = await EnsureProgramTree(ctx, sampleProgramSpec(orgA, committeeA), ctx.User);
    const placeholderProgram = await EnsureProgramTree(ctx, PlaceholderOrganizationProgramSpec(orgA.ID), ctx.User);
    const programB = await EnsureProgramTree(ctx, programBSpec(orgB), ctx.User);
    const applicantProgram = await ensureActiveProgram(ctx, applicantProgramSpec(orgA, committeeA));
    const applicantProgramB = await ensureActiveProgram(ctx, applicantProgramBSpec(orgB, committeeB));
    const largeProgram = await ensureActiveProgram(ctx, sampleLargeProgramSpec(orgA, committeeA));
    const evidenceProgram = await ensureActiveProgram(ctx, evidenceProgramSpec(orgA, committeeA));
    const readingProgram = await ensureActiveProgram(ctx, readingProgramSpec(orgA, committeeA), (tree) => ensureReadingSources(ctx, tree));
    const reviewProgram = await ensureActiveProgram(ctx, reviewProgramSpec(orgA, committeeA));
    await ensureReviewModes(ctx, reviewProgram);
    const issuanceProgram = await ensureActiveProgram(ctx, issuanceProgramSpec(orgA, committeeA), async (tree) => {
        tree.Version.RequiresExecutiveApproval = true;
    });
    const gateCommittee = await ensureCommittee(ctx, orgA, GATE_COMMITTEE_NAME);
    const gateProgram = await ensureActiveProgram(ctx, gateProgramSpec(orgA, gateCommittee), async (tree) => {
        tree.Version.RequiresExecutiveApproval = true;
    });
    const renewalProgram = await ensureActiveProgram(ctx, RenewalWorldProgramSpec(orgA, committeeA, RENEWAL_PROGRAM_NAME, 'SRN'), async (tree) => ConfigureRenewalWorldVersion(tree));
    const lapsedProgram = await ensureActiveProgram(ctx, RenewalWorldProgramSpec(orgA, committeeA, LAPSED_PROGRAM_NAME, 'SXP'), async (tree) => ConfigureRenewalWorldVersion(tree));
    const replayProgram = await ensureActiveProgram(ctx, ReplayProgramSpec(orgA, committeeA));
    const accreditationProgram = await ensureActiveProgram(
        ctx,
        AccreditationProgramSpec(orgA, committeeA),
        (tree) => ConfigureAccreditationVersion(ctx, tree),
    );
    const bindableQuery = await EnsureWorldBindableQuery(ctx);
    return {
        OrgA: orgA,
        OrgB: orgB,
        CommitteeA: committeeA,
        CommitteeB: committeeB,
        SampleProgram: sampleProgram,
        PlaceholderProgram: placeholderProgram,
        ProgramB: programB,
        ApplicantProgram: applicantProgram,
        ApplicantProgramB: applicantProgramB,
        LargeProgram: largeProgram,
        EvidenceProgram: evidenceProgram,
        ReadingProgram: readingProgram,
        ReviewProgram: reviewProgram,
        IssuanceProgram: issuanceProgram,
        GateCommittee: gateCommittee,
        GateProgram: gateProgram,
        BindableQuery: bindableQuery,
        RenewalProgram: renewalProgram,
        LapsedProgram: lapsedProgram,
        ReplayProgram: replayProgram,
        AccreditationProgram: accreditationProgram,
    };
}

/** Finds or creates a subject contact's account: only `Credentialing Applicant`, with the Credentialing application row. */
async function ensureContactUser(ctx: IntegrationCheckContext, email: string, lastName: string): Promise<UserInfo> {
    const user = await EnsureUser(ctx, email, lastName, [APPLICANT_ROLE], 'Applicant');
    await ensureCredentialingApplication(ctx, user);
    return user;
}

/**
 * The applicant world: two subjects in OrgA (`Sample Applicant One` with two contacts, `Sample
 * Applicant Two`) and one in OrgB, each with a Draft application on its organization's Active
 * version. Written on the server transport only (`applicant-world.ts`).
 */
export async function EnsureApplicantWorld(ctx: IntegrationCheckContext, users: WorldUsers, data: WorldData): Promise<WorldApplicants> {
    const applicantA = users.ApplicantA;
    await ensureCredentialingApplication(ctx, applicantA);
    const applicantTwo = users.ApplicantTwo;
    const applicantB = await ensureContactUser(ctx, APPLICANT_B_EMAIL, 'B');
    const applicantOrgB = await ensureContactUser(ctx, APPLICANT_ORG_B_EMAIL, 'Org B');
    const inOrgA = { AccreditingOrganizationID: data.OrgA.ID, InvitedBy: users.StaffA, Program: data.ApplicantProgram };
    const inOrgB = { AccreditingOrganizationID: data.OrgB.ID, InvitedBy: users.StaffB, Program: data.ApplicantProgramB };
    const subjectOne = await EnsureWorldSubject(ctx, {
        ...inOrgA,
        DisplayName: 'Sample Applicant One',
        FirstName: 'Sample',
        LastName: 'Applicant One',
        PrimaryEmail: APPLICANT_A_EMAIL,
        Contacts: [applicantA, applicantTwo],
    });
    const subjectTwo = await EnsureWorldSubject(ctx, {
        ...inOrgA,
        DisplayName: 'Sample Applicant Two',
        FirstName: 'Sample',
        LastName: 'Applicant Two',
        PrimaryEmail: APPLICANT_B_EMAIL,
        Contacts: [applicantB, applicantTwo],
    });
    subjectTwo.LargeApplicationID = await EnsureWorldApplication(ctx, subjectTwo.ID, data.LargeProgram);
    const subjectOrgB = await EnsureWorldSubject(ctx, {
        ...inOrgB,
        DisplayName: 'Sample Applicant Org B',
        FirstName: 'Sample',
        LastName: 'Applicant Org B',
        PrimaryEmail: APPLICANT_ORG_B_EMAIL,
        Contacts: [applicantOrgB],
    });
    const applicantEvidence = await ensureContactUser(ctx, APPLICANT_EVIDENCE_EMAIL, 'Evidence');
    const subjectEvidence = await EnsureWorldSubject(ctx, {
        AccreditingOrganizationID: data.OrgA.ID,
        InvitedBy: users.StaffA,
        Program: data.EvidenceProgram,
        DisplayName: 'Sample Evidence Applicant',
        FirstName: 'Sample',
        LastName: 'Evidence Applicant',
        PrimaryEmail: APPLICANT_EVIDENCE_EMAIL,
        Contacts: [applicantEvidence],
    });
    const applicantReading = await ensureContactUser(ctx, APPLICANT_READING_EMAIL, 'Reading');
    const subjectReading = await EnsureWorldSubject(ctx, {
        AccreditingOrganizationID: data.OrgA.ID,
        InvitedBy: users.StaffA,
        Program: data.ReadingProgram,
        DisplayName: 'Sample Reading Applicant',
        FirstName: 'Sample',
        LastName: 'Reading Applicant',
        PrimaryEmail: APPLICANT_READING_EMAIL,
        Contacts: [applicantReading],
    });
    return { SubjectOne: subjectOne, SubjectTwo: subjectTwo, SubjectOrgB: subjectOrgB, SubjectEvidence: subjectEvidence, SubjectReading: subjectReading };
}

export async function LoadWorld(ctx: IntegrationCheckContext): Promise<CredentialingWorld> {
    const users = await EnsureWorldUsers(ctx);
    const data = await EnsureWorldData(ctx);
    const applicants = await EnsureApplicantWorld(ctx, users, data);
    const review = await EnsureReviewWorld(ctx, { EnsureUser, EnsureCredentialingApplication: ensureCredentialingApplication }, users, data, applicants);
    await RepairWorldContactRows(ctx, [
        { User: users.ApplicantA, AllowedSubjectIDs: [applicants.SubjectOne.ID] },
        { User: applicants.SubjectTwo.Contacts[0], AllowedSubjectIDs: [applicants.SubjectTwo.ID] },
        { User: users.ApplicantTwo, AllowedSubjectIDs: [applicants.SubjectOne.ID, applicants.SubjectTwo.ID] },
        { User: applicants.SubjectOrgB.Contacts[0], AllowedSubjectIDs: [applicants.SubjectOrgB.ID] },
        { User: applicants.SubjectEvidence.Contacts[0], AllowedSubjectIDs: [applicants.SubjectEvidence.ID] },
        { User: applicants.SubjectReading.Contacts[0], AllowedSubjectIDs: [applicants.SubjectReading.ID] },
        { User: review.ReviewerConflicted, AllowedSubjectIDs: [applicants.SubjectOne.ID] },
    ]);
    const renewals = await EnsureRenewalWorld(ctx, applicants.SubjectOne, data.RenewalProgram, data.LapsedProgram);
    const replay = await EnsureReplayWorld(ctx, data.ReplayProgram, data.OrgA);
    const accreditation = await EnsureAccreditationWorld(
        ctx,
        { EnsureUser, EnsureCredentialingApplication: ensureCredentialingApplication },
        users,
        data,
    );
    await EnsureWalkWorld(ctx, data.OrgA.ID);
    const world: CredentialingWorld = { Loaded: true, ...users, ...data, Applicants: applicants, Review: review, Renewals: renewals, Replay: replay, Accreditation: accreditation };
    SetWorld(world);
    return world;
}

export async function GetOrLoadWorld(ctx: IntegrationCheckContext): Promise<CredentialingWorld> {
    return GetWorld() ?? LoadWorld(ctx);
}
