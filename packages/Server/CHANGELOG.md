# @mj-biz-apps/credentialing-server

## 7.0.0

### Major Changes

- c0071fa: Adopt OpenApp LTS release lines and cut the 6.2 release line (`lts/6.2`, MJ 6.2.1), moving bizapps-credentialing out of `0.x` to `1.0.0`.

### Minor Changes

- 79e2a9a: Add standing-based access and append-only guards for review data: `ReviewAccess` derives staff, applicant, reviewer, committee and signatory standing on an application from rows that name the caller; every review, decision, credential, trust and import table is written only inside the app's own operations; observations, messages, reactions, releases, clock pauses, stage and status changes, objections, mode changes, evaluation matches and the notification outbox are append-only; signed decisions, credential numbers and imported history are immutable; staff permissions on the new tables follow who writes each one; the external roles hold none. Import bundles are now built as typed objects after validation, and a subject type outside Person and Organization is reported.
- 79e2a9a: Add review, conversation, committee objection, decision, recommendation, credential, cycle, agreement statistics, mode change, evaluation, sweep, import batch, and notification outbox schema, generated entities, resolvers, forms, and entity-name constants.
- 79e2a9a: Take a submitted application to an issued, renewable credential: peer review with assignments and conflict attestation, AI review and verification whose findings reviewers agree or disagree with, staff-mediated conversations with a release queue, information requests that pause the review clock, a committee docket with a passive window and objections, decisions with recommendations and a templated letter, executive signature that issues the credential with its letter and certificate, renewal cycles with carried-forward answers, data bindings to host queries, trust statistics that govern promotion with replay evaluation, import of historical records, the executive dashboard, Program Studio's handbook import and change history, 44 px targets and keyboard-safe panels on every screen, and the isolation gate across every operation, entity and file route.
- ba9e16a: Target MemberJunction 6.2; add BizApps Committees as a dependency; application access is granted explicitly.
- dc773af: Add AccreditingOrganization, OrganizationMembership, Program, ProgramVersion, Section, Standard, and DocumentRequirement schema, generated entities, resolvers, forms, and entity-name constants.
- da1cc5d: Grant the credentialing roles access to the Credentialing application, isolate staff to the accrediting organizations they are a member of with row-level security filters on every program entity and on BizApps Committees committees, give the administrator unfiltered organization and membership management, and give all five roles a filtered Explorer shell baseline so none of them needs the UI role.
- 0e80979: Add the five credentialing roles (Credentialing Admin, Staff, Committee, Reviewer and Applicant) and
  four server-side operations that each write several records as one unit of work: create a program with
  its first draft version, copy an active or retired version into a new draft, reorder a version's
  sections and standards, and set up an accrediting organization with its first staff member. A version
  label that is blank once trimmed is now refused.
- e4c6eb3: Isolate applicant data by subject: contacts read only their own subject's records and staff only their organization's subjects'. Applicant records are changed only through the application's own actions; direct saves are refused. Response sources are edited by staff on draft versions only.
- acc425c: Add Subject, SubjectContact, Application, StandardResponse, ResponseCitation, EvidenceDocument, DocumentAttestation, ApplicationDocument, Extraction, and ResponseSource schema, generated entities, resolvers, forms, and entity-name constants.
- 79e2a9a: Configure per-program-version workflow stage plans (`ProgramVersionStage`) and automation hooks (`ProgramVersionHook`, `HookRun`, `ApplicationCheck`, `StaffTask`) with the dedicated `Credentialing Automation` principal: optional workflow stages, Passive Window vs. Panel Vote decision modes, AI pre-review on submit, blocking Stage Gates with Failure/Hold/Pass With Flag policies and staff overrides/cancellation (`EndHookRun`), lifecycle event hooks (`On Enter`, `On Signed`, `On Issued`, `On Cycle Opened`), human `StaffTask` nodes on the task graph, withdrawal task-graph cancellation, and the Program Studio stage plan and hooks editors.
- 79e2a9a: Support full organization accreditation lifecycles (Layering Phase 3):

  - **Program outcomes & standing semantics (`Outcome`, `ProgramOutcome`)**: configurable program outcomes across Accreditation, Certification, and Recognition (`full`, `conditional`, `probation`, `deferred`, `denied`, etc.), credential standing badges (`Recognized`, `Conditional`, `Probation`), public verification standing display, and My Credentials standing history.
  - **Structured decision conditions (`DecisionCondition`, `DecisionConditionStandard`)**: condition due dates, standard lineage links, freeze-on-submission enforcement, **Conditions due** staff ledger with filtering and waiving (`WaiveCondition`), and scheduled daily overdue-condition alerts (`Credentialing: Notify Overdue Condition` action and `Credentialing: Overdue Conditions` record process).
  - **Review teams, Site Visits, Team Reports & Applicant Responses (`ReviewTeam`, `ReviewTeamMember`, `SiteVisit`, `TeamReport`, `ReportResponse`)**: multi-team desk review and site visit teams (`Chair` / `Member`), site visit scheduling/completion, chair-authored team reports compiled from observations, anonymized staff-released report projections to applicants (`AuthorLabel = 'Review team'`), and time-windowed applicant responses.
  - **Follow-up applications (`Monitoring Report`, `Interim Report`, `Substantive Change`) & multi-site credential scope (`DecisionSiteScope`, `CredentialScope`)**: standard-scoped follow-up applications linked to open conditions with optional direct staff resolution (`ResolveFollowUp` when `FollowUpRequiresCommittee = 0`), parent/child site organization hierarchies (`SubjectHierarchy`), scoped site selection on decisions, and multi-site display across My Credentials and public verification.
  - **Verification & seeding**: idempotent `"Sample Facility Accreditation"` world fixture in `packages/IntegrationTests/src/world/accreditation-world.ts`, `applicant-facility` dev persona, regression section `AP` (`Organization accreditation`), and full Phase 3 verification record.

- 79e2a9a: Integrate BizApps Forms anonymous eligibility intake (Layering Phase 4):

  - **Forms dependency & intake schema (section 6 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: declare hard dependency on `mj-bizapps-forms >=1.0.0 <2.0.0`, add nullable `ProgramVersion.IntakeFormID` (`FK` to `__mj_BizAppsForms.Form`) and `Application.IntakeFormResponseID` (`FK` to `__mj_BizAppsForms.FormResponse` with filtered unique index `WHERE IntakeFormResponseID IS NOT NULL`), and enforce published non-template intake form validation in `ProgramVersionEntityServer` and `CloneVersionToDraftServerOperation`.
  - **Intake application creation & invitation (`IntakeApplication.Create`, `CreateApplicationFromIntakeAction`, `SendIntakeInvitationAction`)**: add `Credentialing: Create Application From Intake` and `Credentialing: Send Intake Invitation` actions, `AuthoringLock.ForPartyPerson` serialization per `(AccreditingOrganizationID, PersonID)`, idempotent creation keyed on `IntakeFormResponseID`, Common `Person`-based `Subject` matching/creation with display-name disambiguation, and post-commit magic-link invitation delivery queued via `DurableSteps.Enqueue`.
  - **Isolation & Program Studio UI (`Forms Automation Runner`, `VersionSettingsComponent`, `StudioData`)**: add row-filtered permissions and RLS filters (`CredIntakeFormProgramVersions`, `CredIntakeFormPrograms`, `CredIntakeFormSubjects`, `CredIntakeFormSubjectContacts`, `CredIntakeFormApplications`) for `Forms Automation Runner`, add negative probes (`cred-isolation` and `probe:isolation` `P33-*`), and add the Draft-only **Intake form** picker in Program Studio version settings.

- 79e2a9a: Registry view, external credential recording, and registry CSV export (Layering Phase 5):

  - **Read-only registry view (section 7 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: add `Credential.ExternalIssuerName` and `Credential.ExternalReference`, expand `CK_Credential_IssuingSource` with `'External Issuer'`, create `[__mj_BizAppsCredentialing].[vwCredentialRegistry]` (person subjects' credentials in every status, with no organization and no verification link) and the read-only virtual entity `MJ_BizApps_Credentialing: Accredited Credentials` for `Referrals` lookup, readable by `Credentialing Staff` for its own organizations' programs and by no other application role, and update `probe:isolation` `P27` to verify read-only entities have no GraphQL write path.
  - **Record external credentials (`RecordExternalCredentialOperation`, `RecordExternalCredentialServerOperation`, `CredentialsPanelComponent`)**: record externally issued credentials with `IssuingApplicationID = null`, reusing `CredentialNumbers.Next`, `RenewalCycles.CreatePending`, and `CredentialEntityServer` verification token minting, exposed in the staff Pipeline Credentials panel via **Record an external credential**.
  - **Registry export (`RegistryExportRoute`, `GET /credentialing/registry/export`)**: export CSV filtered by `programId` and `status`, authenticated by an MJ API key carrying the `registry:export` scope (`CheckAPIKeyScopeAndLog` allow/deny audit logging) and scoped strictly to the caller's organizations.

- 79e2a9a: Phase 7: assessment standards, oral boards, and the extension points for panel votes and Caliber interviews (layering plan Tasks 35–38).

  - **Schema (section 9 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: `Standard.ResponseType` gains `'Assessment'`, with `AssessmentTiming` (`Before Submission` / `During Review`), `PassingScore` (0–1) and an optional MJ `RubricID`; `AssessmentResult` keeps one current result per application and standard (`Source`, `ExternalReference`, `RubricEvaluationID`, `Score`, `Passed`, `HookRunID`).
  - **Rules and gates**: `AssessmentRules`; `Before Submission` results gate submit, `During Review` results gate leaving In Review ("Assessment <code> has no passing result yet."); Program Studio authors assessment standards; the applicant sees an assessment's state, never its score, until the application is decided.
  - **Recording results**: `Credentialing.RecordAssessmentResult` (staff, with a reason), the hook-run-bound Action `Credentialing: Record Assessment Result` for customer workflows, and `Assessments.RecordResult`, a server-side helper for add-ons (no hook run; refuses an application that is historical or past In Review).
  - **Oral boards**: `SubmitOralBoardScore` / `CloseOralBoard` score a `During Review` standard on its core rubric through `Submit Human Rubric`, recording the mean consensus as the standard's result once two examiners have scored.

- 79e2a9a: Phase 8 review fixes. Each sweep that stays beside a durable step or a work queue (submission dispatch, decision letters, notifications, AI review runs, evidence reading) is a safety net. It takes a row only when the row is more than 10 minutes old, is still owed, and has no live durable step graph or Pending/InFlight work-queue message (`LiveWork`). That covers a step whose fast retries all failed within seconds and a message that was dead-lettered with its row still owed. The dispatch step retries twice, so the sweep has attempts left to spread out; the letter step retries four times. A dispatch step resumes its own claim only after the step's lease has expired, so a duplicate execution gets `Busy` and counts no attempt. The review-run and reading workers decide claim takeover and the final attempt from the row's own claim age and `Attempts`, not from the delivery count. The work-queue handlers are registered (`QueueHandlerGate`) only once the services they call exist, so a server that is not ready uses up no delivery attempts. `CredentialingCommitteeAccess` widens Committees' access rule only inside Credentialing's own in-process calls (`CredentialingCommitteeCalls`), and inside those calls it lets staff seat a person they invited from outside the organization (`MaySeatPerson`). Program Studio creates committees through `Credentialing.CreateCommittee` again. UUIDs are compared with `UUIDsEqual`.
- 79e2a9a: Applications and review teams are Collaboration spaces. `MJ_BizApps_Credentialing: Applications` and `MJ_BizApps_Credentialing: Review Teams` are IS-A subtypes of `MJ_BizApps_Collaboration: Spaces` (`codegen-schema-info.json`): each row shares its ID with a `__mj_BizAppsCollaboration.Space` row (`FK_Application_Space`, `FK_ReviewTeam_Space`) and inherits the Space fields (`Name`, `ClosedAt`, `SpaceTypeID`, `OwnerID`, `ParentID`, `InheritsMembership`, `OrganizationID`, …). `Application.ClosedAt` and `ReviewTeam.Name` move to the Space row. Section 10 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` gives every existing application its Space row before it adds `FK_Application_Space`, so a host that already holds applications upgrades in place; at its next start the server enqueues the roster reconcile for each application space nobody is seated on (`ApplicationSpaceSeats`). Every entity with a foreign key to an application or a review team gets the related-name field CodeGen generates. `@mj-biz-apps/credentialing-entities` gains the peer dependency `@mj-biz-apps/collaboration-entities`.
- a0ee8c8: Add the `Credentialing & Accreditation` Chief of Staff AI skill under `metadata/chief-of-staff-skills/`, granted to `Chief of Staff` for automatic personal-agent inheritance, with metadata integrity and two-user organization/applicant RLS isolation tests.
- 5dccb1e: Online assessments and panel votes are done inside Credentialing.

  - **Assessments**: `Credentialing.StartAssessment` lets an invited applicant take an online assessment from the standard it belongs to; staff open and decide it from the application. Add-ons supply the assessment through `BaseAssessmentSessionProvider` (server) and `BaseAssessmentReviewPanel` (client). Without one, nothing changes on either screen.
  - **Panel votes**: committee members vote on the docket, and `Credentialing.ClosePanelVote` lets staff who hold `Voting Administrator` close the vote and record the result from the application. `BasePanelVoteProvider` gains two abstract methods, `Turnout` and `CloseAndCertify`: a provider of your own must add both.
  - `@mj-biz-apps/credentialing-ng` now requires `@mj-biz-apps/voting-ng` `>=7.0.0 <8.0.0`.

- 79e2a9a: Run against the current `next` of MemberJunction and the BizApps it depends on.

  - **Committee terms are spaces.** A Committees term is now a child Collaboration space of its committee, so its committee is `ParentID` (with `StartedAt` / `PlannedCloseAt` / `ClosedAt`) rather than `CommitteeID`. The review access guard, panel votes, notifications, the docket and people operations, and the review-link operation read a term's committee through `ParentID`.
  - **Dependency ranges.** `mj-app.json` and the package manifests require the releases that carry what this app calls: BizApps Committees `>=7.3.0 <8.0.0`, Collaboration `>=7.2.0 <8.0.0`, Tasks `>=7.1.0 <8.0.0`, Common `>=7.1.0 <8.0.0` and Forms `>=7.1.0 <8.0.0`, on MemberJunction `6.3.0-edge.6` or later. `credentialing-core-entities-server` declares `@mj-biz-apps/collaboration-core`, which it imports. The integration tests declare `@mj-biz-apps/collaboration-entities`, which they now import.
  - **Explorer resources.** The applicant home, applicant standards, review assignments and staff pipeline resources load through batched, provider-scoped reads, and the Pipeline shows organization-wide KPIs that the server reads instead of counting one page of rows.
  - **Explorer reference reads.** The Credentialing Admin, Staff, Committee, Reviewer and Applicant roles get read-only access to `MJ: Search Scope Graphs`, `MJ: Conversation Types`, `MJ: Comment Types` and `MJ: Conversation Detail Source Types`, as MJ's own UI role has. Explorer's search and conversation engines read them for every signed-in user. Without them, search logged an error on every page and the assistant's composer offered no mentions.
  - **Team meetings.** The site-visit and board team's Meetings tab passes `CanSeeTeamSide`, which Collaboration's meetings widget now requires before it shows a Private meeting. The tab is shown only to Team-band viewers, and its rows are read as the viewer.
  - **Server.** `EngineNotifier` reads through the provider it configured the notification engine with, rather than a bare `RunView`.
  - **Regenerated code.** Entity forms and validators were regenerated against the current CodeGen. `Application` and `Review Team` project the seven columns Collaboration 7.2 added to Space. The per-entity GraphQL read queries (`mjBizAppsCredentialing<Entity>` and `RunmjBizAppsCredentialing<Entity>…View`) are gone, as in MemberJunction's own schema: read through `GetEntityRecord` and `RunView`, which apply the same permissions, row filters and access audit.
  - **Integration checks** follow the term-as-space schema (`cred-schema`, `cred-people`, the review world).

- 62c6585: One migration for everything after v0.1.x. The twenty unreleased migrations labelled `v0.2.x` to `v0.10.x`, nine of them dated in the future, are replaced by `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`: the hand-written DDL in eleven sections, then the SQL from four CodeGen runs on a clean database, unedited and in the order they ran, so the generated block sits in the migration that needs it. The fourth is on Collaboration 7.2.0, whose Space gained seven columns; the run after it emitted no SQL. A clean replay followed by CodeGen emits no SQL.

  What changed in the DDL on the way:

  - **Applications upgrade in place.** The migration no longer refuses a database that holds applications. It seeds the `credential-application` space type, writes a Space row for each existing application, and then adds `FK_Application_Space`. `ReviewTeam` is created as a space from the start. The server seats the backfilled spaces at its next start (`ApplicationSpaceSeats.SeatUnseated`, a boot step of the sweep).
  - **Task foreign keys.** `HookRun.ParentTaskID` and `StaffTask.TaskGraphTaskID` are foreign keys to MJ's `Task`.
  - **Credential registry.** The view is `vwCredentialRegistry`: it reports every status as it is (a suspended credential no longer reads `Pending`) and no longer returns `EvidenceURL`. `UI` no longer holds Read on `MJ_BizApps_Credentialing: Accredited Credentials`; `Credentialing Staff` reads it for its own organizations' programs. The entity's permissions are metadata, and the migration writes only the entity row its generated field rows reference.
  - **Switch markers removed.** The five migrations that inserted a `SweepRun` marker are gone, with the code that read them.
  - **Placeholder views for CodeGen's first pass.** CodeGen creates views in entity-name order, and seven views read `Name` from `vwApplications` or `vwReviewTeams` before CodeGen has rebuilt those two as Space subtypes. The DDL declares both with the columns the seven read, and CodeGen replaces them in the generated block, so one unedited run succeeds.
  - **Regenerated code.** The entities, GraphQL types and forms are CodeGen's output on that database after this app's metadata is pushed. The validators CodeGen writes from CHECK constraints came out with new wording (for example `StageCode is required when HookPoint is Gate or On Enter.`), so those save refusals read differently; the rules are the same.
  - **Small things.** `AssessmentResult.Passed` has a default; `OralBoardSession` carries no `COLLATE` clauses.

- cc65099: Add additive nullable `MeetingID` foreign keys on `OralBoardSession` and `SiteVisit` referencing `[__mj_BizAppsTasks].[Meeting]([ID])` (with filtered indexes, ownership-verified unambiguous backfill, `#FreshObjects`-guarded view/procedure updates without projecting private meeting titles in base views, and updated generated entities/schemas/GraphQL types/forms). Persist `MeetingID` inside the scheduling/update `OperationWriteScope` transaction in `OralBoardSessionMeetings.Sync` and `SiteVisitMeetings.Sync`, prefer direct `MeetingID` FK lookup in `DatabaseTeamMeetingsData.FindMeeting` with canonical `RecordUUID`/`ID|<uuid>` `MeetingLink` fallback and ambiguity refusal, and verify source + review-team ownership in `TeamMeetings.VerifyOwnership` before any privileged meeting mutation.
- 233ba63: Panel votes run on BizApps Voting, which is now a required app (`mj-bizapps-voting` `>=7.0.0 <8.0.0`). The `Panel Vote` decision mode opens a secret election on the committee's conflict-free roster, and certifying the election records the result on the application. Hosts that have BizApps Caliber can install its interviews as assessment standards from this repository's `caliber/` folder.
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

- ef2103f: Wave 4B Unified Inbox integration for BizApps Credentialing:

  - Upgraded all 23 existing `MJ: User Notification Types` metadata records with Edge 10 Unified Inbox fields (`DefaultPriority`, `DefaultNeedsAction`, `CardDriverClass`, `WrapInBrandKit`, `AutoExpireDays`) across 10 action-needed types and 13 informational types while preserving existing IDs, icons, colors, and `DefaultEmail: false`.
  - Enriched `EngineNotifier.Send` to forward Edge 10 fields (`priority`, `needsAction`, `resourceEntityName`, `sourceApplicationId`), hardened `EngineNotifier.Release()` for Wave 1 `Inbox.ListFeed` safety, and added server-side `ActionCompletedAt` stamping (`NotificationActionCompletion`, `EngineNotifier.StampActionCompleted`, and `Credentialing.AcknowledgeNotification`) wired into all high-stakes domain resolution paths.
  - Added the L0 `CredentialingActionNotificationCardDriver`, L1 `CredentialingActionNotificationCardController`, and Angular `CredentialingActionNotificationCardComponent` with validated `CredentialingTarget` direct deep-linking and server-backed completion.
  - Added `docs/NOTIFICATIONS.md` documenting all 23 notification types, completion hooks, card architecture, and security invariants.

### Patch Changes

- 79e2a9a: Regenerated entities, GraphQL types and forms for the hierarchy fields (`Root<FK>`, `<FK>Depth`, `<FK>Path`, `<FK>IsLeaf`, `<FK>ChildCount`) MJ CodeGen added to the views of Program Versions, Decisions, Evidence Documents, Review Messages and Review Observations. Without them every client save of those entities failed GraphQL validation. The version-settings coverage test leaves those virtual fields out.
- 21c3308: Add `CredentialingEngineBase` (`@RegisterForStartup`, `BaseEngine`) caching bounded reference metadata (`Accrediting Organizations`, `Programs`, `Program Versions`) with active `ProviderToUse`, `CacheLocal: false`, and per-entity `CanRead` gating; wire Program Studio and Pipeline to reuse it; collapse unbatched server `RunView` waterfalls into `rv.RunViews([...])` while preserving all isolation invariants; document the 5-Rule BizApps Performance & Caching Standard in `CLAUDE.md`, `AGENTS.md`, and `docs/claude/04-performance.md`.
- e79b471: MemberJunction and other BizApps packages are peer dependencies with caret ranges (nothing in `dependencies`), so a host keeps one copy of each. `credentialing-core`'s `common-entities` and `tasks-entities` moved from `dependencies` to `peerDependencies`; every such peer has an exact `devDependencies` anchor for local builds. Adds `check-dependency-model` to CI.
- 4508dd0: Run on MJ `next` with Record Access. The generated block of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` is the CodeGen output MJ `next` produces for the credentialing schema, with the matching generated entity, resolver and form code. The staff Conversations row filter no longer names `vwConversations`, which made that view reference itself under native row-level security. Entity permissions add the reads Record Access now checks. `cred-chief-of-staff.1` asserts the Chief of Staff agent may activate skills before it asks the model.
- 80a1991: Review hardening.

  - **Hooks are written only inside an operation.** `ProgramVersionHookEntityServer` refuses every save and delete that is not made through `OperationWrite`, for every caller, staff and the system user included. A generated GraphQL mutation used to skip what `Credentialing.SaveHook` checks (the internal Credentialing actions, `HookRules.ValidateBinding`, an Active target), and a hook decides what the shared Credentialing Automation account runs. `SaveHook`, `DeleteHook`, `CloneVersionToDraft` and the Draft version's own delete cascade write hooks through the operation scope. The integration checks write their scratch hooks the same way, and `cred-schema.6` and `cred-review-schema.9` assert the direct save is refused.
  - **Oral board scores are written only by `SubmitOralBoardScore`.** `Credentialing Reviewer` keeps Read on `MJ: Rubric Evaluations` and `MJ: Rubric Evaluation Scores` (its own rows) and loses Create and Update. A direct save used to skip the operation's checks on the application's status, the standard's scope and the rubric. The operation now writes the evaluation as the system user, with the examiner recorded as `EvaluatorUserID`, after those checks.
  - **The docket and `GetMyAssignments` apply the conflict-of-interest rule.** A committee member, signatory or reviewer with an Employee, Board Member, Consultant or Active relationship to the applicant's organization, its parent or its children no longer sees that application's row in either list. Opening it was already refused.
  - **`RunStageHooks` requires the staff actor for the application's subject.** It checked only that the caller could reach the application, so a user who is staff of one organization and a contact of another could re-fire the other's stage hooks.
  - **Verification links are composed by MJ's `ApiRoute`.** `GetMyCredentials` and the registry export return an absolute verification URL from a link resolver the server registers (`ApiRouteLinks`), so the link holds under `MJAPI_BASE_PATH` and `MJAPI_PUBLIC_URL`. `RegistryExportRow.VerificationPath` is renamed `VerificationURL`.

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
