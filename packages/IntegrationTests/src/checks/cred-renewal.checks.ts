/**
 * `cred-renewal` — server-transport checks for review plan Task 15 (`CRD-29 - Renewal`): the renewal
 * sweep against the database with an injected clock — cycles opening, renewals created on the current
 * Active version with carried-forward answers and stale marks, the hourly claim between two servers,
 * an interrupted pass repaired, renewal signing, lapse and reinstatement, expiry racing a signature,
 * revoked and suspended credentials skipped, reminders, the Pipeline's `Renewals` filter, and the
 * withdraw and close operations closing a renewal's cycle.
 *
 * Every check creates its own scratch programs, subjects and applicants, dated years ahead (issued
 * 2026-12-15, expiring 2029-12-15) so the servers' own hourly sweep, which runs at the real date, never
 * acts on them; every pass is limited to the check's own credentials (`RenewalSweep.Seams`). No world
 * persona is attached to scratch data (world staff act as staff of their own organization).
 */
import { randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { CompositeKey } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import {
    CloneVersionToDraftOperation,
    CloseApplicationOperation,
    CreateCommitteeOperation,
    CredentialingEntity,
    GetMySubjectsOperation,
    GetPipelineOperation,
    NO_ACTIVE_VERSION_REASON,
    RecordDecisionOperation,
    RenewalRules,
    WithdrawApplicationOperation,
    type DecisionOutcome,
    type SignDecisionOutput,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    OperationWrite,
    PipelineSeams,
    RenewalSweep,
    SignAndIssue,
    SweepClaimRules,
    SystemUser,
    type OperationWriteScope,
    type RenewalCounts,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { PdfRenderer, StorageEvidenceStore } from '@mj-biz-apps/credentialing-server';
import { WithActors } from '../actors.js';
import { FindRows, Quote } from '../wire.js';
import { APPLICANT_ROLE, COMMITTEE_TYPE_NAME, COMMITTEE_TYPES_ENTITY, COMMITTEES_ENTITY, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';
import { AvoidCommitteeSchedule } from '../committee-schedule.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type CredentialEntity = mjBizAppsCredentialingCredentialEntity;
type CycleEntity = mjBizAppsCredentialingCycleEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type ResponseEntity = mjBizAppsCredentialingStandardResponseEntity;

const DAY_MS = 86_400_000;
const LETTER_TEXT = 'Dear applicant,\n\nThis letter confirms the decision on your application.';
/** The first issue date of every scratch credential here: 36 months to 2029-12-15, window from 2029-06-18. */
const ISSUE_DATE = '2026-12-15';
const WINDOW_DAY = new Date('2029-06-18T12:00:00.000Z');
const EXPIRY_DAY = '2029-12-15';
const LAPSED_DAY = new Date('2029-12-20T12:00:00.000Z');

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(r: RemoteOpResult<T>): string {
    return `${r.Success ? 'Success' : 'Failure'} ${r.ResultCode ?? ''}: ${r.ErrorMessage ?? ''}`;
}

function system(): UserInfo {
    return SystemUser.Get('cred-renewal checks');
}

function expectOk<T>(r: RemoteOpResult<T>, label: string): T {
    Assert(r.Success && r.Output != null, `${label} (${describe(r)})`);
    return r.Output;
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

/** The real evidence store (letters) and PDF renderer, as the server registers them. */
function useRealServices(): void {
    const account = process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim();
    Assert(account != null && account.length > 0, 'CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT is configured for the check process');
    CredentialingServices.Register({ Store: new StorageEvidenceStore(account), Documents: new PdfRenderer() });
}

function resetSeams(): void {
    RenewalSweep.Seams.AfterCycleOpened = undefined;
    RenewalSweep.Seams.WhileHoldingLocks = undefined;
    RenewalSweep.Seams.OnlyCredentialIDs = undefined;
    RenewalSweep.Seams.ClaimStepName = undefined;
    RenewalSweep.Seams.Now = undefined;
    SignAndIssue.Seams.Now = undefined;
    PipelineSeams.Seams.Now = undefined;
}

/** One pass limited to `credentialIDs`, as of `now`. */
async function sweep(credentialIDs: readonly string[], now: Date): Promise<RenewalCounts> {
    RenewalSweep.Seams.OnlyCredentialIDs = credentialIDs;
    try {
        return await RenewalSweep.Run(now);
    } finally {
        RenewalSweep.Seams.OnlyCredentialIDs = undefined;
    }
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Scratch data ──────────────────────────────────────────────────────────────

/** The deciding committee of every scratch version here: one of its own, so no world committee member has standing. */
async function renewalCommittee(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<string> {
    const name = 'Renewal Check Committee A';
    const found = await FindRows<{ ID: string }>(ctx, COMMITTEES_ENTITY, `Name = '${Quote(name)}'`, ['ID'], system());
    if (found.length > 0) {
        return found[0].ID;
    }
    const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`, ['ID']);
    Assert(types.length === 1, `committee type '${COMMITTEE_TYPE_NAME}' exists`);
    return expectOk(
        await new CreateCommitteeOperation().Execute({ ProgramID: world.ReviewProgram.Program.ID, Name: name, CommitteeTypeID: types[0].ID }, { provider: ctx.Provider, user: world.StaffA }),
        `create ${name}`,
    ).CommitteeID;
}

/**
 * A scratch program in OrgA: version `2026` Active (no executive approval, 36-month term, 180-day lead,
 * reminders at 90 and 30 days) with two standards, `1.1` (Manual intake) and `1.2` (Prefill intake).
 */
async function renewalProgram(ctx: IntegrationCheckContext, world: CredentialingWorld, carryForward: boolean = true): Promise<ProgramTree> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: { Name: `Renewal Program ${h}`, ProgramType: 'Recognition', SubjectType: 'Organization', SubjectNoun: 'organization', CredentialPrefix: `RN${h.slice(0, 6).toUpperCase()}` },
            Version: { Label: '2026', CommitteeID: await renewalCommittee(ctx, world) },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        { Code: '1.1', Statement: `The organization keeps a written safety policy (${h}).`, ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 1 },
                        { Code: '1.2', Statement: `The board meets each quarter (${h}).`, ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 2 },
                    ],
                },
            ],
            DocumentRequirements: [],
        },
        ctx.User,
    );
    if (tree.Version.Status === 'Draft') {
        tree.Version.RequiresExecutiveApproval = false;
        tree.Version.CredentialTermMonths = 36;
        tree.Version.RenewalLeadDays = 180;
        tree.Version.ExpiryReminderLeadDays = '90,30';
        tree.Version.AutoCarryForwardOnRenewal = carryForward;
        tree.Version.Status = 'Active';
        Assert(await tree.Version.Save(), `activating renewal check version (${tree.Version.LatestResult?.CompleteMessage ?? ''})`);
    }
    return tree;
}

/** A new Active version `label` cloned from `tree`'s version (same lineages), with standard `1.1`'s statement reworded. */
async function newActiveVersion(ctx: IntegrationCheckContext, world: CredentialingWorld, tree: ProgramTree, label: string): Promise<{ VersionID: string; Standards: { ID: string; Code: string; Statement: string }[] }> {
    const cloned = expectOk(await new CloneVersionToDraftOperation().Execute({ SourceVersionID: tree.Version.ID, NewLabel: label }, { provider: ctx.Provider, user: world.StaffA }), `clone ${label}`);
    const standards = await FindRows<{ ID: string; Code: string; Statement: string }>(ctx, CredentialingEntity.Standard, `ProgramVersionID = '${Quote(cloned.VersionID)}'`, ['ID', 'Code', 'Statement'], ctx.User);
    const target = standards.find((s) => s.Code === '1.1');
    Assert(target != null, 'the clone has standard 1.1');
    const reworded = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardEntity>(CredentialingEntity.Standard, ctx.User);
    Assert(await reworded.Load(target.ID), 'load the cloned standard 1.1');
    reworded.Statement = `${reworded.Statement} It is reviewed every year.`;
    Assert(await reworded.Save(), `reword 1.1 (${reworded.LatestResult?.CompleteMessage ?? ''})`);
    const version = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, ctx.User);
    Assert(await version.Load(cloned.VersionID), `load ${label}`);
    version.AutoCarryForwardOnRenewal = true;
    version.Status = 'Active';
    Assert(await version.Save(), `activate ${label} (${version.LatestResult?.CompleteMessage ?? ''})`);
    return { VersionID: cloned.VersionID, Standards: standards.map((s) => ({ ID: s.ID, Code: s.Code, Statement: s.Statement })) };
}

interface Issued {
    SubjectID: string;
    Applicant: UserInfo;
    ApplicationID: string;
    CredentialID: string;
    CredentialNumber: string;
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

/** A decision on `applicationID`: Draft, complete (outcome, effective date, letter), ready to record. */
async function draftDecision(ctx: IntegrationCheckContext, applicationID: string, effectiveDate: string, outcome: DecisionOutcome = 'Approved'): Promise<string> {
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const decision = await newRecord<DecisionEntity>(ctx, CredentialingEntity.Decision, system());
        decision.ApplicationID = applicationID;
        decision.Status = 'Draft';
        decision.Outcome = outcome;
        decision.EffectiveDate = new Date(`${effectiveDate}T00:00:00.000Z`);
        decision.LetterText = LETTER_TEXT;
        await scope.Save(decision);
        return decision.ID;
    });
}

/**
 * A scratch subject with a contact and a first application on `tree`'s version whose every standard
 * holds a confirmed answer, at Committee with its window closed, then approved through `RecordDecision`
 * effective {@link ISSUE_DATE}: the credential and its Pending cycle.
 */
async function issue(ctx: IntegrationCheckContext, world: CredentialingWorld, tree: ProgramTree): Promise<Issued> {
    const h = hex();
    await AvoidCommitteeSchedule();
    const applicant = await EnsureUser(ctx, `renewal.app.${h}@example.test`, `RenewalApp${h}`, [APPLICANT_ROLE], 'Renewal');
    const created = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system());
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Renewal Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        await addContact(ctx, scope, subject.ID, applicant.ID);
        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, system());
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = 'Committee';
        app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
        app.StageEnteredAt = new Date(Date.now() - 7 * DAY_MS);
        app.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
        await scope.Save(app);
        for (const standard of tree.Sections.flatMap((s) => s.Standards)) {
            const response = await newRecord<ResponseEntity>(ctx, CredentialingEntity.StandardResponse, system());
            response.ApplicationID = app.ID;
            response.StandardID = standard.ID;
            response.SubjectID = subject.ID;
            response.Status = 'Confirmed';
            response.AuthorType = 'Human';
            response.ResponseText = `Confirmed answer to ${standard.Code} (${h}).`;
            response.ConfirmedAt = new Date(Date.now() - 12 * DAY_MS);
            response.ConfirmedByUserID = applicant.ID;
            await scope.Save(response);
        }
        return { SubjectID: subject.ID, ApplicationID: app.ID };
    });
    const decisionID = await draftDecision(ctx, created.ApplicationID, ISSUE_DATE);
    const output: SignDecisionOutput = expectOk(await new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record the first decision');
    Assert(output.CredentialID != null && output.CredentialNumber != null, 'a credential was issued');
    return { SubjectID: created.SubjectID, Applicant: applicant, ApplicationID: created.ApplicationID, CredentialID: output.CredentialID, CredentialNumber: output.CredentialNumber };
}

async function cyclesOf(ctx: IntegrationCheckContext, credentialID: string): Promise<CycleEntity[]> {
    return FindRows<CycleEntity>(ctx, CredentialingEntity.Cycle, `CredentialID = '${Quote(credentialID)}'`, undefined, system());
}

async function renewalsOf(ctx: IntegrationCheckContext, subjectID: string): Promise<ApplicationEntity[]> {
    return FindRows<ApplicationEntity>(ctx, CredentialingEntity.Application, `SubjectID = '${Quote(subjectID)}' AND IsRenewal = 1`, undefined, system());
}

async function credential(ctx: IntegrationCheckContext, credentialID: string): Promise<CredentialEntity> {
    return load<CredentialEntity>(ctx, CredentialingEntity.Credential, credentialID);
}

/** The application → Committee with its window closed and a complete Draft decision (what review and committee leave behind). */
async function toCommittee(ctx: IntegrationCheckContext, applicationID: string, effectiveDate: string, outcome: DecisionOutcome = 'Approved'): Promise<string> {
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const app = await load<ApplicationEntity>(ctx, CredentialingEntity.Application, applicationID);
        app.SubmittedAt = new Date(Date.now() - 5 * DAY_MS);
        for (const nextStatus of ['Submitted', 'In Review', 'Committee'] as const) {
            app.Status = nextStatus;
            app.StageEnteredAt = new Date(Date.now() - 3 * DAY_MS);
            if (nextStatus === 'Committee') {
                app.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
            }
            await scope.Save(app);
        }
    });
    return draftDecision(ctx, applicationID, effectiveDate, outcome);
}

async function setCredential(ctx: IntegrationCheckContext, credentialID: string, status: CredentialEntity['Status']): Promise<void> {
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const row = await credential(ctx, credentialID);
        row.Status = status;
        await scope.Save(row);
    });
}

async function keysLike(ctx: IntegrationCheckContext, prefix: string): Promise<string[]> {
    const rows = await FindRows<{ EventKey: string }>(ctx, CredentialingEntity.NotificationLog, `EventKey LIKE '${Quote(prefix)}%'`, ['EventKey'], system());
    return rows.map((r) => r.EventKey);
}

function zero(): RenewalCounts {
    return { CyclesOpened: 0, RenewalsCreated: 0, RenewalsRepaired: 0, CarriedForward: 0, Expired: 0, RemindersSent: 0 };
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-renewal.1',
        Name: 'the window opens: one renewal on the new Active version, answers carried forward Prefilled (never Confirmed) with prior-response provenance, stale where the statement changed, the banner, notifications once',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            const v2 = await newActiveVersion(ctx, world, tree, '2029');

            const before = await sweep([issued.CredentialID], new Date(WINDOW_DAY.getTime() - DAY_MS));
            AssertEqual(JSON.stringify(before), JSON.stringify(zero()), 'nothing happens the day before the window opens');

            const counts = await sweep([issued.CredentialID], WINDOW_DAY);
            AssertEqual(counts.CyclesOpened, 1, 'one cycle opened');
            AssertEqual(counts.RenewalsCreated, 1, 'one renewal created');
            AssertEqual(counts.CarriedForward, 2, 'both confirmed answers carried forward');
            const [cycle] = (await cyclesOf(ctx, issued.CredentialID)).filter((c) => c.Status !== 'Closed');
            AssertEqual(cycle?.Status, 'Open', 'the cycle is Open');
            Assert(cycle?.OpenedAt != null && Math.abs(new Date(cycle.OpenedAt).getTime() - WINDOW_DAY.getTime()) < 1000, 'OpenedAt is the sweep time');

            const renewals = await renewalsOf(ctx, issued.SubjectID);
            AssertEqual(renewals.length, 1, 'one renewal application');
            const renewal = renewals[0];
            AssertEqual(renewal.Status, 'Draft', 'a Draft');
            Assert(UUIDsEqual(renewal.ProgramVersionID, v2.VersionID), 'on the current (most recently activated) Active version');
            Assert(UUIDsEqual(renewal.CycleID, cycle.ID), 'bound to the cycle');

            const responses = await FindRows<ResponseEntity>(ctx, CredentialingEntity.StandardResponse, `ApplicationID = '${Quote(renewal.ID)}'`, undefined, system());
            AssertEqual(responses.length, 2, 'one response per standard of the new version');
            for (const response of responses) {
                const code = v2.Standards.find((s) => UUIDsEqual(s.ID, response.StandardID))?.Code ?? '?';
                AssertEqual(response.Status, 'Prefilled', `${code} arrives Prefilled, never Confirmed`);
                AssertEqual(response.AuthorType, 'Agent', `${code} drafted by the system`);
                AssertEqual(response.SourceType, 'Prior Response', `${code} carries prior-response provenance`);
                Assert((response.ResponseText ?? '').startsWith(`Confirmed answer to ${code}`), `${code} carries the confirmed answer (got "${response.ResponseText ?? ''}")`);
                AssertEqual(response.IsStale, code === '1.1', `${code} is stale exactly when its statement changed`);
                Assert(response.ConfirmedAt == null && response.ConfirmedByUserID == null, `${code} is not confirmed by anyone`);
            }

            const subjects = expectOk(await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: issued.Applicant }), 'GetMySubjects as the contact');
            const listed = subjects.Subjects.flatMap((s) => s.Applications).find((a) => UUIDsEqual(a.ApplicationID, renewal.ID));
            Assert(listed != null && listed.IsRenewal, 'My Applications lists the renewal as a renewal');
            AssertEqual(listed.RenewalBanner, RenewalRules.Banner('2026'), 'the banner names the label of the application the answers came from');

            AssertEqual((await keysLike(ctx, `cycle-opened:${cycle.ID.toLowerCase()}:`)).join(','), `cycle-opened:${cycle.ID.toLowerCase()}:${issued.Applicant.ID.toLowerCase()}`, 'Cycle opened queued once, to the contact');
            const created = await keysLike(ctx, `renewal-created:${renewal.ID.toLowerCase()}:`);
            Assert(created.some((k) => k.endsWith(world.StaffA.ID.toLowerCase())), 'Renewal created queued to staff');
            Assert(!created.some((k) => k.endsWith(issued.Applicant.ID.toLowerCase())), 'Renewal created is not sent to the applicant');

            const again = await sweep([issued.CredentialID], new Date(WINDOW_DAY.getTime() + 30 * 60_000));
            AssertEqual(JSON.stringify(again), JSON.stringify(zero()), 'a second pass in the same hour does nothing');
            AssertEqual((await renewalsOf(ctx, issued.SubjectID)).length, 1, 'still one renewal');
            AssertEqual((await keysLike(ctx, `cycle-opened:${cycle.ID.toLowerCase()}:`)).length, 1, 'still one Cycle opened');
            AssertEqual((await keysLike(ctx, `renewal-created:${renewal.ID.toLowerCase()}:`)).length, created.length, 'no Renewal created queued twice');
        },
    },
    {
        Id: 'cred-renewal.2',
        Name: "two servers' hourly sweeps in the same hour: one SweepRun claim, one pass, one renewal",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            const stepName = `renewal-check-${hex()}`;
            RenewalSweep.Seams.ClaimStepName = stepName;
            RenewalSweep.Seams.OnlyCredentialIDs = [issued.CredentialID];
            try {
                const [a, b] = await Promise.all([RenewalSweep.Hourly(WINDOW_DAY), RenewalSweep.Hourly(new Date(WINDOW_DAY.getTime() + 1000))]);
                AssertEqual([a.Claimed, b.Claimed].filter(Boolean).length, 1, 'exactly one server claims the hour');
                const runs = await FindRows<{ Slot: string; FinishedAt: Date | null; Outcome: string | null }>(ctx, CredentialingEntity.SweepRun, `StepName = '${Quote(stepName)}'`, ['Slot', 'FinishedAt', 'Outcome'], system());
                AssertEqual(runs.length, 1, 'one SweepRun row');
                AssertEqual(runs[0].Slot, SweepClaimRules.Slot(WINDOW_DAY), 'its slot is the UTC hour');
                Assert(runs[0].FinishedAt != null && (runs[0].Outcome ?? '').startsWith('Opened 1, created 1'), `the claim is stamped finished with the pass's counts (got "${runs[0].Outcome ?? ''}")`);
                AssertEqual((await renewalsOf(ctx, issued.SubjectID)).length, 1, 'one renewal');
                const later = await RenewalSweep.Hourly(new Date(WINDOW_DAY.getTime() + 20 * 60_000));
                AssertEqual(later.Claimed, false, 'a later sweep in the same hour finds the slot finished');
                const nextHour = await RenewalSweep.Hourly(new Date(WINDOW_DAY.getTime() + 60 * 60_000));
                AssertEqual(nextHour.Claimed, true, 'the next hour is a new slot');
                AssertEqual(JSON.stringify(nextHour.Counts), JSON.stringify(zero()), 'and finds nothing left to do');
            } finally {
                resetSeams();
            }
        },
    },
    {
        Id: 'cred-renewal.3',
        Name: 'a pass interrupted after opening a cycle (the seam throws): the next pass creates the renewal as a repair, with no duplicate notification',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            RenewalSweep.Seams.AfterCycleOpened = async () => {
                throw new Error('the server stopped');
            };
            let stopped = false;
            try {
                await sweep([issued.CredentialID], WINDOW_DAY);
            } catch (err: unknown) {
                stopped = err instanceof Error && err.message === 'the server stopped';
            } finally {
                RenewalSweep.Seams.AfterCycleOpened = undefined;
            }
            Assert(stopped, 'the pass stopped at the seam');
            const [cycle] = (await cyclesOf(ctx, issued.CredentialID)).filter((c) => c.Status !== 'Closed');
            AssertEqual(cycle?.Status, 'Open', 'the opening committed');
            AssertEqual((await renewalsOf(ctx, issued.SubjectID)).length, 0, 'no renewal yet');
            const next = await sweep([issued.CredentialID], new Date(WINDOW_DAY.getTime() + 60 * 60_000));
            AssertEqual(next.CyclesOpened, 0, 'the cycle opens exactly once');
            AssertEqual(next.RenewalsRepaired, 1, 'the open cycle with no application is repaired');
            AssertEqual((await renewalsOf(ctx, issued.SubjectID)).length, 1, 'one renewal');
            AssertEqual((await keysLike(ctx, `cycle-opened:${cycle.ID.toLowerCase()}:`)).length, 1, 'one Cycle opened');
        },
    },
    {
        Id: 'cred-renewal.4',
        Name: 'submitting and signing the renewal keeps the credential number with new dates, closes the old cycle and inserts the next pending one',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            await sweep([issued.CredentialID], WINDOW_DAY);
            const [renewal] = await renewalsOf(ctx, issued.SubjectID);
            Assert(renewal != null, 'the renewal exists');
            const oldCycleID = renewal.CycleID ?? '';
            const decisionID = await toCommittee(ctx, renewal.ID, '2029-11-01');
            const output = expectOk(await new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record the renewal decision');
            Assert(UUIDsEqual(output.CredentialID, issued.CredentialID), 'the same credential');
            AssertEqual(output.CredentialNumber, issued.CredentialNumber, 'the number never changes');
            const renewed = await credential(ctx, issued.CredentialID);
            AssertEqual(renewed.Status, 'Active', 'Active');
            AssertEqual(dateOnly(renewed.IssuedOn), '2029-11-01', 'new issue date (the effective date)');
            AssertEqual(dateOnly(renewed.ExpiresOn), '2032-11-01', 'new expiry after the term');
            const cycles = await cyclesOf(ctx, issued.CredentialID);
            AssertEqual(cycles.find((c) => UUIDsEqual(c.ID, oldCycleID))?.Status, 'Closed', 'the old cycle is closed');
            const pending = cycles.filter((c) => c.Status === 'Pending');
            AssertEqual(pending.length, 1, 'one new Pending cycle');
            AssertEqual(dateOnly(pending[0].WindowOpensOn), '2032-05-05', 'its window opens 180 days before the new expiry');
            AssertEqual((await load<ApplicationEntity>(ctx, CredentialingEntity.Application, renewal.ID)).Status, 'Decided', 'the renewal is Decided');
            AssertEqual(JSON.stringify(await sweep([issued.CredentialID], new Date('2029-11-02T00:00:00Z'))), JSON.stringify(zero()), 'nothing is due the next day');
        },
    },
    {
        Id: 'cred-renewal.5',
        Name: 'a credential past its expiry becomes Expired with its renewal still open; the Pipeline lists it Expired, renewal open; approving the renewal reinstates it',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            await sweep([issued.CredentialID], WINDOW_DAY);
            const onExpiryDay = await sweep([issued.CredentialID], new Date(`${EXPIRY_DAY}T23:30:00.000Z`));
            AssertEqual(onExpiryDay.Expired, 0, 'not expired on its expiry day');
            const lapsed = await sweep([issued.CredentialID], LAPSED_DAY);
            AssertEqual(lapsed.Expired, 1, 'expired the day after');
            AssertEqual((await credential(ctx, issued.CredentialID)).Status, 'Expired', 'Expired');
            const changes = await FindRows<{ FromStatus: string; ToStatus: string; Reason: string; ChangedByUserID: string | null; ID: string }>(ctx, CredentialingEntity.CredentialStatusChange, `CredentialID = '${Quote(issued.CredentialID)}'`, ['ID', 'FromStatus', 'ToStatus', 'Reason', 'ChangedByUserID'], system());
            AssertEqual(changes.length, 1, 'one status change');
            AssertEqual(`${changes[0].FromStatus}->${changes[0].ToStatus}: ${changes[0].Reason}`, 'Active->Expired: Reached its expiry date.', 'the expiry reason');
            AssertEqual(changes[0].ChangedByUserID, null, 'no actor');
            AssertEqual((await keysLike(ctx, `credential-status:${changes[0].ID.toLowerCase()}:`)).filter((k) => k.endsWith(issued.Applicant.ID.toLowerCase())).length, 1, 'the contact is told once');
            const [renewal] = await renewalsOf(ctx, issued.SubjectID);
            AssertEqual(renewal.Status, 'Draft', 'the renewal is left open');
            AssertEqual((await cyclesOf(ctx, issued.CredentialID)).filter((c) => c.Status === 'Open').length, 1, 'the cycle is left open');

            PipelineSeams.Seams.Now = () => LAPSED_DAY;
            try {
                const pipeline = expectOk(await new GetPipelineOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, ProgramID: tree.Program.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffA }), 'GetPipeline');
                const row = pipeline.Renewals.find((r) => UUIDsEqual(r.CredentialID, issued.CredentialID));
                AssertEqual(row?.State, 'Expired, renewal open', 'the Renewals filter lists the lapsed renewal');
                Assert(row != null && UUIDsEqual(row.RenewalApplicationID, renewal.ID), 'naming its renewal');
            } finally {
                PipelineSeams.Seams.Now = undefined;
            }

            const decisionID = await toCommittee(ctx, renewal.ID, '2030-01-10');
            expectOk(await new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: ctx.Provider, user: world.StaffA }), 'record the late renewal');
            const reinstated = await credential(ctx, issued.CredentialID);
            AssertEqual(reinstated.Status, 'Active', 'Active again');
            AssertEqual(reinstated.CredentialNumber, issued.CredentialNumber, 'the same number');
            AssertEqual(dateOnly(reinstated.ExpiresOn), '2033-01-10', 'new dates');
            const after = await FindRows<{ Reason: string }>(ctx, CredentialingEntity.CredentialStatusChange, `CredentialID = '${Quote(issued.CredentialID)}'`, ['Reason'], system());
            Assert(after.some((c) => c.Reason === 'Renewal approved.'), 'the reinstatement is recorded');
        },
    },
    {
        Id: 'cred-renewal.6',
        Name: 'expiry and a signature on the same credential started together both complete, in one order or the other, with no deadlock (20 runs, each order holding the locks while the other waits)',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const orders = { ExpiryFirst: 0, SignatureFirst: 0 };
            SignAndIssue.Seams.Now = () => LAPSED_DAY;
            try {
                for (let run = 0; run < 20; run++) {
                    const issued = await issue(ctx, world, tree);
                    await sweep([issued.CredentialID], WINDOW_DAY);
                    const [renewal] = await renewalsOf(ctx, issued.SubjectID);
                    const decisionID = await toCommittee(ctx, renewal.ID, '2029-12-18');
                    const expiryHolds = run % 2 === 0;
                    const [counts, signed] = await WithActors(ctx, 1, async ([signer]) => {
                        let release: () => void = () => undefined;
                        const held = new Promise<void>((resolve) => (release = resolve));
                        let entered: () => void = () => undefined;
                        const inside = new Promise<void>((resolve) => (entered = resolve));
                        const sign = (): Promise<RemoteOpResult<SignDecisionOutput>> => new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: signer, user: world.StaffA });
                        if (expiryHolds) {
                            // The expiry unit holds subject → credential; the signature then waits on the subject lock.
                            RenewalSweep.Seams.WhileHoldingLocks = async (step) => {
                                if (step === 'Expire') {
                                    entered();
                                    await held;
                                }
                            };
                            const expiring = sweep([issued.CredentialID], LAPSED_DAY);
                            await inside;
                            const signing = sign();
                            await delay(400);
                            release();
                            return Promise.all([expiring, signing]);
                        }
                        // The signature holds subject → application → credential; the expiry unit then waits on the subject lock.
                        SignAndIssue.Seams.AfterLocks = async () => {
                            entered();
                            await held;
                        };
                        const signing = sign();
                        await inside;
                        SignAndIssue.Seams.AfterLocks = undefined;
                        const expiring = sweep([issued.CredentialID], LAPSED_DAY);
                        await delay(400);
                        release();
                        return Promise.all([expiring, signing]);
                    });
                    RenewalSweep.Seams.WhileHoldingLocks = undefined;
                    SignAndIssue.Seams.AfterLocks = undefined;
                    Assert(signed.Success, `run ${run}: the signature completed (${describe(signed)})`);
                    const final = await credential(ctx, issued.CredentialID);
                    AssertEqual(final.Status, 'Active', `run ${run}: the renewed credential is Active`);
                    AssertEqual(dateOnly(final.ExpiresOn), '2032-12-18', `run ${run}: with the renewal's dates`);
                    const changes = await FindRows<{ Reason: string }>(ctx, CredentialingEntity.CredentialStatusChange, `CredentialID = '${Quote(issued.CredentialID)}'`, ['Reason'], system());
                    const reasons = changes.map((c) => c.Reason).sort().join(' | ');
                    if (counts.Expired === 1) {
                        AssertEqual(reasons, 'Reached its expiry date. | Renewal approved.', `run ${run}: expiry first, then the renewal reinstated it`);
                        orders.ExpiryFirst++;
                    } else {
                        AssertEqual(reasons, '', `run ${run}: the signature first, so nothing expired`);
                        orders.SignatureFirst++;
                    }
                    AssertEqual(counts.Expired === 1, expiryHolds, `run ${run}: the order is the one whose unit held the locks first`);
                }
            } finally {
                resetSeams();
                SignAndIssue.Seams.AfterLocks = undefined;
            }
            AssertEqual(`${orders.ExpiryFirst}/${orders.SignatureFirst}`, '10/10', 'both orders ran, ten times each, and every run completed');
        },
    },
    {
        Id: 'cred-renewal.7',
        Name: 'revoked and suspended credentials are never touched: no cycle opened, no renewal, no expiry, no reminder',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            for (const status of ['Revoked', 'Suspended'] as const) {
                const issued = await issue(ctx, world, tree);
                await setCredential(ctx, issued.CredentialID, status);
                for (const now of [WINDOW_DAY, new Date('2029-11-20T00:00:00Z'), LAPSED_DAY]) {
                    AssertEqual(JSON.stringify(await sweep([issued.CredentialID], now)), JSON.stringify(zero()), `${status}: nothing on ${now.toISOString().slice(0, 10)}`);
                }
                AssertEqual((await credential(ctx, issued.CredentialID)).Status, status, `${status} stays ${status}`);
                const cycles = await cyclesOf(ctx, issued.CredentialID);
                AssertEqual(cycles.map((c) => `${c.Status}:${c.LastReminderLeadDays ?? '-'}`).join(','), 'Pending:-', `${status}: its cycle is untouched`);
                AssertEqual((await renewalsOf(ctx, issued.SubjectID)).length, 0, `${status}: no renewal`);
            }
        },
    },
    {
        Id: 'cred-renewal.8',
        Name: 'with no Active version the cycle stays open with no application and the Pipeline says so; activating a version repairs it on the next pass',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            const version = await ctx.Provider.GetEntityObject<VersionEntity>(CredentialingEntity.ProgramVersion, ctx.User);
            Assert(await version.Load(tree.Version.ID), 'load the version');
            version.Status = 'Retired';
            Assert(await version.Save(), `retire the only version (${version.LatestResult?.CompleteMessage ?? ''})`);
            const counts = await sweep([issued.CredentialID], WINDOW_DAY);
            AssertEqual(counts.CyclesOpened, 1, 'the cycle opens');
            AssertEqual(counts.RenewalsCreated + counts.RenewalsRepaired, 0, 'no renewal without an Active version');
            AssertEqual((await renewalsOf(ctx, issued.SubjectID)).length, 0, 'no application');
            PipelineSeams.Seams.Now = () => WINDOW_DAY;
            try {
                const pipeline = expectOk(await new GetPipelineOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, ProgramID: tree.Program.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffA }), 'GetPipeline');
                const row = pipeline.Renewals.find((r) => UUIDsEqual(r.CredentialID, issued.CredentialID));
                AssertEqual(row?.State, 'Window open, no application', 'listed as an open window with no application');
                AssertEqual(row?.Note, NO_ACTIVE_VERSION_REASON, 'naming the missing version');
                Assert(pipeline.Kpis.OpenCyclesWithoutApplication >= 1, 'counted in the KPI');
            } finally {
                PipelineSeams.Seams.Now = undefined;
            }
            const v2 = await newActiveVersion(ctx, world, tree, '2029');
            const repaired = await sweep([issued.CredentialID], new Date(WINDOW_DAY.getTime() + DAY_MS));
            AssertEqual(repaired.RenewalsRepaired, 1, 'repaired on the next pass');
            const [renewal] = await renewalsOf(ctx, issued.SubjectID);
            Assert(renewal != null && UUIDsEqual(renewal.ProgramVersionID, v2.VersionID), 'on the newly activated version');
        },
    },
    {
        Id: 'cred-renewal.9',
        Name: 'expiry reminders at 90 and 30 days are queued once each, recording the lead on the cycle',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            const issued = await issue(ctx, world, tree);
            const cycleID = (await cyclesOf(ctx, issued.CredentialID))[0].ID;
            const sent: number[] = [];
            for (const day of ['2029-09-15', '2029-09-16', '2029-09-17', '2029-11-14', '2029-11-15', '2029-11-16', '2029-12-15']) {
                sent.push((await sweep([issued.CredentialID], new Date(`${day}T08:00:00.000Z`))).RemindersSent);
            }
            AssertEqual(sent.join(','), '0,1,0,0,1,0,0', 'one reminder on day 90 and one on day 30');
            const [cycle] = (await cyclesOf(ctx, issued.CredentialID)).filter((c) => UUIDsEqual(c.ID, cycleID));
            AssertEqual(cycle.LastReminderLeadDays, 30, 'the last lead sent is recorded');
            const keys = (await keysLike(ctx, `credential-expiring:${cycleID.toLowerCase()}:`)).filter((k) => k.endsWith(issued.Applicant.ID.toLowerCase())).sort();
            AssertEqual(keys.join(','), [`credential-expiring:${cycleID.toLowerCase()}:30:${issued.Applicant.ID.toLowerCase()}`, `credential-expiring:${cycleID.toLowerCase()}:90:${issued.Applicant.ID.toLowerCase()}`].join(','), 'one notification per lead, to the contact');
        },
    },
    {
        Id: 'cred-renewal.10',
        Name: "withdrawing a renewal (the applicant) and closing one (staff) close its cycle; the next pass creates nothing for it",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            useRealServices();
            resetSeams();
            const tree = await renewalProgram(ctx, world);
            for (const how of ['Withdraw', 'Close'] as const) {
                const issued = await issue(ctx, world, tree);
                await sweep([issued.CredentialID], WINDOW_DAY);
                const [renewal] = await renewalsOf(ctx, issued.SubjectID);
                if (how === 'Withdraw') {
                    const result = await new WithdrawApplicationOperation().Execute({ ApplicationID: renewal.ID, Reason: 'We are not renewing.' }, { provider: ctx.Provider, user: issued.Applicant });
                    Assert(result.Success, `withdraw the renewal (${describe(result)})`);
                } else {
                    // Staff close only a Decided application, and signing closes its cycle itself; a renewal
                    // left Decided with its cycle open (an import, a stop) is what the close must still end.
                    await OperationWrite.Run(ctx.Provider, async (scope) => {
                        const app = await load<ApplicationEntity>(ctx, CredentialingEntity.Application, renewal.ID);
                        for (const nextStatus of ['Submitted', 'In Review', 'Committee', 'Decided'] as const) {
                            app.Status = nextStatus;
                            if (nextStatus === 'Decided') {
                                app.DecidedAt = new Date();
                            }
                            await scope.Save(app);
                        }
                    });
                    const result = await new CloseApplicationOperation().Execute({ ApplicationID: renewal.ID, Note: 'Closed by staff.' }, { provider: ctx.Provider, user: world.StaffA });
                    Assert(result.Success, `close the renewal (${describe(result)})`);
                }
                const cycle = (await cyclesOf(ctx, issued.CredentialID)).find((c) => UUIDsEqual(c.ID, renewal.CycleID));
                AssertEqual(cycle?.Status, 'Closed', `${how}: the cycle is closed`);
                Assert(cycle?.ClosedAt != null, `${how}: ClosedAt is set`);
                const next = await sweep([issued.CredentialID], new Date(WINDOW_DAY.getTime() + DAY_MS));
                AssertEqual(next.RenewalsRepaired + next.RenewalsCreated + next.CyclesOpened, 0, `${how}: no new renewal or cycle`);
            }
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
