/**
 * `cred-submission` — server-transport checks of `Credentialing.GetSubmissionGate`,
 * `Credentialing.SubmitApplication`, post-submit freeze, staff notifications, and durable
 * `ApplicationEvents` dispatch / redispatch (plan Task 11, `CRD-14 - Submission`).
 */
import { randomUUID } from 'node:crypto';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { LogStatus, type IMetadataProvider, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { UserInfoEngine, type MJUserNotificationEntity } from '@memberjunction/core-entities';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    AttestInLieuOperation,
    ConfirmDocumentCurrentOperation,
    ConfirmResponseOperation,
    CredentialingEntity,
    GetSubmissionGateOperation,
    ONLY_APPLICANT_SUBMIT_REASON,
    OPERATION_REFUSED,
    RefreshPrefillsOperation,
    ReopenResponseOperation,
    SaveResponseOperation,
    SUBMISSION_DISPATCH_GAVE_UP_NOTE,
    SubmissionGate,
    SubmitApplicationOperation,
    type AttestationInput,
    type SubmitApplicationOutput,
} from '@mj-biz-apps/credentialing-core';
import {
    ApplicationEvents,
    DISPATCH_SUBMISSION_ACTION,
    NotificationDeliveryHandler,
    SUBMISSION_DISPATCH_SWITCH,
    type DispatchResult,
    type NotificationDeliveryMessage,
    type OperationWriteScope,
    CredentialingServices,
    EvidenceIntake,
    Notifications,
    OperationWrite,
    ReadingQueue,
    SystemUser,
    type InvitationIssuer,
    type Notifier,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingNotificationLogEntity,
    mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { EngineNotifier } from '@mj-biz-apps/credentialing-server/notifications';
import type { WorkContext, WorkMessage } from '@memberjunction/work-queue-core';
import { CaptureDurableSteps } from '../durable-capture.js';
import { FindRows, LoadEntity, Quote, RequireSave } from '../wire.js';
import { EnsureWorldSubject } from '../world/applicant-world.js';
import {
    FixtureEvidenceStore,
    FixtureFound,
    FixtureReader,
    FixtureRecognizer,
    FixtureTextExtractor,
} from '../world/FixtureReading.js';
import { EnsureUser, GetOrLoadWorld, STAFF_ROLE } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';

const POLICY_SENTENCE = 'Written policy reviewed annually by the board.';
const POLICY_TEXT = `[Page 1]\n${POLICY_SENTENCE}\n`;
const FUTURE_DATE = '2099-01-15';
const VALID_ATTESTATION: AttestationInput = {
    OfficerName: 'Pat Lee',
    OfficerRole: 'Board Chair',
    ApprovalDate: '2026-11-10',
    Accepted: true,
};

interface StoredApplicationRow {
    ID: string;
    Status: string;
    SubmittedAt: Date | string | null;
    SubmittedByUserID: string | null;
    SubmissionDispatchedAt: Date | string | null;
    SubmissionDispatchClaimID: string | null;
    SubmissionDispatchClaimedAt: Date | string | null;
    SubmissionDispatchAttempts: number;
    SubmissionDispatchNote: string | null;
    SubjectSnapshot: string | null;
    AttestationOfficerName: string | null;
    AttestationOfficerRole: string | null;
    AttestationApprovalDate: Date | string | null;
    AttestationStatement: string | null;
    AttestedByUserID: string | null;
    AttestedAt: Date | string | null;
}

interface StoredApplicationDocumentRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    EvidenceDocumentID: string | null;
    DocumentAttestationID: string | null;
    FrozenAt: Date | string;
}

interface StoredResponseRow {
    ID: string;
    StandardID: string;
    Status: string;
    ResponseText: string | null;
    SelfAssessment: string | null;
    __mj_UpdatedAt: Date | string;
}

interface StoredEvidenceDocRow {
    ID: string;
    DocumentRequirementID: string | null;
    FileID: string;
    ContentHash: string;
    Status: string;
    SupersedesDocumentID: string | null;
    TextStatus: string;
    ExtractedText: string | null;
    ReadingStatus: string;
}

interface SubmissionScratch {
    Tree: ProgramTree;
    SubjectID: string;
    ApplicationID: string;
    Contact: UserInfo;
    RequiredUploadID: string;
    RestrictedReqID: string;
    OptionalReqID: string;
    Standards: Map<string, string>;
}

interface Fixtures {
    Reader: FixtureReader;
    Recognizer: FixtureRecognizer;
    Text: FixtureTextExtractor;
    Store: FixtureEvidenceStore;
}

function system(): UserInfo {
    return SystemUser.Get('Checking application submission and freeze');
}

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function pdfBytes(label: string): Buffer {
    return Buffer.from(`%PDF-1.4\n% submission fixture ${label} ${randomUUID()}\n%%EOF\n`, 'latin1');
}

function toIso(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function expectSuccess<T>(result: RemoteOpResult<T>, label: string): T {
    Assert(result.Success && result.Output != null, `${label} failed (${result.ResultCode ?? ''}): ${result.ErrorMessage ?? ''}`);
    return result.Output;
}

function expectRefused<T>(result: RemoteOpResult<T>, expectedFragment: string, label: string): void {
    Assert(!result.Success, `${label}: expected refusal containing "${expectedFragment}", but succeeded`);
    Assert(
        (result.ErrorMessage ?? '').includes(expectedFragment),
        `${label}: expected "${expectedFragment}", got "${result.ErrorMessage ?? ''}"`,
    );
}

function makeFixtureIssuer(): InvitationIssuer {
    return {
        async IssueApplicantLink(email: string) {
            return {
                EmailSent: false,
                InvitationUrl: `https://example.test/magic-link/redeem?token=mj_ml_sub_${encodeURIComponent(email)}`,
                ExpiresAt: new Date(Date.now() + 72 * 3600 * 1000),
            };
        },
    };
}

async function registerFixtures(
    ctx: IntegrationCheckContext,
    notifier: Notifier = new EngineNotifier(),
): Promise<Fixtures> {
    const providers = await FindRows<{ ID: string }>(ctx, 'MJ: File Storage Providers', `Name = 'External URL'`, ['ID'], system());
    Assert(providers.length === 1, 'External URL storage provider exists');
    const fixtures: Fixtures = {
        Reader: new FixtureReader(),
        Recognizer: new FixtureRecognizer(),
        Text: new FixtureTextExtractor(),
        Store: new FixtureEvidenceStore(ctx.Provider, providers[0].ID, system),
    };
    fixtures.Reader.Answers.set('1.1', FixtureFound(POLICY_SENTENCE, 'Policy reviewed annually.'));
    fixtures.Text.Next = { Status: 'Extracted', Text: POLICY_TEXT, PageCount: 1, Note: null };
    CredentialingServices.Register({
        Reader: fixtures.Reader,
        Recognizer: fixtures.Recognizer,
        Text: fixtures.Text,
        Store: fixtures.Store,
        Invitations: makeFixtureIssuer(),
        Notifier: notifier,
    });
    return fixtures;
}

async function createScratchApplication(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    options: { RequiresAttestation?: boolean; BindPolicyTo1_1?: boolean } = {},
): Promise<SubmissionScratch> {
    const hex = runHex();
    const requiresAttestation = options.RequiresAttestation ?? true;
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Submit Check ${hex}`,
                ProgramType: 'Accreditation',
                SubjectType: 'Person',
                SubjectNoun: 'applicant',
                CredentialPrefix: `SUB${hex.toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Eligibility & Governance',
                    Sequence: 1,
                    Standards: [
                        { Code: '1.1', Statement: 'Eligibility standard.', ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 1 },
                        { Code: '1.2', Statement: 'Governance standard.', ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 2 },
                    ],
                },
                {
                    Number: '2',
                    Name: 'Operations',
                    Sequence: 2,
                    Standards: [
                        { Code: '2.1', Statement: 'Operations standard.', ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 1 },
                    ],
                },
            ],
            DocumentRequirements: [
                { Name: 'Safety Policy', IsRequired: true, SensitivityPolicy: 'Normal', Sequence: 1 },
                { Name: 'Restricted Audit', IsRequired: true, SensitivityPolicy: 'Restricted Allowed', Sequence: 2 },
                { Name: 'Optional Brochure', IsRequired: false, SensitivityPolicy: 'Normal', Sequence: 3 },
            ],
        },
        world.StaffA,
    );

    const version = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
        CredentialingEntity.ProgramVersion,
        world.StaffA,
    );
    Assert(await version.Load(tree.Version.ID), 'load scratch version');
    version.RequiresGoverningBodyAttestation = requiresAttestation;
    await RequireSave(version, 'configure attestation');

    const elStd = tree.Sections[0].Standards[0];
    elStd.IsEligibility = true;
    await RequireSave(elStd, 'mark 1.1 eligibility');

    if (options.BindPolicyTo1_1) {
        elStd.IntakeMode = 'Prefill';
        await RequireSave(elStd, 'enable prefill on 1.1');
        const reqPolicy = tree.DocumentRequirements.find((r) => r.Name === 'Safety Policy');
        Assert(reqPolicy != null, 'Safety Policy requirement exists');
        const src = await ctx.Provider.GetEntityObject<
            import('@mj-biz-apps/credentialing-entities').mjBizAppsCredentialingResponseSourceEntity
        >(CredentialingEntity.ResponseSource, world.StaffA);
        src.NewRecord();
        src.StandardID = elStd.ID;
        src.ProgramVersionID = tree.Version.ID;
        src.SourceType = 'Document Extraction';
        src.DocumentRequirementID = reqPolicy.ID;
        src.Mode = 'Prefill Only';
        src.Rank = 1;
        src.Sequence = 1;
        await RequireSave(src, 'bind 1.1 while version is Draft');
    }

    version.Status = 'Active';
    await RequireSave(version, 'activate scratch version');
    tree.Version = version;

    const contact = await EnsureUser(ctx, `submit.${hex}@example.test`, `Submit${hex}`, ['Credentialing Applicant'], 'Applicant');
    const subject = await EnsureWorldSubject(ctx, {
        AccreditingOrganizationID: world.OrgA.ID,
        DisplayName: `Submit Subject ${hex}`,
        FirstName: 'Applicant',
        LastName: `Submit${hex}`,
        PrimaryEmail: contact.Email,
        Contacts: [contact],
        InvitedBy: world.StaffA,
        Program: tree,
    });

    const req = (name: string): string => {
        const found = tree.DocumentRequirements.find((r) => r.Name === name);
        Assert(found != null, `requirement ${name} exists`);
        return found.ID;
    };
    const standards = new Map(tree.Sections.flatMap((s) => s.Standards).map((s) => [s.Code, s.ID]));
    return {
        Tree: tree,
        SubjectID: subject.ID,
        ApplicationID: subject.ApplicationID,
        Contact: contact,
        RequiredUploadID: req('Safety Policy'),
        RestrictedReqID: req('Restricted Audit'),
        OptionalReqID: req('Optional Brochure'),
        Standards: standards,
    };
}

async function confirmAllStandards(ctx: IntegrationCheckContext, scratch: SubmissionScratch): Promise<void> {
    const rows = await FindRows<StoredResponseRow>(
        ctx,
        CredentialingEntity.StandardResponse,
        `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
        ['ID', 'StandardID', 'Status', 'ResponseText', 'SelfAssessment', '__mj_UpdatedAt'],
        scratch.Contact,
    );
    for (const row of rows) {
        const saved = expectSuccess(
            await new SaveResponseOperation().Execute(
                {
                    ResponseID: row.ID,
                    ResponseText: `Confirmed response ${runHex()}`,
                    SelfAssessment: 'Met',
                    ExpectedUpdatedAt: toIso(row.__mj_UpdatedAt),
                },
                { provider: ctx.Provider, user: scratch.Contact },
            ),
            `save response ${row.ID}`,
        );
        expectSuccess(
            await new ConfirmResponseOperation().Execute(
                { ResponseID: row.ID, ExpectedUpdatedAt: saved.Response.UpdatedAt },
                { provider: ctx.Provider, user: scratch.Contact },
            ),
            `confirm response ${row.ID}`,
        );
    }
}

async function fulfillRequiredDocuments(
    ctx: IntegrationCheckContext,
    fixtures: Fixtures,
    scratch: SubmissionScratch,
    options: { IncludeGeneral?: boolean } = {},
): Promise<{ PolicyDocID: string; RestrictedAttestationID: string; GeneralDocID: string | null }> {
    fixtures.Text.Next = { Status: 'Extracted', Text: POLICY_TEXT, PageCount: 1, Note: null };
    const policy = await EvidenceIntake.Accept(
        { SubjectID: scratch.SubjectID, RequirementID: scratch.RequiredUploadID, FileName: 'safety-policy.pdf', Bytes: pdfBytes('policy') },
        ctx.Provider,
        scratch.Contact,
    );
    const attest = expectSuccess(
        await new AttestInLieuOperation().Execute(
            {
                SubjectID: scratch.SubjectID,
                DocumentRequirementID: scratch.RestrictedReqID,
                Statement: 'Available on site during review.',
            },
            { provider: ctx.Provider, user: scratch.Contact },
        ),
        'attest restricted requirement',
    );
    let generalDocID: string | null = null;
    if (options.IncludeGeneral) {
        fixtures.Text.Next = { Status: 'Extracted', Text: POLICY_TEXT, PageCount: 1, Note: null };
        const gen = await EvidenceIntake.Accept(
            { SubjectID: scratch.SubjectID, RequirementID: null, FileName: 'general-notes.pdf', Bytes: pdfBytes('general') },
            ctx.Provider,
            scratch.Contact,
        );
        generalDocID = gen.EvidenceDocumentID;
    }
    return {
        PolicyDocID: policy.EvidenceDocumentID,
        RestrictedAttestationID: attest.DocumentAttestationID,
        GeneralDocID: generalDocID,
    };
}

async function readApplication(ctx: IntegrationCheckContext, applicationID: string): Promise<StoredApplicationRow> {
    const rows = await FindRows<StoredApplicationRow>(
        ctx,
        CredentialingEntity.Application,
        `ID = '${Quote(applicationID)}'`,
        [
            'ID',
            'Status',
            'SubmittedAt',
            'SubmittedByUserID',
            'SubmissionDispatchedAt',
            'SubmissionDispatchClaimID',
            'SubmissionDispatchClaimedAt',
            'SubmissionDispatchAttempts',
            'SubmissionDispatchNote',
            'SubjectSnapshot',
            'AttestationOfficerName',
            'AttestationOfficerRole',
            'AttestationApprovalDate',
            'AttestationStatement',
            'AttestedByUserID',
            'AttestedAt',
        ],
        system(),
    );
    AssertEqual(rows.length, 1, `application ${applicationID} exists`);
    return rows[0];
}

async function readAppDocs(ctx: IntegrationCheckContext, applicationID: string): Promise<StoredApplicationDocumentRow[]> {
    return FindRows<StoredApplicationDocumentRow>(
        ctx,
        CredentialingEntity.ApplicationDocument,
        `ApplicationID = '${Quote(applicationID)}'`,
        ['ID', 'ApplicationID', 'SubjectID', 'EvidenceDocumentID', 'DocumentAttestationID', 'FrozenAt'],
        system(),
    );
}

async function waitForCondition(check: () => Promise<boolean>, timeoutMs = 5000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await check()) return true;
        await new Promise((r) => setTimeout(r, 40));
    }
    return check();
}

/** The rows `cred-submission.16` queues for the fixture notifier: one full pass and part of a second. */
const OUTBOX_BACKLOG_ROWS = 2500;
/** The rows `cred-submission.16` sends through the real EngineNotifier. */
const OUTBOX_ENGINE_ROWS = 100;
/**
 * How much the heap may grow, after a forced collection, over delivering the backlog. What a pass keeps
 * is the IDs it tried (at most `PassRowBudget` of them, tens of kilobytes); the bound leaves room for
 * the platform's own bounded caches (telemetry, record-change events) and the collector's noise.
 */
const OUTBOX_HEAP_BOUND_MB = 16;

/** A `Credentialing: Dispatch Submission` step a submission enqueued: its action input. */
interface CapturedDispatchStep {
    ApplicationID: string;
    DispatchID: string;
}

/** Holds back the dispatch steps submissions enqueue (see {@link CaptureDurableSteps}); other steps go to the server. */
function captureDispatchSteps(): { Only: (applicationID: string) => CapturedDispatchStep; Restore: () => void } {
    const capture = CaptureDurableSteps('Credentialing dispatch submission ');
    return {
        Only: (applicationID) => {
            const mine = capture.Matching('ApplicationID', applicationID);
            AssertEqual(mine.length, 1, `exactly one ${DISPATCH_SUBMISSION_ACTION} step was enqueued`);
            const dispatchID = mine[0]['DispatchID'];
            Assert(typeof dispatchID === 'string', 'the step carries its DispatchID');
            return { ApplicationID: applicationID, DispatchID: dispatchID as string };
        },
        Restore: () => capture.Restore(),
    };
}

/** One attempt of the step, as `DispatchSubmissionAction` makes it. */
function runDispatchStep(step: CapturedDispatchStep): Promise<DispatchResult> {
    return ApplicationEvents.Dispatch(step.ApplicationID, step.DispatchID);
}

/** A scratch application with its standards confirmed and documents in, ready to submit. */
async function readyScratchApplication(ctx: IntegrationCheckContext, notifier: Notifier = { async Send() {} }): Promise<SubmissionScratch> {
    const world = await GetOrLoadWorld(ctx);
    const fixtures = await registerFixtures(ctx, notifier);
    const scratch = await createScratchApplication(ctx, world, { RequiresAttestation: false });
    await confirmAllStandards(ctx, scratch);
    await fulfillRequiredDocuments(ctx, fixtures, scratch);
    return scratch;
}

async function submitScratch(ctx: IntegrationCheckContext, scratch: SubmissionScratch, label: string): Promise<void> {
    expectSuccess(
        await new SubmitApplicationOperation().Execute(
            { ApplicationID: scratch.ApplicationID, Attestation: null },
            { provider: ctx.Provider, user: scratch.Contact },
        ),
        label,
    );
}

/** When submission dispatch switched to the durable step (the marker its migration wrote). */
async function dispatchSwitchedAt(ctx: IntegrationCheckContext): Promise<Date> {
    const rows = await FindRows<{ StartedAt: string }>(
        ctx,
        CredentialingEntity.SweepRun,
        `StepName = '${SUBMISSION_DISPATCH_SWITCH.StepName}' AND Slot = '${SUBMISSION_DISPATCH_SWITCH.Slot}'`,
        ['StartedAt'],
    );
    AssertEqual(rows.length, 1, 'the dispatch switch marker exists');
    return new Date(rows[0].StartedAt);
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-submission.1',
        Name: 'gate on a fresh application lists every section unpassed and every required document missing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world);

            const gate = expectSuccess(
                await new GetSubmissionGateOperation().Execute(
                    { ApplicationID: scratch.ApplicationID },
                    { provider: ctx.Provider, user: scratch.Contact },
                ),
                'GetSubmissionGate on fresh application',
            );

            AssertEqual(gate.CanSubmit, false, 'CanSubmit is false');
            Assert(gate.RequiresAttestation, 'RequiresAttestation is true');
            AssertEqual(
                gate.AttestationStatement,
                SubmissionGate.FormatAttestationStatement(`Submit Subject ${scratch.Tree.Program.Name.replace('Submit Check ', '')}`),
                'AttestationStatement uses subject display name',
            );
            const sections = gate.Items.filter((i) => i.Kind === 'Section');
            AssertEqual(sections.length, 2, 'two sections listed');
            Assert(sections.every((s) => !s.Passed), 'every section unpassed');
            const docs = gate.Items.filter((i) => i.Kind === 'Document');
            AssertEqual(docs.length, 2, 'two required documents listed (optional excluded)');
            Assert(docs.every((d) => !d.Passed), 'every required document missing');
            Assert(gate.Gaps.length >= 5, 'eligibility + 2 sections + 2 docs + attestation in Gaps');
        },
    },
    {
        Id: 'cred-submission.2',
        Name: 'submit while blocked refuses with the count sentence and leaves status Draft',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world);

            const res = await new SubmitApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, Attestation: null },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(res, 'attention before you can submit.', 'blocked submit');
            AssertEqual((await readApplication(ctx, scratch.ApplicationID)).Status, 'Draft', 'Status remains Draft');
        },
    },
    {
        Id: 'cred-submission.3',
        Name: 'all confirmed + documents present + attestation -> Submitted, stamps set, ApplicationDocument rows = in-scope docs with one FrozenAt',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world);
            await confirmAllStandards(ctx, scratch);
            const { PolicyDocID, RestrictedAttestationID, GeneralDocID } = await fulfillRequiredDocuments(ctx, fixtures, scratch, {
                IncludeGeneral: true,
            });
            // Superseded document on Safety Policy must NOT be frozen.
            fixtures.Text.Next = { Status: 'Extracted', Text: POLICY_TEXT, PageCount: 1, Note: null };
            const replacement = await EvidenceIntake.Accept(
                { SubjectID: scratch.SubjectID, RequirementID: scratch.RequiredUploadID, FileName: 'safety-policy-v2.pdf', Bytes: pdfBytes('policy-v2') },
                ctx.Provider,
                scratch.Contact,
            );
            Assert(!UUIDsEqual(replacement.EvidenceDocumentID, PolicyDocID), 'replacement created new doc');

            const out = expectSuccess(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: scratch.ApplicationID, Attestation: VALID_ATTESTATION },
                    { provider: ctx.Provider, user: scratch.Contact },
                ),
                'SubmitApplication',
            );
            Assert(out.SubmittedAt.length > 0, 'SubmittedAt returned');

            const app = await readApplication(ctx, scratch.ApplicationID);
            AssertEqual(app.Status, 'Submitted', 'Status is Submitted');
            Assert(app.SubmittedAt != null, 'SubmittedAt stamped');
            Assert(app.SubmittedByUserID != null && UUIDsEqual(app.SubmittedByUserID, scratch.Contact.ID), 'SubmittedByUserID stamped');
            Assert(app.SubjectSnapshot != null && app.SubjectSnapshot.includes(scratch.SubjectID.slice(0, 8)), 'SubjectSnapshot stored');
            AssertEqual(app.AttestationOfficerName, VALID_ATTESTATION.OfficerName, 'OfficerName stamped');
            AssertEqual(app.AttestationOfficerRole, VALID_ATTESTATION.OfficerRole, 'OfficerRole stamped');
            Assert(app.AttestationApprovalDate != null, 'ApprovalDate stamped');
            AssertEqual(
                app.AttestationStatement,
                SubmissionGate.FormatAttestationStatement(`Submit Subject ${scratch.Tree.Program.Name.replace('Submit Check ', '')}`),
                'AttestationStatement stored',
            );
            Assert(app.AttestedByUserID != null && UUIDsEqual(app.AttestedByUserID, scratch.Contact.ID), 'AttestedByUserID stamped');
            Assert(app.AttestedAt != null, 'AttestedAt stamped');

            const frozen = await readAppDocs(ctx, scratch.ApplicationID);
            AssertEqual(frozen.length, 3, '3 in-scope rows frozen (replacement doc + attestation + general upload)');
            const frozenTimes = new Set(frozen.map((f) => toIso(f.FrozenAt)));
            AssertEqual(frozenTimes.size, 1, 'all ApplicationDocument rows share one FrozenAt');
            Assert(frozen.some((f) => f.EvidenceDocumentID != null && UUIDsEqual(f.EvidenceDocumentID, replacement.EvidenceDocumentID)), 'current requirement doc frozen');
            Assert(!frozen.some((f) => f.EvidenceDocumentID != null && UUIDsEqual(f.EvidenceDocumentID, PolicyDocID)), 'superseded doc NOT frozen');
            Assert(frozen.some((f) => f.DocumentAttestationID != null && UUIDsEqual(f.DocumentAttestationID, RestrictedAttestationID)), 'attestation frozen');
            Assert(frozen.some((f) => f.EvidenceDocumentID != null && GeneralDocID != null && UUIDsEqual(f.EvidenceDocumentID, GeneralDocID)), 'general upload frozen');
        },
    },
    {
        Id: 'cred-submission.4',
        Name: 'attestation required but empty -> attestation sentence; future approval date -> same',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world);
            await confirmAllStandards(ctx, scratch);
            await fulfillRequiredDocuments(ctx, fixtures, scratch);

            const expected = "Give the attesting officer's name and role, or the date the governing body approved.";
            const emptyRes = await new SubmitApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, Attestation: null },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(emptyRes, expected, 'empty attestation');

            const futureRes = await new SubmitApplicationOperation().Execute(
                {
                    ApplicationID: scratch.ApplicationID,
                    Attestation: { OfficerName: null, OfficerRole: null, ApprovalDate: FUTURE_DATE, Accepted: true },
                },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(futureRes, expected, 'future approval date');
            AssertEqual((await readApplication(ctx, scratch.ApplicationID)).Status, 'Draft', 'still Draft');
        },
    },
    {
        Id: 'cred-submission.5',
        Name: 'two SubmitApplication calls in parallel -> one succeeds, the other gets An application cannot move from Submitted to Submitted; one set of ApplicationDocument rows',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world);
            await confirmAllStandards(ctx, scratch);
            await fulfillRequiredDocuments(ctx, fixtures, scratch);

            const p1 = await CredentialingServices.Providers.Create();
            const p2 = await CredentialingServices.Providers.Create();
            try {
                const [r1, r2] = await Promise.all([
                    new SubmitApplicationOperation().Execute(
                        { ApplicationID: scratch.ApplicationID, Attestation: VALID_ATTESTATION },
                        { provider: p1, user: scratch.Contact },
                    ),
                    new SubmitApplicationOperation().Execute(
                        { ApplicationID: scratch.ApplicationID, Attestation: VALID_ATTESTATION },
                        { provider: p2, user: scratch.Contact },
                    ),
                ]);
                const successes = [r1, r2].filter((r) => r.Success);
                const failures = [r1, r2].filter((r) => !r.Success);
                AssertEqual(successes.length, 1, 'exactly one parallel submit succeeded');
                AssertEqual(failures.length, 1, 'exactly one parallel submit failed');
                expectRefused(failures[0], 'An application cannot move from Submitted to Submitted.', 'losing parallel submit');
                AssertEqual((await readAppDocs(ctx, scratch.ApplicationID)).length, 2, 'exactly one set of ApplicationDocument rows');
            } finally {
                await CredentialingServices.Providers.Release(p1);
                await CredentialingServices.Providers.Release(p2);
            }
        },
    },
    {
        Id: 'cred-submission.6',
        Name: 'after submit: SaveResponse, ConfirmResponse, replace upload, AttestInLieu, ConfirmDocumentCurrent, RefreshPrefills, and late ReadingQueue commit are refused or no-op; frozen records unchanged',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world, { BindPolicyTo1_1: true });
            await confirmAllStandards(ctx, scratch);
            const { PolicyDocID } = await fulfillRequiredDocuments(ctx, fixtures, scratch);

            // Start a ReadingQueue drain that pauses at BeforeCommit while SubmitApplication commits.
            let reachedResolve!: () => void;
            let releaseResolve!: () => void;
            const reached = new Promise<void>((r) => {
                reachedResolve = r;
            });
            const release = new Promise<void>((r) => {
                releaseResolve = r;
            });
            ReadingQueue.Seams.OnlySubjectIDs = [scratch.SubjectID];
            ReadingQueue.Seams.BeforeCommit = async () => {
                reachedResolve();
                await release;
            };
            const drainPromise = ReadingQueue.DrainOnce();
            await reached;

            try {
                expectSuccess(
                    await new SubmitApplicationOperation().Execute(
                        { ApplicationID: scratch.ApplicationID, Attestation: VALID_ATTESTATION },
                        { provider: ctx.Provider, user: scratch.Contact },
                    ),
                    'submit before late reading commit',
                );
            } finally {
                releaseResolve();
                await drainPromise;
                ReadingQueue.Seams.OnlySubjectIDs = undefined;
                ReadingQueue.Seams.BeforeCommit = undefined;
            }

            const respRows = await FindRows<StoredResponseRow>(
                ctx,
                CredentialingEntity.StandardResponse,
                `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
                ['ID', 'StandardID', 'Status', 'ResponseText', 'SelfAssessment', '__mj_UpdatedAt'],
                system(),
            );
            const firstResp = respRows[0];

            const saveAfter = await new SaveResponseOperation().Execute(
                {
                    ResponseID: firstResp.ID,
                    ResponseText: 'Tampered after submit',
                    SelfAssessment: 'Not Met',
                    ExpectedUpdatedAt: toIso(firstResp.__mj_UpdatedAt),
                },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(saveAfter, 'submitted on', 'SaveResponse after submit');

            const confirmAfter = await new ConfirmResponseOperation().Execute(
                { ResponseID: firstResp.ID, ExpectedUpdatedAt: toIso(firstResp.__mj_UpdatedAt) },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(confirmAfter, 'submitted on', 'ConfirmResponse after submit');

            let uploadRefused = '';
            try {
                fixtures.Text.Next = { Status: 'Extracted', Text: POLICY_TEXT, PageCount: 1, Note: null };
                await EvidenceIntake.Accept(
                    { SubjectID: scratch.SubjectID, RequirementID: scratch.RequiredUploadID, FileName: 'replacement.pdf', Bytes: pdfBytes('replace') },
                    ctx.Provider,
                    scratch.Contact,
                );
            } catch (err) {
                uploadRefused = err instanceof Error ? err.message : String(err);
            }
            Assert(uploadRefused.includes('submitted application'), `upload replacement refused: ${uploadRefused}`);

            const reattestAfter = await new AttestInLieuOperation().Execute(
                {
                    SubjectID: scratch.SubjectID,
                    DocumentRequirementID: scratch.RestrictedReqID,
                    Statement: 'Changed attestation',
                },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(reattestAfter, 'submitted application', 'AttestInLieu after submit');

            const currentAfter = await new ConfirmDocumentCurrentOperation().Execute(
                { EvidenceDocumentID: PolicyDocID },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(currentAfter, 'submitted application', 'ConfirmDocumentCurrent after submit');

            const refreshOut = expectSuccess(
                await new RefreshPrefillsOperation().Execute(
                    { ApplicationID: scratch.ApplicationID },
                    { provider: ctx.Provider, user: scratch.Contact },
                ),
                'RefreshPrefills after submit is a no-op',
            );
            AssertEqual(refreshOut.Prefilled, 0, 'Prefilled = 0');
            AssertEqual(refreshOut.Located, 0, 'Located = 0');
            AssertEqual(refreshOut.MarkedStale, 0, 'MarkedStale = 0');
            AssertEqual(refreshOut.Cleared, 0, 'Cleared = 0');
            AssertEqual(refreshOut.Unchanged, 0, 'Unchanged = 0');

            // Late reading commit must have written zero extractions for the submitted application.
            const extractions = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Extraction,
                `EvidenceDocumentID = '${Quote(PolicyDocID)}'`,
                ['ID'],
                system(),
            );
            AssertEqual(extractions.length, 0, 'late reading created zero extractions on submitted app');

            const docs = await FindRows<StoredEvidenceDocRow>(
                ctx,
                CredentialingEntity.EvidenceDocument,
                `ID = '${Quote(PolicyDocID)}'`,
                ['ID', 'DocumentRequirementID', 'FileID', 'ContentHash', 'Status', 'SupersedesDocumentID', 'TextStatus', 'ExtractedText', 'ReadingStatus'],
                system(),
            );
            AssertEqual(docs.length, 1, 'frozen document still present');
            AssertEqual(docs[0].Status, 'Current', 'frozen document Status unchanged');
            AssertEqual((await readAppDocs(ctx, scratch.ApplicationID)).length, 2, 'ApplicationDocument rows unchanged');
        },
    },
    {
        Id: 'cred-submission.7',
        Name: 'staff submit is refused with Only the applicant can submit an application.',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world);
            await confirmAllStandards(ctx, scratch);
            await fulfillRequiredDocuments(ctx, fixtures, scratch);

            const res = await new SubmitApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, Attestation: VALID_ATTESTATION },
                { provider: ctx.Provider, user: world.StaffA },
            );
            expectRefused(res, ONLY_APPLICANT_SUBMIT_REASON, 'staff submit refused');
            AssertEqual((await readApplication(ctx, scratch.ApplicationID)).Status, 'Draft', 'Status remains Draft');
        },
    },
    {
        Id: 'cred-submission.8',
        Name: 'an answer reopened by staff between gate read and submit causes submit refusal from server fresh read',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx);
            const scratch = await createScratchApplication(ctx, world, { RequiresAttestation: false });
            await confirmAllStandards(ctx, scratch);
            await fulfillRequiredDocuments(ctx, fixtures, scratch);

            const gateBefore = expectSuccess(
                await new GetSubmissionGateOperation().Execute(
                    { ApplicationID: scratch.ApplicationID },
                    { provider: ctx.Provider, user: scratch.Contact },
                ),
                'gate before reopen',
            );
            Assert(gateBefore.CanSubmit, 'gate passed before reopen');

            const resp = (
                await FindRows<StoredResponseRow>(
                    ctx,
                    CredentialingEntity.StandardResponse,
                    `ApplicationID = '${Quote(scratch.ApplicationID)}'`,
                    ['ID', 'StandardID', 'Status', 'ResponseText', 'SelfAssessment', '__mj_UpdatedAt'],
                    system(),
                )
            )[0];
            expectSuccess(
                await new ReopenResponseOperation().Execute(
                    { ResponseID: resp.ID, Reason: 'Need clearer evidence' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'staff reopen between gate and submit',
            );

            const res = await new SubmitApplicationOperation().Execute(
                { ApplicationID: scratch.ApplicationID, Attestation: VALID_ATTESTATION },
                { provider: ctx.Provider, user: scratch.Contact },
            );
            expectRefused(res, 'attention before you can submit.', 'submit after reopen');
            AssertEqual((await readApplication(ctx, scratch.ApplicationID)).Status, 'Draft', 'Status remains Draft');
        },
    },
    {
        Id: 'cred-submission.9',
        Name: 'each staff member of the organization receives one notification, staff-b none, and deleting the notification type does not block submit',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const fixtures = await registerFixtures(ctx, new EngineNotifier());
            const scratch = await createScratchApplication(ctx, world, { RequiresAttestation: false });
            await confirmAllStandards(ctx, scratch);
            await fulfillRequiredDocuments(ctx, fixtures, scratch);

            const staffANotesBefore = await FindRows<MJUserNotificationEntity>(
                ctx,
                'MJ: User Notifications',
                `UserID = '${Quote(world.StaffA.ID)}' AND ResourceRecordID = '${Quote(scratch.ApplicationID)}'`,
                ['ID'],
                system(),
            );
            AssertEqual(staffANotesBefore.length, 0, 'no prior notification for this app');

            expectSuccess(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: scratch.ApplicationID, Attestation: null },
                    { provider: ctx.Provider, user: scratch.Contact },
                ),
                'submit with EngineNotifier',
            );

            const orgMembers = await FindRows<{ UserID: string }>(
                ctx,
                CredentialingEntity.OrganizationMembership,
                `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}'`,
                ['UserID'],
                system(),
            );
            const uniqueStaffIDs = [...new Set(orgMembers.map((m) => m.UserID.toLowerCase()))];
            // The submission queued one outbox row per staff member in its transaction; delivery sends them.
            const queued = await FindRows<{ UserID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey LIKE 'submitted:${Quote(scratch.ApplicationID.toLowerCase())}:%'`, ['UserID'], system());
            AssertEqual(queued.length, uniqueStaffIDs.length, 'one Application submitted outbox row per staff member');
            // The submission also published one credentialing.notifications message per row in that transaction; the
            // server's work-queue handler delivers them (this process runs no work-queue host).
            const delivered = await waitForCondition(async () => {
                const rows = await FindRows<{ DeliveredAt: Date | string | null }>(ctx, CredentialingEntity.NotificationLog, `EventKey LIKE 'submitted:${Quote(scratch.ApplicationID.toLowerCase())}:%'`, ['DeliveredAt'], system());
                return rows.length === uniqueStaffIDs.length && rows.every((r) => r.DeliveredAt != null);
            }, 60_000);
            Assert(delivered, 'the work queue delivered every outbox row');
            for (const staffID of uniqueStaffIDs) {
                const notes = await FindRows<{ ID: string; Message: string }>(
                    ctx,
                    'MJ: User Notifications',
                    `UserID = '${Quote(staffID)}' AND ResourceRecordID = '${Quote(scratch.ApplicationID)}'`,
                    ['ID', 'Message'],
                    system(),
                );
                // Only the submission notice counts: the server's own AI review of the submission (its durable dispatch
                // step) may finish inside this wait and notify staff too, with its own wording.
                const submittedNotes = notes.filter((n) => n.Message.includes(' submitted the '));
                AssertEqual(submittedNotes.length, 1, `staff ${staffID} got exactly one submission notification`);
                Assert(
                    notes.every((n) => n.Message.includes(' submitted the ') || n.Message.includes(' has finished.')),
                    `staff ${staffID} got no notification but the submission and the AI review's`,
                );
            }

            const staffBNotes = await FindRows<{ ID: string }>(
                ctx,
                'MJ: User Notifications',
                `UserID = '${Quote(world.StaffB.ID)}' AND ResourceRecordID = '${Quote(scratch.ApplicationID)}'`,
                ['ID'],
                system(),
            );
            AssertEqual(staffBNotes.length, 0, 'staff-b got zero notifications');

            // Point notifier at a missing notification type, verify submit still succeeds without blocking.
            await registerFixtures(ctx, new EngineNotifier({ TypeNameOverride: 'Credentialing: Missing Notification Type' }));
            const scratch2 = await createScratchApplication(ctx, world, { RequiresAttestation: false });
            await confirmAllStandards(ctx, scratch2);
            await fulfillRequiredDocuments(ctx, fixtures, scratch2);

            const out2 = expectSuccess(
                await new SubmitApplicationOperation().Execute(
                    { ApplicationID: scratch2.ApplicationID, Attestation: null },
                    { provider: ctx.Provider, user: scratch2.Contact },
                ),
                'submit succeeds even when notification type is missing',
            );
            Assert(out2.SubmittedAt.length > 0, 'second submit stamped');
            AssertEqual((await readApplication(ctx, scratch2.ApplicationID)).Status, 'Submitted', 'second app Submitted');
        },
    },
    {
        Id: 'cred-submission.10',
        Name: 'a submission enqueues one Dispatch Submission step; running it gives a registered OnSubmitted handler the application once and sets SubmissionDispatchedAt',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            const received: string[] = [];
            const subName = `cred-sub-10-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) received.push(e.ApplicationID);
            });
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit with subscriber');
                const step = capture.Only(scratch.ApplicationID);
                AssertEqual(await runDispatchStep(step), 'Dispatched', 'the step dispatched');
                Assert((await readApplication(ctx, scratch.ApplicationID)).SubmissionDispatchedAt != null, 'SubmissionDispatchedAt was set');
                AssertEqual(received.length, 1, 'subscriber received the application once');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
            }
        },
    },
    {
        Id: 'cred-submission.11',
        Name: 'a handler throwing on the first attempt fails the step and leaves SubmissionDispatchedAt NULL; the step retry dispatches; a further attempt does nothing; the drain leaves a post-switch submission to its step',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            let calls = 0;
            const subName = `cred-sub-11-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (!UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) return;
                calls++;
                if (calls === 1) throw new Error('transient subscriber error');
            });
            ApplicationEvents.Seams.OnlyApplicationIDs = [scratch.ApplicationID];
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit succeeds despite first-attempt subscriber throw');
                const step = capture.Only(scratch.ApplicationID);
                AssertEqual(await runDispatchStep(step), 'Failed', 'first attempt failed (the dispatcher retries the step)');
                const afterFirst = await readApplication(ctx, scratch.ApplicationID);
                AssertEqual(afterFirst.SubmissionDispatchedAt, null, 'SubmissionDispatchedAt stayed NULL');
                AssertEqual(afterFirst.SubmissionDispatchClaimID, null, 'the failed attempt cleared its claim');
                AssertEqual(await ApplicationEvents.Redispatch(), 0, 'the drain leaves a post-switch submission to its step');

                AssertEqual(await runDispatchStep(step), 'Dispatched', 'the step retry dispatched');
                AssertEqual(calls, 2, 'handler called a second time');
                AssertEqual(await runDispatchStep(step), 'Busy', 'a further attempt finds it dispatched');
                AssertEqual(calls, 2, 'handler not called again');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
                ApplicationEvents.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-submission.12',
        Name: 'with the notifier throwing, submit succeeds and its dispatch step is unaffected',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx, {
                async Send() {
                    throw new Error('notification outage');
                },
            });
            let handlerCalls = 0;
            const subName = `cred-sub-12-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) handlerCalls++;
            });
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit succeeds while notifier throws');
                AssertEqual(await runDispatchStep(capture.Only(scratch.ApplicationID)), 'Dispatched', 'dispatch completed despite notifier throwing');
                AssertEqual(handlerCalls, 1, 'subscriber ran once');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
            }
        },
    },
    {
        Id: 'cred-submission.13',
        Name: 'while the step holds its claim inside the handlers, another dispatch and the drain return Busy / 0, and the handler runs once',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            let enteredResolve!: () => void;
            let releaseResolve!: () => void;
            const entered = new Promise<void>((r) => {
                enteredResolve = r;
            });
            const release = new Promise<void>((r) => {
                releaseResolve = r;
            });
            let handlerRuns = 0;
            const subName = `cred-sub-13-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) handlerRuns++;
            });
            ApplicationEvents.Seams.OnlyApplicationIDs = [scratch.ApplicationID];
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit enqueues the step');
                const step = capture.Only(scratch.ApplicationID);
                ApplicationEvents.Seams.InHandler = async () => {
                    enteredResolve();
                    await release;
                };
                const holding = runDispatchStep(step);
                await entered;
                ApplicationEvents.Seams.InHandler = undefined;
                AssertEqual(await ApplicationEvents.Dispatch(scratch.ApplicationID, randomUUID().toUpperCase()), 'Busy', 'another dispatch returns Busy');
                AssertEqual(await ApplicationEvents.Redispatch(), 0, 'the drain returns 0 while the claim is live');

                releaseResolve();
                AssertEqual(await holding, 'Dispatched', 'the held step finished');
                AssertEqual(handlerRuns, 1, 'handler ran once');
            } finally {
                releaseResolve();
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
                ApplicationEvents.Seams.InHandler = undefined;
                ApplicationEvents.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-submission.14',
        Name: 'a handler that always throws fails each attempt of the step; after 5 the step reports GaveUp and SubmissionDispatchNote is set',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            const subName = `cred-sub-14-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) throw new Error('permanent failure');
            });
            ApplicationEvents.Seams.OnlyApplicationIDs = [scratch.ApplicationID];
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit succeeds even when subscriber always fails');
                const step = capture.Only(scratch.ApplicationID);
                for (let attempt = 1; attempt <= ApplicationEvents.MaxAttempts; attempt++) {
                    AssertEqual(await runDispatchStep(step), 'Failed', `attempt ${attempt} Failed`);
                }
                const afterFive = await readApplication(ctx, scratch.ApplicationID);
                AssertEqual(afterFive.SubmissionDispatchAttempts, ApplicationEvents.MaxAttempts, 'attempts reached the cap');
                AssertEqual(afterFive.SubmissionDispatchedAt, null, 'SubmissionDispatchedAt still NULL');
                AssertEqual(afterFive.SubmissionDispatchNote, SUBMISSION_DISPATCH_GAVE_UP_NOTE, 'SubmissionDispatchNote set');
                AssertEqual(await runDispatchStep(step), 'GaveUp', 'a further attempt returns GaveUp');
                AssertEqual(await ApplicationEvents.Redispatch(), 0, 'the drain selects nothing');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
                ApplicationEvents.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-submission.15',
        Name: 'a step that died during its final attempt (attempts 5, its own claim past the step lease but not stale, no note) writes the gave-up note on its retry, without waiting out the stale window',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            const subName = `cred-sub-15-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) throw new Error('permanent failure');
            });
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit succeeds');
                const step = capture.Only(scratch.ApplicationID);
                // The state the step leaves when its process dies inside the handlers of attempt 5: claim() raised the
                // attempts to the cap and stored the step's claim; finish() never ran. MJ retries the step once its lease
                // lapsed, so the claim is older than the lease (a younger one is a duplicate run of the live step, which
                // gets Busy) and still inside the stale window.
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const app = await LoadEntity<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, scratch.ApplicationID, system());
                    app.SubmissionDispatchAttempts = ApplicationEvents.MaxAttempts;
                    app.SubmissionDispatchClaimID = step.DispatchID;
                    app.SubmissionDispatchClaimedAt = new Date(Date.now() - (ApplicationEvents.StepLeaseSeconds + 60) * 1000);
                    app.SubmissionDispatchNote = null;
                    await scope.Save(app);
                });

                AssertEqual(await runDispatchStep(step), 'GaveUp', 'the retry resumes its own claim and gives up');
                const after = await readApplication(ctx, scratch.ApplicationID);
                AssertEqual(after.SubmissionDispatchNote, SUBMISSION_DISPATCH_GAVE_UP_NOTE, 'the gave-up note is written');
                AssertEqual(after.SubmissionDispatchClaimID, null, 'the dead claim is cleared');
                AssertEqual(after.SubmissionDispatchedAt, null, 'still not dispatched');
                AssertEqual(after.SubmissionDispatchAttempts, ApplicationEvents.MaxAttempts, 'no attempt beyond the cap');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
            }
        },
    },
    {
        Id: 'cred-submission.16',
        Name: `a backlog of ${OUTBOX_BACKLOG_ROWS} owed rows is delivered newest first, a page of at most ${Notifications.PageSize} at a time, at most ${Notifications.PassRowBudget} rows a pass, with the heap within ${OUTBOX_HEAP_BOUND_MB} MB; the platform keeps none of the in-app notifications EngineNotifier sends`,
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const hex = runHex();
            const recipient = await EnsureUser(ctx, `outbox.load.${hex}@example.test`, `OutboxLoad${hex}`, [STAFF_ROLE], 'Staff');
            const keys = await queueScratchBacklog(ctx, recipient.ID, `outbox-load:${hex}`, OUTBOX_BACKLOG_ROWS);

            const notifier = new CountingNotifier();
            CredentialingServices.Register({ Notifier: notifier });
            /** The page sizes of each pass, one list per pass. */
            const pagesByPass: number[][] = [];
            Notifications.Seams.OnlyUserIDs = [recipient.ID];
            Notifications.Seams.OnPage = (rows) => pagesByPass[pagesByPass.length - 1].push(rows);
            // Rows written straight to the outbox publish no message: they are the drain's, as rows from before the
            // switch to the work queue are.
            Notifications.Seams.SwitchedAt = () => new Date(Date.now() + 60 * 60_000);
            const passes: number[] = [];
            let heapBefore = 0;
            let heapAfter = 0;
            try {
                heapBefore = heapUsedAfterCollection();
                for (let i = 0; i < Math.ceil(OUTBOX_BACKLOG_ROWS / Notifications.PassRowBudget) + 1; i++) {
                    pagesByPass.push([]);
                    passes.push((await Notifications.Deliver()).Delivered);
                }
                heapAfter = heapUsedAfterCollection();
            } finally {
                Notifications.Seams.OnlyUserIDs = undefined;
                Notifications.Seams.OnPage = undefined;
                Notifications.Seams.SwitchedAt = undefined;
            }
            const pages = pagesByPass.flat();
            const tried = pagesByPass.map((p) => p.reduce((a, b) => a + b, 0));

            // A running MJAPI delivers the same outbox from its own sweep and nudges (it has no seam), so
            // rows this process finds already stamped are skipped: one delivery per row, whoever makes it.
            // The rows delivered elsewhere are the backlog's delivered rows this process did not send.
            const backlog = await FindRows<{ EventKey: string; DeliveredAt: Date | string | null; __mj_CreatedAt: Date | string }>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'outbox-load:${Quote(hex)}:%'`,
                ['EventKey', 'DeliveredAt', '__mj_CreatedAt'],
                system(),
            );
            AssertEqual(backlog.length, keys.length, 'every queued row is read back');
            const sentHere = new Set(notifier.Sent);
            AssertEqual(sentHere.size, notifier.Sent.length, 'this process sent no row twice');
            const elsewhere = backlog.filter((r) => r.DeliveredAt != null && !sentHere.has(r.EventKey)).length;
            AssertEqual(notifier.Sent.length + elsewhere, OUTBOX_BACKLOG_ROWS, 'every row was delivered once, here or by the running server');
            Assert(
                tried.every((n) => n <= Notifications.PassRowBudget),
                `no pass tries more than ${Notifications.PassRowBudget} rows (tried per pass: ${tried.join(', ')})`,
            );
            for (let i = 0; i + 1 < tried.length; i++) {
                Assert(tried[i] === Notifications.PassRowBudget || tried[i + 1] === 0, `a pass stops short of its budget only when the backlog is drained (tried per pass: ${tried.join(', ')})`);
            }
            AssertEqual(tried[tried.length - 1], 0, 'the last pass finds nothing owed');
            if (elsewhere === 0) {
                const expected: number[] = [];
                for (let left = OUTBOX_BACKLOG_ROWS; expected.length < passes.length; left -= expected[expected.length - 1]) {
                    expected.push(Math.min(left, Notifications.PassRowBudget));
                }
                AssertEqual(passes.join(','), expected.join(','), 'each pass delivers at most its budget, and the backlog drains over the passes');
            }
            Assert(pages.every((n) => n >= 1 && n <= Notifications.PageSize), `every page holds at most ${Notifications.PageSize} rows (pages: ${pages.length})`);
            Assert(pages.reduce((a, b) => a + b, 0) <= OUTBOX_BACKLOG_ROWS, 'the pages together hold each owed row at most once');
            const createdAt = new Map(backlog.map((r) => [r.EventKey, new Date(r.__mj_CreatedAt).getTime()]));
            const later = notifier.Sent.findIndex((key, i) => i > 0 && (createdAt.get(key) ?? 0) > (createdAt.get(notifier.Sent[i - 1]) ?? 0));
            AssertEqual(later, -1, 'newest first: no row is sent before a row created after it');
            const growthMB = (heapAfter - heapBefore) / 1_048_576;
            LogStatus(
                `cred-submission.16: ${notifier.Sent.length} rows here and ${elsewhere} by the running server, in passes ${passes.join(', ')} (tried ${tried.join(', ')}) and ${pages.length} pages; heap after collection ${(heapBefore / 1_048_576).toFixed(1)} -> ${(heapAfter / 1_048_576).toFixed(1)} MB (${growthMB.toFixed(1)} MB)`,
            );
            Assert(growthMB < OUTBOX_HEAP_BOUND_MB, `the heap grew ${growthMB.toFixed(1)} MB over the delivery (bound ${OUTBOX_HEAP_BOUND_MB} MB)`);
            const owed = await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `UserID = '${Quote(recipient.ID)}' AND DeliveredAt IS NULL`, ['ID'], system());
            AssertEqual(owed.length, 0, 'nothing of the backlog is owed afterwards');

            // The real notifier: the in-app rows it creates are in the database and not in the process.
            const engineKeys = await queueScratchBacklog(ctx, recipient.ID, `outbox-engine:${hex}`, OUTBOX_ENGINE_ROWS);
            CredentialingServices.Register({ Notifier: new EngineNotifier() });
            Notifications.Seams.OnlyUserIDs = [recipient.ID];
            Notifications.Seams.SwitchedAt = () => new Date(Date.now() + 60 * 60_000);
            let engineDelivered = 0;
            try {
                engineDelivered = (await Notifications.Deliver()).Delivered;
            } finally {
                Notifications.Seams.OnlyUserIDs = undefined;
                Notifications.Seams.SwitchedAt = undefined;
            }
            const created = await FindRows<{ ID: string; Title: string }>(ctx, 'MJ: User Notifications', `UserID = '${Quote(recipient.ID)}' AND Title LIKE 'outbox-engine:${Quote(hex)}:%'`, ['ID', 'Title'], system());
            AssertEqual(created.length, OUTBOX_ENGINE_ROWS, 'one in-app notification per row');
            AssertEqual(new Set(created.map((r) => r.Title)).size, engineKeys.length, 'no row became two in-app notifications');
            Assert(engineDelivered <= OUTBOX_ENGINE_ROWS, `EngineNotifier delivers the rows the running server did not (${engineDelivered} of ${OUTBOX_ENGINE_ROWS})`);
            LogStatus(`cred-submission.16: EngineNotifier delivered ${engineDelivered} of ${OUTBOX_ENGINE_ROWS} here`);
            const createdIDs = new Set(created.map((r) => r.ID.toLowerCase()));
            const kept = UserInfoEngine.Instance.AllNotifications.filter((n) => createdIDs.has(n.ID.toLowerCase()));
            AssertEqual(kept.length, 0, "the process's UserInfoEngine cache holds none of them");
        },
    },
    {
        Id: 'cred-submission.17',
        Name: 'a submission whose server stops before its dispatch step runs is dispatched exactly once when the step runs after the restart',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            let runs = 0;
            const subName = `cred-sub-17-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) runs++;
            });
            const capture = captureDispatchSteps();
            try {
                // The step committed with the submission and never ran: the server stopped first.
                await submitScratch(ctx, scratch, 'submit enqueues the step');
                const step = capture.Only(scratch.ApplicationID);
                AssertEqual((await readApplication(ctx, scratch.ApplicationID)).SubmissionDispatchedAt, null, 'nothing dispatched before the step runs');
                // After the restart the dispatcher runs it; a duplicate delivery of the same step changes nothing.
                AssertEqual(await runDispatchStep(step), 'Dispatched', 'the step dispatches after the restart');
                AssertEqual(await runDispatchStep(step), 'Busy', 'running the step again finds it dispatched');
                AssertEqual(runs, 1, 'the subscribers ran exactly once');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
            }
        },
    },
    {
        Id: 'cred-submission.18',
        Name: 'a pre-switch application with SubmissionDispatchedAt NULL is dispatched once by the drain and never again by the durable step',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            const switchedAt = await dispatchSwitchedAt(ctx);
            let runs = 0;
            const subName = `cred-sub-18-${runHex()}`;
            ApplicationEvents.OnSubmitted(subName, async (e) => {
                if (UUIDsEqual(e.ApplicationID, scratch.ApplicationID)) runs++;
            });
            ApplicationEvents.Seams.OnlyApplicationIDs = [scratch.ApplicationID];
            const capture = captureDispatchSteps();
            try {
                await submitScratch(ctx, scratch, 'submit');
                const step = capture.Only(scratch.ApplicationID);
                // As if submitted before the switch: its submission enqueued no step the server would run.
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const app = await LoadEntity<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, scratch.ApplicationID, system());
                    app.SubmittedAt = new Date(switchedAt.getTime() - 60_000);
                    await scope.Save(app);
                });
                AssertEqual(await ApplicationEvents.Redispatch(), 1, 'the drain dispatches the pre-switch application');
                AssertEqual(runs, 1, 'the subscribers ran once');
                AssertEqual(await ApplicationEvents.Redispatch(), 0, 'a further drain selects nothing');
                AssertEqual(await runDispatchStep(step), 'Busy', 'a durable step for it finds it dispatched');
                AssertEqual(runs, 1, 'and the subscribers did not run again');
            } finally {
                capture.Restore();
                ApplicationEvents.OffSubmitted(subName);
                ApplicationEvents.Seams.OnlyApplicationIDs = undefined;
            }
        },
    },
    {
        Id: 'cred-submission.19',
        Name: 'a rolled-back operation leaves no outbox row and publishes no notification message; the same event committed writes both',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            const keyFilter = `LIKE 'submitted:${Quote(scratch.ApplicationID.toLowerCase())}:%'`;
            const queueEvent = (scope: OperationWriteScope) =>
                Notifications.Queue(scope, { Kind: 'Application submitted', ApplicationID: scratch.ApplicationID, ActorUserID: scratch.Contact.ID });
            let rolledBack = false;
            try {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    await queueEvent(scope);
                    throw new Error('rolled back (check)');
                });
            } catch {
                rolledBack = true;
            }
            Assert(rolledBack, 'the operation rolled back');
            AssertEqual((await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey ${keyFilter}`, ['ID'], system())).length, 0, 'no outbox row');
            AssertEqual((await FindRows<{ ID: string }>(ctx, 'MJ: Work Queue Deduplications', `DeduplicationKey ${keyFilter}`, ['ID'], system())).length, 0, 'no message published');

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                await queueEvent(scope);
            });
            const rows = await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey ${keyFilter}`, ['ID'], system());
            Assert(rows.length > 0, 'the committed event wrote its outbox rows');
            AssertEqual((await FindRows<{ ID: string }>(ctx, 'MJ: Work Queue Deduplications', `DeduplicationKey ${keyFilter}`, ['ID'], system())).length, rows.length, 'and one message per row');
        },
    },
    {
        Id: 'cred-submission.20',
        Name: 'a redelivered notification message sends nothing: the row the work queue delivered is sent once',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const scratch = await readyScratchApplication(ctx);
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                await Notifications.Queue(scope, { Kind: 'Application submitted', ApplicationID: scratch.ApplicationID, ActorUserID: scratch.Contact.ID });
            });
            const keyFilter = `EventKey LIKE 'submitted:${Quote(scratch.ApplicationID.toLowerCase())}:%'`;
            const delivered = await waitForCondition(async () => {
                const rows = await FindRows<{ DeliveredAt: Date | string | null }>(ctx, CredentialingEntity.NotificationLog, keyFilter, ['DeliveredAt'], system());
                return rows.length > 0 && rows.every((r) => r.DeliveredAt != null);
            }, 60_000);
            Assert(delivered, 'the work queue delivered the rows');
            const [row] = await FindRows<{ ID: string; UserID: string }>(ctx, CredentialingEntity.NotificationLog, keyFilter, ['ID', 'UserID'], system());

            const notifier = new CountingNotifier();
            CredentialingServices.Register({ Notifier: notifier });
            const outcome = await new NotificationDeliveryHandler().Handle(
                { Payload: { NotificationLogID: row.ID } } as Partial<WorkMessage<NotificationDeliveryMessage>> as WorkMessage<NotificationDeliveryMessage>,
                {} as Partial<WorkContext> as WorkContext,
            );
            AssertEqual(outcome.Kind, 'Complete', 'the redelivered message completes');
            AssertEqual(notifier.Sent.length, 0, 'and sends nothing');
            const notes = await FindRows<{ ID: string }>(ctx, 'MJ: User Notifications', `UserID = '${Quote(row.UserID)}' AND ResourceRecordID = '${Quote(scratch.ApplicationID)}'`, ['ID'], system());
            AssertEqual(notes.length, 1, 'the recipient has the one notification the queue sent');
        },
    },
];

/** A notifier that records the event keys it was asked to send and keeps nothing else. */
class CountingNotifier implements Notifier {
    public readonly Sent: string[] = [];

    public async Send(_userID: string, _typeName: string, title: string): Promise<void> {
        this.Sent.push(title);
    }
}

/**
 * Queues `count` owed outbox rows for `userID` (title and event key `<prefix>:<n>`), 100 to a
 * transaction, each a little newer than the one before; returns their keys, oldest first.
 */
async function queueScratchBacklog(ctx: IntegrationCheckContext, userID: string, prefix: string, count: number): Promise<string[]> {
    const keys: string[] = [];
    for (let start = 0; start < count; start += 100) {
        await OperationWrite.Run(ctx.Provider, async (scope) => {
            for (let n = start; n < Math.min(count, start + 100); n++) {
                const key = `${prefix}:${String(n).padStart(5, '0')}`;
                const log = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingNotificationLogEntity>(CredentialingEntity.NotificationLog, system());
                log.NewRecord();
                log.EventKey = key;
                log.UserID = userID;
                log.TypeName = 'Decision issued';
                log.Title = key;
                log.Body = `Outbox load check ${key}.`;
                log.Target = JSON.stringify({ Screen: 'My Applications' });
                log.DeliveredAt = null;
                log.Attempts = 0;
                log.LastError = null;
                await scope.Save(log);
                keys.push(key);
            }
        });
    }
    return keys;
}

/** `heapUsed` after a full collection (`--expose-gc` turned on for this process at the first call). */
function heapUsedAfterCollection(): number {
    setFlagsFromString('--expose-gc');
    const gc: unknown = runInNewContext('gc');
    if (typeof gc === 'function') {
        gc();
        gc();
    }
    return process.memoryUsage().heapUsed;
}

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
