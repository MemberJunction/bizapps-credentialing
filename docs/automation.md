# Automation

## Stage plan

Each `ProgramVersion` declares a forward stage path via `ProgramVersionStage` rows and two version-level columns on `ProgramVersion`:

- **Fixed stages (always present, ordered)**: `Draft` → `Submitted` → `In Review` → `Committee` → `Decided` → `Closed` (plus the non-linear pause state `Info Requested` from active review stages and terminal `Withdrawn`).
- **Optional stages (`ProgramVersionStage.StageCode`)**:
  - `Screening` (between `Submitted` and `In Review`; mirrored to `ProgramVersion.RequiresScreening` for compatibility).
  - `Site Visit` (after `In Review`).
  - `Team Report` (after `Site Visit`, or after `In Review` when `Site Visit` is off).
  - `Response to Report` (after `Team Report`, with required positive integer `WindowDays` stored on the stage row; validation refuses `Response to Report` when `Team Report` is disabled or `WindowDays < 1`).
  - `Executive Sign-Off` (after `Committee`, before `Decided`; mirrored to `ProgramVersion.RequiresExecutiveApproval`).
- **Follow-up application paths** (`Monitoring Report`, `Interim Report`, `Substantive Change`): travel `Draft` → `Submitted` → `In Review`, then enabled post-review stages (`Site Visit` → `Team Report` → `Response to Report`), then `Committee` (when the program/version requires committee review for follow-ups) or `Decided`, then `Closed` (`StagePlanRules.ForwardPath`).
- **Version-level workflow settings**:
  - `DecisionMode`: `'Passive Window'` (supported today via `CommitteeWindow`) or `'Panel Vote'` (disabled in Program Studio until the panel-vote add-on is installed; refused by `SaveStagePlan` if selected).
  - `AIPreReviewOnSubmit`: boolean controlling whether `SubmitApplication` enqueues the built-in AI pre-review upon entering `Submitted`.
- **Immutability & cloning**: `SaveStagePlan` writes `ProgramVersionStage` rows and `DecisionMode`/`AIPreReviewOnSubmit` only on `Draft` versions (`AuthoringLock.ForVersion`). `Active` and `Retired` versions are locked; cloning a version copies its `ProgramVersionStage` rows and `ProgramVersionHook` bindings onto the new `Draft`, and activating a version re-validates the stage plan (`StagePlanRules.Validate`).

## Hook points

`ProgramVersionHook` binds external automations (platform **Actions** or **AI Agents**) to lifecycle events on a `ProgramVersion` (`SaveHook`, `DeleteHook`, `ListHookTargets`):

A hook is written only through those operations. `SaveHook` checks the binding (`HookRules.ValidateBinding`), refuses the internal Credentialing actions as targets and requires an Active target; the entity's server class refuses any save or delete made outside an operation, so the generated GraphQL mutations cannot bind a hook.

| Hook point (`HookPoint`) | Stage scope (`StageCode`) | Blocking (`IsBlocking`) | Timeout (`TimeoutHours`) | When triggered |
|---|---|---|---|---|
| `On Enter` | Required — one of the 8 active `HOOKABLE_STAGES` (`Submitted`, `Screening`, `In Review`, `Site Visit`, `Team Report`, `Response to Report`, `Committee`, `Executive Sign-Off`) | `false` (informational; failures never block stage exit) | `null` | Transactional inside `HookTriggers.Enqueue` whenever an application enters `StageCode` via submit, advance, or `ResumeReview`. |
| `Gate` | Required — one of the 8 `HOOKABLE_STAGES` | `true` (checked on stage exit / `CommitteeWindow` / `SendToExecutive`) | Positive hours (converted to `policy.timeoutSeconds = TimeoutHours * 3600` on the TaskGraph target node) | Same `On Enter` entry boundary when entering `StageCode`; blocks forward exit from `StageCode` until the current run's `ApplicationCheck` for that entry is `Passed` (or overridden). |
| `On Signed` | `null` | `false` | `null` | When an application decision is signed (`Decision` row signed). |
| `On Issued` | `null` | `false` | `null` | When a `Credential` row is issued by the Credentialing product (`SignAndIssue`, `RenewalSweep`); `ImportBundle` and `RecordExternalCredential` do **not** trigger hooks. |
| `On Cycle Opened` | `null` | `false` | `null` | When a renewal `Cycle` row opens. |

Matching hooks for a trigger are selected by `HookRules.ForTrigger` ordered by `(Sequence ASC, ID ASC)`. Both `On Enter` and `Gate` hooks must target an `Active` Action (`MJ: Actions.Status = 'Active'`) or `Active` Agent (`MJ: AI Agents.Status = 'Active'`), and `ListHookTargets` excludes `CREDENTIALING_INTERNAL_ACTION_NAMES` so staff only bind domain automations.

## Hook Actions and parameters

Hook targets interact with Credentialing exclusively through three public domain Actions (`AuthorizesCaller = true`), all verified against live `Running` `HookRun` records by `HookRunAccess`:

1. **`Credentialing: Get Hook Context`**
   - **Inputs**: `HookRunID` (scalar string, required), `ApplicationID` (scalar string, optional — verified when supplied).
   - **Output**: `Context` (JSON string matching `HookContext`: `ApplicationID`, `SubjectID`, `SubjectName`, `SubjectType`, `ProgramName`, `ProgramType`, `VersionLabel`, `Kind`, `StageCode`, `Credential` summary if credential-only, and `Answers[]` with standard code/text/response/citation excerpts).
   - **Guarantee**: Works for both application-scoped runs and credential/cycle-only runs (`On Issued`, `On Cycle Opened`); never exposes reviewer, committee, or staff names or emails (`cred-hooks.8`).

2. **`Credentialing: Record Check Result`**
   - **Inputs**: `HookRunID` (required), `ApplicationID` (optional — checked when supplied), `Result` (required string: `'Passed' | 'Failed' | 'Needs Review'`), `Summary` (required string), `EvidenceDocumentID` (optional UUID of a `Subject`-owned `EvidenceDocument`).
   - **Behavior**: Requires an application-bound `Running` `HookRun` (`RequireApplicationRunning`; credential-only runs without an `ApplicationID` are refused with `Record not found.` at `cred-hooks.7`). Marks any prior `IsCurrent = 1` `ApplicationCheck` for `(ApplicationID, ProgramVersionHookID)` not current, inserts a new `IsCurrent = 1` `ApplicationCheck` linked to `HookRunID`, and leaves `HookRun.Status` unchanged (`Finish Hook Run` owns final run status).

3. **`Credentialing: Post Observation`**
   - **Inputs**: `HookRunID` (required), `ApplicationID` (optional), `StandardCode` (required — scoped to the application's `ProgramVersion`), `ObservationType` (required: `'Comment' | 'Discrepancy' | 'Finding' | 'Flag' | 'Recommendation'`), `Severity` (required: `'Low' | 'Medium' | 'High'`), `Body` (required), `Excerpt` (optional quoted excerpt).
   - **Behavior**: Inserts an `Internal`-lane, `Status = 'Open'` (`proposed`) `ReviewObservation` with `AuthorType = 'Agent'` and `AgentName = hook.Name` through `ObservationWriter.WriteHookObservation` (`cred-hooks.9`).

*(Five internal orchestration Actions — `Credentialing: Start Hooks`, `Credentialing: Run Workflow Agent`, `Credentialing: Finish Hook Run`, `Credentialing: Clean Up After Withdrawal`, and `Credentialing: Signal Staff Task` — require `SystemUser` / `Credentialing Automation` as appropriate and are filtered out of `ListHookTargets`.)*

## Engine and principal

Stage and credential-event hooks execute under a dedicated automation principal (`credentialing.automation@memberjunction.local`) holding the `Credentialing Automation` role.

- **Principal isolation**: `Credentialing Automation` holds zero grants on any `MJ_BizApps_Credentialing:*` entity (verified by `cred-isolation.11`). Direct `RunView` or `GetEntityObject` calls against Credentialing entities as this user return nothing / fail authorization.
- **Role grants**: All non-Credentialing grants on `Credentialing Automation` carry row-level security filters:
  - `MJ: Actions` — Read (`Credentialing: Automation Actions`: the seven Credentialing hook actions, any Action referenced by `ProgramVersionHook.ActionID` on an `Active` or `Retired` `ProgramVersion`, and the actions the agents bound to such a hook use, in their steps or as agent actions).
  - `MJ: Action Authorizations` — Read (`Credentialing: Automation Action Authorizations`: the authorizations of the actions above). MemberJunction reads them as this user before it starts a hook's task graph and refuses the graph when it cannot. An action a customer binds to a hook therefore needs an authorization the `Credentialing Automation` role holds, unless its class declares `AuthorizesCaller = true`.
  - `MJ: Action Execution Logs` — Read, Create, Update (`Magic Link: Own Rows by UserID`).
  - `MJ: AI Agents` — Read (`Credentialing: Automation Agents`: agents bound to `ProgramVersionHook.AgentID` on an `Active` or `Retired` `ProgramVersion`).
  - `MJ: AI Agent Runs` — Read, Create, Update (`UI: Own AI Agent Runs`).
  - `MJ: AI Agent Run Steps` — Read, Create, Update (`UI: Own AI Agent Run Steps`).
  - `MJ: AI Prompt Runs` — Read, Create, Update (`Magic Link: Own Rows by UserID` — `UserID = '{{UserID}}'`, used directly on prompt run inserts by `BaseModelRunner` where `UI: Own AI Prompt Runs` step-join would reject `CheckCreateRLS`).
  - Agent children (`MJ: AI Agent Prompts`, `MJ: AI Agent Actions`, `MJ: AI Agent Steps`, `MJ: AI Agent Configurations`, `MJ: AI Agent Modalities`) — Read (`Credentialing: Automation Agent Children`: rows whose `AgentID` is bound to an `Active` or `Retired` `ProgramVersionHook`).
  - `MJ: AI Agent Rubrics` — none. An agent's rubric self-check (`Purpose = 'SelfCheck'`) is therefore skipped in a hook run: MemberJunction logs that the lookup failed and the run continues.
  - `MJ: AI Agent Step Paths` — Read (`Credentialing: Automation Agent Step Paths`: rows whose `OriginStepID` belongs to an admitted agent step).
  - Shared AI & Template catalogs (`MJ: AI Prompts`, `MJ: AI Prompt Models`, `MJ: AI Prompt Types`, `MJ: AI Prompt Categories`, `MJ: AI Models`, `MJ: AI Model Types`, `MJ: AI Vendors`, `MJ: AI Model Vendors`, `MJ: AI Vendor Type Definitions`, `MJ: AI Model Costs`, `MJ: AI Model Price Types`, `MJ: AI Model Price Unit Types`, `MJ: AI Usage Types`, `MJ: AI Modalities`, `MJ: AI Model Modalities`, `MJ: AI Agent Types`, `MJ: AI Configurations`, `MJ: AI Configuration Params`, `MJ: Templates`, `MJ: Template Contents`, `MJ: Template Params`, `MJ: Template Categories`, `MJ: Template Content Types`) — Read (`Credentialing: Automation AI Catalog`).
  - `MJ: Task Types` — Read (`Credentialing: Automation Workflow Task Type`: `Name = N'AI Workflow'`).
  - `MJ: Tasks` — Read, Create, Update (`Credentialing: Automation Tasks`: parent rows whose `InputPayload.submittedByUserID` matches `{{UserID}}` and their child tasks).
  - `MJ: Task Dependencies` — Read, Create, Update (`Credentialing: Automation Task Dependencies`: edges whose `TaskID` belongs to a graph submitted by `{{UserID}}`).
- **Transactional internal triggers**: Operations submit one-node durable TaskGraphs for `Credentialing: Start Hooks` and `Credentialing: Clean Up After Withdrawal` via `HookTriggers.Enqueue` / `HookTriggers.EnqueueWithdrawalCleanup` inside the triggering `OperationWrite.Run` transaction (`Provider = scope.Provider`, `ContextUser = SystemUser`), so rolled-back operations leave zero `MJ: Tasks` rows (`cred-hooks.11`, `cred-hooks.15`) and `Credentialing Staff` / `Credentialing Applicant` hold no grants on `MJ: Tasks`, `MJ: Task Dependencies`, `MJ: Task Types`, or `MJ: Actions`.
- **Principal spike result (Task 6)**: Running a MemberJunction `Flow` agent via `AgentRunner.RunAgent` with `contextUser` set to `credentialing.automation@memberjunction.local` invokes `ActionEngineServer.Instance.Config(false, contextUser)` inside `BaseAgent`, so Action steps execute with `Params.ContextUser` equal to the automation user and record `ActionExecutionLog.UserID = automationUser.ID` (`cred-hooks.10`). End-to-end graph dispatch of a Loop LLM agent similarly records `AIAgentRun.UserID = automationUser.ID` and executes `Credentialing: Record Check Result` as that principal (`cred-hooks.36`).
- **Action authorization and system writes**: Hook Actions set `AuthorizesCaller = true`. Context/result/observation Actions enforce `HookRunAccess.RequireRunning` / `HookRunAccess.RequireApplicationRunning` against the caller's `ContextUser` (requiring `Credentialing Automation` and a live `Running` `HookRun`); lifecycle orchestration Actions require `SystemUser` (and `Credentialing Automation` for `Start Hooks` / `Finish Hook Run`), and perform Credentialing reads and writes as `SystemUser.Get(...)` inside `OperationWrite.Run` and `AuthoringLock`.
- **One provider per run**: The task-graph dispatcher runs several actions at once and hands them no `Provider`. Credentialing's provider-using actions extend `OwnProviderAction`, which then runs each on a provider of its own (`CredentialingServices.InBackground`), so overlapping runs never share a transaction and their application locks exclude each other.
- **Task graph workflow name column**: `TaskGraphService.persistParent` writes `TaskGraphSpec.workflowName` to **`MJ: Tasks.Name`** on the parent task row (`ParentID IS NULL`, `TypeID` = `'AI Workflow'`). `HookGraphs.BuildSpec` sets `workflowName = "Credentialing hook run <HookRunID>"` (with `reasoning = "Credentialing hook: <HookName>"`), so `StartHooks` adopts an orphaned submission before resubmitting by querying `MJ: Tasks` where `ParentID IS NULL AND Name = 'Credentialing hook run <HookRunID>'` (`cred-hooks.22`).

## Payloads are IDs-only

`HookGraphs.BuildSpec` (`packages/CoreEntitiesServer/src/hooks/HookGraphs.ts:51-56`) constructs the `inputPayload` of the target node (`TaskNode.Action` or `TaskNode.Agent`) strictly from opaque identifiers:

```json
{
  "HookRunID": "<hook-run-uuid>",
  "ApplicationID": "<application-uuid-or-null>",
  "SubjectID": "<subject-uuid>",
  "StageCode": "<stage-code-or-null>"
}
```

No subject names, emails, answers, file bytes, or staff/reviewer/committee identities ever enter `MJ: Tasks.InputPayload` or task-graph audit tables. When an agent or Action needs domain data, it calls `Credentialing: Get Hook Context` with its `HookRunID`, which checks that the `HookRun` is still `Running` and strips reviewer, committee, and staff identities before returning `Context`.

## Gates, failure policies, overrides, and `EndHookRun`

- **Check lifecycle**: Every `Gate` hook on the active stage requires an `IsCurrent = 1` `ApplicationCheck` whose **`HookRunID` matches the latest `HookRun` for the current stage entry** (`GateRules.CanLeave` evaluated by `AdvanceApplication`, `CommitteeWindow`, and `SendToExecutive`) with `Result === 'Passed'` or a non-null `OverriddenAt` (`cred-hooks.25`, `.26`, `.28`). Entering a stage a second time (for example `Info Requested` → `In Review`) creates a new `HookRun`, so a `Passed` check from an earlier entry does not satisfy the re-entered gate (`cred-hooks.26`).
- **`OnFailure` policies (`HookRules.FailureCheck`)**: When a target fails, becomes inactive, or refuses/fails to complete:
  - `Hold` (default): writes `Result = 'Needs Review'` on a blocking Gate check, pausing stage exit until staff intervenes.
  - `Fail`: writes `Result = 'Failed'` (also blocks stage exit and surfaces failure).
  - `Pass With Flag`: writes `Result = 'Passed'` with an explanatory summary prefix so automated progress continues with an audit trail.
  - Non-blocking `On Enter` hooks write `Result = 'Failed'` without blocking stage exit (`cred-hooks.16`).
- **Missing gate recovery (`RunStageHooks`)**: If `HookTriggers` fails to start a blocking gate run on stage entry (leaving `HasMissingGateRun = true` in `GetApplicationDetail`), staff can click **Run stage checks** (`Credentialing.RunStageHooks`) in Pipeline (`cred-hooks.21`, `.34`).
- **Way out of a stuck gate (`EndHookRun` and `OverrideCheck`)**:
  - **Stuck `Running` run**: A run that passes its hook's `TimeoutHours`, counted from when the run started, is ended by the server's five-minute sweep (`HookRuns.EndOverdue`): it is marked `Failed`, follows its `OnFailure` policy, and its task graph is cancelled (`cred-hooks.37`). Work already under way may still complete, but it cannot change an ended run. Staff can still end a run early with **End run** (`Credentialing.EndHookRun`), which cancels the workflow task graph (`HookGraphs.Cancel`), marks the `HookRun` `Failed`, and for a blocking `Gate` writes a `Needs Review` `ApplicationCheck` carrying the staff reason (`cred-hooks.21`).
  - **Staff override**: Once a check is `Needs Review` or `Failed` (including one written by `EndHookRun` or `OnFailure`), staff open **Override** (`Credentialing.OverrideCheck`), enter a required reason, and confirm (`AuthoringLock.ForApplication`, `cred-hooks.25`, `.27`). Overriding does not alter `Result` (still `'Needs Review'` or `'Failed'`), records `OverriddenByUserID`, `OverriddenAt`, and `OverrideReason`, and appends the override reason to the stage change note when advancing (`cred-hooks.25`).

## Why customer workflows use Credentialing hooks instead of `EntityEvent` triggers

Use a Credentialing hook. A record-change trigger on a Credentialing table runs as whoever saved the row, and hooks carry the lifecycle context (stage, gate, run record) a raw row change does not.

Customer workflows (`Workflow.Save`, compiled to a `Flow` agent) attach to Credentialing lifecycle events through `ProgramVersionHook` (`On Enter`, `Gate`, `On Signed`, `On Issued`, `On Cycle Opened`), verified end-to-end by `cred-hooks.35` (a `Workflow.Save` workflow bound as an `On Enter` hook on `Committee` runs once per `Committee` entry under `credentialing.automation@memberjunction.local`). Direct `EntityEvent` subscriptions (`WorkflowSpec.triggers` with `type: 'EntityEvent'` on `ApplicationStageChange` or `CredentialStatusChange`) cannot run workflows on Credentialing tables for two platform reasons verified in `../mj` and `../logs/mjapi.log`:

1. **`EntityEvent` actions executed as the row-saving caller (`Credentialing Staff`), who holds no agent or action-log grants.** `AdvanceApplicationServerOperation` writes `ApplicationStageChange` (`PipelineSupport.ts:126-138`) under `user` (`staff.a@example.test`), so `GenericDatabaseProvider.HandleEntityActions` (`../mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:986-993`) → `EntityActionInvocationSingleRecord.InvokeAction` (`../mj/packages/Actions/Engine/src/entity-actions/EntityActionInvocationTypes.ts:382,400-414`) runs `Execute Agent` as `staff.a@example.test`. `ActionEngineServer.StartActionLog` (`../mj/packages/Actions/Engine/src/generic/ActionEngine.ts:946`) fails (`BaseEntitySaveQueue.Insert(MJ: Action Execution Logs) failed: User: staff.a@example.test ... Does NOT have permission to Create MJ: Action Execution Logs records.`), and `ExecuteAgentAction.InternalRunAction` (`../mj/packages/Actions/CoreActions/src/custom/ai/execute-agent.action.ts:76-80`) → `AgentRunner.RunAgent` (`../mj/packages/AI/Agents/src/AgentRunner.ts:317`) → `BaseAgent.initializeAgentRun` (`../mj/packages/AI/Agents/src/base-agent.ts:15256`, runtime `dist/base-agent.js:12745`) refuses agent run creation:
   - `[CRITICAL] [AgentExecution] Failed to create agent run record: ... Message":"User: staff.a@example.test (ID: AD8EE987-A680-4306-BD48-0E921B36FD16, Email: staff.a@example.test)\n Does NOT have permission to Create MJ: AI Agent Runs records.\n If you believe this is an error, please contact your system administrator."`
   Per Credentialing's no-`UI`-role isolation rule, no Credentialing role holds `MJ: Actions` or a write grant on the AI tables. Credentialing Staff hold only what Explorer's AI assistant needs to reach the Chief of Staff: read on `MJ: AI Agents` narrowed to `Credentialing: Staff Agents` (Collaboration's reach, Sage and the Chief of Staff), read on the AI catalog through `Credentialing: Automation AI Catalog`, a no-row `Credentialing: Engine Gate Only` read on agent notes and examples, cached results, credential bindings and vector stores (MJ's client AI engine loads only when every table it caches is readable), their own agent runs and steps, and their own `MJ: Action Execution Logs` (`Magic Link: Own Rows by UserID`). None of these lets an `EntityEvent` action run as the saver: that still needs `MJ: Actions` and Create on the logs.
2. **`Workflow.Save` defaults `ExposeAsAction = false`**: `WorkflowSpec` (`../mj/packages/AI/CorePlus/src/task-graph/workflow-spec.ts:109-124`), `ConvertTaskGraphToAgentSpec` (`../mj/packages/AI/CorePlus/src/task-graph/task-graph-to-agent-spec.ts:225-238`), and `WorkflowAgentWriter.PersistFlowAgent` (`../mj/packages/AI/AgentManager/core/src/workflow-agent-writer.ts:56-98`) persist `MJ: AI Agents.ExposeAsAction = 0`, while `WorkflowSpecSync.reconcileEntityEvent` (`../mj/packages/TaskGraph/src/WorkflowSpecSync.ts:273-316`, `:615-625`) binds `EntityEvent` to `Execute Agent`, so `ExecuteAgentAction.exposureRefusal` (`../mj/packages/Actions/CoreActions/src/custom/ai/execute-agent.action.ts:167-175`) refuses with `AGENT_NOT_EXPOSED` until an admin sets `ExposeAsAction = true` (after which only the staff permission refusal above remains).

## Engine limits

The MemberJunction task-graph limits that shaped Credentialing's automation in Phase 1, and where each stands:

1. **`policy.timeoutSeconds` is stored, not enforced.** MemberJunction 6.3 edge keeps a step's time limit with the step and applies it only where an isolation runner is configured, so a hung step runs on. Credentialing still sets it from `TimeoutHours`, and enforces the limit itself with the sweep step `HookRuns.EndOverdue` (above).
2. **An agent step reads its `InputPayload` from its prompt, and a Flow agent step does not wait.** `TaskGraphAgentRunner` writes the input into the prompt text, which an LLM agent reads but a deterministic Flow agent cannot bind from. An agent step whose target is a Flow agent also does not run it: MJ hands the workflow to the dispatcher and completes the step at once. A hook whose agent is a Flow agent therefore runs it through `Credentialing: Run Workflow Agent`, which runs the workflow in place with the step's input as its structured payload, so the hook ends when the workflow does and its time limit covers the whole workflow (`cred-hooks.37`, `.38`). A workflow with a step that pauses (a person's task, a wait, an external step or a queued loop) still goes to the dispatcher, and its hook ends when the workflow has started.
3. **Why application lifecycles stay off the task graph.** Every dispatcher pass still visits every active graph to settle and propagate it. That work grows with the number of open graphs, so multi-week application lifecycles stay as synchronous operations (`AdvanceApplication`, `CommitteeWindow`, `SignAndIssue`) that enqueue short-lived durable graphs per hook boundary.
4. **Identical idempotent steps coalesce.** Team-space reconciliation steps check `DurableSteps.IsSuperseded` and skip when a newer identical reconcile is queued, or is running and was claimed no earlier than they were; an organization walk asks again every 25 applications and stops once a newer walk has started. The dispatcher claims every ready step that fits in one pass, so a burst of saves on one organization used to start a burst of organization-wide walks that held every task slot at once.

## Where Credentialing's background work runs

| Work | Substrate | Trigger | Replaces |
|---|---|---|---|
| Lifecycle hooks (`On Enter`, `Gate`, `On Signed`, `On Issued`, `On Cycle Opened`) | Durable task graph | `HookTriggers.Enqueue` in the operation's transaction | — |
| Team-space reconciliation | Durable step (`Credentialing: Reconcile Team Spaces` / `… Organization Team Spaces`); nightly Record Process `Credentialing: Repair Team Spaces` | `DurableSteps.Enqueue` in the operation's transaction | — |
| Submission dispatch | Durable step `Credentialing: Dispatch Submission` | `ApplicationEvents.EnqueueDispatch` in `SubmitApplication`'s transaction | `ApplicationEvents.Redispatch` sweep (kept as the step's safety net, below) |
| Signed-decision letters | Durable step `Credentialing: Complete Letter` (the signing's own post-commit attempt stays the fast path) | Enqueued in the signing transaction | `SignAndIssue.CompleteLetters` sweep (kept as the step's safety net, below; still removes orphaned letter files) |
| Committee window | Record Process `Credentialing: Advance Committee Windows`, every 5 minutes | Applications at `Committee` whose window closed | `CommitteeWindow.AdvanceDue` sweep step (unregistered) |
| Renewals | Record Process `Credentialing: Advance Renewals`, hourly | `Active` / `Expired` credentials | `RenewalSweep.Hourly` sweep step (unregistered) |
| Agreement statistics | Record Process `Credentialing: Recompute Agreement`, hourly | Programs | `AgreementStatistics.Hourly` sweep step (unregistered) |
| Notifications | Work queue: topic `credentialing.notifications`, subscription `credentialing.notifications.deliver` | One message per `NotificationLog` row, published in the operation's transaction, deduplicated by `EventKey` | `Notifications.Deliver` sweep (kept as the queue's safety net, below) |
| AI review runs | Work queue: topic `credentialing.review-runs`, subscription `credentialing.review-runs.run` (`Exclusive` by application, `MaxAttempts` 3) | One message per inserted `ReviewRun` (`LockedRunScope.InsertRun`: `RequestReviewRun`, the submission subscriber, conversation replies, evaluation replays), published in that transaction; a run that stops wakes the runs of its application that waited on it | `ReviewRunQueue.Sweep` (kept as the queue's safety net, below) |
| Evidence reading | Work queue: topic `credentialing.reading`, subscription `credentialing.reading.read` (`Exclusive` by subject, `MaxAttempts` 3) | One message per document an upload leaves `Pending`, and per "Read again", published in that transaction | The reading sweep's requeue and drain (kept as the queue's safety net, below; orphan removal, contributed steps and the prefill-hook recovery still run there) |

**The five sweeps that stay are safety nets.** The tables, the durable steps and the queues arrive in the same release, so every row is its step's or its message's from the moment it is written; there is no earlier work to drain. A sweep takes a row only when the row is more than `SAFETY_NET_GRACE_MINUTES` (10) old, is still owed, and nothing live is working it (`queue/LiveWork.ts`): no durable graph of it that has not ended (`MJ: Tasks`), and no work-queue message naming it with a delivery still `Pending` or `InFlight`. That covers a step whose fast retries all failed within seconds and a message that was dead-lettered with its row still owed, and it means no row is worked by both paths. A younger row, or one with live work, is left alone.

**How the review-run and reading queues retry.** The queue owns the retry; the claim on the row stays the idempotency
guard. A delivery claims the run (or document) under its lock: a `Pending` row, or a `Failed` one that has not finished
when the message is redelivered. A failed attempt leaves the row `Failed` with the "will try again" note, claimable, and
the handler answers `Retry` with `RetrySpacingMinutes` × attempts (10, then 20 minutes); on the subscription's last
attempt, or the row's last, the failure is final (`Failed` with the final note, as before) and the message completes.
`Could Not Run`, a finished run, a finished reading or a missing row complete the message without work, so a
redelivered message does nothing. A first delivery that finds a live claim (another worker still running the row)
retries once the claim would be stale; a redelivery takes the claim over, because the queue's lease says its holder is
gone and the `Exclusive` partition says no other message of that application or subject is running. A `Review` run held
back by its application's `Verify` (or a running production run) ends its message, and the run that held it publishes
a new message for it when it stops. The sweep's requeue rules follow the safety net: they touch only a row past the
grace that no live message names. Between boots that is a `Failed` row with attempts left whose message is gone; at
boot it is also an unfinished `Could Not Run` run or document, which goes back to `Pending` with its attempts at zero.
Inside the grace, or while its message is live, such a row is asked for again only by staff ("Read again" or a new
request).


## Optional add-ons

Two add-on Open Apps extend Credentialing through the extension points above. Credentialing never references either; each is its own repository, installed after Credentialing and the app it bridges to.

| Add-on | Joins Credentialing to | Extension points it uses |
|---|---|---|
| [`bizapps-credentialing-voting`](https://github.com/MemberJunction/bizapps-credentialing-voting) (`mj-bizapps-credentialing-voting`) | BizApps Voting | `BasePanelVoteProvider` (`'Panel Vote'`) opens a secret `credentialing-panel` election when a Panel Vote application enters Committee; its election-type driver records the certified result through `PanelVotes.RecordResult`. Activating a version whose `DecisionMode` is `Panel Vote` needs it installed. |
| [`bizapps-credentialing-caliber`](https://github.com/MemberJunction/bizapps-credentialing-caliber) (`mj-bizapps-credentialing-caliber`) | BizApps Caliber | The hook target `Credentialing Caliber: Send Interview Invite` (bound `On Enter` on `In Review`) invites the applicant to the Caliber interview of each `During Review` assessment standard it maps; a durable `MJ: Entity Actions` binding on `Applications` · AfterCreate (`NewValues.IsHistorical === false`, run as the add-on's service user through `RunAsUserID`) does the same for `Before Submission` standards; its Caliber `ReviewAdvance` driver records the reviewed interview through `Assessments.RecordResult` (`Source = 'Caliber'`). The add-on owns its own schema (`__mj_BizAppsCredentialingCaliber`: the standard-to-Step mapping and the invitations sent). |

Both add-ons call Credentialing only through its public hook Actions and its server-side recording helpers, and both run their Credentialing reads as the system user inside their own code, so neither needs a grant on a Credentialing entity. Setup for each is in its repository's README.
