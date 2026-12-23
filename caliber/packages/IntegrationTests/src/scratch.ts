/**
 * The add-on's own scratch fixtures. Nothing here reads or writes Credentialing's seeded world (OrgA, StaffA, the
 * sample programs) or any Caliber demo content: the checks run in an accrediting organization, committee, Caliber
 * company and personas that belong to this repo, found or created by name, and every check makes its own Caliber
 * Step, rubric, program, subject and application.
 */
import { randomUUID } from 'node:crypto';
import type { UserInfo } from '@memberjunction/core';
import type {
    MJCompanyEntity,
    MJEmployeeEntity,
    MJRubricCriterionEntity,
    MJRubricEntity,
    MJRubricScaleEntity,
    MJRubricScaleLevelEntity,
    MJRubricVersionEntity,
    MJUserEntity,
} from '@memberjunction/core-entities';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCaliberRubricScopeEntity, mjBizAppsCaliberStepEntity } from '@mj-biz-apps/caliber-entities';
import { CaliberConfigEngine } from '@mj-biz-apps/caliber-entities';
import { INTERVIEW_STANDARD_ENTITY, SEND_INTERVIEW_INVITE_ACTION } from '@mj-biz-apps/credentialing-caliber-actions';
import type { mjBizAppsCredentialingCaliberInterviewStandardEntity } from '@mj-biz-apps/credentialing-caliber-entities';
import { CREDENTIALING_REVIEW_ADVANCE_DRIVER } from '@mj-biz-apps/credentialing-caliber-server';
import type { mjBizAppsCommitteesCommitteeEntity } from '@mj-biz-apps/committees-entities';
import type { mjBizAppsCommonOrganizationEntity } from '@mj-biz-apps/common-entities';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { OperationWrite, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingOrganizationMembershipEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingSectionEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { STUB_EVAL_MODEL } from './StubEvalModel.js';
import { EnsureUser, FindRows, LoadEntity, LoadUserInfo, NewRecord, Quote, RequireSave } from './wire.js';

const COMMON_ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';
const COMMITTEES_ENTITY = 'Committees: Committees';
const COMMITTEE_TYPES_ENTITY = 'Committees: Types';
const STAFF_ROLE = 'Credentialing Staff';
const APPLICANT_ROLE = 'Credentialing Applicant';
const CALIBER_REVIEWER_ROLE = 'CaliberCompanyUser';

const ORGANIZATION_NAME = 'CRDC Caliber Interview Organization';
const COMMITTEE_NAME = 'CRDC Caliber Interview Committee';
const COMPANY_NAME = 'CRDC Caliber Interview Company';
const DAY_MS = 86_400_000;

/** The add-on's fixed scratch personas and the organization, committee and Caliber company they work in. */
export interface InterviewWorld {
    OrganizationID: string;
    CommitteeID: string;
    CompanyID: string;
    Staff: UserInfo;
    /** A Caliber reviewer: `CaliberCompanyUser`, an employee of the scratch company. */
    Reviewer: UserInfo;
}

/** One check's Caliber Step and the core rubric it scores against. */
export interface InterviewStep {
    StepID: string;
    RubricID: string;
}

/** One check's program: an Assessment standard of the given timing, mapped to the Step. */
export interface InterviewProgram {
    VersionID: string;
    NarrativeStandardID: string;
    AssessmentStandardID: string;
    AssessmentCode: string;
    HookID: string | null;
}

/** One check's application. */
export interface InterviewApplication {
    SubjectID: string;
    ApplicationID: string;
    Applicant: UserInfo;
}

export function Hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

export function Sys(): UserInfo {
    return SystemUser.Get('credcal checks');
}

/** Finds or creates the add-on's organization, committee, Caliber company and personas. Idempotent. */
export async function EnsureInterviewWorld(ctx: IntegrationCheckContext): Promise<InterviewWorld> {
    const organization = await ensureOrganization(ctx);
    const committeeID = await ensureCommittee(ctx, organization.OrganizationID);
    const staff = await EnsureUser(ctx, 'credcal.staff@example.test', 'CRDC', 'Staff', [STAFF_ROLE]);
    await ensureOrganizationMembership(ctx, organization.ID, staff);
    const companyID = await ensureCompany(ctx);
    const reviewer = await EnsureUser(ctx, 'credcal.reviewer@example.test', 'CRDC', 'Reviewer', [CALIBER_REVIEWER_ROLE]);
    await ensureEmployee(ctx, reviewer, companyID);
    return {
        OrganizationID: organization.ID,
        CommitteeID: committeeID,
        CompanyID: companyID,
        Staff: staff,
        Reviewer: await LoadUserInfo(ctx, reviewer.Email),
    };
}

async function ensureOrganization(ctx: IntegrationCheckContext): Promise<{ ID: string; OrganizationID: string }> {
    const filter = `Name = '${Quote(ORGANIZATION_NAME)}'`;
    const accrediting = await FindRows<{ ID: string; OrganizationID: string }>(ctx, CredentialingEntity.AccreditingOrganization, filter, ['ID', 'OrganizationID']);
    if (accrediting.length > 0) {
        return accrediting[0];
    }
    const commonRows = await FindRows<{ ID: string }>(ctx, COMMON_ORGANIZATIONS_ENTITY, filter, ['ID']);
    let commonID = commonRows[0]?.ID;
    if (commonID == null) {
        const common = await NewRecord<mjBizAppsCommonOrganizationEntity>(ctx, COMMON_ORGANIZATIONS_ENTITY, ctx.User);
        common.Name = ORGANIZATION_NAME;
        await RequireSave(common, 'the CRDC common organization');
        commonID = common.ID;
    }
    const created = await NewRecord<mjBizAppsCredentialingAccreditingOrganizationEntity>(ctx, CredentialingEntity.AccreditingOrganization, ctx.User);
    created.Name = ORGANIZATION_NAME;
    created.OrganizationID = commonID;
    await RequireSave(created, 'the CRDC accrediting organization');
    return { ID: created.ID, OrganizationID: commonID };
}

async function ensureCommittee(ctx: IntegrationCheckContext, commonOrganizationID: string): Promise<string> {
    const found = await FindRows<{ ID: string }>(ctx, COMMITTEES_ENTITY, `Name = '${Quote(COMMITTEE_NAME)}'`, ['ID']);
    if (found.length > 0) {
        return found[0].ID;
    }
    const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = 'Standing Committee'`, ['ID']);
    Assert(types.length === 1, `expected the Committees seed type 'Standing Committee', found ${types.length}`);
    const committee = await NewRecord<mjBizAppsCommitteesCommitteeEntity>(ctx, COMMITTEES_ENTITY, ctx.User);
    committee.Name = COMMITTEE_NAME;
    committee.TypeID = types[0].ID;
    committee.OrganizationID = commonOrganizationID;
    await RequireSave(committee, 'the CRDC committee');
    return committee.ID;
}

async function ensureOrganizationMembership(ctx: IntegrationCheckContext, organizationID: string, user: UserInfo): Promise<void> {
    const filter = `AccreditingOrganizationID = '${Quote(organizationID)}' AND UserID = '${Quote(user.ID)}'`;
    if ((await FindRows<{ ID: string }>(ctx, CredentialingEntity.OrganizationMembership, filter, ['ID'])).length > 0) {
        return;
    }
    const membership = await NewRecord<mjBizAppsCredentialingOrganizationMembershipEntity>(ctx, CredentialingEntity.OrganizationMembership, ctx.User);
    membership.AccreditingOrganizationID = organizationID;
    membership.UserID = user.ID;
    await RequireSave(membership, `the CRDC membership of ${user.Email}`);
}

async function ensureCompany(ctx: IntegrationCheckContext): Promise<string> {
    const found = await FindRows<{ ID: string }>(ctx, 'MJ: Companies', `Name = '${Quote(COMPANY_NAME)}'`, ['ID']);
    if (found.length > 0) {
        return found[0].ID;
    }
    const company = await NewRecord<MJCompanyEntity>(ctx, 'MJ: Companies', ctx.User);
    company.Name = COMPANY_NAME;
    company.Description = 'Caliber tenant for the Credentialing Caliber integration checks.';
    await RequireSave(company, 'the CRDC Caliber company');
    return company.ID;
}

/** Makes `user` an employee of `companyID`: Caliber's company row filters admit a reviewer through it. */
async function ensureEmployee(ctx: IntegrationCheckContext, user: UserInfo, companyID: string): Promise<void> {
    const users = await FindRows<{ ID: string; EmployeeID: string | null }>(ctx, 'MJ: Users', `ID = '${Quote(user.ID)}'`, ['ID', 'EmployeeID']);
    if (users[0]?.EmployeeID != null) {
        return;
    }
    const employee = await NewRecord<MJEmployeeEntity>(ctx, 'MJ: Employees', ctx.User);
    employee.FirstName = user.FirstName ?? 'CRDC';
    employee.LastName = user.LastName ?? 'Reviewer';
    employee.Email = user.Email;
    employee.CompanyID = companyID;
    employee.Active = true;
    await RequireSave(employee, `the employee record of ${user.Email}`);
    const row = await LoadEntity<MJUserEntity>(ctx, 'MJ: Users', user.ID);
    row.EmployeeID = employee.ID;
    await RequireSave(row, `linking ${user.Email} to its employee record`);
}

/**
 * A new Caliber Step scored on a new published core rubric (one criterion, three levels), in the scratch company,
 * with human review required, no recording and no intake, whose `DriverOverrides` select the stub scorer and the
 * Credentialing review driver.
 */
export async function MakeInterviewStep(ctx: IntegrationCheckContext, world: InterviewWorld): Promise<InterviewStep> {
    const h = Hex();
    const system = Sys();
    const scale = await NewRecord<MJRubricScaleEntity>(ctx, 'MJ: Rubric Scales', system);
    scale.Name = `CRDC Interview Scale ${h}`;
    scale.ScaleType = 'Levels';
    scale.HigherIsBetter = true;
    scale.Status = 'Active';
    await RequireSave(scale, 'the CRDC rubric scale');
    for (const [label, value, sequence] of [['Not met', 0.2, 1], ['Met', 0.6, 2], ['Exceeds', 0.9, 3]] as const) {
        const level = await NewRecord<MJRubricScaleLevelEntity>(ctx, 'MJ: Rubric Scale Levels', system);
        level.ScaleID = scale.ID;
        level.Label = label;
        level.Value = value;
        level.NormalizedValue = value;
        level.Sequence = sequence;
        await RequireSave(level, `the CRDC rubric level ${label}`);
    }
    const rubric = await NewRecord<MJRubricEntity>(ctx, 'MJ: Rubrics', system);
    rubric.Name = `CRDC Interview Rubric ${h}`;
    rubric.Status = 'Active';
    await RequireSave(rubric, 'the CRDC rubric');
    // Caliber admits a scope only before the rubric's first version (a rubric with versions may be another app's).
    const rubricScope = await NewRecord<mjBizAppsCaliberRubricScopeEntity>(ctx, 'Caliber: Rubric Scopes', system);
    rubricScope.RubricID = rubric.ID;
    rubricScope.CompanyID = world.CompanyID;
    await RequireSave(rubricScope, 'the CRDC rubric scope');
    const version = await NewRecord<MJRubricVersionEntity>(ctx, 'MJ: Rubric Versions', system);
    version.RubricID = rubric.ID;
    version.NotApplicablePolicy = 'ExcludeAndRedistribute';
    version.ScoreDisplayMin = 0;
    version.ScoreDisplayMax = 1;
    version.Status = 'Draft';
    await RequireSave(version, 'the CRDC rubric version');
    const criterion = await NewRecord<MJRubricCriterionEntity>(ctx, 'MJ: Rubric Criteria', system);
    criterion.RubricVersionID = version.ID;
    criterion.Key = `case_defense_${h}`;
    criterion.Name = 'Case defense';
    criterion.Description = 'Defends the submitted case under questioning.';
    criterion.NodeType = 'Criterion';
    criterion.ScaleID = scale.ID;
    criterion.Weight = 1;
    criterion.Sequence = 1;
    await RequireSave(criterion, 'the CRDC rubric criterion');
    version.Status = 'Published';
    await RequireSave(version, 'publishing the CRDC rubric version');


    const step = await NewRecord<mjBizAppsCaliberStepEntity>(ctx, 'Caliber: Steps', system);
    step.Name = `CRDC Credentialing Interview ${h}`;
    step.Description = 'Credentialing assessment interview (credcal integration checks).';
    step.CompanyID = world.CompanyID;
    step.IsAbstract = false;
    step.DefaultMode = 'Assessment';
    step.RubricID = rubric.ID;
    step.IntakeMode = 'None';
    step.RecordSession = 'Off';
    step.DispositionPolicy = 'RequireHumanReview';
    step.DriverOverrides = JSON.stringify([
        { key: 'EvalModel', driver: STUB_EVAL_MODEL },
        { key: 'ReviewAdvance', driver: CREDENTIALING_REVIEW_ADVANCE_DRIVER },
    ]);
    await RequireSave(step, 'the CRDC Caliber Step');
    await CaliberConfigEngine.Instance.Config(true, system, ctx.Provider);
    return { StepID: step.ID, RubricID: rubric.ID };
}

/**
 * A new program (one section: a confirmed narrative standard and one Assessment standard of `timing`, passing score
 * 0.7) on the scratch committee, the Assessment standard mapped to `step`, optionally with the add-on's hook target
 * bound `On Enter` on `In Review`, activated.
 */
export async function MakeInterviewProgram(
    ctx: IntegrationCheckContext,
    world: InterviewWorld,
    step: InterviewStep,
    opts: { Timing: 'Before Submission' | 'During Review'; BindHook: boolean },
): Promise<InterviewProgram> {
    const h = Hex();
    const program = await NewRecord<mjBizAppsCredentialingProgramEntity>(ctx, CredentialingEntity.Program, ctx.User);
    program.AccreditingOrganizationID = world.OrganizationID;
    program.Name = `CRDC Interview Program ${h}`;
    program.ProgramType = 'Certification';
    program.SubjectType = 'Organization';
    program.SubjectNoun = 'organization';
    program.CredentialPrefix = `CC${h.slice(0, 6).toUpperCase()}`;
    await RequireSave(program, 'the CRDC program');
    const version = await NewRecord<mjBizAppsCredentialingProgramVersionEntity>(ctx, CredentialingEntity.ProgramVersion, ctx.User);
    version.ProgramID = program.ID;
    version.Label = '2027';
    version.Status = 'Draft';
    version.CommitteeID = world.CommitteeID;
    await RequireSave(version, 'the CRDC program version');
    const section = await NewRecord<mjBizAppsCredentialingSectionEntity>(ctx, CredentialingEntity.Section, ctx.User);
    section.ProgramVersionID = version.ID;
    section.Number = '1';
    section.Name = 'Practice';
    section.Sequence = 1;
    await RequireSave(section, 'the CRDC section');
    const narrative = await newStandard(ctx, section, version.ID, { Code: '1.1', Statement: `CRDC narrative 1.1 (${h}).`, ResponseType: 'Narrative', Sequence: 1 });
    const assessment = await newStandard(ctx, section, version.ID, {
        Code: '1.2',
        Statement: `Defend your practice in a structured interview (${h}).`,
        ResponseType: 'Assessment',
        Sequence: 2,
        Timing: opts.Timing,
    });

    const mapping = await NewRecord<mjBizAppsCredentialingCaliberInterviewStandardEntity>(ctx, INTERVIEW_STANDARD_ENTITY, ctx.User);
    mapping.StandardID = assessment.ID;
    mapping.CaliberStepID = step.StepID;
    mapping.InviteTTLHours = 72;
    await RequireSave(mapping, 'the CRDC interview standard mapping');

    const hookID = opts.BindHook ? await bindHook(ctx, version.ID, h) : null;
    version.RequiresScreening = false;
    version.RequiresExecutiveApproval = false;
    version.Status = 'Active';
    await RequireSave(version, 'activating the CRDC program version');
    return { VersionID: version.ID, NarrativeStandardID: narrative.ID, AssessmentStandardID: assessment.ID, AssessmentCode: '1.2', HookID: hookID };
}

async function newStandard(
    ctx: IntegrationCheckContext,
    section: mjBizAppsCredentialingSectionEntity,
    versionID: string,
    spec: { Code: string; Statement: string; ResponseType: mjBizAppsCredentialingStandardEntity['ResponseType']; Sequence: number; Timing?: 'Before Submission' | 'During Review' },
): Promise<mjBizAppsCredentialingStandardEntity> {
    const standard = await NewRecord<mjBizAppsCredentialingStandardEntity>(ctx, CredentialingEntity.Standard, ctx.User);
    standard.SectionID = section.ID;
    standard.ProgramVersionID = versionID;
    standard.Code = spec.Code;
    standard.Statement = spec.Statement;
    standard.ResponseType = spec.ResponseType;
    standard.Sequence = spec.Sequence;
    if (spec.Timing != null) {
        standard.AssessmentTiming = spec.Timing;
        standard.PassingScore = 0.7;
    }
    await RequireSave(standard, `the CRDC standard ${spec.Code}`);
    return standard;
}

async function bindHook(ctx: IntegrationCheckContext, versionID: string, h: string): Promise<string> {
    const actions = await FindRows<{ ID: string }>(ctx, 'MJ: Actions', `Name = '${Quote(SEND_INTERVIEW_INVITE_ACTION)}'`, ['ID']);
    Assert(actions.length === 1, `the '${SEND_INTERVIEW_INVITE_ACTION}' Action metadata exists`);
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const hook = await NewRecord<mjBizAppsCredentialingProgramVersionHookEntity>(ctx, CredentialingEntity.ProgramVersionHook, ctx.User);
        hook.ProgramVersionID = versionID;
        hook.Name = `Caliber interview ${h}`;
        hook.HookPoint = 'On Enter';
        hook.StageCode = 'In Review';
        hook.TargetKind = 'Action';
        hook.ActionID = actions[0].ID;
        hook.IsBlocking = false;
        hook.Sequence = 1;
        await scope.Save(hook);
        return hook.ID;
    });
}

/**
 * A new organization subject with one application on `program` in `status` (narrative standard confirmed, the
 * assessment standard empty), its applicant the subject's primary contact. Written as the system user inside an
 * operation write, the way Credentialing's own operations write them.
 */
export async function MakeInterviewApplication(
    ctx: IntegrationCheckContext,
    program: InterviewProgram,
    world: InterviewWorld,
    opts: { Status: 'Draft' | 'In Review'; IsHistorical: boolean },
): Promise<InterviewApplication> {
    const h = Hex();
    const applicant = await EnsureUser(ctx, `credcal.app.${h}@example.test`, 'CRDC', `Applicant ${h}`, [APPLICANT_ROLE]);
    const system = Sys();
    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await NewRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrganizationID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `CRDC Subject ${h}`;
        subject.PrimaryEmail = `credcal.org.${h}@example.test`;
        subject.Status = 'Active';
        await scope.Save(subject);

        const contact = await NewRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = system.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await NewRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = program.VersionID;
        app.Status = opts.Status;
        app.Kind = 'Initial';
        app.IsHistorical = opts.IsHistorical;
        if (opts.Status !== 'Draft') {
            app.SubmittedAt = new Date(Date.now() - 3 * DAY_MS);
            app.SubmissionDispatchedAt = new Date(Date.now() - 3 * DAY_MS);
            app.SubmittedByUserID = applicant.ID;
            app.StageEnteredAt = new Date(Date.now() - DAY_MS);
        }
        await scope.Save(app);

        for (const [standardID, narrativeText] of [[program.NarrativeStandardID, 'Confirmed answer for 1.1.'], [program.AssessmentStandardID, null]] as const) {
            const response = await NewRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            response.ApplicationID = app.ID;
            response.SubjectID = subject.ID;
            response.StandardID = standardID;
            response.AuthorType = 'Human';
            if (narrativeText != null) {
                response.ResponseText = narrativeText;
                response.SelfAssessment = 'Met';
                response.Status = 'Confirmed';
                response.LastEditedByUserID = applicant.ID;
                response.ConfirmedByUserID = applicant.ID;
                response.ConfirmedAt = new Date();
            } else {
                response.Status = 'Empty';
            }
            await scope.Save(response);
        }
        return { SubjectID: subject.ID, ApplicationID: app.ID };
    });
    return { SubjectID: created.SubjectID, ApplicationID: created.ApplicationID, Applicant: applicant };
}

/** A `Running` hook run of `hookID` for the application: what `Credentialing: Start Hooks` writes before it dispatches the target. */
export async function MakeRunningHookRun(ctx: IntegrationCheckContext, hookID: string, app: InterviewApplication): Promise<string> {
    const system = Sys();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const run = await NewRecord<mjBizAppsCredentialingHookRunEntity>(ctx, CredentialingEntity.HookRun, system);
        run.ProgramVersionHookID = hookID;
        run.SubjectID = app.SubjectID;
        run.ApplicationID = app.ApplicationID;
        run.TriggerKey = `credcal:${randomUUID()}`;
        run.Status = 'Running';
        run.StartedAt = new Date();
        await scope.Save(run);
        return run.ID;
    });
}
