/**
 * `cred-verify` — server-transport checks for response verification (review plan Task 10,
 * `CRD-24 - Verification`): deterministic comparisons (`Equal`, `NothingToCompare`, `Different`),
 * free-text equivalence judging (`NeedsJudgement` same vs different, judge unavailable),
 * `Response Verifier`-scoped supersession, `Verify`-before-`Review` queue ordering, `Flagged` ->
 * `Confirmed` projection across applicant and reviewer reads, and exclusion of `Prior Response`
 * bindings.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AssignReviewerOperation,
    AttestNoConflictOperation,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetApplicationWorkspaceOperation,
    GetProvenanceOperation,
    GetReviewWorkspaceOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    ObservationRules,
    PostObservationOperation,
    RequestReviewRunOperation,
    ResolveObservationOperation,
    RESPONSE_VERIFIER_AGENT,
    SaveBindingOperation,
    SetBindingStatusOperation,
    STANDARDS_REVIEWER_AGENT,
    type EvaluationMode,
} from '@mj-biz-apps/credentialing-core';
import {
    ApplicationEvents,
    CredentialingServices,
    DiscrepancyBody,
    EnqueueSubmissionReview,
    OperationWrite,
    RegisterReviewSubmissionSubscriber,
    ReviewRunQueue,
    SystemUser,
    type ContextPacket,
    type EquivalenceJudge,
    type EquivalenceResult,
    type ExternalCredentialingRole,
    type InvitationIssuer,
    type ReviewerAnswer,
    type ReviewRunQueueSeams,
    type ReviewRunWorker,
    type StandardsReviewer,
    type SummaryAnswer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingResponseSourceEntity,
    mjBizAppsCredentialingReviewRunEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, LoadUserInfo, Quote, RequireSave, View } from '../wire.js';
import { SetEvaluationMode } from '../world/evaluation-modes.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree, type StandardSpec } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';
import { IN_PROCESS_DRAIN } from '../queue-hold.js';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const FILES_ENTITY = 'MJ: Files';
const STORAGE_PROVIDER_ENTITY = 'MJ: File Storage Providers';
const PROMPT_RUNS_ENTITY = 'MJ: AI Prompt Runs';
const DOC_TEXT = 'Verification scratch minutes.\nThe board meets as described in the application.\n';

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(result: RemoteOpResult<T>): string {
    return `${result.Success ? 'Success' : 'Failure'} ${result.ResultCode ?? ''}: ${result.ErrorMessage ?? ''}`;
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

class FixtureReviewer implements StandardsReviewer {
    public readonly Calls: string[] = [];

    public async Review(packet: ContextPacket): Promise<ReviewerAnswer> {
        this.Calls.push(packet.Standard.Code);
        return {
            Kind: 'Verdict',
            Verdict: 'Deficient',
            Body: `Fixture finding on ${packet.Standard.Code}.`,
            Reasoning: `Fixture reasoning on ${packet.Standard.Code}.`,
            Confidence: 0.75,
            BoardAction: false,
            Excerpt: null,
            DocumentID: null,
            PromptRunID: null,
        };
    }

    public async Summarize(findings: readonly string[]): Promise<SummaryAnswer> {
        return { Kind: 'Summary', Text: `Summary of ${findings.length} findings.`, PromptRunID: null };
    }
}

class ScriptedJudge implements EquivalenceJudge {
    public readonly Calls: Array<{ A: string; B: string; Statement: string }> = [];

    public constructor(private readonly handler: (a: string, b: string, statement: string) => EquivalenceResult) {}

    public async SameFact(a: string, b: string, standard: { Statement: string }): Promise<EquivalenceResult> {
        this.Calls.push({ A: a, B: b, Statement: standard.Statement });
        return this.handler(a, b, standard.Statement);
    }
}

function fixtureIssuer(): InvitationIssuer {
    return {
        async IssueApplicantLink(email: string) {
            return {
                EmailSent: false,
                InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_verify_${encodeURIComponent(email)}`,
                ExpiresAt: new Date(Date.now() + 3_600_000),
            };
        },
        async IssueRoleLink(email: string, role: ExternalCredentialingRole) {
            return {
                EmailSent: false,
                InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_verify_${encodeURIComponent(role)}_${encodeURIComponent(email)}`,
                ExpiresAt: new Date(Date.now() + 3_600_000),
            };
        },
    };
}

interface ScratchStandard {
    Section: '1' | '2';
    Code: string;
    Mode: EvaluationMode;
}

interface Scratch {
    Tag: string;
    World: CredentialingWorld;
    Tree: ProgramTree;
    ApplicationID: string;
    SubjectID: string;
    PersonID: string;
    Applicant: UserInfo;
    Reviewer: UserInfo;
    Staff: UserInfo;
    StandardIDByCode: Map<string, string>;
    SectionIDByNumber: Map<string, string>;
}

const DEFAULT_STANDARDS: ScratchStandard[] = [
    { Section: '1', Code: '1.1', Mode: 'AI Assisted' },
    { Section: '1', Code: '1.2', Mode: 'AI Assisted' },
    { Section: '2', Code: '2.1', Mode: 'AI Assisted' },
];

async function createScratch(
    ctx: IntegrationCheckContext,
    options: {
        Standards?: ScratchStandard[];
        Answers?: Record<string, string>;
        PersonFirstName?: string;
        PersonLastName?: string;
        PersonTitle?: string | null;
        Dispatched?: boolean;
    } = {},
): Promise<Scratch> {
    const world = await GetOrLoadWorld(ctx);
    const tag = runHex();
    const specs = options.Standards ?? DEFAULT_STANDARDS;
    const specFor = (section: '1' | '2'): StandardSpec[] =>
        specs
            .filter((s) => s.Section === section)
            .map((s, i) => ({
                Code: s.Code,
                Statement: `Verify check standard ${s.Code} (${tag}).`,
                ResponseType: 'Narrative',
                Sequence: i + 1,
            }));
    const sections = [
        { Number: '1', Name: 'Governance', Sequence: 1, Standards: specFor('1') },
        { Number: '2', Name: 'Operations', Sequence: 2, Standards: specFor('2') },
    ].filter((s) => s.Standards.length > 0);

    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Verify Program ${tag}`,
                ProgramType: 'Recognition',
                SubjectType: 'Person',
                SubjectNoun: 'professional',
                CredentialPrefix: `VF${tag.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: sections,
            DocumentRequirements: [{ Name: 'Policy', Sequence: 1 }],
        },
        ctx.User,
    );
    tree.Version.AgentObservationsVisibleToReviewers = true;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, `activate verify version ${tag}`);
    for (const std of tree.Sections.flatMap((s) => s.Standards)) {
        const mode = specs.find((s) => s.Code === std.Code)?.Mode ?? 'AI Assisted';
        await SetEvaluationMode(ctx, std.ID, mode);
    }

    const system = SystemUser.Get('Creating scratch verify check subject');
    const applicant = await EnsureUser(ctx, `vf.app.${tag}@example.test`, `Verify${tag}`, [APPLICANT_ROLE], 'Applicant');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = options.PersonFirstName ?? `First${tag}`;
    person.LastName = options.PersonLastName ?? `Last${tag}`;
    person.Email = `vf.person.${tag}@example.test`;
    if (options.PersonTitle !== undefined) {
        person.Title = options.PersonTitle;
    }
    await RequireSave(person, `verify scratch person ${tag}`);

    const providers = await FindRows<{ ID: string }>(ctx, STORAGE_PROVIDER_ENTITY, `Name = 'External URL'`, ['ID']);
    Assert(providers.length > 0, 'External URL storage provider exists');
    const file = await newRecord<MJFileEntity>(ctx, FILES_ENTITY, system);
    file.Name = `verify-${tag}.pdf`;
    file.ContentType = 'application/pdf';
    file.ProviderID = providers[0].ID;
    file.ProviderKey = `credentialing-evidence/verify-check/${tag}/doc.pdf`;
    file.Status = 'Uploaded';
    await RequireSave(file, `verify scratch file ${tag}`);

    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Verify Subject ${tag}`;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = system.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const application = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, system);
        application.SubjectID = subject.ID;
        application.ProgramVersionID = tree.Version.ID;
        application.Status = 'In Review';
        application.IsHistorical = false;
        application.SubmittedAt = new Date();
        application.SubmittedByUserID = applicant.ID;
        application.SubmissionDispatchedAt = options.Dispatched === false ? null : new Date();
        application.StageEnteredAt = new Date();
        await scope.Save(application);

        for (const std of tree.Sections.flatMap((s) => s.Standards)) {
            const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            response.ApplicationID = application.ID;
            response.StandardID = std.ID;
            response.SubjectID = subject.ID;
            response.ResponseText = options.Answers?.[std.Code] ?? `Confirmed answer for ${std.Code}.`;
            response.SelfAssessment = 'Met';
            response.Status = 'Confirmed';
            response.AuthorType = 'Human';
            response.LastEditedByUserID = applicant.ID;
            response.ConfirmedByUserID = applicant.ID;
            response.ConfirmedAt = new Date();
            await scope.Save(response);
        }

        const document = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, system);
        document.SubjectID = subject.ID;
        document.FileID = file.ID;
        document.FileName = `verify-${tag}.pdf`;
        document.ContentType = 'application/pdf';
        document.SizeBytes = DOC_TEXT.length;
        document.ContentHash = createHash('sha256').update(DOC_TEXT).digest('hex');
        document.ExtractedText = DOC_TEXT;
        document.TextStatus = 'Extracted';
        document.ReadingStatus = 'Complete';
        document.Status = 'Current';
        document.UploadedByUserID = applicant.ID;
        document.UploadedAt = new Date();
        await scope.Save(document);

        const link = await newRecord<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, system);
        link.ApplicationID = application.ID;
        link.SubjectID = subject.ID;
        link.EvidenceDocumentID = document.ID;
        link.FrozenAt = new Date();
        await scope.Save(link);

        return { ApplicationID: application.ID, SubjectID: subject.ID };
    });

    CredentialingServices.Register({ Invitations: fixtureIssuer() });
    const reviewerEmail = `vf.rev.${tag}@example.test`;
    const invited = await new InviteReviewerOperation().Execute(
        { AccreditingOrganizationID: world.OrgA.ID, Email: reviewerEmail, FirstName: 'Verify', LastName: `Rev${tag}` },
        { provider: ctx.Provider, user: world.StaffA },
    );
    Assert(invited.Success, `InviteReviewer (${describe(invited)})`);
    const reviewer = await LoadUserInfo(ctx, reviewerEmail);
    const sectionIDs = tree.Sections.map((s) => s.Section.ID);
    const assigned = await new AssignReviewerOperation().Execute(
        { ApplicationID: created.ApplicationID, ReviewerUserID: reviewer.ID, SectionIDs: sectionIDs, DueAt: null },
        { provider: ctx.Provider, user: world.StaffA },
    );
    Assert(assigned.Success && assigned.Output != null, `AssignReviewer (${describe(assigned)})`);
    const attested = await new AttestNoConflictOperation().Execute(
        { ReviewAssignmentID: assigned.Output.ReviewAssignmentID },
        { provider: ctx.Provider, user: reviewer },
    );
    Assert(attested.Success, `AttestNoConflict (${describe(attested)})`);

    return {
        Tag: tag,
        World: world,
        Tree: tree,
        ApplicationID: created.ApplicationID,
        SubjectID: created.SubjectID,
        PersonID: person.ID,
        Applicant: applicant,
        Reviewer: reviewer,
        Staff: world.StaffA,
        StandardIDByCode: new Map(tree.Sections.flatMap((s) => s.Standards).map((s) => [s.Code, s.ID])),
        SectionIDByNumber: new Map(tree.Sections.map((s) => [s.Section.Number, s.Section.ID])),
    };
}

async function addHostBinding(
    ctx: IntegrationCheckContext,
    s: Scratch,
    code: string,
    resultField: string,
    mode: 'Prefill Only' | 'Verify Only' | 'Both' = 'Verify Only',
    activate = true,
): Promise<string> {
    const saved = await new SaveBindingOperation().Execute(
        {
            StandardID: s.StandardIDByCode.get(code)!,
            SourceType: 'Host Query',
            QueryID: s.World.BindableQuery.QueryID,
            ResultField: resultField,
            PartyParameter: s.World.BindableQuery.PartyParameter,
            Mode: mode,
        },
        { provider: ctx.Provider, user: s.Staff },
    );
    Assert(saved.Success && saved.Output != null, `SaveBinding ${code} (${describe(saved)})`);
    if (activate) {
        const active = await new SetBindingStatusOperation().Execute(
            { ResponseSourceID: saved.Output.ResponseSourceID, To: 'Active' },
            { provider: ctx.Provider, user: s.Staff },
        );
        Assert(active.Success, `Activate binding ${code} (${describe(active)})`);
    }
    return saved.Output.ResponseSourceID;
}

function worker(s: Scratch, seams: ReviewRunQueueSeams = {}): ReviewRunWorker {
    return ReviewRunQueue.CreateWorker({ Seams: { OnlyApplicationIDs: [s.ApplicationID], RetrySpacingMinutes: 0, ...IN_PROCESS_DRAIN, ...seams } });
}

interface RunRow {
    ID: string;
    Kind: string;
    Status: string;
    SectionID: string | null;
    IsSubmissionRun: boolean;
    StandardsRead: number;
    RowsWritten: number;
    Note: string | null;
    StartedAt: Date | null;
    FinishedAt: Date | null;
}

interface ObservationRow {
    ID: string;
    StandardID: string | null;
    AuthorType: string;
    AgentName: string | null;
    ObservationType: string;
    Severity: string;
    Confidence: number | null;
    Body: string;
    Reasoning: string | null;
    Lane: string;
    Status: string;
    Verdict: string | null;
    IsSuperseded: boolean;
    ReviewRunID: string | null;
    AIPromptRunID: string | null;
    ExpectedValue: string | null;
    FoundValue: string | null;
}

async function ordered<T extends object>(ctx: IntegrationCheckContext, entityName: string, filter: string, fields: string[], orderBy: string): Promise<T[]> {
    const res = await View(ctx).RunView<T>({ EntityName: entityName, ExtraFilter: filter, Fields: fields, OrderBy: orderBy, IgnoreMaxRows: true, ResultType: 'simple' }, ctx.User);
    Assert(res.Success, `RunView ${entityName} failed: ${res.ErrorMessage ?? 'unknown'}`);
    return res.Results ?? [];
}

function runs(ctx: IntegrationCheckContext, s: Scratch): Promise<RunRow[]> {
    return ordered<RunRow>(
        ctx,
        CredentialingEntity.ReviewRun,
        `ApplicationID = '${Quote(s.ApplicationID)}'`,
        ['ID', 'Kind', 'Status', 'SectionID', 'IsSubmissionRun', 'StandardsRead', 'RowsWritten', 'Note', 'StartedAt', 'FinishedAt'],
        '__mj_CreatedAt ASC',
    );
}

function observations(ctx: IntegrationCheckContext, s: Scratch): Promise<ObservationRow[]> {
    return ordered<ObservationRow>(
        ctx,
        CredentialingEntity.ReviewObservation,
        `ApplicationID = '${Quote(s.ApplicationID)}'`,
        ['ID', 'StandardID', 'AuthorType', 'AgentName', 'ObservationType', 'Severity', 'Confidence', 'Body', 'Reasoning', 'Lane', 'Status', 'Verdict', 'IsSuperseded', 'ReviewRunID', 'AIPromptRunID', 'ExpectedValue', 'FoundValue'],
        '__mj_CreatedAt ASC',
    );
}

async function requestVerify(ctx: IntegrationCheckContext, s: Scratch, user: UserInfo, sectionID: string | null = null): Promise<RemoteOpResult<{ ReviewRunID: string; AlreadyQueued: boolean }>> {
    return new RequestReviewRunOperation().Execute(
        { ApplicationID: s.ApplicationID, SectionID: sectionID, Kind: 'Verify' },
        { provider: ctx.Provider, user },
    );
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-verify.1',
        Name: 'Equal and NothingToCompare values write no discrepancy',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await createScratch(ctx, {
                Answers: { '1.1': '1,000', '1.2': 'Weekly meetings.' },
                PersonFirstName: '1000.00',
                PersonTitle: null,
            });
            await addHostBinding(ctx, s, '1.1', 'FirstName', 'Verify Only');
            await addHostBinding(ctx, s, '1.2', 'Title', 'Both');
            const judge = new ScriptedJudge(() => {
                throw new Error('judge must not be called for Equal or NothingToCompare');
            });
            CredentialingServices.Register({ Reviewer: new FixtureReviewer(), EquivalenceJudge: judge });

            const req = await requestVerify(ctx, s, s.Staff);
            Assert(req.Success && req.Output != null, `RequestReviewRun Verify (${describe(req)})`);
            await worker(s).DrainOnce();

            const allRuns = await runs(ctx, s);
            AssertEqual(allRuns.length, 1, 'one Verify run');
            AssertEqual(allRuns[0].Status, 'Complete', 'Verify run completed');
            AssertEqual(allRuns[0].StandardsRead, 2, 'two verifiable standards compared');
            AssertEqual(allRuns[0].RowsWritten, 0, 'zero discrepancies written');
            AssertEqual((await observations(ctx, s)).length, 0, 'no observation written');
            AssertEqual(judge.Calls.length, 0, 'judge was not called');
        },
    },
    {
        Id: 'cred-verify.2',
        Name: 'Numeric difference writes a Discrepancy with ExpectedValue, FoundValue, Confidence 1, fixed body, and provenance',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await createScratch(ctx, {
                Answers: { '1.1': '12' },
                PersonTitle: '9',
            });
            await addHostBinding(ctx, s, '1.1', 'Title', 'Verify Only');
            CredentialingServices.Register({ Reviewer: new FixtureReviewer(), EquivalenceJudge: new ScriptedJudge(() => ({ Same: true, Confidence: 1, PromptRunID: null })) });

            const req = await requestVerify(ctx, s, s.Staff);
            Assert(req.Success && req.Output != null, `RequestReviewRun Verify (${describe(req)})`);
            await worker(s).DrainOnce();

            const run = (await runs(ctx, s))[0];
            AssertEqual(run.Status, 'Complete', 'Verify run completed');
            AssertEqual(run.StandardsRead, 1, 'one standard compared');
            AssertEqual(run.RowsWritten, 1, 'one discrepancy written');

            const obs = await observations(ctx, s);
            AssertEqual(obs.length, 1, 'one observation written');
            const row = obs[0];
            const expectedRoute = ObservationRules.Route('Discrepancy', false)[0];
            AssertEqual(row.AuthorType, 'Agent', 'Agent author');
            AssertEqual(row.AgentName, RESPONSE_VERIFIER_AGENT, 'Response Verifier agent');
            AssertEqual(row.ObservationType, expectedRoute.Type, 'Discrepancy type');
            AssertEqual(row.Severity, expectedRoute.Severity, 'severity from routing');
            AssertEqual(row.Lane, expectedRoute.Lane, 'Internal lane');
            AssertEqual(row.Verdict, 'Discrepancy', 'Discrepancy verdict');
            AssertEqual(row.ExpectedValue, '9', 'ExpectedValue holds instance value');
            AssertEqual(row.FoundValue, '12', 'FoundValue holds confirmed answer');
            AssertEqual(Number(row.Confidence), 1, 'Confidence is 1');
            AssertEqual(row.Reasoning, null, 'no model reasoning on deterministic comparison');
            AssertEqual(row.Body, DiscrepancyBody('9', '12'), 'fixed body with both values');

            const prov = await new GetProvenanceOperation().Execute({ ObservationID: row.ID }, { provider: ctx.Provider, user: s.Staff });
            Assert(prov.Success && prov.Output != null, `GetProvenance for discrepancy (${describe(prov)})`);
            AssertEqual(prov.Output.What, DiscrepancyBody('9', '12'), 'provenance What matches discrepancy body');
            AssertEqual(prov.Output.How.RunID?.toLowerCase(), run.ID.toLowerCase(), 'provenance How names the verify run');
            const appDenied = await new GetProvenanceOperation().Execute({ ObservationID: row.ID }, { provider: ctx.Provider, user: s.Applicant });
            Assert(!appDenied.Success && appDenied.ErrorMessage === NOT_FOUND_REASON, 'applicant refused provenance');
        },
    },
    {
        Id: 'cred-verify.3',
        Name: 'Free text judged same writes nothing; judged different writes a Discrepancy with judge confidence and PromptRunID',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const promptRuns = await ordered<{ ID: string }>(
                ctx,
                PROMPT_RUNS_ENTITY,
                `Prompt LIKE 'Credentialing:%' AND Success = 1`,
                ['ID'],
                'RunAt DESC',
            );
            Assert(promptRuns.length > 0, 'at least one credentialing prompt run exists for FK');
            const promptRunID = promptRuns[0].ID;

            const s = await createScratch(ctx, {
                Answers: {
                    '1.1': 'The governing board meets four times per year.',
                    '1.2': 'Complaints are answered within sixty days.',
                },
                PersonFirstName: 'Board meets quarterly.',
                PersonTitle: 'Complaints are answered within thirty days.',
            });
            await addHostBinding(ctx, s, '1.1', 'FirstName', 'Verify Only');
            await addHostBinding(ctx, s, '1.2', 'Title', 'Both');

            const judge = new ScriptedJudge((a) =>
                a === 'Board meets quarterly.'
                    ? { Same: true, Confidence: 0.96, PromptRunID: promptRunID }
                    : { Same: false, Confidence: 0.87, PromptRunID: promptRunID },
            );
            CredentialingServices.Register({ Reviewer: new FixtureReviewer(), EquivalenceJudge: judge });

            const req = await requestVerify(ctx, s, s.Staff);
            Assert(req.Success, `RequestReviewRun Verify (${describe(req)})`);
            await worker(s).DrainOnce();

            AssertEqual(judge.Calls.length, 2, 'judge called for both free-text comparisons');
            const obs = await observations(ctx, s);
            AssertEqual(obs.length, 1, 'only the differing free-text standard gets a discrepancy');
            const row = obs[0];
            AssertEqual(row.StandardID?.toLowerCase(), s.StandardIDByCode.get('1.2')!.toLowerCase(), 'discrepancy on 1.2');
            AssertEqual(row.ExpectedValue, 'Complaints are answered within thirty days.', 'ExpectedValue from instance');
            AssertEqual(row.FoundValue, 'Complaints are answered within sixty days.', 'FoundValue from confirmed answer');
            AssertEqual(Number(row.Confidence), 0.87, 'records judge confidence');
            AssertEqual(row.AIPromptRunID?.toLowerCase(), promptRunID.toLowerCase(), 'records judge PromptRunID');
            AssertEqual(row.Reasoning, null, 'never stores model wording');
            AssertEqual(
                row.Body,
                DiscrepancyBody('Complaints are answered within thirty days.', 'Complaints are answered within sixty days.'),
                'body uses fixed template',
            );
        },
    },
    {
        Id: 'cred-verify.4',
        Name: 'Judge unavailable counts CouldNotJudge, notes the run, and invents no discrepancy',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await createScratch(ctx, {
                Answers: {
                    '1.1': '12',
                    '1.2': 'Complaints are answered within sixty days.',
                },
                PersonFirstName: '9',
                PersonTitle: 'Complaints are answered within thirty days.',
            });
            await addHostBinding(ctx, s, '1.1', 'FirstName', 'Verify Only');
            await addHostBinding(ctx, s, '1.2', 'Title', 'Verify Only');

            const judge = new ScriptedJudge(() => ({ Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' }));
            CredentialingServices.Register({ Reviewer: new FixtureReviewer(), EquivalenceJudge: judge });

            const req = await requestVerify(ctx, s, s.Staff);
            Assert(req.Success, `RequestReviewRun Verify (${describe(req)})`);
            await worker(s).DrainOnce();

            const run = (await runs(ctx, s))[0];
            AssertEqual(run.Status, 'Could Not Run', 'Verify run ended Could Not Run');
            AssertEqual(run.StandardsRead, 2, 'both verifiable standards counted');
            AssertEqual(run.RowsWritten, 1, 'deterministic discrepancy on 1.1 still written');
            Assert(run.Note != null && run.Note.includes('could not'), `run Note explains judge unavailability: ${run.Note}`);

            const obs = await observations(ctx, s);
            AssertEqual(obs.length, 1, 'only 1.1 discrepancy written; nothing invented for 1.2');
            AssertEqual(obs[0].StandardID?.toLowerCase(), s.StandardIDByCode.get('1.1')!.toLowerCase(), 'discrepancy is on 1.1');
        },
    },
    {
        Id: 'cred-verify.5',
        Name: 'A second Verify supersedes only Response Verifier rows and leaves Standards Reviewer rows intact',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await createScratch(ctx, {
                Answers: { '1.1': '12' },
                PersonTitle: '9',
            });
            await addHostBinding(ctx, s, '1.1', 'Title', 'Verify Only');
            const reviewer = new FixtureReviewer();
            CredentialingServices.Register({ Reviewer: reviewer, EquivalenceJudge: new ScriptedJudge(() => ({ Same: true, Confidence: 1, PromptRunID: null })) });

            // Run both Verify and Review first
            Assert((await requestVerify(ctx, s, s.Staff)).Success, 'first Verify requested');
            Assert((await new RequestReviewRunOperation().Execute({ ApplicationID: s.ApplicationID, SectionID: null }, { provider: ctx.Provider, user: s.Staff })).Success, 'Review requested');
            await worker(s).DrainOnce();

            const afterFirst = await observations(ctx, s);
            const firstDisc = afterFirst.find((o) => o.AgentName === RESPONSE_VERIFIER_AGENT && !o.IsSuperseded);
            const reviewerRow = afterFirst.find((o) => o.AgentName === STANDARDS_REVIEWER_AGENT && o.StandardID?.toLowerCase() === s.StandardIDByCode.get('1.1')!.toLowerCase() && !o.IsSuperseded);
            Assert(firstDisc != null && reviewerRow != null, 'both Response Verifier discrepancy and Standards Reviewer finding exist');

            // Also post a human observation on 1.1
            const humanPost = await new PostObservationOperation().Execute(
                { ApplicationID: s.ApplicationID, StandardID: s.StandardIDByCode.get('1.1')!, Body: 'Staff checked the registry.' },
                { provider: ctx.Provider, user: s.Staff },
            );
            Assert(humanPost.Success && humanPost.Output != null, 'human observation posted');

            // Fix host data to match confirmed answer ('12') and run Verify a second time
            const person = await ctx.Provider.GetEntityObject<mjBizAppsCommonPersonEntity>(PEOPLE_ENTITY, ctx.User);
            Assert(await person.Load(s.PersonID), 'load scratch person');
            person.Title = '12';
            await RequireSave(person, 'update person title to match confirmed answer');

            Assert((await requestVerify(ctx, s, s.Staff)).Success, 'second Verify requested');
            await worker(s).DrainOnce();

            const afterSecond = await observations(ctx, s);
            const supersededDisc = afterSecond.find((o) => o.ID.toLowerCase() === firstDisc!.ID.toLowerCase())!;
            const stillCurrentReviewer = afterSecond.find((o) => o.ID.toLowerCase() === reviewerRow!.ID.toLowerCase())!;
            const stillCurrentHuman = afterSecond.find((o) => o.ID.toLowerCase() === humanPost.Output!.ObservationID.toLowerCase())!;
            Assert(supersededDisc.IsSuperseded, 'prior Response Verifier discrepancy was superseded');
            Assert(!stillCurrentReviewer.IsSuperseded, 'Standards Reviewer finding stayed current');
            Assert(!stillCurrentHuman.IsSuperseded, 'human observation stayed current');

            const revWs = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID: s.ApplicationID, SectionID: s.SectionIDByNumber.get('1')! },
                { provider: ctx.Provider, user: s.Reviewer },
            );
            Assert(revWs.Success && revWs.Output != null, 'review workspace after second Verify');
            const std11 = revWs.Output.Standards.find((st) => st.Code === '1.1')!;
            AssertEqual(std11.Response.Status, 'Confirmed', 'response returns to Confirmed once prior discrepancy is superseded');
        },
    },
    {
        Id: 'cred-verify.6',
        Name: 'Submission enqueues Verify before Review, Review waits until Verify finishes, and RequestReviewRun Verify works on demand',
        RequiresMutation: true,
        Fn: async (ctx) => {
            RegisterReviewSubmissionSubscriber();
            const reviewer = new FixtureReviewer();
            CredentialingServices.Register({ Reviewer: reviewer, EquivalenceJudge: new ScriptedJudge(() => ({ Same: true, Confidence: 1, PromptRunID: null })) });

            // Part A: Version with no verify-capable bindings still gets a Verify submission run that completes with 0 compared
            const sNoBinding = await createScratch(ctx, { Dispatched: false });
            AssertEqual(await ApplicationEvents.Dispatch(sNoBinding.ApplicationID), 'Dispatched', 'submission dispatched');
            const submittedRuns = await runs(ctx, sNoBinding);
            AssertEqual(submittedRuns.length, 2, 'submission enqueues Verify and Review');
            Assert(submittedRuns[0].Kind === 'Verify' && submittedRuns[0].IsSubmissionRun, 'Verify enqueued as submission run');
            Assert(submittedRuns[1].Kind === 'Review' && submittedRuns[1].IsSubmissionRun, 'Review enqueued as submission run');

            // Redispatch is idempotent
            await EnqueueSubmissionReview({
                ApplicationID: sNoBinding.ApplicationID,
                SubjectID: sNoBinding.SubjectID,
                ProgramVersionID: sNoBinding.Tree.Version.ID,
                SubmittedAt: new Date(),
            });
            AssertEqual((await runs(ctx, sNoBinding)).length, 2, 'redispatch adds no extra runs');

            // Mark Verify Running without finishing it yet -> Review must NOT be claimable
            const verifyRow = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingReviewRunEntity>(
                CredentialingEntity.ReviewRun,
                SystemUser.Get('Simulating running Verify in cred-verify.6'),
            );
            Assert(await verifyRow.Load(submittedRuns[0].ID), 'load Verify run');
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                verifyRow.Status = 'Running';
                verifyRow.ClaimID = randomUUID().toUpperCase();
                verifyRow.ClaimedAt = new Date();
                verifyRow.StartedAt = new Date();
                verifyRow.Attempts = 1;
                await scope.Save(verifyRow);
            });
            const blockedDrain = await worker(sNoBinding).DrainOnce();
            AssertEqual(blockedDrain.Claimed, 0, 'Review is not claimed while Verify is Running');
            AssertEqual(reviewer.Calls.length, 0, 'StandardsReviewer not called while Verify runs');

            // Finish Verify (now Pending -> DrainOnce runs Verify first then Review)
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                verifyRow.Status = 'Pending';
                verifyRow.ClaimID = null;
                verifyRow.ClaimedAt = null;
                await scope.Save(verifyRow);
            });
            await worker(sNoBinding).DrainOnce();

            const finishedRuns = await runs(ctx, sNoBinding);
            const vRun = finishedRuns.find((r) => r.Kind === 'Verify')!;
            const rRun = finishedRuns.find((r) => r.Kind === 'Review')!;
            AssertEqual(vRun.Status, 'Complete', 'Verify completed');
            AssertEqual(vRun.StandardsRead, 0, 'Verify with no bindings compared 0');
            AssertEqual(rRun.Status, 'Complete', 'Review completed after Verify');
            Assert(
                rRun.StartedAt != null && vRun.FinishedAt != null && new Date(rRun.StartedAt).getTime() >= new Date(vRun.FinishedAt).getTime(),
                'Review started only after Verify finished',
            );

            // Part B: RequestReviewRun Kind='Verify' refuses applicant and OrgB staff
            const appDenied = await requestVerify(ctx, sNoBinding, sNoBinding.Applicant, null);
            Assert(!appDenied.Success && appDenied.ErrorMessage === NOT_FOUND_REASON, 'applicant refused RequestReviewRun Verify');
            const orgBDenied = await requestVerify(ctx, sNoBinding, sNoBinding.World.StaffB, null);
            Assert(!orgBDenied.Success && orgBDenied.ErrorMessage === NOT_FOUND_REASON, 'StaffB refused RequestReviewRun Verify');
        },
    },
    {
        Id: 'cred-verify.7',
        Name: 'Response reads Flagged to applicant and reviewer while a discrepancy is open and returns to Confirmed when resolved',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await createScratch(ctx, {
                Answers: { '1.1': '12' },
                PersonFirstName: '9',
                PersonTitle: '8',
            });
            await addHostBinding(ctx, s, '1.1', 'FirstName', 'Verify Only');
            await addHostBinding(ctx, s, '1.1', 'Title', 'Both');
            CredentialingServices.Register({ Reviewer: new FixtureReviewer(), EquivalenceJudge: new ScriptedJudge(() => ({ Same: true, Confidence: 1, PromptRunID: null })) });

            Assert((await requestVerify(ctx, s, s.Staff)).Success, 'Verify requested');
            await worker(s).DrainOnce();

            const discs = (await observations(ctx, s)).filter((o) => o.ObservationType === 'Discrepancy' && o.Status === 'Open');
            AssertEqual(discs.length, 2, 'two open discrepancies on 1.1 from two bindings');

            // Applicant, Reviewer, and Staff all read Status = 'Flagged'
            const appWs = await new GetApplicationWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID }, { provider: ctx.Provider, user: s.Applicant });
            Assert(appWs.Success && appWs.Output != null, `applicant workspace (${describe(appWs)})`);
            const appStd = appWs.Output.Sections.flatMap((sec) => sec.Standards).find((st) => st.Code === '1.1')!;
            AssertEqual(appStd.Response.Status, 'Flagged', 'applicant sees Flagged');

            // Applicant never sees discrepancy body, ExpectedValue, FoundValue, or agent name
            const appJson = JSON.stringify(appWs.Output);
            Assert(!appJson.includes(RESPONSE_VERIFIER_AGENT), 'applicant never sees Response Verifier');
            Assert(!appJson.includes('Instance data says'), 'applicant never sees discrepancy body');

            const revWs = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID: s.ApplicationID, SectionID: s.SectionIDByNumber.get('1')! },
                { provider: ctx.Provider, user: s.Reviewer },
            );
            Assert(revWs.Success && revWs.Output != null, `review workspace (${describe(revWs)})`);
            AssertEqual(revWs.Output.Standards.find((st) => st.Code === '1.1')!.Response.Status, 'Flagged', 'reviewer sees Flagged');

            const detail = await new GetApplicationDetailOperation().Execute({ ApplicationID: s.ApplicationID }, { provider: ctx.Provider, user: s.Staff });
            Assert(detail.Success && detail.Output != null, `staff detail (${describe(detail)})`);
            AssertEqual(detail.Output.Sections.flatMap((sec) => sec.Standards).find((st) => st.Code === '1.1')!.Response.Status, 'Flagged', 'staff detail sees Flagged');

            // Resolve first discrepancy -> still Flagged because one remains open
            Assert((await new ResolveObservationOperation().Execute({ ObservationID: discs[0].ID }, { provider: ctx.Provider, user: s.Staff })).Success, 'resolve first discrepancy');
            const appMid = await new GetApplicationWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID }, { provider: ctx.Provider, user: s.Applicant });
            AssertEqual(appMid.Output?.Sections.flatMap((sec) => sec.Standards).find((st) => st.Code === '1.1')?.Response.Status, 'Flagged', 'still Flagged while one discrepancy remains open');

            // Resolve last open discrepancy -> returns to Confirmed for both applicant and reviewer
            Assert((await new ResolveObservationOperation().Execute({ ObservationID: discs[1].ID }, { provider: ctx.Provider, user: s.Reviewer })).Success, 'resolve last discrepancy');
            const appAfter = await new GetApplicationWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID }, { provider: ctx.Provider, user: s.Applicant });
            AssertEqual(appAfter.Output?.Sections.flatMap((sec) => sec.Standards).find((st) => st.Code === '1.1')?.Response.Status, 'Confirmed', 'applicant sees Confirmed after last discrepancy resolved');

            const revAfter = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID: s.ApplicationID, SectionID: s.SectionIDByNumber.get('1')! },
                { provider: ctx.Provider, user: s.Reviewer },
            );
            AssertEqual(revAfter.Output?.Standards.find((st) => st.Code === '1.1')?.Response.Status, 'Confirmed', 'reviewer sees Confirmed after last discrepancy resolved');
        },
    },
    {
        Id: 'cred-verify.8',
        Name: 'Prior Response, Proposed, Retired, and Prefill Only bindings are never used for verification',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await createScratch(ctx, {
                Answers: { '1.1': '12', '1.2': '12', '2.1': '12' },
                PersonTitle: '9',
            });

            // 1.1: Active Prefill Only Host Query (must not verify)
            await addHostBinding(ctx, s, '1.1', 'Title', 'Prefill Only', true);
            // 1.2: Proposed Verify Only Host Query (must not verify)
            await addHostBinding(ctx, s, '1.2', 'Title', 'Verify Only', false);
            // 2.1: Active Prior Response (refuses Verify Only; saved as Prefill Only and must not verify)
            const priorRefused = await new SaveBindingOperation().Execute(
                { StandardID: s.StandardIDByCode.get('2.1')!, SourceType: 'Prior Response', Mode: 'Verify Only' },
                { provider: ctx.Provider, user: s.Staff },
            );
            Assert(!priorRefused.Success, 'SaveBinding refuses Prior Response with Mode Verify Only');
            const priorSaved = await new SaveBindingOperation().Execute(
                { StandardID: s.StandardIDByCode.get('2.1')!, SourceType: 'Prior Response', Mode: 'Prefill Only' },
                { provider: ctx.Provider, user: s.Staff },
            );
            Assert(priorSaved.Success && priorSaved.Output != null, 'save Prior Response binding');
            Assert((await new SetBindingStatusOperation().Execute({ ResponseSourceID: priorSaved.Output.ResponseSourceID, To: 'Active' }, { provider: ctx.Provider, user: s.Staff })).Success, 'activate Prior Response');

            // Also test Retired Verify Only binding on 1.2
            const retiredId = await addHostBinding(ctx, s, '1.2', 'FirstName', 'Verify Only', true);
            Assert((await new SetBindingStatusOperation().Execute({ ResponseSourceID: retiredId, To: 'Retired' }, { provider: ctx.Provider, user: s.Staff })).Success, 'retire binding');

            CredentialingServices.Register({ Reviewer: new FixtureReviewer(), EquivalenceJudge: new ScriptedJudge(() => ({ Same: true, Confidence: 1, PromptRunID: null })) });
            Assert((await requestVerify(ctx, s, s.Staff)).Success, 'Verify requested');
            await worker(s).DrainOnce();

            const run = (await runs(ctx, s))[0];
            AssertEqual(run.Status, 'Complete', 'Verify completed');
            AssertEqual(run.StandardsRead, 0, 'zero standards verified');
            AssertEqual(run.RowsWritten, 0, 'zero discrepancies written');
            AssertEqual((await observations(ctx, s)).length, 0, 'no observations written');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
