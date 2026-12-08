/**
 * `cred-intake` — server-transport checks for layering plan Task 29 (`CRD-41 - Intake`):
 * `Credentialing: Create Application From Intake`, `IntakeApplication.Create`, `AuthoringLock.ForPartyPerson`,
 * duplicate automation delivery idempotency, Disqualified skipping/refusal, Subject reuse by party Person,
 * DisplayName collision disambiguation, concurrent delivery serialization, and post-commit invitation delivery.
 */
import { randomUUID } from 'node:crypto';
import type { ActionParam, ActionResult } from '@memberjunction/actions-base';
import { ActionEngineServer } from '@memberjunction/actions';
import { DatabaseProviderBase, UserInfo, type BaseEntity, type IMetadataProvider } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    drainAutomationOutbox,
    FormAuthoringEngine,
    FormPublishingEngine,
    FormSubmissionEngine,
} from '@mj-biz-apps/forms-core-entities-server';
import type {
    mjBizAppsFormsFormDistributionEntity,
    mjBizAppsFormsFormPageEntity,
    mjBizAppsFormsFormResponseEntity,
    mjBizAppsFormsFormScreenEntity,
} from '@mj-biz-apps/forms-entities';
import {
    CREDENTIALING_APPLICANT_ROLE,
    CredentialingEntity,
    GetApplicationWorkspaceOperation,
    GetMySubjectsOperation,
    OPERATION_REFUSED,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    IntakeApplication,
    OperationWrite,
    SystemUser,
    type InvitationIssuer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CountRows, FindRows, LoadUserInfo, Quote, RequireSave } from '../wire.js';
import { GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';

const FORMS_AUTOMATION_EMAIL = 'forms-automation@localhost.invalid';
const ACTION_CREATE_FROM_INTAKE = 'Credentialing: Create Application From Intake';
const ACTION_UPSERT_PERSON = 'Forms: Upsert Respondent Person';
const ACTION_SEND_INTAKE_INVITATION = 'Credentialing: Send Intake Invitation';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-intake checks');
}

async function formsRunner(ctx: IntegrationCheckContext): Promise<UserInfo> {
    return LoadUserInfo(ctx, FORMS_AUTOMATION_EMAIL);
}

async function newRecord<T extends BaseEntity>(
    ctx: IntegrationCheckContext,
    entityName: string,
    user: UserInfo = sys(),
    provider: IMetadataProvider = ctx.Provider,
): Promise<T> {
    const entity = await provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

async function runAction(
    ctx: IntegrationCheckContext,
    actionName: string,
    caller: UserInfo,
    input: Record<string, unknown>,
    provider: IMetadataProvider = ctx.Provider,
): Promise<ActionResult> {
    await ActionEngineServer.Instance.Config(false, sys(), provider);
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
        Provider: provider,
    });
}

function outputParam(result: ActionResult, name: string): unknown {
    return (result.Params ?? []).find((p) => p.Name.toLowerCase() === name.toLowerCase())?.Value;
}

async function createActiveIntakeProgram(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    intakeFormID: string,
): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Intake Program ${h}`,
                ProgramType: 'Certification',
                SubjectType: 'Person',
                SubjectNoun: 'practitioner',
                CredentialPrefix: `IN${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: world.CommitteeA.ID,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Eligibility',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Intake check standard (${h}).`,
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
    tree.Version.IntakeFormID = intakeFormID;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating scratch intake ProgramVersion');
    return tree;
}

async function buildPublishedIntakeForm(
    ctx: IntegrationCheckContext,
    ownerUser: UserInfo,
): Promise<{
    Form: { ID: string };
    Version: { ID: string };
    Distribution: { ID: string; Slug: string };
    NameQuestionID: string;
    EmailQuestionID: string;
    EligibleQuestionID: string;
    YesOptionValue: string;
    NoOptionValue: string;
}> {
    const h = hex();
    const system = sys();
    Assert(ctx.Provider instanceof DatabaseProviderBase, 'DatabaseProviderBase required for Forms authoring');
    const dbProvider = ctx.Provider as DatabaseProviderBase;

    const built = await FormAuthoringEngine.Instance.BuildFromBlueprint(
        {
            name: `Intake Eligibility Form ${h}`,
            onSubmitMode: 'Configured',
            pages: [
                {
                    title: 'Eligibility & Contact',
                    questions: [
                        { type: 'ShortText', prompt: 'Full Name', isRequired: true },
                        { type: 'Email', prompt: 'Email', isRequired: true },
                        {
                            type: 'SingleChoice',
                            prompt: 'Do you hold an active license?',
                            isRequired: true,
                            options: [
                                { label: 'Yes', value: 'yes' },
                                { label: 'No', value: 'no' },
                            ],
                        },
                    ],
                },
            ],
            automations: [
                { actionName: ACTION_UPSERT_PERSON, trigger: 'OnComplete', executionMode: 'Sync', continueOnError: false },
                { actionName: ACTION_CREATE_FROM_INTAKE, trigger: 'OnComplete', executionMode: 'Sync', continueOnError: false },
            ],
        },
        dbProvider,
        system,
        { ownerUserId: ownerUser.ID },
    );

    const pages = await FindRows<mjBizAppsFormsFormPageEntity>(
        ctx,
        'MJ_BizApps_Forms: Form Pages',
        `FormID = '${Quote(built.formId)}'`,
        ['ID'],
    );
    AssertEqual(pages.length, 1, 'intake form has one page');
    const pageEntity = await dbProvider.GetEntityObject<mjBizAppsFormsFormPageEntity>('MJ_BizApps_Forms: Form Pages', system);
    Assert(await pageEntity.Load(pages[0].ID), 'loads intake page entity');

    const questions = await FindRows<{ ID: string; Prompt: string }>(
        ctx,
        'MJ_BizApps_Forms: Form Questions',
        `FormID = '${Quote(built.formId)}'`,
        ['ID', 'Prompt'],
    );
    const qName = questions.find((q) => q.Prompt === 'Full Name');
    const qEmail = questions.find((q) => q.Prompt === 'Email');
    const qEligible = questions.find((q) => q.Prompt === 'Do you hold an active license?');
    Assert(qName != null && qEmail != null && qEligible != null, 'intake form questions created');

    const completeScreen = await newRecord<mjBizAppsFormsFormScreenEntity>(ctx, 'MJ_BizApps_Forms: Form Screens', system);
    completeScreen.FormID = built.formId;
    completeScreen.ScreenType = 'Ending';
    completeScreen.Title = 'Thank you';
    completeScreen.Body = 'Your draft application is ready.';
    completeScreen.IsDefault = true;
    completeScreen.IsDisqualification = false;
    completeScreen.DisplayOrder = 1;
    await RequireSave(completeScreen, 'default ending screen');

    const dqScreen = await newRecord<mjBizAppsFormsFormScreenEntity>(ctx, 'MJ_BizApps_Forms: Form Screens', system);
    dqScreen.FormID = built.formId;
    dqScreen.ScreenType = 'Ending';
    dqScreen.Title = 'Not eligible';
    dqScreen.Body = 'An active license is required.';
    dqScreen.IsDefault = false;
    dqScreen.IsDisqualification = true;
    dqScreen.DisplayOrder = 2;
    await RequireSave(dqScreen, 'disqualifying ending screen');

    pageEntity.ConditionalRule = JSON.stringify({
        jump: [
            {
                when: { all: [{ questionId: qEligible.ID, op: 'equals', value: 'no' }] },
                target: { kind: 'ending', id: dqScreen.ID },
            },
        ],
    });
    await RequireSave(pageEntity, 'page disqualification jump rule');

    const published = await FormPublishingEngine.Instance.Publish(built.formId, dbProvider, system);

    const slug = `intake-test-${h}`;
    const dist = await newRecord<mjBizAppsFormsFormDistributionEntity>(ctx, 'MJ_BizApps_Forms: Form Distributions', system);
    dist.FormID = built.formId;
    dist.Name = slug;
    dist.Slug = slug;
    dist.ChannelType = 'PublicLink';
    dist.Status = 'Active';
    dist.IsActive = true;
    await RequireSave(dist, 'form distribution');

    return {
        Form: { ID: built.formId },
        Version: { ID: published.formVersionId },
        Distribution: { ID: dist.ID, Slug: slug },
        NameQuestionID: qName.ID,
        EmailQuestionID: qEmail.ID,
        EligibleQuestionID: qEligible.ID,
        YesOptionValue: 'yes',
        NoOptionValue: 'no',
    };
}

function respondentFor(provider: DatabaseProviderBase, distributionID: string, system: UserInfo): UserInfo {
    const role = provider.Roles.find((r) => r.Name === 'Form Respondent');
    Assert(role != null, 'Form Respondent role exists in metadata');
    const user = new UserInfo(provider, {
        ...system,
        _UserRoles: undefined,
        UserRoles: [{ UserID: system.ID, RoleID: role.ID, RoleName: role.Name }],
    });
    user.MagicLinkScope = { ResourceID: distributionID };
    user.IsMagicLinkAnonymous = true;
    return user;
}

async function createCompleteResponseWithPerson(
    ctx: IntegrationCheckContext,
    formID: string,
    formVersionID: string,
    email: string,
    firstName: string,
    lastName: string,
): Promise<{ Response: mjBizAppsFormsFormResponseEntity; Person: mjBizAppsCommonPersonEntity }> {
    const system = sys();
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, 'MJ_BizApps_Common: People', system);
    person.FirstName = firstName;
    person.LastName = lastName;
    person.Email = email;
    person.Status = 'Active';
    await RequireSave(person, 'respondent person');

    const resp = await newRecord<mjBizAppsFormsFormResponseEntity>(ctx, 'MJ_BizApps_Forms: Form Responses', system);
    resp.FormID = formID;
    resp.FormVersionID = formVersionID;
    resp.Status = 'Complete';
    resp.SubmittedAt = new Date();
    resp.RespondentPersonID = person.ID;
    await RequireSave(resp, 'complete form response');

    return { Response: resp, Person: person };
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-intake.1',
        Name: 'running the action twice for one response creates one application',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const runner = await formsRunner(ctx);
            const built = await buildPublishedIntakeForm(ctx, world.StaffA);
            const tree = await createActiveIntakeProgram(ctx, world, built.Form.ID);
            const h = hex();
            const email = `intake.dup.${h}@example.test`;
            const { Response } = await createCompleteResponseWithPerson(
                ctx,
                built.Form.ID,
                built.Version.ID,
                email,
                'Casey',
                `Morgan${h}`,
            );

            const first = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: Response.ID,
                FormID: built.Form.ID,
            });
            Assert(first.Success, `first CreateApplicationFromIntake succeeds: ${first.Message ?? ''}`);
            const appID1 = String(outputParam(first, 'ApplicationID') ?? '');
            Assert(appID1.length > 0, 'first call outputs ApplicationID');
            AssertEqual(outputParam(first, 'Created'), true, 'first call outputs Created = true');

            const second = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: Response.ID,
                FormID: built.Form.ID,
            });
            Assert(second.Success, `second CreateApplicationFromIntake succeeds: ${second.Message ?? ''}`);
            AssertEqual(outputParam(second, 'ApplicationID'), appID1, 'second call returns same ApplicationID');
            AssertEqual(outputParam(second, 'Created'), false, 'second call outputs Created = false');

            AssertEqual(
                await CountRows(ctx, CredentialingEntity.Application, `IntakeFormResponseID = '${Quote(Response.ID)}'`),
                1,
                'exactly one Application row for the FormResponseID',
            );
            const apps = await FindRows<mjBizAppsCredentialingApplicationEntity>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(appID1)}'`,
                ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'Kind', 'IntakeFormResponseID'],
            );
            AssertEqual(apps.length, 1, 'application exists');
            Assert(UUIDsEqual(apps[0].ProgramVersionID, tree.Version.ID), 'application targets active intake version');
            AssertEqual(apps[0].Status, 'Draft', 'application starts Draft');
            AssertEqual(apps[0].Kind, 'Initial', 'application kind is Initial');

            AssertEqual(
                await CountRows(
                    ctx,
                    'MJ: Tasks',
                    `Name = 'Credentialing intake invitation ${Quote(Response.ID)}' AND ParentID IS NULL`,
                ),
                1,
                'exactly one durable invitation task graph queued for the response',
            );
        },
    },
    {
        Id: 'cred-intake.2',
        Name: 'a disqualified response never reaches the action (Forms skips it) and a direct call refuses "This response did not complete the form."',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const runner = await formsRunner(ctx);
            const built = await buildPublishedIntakeForm(ctx, world.StaffA);
            const tree = await createActiveIntakeProgram(ctx, world, built.Form.ID);
            const h = hex();
            const email = `intake.dq.${h}@example.test`;

            Assert(ctx.Provider instanceof DatabaseProviderBase, 'DatabaseProviderBase required for SaveResponse');
            const dbProvider = ctx.Provider as DatabaseProviderBase;
            const respondent = respondentFor(dbProvider, built.Distribution.ID, sys());
            const submitResult = await FormSubmissionEngine.Instance.SaveResponse(
                {
                    distributionSlug: built.Distribution.Slug,
                    formVersionId: built.Version.ID,
                    mode: 'final',
                    clientResponseId: randomUUID(),
                    answers: [
                        { questionId: built.NameQuestionID, textValue: `Disqualified Person ${h}` },
                        { questionId: built.EmailQuestionID, textValue: email },
                        { questionId: built.EligibleQuestionID, textValue: built.NoOptionValue },
                    ],
                    caller: { sessionId: `sess-${h}` },
                },
                dbProvider,
                respondent,
            );
            Assert(submitResult.success && submitResult.responseId != null, `submit succeeds: ${submitResult.errors.map((e) => e.message).join(', ')}`);
            AssertEqual(submitResult.status, 'Disqualified', 'response is sealed Disqualified by knockout');

            await drainAutomationOutbox({ reason: 'cred-intake.2', responseId: submitResult.responseId }, sys(), { source: ctx.Provider });

            AssertEqual(
                await CountRows(
                    ctx,
                    'MJ_BizApps_Forms: Form Automation Runs',
                    `FormResponseID = '${Quote(submitResult.responseId)}'`,
                ),
                0,
                'Forms skips on-submit automations for a Disqualified response',
            );
            AssertEqual(
                await CountRows(
                    ctx,
                    CredentialingEntity.Application,
                    `ProgramVersionID = '${Quote(tree.Version.ID)}'`,
                ),
                0,
                'no Application created for disqualified submission',
            );

            const direct = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: submitResult.responseId,
                FormID: built.Form.ID,
            });
            Assert(!direct.Success, 'direct call on Disqualified response is refused');
            AssertEqual(direct.ResultCode, OPERATION_REFUSED, 'ResultCode is REFUSED');
            AssertEqual(direct.Message, 'This response did not complete the form.', 'exact refusal sentence');
        },
    },
    {
        Id: 'cred-intake.3',
        Name: 'a respondent who is already a subject reuses the subject',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const runner = await formsRunner(ctx);
            const built = await buildPublishedIntakeForm(ctx, world.StaffA);
            await createActiveIntakeProgram(ctx, world, built.Form.ID);
            const h = hex();
            const email = `intake.existing.${h}@example.test`;
            const { Response, Person } = await createCompleteResponseWithPerson(
                ctx,
                built.Form.ID,
                built.Version.ID,
                email,
                'Taylor',
                `Quinn${h}`,
            );

            const peopleEntity = ctx.Provider.EntityByName('MJ_BizApps_Common: People');
            Assert(peopleEntity != null, 'People entity exists');

            let existingSubjectID = '';
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys());
                subject.AccreditingOrganizationID = world.OrgA.ID;
                subject.SubjectType = 'Person';
                subject.DisplayName = `Existing Subject ${h}`;
                subject.PrimaryEmail = email;
                subject.Status = 'Active';
                subject.PartyEntityID = peopleEntity.ID;
                subject.PartyRecordID = Person.ID;
                await scope.Save(subject);
                existingSubjectID = subject.ID;
            });

            const res = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: Response.ID,
                FormID: built.Form.ID,
            });
            Assert(res.Success, `intake succeeds for existing subject: ${res.Message ?? ''}`);
            const appID = String(outputParam(res, 'ApplicationID') ?? '');
            const apps = await FindRows<mjBizAppsCredentialingApplicationEntity>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(appID)}'`,
                ['ID', 'SubjectID'],
            );
            AssertEqual(apps.length, 1, 'application created');
            Assert(UUIDsEqual(apps[0].SubjectID, existingSubjectID), 'reuses existing Subject matched by party Person');
            AssertEqual(
                await CountRows(
                    ctx,
                    CredentialingEntity.Subject,
                    `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND PartyRecordID = '${Quote(Person.ID)}'`,
                ),
                1,
                'no duplicate Subject created',
            );
        },
    },
    {
        Id: 'cred-intake.4',
        Name: 'two respondents with the same name get two subjects',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const runner = await formsRunner(ctx);
            const built = await buildPublishedIntakeForm(ctx, world.StaffA);
            await createActiveIntakeProgram(ctx, world, built.Form.ID);
            const h = hex();
            const sharedFirst = 'Jordan';
            const sharedLast = `Blake${h}`;
            const email1 = `jordan.one.${h}@example.test`;
            const email2 = `jordan.two.${h}@example.test`;

            const r1 = await createCompleteResponseWithPerson(ctx, built.Form.ID, built.Version.ID, email1, sharedFirst, sharedLast);
            const r2 = await createCompleteResponseWithPerson(ctx, built.Form.ID, built.Version.ID, email2, sharedFirst, sharedLast);

            const res1 = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: r1.Response.ID,
                FormID: built.Form.ID,
            });
            Assert(res1.Success, `first respondent succeeds: ${res1.Message ?? ''}`);
            const res2 = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: r2.Response.ID,
                FormID: built.Form.ID,
            });
            Assert(res2.Success, `second respondent with same name succeeds: ${res2.Message ?? ''}`);

            const app1 = (
                await FindRows<mjBizAppsCredentialingApplicationEntity>(
                    ctx,
                    CredentialingEntity.Application,
                    `ID = '${Quote(String(outputParam(res1, 'ApplicationID')))}'`,
                    ['ID', 'SubjectID'],
                )
            )[0];
            const app2 = (
                await FindRows<mjBizAppsCredentialingApplicationEntity>(
                    ctx,
                    CredentialingEntity.Application,
                    `ID = '${Quote(String(outputParam(res2, 'ApplicationID')))}'`,
                    ['ID', 'SubjectID'],
                )
            )[0];
            Assert(!UUIDsEqual(app1.SubjectID, app2.SubjectID), 'two distinct Subject rows created');

            const subjects = await FindRows<mjBizAppsCredentialingSubjectEntity>(
                ctx,
                CredentialingEntity.Subject,
                `ID IN ('${Quote(app1.SubjectID)}', '${Quote(app2.SubjectID)}')`,
                ['ID', 'DisplayName'],
            );
            const byID = new Map(subjects.map((s) => [s.ID.toLowerCase(), s.DisplayName]));
            AssertEqual(byID.get(app1.SubjectID.toLowerCase()), `${sharedFirst} ${sharedLast}`, 'first subject uses plain name');
            AssertEqual(
                byID.get(app2.SubjectID.toLowerCase()),
                `${sharedFirst} ${sharedLast} (${email2})`,
                'colliding subject disambiguates with (<email>)',
            );
        },
    },
    {
        Id: 'cred-intake.5',
        Name: 'two concurrent deliveries of one response create one subject, one application and one invitation',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const runner = await formsRunner(ctx);
            const built = await buildPublishedIntakeForm(ctx, world.StaffA);
            const tree = await createActiveIntakeProgram(ctx, world, built.Form.ID);
            const h = hex();
            const email = `intake.race.${h}@example.test`;
            const { Response, Person } = await createCompleteResponseWithPerson(
                ctx,
                built.Form.ID,
                built.Version.ID,
                email,
                'Avery',
                `Race${h}`,
            );

            Assert(ctx.Provider instanceof DatabaseProviderBase, 'DatabaseProviderBase required for isolated concurrency');
            const dbProvider = ctx.Provider as DatabaseProviderBase;
            const p1 = await dbProvider.CreateIndependentInstance();
            const p2 = await dbProvider.CreateIndependentInstance();
            try {
                const [r1, r2] = await Promise.all([
                    runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, { FormResponseID: Response.ID, FormID: built.Form.ID }, p1),
                    runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, { FormResponseID: Response.ID, FormID: built.Form.ID }, p2),
                ]);
                Assert(r1.Success, `concurrent delivery 1 succeeded: ${r1.Message ?? ''}`);
                Assert(r2.Success, `concurrent delivery 2 succeeded: ${r2.Message ?? ''}`);

                const appID1 = String(outputParam(r1, 'ApplicationID') ?? '');
                const appID2 = String(outputParam(r2, 'ApplicationID') ?? '');
                Assert(UUIDsEqual(appID1, appID2), 'both deliveries return the same ApplicationID');

                const createdFlags = [outputParam(r1, 'Created'), outputParam(r2, 'Created')];
                AssertEqual(createdFlags.filter((v) => v === true).length, 1, 'exactly one delivery reports Created = true');
                AssertEqual(createdFlags.filter((v) => v === false).length, 1, 'exactly one delivery reports Created = false');

                AssertEqual(
                    await CountRows(ctx, CredentialingEntity.Application, `IntakeFormResponseID = '${Quote(Response.ID)}'`),
                    1,
                    'one Application row created',
                );
                AssertEqual(
                    await CountRows(
                        ctx,
                        CredentialingEntity.Subject,
                        `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND PartyRecordID = '${Quote(Person.ID)}'`,
                    ),
                    1,
                    'one Subject row created',
                );
                AssertEqual(
                    await CountRows(
                        ctx,
                        'MJ: Tasks',
                        `Name = 'Credentialing intake invitation ${Quote(Response.ID)}' AND ParentID IS NULL`,
                    ),
                    1,
                    'one invitation task graph queued',
                );
                AssertEqual(
                    await CountRows(ctx, CredentialingEntity.Application, `ProgramVersionID = '${Quote(tree.Version.ID)}'`),
                    1,
                    'one application on the version',
                );
            } finally {
                await p1.ReleaseIndependentInstance();
                await p2.ReleaseIndependentInstance();
            }
        },
    },
    {
        Id: 'cred-intake.6',
        Name: 'a rolled-back create sends nothing; a committed invitation arrives and opens the Draft',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const runner = await formsRunner(ctx);
            const built = await buildPublishedIntakeForm(ctx, world.StaffA);
            const tree = await createActiveIntakeProgram(ctx, world, built.Form.ID);
            const h = hex();
            const email = `intake.invite.${h}@example.test`;
            const { Response, Person } = await createCompleteResponseWithPerson(
                ctx,
                built.Form.ID,
                built.Version.ID,
                email,
                'Morgan',
                `Sage${h}`,
            );

            const issuedUrls: string[] = [];
            const fixtureIssuer: InvitationIssuer = {
                async IssueApplicantLink(targetEmail: string) {
                    const url = `https://example.test/magic-link/redeem?token=intake_${issuedUrls.length + 1}_${encodeURIComponent(targetEmail)}`;
                    issuedUrls.push(url);
                    return { EmailSent: false, InvitationUrl: url, ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000) };
                },
            };
            CredentialingServices.Register({ Invitations: fixtureIssuer });

            // 1. Rolled-back create must enqueue no task graph and issue no invitation.
            IntakeApplication.Seams.AfterCreateBeforeReturn = async () => {
                throw new Error('simulated rollback after create');
            };
            try {
                let threw = false;
                try {
                    await IntakeApplication.Create(
                        {
                            FormResponseID: Response.ID,
                            PersonID: Person.ID,
                            Email: email,
                            DisplayName: `Morgan Sage${h}`,
                            VersionID: tree.Version.ID,
                        },
                        ctx.Provider,
                        runner,
                    );
                } catch {
                    threw = true;
                }
                Assert(threw, 'IntakeApplication.Create throws on seam failure');
                AssertEqual(
                    await CountRows(ctx, CredentialingEntity.Application, `IntakeFormResponseID = '${Quote(Response.ID)}'`),
                    0,
                    'rolled-back create leaves zero Application rows',
                );
                AssertEqual(
                    await CountRows(
                        ctx,
                        'MJ: Tasks',
                        `Name = 'Credentialing intake invitation ${Quote(Response.ID)}'`,
                    ),
                    0,
                    'rolled-back create leaves zero queued invitation tasks',
                );
                AssertEqual(issuedUrls.length, 0, 'rolled-back create sends zero invitations');
            } finally {
                IntakeApplication.Seams.AfterCreateBeforeReturn = undefined;
            }

            // 2. Committed create enqueues the durable invitation task; running SendIntakeInvitation issues one link.
            const createdRes = await runAction(ctx, ACTION_CREATE_FROM_INTAKE, runner, {
                FormResponseID: Response.ID,
                FormID: built.Form.ID,
            });
            Assert(createdRes.Success, `CreateApplicationFromIntake succeeds: ${createdRes.Message ?? ''}`);
            const applicationID = String(outputParam(createdRes, 'ApplicationID') ?? '');

            AssertEqual(issuedUrls.length, 0, 'invitation is not sent directly inside the create transaction');
            const inviteTasks = await FindRows<{ ID: string }>(
                ctx,
                'MJ: Tasks',
                `Name = 'Credentialing intake invitation ${Quote(Response.ID)}' AND ParentID IS NULL`,
                ['ID'],
            );
            AssertEqual(inviteTasks.length, 1, 'one durable invitation task queued after commit');

            const sendRes = await runAction(ctx, ACTION_SEND_INTAKE_INVITATION, sys(), {
                FormResponseID: Response.ID,
                ApplicationID: applicationID,
                Email: email,
            });
            Assert(sendRes.Success, `SendIntakeInvitation succeeds: ${sendRes.Message ?? ''}`);
            AssertEqual(issuedUrls.length, 1, 'invitation issued once after commit');
            Assert(issuedUrls[0].includes(encodeURIComponent(email)), 'invitation targets respondent email');

            // 3. The respondent user holds Credentialing Applicant and opens the Draft application workspace.
            const applicantUser = await LoadUserInfo(ctx, email);
            Assert(
                applicantUser.UserRoles.some((r) => (r.Role ?? '').trim() === CREDENTIALING_APPLICANT_ROLE),
                'applicant user holds Credentialing Applicant role',
            );
            const mySubjects = await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: applicantUser });
            Assert(mySubjects.Success && mySubjects.Output != null, 'GetMySubjects succeeds for intake applicant');
            const hasDraft = mySubjects.Output.Subjects.some((s) =>
                s.Applications.some((a) => UUIDsEqual(a.ApplicationID, applicationID) && a.Status === 'Draft'),
            );
            Assert(hasDraft, 'intake applicant sees the Draft application in GetMySubjects');

            const workspace = await new GetApplicationWorkspaceOperation().Execute(
                { ApplicationID: applicationID },
                { provider: ctx.Provider, user: applicantUser },
            );
            Assert(
                workspace.Success && workspace.Output != null && UUIDsEqual(workspace.Output.Application.ApplicationID, applicationID),
                'intake applicant opens the Draft workspace',
            );
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
