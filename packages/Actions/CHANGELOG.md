# @mj-biz-apps/credentialing-actions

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
- 79e2a9a: Integrate BizApps Collaboration team spaces (`credential-application`, `review-panel`, `site-visit-team`, `oral-board`): ship the space types, `CredentialingSpaceServerDriver` (blocking manual space/seat changes, subject contacts, and Credentialing space items), desired-state roster reconciliation (`CollaborationSync`, `RosterRules`, durable Entity Action triggers, and the nightly `Credentialing: Repair Team Spaces` Record Process), row-filtered Collaboration grants for `Credentialing Staff` and `Credentialing Reviewer`, the `GetTeamSpaces` operation, **Open team space** navigation from Pipeline and Review Workspace into Credentialing's `Team spaces` view, and the `CredentialingSpaceUIDriver` **Application** tab.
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

- 79e2a9a: Phase 7: assessment standards, oral boards, and the extension points for panel votes and Caliber interviews (layering plan Tasks 35–38).

  - **Schema (section 9 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: `Standard.ResponseType` gains `'Assessment'`, with `AssessmentTiming` (`Before Submission` / `During Review`), `PassingScore` (0–1) and an optional MJ `RubricID`; `AssessmentResult` keeps one current result per application and standard (`Source`, `ExternalReference`, `RubricEvaluationID`, `Score`, `Passed`, `HookRunID`).
  - **Rules and gates**: `AssessmentRules`; `Before Submission` results gate submit, `During Review` results gate leaving In Review ("Assessment <code> has no passing result yet."); Program Studio authors assessment standards; the applicant sees an assessment's state, never its score, until the application is decided.
  - **Recording results**: `Credentialing.RecordAssessmentResult` (staff, with a reason), the hook-run-bound Action `Credentialing: Record Assessment Result` for customer workflows, and `Assessments.RecordResult`, a server-side helper for add-ons (no hook run; refuses an application that is historical or past In Review).
  - **Oral boards**: `SubmitOralBoardScore` / `CloseOralBoard` score a `During Review` standard on its core rubric through `Submit Human Rubric`, recording the mean consensus as the standard's result once two examiners have scored.

- 79e2a9a: Phase 8: Credentialing's background work moves onto MemberJunction substrates. Submission dispatch (`Credentialing: Dispatch Submission`) and signed-decision letters (`Credentialing: Complete Letter`) run as durable steps enqueued in the operation's own transaction. The committee window, renewals and agreement statistics run as scheduled Record Processes over the per-record Actions `Credentialing: Advance Committee Window`, `Credentialing: Advance Renewal` and `Credentialing: Recompute Agreement`. Notifications publish one `credentialing.notifications` work-queue message per outbox row in the operation's transaction, delivered by `NotificationDeliveryHandler`. AI review runs and evidence reading publish `credentialing.review-runs` (keyed by application) and `credentialing.reading` (keyed by subject) messages in the transaction that inserts the run or leaves the document pending; their handlers claim the row under its lock and the queue owns retries (`RetrySpacingMinutes` × attempts, up to `MaxAttempts`), ending `Failed` exactly as before. The five sweeps this work rode on before stay as safety nets: a row is its step's or its message's from the moment it is written, and a sweep takes it only once it is more than 10 minutes old, still owed, and no live step or message is working it. The three scheduled sweeps are unregistered. New peer dependencies: `@memberjunction/work-queue-engine` and `@memberjunction/work-queue-core`. Hosts need the work-queue host enabled (MJServer's default) and the Credentialing work-queue topology metadata.
- f9b361d: Fix `vwProgramVersions` in `migrations/V202611162007__v0.1.x__Programs_And_Standards.sql` to join `[__mj_BizAppsCommittees].[vwCommittees]` for BizApps Committees v6.3 C4 IsA compatibility (`Committee.Name` moved to `Collaboration.Space`), and bind `Get Records` and `Get Record` core read actions to the Chief of Staff `Credentialing & Accreditation` skill for RLS-enforced entity queries.
- 79e2a9a: Run against the current `next` of MemberJunction and the BizApps it depends on.

  - **Committee terms are spaces.** A Committees term is now a child Collaboration space of its committee, so its committee is `ParentID` (with `StartedAt` / `PlannedCloseAt` / `ClosedAt`) rather than `CommitteeID`. The review access guard, panel votes, notifications, the docket and people operations, and the review-link operation read a term's committee through `ParentID`.
  - **Dependency ranges.** `mj-app.json` and the package manifests require the releases that carry what this app calls: BizApps Committees `>=7.3.0 <8.0.0`, Collaboration `>=7.2.0 <8.0.0`, Tasks `>=7.1.0 <8.0.0`, Common `>=7.1.0 <8.0.0` and Forms `>=7.1.0 <8.0.0`, on MemberJunction `6.3.0-edge.6` or later. `credentialing-core-entities-server` declares `@mj-biz-apps/collaboration-core`, which it imports. The integration tests declare `@mj-biz-apps/collaboration-entities`, which they now import.
  - **Explorer resources.** The applicant home, applicant standards, review assignments and staff pipeline resources load through batched, provider-scoped reads, and the Pipeline shows organization-wide KPIs that the server reads instead of counting one page of rows.
  - **Explorer reference reads.** The Credentialing Admin, Staff, Committee, Reviewer and Applicant roles get read-only access to `MJ: Search Scope Graphs`, `MJ: Conversation Types`, `MJ: Comment Types` and `MJ: Conversation Detail Source Types`, as MJ's own UI role has. Explorer's search and conversation engines read them for every signed-in user. Without them, search logged an error on every page and the assistant's composer offered no mentions.
  - **Team meetings.** The site-visit and board team's Meetings tab passes `CanSeeTeamSide`, which Collaboration's meetings widget now requires before it shows a Private meeting. The tab is shown only to Team-band viewers, and its rows are read as the viewer.
  - **Server.** `EngineNotifier` reads through the provider it configured the notification engine with, rather than a bare `RunView`.
  - **Regenerated code.** Entity forms and validators were regenerated against the current CodeGen. `Application` and `Review Team` project the seven columns Collaboration 7.2 added to Space. The per-entity GraphQL read queries (`mjBizAppsCredentialing<Entity>` and `RunmjBizAppsCredentialing<Entity>…View`) are gone, as in MemberJunction's own schema: read through `GetEntityRecord` and `RunView`, which apply the same permissions, row filters and access audit.
  - **Integration checks** follow the term-as-space schema (`cred-schema`, `cred-people`, the review world).

- d5d6d73: Hosts must install BizApps Sonar (`mj-bizapps-sonar` `>=7.1.0 <8.0.0`). Staff see how likely each open renewal is to happen, scored daily from fixed rules.

### Patch Changes

- c6d8974: An action run without a provider works on one of its own (`OwnProviderAction`). MemberJunction's task-graph dispatcher runs several actions at once and gives them none, so they shared the process's provider: overlapping hook runs and team-space steps joined each other's transactions, and one's rollback could undo another's writes. `HookActionSupport.ProviderFor`, which fell back to the shared provider, is removed.
- c6d8974: Action hooks start on MemberJunction versions that check action authorizations when a task graph is submitted. The `Credentialing Automation` role reads `MJ: Action Authorizations` for the actions it may read, and nothing else (`Credentialing: Automation Action Authorizations`). Those actions now include the ones a bound agent uses, in its steps or as agent actions, so a workflow agent with actions of its own can run as a hook.
- e79b471: MemberJunction and other BizApps packages are peer dependencies with caret ranges (nothing in `dependencies`), so a host keeps one copy of each. `credentialing-core`'s `common-entities` and `tasks-entities` moved from `dependencies` to `peerDependencies`; every such peer has an exact `devDependencies` anchor for local builds. Adds `check-dependency-model` to CI.
- c6d8974: A hook bound to a workflow (a Flow agent) now ends when the workflow does. MemberJunction completes an agent step as soon as it has handed a workflow to its dispatcher, so the hook run was marked Complete, and a blocking gate passed, while the workflow was still running or after it had failed. Such a hook now runs the workflow in place through the new action `Credentialing: Run Workflow Agent`, and the hook's time limit covers it. A workflow with a step that pauses (a person's task, a wait, an external step or a queued loop) is still handed to the dispatcher, and its hook ends when it has started. The actions package now depends on `@memberjunction/ai-agents` and `@memberjunction/aiengine`.
- 79e2a9a: Team-space reconciliation (`Credentialing: Reconcile Team Spaces`, `Credentialing: Reconcile Organization Team Spaces`) skips itself when a newer identical reconciliation is queued and not yet started. Every roster change enqueues one, and an organization reconcile walks every live application under its lock, so a busy organization queued hundreds of redundant runs that starved hook runs on the same dispatcher.
- 79e2a9a: A team-space reconcile also skips itself when a newer identical reconcile is already running and was claimed no earlier than it (`DurableSteps.IsSuperseded`, formerly `HasQueuedDuplicate`), and an organization walk asks again every 25 applications and stops once a newer walk has started. The dispatcher claims every ready step that fits in one pass, so identical reconciles enqueued together all started together: six membership saves on a large organization started twenty organization-wide walks that held every task slot for fourteen minutes.
- Updated dependencies [79e2a9a]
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
  - @mj-biz-apps/credentialing-core@7.0.0
  - @mj-biz-apps/credentialing-core-entities-server@7.0.0
  - @mj-biz-apps/credentialing-entities@7.0.0
