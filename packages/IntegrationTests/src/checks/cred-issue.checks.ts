/**
 * `cred-issue` — server-transport checks for review plan Task 14 (`CRD-28 - Issuance`): signing and
 * recording decisions, credential issue and renewal, number allocation under contention, the
 * two-phase letter store and its completion, both orphan passes, the letter and certificate routes,
 * credential status changes and My Credentials.
 *
 * Every check creates its own scratch programs, subjects, applicants and signatories; no world persona
 * is attached to scratch data (world staff act as staff of their own organization).
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { BaseEngine, BaseEngineRegistry, CompositeKey, type BaseEntity, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonOrganizationEntity } from '@mj-biz-apps/common-entities';
import {
    ChangeCredentialStandingOperation,
    ChangeCredentialStatusOperation,
    CreateCommitteeOperation,
    CREDENTIALING_COMMITTEE_ROLE,
    CredentialingEntity,
    GetCredentialsOperation,
    GetDecisionOperation,
    GetMyCredentialsOperation,
    GetScopeCandidatesOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PUBLIC_VERIFICATION_KEYS,
    PUBLIC_VERIFICATION_NOT_FOUND_REASON,
    PublicVerificationRules,
    REGISTRY_NOTE,
    RecordDecisionOperation,
    RecordExternalCredentialOperation,
    ReturnDecisionOperation,
    ReturnToStaffOperation,
    ReviewerLabels,
    SaveConditionsOperation,
    SaveDecisionOperation,
    SaveDecisionScopeOperation,
    SaveRecommendationsOperation,
    SendToExecutiveOperation,
    SignDecisionOperation,
    type DecisionOutcome,
    type ProgramType,
    type SignDecisionOutput,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    DatabaseReadingData,
    LETTER_COMPLETION_SWITCH,
    LETTER_OBJECT_PREFIX,
    ORPHAN_FILE_MINUTES,
    OperationWrite,
    SignAndIssue,
    SystemUser,
    type OperationWriteScope,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingRecommendationEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { DocumentRoutes, PdfRenderer, RegistryExportRoute, StorageEvidenceStore, VerificationRoute, WorkerTextExtractor, type HttpReply } from '@mj-biz-apps/credentialing-server';
import { WithActors } from '../actors.js';
import { CaptureDurableSteps, type DurableStepCapture } from '../durable-capture.js';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, COMMITTEE_TYPE_NAME, COMMITTEE_TYPES_ENTITY, COMMITTEES_ENTITY, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';
import { LeaksIn } from './anonymity.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type CredentialEntity = mjBizAppsCredentialingCredentialEntity;
type CycleEntity = mjBizAppsCredentialingCycleEntity;

const DAY_MS = 86_400_000;
const FILES_ENTITY = 'MJ: Files';
const LETTER_TEXT = 'Dear applicant,\n\nThis letter confirms that your application has resulted in a decision of Recognized, effective Dec 15, 2026.';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(r: RemoteOpResult<T>): string {
    return `${r.Success ? 'Success' : 'Failure'} ${r.ResultCode ?? ''}: ${r.ErrorMessage ?? ''}`;
}

function system(): UserInfo {
    return SystemUser.Get('cred-issue checks');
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

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

async function load<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, id: string): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, system());
    Assert(await entity.InnerLoad(CompositeKey.FromID(id)), `load ${entityName} ${id}`);
    return entity;
}

function dateOnly(value: Date | string): string {
    const d = value instanceof Date ? value : new Date(value);
    return d.toISOString().slice(0, 10);
}

/** The real evidence store (letters included) and PDF renderer, as the server registers them. */
function useRealServices(): void {
    const account = process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim();
    Assert(account != null && account.length > 0, 'CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT is configured for the check process');
    CredentialingServices.Register({ Store: new StorageEvidenceStore(account), Documents: new PdfRenderer() });
}

/** Holds back the Complete Letter steps signings enqueue, so the server's run of them does not race the check. */
function captureLetterSteps(): DurableStepCapture {
    return CaptureDurableSteps('Credentialing complete letter ');
}

/** When letter completion switched to the durable step (the marker its migration wrote). */
async function letterSwitchedAt(ctx: IntegrationCheckContext): Promise<Date> {
    const rows = await FindRows<{ StartedAt: string }>(
        ctx,
        CredentialingEntity.SweepRun,
        `StepName = '${LETTER_COMPLETION_SWITCH.StepName}' AND Slot = '${LETTER_COMPLETION_SWITCH.Slot}'`,
        ['StartedAt'],
    );
    AssertEqual(rows.length, 1, 'the letter completion switch marker exists');
    return new Date(rows[0].StartedAt);
}

function resetSeams(): void {
    SignAndIssue.Seams.Now = undefined;
    SignAndIssue.Seams.AfterLocks = undefined;
    SignAndIssue.Seams.AfterCommitBeforeLetter = undefined;
    SignAndIssue.Seams.AfterPutLetter = undefined;
    SignAndIssue.Seams.OnlyDecisionIDs = undefined;
    SignAndIssue.Seams.LetterSwitchedAt = undefined;
    SignAndIssue.Seams.LiveLetterSteps = undefined;
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Scratch data ──────────────────────────────────────────────────────────────

interface ProgramOpts {
    OrgID: string;
    RequiresExecutiveApproval: boolean;
    ProgramType?: ProgramType;
    Prefix?: string;
    CommitteeID?: string | null;
    TermMonths?: number;
}

/**
 * The deciding committee of every scratch version of an organization here: a committee of its own, so
 * no world committee member (committee-a) has standing on these applications — the isolation probe
 * reads its letter target from them. Created once through `CreateCommittee`, found by name after.
 */
async function issuanceCommittee(ctx: IntegrationCheckContext, world: CredentialingWorld, orgID: string): Promise<string> {
    const name = `Issuance Check Committee ${UUIDsEqual(orgID, world.OrgA.ID) ? 'A' : 'B'}`;
    const found = await FindRows<{ ID: string }>(ctx, COMMITTEES_ENTITY, `Name = '${Quote(name)}'`, ['ID'], system());
    if (found.length > 0) {
        return found[0].ID;
    }
    const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`, ['ID']);
    Assert(types.length === 1, `committee type '${COMMITTEE_TYPE_NAME}' exists`);
    const program = UUIDsEqual(orgID, world.OrgA.ID) ? world.ReviewProgram.Program.ID : world.ApplicantProgramB.Program.ID;
    const staff = UUIDsEqual(orgID, world.OrgA.ID) ? world.StaffA : world.StaffB;
    return expectOk(await new CreateCommitteeOperation().Execute({ ProgramID: program, Name: name, CommitteeTypeID: types[0].ID }, { provider: ctx.Provider, user: staff }), `create ${name}`).CommitteeID;
}

async function scratchProgram(ctx: IntegrationCheckContext, opts: ProgramOpts): Promise<ProgramTree> {
    const h = hex();
    const committeeID = opts.CommitteeID ?? (await issuanceCommittee(ctx, await GetOrLoadWorld(ctx), opts.OrgID));
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: opts.OrgID,
            Program: { Name: `Issue Program ${h}`, ProgramType: opts.ProgramType ?? 'Recognition', SubjectType: 'Organization', SubjectNoun: 'organization', CredentialPrefix: opts.Prefix ?? `IS${h.slice(0, 6).toUpperCase()}` },
            Version: { Label: '2026', CommitteeID: committeeID },
            Sections: [{ Number: '1', Name: 'Governance', Sequence: 1, Standards: [{ Code: '1.1', Statement: `Issue standard 1.1 (${h}).`, ResponseType: 'Narrative', Sequence: 1 }] }],
            DocumentRequirements: [],
        },
        ctx.User,
    );
    if (tree.Version.Status === 'Draft') {
        tree.Version.RequiresExecutiveApproval = opts.RequiresExecutiveApproval;
        tree.Version.CredentialTermMonths = opts.TermMonths ?? 36;
        tree.Version.RenewalLeadDays = 180;
        tree.Version.Status = 'Active';
        Assert(await tree.Version.Save(), `activating issue check version (${tree.Version.LatestResult?.CompleteMessage ?? ''})`);
    }
    return tree;
}

interface ScratchApp {
    SubjectID: string;
    ApplicationID: string;
    Applicant: UserInfo | null;
}

interface AppOpts {
    Status: ApplicationEntity['Status'];
    SubjectID?: string;
    CycleID?: string | null;
    WithContact?: boolean;
}

async function scratchApplicant(ctx: IntegrationCheckContext): Promise<UserInfo> {
    const h = hex();
    return EnsureUser(ctx, `issue.app.${h}@example.test`, `IssueApp${h}`, [APPLICANT_ROLE], 'Issue');
}

/** A subject (unless `SubjectID` is given) with an application at `Status` whose committee window closed yesterday. */
async function scratchApplication(ctx: IntegrationCheckContext, tree: ProgramTree, orgID: string, opts: AppOpts): Promise<ScratchApp> {
    const applicant = opts.SubjectID == null && opts.WithContact !== false ? await scratchApplicant(ctx) : null;
    const sys = system();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        let subjectID = opts.SubjectID ?? '';
        if (opts.SubjectID == null) {
            const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
            subject.AccreditingOrganizationID = orgID;
            subject.SubjectType = 'Organization';
            subject.DisplayName = `Issue Subject ${hex()}`;
            subject.PrimaryEmail = applicant?.Email ?? `issue.subject.${hex()}@example.test`;
            subject.Status = 'Active';
            await scope.Save(subject);
            subjectID = subject.ID;
            if (applicant != null) {
                await addContact(ctx, scope, subjectID, applicant.ID);
            }
        }
        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
        app.SubjectID = subjectID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = opts.Status;
        app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
        app.StageEnteredAt = new Date(Date.now() - 7 * DAY_MS);
        app.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
        if (opts.CycleID != null) {
            app.CycleID = opts.CycleID;
            app.IsRenewal = true;
            app.Kind = 'Renewal';
        }
        await scope.Save(app);
        return { SubjectID: subjectID, ApplicationID: app.ID, Applicant: applicant };
    });
}

async function addContact(ctx: IntegrationCheckContext, scope: OperationWriteScope, subjectID: string, userID: string): Promise<void> {
    const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system());
    contact.SubjectID = subjectID;
    contact.UserID = userID;
    contact.ContactRole = 'Primary';
    contact.InvitedByUserID = ctx.User.ID;
    contact.LastInvitedAt = new Date();
    await scope.Save(contact);
}

interface DecisionOpts {
    Status: 'Draft' | 'With Executive';
    Outcome?: DecisionOutcome;
    Recommendations?: string[];
}

async function scratchDecision(ctx: IntegrationCheckContext, applicationID: string, opts: DecisionOpts): Promise<string> {
    const sys = system();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const decision = await newRecord<DecisionEntity>(ctx, CredentialingEntity.Decision, sys);
        decision.ApplicationID = applicationID;
        decision.Status = 'Draft';
        decision.Outcome = opts.Outcome ?? 'Approved';
        decision.EffectiveDate = new Date('2026-12-15T00:00:00.000Z');
        decision.LetterText = LETTER_TEXT;
        await scope.Save(decision);
        let sequence = 0;
        for (const body of opts.Recommendations ?? []) {
            const rec = await newRecord<mjBizAppsCredentialingRecommendationEntity>(ctx, CredentialingEntity.Recommendation, sys);
            rec.DecisionID = decision.ID;
            rec.Body = body;
            rec.IsIncluded = true;
            rec.Sequence = sequence++;
            await scope.Save(rec);
        }
        if (opts.Status !== 'Draft') {
            decision.Status = opts.Status;
            await scope.Save(decision);
        }
        return decision.ID;
    });
}

async function scratchSignatory(ctx: IntegrationCheckContext, orgID: string, active: boolean = true): Promise<UserInfo> {
    const h = hex();
    const user = await EnsureUser(ctx, `issue.sig.${h}@example.test`, `IssueSig${h}`, [CREDENTIALING_COMMITTEE_ROLE], 'Signatory');
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const sig = await newRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(ctx, CredentialingEntity.OrganizationSignatory, system());
        sig.AccreditingOrganizationID = orgID;
        sig.UserID = user.ID;
        sig.Title = 'Executive Director';
        sig.IsActive = active;
        await scope.Save(sig);
    });
    return user;
}

/** A first application at Executive Sign-Off with its decision with the executive, on a version that requires sign-off. */
async function signable(ctx: IntegrationCheckContext, world: CredentialingWorld, outcome: DecisionOutcome = 'Approved'): Promise<{ Tree: ProgramTree; App: ScratchApp; DecisionID: string }> {
    const tree = await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: true });
    const app = await scratchApplication(ctx, tree, world.OrgA.ID, { Status: 'Executive Sign-Off' });
    const decisionID = await scratchDecision(ctx, app.ApplicationID, { Status: 'With Executive', Outcome: outcome, Recommendations: ['Keep annual board minutes.'] });
    return { Tree: tree, App: app, DecisionID: decisionID };
}

/** A first application at Committee with a complete Draft decision, on a version without executive approval. */
async function recordable(ctx: IntegrationCheckContext, orgID: string, tree?: ProgramTree, outcome: DecisionOutcome = 'Approved'): Promise<{ Tree: ProgramTree; App: ScratchApp; DecisionID: string }> {
    const t = tree ?? (await scratchProgram(ctx, { OrgID: orgID, RequiresExecutiveApproval: false }));
    const app = await scratchApplication(ctx, t, orgID, { Status: 'Committee' });
    const decisionID = await scratchDecision(ctx, app.ApplicationID, { Status: 'Draft', Outcome: outcome, Recommendations: ['Keep annual board minutes.'] });
    return { Tree: t, App: app, DecisionID: decisionID };
}

async function credentialOf(ctx: IntegrationCheckContext, subjectID: string): Promise<CredentialEntity[]> {
    return FindRows<CredentialEntity>(ctx, CredentialingEntity.Credential, `SubjectID = '${Quote(subjectID)}'`, undefined, system());
}

async function cyclesOf(ctx: IntegrationCheckContext, credentialID: string): Promise<CycleEntity[]> {
    return FindRows<CycleEntity>(ctx, CredentialingEntity.Cycle, `CredentialID = '${Quote(credentialID)}'`, undefined, system());
}

async function fileExists(ctx: IntegrationCheckContext, fileID: string): Promise<boolean> {
    const rows = await FindRows<{ ID: string }>(ctx, FILES_ENTITY, `ID = '${Quote(fileID)}'`, ['ID'], system());
    return rows.length === 1;
}

async function letterFilesOf(ctx: IntegrationCheckContext, decisionID: string): Promise<string[]> {
    const rows = await FindRows<{ ID: string }>(ctx, FILES_ENTITY, `Name = 'decision-letter-${decisionID.toLowerCase()}.pdf' AND ProviderKey LIKE '${LETTER_OBJECT_PREFIX}%'`, ['ID'], system());
    return rows.map((r) => r.ID);
}

/** Issues a credential by recording an approved decision; returns it. */
async function issuedCredential(ctx: IntegrationCheckContext, world: CredentialingWorld, tree?: ProgramTree): Promise<{ Tree: ProgramTree; App: ScratchApp; Output: SignDecisionOutput }> {
    const setup = await recordable(ctx, world.OrgA.ID, tree);
    const output = expectOk(await new RecordDecisionOperation().Execute({ DecisionID: setup.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record decision');
    Assert(output.CredentialID != null, 'a credential was issued');
    return { Tree: setup.Tree, App: setup.App, Output: output };
}

/** A renewal application of `credentialID` at Committee, on its non-closed cycle (opened), with a Draft decision. */
async function renewal(ctx: IntegrationCheckContext, tree: ProgramTree, orgID: string, subjectID: string, credentialID: string, outcome: DecisionOutcome = 'Approved'): Promise<{ ApplicationID: string; DecisionID: string; CycleID: string }> {
    const [cycle] = (await cyclesOf(ctx, credentialID)).filter((c) => c.Status !== 'Closed');
    Assert(cycle != null, 'the credential has a non-closed cycle');
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const fresh = await load<CycleEntity>(ctx, CredentialingEntity.Cycle, cycle.ID);
        fresh.Status = 'Open';
        fresh.OpenedAt = new Date();
        await scope.Save(fresh);
    });
    const app = await scratchApplication(ctx, tree, orgID, { Status: 'Committee', SubjectID: subjectID, CycleID: cycle.ID });
    const decisionID = await scratchDecision(ctx, app.ApplicationID, { Status: 'Draft', Outcome: outcome });
    return { ApplicationID: app.ApplicationID, DecisionID: decisionID, CycleID: cycle.ID };
}

async function setCredentialStatus(ctx: IntegrationCheckContext, credentialID: string, status: CredentialEntity['Status'], expiresOn?: Date): Promise<void> {
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const credential = await load<CredentialEntity>(ctx, CredentialingEntity.Credential, credentialID);
        credential.Status = status;
        if (expiresOn != null) {
            credential.ExpiresOn = expiresOn;
        }
        await scope.Save(credential);
    });
}

function bodyText(reply: HttpReply): string {
    return reply.Kind === 'Json' ? JSON.stringify(reply.Body) : reply.Body.toString('latin1');
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-issue.1',
        Name: 'signing writes every row of the transaction: decision, application, stage change, notifications, one credential, one pending cycle, one letter',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID, Tree } = await signable(ctx, world);
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            const before = Date.now();
            // The signing enqueues a Complete Letter step; held back, the server's run of it cannot race the
            // letter count below (a second writer stores a file, then removes it).
            const capture = captureLetterSteps();
            let output: SignDecisionOutput;
            try {
                output = expectOk(await new SignDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: signer }), 'sign');
            } finally {
                capture.Restore();
            }
            AssertEqual(capture.Matching('DecisionID', DecisionID).length, 1, 'the signing enqueued one Complete Letter step');
            const decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
            AssertEqual(decision.Status, 'Signed', 'decision signed');
            Assert(UUIDsEqual(decision.SignedByUserID, signer.ID), 'server-stamped signer');
            AssertEqual(decision.SignerName, `${signer.FirstName} ${signer.LastName}`, 'signer name');
            AssertEqual(decision.SignerTitle, 'Executive Director', 'signer title from the signatory row');
            Assert(decision.SignedAt != null && decision.SignedAt.getTime() >= before - 5000, 'signed at the server time');
            const app = await load<ApplicationEntity>(ctx, CredentialingEntity.Application, App.ApplicationID);
            AssertEqual(app.Status, 'Decided', 'application decided');
            Assert(app.DecidedAt != null, 'DecidedAt set');
            const changes = await FindRows<{ FromStatus: string; ToStatus: string; ChangedByUserID: string }>(ctx, CredentialingEntity.ApplicationStageChange, `ApplicationID = '${Quote(App.ApplicationID)}'`, ['FromStatus', 'ToStatus', 'ChangedByUserID'], system());
            AssertEqual(changes.length, 1, 'one stage change');
            AssertEqual(`${changes[0].FromStatus}->${changes[0].ToStatus}`, 'Executive Sign-Off->Decided', 'stage change from sign-off to decided');
            Assert(UUIDsEqual(changes[0].ChangedByUserID, signer.ID), 'stage change by the signer');
            const notes = await FindRows<{ EventKey: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey = 'decision-issued:${DecisionID.toLowerCase()}:${(App.Applicant?.ID ?? '').toLowerCase()}'`, ['EventKey'], system());
            AssertEqual(notes.length, 1, 'Decision issued queued for the applicant');
            const credentials = await credentialOf(ctx, App.SubjectID);
            AssertEqual(credentials.length, 1, 'one credential');
            const credential = credentials[0];
            Assert(UUIDsEqual(credential.ID, output.CredentialID), 'output names the credential');
            AssertEqual(credential.CredentialNumber, `${Tree.Program.CredentialPrefix}-2026-00001`, 'first number of the program');
            AssertEqual(credential.SequenceNumber, 1, 'sequence 1');
            AssertEqual(credential.Status, 'Active', 'Active');
            AssertEqual(dateOnly(credential.IssuedOn), '2026-12-15', 'issued on the effective date');
            AssertEqual(dateOnly(credential.ExpiresOn), '2029-12-15', 'expires after the 36-month term');
            Assert(UUIDsEqual(credential.IssuingApplicationID, App.ApplicationID), 'issued from the application');
            const cycles = await cyclesOf(ctx, credential.ID);
            AssertEqual(cycles.length, 1, 'one cycle');
            AssertEqual(cycles[0].Status, 'Pending', 'Pending cycle');
            AssertEqual(dateOnly(cycles[0].WindowOpensOn), '2029-06-18', 'window opens 180 days before expiry');
            AssertEqual(dateOnly(cycles[0].WindowClosesOn), '2029-12-15', 'window closes on expiry');
            Assert(decision.LetterFileID != null && /^[0-9a-f]{64}$/.test(decision.LetterHash ?? ''), 'letter stored and hashed');
            AssertEqual((await letterFilesOf(ctx, DecisionID)).length, 1, 'exactly one letter file');
        },
    },
    {
        Id: 'cred-issue.2',
        Name: 'two signatures in parallel issue one credential; the second is told the decision is signed',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID } = await signable(ctx, world);
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            const capture = captureLetterSteps();
            let results: Awaited<ReturnType<SignDecisionOperation['Execute']>>[];
            try {
                results = await WithActors(ctx, 2, (actors) =>
                    Promise.all(actors.map((provider) => new SignDecisionOperation().Execute({ DecisionID }, { provider, user: signer }))),
                );
            } finally {
                capture.Restore();
            }
            AssertEqual(results.filter((r) => r.Success).length, 1, 'one signature wins');
            const loser = results.find((r) => !r.Success);
            Assert(loser != null, 'one signature loses');
            expectRefused(loser, 'This decision has already been signed.', 'second signature');
            AssertEqual((await credentialOf(ctx, App.SubjectID)).length, 1, 'one credential');
            AssertEqual((await letterFilesOf(ctx, DecisionID)).length, 1, 'one letter file');
        },
    },
    {
        Id: 'cred-issue.3',
        Name: 'a staff return while the signature holds the locks waits and is refused: one outcome',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { DecisionID } = await signable(ctx, world);
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            try {
                const [signed, returned] = await WithActors(ctx, 2, async (actors) => {
                    let release: () => void = () => undefined;
                    const held = new Promise<void>((resolve) => (release = resolve));
                    let entered: () => void = () => undefined;
                    const inside = new Promise<void>((resolve) => (entered = resolve));
                    SignAndIssue.Seams.AfterLocks = async () => {
                        entered();
                        await held;
                    };
                    const sign = new SignDecisionOperation().Execute({ DecisionID }, { provider: actors[0], user: signer });
                    await inside;
                    SignAndIssue.Seams.AfterLocks = undefined;
                    const ret = new ReturnDecisionOperation().Execute({ DecisionID, Note: 'Change the date.' }, { provider: actors[1], user: world.StaffA });
                    await delay(500);
                    release();
                    return Promise.all([sign, ret]);
                });
                Assert(signed.Success, `signature completed (${describe(signed)})`);
                expectRefused(returned, 'A signed decision cannot be returned.', 'return after the signature');
                AssertEqual((await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID)).Status, 'Signed', 'one outcome: signed');
            } finally {
                resetSeams();
            }
        },
    },
    {
        Id: 'cred-issue.4',
        Name: 'a non-signatory, a deactivated signatory and a conflicted signatory are told the decision does not exist',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID } = await signable(ctx, world);
            const h = hex();
            const nobody = await EnsureUser(ctx, `issue.nobody.${h}@example.test`, `IssueNobody${h}`, [CREDENTIALING_COMMITTEE_ROLE], 'Nobody');
            const inactive = await scratchSignatory(ctx, world.OrgA.ID, false);
            const conflicted = await scratchSignatory(ctx, world.OrgA.ID);
            await OperationWrite.Run(ctx.Provider, (scope) => addContact(ctx, scope, App.SubjectID, conflicted.ID));
            const otherOrg = await scratchSignatory(ctx, world.OrgB.ID);
            const random = await new SignDecisionOperation().Execute({ DecisionID: randomUUID().toUpperCase() }, { provider: ctx.Provider, user: nobody });
            expectRefused(random, NOT_FOUND_REASON, 'random decision');
            for (const [label, caller] of [['non-signatory', nobody], ['deactivated signatory', inactive], ['conflicted signatory', conflicted], ['other organization signatory', otherOrg], ['staff', world.StaffA]] as const) {
                const r = await new SignDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: caller });
                expectRefused(r, NOT_FOUND_REASON, label);
                AssertEqual(r.ErrorMessage, random.ErrorMessage, `${label}: identical to a random decision`);
                const back = await new ReturnToStaffOperation().Execute({ DecisionID, Note: 'x' }, { provider: ctx.Provider, user: caller });
                expectRefused(back, NOT_FOUND_REASON, `${label} return to staff`);
            }
            AssertEqual((await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID)).Status, 'With Executive', 'still with the executive');
            AssertEqual((await credentialOf(ctx, App.SubjectID)).length, 0, 'no credential');
        },
    },
    {
        Id: 'cred-issue.5',
        Name: 'RecordDecision on a version without executive approval issues identically, with staff as the signer; it is refused where sign-off is required',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID, Tree } = await recordable(ctx, world.OrgA.ID);
            const output = expectOk(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record');
            const decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
            AssertEqual(decision.Status, 'Signed', 'signed');
            Assert(UUIDsEqual(decision.SignedByUserID, world.StaffA.ID), 'staff member is the signer');
            AssertEqual(decision.SignerName, `${world.StaffA.FirstName} ${world.StaffA.LastName}`, 'staff name');
            AssertEqual(output.CredentialNumber, `${Tree.Program.CredentialPrefix}-2026-00001`, 'numbered');
            AssertEqual((await credentialOf(ctx, App.SubjectID)).length, 1, 'one credential');
            AssertEqual((await cyclesOf(ctx, output.CredentialID ?? '')).length, 1, 'one cycle');
            Assert(decision.LetterFileID != null, 'letter stored');
            const app = await load<ApplicationEntity>(ctx, CredentialingEntity.Application, App.ApplicationID);
            AssertEqual(app.Status, 'Decided', 'decided from Committee');
            const exec = await recordable(ctx, world.OrgA.ID, await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: true }));
            expectRefused(await new RecordDecisionOperation().Execute({ DecisionID: exec.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'requires executive sign-off', 'record on an executive version');
            expectRefused(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffB }), NOT_FOUND_REASON, 'staff-b');
        },
    },
    {
        Id: 'cred-issue.6',
        Name: 'a stop between commit and letter leaves the decision signed without one; its Complete Letter step stores exactly one, then none; the drain leaves it to the step',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { DecisionID } = await recordable(ctx, world.OrgA.ID);
            const capture = captureLetterSteps();
            try {
                SignAndIssue.Seams.AfterCommitBeforeLetter = async () => {
                    throw new Error('stopped after the commit (seam)');
                };
                expectOk(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record');
                SignAndIssue.Seams.AfterCommitBeforeLetter = undefined;
                let decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
                AssertEqual(decision.Status, 'Signed', 'signed');
                AssertEqual(decision.LetterFileID, null, 'no letter yet');
                AssertEqual(capture.Matching('DecisionID', DecisionID).length, 1, 'the signing enqueued one Complete Letter step');
                SignAndIssue.Seams.OnlyDecisionIDs = [DecisionID];
                SignAndIssue.Seams.Now = () => new Date(Date.now() + 11 * 60_000);
                // On a server the step's graph is still live in MJ: Tasks after the restart; here it is the step the
                // check holds back. Past the safety net's grace, only a live step keeps the drain off the decision.
                SignAndIssue.Seams.LiveLetterSteps = async (ids) =>
                    new Set(ids.filter((id) => capture.Matching('DecisionID', id).length > 0).map((id) => id.toLowerCase()));
                AssertEqual(await SignAndIssue.CompleteLetters(), 0, 'the drain leaves a post-switch decision to its live step');
                SignAndIssue.Seams.LiveLetterSteps = undefined;
                // After the restart the dispatcher runs the step; a duplicate delivery stores nothing more.
                AssertEqual(await SignAndIssue.CompleteLetter(DecisionID), 'Recorded', 'the step stores the letter');
                AssertEqual(await SignAndIssue.CompleteLetter(DecisionID), 'AlreadyRecorded', 'running it again stores none');
                decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
                Assert(decision.LetterFileID != null, 'letter recorded');
                AssertEqual((await letterFilesOf(ctx, DecisionID)).length, 1, 'one letter file');
            } finally {
                capture.Restore();
                resetSeams();
            }
        },
    },
    {
        Id: 'cred-issue.7',
        Name: "the Complete Letter step racing the signing's own letter attempt keeps one file and removes the other",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { DecisionID } = await recordable(ctx, world.OrgA.ID);
            const capture = captureLetterSteps();
            try {
                let paused = false;
                let signingFile = '';
                SignAndIssue.Seams.AfterPutLetter = async (fileID) => {
                    if (paused) {
                        return;
                    }
                    paused = true;
                    signingFile = fileID;
                    AssertEqual(await SignAndIssue.CompleteLetter(DecisionID), 'Recorded', 'the step records its own letter first');
                };
                expectOk(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record');
                const decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
                Assert(decision.LetterFileID != null && !UUIDsEqual(decision.LetterFileID, signingFile), "the step's file is recorded");
                Assert(!(await fileExists(ctx, signingFile)), "the signing's own file was removed");
                AssertEqual((await letterFilesOf(ctx, DecisionID)).length, 1, 'one file kept');
            } finally {
                capture.Restore();
                resetSeams();
            }
        },
    },
    {
        Id: 'cred-issue.8',
        Name: 'a recorded letter survives both orphan passes two days on; a stored-never-recorded letter is removed by then, and its decision gets its letter from the step',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const kept = await recordable(ctx, world.OrgA.ID);
            expectOk(await new RecordDecisionOperation().Execute({ DecisionID: kept.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record kept');
            const keptFile = (await load<DecisionEntity>(ctx, CredentialingEntity.Decision, kept.DecisionID)).LetterFileID ?? '';
            Assert(keptFile.length > 0, 'kept letter recorded');
            const stray = await recordable(ctx, world.OrgA.ID);
            const capture = captureLetterSteps();
            try {
                let strayFile = '';
                SignAndIssue.Seams.AfterPutLetter = async (fileID) => {
                    strayFile = fileID;
                    throw new Error('stopped after storing the letter (seam)');
                };
                expectOk(await new RecordDecisionOperation().Execute({ DecisionID: stray.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record stray');
                SignAndIssue.Seams.AfterPutLetter = undefined;
                Assert(await fileExists(ctx, strayFile), 'the stray letter file is stored');
                AssertEqual((await load<DecisionEntity>(ctx, CredentialingEntity.Decision, stray.DecisionID)).LetterFileID, null, 'and not recorded');
                Assert((await DatabaseReadingData.ReferencedFileIDs([keptFile])).has(keptFile.toLowerCase()), 'the evidence pass counts a decision letter as referenced');
                AssertEqual(await SignAndIssue.CompleteLetter(stray.DecisionID), 'Recorded', 'the stray decision gets its letter from its step');
                // Evidence orphan pass with the clock two days on (the store lists only its evidence prefix).
                await DatabaseReadingData.RemoveOrphans(ORPHAN_FILE_MINUTES - 2 * 24 * 60);
                SignAndIssue.Seams.Now = () => new Date(Date.now() + 2 * DAY_MS);
                SignAndIssue.Seams.OnlyDecisionIDs = [stray.DecisionID];
                AssertEqual(await SignAndIssue.CompleteLetters(), 0, 'the drain completes no post-switch letter');
                Assert(await fileExists(ctx, keptFile), 'the recorded letter is still there');
                Assert(!(await fileExists(ctx, strayFile)), 'the never-recorded letter was removed');
                const strayRecorded = (await load<DecisionEntity>(ctx, CredentialingEntity.Decision, stray.DecisionID)).LetterFileID ?? '';
                Assert(strayRecorded.length > 0 && (await fileExists(ctx, strayRecorded)), 'the completed letter is kept');
            } finally {
                capture.Restore();
                resetSeams();
            }
        },
    },
    {
        Id: 'cred-issue.9',
        Name: 'two programs sharing a prefix in two organizations issue at once without sharing a number; 20 parallel issues on one program take 20 distinct sequences',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const prefix = `SH${hex().slice(0, 6).toUpperCase()}`;
            const a = await recordable(ctx, world.OrgA.ID, await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: false, Prefix: prefix }));
            const b = await recordable(ctx, world.OrgB.ID, await scratchProgram(ctx, { OrgID: world.OrgB.ID, RequiresExecutiveApproval: false, Prefix: prefix }));
            const pair = await WithActors(ctx, 2, (actors) =>
                Promise.all([
                    new RecordDecisionOperation().Execute({ DecisionID: a.DecisionID }, { provider: actors[0], user: world.StaffA }),
                    new RecordDecisionOperation().Execute({ DecisionID: b.DecisionID }, { provider: actors[1], user: world.StaffB }),
                ]),
            );
            const numbers = pair.map((r, i) => expectOk(r, `program ${i + 1}`).CredentialNumber);
            Assert(numbers[0] != null && numbers[1] != null && numbers[0] !== numbers[1], `distinct numbers across programs (${numbers.join(', ')})`);

            const tree = await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: false });
            const setups: string[] = [];
            for (let i = 0; i < 20; i++) {
                const app = await scratchApplication(ctx, tree, world.OrgA.ID, { Status: 'Committee', WithContact: false });
                setups.push(await scratchDecision(ctx, app.ApplicationID, { Status: 'Draft' }));
            }
            const results = await WithActors(ctx, 20, (actors) =>
                Promise.all(setups.map((decisionID, i) => new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: actors[i], user: world.StaffA }))),
            );
            results.forEach((r, i) => expectOk(r, `parallel issue ${i + 1}`));
            const rows = await FindRows<{ SequenceNumber: number; CredentialNumber: string }>(ctx, CredentialingEntity.Credential, `ProgramID = '${Quote(tree.Program.ID)}'`, ['SequenceNumber', 'CredentialNumber'], system());
            AssertEqual(rows.length, 20, '20 credentials');
            AssertEqual(new Set(rows.map((r) => r.SequenceNumber)).size, 20, '20 distinct sequences');
            AssertEqual(new Set(rows.map((r) => r.CredentialNumber)).size, 20, '20 distinct numbers');
            AssertEqual(Math.max(...rows.map((r) => r.SequenceNumber)), 20, 'sequences 1 to 20');
        },
    },
    {
        Id: 'cred-issue.10',
        Name: 'a renewal approved after its credential expired reinstates the same credential with new dates, a status change and the next cycle',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const issued = await issuedCredential(ctx, world);
            const credentialID = issued.Output.CredentialID ?? '';
            const ren = await renewal(ctx, issued.Tree, world.OrgA.ID, issued.App.SubjectID, credentialID);
            await setCredentialStatus(ctx, credentialID, 'Expired');
            const output = expectOk(await new RecordDecisionOperation().Execute({ DecisionID: ren.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record renewal');
            Assert(UUIDsEqual(output.CredentialID, credentialID), 'the same credential');
            AssertEqual(output.CredentialNumber, issued.Output.CredentialNumber, 'the number never changes');
            const credentials = await credentialOf(ctx, issued.App.SubjectID);
            AssertEqual(credentials.length, 1, 'renewed in place, not inserted');
            AssertEqual(credentials[0].Status, 'Active', 'Active again');
            AssertEqual(dateOnly(credentials[0].IssuedOn), '2026-12-15', 'new issue date');
            const changes = await FindRows<{ FromStatus: string; ToStatus: string; Reason: string }>(ctx, CredentialingEntity.CredentialStatusChange, `CredentialID = '${Quote(credentialID)}'`, ['FromStatus', 'ToStatus', 'Reason'], system());
            AssertEqual(changes.length, 1, 'one status change');
            AssertEqual(`${changes[0].FromStatus}->${changes[0].ToStatus}: ${changes[0].Reason}`, 'Expired->Active: Renewal approved.', 'Renewal approved.');
            const cycles = await cyclesOf(ctx, credentialID);
            AssertEqual(cycles.length, 2, 'old and new cycle');
            AssertEqual(cycles.find((c) => UUIDsEqual(c.ID, ren.CycleID))?.Status, 'Closed', 'old cycle closed');
            AssertEqual(cycles.filter((c) => c.Status === 'Pending').length, 1, 'next cycle pending');
        },
    },
    {
        Id: 'cred-issue.11',
        Name: 'a renewal of a revoked credential cannot be signed; a denied renewal closes its cycle and issues nothing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const issued = await issuedCredential(ctx, world);
            const credentialID = issued.Output.CredentialID ?? '';
            const ren = await renewal(ctx, issued.Tree, world.OrgA.ID, issued.App.SubjectID, credentialID);
            expectOk(await new ChangeCredentialStatusOperation().Execute({ CredentialID: credentialID, To: 'Revoked', Reason: 'Misrepresentation.' }, { provider: ctx.Provider, user: world.StaffA }), 'revoke');
            AssertEqual((await cyclesOf(ctx, credentialID)).filter((c) => c.Status !== 'Closed').length, 0, 'revocation closed the open cycle');
            expectRefused(await new RecordDecisionOperation().Execute({ DecisionID: ren.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'A revoked credential cannot be renewed.', 'renewal of a revoked credential');
            AssertEqual((await load<DecisionEntity>(ctx, CredentialingEntity.Decision, ren.DecisionID)).Status, 'Draft', 'still draft');

            const second = await issuedCredential(ctx, world);
            const secondID = second.Output.CredentialID ?? '';
            const denied = await renewal(ctx, second.Tree, world.OrgA.ID, second.App.SubjectID, secondID, 'Denied');
            const out = expectOk(await new RecordDecisionOperation().Execute({ DecisionID: denied.DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'denied renewal');
            Assert(UUIDsEqual(out.CredentialID, secondID), 'names the existing credential');
            const cycles = await cyclesOf(ctx, secondID);
            AssertEqual(cycles.length, 1, 'no new cycle');
            AssertEqual(cycles[0].Status, 'Closed', 'its cycle closed');
            AssertEqual((await credentialOf(ctx, second.App.SubjectID))[0].Status, 'Active', 'expires by date, not by the denial');
        },
    },
    {
        Id: 'cred-issue.12',
        Name: 'with an imported credential numbered {PREFIX}-{label}-00002, the next two issues get distinct numbers and neither collides',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const tree = await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: false });
            const importedNumber = `${tree.Program.CredentialPrefix}-2026-00002`;
            const holder = await scratchApplication(ctx, tree, world.OrgA.ID, { Status: 'Closed', WithContact: false });
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const imported = await newRecord<CredentialEntity>(ctx, CredentialingEntity.Credential, system());
                imported.SubjectID = holder.SubjectID;
                imported.ProgramID = tree.Program.ID;
                imported.CredentialNumber = importedNumber;
                imported.SequenceNumber = 1;
                imported.VersionLabel = '2026';
                imported.Status = 'Active';
                imported.IssuedOn = new Date('2025-01-01T00:00:00.000Z');
                imported.ExpiresOn = new Date('2028-01-01T00:00:00.000Z');
                imported.IssuingSource = 'Import';
                await scope.Save(imported);
                Assert(PublicVerificationRules.IsValidTokenFormat(imported.VerificationToken), 'direct import credential gets a verification token on save');
            });
            const first = await issuedCredential(ctx, world, tree);
            const second = await issuedCredential(ctx, world, tree);
            const numbers = [first.Output.CredentialNumber, second.Output.CredentialNumber];
            Assert(numbers[0] !== numbers[1], `distinct (${numbers.join(', ')})`);
            Assert(!numbers.includes(importedNumber), 'neither collides with the imported number');
            AssertEqual(numbers.join(','), `${tree.Program.CredentialPrefix}-2026-00003,${tree.Program.CredentialPrefix}-2026-00004`, 'stepped past the imported number');
        },
    },
    {
        Id: 'cred-issue.13',
        Name: 'a denied first application issues no credential; a signed decision refuses every edit',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID } = await recordable(ctx, world.OrgA.ID, undefined, 'Denied');
            const out = expectOk(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record denial');
            AssertEqual(out.CredentialID, null, 'no credential');
            AssertEqual((await credentialOf(ctx, App.SubjectID)).length, 0, 'none in the database');
            AssertEqual((await load<ApplicationEntity>(ctx, CredentialingEntity.Application, App.ApplicationID)).Status, 'Decided', 'decided');
            const signed = 'A signed decision cannot be edited.';
            expectRefused(await new SaveDecisionOperation().Execute({ ApplicationID: App.ApplicationID, Outcome: 'Approved', Conditions: null, EffectiveDate: '2026-12-20', LetterText: 'Changed.' }, { provider: ctx.Provider, user: world.StaffA }), signed, 'SaveDecision');
            expectRefused(await new SaveRecommendationsOperation().Execute({ DecisionID, Items: [] }, { provider: ctx.Provider, user: world.StaffA }), signed, 'SaveRecommendations');
            expectRefused(await new SendToExecutiveOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), signed, 'SendToExecutive');
            expectRefused(await new ReturnDecisionOperation().Execute({ DecisionID, Note: 'x' }, { provider: ctx.Provider, user: world.StaffA }), 'A signed decision cannot be returned.', 'ReturnDecision');
            expectRefused(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), signed, 'RecordDecision again');
            let refusal = '';
            try {
                await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
                    decision.LetterText = 'Rewritten after signature.';
                    await scope.Save(decision);
                });
            } catch (err: unknown) {
                refusal = err instanceof Error ? err.message : String(err);
            }
            Assert(refusal.includes(signed), `a direct save is refused (${refusal})`);
        },
    },
    {
        Id: 'cred-issue.14',
        Name: 'letter and certificate routes: owner 200 with the stored hash; another applicant and staff-b 404 identical to a random ID; no caller 401',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const issued = await issuedCredential(ctx, world);
            const decision = await FindRows<DecisionEntity>(ctx, CredentialingEntity.Decision, `ApplicationID = '${Quote(issued.App.ApplicationID)}'`, undefined, system());
            const decisionID = decision[0].ID;
            const owner = issued.App.Applicant;
            Assert(owner != null, 'the scratch applicant');
            const other = (await signable(ctx, world)).App.Applicant;
            Assert(other != null, 'another scratch applicant');
            const routes = new DocumentRoutes();
            const letter = await routes.Letter(owner, decisionID, false);
            AssertEqual(letter.Status, 200, `owner letter (${bodyText(letter)})`);
            Assert(letter.Kind === 'Bytes' && SignAndIssue.Hash(letter.Body) === decision[0].LetterHash, 'the letter served is the letter stored');
            AssertEqual(letter.Headers['Content-Type'], 'application/pdf', 'a PDF');
            AssertEqual((await routes.Letter(world.StaffA, decisionID, true)).Status, 200, 'staff of the organization');
            const certificate = await routes.Certificate(owner, issued.Output.CredentialID ?? '', false);
            AssertEqual(certificate.Status, 200, `owner certificate (${bodyText(certificate)})`);
            AssertEqual((await routes.Certificate(world.StaffA, issued.Output.CredentialID ?? '', false)).Status, 200, 'staff certificate');
            const randomLetter = await routes.Letter(owner, randomUUID().toUpperCase(), false);
            const randomCertificate = await routes.Certificate(owner, randomUUID().toUpperCase(), false);
            AssertEqual(randomLetter.Status, 404, 'random letter 404');
            for (const [label, caller] of [['other applicant', other], ['staff-b', world.StaffB]] as const) {
                const l = await routes.Letter(caller, decisionID, false);
                const c = await routes.Certificate(caller, issued.Output.CredentialID ?? '', false);
                AssertEqual(l.Status, 404, `${label} letter 404`);
                AssertEqual(bodyText(l), bodyText(randomLetter), `${label} letter body identical`);
                AssertEqual(c.Status, 404, `${label} certificate 404`);
                AssertEqual(bodyText(c), bodyText(randomCertificate), `${label} certificate body identical`);
            }
            AssertEqual((await routes.Letter(null, decisionID, false)).Status, 401, 'no caller letter');
            AssertEqual((await routes.Certificate(null, issued.Output.CredentialID ?? '', false)).Status, 401, 'no caller certificate');
            AssertEqual(bodyText(await routes.Letter(null, decisionID, false)), bodyText(await routes.Letter(null, randomUUID(), false)), 'no-caller bodies identical');
            expectOk(await new ChangeCredentialStatusOperation().Execute({ CredentialID: issued.Output.CredentialID ?? '', To: 'Suspended', Reason: 'Audit pending.' }, { provider: ctx.Provider, user: world.StaffA }), 'suspend');
            const stamped = await routes.Certificate(owner, issued.Output.CredentialID ?? '', false);
            if (stamped.Kind !== 'Bytes') {
                throw new Error(`the suspended certificate was not served (${bodyText(stamped)})`);
            }
            const text = await new WorkerTextExtractor().Extract('Pdf', stamped.Body);
            Assert((text.Text ?? '').includes('SUSPENDED'), `the certificate carries the stamp (${text.Status})`);
            Assert((text.Text ?? '').includes(issued.Output.CredentialNumber ?? '-'), 'and the number');
            Assert((text.Text ?? '').includes('Certificate of Recognition'), 'titled by the program type (Recognition)');
            Assert(!(text.Text ?? '').includes('Certificate of Recognized'), 'never by the outcome word');
        },
    },
    {
        Id: 'cred-issue.15',
        Name: 'status changes follow the machine with a reason and a recorded change; Revoked is terminal; only staff of the organization may change status',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const issued = await issuedCredential(ctx, world);
            const id = issued.Output.CredentialID ?? '';
            const change = (to: 'Suspended' | 'Active' | 'Revoked', reason: string, user: UserInfo = world.StaffA): Promise<RemoteOpResult<unknown>> =>
                new ChangeCredentialStatusOperation().Execute({ CredentialID: id, To: to, Reason: reason }, { provider: ctx.Provider, user });
            expectRefused(await change('Suspended', '  '), "Give the reason for changing this credential's status.", 'blank reason');
            expectRefused(await change('Active', 'x'), 'This credential is already Active.', 'same status');
            const suspended = expectOk(await new ChangeCredentialStatusOperation().Execute({ CredentialID: id, To: 'Suspended', Reason: 'Audit pending.' }, { provider: ctx.Provider, user: world.StaffA }), 'suspend');
            AssertEqual(suspended.Status, 'Suspended', 'suspended');
            AssertEqual(suspended.AllowedChanges.join(','), 'Active,Revoked', 'allowed from Suspended');
            expectOk(await change('Active', 'Audit passed.'), 'reinstate');
            expectRefused(await change('Suspended', 'x', world.StaffB), NOT_FOUND_REASON, 'staff-b');
            const forbidden = await change('Suspended', 'x', issued.App.Applicant ?? world.StaffB);
            Assert(!forbidden.Success && forbidden.ResultCode === 'FORBIDDEN', `applicant forbidden (${describe(forbidden)})`);
            const revoked = expectOk(await new ChangeCredentialStatusOperation().Execute({ CredentialID: id, To: 'Revoked', Reason: 'Misrepresentation.' }, { provider: ctx.Provider, user: world.StaffA }), 'revoke');
            AssertEqual(revoked.AllowedChanges.length, 0, 'nothing allowed from Revoked');
            expectRefused(await change('Active', 'Appeal.'), 'A revoked credential cannot be changed.', 'revoked is terminal');
            const history = await FindRows<{ FromStatus: string; ToStatus: string; ChangedByUserID: string }>(ctx, CredentialingEntity.CredentialStatusChange, `CredentialID = '${Quote(id)}'`, ['FromStatus', 'ToStatus', 'ChangedByUserID'], system());
            AssertEqual(history.map((h) => `${h.FromStatus}->${h.ToStatus}`).sort().join(','), 'Active->Revoked,Active->Suspended,Suspended->Active', 'three recorded changes');
            Assert(history.every((h) => UUIDsEqual(h.ChangedByUserID, world.StaffA.ID)), 'each by the staff member');
            const notes = await FindRows<{ ID: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey LIKE 'credential-status:%:${(issued.App.Applicant?.ID ?? '').toLowerCase()}'`, ['ID'], system());
            AssertEqual(notes.length, 3, 'Credential status changed queued to the holder each time');
            AssertEqual((await cyclesOf(ctx, id)).filter((c) => c.Status !== 'Closed').length, 0, 'revocation closed the pending cycle');
            const list = expectOk(await new GetCredentialsOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffA }), 'staff list');
            Assert(list.PageSize === 50 && list.Credentials.length > 0, 'staff list pages at 50');
            expectRefused(await new GetCredentialsOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffB }), NOT_FOUND_REASON, 'staff-b list');
        },
    },
    {
        Id: 'cred-issue.16',
        Name: 'My Credentials lists every credential with status, dates, cycle, decision and registry note, passes the anonymity scan, and refuses another applicant',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID } = await signable(ctx, world);
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            const owner = App.Applicant;
            Assert(owner != null, 'scratch applicant');
            const empty = expectOk(await new GetMyCredentialsOperation().Execute({ SubjectID: App.SubjectID }, { provider: ctx.Provider, user: owner }), 'before issue');
            AssertEqual(empty.Credentials.length, 0, 'none yet');
            AssertEqual(empty.RegistryNote, REGISTRY_NOTE, 'registry note');
            const signed = expectOk(await new SignDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: signer }), 'sign');
            expectOk(await new ChangeCredentialStatusOperation().Execute({ CredentialID: signed.CredentialID ?? '', To: 'Suspended', Reason: 'Audit pending.' }, { provider: ctx.Provider, user: world.StaffA }), 'suspend');
            const mine = expectOk(await new GetMyCredentialsOperation().Execute({ SubjectID: App.SubjectID }, { provider: ctx.Provider, user: owner }), 'my credentials');
            AssertEqual(mine.Credentials.length, 1, 'one credential');
            const c = mine.Credentials[0];
            AssertEqual(c.Status, 'Suspended', 'shown with its status, not hidden');
            AssertEqual(c.CredentialNumber, signed.CredentialNumber, 'number');
            AssertEqual(`${c.IssuedOn}/${c.ExpiresOn}`, '2026-12-15/2029-12-15', 'dates');
            AssertEqual(c.Cycle?.Status, 'Pending', 'cycle');
            AssertEqual(c.Cycle?.WindowOpensOn, '2029-06-18', 'window');
            AssertEqual(c.Decision?.Outcome, 'Recognized', "the program's word");
            AssertEqual(c.Decision?.Recommendations.join('|'), 'Keep annual board minutes.', 'recommendations');
            AssertEqual(c.Decision?.HasLetter, true, 'letter available');
            Assert(UUIDsEqual(c.DecisionID, DecisionID), 'letter link names the decision');
            const forbidden = [signer.ID, signer.Email, `${signer.FirstName} ${signer.LastName}`, signer.LastName, world.StaffA.ID, world.StaffA.Email, 'Reviewer 1', 'Executive Director', 'Audit pending.'].filter(
                (s): s is string => s != null && s.trim().length > 2,
            );
            const hits = LeaksIn(mine, forbidden);
            AssertEqual(hits.length, 0, `My Credentials passes the anonymity scan: ${hits.join(', ')}`);
            const other = await scratchApplicant(ctx);
            const random = await new GetMyCredentialsOperation().Execute({ SubjectID: randomUUID().toUpperCase() }, { provider: ctx.Provider, user: other });
            const foreign = await new GetMyCredentialsOperation().Execute({ SubjectID: App.SubjectID }, { provider: ctx.Provider, user: other });
            expectRefused(foreign, NOT_FOUND_REASON, 'another applicant');
            AssertEqual(foreign.ErrorMessage, random.ErrorMessage, 'identical to a random subject');
            const staff = await new GetMyCredentialsOperation().Execute({ SubjectID: App.SubjectID }, { provider: ctx.Provider, user: world.StaffA });
            Assert(!staff.Success && staff.ResultCode === 'FORBIDDEN', `staff forbidden (${describe(staff)})`);
        },
    },
    {
        Id: 'cred-issue.17',
        Name: 'the signatory returns a decision to staff with a note; the application stays at Executive Sign-Off',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { App, DecisionID } = await signable(ctx, world);
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            expectRefused(await new ReturnToStaffOperation().Execute({ DecisionID, Note: '  ' }, { provider: ctx.Provider, user: signer }), 'Say what staff should change', 'note required');
            const back = expectOk(await new ReturnToStaffOperation().Execute({ DecisionID, Note: 'Correct the effective date.' }, { provider: ctx.Provider, user: signer }), 'return');
            AssertEqual(back.Status, 'Draft', 'draft again');
            const decision = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, DecisionID);
            AssertEqual(decision.ReturnNote, 'Correct the effective date.', 'note kept');
            Assert(decision.ReturnedAt != null, 'returned at');
            AssertEqual((await load<ApplicationEntity>(ctx, CredentialingEntity.Application, App.ApplicationID)).Status, 'Executive Sign-Off', 'application stays');
            expectRefused(await new SignDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: signer }), 'Only a decision awaiting executive sign-off can be signed.', 'a returned decision cannot be signed');
        },
    },
    {
        Id: 'cred-issue.18',
        Name: 'issuing mints a verification token, the pre-auth route returns only the FR-12.6 whitelist (Revoked as Revoked, unknown as 404), and signing a renewal re-mints it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { App, DecisionID, Tree } = await signable(ctx, world);
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            const owner = App.Applicant;
            Assert(owner != null, 'scratch applicant');

            const signed = expectOk(await new SignDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: signer }), 'sign initial');
            const credentialID = signed.CredentialID ?? '';
            const credAfterIssue = await load<CredentialEntity>(ctx, CredentialingEntity.Credential, credentialID);
            const firstToken = credAfterIssue.VerificationToken ?? '';
            Assert(PublicVerificationRules.IsValidTokenFormat(firstToken), `initial verification token is 64-char hex (got "${firstToken}")`);

            const mine = expectOk(await new GetMyCredentialsOperation().Execute({ SubjectID: App.SubjectID }, { provider: ctx.Provider, user: owner }), 'my credentials');
            AssertEqual(mine.Credentials.length, 1, 'one credential');
            Assert(
                (mine.Credentials[0].VerificationURL ?? '').endsWith(PublicVerificationRules.VerificationPath(firstToken)),
                `GetMyCredentials includes the verification URL (got "${mine.Credentials[0].VerificationURL ?? ''}")`,
            );

            const route = new VerificationRoute();
            const jsonOk = await route.Verify(firstToken, { WantsJson: true });
            AssertEqual(jsonOk.Status, 200, 'verification JSON 200');
            const parsed = JSON.parse(jsonOk.Body) as Record<string, unknown>;
            AssertEqual(Object.keys(parsed).sort().join(','), [...PUBLIC_VERIFICATION_KEYS].sort().join(','), 'JSON has exactly the FR-12.6 whitelist');
            AssertEqual(parsed.Valid, true, 'Active credential is Valid');
            AssertEqual(parsed.Status, 'Active', 'Status is Active');
            AssertEqual(parsed.Standing, 'Full', 'Standing is Full');
            AssertEqual(parsed.CredentialNumber, credAfterIssue.CredentialNumber, 'CredentialNumber');
            AssertEqual(parsed.Program, Tree.Program.Name, 'Program');
            AssertEqual(parsed.CertificateTitle, 'Certificate of Recognition', 'CertificateTitle');
            AssertEqual(parsed.VersionLabel, Tree.Version.Label, 'VersionLabel');
            AssertEqual(parsed.OrganizationName, world.OrgA.Name, 'OrganizationName');

            const htmlOk = await route.Verify(firstToken, { WantsJson: false });
            AssertEqual(htmlOk.Status, 200, 'verification HTML 200');
            Assert(htmlOk.Body.includes(world.OrgA.Name), 'HTML shows OrganizationName');
            Assert(htmlOk.Body.includes(credAfterIssue.CredentialNumber), 'HTML shows CredentialNumber');
            Assert(htmlOk.Body.includes('Certificate of Recognition'), 'HTML shows CertificateTitle');
            Assert(htmlOk.Body.includes('Full'), 'HTML shows Standing');
            Assert(!htmlOk.Body.includes(LETTER_TEXT), 'HTML never includes letter text');

            const forbidden = [signer.ID, signer.Email, `${signer.FirstName} ${signer.LastName}`, world.StaffA.ID, world.StaffA.Email, `${world.StaffA.FirstName} ${world.StaffA.LastName}`].filter(
                (s): s is string => s != null && s.trim().length > 2,
            );
            AssertEqual(ReviewerLabels.Scan(htmlOk.Body, forbidden).length, 0, 'HTML passes ReviewerLabels.Scan');
            AssertEqual(ReviewerLabels.Scan(parsed, forbidden).length, 0, 'JSON passes ReviewerLabels.Scan');

            const unknownJson = await route.Verify('0'.repeat(64), { WantsJson: true });
            AssertEqual(unknownJson.Status, 404, 'unknown token 404');
            AssertEqual(JSON.parse(unknownJson.Body).Message, PUBLIC_VERIFICATION_NOT_FOUND_REASON, 'unknown token sentence');
            const unknownHtml = await route.Verify('0'.repeat(64), { WantsJson: false });
            AssertEqual(unknownHtml.Status, 404, 'unknown HTML 404');
            Assert(unknownHtml.Body.includes(PUBLIC_VERIFICATION_NOT_FOUND_REASON), 'unknown HTML sentence');

            // Signing a renewal re-mints the token and invalidates the old link (FR-11.5).
            const ren = await renewal(ctx, Tree, world.OrgA.ID, App.SubjectID, credentialID);
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const renApp = await load<ApplicationEntity>(ctx, CredentialingEntity.Application, ren.ApplicationID);
                renApp.Status = 'Executive Sign-Off';
                await scope.Save(renApp);
                const renDec = await load<DecisionEntity>(ctx, CredentialingEntity.Decision, ren.DecisionID);
                renDec.Status = 'With Executive';
                await scope.Save(renDec);
            });
            expectOk(await new SignDecisionOperation().Execute({ DecisionID: ren.DecisionID }, { provider: ctx.Provider, user: signer }), 'sign renewal');

            const credAfterRenewal = await load<CredentialEntity>(ctx, CredentialingEntity.Credential, credentialID);
            const secondToken = credAfterRenewal.VerificationToken ?? '';
            Assert(PublicVerificationRules.IsValidTokenFormat(secondToken), 'renewal verification token is 64-char hex');
            Assert(secondToken.toLowerCase() !== firstToken.toLowerCase(), 'signing a renewal re-mints the token');

            const oldReply = await route.Verify(firstToken, { WantsJson: true });
            AssertEqual(oldReply.Status, 404, 'old verification link stops working after renewal signature');
            AssertEqual(JSON.parse(oldReply.Body).Message, PUBLIC_VERIFICATION_NOT_FOUND_REASON, 'old link returns 404 sentence');

            const newReply = await route.Verify(secondToken, { WantsJson: true });
            AssertEqual(newReply.Status, 200, 'new verification link works');

            // Revoking keeps the verification page readable with Status: Revoked and Valid: false.
            expectOk(
                await new ChangeCredentialStatusOperation().Execute({ CredentialID: credentialID, To: 'Revoked', Reason: 'Revocation check.' }, { provider: ctx.Provider, user: world.StaffA }),
                'revoke credential',
            );
            const revokedJson = await route.Verify(secondToken, { WantsJson: true });
            AssertEqual(revokedJson.Status, 200, 'revoked credential is not 404');
            const revokedBody = JSON.parse(revokedJson.Body) as Record<string, unknown>;
            AssertEqual(revokedBody.Valid, false, 'revoked credential Valid is false');
            AssertEqual(revokedBody.Status, 'Revoked', 'revoked credential Status is Revoked');
            const revokedHtml = await route.Verify(secondToken, { WantsJson: false });
            AssertEqual(revokedHtml.Status, 200, 'revoked HTML 200');
            Assert(revokedHtml.Body.includes('Revoked'), 'revoked HTML reads Revoked');
            Assert(!revokedHtml.Body.includes(PUBLIC_VERIFICATION_NOT_FOUND_REASON), 'revoked HTML never says not found');
            Assert(!revokedHtml.Body.includes('Revocation check.'), 'revoked HTML never exposes revocation reason');
        },
    },
    {
        Id: 'cred-issue.19',
        Name: 'Probation outcome issues credential with Probation standing, certificate renders standing label, verification shows Standing, and ChangeCredentialStanding writes ChangeKind Standing',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const tree = await scratchProgram(ctx, {
                OrgID: world.OrgA.ID,
                ProgramType: 'Accreditation',
                RequiresExecutiveApproval: false,
            });
            const app = await scratchApplication(ctx, tree, world.OrgA.ID, { Status: 'Committee' });
            const owner = app.Applicant;
            Assert(owner != null, 'scratch applicant');

            const loaded = expectOk(
                await new GetDecisionOperation().Execute({ ApplicationID: app.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'load decision outcomes',
            );
            const probationOutcome = loaded.ProgramOutcomes.find((o) => o.Code === 'probation');
            Assert(probationOutcome != null, 'Accreditation program has probation outcome');

            const savedDraft = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ProgramOutcomeID: probationOutcome.OutcomeID,
                        Conditions: 'Submit quarterly compliance report.',
                        EffectiveDate: '2026-12-15',
                        LetterText: LETTER_TEXT,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save draft with probation outcome',
            );

            expectOk(
                await new SaveConditionsOperation().Execute(
                    {
                        DecisionID: savedDraft.DecisionID,
                        Conditions: [
                            {
                                ID: null,
                                Body: 'Submit quarterly compliance report.',
                                DueOn: '2027-06-30',
                                StandardLineageKeys: [],
                            },
                        ],
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save probation condition',
            );

            const recorded = expectOk(
                await new RecordDecisionOperation().Execute({ DecisionID: savedDraft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                'record probation decision',
            );
            const credentialID = recorded.CredentialID ?? '';
            Assert(credentialID.length > 0, 'CredentialID issued');

            const credRow = await load<CredentialEntity>(ctx, CredentialingEntity.Credential, credentialID);
            AssertEqual(credRow.Standing, 'Probation', 'Probation outcome issues Credential with Probation standing');

            const routes = new DocumentRoutes();
            const certReply = await routes.Certificate(owner, credentialID, false);
            if (certReply.Kind !== 'Bytes') {
                throw new Error(`probation certificate not served (${bodyText(certReply)})`);
            }
            const certText = await new WorkerTextExtractor().Extract('Pdf', certReply.Body);
            Assert((certText.Text ?? '').includes('Certificate of Accreditation'), 'certificate titled Accreditation');
            Assert((certText.Text ?? '').includes('Accredited on probation'), `certificate shows standing outcome label (${certText.Status})`);

            const token = credRow.VerificationToken ?? '';
            const verifyRoute = new VerificationRoute();
            const verifyJson = await verifyRoute.Verify(token, { WantsJson: true });
            AssertEqual(verifyJson.Status, 200, 'verification JSON 200');
            AssertEqual((JSON.parse(verifyJson.Body) as Record<string, unknown>).Standing, 'Probation', 'verification JSON Standing is Probation');
            const verifyHtml = await verifyRoute.Verify(token, { WantsJson: false });
            Assert(verifyHtml.Body.includes('Probation'), 'verification HTML shows Probation standing');

            expectRefused(
                await new ChangeCredentialStandingOperation().Execute(
                    { CredentialID: credentialID, To: 'Full', Reason: '   ' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Give the reason for changing the standing.',
                'empty reason refused for standing change',
            );

            const updatedView = expectOk(
                await new ChangeCredentialStandingOperation().Execute(
                    { CredentialID: credentialID, To: 'Full', Reason: 'Quarterly compliance report accepted.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'change standing to Full',
            );
            AssertEqual(updatedView.Standing, 'Full', 'returned StaffCredentialView Standing is Full');
            const standingChange = updatedView.History.find((h) => h.ChangeKind === 'Standing');
            Assert(standingChange != null, 'StaffCredentialView History has ChangeKind Standing entry');
            AssertEqual(standingChange.FromStatus, 'Probation', 'FromStatus is Probation');
            AssertEqual(standingChange.ToStatus, 'Full', 'ToStatus is Full');
            AssertEqual(standingChange.Reason, 'Quarterly compliance report accepted.', 'standing change reason recorded');

            const dbChanges = await FindRows<{ ChangeKind: string; FromStatus: string; ToStatus: string; Reason: string }>(
                ctx,
                CredentialingEntity.CredentialStatusChange,
                `CredentialID = '${Quote(credentialID)}' AND ChangeKind = 'Standing'`,
                ['ChangeKind', 'FromStatus', 'ToStatus', 'Reason'],
                system(),
            );
            AssertEqual(dbChanges.length, 1, 'one CredentialStatusChange row with ChangeKind Standing');
            AssertEqual(dbChanges[0].ToStatus, 'Full', 'DB ChangeKind Standing ToStatus is Full');

            const mine = expectOk(
                await new GetMyCredentialsOperation().Execute({ SubjectID: app.SubjectID }, { provider: ctx.Provider, user: owner }),
                'GetMyCredentials after standing change',
            );
            AssertEqual(mine.Credentials.length, 1, 'applicant sees 1 credential');
            AssertEqual(mine.Credentials[0].Standing, 'Full', 'GetMyCredentials Standing updated to Full');
            AssertEqual(mine.Credentials[0].StandingLabel, 'Accredited', 'GetMyCredentials StandingLabel is Accredited');

            const verifyAfter = await verifyRoute.Verify(token, { WantsJson: true });
            AssertEqual((JSON.parse(verifyAfter.Body) as Record<string, unknown>).Standing, 'Full', 'public verification reflects updated standing');

            expectOk(
                await new ChangeCredentialStatusOperation().Execute(
                    { CredentialID: credentialID, To: 'Suspended', Reason: 'Suspend before standing check.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'suspend credential',
            );
            expectRefused(
                await new ChangeCredentialStandingOperation().Execute(
                    { CredentialID: credentialID, To: 'Conditional', Reason: 'Attempt while suspended.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Only an active credential has a standing.',
                'suspended credential standing change refused',
            );
        },
    },
    {
        Id: 'cred-issue.20',
        Name: 'scope of accreditation: GetScopeCandidates returns active child sites (empty for Person), SaveDecisionScope refuses non-child organizations and freezes after Draft, and issuing copies DecisionScope to CredentialScope shown on verification, certificate and My Credentials',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const h = hex();
            const commonOrgsEntity = ctx.Provider.EntityByName('MJ_BizApps_Common: Organizations');
            Assert(commonOrgsEntity != null, 'MJ_BizApps_Common: Organizations entity is registered');

            const createOrg = async (name: string, parentID: string | null, status: 'Active' | 'Inactive' = 'Active'): Promise<mjBizAppsCommonOrganizationEntity> => {
                const org = await newRecord<mjBizAppsCommonOrganizationEntity>(ctx, 'MJ_BizApps_Common: Organizations', ctx.User);
                org.Name = name;
                org.ParentID = parentID;
                org.Status = status;
                await RequireSave(org, `creating Common org ${name}`);
                return org;
            };

            const parentOrg = await createOrg(`Scope Parent Org ${h}`, null);
            const siteNorth = await createOrg(`North Clinic ${h}`, parentOrg.ID, 'Active');
            const siteSouth = await createOrg(`South Lab ${h}`, parentOrg.ID, 'Active');
            const siteInactive = await createOrg(`Closed Wing ${h}`, parentOrg.ID, 'Inactive');
            const unrelatedOrg = await createOrg(`Unrelated Org ${h}`, null, 'Active');

            const tree = await scratchProgram(ctx, {
                OrgID: world.OrgA.ID,
                ProgramType: 'Accreditation',
                RequiresExecutiveApproval: true,
            });
            const applicant = await scratchApplicant(ctx);
            const sys = system();
            const appSetup = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                subject.AccreditingOrganizationID = world.OrgA.ID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = parentOrg.Name;
                subject.PrimaryEmail = applicant.Email;
                subject.PartyEntityID = commonOrgsEntity.ID;
                subject.PartyRecordID = parentOrg.ID;
                subject.Status = 'Active';
                await scope.Save(subject);
                await addContact(ctx, scope, subject.ID, applicant.ID);

                const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
                app.SubjectID = subject.ID;
                app.ProgramVersionID = tree.Version.ID;
                app.Status = 'Committee';
                app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
                app.StageEnteredAt = new Date(Date.now() - 7 * DAY_MS);
                app.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                await scope.Save(app);
                return { SubjectID: subject.ID, ApplicationID: app.ID };
            });

            // Person subject returns empty scope candidates.
            const personTree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: { Name: `Person Scope Program ${h}`, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'practitioner', CredentialPrefix: `PS${h.slice(0, 6).toUpperCase()}` },
                    Version: { Label: '2026', CommitteeID: tree.Version.CommitteeID },
                    Sections: [{ Number: '1', Name: 'Core', Sequence: 1, Standards: [{ Code: '1.1', Statement: 'Core standard.', ResponseType: 'Narrative', Sequence: 1 }] }],
                    DocumentRequirements: [],
                },
                ctx.User,
            );
            if (personTree.Version.Status === 'Draft') {
                personTree.Version.Status = 'Active';
                await RequireSave(personTree.Version, 'activating person scope program');
            }
            const personAppID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const sub = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                sub.AccreditingOrganizationID = world.OrgA.ID;
                sub.SubjectType = 'Person';
                sub.DisplayName = `Person Subject ${h}`;
                sub.PrimaryEmail = `person.scope.${h}@example.test`;
                sub.Status = 'Active';
                await scope.Save(sub);
                const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
                app.SubjectID = sub.ID;
                app.ProgramVersionID = personTree.Version.ID;
                app.Status = 'Committee';
                app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
                app.StageEnteredAt = new Date(Date.now() - 7 * DAY_MS);
                app.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                await scope.Save(app);
                return app.ID;
            });

            const personCandidates = expectOk(
                await new GetScopeCandidatesOperation().Execute({ ApplicationID: personAppID }, { provider: ctx.Provider, user: world.StaffA }),
                'Person subject scope candidates',
            );
            AssertEqual(personCandidates.Sites.length, 0, 'Person subject has no site candidates');

            // Staff of Org A sees only active child organizations; Staff B gets NOT_FOUND_REASON.
            const candidates = expectOk(
                await new GetScopeCandidatesOperation().Execute({ ApplicationID: appSetup.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'Org subject scope candidates',
            );
            AssertEqual(candidates.Sites.length, 2, 'two active child sites returned (inactive and unrelated excluded)');
            Assert(candidates.Sites.some((s) => UUIDsEqual(s.OrganizationID, siteNorth.ID) && s.Name === siteNorth.Name), 'North Clinic in candidates');
            Assert(candidates.Sites.some((s) => UUIDsEqual(s.OrganizationID, siteSouth.ID) && s.Name === siteSouth.Name), 'South Lab in candidates');
            expectRefused(
                await new GetScopeCandidatesOperation().Execute({ ApplicationID: appSetup.ApplicationID }, { provider: ctx.Provider, user: world.StaffB }),
                NOT_FOUND_REASON,
                'staff-b refused GetScopeCandidates',
            );

            // Draft decision: refuse non-child orgs, accept child sites, freeze after leaving Draft.
            const draft = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: appSetup.ApplicationID,
                        Outcome: 'Approved',
                        Conditions: null,
                        EffectiveDate: '2026-12-15',
                        LetterText: LETTER_TEXT,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save draft decision for scope',
            );
            for (const [label, badOrgID] of [
                ['unrelated org', unrelatedOrg.ID],
                ['inactive child org', siteInactive.ID],
                ['parent org itself', parentOrg.ID],
                ['random uuid', randomUUID()],
            ] as const) {
                expectRefused(
                    await new SaveDecisionScopeOperation().Execute(
                        { DecisionID: draft.DecisionID, OrganizationIDs: [badOrgID] },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'This organization is not a site of the applicant.',
                    `non-child org refused (${label})`,
                );
            }
            expectRefused(
                await new SaveDecisionScopeOperation().Execute(
                    { DecisionID: draft.DecisionID, OrganizationIDs: [siteNorth.ID] },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'staff-b refused SaveDecisionScope',
            );

            const savedScope = expectOk(
                await new SaveDecisionScopeOperation().Execute(
                    { DecisionID: draft.DecisionID, OrganizationIDs: [siteNorth.ID, siteSouth.ID] },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save decision scope sites',
            );
            AssertEqual(savedScope.Sites.length, 2, 'two DecisionScope sites saved');

            const decisionLoaded = expectOk(
                await new GetDecisionOperation().Execute({ ApplicationID: appSetup.ApplicationID }, { provider: ctx.Provider, user: world.StaffA }),
                'GetDecision includes ScopeSites',
            );
            AssertEqual((decisionLoaded.Decision?.ScopeSites ?? []).length, 2, 'GetDecision returns 2 ScopeSites');

            // Send to executive -> DecisionScope frozen.
            expectOk(
                await new SendToExecutiveOperation().Execute({ DecisionID: draft.DecisionID }, { provider: ctx.Provider, user: world.StaffA }),
                'send to executive',
            );
            expectRefused(
                await new SaveDecisionScopeOperation().Execute(
                    { DecisionID: draft.DecisionID, OrganizationIDs: [siteNorth.ID] },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'This decision is with the executive for signature.',
                'DecisionScope frozen when With Executive',
            );

            // Sign and issue -> copies DecisionScope to CredentialScope inside SignAndIssue transaction.
            const signer = await scratchSignatory(ctx, world.OrgA.ID);
            const signed = expectOk(
                await new SignDecisionOperation().Execute({ DecisionID: draft.DecisionID }, { provider: ctx.Provider, user: signer }),
                'sign decision with scope',
            );
            const credentialID = signed.CredentialID ?? '';
            Assert(credentialID.length > 0, 'CredentialID issued');

            const credScopes = await FindRows<{ OrganizationID: string; Label: string; RemovedOn: Date | string | null }>(
                ctx,
                CredentialingEntity.CredentialScope,
                `CredentialID = '${Quote(credentialID)}'`,
                ['OrganizationID', 'Label', 'RemovedOn'],
                system(),
            );
            AssertEqual(credScopes.length, 2, 'issuing copied 2 CredentialScope rows');
            Assert(credScopes.some((s) => UUIDsEqual(s.OrganizationID, siteNorth.ID) && s.Label === siteNorth.Name && s.RemovedOn == null), 'North Clinic copied');
            Assert(credScopes.some((s) => UUIDsEqual(s.OrganizationID, siteSouth.ID) && s.Label === siteSouth.Name && s.RemovedOn == null), 'South Lab copied');

            // Public verification page (JSON + HTML) lists covered sites.
            const credRow = await load<CredentialEntity>(ctx, CredentialingEntity.Credential, credentialID);
            const token = credRow.VerificationToken ?? '';
            const verifyRoute = new VerificationRoute();
            const verifyJson = await verifyRoute.Verify(token, { WantsJson: true });
            AssertEqual(verifyJson.Status, 200, 'verification JSON 200');
            const parsed = JSON.parse(verifyJson.Body) as Record<string, unknown>;
            AssertEqual(Object.keys(parsed).sort().join(','), [...PUBLIC_VERIFICATION_KEYS].sort().join(','), 'JSON matches whitelist with CoveredSites');
            AssertEqual(
                (parsed.CoveredSites as string[]).slice().sort().join('|'),
                [siteNorth.Name, siteSouth.Name].sort().join('|'),
                'verification JSON CoveredSites lists both sites',
            );
            const verifyHtml = await verifyRoute.Verify(token, { WantsJson: false });
            AssertEqual(verifyHtml.Status, 200, 'verification HTML 200');
            Assert(verifyHtml.Body.includes(siteNorth.Name), 'verification HTML lists North Clinic');
            Assert(verifyHtml.Body.includes(siteSouth.Name), 'verification HTML lists South Lab');
            AssertEqual(ReviewerLabels.Scan(verifyHtml.Body, [signer.Email, world.StaffA.Email]).length, 0, 'verification HTML passes scan');

            // Certificate PDF includes covered sites.
            const routes = new DocumentRoutes();
            const certReply = await routes.Certificate(applicant, credentialID, false);
            if (certReply.Kind !== 'Bytes') {
                throw new Error(`scoped certificate not served (${bodyText(certReply)})`);
            }
            const certText = await new WorkerTextExtractor().Extract('Pdf', certReply.Body);
            Assert((certText.Text ?? '').includes(siteNorth.Name), 'certificate PDF includes North Clinic');
            Assert((certText.Text ?? '').includes(siteSouth.Name), 'certificate PDF includes South Lab');

            // My Credentials lists covered sites and passes anonymity scan.
            const mine = expectOk(
                await new GetMyCredentialsOperation().Execute({ SubjectID: appSetup.SubjectID }, { provider: ctx.Provider, user: applicant }),
                'GetMyCredentials with covered sites',
            );
            AssertEqual(mine.Credentials.length, 1, '1 credential in My Credentials');
            AssertEqual(
                (mine.Credentials[0].CoveredSites ?? []).slice().sort().join('|'),
                [siteNorth.Name, siteSouth.Name].sort().join('|'),
                'GetMyCredentials CoveredSites lists both sites',
            );
            AssertEqual(LeaksIn(mine, [signer.ID, signer.Email, world.StaffA.ID, world.StaffA.Email]).length, 0, 'GetMyCredentials passes anonymity scan');
        },
    },
    {
        Id: 'cred-issue.21',
        Name: 'external credential gets a number, a cycle and a verification page',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const prefix = `EXT${hex().slice(0, 4).toUpperCase()}`;
            const tree = await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: false, Prefix: prefix });
            const sys = system();
            const subject = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const s = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                s.AccreditingOrganizationID = world.OrgA.ID;
                s.SubjectType = 'Organization';
                s.DisplayName = `External Clinic ${hex()}`;
                s.PrimaryEmail = `external.clinic.${hex()}@example.test`;
                s.Status = 'Active';
                await scope.Save(s);
                return s;
            });

            const personSubject = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const s = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                s.AccreditingOrganizationID = world.OrgA.ID;
                s.SubjectType = 'Person';
                s.DisplayName = `External Person ${hex()}`;
                s.PrimaryEmail = `external.person.${hex()}@example.test`;
                s.Status = 'Active';
                await scope.Save(s);
                return s;
            });

            // Refuses bad dates, mismatched SubjectType, and foreign-org staff.
            expectRefused(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subject.ID,
                        ProgramID: tree.Program.ID,
                        IssuerName: 'National Accreditation Board',
                        Reference: 'EXT-BAD-DATES',
                        IssuedOn: '2026-06-01',
                        ExpiresOn: '2026-06-01',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'The expiry date must be after the issue date.',
                'external credential rejects non-increasing dates',
            );
            expectRefused(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: personSubject.ID,
                        ProgramID: tree.Program.ID,
                        IssuerName: 'National Accreditation Board',
                        Reference: null,
                        IssuedOn: '2026-01-15',
                        ExpiresOn: '2029-01-15',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'The subject type does not match the selected program.',
                'external credential rejects subject type mismatch',
            );
            expectRefused(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subject.ID,
                        ProgramID: tree.Program.ID,
                        IssuerName: 'National Accreditation Board',
                        Reference: null,
                        IssuedOn: '2026-01-15',
                        ExpiresOn: '2029-01-15',
                    },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'foreign staff cannot record external credential',
            );

            const recorded = expectOk(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subject.ID,
                        ProgramID: tree.Program.ID,
                        IssuerName: 'National Accreditation Board',
                        Reference: 'NAB-2026-77',
                        IssuedOn: '2026-02-01',
                        ExpiresOn: '2029-02-01',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'record external credential',
            );
            Assert(recorded.CredentialNumber.startsWith(prefix), `number "${recorded.CredentialNumber}" uses program prefix "${prefix}"`);

            const credRow = await load<CredentialEntity>(ctx, CredentialingEntity.Credential, recorded.CredentialID);
            AssertEqual(credRow.IssuingApplicationID, null, 'external credential has no IssuingApplicationID');
            AssertEqual(credRow.IssuingSource, 'External Issuer', 'IssuingSource is External Issuer');
            AssertEqual(credRow.ExternalIssuerName, 'National Accreditation Board', 'ExternalIssuerName persisted');
            AssertEqual(credRow.ExternalReference, 'NAB-2026-77', 'ExternalReference persisted');
            AssertEqual(credRow.Status, 'Active', 'Status is Active');
            Assert((credRow.VerificationToken ?? '').length === 64, 'VerificationToken minted on save');

            const cycles = await cyclesOf(ctx, recorded.CredentialID);
            AssertEqual(cycles.length, 1, 'Pending renewal cycle created for external credential');
            AssertEqual(cycles[0].Status, 'Pending', 'cycle status is Pending');

            const verifyRoute = new VerificationRoute();
            const token = credRow.VerificationToken ?? '';
            const jsonReply = await verifyRoute.Verify(token, { WantsJson: true });
            AssertEqual(jsonReply.Status, 200, 'external credential verification JSON 200');
            const parsed = JSON.parse(jsonReply.Body) as Record<string, unknown>;
            AssertEqual(parsed.Valid, true, 'verification JSON Valid is true');
            AssertEqual(parsed.CredentialNumber, recorded.CredentialNumber, 'verification JSON matches CredentialNumber');
            AssertEqual(parsed.SubjectName, subject.DisplayName, 'verification JSON matches SubjectName');
            const htmlReply = await verifyRoute.Verify(token, { WantsJson: false });
            AssertEqual(htmlReply.Status, 200, 'external credential verification HTML 200');
            Assert(htmlReply.Body.includes(recorded.CredentialNumber), 'verification HTML includes CredentialNumber');

            // Duplicate live credential on the same subject + program is refused.
            expectRefused(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subject.ID,
                        ProgramID: tree.Program.ID,
                        IssuerName: 'Second Board',
                        Reference: null,
                        IssuedOn: '2026-03-01',
                        ExpiresOn: '2029-03-01',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'already holds a current credential',
                'duplicate live external credential refused',
            );
        },
    },
    {
        Id: 'cred-issue.22',
        Name: 'the export returns only the caller organization\'s credentials',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const sys = system();
            const treeA1 = await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: false, Prefix: `EXA${hex().slice(0, 4).toUpperCase()}` });
            const treeA2 = await scratchProgram(ctx, { OrgID: world.OrgA.ID, RequiresExecutiveApproval: false, Prefix: `EXR${hex().slice(0, 4).toUpperCase()}` });
            const treeB = await scratchProgram(ctx, { OrgID: world.OrgB.ID, RequiresExecutiveApproval: false, Prefix: `EXB${hex().slice(0, 4).toUpperCase()}` });

            const [subjA1, subjA2, subjB] = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const mk = async (orgID: string, label: string): Promise<mjBizAppsCredentialingSubjectEntity> => {
                    const s = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                    s.AccreditingOrganizationID = orgID;
                    s.SubjectType = 'Organization';
                    s.DisplayName = `${label} ${hex()}`;
                    s.PrimaryEmail = `export.${hex()}@example.test`;
                    s.Status = 'Active';
                    await scope.Save(s);
                    return s;
                };
                return [await mk(world.OrgA.ID, 'OrgA Active'), await mk(world.OrgA.ID, 'OrgA Revoked'), await mk(world.OrgB.ID, 'OrgB Foreign')];
            });

            const credA1 = expectOk(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subjA1.ID,
                        ProgramID: treeA1.Program.ID,
                        IssuerName: 'Export Issuer A1',
                        Reference: 'REF-A1',
                        IssuedOn: '2026-01-10',
                        ExpiresOn: '2029-01-10',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'cred A1',
            );
            const credA2 = expectOk(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subjA2.ID,
                        ProgramID: treeA2.Program.ID,
                        IssuerName: 'Export Issuer A2',
                        Reference: 'REF-A2',
                        IssuedOn: '2026-01-10',
                        ExpiresOn: '2029-01-10',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'cred A2',
            );
            expectOk(
                await new ChangeCredentialStatusOperation().Execute(
                    { CredentialID: credA2.CredentialID, To: 'Revoked', Reason: 'Test revocation for export status filter.' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'revoke cred A2',
            );
            const credB = expectOk(
                await new RecordExternalCredentialOperation().Execute(
                    {
                        SubjectID: subjB.ID,
                        ProgramID: treeB.Program.ID,
                        IssuerName: 'Export Issuer B',
                        Reference: 'REF-B',
                        IssuedOn: '2026-01-10',
                        ExpiresOn: '2029-01-10',
                    },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                'cred B',
            );

            const scopes = await FindRows<{ ID: string; FullPath: string }>(ctx, 'MJ: API Scopes', `FullPath IN ('registry:export', 'view:run')`, ['ID', 'FullPath'], sys);
            const exportScopeID = scopes.find((s) => s.FullPath === 'registry:export')?.ID;
            const viewScopeID = scopes.find((s) => s.FullPath === 'view:run')?.ID;
            Assert(exportScopeID != null && viewScopeID != null, 'registry:export and view:run scopes seeded');

            const createdKeyIDs: string[] = [];
            const createdKeyScopeIDs: string[] = [];
            const createKey = async (userID: string, scopeID: string, label: string): Promise<string> => {
                const raw = `mj_sk_${randomBytes(32).toString('hex')}`;
                const keyEntity = await newRecord<BaseEntity>(ctx, 'MJ: API Keys', sys);
                keyEntity.Set('Hash', createHash('sha256').update(raw).digest('hex'));
                keyEntity.Set('KeyPrefix', raw.substring(0, 10));
                keyEntity.Set('UserID', userID);
                keyEntity.Set('Label', label);
                keyEntity.Set('Status', 'Active');
                keyEntity.Set('CreatedByUserID', sys.ID);
                Assert(await keyEntity.Save(), `save test API key ${label}`);
                const keyId = String(keyEntity.Get('ID'));
                createdKeyIDs.push(keyId);

                const ks = await newRecord<BaseEntity>(ctx, 'MJ: API Key Scopes', sys);
                ks.Set('APIKeyID', keyId);
                ks.Set('ScopeID', scopeID);
                ks.Set('ResourcePattern', '*');
                ks.Set('PatternType', 'Include');
                ks.Set('IsDeny', false);
                ks.Set('Priority', 0);
                Assert(await ks.Save(), `save test API key scope ${label}`);
                createdKeyScopeIDs.push(String(ks.Get('ID')));
                return keyId;
            };

            try {
                const keyOrgA = await createKey(world.StaffA.ID, exportScopeID!, `cred-issue-orgA-${hex()}`);
                const keyOrgB = await createKey(world.StaffB.ID, exportScopeID!, `cred-issue-orgB-${hex()}`);
                const keyNoScope = await createKey(world.StaffA.ID, viewScopeID!, `cred-issue-noscope-${hex()}`);
                const apiKeysBase = BaseEngineRegistry.Instance.GetEngine<BaseEngine<unknown>>('APIKeysEngineBase');
                if (apiKeysBase != null && apiKeysBase.Loaded) {
                    await apiKeysBase.Config(true, sys, ctx.Provider);
                }

                const route = new RegistryExportRoute();

                const unauth = await route.Handle({
                    Caller: null,
                    ApiKeyId: undefined,
                    Query: {},
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(unauth.StatusCode, 401, 'unauthenticated export rejected 401');

                const jwtOnly = await route.Handle({
                    Caller: world.StaffA,
                    ApiKeyId: undefined,
                    Query: {},
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(jwtOnly.StatusCode, 403, 'JWT without API key rejected 403');

                const deniedScope = await route.Handle({
                    Caller: world.StaffA,
                    ApiKeyId: keyNoScope,
                    Query: {},
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(deniedScope.StatusCode, 403, 'API key without registry:export rejected 403');

                const orgAAll = await route.Handle({
                    Caller: world.StaffA,
                    ApiKeyId: keyOrgA,
                    Query: {},
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(orgAAll.StatusCode, 200, `Org A export 200 (body: ${orgAAll.Body})`);
                Assert(orgAAll.Headers['Content-Type'].includes('text/csv'), 'CSV content type');
                Assert(orgAAll.Body.includes(credA1.CredentialNumber), `Org A export contains ${credA1.CredentialNumber} (lines=${orgAAll.Body.trim().split('\n').length}, head=${orgAAll.Body.slice(0, 300)})`);
                Assert(orgAAll.Body.includes(credA2.CredentialNumber), 'Org A export contains credA2');
                Assert(!orgAAll.Body.includes(credB.CredentialNumber), 'Org A export excludes Org B credB');

                const orgAFiltered = await route.Handle({
                    Caller: world.StaffA,
                    ApiKeyId: keyOrgA,
                    Query: { programId: treeA1.Program.ID, status: 'Active' },
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(orgAFiltered.StatusCode, 200, 'Org A filtered export 200');
                Assert(orgAFiltered.Body.includes(credA1.CredentialNumber), 'filtered export includes credA1');
                Assert(!orgAFiltered.Body.includes(credA2.CredentialNumber), 'filtered export excludes revoked credA2');

                const orgBExport = await route.Handle({
                    Caller: world.StaffB,
                    ApiKeyId: keyOrgB,
                    Query: { programId: treeA1.Program.ID },
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(orgBExport.StatusCode, 200, 'Org B export 200');
                Assert(!orgBExport.Body.includes(credA1.CredentialNumber), 'Org B export never leaks Org A credentials');

                const orgBAll = await route.Handle({
                    Caller: world.StaffB,
                    ApiKeyId: keyOrgB,
                    Query: {},
                    Provider: ctx.Provider,
                    Endpoint: '/credentialing/registry/export',
                    Method: 'GET',
                });
                AssertEqual(orgBAll.StatusCode, 200, 'Org B unfiltered export 200');
                Assert(orgBAll.Body.includes(credB.CredentialNumber), 'Org B export contains its own credB');
                Assert(!orgBAll.Body.includes(credA1.CredentialNumber) && !orgBAll.Body.includes(credA2.CredentialNumber), 'Org B export excludes Org A');

                // Both allow and deny decisions are logged in MJ: API Key Usage Logs.
                const allowLogs = await FindRows<{ ID: string; AuthorizationResult: string }>(
                    ctx,
                    'MJ: API Key Usage Logs',
                    `APIKeyID = '${keyOrgA}'`,
                    ['ID', 'AuthorizationResult'],
                    sys,
                );
                Assert(allowLogs.some((l) => l.AuthorizationResult === 'Allowed'), 'allow usage logged');
                const denyLogs = await FindRows<{ ID: string; AuthorizationResult: string }>(
                    ctx,
                    'MJ: API Key Usage Logs',
                    `APIKeyID = '${keyNoScope}'`,
                    ['ID', 'AuthorizationResult'],
                    sys,
                );
                Assert(denyLogs.some((l) => l.AuthorizationResult === 'Denied'), 'deny usage logged');
            } finally {
                if (createdKeyIDs.length > 0) {
                    const keyList = createdKeyIDs.map((id) => `'${id}'`).join(', ');
                    const usageLogs = await FindRows<{ ID: string }>(ctx, 'MJ: API Key Usage Logs', `APIKeyID IN (${keyList})`, ['ID'], sys);
                    for (const log of usageLogs) {
                        const e = await load<BaseEntity>(ctx, 'MJ: API Key Usage Logs', log.ID);
                        await e.Delete();
                    }
                    for (const ksId of createdKeyScopeIDs) {
                        const e = await load<BaseEntity>(ctx, 'MJ: API Key Scopes', ksId);
                        await e.Delete();
                    }
                    for (const kId of createdKeyIDs) {
                        const e = await load<BaseEntity>(ctx, 'MJ: API Keys', kId);
                        await e.Delete();
                    }
                }
            }
        },
    },
    {
        Id: 'cred-issue.23',
        Name: 'a pre-switch signed decision with no letter gets exactly one from the drain, and its step then stores none',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            const { DecisionID } = await recordable(ctx, world.OrgA.ID);
            const capture = captureLetterSteps();
            try {
                SignAndIssue.Seams.AfterCommitBeforeLetter = async () => {
                    throw new Error('stopped after the commit (seam)');
                };
                expectOk(await new RecordDecisionOperation().Execute({ DecisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record');
                SignAndIssue.Seams.AfterCommitBeforeLetter = undefined;
                // As if signed before the switch (a signed decision cannot be edited, so the switch moves instead):
                // its signing enqueued no step the server would run.
                Assert((await letterSwitchedAt(ctx)).getTime() < Date.now(), 'the real switch is in the past');
                SignAndIssue.Seams.LetterSwitchedAt = () => new Date(Date.now() + 60_000);
                SignAndIssue.Seams.OnlyDecisionIDs = [DecisionID];
                SignAndIssue.Seams.Now = () => new Date(Date.now() + 11 * 60_000);
                AssertEqual(await SignAndIssue.CompleteLetters(), 1, 'the drain stores the letter');
                AssertEqual(await SignAndIssue.CompleteLetters(), 0, 'a further drain stores none');
                AssertEqual(await SignAndIssue.CompleteLetter(DecisionID), 'AlreadyRecorded', 'a step for it stores none');
                AssertEqual((await letterFilesOf(ctx, DecisionID)).length, 1, 'one letter file');
            } finally {
                capture.Restore();
                resetSeams();
            }
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
