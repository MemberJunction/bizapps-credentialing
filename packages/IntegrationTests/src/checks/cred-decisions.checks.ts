/**
 * `cred-decisions` — server-transport checks for review plan Task 13 (`CRD-27 - Decisions`):
 * decision drafting, `CanLeaveDraft` refusal order, outcome vocabulary per program type,
 * recommendation source tracing and ordering, `ComposeLetter` non-mutating template rendering
 * without HTML escaping, `OrganizationTemplate` placeholder/syntax validation, `SendToExecutive`
 * content freeze, `ReturnDecision` + re-send on `Executive Sign-Off`, `AdvanceApplication` blocks,
 * organization & role isolation, and applicant-facing projection anonymity.
 *
 * Every check creates scratch programs, subjects, reviewers, committee members, and signatories;
 * no world persona is attached to scratch data.
 */
import { randomUUID } from 'node:crypto';
import { ActionEngineServer } from '@memberjunction/actions';
import type { ActionParam, ActionResult } from '@memberjunction/actions-base';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { CompositeKey } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    AttestNoConflictOperation,
    ComposeLetterOperation,
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    GetConditionsOperation,
    GetDecisionOperation,
    GetDecisionsOperation,
    GetDocketSummaryOperation,
    GetMyCredentialsOperation,
    GetOrganizationTemplatesOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    RaiseObjectionOperation,
    ResolveObjectionOperation,
    ReturnDecisionOperation,
    SaveConditionsOperation,
    SaveDecisionOperation,
    SaveOrganizationTemplateOperation,
    SaveProgramOutcomesOperation,
    SaveRecommendationsOperation,
    SendToExecutiveOperation,
    SignDecisionOperation,
    WaiveConditionOperation,
    type ProgramType,
} from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    CommitteeWindow,
    ConditionOverdueNotifier,
    OperationWrite,
    ProjectApplicantDecision,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingRecommendationEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingReviewRunEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { EnsureCommitteeMembership } from '../world/review-world.js';
import type { CredentialingWorld, WorldCommittee } from '../world/world.js';
import { AvoidCommitteeSchedule } from '../committee-schedule.js';
import { LeaksIn } from './anonymity.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const RECORD_PROCESSES_ENTITY = 'MJ: Record Processes';
const SCHEDULED_JOBS_ENTITY = 'MJ: Scheduled Jobs';
const OVERDUE_RECORD_PROCESS_ID = 'F1C743F7-AA06-4A28-9502-20FA1BE70B2E';
const ACTION_NOTIFY_OVERDUE_CONDITION = 'Credentialing: Notify Overdue Condition';
const DAY_MS = 86_400_000;

async function runOverdueAction(
    ctx: IntegrationCheckContext,
    caller: UserInfo,
    decisionConditionID: string,
): Promise<ActionResult> {
    await ActionEngineServer.Instance.Config(false, system(), ctx.Provider);
    const action = ActionEngineServer.Instance.GetActionByName(ACTION_NOTIFY_OVERDUE_CONDITION);
    Assert(action != null, `action '${ACTION_NOTIFY_OVERDUE_CONDITION}' is registered in ActionEngineServer`);
    const params: ActionParam[] = [
        { Name: 'DecisionConditionID', Type: 'Input', Value: decisionConditionID },
    ];
    return ActionEngineServer.Instance.RunAction({
        Action: action,
        Params: params,
        ContextUser: caller,
        Filters: [],
        Provider: ctx.Provider,
    });
}

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(r: RemoteOpResult<T>): string {
    return `${r.Success ? 'Success' : 'Failure'} ${r.ResultCode ?? ''}: ${r.ErrorMessage ?? ''}`;
}

function system(): UserInfo {
    return SystemUser.Get('cred-decisions checks');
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

interface ScratchProgramOpts {
    ProgramType?: ProgramType;
    RequiresExecutiveApproval?: boolean;
    OrgID?: string;
    CommitteeID?: string;
}

async function scratchProgram(ctx: IntegrationCheckContext, world: CredentialingWorld, opts: ScratchProgramOpts = {}): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: opts.OrgID ?? world.OrgA.ID,
            Program: {
                Name: `Decision Program ${h}`,
                ProgramType: opts.ProgramType ?? 'Recognition',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `DC${h.slice(0, 6).toUpperCase()}`,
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
                        { Code: '1.1', Statement: `Decision standard 1.1 (${h}).`, ResponseType: 'Narrative', Sequence: 1 },
                        { Code: '1.2', Statement: `Decision standard 1.2 (${h}).`, ResponseType: 'Narrative', Sequence: 2 },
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
        tree.Version.Status = 'Active';
        await RequireSave(tree.Version, 'activating decision check version');
    }
    return tree;
}

interface ScratchApp {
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
    subjectNameOverride?: string,
): Promise<ScratchApp> {
    const h = hex();
    if (status === 'Committee') {
        await AvoidCommitteeSchedule();
    }
    const applicant = await EnsureUser(ctx, `decision.app.${h}@example.test`, `DecApp${h}`, [APPLICANT_ROLE], 'Decision');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = 'Decision';
    person.LastName = `Applicant_${h}`;
    person.Email = applicant.Email;
    person.LinkedUserID = applicant.ID;
    await RequireSave(person, 'creating scratch applicant person');

    let subjectID = '';
    const subjectName = subjectNameOverride ?? `Decision Subject ${h}`;
    let applicationID = '';
    const sys = system();

    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
        subject.AccreditingOrganizationID = orgID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = subjectName;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = ctx.User.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = status;
        app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
        app.StageEnteredAt = new Date(Date.now() - 7 * DAY_MS);
        app.CommitteeWindowClosesAt = closesAt;
        await scope.Save(app);
        applicationID = app.ID;

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.Status = 'Confirmed';
            resp.ResponseText = `Confirmed answer for ${std.Code}.`;
            resp.SelfAssessment = 'Met';
            resp.AuthorType = 'Human';
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);
        }
    });

    return { SubjectID: subjectID, SubjectName: subjectName, ApplicationID: applicationID, Applicant: applicant };
}

async function scratchCommitteeMember(ctx: IntegrationCheckContext, committee: WorldCommittee, tag: string): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `dec.comm.${tag}.${h}@example.test`, `DecComm${tag}${h}`, [CREDENTIALING_COMMITTEE_ROLE], 'Committee');
    await EnsureCommitteeMembership(ctx, user, committee);
    return user;
}

async function scratchReviewer(ctx: IntegrationCheckContext, orgID: string): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `dec.rev.${h}@example.test`, `DecRev${h}`, [CREDENTIALING_REVIEWER_ROLE], 'Reviewer');
    const sys = system();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const orgRev = await newRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(ctx, CredentialingEntity.OrganizationReviewer, sys);
        orgRev.AccreditingOrganizationID = orgID;
        orgRev.UserID = user.ID;
        orgRev.IsActive = true;
        orgRev.InvitedByUserID = sys.ID;
        await scope.Save(orgRev);
    });
    return user;
}

async function scratchSignatory(ctx: IntegrationCheckContext, orgID: string): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `dec.sig.${h}@example.test`, `DecSig${h}`, [CREDENTIALING_COMMITTEE_ROLE], 'Signatory');
    const sys = system();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const sig = await newRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(ctx, CredentialingEntity.OrganizationSignatory, sys);
        sig.AccreditingOrganizationID = orgID;
        sig.UserID = user.ID;
        sig.Title = 'Executive Director';
        sig.IsActive = true;
        await scope.Save(sig);
    });
    return user;
}

async function setOrgName(ctx: IntegrationCheckContext, orgID: string, name: string): Promise<() => Promise<void>> {
    const sys = system();
    const org = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAccreditingOrganizationEntity>(
        CredentialingEntity.AccreditingOrganization,
        sys,
    );
    Assert(await org.InnerLoad(CompositeKey.FromID(orgID)), 'load accrediting org');
    const original = org.Name;
    org.Name = name;
    await RequireSave(org, 'temporarily renaming org');
    return async () => {
        const restore = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAccreditingOrganizationEntity>(
            CredentialingEntity.AccreditingOrganization,
            sys,
        );
        if (await restore.InnerLoad(CompositeKey.FromID(orgID))) {
            restore.Name = original;
            await RequireSave(restore, 'restoring org name');
        }
    };
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-decisions.1',
        Name: 'draft before committee is allowed; CanLeaveDraft refuses in order; outcome words per program type',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const t0 = new Date();
            const closesAt = new Date(t0.getTime() + 7 * DAY_MS);
            const pastClose = new Date(t0.getTime() - DAY_MS);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Certification', RequiresExecutiveApproval: true });
            const member = await scratchCommitteeMember(ctx, world.CommitteeA, 'Order');
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'In Review', closesAt);

            CommitteeWindow.Seams.Now = () => t0;
            try {
                // Initially no decision
                const initial = expectOk(
                    await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                    'initial GetDecision',
                );
                AssertEqual(initial.Decision, null, 'no decision yet');
                AssertEqual(initial.OutcomeWords.Approved, 'Certified', 'Certification outcome word');
                AssertEqual(initial.OutcomeWords.Deferred, 'Deferred', 'Deferred word');
                AssertEqual(initial.OutcomeWords.Denied, 'Denied', 'Denied word');
                AssertEqual(initial.NextStep, null, 'no next step while In Review');
                AssertEqual(initial.BlockedReason, 'A decision can be issued once the application is before the committee.', 'blocked before committee');

                // Draft before Committee is allowed
                const drafted = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            Outcome: null,
                            Conditions: null,
                            EffectiveDate: null,
                            LetterText: null,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'draft decision while In Review',
                );
                AssertEqual(drafted.Status, 'Draft', 'decision created as Draft');

                // Leaving Draft before Committee refuses with BR-9 sentence
                expectRefused(
                    await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'A decision can be issued once the application is before the committee.',
                    'SendToExecutive refused while In Review',
                );

                // Move application to Committee with open window
                expectOk(
                    await new AdvanceApplicationOperation().Execute(
                        { ApplicationID: app.ApplicationID, To: 'Committee', ExpectedStatus: 'In Review' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'advance to Committee',
                );

                // CanLeaveDraft refusal order: 2) missing outcome
                expectRefused(
                    await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'Choose an outcome for this decision.',
                    'missing outcome refused',
                );

                // 3) missing letter text
                const withOutcome = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            Outcome: 'Approved',
                            Conditions: null,
                            EffectiveDate: null,
                            LetterText: '  ',
                            ExpectedUpdatedAt: drafted.UpdatedAt,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'save outcome only',
                );
                expectRefused(
                    await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'Compose or enter the decision letter.',
                    'missing letter text refused',
                );

                // 4) missing effective date when Approved
                const withLetter = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            Outcome: 'Approved',
                            Conditions: null,
                            EffectiveDate: null,
                            LetterText: 'Official letter body.',
                            ExpectedUpdatedAt: withOutcome.UpdatedAt,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'save letter without effective date',
                );
                expectRefused(
                    await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'Choose an effective date for this decision.',
                    'missing effective date refused',
                );

                // 5) open objection
                const withDate = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            Outcome: 'Approved',
                            Conditions: null,
                            EffectiveDate: '2026-12-15',
                            LetterText: 'Official letter body.',
                            ExpectedUpdatedAt: withLetter.UpdatedAt,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'save complete draft',
                );
                const { ObjectionID } = expectOk(
                    await new RaiseObjectionOperation().Execute(
                        { ApplicationID: app.ApplicationID, Note: 'Wait for audit letter.' },
                        { provider: ctx.Provider, user: member },
                    ),
                    'raise objection',
                );
                expectRefused(
                    await new SendToExecutiveOperation().Execute({ DecisionID: withDate.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'Resolve all open committee objections before advancing this decision.',
                    'open objection refused before window close',
                );

                // 6) window not closed
                expectOk(
                    await new ResolveObjectionOperation().Execute(
                        { ObjectionID, Outcome: 'Audit letter received.' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'resolve objection',
                );
                expectRefused(
                    await new SendToExecutiveOperation().Execute({ DecisionID: withDate.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'window',
                    'open window refused',
                );

                // Outcome words across remaining program types
                const expectedWords: Array<[ProgramType, string]> = [
                    ['Recognition', 'Recognized'],
                    ['Accreditation', 'Accredited'],
                    ['License', 'Licensed'],
                ];
                for (const [programType, expectedWord] of expectedWords) {
                    const pTree = await scratchProgram(ctx, world, { ProgramType: programType });
                    const pApp = await scratchApplication(ctx, pTree, world.OrgA.ID, 'Committee', pastClose);
                    const res = expectOk(
                        await new GetDecisionOperation().Execute({ ApplicationID: pApp.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                        `GetDecision for ${programType}`,
                    );
                    AssertEqual(res.OutcomeWords.Approved, expectedWord, `${programType} approved word`);
                }
            } finally {
                CommitteeWindow.Seams.Now = undefined;
            }
        },
    },
    {
        Id: 'cred-decisions.2',
        Name: 'recommendations keep source observation and order; ComposeLetter writes nothing and leaves & unescaped',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Accreditation' });
            const rev = await scratchReviewer(ctx, world.OrgA.ID);
            const harborName = `Harbor & Co. ${hex()}`;
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'In Review', null, harborName);
            const std1 = tree.Sections[0].Standards[0];
            const std2 = tree.Sections[0].Standards[1];

            // Create one agent Discrepancy with a ReviewRun and one reviewer Finding
            const assign = expectOk(
                await new AssignReviewerOperation().Execute(
                    { ApplicationID: app.ApplicationID, ReviewerUserID: rev.ID, SectionIDs: [tree.Sections[0].Section.ID], DueAt: null },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'assign reviewer',
            );
            expectOk(
                await new AttestNoConflictOperation().Execute({ ReviewAssignmentID: assign.ReviewAssignmentID }, { provider: ctx.Provider, user: rev }),
                'attest no conflict',
            );
            let findingObsID = '';
            let agentObsID = '';
            let agentRunID = '';
            const sys = system();
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const revFinding = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
                revFinding.ApplicationID = app.ApplicationID;
                revFinding.SubjectID = app.SubjectID;
                revFinding.StandardID = std1.ID;
                revFinding.AuthorType = 'Human';
                revFinding.AuthorUserID = rev.ID;
                revFinding.ObservationType = 'Finding';
                revFinding.Severity = 'Medium';
                revFinding.Body = 'Review governance charter.';
                revFinding.Lane = 'Internal';
                revFinding.Status = 'Open';
                await scope.Save(revFinding);
                findingObsID = revFinding.ID;

                const run = await newRecord<mjBizAppsCredentialingReviewRunEntity>(ctx, CredentialingEntity.ReviewRun, sys);
                run.ApplicationID = app.ApplicationID;
                run.SubjectID = app.SubjectID;
                run.Kind = 'Review';
                run.Status = 'Complete';
                run.StartedAt = new Date();
                run.FinishedAt = new Date();
                await scope.Save(run);
                agentRunID = run.ID;

                const obs = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
                obs.ApplicationID = app.ApplicationID;
                obs.SubjectID = app.SubjectID;
                obs.StandardID = std2.ID;
                obs.AuthorType = 'Agent';
                obs.AgentName = 'Standards Reviewer';
                obs.ObservationType = 'Discrepancy';
                obs.Severity = 'Medium';
                obs.Body = 'Update reserve policy threshold.';
                obs.Lane = 'Internal';
                obs.Status = 'Open';
                obs.ReviewRunID = run.ID;
                await scope.Save(obs);
                agentObsID = obs.ID;
            });

            const loaded = expectOk(
                await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'GetDecision with candidates',
            );
            AssertEqual(loaded.Candidates.length, 2, 'two open Finding/Discrepancy candidates');
            const candDiscrepancy = loaded.Candidates.find((c) => UUIDsEqual(c.ObservationID, agentObsID));
            const candFinding = loaded.Candidates.find((c) => UUIDsEqual(c.ObservationID, findingObsID));
            Assert(candDiscrepancy != null && UUIDsEqual(candDiscrepancy.RunID ?? '', agentRunID), 'discrepancy candidate carries RunID');
            Assert(candFinding != null && candFinding.StandardCode === '1.1', 'finding candidate carries StandardCode');

            // Create Draft decision and save recommendations in chosen order (staff note + excluded + included)
            const drafted = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: 'Submit board minutes & roster.',
                        EffectiveDate: '2026-12-20',
                        LetterText: null,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save draft decision',
            );

            const savedRecs = expectOk(
                await new SaveRecommendationsOperation().Execute(
                    {
                        DecisionID: drafted.DecisionID,
                        Items: [
                            { Body: 'Staff custom recommendation.', SourceObservationID: null, IsIncluded: true },
                            { Body: 'Excluded finding note.', SourceObservationID: findingObsID, IsIncluded: false },
                            { Body: 'Adopt updated reserve policy.', SourceObservationID: agentObsID, IsIncluded: true },
                        ],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save recommendations',
            );
            AssertEqual(savedRecs.Recommendations.length, 3, 'three recommendations saved');
            AssertEqual(savedRecs.Recommendations[0].Sequence, 0, 'first sequence 0');
            AssertEqual(savedRecs.Recommendations[1].Sequence, 1, 'second sequence 1');
            AssertEqual(savedRecs.Recommendations[2].Sequence, 2, 'third sequence 2');
            Assert(UUIDsEqual(savedRecs.Recommendations[1].SourceObservationID ?? '', findingObsID), 'keeps finding source ID');
            Assert(UUIDsEqual(savedRecs.Recommendations[2].SourceObservationID ?? '', agentObsID), 'keeps discrepancy source ID');
            Assert(UUIDsEqual(savedRecs.Recommendations[2].SourceRunID ?? '', agentRunID), 'traces back to ReviewRunID');

            // Rename org temporarily to contain '&' to verify unescaped rendering
            const restoreOrg = await setOrgName(ctx, world.OrgA.ID, 'Council of Safety & Trust');
            try {
                const beforeCompose = await FindRows<{ LetterText: string | null; __mj_UpdatedAt: Date | string }>(
                    ctx,
                    CredentialingEntity.Decision,
                    `ID = '${Quote(drafted.DecisionID)}'`,
                    ['LetterText', '__mj_UpdatedAt'],
                    sys,
                );
                const composed = expectOk(
                    await new ComposeLetterOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'compose letter',
                );
                const afterCompose = await FindRows<{ LetterText: string | null; __mj_UpdatedAt: Date | string }>(
                    ctx,
                    CredentialingEntity.Decision,
                    `ID = '${Quote(drafted.DecisionID)}'`,
                    ['LetterText', '__mj_UpdatedAt'],
                    sys,
                );
                AssertEqual(afterCompose[0]?.LetterText, null, 'ComposeLetter wrote nothing to LetterText');
                AssertEqual(
                    new Date(afterCompose[0].__mj_UpdatedAt).getTime(),
                    new Date(beforeCompose[0].__mj_UpdatedAt).getTime(),
                    'ComposeLetter did not touch __mj_UpdatedAt',
                );
                Assert(composed.LetterText.includes('Council of Safety & Trust'), 'org name with & rendered unescaped');
                Assert(composed.LetterText.includes(harborName), 'subject name with & rendered unescaped');
                Assert(!composed.LetterText.includes('&amp;'), 'no &amp; HTML escaping anywhere');
                Assert(composed.LetterText.includes('Accredited'), 'uses Accreditation outcome word');
                Assert(composed.LetterText.includes('1. Staff custom recommendation.'), 'includes first included recommendation');
                Assert(composed.LetterText.includes('2. Adopt updated reserve policy.'), 'includes second included recommendation');
                Assert(!composed.LetterText.includes('Excluded finding note.'), 'omits excluded recommendation');
            } finally {
                await restoreOrg();
            }
        },
    },
    {
        Id: 'cred-decisions.3',
        Name: 'templates validate placeholders and syntax; custom template renders unescaped through ComposeLetter',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'License' });
            const clinicName = `Harbor & Clinic ${hex()}`;
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', new Date(Date.now() - DAY_MS), clinicName);

            const templates = expectOk(
                await new GetOrganizationTemplatesOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'get org templates',
            );
            AssertEqual(templates.Templates.length, 2, 'returns Decision Letter and Certificate templates');

            const originalLetter = templates.Templates.find((t) => t.Kind === 'Decision Letter');
            Assert(originalLetter != null, 'Decision Letter template entry exists');

            // Unknown placeholder refused with exact sentence
            expectRefused(
                await new SaveOrganizationTemplateOperation().Execute(
                    {
                        AccreditingOrganizationID: world.OrgA.ID,
                        Kind: 'Decision Letter',
                        Body: 'Hello {{SubjectName}}, secret: {{ReviewerSecret}}',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'This template uses ReviewerSecret, which is not available.',
                'unknown placeholder refused',
            );

            // Syntax error refused with a sentence
            const badSyntax = await new SaveOrganizationTemplateOperation().Execute(
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Kind: 'Decision Letter',
                    Body: 'Hello {{SubjectName',
                },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(!badSyntax.Success && badSyntax.ResultCode === OPERATION_REFUSED, 'syntax error refused');
            Assert((badSyntax.ErrorMessage ?? '').trim().length > 0, 'syntax error returns non-empty sentence');

            // Save valid custom template, compose letter, and restore default afterwards
            const restoreOrg = await setOrgName(ctx, world.OrgA.ID, 'Board & Trust');
            try {
                const savedTpl = expectOk(
                    await new SaveOrganizationTemplateOperation().Execute(
                        {
                            AccreditingOrganizationID: world.OrgA.ID,
                            Kind: 'Decision Letter',
                            Body: 'CUSTOM: {{OrganizationName}} -> {{SubjectName}} ({{OutcomeWord}})',
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'save valid custom template',
                );
                AssertEqual(savedTpl.IsCustom, true, 'marked custom');

                const dec = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            Outcome: 'Approved',
                            Conditions: null,
                            EffectiveDate: '2026-12-22',
                            LetterText: null,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'save draft for custom template',
                );
                const composed = expectOk(
                    await new ComposeLetterOperation().Execute({ DecisionID: dec.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'compose using custom template',
                );
                AssertEqual(composed.LetterText, `CUSTOM: Board & Trust -> ${clinicName} (Licensed)`, 'custom template rendered unescaped');
            } finally {
                await restoreOrg();
                await new SaveOrganizationTemplateOperation().Execute(
                    {
                        AccreditingOrganizationID: world.OrgA.ID,
                        Kind: 'Decision Letter',
                        Body: originalLetter.Body,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                );
            }
        },
    },
    {
        Id: 'cred-decisions.4',
        Name: 'SendToExecutive freezes content; ReturnDecision returns to Draft on Executive Sign-Off; edit and send again',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Recognition', RequiresExecutiveApproval: true });
            const pastClose = new Date(Date.now() - DAY_MS);
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', pastClose);

            const drafted = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: 'Initial condition.',
                        EffectiveDate: '2026-12-15',
                        LetterText: 'Initial letter text.',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save draft decision',
            );
            const recs = expectOk(
                await new SaveRecommendationsOperation().Execute(
                    {
                        DecisionID: drafted.DecisionID,
                        Items: [{ Body: 'Initial rec.', SourceObservationID: null, IsIncluded: true }],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save initial rec',
            );

            // Send to executive
            const sent = expectOk(
                await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                'send to executive',
            );
            AssertEqual(sent.Status, 'With Executive', 'decision With Executive');
            AssertEqual(sent.CanEdit, false, 'CanEdit false while With Executive');
            AssertEqual(sent.ReturnedAt, null, 'ReturnedAt null');

            const sys = system();
            const [appAfterSend] = await FindRows<{ Status: string }>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(app.ApplicationID)}'`,
                ['Status'],
                sys,
            );
            AssertEqual(appAfterSend?.Status, 'Executive Sign-Off', 'application moved to Executive Sign-Off');
            const stageChanges1 = await FindRows<{ FromStatus: string; ToStatus: string; ChangedByUserID: string | null }>(
                ctx,
                CredentialingEntity.ApplicationStageChange,
                `ApplicationID = '${Quote(app.ApplicationID)}'`,
                ['FromStatus', 'ToStatus', 'ChangedByUserID'],
                sys,
            );
            AssertEqual(stageChanges1.length, 1, 'one stage change recorded');
            Assert(UUIDsEqual(stageChanges1[0].ChangedByUserID ?? '', world.StaffA.ID), 'stage change names staff-a');

            // Edits refused while With Executive
            expectRefused(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Denied',
                        Conditions: 'Tampered',
                        EffectiveDate: '2026-12-15',
                        LetterText: 'Tampered',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'This decision is with the executive for signature. Return it to Draft to edit.',
                'SaveDecision refused while With Executive',
            );
            expectRefused(
                await new SaveRecommendationsOperation().Execute(
                    {
                        DecisionID: drafted.DecisionID,
                        Items: [{ RecommendationID: recs.Recommendations[0].RecommendationID, Body: 'Tampered', SourceObservationID: null, IsIncluded: true }],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'This decision is with the executive for signature. Return it to Draft to edit.',
                'SaveRecommendations refused while With Executive',
            );

            // Return to draft
            const returned = expectOk(
                await new ReturnDecisionOperation().Execute(
                    { DecisionID: drafted.DecisionID, Note: 'Clarify condition wording.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'return decision to draft',
            );
            AssertEqual(returned.Status, 'Draft', 'decision back to Draft');
            Assert(returned.ReturnedAt != null, 'ReturnedAt stamped');
            AssertEqual(returned.ReturnNote, 'Clarify condition wording.', 'ReturnNote recorded');
            AssertEqual(returned.CanEdit, true, 'CanEdit true after return');

            const [appAfterReturn] = await FindRows<{ Status: string }>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(app.ApplicationID)}'`,
                ['Status'],
                sys,
            );
            AssertEqual(appAfterReturn?.Status, 'Executive Sign-Off', 'application remains at Executive Sign-Off');

            // Edit and send again
            const edited = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: 'Clarified condition.',
                        EffectiveDate: '2026-12-15',
                        LetterText: 'Updated letter text.',
                        ExpectedUpdatedAt: returned.UpdatedAt,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'edit returned decision',
            );
            AssertEqual(edited.Conditions, 'Clarified condition.', 'updated conditions saved');

            const resent = expectOk(
                await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                'send returned decision again',
            );
            AssertEqual(resent.Status, 'With Executive', 'decision With Executive again');
            AssertEqual(resent.ReturnedAt, null, 'ReturnedAt cleared on re-send');

            const [appAfterResend] = await FindRows<{ Status: string }>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(app.ApplicationID)}'`,
                ['Status'],
                sys,
            );
            AssertEqual(appAfterResend?.Status, 'Executive Sign-Off', 'application stayed on Executive Sign-Off');
            const stageChanges2 = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.ApplicationStageChange,
                `ApplicationID = '${Quote(app.ApplicationID)}'`,
                ['ID'],
                sys,
            );
            AssertEqual(stageChanges2.length, 1, 'no extra stage change on re-send from Executive Sign-Off');

            // Decisions list lists by status for organization
            const list = expectOk(
                await new GetDecisionsOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Status: 'With Executive', Page: 1 },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetDecisions With Executive',
            );
            Assert(list.Rows.some((r) => UUIDsEqual(r.DecisionID, drafted.DecisionID)), 'decision appears in With Executive list');
        },
    },
    {
        Id: 'cred-decisions.5',
        Name: 'AdvanceApplication cannot move out of Committee or Executive Sign-Off; version without executive approval yields Record decision',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const treeNoExec = await scratchProgram(ctx, world, { ProgramType: 'Certification', RequiresExecutiveApproval: false });
            const pastClose = new Date(Date.now() - DAY_MS);
            const appComm = await scratchApplication(ctx, treeNoExec, world.OrgA.ID, 'Committee', pastClose);
            const appExec = await scratchApplication(ctx, treeNoExec, world.OrgA.ID, 'Executive Sign-Off', pastClose);

            // AdvanceApplication cannot move out of Committee or Executive Sign-Off
            expectRefused(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appComm.ApplicationID, To: 'Decided', ExpectedStatus: 'Committee' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Decisions and committee actions advance an application from this stage.',
                'AdvanceApplication refused from Committee',
            );
            expectRefused(
                await new AdvanceApplicationOperation().Execute(
                    { ApplicationID: appExec.ApplicationID, To: 'Decided', ExpectedStatus: 'Executive Sign-Off' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Decisions and committee actions advance an application from this stage.',
                'AdvanceApplication refused from Executive Sign-Off',
            );

            // Draft complete decision on version without executive approval -> NextStep = 'Record decision'
            const drafted = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: appComm.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: null,
                        EffectiveDate: '2026-12-15',
                        LetterText: 'Ready to record directly.',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save draft on non-exec version',
            );
            const detail = expectOk(
                await new GetDecisionOperation().Execute({ ApplicationID: appComm.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'GetDecision non-exec ready',
            );
            AssertEqual(detail.NextStep, 'Record decision', 'NextStep is Record decision when RequiresExecutiveApproval is false');
            AssertEqual(detail.BlockedReason, null, 'no BlockedReason');

            expectRefused(
                await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                'does not require executive approval',
                'SendToExecutive refused on non-exec version',
            );
        },
    },
    {
        Id: 'cred-decisions.6',
        Name: 'staff-b and external personas refused; applicant decision projection passes anonymity scan',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Accreditation' });
            const pastClose = new Date(Date.now() - DAY_MS);
            const rev = await scratchReviewer(ctx, world.OrgA.ID);
            const member = await scratchCommitteeMember(ctx, world.CommitteeA, 'Iso');
            const sig = await scratchSignatory(ctx, world.OrgA.ID);
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', pastClose);

            let obsID = '';
            let runID = '';
            const sys = system();
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const run = await newRecord<mjBizAppsCredentialingReviewRunEntity>(ctx, CredentialingEntity.ReviewRun, sys);
                run.ApplicationID = app.ApplicationID;
                run.SubjectID = app.SubjectID;
                run.Kind = 'Review';
                run.Status = 'Complete';
                run.StartedAt = new Date();
                run.FinishedAt = new Date();
                await scope.Save(run);
                runID = run.ID;

                const obs = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
                obs.ApplicationID = app.ApplicationID;
                obs.SubjectID = app.SubjectID;
                obs.StandardID = tree.Sections[0].Standards[0].ID;
                obs.AuthorType = 'Human';
                obs.AuthorUserID = rev.ID;
                obs.ObservationType = 'Finding';
                obs.Severity = 'Medium';
                obs.Body = 'Internal finding by reviewer.';
                obs.Lane = 'Internal';
                obs.Status = 'Open';
                obs.ReviewRunID = run.ID;
                await scope.Save(obs);
                obsID = obs.ID;
            });

            const drafted = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: null,
                        EffectiveDate: '2026-12-18',
                        LetterText: 'Final letter text.',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'staff-a drafts decision',
            );
            await new SaveRecommendationsOperation().Execute(
                {
                    DecisionID: drafted.DecisionID,
                    Items: [
                        { Body: 'Keep annual board minutes.', SourceObservationID: obsID, IsIncluded: true },
                        { Body: 'Internal only draft rec.', SourceObservationID: null, IsIncluded: false },
                    ],
                },
                { provider: ctx.Provider, user: world.StaffA },
            );

            // Staff-B and StaffNoMembership refused with NOT_FOUND_REASON identical to random UUID
            const randomAppRefusal = await new GetDecisionOperation().Execute({ ApplicationID: randomUUID() }, { provider: ctx.Provider, user: world.StaffB });
            const randomDecRefusal = await new SendToExecutiveOperation().Execute({ DecisionID: randomUUID() }, { provider: ctx.Provider, user: world.StaffB });
            for (const [label, caller] of [
                ['staff-b', world.StaffB],
                ['staff-none', world.StaffNoMembership],
            ] as const) {
                const rGet = await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: caller });
                expectRefused(rGet, NOT_FOUND_REASON, `${label} GetDecision`);
                AssertEqual(rGet.ErrorMessage, randomAppRefusal.ErrorMessage, `${label} GetDecision matches random UUID`);

                const rSave = await new SaveDecisionOperation().Execute(
                    { ApplicationID: app.ApplicationID, Outcome: 'Denied', Conditions: null, EffectiveDate: null, LetterText: 'X' },
                    { provider: ctx.Provider, user: caller },
                );
                expectRefused(rSave, NOT_FOUND_REASON, `${label} SaveDecision`);

                const rRec = await new SaveRecommendationsOperation().Execute(
                    { DecisionID: drafted.DecisionID, Items: [] },
                    { provider: ctx.Provider, user: caller },
                );
                expectRefused(rRec, NOT_FOUND_REASON, `${label} SaveRecommendations`);

                const rComp = await new ComposeLetterOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: caller });
                expectRefused(rComp, NOT_FOUND_REASON, `${label} ComposeLetter`);

                const rSend = await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: caller });
                expectRefused(rSend, NOT_FOUND_REASON, `${label} SendToExecutive`);
                AssertEqual(rSend.ErrorMessage, randomDecRefusal.ErrorMessage, `${label} SendToExecutive matches random UUID`);

                const rRet = await new ReturnDecisionOperation().Execute({ DecisionID: drafted.DecisionID, Note: 'x' }, { provider: ctx.Provider, user: caller });
                expectRefused(rRet, NOT_FOUND_REASON, `${label} ReturnDecision`);

                const rList = await new GetDecisionsOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Page: 1 },
                    { provider: ctx.Provider, user: caller },
                );
                expectRefused(rList, NOT_FOUND_REASON, `${label} GetDecisions`);

                const rGetTpl = await new GetOrganizationTemplatesOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID },
                    { provider: ctx.Provider, user: caller },
                );
                expectRefused(rGetTpl, NOT_FOUND_REASON, `${label} GetOrganizationTemplates`);

                const rSaveTpl = await new SaveOrganizationTemplateOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Kind: 'Decision Letter', Body: 'Hi' },
                    { provider: ctx.Provider, user: caller },
                );
                expectRefused(rSaveTpl, NOT_FOUND_REASON, `${label} SaveOrganizationTemplate`);
            }

            // Every external persona refused (FORBIDDEN)
            for (const [label, caller] of [
                ['applicant', app.Applicant],
                ['reviewer', rev],
                ['committee', member],
                ['signatory', sig],
            ] as const) {
                const attempts: RemoteOpResult<unknown>[] = [
                    await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: caller }),
                    await new SaveDecisionOperation().Execute({ ApplicationID: app.ApplicationID, Outcome: 'Denied', Conditions: null, EffectiveDate: null, LetterText: 'X' }, { provider: ctx.Provider, user: caller }),
                    await new SaveRecommendationsOperation().Execute({ DecisionID: drafted.DecisionID, Items: [] }, { provider: ctx.Provider, user: caller }),
                    await new ComposeLetterOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: caller }),
                    await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, { provider: ctx.Provider, user: caller }),
                    await new ReturnDecisionOperation().Execute({ DecisionID: drafted.DecisionID, Note: 'x' }, { provider: ctx.Provider, user: caller }),
                    await new GetDecisionsOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: caller }),
                    await new GetOrganizationTemplatesOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID }, { provider: ctx.Provider, user: caller }),
                    await new SaveOrganizationTemplateOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Kind: 'Decision Letter', Body: 'Hi' }, { provider: ctx.Provider, user: caller }),
                ];
                for (const res of attempts) {
                    Assert(!res.Success && res.ResultCode === 'FORBIDDEN', `${label} refused (${describe(res)})`);
                }
            }

            // Applicant-facing projection of a signed decision: recommendation bodies only, no obs/run/reviewer data
            const [decRow] = await FindRows<DecisionEntity>(
                ctx,
                CredentialingEntity.Decision,
                `ID = '${Quote(drafted.DecisionID)}'`,
                undefined,
                sys,
            );
            const recRows = await FindRows<mjBizAppsCredentialingRecommendationEntity>(
                ctx,
                CredentialingEntity.Recommendation,
                `DecisionID = '${Quote(drafted.DecisionID)}'`,
                undefined,
                sys,
            );
            Assert(decRow != null, 'decision row loaded');
            const projected = ProjectApplicantDecision(
                {
                    Status: 'Signed',
                    Outcome: decRow.Outcome,
                    EffectiveDate: decRow.EffectiveDate,
                    LetterFileID: decRow.LetterFileID,
                },
                recRows.map((r) => ({ Body: r.Body, IsIncluded: Boolean(r.IsIncluded), Sequence: r.Sequence })),
                'Accreditation',
            );
            Assert(projected != null, 'projected applicant decision is non-null when Signed');
            AssertEqual(projected.Outcome, 'Accredited', 'projected outcome uses program word');
            AssertEqual(projected.EffectiveDate, '2026-12-18', 'projected effective date');
            AssertEqual(projected.HasLetter, false, 'HasLetter false before PDF stored');
            AssertEqual(projected.Recommendations.length, 1, 'only IsIncluded recommendation projected');
            AssertEqual(projected.Recommendations[0], 'Keep annual board minutes.', 'projected body matches');

            const forbidden = [
                obsID,
                runID,
                rev.ID,
                rev.Email,
                rev.Name,
                rev.LastName,
                world.StaffA.ID,
                world.StaffA.Email,
                world.StaffA.Name,
                'Internal only draft rec.',
                'Reviewer 1',
            ].filter((s): s is string => s != null && s.trim().length > 2);
            const hits = LeaksIn(projected, forbidden);
            AssertEqual(hits.length, 0, `applicant projection passes anonymity scan: ${hits.join(', ')}`);
        },
    },
    {
        Id: 'cred-decisions.7',
        Name: 'program outcome vocabulary drives decision options, compose letter sentence, GetDecisions/docket labels, and freezes used outcomes',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const t0 = new Date();
            const pastClose = new Date(t0.getTime() - DAY_MS);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Accreditation', RequiresExecutiveApproval: true });
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', pastClose);
            const sig = await scratchSignatory(ctx, world.OrgA.ID);

            CommitteeWindow.Seams.Now = () => t0;
            try {
                const initial = expectOk(
                    await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetDecision Accreditation defaults',
                );
                AssertEqual(initial.ProgramOutcomes.length, 5, 'Accreditation has 5 default outcomes');
                const withCond = initial.ProgramOutcomes.find((o) => o.Code === 'accredited-with-conditions');
                Assert(withCond != null, 'accredited-with-conditions default exists');

                // Rename a default label and add a custom outcome via SaveProgramOutcomes.
                const savedOutcomes = expectOk(
                    await new SaveProgramOutcomesOperation().Execute(
                        {
                            ProgramID: tree.Program.ID,
                            Outcomes: [
                                ...initial.ProgramOutcomes.map((o) => ({
                                    OutcomeID: o.OutcomeID,
                                    Code: o.Code,
                                    Label: o.Code === 'accredited-with-conditions' ? 'Accredited with conditions' : o.Label,
                                    Disposition: o.Disposition,
                                    Standing: o.Standing,
                                    RequiresConditions: o.RequiresConditions,
                                    IsActive: o.IsActive,
                                })),
                                {
                                    OutcomeID: null,
                                    Code: 'provisional',
                                    Label: 'Provisional Accreditation',
                                    Disposition: 'Approved',
                                    Standing: 'Conditional',
                                    RequiresConditions: true,
                                    IsActive: true,
                                },
                            ],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveProgramOutcomes adds custom outcome',
                );
                AssertEqual(savedOutcomes.Outcomes.length, 6, 'program now has 6 outcomes');

                const savedDraft = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            ProgramOutcomeID: withCond.OutcomeID,
                            Conditions: 'Submit governance audit within 90 days.',
                            EffectiveDate: '2026-12-15',
                            LetterText: null,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveDecision with accredited-with-conditions',
                );
                AssertEqual(savedDraft.Outcome, 'Approved', 'Outcome derived from outcome disposition');
                AssertEqual(savedDraft.ProgramOutcomeID, withCond.OutcomeID, 'ProgramOutcomeID stored');
                AssertEqual(savedDraft.OutcomeWord, 'Accredited with conditions', 'OutcomeWord reflects program outcome label');

                const composed = expectOk(
                    await new ComposeLetterOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'ComposeLetter with program outcome label',
                );
                Assert(
                    composed.LetterText.toLowerCase().includes('accredited with conditions'),
                    `composed letter contains outcome label (got: ${composed.LetterText})`,
                );

                const readyDraft = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            ProgramOutcomeID: withCond.OutcomeID,
                            Conditions: 'Submit governance audit within 90 days.',
                            EffectiveDate: '2026-12-15',
                            LetterText: composed.LetterText,
                            ExpectedUpdatedAt: savedDraft.UpdatedAt,
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveDecision with composed letter',
                );

                const listRes = expectOk(
                    await new GetDecisionsOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetDecisions shows outcome label',
                );
                const listed = listRes.Rows.find((r) => UUIDsEqual(r.DecisionID, readyDraft.DecisionID));
                Assert(listed != null, 'decision appears in GetDecisions');
                AssertEqual(listed.OutcomeWord, 'Accredited with conditions', 'GetDecisions OutcomeWord shows program outcome label');

                const missingCondSend = await new SendToExecutiveOperation().Execute({ DecisionID: readyDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA });
                expectRefused(missingCondSend, 'This outcome needs at least one condition.', 'SendToExecutive without condition');

                expectOk(
                    await new SaveConditionsOperation().Execute(
                        {
                            DecisionID: readyDraft.DecisionID,
                            Conditions: [
                                {
                                    ID: null,
                                    Body: 'Submit governance audit within 90 days.',
                                    DueOn: '2027-06-30',
                                    StandardLineageKeys: [tree.Sections[0].Standards[0].LineageKey!],
                                },
                            ],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveConditions on draft decision',
                );

                const composedWithCond = expectOk(
                    await new ComposeLetterOperation().Execute({ DecisionID: readyDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'ComposeLetter lists structured condition with due date',
                );
                Assert(
                    composedWithCond.LetterText.includes('Submit governance audit within 90 days.') &&
                        composedWithCond.LetterText.includes('Due Jun 30, 2027'),
                    `composed letter includes condition and formatted due date (got: ${composedWithCond.LetterText})`,
                );

                expectOk(
                    await new SendToExecutiveOperation().Execute({ DecisionID: readyDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'SendToExecutive for docket check',
                );
                const docket = expectOk(
                    await new GetDocketSummaryOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: sig }),
                    'GetDocketSummary for signatory',
                );
                AssertEqual(docket.Signing?.OutcomeWord, 'Accredited with conditions', 'GetDocketSummary Signing.OutcomeWord shows program outcome label');

                // Referenced outcomes cannot have definition fields mutated or be deleted.
                const mutateUsed = await new SaveProgramOutcomesOperation().Execute(
                    {
                        ProgramID: tree.Program.ID,
                        Outcomes: savedOutcomes.Outcomes.map((o) => ({
                            OutcomeID: o.OutcomeID,
                            Code: UUIDsEqual(o.OutcomeID, withCond.OutcomeID) ? 'renamed-code' : o.Code,
                            Label: o.Label,
                            Disposition: o.Disposition,
                            Standing: o.Standing,
                            RequiresConditions: o.RequiresConditions,
                            IsActive: o.IsActive,
                        })),
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!mutateUsed.Success, 'mutating frozen Code of existing outcome is refused');

                const deleteUsed = await new SaveProgramOutcomesOperation().Execute(
                    {
                        ProgramID: tree.Program.ID,
                        Outcomes: savedOutcomes.Outcomes.filter((o) => !UUIDsEqual(o.OutcomeID, withCond.OutcomeID)).map((o) => ({
                            OutcomeID: o.OutcomeID,
                            Code: o.Code,
                            Label: o.Label,
                            Disposition: o.Disposition,
                            Standing: o.Standing,
                            RequiresConditions: o.RequiresConditions,
                            IsActive: o.IsActive,
                        })),
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!deleteUsed.Success, 'deleting an outcome referenced by a decision is refused');
            } finally {
                CommitteeWindow.Seams.Now = undefined;
            }
        },
    },
    {
        Id: 'cred-decisions.8',
        Name: 'conditions freeze when the decision goes to the executive and when signed; waiving requires a reason and records audit trail',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const t0 = new Date();
            const pastClose = new Date(t0.getTime() - DAY_MS);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Accreditation', RequiresExecutiveApproval: true });
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', pastClose);
            const sig = await scratchSignatory(ctx, world.OrgA.ID);

            CommitteeWindow.Seams.Now = () => t0;
            try {
                const initial = expectOk(
                    await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetDecision options',
                );
                const withCond = initial.ProgramOutcomes.find((o) => o.Code === 'accredited-with-conditions');
                Assert(withCond != null, 'accredited-with-conditions exists');

                const savedDraft = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            ProgramOutcomeID: withCond.OutcomeID,
                            Conditions: null,
                            EffectiveDate: '2026-12-15',
                            LetterText: 'Dear organization,\n\nAccredited with conditions.',
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveDecision draft',
                );

                const savedConds = expectOk(
                    await new SaveConditionsOperation().Execute(
                        {
                            DecisionID: savedDraft.DecisionID,
                            Conditions: [
                                {
                                    ID: null,
                                    Body: 'Deliver updated board bylaws.',
                                    DueOn: '2028-03-15',
                                    StandardLineageKeys: [tree.Sections[0].Standards[0].LineageKey!],
                                },
                                {
                                    ID: null,
                                    Body: 'Publish financial audit summary.',
                                    DueOn: '2028-04-30',
                                    StandardLineageKeys: [],
                                },
                            ],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveConditions two items on draft',
                );
                AssertEqual(savedConds.Conditions.length, 2, 'two conditions stored');
                AssertEqual(savedConds.Conditions[0].StandardCodes.join(','), '1.1', 'standard code resolved from lineage key');

                expectOk(
                    await new SendToExecutiveOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'SendToExecutive freezes decision and conditions',
                );

                expectRefused(
                    await new SaveConditionsOperation().Execute(
                        { DecisionID: savedDraft.DecisionID, Conditions: [] },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'with the executive for signature.',
                    'SaveConditions refused while With Executive',
                );

                const loadedCond = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionEntity>(
                    CredentialingEntity.DecisionCondition,
                    world.StaffA,
                );
                await loadedCond.LoadFromData({ ID: savedConds.Conditions[0].ConditionID });
                loadedCond.Body = 'Tampered body while With Executive.';
                let directFrozen = false;
                await OperationWrite.Run(ctx.Provider, async () => {
                    directFrozen = !(await loadedCond.Save());
                });
                Assert(directFrozen, 'DecisionConditionEntityServer refuses Body mutation once decision leaves Draft');

                expectOk(
                    await new SignDecisionOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: sig }),
                    'SignDecision signs decision with conditions',
                );

                expectRefused(
                    await new SaveConditionsOperation().Execute(
                        { DecisionID: savedDraft.DecisionID, Conditions: [] },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'signed decision cannot be edited.',
                    'SaveConditions refused while Signed',
                );

                expectRefused(
                    await new WaiveConditionOperation().Execute(
                        { ConditionID: savedConds.Conditions[0].ConditionID, Reason: '   ' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'Give a reason for waiving this condition.',
                    'WaiveCondition refuses blank reason',
                );

                const waived = expectOk(
                    await new WaiveConditionOperation().Execute(
                        { ConditionID: savedConds.Conditions[0].ConditionID, Reason: '  Bylaws verified via state registry.  ' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'WaiveCondition succeeds with trimmed reason',
                );
                AssertEqual(waived.Condition.Status, 'Waived', 'condition status is Waived');
                AssertEqual(waived.Condition.ResolutionNote, 'Bylaws verified via state registry.', 'resolution note trimmed');
                Assert(waived.Condition.ResolvedAt != null, 'ResolvedAt stamped');
                Assert(waived.Condition.ResolvedByName != null, 'ResolvedByName projected for staff');

                expectRefused(
                    await new WaiveConditionOperation().Execute(
                        { ConditionID: savedConds.Conditions[0].ConditionID, Reason: 'Double waive' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'already waived.',
                    'WaiveCondition refuses second waive',
                );
            } finally {
                CommitteeWindow.Seams.Now = undefined;
            }
        },
    },
    {
        Id: 'cred-decisions.9',
        Name: 'Conditions due ledger filters, isolation, and applicant My Credentials shows conditions and due dates anonymously',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const t0 = new Date();
            const pastClose = new Date(t0.getTime() - DAY_MS);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Accreditation', RequiresExecutiveApproval: true });
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', pastClose);
            const sig = await scratchSignatory(ctx, world.OrgA.ID);

            CommitteeWindow.Seams.Now = () => t0;
            try {
                const initial = expectOk(
                    await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetDecision options',
                );
                const withCond = initial.ProgramOutcomes.find((o) => o.Code === 'accredited-with-conditions');
                Assert(withCond != null, 'accredited-with-conditions exists');

                const savedDraft = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            ProgramOutcomeID: withCond.OutcomeID,
                            Conditions: null,
                            EffectiveDate: '2026-12-15',
                            LetterText: 'Dear organization,\n\nAccredited with conditions.',
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveDecision draft',
                );

                const condBody = `File annual staffing attestation ${hex()}.`;
                const savedConds = expectOk(
                    await new SaveConditionsOperation().Execute(
                        {
                            DecisionID: savedDraft.DecisionID,
                            Conditions: [
                                {
                                    ID: null,
                                    Body: condBody,
                                    DueOn: '2020-01-15',
                                    StandardLineageKeys: [tree.Sections[0].Standards[0].LineageKey!],
                                },
                            ],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveConditions with past-due condition',
                );
                const condID = savedConds.Conditions[0].ConditionID;

                expectOk(
                    await new SendToExecutiveOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'SendToExecutive',
                );
                expectOk(
                    await new SignDecisionOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: sig }),
                    'SignDecision',
                );

                const overdueLedger = expectOk(
                    await new GetConditionsOperation().Execute(
                        { AccreditingOrganizationID: world.OrgA.ID, Filter: 'Overdue' },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'GetConditions Overdue',
                );
                const match = overdueLedger.Conditions.find((c) => UUIDsEqual(c.ConditionID, condID));
                Assert(match != null, 'overdue condition appears in Overdue filter');
                Assert(match.IsOverdue, 'overdue flag is true');
                AssertEqual(match.DueOn, '2020-01-15', 'DueOn preserved');
                Assert(overdueLedger.Counts.Overdue >= 1 && overdueLedger.Counts.Open >= 1, 'ledger counts populated');

                const crossOrg = await new GetConditionsOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Filter: 'Due' },
                    { provider: ctx.Provider, user: world.StaffB },
                );
                expectRefused(crossOrg, NOT_FOUND_REASON, 'StaffB GetConditions on OrgA');

                const extCall = await new GetConditionsOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Filter: 'Due' },
                    { provider: ctx.Provider, user: app.Applicant },
                );
                Assert(!extCall.Success, 'Applicant refused GetConditions');

                const myCreds = expectOk(
                    await new GetMyCredentialsOperation().Execute({ SubjectID: app.SubjectID }, { provider: ctx.Provider, user: app.Applicant }),
                    'GetMyCredentials succeeds for applicant',
                );
                const cred = myCreds.Credentials.find((c) => c.Conditions?.some((cn) => cn.Body === condBody));
                Assert(cred != null, 'My Credentials includes credential with conditions');
                const myCond = cred.Conditions!.find((cn) => cn.Body === condBody);
                Assert(myCond != null, 'applicant condition present');
                AssertEqual(myCond.DueOn, '2020-01-15', 'applicant sees DueOn');
                AssertEqual(myCond.Status, 'Open', 'applicant sees Open status');
                Assert(myCond.IsOverdue, 'applicant sees overdue indicator');
                AssertEqual(myCond.StandardCodes.join(','), '1.1', 'applicant sees standard code');

                const forbidden = [
                    tree.Sections[0].Standards[0].LineageKey,
                    world.StaffA.ID,
                    world.StaffA.Email,
                    world.StaffA.Name,
                    sig.ID,
                    sig.Email,
                    sig.Name,
                ].filter((s): s is string => s != null && s.trim().length > 2);
                const hits = LeaksIn(cred.Conditions, forbidden);
                AssertEqual(hits.length, 0, `applicant conditions projection leaks nothing internal: ${hits.join(', ')}`);
            } finally {
                CommitteeWindow.Seams.Now = undefined;
            }
        },
    },
    {
        Id: 'cred-decisions.10',
        Name: 'Overdue Conditions Record Process and Notify Overdue Condition Action notify staff at most once per condition per day',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const t0 = new Date();
            const pastClose = new Date(t0.getTime() - DAY_MS);
            const tree = await scratchProgram(ctx, world, { ProgramType: 'Accreditation', RequiresExecutiveApproval: true });
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, 'Committee', pastClose);
            const sig = await scratchSignatory(ctx, world.OrgA.ID);

            const rps = await FindRows<{
                ID: string;
                Name: string;
                Status: string;
                WorkType: string;
                ScopeType: string;
                ScopeFilter: string;
                ScheduleEnabled: boolean | number;
            }>(
                ctx,
                RECORD_PROCESSES_ENTITY,
                `ID = '${OVERDUE_RECORD_PROCESS_ID}'`,
                ['ID', 'Name', 'Status', 'WorkType', 'ScopeType', 'ScopeFilter', 'ScheduleEnabled'],
                system(),
            );
            AssertEqual(rps.length, 1, 'Credentialing: Overdue Conditions Record Process exists');
            const rp = rps[0];
            AssertEqual(rp.Name, 'Credentialing: Overdue Conditions', 'Record Process name');
            AssertEqual(rp.Status, 'Active', 'Record Process is Active');
            AssertEqual(rp.WorkType, 'Action', 'Record Process WorkType is Action');
            AssertEqual(rp.ScopeType, 'Filter', 'Record Process ScopeType is Filter');
            Assert(Boolean(rp.ScheduleEnabled), 'Record Process ScheduleEnabled is true');

            const jobs = await FindRows<{ ID: string; Status: string }>(
                ctx,
                SCHEDULED_JOBS_ENTITY,
                `Configuration LIKE '%${OVERDUE_RECORD_PROCESS_ID}%'`,
                ['ID', 'Status'],
                system(),
            );
            AssertEqual(jobs.length, 1, 'owned Scheduled Job exists');
            AssertEqual(jobs[0].Status, 'Active', 'owned Scheduled Job is Active');

            CommitteeWindow.Seams.Now = () => t0;
            try {
                const initial = expectOk(
                    await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                    'GetDecision options',
                );
                const withCond = initial.ProgramOutcomes.find((o) => o.Code === 'accredited-with-conditions');
                Assert(withCond != null, 'accredited-with-conditions exists');

                const savedDraft = expectOk(
                    await new SaveDecisionOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            ProgramOutcomeID: withCond.OutcomeID,
                            Conditions: null,
                            EffectiveDate: '2026-12-15',
                            LetterText: 'Dear organization,\n\nAccredited with conditions.',
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveDecision draft',
                );

                const savedConds = expectOk(
                    await new SaveConditionsOperation().Execute(
                        {
                            DecisionID: savedDraft.DecisionID,
                            Conditions: [
                                { ID: null, Body: 'Past due condition.', DueOn: '2020-01-10', StandardLineageKeys: [] },
                                { ID: null, Body: 'Future due condition.', DueOn: '2099-12-31', StandardLineageKeys: [] },
                            ],
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'SaveConditions overdue and future',
                );
                const overdueCondID = savedConds.Conditions[0].ConditionID;
                const futureCondID = savedConds.Conditions[1].ConditionID;

                expectOk(
                    await new SendToExecutiveOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                    'SendToExecutive',
                );
                expectOk(
                    await new SignDecisionOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: sig }),
                    'SignDecision',
                );

                const scoped = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.DecisionCondition,
                    `ID IN ('${Quote(overdueCondID)}', '${Quote(futureCondID)}') AND (${rp.ScopeFilter})`,
                    ['ID'],
                    system(),
                );
                AssertEqual(scoped.length, 1, 'ScopeFilter selects only the overdue open condition');
                Assert(UUIDsEqual(scoped[0].ID, overdueCondID), 'ScopeFilter matched overdueCondID');

                const todayKey = new Date().toISOString().slice(0, 10);
                ConditionOverdueNotifier.Seams.Now = () => new Date(`${todayKey}T10:00:00.000Z`);

                const run1 = await runOverdueAction(ctx, system(), overdueCondID);
                Assert(run1.Success, `Action first same-day run succeeded: ${run1.Message ?? ''}`);

                const logsAfterRun1 = await FindRows<{ ID: string; UserID: string; EventKey: string }>(
                    ctx,
                    CredentialingEntity.NotificationLog,
                    `EventKey LIKE 'condition-overdue:${Quote(overdueCondID.toLowerCase())}:${todayKey}:%'`,
                    ['ID', 'UserID', 'EventKey'],
                    system(),
                );
                Assert(logsAfterRun1.length >= 1, 'at least one Condition overdue notification queued for Org A staff');
                Assert(
                    logsAfterRun1.some((l) => UUIDsEqual(l.UserID, world.StaffA.ID)),
                    'Org A staff user received Condition overdue notification',
                );
                Assert(
                    !logsAfterRun1.some((l) => UUIDsEqual(l.UserID, world.StaffB.ID)),
                    'Org B staff did not receive Org A Condition overdue notification',
                );

                const run2 = await runOverdueAction(ctx, system(), overdueCondID);
                Assert(run2.Success, `Action second same-day run succeeded: ${run2.Message ?? ''}`);
                const logsAfterRun2 = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.NotificationLog,
                    `EventKey LIKE 'condition-overdue:${Quote(overdueCondID.toLowerCase())}:${todayKey}:%'`,
                    ['ID'],
                    system(),
                );
                AssertEqual(logsAfterRun2.length, logsAfterRun1.length, 'second same-day run does not duplicate Condition overdue notifications');

                // A future-due condition is ignored cleanly without queuing notifications.
                const futureRun = await runOverdueAction(ctx, system(), futureCondID);
                Assert(futureRun.Success, `Action on non-overdue condition succeeded: ${futureRun.Message ?? ''}`);
                const futureLogs = await FindRows<{ ID: string }>(
                    ctx,
                    CredentialingEntity.NotificationLog,
                    `EventKey LIKE 'condition-overdue:${Quote(futureCondID.toLowerCase())}:%'`,
                    ['ID'],
                    system(),
                );
                AssertEqual(futureLogs.length, 0, 'future-due condition writes zero overdue notifications');
            } finally {
                ConditionOverdueNotifier.Seams.Now = undefined;
                CommitteeWindow.Seams.Now = undefined;
            }
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
