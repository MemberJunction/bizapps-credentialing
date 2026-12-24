# BizApps Layering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the finished review-to-release build with a configurable stage plan and automation hooks, Collaboration team spaces, organization accreditation, Forms intake, a Referrals-compatible registry, and two optional add-ons (panel voting, assessments/Caliber).

**Architecture:** Credentialing stays the system of record and decides which moves are legal (a per-version stage plan drawn from a fixed catalogue, enforced by the `Application` entity subclass). Sequencing and automation run on MJ's task-graph engine (MJ PR #6763): hooks at stage boundaries are durable task graphs fired by durable Entity Actions, report back only through Credentialing Actions bound to a live hook run, and Credentialing registers a human-task provider. Phase 8 moves the review-to-release build's own sweeps and queues onto MJ substrates. Every other BizApp is reached through Credentialing server code and desired-state reconcilers, never through the `UI` role.

**Tech Stack:** MemberJunction 6.2.x (BaseEntity server subclasses, BaseRemotableOperation, MJ Actions, AI agents, CodeGen, mj-sync), SQL Server, Skyway migrations, TypeScript (strict, no `any`), Angular 20 (standalone components), vitest, `@memberjunction/testing-integration` check bundles, pnpm workspace linked to `../mj`.

**Spec:** [`plans/active/bizapps-layering-design.md`](bizapps-layering-design.md). Requirements: [`plans/active/credentialing-frd.md`](credentialing-frd.md).

## Global Constraints

- **No new hand-rolled durable plumbing**: no status sweeps, claim/attempt/lease columns or outbox tables. Use durable Entity Actions (`RunMode = 'Durable'`), task graphs, WorkQueue topics or scheduled Record Processes, as `mj/guides/WORKFLOW_AND_TASK_GRAPH_GUIDE.md` ("pick the substrate before writing one") requires. When the engine lacks something, raise it in MJ `next` rather than working around it.
- **Credentialing's own durable triggers never use `MJ: Entity Actions` bindings.** A durable entity action submits as the user who saved the row (staff, an applicant), who holds no grants on MJ's task tables, so MJ falls back to running inline. Instead, Task 7's `HookTriggers.Enqueue(scope, trigger)` — generalised as `DurableSteps.Enqueue(scope, actionName, params)` — submits a one-node durable graph for a Credentialing Action through `GetTaskGraphSubmitter()` with `Provider = scope.Provider` (joining the operation's transaction) and the system user. Every later task that says "durable binding" (Signal Staff Task, Reconcile Team Spaces, Open Panel Vote, Clean Up After Withdrawal, Phase 8) means a `DurableSteps.Enqueue` call from the operation or entity server that writes the triggering row. Customer workflows still use their own `EntityEvent` triggers.
- MJ floor is the release containing PR #6763 (`>=6.3.0`); until it publishes, the linked `../mj` must be on `next` at or after merge commit `4c9a6e8`.
- Start only after `feature/b-review-to-release` is merged to `next`. Each phase is its own branch cut from `next` (`feature/c<N>-<slug>`), its own PR to `next`, and carries a `.changeset/c<N>-<slug>.md` bumping every changed `@mj-biz-apps/credentialing-*` package `minor` (the phase adds a migration).
- Migrations are additive: new files `migrations/V<yyyymmddhhmm>__v0.<minor>.x__<Name>.sql`. Phase 1 is `v0.3.x`, Phase 3 `v0.4.x`, Phases 4–7 `v0.5.x`–`v0.8.x`. Never edit an applied migration. Plain DDL only (no CodeGen output by hand); CHECK values are words a person reads (`'Needs Review'`, not `'NEEDS_REVIEW'`).
- After every migration: `corepack pnpm run mj:migrate`, then `corepack pnpm run mj:codegen`, and commit the regenerated `src/generated/` with the migration. Never edit `src/generated/`.
- Every new entity name goes in `packages/Core/src/entity-names.ts` (`CredentialingEntity`). Every new operation key goes in `packages/Core/src/operations/OperationKeys.ts` (`CredentialingOperation`, value `'Credentialing.<Name>'`).
- Operations are a pair: a contract in `packages/Core/src/operations/<Name>Operation.ts` (`@RegisterClass(BaseRemotableOperation, CredentialingOperation.<Name>)`, input/output interfaces) and a body in `packages/CoreEntitiesServer/src/operations/<Name>ServerOperation.ts` (`Authorize` by role, `ReviewAccess.Application` + `ReviewAccess.Require` for standing, writes inside `OperationWrite.Run`, `AuthoringLock` before reads that decide writes, refusals through `OperationSupport.Refuse('<full sentence>.')`).
- Pure rules live in `packages/Core/src/rules/<Name>Rules.ts`, return `RuleResult`, and are unit-tested in `packages/Core/src/rules/__tests__/<Name>Rules.test.ts`.
- No Credentialing role ever holds `UI`. Every grant on another app's entity carries a row filter and gets a negative probe in `packages/IntegrationTests/src/checks/cred-isolation.checks.ts` and `scripts/dev/probe-isolation.mjs`.
- Never `any`; no `unknown` passed through as a value type (narrow it). Use `UUIDsEqual` for ID comparison, `RunView` with `ResultType: 'simple'` and `Fields` for reads that do not save.
- New integration bundles get a `metadata-tests/tests/.CRD-<nn>-<slug>.json` row (next free numbers start at `CRD-35`) and a row in the `docs/dev-instance.md` bundle table. Server-transport run: `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-<nn> - <Name>"` after `corepack pnpm run build:packages` and `corepack pnpm exec mj sync push --dir=metadata-tests --ci`.
- Runtime verification closes every phase: build, migrate, codegen, `../servers.sh restart all`, run the phase's bundles, walk the screens as the personas in `docs/regression_suite.md` §0.2, and confirm the writes with `sqlcmd` against `.env` credentials. Screenshots go in `docs/verification/c<N>-2026-11/`, the record in `docs/verification/c<N>-2026-11.md`.
- Copy rules: user-facing sentences end with a period, name things as a person knows them, and run `corepack pnpm run check:vocabulary`.
- Commits: one per task step marked **Commit**, message `feat:`/`fix:`/`test:`/`docs:` + lower-case sentence, ending with the `Co-Authored-By` line from the session's attribution reminder.

## Review Focus

1. **A stage plan that cannot run** — `Response to Report` enabled without `Team Report`, or a `Panel Vote` decision mode with no provider registered: activation must refuse with a sentence, never activate a version whose applications would strand. Pinned in Task 3 and Task 33.
2. **In-flight applications when a program changes** — an application keeps its version's frozen stage plan and hooks; cloning a version copies plan and hooks; editing a Draft never touches a live application. Pinned in Task 4.
3. **A hook target that disappears or misbehaves** — a deleted/inactive Action or agent, a node past its timeout, an Action that throws, a server restart between the stage change and the graph submission: the run ends `Failed` with a note, a blocking gate holds as `Needs Review`, staff can override with a reason, a rolled-back stage change fires nothing, and nothing else on the application stops. Pinned in Task 7.
4. **Roster drift in Collaboration** — a withdrawn reviewer, an ended staff membership, a staff member of another organization, a subject contact: each ends with exactly the right seats after one reconcile, and the applicant is never seated. Pinned in Task 14.
5. **Applicant-facing leaks through new surfaces** — a released team report, a response screen, a follow-up application, a registry row: no reviewer, chair, committee or staff identity, and no Internal-lane text. Pinned in Task 22 and Task 25.

---

# Phase 1 — Stage plan and automation hooks (`feature/c1-stage-plan-and-hooks`)

### Task 1: Dependency floors, rule 7 wording, FRD edits

**Files:**
- Modify: `mj-app.json` (`mjVersionRange`, `mj-bizapps-common`)
- Modify: `packages/*/package.json` peer ranges for `@mj-biz-apps/common-entities` / `common-server`
- Modify: `CLAUDE.md` rule 7; `docs/claude/01-critical-rules.md` (same rule)
- Modify: `plans/active/credentialing-frd.md` (spec §10)
- Create: `packages/IntegrationTests/src/__tests__/manifest.test.ts`

**Interfaces:** Produces the floors every later phase relies on.

- [ ] **Step 1: Write the failing test** `manifest.test.ts`:

```ts
it('pins the dependency floors the layering design requires', () => {
    const manifest = JSON.parse(readFileSync(resolve(root, 'mj-app.json'), 'utf8')) as AppManifest;
    expect(manifest.mjVersionRange).toBe('>=6.3.0 <7.0.0');
    expect(manifest.dependencies['mj-bizapps-common'].version).toBe('>=5.66.0 <6.0.0');
    expect(manifest.dependencies['mj-bizapps-tasks'].version).toBe('>=1.13.0 <2.0.0');
});
it('declares no Orders or Caliber dependency', () => {
    expect(Object.keys(manifest.dependencies)).not.toContain('mj-bizapps-orders');
    expect(Object.keys(manifest.dependencies)).not.toContain('mj-bizapps-caliber');
});
```
(`AppManifest` is a local interface `{ mjVersionRange: string; dependencies: Record<string, { version: string }> }`.)

- [ ] **Step 2: Run it** — `corepack pnpm --filter @mj-biz-apps/credentialing-integration-tests exec vitest run src/__tests__/manifest.test.ts` → FAIL on `mjVersionRange`.
- [ ] **Step 3: Edit the manifest and peer ranges** (`^5.66.0` for every `@mj-biz-apps/common-*` peer; `^6.3.0` for every `@memberjunction/*` peer, plus new peers `@memberjunction/task-graph` and `@memberjunction/ai-core-plus` on CoreEntitiesServer). Pull `../mj` to `next` (≥ `4c9a6e8`), run its migrations (`V202611181900__v6.3.x__TaskGraph_Waiting_Steps.sql`, `V202611182100__v6.3.x__TaskGraph_Durable_Retry.sql`) and rebuild it. Reword rule 7 in both files to: "Dependency schemas are read-only: this repo never generates, migrates or alters them (mj.config.cjs excludeSchemas + entityImportPackages). Shipping our own data rows into a dependency's metadata — a space type, an election type, entity permissions on its entities — is allowed and goes through mj-sync like our other metadata." Apply the FRD edits of spec §10 verbatim.
- [ ] **Step 4: Run the test** → PASS. Run `corepack pnpm install` at the workspace parent (`/Users/arieglazier/repos/mj-work`) and `corepack pnpm run build:packages` → green.
- [ ] **Step 5: Commit** — `docs: raise dependency floors and record the layering decisions in the FRD`.

### Task 2: Stage plan, kinds and hooks schema

**Files:**
- Create: `migrations/V202611200900__v0.3.x__Stage_Plan_And_Hooks.sql`
- Modify: `packages/Core/src/entity-names.ts`
- Modify: `packages/IntegrationTests/src/checks/cred-schema.checks.ts`, `cred-isolation.checks.ts`
- Modify: `metadata/entity-permissions/.entity-permissions.json`, `metadata/row-level-security-filters/.row-level-security-filters.json` — every new entity gets the same shape of grant as its neighbours: Credentialing Staff read (and create/update where an operation saves as staff) filtered to the staff member's organizations (by `ProgramVersion → Program → AccreditingOrganizationID` for version-scoped rows, by `SubjectID → Subject.AccreditingOrganizationID` for application-scoped rows); no grant to any external role
- Create: entity subclasses `ProgramVersionStageEntityServer.ts`, `ProgramVersionHookEntityServer.ts` (Draft-only via `AuthoringLock`, as `SectionEntityServer`), `HookRunEntityServer.ts`, `ApplicationCheckEntityServer.ts`, `StaffTaskEntityServer.ts` (writes only inside `OperationWrite.Run`, as `ReviewRow`); register them in `CoreEntitiesServer/src/index.ts`
- Modify: `ProgramVersionEntityServer.ts` `deleteTree()` (also deletes the version's `ProgramVersionHook` and `ProgramVersionStage` rows before the version), `operations/ApplicationCreation.ts` (sets `Kind = 'Renewal'` whenever it sets `IsRenewal = 1`)
- Regenerated: `packages/Entities/src/generated/`, `packages/Angular/src/lib/generated/`, server resolvers

**Interfaces:**
- Produces entities `ProgramVersionStage`, `ProgramVersionHook`, `HookRun`, `ApplicationCheck`, `StaffTask` (names `MJ_BizApps_Credentialing: Program Version Stages | Program Version Hooks | Hook Runs | Application Checks | Staff Tasks`), new columns below, and entity-name keys `ProgramVersionStage`, `ProgramVersionHook`, `HookRun`, `ApplicationCheck`, `StaffTask`.

DDL decisions (the implementer writes the SQL; MS_Description on every table and column):

| Object | Columns / constraints |
|---|---|
| `ProgramVersionStage` | `ID`, `ProgramVersionID` FK, `StageCode NVARCHAR(30)` CHECK `('Screening','Site Visit','Team Report','Response to Report','Executive Sign-Off')`, `WindowDays INT NULL` CHECK `>= 1`; UNIQUE `(ProgramVersionID, StageCode)` |
| `ProgramVersionHook` | `ID`, `ProgramVersionID` FK, `Name NVARCHAR(255)`, `StageCode NVARCHAR(30) NULL`, `HookPoint NVARCHAR(20)` CHECK `('On Enter','Gate','On Signed','On Issued','On Cycle Opened')`, `TargetKind NVARCHAR(10)` CHECK `('Action','Agent')`, `ActionID` FK `${mjSchema}.Action` NULL, `AgentID` FK `${mjSchema}.AIAgent` NULL, `IsBlocking BIT` default 0, `TimeoutHours INT NULL` CHECK `>= 1`, `OnFailure NVARCHAR(20)` default `'Hold'` CHECK `('Hold','Pass With Flag','Fail')`, `Sequence INT` default 0; CHECK target column matches `TargetKind`; CHECK `StageCode` NOT NULL exactly when `HookPoint IN ('On Enter','Gate')`; CHECK `StageCode IS NULL OR StageCode IN ('Submitted','Screening','In Review','Site Visit','Team Report','Response to Report','Committee','Executive Sign-Off')` (no Draft hooks: a Draft has no stage entry; no terminal-stage hooks); CHECK `IsBlocking = 0 OR HookPoint = 'Gate'`; CHECK `HookPoint <> 'Gate' OR TimeoutHours IS NOT NULL` (a gate always ends) |
| `HookRun` | `ID`, `ProgramVersionHookID` FK, `SubjectID` FK, `ApplicationID` FK NULL, `CredentialID` FK NULL, `CycleID` FK NULL, `TriggerKey NVARCHAR(200)` (`stage-change:<id>`, `signed:<decisionID>`, `issued:<credentialID>`, `cycle:<cycleID>`), `Status NVARCHAR(20)` default `'Running'` CHECK `('Running','Complete','Failed','Superseded')`, `StartedAt`, `FinishedAt` NULL, `ParentTaskID UNIQUEIDENTIFIER NULL` (the submitted graph; no FK; written in the same transaction as the row, Task 7), `Note NVARCHAR(500)`; UNIQUE `(ProgramVersionHookID, TriggerKey)`. No claim, attempt or lease columns: the engine owns retries |
| `ApplicationCheck` | `ID`, `ApplicationID` FK, `SubjectID` FK, `ProgramVersionHookID` FK NULL, `HookRunID` FK NULL, `StageCode NVARCHAR(30)`, `Name NVARCHAR(255)`, `Result NVARCHAR(20)` CHECK `('Passed','Failed','Needs Review')`, `Summary NVARCHAR(MAX)`, `EvidenceDocumentID` FK NULL, `RecordedAt`, `IsCurrent BIT` default 1, `OverriddenByUserID` FK NULL, `OverriddenAt`, `OverrideReason NVARCHAR(MAX)`; filtered UNIQUE `(ApplicationID, ProgramVersionHookID) WHERE IsCurrent = 1 AND ProgramVersionHookID IS NOT NULL` |
| `StaffTask` | `ID`, `ApplicationID` FK, `SubjectID` FK, `TaskGraphTaskID UNIQUEIDENTIFIER` UNIQUE (the waiting Human step), `Name NVARCHAR(255)`, `Instructions NVARCHAR(MAX) NULL`, `DueAt NULL`, `Status` default `'Open'` CHECK `('Open','Done','Rejected','Withdrawn')`, `CompletedByUserID` FK NULL, `CompletedAt`, `Note NVARCHAR(MAX) NULL` — the Credentialing human-task provider's record (Task 8) |
| `ProgramVersion` + | `DecisionMode NVARCHAR(20)` default `'Passive Window'` CHECK `('Passive Window','Panel Vote')`; `AIPreReviewOnSubmit BIT` default 1 |
| `Application` + | `Kind NVARCHAR(30)` default `'Initial'` CHECK `('Initial','Renewal','Monitoring Report','Interim Report','Substantive Change')`; `UPDATE … SET Kind = 'Renewal' WHERE IsRenewal = 1`; drop and re-add `CK_Application_Status` with `'Site Visit','Team Report','Response to Report'` added; drop and recreate `UQ_Application_OneLive` on `(SubjectID, ProgramVersionID, CycleID, Kind)` with the same filter plus `AND Kind IN ('Initial','Renewal')` (follow-up kinds may run several at once, Task 25) |
| Backfill | `INSERT ProgramVersionStage` `'Screening'` for every version with `RequiresScreening = 1`, `'Executive Sign-Off'` for `RequiresExecutiveApproval = 1` |

- [ ] **Step 1: Write the failing checks** in `cred-schema.checks.ts`: `stage plan tables exist with their constraints` (inserting `ProgramVersionHook` with `HookPoint='Gate'`, `StageCode=NULL` fails; `IsBlocking=1` on `On Enter` fails), `application kind defaults to Initial and renewals backfill to Renewal`, `a monitoring report can be live beside a renewal on the same version and cycle`, `two monitoring reports can be live at once`, `a hook on Draft or a terminal stage is refused`, `a Gate hook without TimeoutHours is refused`, `every version's stage rows match its RequiresScreening and RequiresExecutiveApproval`, `deleting a Draft version with stage and hook rows succeeds`, `a renewal Draft is created with Kind Renewal`; `cred-isolation`: `staff-b reads no org A stage, hook, run, check or staff task; applicant, reviewer and committee roles read none of them`.
- [ ] **Step 2: Run** `CRD-01 - Schema` → FAIL (tables missing).
- [ ] **Step 3: Write the migration; run migrate and codegen; add entity names.**
- [ ] **Step 4: Run** `CRD-01 - Schema` → PASS; `corepack pnpm run build:packages` → green; `sqlcmd -Q "SELECT StageCode, COUNT(*) FROM __mj_BizAppsCredentialing.ProgramVersionStage GROUP BY StageCode"` equals the boolean counts.
- [ ] **Step 5: Commit** — `feat: add the stage plan, application kinds, hooks and checks schema`.

### Task 3: Stage plan rules

**Files:**
- Create: `packages/Core/src/rules/StagePlanRules.ts`, `packages/Core/src/rules/__tests__/StagePlanRules.test.ts`
- Modify: `packages/Core/src/rules/ApplicationLifecycleRules.ts` and its test; `packages/Core/src/index.ts`

**Interfaces:**
- Produces:
```ts
export type OptionalStage = 'Screening' | 'Site Visit' | 'Team Report' | 'Response to Report' | 'Executive Sign-Off';
export type DecisionMode = 'Passive Window' | 'Panel Vote';
export type ApplicationKind = mjBizAppsCredentialingApplicationEntity['Kind'];
export interface StagePlan { Enabled: ReadonlySet<OptionalStage>; ResponseWindowDays: number | null; DecisionMode: DecisionMode; AIPreReviewOnSubmit: boolean; }
export class StagePlanRules {
    static FromRows(rows: readonly { StageCode: OptionalStage; WindowDays: number | null }[], version: { DecisionMode: DecisionMode; AIPreReviewOnSubmit: boolean }): StagePlan;
    static Validate(plan: StagePlan): RuleResult;
    static ForwardPath(plan: StagePlan, kind: ApplicationKind, followUpRequiresCommittee: boolean): readonly ApplicationStatus[];
    static Next(from: ApplicationStatus, plan: StagePlan, kind: ApplicationKind, followUpRequiresCommittee: boolean): ApplicationStatus | null;
    static Legacy(plan: StagePlan): { RequiresScreening: boolean; RequiresExecutiveApproval: boolean };
}
```
- `ApplicationLifecycleRules.CanTransition(from, to, actor, plan: StagePlan, kind: ApplicationKind, followUpRequiresCommittee: boolean): RuleResult` (replaces the boolean bag; operations keep calling it with their actor).
- `ApplicationLifecycleRules.IsLegalEdge(from: ApplicationStatus, to: ApplicationStatus, plan: StagePlan, kind: ApplicationKind, followUpRequiresCommittee: boolean): boolean` — actor-free, for the entity: `to === Next(from)`, `Draft → Submitted`, `In Review ⇄ Info Requested`, any non-terminal stage → `Withdrawn`, `Decided → Closed`.
- `ApplicationLifecycleRules.CanStart(existing: readonly { Status: ApplicationStatus; IsHistorical: boolean; Kind: ApplicationKind }[], versionStatus, programSubjectType, subjectType, kind: ApplicationKind): RuleResult` — only a live `Initial`/`Renewal` blocks another `Initial`/`Renewal`; follow-up kinds never block and are never blocked.

- [ ] **Step 1: Write the failing tests:**

```ts
it('walks the full organization path in catalogue order', () => {
    const plan = planWith(['Screening', 'Site Visit', 'Team Report', 'Response to Report', 'Executive Sign-Off']);
    expect(StagePlanRules.ForwardPath(plan, 'Initial', false)).toEqual(
        ['Draft', 'Submitted', 'Screening', 'In Review', 'Site Visit', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed']);
});
it('skips disabled stages', () => {
    expect(StagePlanRules.Next('In Review', planWith([]), 'Initial', false)).toBe('Committee');
});
it('refuses a response stage without a team report', () => {
    expect(StagePlanRules.Validate(planWith(['Response to Report']))).toEqual(
        { Allowed: false, Reason: 'Response to Report needs the Team Report stage.' });
});
it('requires a response window when the response stage is on', () => {
    expect(StagePlanRules.Validate({ ...planWith(['Team Report', 'Response to Report']), ResponseWindowDays: null })).toEqual(
        { Allowed: false, Reason: 'Give the number of days the applicant has to respond to the report.' });
});
it('routes follow-up kinds from In Review straight to Decided', () => {
    expect(StagePlanRules.Next('In Review', planWith(['Executive Sign-Off']), 'Monitoring Report', false)).toBe('Decided');
    expect(StagePlanRules.Next('In Review', planWith(['Executive Sign-Off']), 'Monitoring Report', true)).toBe('Committee');
});
it('keeps the legacy booleans equal to the plan', () => {
    expect(StagePlanRules.Legacy(planWith(['Screening']))).toEqual({ RequiresScreening: true, RequiresExecutiveApproval: false });
});
```
In `ApplicationLifecycleRules.test.ts`, port every existing case to `planWith(...)` (screening on/off, exec on/off produce the same answers as today) and add: `staff moves In Review → Site Visit only when Site Visit is enabled`, `In Review → Committee is refused when Site Visit is enabled`, `Info Requested returns only to In Review`, `the System actor still only moves Committee → Executive Sign-Off`, `IsLegalEdge admits Executive Sign-Off → Decided and every live stage → Withdrawn`, `IsLegalEdge refuses In Review → Committee when Site Visit is on`, `CanStart lets a Monitoring Report start beside an open Renewal and refuses a second Initial`.

- [ ] **Step 2: Run** `corepack pnpm --filter @mj-biz-apps/credentialing-core exec vitest run src/rules/__tests__/StagePlanRules.test.ts src/rules/__tests__/ApplicationLifecycleRules.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `ForwardPath` filters the catalogue `Draft, Submitted, Screening, In Review, Site Visit, Team Report, Response to Report, Committee, Executive Sign-Off, Decided, Closed` by `Enabled`; follow-up kinds drop everything after `In Review` up to `Decided` unless `followUpRequiresCommittee`. `CanTransition` allows `to === Next(from)` for Staff (except `Draft → Submitted`, Applicant only), `In Review ⇄ Info Requested` for Staff, and the existing System edge. Withdrawal rules are unchanged.
- [ ] **Step 4: Run the tests** → PASS; `corepack pnpm --filter @mj-biz-apps/credentialing-core run build` → compile errors at every caller (fixed in Task 4).
- [ ] **Step 5: Commit** — `feat: stage plan rules replace the screening and executive toggles`.

### Task 4: Transitions read the stage plan

**Files:**
- Create: `packages/CoreEntitiesServer/src/stages/StagePlanLoader.ts`, `packages/CoreEntitiesServer/src/__tests__/StagePlanLoader.test.ts`
- Create: `packages/IntegrationTests/src/checks/cred-stage-plan.checks.ts`, `metadata-tests/tests/.CRD-35-stage-plan.json`
- Modify: every caller found by `grep -rln "RequiresScreening\|RequiresExecutiveApproval\|CanTransition" packages/*/src` outside `generated/` and tests — at minimum `AdvanceApplicationServerOperation.ts` (drop `ADVANCE_TARGETS_BY_FROM`, use `StagePlanRules.Next`), `committee/CommitteeWindow.ts`, `decisions/DecisionSupport.ts`, `SendToExecutiveServerOperation.ts`, `CloseApplicationServerOperation.ts`, `SubmitApplicationServerOperation.ts`, `CloneVersionToDraftServerOperation.ts` (copies stage and hook rows), `ProgramVersionEntityServer.ts` and `ProgramVersionStage`/`ProgramVersionHook` entity servers (Draft-only writes via `AuthoringLock`, as sections/standards), `Core/src/rules/VersionLifecycleRules.ts` (activation runs `StagePlanRules.Validate`), `ApplicationEntityServer.ts` (on an **update** whose `Status` changed and `IsHistorical = 0`, `ValidateAsync` loads the plan and refuses an edge `ApplicationLifecycleRules.IsLegalEdge` refuses with "An application cannot move from <from> to <to>."; inserts — Drafts, imports — are not checked; who may make a move stays in the operations, which already own the only write path through `ApplicantRow`/`OperationWrite`), `InviteApplicantServerOperation.ts` and every other `CanStart` caller (pass `Kind`)

**Interfaces:**
- Produces `StagePlanLoader.ForVersion(versionID: string, provider: IMetadataProvider, user: UserInfo): Promise<StagePlan>` and `StagePlanLoader.ForApplication(app: { ProgramVersionID: string }, provider, user): Promise<StagePlan>` (reads as `SystemUser.Get(purpose)`; inside an operation uses the operation's provider so it sees its own writes).
- Consumes `StagePlanRules` (Task 3).

- [ ] **Step 1: Write the failing checks** (`cred-stage-plan`, `CRD-35 - Stage plan`): `an application on a version with Site Visit enabled cannot go from In Review to Committee`, `it goes In Review → Site Visit → Committee when only Site Visit is enabled`, `activation refuses Response to Report without Team Report with the rule's sentence`, `cloning a version copies its stage and hook rows`, `editing a Draft clone's plan leaves an application on the Active version on its old path`, `stage rows refuse writes on an Active version`, `an entity save inside OperationWrite that sets an illegal edge is refused by the entity`, `signing still moves Executive Sign-Off → Decided`, `withdrawal from every live stage still works`, `importing historical Decided applications still works`, `the docket and pipeline still list screening-off versions exactly as before`.
- [ ] **Step 2: Build and run** `CRD-35 - Stage plan` → FAIL.
- [ ] **Step 3: Implement the loader and rewire every caller.** Each stage change still writes `ApplicationStageChange` through `RecordStageChange`; `StageEnteredAt` and `CommitteeWindowClosesAt` are set as today.
- [ ] **Step 4: Run** `CRD-35`, then the full server suite `CRD-04`, `CRD-14`, `CRD-26` (Docket), `CRD-27`/`CRD-28` (Decisions/Issuance), `CRD-29` (Renewal) → all PASS (no behaviour change for existing versions).
- [ ] **Step 5: Commit** — `feat: every transition follows the version's stage plan`.

### Task 5: Stages editor in Program Studio

**Files:**
- Create: `packages/Core/src/operations/SaveStagePlanOperation.ts`, `packages/CoreEntitiesServer/src/operations/SaveStagePlanServerOperation.ts`
- Create: `packages/Angular/src/lib/staff/program-studio/stage-plan.component.{ts,html,scss}`, `.../__tests__/stage-plan.test.ts`
- Modify: `version-settings.component.*` (replace the two toggles with the new component), `studio-data.ts`, `studio-messages.ts`, `packages/Core/src/rules/VersionSettingsRules.ts` (`WorkflowToggleFields` gains `DecisionMode` and `AIPreReviewOnSubmit`, so they are Draft-only like the toggles they replace) and its test
- Modify: `cred-stage-plan.checks.ts`

**Interfaces:**
- `SaveStagePlanInput { ProgramVersionID: string; Stages: { StageCode: OptionalStage; WindowDays: number | null }[]; DecisionMode: DecisionMode; AIPreReviewOnSubmit: boolean }` → `SaveStagePlanOutput { Plan: StagePlanDto }` where `StagePlanDto = { Stages: { StageCode: OptionalStage; WindowDays: number | null }[]; DecisionMode: DecisionMode; AIPreReviewOnSubmit: boolean }`. Staff of the version's organization, Draft only; writes stage rows (insert/delete to match), the two version columns, and the legacy booleans from `StagePlanRules.Legacy`; refuses `StagePlanRules.Validate` failures.
- UI model: `StagePlanModel.Toggle(stage: OptionalStage): StagePlanModel`, `StagePlanModel.Errors(): string[]` (pure, in `stage-plan.component.ts` beside the component, mirroring `version-settings` model style).

- [ ] **Step 1: Failing tests** — vitest: `toggling Response to Report on turns Team Report on`, `turning Team Report off turns Response to Report off`, `a response window is required while Response to Report is on`; check: `SaveStagePlan writes rows and the legacy booleans`, `SaveStagePlan on an Active version is refused with "Only a draft version can be changed."` (the existing Draft-only sentence), `staff-b cannot save org A's plan (Record not found.)`, `a direct save of DecisionMode on an Active version is refused by VersionSettingsRules`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the operation and the component: a vertical list of the catalogue in order, required stages shown locked, optional stages as switches, the response window field under Response to Report, decision mode (`Panel Vote` disabled with "Install the panel-vote add-on to use this." until Task 33 registers a provider), and "Run the AI pre-review when an application is submitted".
- [ ] **Step 4: Run** → PASS. Restart Explorer; as `staff-a` open Program Studio on a Draft, enable Site Visit and Team Report, save, reload: the plan persists; `sqlcmd` shows the rows. Screenshot `t5-stage-plan.png`.
- [ ] **Step 5: Commit** — `feat: edit a draft version's stages in Program Studio`.

### Task 6: Automation principal and hook Actions

**Files:**
- Create: `packages/Actions/src/HookActionSupport.ts`, `GetHookContextAction.ts`, `RecordCheckResultAction.ts`, `PostObservationHookAction.ts`, `packages/Actions/src/__tests__/HookActionSupport.test.ts`
- Create: `packages/CoreEntitiesServer/src/hooks/HookRunAccess.ts`
- Create: `metadata/actions/.actions.json` (+ `.mj-sync.json`), add `actions`, `users`, `user-roles` to `metadata/.mj-sync.json` `directoryOrder`; `metadata/users/.users.json`, `metadata/user-roles/.user-roles.json`
- Modify: `metadata/roles/.roles.json` (`Credentialing Automation`), `metadata/entity-permissions/.entity-permissions.json`
- Modify: `packages/Actions/src/index.ts`, `packages/Actions/package.json` (deps on core, core-entities-server, `@memberjunction/actions`), `packages/Server/src/index.ts` (call `LoadBizAppsCredentialingActions()`)
- Create: `packages/IntegrationTests/src/checks/cred-hooks.checks.ts`, `metadata-tests/tests/.CRD-36-hooks.json`

**Interfaces:**
- `CREDENTIALING_AUTOMATION_ROLE = 'Credentialing Automation'` and `CREDENTIALING_AUTOMATION_USER_EMAIL = 'credentialing.automation@memberjunction.local'` in `OperationKeys.ts`.
- `HookRunAccess.RequireRunning(hookRunID: string, applicationID: string | null, provider: IMetadataProvider, user: UserInfo): Promise<HookRunEntity>` — refuses with `Record not found.` unless the caller holds `Credentialing Automation`, the run exists, is `Running` (a `Superseded` run is refused, so a late result from an earlier stage entry never lands), and names `applicationID` (null only for runs whose trigger has no application — On Issued / On Cycle Opened for imported or external credentials; those runs can call `Get Hook Context`, which then returns the credential's fields and no answers, but never `Record Check Result` or `Post Observation`, which refuse "This automation is not about an application.").
- Every write in these Actions runs as `SystemUser.Get(...)` after `HookRunAccess` has authorized the automation caller, inside `OperationWrite.Run` on the Action's provider, and takes `AuthoringLock.ForApplication` first (the same lock the stage operations hold), so a result, an override and a stage move never interleave.
- Actions (`@RegisterClass(BaseAction, '<Name>')`, names exactly as in spec §4.4), params:
  - `Credentialing: Get Hook Context` — in `HookRunID`; out `Context` (JSON of `HookContext { ApplicationID; SubjectID; SubjectName; SubjectType; ProgramName; ProgramType; VersionLabel; Kind; StageCode; Answers: { StandardCode: string; StandardText: string; ResponseText: string | null }[] }`).
  - `Credentialing: Record Check Result` — in `HookRunID`, `Result` (`Passed`|`Failed`|`Needs Review`), `Summary`, optional `EvidenceDocumentID`; marks prior current check of the hook not current, writes the new one with its `HookRunID`. It does **not** change the run's status: `Finish Hook Run` (Task 7) is the only writer of a run's final status, so an agent can record a result and then post observations in the same run.
  - `Credentialing: Post Observation` — in `HookRunID`, `StandardCode`, `ObservationType`, `Severity`, `Body`, optional `Excerpt`; writes through `ObservationWriter` as `AuthorType='Agent'`, `AgentName` = the hook's `Name`, `Lane='Internal'`.
- `Credentialing Automation` role grants: Read on nothing outside these Actions' own server reads (Actions read as `SystemUser` after `HookRunAccess`); `MJ: Actions` Read filtered to the Credentialing actions (the three above plus `Start Hooks` and `Finish Hook Run`) and to every Action named by a `ProgramVersionHook.ActionID` of an Active **or Retired** version (row filter over `vwProgramVersionHooks` joined to `vwProgramVersions` with `Status IN ('Active','Retired')`), so applications still running on a retired version keep their hooks; `MJ: AI Agents` / `MJ: AI Agent Runs` Read+Create for agent execution.

- [ ] **Step 1: Failing tests** — vitest `HookActionSupport.test.ts`: `ParseResult` accepts the three words and refuses others with "Result must be Passed, Failed or Needs Review."; checks in `cred-hooks`: `Record Check Result refuses a run that is not Running`, `refuses a run naming another application`, `refuses a caller without the automation role even with a valid run`, `refuses a Superseded run`, `writes the check and leaves the run Running`, `an agent can record a result and then post an observation in the same run`, `a run with no application can read its credential context but not record a check`, `Get Hook Context never contains a reviewer, committee or staff name or email` (scan with `ReviewerLabels.Scan`), `Post Observation lands Internal and proposed with the hook's name`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; push metadata (`corepack pnpm exec mj sync push --dir=metadata --ci`).
- [ ] **Step 4: Spike — who the agent runs as.** Create a scratch Flow agent (one Action step calling `Credentialing: Record Check Result`) in the dev DB, run it with `new AgentRunner().RunAgent({ agent, contextUser: automationUser, ... })` from a check, and assert the `ActionExecutionLog.UserID` of the step equals the automation user. Record the outcome in `docs/automation.md` (created in Task 11) — if the step runs as another user, stop and adjust `HookRunAccess` before continuing.
- [ ] **Step 5: Run** `CRD-36 - Hooks` → PASS; extend `cred-isolation` with `the automation user reads no Credentialing entity through RunView` → PASS.
- [ ] **Step 6: Commit** — `feat: hook actions bound to a live hook run, run as the automation principal`.

### Task 7: Hooks as durable task graphs

**Files:**
- Create: `packages/Core/src/rules/HookRules.ts` + test
- Create: `packages/CoreEntitiesServer/src/hooks/HookGraphs.ts` (builds and submits the graph), `HookRuns.ts` (writes runs), `packages/CoreEntitiesServer/src/__tests__/HookGraphs.test.ts`
- Create: `packages/Actions/src/StartHooksAction.ts`, `FinishHookRunAction.ts` + tests
- Create: `metadata/entity-actions/.entity-actions.json` (+ `.mj-sync.json`, entity `MJ: Entity Actions`; add `entity-actions` to `directoryOrder` after `actions`): four bindings to `Credentialing: Start Hooks`, each `RunMode = 'Durable'`, `InvocationType` `AfterCreate`/`AfterUpdate`, an Action Filter, and `Entity Field 'ID'` params only (durable payloads strip whole-record params):
  - `Application Stage Changes` · AfterCreate · `Point = 'On Enter'`
  - `Decisions` · AfterUpdate · `DidFieldChangeToValue('Status', 'Signed')` · `On Signed`
  - `Credentials` · AfterCreate · Action Filter `NewValues.IssuingSource === 'Application'` · `On Issued` (imported and externally recorded credentials fire nothing)
  - `Cycles` · AfterUpdate · `DidFieldChangeToValue('Status', 'Open')` · `On Cycle Opened`
- Modify: `metadata/actions/.actions.json` (the two internal actions), `cred-hooks.checks.ts`

**Interfaces:**
- `type HookPoint = mjBizAppsCredentialingProgramVersionHookEntity['HookPoint']` (exported from `HookRules.ts`).
- `HookRules.ForTrigger(hooks: readonly HookSpec[], trigger: HookTrigger): HookSpec[]` where `HookSpec = { ID: string; Name: string; StageCode: ApplicationStatus | null; HookPoint: HookPoint; TargetKind: 'Action' | 'Agent'; TargetID: string; IsBlocking: boolean; TimeoutHours: number | null; OnFailure: 'Hold' | 'Pass With Flag' | 'Fail'; Sequence: number }` and `HookTrigger = { Point: 'On Enter'; Stage: ApplicationStatus } | { Point: 'On Signed' | 'On Issued' | 'On Cycle Opened' }`. `Gate` hooks fire on entering their stage.
- `HookRules.FailureCheck(onFailure, error: string): { Result: 'Passed' | 'Failed' | 'Needs Review'; Summary: string }` — `Hold` → `Needs Review` / "The automation could not finish: <error>", `Pass With Flag` → `Passed` / "The automation could not finish, so this passed with a flag: <error>", `Fail` → `Failed` / "The automation could not finish: <error>".
- `HookGraphs.BuildSpec(hook: HookSpec, run: { HookRunID: string; ApplicationID: string | null; SubjectID: string; StageCode: string | null }): TaskGraphSpec` — two-or-three nodes: the target (`TaskNode.Action` or `TaskNode.Agent`, `policy.timeoutSeconds = TimeoutHours * 3600` when set, input `{ HookRunID, ApplicationID, SubjectID, StageCode }`), then `Credentialing: Finish Hook Run` with `Outcome: 'Complete'` on the success edge and `Outcome: 'Failed'` + the failed step's error on the failure edge; `failureSemantics: 'edges'`, `durable: true`, `continuation: 'none'`, `workflowName: 'Credentialing hook run <HookRunID>'` (the hook's name goes in `reasoning`). MJ persists `policy.timeoutSeconds` but its dispatcher does not enforce it (`TaskGraphService.ts`), so a target that never finishes is ended by `EndHookRun` or restarted by `RunStageHooks`; `docs/automation.md` records this engine limit.
- `HookGraphs.Submit(spec, principal: UserInfo, provider): Promise<{ ParentTaskID: string }>` via `GetTaskGraphSubmitter()`; a null submitter refuses "This server has no workflow dispatcher, so automations cannot run." (never runs inline).
- Action `Credentialing: Start Hooks` — in `TriggerEntity` (static), `RecordID` (entity field `ID`), `Point` (static). A durable entity action runs with the **saving** user's context (the applicant for a submission, staff, the signer, the system user), so the Action ignores that user: it reads and writes Credentialing rows as `SystemUser.Get('Starting stage automations')` (the principal every background writer in this repo uses — `SweepClaims`, `CommitteeWindow`, `CollaborationSync`), and submits graphs with the `Credentialing Automation` user (looked up by `CREDENTIALING_AUTOMATION_USER_EMAIL`) as the submit principal, so the customer's target runs as that narrow user. The automation user itself is never granted Credentialing entities; the hook Actions it calls authorize it with `HookRunAccess` and then write as the system user too. Per matching hook: (1) in one `OperationWrite.Run` transaction, marks any earlier `Running` run of the same hook and application `Superseded` ("Superseded by a later stage entry.") and its checks not current, and inserts the `HookRun` with `ParentTaskID` NULL; (2) after that commit, submits the graph with `HookGraphs.Submit` and stores `ParentTaskID`. If (2) throws, the Action throws, MJ's durable dispatch retries it, and the replay finds the run with `ParentTaskID` NULL and submits it then — so a crash between the two steps never strands a run. A replay that finds `ParentTaskID` set does nothing. A refusal at submit (validation, an inactive target) is not thrown: the run ends `Failed` with the refusal as its `Note`, and for a Gate hook `HookRules.FailureCheck` is written — both in the same transaction.
- `RunStageHooks { ApplicationID }` (staff of the organization): runs the same idempotent Start Hooks body for the application's latest stage change, so a stage whose durable Start Hooks never managed to write its runs (automation user missing, lock timeouts, a long outage) can be started again; the checks panel offers it whenever a blocking gate of the current stage has no `HookRun` for the current stage entry.
- Correlation: `HookGraphs.BuildSpec` names every graph `Credentialing hook run <HookRunID>`. Before (re)submitting a run whose `ParentTaskID` is NULL, Start Hooks looks for a parent `MJ: Tasks` row carrying that name (Step 1 records which column holds a submitted graph's workflow name); if found, it stores that ID instead of submitting again, so a crash between a successful submit and storing `ParentTaskID` never runs the customer's target twice.
- Cancelling: superseding a run calls `TaskGraph.Cancel` on the superseded run's `ParentTaskID` after Start Hooks' transaction commits. Withdrawing or closing an application never calls out from its own transaction: a durable `MJ: Entity Actions` binding on `Applications` · AfterUpdate · `DidFieldChangeToValue('Status', 'Withdrawn') || DidFieldChangeToValue('Status', 'Closed')` runs `Credentialing: Clean Up After Withdrawal` (in `ApplicationID`) after commit, which cancels every `Running` run's graph and ends those runs `Superseded`, and (Task 33) voids an open panel vote; MJ retries it, and a rolled-back withdrawal fires nothing; `HookRunAccess` already refuses them, so a cancelled agent that keeps going for a moment can no longer write.
- `HookRuns.EndStuck(hookRunID: string, reason: string, staff: UserInfo)` behind operation `EndHookRun { HookRunID; Reason }` (staff of the organization): cancels the graph (`TaskGraph.Cancel`), ends the run `Failed` with the reason, writes `FailureCheck('Hold', reason)` for a Gate hook — so any stuck gate reaches the override path.
- Action `Credentialing: Finish Hook Run` — in `HookRunID`, `Outcome`, optional `Error`; the **only** writer of a run's final status; a run already `Superseded` or final is left alone (idempotent). `Complete`: for a Gate hook with no current check from this run writes `Needs Review` "The automation finished without recording a result." `Failed`: the run is `Failed` with the error as `Note`; for a Gate hook, if this run already recorded a check, the check stands and the note says so; otherwise `HookRules.FailureCheck`.

- [ ] **Step 1: Failing tests** — vitest: `BuildSpec puts the target before Finish Hook Run on both edges`, `BuildSpec sets timeoutSeconds from TimeoutHours`, `FailureCheck maps each OnFailure`, `Start Hooks on a replayed trigger writes no second run`, `a replay of a run with no ParentTaskID submits it`. Checks: `entering In Review on a version with an On Enter Action hook writes one HookRun and its graph completes it`, `re-entering In Review after Info Requested writes a second run`, `signing writes On Signed runs; issuing writes On Issued runs; opening a cycle writes On Cycle Opened runs`, `a stage change rolled back inside its operation fires no hook` (Review Focus 3), `an Action made inactive after activation ends the run Failed with the submit refusal and a gate holds Needs Review` (a referenced Action cannot be deleted: `ProgramVersionHook.ActionID` is a foreign key), `Submit throwing once after the HookRun insert is resubmitted by the durable retry, exactly once`, `an applicant's submission fires its Submitted hooks and the graph's ContextUser is the automation user`, `importing credentials and recording an external credential write no HookRun`, `a late Record Check Result from a superseded run is refused and the gate waits for the new run`, `EndHookRun turns a stuck gate into Needs Review that staff can override`, `when Start Hooks fails on every attempt (fixture), RunStageHooks writes the runs and the gate can then be passed or overridden`, `a crash after Submit but before storing ParentTaskID adopts the existing graph instead of submitting a second`, `superseding a run and withdrawing an application cancel their graphs`, `an Agent node past its timeout ends Failed and applies OnFailure`, `a hook failure never blocks a non-gate stage`, `restarting MJAPI between the stage change and the graph submission still runs the hook once` (durable dispatch).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** No sweep step, no polling: the graph's last node completes the run.
- [ ] **Step 4: Run** unit and `CRD-36` → PASS; rerun `CRD-26..29` → PASS; `sqlcmd` shows `MJ: Entity Actions` rows with `RunMode = 'Durable'` and one `__mj.Task` parent per `HookRun.ParentTaskID`.
- [ ] **Step 5: Commit** — `feat: stage, signing, issuing and cycle hooks run as durable workflows`.

### Task 8: Gates, overrides and the Credentialing human-task provider

**Files:**
- Create: `packages/Core/src/rules/GateRules.ts` + test
- Create: `OverrideCheckOperation.ts` / `OverrideCheckServerOperation.ts`
- Modify: `AdvanceApplicationServerOperation.ts`, `committee/CommitteeWindow.ts` (Committee gates), `GetApplicationDetailOperation.ts`/server (adds `Checks`, `HookRuns`, `StaffTasks`). There are no Draft gates (Task 2 refuses Draft hooks); pre-submission eligibility is Forms intake (Phase 4) and `Before Submission` assessments (Task 36). The applicant surfaces get nothing from this task.
- Modify: `cred-hooks.checks.ts`
- Create: `packages/CoreEntitiesServer/src/hooks/CredentialingHumanTaskProvider.ts` + test; `CompleteStaffTaskOperation.ts` (+ server); `packages/Actions/src/SignalStaffTaskAction.ts`; a durable `MJ: Entity Actions` binding on `Staff Tasks` · AfterUpdate · `DidFieldChange('Status') && (NewValues.Status === 'Done' || NewValues.Status === 'Rejected')` → `Credentialing: Signal Staff Task`

**Interfaces:**
- `@RegisterClass(BaseHumanTaskProvider, 'Credentialing') class CredentialingHumanTaskProvider` — `RaiseTask(ctx)`: requires `ctx.ProviderConfiguration.ApplicationID` naming an application that exists (else `permanent-failure` "A Credentialing step needs the application it is about."); writes a `StaffTask` (`TaskGraphTaskID = ctx.TaskID`, `Name`, `Instructions`, `DueAt`) and returns `{ Outcome: 'raised', ExternalReference: staffTask.ID }`; a duplicate raise for the same `TaskID` returns the existing row. `WithdrawTask(ctx)` sets `Status = 'Withdrawn'`.
- `CompleteStaffTaskInput { StaffTaskID; Outcome: 'Done' | 'Rejected'; Note: string | null }` — staff of the organization; writes the row (`Status`, `CompletedByUserID`, `Note`) and nothing else; refuses a task that is not `Open` ("This task is already finished."). The durable binding then runs `Credentialing: Signal Staff Task` (in `StaffTaskID`), which calls `TaskGraphWaitingSteps.CompleteWaitingStep({ TaskID: row.TaskGraphTaskID, Status: Done ? 'Complete' : 'Failed', Payload: { Note }, CompletedByUserID, ErrorMessage })` as the system user. Because the binding is durable and tied to the transaction, a crash after commit still signals; a repeat signal for a step already completed with the same status comes back in `Refused` and the Action treats only that case as success (the refusal reason names an already-completed step and the step's status matches); any other refusal — a cancelled graph, a step in another state — fails the Action so MJ's durable retry and its error log surface it, and the staff task gets a `Note` "The workflow did not accept this answer: <reason>."
- `GateRules.CanLeave(stage: ApplicationStatus, gates: readonly { ID: string; Name: string; LatestRunID: string | null }[], checks: readonly { ProgramVersionHookID: string; HookRunID: string | null; Result: 'Passed' | 'Failed' | 'Needs Review'; OverriddenAt: Date | null }[]): RuleResult` — a check counts only when its `HookRunID` is the gate's latest run for this stage entry (`LatestRunID`, from the `HookRun` whose `TriggerKey` is the application's latest stage change into `stage`) — refusal `"<Name>" has not passed. Open the application's checks to see why.` (first failing gate, in `Sequence` order); a missing check refuses `"<Name>" is still running.`
- `OverrideCheckInput { ApplicationCheckID: string; Reason: string }` → `{ OverriddenAt: string }`; staff of the organization; reason required ("Give the reason for overriding this check."); a `Passed` check cannot be overridden ("This check has already passed."); a check that is no longer current refuses `STALE_RECORD_REASON`; runs under `AuthoringLock.ForApplication`.
- Detail DTO additions: `StaffTasks: { ID; Name; Instructions; DueAt; Status }[]`, `Checks: { ID; Name; StageCode; Result; Summary; RecordedAt; OverriddenAt; OverrideReason }[]`, `HookRuns: { ID; HookName; Status; StartedAt; FinishedAt; Note }[]` (Staff audience only).

- [ ] **Step 1: Failing tests** — `GateRules`: `no gates → allowed`, `a Needs Review check refuses with its name`, `an overridden Failed check allows`, `a missing check says still running`; checks: `Advance from In Review refuses while an In Review gate is Needs Review`, `after OverrideCheck it advances and the stage change note carries the override reason`, `a Passed check from the previous In Review entry does not pass the gate after Info Requested → In Review`, `an override racing a Record Check Result: one wins, the other refuses with the stale-record sentence`, `the committee window does not advance past a Committee gate that has not passed`, `the applicant's GetApplicationWorkspace contains no check, hook run or staff task`, `a customer workflow's Credentialing Human step appears as an open staff task and completing it releases the workflow's next step`, `completing a staff task whose signal fails once still releases the workflow` (Signal Staff Task throws on its first attempt in a fixture), `an unregistered provider key is refused at submit (MJ behaviour) and the Credentialing key is accepted`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat: blocking gates, staff overrides and Credentialing person steps in workflows`.

### Task 9: Hook bindings and run status in the UI

**Files:**
- Create: `SaveHookOperation.ts`, `DeleteHookOperation.ts`, `ListHookTargetsOperation.ts` (+ servers)
- Create: `packages/Angular/src/lib/staff/program-studio/hooks.component.{ts,html,scss}` + test; `packages/Angular/src/lib/staff/pipeline/checks-panel.component.{ts,html,scss}` + `checks-panel.model.ts` + test
- Modify: `stage-plan.component.html` (hooks listed under each stage), pipeline detail template

**Interfaces:**
- `SaveHookInput { ProgramVersionID; HookID: string | null; Name; StageCode: ApplicationStatus | null; HookPoint: HookPoint; TargetKind: 'Action' | 'Agent'; TargetID: string; IsBlocking: boolean; TimeoutHours: number | null; OnFailure: 'Hold' | 'Pass With Flag' | 'Fail'; Sequence: number }` → `{ HookID: string }`; Draft only; refuses a target that is not Active.
- `ListHookTargetsOutput { Actions: { ID; Name; Description }[]; Agents: { ID; Name; Description; IsFlow: boolean }[] }` — active Actions and agents, excluding Credentialing's own hook Actions.
- `ChecksPanelModel.Rows(checks, runs): { Label: string; State: 'ok' | 'warn' | 'bad' | 'running'; Detail: string; CanOverride: boolean }[]` (pure).

- [ ] **Step 1: Failing tests** — component model tests for row states and labels; check: `SaveHook refuses a Gate hook without a stage with "Choose the stage this check guards."`, `SaveHook refuses a Gate hook without a time limit with "Give this check a time limit so the stage can never be stuck."`, `the stage picker offers no Draft or terminal stage`, `ListHookTargets omits the Credentialing hook Actions`.
- [ ] **Step 2–4: Run → FAIL, implement, run → PASS.** Explorer walk: bind a Gate hook on In Review to the scratch Flow agent from Task 6, activate, advance an application to In Review as `staff-a`, watch the checks panel go Running → Passed; override a Needs Review check. Screenshots `t9-hooks-editor.png`, `t9-checks-panel.png`; `sqlcmd` the `HookRun` and `ApplicationCheck` rows.
- [ ] **Step 5: Commit** — `feat: bind automations to stages and watch their checks`.

### Task 10: Built-in AI pre-review follows the version

**Files:**
- Modify: `packages/CoreEntitiesServer/src/review/ReviewSubmission.ts`, `packages/CoreEntitiesServer/src/__tests__/ReviewRunQueue.test.ts` (or a new `ReviewSubmission.test.ts`)

**Interfaces:** Consumes `StagePlanLoader.ForApplication` (Task 4).

- [ ] **Step 1: Failing test** — `a submission on a version with AIPreReviewOnSubmit off queues no submission run`; `on queues exactly one (unchanged)`.
- [ ] **Step 2–4:** run → FAIL; read the plan in the subscriber and return early when off; run → PASS; `CRD-22 - Review run` → PASS.
- [ ] **Step 5: Commit** — `feat: a version can turn off the AI pre-review on submission`.

### Task 11: Automation guide and phase verification

**Files:**
- Create: `docs/automation.md` (stage plan, hook points, the three Actions with params, the principal, gates and overrides, IDs-only payloads, the `ApplicationStageChange`/`CredentialStatusChange` EntityEvent recipe with a `WorkflowSpec` example filtered on `NewValues.ToStatus === 'Committee'`, the principal spike result from Task 6, `EndHookRun` and overrides as the way out of a stuck gate, and the engine limit that keeps the lifecycle itself off the task graph for now: the dispatcher reloads every active graph each pass)
- Create: `docs/verification/c1-2026-11.md`; Modify: `docs/regression_suite.md` (new section "Stages and automations"), `docs/dev-instance.md` (bundles `CRD-35`, `CRD-36`), `.changeset/c1-stage-plan-and-hooks.md`

- [ ] **Step 1:** Write a check `an EntityEvent workflow on Application Stage Changes fires once per stage change` in `cred-hooks` (save a `WorkflowSpec` with `Workflow.Save`, advance an application, assert one agent run) → run → record PASS or the exact failure in the guide.
- [ ] **Step 2:** Full runtime verification per Global Constraints: every server bundle, `corepack pnpm run test:integration`, `corepack pnpm test`, `corepack pnpm run probe:isolation`, the regression section walked as `staff-a`, `staff-b`, `applicant-a`, `reviewer-a`.
- [ ] **Step 3: Commit** — `docs: automation guide and stage plan verification record`.

---

# Phase 2 — Collaboration team spaces (`feature/c2-collaboration`)

### Task 12: Add the Collaboration dependency

**Files:**
- Modify: `mj-app.json` (`"mj-bizapps-collaboration": { "version": ">=0.1.0 <1.0.0", "repository": "https://github.com/MemberJunction/bizapps-collaboration" }`), `mj.config.cjs` (`excludeSchemas` + `entityImportPackages` for `__mj_BizAppsCollaboration` → `@mj-biz-apps/collaboration-entities`), `packages/CoreEntitiesServer/package.json` and `packages/Angular/package.json` peers `@mj-biz-apps/collaboration-entities`, `-core-entities-server`, `-ng-widgets` `^0.1.0` (dev pins `0.1.0`)
- Modify: `docs/template-docs/linking-to-mj.md` / `docs/dev-instance.md` (clone `bizapps-collaboration` beside the others, `mj dev workspace` again, register `LoadBizAppsCollaborationServer` / client in the local MJ config — local-only, never committed to MJ)
- Modify: `manifest.test.ts`, `CLAUDE.md` rule 7 list of dependency schemas

- [ ] **Step 1: Failing test** — `manifest.test.ts`: `declares Collaboration >=0.1.0 <1.0.0`.
- [ ] **Step 2:** run → FAIL. **Step 3:** edit; clone and link; `corepack pnpm install` at the workspace parent; migrate Collaboration's schema into the dev DB (`mj app install` path documented in `dev-instance.md`); build. **Step 4:** run → PASS; MJAPI starts with Collaboration loaded (`logs/mjapi.log` shows its bootstrap).
- [ ] **Step 5: Commit** — `feat: depend on BizApps Collaboration`.

### Task 13: Space types and the server driver

**Files:**
- Create: `metadata/space-types/.space-types.json`, `.mj-sync.json` (`"entity": "MJ_BizApps_Collaboration: Space Types"`); add `space-types` to `metadata/.mj-sync.json` after `entity-permissions`
- Create: `packages/Core/src/rules/SpaceRules.ts` + test
- Create: `packages/CoreEntitiesServer/src/collaboration/CredentialingSpaceServerDriver.ts`, `packages/CoreEntitiesServer/src/__tests__/CredentialingSpaceServerDriver.test.ts`

**Interfaces:**
- `CREDENTIALING_SPACE_TYPES = { Application: 'credential-application', ReviewPanel: 'review-panel', SiteVisitTeam: 'site-visit-team', OralBoard: 'oral-board' } as const` in `packages/Core/src/rules/SpaceRules.ts`.
- `SpaceRules.CanChangeSeat(actingUserID: string, systemUserID: string): RuleResult` — refusal "Seats in credentialing spaces follow the application's assignments. Change the assignment in Credentialing."
- `SpaceRules.CanAddItem(entityName: string): RuleResult` — refuses any `MJ_BizApps_Credentialing:` entity: "Evidence stays in the application. Link to it from Credentialing instead."
- `@RegisterClass(BaseSpaceTypeServerDriver, 'CredentialingSpaceServerDriver') class CredentialingSpaceServerDriver` overriding `ValidateSpaceChange` (Create only by the system user, `SystemUser.Get(...)`: "Credentialing creates these spaces when an application is submitted."), `ValidateMemberChange`, `ValidateItemChange`, `ValidateAnchor` (application spaces anchor to `MJ_BizApps_Credentialing: Applications`; team types anchor to `Review Teams` once Task 18 exists, `review-panel` to `Applications` with role `review-panel`), `ResolveAnchorParent` (sealed types → the application's `credential-application` space ID).
- Space type rows: as spec §5 table; IDs fixed in the JSON; `Configuration` `{"Children":{"AllowedTypeCodes":["review-panel","site-visit-team","oral-board"]}}` on the application type, `{}` on the rest.

- [ ] **Step 1: Failing tests** — `SpaceRules` cases; driver tests with a fake context: `refuses a Create by anyone but the system user`, `refuses an Invite by a space owner who is not the system user`, `refuses adding a Credentialing evidence document as an item`, `resolves a review-panel anchor's parent to the application space`.
- [ ] **Step 2–4:** run → FAIL; implement; push metadata as a user holding "Configure Space Types" (documented in `dev-instance.md`); run → PASS; `sqlcmd` shows four `SpaceType` rows with `ServerDriverClass = 'CredentialingSpaceServerDriver'`.
- [ ] **Step 5: Commit** — `feat: credentialing space types and their server driver`.

### Task 14: Roster reconciliation

**Files:**
- Create: `packages/Core/src/rules/RosterRules.ts` + test
- Create: `packages/CoreEntitiesServer/src/collaboration/CollaborationSync.ts`, `CollaborationSyncData.ts`, `DatabaseCollaborationSyncData.ts`, `packages/CoreEntitiesServer/src/__tests__/CollaborationSync.test.ts`
- Create: `packages/Actions/src/ReconcileTeamSpacesAction.ts` (`Credentialing: Reconcile Team Spaces`, in `ApplicationID`) and `ReconcileOrganizationTeamSpacesAction.ts` (`Credentialing: Reconcile Organization Team Spaces`, in `AccreditingOrganizationID`; reconciles each live application past Draft of that organization)
- Modify: `metadata/entity-actions/.entity-actions.json` — durable (`RunMode = 'Durable'`) bindings to that Action on `Applications` (AfterUpdate, `DidFieldChange('Status')`), `Review Assignments` (AfterCreate, AfterUpdate), `Organization Memberships` (AfterCreate, AfterUpdate, AfterDelete → the organization Action, param `Entity Field 'AccreditingOrganizationID'`, which a durable payload keeps because it is a field value, not the record) and, from Task 19, `Review Teams`; `metadata/record-processes/` — a scheduled Record Process `Credentialing: Repair Team Spaces` (nightly, over live applications past Draft) that calls the same Action
- Create: `packages/IntegrationTests/src/checks/cred-collaboration.checks.ts`, `metadata-tests/tests/.CRD-37-collaboration.json`

**Interfaces:**
- `RosterRules.DesiredSeats(input: RosterInput): DesiredSeat[]`; `RosterInput = { ApplicationStatus: ApplicationStatus; StaffUserIDs: readonly string[]; Reviewers: readonly { UserID: string; Status: 'Assigned' | 'In Progress' | 'Complete' | 'Withdrawn' }[]; ConflictedUserIDs: ReadonlySet<string> }`; `DesiredSeat = { SpaceKey: 'application' | 'review-panel'; UserID: string; RoleCode: 'member' }`. (Task 19 adds teams and their sub-spaces.) Applicant contacts are never input; conflicted users are dropped; withdrawn reviewers dropped; no space before `Submitted`.
- `RosterRules.Diff(desired: readonly DesiredSeat[], current: readonly { SpaceKey: string; UserID: string; Status: 'Active' | 'Invited' | 'Removed'; SyncSource: string | null }[]): { Add: DesiredSeat[]; Remove: { SpaceKey: string; UserID: string }[] }` — removes only `SyncSource = 'credentialing'` seats.
- `CollaborationSync.ReconcileApplication(applicationID: string): Promise<void>` (as the system user — the same principal `CreateCommittee` writes Committees rows as — inside one `OperationWrite.Run` holding `AuthoringLock.ForApplication` from the roster read through the last seat write, so two reconciles of one application never interleave: `EnsureSpaceForRecord` per needed space with one retry on the unique-anchor race, seat the system user as `owner` first, apply `Diff`, set `ClosedAt` on `Closed`/`Withdrawn`). The Record Process supplies the set; there is no `ReconcileAll`.

- [ ] **Step 1: Failing tests** — `RosterRules`: `no spaces for a Draft`, `staff seated in the application and review-panel spaces`, `reviewers seated only in the review panel`, `a withdrawn reviewer is removed`, `a conflicted reviewer is never seated`, `seats someone added by hand are left alone`; checks (`CRD-37 - Collaboration`): `submission creates the application space and the review panel with staff seated`, `assigning reviewer-a seats them in the panel only`, `withdrawing the assignment removes the seat on the next reconcile`, `staff-b is never seated in an org A space`, `the applicant contact holds no SpaceMember row anywhere`, `closing the application closes its space`, `two reconciles in parallel leave one space per anchor`, `a reconcile that read the roster before a withdrawal cannot re-seat the reviewer` (start A under a seam that pauses after the read, withdraw the assignment, run B to completion, resume A: the reviewer is not seated), `adding a staff membership seats them and deleting it removes their seats without waiting for the nightly repair`.
- [ ] **Step 2–4:** run → FAIL; implement; run → PASS; `sqlcmd` the `Space`, `SpaceAnchor`, `SpaceMember` rows for the world application.
- [ ] **Step 5: Commit** — `feat: application team spaces whose seats follow assignments`.

### Task 15: Collaboration access for staff and reviewers

**Files:**
- Modify: `metadata/entity-permissions/.entity-permissions.json` (Credentialing Staff and Credentialing Reviewer: the same entity list and the same `Collaboration` row-level-security filters Collaboration grants its own member role — read Collaboration's `metadata/entity-permissions` and mirror exactly, by `@lookup` of the filter names `Visible Spaces`, `Visible Members`, `Visible Items` and its conversation/file filters), `metadata/application-roles/` (Collaboration application for both roles)
- Modify: `cred-isolation.checks.ts`, `scripts/dev/probe-isolation.mjs`, `docs/isolation-read-paths.md`

- [ ] **Step 1: Failing probes** — `staff-a reads the org A application space`, `staff-b reads no org A space, member, item or conversation`, `reviewer-a reads the review panel but not the parent application space`, `reviewer-b (unassigned) reads no space`, `applicant-a and committee-a read no Collaboration entity`.
- [ ] **Step 2–4:** run → FAIL; push metadata; run `CRD-05 - Isolation` and `corepack pnpm run probe:isolation` → PASS.
- [ ] **Step 5: Commit** — `feat: staff and reviewers reach their spaces through Collaboration's own filters`.

### Task 16: Application tab and "Open team space"

**Files:**
- Create: `GetTeamSpacesOperation.ts` (+ server)
- Create: `packages/Angular/src/lib/collaboration/credentialing-space-ui-driver.ts`, `application-space-tab.component.{ts,html,scss}`, `application-space-tab.model.ts` + test
- Modify: `packages/Angular/package.json`, `packages/Angular/src/public-api.ts` (load the driver), pipeline detail and `review/workspace` templates (button), `application/area-nav.ts` (navigation intent to `CollaborationSectionResource` with `view=space&space=<id>`)

**Interfaces:**
- `GetTeamSpacesInput { ApplicationID }` → `{ Spaces: { SpaceID: string; Kind: 'Application' | 'Review panel' | 'Site visit team' | 'Oral board'; Name: string }[] }` — only spaces where the caller holds an Active seat; applicants get `[]`.
- `@RegisterClass(BaseSpaceTypeUIDriver, 'CredentialingSpaceUIDriver')` returning an `Application` tab (`SpaceTabDescriptor { key: 'credentialing-application', label: 'Application', component: ApplicationSpaceTabComponent }`) and the vocabulary "Application".
- `ApplicationSpaceTabComponent extends BaseSpaceTab` — resolves the space's primary anchor to the application ID, calls `GetApplicationDetail` (staff) or `GetReviewWorkspace` (reviewer) by the viewer's standing, renders status, stage, due dates and a link back to Credentialing.

- [ ] **Step 1–4:** model tests (`Kind` labels, empty state "You have no team space on this application yet."), check `GetTeamSpaces returns nothing for the applicant`; implement; Explorer walk as `staff-a` and `reviewer-a` (screenshots `t16-open-team-space.png`, `t16-application-tab.png`).
- [ ] **Step 5: Commit** — `feat: open an application's team space and see the application inside it`.

### Task 17: Phase 2 verification

- [ ] Runtime verification per Global Constraints; regression section "Team spaces"; `docs/verification/c2-2026-11.md`; `.changeset/c2-collaboration.md`; update `docs/notes-for-dependency-owners.md` with a Collaboration section (SyncSeats stub, `EnsureSpaceForRecord` owner seat, no organization isolation, unregistered Community driver) — **Commit** `docs: collaboration verification record and notes for its owners`.

---

# Phase 3 — Organization accreditation (`feature/c3-org-accreditation`)

### Task 18: Accreditation schema

**Files:**
- Create: `migrations/V202611230900__v0.4.x__Organization_Accreditation.sql`; entity names; `cred-schema.checks.ts`
- Modify: `metadata/entity-permissions` and row-level-security filters for every new entity (staff of the subject's or program's organization; no external role — applicant- and reviewer-facing data reaches them only through operations), entity subclasses for each new table (`ReviewRow`-style guarded writes; `ProgramOutcome` and `DecisionScope` follow the decision content freeze), and `cred-isolation` probes (staff-b, applicant, reviewer and committee roles read none of the new rows)

| Object | Columns / constraints |
|---|---|
| `ReviewTeam` | `ID`, `ApplicationID` FK, `SubjectID` FK, `Kind` CHECK `('Desk Review','Site Visit','Oral Board')`, `Name NVARCHAR(255)`, `Status` default `'Active'` CHECK `('Active','Complete','Dissolved')` |
| `ReviewAssignment` + | `ReviewTeamID` FK NULL, `Role NVARCHAR(20)` default `'Member'` CHECK `('Chair','Member','Observer','Trainee')`; filtered UNIQUE `(ReviewTeamID) WHERE Role = 'Chair' AND Status <> 'Withdrawn' AND ReviewTeamID IS NOT NULL` |
| `SiteVisit` | `ID`, `ApplicationID`, `SubjectID`, `ReviewTeamID` FK, `StartsAt`, `EndsAt`, `Format` CHECK `('On Site','Virtual','Hybrid')`, `Location NVARCHAR(500) NULL`, `Agenda NVARCHAR(MAX) NULL`, `Status` default `'Planned'` CHECK `('Planned','Confirmed','Completed','Cancelled')`, `CompletedAt NULL`; CHECK `EndsAt >= StartsAt` |
| `TeamReport` | `ID`, `ApplicationID`, `SubjectID`, `ReviewTeamID` FK, `Body NVARCHAR(MAX)`, `Status` default `'Draft'` CHECK `('Draft','Submitted','Released')`, `SubmittedByUserID`, `SubmittedAt`, `ReleasedByUserID`, `ReleasedAt`; UNIQUE `(ReviewTeamID)` |
| `TeamReportFinding` | `ID`, `TeamReportID` FK, `SubjectID`, `ReviewObservationID` FK, `Sequence`; UNIQUE `(TeamReportID, ReviewObservationID)` |
| `ReportResponse` | `ID`, `TeamReportID` FK UNIQUE, `ApplicationID`, `SubjectID`, `Body NVARCHAR(MAX)`, `SubmittedByUserID`, `SubmittedAt` |
| `ApplicationDocument` + | `ReportResponseID` FK NULL |
| `ProgramOutcome` | `ID`, `ProgramID` FK, `Code NVARCHAR(50)`, `Label NVARCHAR(100)`, `Disposition` CHECK `('Approved','Deferred','Denied')`, `Standing NVARCHAR(20) NULL` CHECK `('Full','Conditional','Probation')`, `RequiresConditions BIT` default 0, `Sequence`, `IsActive BIT` default 1; UNIQUE `(ProgramID, Code)`; CHECK `Standing IS NULL OR Disposition = 'Approved'` |
| `Decision` + | `ProgramOutcomeID` FK NULL |
| `Credential` + | `Standing NVARCHAR(20)` default `'Full'` CHECK `('Full','Conditional','Probation')` |
| `CredentialStatusChange` + | `ChangeKind NVARCHAR(20)` default `'Status'` CHECK `('Status','Standing')` |
| `DecisionCondition` | `ID`, `DecisionID` FK, `SubjectID`, `Sequence`, `Body NVARCHAR(MAX)`, `DueOn DATE`, `Status` default `'Open'` CHECK `('Open','Submitted','Met','Not Met','Waived')`, `MonitoringApplicationID` FK Application NULL, `ResolvedByUserID`, `ResolvedAt`, `ResolutionNote` |
| `DecisionConditionStandard` | `ID`, `DecisionConditionID` FK, `SubjectID`, `StandardLineageKey NVARCHAR(100)`; UNIQUE pair |
| `ApplicationStandardScope` | `ID`, `ApplicationID` FK, `SubjectID`, `StandardID` FK; UNIQUE pair |
| `ProgramVersion` + | `FollowUpRequiresCommittee BIT` default 0 |
| `DecisionScope` / `CredentialScope` | `ID`, `DecisionID` / `CredentialID` FK, `SubjectID`, `OrganizationID` FK `[__mj_BizAppsCommon].[Organization]`, `Label NVARCHAR(255)`; UNIQUE `(<parent>, OrganizationID)`; `CredentialScope` + `RemovedOn DATE NULL` |
| Backfill | for each existing program, the rows `ProgramRules.DefaultOutcomes` gives its `ProgramType` (Task 23's table, written here as literal SQL: five for Accreditation, three otherwise); `Decision.ProgramOutcomeID` set to the program's row whose `Code` is the plain default for the decision's `Outcome` (`accredited` / `approved` for Approved, `deferred`, `denied`) — never to a conditional or probation row |

- [ ] **Steps 1–5** as Task 2: failing checks (`a team has one active chair`, `a standing needs an Approved disposition`, `existing decisions map to their program's outcome rows`, `a scope site must be a Common organization`) → migrate, codegen → PASS → **Commit** `feat: add the organization accreditation schema`.

### Task 19: Review teams

**Files:**
- Create: `packages/Core/src/rules/ReviewTeamRules.ts` + test; `CreateReviewTeamOperation.ts`, `SetAssignmentRoleOperation.ts`, `DissolveReviewTeamOperation.ts` (+ servers)
- Modify: `AssignReviewerOperation.ts`/server (optional `ReviewTeamID`, `Role`), `GetApplicationDetail*` (teams with members by role — staff only), `GetMyAssignments*` (team name and role), `RosterRules`/`CollaborationSync` (team sub-spaces), `CredentialingSpaceServerDriver.ValidateAnchor` (Review Teams)
- Create: `packages/Angular/src/lib/staff/pipeline/teams-panel.component.*` + model + test
- Create: `cred-teams.checks.ts`, `.CRD-38-teams.json`

**Interfaces:**
- `RosterInput` (Task 14) gains `Reviewers[].ReviewTeamID: string | null` and `Teams: readonly { ID: string; Kind: 'Desk Review' | 'Site Visit' | 'Oral Board'; Status: string }[]`; `DesiredSeat.SpaceKey` gains `` `team:${string}` ``. A reviewer on an Active `Site Visit` or `Oral Board` team is seated in that team's sub-space and not in the review panel; `Desk Review` team members stay in the review panel.
- `ReviewTeamRules.CanSetRole(team: { Status: string }, current: readonly { AssignmentID: string; Role: TeamRole; Status: string }[], assignmentID: string, role: TeamRole): RuleResult` — "This team already has a chair. Change the current chair's role first." / "A dissolved team cannot change."
- `CreateReviewTeamInput { ApplicationID; Kind: 'Desk Review' | 'Site Visit' | 'Oral Board'; Name }` → `{ ReviewTeamID }` (Site Visit teams only when the plan enables Site Visit: "Turn on the Site Visit stage for this version first."; Oral Board only from Phase 7, refused until then with "Oral boards arrive with assessments.").
- `type TeamRole = 'Chair' | 'Member' | 'Observer' | 'Trainee'`.

- [ ] **Steps 1–5:** failing rule tests and checks (`two chairs refused`, `assigning into a team seats the reviewer in the team's sub-space and not in the review panel`, `the applicant's workspace never names a team member or role`) → implement → PASS → Explorer walk (`t19-teams-panel.png`) → **Commit** `feat: review teams with a chair and member roles`.

### Task 20: Conflicts from Common relationships

**Files:**
- Modify: `packages/CoreEntitiesServer/src/guards/ReviewAccess.ts` (`ConflictedUserIDs`); `docs/isolation-read-paths.md` (new system-user read)
- Create: `packages/Core/src/rules/ConflictRules.ts` + test; extend `cred-assign.checks.ts`

**Interfaces:**
- `CONFLICT_RELATIONSHIP_TYPES = ['Employee', 'Board Member', 'Consultant'] as const`.
- `ConflictRules.ConflictedPersonIDs(subjectPartyOrganizationID: string, organizationFamily: readonly string[], relationships: readonly { FromPersonID: string | null; ToOrganizationID: string | null; TypeName: string; Status: string }[]): Set<string>` (pure; `organizationFamily` = the party org, its parent and children).
- `ConflictedUserIDs(subjectID, provider)` keeps its signature; for an Organization subject with a Common party it adds the users of those Person IDs through `PersonUserLink.UserIDsForPeople`.

- [ ] **Steps 1–5:** failing tests (`an Employee of the subject is conflicted`, `an Ended relationship is not`, `a Board Member of the parent organization is conflicted`, `Member and Customer are not`; check `AssignReviewer refuses a reviewer employed by the subject with the existing conflict sentence`, `the same user cannot hold committee standing on that application`) → implement → PASS → **Commit** `feat: conflicts of interest from employment, board and consulting relationships`.

### Task 21: Site visits

**Files:**
- Create: `packages/Core/src/rules/SiteVisitRules.ts` + test; `ScheduleSiteVisitOperation.ts`, `UpdateSiteVisitOperation.ts`, `CompleteSiteVisitOperation.ts`, `CancelSiteVisitOperation.ts` (+ servers)
- Modify: `AdvanceApplicationServerOperation.ts` (leaving `Site Visit` requires `SiteVisitRules.CanLeaveStage`), notification catalogue (`Site visit scheduled` → subject contacts, assigned team; `Site visit changed`), applicant `my-applications` (visit dates and format, never team names)
- Create: `packages/Angular/src/lib/staff/pipeline/site-visit-panel.component.*` + model + test; extend `cred-teams.checks.ts`

**Interfaces:**
- `SiteVisitRules.CanLeaveStage(visits: readonly { Status: string }[]): RuleResult` — "Record the site visit as completed before moving on." (cancelled visits ignored; at least one Completed).
- `ScheduleSiteVisitInput { ApplicationID; ReviewTeamID; StartsAt: string; EndsAt: string; Format: 'On Site' | 'Virtual' | 'Hybrid'; Location: string | null; Agenda: string | null }` → `{ SiteVisitID }` — team must be Kind `Site Visit` and Active; "The visit must end after it starts."

- [ ] **Steps 1–5:** failing tests and checks (`cannot leave Site Visit without a completed visit`, `the applicant sees dates and format but no team member`, `rescheduling notifies once`) → implement → PASS → walk (`t21-site-visit.png`) → **Commit** `feat: plan, reschedule and complete site visits`.

### Task 22: Team report and the applicant's response

**Files:**
- Create: `packages/Core/src/rules/TeamReportRules.ts` + test; operations `SaveTeamReport`, `SubmitTeamReport`, `ReleaseTeamReport`, `GetTeamReport` (applicant and staff projections), `SubmitReportResponse` (+ servers)
- Modify: `AdvanceApplicationServerOperation.ts` (leaving `Team Report` requires Released; leaving `Response to Report` requires a response or the window passed), `evidence/DocumentFreeze.ts` (`FreezeForResponse(responseID, documentIDs)` writes `ApplicationDocument` rows with `ReportResponseID`), notification catalogue (`Team report released` → subject contacts; `Response received` → organization staff)
- Create: `packages/Angular/src/lib/review/team-report/` (chair editor: body, pick findings from the team's observations), `packages/Angular/src/lib/applicant/report-response/` (released report, findings, response form, library document picker); tests
- Create: `cred-team-report.checks.ts`, `.CRD-39-team-report.json`

**Interfaces:**
- `TeamReportRules.CanSubmit(actorRole: TeamRole | null): RuleResult` — "Only the team's chair can submit the report."; `TeamReportRules.ResponseDue(releasedAt: Date, windowDays: number): Date`; `TeamReportRules.CanLeaveResponseStage(response: { SubmittedAt: Date } | null, releasedAt: Date, windowDays: number, now: Date): RuleResult` — "The applicant has until <date> to respond."
- Applicant projection `TeamReportForApplicant { Body: string; ReleasedAt: string; Findings: { StandardCode: string; Body: string; Severity: string }[]; AuthorLabel: 'Review team'; ResponseDueOn: string; Response: { Body: string; SubmittedAt: string; DocumentNames: string[] } | null }`.

- [ ] **Step 1: Failing tests** including the Review Focus leak test: `the applicant's team report projection passes ReviewerLabels.Scan for every team member's name, email and user ID, the chair's role word, and every Internal-lane observation body that was not included`; `a member who is not chair cannot submit`; `release before submit is refused with "The chair has not submitted the report yet."`; `the response freezes its cited documents`; `Response to Report advances after the window with no response`.
- [ ] **Steps 2–4:** run → FAIL, implement, run → PASS; walk as the chair (`reviewer-a` made chair), `staff-a`, `applicant-a` (`t22-report-editor.png`, `t22-applicant-report.png`, `t22-response.png`); `sqlcmd` the rows.
- [ ] **Step 5: Commit** — `feat: team reports and the applicant's response`.

### Task 22A: Credential verification token and public page

FR-12.6 requires a public verification page and the review-to-release build has none (no token column, no pre-auth route). Tasks 23, 26, 31 and 32 depend on this task.

**Files:**
- Create: `migrations/V202611231000__v0.4.x__Credential_Verification.sql` — `Credential` + `VerificationToken NVARCHAR(64) NULL` with filtered UNIQUE `WHERE VerificationToken IS NOT NULL`; backfill a token for every existing credential (`CONVERT(NVARCHAR(64), CRYPT_GEN_RANDOM(32), 2)`)
- Create: `packages/Core/src/rules/VerificationRules.ts` additions or `PublicVerificationRules.ts` + test; `packages/Server/src/verification/VerificationRoute.ts` + test (pre-auth `GET /credentialing/verify/:token`, registered like `EvidenceRouteExtension`; rate-limited at the gateway in production per FR-12.7)
- Modify: `decisions/SignAndIssue.ts` and `decisions/CredentialSupport.ts` (mint a token at issue, re-mint at every signature per FR-11.5), `GetMyCredentials*` (adds `VerificationURL` for **Share verification link**), `applicant/credentials`, `cred-issue.checks.ts`, `cred-isolation.checks.ts`, `docs/isolation-read-paths.md`

**Interfaces:**
- `PublicVerificationRules.Project(row: { Status; CredentialNumber; SubjectName; ProgramName; CertificateTitle; IssuedOn; ExpiresOn; VersionLabel; OrganizationName }): PublicVerification` — exactly FR-12.6's whitelist; `PublicVerification = { Valid: boolean; CredentialNumber; SubjectName; Program; CertificateTitle; Status; IssuedOn; ExpiresOn; VersionLabel; OrganizationName }`; `Valid` is `Status === 'Active'`; a Revoked credential shows `Revoked`, never "not found".
- The route reads as the system user by token only, renders an organization-branded HTML page with `TextTemplates`, answers an unknown token with 404 "This verification link is not valid.", and never returns application content.

- [ ] **Steps 1–5:** failing tests (`the page shows exactly the whitelisted fields`, `a revoked credential reads Revoked`, `an unknown token is 404 with the sentence`, `the response passes ReviewerLabels.Scan for every reviewer, committee member and staff name and contains no answer text`, `signing a renewal re-mints the token and the old link stops working`) → migrate, codegen, implement → PASS → open the link in a signed-out browser (`t22a-verification.png`) → **Commit** `feat: public credential verification page`.

### Task 23: Program outcomes and standing

**Files:**
- Modify: `packages/Core/src/rules/ProgramRules.ts` (`DefaultOutcomes`), `DecisionRules.ts` (`DecisionSentence`/`OutcomeWord` take the outcome label), `CredentialRules.ts` (standing changes)
- Create: `SaveProgramOutcomesOperation.ts`, `ChangeCredentialStandingOperation.ts` (+ servers)
- Modify: `CreateProgramServerOperation.ts` (writes defaults), `SaveDecisionOperation.ts`/server (takes `ProgramOutcomeID`, sets `Outcome` from its disposition), `decisions/SignAndIssue.ts` (`Standing` from the outcome, `Full` when null), `decisions/CredentialDocuments.ts` (certificate shows "Accredited with conditions" etc.), verification page route, `applicant/credentials`, `staff/pipeline/decision-panel.*` (outcome picker shows program labels), `staff/pipeline/credentials-panel.*` (standing action), new `staff/program-studio/outcomes.component.*`
- Extend: `cred-decisions.checks.ts`, `cred-issue.checks.ts`

**Interfaces:**
- `ProgramRules.DefaultOutcomes(programType: ProgramType): { Code: string; Label: string; Disposition: DecisionOutcome; Standing: 'Full' | 'Conditional' | 'Probation' | null; RequiresConditions: boolean }[]` — Accreditation: `accredited`/Accredited/Approved/Full, `accredited-with-conditions`/Accredited with conditions/Approved/Conditional/true, `probation`/Accredited on probation/Approved/Probation/true, `deferred`/Deferred/Deferred, `denied`/Denied/Denied; Certification/Recognition/License: the three present-day outcomes worded by `OutcomeWord` today.
- `type Standing = mjBizAppsCredentialingCredentialEntity['Standing']` (exported from `CredentialRules.ts`).
- `CredentialRules.CanChangeStanding(status: CredentialStatus, from: Standing, to: Standing, reason: string | null): RuleResult` — "Only an active credential has a standing." / "Give the reason for changing the standing."

- [ ] **Steps 1–5:** failing tests (`defaults per program type`, `Probation issues a credential with Probation standing`, `the letter says "accredited with conditions"`, `the public verification page shows the standing`, `a standing change writes a CredentialStatusChange with ChangeKind Standing`) → implement → PASS → walk → **Commit** `feat: program outcome vocabulary and credential standing`.

### Task 24: Conditions

**Files:**
- Create: `packages/Core/src/rules/ConditionRules.ts` + test; `SaveConditionsOperation.ts`, `WaiveConditionOperation.ts`, `GetConditionsOperation.ts` (+ servers)
- Modify: `DecisionRules.CanLeaveDraft` (an outcome with `RequiresConditions` needs at least one condition: "This outcome needs at least one condition."), `rules/LetterFrame.ts` (lists conditions with due dates), a scheduled Record Process `Credentialing: Overdue Conditions` (daily, over `Decision Conditions` with `Status = 'Open' AND DueOn < today`, calling the Action `Credentialing: Notify Overdue Condition`, which writes the `Condition overdue` notification to organization staff at most once per condition per day), `staff/pipeline` (conditions ledger filter "Conditions due"), applicant `my-credentials` (conditions and due dates)
- Extend: `cred-decisions.checks.ts`

**Interfaces:**
- `ConditionRules.IsOverdue(condition: { Status: string; DueOn: string }, today: string): boolean`; `ConditionRules.CanWaive(status, reason): RuleResult`.
- `SaveConditionsInput { DecisionID; Conditions: { ID: string | null; Body: string; DueOn: string; StandardLineageKeys: string[] }[] }` — Draft decisions only (the existing decision content freeze).

- [ ] **Steps 1–5:** failing tests (`conditions freeze when the decision goes to the executive`, `an overdue condition notifies once per day at most`, `waiving needs a reason`) → implement → PASS → **Commit** `feat: decision conditions with due dates and overdue notices`.

### Task 25: Follow-up applications

**Files:**
- Create: `StartFollowUpApplicationOperation.ts`, `ResolveFollowUpOperation.ts` (+ servers); `packages/Core/src/rules/FollowUpRules.ts` + test
- Modify: `operations/ApplicationCreation.ts` (kind and scope), runner and `SubmissionGateHelper.ts` (only scoped standards), `review/ContextPacket.ts` and `GetReviewWorkspace*` (only scoped standards), `StagePlanRules` callers pass `FollowUpRequiresCommittee`, `SignAndIssue` (follow-ups issue nothing), notification `Follow-up requested` → subject contacts
- Create: `packages/Angular/src/lib/staff/pipeline/follow-up-dialog.component.*`; applicant banner "This is a monitoring report for the conditions of <credential number>."
- Create: `cred-follow-up.checks.ts`, `.CRD-40-follow-up.json`

**Interfaces:**
- `StartFollowUpApplicationInput { CredentialID: string; Kind: 'Monitoring Report' | 'Interim Report' | 'Substantive Change'; ConditionIDs: string[]; SectionIDs: string[] }` → `{ ApplicationID }` — Monitoring Report: scope = standards of the conditions' lineages on the program's current Active version; sets each condition's `MonitoringApplicationID` when the Draft is created (a condition already linked to a live follow-up refuses "This condition already has a monitoring report in progress."), `Status = 'Submitted'` on submission, and clears the link and returns the condition to `Open` if the follow-up is withdrawn; the other kinds: scope = the chosen sections' standards. Refusals: "Choose at least one condition." / "Choose at least one section." / "This credential is not active."
- `ResolveFollowUpInput { ApplicationID; Resolutions: { ConditionID: string; Outcome: 'Met' | 'Not Met'; Note: string | null }[] }` — staff, `In Review` follow-ups when `FollowUpRequiresCommittee = 0`; moves the application to `Decided`, writes the stage change. When `FollowUpRequiresCommittee = 1` the follow-up's own decision resolves its conditions at signing (`SignAndIssue`, same transaction): `Approved` → every linked condition `Met`, `Denied` → `Not Met`, `Deferred` → they stay `Submitted`.
- `FollowUpRules.ScopeStandards(kind, conditionLineages: readonly string[], sectionIDs: readonly string[], standards: readonly { ID; SectionID; LineageKey }[]): string[]`.

- [ ] **Step 1: Failing tests** including Review Focus 5: `the follow-up's applicant workspace lists only scoped standards and passes the anonymity scan`; `a monitoring report runs beside an open renewal`; `resolving Met closes the conditions; Not Met leaves the credential standing unchanged and notifies staff`; `a follow-up on a FollowUpRequiresCommittee version goes through Committee and its signed Approved decision marks the conditions Met`, `two monitoring reports for different conditions run at once`, `withdrawing a monitoring report returns its conditions to Open`.
- [ ] **Steps 2–5:** run → FAIL, implement, run → PASS, walk (`t25-follow-up.png`) → **Commit** `feat: monitoring, interim and substantive-change applications`.

### Task 26: Scope of accreditation

**Files:**
- Create: `SaveDecisionScopeOperation.ts` (+ server), `GetScopeCandidatesOperation.ts` (+ server)
- Modify: `SignAndIssue.ts` (copy `DecisionScope` → `CredentialScope`), verification page, certificate, `my-credentials`, decision panel (site picker)
- Extend: `cred-issue.checks.ts`

**Interfaces:**
- `GetScopeCandidatesOutput { Sites: { OrganizationID: string; Name: string }[] }` — Active child organizations (`ParentID`) of the subject's party organization, read as the system user; empty for Person subjects.
- `SaveDecisionScopeInput { DecisionID; OrganizationIDs: string[] }` — each must be a candidate: "This organization is not a site of the applicant."

- [ ] **Steps 1–5:** failing checks (`issuing copies the decision's sites`, `the verification page lists them`, `a non-child organization is refused`) → implement → PASS → **Commit** `feat: record which sites an accreditation covers`.

### Task 27: Phase 3 verification

- [ ] Seed a world program "Sample Facility Accreditation" (Organization subjects, all optional stages on, Site Visit team, conditions) in `packages/IntegrationTests/src/world/accreditation-world.ts` and walk it end to end: invite → submit → desk review → site visit → team report → response → committee → sign with "Accredited with conditions" → condition → monitoring report → Met. Runtime verification per Global Constraints; `docs/verification/c3-2026-11.md`; regression section "Organization accreditation"; `.changeset/c3-org-accreditation.md` — **Commit** `docs: organization accreditation verification record`.

---

# Phase 4 — Forms intake (`feature/c4-forms-intake`)

### Task 28: Forms dependency and intake schema

**Files:**
- Modify: `mj-app.json` (`"mj-bizapps-forms": { "version": ">=1.0.0 <2.0.0", ... }`), `mj.config.cjs`, Actions/CoreEntitiesServer peers on `@mj-biz-apps/forms-core-entities-server`, `@mj-biz-apps/forms-entities` `^1.0.0`, `manifest.test.ts`, dev-instance docs (clone and link Forms)
- Create: `migrations/V202611260900__v0.5.x__Forms_Intake.sql` — `ProgramVersion.IntakeFormID` FK `[__mj_BizAppsForms].[Form]` NULL; `Application.IntakeFormResponseID` FK `[__mj_BizAppsForms].[FormResponse]` NULL with filtered UNIQUE `WHERE IntakeFormResponseID IS NOT NULL`
- [ ] **Steps 1–5** as Task 2 (`one application per form response` check) → **Commit** `feat: depend on BizApps Forms and record an application's intake response`.

### Task 29: Create an application from an intake response

**Files:**
- Create: `packages/Actions/src/CreateApplicationFromIntakeAction.ts` + test; `packages/CoreEntitiesServer/src/intake/IntakeApplication.ts`
- Modify: `metadata/actions/.actions.json`, `metadata/entity-permissions` (role `Forms Automation Runner`: Read on Programs/Program Versions, Create on Subjects, Subject Contacts, Applications — each filtered to rows whose version names an intake form), `SaveStagePlan`'s sibling `version-settings` (intake form picker listing the organization's published forms), `cred-isolation` (the runner role reads nothing else)
- Create: `cred-intake.checks.ts`, `.CRD-41-intake.json`

**Interfaces:**
- Action `Credentialing: Create Application From Intake` — in `FormResponseID`, `FormID`; out `ApplicationID`, `Created` (boolean). Reads the response with `loadFormResponseContext(responseId, contextUser, provider)`; requires `RespondentPersonID` ("The respondent has no person record. Put 'Upsert Respondent Person' before this step."); finds the Active version whose `IntakeFormID = FormID` ("No program takes applications from this form."); calls `IntakeApplication.Create`.
- `IntakeApplication.Create(input: { FormResponseID: string; PersonID: string; Email: string; DisplayName: string; VersionID: string }): Promise<{ ApplicationID: string; Created: boolean }>` — runs in one `OperationWrite.Run` holding a lock keyed on (accrediting organization, PersonID) (`AuthoringLock` gains `ForPartyPerson(organizationID, personID)`), so two deliveries of one response, or two responses from one person, serialize; idempotent on `IntakeFormResponseID`; matches an existing Subject by its party Person first and only then creates one, choosing a `DisplayName` that does not collide (`<name>`, then `<name> (<email>)`) under `UQ_Subject_AccreditingOrganizationID_DisplayName`; writes the Draft through `ApplicationCreation`; queues the contact invitation through `InvitationSupport` keyed on `FormResponseID` and sends it only after commit, so a rolled-back create sends nothing and a redelivery sends nothing new.

- [ ] **Step 1: Failing tests** — vitest: param parsing; checks: `running the action twice for one response creates one application` (Review Focus: duplicate automation delivery), `a disqualified response never reaches the action (Forms skips it) and a direct call refuses "This response did not complete the form."`, `a respondent who is already a subject reuses the subject`, `two respondents with the same name get two subjects`, `two concurrent deliveries of one response create one subject, one application and one invitation`, `the invitation arrives and opens the Draft`.
- [ ] **Steps 2–4:** run → FAIL, implement, push metadata, run → PASS; build a real intake form in Forms with a disqualification ending and the two automations, submit it anonymously, follow the invitation link (`t29-intake-form.png`, `t29-draft-from-intake.png`); `sqlcmd` the Subject, Application and `FormAutomationRun` rows.
- [ ] **Step 5: Commit** — `feat: anonymous eligibility intake creates a draft application`.

### Task 30: Phase 4 verification

- [ ] Runtime verification; `docs/verification/c4-2026-11.md`; regression section "Intake"; Forms requests (prefill, per-recipient links for references) appended to `docs/notes-for-dependency-owners.md`; `.changeset/c4-forms-intake.md` — **Commit** `docs: intake verification record`.

---

# Phase 5 — Registry and external credentials (`feature/c5-registry`)

### Task 31: Registry view and external issuers

**Files:**
- Create: `migrations/V202611270900__v0.6.x__Registry_And_External_Credentials.sql` — `Credential` + `ExternalIssuerName NVARCHAR(255) NULL`, `ExternalReference NVARCHAR(255) NULL`, `IssuingSource` CHECK re-added with `'External Issuer'`, CHECK `IssuingSource <> 'External Issuer' OR ExternalIssuerName IS NOT NULL`; view `vwActiveCredentialRegistry` (`ID` = credential ID, `PersonID` from `Subject.PartyRecordID` where `SubjectType = 'Person'` and the party entity is Common People, `CredentialCode` = `Program.CredentialPrefix`, `CredentialName` = `Program.Name`, `IssuerName` = the accrediting organization's name, `Status` = `Active`/`Expired`/`Revoked`/`Pending` for Suspended, `IssuedAt`, `ExpiresAt`, `EvidenceURL` = the Task 22A verification URL built from `VerificationToken`); entity registration so CodeGen names it `MJ_BizApps_Credentialing: Accredited Credentials` (read-only)
- Modify: `cred-schema.checks.ts`; `metadata/entity-permissions` — the view holds only FR-12.6's public fields, so it gets Read for Credentialing Staff (filtered to their organizations' programs through `ProgramID` → `Program.AccreditingOrganizationID`, a column the view also exposes as `ProgramID`, not `OrganizationID`) and Read for the role Referrals' bridge runs as (find it in `bizapps-referrals` `CredentialVerification.ts`, which reads with the request's `contextUser`); `cred-isolation` (applicant and reviewer roles read nothing)

**Interfaces:** the view's column names above are the Referrals contract (spec §8) — exact spelling matters.

- [ ] **Step 1: Failing checks** — `the registry entity is the first MJ_BizApps_Credentialing entity by ordinal name order` (`Metadata.Entities` filtered and sorted the way `providerBase` sorts), `it has PersonID and CredentialCode and no OrganizationID`, `a suspended credential reads Pending`, `an organization subject's credential is not in the view`.
- [ ] **Steps 2–5:** migrate, codegen, PASS → **Commit** `feat: a registry view Referrals can verify against`.

### Task 32: Record external credentials and export the registry

**Files:**
- Create: `RecordExternalCredentialOperation.ts` (+ server), `packages/Server/src/documents/RegistryExportRoute.ts` + test (FR-12.7: CSV by program and status, registry API key)
- Modify: `staff/pipeline/credentials-panel.*` ("Record an external credential"), `cred-issue.checks.ts`

**Interfaces:**
- `RecordExternalCredentialInput { SubjectID; ProgramID; IssuerName: string; Reference: string | null; IssuedOn: string; ExpiresOn: string }` → `{ CredentialID; CredentialNumber }` — numbering, cycle creation and verification token exactly as issuance (`CredentialNumbers`, `RenewalCycles`), `IssuingApplicationID = NULL`.

- [ ] **Steps 1–5:** failing tests (`an external credential gets a number, a cycle and a verification page`, `the export returns only the caller organization's credentials`) → implement → PASS → runtime verification, `docs/verification/c5-2026-11.md`, `.changeset/c5-registry.md` → **Commit** `feat: record externally issued credentials and export the registry`.

---

# Phase 6 — Panel vote (core `feature/c6-panel-vote`, then the bridge repo)

### Task 33: Panel-vote extension point in core

**Files:**
- Create: `migrations/V202612010900__v0.7.x__Panel_Vote.sql` — `PanelVote` (`ID`, `ApplicationID` FK, `SubjectID`, `ProviderName NVARCHAR(100)`, `ExternalElectionID NVARCHAR(100)`, `Status` default `'Open'` CHECK `('Open','Passed','Failed','Tied','Void')`, `OpenedAt`, `RecordedAt`); filtered UNIQUE `(ApplicationID) WHERE Status = 'Open'`; `ProgramVersion` + `PanelVoteThreshold NVARCHAR(20)` default `'Majority'` CHECK `('Majority','Two Thirds','Unanimous')`
- Create: `packages/CoreEntitiesServer/src/panel/BasePanelVoteProvider.ts`, `PanelVotes.ts`; `RecordPanelResultOperation.ts`, `GetPanelRosterOperation.ts` (+ servers); `packages/Core/src/rules/PanelVoteRules.ts` + test
- Modify: `VersionLifecycleRules`/activation (refuse `Panel Vote` without a registered provider: "Install the panel-vote add-on before activating a version that decides by panel vote."), `committee/CommitteeWindow.ts`, docket (shows "Panel vote open" / result), `stage-plan.component` (enable `Panel Vote` when a provider is registered — `GetDecisionModes` operation)
- Create: `cred-panel.checks.ts` with a fixture provider, `.CRD-42-panel.json`

**Interfaces:**
- `abstract class BasePanelVoteProvider { abstract readonly Name: string; abstract Void(externalElectionID: string, system: UserInfo, provider: IMetadataProvider): Promise<void>; abstract Open(input: { ApplicationID: string; IdempotencyKey: string; Title: string; VoterPersonIDs: readonly string[]; Threshold: 'Majority' | 'Two Thirds' | 'Unanimous'; ClosesAt: Date }, system: UserInfo, provider: IMetadataProvider): Promise<{ ExternalElectionID: string }> }` registered with `@RegisterClass(BasePanelVoteProvider, 'Panel Vote')`.
- `PanelVotes.RecordResult(input: { ApplicationID: string; ExternalElectionID: string; Result: 'Passed' | 'Failed' | 'Tied' | 'Void' }, system: UserInfo, provider): Promise<void>` — a server-side method exported from core-entities-server (not a remotable operation, so no client can call it); idempotent.
- Opening: a durable `MJ: Entity Actions` binding on `Application Stage Changes` · AfterCreate · `NewValues.ToStatus === 'Committee'` → Action `Credentialing: Open Panel Vote`, which (as the automation user, version `DecisionMode = 'Panel Vote'` only) first rechecks under the application lock that the application is still in `Committee` and that this stage change is its latest (otherwise does nothing), then calls `BasePanelVoteProvider.Open` with `IdempotencyKey = <stage change ID>`; `Open` gains `IdempotencyKey: string` and must return the same `ExternalElectionID` for a repeated key (the bridge stores it on the election's `Configuration`). The `PanelVote` row is written after `Open` returns; a durable retry reuses the key, so no second election.
- Withdrawal or closing of an application with an `Open` `PanelVote` is handled by Task 7's post-commit `Credentialing: Clean Up After Withdrawal`, which calls the provider's `Void(externalElectionID, system, provider)` (new abstract method) and sets the row `Void`. Open Panel Vote rechecks again when it writes the `PanelVote` row, under the application lock: if the application has left `Committee` since the first recheck, it calls `Void` on the election it just opened and writes no row; `PanelVotes.RecordResult` ignores results for applications no longer in `Committee`.
- An empty conflict-free roster refuses to open: the Action writes nothing to Voting and records a staff notification "No committee member can vote on this application. Record the decision by hand."
- `PanelVoteRules.CanAdvance(vote: { Status: string } | null, decisionDrafted: boolean): RuleResult` — "The panel vote has not opened yet." (no row) / "The panel vote is still open." / "The panel did not pass this application. Record the decision by hand."
- `GetPanelRoster(ApplicationID)` → `{ PersonIDs: string[] }` — the version committee's active members (Committees memberships, as `ReviewAccess.IsCommitteeMember` reads them) minus `ConflictedUserIDs`, as Common Person IDs.

- [ ] **Steps 1–5:** failing tests (`activation refused without a provider` — Review Focus 1, `entering Committee opens one vote with the conflict-free roster`, `Passed + drafted decision advances at window close`, `Failed holds and notifies staff`, `a second RecordResult is a no-op`, `retrying Open Panel Vote after a crash creates no second election`, `a withdrawal before the open trigger runs opens no ballot`, `withdrawing during an open vote voids it and a later certification changes nothing`, `a withdrawal interleaved between Open and the row insert leaves no open election` (seam pauses Open Panel Vote after `Open` returns), `a withdrawal that rolls back voids nothing`, `an empty roster opens no election and notifies staff`) → implement → PASS → **Commit** `feat: panel-vote decision mode behind an add-on extension point`.

### Task 34: `bizapps-credentialing-voting` bridge app

**Files (new repo from the BizApps template, `mj-app.json` name `mj-bizapps-credentialing-voting`, depends on `mj-bizapps-credentialing` and `mj-bizapps-voting >=0.1.0`):**
- `metadata/election-types/.election-types.json` — Code `credentialing-panel`, `ServerDriverClass` `CredentialingPanelServerDriver`, Configuration `{"SecrecyMode":"Secret","ResultsTiming":"AfterClose","ResultsAudience":"Administrators","AllowRevote":false,"AllowedContestKinds":["Motion"],"OverridableKeys":["SecrecyMode"]}`
- `packages/Server/src/VotingPanelProvider.ts` — `@RegisterClass(BasePanelVoteProvider, 'Panel Vote')`; `Open` calls `ElectionAdministrationEngine.Instance.CreateElection` with `Anchors: [{ EntityName: 'MJ_BizApps_Credentialing: Applications', RecordID, IsPrimary: true }]`, one `Motion` contest (`Threshold` mapped `Majority`→`Majority`, `Two Thirds`→`TwoThirds`, `Unanimous`→`Unanimous`), `EligibilitySource { Code: 'entity-query', Settings: { EntityName: 'MJ_BizApps_Common: People', ExtraFilter: "ID IN (<roster>)", PersonIDField: 'ID' } }` (core never calls `Open` with an empty roster; `Open` still refuses one), then `OpenElection`.
- `packages/Server/src/CredentialingPanelServerDriver.ts` — `@RegisterClass(BaseElectionTypeServerDriver, 'CredentialingPanelServerDriver')`; `VotingPanelProvider.Void` cancels the election (`ElectionAdministrationEngine.Instance.CancelElection` if Voting exposes it, otherwise `CloseElection` and a driver flag that makes `OnResultsCertified` ignore it). `OnResultsCertified` maps the Motion's `Outcome` (`Passed`/`Failed`/`Tied`/`Void`) to `PanelVotes.RecordResult` for the primary anchor. `Open` looks up an existing election by `Configuration.IdempotencyKey` before creating one.
- Tests: driver mapping unit test; integration check in the bridge repo: open → cast secret ballots as two committee personas → tally → certify → the core `PanelVote` is `Passed` and the application advances.

- [ ] **Steps 1–5:** failing tests → implement → PASS → runtime verification with Voting installed in the dev workspace (Voting's README for its MJ prerequisites, `known-limitations.md` items a/b present in MJ 6.2.2) → **Commit** (in the bridge repo) `feat: credentialing panel votes on BizApps Voting`.

---

# Phase 7 — Assessments and the Caliber add-on (core `feature/c7-assessments`, then the add-on repo)

### Task 35: Assessment schema

**Files:**
- Create: `migrations/V202612080900__v0.8.x__Assessments.sql` — `Standard` CHECK `ResponseType` re-added with `'Assessment'`; `Standard` + `AssessmentTiming NVARCHAR(20) NULL` CHECK `('Before Submission','During Review')`, `PassingScore DECIMAL(5,4) NULL` CHECK `0..1`, `RubricID` FK `${mjSchema}.Rubric` NULL; CHECK `ResponseType <> 'Assessment' OR AssessmentTiming IS NOT NULL`; `AssessmentResult` (`ID`, `ApplicationID`, `SubjectID`, `StandardID`, `Source NVARCHAR(100)`, `ExternalReference NVARCHAR(255) NULL`, `RubricEvaluationID` FK `${mjSchema}.RubricEvaluation` NULL, `Score DECIMAL(5,4) NULL`, `Passed BIT NOT NULL`, `RecordedAt`, `RecordedByUserID` NULL, `HookRunID` FK NULL, `IsCurrent BIT` default 1; filtered UNIQUE `(ApplicationID, StandardID) WHERE IsCurrent = 1`)
- [ ] **Steps 1–5** as Task 2 → **Commit** `feat: assessment standards and results schema`.

### Task 36: Assessment standards and results

**Files:**
- Create: `packages/Core/src/rules/AssessmentRules.ts` + test; `RecordAssessmentResultOperation.ts` (+ server, staff with a reason); `packages/Actions/src/RecordAssessmentResultAction.ts` (hook-run-bound, `HookRunAccess`, for customer workflows); `packages/CoreEntitiesServer/src/assessments/Assessments.ts` exporting `Assessments.RecordResult(input: { ApplicationID: string; StandardID: string; Passed: boolean; Score: number | null; Source: string; ExternalReference: string | null; RubricEvaluationID: string | null }, system: UserInfo, provider): Promise<void>` — a server-side helper for add-ons (no hook run needed; refuses an application that is historical or past `In Review`), the same pattern as `PanelVotes.RecordResult`
- Modify: `StandardAuthoringRules.ts` (Assessment needs timing; Passing score 0–1), `standard-editor.component.*`, `SubmissionGate.ts` (`Before Submission` results gate submit), `AdvanceApplicationServerOperation.ts` (`During Review` results gate leaving `In Review` via `AssessmentRules.CanLeaveReview`), runner (assessment card shows state, never the score to the applicant until decided), review workspace (results with source)
- Create: `cred-assessment.checks.ts`, `.CRD-43-assessment.json`

**Interfaces:**
- `AssessmentRules.IsSatisfied(result: { Passed: boolean } | null): boolean`; `AssessmentRules.CanLeaveReview(standards: readonly { Code: string; Timing: string }[], results: ReadonlyMap<string, { Passed: boolean }>): RuleResult` — "Assessment <code> has no passing result yet."
- Action `Credentialing: Record Assessment Result` — in `HookRunID`, `StandardCode`, `Passed`, optional `Score`, `Source`, `ExternalReference`, `RubricEvaluationID`.

- [ ] **Steps 1–5:** failing tests → implement → PASS → **Commit** `feat: assessment standards gate submission or review`.

### Task 37: Oral boards scored with MJ Rubrics

**Files:**
- Create: `SubmitOralBoardScoreOperation.ts`, `CloseOralBoardOperation.ts` (+ servers); `packages/CoreEntitiesServer/src/assessments/OralBoardScoring.ts`
- Modify: `CreateReviewTeam` (allow `Oral Board` when the version has a `During Review` assessment standard with a `RubricID`), `RosterRules` (oral-board sub-space), `review/workspace` (score form from the rubric's criteria), Core/Server package deps `@memberjunction/rubrics` (peer `^6.2.1`)
- Extend: `cred-assessment.checks.ts`

**Interfaces:**
- `SubmitOralBoardScoreInput { ApplicationID; StandardID; Answers: { CriterionID: string; ScaleLevelID: string | null; RawValue: number | null; Rationale: string | null }[] }` — caller must be an active `Oral Board` team member (Chair or Member); writes an `MJ: Rubric Evaluations` row through the `Submit Human Rubric` action as the caller, `SubjectEntity` = Applications / application ID, `ContextEntity` = Standards / standard ID.
- `CloseOralBoardInput { ApplicationID; StandardID }` — staff or chair; `OralBoardScoring.Consensus(applicationID, standardID)` calls `ProviderRubricEngine(provider, system).ConsensusForSubject({ rubricId, subjectEntityName: 'MJ_BizApps_Credentialing: Applications', subjectRecordId, contextEntityName: 'MJ_BizApps_Credentialing: Standards', contextRecordId, method: 'Mean' })`, writes `AssessmentResult { Source: 'Oral Board', Score: Overall, Passed: Overall >= PassingScore }`; refuses with fewer than two submitted evaluations ("At least two examiners must score before the board closes.").

- [ ] **Steps 1–5:** failing tests (`a non-examiner cannot score`, `consensus of 0.8 and 0.6 with passing 0.7 passes`, `the applicant never sees an examiner's name or individual score`) → implement → PASS → walk with two reviewer personas as examiners → **Commit** `feat: oral boards scored by several examiners on a core rubric`.

### Task 38: `bizapps-credentialing-caliber` add-on

**Files (new repo, `mj-app.json` name `mj-bizapps-credentialing-caliber`, depends on `mj-bizapps-credentialing` and `mj-bizapps-caliber >=6.19.0`):**
- `packages/Actions/src/SendInterviewInviteAction.ts` — `Credentialing Caliber: Send Interview Invite`, a hook target for `On Enter` In Review (`During Review` assessments); for `Before Submission` assessments the add-on ships its own durable `MJ: Entity Actions` binding on `Applications` · AfterCreate with filter `NewValues.IsHistorical === false` (core hooks never fire on Draft) calling a separate Action `Credentialing Caliber: Send Pre-Submission Invites` (in `ApplicationID`), which reads the version's `Before Submission` assessment standards that have an add-on mapping and does not use hook context. Both Actions record, in the add-on's own schema table `InterviewInvite` (`ApplicationID`, `StandardID`, `InviteScopeID`, `CaliberStepID`, `SentAt`), which invite belongs to which standard. The hook-target Action: reads `Get Hook Context`, calls `Caliber: Mint Widget Invite` with `StepID` from the hook's configuration, `SubjectEntityName: 'MJ_BizApps_Credentialing: Applications'`, `SubjectID: ApplicationID`, `TTLHours`; mails the invite link to the subject's contacts with MJ Communication; records `Needs Review` "Interview invitation sent." on the gate until the result arrives. The invite token is never written to a Credentialing row.
- `packages/Server/src/CredentialingReviewAdvanceDriver.ts` — `@RegisterClass(ReviewAdvanceDriverBase, 'Credentialing')`; on Caliber's human review decision loads `Caliber: Assessments` (`RubricEvaluationID`, `OverallScore`) and the session's `SubjectID`, maps the session's invite scope to its `InterviewInvite` row for the `StandardID`, then calls `Assessments.RecordResult` (`Source: 'Caliber'`, `Passed` from the disposition `Advance`, `RubricEvaluationID` and `Score` from the assessment) — not the hook-run-bound Action, because the hook run has long finished by the time a human reviews the interview.
- Setup doc: the Step's `DriverOverrides` `[{"key":"ReviewAdvance","driver":"Credentialing"}]`.
- Tests: action param mapping, driver mapping; integration check with a Caliber dev install: invite → session → human review Advance → core `AssessmentResult` passed → In Review can be left.

- [ ] **Steps 1–5:** failing tests → implement → PASS → runtime verification → **Commit** (in the add-on repo) `feat: Caliber interviews as credentialing assessments`.
- [ ] **Step 6:** In core, `docs/automation.md` gets an "Optional add-ons" section naming both add-on repos; `.changeset/c7-assessments.md`; `docs/verification/c7-2026-11.md` — **Commit** `docs: assessments and add-ons verification record`.

---

# Phase 8 — Move the review-to-release plumbing onto MJ substrates (`feature/c8-substrates`)

MJ's workflow guide now rules out app-owned outboxes, claim/attempt columns and status sweeps (spec §4.5). The review-to-release build has eight sweep steps (`packages/CoreEntitiesServer/src/index.ts`, `CredentialingServices.AddSweepStep`). Each task below replaces one with the substrate the guide assigns, keeps every operation's contract and refusal sentence, and deletes the replaced code and columns' uses (columns stay; additive-only). **Coordinate with the MJ devs first:** they said they are fixing gaps in downstream apps, so confirm which of these they are taking before starting. **Every task drains before it switches.** Each one ships in two releases: release N adds the new path and keeps the old sweep in **drain-only** mode (it handles only rows created before the switch timestamp the migration records in `SweepRun` as step `<name>.SwitchedAt`), and a one-off Action run by a Record Process re-dispatches every pending row through the new path keyed so it is idempotent with it; release N+1 deletes the old step once `sqlcmd` shows no pending pre-switch rows. Deploy order: stop old servers before starting new ones within a release, so an old sweep and a new durable action never both handle a post-switch row.

### Task 39: Submission dispatch as a durable Entity Action

**Files:** Modify `events/ApplicationEvents.ts` (keep `OnSubmitted` subscriber registration as the in-process contract; remove `Dispatch`/`Redispatch` claim logic), `metadata/entity-actions/.entity-actions.json` (durable binding on `Applications`, AfterUpdate, `DidFieldChangeToValue('Status', 'Submitted')` → new Action `Credentialing: Dispatch Submission`), `packages/Actions/src/DispatchSubmissionAction.ts`; remove the `ApplicationEvents.Redispatch` sweep step. Tests: existing `ApplicationEvents.test.ts` and `CRD-14 - Submission` must pass unchanged in behaviour; new checks `a submission whose server restarts before dispatch is dispatched exactly once`, `a pre-switch application with SubmissionDispatchedAt NULL is dispatched once by the drain and never again by the new path` (the drain and the new Action both check `SubmissionDispatchedAt` under the application lock).
- [ ] Failing check → implement → `CRD-14`, `CRD-22` PASS → **Commit** `refactor: submission dispatch rides MJ durable entity actions`.

### Task 40: Notifications and review/reading queues on WorkQueue

**Files:** Modify `notify/Notifications.ts` — `Notifications.Queue(scope, event)` keeps writing the `NotificationLog` row in the operation's transaction (it stays the outbox and the dedupe record, `UQ_NotificationLog_EventKey`) and publishes to topic `credentialing.notifications` through the WorkQueue Database transport **enlisted in that transaction** (`DatabasePublishOptions` transaction enlistment on the operation's provider), with `EventKey` as the message dedupe key; the consumer delivers through `EngineNotifier` only if the log row is not yet `Sent` and marks it `Sent` in its own transaction, so a redelivery sends nothing; `reading/ReadingQueue.ts` + `review/ReviewRunQueue.ts` (publish to `credentialing.reading` / `credentialing.review-runs`, `PartitionMode: 'Exclusive'`, partition key = subject ID / application ID), topology metadata per `mj/packages/WorkQueue/engine/README.md`; remove the `Notifications.Deliver` and `ReviewRunQueue.Sweep` steps and the claim/attempt logic in `Database*Data.ts`. `mj.config.cjs` `workQueue` section documented in `docs/dev-instance.md` (Database transport, `READ_COMMITTED_SNAPSHOT ON`). Tests: `NotificationCatalogue.test.ts`, `ReadingQueue.test.ts`, `ReviewRunQueue.test.ts` rewritten against a fake publisher; `CRD-12`, `CRD-22`, `CRD-25` PASS; new checks `two servers never run the same review run`, `a rolled-back operation publishes no notification`, `a redelivered notification message sends one email`, `pre-switch pending NotificationLog, ReadingQueue and ReviewRun rows are drained exactly once`.
- [ ] Failing tests → implement → PASS → **Commit** `refactor: notifications and AI queues run on MJ WorkQueue`.

### Task 41: Letters on signing as a durable Entity Action

**Files:** `decisions/SignAndIssue.ts` (`CompleteLetters` becomes Action `Credentialing: Complete Letter`), durable binding on `Decisions` (`DidFieldChangeToValue('Status', 'Signed')`); remove the `SignAndIssue.CompleteLetters` step. Tests: `SignAndIssue.test.ts`, `CRD-28 - Issuance` PASS; `a letter is generated once after a restart mid-signing`, `a pre-switch signed decision with no letter gets exactly one from the drain`.
- [ ] → **Commit** `refactor: decision letters complete through a durable entity action`.

### Task 42: Scheduled work as Record Processes

**Files:** `renewal/RenewalSweep.ts`, `trust/AgreementStatistics.ts`, `committee/CommitteeWindow.ts` → Actions `Credentialing: Advance Renewal` (per credential/cycle), `Credentialing: Recompute Agreement` (per program version) and `Credentialing: Advance Committee Window` (per application; the existing `AdvanceDue` body for one application, under its application lock, so a staff move and the schedule never both advance it), `metadata/record-processes/` (hourly for renewal and agreement; every 5 minutes for the committee window over `Applications` where `Status = 'Committee' AND CommitteeWindowClosesAt <= GETUTCDATE()`; filters equal to today's selection queries; follow `mj/guides/RECORD_SET_PROCESSING_GUIDE.md`); remove `RenewalSweep.Hourly`, `AgreementStatistics.Hourly`, `CommitteeWindow.AdvanceDue`, `SweepClaims` and `SweepRun` writes (table kept, documented as retired) after the drain-only release. Tests: `RenewalSweep.test.ts`, `AgreementStatistics.test.ts` against the per-record Actions; `CRD-26 - Docket`, `CRD-29 - Renewal`, `CRD-30 - Trust` PASS; `a committee window that closed during the switch still advances once`.
- [ ] → **Commit** `refactor: renewal and agreement statistics run as scheduled record processes`.

### Task 43: Phase 8 verification

- [ ] Runtime verification per Global Constraints across both releases (drain-only, then removal); `docs/verification/c8-2026-11.md`; `.changeset/c8-substrates.md`; `docs/automation.md` gains "Where Credentialing's background work runs" (the table of spec §4.5) — **Commit** `docs: substrate move verification record`.

The application lifecycle itself stays Credentialing operations plus the stage plan (spec D5). Running it as one task graph per application is not in this plan: it would duplicate the hook triggers, break the single signing transaction (`SignAndIssue`) and fight `Info Requested`, and the dispatcher still reloads every active graph each pass. Revisit as its own design if those change.
