/**
 * The add-on's own scratch fixtures. Nothing here reads or writes Credentialing's seeded world (OrgA, StaffA, the
 * sample programs) or any Caliber demo content: the checks run in an accrediting organization, committee, Caliber
 * company and personas that belong to this repo, found or created by name, and every check makes its own Caliber
 * Step, rubric, program, subject and application.
 */
import { randomUUID } from 'node:crypto';
import { DatabaseProviderBase, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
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
import type {
    mjBizAppsCaliberAssessmentSessionEntity,
    mjBizAppsCaliberInviteScopeEntity,
    mjBizAppsCaliberRubricScopeEntity,
    mjBizAppsCaliberStepEntity,
} from '@mj-biz-apps/caliber-entities';
import { CaliberConfigEngine } from '@mj-biz-apps/caliber-entities';
import {
    CreateSessionLifecycleDriver,
    CreateSessionStartDriver,
    type CallerInviteScope,
} from '@mj-biz-apps/caliber-server';
import { INTERVIEW_STANDARD_ENTITY, SEND_INTERVIEW_INVITE_ACTION } from '@mj-biz-apps/credentialing-caliber-actions';
import type { mjBizAppsCredentialingCaliberInterviewStandardEntity } from '@mj-biz-apps/credentialing-caliber-entities';
import { CREDENTIALING_REVIEW_ADVANCE_DRIVER } from '@mj-biz-apps/credentialing-caliber-server';
import type {
    mjBizAppsCommitteesCommitteeEntity,
    mjBizAppsCommitteesMembershipEntity,
    mjBizAppsCommitteesTermEntity,
} from '@mj-biz-apps/committees-entities';
import type { mjBizAppsCommonOrganizationEntity, mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    SaveStagePlanOperation,
} from '@mj-biz-apps/credentialing-core';
import { OperationWrite, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingOrganizationMembershipEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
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
const COMMON_PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const COMMITTEES_ENTITY = 'Committees: Committees';
const COMMITTEE_TYPES_ENTITY = 'Committees: Types';
const COMMITTEE_TERMS_ENTITY = 'Committees: Terms';
const COMMITTEE_MEMBERSHIPS_ENTITY = 'Committees: Memberships';
const COMMITTEE_ROLES_ENTITY = 'Committees: Roles';
const COMMITTEE_TERM_NAME = 'CRDC Caliber Term 2026';
const COMMITTEE_TERM_START = new Date('2026-01-01T00:00:00Z');
const STAFF_ROLE = 'Credentialing Staff';
const APPLICANT_ROLE = 'Credentialing Applicant';
const CALIBER_REVIEWER_ROLE = 'CaliberCompanyUser';

export const INVITE_SCOPE_ENTITY = 'Caliber: Invite Scopes';
export const ASSESSMENT_ENTITY = 'Caliber: Assessments';
export const ASSESSMENT_SESSION_ENTITY = 'Caliber: Assessment Sessions';
export const TOKEN_PATTERN = /ct=(mj_ml_[A-Za-z0-9_-]+)/;
/** The prefix every magic-link invite token carries. */
export const INVITE_TOKEN_PREFIX = 'mj_ml_';

export interface EvaluatedAssessmentRow {
    ID: string;
    Status: string;
    RubricEvaluationID: string | null;
    OverallScore: number | null;
    ReviewStatus: string | null;
}

export interface VisitInterviewStep extends InterviewStep {
    Criteria: Array<{ Key: string; Name: string }>;
}

export interface VisitInterviewProgram {
    VersionID: string;
    Section1ID: string;
    Section2ID: string;
    Standard11ID: string;
    Standard21ID: string;
    Standard22ID: string | null;
}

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

export function ExpectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

/**
 * The newest Communication Log the add-on's mailer wrote for `recipientEmail` since `since`. The mailer writes it itself
 * with the link that carries the invite token withheld (`WITHHELD_LINK_TEXT`), so the log never holds the token.
 */
export async function InvitationLog(
    ctx: IntegrationCheckContext,
    recipientEmail: string,
    since: Date,
): Promise<{ Content: string; DryRun: boolean }> {
    const rows = await FindRows<{ ID: string; MessageContent: string | null }>(
        ctx,
        'MJ: Communication Logs',
        `MessageContent LIKE '%${Quote(recipientEmail)}%' AND MessageDate >= '${since.toISOString()}'`,
        ['ID', 'MessageContent'],
        Sys(),
    );
    Assert(rows.length > 0, `MJ Communication logged the invitation for ${recipientEmail}`);
    const content = rows[rows.length - 1].MessageContent ?? '';
    return { Content: content, DryRun: content.includes('DryRun') };
}

/** Counts text columns in the Credentialing and add-on schemas that contain `needle`. */
export async function RowsContaining(ctx: IntegrationCheckContext, needle: string): Promise<number> {
    if (!(ctx.Provider instanceof DatabaseProviderBase)) {
        throw new Error('the token scan runs on a database provider');
    }
    const columns = await ctx.Provider.ExecuteSQL<{ TableSchema: string; TableName: string; ColumnName: string }>(
        `SELECT c.TABLE_SCHEMA AS TableSchema, c.TABLE_NAME AS TableName, c.COLUMN_NAME AS ColumnName
         FROM INFORMATION_SCHEMA.COLUMNS c
         JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
         WHERE c.TABLE_SCHEMA IN ('__mj_BizAppsCredentialing', '__mj_BizAppsCredentialingCaliber')
           AND c.DATA_TYPE IN ('nvarchar', 'varchar', 'ntext', 'text')`,
        undefined,
        undefined,
        Sys(),
    );
    Assert(columns.length > 0, 'the scan found text columns to search');
    const literal = `N'%${Quote(needle)}%'`;
    const counts = columns.map(
        (c) => `SELECT COUNT(*) AS Hits FROM [${c.TableSchema}].[${c.TableName}] WHERE CAST([${c.ColumnName}] AS NVARCHAR(MAX)) LIKE ${literal}`,
    );
    const rows = await ctx.Provider.ExecuteSQL<{ Hits: number }>(
        `SELECT SUM(Hits) AS Hits FROM (${counts.join(' UNION ALL ')}) x`,
        undefined,
        undefined,
        Sys(),
    );
    return rows[0]?.Hits ?? -1;
}

/** Starts a session on the invite scope exactly as Caliber's widget resolver does after redeeming the invite. */
export async function StartOnScope(
    ctx: IntegrationCheckContext,
    scopeID: string,
): Promise<mjBizAppsCaliberAssessmentSessionEntity> {
    const scope = await LoadEntity<mjBizAppsCaliberInviteScopeEntity>(ctx, INVITE_SCOPE_ENTITY, scopeID, Sys());
    Assert(scope.Status === 'Active', 'the invite scope is Active');
    const bounded: CallerInviteScope = {
        kind: 'scope',
        subjectEntityName: scope.SubjectEntityName,
        subjectId: scope.SubjectID,
        engagementId: scope.EngagementID,
        intakeSubmissionId: scope.IntakeSubmissionID,
        scopeKind: scope.Kind,
        scopeId: scope.ID,
    };
    const started = await CreateSessionStartDriver().StartSession(
        {
            protocolId: scope.StepID,
            subjectEntityName: scope.SubjectEntityName,
            subjectId: scope.SubjectID,
            recordingConsent: false,
            callerInviteScope: bounded,
            callerOrigin: { kind: 'unchecked' },
        },
        Sys(),
        ctx.Provider,
    );
    return started.session;
}

/** Closes the session, which runs Caliber's evaluation (stub scorer only), and returns the completed assessment. */
export async function CloseAndEvaluate(ctx: IntegrationCheckContext, sessionID: string): Promise<EvaluatedAssessmentRow> {
    await CreateSessionLifecycleDriver().CloseSession(sessionID, Sys(), ctx.Provider);
    return WaitFor('Caliber wrote a completed assessment', async () => {
        const rows = await FindRows<EvaluatedAssessmentRow>(
            ctx,
            ASSESSMENT_ENTITY,
            `AssessmentSessionID = '${Quote(sessionID)}'`,
            ['ID', 'Status', 'RubricEvaluationID', 'OverallScore', 'ReviewStatus'],
            Sys(),
        );
        return rows.find((r) => r.Status === 'Completed') ?? null;
    });
}

export async function WaitFor<T>(label: string, probe: () => Promise<T | null>, timeoutMs = 60_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const value = await probe();
        if (value != null) {
            return value;
        }
        Assert(Date.now() < deadline, `${label} within ${timeoutMs / 1000}s`);
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
}

/**
 * A Caliber Step configured for site-visit staff interviews: `MaxAttempts = 1`, `MaxDurationSeconds = 900`,
 * two rubric criteria on a three-level scale, stub scorer only (no `ReviewAdvance` driver override).
 */
export async function MakeVisitInterviewStep(
    ctx: IntegrationCheckContext,
    world: InterviewWorld,
): Promise<VisitInterviewStep> {
    const h = Hex();
    const system = Sys();
    const scale = await NewRecord<MJRubricScaleEntity>(ctx, 'MJ: Rubric Scales', system);
    scale.Name = `CRDC Visit Scale ${h}`;
    scale.ScaleType = 'Levels';
    scale.HigherIsBetter = true;
    scale.Status = 'Active';
    await RequireSave(scale, 'the CRDC visit rubric scale');
    for (const [label, value, sequence] of [['Not met', 0.2, 1], ['Met', 0.6, 2], ['Exceeds', 0.9, 3]] as const) {
        const level = await NewRecord<MJRubricScaleLevelEntity>(ctx, 'MJ: Rubric Scale Levels', system);
        level.ScaleID = scale.ID;
        level.Label = label;
        level.Value = value;
        level.NormalizedValue = value;
        level.Sequence = sequence;
        await RequireSave(level, `the CRDC visit rubric level ${label}`);
    }
    const rubric = await NewRecord<MJRubricEntity>(ctx, 'MJ: Rubrics', system);
    rubric.Name = `CRDC Visit Rubric ${h}`;
    rubric.Status = 'Active';
    await RequireSave(rubric, 'the CRDC visit rubric');
    const rubricScope = await NewRecord<mjBizAppsCaliberRubricScopeEntity>(ctx, 'Caliber: Rubric Scopes', system);
    rubricScope.RubricID = rubric.ID;
    rubricScope.CompanyID = world.CompanyID;
    await RequireSave(rubricScope, 'the CRDC visit rubric scope');
    const version = await NewRecord<MJRubricVersionEntity>(ctx, 'MJ: Rubric Versions', system);
    version.RubricID = rubric.ID;
    version.NotApplicablePolicy = 'ExcludeAndRedistribute';
    version.ScoreDisplayMin = 0;
    version.ScoreDisplayMax = 1;
    version.Status = 'Draft';
    await RequireSave(version, 'the CRDC visit rubric version');

    const criteriaSpecs = [
        { Key: `drills_knowledge_${h}`, Name: 'Emergency drill knowledge', Description: 'Describes recent drill procedures accurately.' },
        { Key: `escalation_path_${h}`, Name: 'Escalation path', Description: 'Identifies who is notified during an incident.' },
    ];
    for (let i = 0; i < criteriaSpecs.length; i++) {
        const spec = criteriaSpecs[i];
        const criterion = await NewRecord<MJRubricCriterionEntity>(ctx, 'MJ: Rubric Criteria', system);
        criterion.RubricVersionID = version.ID;
        criterion.Key = spec.Key;
        criterion.Name = spec.Name;
        criterion.Description = spec.Description;
        criterion.NodeType = 'Criterion';
        criterion.ScaleID = scale.ID;
        criterion.Weight = 1;
        criterion.Sequence = i + 1;
        await RequireSave(criterion, `the CRDC visit rubric criterion ${spec.Name}`);
    }
    version.Status = 'Published';
    await RequireSave(version, 'publishing the CRDC visit rubric version');

    const step = await NewRecord<mjBizAppsCaliberStepEntity>(ctx, 'Caliber: Steps', system);
    step.Name = `CRDC Site Visit Staff Interview ${h}`;
    step.Description = 'Site visit staff interview (credcal integration checks).';
    step.CompanyID = world.CompanyID;
    step.IsAbstract = false;
    step.DefaultMode = 'Assessment';
    step.RubricID = rubric.ID;
    step.IntakeMode = 'None';
    step.RecordSession = 'Off';
    step.DispositionPolicy = 'RequireHumanReview';
    step.MaxAttempts = 1;
    step.MaxDurationSeconds = 900;
    step.DriverOverrides = JSON.stringify([{ key: 'EvalModel', driver: STUB_EVAL_MODEL }]);
    await RequireSave(step, 'the CRDC visit Caliber Step');
    await CaliberConfigEngine.Instance.Config(true, system, ctx.Provider);
    return {
        StepID: step.ID,
        RubricID: rubric.ID,
        Criteria: criteriaSpecs.map((c) => ({ Key: c.Key, Name: c.Name })),
    };
}

/**
 * A two-section accreditation program with `Site Visit` enabled:
 * - Section 1 (`1.1`, Narrative) — assigned to reviewers;
 * - Section 2 (`2.1`, Narrative, mapped to `Standard21Step`; optionally `2.2`, mapped to `Standard22Step`).
 */
export async function MakeVisitInterviewProgram(
    ctx: IntegrationCheckContext,
    world: InterviewWorld,
    steps: { Standard21Step: VisitInterviewStep; Standard22Step?: VisitInterviewStep },
): Promise<VisitInterviewProgram> {
    const h = Hex();
    const program = await NewRecord<mjBizAppsCredentialingProgramEntity>(ctx, CredentialingEntity.Program, ctx.User);
    program.AccreditingOrganizationID = world.OrganizationID;
    program.Name = `CRDC Visit Program ${h}`;
    program.ProgramType = 'Accreditation';
    program.SubjectType = 'Organization';
    program.SubjectNoun = 'organization';
    program.CredentialPrefix = `CV${h.slice(0, 6).toUpperCase()}`;
    await RequireSave(program, 'the CRDC visit program');

    const version = await NewRecord<mjBizAppsCredentialingProgramVersionEntity>(ctx, CredentialingEntity.ProgramVersion, ctx.User);
    version.ProgramID = program.ID;
    version.Label = '2027';
    version.Status = 'Draft';
    version.CommitteeID = world.CommitteeID;
    await RequireSave(version, 'the CRDC visit program version');

    ExpectOk(
        await new SaveStagePlanOperation().Execute(
            {
                ProgramVersionID: version.ID,
                Stages: [{ StageCode: 'Site Visit', WindowDays: null }],
                DecisionMode: 'Passive Window',
                AIPreReviewOnSubmit: false,
            },
            { provider: ctx.Provider, user: world.Staff },
        ),
        'SaveStagePlan for visit program',
    );

    const section1 = await NewRecord<mjBizAppsCredentialingSectionEntity>(ctx, CredentialingEntity.Section, ctx.User);
    section1.ProgramVersionID = version.ID;
    section1.Number = '1';
    section1.Name = 'Governance';
    section1.Sequence = 1;
    await RequireSave(section1, 'the CRDC visit section 1');

    const section2 = await NewRecord<mjBizAppsCredentialingSectionEntity>(ctx, CredentialingEntity.Section, ctx.User);
    section2.ProgramVersionID = version.ID;
    section2.Number = '2';
    section2.Name = 'Operations';
    section2.Sequence = 2;
    await RequireSave(section2, 'the CRDC visit section 2');

    const std11 = await newStandard(ctx, section1, version.ID, {
        Code: '1.1',
        Statement: `Governance policy review (${h}).`,
        ResponseType: 'Narrative',
        Sequence: 1,
    });
    const std21 = await newStandard(ctx, section2, version.ID, {
        Code: '2.1',
        Statement: `Emergency drills are conducted across all shifts (${h}).`,
        ResponseType: 'Narrative',
        Sequence: 1,
    });
    const map21 = await NewRecord<mjBizAppsCredentialingCaliberInterviewStandardEntity>(ctx, INTERVIEW_STANDARD_ENTITY, ctx.User);
    map21.StandardID = std21.ID;
    map21.CaliberStepID = steps.Standard21Step.StepID;
    map21.InviteTTLHours = null;
    await RequireSave(map21, 'the CRDC visit interview mapping for 2.1');

    let std22ID: string | null = null;
    if (steps.Standard22Step != null) {
        const std22 = await newStandard(ctx, section2, version.ID, {
            Code: '2.2',
            Statement: `Incident handoff procedures are documented and followed (${h}).`,
            ResponseType: 'Narrative',
            Sequence: 2,
        });
        const map22 = await NewRecord<mjBizAppsCredentialingCaliberInterviewStandardEntity>(ctx, INTERVIEW_STANDARD_ENTITY, ctx.User);
        map22.StandardID = std22.ID;
        map22.CaliberStepID = steps.Standard22Step.StepID;
        map22.InviteTTLHours = null;
        await RequireSave(map22, 'the CRDC visit interview mapping for 2.2');
        std22ID = std22.ID;
    }

    const reloadedVersion = await LoadEntity<mjBizAppsCredentialingProgramVersionEntity>(
        ctx,
        CredentialingEntity.ProgramVersion,
        version.ID,
        ctx.User,
    );
    reloadedVersion.Status = 'Active';
    await RequireSave(reloadedVersion, 'activating the CRDC visit program version');

    return {
        VersionID: version.ID,
        Section1ID: section1.ID,
        Section2ID: section2.ID,
        Standard11ID: std11.ID,
        Standard21ID: std21.ID,
        Standard22ID: std22ID,
    };
}

/**
 * A new organization subject with one application on `program` in `In Review` status (all standards confirmed),
 * ready for review team creation, reviewer assignment, and advancing to `Site Visit`.
 */
export async function MakeVisitApplication(
    ctx: IntegrationCheckContext,
    program: VisitInterviewProgram,
    world: InterviewWorld,
): Promise<InterviewApplication> {
    const h = Hex();
    const applicant = await EnsureUser(ctx, `credcal.visit.app.${h}@visit.example`, 'CRDC', `Applicant ${h}`, [APPLICANT_ROLE]);
    const system = Sys();
    const standardIDs = [program.Standard11ID, program.Standard21ID];
    if (program.Standard22ID != null) {
        standardIDs.push(program.Standard22ID);
    }
    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await NewRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrganizationID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `CRDC Visit Subject ${h}`;
        subject.PrimaryEmail = `credcal.visit.org.${h}@visit.example`;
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
        app.Status = 'In Review';
        app.Kind = 'Initial';
        app.IsHistorical = false;
        app.SubmittedAt = new Date(Date.now() - 3 * DAY_MS);
        app.SubmissionDispatchedAt = new Date(Date.now() - 3 * DAY_MS);
        app.SubmittedByUserID = applicant.ID;
        app.StageEnteredAt = new Date(Date.now() - DAY_MS);
        await scope.Save(app);

        for (const standardID of standardIDs) {
            const response = await NewRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            response.ApplicationID = app.ID;
            response.SubjectID = subject.ID;
            response.StandardID = standardID;
            response.AuthorType = 'Human';
            response.ResponseText = `Confirmed answer for standard ${standardID.slice(0, 8)}.`;
            response.SelfAssessment = 'Met';
            response.Status = 'Confirmed';
            response.LastEditedByUserID = applicant.ID;
            response.ConfirmedByUserID = applicant.ID;
            response.ConfirmedAt = new Date();
            await scope.Save(response);
        }
        return { SubjectID: subject.ID, ApplicationID: app.ID };
    });
    return { SubjectID: created.SubjectID, ApplicationID: created.ApplicationID, Applicant: applicant };
}

/** Creates an active peer reviewer belonging to `world.OrganizationID`. */
export async function MakeOrgReviewer(
    ctx: IntegrationCheckContext,
    world: InterviewWorld,
    tag: string,
): Promise<UserInfo> {
    const h = Hex();
    const reviewer = await EnsureUser(ctx, `credcal.rev.${tag}.${h}@visit.example`, 'CRDC', `Reviewer ${tag} ${h}`, [
        CREDENTIALING_REVIEWER_ROLE,
    ]);
    const system = Sys();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const orgRev = await NewRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(
            ctx,
            CredentialingEntity.OrganizationReviewer,
            system,
        );
        orgRev.AccreditingOrganizationID = world.OrganizationID;
        orgRev.UserID = reviewer.ID;
        orgRev.IsActive = true;
        orgRev.InvitedByUserID = world.Staff.ID;
        await scope.Save(orgRev);
    });
    return reviewer;
}

/** Creates an active member of `world.CommitteeID` holding `Credentialing Committee`. */
export async function MakeCommitteeMember(
    ctx: IntegrationCheckContext,
    world: InterviewWorld,
    tag: string,
): Promise<UserInfo> {
    const h = Hex();
    const member = await EnsureUser(ctx, `credcal.comm.${tag}.${h}@visit.example`, 'CRDC', `Committee ${tag} ${h}`, [
        CREDENTIALING_COMMITTEE_ROLE,
    ]);
    const linked = await FindRows<{ ID: string }>(ctx, COMMON_PEOPLE_ENTITY, `LinkedUserID = '${Quote(member.ID)}'`, ['ID']);
    let personID = linked[0]?.ID;
    if (personID == null) {
        const person = await NewRecord<mjBizAppsCommonPersonEntity>(ctx, COMMON_PEOPLE_ENTITY, ctx.User);
        person.FirstName = member.FirstName ?? 'CRDC';
        person.LastName = member.LastName ?? 'Committee';
        person.Email = member.Email;
        person.LinkedUserID = member.ID;
        await RequireSave(person, `the person of ${member.Email}`);
        personID = person.ID;
    }

    const terms = await FindRows<{ ID: string }>(
        ctx,
        COMMITTEE_TERMS_ENTITY,
        `ParentID = '${Quote(world.CommitteeID)}' AND Status = 'Active'`,
        ['ID'],
    );
    let termID = terms[0]?.ID;
    if (termID == null) {
        const term = await NewRecord<mjBizAppsCommitteesTermEntity>(ctx, COMMITTEE_TERMS_ENTITY, ctx.User);
        term.ParentID = world.CommitteeID;
        term.Name = COMMITTEE_TERM_NAME;
        term.StartedAt = COMMITTEE_TERM_START;
        term.Status = 'Active';
        await RequireSave(term, 'the CRDC committee term');
        termID = term.ID;
    }

    const roles = await FindRows<{ ID: string }>(ctx, COMMITTEE_ROLES_ENTITY, `Name = 'Member'`, ['ID']);
    Assert(roles.length === 1, `expected the Committees seed role 'Member', found ${roles.length}`);
    const membership = await NewRecord<mjBizAppsCommitteesMembershipEntity>(ctx, COMMITTEE_MEMBERSHIPS_ENTITY, ctx.User);
    membership.PersonID = personID;
    membership.RoleID = roles[0].ID;
    membership.TermID = termID;
    membership.StartDate = COMMITTEE_TERM_START;
    membership.Status = 'Active';
    await RequireSave(membership, `the CRDC committee membership of ${member.Email}`);
    return member;
}
