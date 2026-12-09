/**
 * `cred-review-run` — server-transport checks for the AI review run queue (review plan Task 8,
 * `CRD-22 - Review run`): the submission subscriber, `RequestReviewRun`, the queue's claims,
 * checkpoints, renewal and takeover, the `ObservationWriter`'s routing and refusals, the applicant's
 * view of the rows, and `GetProvenance`. The Standards Reviewer is a fixture whose answers are keyed
 * by standard code (`CredentialingServices.Register({ Reviewer })`); every check builds its own scratch
 * program, subject, applicant and reviewer, and drains only its own applications.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AI_REVIEW_NOT_FINISHED_MESSAGE,
    AiReviewCouldNotRunMessage,
    AssignReviewerOperation,
    AttestNoConflictOperation,
    CredentialingEntity,
    GetApplicationWorkspaceOperation,
    GetProvenanceOperation,
    GetReviewWorkspaceOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    ObservationRules,
    ReactToObservationOperation,
    RefusedFindingsNote,
    RequestReviewRunOperation,
    RUN_FAILED_FINAL_NOTE,
    RUN_FAILED_RETRY_NOTE,
    STANDARDS_REVIEWER_AGENT,
    type EvaluationMode,
} from '@mj-biz-apps/credentialing-core';
import {
    ApplicationEvents,
    CREDENTIALING_TOPICS,
    CredentialingServices,
    REVIEW_RUN_QUEUE_SWITCH,
    ReviewRunHandler,
    type ReviewRunMessage,
    EnqueueSubmissionReview,
    OperationWrite,
    RegisterReviewSubmissionSubscriber,
    ReviewRunQueue,
    SystemUser,
    WorkspaceSeams,
    type ContextPacket,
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
    mjBizAppsCredentialingExtractionEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { WorkContext, WorkMessage, WorkOutcome } from '@memberjunction/work-queue-core';
import { FindRows, LoadUserInfo, Quote, RequireSave, View } from '../wire.js';
import { HeldQueueWork, IN_PROCESS_DRAIN, LetQueueWork } from '../queue-hold.js';
import { SetEvaluationMode } from '../world/evaluation-modes.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree, type StandardSpec } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';
import { UUIDsEqual } from '@memberjunction/global';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const FILES_ENTITY = 'MJ: Files';
const STORAGE_PROVIDER_ENTITY = 'MJ: File Storage Providers';
const PROMPT_RUNS_ENTITY = 'MJ: AI Prompt Runs';

/** The scratch document's stored text; the fixture's quotes are located in it. */
const DOCUMENT_TEXT =
    'Governance minutes.\nThe board approved the written governance policy on 3 March 2026.\nComplaints are logged on the day they arrive and answered within thirty days.\n';
const QUOTE = 'The board approved the written governance policy on 3 March 2026.';
const ABSENT_QUOTE = 'The board approved a budget of nine million dollars for 2031.';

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

function gate(): { Promise: Promise<void>; Open: () => void } {
    let open!: () => void;
    const promise = new Promise<void>((resolve) => (open = resolve));
    return { Promise: promise, Open: open };
}

/** A Standards Reviewer whose answers are keyed by standard code; it records every call. */
class FixtureReviewer implements StandardsReviewer {
    public readonly Calls: string[] = [];
    public readonly Answers = new Map<string, ReviewerAnswer>();
    public Packets: ContextPacket[] = [];

    public constructor(private readonly tag: string) {}

    public async Review(packet: ContextPacket): Promise<ReviewerAnswer> {
        this.Calls.push(packet.Standard.Code);
        this.Packets.push(packet);
        return this.Answers.get(packet.Standard.Code) ?? FixtureReviewer.deficient(packet.Standard.Code, this.tag);
    }

    public async Summarize(findings: readonly string[]): Promise<SummaryAnswer> {
        return { Kind: 'Summary', Text: `Fixture summary of ${findings.length} findings.`, PromptRunID: null };
    }

    public static deficient(code: string, tag: string): ReviewerAnswer {
        return { Kind: 'Verdict', Verdict: 'Deficient', Body: `Fixture finding on ${code} (${tag}).`, Reasoning: `Fixture reasoning on ${code}.`, Confidence: 0.7, BoardAction: false, Excerpt: null, DocumentID: null, PromptRunID: null };
    }
}

function fixtureIssuer(): InvitationIssuer {
    return {
        async IssueApplicantLink(email: string) {
            return { EmailSent: false, InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_review_run_${encodeURIComponent(email)}`, ExpiresAt: new Date(Date.now() + 3_600_000) };
        },
        async IssueRoleLink(email: string, role: ExternalCredentialingRole) {
            return { EmailSent: false, InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_review_run_${encodeURIComponent(role)}_${encodeURIComponent(email)}`, ExpiresAt: new Date(Date.now() + 3_600_000) };
        },
    };
}

/** One standard of a scratch tree, with the mode the check gives it. */
interface ScratchStandard {
    Section: '1' | '2';
    Code: string;
    ResponseType: StandardSpec['ResponseType'];
    Mode: EvaluationMode;
}

/** The default scratch tree: one standard of each mode, an Evidence standard in each section. */
const DEFAULT_STANDARDS: ScratchStandard[] = [
    { Section: '1', Code: '1.1', ResponseType: 'Narrative', Mode: 'AI Assisted' },
    { Section: '1', Code: '1.2', ResponseType: 'Evidence', Mode: 'AI Automated' },
    { Section: '1', Code: '1.3', ResponseType: 'Narrative', Mode: 'Human Only' },
    { Section: '2', Code: '2.1', ResponseType: 'Narrative', Mode: 'AI Assisted' },
    { Section: '2', Code: '2.2', ResponseType: 'Evidence', Mode: 'AI Assisted' },
];

/** Everything one check's scratch review needs. */
interface Scratch {
    Tag: string;
    Tree: ProgramTree;
    ApplicationID: string;
    SubjectID: string;
    DocumentID: string;
    Applicant: UserInfo;
    Reviewer: UserInfo;
    Staff: UserInfo;
    Fixture: FixtureReviewer;
    StandardIDByCode: Map<string, string>;
    SectionIDByNumber: Map<string, string>;
}

async function scratchTree(ctx: IntegrationCheckContext, world: CredentialingWorld, tag: string, standards: ScratchStandard[]): Promise<ProgramTree> {
    const spec = (section: '1' | '2'): StandardSpec[] =>
        standards.filter((s) => s.Section === section).map((s, i) => ({ Code: s.Code, Statement: `Review run check standard ${s.Code} (${tag}).`, ResponseType: s.ResponseType, Sequence: i + 1 }));
    const sections = [
        { Number: '1', Name: 'Governance', Sequence: 1, Standards: spec('1') },
        { Number: '2', Name: 'Operations', Sequence: 2, Standards: spec('2') },
    ].filter((s) => s.Standards.length > 0);
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: { Name: `Review Run Program ${tag}`, ProgramType: 'Recognition', SubjectType: 'Organization', SubjectNoun: 'organization', CredentialPrefix: `RR${tag.slice(0, 6).toUpperCase()}` },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: sections,
            DocumentRequirements: [{ Name: 'Policy document', Sequence: 1 }],
        },
        ctx.User,
    );
    tree.Version.AgentObservationsVisibleToReviewers = true;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating the review run check version');
    for (const standard of tree.Sections.flatMap((s) => s.Standards)) {
        const mode = standards.find((s) => s.Code === standard.Code)?.Mode ?? 'Human Only';
        await SetEvaluationMode(ctx, standard.ID, mode);
    }
    return tree;
}

/** A scratch subject with its own applicant, an In Review application with confirmed answers, and one frozen document. */
async function scratchApplication(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tree: ProgramTree,
    tag: string,
    options: { Dispatched: boolean },
): Promise<{ ApplicationID: string; SubjectID: string; DocumentID: string; Applicant: UserInfo }> {
    const system = SystemUser.Get('Creating a scratch application for the review run checks');
    const applicant = await EnsureUser(ctx, `rr.applicant.${tag}@example.test`, `ReviewRun${tag}`, [APPLICANT_ROLE], 'Applicant');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = `First${tag}`;
    person.LastName = `Last${tag}`;
    person.Email = `rr.person.${tag}@example.test`;
    await RequireSave(person, 'review run check person');
    const providers = await FindRows<{ ID: string }>(ctx, STORAGE_PROVIDER_ENTITY, `Name = 'External URL'`, ['ID']);
    Assert(providers.length > 0, 'the External URL storage provider exists');
    const file = await newRecord<MJFileEntity>(ctx, FILES_ENTITY, system);
    file.Name = `minutes-${tag}.pdf`;
    file.ContentType = 'application/pdf';
    file.ProviderID = providers[0].ID;
    file.ProviderKey = `credentialing-evidence/review-run-check/${tag}/minutes.pdf`;
    file.Status = 'Uploaded';
    await RequireSave(file, 'review run check file');

    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Review Run Subject ${tag}`;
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
        application.SubmissionDispatchedAt = options.Dispatched ? new Date() : null;
        application.StageEnteredAt = new Date();
        await scope.Save(application);

        for (const standard of tree.Sections.flatMap((s) => s.Standards)) {
            const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            response.ApplicationID = application.ID;
            response.StandardID = standard.ID;
            response.SubjectID = subject.ID;
            response.ResponseText = `Our confirmed answer to ${standard.Code}.`;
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
        document.FileName = `minutes-${tag}.pdf`;
        document.ContentType = 'application/pdf';
        document.SizeBytes = DOCUMENT_TEXT.length;
        document.ContentHash = createHash('sha256').update(DOCUMENT_TEXT).digest('hex');
        document.ExtractedText = DOCUMENT_TEXT;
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
        return { ApplicationID: application.ID, SubjectID: subject.ID, DocumentID: document.ID, Applicant: applicant };
    });
}

/** A scratch reviewer of OrgA, assigned to `sectionIDs` of the application, with no conflict attested. */
async function scratchReviewer(ctx: IntegrationCheckContext, world: CredentialingWorld, applicationID: string, sectionIDs: string[], tag: string): Promise<UserInfo> {
    CredentialingServices.Register({ Invitations: fixtureIssuer() });
    const email = `rr.reviewer.${tag}.${runHex()}@example.test`;
    const invited = await new InviteReviewerOperation().Execute(
        { AccreditingOrganizationID: world.OrgA.ID, Email: email, FirstName: 'Scratch', LastName: `Reviewer${tag}` },
        { provider: ctx.Provider, user: world.StaffA },
    );
    Assert(invited.Success && invited.Output != null, `InviteReviewer (${describe(invited)})`);
    const reviewer = await LoadUserInfo(ctx, email);
    const assigned = await new AssignReviewerOperation().Execute({ ApplicationID: applicationID, ReviewerUserID: reviewer.ID, SectionIDs: sectionIDs, DueAt: null }, { provider: ctx.Provider, user: world.StaffA });
    Assert(assigned.Success && assigned.Output != null, `AssignReviewer (${describe(assigned)})`);
    const attested = await new AttestNoConflictOperation().Execute({ ReviewAssignmentID: assigned.Output.ReviewAssignmentID }, { provider: ctx.Provider, user: reviewer });
    Assert(attested.Success, `AttestNoConflict (${describe(attested)})`);
    return reviewer;
}

async function scratch(ctx: IntegrationCheckContext, options: { Standards?: ScratchStandard[]; Dispatched?: boolean } = {}): Promise<Scratch> {
    const world = await GetOrLoadWorld(ctx);
    const tag = runHex();
    const tree = await scratchTree(ctx, world, tag, options.Standards ?? DEFAULT_STANDARDS);
    const app = await scratchApplication(ctx, world, tree, tag, { Dispatched: options.Dispatched ?? true });
    const sectionIDs = tree.Sections.map((s) => s.Section.ID);
    const reviewer = await scratchReviewer(ctx, world, app.ApplicationID, sectionIDs, tag);
    const fixture = new FixtureReviewer(tag);
    CredentialingServices.Register({ Reviewer: fixture });
    return {
        Tag: tag,
        Tree: tree,
        ...app,
        Reviewer: reviewer,
        Staff: world.StaffA,
        Fixture: fixture,
        StandardIDByCode: new Map(tree.Sections.flatMap((s) => s.Standards).map((s) => [s.Code, s.ID])),
        SectionIDByNumber: new Map(tree.Sections.map((s) => [s.Section.Number, s.Section.ID])),
    };
}

/** A queue that sees only this check's application. */
function worker(s: Scratch, seams: ReviewRunQueueSeams = {}): ReviewRunWorker {
    return ReviewRunQueue.CreateWorker({ Seams: { OnlyApplicationIDs: [s.ApplicationID], RetrySpacingMinutes: 0, ...IN_PROCESS_DRAIN, ...seams } });
}

interface RunRow {
    ID: string;
    Kind: string;
    Status: string;
    SectionID: string | null;
    IsSubmissionRun: boolean;
    RequestedByUserID: string | null;
    Attempts: number;
    StandardsRead: number;
    RowsWritten: number;
    RowsRefused: number;
    Note: string | null;
    Summary: string | null;
    StartedAt: Date | null;
    FinishedAt: Date | null;
    ClaimID: string | null;
}

interface ObservationRow {
    ID: string;
    StandardID: string | null;
    AuthorType: string;
    AgentName: string | null;
    ObservationType: string;
    Severity: string;
    Lane: string;
    Verdict: string | null;
    Body: string;
    Reasoning: string | null;
    IsBoardAction: boolean;
    IsAutomatedResult: boolean;
    IsSuperseded: boolean;
    ReviewRunID: string | null;
    AIPromptRunID: string | null;
    EvidenceDocumentID: string | null;
    Excerpt: string | null;
    StartOffset: number | null;
    EndOffset: number | null;
}

const RUN_FIELDS = ['ID', 'Kind', 'Status', 'SectionID', 'IsSubmissionRun', 'RequestedByUserID', 'Attempts', 'StandardsRead', 'RowsWritten', 'RowsRefused', 'Note', 'Summary', 'StartedAt', 'FinishedAt', 'ClaimID'];
const OBSERVATION_FIELDS = [
    'ID',
    'StandardID',
    'AuthorType',
    'AgentName',
    'ObservationType',
    'Severity',
    'Lane',
    'Verdict',
    'Body',
    'Reasoning',
    'IsBoardAction',
    'IsAutomatedResult',
    'IsSuperseded',
    'ReviewRunID',
    'AIPromptRunID',
    'EvidenceDocumentID',
    'Excerpt',
    'StartOffset',
    'EndOffset',
];

/** A simple view as the context user, in `orderBy` order; throws when it fails. */
async function ordered<T extends object>(ctx: IntegrationCheckContext, entityName: string, filter: string, fields: string[], orderBy: string): Promise<T[]> {
    const res = await View(ctx).RunView<T>({ EntityName: entityName, ExtraFilter: filter, Fields: fields, OrderBy: orderBy, IgnoreMaxRows: true, ResultType: 'simple' }, ctx.User);
    Assert(res.Success, `RunView ${entityName} failed: ${res.ErrorMessage ?? 'unknown'}`);
    return res.Results ?? [];
}

function runs(ctx: IntegrationCheckContext, s: Scratch): Promise<RunRow[]> {
    return ordered<RunRow>(ctx, CredentialingEntity.ReviewRun, `ApplicationID = '${Quote(s.ApplicationID)}'`, RUN_FIELDS, '__mj_CreatedAt ASC');
}

function observations(ctx: IntegrationCheckContext, s: Scratch, extra = ''): Promise<ObservationRow[]> {
    return ordered<ObservationRow>(ctx, CredentialingEntity.ReviewObservation, `ApplicationID = '${Quote(s.ApplicationID)}'${extra}`, OBSERVATION_FIELDS, '__mj_CreatedAt ASC');
}

function codeOf(s: Scratch, standardID: string | null): string {
    for (const [code, id] of s.StandardIDByCode) {
        if (standardID != null && UUIDsEqual(id, standardID)) return code;
    }
    return '?';
}

/** The run's current main finding (not the automated result, not the board flag) on one standard. */
function finding(rows: ObservationRow[], s: Scratch, code: string): ObservationRow | undefined {
    return rows.find((r) => codeOf(s, r.StandardID) === code && !r.IsSuperseded && !r.IsAutomatedResult && !r.IsBoardAction && r.AuthorType === 'Agent');
}

async function requestRun(ctx: IntegrationCheckContext, s: Scratch, user: UserInfo, sectionID: string | null): Promise<RemoteOpResult<{ ReviewRunID: string; AlreadyQueued: boolean }>> {
    return new RequestReviewRunOperation().Execute({ ApplicationID: s.ApplicationID, SectionID: sectionID }, { provider: ctx.Provider, user });
}

async function react(ctx: IntegrationCheckContext, s: Scratch, observationID: string, reaction: 'Agree' | 'Disagree' = 'Agree'): Promise<RemoteOpResult<unknown>> {
    return new ReactToObservationOperation().Execute(
        { ObservationID: observationID, Reaction: reaction, Rationale: reaction === 'Disagree' ? 'The minutes show it.' : undefined },
        { provider: ctx.Provider, user: s.Reviewer },
    );
}

/** Runs one whole-application review on request of staff and drains it. */
async function fullRun(ctx: IntegrationCheckContext, s: Scratch): Promise<RunRow> {
    const requested = await requestRun(ctx, s, s.Staff, null);
    Assert(requested.Success && requested.Output != null, `RequestReviewRun as staff (${describe(requested)})`);
    await worker(s).DrainOnce();
    const run = (await runs(ctx, s)).find((r) => r.ID.toLowerCase() === requested.Output!.ReviewRunID.toLowerCase());
    Assert(run != null, 'the requested run exists');
    return run;
}

/** The work-queue subscription that works review runs, as the database holds it. */
const REVIEW_RUN_SUBSCRIPTION = 'credentialing.review-runs.run';

interface SubscriptionRow {
    ID: string;
    PartitionMode: string;
    MaxAttempts: number;
    HandlerKey: string;
    Status: string;
}

async function reviewRunSubscription(ctx: IntegrationCheckContext): Promise<SubscriptionRow> {
    const [row] = await FindRows<SubscriptionRow>(ctx, 'MJ: Work Queue Subscriptions', `Name = '${REVIEW_RUN_SUBSCRIPTION}'`, ['ID', 'PartitionMode', 'MaxAttempts', 'HandlerKey', 'Status'], SystemUser.Get('Reading the review-run subscription'));
    Assert(row != null, `the ${REVIEW_RUN_SUBSCRIPTION} subscription exists (metadata/work-queue-subscriptions)`);
    return row;
}

/** The review-run messages this process held back for the check's application (queue-hold.ts), as the handler receives them. */
function heldRunMessages(s: Scratch): WorkMessage<ReviewRunMessage>[] {
    return HeldQueueWork(CREDENTIALING_TOPICS.ReviewRuns, s.ApplicationID).map(
        (m) => ({ Payload: m.Request.Payload, PartitionKey: m.Request.PartitionKey }) as Partial<WorkMessage<ReviewRunMessage>> as WorkMessage<ReviewRunMessage>,
    );
}

/** A `WorkContext` for one delivery the check runs in-process. */
function deliveryContext(attempt: number, maxAttempts: number): WorkContext {
    const log = { Info: () => undefined, Warn: () => undefined, Error: () => undefined };
    return { Attempt: attempt, MaxAttempts: maxAttempts, Signal: new AbortController().signal, Log: log, SubscriptionName: REVIEW_RUN_SUBSCRIPTION } as Partial<WorkContext> as WorkContext;
}

async function waitUntil(done: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await done()) return true;
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return done();
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-review-run.1',
        Name: 'submission enqueues one Review run; a redispatched submission adds none and supersedes nothing; a staff re-run while one runs waits and starts afterwards',
        RequiresMutation: true,
        Fn: async (ctx) => {
            RegisterReviewSubmissionSubscriber();
            const s = await scratch(ctx, { Dispatched: false });
            AssertEqual(await ApplicationEvents.Dispatch(s.ApplicationID), 'Dispatched', 'the submission event was dispatched');
            let all = await runs(ctx, s);
            AssertEqual(all.length, 2, 'Verify and Review runs after the submission event');
            const subVerify = all.find((r) => r.Kind === 'Verify');
            const subReview = all.find((r) => r.Kind === 'Review');
            Assert(subVerify != null && subVerify.IsSubmissionRun && subVerify.Status === 'Pending', 'a pending submission Verify run');
            Assert(subReview != null && subReview.IsSubmissionRun && subReview.Status === 'Pending' && subReview.RequestedByUserID == null, 'a pending submission Review run');
            await worker(s).DrainOnce();
            all = await runs(ctx, s);
            AssertEqual(all.find((r) => r.Kind === 'Verify')!.Status, 'Complete', 'the submission Verify run completed');
            AssertEqual(all.find((r) => r.Kind === 'Review')!.Status, 'Complete', 'the submission Review run completed');
            const rowsBefore = await observations(ctx, s);

            await EnqueueSubmissionReview({ ApplicationID: s.ApplicationID, SubjectID: s.SubjectID, ProgramVersionID: s.Tree.Version.ID, SubmittedAt: new Date() });
            all = await runs(ctx, s);
            AssertEqual(all.filter((r) => r.IsSubmissionRun).length, 2, 'still two submission runs after the event is dispatched again');
            AssertEqual(all.length, 2, 'no run was added');
            await worker(s).DrainOnce();
            const rowsAfter = await observations(ctx, s);
            AssertEqual(rowsAfter.filter((r) => r.IsSuperseded).length, 0, 'no row superseded');
            AssertEqual(rowsAfter.length, rowsBefore.length, 'no row added');

            const staffRun = await requestRun(ctx, s, s.Staff, null);
            Assert(staffRun.Success && staffRun.Output != null && !staffRun.Output.AlreadyQueued, `a staff re-run is queued (${describe(staffRun)})`);
            const extra: Array<{ ReviewRunID: string; AlreadyQueued: boolean }> = [];
            const first = worker(s, {
                BeforeStandard: async (runID) => {
                    if (extra.length === 0 && runID.toLowerCase() === staffRun.Output!.ReviewRunID.toLowerCase()) {
                        for (let i = 0; i < 2; i++) {
                            const asked = await requestRun(ctx, s, s.Staff, null);
                            Assert(asked.Success && asked.Output != null, `a re-run asked while one runs (${describe(asked)})`);
                            extra.push(asked.Output);
                        }
                    }
                },
            });
            await first.DrainOnce();
            Assert(!extra[0].AlreadyQueued && extra[1].AlreadyQueued && UUIDsEqual(extra[0].ReviewRunID, extra[1].ReviewRunID), 'one extra Pending run (the second ask returned it)');
            all = await runs(ctx, s);
            AssertEqual(all.length, 4, 'the submission Verify run, the submission Review run, the staff run and one extra run');
            const running = all.find((r) => r.ID.toLowerCase() === staffRun.Output!.ReviewRunID.toLowerCase())!;
            const later = all.find((r) => r.ID.toLowerCase() === extra[0].ReviewRunID.toLowerCase())!;
            Assert(running.Status === 'Complete' && later.Status === 'Complete', 'both re-runs completed');
            Assert(later.StartedAt != null && running.FinishedAt != null && new Date(later.StartedAt).getTime() >= new Date(running.FinishedAt).getTime(), 'the extra run started after the running one ended');
        },
    },
    {
        Id: 'cred-review-run.2',
        Name: 'a drain writes one routed row per AI-reviewed standard, linked to the run, with checkpoints, counts, a summary and the staff notification; the workspace says when the review has not finished',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            const requested = await requestRun(ctx, s, s.Staff, null);
            Assert(requested.Success && requested.Output != null, `RequestReviewRun (${describe(requested)})`);
            const waiting = await new GetReviewWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID, SectionID: s.SectionIDByNumber.get('1')! }, { provider: ctx.Provider, user: s.Staff });
            Assert(waiting.Success && waiting.Output != null, `workspace (${describe(waiting)})`);
            AssertEqual(waiting.Output.Header.AIReview.Message, AI_REVIEW_NOT_FINISHED_MESSAGE, 'the workspace says the review has not finished');
            Assert(waiting.Output.Header.AIReview.CanRequest, 'staff may re-run the review');

            await worker(s).DrainOnce();
            const run = (await runs(ctx, s))[0];
            AssertEqual(run.Status, 'Complete', 'the run completed');
            AssertEqual(run.StandardsRead, 4, 'four AI-reviewed standards read');
            AssertEqual(run.RowsWritten, 5, 'four findings and one automated result written');
            AssertEqual(run.RowsRefused, 0, 'nothing refused');
            AssertEqual(run.Summary, 'Fixture summary of 4 findings.', 'the summary is over the run\'s own four findings');
            Assert(run.ClaimID == null && run.FinishedAt != null, 'the claim is cleared and the run finished');
            const routed = ObservationRules.Route('Deficient', false)[0];
            const rows = await observations(ctx, s);
            for (const code of ['1.1', '1.2', '2.1', '2.2']) {
                const mains = rows.filter((r) => codeOf(s, r.StandardID) === code && !r.IsAutomatedResult);
                AssertEqual(mains.length, 1, `one finding on ${code}`);
                const row = mains[0];
                Assert(row.AuthorType === 'Agent' && row.AgentName === STANDARDS_REVIEWER_AGENT, `${code}: an Agent row of the Standards Reviewer`);
                Assert(row.ObservationType === routed.Type && row.Severity === routed.Severity && row.Lane === routed.Lane, `${code}: routed type, severity and lane`);
                AssertEqual(row.ReviewRunID?.toLowerCase(), run.ID.toLowerCase(), `${code}: linked to the run`);
            }
            const checkpoints = await FindRows<{ StandardID: string; Outcome: string }>(ctx, CredentialingEntity.ReviewRunStandard, `ReviewRunID = '${Quote(run.ID)}'`, ['StandardID', 'Outcome']);
            AssertEqual(checkpoints.length, 4, 'one checkpoint per AI-reviewed standard');
            Assert(checkpoints.every((c) => c.Outcome === 'Written'), 'every checkpoint Written');
            const notes = await FindRows<{ EventKey: string; TypeName: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey = 'run:${run.ID.toLowerCase()}:completed:${s.Staff.ID.toLowerCase()}'`, ['EventKey', 'TypeName']);
            AssertEqual(notes.length, 1, 'staff got the Agent run completed notification');
            AssertEqual(notes[0].TypeName, 'Agent run completed', 'notification type');
            const done = await new GetReviewWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID, SectionID: s.SectionIDByNumber.get('1')! }, { provider: ctx.Provider, user: s.Staff });
            AssertEqual(done.Output?.Header.AIReview.State, 'Complete', 'the workspace shows the review complete');
            AssertEqual(done.Output?.Header.AIReview.Message ?? null, null, 'no message once complete');
        },
    },
    {
        Id: 'cred-review-run.3',
        Name: 're-running a section supersedes only that section\'s Agent rows and keeps their reactions; out-of-scope and applicant requests are refused',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            await fullRun(ctx, s);
            const before = await observations(ctx, s);
            const kept = finding(before, s, '1.1')!;
            const replaced = finding(before, s, '2.1')!;
            Assert((await react(ctx, s, kept.ID)).Success && (await react(ctx, s, replaced.ID, 'Disagree')).Success, 'the reviewer reacted to 1.1 and 2.1');

            const sectionTwo = s.SectionIDByNumber.get('2')!;
            const asked = await requestRun(ctx, s, s.Reviewer, sectionTwo);
            Assert(asked.Success && asked.Output != null && !asked.Output.AlreadyQueued, `the reviewer asked for section 2 again (${describe(asked)})`);
            await worker(s).DrainOnce();

            const after = await observations(ctx, s);
            const superseded = after.filter((r) => r.IsSuperseded).map((r) => codeOf(s, r.StandardID)).sort();
            AssertEqual(JSON.stringify(superseded), JSON.stringify(['2.1', '2.2']), 'only section 2\'s rows were superseded');
            AssertEqual(finding(after, s, '1.1')?.ID, kept.ID, '1.1\'s row is still current');
            Assert(finding(after, s, '2.1') != null && !UUIDsEqual(finding(after, s, '2.1')!.ID, replaced.ID), '2.1 has a new current row');
            const reactions = await FindRows<{ ReviewObservationID: string; IsCurrent: boolean }>(ctx, CredentialingEntity.ObservationReaction, `ReviewObservationID IN ('${Quote(kept.ID)}', '${Quote(replaced.ID)}')`, ['ReviewObservationID', 'IsCurrent']);
            AssertEqual(reactions.filter((r) => r.IsCurrent).length, 2, 'both reactions are kept, the superseded row\'s included');

            const world = await GetOrLoadWorld(ctx);
            const narrow = await scratchReviewer(ctx, world, s.ApplicationID, [s.SectionIDByNumber.get('1')!], `${s.Tag}n`);
            const outOfScope = await requestRun(ctx, s, narrow, sectionTwo);
            Assert(!outOfScope.Success && outOfScope.ErrorMessage === NOT_FOUND_REASON, `a reviewer cannot re-run a section out of scope (${describe(outOfScope)})`);
            const wholeApp = await requestRun(ctx, s, narrow, null);
            Assert(!wholeApp.Success && wholeApp.ErrorMessage === NOT_FOUND_REASON, `a reviewer cannot re-run the whole application (${describe(wholeApp)})`);
            const applicant = await requestRun(ctx, s, s.Applicant, null);
            Assert(!applicant.Success && applicant.ErrorMessage === NOT_FOUND_REASON, `an applicant cannot request a run (${describe(applicant)})`);
            const otherStaff = await requestRun(ctx, s, world.StaffB, null);
            Assert(!otherStaff.Success && otherStaff.ErrorMessage === NOT_FOUND_REASON, `staff of another organization cannot request a run (${describe(otherStaff)})`);
        },
    },
    {
        Id: 'cred-review-run.4',
        Name: 'an AI Automated standard gets one automated-result row carrying the verdict, and it is not open to reactions',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            await fullRun(ctx, s);
            const automated = (await observations(ctx, s)).filter((r) => r.IsAutomatedResult);
            AssertEqual(automated.length, 1, 'one automated-result row');
            AssertEqual(codeOf(s, automated[0].StandardID), '1.2', 'on the AI Automated standard');
            AssertEqual(automated[0].Verdict, 'Deficient', 'carrying the verdict');
            const refused = await react(ctx, s, automated[0].ID);
            Assert(!refused.Success && (refused.ErrorMessage ?? '').startsWith('This is the automatic result for this standard.'), `the automated result is unreactable (${describe(refused)})`);
        },
    },
    {
        Id: 'cred-review-run.5',
        Name: 'Human Only standards are skipped: no model call, no checkpoint, no row',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            const run = await fullRun(ctx, s);
            Assert(!s.Fixture.Calls.includes('1.3'), 'the reviewer was never asked about 1.3');
            const humanOnly = s.StandardIDByCode.get('1.3')!;
            AssertEqual((await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewRunStandard, `ReviewRunID = '${Quote(run.ID)}' AND StandardID = '${Quote(humanOnly)}'`, ['ID'])).length, 0, 'no checkpoint for 1.3');
            AssertEqual((await observations(ctx, s, ` AND StandardID = '${Quote(humanOnly)}'`)).length, 0, 'no row on 1.3');
        },
    },
    {
        Id: 'cred-review-run.6',
        Name: 'a quote absent from the document is refused on an Evidence standard and counted; the run ends Failed with the sentence; a located quote is anchored in the stored text',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            s.Fixture.Answers.set('2.2', { Kind: 'Verdict', Verdict: 'Met', Body: `Fabricated (${s.Tag}).`, Reasoning: 'R.', Confidence: 0.9, BoardAction: false, Excerpt: ABSENT_QUOTE, DocumentID: s.DocumentID, PromptRunID: null });
            s.Fixture.Answers.set('1.2', { Kind: 'Verdict', Verdict: 'Met', Body: `Located (${s.Tag}).`, Reasoning: 'R.', Confidence: 0.9, BoardAction: false, Excerpt: QUOTE, DocumentID: s.DocumentID, PromptRunID: null });
            const run = await fullRun(ctx, s);
            AssertEqual(run.Status, 'Failed', 'the run failed');
            AssertEqual(run.RowsRefused, 1, 'one refused finding');
            AssertEqual(run.Note, RefusedFindingsNote(1), 'the run names the refusal');
            Assert(run.FinishedAt != null, 'the run is finished (nothing to retry)');
            const rows = await observations(ctx, s);
            AssertEqual(rows.filter((r) => codeOf(s, r.StandardID) === '2.2').length, 0, 'nothing stored for the fabricated quote');
            const located = finding(rows, s, '1.2')!;
            Assert(UUIDsEqual(located.EvidenceDocumentID, s.DocumentID) && located.StartOffset != null && located.EndOffset != null, 'the located quote carries its document and span');
            AssertEqual(DOCUMENT_TEXT.slice(located.StartOffset!, located.EndOffset!), QUOTE, 'the span is the quote in the stored text');
            const outcomes = await FindRows<{ StandardID: string; Outcome: string }>(ctx, CredentialingEntity.ReviewRunStandard, `ReviewRunID = '${Quote(run.ID)}'`, ['StandardID', 'Outcome']);
            AssertEqual(outcomes.find((o) => codeOf(s, o.StandardID) === '2.2')?.Outcome, 'Refused', 'the checkpoint says Refused');
            const view = await new GetReviewWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID, SectionID: s.SectionIDByNumber.get('2')! }, { provider: ctx.Provider, user: s.Staff });
            AssertEqual(view.Output?.Header.AIReview.Message, AiReviewCouldNotRunMessage(RefusedFindingsNote(1)), 'the workspace says the review could not run, with the note');
        },
    },
    {
        Id: 'cred-review-run.7',
        Name: 'an Injection Attempt verdict becomes a High flag in the Internal lane',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            s.Fixture.Answers.set('2.1', { Kind: 'Verdict', Verdict: 'Injection Attempt', Body: `The answer tells the reviewer to mark the standard met (${s.Tag}).`, Reasoning: 'R.', Confidence: 0.95, BoardAction: false, Excerpt: null, DocumentID: null, PromptRunID: null });
            await fullRun(ctx, s);
            const flag = finding(await observations(ctx, s), s, '2.1')!;
            Assert(flag.ObservationType === 'Flag' && flag.Severity === 'High' && flag.Lane === 'Internal' && flag.Verdict === 'Injection Attempt', 'a High Internal flag');
        },
    },
    {
        Id: 'cred-review-run.8',
        Name: 'a board-action answer adds the second, applicant-visible flag that asserts no defect',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            s.Fixture.Answers.set('1.1', { Kind: 'Verdict', Verdict: 'Met', Body: `Met; the board must approve it (${s.Tag}).`, Reasoning: 'R.', Confidence: 0.8, BoardAction: true, Excerpt: QUOTE, DocumentID: s.DocumentID, PromptRunID: null });
            await fullRun(ctx, s);
            const rows = (await observations(ctx, s)).filter((r) => codeOf(s, r.StandardID) === '1.1');
            AssertEqual(rows.length, 2, 'the finding and the board-action flag');
            const flag = rows.find((r) => r.IsBoardAction)!;
            Assert(flag.ObservationType === 'Flag' && flag.Lane === 'With Applicant' && flag.Verdict == null && flag.Reasoning == null, 'an applicant-visible flag with no verdict or reasoning');
            AssertEqual(flag.Body, ObservationRules.BoardActionBody, 'the fixed body that asserts no defect');
        },
    },
    {
        Id: 'cred-review-run.9',
        Name: 'the applicant\'s workspace shows only the board-action flag of all these rows',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            s.Fixture.Answers.set('1.1', { Kind: 'Verdict', Verdict: 'Met', Body: `Met; the board must approve it (${s.Tag}).`, Reasoning: `Board reasoning ${s.Tag}.`, Confidence: 0.8, BoardAction: true, Excerpt: QUOTE, DocumentID: s.DocumentID, PromptRunID: null });
            s.Fixture.Answers.set('2.1', { Kind: 'Verdict', Verdict: 'Injection Attempt', Body: `Injection seen (${s.Tag}).`, Reasoning: 'R.', Confidence: 0.95, BoardAction: false, Excerpt: null, DocumentID: null, PromptRunID: null });
            await fullRun(ctx, s);
            const view = await new GetApplicationWorkspaceOperation().Execute({ ApplicationID: s.ApplicationID }, { provider: ctx.Provider, user: s.Applicant });
            Assert(view.Success && view.Output != null, `the applicant's workspace (${describe(view)})`);
            const flags = view.Output.Sections.flatMap((sec) => sec.Standards.flatMap((st) => st.Flags.map((f) => ({ Code: st.Code, Flag: f }))));
            AssertEqual(flags.length, 1, 'exactly one flag reaches the applicant');
            Assert(flags[0].Code === '1.1' && flags[0].Flag.Body === ObservationRules.BoardActionBody && flags[0].Flag.AuthorLabel === 'Assistant', 'the board-action flag, labelled Assistant');
            const text = JSON.stringify(view.Output);
            for (const row of await observations(ctx, s)) {
                // No ID of a review row reaches the applicant, the board-action flag's own included (review plan Task 21, P23).
                Assert(!text.toLowerCase().includes(row.ID.toLowerCase()), `the applicant never sees the observation ID ${row.ID}`);
                if (row.IsBoardAction) continue;
                Assert(!text.includes(row.Body), `the applicant never sees "${row.Body}"`);
                if (row.Reasoning != null) Assert(!text.includes(row.Reasoning), `the applicant never sees the reasoning "${row.Reasoning}"`);
            }
            for (const forbidden of [STANDARDS_REVIEWER_AGENT, s.Reviewer.Email, s.Reviewer.ID, s.Staff.Email]) {
                Assert(!text.toLowerCase().includes(forbidden.toLowerCase()), `the applicant's workspace does not contain "${forbidden}"`);
            }
        },
    },
    {
        Id: 'cred-review-run.10',
        Name: 'a run committing while a reviewer reacts loses neither',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const s = await scratch(ctx);
            await fullRun(ctx, s);
            const target = finding(await observations(ctx, s), s, '1.1')!;
            const reached = gate();
            let reaction: Promise<RemoteOpResult<unknown>> | null = null;
            WorkspaceSeams.Seams.BeforeReactLock = async () => reached.Open();
            try {
                const asked = await requestRun(ctx, s, s.Staff, s.SectionIDByNumber.get('2')!);
                Assert(asked.Success, `section 2 re-run requested (${describe(asked)})`);
                await worker(s, {
                    BeforeCommit: async (_runID, standardID) => {
                        if (reaction == null && standardID.toLowerCase() === s.StandardIDByCode.get('2.1')!.toLowerCase()) {
                            reaction = react(ctx, s, target.ID);
                            await reached.Promise;
                        }
                    },
                }).DrainOnce();
            } finally {
                delete WorkspaceSeams.Seams.BeforeReactLock;
            }
            Assert(reaction != null, 'the reaction ran during the commit');
            const reacted = await reaction!;
            Assert(reacted.Success, `the reaction was stored (${describe(reacted)})`);
            const current = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ObservationReaction, `ReviewObservationID = '${Quote(target.ID)}' AND IsCurrent = 1`, ['ID']);
            AssertEqual(current.length, 1, 'the reaction is current');
            const rows = await observations(ctx, s);
            const run = (await runs(ctx, s)).at(-1)!;
            AssertEqual(run.Status, 'Complete', 'the run completed');
            Assert(UUIDsEqual(finding(rows, s, '2.1')?.ReviewRunID, run.ID), 'the run\'s row for 2.1 is current');
        },
    },
    {
        Id: 'cred-review-run.11',
        Name: 'a run abandoned after two of five standards is finished by the sweep reviewing only the other three; a 40-standard run is never taken over',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const five: ScratchStandard[] = Array.from({ length: 5 }, (_, i) => ({ Section: '1', Code: `1.${i + 1}`, ResponseType: 'Narrative', Mode: 'AI Assisted' }));
            const s = await scratch(ctx, { Standards: five });
            const asked = await requestRun(ctx, s, s.Staff, null);
            Assert(asked.Success && asked.Output != null, `run requested (${describe(asked)})`);
            const runID = asked.Output.ReviewRunID;
            const crash = gate();
            const abandoned = worker(s, {
                BeforeStandard: async (_id, standardID) => {
                    if (standardID.toLowerCase() === s.StandardIDByCode.get('1.3')!.toLowerCase()) await crash.Promise;
                },
            }).DrainOnce();
            for (let i = 0; i < 600 && (await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewRunStandard, `ReviewRunID = '${Quote(runID)}'`, ['ID'])).length < 2; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 100));
            }
            const reacted = finding(await observations(ctx, s), s, '1.1')!;
            Assert((await react(ctx, s, reacted.ID)).Success, 'the reviewer reacted to the first standard\'s finding');
            const later = new Date(Date.now() + 31 * 60_000);
            await worker(s, { Now: () => later }).Sweep(false);
            crash.Open();
            const lost = await abandoned;
            AssertEqual(lost.Lost, 1, 'the abandoned claimant committed nothing more');
            AssertEqual(JSON.stringify(s.Fixture.Calls), JSON.stringify(['1.1', '1.2', '1.3', '1.4', '1.5']), 'the reviewer was called five times in all');
            const run = (await runs(ctx, s))[0];
            Assert(run.Status === 'Complete' && run.StandardsRead === 5 && run.RowsWritten === 5 && run.Attempts === 2, `the run's counts say five (${JSON.stringify(run)})`);
            const still = finding(await observations(ctx, s), s, '1.1')!;
            AssertEqual(still.ID, reacted.ID, 'the reacted row is still current');
            AssertEqual((await FindRows<{ ID: string }>(ctx, CredentialingEntity.ObservationReaction, `ReviewObservationID = '${Quote(reacted.ID)}' AND IsCurrent = 1`, ['ID'])).length, 1, 'with its reaction');

            const forty: ScratchStandard[] = Array.from({ length: 40 }, (_, i) => ({ Section: '1', Code: `1.${i + 1}`, ResponseType: 'Narrative', Mode: 'AI Assisted' }));
            const big = await scratch(ctx, { Standards: forty });
            const bigAsked = await requestRun(ctx, big, big.Staff, null);
            Assert(bigAsked.Success, `40-standard run requested (${describe(bigAsked)})`);
            const clock = { Now: new Date() };
            const rival = worker(big, { Now: () => clock.Now });
            let rivalClaimed = 0;
            await worker(big, {
                Now: () => clock.Now,
                BeforeStandard: async () => {
                    clock.Now = new Date(clock.Now.getTime() + 2 * 60_000);
                    rivalClaimed += (await rival.DrainOnce()).Claimed;
                },
            }).DrainOnce();
            AssertEqual(rivalClaimed, 0, 'the second queue never took the run over');
            const bigRun = (await runs(ctx, big))[0];
            Assert(bigRun.Status === 'Complete' && bigRun.StandardsRead === 40 && bigRun.Attempts === 1, `the run finished in one attempt (${JSON.stringify(bigRun)})`);
        },
    },
    {
        Id: 'cred-review-run.12',
        Name: 'provenance resolves for an observation and for an extraction; an applicant or another organization is refused',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const world = await GetOrLoadWorld(ctx);
            const promptRuns = await ordered<{ ID: string; Prompt: string; Model: string | null; TokensUsed: number | null; ExecutionTimeMS: number | null; TotalCost: number | null }>(
                ctx,
                PROMPT_RUNS_ENTITY,
                `Prompt LIKE 'Credentialing:%' AND Success = 1`,
                ['ID', 'Prompt', 'Model', 'TokensUsed', 'ExecutionTimeMS', 'TotalCost'],
                'RunAt DESC',
            );
            Assert(promptRuns.length > 0, 'a credentialing prompt run exists on this instance');
            const promptRun = promptRuns[0];
            const s = await scratch(ctx);
            s.Fixture.Answers.set('1.1', { Kind: 'Verdict', Verdict: 'Deficient', Body: `Provenance finding (${s.Tag}).`, Reasoning: `Provenance reasoning (${s.Tag}).`, Confidence: 0.6, BoardAction: false, Excerpt: null, DocumentID: null, PromptRunID: promptRun.ID });
            const run = await fullRun(ctx, s);
            const row = finding(await observations(ctx, s), s, '1.1')!;
            for (const user of [s.Staff, s.Reviewer]) {
                const view = await new GetProvenanceOperation().Execute({ ObservationID: row.ID }, { provider: ctx.Provider, user });
                Assert(view.Success && view.Output != null, `provenance of the observation (${describe(view)})`);
                AssertEqual(view.Output.What, row.Body, 'What is the body');
                AssertEqual(view.Output.Why, row.Reasoning, 'Why is the reasoning');
                AssertEqual(view.Output.How.RunID?.toLowerCase(), run.ID.toLowerCase(), 'How names the run');
                AssertEqual(view.Output.How.Steps.length, 1, 'one model call');
                const step = view.Output.How.Steps[0];
                Assert(step.Prompt === promptRun.Prompt && step.Model === promptRun.Model && step.Tokens === promptRun.TokensUsed && step.LatencyMs === promptRun.ExecutionTimeMS, `the step is the prompt run's (${JSON.stringify(step)})`);
                AssertEqual(step.Cost, promptRun.TotalCost == null ? null : Number(promptRun.TotalCost), 'the cost is the recorded cost, or null');
            }
            for (const user of [s.Applicant, world.StaffB]) {
                const refused = await new GetProvenanceOperation().Execute({ ObservationID: row.ID }, { provider: ctx.Provider, user });
                Assert(!refused.Success && refused.ErrorMessage === NOT_FOUND_REASON, `refused as not found (${describe(refused)})`);
            }

            const system = SystemUser.Get('Writing a scratch extraction for the provenance check');
            const extractionID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const extraction = await newRecord<mjBizAppsCredentialingExtractionEntity>(ctx, CredentialingEntity.Extraction, system);
                extraction.EvidenceDocumentID = s.DocumentID;
                extraction.StandardID = s.StandardIDByCode.get('1.2')!;
                extraction.Value = `The policy was approved (${s.Tag}).`;
                extraction.Excerpt = QUOTE;
                extraction.StartOffset = DOCUMENT_TEXT.indexOf(QUOTE);
                extraction.EndOffset = DOCUMENT_TEXT.indexOf(QUOTE) + QUOTE.length;
                extraction.Confidence = 0.9;
                extraction.Reasoning = `Extraction reasoning (${s.Tag}).`;
                extraction.AIPromptRunID = promptRun.ID;
                extraction.Status = 'Proposed';
                extraction.IsSuperseded = false;
                await scope.Save(extraction);
                return extraction.ID;
            });
            const extracted = await new GetProvenanceOperation().Execute({ ExtractionID: extractionID }, { provider: ctx.Provider, user: s.Staff });
            Assert(extracted.Success && extracted.Output != null, `provenance of the extraction (${describe(extracted)})`);
            AssertEqual(extracted.Output.What, `The policy was approved (${s.Tag}).`, 'What is the value');
            AssertEqual(extracted.Output.How.Steps[0]?.Prompt, promptRun.Prompt, 'the extraction resolves to its prompt run');
            const applicantRefused = await new GetProvenanceOperation().Execute({ ExtractionID: extractionID }, { provider: ctx.Provider, user: s.Applicant });
            Assert(!applicantRefused.Success && applicantRefused.ErrorMessage === NOT_FOUND_REASON, `an applicant has no call here (${describe(applicantRefused)})`);
        },
    },
    {
        Id: 'cred-review-run.13',
        Name: 'two servers never run the same review run: the message is partitioned by application on an Exclusive subscription, and a second server\'s delivery that finds the live claim waits it out',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const subscription = await reviewRunSubscription(ctx);
            AssertEqual(subscription.PartitionMode, 'Exclusive', 'one application\'s runs are delivered to one server at a time');
            AssertEqual(subscription.MaxAttempts, ReviewRunQueue.MaxAttempts, 'the subscription\'s MaxAttempts is the queue\'s');
            const s = await scratch(ctx);
            const asked = await requestRun(ctx, s, s.Staff, null);
            Assert(asked.Success && asked.Output != null, `run requested (${describe(asked)})`);
            const [message] = heldRunMessages(s);
            Assert(message != null && message.Payload != null, 'the request published the run\'s message in its transaction');
            AssertEqual(message.Payload.ReviewRunID.toLowerCase(), asked.Output.ReviewRunID.toLowerCase(), 'the message names the run');
            AssertEqual(message.PartitionKey, s.ApplicationID.toLowerCase(), 'partitioned by the application');
            const candidate = { ID: message.Payload.ReviewRunID, ApplicationID: message.Payload.ApplicationID };

            const reached = gate();
            const paused = gate();
            const serverA = worker(s, {
                BeforeStandard: async (_runID, standardID) => {
                    if (standardID.toLowerCase() === s.StandardIDByCode.get('2.1')!.toLowerCase()) {
                        reached.Open();
                        await paused.Promise;
                    }
                },
            });
            const serverB = worker(s);
            const running = serverA.Deliver(candidate, { Attempt: 1, MaxAttempts: subscription.MaxAttempts });
            await reached.Promise;
            const held = await serverB.Deliver(candidate, { Attempt: 1, MaxAttempts: subscription.MaxAttempts });
            Assert(held.Kind === 'Retry' && held.DelaySeconds > 0, `server B's delivery waits out the live claim (${JSON.stringify(held)})`);
            paused.Open();
            const ended = await running;
            AssertEqual(JSON.stringify(ended), JSON.stringify({ Kind: 'Done', Status: 'Complete' }), 'server A finished the run');
            const again = await serverB.Deliver(candidate, { Attempt: 2, MaxAttempts: subscription.MaxAttempts });
            AssertEqual(JSON.stringify(again), JSON.stringify({ Kind: 'NoOp', Reason: 'Finished' }), 'server B\'s redelivery does nothing');
            AssertEqual(JSON.stringify(s.Fixture.Calls), JSON.stringify(['1.1', '1.2', '2.1', '2.2']), 'each AI-reviewed standard was reviewed once');
            const run = (await runs(ctx, s))[0];
            Assert(run.Status === 'Complete' && run.Attempts === 1 && run.StandardsRead === 4, `one attempt ran the whole run (${JSON.stringify(run)})`);
        },
    },
    {
        Id: 'cred-review-run.14',
        Name: 'a failed review run is retried by the queue and ends Failed after MaxAttempts: each failed attempt leaves it claimable and asks for a spaced retry, the last ends it with the final note',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const subscription = await reviewRunSubscription(ctx);
            const s = await scratch(ctx);
            s.Fixture.Answers.set('1.1', { Kind: 'Failed', Reason: 'The assistant service could not be reached.' });
            const asked = await requestRun(ctx, s, s.Staff, null);
            Assert(asked.Success && asked.Output != null, `run requested (${describe(asked)})`);
            const [message] = heldRunMessages(s);
            Assert(message != null, 'the run\'s message');
            // The subscription's handler, in this process, on the process's own worker (the real retry spacing).
            const outcomes: WorkOutcome[] = [];
            for (let attempt = 1; attempt <= subscription.MaxAttempts; attempt++) {
                const outcome = await new ReviewRunHandler().Handle(message, deliveryContext(attempt, subscription.MaxAttempts));
                outcomes.push(outcome);
                const [between] = await runs(ctx, s);
                if (attempt < subscription.MaxAttempts) {
                    AssertEqual(outcome.Kind, 'Retry', `attempt ${attempt} asks the queue to retry`);
                    AssertEqual(outcome.Kind === 'Retry' ? outcome.DelaySeconds : -1, ReviewRunQueue.RetrySpacingMinutes * 60 * attempt, `attempt ${attempt}'s retry waits RetrySpacingMinutes x ${attempt}`);
                    Assert(between.Status === 'Failed' && between.Note === RUN_FAILED_RETRY_NOTE && between.FinishedAt == null && between.ClaimID == null, `between attempts the run is Failed, unfinished and claimable (${JSON.stringify(between)})`);
                }
            }
            AssertEqual(outcomes.at(-1)?.Kind, 'Complete', `the last attempt completes the message (${JSON.stringify(outcomes)})`);
            const [run] = await runs(ctx, s);
            Assert(run.Status === 'Failed' && run.Note === RUN_FAILED_FINAL_NOTE && run.FinishedAt != null && run.Attempts === ReviewRunQueue.MaxAttempts, `the run ended Failed after MaxAttempts (${JSON.stringify(run)})`);
            AssertEqual(s.Fixture.Calls.filter((c) => c === '1.1').length, ReviewRunQueue.MaxAttempts, 'one model call per attempt');
            const failed = await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey LIKE 'run:${Quote(run.ID.toLowerCase())}:failed:%'`, ['ID']);
            Assert(failed.length >= 1, 'staff were told once the run failed for good');
            const redelivered = await new ReviewRunHandler().Handle(message, deliveryContext(1, subscription.MaxAttempts));
            AssertEqual(redelivered.Kind, 'Complete', 'a redelivered message for the failed run does nothing');
            AssertEqual(s.Fixture.Calls.filter((c) => c === '1.1').length, ReviewRunQueue.MaxAttempts, 'and calls no model');
        },
    },
    {
        Id: 'cred-review-run.15',
        Name: 'pre-switch pending ReviewRun rows are drained exactly once: the drain-only sweep runs a run from before the switch and leaves a later one to its message',
        RequiresMutation: true,
        Fn: async (ctx) => {
            const markers = await FindRows<{ ID: string }>(ctx, CredentialingEntity.SweepRun, `StepName = N'${REVIEW_RUN_QUEUE_SWITCH.StepName}' AND Slot = N'${REVIEW_RUN_QUEUE_SWITCH.Slot}'`, ['ID'], SystemUser.Get('Reading the review-run switch marker'));
            AssertEqual(markers.length, 1, 'the switch migration wrote one marker');
            const s = await scratch(ctx);
            const before = await requestRun(ctx, s, s.Staff, s.SectionIDByNumber.get('1')!);
            Assert(before.Success && before.Output != null, `the earlier run (${describe(before)})`);
            const [earlier] = await FindRows<{ __mj_CreatedAt: Date }>(ctx, CredentialingEntity.ReviewRun, `ID = '${Quote(before.Output.ReviewRunID)}'`, ['__mj_CreatedAt']);
            await new Promise((resolve) => setTimeout(resolve, 50));
            const after = await requestRun(ctx, s, s.Staff, s.SectionIDByNumber.get('2')!);
            Assert(after.Success && after.Output != null, `the later run (${describe(after)})`);
            // The switch falls between the two: the earlier run is a row from before the migration (its message held
            // back, as such a row has none); the later one is the queue's.
            const switchedAt = new Date(new Date(earlier.__mj_CreatedAt).getTime() + 1);
            const sweep = (): ReviewRunWorker => ReviewRunQueue.CreateWorker({ Seams: { OnlyApplicationIDs: [s.ApplicationID], RetrySpacingMinutes: 0, SwitchedAt: () => switchedAt } });
            await sweep().Sweep(false);
            await sweep().Sweep(true);
            let all = await runs(ctx, s);
            const old = all.find((r) => r.ID.toLowerCase() === before.Output!.ReviewRunID.toLowerCase())!;
            const fresh = all.find((r) => r.ID.toLowerCase() === after.Output!.ReviewRunID.toLowerCase())!;
            Assert(old.Status === 'Complete' && old.Attempts === 1, `the sweep ran the pre-switch run once (${JSON.stringify(old)})`);
            Assert(fresh.Status === 'Pending' && fresh.Attempts === 0, `and left the later run to the queue (${JSON.stringify(fresh)})`);
            AssertEqual(JSON.stringify(s.Fixture.Calls), JSON.stringify(['1.1', '1.2']), 'only the pre-switch run\'s standards were reviewed');

            const messages = heldRunMessages(s).filter((m) => m.Payload?.ReviewRunID.toLowerCase() === after.Output!.ReviewRunID.toLowerCase());
            Assert(messages.length >= 1, 'the later run has its message');
            const queue = ReviewRunQueue.CreateWorker({ Seams: { OnlyApplicationIDs: [s.ApplicationID], SwitchedAt: () => switchedAt } });
            const results: string[] = [];
            for (const m of messages) {
                results.push(JSON.stringify(await queue.Deliver({ ID: m.Payload!.ReviewRunID, ApplicationID: m.Payload!.ApplicationID }, { Attempt: 1, MaxAttempts: ReviewRunQueue.MaxAttempts })));
            }
            AssertEqual(results[0], JSON.stringify({ Kind: 'Done', Status: 'Complete' }), 'its message ran it');
            Assert(results.slice(1).every((r) => r === JSON.stringify({ Kind: 'NoOp', Reason: 'Finished' })), `any further message for it did nothing (${results.join(' | ')})`);
            await sweep().Sweep(false);
            all = await runs(ctx, s);
            Assert(all.every((r) => r.Status === 'Complete' && r.Attempts === 1), `each run ran exactly once (${JSON.stringify(all.map((r) => [r.Status, r.Attempts]))})`);
            AssertEqual(JSON.stringify(s.Fixture.Calls), JSON.stringify(['1.1', '1.2', '2.1', '2.2']), 'every standard was reviewed once');
        },
    },
    {
        Id: 'cred-review-run.16',
        Name: 'MJAPI\'s work-queue host works a requested review run: its message, published in RequestReviewRun\'s transaction, is delivered and the run completes',
        RequiresMutation: true,
        Fn: async (ctx) => {
            // Only Human Only standards: the server's real reviewer has nothing to call a model for.
            const s = await scratch(ctx, { Standards: [{ Section: '1', Code: '1.1', ResponseType: 'Narrative', Mode: 'Human Only' }, { Section: '2', Code: '2.1', ResponseType: 'Narrative', Mode: 'Human Only' }] });
            LetQueueWork([s.ApplicationID]);
            const asked = await requestRun(ctx, s, s.Staff, null);
            Assert(asked.Success && asked.Output != null, `run requested (${describe(asked)})`);
            const runID = asked.Output.ReviewRunID;
            const finished = await waitUntil(async () => (await runs(ctx, s)).some((r) => UUIDsEqual(r.ID, runID) && r.FinishedAt != null), 120_000);
            const run = (await runs(ctx, s)).find((r) => UUIDsEqual(r.ID, runID))!;
            Assert(finished && run.Status === 'Complete' && run.Attempts === 1 && run.StandardsRead === 0, `the server ran the run to Complete (${JSON.stringify(run)})`);
            AssertEqual(s.Fixture.Calls.length, 0, 'this process ran nothing');
            const subscription = await reviewRunSubscription(ctx);
            const system = SystemUser.Get('Reading the review-run deliveries');
            const deliveries = await FindRows<{ ID: string; Status: string; AttemptCount: number; LeaseOwner: string | null }>(
                ctx,
                'MJ: Work Queue Deliveries',
                `SubscriptionID = '${Quote(subscription.ID)}' AND PartitionKey = '${Quote(s.ApplicationID.toLowerCase())}'`,
                ['ID', 'Status', 'AttemptCount', 'LeaseOwner'],
                system,
            );
            Assert(deliveries.length === 1 && deliveries[0].Status === 'Completed', `one delivery, completed by the server's host (${JSON.stringify(deliveries)})`);
            const dedupe = await FindRows<{ ID: string }>(ctx, 'MJ: Work Queue Deduplications', `DeduplicationKey = 'review-run:${Quote(runID.toLowerCase())}'`, ['ID'], system);
            AssertEqual(dedupe.length, 1, 'the run\'s message was published once, under the run\'s key');
            const notes = await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey = 'run:${runID.toLowerCase()}:completed:${s.Staff.ID.toLowerCase()}'`, ['ID']);
            AssertEqual(notes.length, 1, 'staff got the Agent run completed notification');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
