# @mj-biz-apps/credentialing-integration-tests

## 7.0.0

### Minor Changes

- 79e2a9a: Phase 8 review fixes. Each sweep that stays beside a durable step or a work queue (submission dispatch, decision letters, notifications, AI review runs, evidence reading) is a safety net. It takes a row only when the row is more than 10 minutes old, is still owed, and has no live durable step graph or Pending/InFlight work-queue message (`LiveWork`). That covers a step whose fast retries all failed within seconds and a message that was dead-lettered with its row still owed. The dispatch step retries twice, so the sweep has attempts left to spread out; the letter step retries four times. A dispatch step resumes its own claim only after the step's lease has expired, so a duplicate execution gets `Busy` and counts no attempt. The review-run and reading workers decide claim takeover and the final attempt from the row's own claim age and `Attempts`, not from the delivery count. The work-queue handlers are registered (`QueueHandlerGate`) only once the services they call exist, so a server that is not ready uses up no delivery attempts. `CredentialingCommitteeAccess` widens Committees' access rule only inside Credentialing's own in-process calls (`CredentialingCommitteeCalls`), and inside those calls it lets staff seat a person they invited from outside the organization (`MaySeatPerson`). Program Studio creates committees through `Credentialing.CreateCommittee` again. UUIDs are compared with `UUIDsEqual`.
- 79e2a9a: Oral board sessions. Section 11 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` adds `OralBoardSession` (`MJ_BizApps_Credentialing: Oral Board Sessions`): the scheduled sitting of an Oral Board review team, mirroring `SiteVisit` (times, On Site / Virtual / Hybrid format, location, agenda; Scheduled, Completed or Cancelled). `ScheduleOralBoardSession`, `UpdateOralBoardSession` and `CancelOralBoardSession` (staff only, `OralBoardSessionRules`) create, move and cancel the team's Private BizApps Tasks meeting through `TeamMeetings`, as the site-visit operations do (`OralBoardSessionMeetings`). `OralBoardSessionEntityServer` makes the table operation-only with an immutable application, subject and review team. Credentialing Staff gain a permission on the new entity (`Staff Rows By Subject`), and Credentialing Staff and Credentialing Reviewer gain Read on `MJ_BizApps_Tasks: Meetings`, `Meeting Links` and `Meeting Attendees` with the `Space Participant` role's row filters, so a team's Meetings tab shows its meetings to its seated reviewers and staff. `cred-teams.12` proves the session's meeting, who reads it, its move and its cancel.
- 79e2a9a: Integration checks follow the review fixes. `cred-submission.15` stores a claim older than the step lease, and `cred-issue.6` holds back the Complete Letter step and moves the clock past the safety net's grace (`SignAndIssue.Seams.LiveLetterSteps`, for checks only, lets it report the held step as live). `CRD-36 - Hooks` gets a 600 s budget (`metadata-tests`) and expects MJ's current step-timeout message.
- 79e2a9a: Run against the current `next` of MemberJunction and the BizApps it depends on.

  - **Committee terms are spaces.** A Committees term is now a child Collaboration space of its committee, so its committee is `ParentID` (with `StartedAt` / `PlannedCloseAt` / `ClosedAt`) rather than `CommitteeID`. The review access guard, panel votes, notifications, the docket and people operations, and the review-link operation read a term's committee through `ParentID`.
  - **Dependency ranges.** `mj-app.json` and the package manifests require the releases that carry what this app calls: BizApps Committees `>=7.3.0 <8.0.0`, Collaboration `>=7.2.0 <8.0.0`, Tasks `>=7.1.0 <8.0.0`, Common `>=7.1.0 <8.0.0` and Forms `>=7.1.0 <8.0.0`, on MemberJunction `6.3.0-edge.6` or later. `credentialing-core-entities-server` declares `@mj-biz-apps/collaboration-core`, which it imports. The integration tests declare `@mj-biz-apps/collaboration-entities`, which they now import.
  - **Explorer resources.** The applicant home, applicant standards, review assignments and staff pipeline resources load through batched, provider-scoped reads, and the Pipeline shows organization-wide KPIs that the server reads instead of counting one page of rows.
  - **Explorer reference reads.** The Credentialing Admin, Staff, Committee, Reviewer and Applicant roles get read-only access to `MJ: Search Scope Graphs`, `MJ: Conversation Types`, `MJ: Comment Types` and `MJ: Conversation Detail Source Types`, as MJ's own UI role has. Explorer's search and conversation engines read them for every signed-in user. Without them, search logged an error on every page and the assistant's composer offered no mentions.
  - **Team meetings.** The site-visit and board team's Meetings tab passes `CanSeeTeamSide`, which Collaboration's meetings widget now requires before it shows a Private meeting. The tab is shown only to Team-band viewers, and its rows are read as the viewer.
  - **Server.** `EngineNotifier` reads through the provider it configured the notification engine with, rather than a bare `RunView`.
  - **Regenerated code.** Entity forms and validators were regenerated against the current CodeGen. `Application` and `Review Team` project the seven columns Collaboration 7.2 added to Space. The per-entity GraphQL read queries (`mjBizAppsCredentialing<Entity>` and `RunmjBizAppsCredentialing<Entity>…View`) are gone, as in MemberJunction's own schema: read through `GetEntityRecord` and `RunView`, which apply the same permissions, row filters and access audit.
  - **Integration checks** follow the term-as-space schema (`cred-schema`, `cred-people`, the review world).

### Patch Changes

- 79e2a9a: `cred-assign.8` lists the entity of every view call it counted when `GetMyAssignments` takes more than one round trip.
- 79e2a9a: Phase 7: assessment standards, oral boards, and the extension points for panel votes and Caliber interviews (layering plan Tasks 35–38).

  - **Schema (section 9 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: `Standard.ResponseType` gains `'Assessment'`, with `AssessmentTiming` (`Before Submission` / `During Review`), `PassingScore` (0–1) and an optional MJ `RubricID`; `AssessmentResult` keeps one current result per application and standard (`Source`, `ExternalReference`, `RubricEvaluationID`, `Score`, `Passed`, `HookRunID`).
  - **Rules and gates**: `AssessmentRules`; `Before Submission` results gate submit, `During Review` results gate leaving In Review ("Assessment <code> has no passing result yet."); Program Studio authors assessment standards; the applicant sees an assessment's state, never its score, until the application is decided.
  - **Recording results**: `Credentialing.RecordAssessmentResult` (staff, with a reason), the hook-run-bound Action `Credentialing: Record Assessment Result` for customer workflows, and `Assessments.RecordResult`, a server-side helper for add-ons (no hook run; refuses an application that is historical or past In Review).
  - **Oral boards**: `SubmitOralBoardScore` / `CloseOralBoard` score a `During Review` standard on its core rubric through `Submit Human Rubric`, recording the mean consensus as the standard's result once two examiners have scored.

- 79e2a9a: Phase 8: Credentialing's background work moves onto MemberJunction substrates. Submission dispatch (`Credentialing: Dispatch Submission`) and signed-decision letters (`Credentialing: Complete Letter`) run as durable steps enqueued in the operation's own transaction. The committee window, renewals and agreement statistics run as scheduled Record Processes over the per-record Actions `Credentialing: Advance Committee Window`, `Credentialing: Advance Renewal` and `Credentialing: Recompute Agreement`. Notifications publish one `credentialing.notifications` work-queue message per outbox row in the operation's transaction, delivered by `NotificationDeliveryHandler`. AI review runs and evidence reading publish `credentialing.review-runs` (keyed by application) and `credentialing.reading` (keyed by subject) messages in the transaction that inserts the run or leaves the document pending; their handlers claim the row under its lock and the queue owns retries (`RetrySpacingMinutes` × attempts, up to `MaxAttempts`), ending `Failed` exactly as before. The five sweeps this work rode on before stay as safety nets: a row is its step's or its message's from the moment it is written, and a sweep takes it only once it is more than 10 minutes old, still owed, and no live step or message is working it. The three scheduled sweeps are unregistered. New peer dependencies: `@memberjunction/work-queue-engine` and `@memberjunction/work-queue-core`. Hosts need the work-queue host enabled (MJServer's default) and the Credentialing work-queue topology metadata.
- 79e2a9a: Site visits are BizApps Tasks meetings of their review team. `ScheduleSiteVisit` creates a Private `MJ_BizApps_Tasks: Meetings` row (title, times, format as location type, location, agenda) in its own transaction, organized by the scheduling staff member, with the team's reviewers attending and Meeting Links to the review team (`EntityID` = Review Teams, `RecordID` = the team), its Collaboration space and the visit; `UpdateSiteVisit` moves it and re-rosters it, and `CancelSiteVisit` cancels it (`meetings/TeamMeetings.ts`, written as the system user). `@mj-biz-apps/credentialing-core-entities-server` gains the peer dependency `@mj-biz-apps/tasks-entities`. The new `credentialing:meetings` space tab (`CredentialingMeetingsTabComponent`, kept by `LoadCredentialingMeetingsTab`) wraps Collaboration's `<mjc-space-meetings-tab>` with a team's meetings. The integration process loads BizApps Tasks' entity server classes, and `cred-teams.11` proves the meeting, its move, its cancel and that the applicant cannot read it.
- e35735f: Staff get the committees of their organization from a new operation, `Credentialing.GetCommittees` (input `{ AccreditingOrganizationID }`, output the ID, name and status of each committee, by name), and no Credentialing role holds a permission on `Committees: Committees`. A committee is a subtype of a Collaboration space, and Collaboration lets a role read a subtype only under the row filter it reads spaces under; `Credentialing Staff` read spaces under `Collaboration: Visible Spaces`, so the `Credentialing: Staff Committees` filter and the staff read grant that used it are removed from the metadata. The operation requires `Credentialing Staff`, reads the accrediting organization as the caller (another organization answers `Record not found.`) and then reads the committees its Common organization owns as the system user. `Credentialing.SetCommitteeMember`, `Credentialing.SendReviewLink` and `Credentialing.GetPeople` read committees the same way, after the caller's own read of the accrediting organization. Program Studio loads the deciding-committee list through the operation, beside its second view call. `COMMITTEE_ENTITY` is no longer exported from `@mj-biz-apps/credentialing-ng`.

  The My Applications widget shows the `Site Visit`, `Team Report` and `Response to Report` statuses: the first two as in progress, the third as needing the applicant's action.

- 5dccb1e: Online assessments and panel votes are done inside Credentialing.

  - **Assessments**: `Credentialing.StartAssessment` lets an invited applicant take an online assessment from the standard it belongs to; staff open and decide it from the application. Add-ons supply the assessment through `BaseAssessmentSessionProvider` (server) and `BaseAssessmentReviewPanel` (client). Without one, nothing changes on either screen.
  - **Panel votes**: committee members vote on the docket, and `Credentialing.ClosePanelVote` lets staff who hold `Voting Administrator` close the vote and record the result from the application. `BasePanelVoteProvider` gains two abstract methods, `Turnout` and `CloseAndCertify`: a provider of your own must add both.
  - `@mj-biz-apps/credentialing-ng` now requires `@mj-biz-apps/voting-ng` `>=7.0.0 <8.0.0`.

- 79e2a9a: The last `as unknown as` casts are gone. The space driver narrows its context's provider with a guard, AdvanceApplication's assessment gate filters its two batched views with type guards, the checks use `GetEntityObject<T>` and the `UserInfo` constructor, and the document viewer types `DialogRef` as the dialog members it calls (`ViewerDialogElement`), finding the focus trap's root from the keydown's target.
- 62c6585: One migration for everything after v0.1.x. The twenty unreleased migrations labelled `v0.2.x` to `v0.10.x`, nine of them dated in the future, are replaced by `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`: the hand-written DDL in eleven sections, then the SQL from four CodeGen runs on a clean database, unedited and in the order they ran, so the generated block sits in the migration that needs it. The fourth is on Collaboration 7.2.0, whose Space gained seven columns; the run after it emitted no SQL. A clean replay followed by CodeGen emits no SQL.

  What changed in the DDL on the way:

  - **Applications upgrade in place.** The migration no longer refuses a database that holds applications. It seeds the `credential-application` space type, writes a Space row for each existing application, and then adds `FK_Application_Space`. `ReviewTeam` is created as a space from the start. The server seats the backfilled spaces at its next start (`ApplicationSpaceSeats.SeatUnseated`, a boot step of the sweep).
  - **Task foreign keys.** `HookRun.ParentTaskID` and `StaffTask.TaskGraphTaskID` are foreign keys to MJ's `Task`.
  - **Credential registry.** The view is `vwCredentialRegistry`: it reports every status as it is (a suspended credential no longer reads `Pending`) and no longer returns `EvidenceURL`. `UI` no longer holds Read on `MJ_BizApps_Credentialing: Accredited Credentials`; `Credentialing Staff` reads it for its own organizations' programs. The entity's permissions are metadata, and the migration writes only the entity row its generated field rows reference.
  - **Switch markers removed.** The five migrations that inserted a `SweepRun` marker are gone, with the code that read them.
  - **Placeholder views for CodeGen's first pass.** CodeGen creates views in entity-name order, and seven views read `Name` from `vwApplications` or `vwReviewTeams` before CodeGen has rebuilt those two as Space subtypes. The DDL declares both with the columns the seven read, and CodeGen replaces them in the generated block, so one unedited run succeeds.
  - **Regenerated code.** The entities, GraphQL types and forms are CodeGen's output on that database after this app's metadata is pushed. The validators CodeGen writes from CHECK constraints came out with new wording (for example `StageCode is required when HookPoint is Gate or On Enter.`), so those save refusals read differently; the rules are the same.
  - **Small things.** `AssessmentResult.Passed` has a default; `OralBoardSession` carries no `COLLATE` clauses.

- 233ba63: Panel votes run on BizApps Voting, which is now a required app (`mj-bizapps-voting` `>=7.0.0 <8.0.0`). The `Panel Vote` decision mode opens a secret election on the committee's conflict-free roster, and certifying the election records the result on the application. Hosts that have BizApps Caliber can install its interviews as assessment standards from this repository's `caliber/` folder.
- 79e2a9a: `cred-reader.13` waits up to 30 s for MJAPI's work-queue host to settle the reading delivery before asserting it `Completed`: the host settles a delivery after its handler returns, so the document can read `Complete` first.
- 4508dd0: Run on MJ `next` with Record Access. The generated block of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` is the CodeGen output MJ `next` produces for the credentialing schema, with the matching generated entity, resolver and form code. The staff Conversations row filter no longer names `vwConversations`, which made that view reference itself under native row-level security. Entity permissions add the reads Record Access now checks. `cred-chief-of-staff.1` asserts the Chief of Staff agent may activate skills before it asks the model.
- d5d6d73: Hosts must install BizApps Sonar (`mj-bizapps-sonar` `>=7.1.0 <8.0.0`). Staff see how likely each open renewal is to happen, scored daily from fixed rules.
- 80a1991: Review hardening.

  - **Hooks are written only inside an operation.** `ProgramVersionHookEntityServer` refuses every save and delete that is not made through `OperationWrite`, for every caller, staff and the system user included. A generated GraphQL mutation used to skip what `Credentialing.SaveHook` checks (the internal Credentialing actions, `HookRules.ValidateBinding`, an Active target), and a hook decides what the shared Credentialing Automation account runs. `SaveHook`, `DeleteHook`, `CloneVersionToDraft` and the Draft version's own delete cascade write hooks through the operation scope. The integration checks write their scratch hooks the same way, and `cred-schema.6` and `cred-review-schema.9` assert the direct save is refused.
  - **Oral board scores are written only by `SubmitOralBoardScore`.** `Credentialing Reviewer` keeps Read on `MJ: Rubric Evaluations` and `MJ: Rubric Evaluation Scores` (its own rows) and loses Create and Update. A direct save used to skip the operation's checks on the application's status, the standard's scope and the rubric. The operation now writes the evaluation as the system user, with the examiner recorded as `EvaluatorUserID`, after those checks.
  - **The docket and `GetMyAssignments` apply the conflict-of-interest rule.** A committee member, signatory or reviewer with an Employee, Board Member, Consultant or Active relationship to the applicant's organization, its parent or its children no longer sees that application's row in either list. Opening it was already refused.
  - **`RunStageHooks` requires the staff actor for the application's subject.** It checked only that the caller could reach the application, so a user who is staff of one organization and a contact of another could re-fire the other's stage hooks.
  - **Verification links are composed by MJ's `ApiRoute`.** `GetMyCredentials` and the registry export return an absolute verification URL from a link resolver the server registers (`ApiRouteLinks`), so the link holds under `MJAPI_BASE_PATH` and `MJAPI_PUBLIC_URL`. `RegistryExportRow.VerificationPath` is renamed `VerificationURL`.

- ac7b200: A site visit is one visit made of optional parts: on-site sessions, virtual sessions and staff interviews.

  - New entity `SiteVisitInterview` and operations `RequestVisitInterviews`, `ResendVisitInterview`, `CancelVisitInterview`, `MarkVisitInterviewRead` and `GetVisitInterviews`. Interviews need the optional add-on; without it the choice is not offered.
  - `SiteVisit.Format` no longer allows `Hybrid`. Existing `Hybrid` visits are migrated to `On Site`; schedule the virtual part as its own session.
  - An application leaves the Site Visit stage only when every part is completed or cancelled, every staff interview is read, cancelled or past its due date without the person taking part, and at least one part is completed or read.
  - `DissolveReviewTeam` also cancels the team's planned and confirmed site visits, with their meetings and notices, and its open staff interviews. Before, an open visit of a dissolved team kept the application in the Site Visit stage.
  - `RequestVisitInterviews` and `ResendVisitInterview` answer an `Outcome` per person: `Sent`, `Failed`, or `Superseded` when someone else sent the interview again or cancelled it meanwhile.
  - `GetApplicationDetail` returns `VisitInterviewTopicsUnavailable`, so a screen can tell questions that could not be read from none being set up.
  - The AI review of a standard also reads its finished staff interviews and reports an answer that disagrees with the others or with the documents. The finding never says whose answer it was.
  - The AI reviewer's own earlier discrepancies are no longer passed back to it as discrepancies recorded by staff.
  - Reviewers on the visiting team read the interview answers in the review workspace and can note on the standards they cover.

- Updated dependencies [c6d8974]
- Updated dependencies [79e2a9a]
- Updated dependencies [c6d8974]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [ba9e16a]
- Updated dependencies [dc773af]
- Updated dependencies [da1cc5d]
- Updated dependencies [0e80979]
- Updated dependencies [e4c6eb3]
- Updated dependencies [acc425c]
- Updated dependencies [c2f0fa7]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [a0ee8c8]
- Updated dependencies [79e2a9a]
- Updated dependencies [e35735f]
- Updated dependencies [f9b361d]
- Updated dependencies [21c3308]
- Updated dependencies [2028157]
- Updated dependencies [e79b471]
- Updated dependencies [3720af0]
- Updated dependencies [c6d8974]
- Updated dependencies [c6d8974]
- Updated dependencies [5dccb1e]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [62c6585]
- Updated dependencies [79e2a9a]
- Updated dependencies [cc65099]
- Updated dependencies [233ba63]
- Updated dependencies [dc1fdef]
- Updated dependencies [79e2a9a]
- Updated dependencies [79e2a9a]
- Updated dependencies [4508dd0]
- Updated dependencies [c0071fa]
- Updated dependencies [d5d6d73]
- Updated dependencies [80a1991]
- Updated dependencies [ac7b200]
- Updated dependencies [b4635d5]
- Updated dependencies [ef2103f]
  - @mj-biz-apps/credentialing-actions@7.0.0
  - @mj-biz-apps/credentialing-core@7.0.0
  - @mj-biz-apps/credentialing-core-entities-server@7.0.0
  - @mj-biz-apps/credentialing-entities@7.0.0
  - @mj-biz-apps/credentialing-server@7.0.0
