# Credentialing on the BizApps stack — design

**Status:** approved direction, 2026-11-19. Implementation plan:
[`2026-11-19-bizapps-layering-plan.md`](2026-11-19-bizapps-layering-plan.md).
**Builds on:** everything on `feature/b-review-to-release` (review → decision → credential → renewal,
trust, import, dashboard), merged to `next` before any task here starts.
**Shared summary:** https://claude.ai/artifact/WGwJZyrYuNEyPgzttY4ja1

This document records the decisions. The FRD (`credentialing-frd.md`) stays the requirements document;
§10 lists the FRD edits these decisions require.

---

## 1. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Credentialing stays the system of record for every record a decision rests on: stage history, answers and provenance, AI findings and reactions, decisions and signatures, conditions, credentials, cycles. Other apps hold the activity around those records. | Defensibility; the same rule applies to every app, workflow engine included. |
| D2 | **Collaboration is a hard dependency.** Applications get internal team spaces; review panels and site-visit teams get sealed sub-spaces. **Applicants are never seated in any space.** | Collaboration is the work surface; it has no anonymity and no organization isolation, so the applicant boundary stays structural in Credentialing. |
| D3 | **Caliber is an optional add-on** (`bizapps-credentialing-caliber`, its own Open App). Core Credentialing never references Caliber. | Caliber is paid; Credentialing must be offerable free. |
| D4 | **Fees and payments are out of scope.** No Fee response type, no Orders dependency. | Taking money is a different category of app; a separate, deliberate decision. |
| D5 | **Which moves are legal stays in Credentialing** — a per-version **stage plan** drawn from a **fixed stage catalogue**, enforced by the `Application` entity subclass. **Sequencing and automation run on MJ's task-graph engine.** Now: **hooks** at stage boundaries run customer MJ Actions and agents (Flow agents included) as durable task graphs that report back only through Credentialing Actions and never set a status. Phase 8 moves the review-to-release build's own sweeps and queues onto MJ substrates. The lifecycle itself is **not** moved onto one task graph per application: that would duplicate the hook triggers, split the single signing transaction and fight `Info Requested`. | MJ PR #6763 (merged to `next` 2026-11-19) added pluggable human-task providers, External and Wait steps, durable retry, status-following triggers and lifted the 50-step cap for code-built graphs, and MJ's workflow guide now says apps must not hand-roll outboxes, attempt counters or status sweeps. One engine limit remains: the dispatcher reloads every active graph on every pass (`TaskGraphDispatcher.ts` `propagateAndRollup` → `findActiveGraphIDs`), another reason not to hold one graph open per application for weeks. |
| D6 | **Voting is an optional bridge** (`bizapps-credentialing-voting`, its own Open App) behind a core extension point, the `Panel Vote` decision mode. | Voting is `0.0.0`; an Open App cannot declare an optional dependency. Fold into core once Voting is released. |
| D7 | **Forms is a hard dependency** for anonymous pre-application intake (eligibility pre-check, inquiry), as the FRD already says (§8). | Forms owns anonymous sessions, captcha, disqualification endings. |
| D8 | **BizApps Tasks is used through Collaboration's work panel only** (space-scoped visibility). No direct mirroring of Credentialing work into Tasks until Tasks ships organization- and assignee-scoped permissions (`docs/notes-for-dependency-owners.md`, request 7). | Tasks grants `UI` unfiltered and has no organization column; mirrored assignments would leak reviewer identity and cross organizations. Conditions stay Credentialing records with their own staff ledger. |
| D9 | **Multi-examiner scoring uses MJ core Rubrics**, in core Credentialing, without Caliber. | Core Rubrics already computes cohort consensus across human raters. |
| D10 | **Every new work item builds on `next` with additive migrations** (`v0.3.x` and later). The `v0.2.x` migrations are not reshaped. | The review-to-release branch is complete and verified on that schema. |
| D11 | **Rule 7 reading:** dependency schemas get no DDL, no CodeGen and no migration from this repo. Shipping our own **data rows** into a dependency's metadata (a Collaboration `SpaceType`, MJ `Entity Permissions` on a dependency's entities) is allowed, exactly as we already ship filtered grants on `Committees: Committees`. | Collaboration's and Voting's designs expect apps to ship their own type rows; Committees' precedent. `CLAUDE.md` rule 7 is reworded to say so (plan Task 1). |

## 2. The integration contract (applies to every app below)

Credentialing already isolates organizations from one another and hides reviewer identities from
applicants (FR-1.1, FR-9.9, BR-13) without the `UI` role. Every integration keeps that true:

1. **No Credentialing role holds `UI`.** Grants on another app's entities are narrow and carry a row filter.
2. **Writes into another app happen in Credentialing server code**, as the system user or a named
   principal, after Credentialing's own standing checks — the pattern of `CreateCommittee` and
   `SetCommitteeMember`.
3. **Roster sync is desired-state reconciliation.** A pure function computes who should hold a seat
   from Credentialing rows; a reconciler adds and removes only the seats it owns (`SyncSource =
   'credentialing'`); it runs after the writes that change the roster and on the hourly sweep.
4. **Every new grant gets negative probes** in `cred-isolation` / `probe:isolation`: another
   organization's staff, an applicant, and an unassigned reviewer each read nothing.
5. **Payloads to automation carry IDs only.** Application content is read through Credentialing
   Actions bound to a live hook run (§4.4).

## 3. Dependency floors

| Dependency | Floor today | New floor | Why |
|---|---|---|---|
| MemberJunction | `>=6.1.0-edge.5` | `>=6.3.0` | PR #6763 (waiting steps, human-task providers, durable retry; migrations `v6.3.x`). Until 6.3.0 publishes, develop against the linked MJ `next`. Collaboration needs 6.2.1. |
| `mj-bizapps-common` | `>=5.62.0` | `>=5.66.0` | `ResolvePersonIDsForUsers` (used by `guards/PersonUserLink.ts`) is listed under Common Entities 5.66.0; Collaboration needs 5.65.0. |
| `mj-bizapps-collaboration` | — | `>=0.1.0 <1.0.0` | D2 |
| `mj-bizapps-forms` | — | `>=1.0.0 <2.0.0` | D7 |

## 4. Stage plan and hooks (D5)

### 4.1 Stage catalogue

The catalogue is the `Application.Status` CHECK. It gains three stages:

```
Draft → Submitted → [Screening] → In Review ⇄ Info Requested
      → [Site Visit] → [Team Report] → [Response to Report]
      → Committee → [Executive Sign-Off] → Decided → Closed
Withdrawn ← any stage before Decided
```

Bracketed stages are optional per version. Rules: `Response to Report` requires `Team Report`.
`Team Report` does not require `Site Visit` (a desk-review team can report). Staff move every optional
stage; the applicant moves `Draft → Submitted` and submits the response (which does not move the stage).

### 4.2 Stage plan

`ProgramVersionStage` holds one row per optional stage a version enables, with its settings:
`StageCode` and `WindowDays` (Response to Report: days the applicant has). Required stages have no
row. Two version-level settings complete the plan: `ProgramVersion.DecisionMode` (`Passive Window` |
`Panel Vote`) and `ProgramVersion.AIPreReviewOnSubmit` (the built-in hook, §4.4). The plan is Draft-only (BR-3) and
freezes with the version. `ProgramVersion.RequiresScreening` and `RequiresExecutiveApproval` stay,
written by the same operation that saves the plan, so existing reads stay true (additive-only).

`ApplicationLifecycleRules.CanTransition` takes a `StagePlan` instead of the two booleans, and
`ApplicationEntityServer` enforces it on every status write (MJ's rule: the entity decides which moves
are legal; the workflow decides when). The next
stage is "the next enabled stage in catalogue order"; return edges are only `Info Requested ⇄ In Review`.

### 4.3 Application kinds

`Application.Kind`: `Initial` | `Renewal` | `Monitoring Report` | `Interim Report` | `Substantive Change`.
`IsRenewal` stays, kept equal to `Kind = 'Renewal'` by `ApplicationCreation`. Follow-up kinds (the last three) carry a chosen
subset of the version's standards (`ApplicationStandardScope`), run `Submitted → In Review → Decided`
with a staff **Resolve follow-up** instead of the committee path, unless the version sets
`FollowUpRequiresCommittee`. `UQ_Application_OneLive` gains `Kind` and covers only `Initial` and `Renewal`, so
follow-ups run beside a renewal and beside each other; `CanStart` follows the same rule.

### 4.4 Hooks

`ProgramVersionHook` binds an MJ target to a stage boundary:

| Column | Values |
|---|---|
| `StageCode` | a catalogue stage from `Submitted` to `Executive Sign-Off` — never `Draft` (a Draft has no stage entry to fire on; eligibility before submission is Forms intake or a `Before Submission` assessment) and never a terminal stage |
| `HookPoint` | `On Enter` · `Gate` (must pass before the stage is left) · `On Signed` · `On Issued` · `On Cycle Opened` |
| `TargetKind` / target | `Action` (`ActionID`) · `Agent` (`AgentID`; Flow agents are agents) |
| `IsBlocking` | Gate hooks only |
| `TimeoutHours` (required on Gate hooks), `OnFailure` | the target node's `timeoutSeconds`; on a failure or timeout: `Hold` (Needs Review) · `Pass With Flag` · `Fail` |
| `Sequence`, `Name` | ordering and display |

Bindings are Draft-only and freeze with the version, so an application always runs the hooks its
version declared.

**Execution is MJ's, not ours.** Credentialing ships `RunMode = 'Durable'` Entity Actions on the rows
every boundary already writes — `Application Stage Changes` (create), `Decisions` (Status → Signed),
`Credentials` (create), `Cycles` (Status → Open) — bound to the Action `Credentialing: Start Hooks`.
Durable dispatch is tied to the transaction that wrote the row, so a rolled-back move fires nothing and
a restart loses nothing. A durable entity action runs as the user who saved the row (the applicant, staff, the signer), so
`Start Hooks` ignores that user: it writes Credentialing rows as the system user, like every other
background writer here, and submits the graph with the `Credentialing Automation` user as its principal,
so the customer's target runs as that narrow user. Per matching hook it
supersedes any earlier running run of the same hook on the application, commits the new `HookRun`,
then submits a code-built task graph and stores its `ParentTaskID`; a durable retry submits any run
still missing one, so a crash between the two steps strands nothing: the customer's
Action or Agent node (`timeoutSeconds` from `TimeoutHours`, `failureSemantics: 'edges'`), then
`Credentialing: Finish Hook Run` on the success edge and on the failure edge. `HookRun` keeps only
the correlation (`ParentTaskID`) and the outcome; there are no claim, attempt or lease columns and no
sweep step.

**Hook principal.** Hooks run as the `Credentialing Automation` user, which holds only the
`Credentialing Automation` role. That role can do nothing except call the Credentialing hook Actions,
and each of those Actions requires a `HookRunID` that is `Running` and names the application it
touches. No live run, no access. This replaces a per-organization principal.

**Hook Actions** (in `packages/Actions`, the first actions the package ships):

| Action | Does |
|---|---|
| `Credentialing: Get Hook Context` | Returns the run's application, subject, program and stage as IDs and display fields, plus confirmed answers for the standards the hook's stage covers. Never reviewer identities. |
| `Credentialing: Record Check Result` | Writes an `ApplicationCheck` (`Passed` · `Failed` · `Needs Review`, summary, optional evidence document) and completes the run. |
| `Credentialing: Post Observation` | Writes a proposed, Internal-lane agent observation through `ObservationWriter` (BR-1, BR-11). |
| `Credentialing: Start Hooks` / `Credentialing: Finish Hook Run` | Internal: the durable Entity Actions' target, and the completion node of every hook graph. Not offered as hook targets. |

**Gates.** A stage with blocking Gate hooks can be left only when every one has a current
`ApplicationCheck` that is `Passed`, or that staff overrode with a reason. Gate state is stored rows;
the state machine never reads workflow state.

**Completion.** The graph's own `Finish Hook Run` node is the only writer of a run's final status, so
nothing polls. `Record Check Result` writes only the check, tied to its run; a gate counts only the
check of its latest run for the current stage entry, so a result from an earlier entry never passes it.
A gate hook that finishes without a result, fails, or is ended by staff (`EndHookRun`) records
`Needs Review`, which staff can override with a reason.

**People in customer workflows.** Credentialing registers a human-task provider
(`@RegisterClass(BaseHumanTaskProvider, 'Credentialing')`). A customer workflow's Human step with
`provider: 'Credentialing'` and `providerConfiguration.ApplicationID` appears as a staff work item on
that application's checks panel; staff complete it there. Completing it commits the staff task, and a
durable trigger on that row calls `TaskGraphWaitingSteps.CompleteWaitingStep`, so a crash after commit
still releases the workflow.

**Built-in hook.** The existing AI pre-review on submission becomes the first hook a version can show,
disable or keep: the `ReviewSubmission` subscriber stays, gated by `ProgramVersion.AIPreReviewOnSubmit`
(no MJ target).

### 4.5 Retiring hand-rolled plumbing (Phase 8)

MJ's workflow guide ("pick the substrate before writing one") rules out app-owned status sweeps,
claim/attempt columns and outbox tables. The review-to-release build has several; each moves to the
substrate MJ assigns, behind the same Credentialing operations:

| Today | Moves to |
|---|---|
| `ApplicationEvents` submission outbox + `ApplicationEvents.Redispatch` | durable Entity Action on `Applications` (Status → Submitted) |
| `Notifications.Deliver` over `NotificationLog` | WorkQueue topic `credentialing.notifications` |
| `ReviewRunQueue`, `ReadingQueue` (claims, attempts) | WorkQueue topics, `Exclusive` partition per application / subject |
| `SignAndIssue.CompleteLetters` | durable Entity Action on `Decisions` (Status → Signed) |
| `RenewalSweep.Hourly`, `AgreementStatistics.Hourly`, `SweepRun` / `SweepClaims` | scheduled Record Processes |
| `CommitteeWindow.AdvanceDue` | a scheduled Record Process over applications whose committee window has closed |
| `Replay.Advance` | a task graph per evaluation run |

Each move ships drain-first: the old sweep keeps handling rows created before the switch for one release, a one-off drain re-dispatches what it still owns, and the next release removes it.

**Use a Credentialing hook for workflows; audit tables stay append-only.** `ApplicationStageChange` and `CredentialStatusChange` are append-only
and written by every move for audit history, but customers must bind workflows (`Workflow.Save`) via Credentialing
hooks (`On Enter`, `Gate`, `On Signed`, `On Issued`, `On Cycle Opened`, run as `Credentialing Automation`) rather than `EntityEvent` triggers on Credentialing tables — record-change triggers execute as the row-saving caller (`Credentialing Staff`), who holds no agent grants (FR-19.3, documented in `docs/automation.md`).

## 5. Collaboration (D2)

**Space types** (shipped as `metadata/space-types/`, entity `MJ_BizApps_Collaboration: Space Types`):

| Code | Anchored to | Parent | Sealed | Who is seated |
|---|---|---|---|---|
| `credential-application` | Application (role `primary`) | none | — | the system user (owner; the principal `CreateCommittee` already writes as); staff of the subject's accrediting organization (`member`) |
| `review-panel` | Application (role `review-panel`) | the application space | yes | staff (`member`); reviewers with a non-withdrawn assignment (`member`) |
| `site-visit-team` | Review Team | the application space | yes | staff; the site-visit team's members |
| `oral-board` | Review Team | the application space | yes | staff; the oral board's examiners |

All four: `Discoverability = Hidden`, `JoinMode = InviteOnly`, `DefaultAgentRetrieval = ExcludedEntirely`
(no space agent reads applicant material until Collaboration ships audience-bounded retrieval),
`WorkPanel = 1` (Tasks through the space), one server driver class `CredentialingSpaceServerDriver`
and one UI driver `CredentialingSpaceUIDriver`.

**Server driver** refuses: creating a credentialing space by hand; any seat change not made by the system
user; seating a contact of the subject (defence in depth over the conflict gate); adding a
Credentialing record as a space item (evidence stays in Credentialing; `SpaceItem` is unique per
record). It resolves the anchor parent of the three sealed types to the application space.

**Sync** (`CollaborationSync`): `RosterRules.DesiredSeats` (pure) → reconcile. `EnsureSpaceForRecord`
does not seat the owner, so the reconciler seats the system user as owner first, then grants every other
seat as that owner (Active immediately). It runs from durable Entity Actions on the rows that change a roster
(assignments, review teams, organization memberships, application status) and from a nightly
scheduled Record Process over live applications that repairs drift. It closes the application
space when the application reaches `Closed` or `Withdrawn`.

**Access.** Credentialing Staff and Credentialing Reviewer get Collaboration's own row-filtered grants
(the filters behind `fnCollaborationAccess`) and access to the Collaboration application. Applicant and
Committee roles get nothing in Collaboration.

**UI.** The space shows an **Application** tab (a `BaseSpaceTab`) that renders what the viewer's
Credentialing standing allows, through existing operations. Credentialing's pipeline detail and review
workspace show **Open team space** for spaces the caller is seated in (`GetTeamSpaces`).

## 6. Organization accreditation

| Need | Model |
|---|---|
| Review team with a chair | `ReviewTeam` (Application, `Kind`: `Desk Review` · `Site Visit` · `Oral Board`, `Name`, `Status`). `ReviewAssignment` gains `ReviewTeamID` and `Role` (`Chair` · `Member` · `Observer` · `Trainee`); one active Chair per team. |
| Site visit | `SiteVisit` (Application, ReviewTeam, start, end, `Format` `On Site` · `Virtual` · `Hybrid`, location text, agenda, `Status` `Planned` · `Confirmed` · `Completed` · `Cancelled`). Logistics are tasks in the site-visit-team space. |
| Team report → response | `TeamReport` (Application, ReviewTeam, body, included findings, `Draft` · `Submitted` · `Released`). The chair submits; staff release it to the applicant, author shown as "Review team". `ReportResponse` (TeamReport, body, cited library documents frozen at submission). |
| Graded outcomes | `ProgramOutcome` per program (`Code`, `Label`, `Disposition` = `Approved` · `Deferred` · `Denied`, `Standing`, `RequiresConditions`). `Decision.Outcome` stays the disposition and drives issuance unchanged; `Decision.ProgramOutcomeID` picks the wording and the standing. Defaults per program type are written on program creation. |
| Standing | `Credential.Standing`: `Full` · `Conditional` · `Probation`, set at issue, changed by staff with a reason (recorded in `CredentialStatusChange` with `ChangeKind = 'Standing'`). |
| Conditions and monitoring | `DecisionCondition` (Decision, body, due date, `Open` · `Submitted` · `Met` · `Not Met` · `Waived`, standard lineages it concerns, monitoring application). A condition is met through a **Monitoring Report** follow-up application scoped to its standards; resolving that application resolves its conditions. Overdue conditions notify staff from a daily scheduled Record Process over open conditions. |
| Scope of accreditation | `CredentialScope` (Credential, Common Organization site, label). Staff pick sites (child organizations of the subject's party organization) on the decision; issuance copies them. The public verification page lists them. |
| Conflict of interest | `ReviewAccess.ConflictedUserIDs` also returns users whose Common Person has an `Active` `Employee`, `Board Member` or `Consultant` relationship to the subject's party organization, its parent or its children. Every gate that uses it (assignment, committee standing, signatory) inherits the change. |

## 7. Forms intake (D7)

A program version may name an **intake form** (`ProgramVersion.IntakeFormID`). The Credentialing
Action `Credentialing: Create Application From Intake` is added to that form's automations after
`Forms: Upsert Respondent Person`. Idempotent on `FormResponseID`, it creates (or reuses) the Subject
for the respondent's Person, invites the respondent as the subject's contact, and creates the Draft
application with `IntakeFormResponseID`. A disqualification ending never reaches it. The
`Forms Automation Runner` role gets Create on exactly the rows the Action writes; the Action itself
reads the form response with `loadFormResponseContext`. References from named third parties stay out
of scope until Forms has per-recipient links.

## 8. Registry view for Referrals

Referrals' `BizAppsCredentialingBridge` takes the **first** `MJ_BizApps_Credentialing:` entity by name
and needs `PersonID`, `CredentialCode`, `Status`, `ExpiresAt`. Credentialing ships a view entity
`MJ_BizApps_Credentialing: Accredited Credentials` (sorts before `Accrediting Organizations`):
one row per Person-subject live credential, `CredentialCode` = the program's credential prefix,
`Status` mapped to `Active` · `Expired` · `Revoked`, `Suspended` shown as `Pending`, no
`OrganizationID` column. The same view backs FR-12.7's registry export. Its `EvidenceURL` is the public verification page (FR-12.6), which the review-to-release build does not have yet; Phase 3 adds it (`Credential.VerificationToken`, a pre-auth route, an organization-branded page). Credentials recorded as issued
by an external body (FR-12.3, `IssuingSource = 'External Issuer'`) ship with it.

## 9. Optional add-ons

### 9.1 Panel vote (`bizapps-credentialing-voting`)

Core defines `BasePanelVoteProvider` (abstract, ClassFactory key `Panel Vote`) and `PanelVote`
(Application, provider, external election ID, `Open` · `Passed` · `Failed` · `Tied` · `Void`). A
version cannot activate with a `Panel Vote` Committee stage unless a provider is registered. On
entering Committee a durable trigger asks the provider to open a ballot, keyed on the stage change so a
retry never opens a second one (an empty conflict-free roster opens nothing and notifies staff); the result is recorded through the core operation
`RecordPanelResult`; the committee window then advances only on `Passed` with a drafted decision, and
any other result holds the application for staff. Eligible voters = the version committee's active
members minus `ConflictedUserIDs`, as Common Person IDs. The bridge registers a Voting election type
`credentialing-panel` (Secret by default, Motion contest, threshold from `ProgramVersion.PanelVoteThreshold`) whose driver
calls `RecordPanelResult` from `OnResultsCertified`.

### 9.2 Assessments and Caliber (`bizapps-credentialing-caliber`)

Core adds the `Assessment` response type with vendor-neutral `AssessmentResult` rows (source, score,
passed, optional `RubricEvaluationID`), an `AssessmentTiming` (`Before Submission` gates submit;
`During Review` gates leaving In Review), and **oral boards**: an `Oral Board` review team whose
examiners each submit a core Rubric evaluation; core computes the consensus and records the result.
The Caliber add-on ships hook Actions that mint a Caliber interview invite for an assessment standard
and a `ReviewAdvanceDriverBase` subclass that records the result after Caliber's human review. AI
examiners decide nothing on their own: a Caliber result is recorded only after Caliber's human review.

## 10. FRD edits

- §2.3: drop "fee requirements"; add organization accreditation workflow (review teams, site visits, team report and response, graded outcomes, conditions, scope).
- §2.4: "Process payments" row → "Collect fees or payments — out of scope; a separate decision". "Provide a general workflow engine" row → the D5 wording. "BizApps Ethics" → BizApps Issues as the interim case record; LXP row unchanged but marked "no LXP app exists yet".
- FR-2.3/2.4, FR-4.14, FR-4.16: remove Fee standards.
- FR-11.3: outcome vocabulary per program (`ProgramOutcome`), standing, conditions.
- FR-19.3: `ApplicationStageChange` / `CredentialStatusChange` audit rows plus customer workflows and actions bound via Credentialing hooks per §4.4 (not `EntityEvent` triggers on Credentialing tables).
- §8: add Collaboration, Voting (optional bridge), MJ Rubrics; Caliber marked optional add-on; Orders row removed; Tasks row per D8.
- Appendix A: the §4.1 state machine, follow-up kinds, condition and standing state machines.

## 11. Open decisions (owner: product)

1. Reference scenarios for Phase 3 and Phase 7 (one organization program, one board-certification program).
2. Default secrecy for panel votes: Secret or Confidential.
3. Whether Credentialing is offered free (then Collaboration, Forms and Voting must be too).
4. Whether conditions should also appear in host-wide Tasks lists once Tasks ships organization-scoped permissions (D8).
