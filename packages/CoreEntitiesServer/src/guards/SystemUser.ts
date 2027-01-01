import type { UserInfo } from '@memberjunction/core';
import { UserCache } from '@memberjunction/generic-database-provider';

/**
 * The server's system user, for the few steps of this app that act as it. Each is listed
 * with its reason in `docs/isolation-read-paths.md` ("System-user work"):
 *
 * - `Credentialing.CreateOrganization` writes platform rows the calling admin has no permission on;
 * - deleting an accrediting organization reads whether the organization still has a program, because the
 *   only role that may delete one (`Credentialing Admin`) has no permission on programs;
 * - `Credentialing.SetCommitteeMember` finds or creates the user and Common person of an email and
 *   grants the `Credentialing Committee` role; the committee's term and membership are written by BizApps
 *   Committees' own operation (`Committees.SetCommitteeMember`), called as the staff member;
 * - `CredentialingCommitteeAccess` (committee/CredentialingCommitteeAccess.ts) reads whether the caller
 *   is staff of the accrediting organization behind a Common organization, for BizApps Committees'
 *   access rule;
 * - `SubjectAccess` (guards/SubjectAccess.ts) reads, after the caller's own row filter admitted the
 *   owned row, the authoring rows an applicant holds no permission on (version, program, standard,
 *   requirement) and the contact and membership rows that decide how a user acts for a subject
 *   ("B2: applicant data" in that document);
 * - the evidence store (`StorageEvidenceStore` in `@mj-biz-apps/credentialing-server`) writes, reads
 *   and removes evidence files and their `MJ: Files` rows, because no credentialing role holds a
 *   permission on `MJ: Files` or the storage account: the app's evidence route is the only door to
 *   the bytes (plan Decision 5);
 * - the reading queue (`reading/DatabaseReadingData.ts`) claims, reads and commits documents, and the
 *   recognizer and reader run their prompts, as the system user, because background work has no caller;
 * - prefill resolution (`prefill/PrefillRunner.ts`, `RunForSubject` and agent-authored writes under
 *   `DatabasePrefillData`): `RunForSubject` runs background resolution on each Draft application as the
 *   system user; interactive `RefreshPrefills` and `RunForApplication` authorize the caller first on
 *   `Application`, `StandardResponse` and evidence rows inside the lock before writing as the system
 *   user, because external roles hold no delete permission on `ResponseCitation` and bulk saves run
 *   without per-row RLS round-trips;
 * - `ReviewAccess` (guards/ReviewAccess.ts) reads an application with its subject, version and program,
 *   and the contact, membership, assignment, signatory and BizApps Committees membership rows that name
 *   the calling user, to decide the caller's standing, because the external roles hold no permission on
 *   any review entity ("B: review data" in that document);
 * - the AI review queue (`review/DatabaseReviewRunData.ts`, `ReviewRunQueue.Enqueue`, `ContextPacket`,
 *   `ObservationWriter`, `bindings/Verifier.ts`), the applicant-visible flags (`operations/ApplicantFlags.ts`),
 *   open-discrepancy status projection (`operations/ResponseWorkspaceHelper.ts`), and
 *   `Credentialing.GetProvenance` (platform prompt runs), each after standing where a caller exists
 *   ("System-user work added by review-to-release Task 8" and Task 10 in that document);
 * - data bindings (`bindings/BindableQueryStore.ts`, `bindings/HostQueryEvaluator.ts`,
 *   `bindings/PriorResponseEvaluator.ts`, `prefill/PrefillRunner.TriggerForVersion`): `BindableQueryStore`
 *   reads `MJ: Queries` / `MJ: Query Categories` / `MJ: Query Fields` / `MJ: Query Parameters` in the
 *   `Credentialing Bindings` category after staff authorization (`ListBindableQueries`, `GetBindings`,
 *   `SaveBinding`, `SetBindingStatus`, `DryRunBinding`) or during background/interactive prefill;
 *   `HostQueryEvaluator` reads `Subject.PartyRecordID` and runs queries via `RunQuery` (only after
 *   `BindingRules.IsRunnable` and `BindingRules.ValidatePartyValue`); `PriorResponseEvaluator` reads
 *   prior confirmed answers on the same lineage & program; and `PrefillRunner.TriggerForVersion` runs
 *   prefill on Draft applications of a version when a binding is activated.
 * - signing and issuing (`decisions/SignAndIssue.ts`, `decisions/CredentialNumbers.ts`,
 *   `decisions/CredentialSupport.ts`, `decisions/CredentialDocuments.ts`, `GetMyCredentials`, the
 *   docket's sign panel and `ReturnToStaff`): a signatory and an applicant hold no permission on the
 *   decision and credential tables, so after `ReviewAccess`/`CredentialAccess`/`SubjectAccess` standing
 *   the rows are read (and, for a signatory, written) as the system user; the stored letter's columns are
 *   recorded as the system user ("System-user work added by review-to-release Task 14" in that document).
 * - historical import (`importing/Importer.ts`, run by the operator command
 *   `packages/Server/src/importing/import-cli.ts` for an instance administrator): every read and write of an
 *   import (`ImportBatch`, `Subject`, `Application`, `StandardResponse`, `Decision`, `ReviewObservation`,
 *   `EvidenceDocument`, `ApplicationDocument`, `Credential`, `Cycle`) runs as the system user inside per-item
 *   `OperationWrite` transactions, because there is no signed-in caller and no role writes those tables;
 *   and `StandardResponseEntityServer` / `ApplicationDocumentEntityServer` read whether the parent application
 *   is historical as the system user (BR-16), so the caller's row filter never decides whether the guard applies
 *   ("System-user work added by review-to-release Task 18" in that document).
 * - Program Studio additions (Task 19): `ProposeFromHandbook` runs the `Credentialing: Handbook Reader`
 *   prompt as the system user after the staff caller's `ProgramVersion`/`Program` read succeeds, because no
 *   credentialing role holds permission on `MJ: AI Prompt Runs`; `GetRecordHistory` reads `MJ: Record Changes`
 *   (and user/role display metadata) as the system user only after establishing the caller's standing on the
 *   requested Application, Decision, Standard, or Credential, returning only per-entity allowlisted fields and
 *   role labels for non-staff viewers.
 * - Stage hooks (`hooks/HookRunAccess.ts` and `@mj-biz-apps/credentialing-actions` hook actions): the
 *   `Credentialing Automation` user holds no direct Credentialing entity grants; `HookRunAccess` reads the
 *   `HookRun` as the system user after verifying the caller holds `Credentialing Automation`, and each hook
 *   Action reads context and writes checks/observations as the system user inside `OperationWrite.Run` under
 *   `AuthoringLock.ForSubject` → `AuthoringLock.ForApplication`.
 * - Oral board scores (`assessments/OralBoardScoring.ts`): `Credentialing Reviewer` reads its own
 *   `MJ: Rubric Evaluations` and scores but holds no Create or Update on them, so `SubmitScore` writes the
 *   evaluation as the system user, with the examiner as `EvaluatorUserID`, after its standing, assignment,
 *   scope and rubric checks.
 * - Collaboration roster reconciliation (`collaboration/CollaborationSync.ts` and
 *   `collaboration/DatabaseCollaborationSyncData.ts`): `CollaborationSync.ReconcileApplication` reads the
 *   application's staff, assignments, conflicts and Collaboration spaces/members and ensures spaces, owner
 *   seats, member seats (`SyncSource = 'credentialing'`), and `ClosedAt` as the system user inside
 *   `OperationWrite.Run` under `AuthoringLock.ForApplication`, because `CredentialingSpaceServerDriver`
 *   only allows the system user to create Credentialing spaces and change seats.
 * - The Space leg of Applications and Review Teams (`collaboration/SpaceParentAsSystem.ts`, `SpaceRecord.ts`,
 *   `SpaceOwnerSeat.ts`, `InitialReaderSeats.ts`, `ReviewPanelSpace.ts`): both are IS-A subtypes of Collaboration's
 *   Spaces, and Collaboration authorizes every save of a subtype as a space write the caller holds no grant for, so
 *   inside an operation that already authorized the caller, the Space row is saved and deleted as the system user (the
 *   subtype row still saves as the caller); a new record's space columns are read (subject, version, program,
 *   accrediting organization, space type) and its owner seat, first reader seats and review panel are written as the
 *   system user in the same transaction (spec "Write boundary").
 * - The child-row guards' parent reads (`ReviewRow.IsHistoricalApplication`, `ApplicantRow.SubjectOfParent`): an
 *   operation write of a review or applicant-data row reads its application's `IsHistorical` (BR-16) and a new row's
 *   parent `SubjectID` as the system user, because the operation already authorized the caller and Collaboration's
 *   Visible Spaces filter hides an application from staff whose seat no reconcile has written yet ("C9: System-user
 *   work added by C9" in that document).
 * - Team meetings (`meetings/DatabaseTeamMeetingsData.ts`, through `meetings/SiteVisitMeetings.ts` and
 *   `meetings/OralBoardSessionMeetings.ts`): `ScheduleSiteVisit`, `UpdateSiteVisit`, `CancelSiteVisit`,
 *   `DissolveReviewTeam`, `ScheduleOralBoardSession`, `UpdateOralBoardSession` and `CancelOralBoardSession`, after
 *   `ReviewAccess` has established the caller as Staff of the application and inside their `OperationWrite`
 *   transaction, read and write the visit's or session's BizApps Tasks meeting, its attendees and its links (to the
 *   review team, its space and the visit or session) — plus `MJ: Record Changes` provenance checks on legacy
 *   `MeetingLink` fallback — as the system user, because `Credentialing Staff`, `Credentialing Reviewer`, and
 *   `Credentialing Applicant` hold filtered Read-only permissions on Tasks' meeting entities (`Tasks: Visible
 *   Meetings`, `Tasks: Visible Meeting Links`, `Tasks: Rows Of Visible Meetings`, with Collaboration's `Space
 *   Participant` adding `Meetings In Reach`) and no Credentialing role holds write permission on Tasks meetings or
 *   read permission on `MJ: Record Changes`, while Tasks admits the system user as a meetings administrator; when the
 *   scheduling staff member has no Common person to organize the meeting, it is found by email or made and linked to
 *   their user (`InvitationSupport.EnsureUserAndPerson`, as `SetCommitteeMember` does).
 * - Panel vote results (`packages/Server/src/voting/CredentialingPanelServerDriver.ts`): the Voting administrator who
 *   certifies a panel election holds no permission on `Panel Vote`, so inside Voting's certification transaction the
 *   certified result is recorded through `PanelVotes.RecordResult` as the system user.
 * - Public credential verification (`packages/Server/src/verification/VerificationRoute.ts`): the
 *   pre-auth `GET /credentialing/verify/:token` route reads one `Credential` by `VerificationToken`,
 *   its `Program`, and its `Subject.DisplayName` as the system user, returning only FR-12.6's
 *   whitelisted fields (never application content).
 * - Staff interviews on a site visit (`visits/VisitInterviews.ts`, `operations/RequestVisitInterviewsServerOperation.ts`,
 *   `operations/ResendVisitInterviewServerOperation.ts`, `operations/AdvanceApplicationServerOperation.ts`,
 *   `operations/GetVisitInterviewsServerOperation.ts`, `operations/MarkVisitInterviewReadServerOperation.ts`,
 *   `operations/GetMySubjectsServerOperation.ts`, `operations/PostObservationServerOperation.ts`):
 *   read the team, standard and `Site Visit Interviews` rows under the lock as the system user after caller
 *   authorization; `VisitInterviews.CancelOpen` cancels `Open` interviews as the system user inside
 *   `WithdrawApplication`, `CloseApplication` and `DissolveReviewTeam` because an applicant withdrawing holds
 *   no grant on `Site Visit Interviews`; `VisitInterviews.TurnOffLinks` reads `Cancelled` interview IDs
 *   as the system user after commit so their links can be turned off; `VisitInterviews.RequireReadAccess`
 *   checks a reviewer's `Site Visit` team kind as the system user and `GetVisitInterviews` reads interview,
 *   section, standard and team rows as the system user because reviewers hold no grant on `Site Visit Interviews`;
 *   `MarkVisitInterviewRead` reads the interview by ID as the system user before checking access (so missing
 *   and unauthorized rows refuse identically) and saves as the system user for a reviewer (staff save as
 *   themselves); `GetMySubjects` reads non-cancelled interview rows of the applicant's own applications as
 *   the system user because applicants hold no grant, returning only `{ PersonName, Finished }`; and
 *   `PostObservation` calls `VisitInterviews.ReviewerMayNoteStandard` inside the lock so an attested
 *   visiting-team reviewer can post a new note on a standard their team has a non-cancelled interview on.
 * - Daily renewal likelihood scoring (`renewal/RenewalLikelihood.ts`, `renewal/SweepClaim.ts` `StartRun`/`EndRun`,
 *   triggered by `ScoreRenewalsAction` for `SystemUser` or `Developer`): claims the `SweepRun` run marker
 *   (`renewal-scores`, slot `running`), reads and auto-publishes the shipped `Likelihood to renew` score model on
 *   first run, refreshes `SonarEngineBase`, runs `RecomputeOrchestrator.recompute`, and verifies persisted `Scores`
 *   rows as the system user, because background scoring has no interactive caller and no Credentialing role holds
 *   permissions on BizApps Sonar tables.
 * - Unified Inbox action completion (`notify/NotificationActionCompletion.ts`, `operations/AcknowledgeNotificationServerOperation.ts`):
 *   stamps `ActionCompletedAt` on open `MJ: User Notifications` rows via `RunView` (`ResultType: 'entity_object'`)
 *   post-commit when a domain action resolves (for all affected recipients) or when a signed-in user explicitly
 *   acknowledges their own Credentialing notification via `Credentialing.AcknowledgeNotification` (strictly
 *   enforcing `UserID = user.ID` in SQL and in-memory plus Credentialing-only scope, since external roles hold no
 *   direct update grant on `MJ: User Notifications`).
 *
 * Any new use must be added to that list.
 */
export class SystemUser {
    /**
     * The system user from the server's user cache. Throws when the cache does not hold it; `purpose`
     * names the step that needed it, as the start of that error's sentence.
     */
    public static Get(purpose: string): UserInfo {
        const system = UserCache.Instance.GetSystemUser();
        if (system == null) {
            throw new Error(`${purpose} needs the system user, and the server user cache does not hold it.`);
        }
        return system;
    }
}
