# Isolation read paths (B1)

Every way a signed-in user can reach a credentialing row, and what keeps one accrediting
organization's data from another organization's staff and from the external roles
(`Credentialing Applicant`, `Credentialing Reviewer`, `Credentialing Committee`).

**Status for B1** is one of:

- **filtered by the platform** — MemberJunction applies the role's entity permission and row filter
  (`metadata/entity-permissions/`, `metadata/row-level-security-filters/`) on this path;
- **guarded by this app** — the credentialing server code refuses the request itself (entity
  subclasses in `packages/CoreEntitiesServer`, Task 6; remote operations, Task 7);
- **unreachable for external roles** — the external roles hold no permission row that opens the path.

**Proof** names the isolation probe case (`pnpm run probe:isolation`, `scripts/dev/probe-isolation.mjs`,
over MJAPI's HTTP and GraphQL surface as personas of `scripts/dev/personas.json`) or the
integration check (`CRD-05 - Isolation`, `cred-isolation.N`, server transport) that proves it.
Source references are to MemberJunction at tag `v6.2.2`.

| Read path | Staff of another organization | External roles | Proof |
|---|---|---|---|
| **RunView** (lists, grids, pickers, `RunViews`, the generated `Run…DynamicView` resolvers) | Filtered by the platform: the Read filter of the role's permission row is added to the view query (`mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:3219-3224`). A browser `ExtraFilter` that subqueries a row-filtered view is refused by MJAPI, so a filter cannot route around the row filter (docs/dev-instance.md, "Program Studio"). | Unreachable: no permission row on the seven entities, so the read is refused (`does not have read permissions`). | `cred-isolation.1`, `.4`, `.6`; probe **P1**, **P3** |
| **Platform entities that would expose people or organizations** (`MJ: Users`, `MJ: Entities`, Common `People` and `Organizations`) | Not granted to any credentialing role. | Unreachable (read refused). | probe **P2** |
| **Committee types** (`Committees: Types`, the list in the New committee form) | Not organization data: a catalog of kinds of committee (`Standing Committee`, `Workgroup`, …) shared by every organization. `Credentialing Staff` read all of it through the filter `Credentialing: Committee Type Catalog` (`(1 = 1)`, present so no grant outside this app's schema is unfiltered); no write. | Unreachable: no permission row (read refused). | `cred-isolation.8` |
| **Credential registry** (`MJ_BizApps_Credentialing: Accredited Credentials`, the read-only virtual entity over `vwCredentialRegistry`) | Filtered by the platform: `Credentialing Staff` reads it through `Credentialing: Staff Rows By Program`, so only the credentials of its own organizations' programs. The view carries program, issuer, status and dates for person subjects, in every status; it carries no organization, no verification token or link, and no application content. | Unreachable (read refused): no external role and not `UI` holds a permission row on it. Another app that verifies through it (BizApps Referrals' bridge) reads as the calling user, so that user needs the staff grant, or a Read grant the host adds for its own role. | `cred-isolation.21`, `cred-schema.13` |
| **Single-record load** (`BaseEntity.Load` / `InnerLoad`, the generated `mjBizAppsCredentialing<Entity>(ID)` resolver) | Filtered by the platform: the resolver checks read permission and appends the row filter (`packages/Server/src/generated/graphql-schemas/__mj_BizAppsCredentialing.ts`, e.g. the `mjBizAppsCredentialingProgram` query). Another organization's ID loads nothing, exactly like a nonexistent ID. | Unreachable (read refused). | `cred-isolation.2`; probe **P4** |
| **Record display name** (`GetEntityRecordName`, behind every link, breadcrumb and picker label) | Filtered by the platform: read permission is checked and the provider's lookup applies the user's read filter (`mj/packages/MJServer/src/resolvers/EntityRecordNameResolver.ts:36-73`). | Unreachable. | probe **P4** (record name `none`) |
| **GraphQL writes** (generated `Create…`/`Update…`/`Delete…` mutations, entity `Save`/`Delete`) | Guarded by this app and filtered by the platform: the Task 6 guards read every parent as the caller and refuse with `Record not found.`; an update or delete first reloads the stored row through the caller's filter (`mj/packages/MJServer/src/generic/ResolverBase.ts:1993-2017`), even when the client sends `OldValues___`, and the Create/Update/Delete filters check the row (docs/dev-instance.md, "Roles, row filters and permissions"). The refusal for another organization's record equals the refusal for a random ID. | Unreachable: no Create/Update/Delete permission. | `cred-isolation.3`, `.4`; probe **P5**, **P8**, **P10b** (staff-b and applicant-a deleting accrediting body A: refused, nothing deleted) |
| **Remote operations** (`Credentialing.CreateProgram`, `.CloneVersionToDraft`, `.ReorderVersionTree`, `.CreateOrganization`, `.CreateCommittee`) | Guarded by this app: `Authorize` requires `Credentialing Staff` (or `Credentialing Admin` for organization setup); the bodies load and save as the caller, so every guard and filter above applies, and a record of another organization answers `Record not found.`. `CreateCommittee` reads the program and its organization as the caller in the same way, then has BizApps Committees create the committee (`Committees.CreateCommittee`, called as the caller; "System-user work" below). | Guarded by this app: `Authorize` refuses (`FORBIDDEN`). | `cred-operations.*`, `cred-isolation.3`; probe **P8**, **P9**, **P10c** |
| **Saved Queries** (`GetQueryData`, `RunQueries`, …) | Unreachable: no credentialing role holds any permission row on `MJ: Queries`, and no saved query's SQL reads a credentialing view today. A saved query is authorized against the SQL it renders, **except that a query carrying `MJ: Query Permissions` rows is authorized by its role list alone** (`mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:5815-5845`), which bypasses row filters. A later plan that ships a query reading credentialing views must not give it query permissions for these roles. | Unreachable. | `cred-isolation.8`; probe **P7** |
| **Ad-hoc SQL** (`ExecuteAdhocQuery`, `TestQuerySQL`) | Unreachable on this instance: no read-only data source is configured, so MJAPI refuses every ad-hoc query (`No read-only data source available…`). Where one is configured, the SQL is authorized only if the caller can read **every** view it touches unscoped — no row filter (`mj/packages/MJServer/src/resolvers/AdhocQueryResolver.ts:100-120`) — and staff hold only filtered reads, so it is refused. | Unreachable (same; external roles hold no read at all). | probe **P7** |
| **Record change history** (`MJ: Record Changes`, the record's history panel, version history) | Unreachable: the raw change rows are not row-filtered by the record's own filter (FRD NFR-2.2), so no credentialing role holds any permission row on `MJ: Record Changes` and none holds `UI`. | Unreachable. | `cred-isolation.8`; probe **P6** (the control reader sees the sample program's change row; staff-b and applicant-a are refused) |
| **Relationship loads** (related-record grids and tabs on a form, `EntityRelationship` views) | Filtered by the platform: they are RunViews of the related entity as the user. | Unreachable (read refused). | same as RunView: `cred-isolation.1`; probe **P1**, **P3** |
| **Global search** (`Search everything…`, `SearchEntities`) | Filtered by the platform: `SearchEntities` runs RunViews as the requesting user (`mj/packages/MJServer/src/resolvers/SearchEntitiesResolver.ts:104-151`). Knowledge search needs a search scope; no `MJ: Search Scope Entities` or `MJ: Entity Documents` row names a credentialing entity in B1. | Unreachable (no read on the seven; no search scope). | same path as RunView; not probed separately |
| **Engine caches** (`BaseEngine` subclasses loaded in the browser) | Filtered by the platform: an engine loads through RunView as the signed-in user, and a config the user cannot read is skipped (`BaseEngine.CheckPermissionsOrSkipAll`, `mj/packages/MJCore/src/generic/baseEngine.ts:2138`). B1 adds no credentialing engine. | Same. | Task 8 / Task 12 browser checks (the "Skipping N config(s)" warnings) |
| **System-user work** | **Three places in B1** (B2 adds the reads and writes listed under "B2: applicant data" below), all reached through `SystemUser.Get` (`packages/CoreEntitiesServer/src/guards/SystemUser.ts`, `UserCache.Instance.GetSystemUser()`). **1.** `Credentialing.CreateOrganization` (`packages/CoreEntitiesServer/src/operations/CreateOrganizationServerOperation.ts`), after `Authorize` has established `Credentialing Admin`, writes the Common organization, the accrediting organization, the membership and the `MJ: User Roles` / `MJ: User Applications` rows **as the system user**, because the calling admin has, and should have, no permission on those platform entities. It returns only the IDs it wrote. **2.** Deleting an accrediting organization (`packages/CoreEntitiesServer/src/AccreditingOrganizationEntityServer.ts`) **reads, as the system user, whether that one organization has any program** (`Fields: ['ID']`, `MaxRows: 1`, read-only), because the only role that may delete an organization, `Credentialing Admin`, has no permission on programs: read as the caller, the check was refused and so was every delete (measured). The admin provisions organizations and may be told that programs exist (the refusal is the fixed sentence `Remove this organization's programs before deleting it.`), never which: nothing about a program reaches the caller. The read runs only for a caller holding Delete on accrediting organizations, after the organization has been re-read as that caller; any other caller gets the platform's permission refusal first. **3.** `Credentialing.CreateCommittee` (`packages/CoreEntitiesServer/src/operations/CreateCommitteeServerOperation.ts`), after `Authorize` has established `Credentialing Staff`, no longer writes as the system user itself: it fixes the owning organization (the caller names a program, the program and its accrediting organization are read **as the caller**, so another organization's program answers `Record not found.`, exactly like a random ID) and then calls BizApps Committees' `Committees.CreateCommittee` in-process **as the caller**, with that organization's Common organization, never a value the caller sent. Committees decides whether the caller may act for the organization (`CredentialingCommitteeAccess`, `packages/CoreEntitiesServer/src/committee/CredentialingCommitteeAccess.ts`, admits `Credentialing Staff` with a membership of the accrediting organization behind that Common organization, reading that one membership as the system user), applies its own rules (the type exists; the name is unique among the organization's committees that are not Dissolved) and writes the committee as the system user, because staff hold only the filtered Read on `Committees: Committees`. The caller learns only Committees' fixed sentences (`Choose a committee type.`, `A committee named … already exists for this organization.`), both about the caller's own organization. The same rule governs a staff member calling `Committees.CreateCommittee` directly, as the embedded `committee-edit-dialog` does: it is admitted only for the Common organization of an accrediting organization the caller is a member of. Nothing else in B1 acts as the system user. (Outside this app: magic-link redemption provisions accounts as MJAPI's configured provisioning user, and MJAPI's system API key — used by the integration harness and seeding — is the `System` user; neither is reachable by a signed-in credentialing user.) | Guarded by this app (`FORBIDDEN`; the delete: no Delete permission). | `cred-operations.8`–`.10`, `.13`, `.14`, `.16`–`.20`, `cred-operations-wire.1`; probe **P8**, **P10b**, **P10c** (staff-b told `Record not found.`, applicant-a `FORBIDDEN`, each like a random program ID; no committee created) |
| **Magic-link invite rows** (`MJ: Magic Link Invites`) | Unreachable: no credentialing role holds any permission row on it; links are issued by the local dev Owner (docs/dev-instance.md, "Signing in as a persona"). | Unreachable. | probe **P10** (Create refused for want of permission; read refused) |
| **File download** (evidence bytes, B2 Task 7) | The only door is this app's route `GET /credentialing/evidence/:documentId/content`, mounted post-auth by `EvidenceRouteExtension` (`packages/Server/src/evidence/`). It loads the document **as the caller** through `SubjectAccess.Document` (the subject's row filter decides) and then requires `SubjectAccess.ActorFor` to be `Applicant` (a contact of the subject) or `Staff` (a member of the owning organization); anything else, including a malformed or random ID, answers the identical `404 {"Message":"Record not found."}`, decided before any storage call. Only then is the object read, as the system user, through the evidence store. Uploads go through `POST /credentialing/evidence`, which admits only a caller acting as `Applicant` for the subject (staff get the same 404, FR-5.9). No credentialing role holds a permission on `MJ: Files` or on the storage account, so MJ's own file resolvers (`GetFileContents`, `CreateMediaAccessToken`, `DownloadUrl`) refuse them. On the dev instance the account carries one `MJ: File Storage Account Permissions` row, for the System user, because MJ Storage treats an account with no rows as open to every signed-in user (`StorageAccessEvaluator`). Responses carry `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`. A request without a token is answered `401` by MJAPI's authentication before the route. | Same route: a contact of another subject gets the same 404; reviewers and committee members hold no read on evidence documents, so the document does not load (404). | `cred-evidence.6`, `.7`, `.8` (client transport) |
| **Direct database access** | Unreachable: only the MJAPI and CodeGen service accounts connect to the database; no user role maps to a database login (all five roles have `SQLName: null`, `metadata/roles/.roles.json`). | Unreachable. | — |

## Who is outside the organization boundary

- **`Developer` and `Integration`** keep CodeGen's full, unfiltered access to the seven entities
  (`mj.config.cjs` `newEntityDefaults.PermissionDefaults`). They are instance-administration roles:
  an unfiltered grant from any role exempts the user from row filters
  (`EntityInfo.UserExemptFromRowLevelSecurity`, `mj/packages/MJCore/src/generic/entityInfo.ts:5012-5046`),
  so a holder reads every organization's rows by design. No world user or persona holds either role
  beside a credentialing role.
- **A host employee holding `UI` together with a credentialing role** is inside the host's trust
  boundary, not an organization's. `UI` carries unfiltered reads on platform entities that row
  filters do not cover — `MJ: Record Changes` above all — so such a person can read every
  organization's change history. That is a decision for the host to make about its own staff (Task 8);
  no credentialing role holds `UI`, and no world user or persona holds both.
- **`Credentialing Admin`** reads every accrediting organization and membership (unfiltered, FR-1.2:
  the admin provisions organizations) and no program content. Deleting an organization tells the
  admin only *whether* it still has programs (the system-user read above), never which.

## What bounds the anonymous intake

A completed intake form runs `Credentialing: Create Application From Intake` (`packages/Actions/src/CreateApplicationFromIntakeAction.ts`,
`IntakeApplication.Create`), which finds or creates a user for the address the respondent typed, grants it `Credentialing Applicant`, creates
a Draft application and queues one invitation email. The address is not verified first: the invitation is the verification, and the
respondent gains no access without redeeming it. So the bound on unsolicited accounts and emails is the bound on completed submissions, and
BizApps Forms owns it. This app adds no second counter.

- **Rate.** Forms refuses a completed submission past `FORMS_COMPLETION_MAX` per `FORMS_RATELIMIT_WINDOW_MS` per client address and link
  (20 per minute by default), and past `FORMS_RATELIMIT_MAX` per session and link (10 per minute by default)
  (`bizapps-forms/packages/CoreEntitiesServer/src/submission/config.ts`, charged in `FormSubmissionEngine`). The intake action runs only after
  a submission passes both.
- **Captcha.** A Forms link can require a Turnstile captcha (`FORMS_TURNSTILE_SECRET`, `FORMS_TURNSTILE_SITE_KEY`). Require it on an intake
  link that is published openly: the rate caps bound one address, and only the captcha bounds a distributed sender.
- **Repeats.** One form response creates at most one application (`IntakeFormResponseID`, read under the lock), and a subject with an open
  application on the version is refused a second one by `ApplicationLifecycleRules.CanStart`.

## Owed by the plan that adds invite issuing

B1 issues magic links only from the test harness, as the local dev Owner. A staff member issuing
invites from the product needs more than `inviteIssuerRoleNames`:

- `MagicLinkService.CreateInvite` saves the `MJ: Magic Link Invites` row **as the caller**
  (`mj/packages/MJServer/src/auth/magicLink/MagicLinkService.ts:197-207`), so the issuer needs Create
  on that entity. Measured: `staff.a@example.test`, who passes the issuer check, gets HTTP 400
  `Does NOT have permission to Create MJ: Magic Link Invites records`.
- An **unfiltered** Create there would let its holder call the generated `CreateMJMagicLinkInvite`
  mutation directly, with any `RoleID` and `ApplicationID` and a `TokenHash` of a token they chose.
  The grantable-role allow-list is checked only in `CreateInvite` (`MagicLinkService.ts:175-185`);
  redemption only looks the role up (`MagicLinkService.ts:484-488`) and then grants it
  (`provisionUser`, `:673-720`; `createScopedUser`, `:763-826`). So a staff member could mint, for
  example, a `Developer` account.
- That plan must therefore either issue invites through a server-side operation that validates the
  role and application and writes the invite row itself (as this app's `CreateOrganization` writes its
  platform rows), **or** grant a Create filter limited to the caller's own invites
  (`CreatedByUserID`), the three external roles and the Credentialing application — with a check
  proving a staff user cannot create an invite for any other role or application.
- Until then, probe **P10** proves the present state: neither `staff-b` nor `applicant-a` can create
  or read an invite row.

## B2: applicant data (Task 3)

The nine **applicant-data entities** — Subjects, Subject Contacts, Applications, Standard Responses,
Response Citations, Evidence Documents, Document Attestations, Application Documents, Extractions —
each carry their subject (`Subject.ID`, every other row `SubjectID`), so two filters per role cover
them all. `Response Sources` is authoring data under a version and follows B1's tree pattern.

| Filter | Text | Attached to |
|---|---|---|
| `Credentialing: Applicant Subjects` | `(ID IN (SELECT c.SubjectID FROM [__mj_BizAppsCredentialing].[vwSubjectContacts] c WHERE c.UserID = TRY_CAST('{{UserID}}' AS UNIQUEIDENTIFIER)))` | Subjects, for `Credentialing Applicant` |
| `Credentialing: Applicant Rows By Subject` | `(SubjectID IN (SELECT c.SubjectID FROM [__mj_BizAppsCredentialing].[vwSubjectContacts] c WHERE c.UserID = …))` | the other eight, for `Credentialing Applicant` |
| `Credentialing: Staff Subjects` | `(AccreditingOrganizationID IN (<membership>))` | Subjects, for `Credentialing Staff` |
| `Credentialing: Staff Rows By Subject` | `(SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID IN (<membership>)))` | the other eight, for `Credentialing Staff` |

Grants: `Credentialing Applicant` and `Credentialing Staff` each hold Read, Create and Update — no
Delete — on the nine, with the matching filter on read, create **and** update.
`Credentialing Staff` holds RCUD on `Response Sources` with `Credentialing: Staff Rows By Version`.
`Credentialing Reviewer` and `Credentialing Committee` hold nothing on any of the ten. An applicant
holds no permission row on Programs, Program Versions, Sections, Standards, Document Requirements,
Response Sources, Accrediting Organizations or Organization Memberships (`cred-subject-isolation.6`).
`Extractions` and `Evidence Documents` carry `ExtractedText`: the subject's own material, readable
to its contacts and its organization's staff.

**Changed by C9 (IsA spaces):** `Applications` (and `Review Teams`, below) are no longer read through
these subject filters. Each application is a Collaboration space, and its readers are its seats; see
"C9: Applications and Review Teams are Collaboration spaces" at the end of this document. The other
seven applicant-data entities keep the filters above.

### How the create and update filters are evaluated (Task 3 Step 3 discovery)

Read from MJ v6.2.2 (`mj/packages/MJCore/src/generic/databaseProviderBase.ts:2126-2195`,
`mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:7633-7760`):

- **Create**: `CheckCreateRLS` evaluates the Create filter against **the new row's values** — a
  synthetic one-row subquery projecting every non-virtual field as the caller set it
  (`SELECT CASE WHEN (<filter>) THEN 1 ELSE 0 END FROM (SELECT <values>) AS newrow`, NULLs typed from
  metadata). It runs after validation and again after the before-save hooks (post-image), so a hook
  cannot move a new row out of scope. Refusal: `Access denied for new <entity> record`. A column the
  database fills on insert is NULL there, so `Credentialing: Applicant Subjects` (`ID IN …`) can never
  admit a Subject created without an explicit ID — no applicant path creates one.
- **Update**: `CheckRecordRLS` checks the **stored row** by primary key against the Update filter
  (pre-image; refusal `Record not found or access denied for <entity>`), then
  `CheckUpdateRLSPostImage` checks the **new values** the same synthetic way. The post-image check is
  skipped only when the filter decomposes into simple `column <op> literal` terms none of which is
  dirty; these filters hold subqueries, so it always runs.
- **Delete**: `CheckRecordRLS` on the stored row with the Delete filter (no role holds Delete on the nine).
- The filter subqueries run on the saving transaction's connection, so rows inserted earlier in the
  same operation (a new subject, then its contact) are visible to them (as B1's `CreateProgram` showed).

So create and update filters **are** enforced on the values written. They are not the only guard: the
nine entity subclasses refuse every save and delete that is not an operation write (below), and every
operation reaches its rows through `SubjectAccess` first.

### What guards each path

| Path | Guard | Proof |
|---|---|---|
| RunView / single-record load / record name / relationship grids of the nine | Filtered by the platform with the four filters above. Another subject's or organization's rows are not returned. | `cred-subject-isolation.1`, `.2` |
| Generated create/update/delete mutations, any entity `Save`/`Delete` of the nine | **Guarded by this app** — refused for every caller, staff and the system user included, with `This record is changed only through the application's own actions.`: each subclass (`packages/CoreEntitiesServer/src/*EntityServer.ts`, through `guards/ApplicantRow.ts`) admits only a write made through an operation's `OperationWrite` scope (`guards/OperationWrite.ts`, a module-private `WeakSet` that nothing a request sends can reach). An admitted write still runs the platform's permission and filter checks as the caller, after the subclass has restored the immutable columns from the loaded row and set `SubjectID` from the parent (read as the caller). | `cred-subject-isolation.4` (refused, row unchanged), `.5` (admitted write saves as the contact; its record change names the contact; a changed `SubjectID` is restored). Through MJAPI (Task 3 runtime check): staff-a's `UpdatemjBizAppsCredentialingStandardResponse` (`Status: "Confirmed"`) and `DeletemjBizAppsCredentialingStandardResponse` on a `Sample Applicant One` response both answered `This record is changed only through the application's own actions.`; the stored row stayed `Empty`. |
| Remote operations of Tasks 4–11 | **Guarded by this app** — `SubjectAccess` (`guards/SubjectAccess.ts`) reads the subject, application, response or document **as the caller**; nothing loads → `Record not found.`, identical to a random ID. | `cred-subject-isolation.3` |
| `Response Sources` writes | Staff only (permission), Draft version only, under the version lock (`ResponseSourceEntityServer.ts`, `ResponseSourceRules`); `ProgramVersionID` is the standard's, set by the server. | Task 10 `cred-prefill.7` |

### System-user reads added by Task 3

All through `SystemUser.Get`, and only **after** the caller's own row filter has admitted the owned row:

- `SubjectAccess.Application` reads the application's **version and program**; `SubjectAccess.Response`
  reads the response's **standard and version** — by the IDs the admitted row carries, one row each.
  An applicant holds no permission on authoring entities (plan Decision 3); these entity objects go to
  server code, never to the client, which receives only what an operation returns.
- `SubjectAccess.Requirement` reads one **document requirement** by ID and admits it only when the
  subject (already admitted) holds an application on the requirement's version; otherwise
  `Record not found.`.
- `SubjectAccess.ActorFor` reads the subject's **contact rows and its organization's memberships**,
  filtered to the one user and the one subject (`ID` only), to decide `Applicant` or `Staff`
  (`Applicant` wins when both, and each also requires the matching role). An applicant cannot read
  memberships.
- Probe **P1** was re-scoped in Task 3: `applicant-a` is a contact of `Sample Applicant One`, so P1 asserts it reads nothing from the eight authoring entities (B1's seven and Response Sources), while Task 12 adds its nine applicant-data entity reads to the probe (**P11**–**P20**). **P3** (reviewer, committee member) covers all seventeen entities (**P3** + **P18**).
- The integration world (`packages/IntegrationTests/src/world/applicant-world.ts`) writes its
  subjects, party records, contacts, applications and responses as the system user inside
  `OperationWrite`, as an invitation will; test code, not product code.

### System-user reads and writes added by Task 4

`Credentialing.InviteApplicant` and `Credentialing.ReissueInvitation` authorize `Credentialing Staff`
first, load the version/program (or contact) as the caller (so another organization stops with
`Record not found.`), take `AuthoringLock.ForUserEmail` (normalized email, then organization and version
for `InviteApplicant`), and then use `SystemUser.Get` only for the shared platform records that staff
cannot read or write directly:

- **BizApps Common party records (`MJ_BizApps_Common: People` / `Organizations`):** finds or creates
  the party record for a newly created `Subject` (`PartyEntityID` / `PartyRecordID`) and links a newly
  created `MJ: Users` row (`LinkedEntityID` / `LinkedEntityRecordID` pointing to `People`), matching B1's
  `CreateOrganization`.
- **Users, roles, and applications (`MJ: Users`, `MJ: User Roles`, `MJ: User Applications`):** reads
  users by `LOWER(Email)` to reject internal accounts (holding `Credentialing Staff`, `Credentialing Admin`,
  or any role outside external roles + `Magic Link Baseline`) and to reuse existing external users without
  duplicating rows; creates new external `User` rows (`Type = 'User'`) and adds the
  `Credentialing Applicant` role and `Credentialing` application row, then refreshes `UserCache` after commit.
- **Magic-link invitations (`MJ: Magic Link Invites`):** after transaction commit,
  `MagicLinkInvitationIssuer` calls `MagicLinkService.CreateInvite` passing the configured provisioning
  principal (`magicLink.contextUserForProvisioning` or `SystemUser.Get`), with fixed role
  `Credentialing Applicant`, fixed application `Credentialing`, and `MaxUses: 1`. Staff retain zero
  permission on `MJ: Magic Link Invites` (`cred-invite.9`, P10).
- **Applicant-data writes (`Subject`, `SubjectContact`, `Application`, `StandardResponse`):** written
  as the caller inside `OperationWrite.Run` so entity permissions and org-scoped row filters run against
  the staff caller (`InvitedByUserID` and audit records carry the staff caller).

### System-user work added by Task 7 (evidence storage)

- **Evidence files (`MJ: Files`, the storage account's objects):** `StorageEvidenceStore`
  (`packages/Server/src/evidence/StorageEvidenceStore.ts`) writes, reads and removes evidence objects
  and their `MJ: Files` rows as the system user, on the ONE account named by
  `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT` (never MJ Storage's "first account" fallback), every object
  under `credentialing-evidence/`. It is called only after the route or the intake admitted the caller
  as above; it reads or removes a file only when that row is an evidence object of that account. The
  caller receives the bytes (download) or the document's ID, text status and note (upload), never a
  file ID's storage location.
- **What stays as the caller:** the subject, requirement admission, the current document and the
  applications that froze it, and every `EvidenceDocument` / `DocumentAttestation` write are made as
  the caller inside `OperationWrite` (`EvidenceIntake`, `AttestInLieu`, `ConfirmDocumentCurrent`).

### System-user work added by Task 9 (the reading queue)

- **The reading queue** (`packages/CoreEntitiesServer/src/reading/DatabaseReadingData.ts`) has no
  caller: it is started by an upload's nudge after commit, by the boot sweep and by the sweep timer. It
  reads and writes as the system user, on a fresh isolated provider per unit of work, and every write is
  an entity save inside `OperationWrite` under `AuthoringLock.ForDocument` (claims, renewals, requeues,
  failures) or `ForSubject` then `ForDocument` (the commit), after a re-read. What it writes: the
  document's `ReadingStatus`/`ReadingNote`/claim columns, a scan's recognized text once
  (`ExtractedText`, `TextStatus`, `TextNote`, `PageCount`), and `Extraction` rows for standards of the
  subject's **Draft** applications only (re-read inside the commit's locks; a submitted application's
  extractions are neither superseded nor added to). It reads only the document, the sources naming its
  requirement, those standards and the subject's Draft applications on those versions. Nothing it reads
  is returned to a client; the contact and staff see its results through `GetDocumentLibrary` as before.
- **The recognizer and the reader** (`packages/Server/src/reading/`) run the prompts
  `Credentialing: Scan Reader` / `Credentialing: Evidence Reader` as the system user. Their prompt runs
  hold the document's text, and the scan reader's hold the file itself (`AIPromptRun.Messages`); no
  credentialing role holds a permission on `MJ: AI Prompt Runs` (Task 12 probe P16).
- **`Credentialing.RequeueReading`** ("Read again") stays as the caller: the document is read through
  `SubjectAccess.Document` (another subject's or organization's document answers `Record not found.`),
  `ActorFor` must be `Applicant` or `Staff`, and the save is the caller's, inside `OperationWrite`
  (`cred-reader.9`).

### System-user work added by Task 10 (prefill resolution)

- **`PrefillRunner.RunForSubject`** (`packages/CoreEntitiesServer/src/prefill/PrefillRunner.ts`) runs in
  the background when a document reading commits (`CredentialingServices.OnReadingCommitted`): it reads
  the subject's Draft applications on an isolated provider and runs `RunForApplication` as `SystemUser.Get`.
- **`PrefillRunner.RunForApplication` & `Credentialing.RefreshPrefills`:** `RefreshPrefills` authorizes
  `Applicant` or `Staff` for the subject via `SubjectAccess.Application` + `ActorFor`, and `DatabasePrefillData`
  re-reads the `Application` and its `StandardResponse` IDs **as the caller** inside the subject+application
  lock (`AuthoringLock.ForSubject` then `ForApplication`) so row-level security decides access before any
  write. Only after the caller's read succeeds does `DatabasePrefillData` load the response/citation
  entity objects and write outcomes (updating `StandardResponse`, replacing `ResponseCitation`s) as
  `SystemUser.Get` inside `OperationWrite` (an applicant holds no delete permission on `ResponseCitation`
  and bulk writes run without per-row RLS round-trips). Candidate evaluation (`DocumentExtractionEvaluator`)
  reads extractions, documents, and requirements as the caller (or system user for background runs).

### System-user work added by Task 11 (submission notifications and durable dispatch)

- **Staff notification fan-out (`SubmitApplicationServerOperation.notifyStaffBestEffort` & `EngineStaffNotifier`):**
  after the submission transaction commits, `SubmitApplicationServerOperation` reads the owning accrediting
  organization's `OrganizationMembership` `UserID`s as `SystemUser.Get` (an applicant holds no permission on
  memberships) and `EngineStaffNotifier` (`packages/Server/src/notifications/EngineStaffNotifier.ts`) calls
  `NotificationEngine.Instance.Config(false, system, Metadata.Provider)` and
  `NotificationEngine.Instance.SendNotification(..., system)` to insert one `MJ: User Notifications` row per
  staff member (applicants hold no Create permission there). Failures are logged and never affect the
  submission response (`cred-submission.9`, `.12`).
- **Durable submission dispatch (`ApplicationEvents`):** `packages/CoreEntitiesServer/src/events/ApplicationEvents.ts`
  (`DatabaseEventsData`) claims, runs registered `ApplicationSubmitted` subscribers outside any transaction,
  and marks `SubmissionDispatchedAt` / `SubmissionDispatchNote` as `SystemUser.Get` on `InBackground` isolated
  providers under `AuthoringLock.ForApplication` inside `OperationWrite` (`cred-submission.10`–`.14`).

### B2 read paths (applicant data, files, extracted text, AI prompt runs, notifications)

Every read path from the B1 table re-stated for the nine applicant-data entities (`Subjects`, `Subject Contacts`,
`Applications`, `Standard Responses`, `Response Citations`, `Evidence Documents`, `Document Attestations`,
`Application Documents`, `Extractions`), plus file bytes, extracted text, AI prompt runs, and notifications:

| Read path | Applicant of another subject / Staff of another org | Reviewer / Committee / Admin | Proof |
|---|---|---|---|
| **RunView** (`RunView`, `RunViews`, `Run…DynamicView`) on the 9 applicant-data entities | Filtered by the platform: `Credentialing Applicant` carries `Credentialing: Applicant Subjects` / `Applicant Rows By Subject`; `Credentialing Staff` carries `Credentialing: Staff Subjects` / `Staff Rows By Subject`. `applicant-a` reads only `Sample Applicant One`; `staff-b` reads only OrgB subjects. | Unreachable: `Reviewer` and `Committee` hold zero permission rows on all 9 (read refused); `Admin` holds no permission on applicant data. | `cred-subject-isolation.1`, `.2`; probe **P11**, **P17-P11**, **P18** |
| **Authoring & platform entities** (`Programs`, `Program Versions`, `Sections`, `Standards`, `Document Requirements`, `Response Sources`, `MJ: Files`, `MJ: File Storage Accounts`, `MJ: Users`, Common `People` & `Organizations`, `MJ: Record Changes`, `MJ: AI Prompt Runs`) | `Credentialing Applicant` holds no permission row on any of these 13 entities (read refused). `Credentialing Staff` holds filtered Read on authoring entities and zero permission on `MJ: Files`, `MJ: File Storage Accounts`, `MJ: Users`, Common `People`/`Organizations`, `MJ: Record Changes`, `MJ: AI Prompt Runs`. | Same (no permission on authoring or platform tables, except `Admin` on `Accrediting Organizations` / `Organization Memberships`). | `cred-subject-isolation.6`; probe **P1**, **P2**, **P6**, **P16** |
| **Single-record load** (`BaseEntity.InnerLoad`, generated `mjBizAppsCredentialing<Entity>(ID)` GraphQL queries) | Filtered by the platform: appends the Read RLS filter to `SELECT * FROM vw... WHERE ID = @id`; another subject's or org's Application, StandardResponse, or EvidenceDocument returns `null`, identical to a random UUID. | Unreachable (read refused). | `cred-subject-isolation.1`; probe **P12**, **P17-P12** |
| **Record display name** (`GetEntityRecordName`) | Filtered by the platform: applies the caller's Read RLS filter; returns `null` for another subject's or org's rows. | Unreachable. | probe **P12**, **P17-P12** |
| **GraphQL writes** (generated `Create…`/`Update…`/`Delete…` mutations on the 9 entities) | Guarded by this app (`ApplicantRow.Save`/`Delete` + `OperationWrite`) and filtered by the platform: every direct Create/Update/Delete mutation — even on the caller's **own** response, application, or document — is refused (`This record is changed only through the application's own actions.` for Create/Update; permission or operation-only refusal for Delete since roles hold no Delete). | Unreachable (no permission). | `cred-subject-isolation.4`; probe **P15** |
| **Remote operations (Tasks 4–11)** (`GetMySubjects`, `GetApplicationWorkspace`, `SaveResponse`, `ConfirmResponse`, `ReopenResponse`, `WithdrawApplication`, `AttestInLieu`, `ConfirmDocumentCurrent`, `GetDocumentLibrary`, `RequeueReading`, `SaveResponseSources`, `RefreshPrefills`, `GetSubmissionGate`, `SubmitApplication`, `StartAssessment`, `InviteApplicant`, `ReissueInvitation`) | Guarded by this app: `SubjectAccess` loads the target subject/application/response/document **as the caller**; foreign or another-org IDs answer `REFUSED` `Record not found.`, byte-equal to a random UUID. Role-restricted ops (`ReopenResponse`, `SaveResponseSources`, `InviteApplicant`, `ReissueInvitation` for staff; `GetMySubjects`, `AttestInLieu`, `ConfirmDocumentCurrent`, `StartAssessment` for applicants) refuse the opposite role with `FORBIDDEN`, byte-equal to a random UUID. `GetMySubjects` returns only the caller's own subjects. | Guarded by this app: `Authorize` refuses (`FORBIDDEN`). | `cred-subject-isolation.3`, `.10`; `cred-invite.*`; `cred-responses.*`; `cred-prefill.7`; `cred-submission.7`; probe **P13**, **P17-P13** |
| **Saved Queries & Ad-hoc SQL** (`RunQuery`, `ExecuteAdhocQuery`) | Unreachable: no credentialing role has permission on `MJ: Queries`, no saved query targets applicant-data views, and no read-only data source is configured on this instance. | Unreachable. | probe **P7** |
| **Record change history** (`MJ: Record Changes`) | Unreachable: no credentialing role holds any permission on `MJ: Record Changes` and none holds `UI`, so change descriptions (including response text / edits) are unreachable. | Unreachable. | `cred-subject-isolation.5` (system/audit check); probe **P6**, **P16** |
| **Relationship loads & Engine caches** | Relationship loads use `RunView` as the caller (row-filtered). B2 adds no client-side `BaseEngine` caching applicant data. | Unreachable (`BaseEngine.CheckPermissionsOrSkipAll` skips unread configs). | same as RunView (`P11`, `P18`) |
| **File bytes** (`GET /credentialing/evidence/:documentId/content`, `POST /credentialing/evidence`, MJ file resolvers) | Guarded by this app: `EvidenceRouteExtension` reads `req.userPayload.userRecord` (unauthenticated requests get MJAPI `401` before the route), loads the document as the caller (`SubjectAccess.Document`), and checks `ActorFor` (`Applicant` or `Staff` for download; `Applicant` only for upload). Another subject's contact or another org's staff gets `404 {"Message":"Record not found."}`, byte-identical to a random UUID. MJ's own `CreateMediaAccessToken`, `GetFileContents`, and `CreatePreAuthDownloadUrl` are refused even for the applicant's **own** `FileID` because no credentialing role holds permission on `MJ: Files` or `MJ: File Storage Accounts`, and the storage account has an explicit permission row for `System` only. | Unreachable: route returns `404`; MJ file resolvers refuse for lack of permission on `MJ: Files`. | `cred-evidence.6`–`.8`; probe **P14**, **P16**, **P17-P14**, **P19** |
| **Extracted text & Global search** (`EvidenceDocument.ExtractedText`, `Extraction.Excerpt`, `SearchEntities`) | `ExtractedText` and `Excerpt` are only readable by the owning subject's contacts and owning org's staff; `GetDocumentLibrary` omits `ExtractedText`. `SearchEntities` runs `ProviderBase.searchEntitiesLexicalPass` (a `RunView` over fields marked `IncludeInUserSearchAPI` / `IsNameField`, such as `Subject.DisplayName`) plus `searchEntitiesFilterByPermission` as the requesting user, so another subject's display name returns zero hits. For semantic/vector search (`GenericDatabaseProvider.searchEntitiesSemanticPass`), **no `MJ: Entity Documents` row (and no `MJ: Search Scope Entities` row) names any credentialing entity**, so no vector index exists for applicant data or document text. | Unreachable (no read on `Subjects`, `Evidence Documents`, `Extractions`, `MJ: Files`, or `MJ: AI Prompt Runs`). | probe **P11**, **P16**, **P20** |
| **AI prompt runs** (`MJ: AI Prompt Runs`) | Unreachable: `PromptTextRecognizer` and `PromptEvidenceReader` store scanned files and extracted document text in `AIPromptRun.Messages` when running as `SystemUser.Get`; no credentialing role holds any permission on `MJ: AI Prompt Runs`. | Unreachable. | probe **P16** |
| **Notifications** (`MJ: User Notifications`, `MJ: User Notification Types`) | Filtered by the platform: all five credentialing roles hold Read/Update on `MJ: User Notifications` with `Magic Link: Own Rows by UserID` (`UserID = '{{UserID}}'`), no Create, and `Credentialing: Shell Empty` (`1 = 0`) on `MJ: User Notification Types`. `EngineStaffNotifier` targets only `OrganizationMembership` users of the submitting application's owning organization; `ApplicationRecordRedirectFormComponent` opens the Pipeline tab, where `SubjectAccess` enforces org isolation. | Same per-user `UserID` filter (`Reviewer`/`Committee` receive no submission notifications). | `cred-submission.9`, `.12` |
| **Direct database access** | Unreachable: all credentialing roles have `SQLName: null`. | Unreachable. | — |

## B: review data (Task 3 of the review-to-release plan)

The 26 tables of the review, decision, credential, trust and import schema. A check enumerates them
from `CredentialingEntity` (every value that is not a B1/B2 entity), so a table added later is
covered or fails it (`cred-review-isolation.1`).

**No external role holds a permission row on any of them** (`Credentialing Applicant`,
`Credentialing Reviewer`, `Credentialing Committee`; plan Decision 1). Reviewers, committee members,
the signatory and applicants reach review data only through read-model operations (Tasks 4–20),
which decide who may see what from standing (`ReviewAccess`, below) and return exactly the fields
that audience may see. A row filter could not hide the Internal lane, a reviewer's identity or
another reviewer's reaction from someone allowed to read the same table.

### Grants for `Credentialing Staff` (by who writes the table)

| Tables | Grant | Filter |
|---|---|---|
| Review Assignments, Review Assignment Sections, Review Observations, Observation Reactions, Review Messages, Message Releases, Application Clock Pauses, Application Stage Changes, Committee Objections, Decisions, Recommendations, Credentials, Credential Status Changes, Cycles, Review Runs | Read, Create, Update (no Delete), filtered on all three | `Credentialing: Staff Rows By Subject` |
| Review Run Standards | Read | `Credentialing: Staff Rows By Subject` |
| Organization Signatories, Organization Reviewers, Organization Templates | Read, Create, Update | `Credentialing: Staff Rows By Organization` |
| Mode Changes, Evaluation Runs | Read, Create, Update | `Credentialing: Staff Rows By Version` |
| Agreement Statistics | Read | `Credentialing: Staff Rows By Program` (the existing filter: `ProgramID` of a program of the member's organization) |
| Evaluation Matches | Read | `Credentialing: Staff Rows By Evaluation Run` (new: `EvaluationRunID IN` runs of versions of programs of the member's organization) |
| Import Batches | Read | `Credentialing: Staff Rows By Organization` |
| Sweep Runs, Notification Logs | **none** (no credentialing role) | — |

Tables the server alone writes in the background (statistics, matches, import batches) are Read only;
the sweep's claims and the notification outbox are read by no role. Rows that reviewers, committee
members and signatories cause (a reaction, an objection, a signature, an observation) are written by
their operations **as the system user** after `ReviewAccess` has established standing, with the
acting user stamped in the row's own user column, because those roles hold no permission; each
operation that does so is listed here by the task that adds it.

### What guards each path

| Path | Guard | Proof |
|---|---|---|
| RunView / single-record load / record name of the 26 | **Filtered by the platform** for staff (filters above); **unreachable** for the external roles (no permission row: the read is refused). | `cred-review-isolation.1` (eight external personas, a row of every table present, each read refused or empty), `.2` (staff-a reads OrgA's row of every staff-readable table; staff-b and staff-none read none; Sweep Runs and Notification Logs refused even to staff-a) |
| Generated create/update/delete mutations, any entity `Save`/`Delete` of the 26 | **Guarded by this app** — every subclass (`packages/CoreEntitiesServer/src/*EntityServer.ts`, through `guards/ReviewRow.ts` on B2's `guards/ApplicantRow.ts`) refuses any write that is not an `OperationWrite` write, for every caller including the system user, with `This record is changed only through the application's own actions.` — applicant data or not. | `cred-review-isolation.6` (a new row of each of the 16 subject tables, an update and a delete of reviewer-a's assignment, as staff-a and as the system user), `.7` (a new row of each of the 10 other tables, an update and a delete of signatory-a's row) |
| Writes inside an operation | **Guarded by this app** — immutable columns are restored from the loaded row; a new subject row takes `SubjectID` from its parent, read as the saving user; append-only tables (`guards/AppendOnly.ts`) refuse a delete and any update outside their state columns; a `Signed` decision admits only its letter (`LetterFileID`, `LetterHash`, once while empty) and a decision `With Executive` no content change, and a decision's application is restored (BR-9); a credential's number and sequence never change, its holder and program are restored, and `Revoked` is terminal (BR-10); an imported row (`IsImported`), a row of an imported historical application and the historical application itself refuse every update and delete (BR-16). Then the platform's permission and filter checks run as the saving user. | `cred-review-isolation.9` |
| Standing for review operations | **Guarded by this app** — `ReviewAccess.Application` (`guards/ReviewAccess.ts`) reads the application, its subject, version and program **as the system user** by the application ID alone, and derives standing from rows naming the signed-in user (never an ID from the request): Staff (role + membership of the subject's organization), Applicant (role + contact of the subject), Reviewer (role + non-withdrawn assignment + not a contact + `AssignmentRules.CanOpen`), Committee (role + active BizApps Committees membership in a term of the version's committee + Committee stage or later + not a contact), Signatory (active `OrganizationSignatory` of the organization + Committee stage or later + not a contact). Imported historical applications give no reviewer, committee or signatory standing. No standing answers `REFUSED` `Record not found.` from the same line as a random or malformed ID. | `cred-review-isolation.3`, `.4`, `.5`, `.8` |

### System-user reads of `ReviewAccess`

Added to "System-user work" (`guards/SystemUser.ts`). One `RunViews` call per decision, every
parameter filtered to the one application and the one calling user: the application, its subject,
version and program (entity objects, returned to server code only); the caller's contact row of the
subject; the caller's membership of the subject's organization; the caller's non-withdrawn
assignment on the application and its sections; the caller's active signatory row for the subject's
organization. Then, only for a caller holding `Credentialing Committee` on an application at the
Committee stage or later, one read of the caller's active membership in a term of the version's
committee (`Committees: Memberships` by `PersonID` of the Common person whose `LinkedUserID` is the
caller). `ConflictedUserIDs` reads the user IDs of one subject's contacts and, for an Organization
subject with a Common Organization party, the subject's Common organization family (self, parent,
and children via `MJ_BizApps_Common: Organizations`), active `Employee`/`Board Member`/`Consultant`
relationships toward that family (`MJ_BizApps_Common: Relationships`), and the users linked to those
Common People (`PersonUserLink.UserIDsForPeople`); `ReviewAccess.Application` checks the same
relationship conflicts when evaluating Reviewer, Committee, and Signatory candidates. `ActiveSignatory`
reads one user's active signatory row for one organization. Nothing read here reaches a client except
through the operation that called it.

### System-user work added by review-to-release Task 8 (the AI review queue and provenance)

| Path | Why the system user | What bounds it |
|---|---|---|
| `review/DatabaseReviewRunData.ts` and `ReviewRunQueue.Enqueue` (claims, checkpoints, run rows, notification outbox) | background work has no caller; `RequestReviewRun` and the submission subscriber decide standing first | every read and write keyed by one application (and its subject); writes are entity saves in `OperationWrite` under the subject and application locks |
| `review/ContextPacket.ts` | the packet reads review and applicant rows no role may read for the model | rows of the application, its subject and one standard; `Assemble` drops any row of another subject; comparable answers through `LoadComparableAnswers` (redacted, as Task 7); staff interviews of that application and standard, without name or job title |
| `review/ObservationWriter.ts` (the only writer of Agent rows) | as above | one application and standard; excerpts located only in documents frozen on that application |
| `operations/ApplicantFlags.ts` (`GetApplicationWorkspace`, `GetApplicationDetail`) | applicants hold no permission on review data (Decision 1) | after `SubjectAccess`/`ReviewAccess`; only `With Applicant` board-action Agent rows of that application, current and not of an evaluation; body and time only, labelled `Assistant` |
| `GetProvenanceServerOperation` (`MJ: AI Prompt Runs`, review runs, extractions) | no credentialing role holds a permission on any AI entity | after `ReviewAccess` standing (Staff, Reviewer with the standard in scope and the rollout flag, Committee, Signatory); one prompt run by ID; applicants are refused as not found |
| `RequestReviewRunServerOperation` (section check) | sections of a version the caller has standing on | after `ReviewAccess`; one section by ID and version |

### System-user work added by review-to-release Task 9 (data bindings)

| Path | Why the system user | What bounds it |
|---|---|---|
| `bindings/BindableQueryStore.ts` | credentialing roles hold zero permissions on `MJ: Queries`, `MJ: Query Categories`, `MJ: Query Fields`, `MJ: Query Parameters` | after `Credentialing Staff` authorization (`ListBindableQueries`, `GetBindings`, `SaveBinding`, `SetBindingStatus`, `DryRunBinding`); only queries in the `Credentialing Bindings` category are listed/exposed, never raw SQL |
| `bindings/HostQueryEvaluator.ts` | executes saved host queries on the subject's `PartyRecordID` during prefill and `DryRunBinding` | `BindingRules.IsRunnable` and `BindingRules.ValidatePartyValue` validate query category, fields, single parameter, and GUID/positive-int party ID before `RunQuery` runs; `DryRunBinding` verifies staff owns both binding version and subject with an application on that version |
| `bindings/PriorResponseEvaluator.ts` | reads prior confirmed answers of the same subject & program across versions when prefilling or dry-running | bounded by `SubjectID`, `ProgramID`, `LineageKey`, excluding the current `ApplicationID`; only confirmed `Prefill Only` rows are read (`Prior Response` is never evaluated for verification) |
| `prefill/PrefillRunner.TriggerForVersion` | re-runs prefill on existing Draft applications of a version in the background after `SetBindingStatus` activates a binding | bounded to `Draft` applications of that single version on an isolated `InBackground` provider |

### System-user work added by review-to-release Task 14 (signing, credentials, letters and certificates)

No external role holds a permission on `Decision`, `Credential`, `Cycle` or `CredentialStatusChange`
(Decision 1), and no credentialing role holds one on `MJ: Files`, so these paths act as the system
user after standing is decided from rows that name the signed-in caller:

| Path | Why the system user | What bounds it |
|---|---|---|
| `decisions/SignAndIssue.ts` `Run` for `Credentialing.SignDecision` (writes) | a signatory holds `Credentialing Committee` only and no entity permission | `ReviewAccess` `Signatory` standing (active signatory of the subject's organization, not a contact of the subject, application at Committee or later) before any lock and again under the subject → application → credential locks; one decision, its application, its renewal cycle and credential; the signatory is stamped as `SignedByUserID` and on the stage change. `RecordDecision` writes as the staff member |
| `decisions/SignAndIssue.ts` reads (`lockPlan`, `letterSource`, `pendingLetterDecisions`, `ReferencedLetterFileIDs`) | lock planning and the letter step run before standing or with no caller (the sweep) | one decision by ID and its application, cycle, organization name; the sweep lists signed decisions with no letter (IDs only) |
| `decisions/SignAndIssue.ts` `recordLetter` (writes `LetterFileID`, `LetterHash`) | the letter is the server's record of a signature, not a person's edit | under the subject and application locks, on a fresh read, only while both columns are empty (the decision subclass admits nothing else on a signed decision) |
| `decisions/CredentialNumbers.ts` | a number is unique across organizations; a staff row filter would hide another organization's credential with the same prefix | `SequenceNumber` of one program and `CredentialNumber` of 25 candidate strings; nothing returned to a caller but the allocated number |
| `decisions/CredentialSupport.ts` `CredentialAccess.Load` | credentials may have no application, so standing is decided from the subject | one credential by ID, its subject, the caller's contact row and organization membership; refuses as not found without one |
| `GetMyCredentialsServerOperation` | applicants hold no permission on credential tables | after `SubjectAccess` admits the caller as the subject's applicant; rows of that subject only; returns the applicant projection (no observation, run, reviewer or staff data; checked by `cred-issue.16`'s anonymity scan) |
| `GetDocketSummaryServerOperation` `Signing` | the decision's letter text for the sign panel | only for a caller with `Signatory` standing while `DecisionRules.CanSign` allows |
| `GetDocketSummaryServerOperation` `PanelVote` | the ID and status of the application's latest panel vote, to open the member's own ballot | only for a caller with `Committee` standing on a `Panel Vote` program; never who voted or how. The ballot itself is read and cast as the member, whom BizApps Voting checks against the election's roll |
| `decisions/CredentialDocuments.ts` (letter and certificate routes) | the routes serve stored or rendered files to callers holding no entity permission | letter: `ReviewAccess` standing `Applicant`, `Staff`, `Committee` or `Signatory` on the decision's application, signed decisions with a stored letter only; certificate: `CredentialAccess` (contact or staff); anything else answers the 404 of a record that does not exist (probe `P22`) |
| `StorageEvidenceStore` `PutLetter`, `GetLetter`, `RemoveLetter`, `RemoveLetterOrphans` | as the evidence store | objects under `credentialing-letters/` of the configured account only; the evidence calls never list, read or remove them, and the evidence orphan pass also counts every `Decision.LetterFileID` as referenced |

### System-user work added by review-to-release Task 17 (replay evaluation)

An evaluation's runs, rows and matches are background work with no caller; staff reach an evaluation
only through `StartEvaluation`, `GetEvaluation` and `GetTrust`, after their standing on the version is
read as themselves (`Credentialing: Staff Rows By Version` on `EvaluationRun`, `Staff Rows By
Evaluation Run` on `EvaluationMatch`).

| Path | Why the system user | What bounds it |
|---|---|---|
| `trust/EvaluationPanels.ts` `StartRefusal` (from `StartEvaluation` and `GetTrust`) | the corpus is historical applications and imported comments, which no read model lists | after `TrustSupport.LoadAuthorizedVersion` read the version as the caller; returns only a sentence (running evaluation, or no historical review), never a row |
| `trust/Replay.ts` `ReplayCorpusApplicationIDs`, `PlanEvaluationUnderLock` (writes `Replay` runs) | planning runs in the starting operation's transaction and in the sweep | the program of an evaluation the caller started; historical applications only; under program → version → subject → application locks |
| `trust/Replay.ts` `DatabaseReplayData` (corpus, matches, floors, the evaluation's state) | the sweep has no caller | one evaluation by ID: its own lane's agent rows (`EvaluationRunID` = it), imported human rows of its corpus applications, its own match rows, and the `ALL` statistics of its program (only `ReplayFloor` written) |

The evaluation lane is never read by a production surface: every read model that lists observations
filters `EvaluationRunID IS NULL` (workspace, docket summary, pipeline detail, applicant workspace and
flags, recommendations, provenance, reply packets, statistics), proved by `cred-replay.2` with
evaluation-lane rows on a live application.

### System-user work added by review-to-release Task 18 (historical import)

An import is an instance administrator's act: the operator command `import:bundle`
(`packages/Server/src/importing/import-cli.ts`, documented in `docs/import-format.md`) boots a standalone
provider from the repository root `.env` and refuses unless `--by` names an active user of type `Owner`
(`Importer.Administrator`). No GraphQL operation imports, and no credentialing role holds a write
permission on any table it writes.

| Path | Why the system user | What bounds it |
|---|---|---|
| `importing/Importer.ts` `DatabaseImportData` (every read and write of an import) | the command has no signed-in caller, and no role writes `ImportBatch`, `Decision`, `Credential`, `Cycle` or imported review rows | one organization (the `--organization` the administrator names, which must be the bundle's own) and one program of it; every write is an entity save inside a per-item `OperationWrite.Run` transaction under the organization or subject lock (and, for a credential, the program-sequence and number-stem locks), with Record Changes on; observations carry no author (`AuthorUserID` null; author names only on `ImportBatch.Counts`); `cred-import.8` proves staff of the other organization read none of it |
| `StandardResponseEntityServer`, `ApplicationDocumentEntityServer` — `ReviewRow.IsHistoricalApplication` before an update or delete | whether the parent application is historical (BR-16) must not depend on the caller's row filter; the read returns one boolean, never a row to the caller | reads only `IsHistorical` of the row's own `ApplicationID`; refuses with the imported-record sentence when it is set, and changes nothing for a live application (`cred-import.5` saves a live answer after the guard) |

`Credentialing Staff` reads `Import Batches` of its own organization only (`Credentialing: Staff Rows By
Organization`), which is where imported comments' authors are kept.

### System-user work added by review-to-release Task 19 (Program Studio additions)

`Credentialing.GetStandardUsage` and `Credentialing.ApplyHandbookProposal` run entirely **as the calling staff user** under row-level security. Two paths use the system user only after caller standing is established:

| Path | Why the system user | What bounds it |
|---|---|---|
| `ProposeFromHandbookServerOperation` (`Credentialing: Handbook Reader` prompt run) | no credentialing role holds permission on `MJ: AI Prompt Runs` or `MJ: AI Prompts` | runs only after `ProgramVersion` and `Program` load **as the calling staff user**; extracts selectable text only (scans/images refused before prompt run); writes zero credentialing rows |
| `GetRecordHistoryServerOperation` (`MJ: Record Changes`, `Decision.ApplicationID`, `MJ: Users` / `MJ: User Roles` / membership / signatory / contact actor lookup) | no credentialing role holds any permission on `MJ: Record Changes` (NFR-2.2), and non-staff (`Committee`, `Signatory`) hold no permission on `Decision` or `Application` | frozen four-entity allowlist (`Application`, `Decision`, `Standard`, `Credential`; any other entity refused); standing is established first (`ReviewAccess.Application` with `Staff`/`Committee`/`Signatory` for Application and Decision; org-filtered `Standard` / `Credential` read as `Credentialing Staff`); returns only per-entity allowlisted fields (`LetterText` excluded for non-staff) and role labels (`Staff`, `Committee`, `Signatory`, `Applicant`, `Reviewer`, `System`) for non-staff viewers (`cred-studio-more.4`) |

### System-user work added by review-to-release Task 20 (Executive Dashboard)

| Path | Why the system user | What bounds it |
|---|---|---|
| `GetDashboardServerOperation` (`MJ: AI Prompt Runs`) | no credentialing role holds a permission on `MJ: AI Prompt Runs` | `Authorize` requires `Credentialing Staff`; `AccreditingOrganization`, `Program`, `Application` (`IsHistorical = 0`), `Decision`, `AgreementStatistic`, `Credential`, `ReviewObservation`, `ApplicationDocument`, and `Extraction` are all read **as the calling staff member** under row-level security first (cross-org `AccreditingOrganizationID` or `ProgramID` refuses with `Record not found.`); only the deduplicated `AIPromptRunID`s belonging to that organization's live non-evaluation applications are then queried as the system user for `Cost`, `DescendantCost`, `TotalCost`, and `RunAt` (`cred-pipeline.10`–`.14`, probe `Credentialing.GetDashboard`) |

## Review to release: the isolation gate (review-to-release Task 21)

The gate the design spec puts before external accounts (NFR-1.3): every read path re-stated for the 26
tables of the review plan and its four audiences, every place the server acts as the system user, and
the probe case that proves each. The probe is `pnpm run probe:isolation` (`scripts/dev/probe-isolation.mjs`
with its lifecycle in `scripts/dev/probe-gate.mjs`), over MJAPI's HTTP and GraphQL surface; the server
transport counterpart is `CRD-17 - Review isolation` (`cred-review-isolation.*`). A refusal is always
checked against the same call with a random ID: the answer must be byte-equal.

### Who the cases run as

The world's personas (`scripts/dev/personas.json`), and, for the lifecycle, people the probe invites
through the product each run (`personas.json` `scratch`): an applicant of a new subject on the world's
`Sample Gate Program`, two reviewers of Organization A assigned one section each, and a member seated on
`Sample Gate Committee` (the gate program's own committee, which no world person sits on). staff-a and
signatory-a act on that application in their organization roles only; no world persona gains a contact,
assignment or seat on scratch data, so `CRD-15 - Applicant world` keeps passing. The passive window
cannot pass on the day (`PassiveApprovalWindowDays` is at least 1), so the probe runs the world load
(`CRD-15`), which closes the window of every gate application at `Committee` (`review-world.ts`
`closeGateWindows`, the one direct write, as for the issuance application of Task 14). No
development-only operation exists.

### Read paths, by audience

| Path | Applicant | Reviewer | Committee member | Signatory | Staff of another organization | Proof |
|---|---|---|---|---|---|---|
| **Remote operations** (all 82 keys of `CredentialingOperation`) | `FORBIDDEN` without the role; otherwise `Record not found.` for anything outside its subjects | `FORBIDDEN` without the role; `Record not found.` off its assignment, outside its sections, or once it is a contact | as reviewer, by active membership of the version's committee and the committee stages | as reviewer, by its organization and the committee stages | `Record not found.` | **P21** (every key × every persona × another organization's, another subject's and a random ID; expected answers from `OPERATION_CALLERS` in `packages/IntegrationTests/src/checks/anonymity.ts`, a `Record` keyed by operation, so an operation without a row does not compile; a key the probe has no entry for fails it); **P21 own records** (every operation reached past its guard by a caller with standing, so no refusal is vacuous) |
| **What an operation returns** | role labels only (`Staff`, `Reviewer`, `Committee`, `Assistant`, `You`); no internal-lane text, held/declined/original message, observation, run, assignment, objection or hidden-message ID; flags carry `FlagKey`/`IsReply`, never the observation's ID | its sections only; other reviewers as `Reviewer n`; staff as `Staff` | `Staff`/`Reviewer n` labels | as committee | — | **P23** (the gate applicant at 11 stages from invitation to reinstated credential, 15 applicant operations, 139 outputs; applicant-a over its world In Review and issued applications), **P24**, `cred-review-isolation.10` (every operation serving an external audience, enumerated from the table, scanned for every other person's ID, email and name) |
| **RunView / single load / record name** of the 43 credentialing entities | own subjects' rows of the nine B2 applicant-data entities; every other entity refused | refused | refused | refused | filtered to its organization | **P22** (every entity from `CredentialingEntity` and 23 sensitive platform entities — users, roles, user roles, files, storage accounts, record changes, audit logs, queries, AI prompt runs and their media, agent runs and steps, notifications, magic-link invites and redemptions, Common people and organizations, Committees committees, terms and memberships, Tasks tasks, assignments and comments — RunView, single load of a real foreign row and record name), P11, P17, `cred-review-isolation.1`, `.2` |
| **Generated create / update / delete mutations** | refused (permission, or the operation-only sentence on its own rows); rows unchanged | refused | refused | refused | refused | **P27** (every entity × create from a copy of a real row, update of a text field, delete; a refusal for any other reason than permission, the operation-only guard or a rule's sentence fails, and so does database text). By design not probed: staff's Program Studio authoring and Draft document-extraction sources (B1, B2; cross-organization P5, P9), the administrator's organizations and memberships (only a duplicate create is tried) |
| **File routes** (`/evidence/:id/content`, `/applications/:app/documents/:doc/content` and `/text`, `/decisions/:id/letter`, `/credentials/:id/certificate`) | its subjects' evidence, letters and certificates | frozen documents its sections' answers or findings cite, nothing else (fixed by this task) | the application's frozen documents and letter, at the committee stages | as committee, for its organization | 404 | **P26** (every persona against every other subject's and organization's records, 404 with the random ID's body; no token: 401 with the random ID's body), **P24** (a frozen document no in-scope answer cites), `cred-workspace.7` |
| **Search** (`SearchEntities`, hybrid and lexical) | nothing of another subject | nothing | nothing | nothing | nothing of another organization | **P28** (the lifecycle's markers in answers, documents, internal messages, held messages, findings, objections and the letter, across every credentialing entity and five platform ones, plus the record names of the gate's rows), P20 |
| **Change history** | refused | refused | `GetRecordHistory` of its application and decision, labels only | the same, for its organization | `Record not found.` | **P29** (`MJ: Record Changes` refused to ten personas including staff-a; cross-organization `GetRecordHistory` byte-equal to a random ID; entities outside the four-entity allowlist refused), `cred-studio-more.4` |
| **Notifications** | its own only; no person's name, no internal text | its own | its own | its own | its own | **P30** (eleven personas read only their own rows; another user's notification cannot be updated; the gate applicant's notifications scanned), `NotificationCatalogue.test.ts` ("applicant-facing bodies name roles, never the actor or any user ID") |
| **Saved queries and ad-hoc SQL** | refused | refused | refused | refused | refused | **P7** (saved queries over credentialing views and every bindable host query) |

### What this task found and fixed

| Finding | Path | Fix | Proof |
|---|---|---|---|
| A reviewer could download and read the text of **any** frozen document of an application it was assigned to, including documents cited only by answers in sections outside its assignment; the reviewer's workspace never links to those | `packages/Server/src/evidence/EvidenceRoutes.ts` (`withApplicationFrozenDocument`) | a caller whose only standing is `Reviewer` is served a frozen document only when a confirmed answer of a standard in its sections cites it, or a current non-evaluation observation on such a standard carries it (an AI one only where the version shows AI observations to reviewers): `ReviewAccess.ReviewerReachesDocument`. Staff, the committee and the signatory still read the whole frozen file | P24, P26 (`gate-reviewer1` was served the gate document: 200; now 404 like a random ID), `cred-workspace.7` (a frozen document cited only on a section-2 standard: 404 to reviewer-a, 200 to staff) |
| The applicant's workspace returned the **observation IDs** of the flags it shows (`WorkspaceFlag.ObservationID`, `ParentObservationID`) | `packages/CoreEntitiesServer/src/operations/ApplicantFlags.ts`, `GetApplicationWorkspaceOperation.ts` | flags carry `FlagKey` (`flag-1`, … per standard) and `IsReply`; the screen tracks by `FlagKey` | `cred-conversation.4` (no observation ID in the workspace), `cred-review-run.9` (no observation ID of the run in the applicant's output), P23 |
| A duplicate accrediting organization name or membership written through the generated mutations answered with the **database's constraint text** | `AccreditingOrganizationEntityServer.ts`, `OrganizationMembershipEntityServer.ts` | the name and the person-per-organization rule are checked in validation and refused in a sentence (`OrganizationNameTakenReason`, `ALREADY_MEMBER_REASON`) | P27 (`admin`), `cred-operations.21` |
| The program duplicate check read an organization's programs with the default view limit (1000 rows): with 1847 programs in Organization A the duplicate was not read and two simultaneous `CreateProgram` calls of one name gave the loser the **database's constraint text** | `ProgramEntityServer.ts` (`loadSiblings`) | the check reads only the organization's programs with that name or prefix, with no row limit | `cred-operations.12`, `Uniqueness.test.ts` |
| Vacuous probe cases: P7 ran no saved query (none read a credentialing view); the reviewer-a run of P13 used random IDs for observations; nothing proved any operation could be reached at all | probe | P7 also runs every bindable host query and fails when there is none; P21 own records; reviewer-a's run is repeated in P21 against the gate lifecycle's observation, and the lifecycle supplies a real foreign observation, assignment and document for every scratch persona; P28 fails unless the control reader's own search finds the markers | the probe |

Searched and found nothing to fix: every operation's role gate against `OPERATION_CALLERS` (82 keys, 13
personas), cross-organization and cross-subject answers of all 82, every entity for every external
persona, every generated mutation, every file route, search, change history and notifications as above;
the conversation projection (`ConversationSupport.ts`: an applicant reads only `With Applicant` /
`Not Required` rows, labelled by role, never a release state), the letter and certificate (the signer's
name and title are printed on the signed letter by design — FRD §2.2, the Executive is "the named
signatory who issues credentials" — and the PDF's metadata names only the organization).

### System-user work added by review-to-release Tasks 4–7, 10–13, 15, 16 and 21

Tasks 3, 8, 9, 14 and 17–20 are listed in their own sections above. In every row below, the standing
check runs first, as the caller, and anything outside it answers `Record not found.` exactly as a random
ID (P21); the system user then reads or writes only rows keyed by what that check established.

| Task | Path | Why the system user | The standing check that precedes it | Proof |
|---|---|---|---|---|
| 4 | `InviteReviewer`, `SetSignatory`, `SendReviewLink` (user, role, application grant, `OrganizationReviewer` / `OrganizationSignatory`, magic link) | staff hold no permission on `MJ: Users`, roles or invites | `InvitationSupport.LoadStaffOrganization` reads the organization as the caller (membership), before and again under the user-email and organization locks | P21, `cred-people.*` |
| 4 | `SetCommitteeMember` (user, Common person, `Credentialing Committee` role; the term and membership are written by BizApps Committees' `Committees.SetCommitteeMember`, called as the caller, which writes them as the system user) | staff hold no permission on `MJ: Users`, Common people, or Committees committees, terms and memberships (`docs/notes-for-dependency-owners.md`, Committees 3) | the accrediting organizations are read as the caller (membership); only a caller who reads one has the committee's owner read as the system user (`OrganizationCommittees.Owner`), and only a committee one of them owns is found, before and again under the user-email → organization locks; Committees then admits the caller through `CredentialingCommitteeAccess` (staff of the accrediting organization behind the committee's Common organization) under its committee lock | P21, `cred-people.*` |
| 4 | `GetPeople` (the organization's committees, and their memberships and users) | as above | the organization, its reviewers and signatories are read as the caller first; only that organization's committees (`OrganizationCommittees.Of`) and their memberships are read | P21 |
| 4 | `GetCommittees` (ID, name and status of the organization's committees), and the committee standing `SendReviewLink` checks | no Credentialing role reads `Committees: Committees`: a committee is a subtype of a Collaboration space, read only under the filter the role reads spaces under, and staff hold no seat on most of their organization's committees | `InvitationSupport.LoadStaffOrganization` reads the organization as the caller (membership); only the committees its Common organization owns are read (`OrganizationCommittees.Of`) | `cred-isolation.9`, `cred-operations.16` |
| 5 | `GetPipeline` (undelivered notification outbox rows) | no role reads `Notification Logs` | the organization's subjects and applications are read as the caller; only outbox rows targeting those applications | P21, `cred-pipeline.*` |
| 5, 13 | `SubmitApplication`, `WithdrawApplication` (an applicant's), `SendToExecutive` (shared with the committee window's sweep), `ReturnToStaff` (a signatory's): the `ApplicationStageChange` row | applicants and signatories hold no permission on stage changes (staff's own moves, `AdvanceApplication` and the rest, write it as the staff member) | `SubjectAccess` (the applicant of the subject) or `ReviewAccess` `Staff` / `Signatory`, under subject → application locks | P21, P23, `cred-pipeline.*`, `cred-decisions.*` |
| 6 | `AssignReviewer` (eligible reviewers, sections, conflicted contacts) | staff hold no permission on other users' roles; contacts decide conflicts | `ReviewAccess` `Staff` on the application, re-read under the locks | P21, `cred-assign.*`; P23 (a contact of the subject is refused as a reviewer) |
| 6 | `AttestNoConflict`, `CompleteAssignment`, `GetMyAssignments` (assignment rows) | reviewers hold no permission on review data (Decision 1) | the assignment is read by ID and refused unless its `ReviewerUserID` is the caller; then `ReviewAccess` `Reviewer` (not a contact) | P21, P24 (another reviewer's assignment answers as a random ID) |
| 7 | `GetReviewWorkspace`, `PostObservation`, `ResolveObservation`, `ReactToObservation`, `GetComparableAnswers` | as above | `ReviewAccess` `Reviewer` (sections in scope; for a new note in `PostObservation`, also a standard of the version where `VisitInterviews.ReviewerMayNoteStandard` finds a non-cancelled interview on the attested reviewer's own `Site Visit` team) / `Staff` / `Committee` / `Signatory`; comparable answers are redacted and of other subjects only | P21, P24, `cred-workspace.*`, `VisitInterviewReads.test.ts` |
| 7, 21 | `EvidenceRoutes` frozen documents (`ApplicationDocument`, `EvidenceDocument`) and `ReviewAccess.ReviewerReachesDocument` (citations and observations of in-scope standards) | reviewers, committee members and signatories hold no permission on applicant data | `ReviewAccess` `Reviewer` / `Committee` / `Signatory` / `Staff`; a reviewer only for documents its sections cite (above) | P24, P26 |
| 10 | `bindings/Verifier.ts`, `ObservationWriter` discrepancies, `ResponseWorkspaceHelper` open discrepancies | verification runs in the background and writes Agent rows no role may write | the verification is queued by `RequestReviewRun` (`Staff` / `Reviewer`) or the submission subscriber; the workspace's discrepancy read follows `SubjectAccess` | `cred-verify.*` |
| 11 | `GetConversation`, `PostMessage`, `DecideRelease`, `GetReleaseQueue` (messages, assignments, releases) | external roles hold no permission on messages | `ReviewAccess` (the widest standing reads, `WritingStanding` writes); the release queue and decisions are `Staff` of the message's organization | P21, P23, `cred-conversation.*` |
| 11 | `notify/Notifications.ts` (`Queue`, `Owed`, `Deliver`), `Server/src/notifications/EngineNotifier.ts` | no role reads the outbox; recipients are resolved from contacts, memberships, assignments and committee seats | queued in the transaction of the operation that caused the event, which decided standing; recipients exclude the actor and, for reviewers and the committee, contacts of the subject; applicant bodies name roles | P30, `NotificationCatalogue.test.ts` |
| 11 | `conversation/ReplyPacket.ts`, `ObservationWriter` agent replies | the assistant's packet reads review rows no role may read for the model | the reply is requested by `PostMessage` / `PostObservation` after their standing check; the packet is one application and standard, labels only | `cred-conversation.*` |
| 12 | `GetDocket`, `GetDocketSummary`, `RaiseObjection`, `ResolveObjection` | committee members and signatories hold no permission on applications or objections | the docket lists only applications at `Committee` / `Executive Sign-Off` of the caller's active committees or signatory organizations and never a subject the caller is a contact of; summary and objection: `ReviewAccess` `Committee` / `Signatory`; resolution: `Staff` | P21, P25, `cred-docket.*` |
| 12 | `committee/CommitteeWindow.ts` (`AdvanceDue`) | the sweep has no caller | applications at `Committee` with a passed window, under subject → application locks | `cred-docket.*`, `CommitteeWindow.test.ts` |
| 15 | `renewal/DatabaseRenewalData.ts`, `RenewalCycles.ts`, `SweepClaim.ts`, `operations/RenewalBanners.ts` | the hourly sweep has no caller; the banner reads cycles applicants hold no permission on | the sweep is claimed through a `SweepRun` row; a banner only for an application its reader already has standing on | `cred-renewal.*` |
| 16 | `trust/AgreementStatistics.ts`, `GetTrust` / `StartEvaluation` refusal sentences | statistics are background work | `TrustSupport.LoadAuthorizedVersion` reads the version as the caller first | P21, `cred-trust.*` |

## C2: Collaboration team spaces (Phase 2 Task 15)

Credentialing uses BizApps Collaboration for application spaces (`credential-application`) and sealed review sub-spaces (`review-panel`, `desk-review-team`, `site-visit-team`, `oral-board`), reconciled from Credentialing rosters by `CollaborationSync` (`SystemUser.Get`). Since C9 an application space and each team space **are** their Application / Review Team row (IsA, shared primary key) and the subject's contacts sit in the application space's Shared band; the boundaries below are as amended by C9 (next-to-last section).

- **Who gets Collaboration access:** `Credentialing Staff` and `Credentialing Reviewer` only. Both roles hold `CanAccess = 1` (`CanAdmin = 0`) on the `Collaboration` application (`metadata/application-roles/.application-roles.json`), and mirror Collaboration's `Space Participant` entity list in `metadata/entity-permissions/.entity-permissions.json` (42 entities across Collaboration, `MJ_BizApps_Common: People`, `MJ: Users`, conversations/branches, `MJ: Files`, `MJ: AI Agents` / search scopes, `MJ: Entity Record Documents` / content items & chunks, and `MJ_BizApps_Tasks`, complementing the 14 shell/user entities already in `.core-entity-permissions.json`).
- **Row-level security filters:** every granted operation carries a row filter. Collaboration's own entities use Collaboration's named filters (`Collaboration: Visible Spaces`, `Collaboration: Visible Members`, `Collaboration: Visible Items`, `Collaboration: Space Chats In Reach`, etc.). Since Collaboration's Record Access release, a space projects a grant onto each record filed in it (`__mj.RecordAccessGrant`, principal `Space`; the Shared band at tier 2, the Team band at tier 1), and Collaboration no longer ships filters for other apps' entities. The roles therefore read those entities through the owning app's Record Access filters (`Tasks: Visible Tasks`, `Tasks: Writable Tasks`, `Tasks: Rows Of Visible Tasks`, `Tasks: Visible Task Dependencies`, `Tasks: Visible Meetings`, `Tasks: Rows Of Visible Meetings`, `Tasks: Visible Meeting Links`, `UI: Accessible Files`) and through Credentialing-owned filters that read the same grants (`Credentialing: Conversations In Reach`, `Credentialing: Conversation Rows In Reach`, `Credentialing: Conversation Details Create In Reach`, `Credentialing: People In Reach`, `Credentialing: Agents In Reach`, `Credentialing: Entity Record Documents In Reach`, `Credentialing: Content Items In Reach`, `Credentialing: Content Item Chunks In Reach`, `Credentialing: Subtasks Under A Writable Task`, `Credentialing: Rows Of Writable Tasks`, `Credentialing: Task Dependencies Between Writable Tasks`, `Credentialing: Own Comments On Writable Tasks`, `Credentialing: Own User`, `Credentialing: Task Catalog`). For `MJ_BizApps_Collaboration: Spaces`, `Space Members`, and `Space Items` (where Collaboration leaves Create/Update to entity-server guards), Credentialing also attaches `Collaboration: Visible Spaces`, `Visible Members`, and `Visible Items` as `CreateRLSFilterID` and `UpdateRLSFilterID` so every grant outside `__mj_BizAppsCredentialing` carries a row filter (`cred-isolation.8`).
- **Role boundaries:**
  - **`staff-a` (Org A staff):** reads Org A's `credential-application` and `review-panel` spaces, active seats, items, notes, chats, and conversations through its seats' Record Access grants; reads zero Org B rows.
  - **`staff-b` (Org B staff) / `staff-none`:** reads zero Org A spaces, members, anchors, items, notes, chats, or conversations (`RunView`, `InnerLoad`, `GetEntityRecordName`).
  - **`reviewer-a` (assigned reviewer):** reads only the sealed `review-panel` sub-spaces where it holds an active seat, and reads zero rows of the parent `credential-application` space (its space row, members, anchors, items, notes, chats, or conversations). On `MJ: Users` (`Credentialing: Own User`) it reads only its own user row; on `MJ_BizApps_Common: People` (`Credentialing: People In Reach`) it reads only its own linked person and people linked to active co-members in its reached `review-panel` space (`staff-a`), never applicants or Org B people.
  - **`reviewer-b` / `reviewer-conflicted`:** reviewer-b reads exactly the panel and team spaces it holds an Active seat on, each of an application it is assigned to (none of Org A's); reviewer-conflicted reads zero Collaboration spaces, members, anchors, items, or chats.
  - **`applicant-a` (C9):** `Credentialing Applicant` holds one grant on Collaboration's own entities, Read on `MJ_BizApps_Collaboration: Spaces` through `Collaboration: Visible Spaces`; the contact's user also holds Collaboration's `Space Participant` role, granted as the system user when the contact is linked to a user (`SubjectContactEntityServer`). `Space Participant` no longer grants anything outside Collaboration's schema, so the Applicant role itself carries the reads of what is filed in its spaces (tasks and their rows, meetings, files, conversations, people, its own user row, search documents), each through the same filter the Reviewer role uses. Its `client-member` seats are on its own application spaces only, so it reads those spaces and their Shared band, and no panel, team space, Team-band item or other subject's space (`cred-isolation.16`, `cred-collaboration.5`, probe **P31**, **P22**).
  - **`Credentialing Committee`, `Credentialing Admin`, `Credentialing Automation`:** hold zero entity permissions on any Collaboration entity and zero access to the `Collaboration` application (`does not have read permissions on ...`). `Credentialing Applicant` holds no access to the `Collaboration` application either.
  - **`Credentialing.GetTeamSpaces` (Task 16, C9):** calls `ReviewAccess.Application` and requires `Staff`, `Reviewer`, or `Applicant` standing (refusing everyone else with `Record not found.`, byte-equal to a random UUID). Applicants always receive `{ Spaces: [] }` without reading Collaboration. For `Staff` and `Reviewer`, reads as `SystemUser.Get` the Credentialing space types, then the application's spaces **by ID** (the space whose ID is the application's, its `review-panel` child, and that panel's children, the team spaces; no anchor is read), then `SpaceMembers` filtered strictly to `UserID = caller.ID AND Status = 'Active'`, returning only `{ SpaceID, Kind, Name }` for spaces where the caller holds an Active seat (`GetTeamSpacesServerOperation.test.ts`, `cred-collaboration.12`, P21/P23).
- **Proof:** `cred-isolation.12`–`cred-isolation.16` (`CRD-05 - Isolation`, server transport) and probe **P31** (`scripts/dev/probe-isolation.mjs`, MJAPI HTTP/GraphQL transport).

## C3: Conflicts from Common relationships (Phase 3 Task 20)

| Path | Why the system user | What bounds it | Proof |
|---|---|---|---|
| `ReviewAccess.ConflictedUserIDs` & `ReviewAccess.Application` (`MJ_BizApps_Common: Organizations`, `MJ_BizApps_Common: Relationships`, `PersonUserLink.UserIDsForPeople` on `MJ: Users` / `MJ_BizApps_Common: People`) | Credentialing roles hold no permission on `MJ_BizApps_Common: Organizations`, `MJ_BizApps_Common: Relationships`, `MJ_BizApps_Common: People` (except `Collaboration: People In Reach` for staff/reviewers), or other users' `MJ: Users` rows. | Keyed solely to one `Subject` (`SubjectType = 'Organization'` with `PartyEntityID` pointing to `MJ_BizApps_Common: Organizations`), its `ParentID` and direct children (`ID = partyOrgID OR ParentID = partyOrgID`), and `Active` `Employee` / `Board Member` / `Consultant` relationships targeting that family (`ConflictRules.ConflictedPersonIDs`). Only used internally to enforce conflict gates on reviewer assignment, committee/signatory/reviewer standing, mentions, and team-space rosters; nothing read is returned to a caller. | `ConflictRules.test.ts`; `cred-assign.10` (`CRD-20 - Assignments`) |

## C3: Public credential verification (Phase 3 Task 22A)

- **Pre-auth route (`packages/Server/src/verification/VerificationRoute.ts`, `VerificationRouteExtension`):** mounted at `GET /credentialing/verify/:token` in `Phase: 'pre-auth'` ahead of MJAPI's authentication middleware (FR-12.6; rate-limited at the gateway in production per FR-12.7). Rejects malformed tokens without touching the database.
- **System-user read (`DatabaseVerificationDataReader.ReadByToken`):** unauthenticated callers hold no session or entity permission. On an isolated provider, it reads **only** by `Credential.VerificationToken` (64-character hex, filtered unique index `UQ_Credential_VerificationToken`), fetching only `SubjectID`, `ProgramID`, `CredentialNumber`, `VersionLabel`, `Status`, `IssuedOn`, `ExpiresOn`, plus `Program` (`Name`, `ProgramType`, `AccreditingOrganization`) and `Subject.DisplayName`. It never queries `Application`, `StandardResponse`, `Decision`, `ReviewObservation`, `Recommendation`, `CredentialStatusChange`, or `MJ: Users`.
- **Output boundary (`PublicVerificationRules.Project`):** returns only FR-12.6's ten-key whitelist (`Valid`, `CredentialNumber`, `SubjectName`, `Program`, `CertificateTitle`, `Status`, `IssuedOn`, `ExpiresOn`, `VersionLabel`, `OrganizationName`) rendered via `TextTemplates` (with HTML escaping before interpolation) or JSON. `Revoked` credentials show `Status: 'Revoked'` and `Valid: false`; unknown or superseded tokens answer HTTP 404 `'This verification link is not valid.'`. Signing (issue or renewal) mints or re-mints `VerificationToken`, invalidating the previous link.
- **Proof:** `PublicVerificationRules.test.ts`, `VerificationRoute.test.ts`, `cred-issue.18` (`CRD-28 - Issuance`), `cred-isolation.18` (`CRD-05 - Isolation`), and probe **P32** (`scripts/dev/probe-isolation.mjs`).

## C9: Applications and Review Teams are Collaboration spaces

`Application` and `ReviewTeam` are IsA subtypes of `MJ_BizApps_Collaboration: Spaces` (shared primary key). The
application space is the `Spaces` row whose ID is the application's; a team space is the row whose ID is the review
team's, under the application's `review-panel` space, which stays a derived child anchored to its application. Every
reader of an application or a team space reads it through its seats (spec, "Write boundary").

### Read paths

| Path | Rule | Proof |
|---|---|---|
| RunView / load of `Applications` | `Credentialing Applicant` and `Credentialing Staff` read through `Collaboration: Visible Spaces` (the filter Spaces gives every role; Collaboration requires a subtype's readers to use it), replacing `Applicant Rows By Subject` / `Staff Rows By Subject` on this entity. Staff of the accrediting organization hold a `member` (Team band) seat on every application of it from creation, Draft included, and keep it after close; the subject's contacts hold `client-member` (Shared band); a contact who is also staff holds the staff seat only. | `cred-collaboration.1` (a Draft has its space and the contact's `client-member` seat), `cred-collaboration.5` (an applicant's only seats are `client-member` on its own applications) |
| RunView / load of `Review Teams` | `Credentialing Staff` reads through `Collaboration: Visible Spaces`; staff and the team's reviewers hold `member` seats on the sealed team space. No contact is ever seated on a panel or team space. | `cred-teams.3`, `.4` (a Desk Review team has its sealed space under the panel) |
| RunView / load of `Spaces` as an applicant | Read only, through `Visible Spaces`: its own application spaces. Space Items, Members, Chats and Notes come through `Space Participant`'s Collaboration filters, so only the Shared band of those spaces. | `cred-isolation.16`, probe **P31**, **P22** |
| The `Application` tab inside a space | Resolves the space's application from the `Spaces` row by ID (`RootParentID`: the application space is its own root, the panel and team spaces sit under it), read as the viewer, then loads `GetApplicationDetail` / `GetReviewWorkspace` as the viewer. | `application-space-tab.model.test.ts`, `application-space-tab.component.test.ts` |

### Accepted cost: access follows the reconcile

Before C9, staff and applicant access changed the moment a membership or contact row changed. Now it changes when the
reconcile writes the seat: per application within seconds (a durable step enqueued on creation, contact and assignment
changes), and for a staff membership change across a whole organization by the organization walk (measured 13–14
minutes over ~3,900 applications in CRD-37, starting the moment the membership changes). A removed staff member keeps
read access to that organization's applications until the walk finishes. The human partner chose IsA knowing this.
Two things bound it: the first reader seats (organization staff and the subject's contacts) are written in the
record's creating transaction, so a new application is readable at commit; and the nightly `Credentialing: Repair Team
Spaces` walk covers every application (historical, Draft, closed and withdrawn included), so a failed reconcile is
repaired within a day. Seat changes apply to closed applications too.

### System-user work added by C9

| Path | Why the system user | What bounds it | Proof |
|---|---|---|---|
| `SpaceParentAsSystem.Run` (`collaboration/SpaceParentAsSystem.ts`), around every Application / Review Team save and delete (`SpaceRecord.Save` / `SpaceRecord.Delete`) | Collaboration authorizes a subtype save as a space write (owner seat, 'Configure Spaces', 'Close and Reopen Spaces'), which no applicant or staff member holds. Only the Space parent's user is the system user; the subtype's own validation, permissions and row filters still run as the caller, and the caller is restored afterwards. | Runs only inside a write the row guards (`ApplicantRow` / `ReviewRow`) admitted, which is only an `OperationWrite` write from an operation that authorized the caller. MJ Record Changes on Applications and Review Teams keep the acting user and Record Changes on Spaces show the system user; who acted also stays in Credentialing's actor columns. | `SpaceParentAsSystem.test.ts`, `ApplicationSpaceFields.test.ts`, `ReviewTeamSpaceFields.test.ts` |
| `SpaceOwnerSeat.Ensure` and `InitialReaderSeats.Write`, in the creating transaction of a new application or team | The system user owns every Credentialing space and holds its `owner` seat; the first reader seats (organization staff `member`, the subject's contacts `client-member`) must exist at commit, since reads follow seats. | Written once, on create, in the same transaction; every later seat change is the reconcile's (`SyncSource = 'credentialing'`). | `ApplicationSpaceFields.test.ts`, `ReviewTeamSpaceFields.test.ts`, `InitialReaderSeats.test.ts` |
| `ReviewPanelSpace.Ensure` | The panel is derived (no record of its own) and anchored to the application. | Under `AuthoringLock.ForApplication`, inside a team save's prepare step after its row guards pass, or in the reconcile; creates the panel once. | `ReviewPanelSpace.test.ts` |
| `SubjectContactEntityServer` granting `Space Participant` | The applicant reads Collaboration's other entities through that role; no Credentialing role may create `MJ: User Roles` (every one holds Read only, `metadata/entity-permissions/.core-entity-permissions.json`). | Only for the user a contact is linked to, once; `Space Participant` stays an external role (`InvitationSupport`). | `SubjectContactEntityServer.test.ts`, `InvitationSupport.test.ts` |
| The child-row guards' parent reads: `ReviewRow.IsHistoricalApplication` (`guards/ReviewRow.ts`, BR-16) and `ApplicantRow.SubjectOfParent` (`guards/ApplicantRow.ts`, a new row's `SubjectID`) | Before C9 they read the parent Application / Review Team as the saving user. Under `Visible Spaces` a staff member added to the organization reads no application until a reconcile seats them, so an update or new child row the operation had already authorized (`ReviewAccess` / `SubjectAccess` read membership and contacts as the system user) was refused `Record not found.`. | Opens nothing: these guards run only inside an `OperationWrite` write (every other save or delete of these rows is refused with `OPERATION_ONLY_REASON`), so the operation has already decided the caller's standing on the application. They read one column of one row by ID (`IsHistorical`, or the parent's `SubjectID`, which the new row must carry anyway), inside the operation's transaction, and return nothing to the caller but the refusal sentence; the write itself still saves as the caller, through the platform's permissions and row filters. | `ChildRowParentReads.test.ts` |
| `CredentialingSpaceServerDriver` reads (`collaboration/CredentialingSpaceServerDriver.ts`) | Judging a seat needs the space's application (by the `ParentID` chain, two hops at most), its subject, whether the user is a contact, the seat's role code, and for a contact on the application space whether the user is also staff of the organization. | Read-only, `MaxRows: 1` each, keyed by the space and the seat being judged; nothing is returned to the caller but the refusal sentence. A failed read refuses the seat. | `CredentialingSpaceServerDriver.test.ts` |
| Team meetings (`meetings/DatabaseTeamMeetingsData.ts`, via `meetings/SiteVisitMeetings.ts` from `ScheduleSiteVisit`, `UpdateSiteVisit`, `CancelSiteVisit`, `DissolveReviewTeam`, and via `meetings/OralBoardSessionMeetings.ts` from `ScheduleOralBoardSession`, `UpdateOralBoardSession`, `CancelOralBoardSession`) | A site visit or an oral board session is a BizApps Tasks meeting of its review team, linked directly via the nullable `MeetingID` FK on `SiteVisit` and `OralBoardSession` (persisted in the same `OperationWrite` transaction on schedule/update when actively created or updated, with `DatabaseTeamMeetingsData.FindMeeting` preferring the direct `MeetingID` FK and falling back to canonical `MeetingLink` `RecordUUID`/`RecordID` lookup — verified via system-authored `MJ: Record Changes` provenance on both the `Meeting` and untampered source `MeetingLink`, with ambiguity refusal — for pre-migration records). `Credentialing Staff`, `Credentialing Reviewer`, and `Credentialing Applicant` hold Read-only permissions on `MJ_BizApps_Tasks: Meetings` (`Tasks: Visible Meetings`), `Meeting Links` (`Tasks: Visible Meeting Links`), and `Meeting Attendees` (`Tasks: Rows Of Visible Meetings`), and Collaboration's `Space Participant` adds space-scoped reach (`Meetings In Reach`); no Credentialing role may write them or read `MJ: Record Changes`, and Tasks lets only the organizer or a meetings administrator write a meeting, its attendees and its links; the system user is an administrator there. The organizer must be a Common person, so a staff member without one gets one found by email or made and linked to their user (`InvitationSupport.EnsureUserAndPerson`, as `SetCommitteeMember`). | Runs only inside the operation's `OperationWrite` transaction, after `ReviewAccess` established the caller as Staff of the application and the rules admitted the schedule, reschedule or cancel. Transaction-scoped SQL Server `UPDLOCK`/`HOLDLOCK` locking fails closed if unavailable, covers `Meeting`, `MeetingLink`, `MeetingAttendee`, and fallback source-link ranges, and sanitizes internal read/lock errors before returning to callers. Before any privileged update or cancel, `TeamMeetings.VerifyOwnership` verifies the resolved meeting is `Private` and links to the admitted source record and its review team/space with no conflicting source or team links. `vwOralBoardSessions` and `vwSiteVisits` intentionally expose only the opaque `MeetingID` UUID (`IncludeRelatedEntityNameFieldInBaseView = 0`) and do not join `[__mj_BizAppsTasks].[Meeting]`, so non-attendee staff never receive private meeting titles outside `Tasks: Visible Meetings`. The meeting is `Private`: only its attendees (the team's reviewers and the staff who scheduled or rescheduled it) read it through `Tasks: Visible Meetings`, and Collaboration's `Meetings In Reach` reaches it only for an attendee seated on the team space, which no subject contact ever is. It returns nothing to the caller. | `TeamMeetings.test.ts`, `MeetingIDWiringAndParity.test.ts`, `cred-teams.11`, `cred-teams.12` |
| Oral board scores (`assessments/OralBoardScoring.ts`, from `SubmitOralBoardScore`) | An examiner's score is an `MJ: Rubric Evaluations` row with its `MJ: Rubric Evaluation Scores`. `Credentialing Reviewer` only reads its own (`Credentialing: Reviewer Oral Board Evaluations`, `…Evaluation Scores`) and holds no Create or Update, so a score cannot be saved directly, around the operation's checks. | `SubmitScore` first requires the caller's `Reviewer` standing on the application, an active Oral Board Chair or Member assignment, an Assessment standard of the application's version inside the application's scope, and a published rubric version. It then writes through MJ's `Submit Human Rubric` writer as the system user with `EvaluatorUserID` set to the caller. | `OralBoardScoring.test.ts` ("writes the score as the system user, with the examiner as the evaluator"; a non-examiner is refused before any write) |

### System-user work added by panel votes

| Path | Why the system user | What bounds it | Proof |
|---|---|---|---|
| `CredentialingPanelServerDriver.Record` (`packages/Server/src/voting/CredentialingPanelServerDriver.ts`), through `PanelVotes.RecordResult` | The BizApps Voting administrator who certifies a panel election holds no permission on `Panel Vote`. | Runs only from Voting's `OnResultsCertified`, inside the certification's transaction; takes the application from the election's primary anchor and writes only that application's open vote for that election. | `CredentialingPanelServerDriver.test.ts`, `cred-panel.13` |
| `VotingPanelProvider.Open` / `.Void` (`packages/Server/src/voting/VotingPanelProvider.ts`) | No credentialing role may create or cancel an election. `PanelVotes` passes its system user on. | One election per application and idempotency key, under `AuthoringLock.ForPanelVoteOpen`; its roll is the committee's conflict-free roster. The election's name carries only a short application reference. | `VotingPanelProvider.test.ts`, `cred-panel.12`, `.14` |
| `PanelVotes.ForStaff` / `.LatestVote` (`GetApplicationDetail`, `GetDocketSummary`, `ClosePanelVote`) and `VotingPanelProvider.Turnout` | Staff and members hold no permission on elections or the poll book; members hold none on `Panel Vote`. | After the operation's standing check; the latest vote of that one application. Staff get two counts, voted and eligible, and only while the vote is open. | `ClosePanelVote.test.ts`, `DocketPanelVote.test.ts`, `cred-panel.15` |

`Credentialing.ClosePanelVote` closes, counts and certifies as the staff member who asks, not as the system user:
`Staff` standing, no conflict with the applicant, and the Voting Administrator role, checked before voting ends.

### System-user work added by site visit staff interviews

`MJ_BizApps_Credentialing: Site Visit Interviews` grants `Credentialing Staff` Read, Create and Update (no Delete) through `Credentialing: Staff Rows By Subject`, matching `Site Visits`, and grants no permission to any external role (`Credentialing Applicant`, `Credentialing Reviewer`, `Credentialing Committee`). Every direct `Save` or `Delete` outside `OperationWrite` is refused by `SiteVisitInterviewEntityServer` (`ReviewRow`).

| Path | Why the system user | What bounds it | Proof |
|---|---|---|---|
| `RequestVisitInterviews` (`operations/RequestVisitInterviewsServerOperation.ts`) | reads `ReviewTeam`, `Standard` and existing `SiteVisitInterview` rows under the lock for duplicate and topic checks after `Authorize` (`Credentialing Staff`) and `ReviewAccess` `Staff` standing | staff caller's `ReviewTeam` read first; re-checked under `AuthoringLock.ForSubject` → `ForApplication`; new rows save as the calling staff member (`Credentialing: Staff Rows By Subject`); imported applications refused | `VisitInterviews.test.ts`, `AccreditationEntitiesServer.test.ts`, `credcal-interview.5`, `.6` |
| `ResendVisitInterview` (`operations/ResendVisitInterviewServerOperation.ts`) | reads `ReviewTeam` and `Standard` under the lock after `VisitInterviews.LookupInterview` (as caller) and `ReviewAccess` `Staff` standing | staff caller's `SiteVisitInterview` lookup first; re-checked under `AuthoringLock.ForSubject` → `ForApplication`; update saves as the calling staff member with `IgnoreDirtyState`; imported applications refused | `VisitInterviews.test.ts`, `credcal-interview.6` |
| `CancelVisitInterview` (`operations/CancelVisitInterviewServerOperation.ts`) and `VisitInterviews.CancelOpen` / `VisitInterviews.TurnOffLinks` (`WithdrawApplication`, `CloseApplication`, `DissolveReviewTeam`) | `CancelVisitInterview` reads and saves as the calling staff member; `CancelOpen` cancels `Open` interviews as the system user inside `WithdrawApplication`, `CloseApplication` and `DissolveReviewTeam` because an applicant withdrawing holds no grant on `Site Visit Interviews`; `TurnOffLinks` reads `Cancelled` interview IDs after commit to turn links off | `CancelOpen` runs inside the caller's locked transaction keyed to one `ApplicationID` or `ReviewTeamID`; `TurnOffLinks` reads IDs only for one `ApplicationID` and passes them to the registered provider | `VisitInterviews.test.ts`, `credcal-interview.5`, `.6` |
| `GetVisitInterviews` (`operations/GetVisitInterviewsServerOperation.ts`) and `VisitInterviews.RequireReadAccess` (`visits/VisitInterviews.ts`) | reviewers hold no permission on `Site Visit Interviews`, `Review Teams`, `Sections` or `Standards`; `RequireReadAccess` checks a reviewer's `ReviewTeam.Kind = 'Site Visit'` as the system user, and `GetVisitInterviews` reads interview rows, sections, standards and (for staff) `Site Visit` teams as the system user | `RequireReadAccess` runs before any interview row is returned: `Staff` (wins over `Reviewer` when both are held) sees every `Site Visit` team of the application; `Reviewer` sees only `Assignment.ReviewTeamID` when `ConflictAttestedAt` is set and that team is a `Site Visit` team (dissolved teams stay readable); everyone else gets `Record not found.`, identical to a random ID. `PersonEmail` is never queried or returned | `VisitInterviewReads.test.ts`, `credcal-interview.5`, `.7` |
| `MarkVisitInterviewRead` (`operations/MarkVisitInterviewReadServerOperation.ts`) | reviewers cannot look up or update `Site Visit Interviews`, so the initial lookup by ID reads as the system user before `RequireReadAccess` runs (missing and unauthorized rows refuse identically), and the save under the lock runs as the system user for a reviewer (staff save as themselves, as `PostObservation` does) | `RequireReadAccess` checked before the lock and again under `AuthoringLock.ForSubject` → `ForApplication`; requires `CanMarkRead(label)` (`Finished` only), matching non-empty `AnswersReference`, matching `__mj_UpdatedAt`, and non-imported application; `ReadByUserID` is stamped from the signed-in caller | `VisitInterviewReads.test.ts`, `credcal-interview.5` |
| `AdvanceApplication` (`operations/AdvanceApplicationServerOperation.ts`, `Site Visit` stage) | reads `Site Visit Interviews` (`ID`, `Status`, `DueAt`, `__mj_UpdatedAt`) before and under the lock as the system user for `SiteVisitRules.CanLeaveStage` | `Authorize` (`Credentialing Staff`) and `ReviewAccess` `Staff` standing precede every read; keyed to one `ApplicationID` | `VisitInterviews.test.ts`, `cred-teams.13`, `credcal-interview.5` |
| `GetMySubjects` (`operations/GetMySubjectsServerOperation.ts`) | applicants hold no permission on `Site Visit Interviews`; reads non-cancelled rows (`ID`, `ApplicationID`, `PersonName`, `DueAt`, `Status`) across the caller's own applications as the system user in one batch alongside `SiteVisit` and `TeamReport` | keyed strictly to the applicant's own `ApplicationID`s already admitted by caller-scoped reads; returns only `{ PersonName, Finished }` (`boolean | null`) — never email, answers, standard, label or interview ID | `VisitInterviewReads.test.ts`, `credcal-interview.7` |
| `PostObservation` (`operations/PostObservationServerOperation.ts`) via `VisitInterviews.ReviewerMayNoteStandard` | reviewers hold no permission on `Review Teams`, `Standards` or `Site Visit Interviews` | runs inside the existing subject → application lock only for a new note (never a reply) by a `Reviewer` outside their assigned sections; verifies the standard belongs to `access.Version.ID`, `ConflictAttestedAt` is set, the reviewer's team is a `Site Visit` team of the application, and a non-cancelled interview exists on that standard for that team; otherwise rethrows `RequireStandardInScope`'s `Record not found.` unchanged | `VisitInterviewReads.test.ts`, `credcal-interview.5` |

`GetApplicationDetail` (`operations/GetApplicationDetailServerOperation.ts`) reads `Site Visit Interviews` as the calling staff member (`Credentialing: Staff Rows By Subject`, no `PersonEmail`), fetches live labels via `VisitInterviews.Readings` and (only when `Site Visit` is enabled and an active `Site Visit` team exists) topic standard IDs via the provider; proved by `VisitInterviewReads.test.ts`, `credcal-interview.5`, and `credcal-interview.7` (which also verifies direct entity reads of `Site Visit Interviews` and `Visit Interview Invites` across staff, visiting reviewer, Desk Review reviewer, unattested visiting reviewer, other-application reviewer, committee member, and applicant).

### Write rules the driver adds

- Only the system user creates a Credentialing space or changes a seat in one; every Credentialing space write now
  arrives as the system user.
- A subject contact may hold only `client-member` in the application space (or, when also staff of the organization,
  the staff `member` seat there); it is refused in the panel and every team space (`SpaceRules.CanSeatSubjectContact`).
- An application or team space takes no anchor (`This space is its record; it takes no anchor.`); only the review
  panel is anchored, to its application, and its parent is the application's ID.
- An application or team space is deleted only with its record (`Delete the application or team, not its space.`):
  `SpaceRecord.Delete` runs the record's delete inside `SpaceRecordDelete`'s mark for that space, and the driver
  refuses a `Delete` of the space outside it.
- A closed Credentialing space (its `ClosedAt` set; its status the writable terminal `Closed`) takes no new item, chat
  or message (`This application is closed; its space is kept as it was.`) and is read-only for chat; seat changes stay
  allowed, since reads follow seats.

### System-user work added by renewal likelihood scoring

No Credentialing role holds entity permissions on BizApps Sonar's tables (`Score Models`, `Model Factors`,
`Score Bands`, `Scores`, etc.), and the daily renewal scoring job runs without an interactive caller.

| Path | Why the system user | What bounds it | Proof |
|---|---|---|---|
| `renewal/RenewalLikelihood.ts` (`Recompute`) and `renewal/SweepClaim.ts` (`StartRun`, `EndRun`), invoked by `Credentialing: Score Renewals` (`packages/Actions/src/ScheduledRecordActions.ts`) | background scoring has no interactive caller, and no Credentialing role holds permissions on `Sweep Runs` or BizApps Sonar entities | `ScoreRenewalsAction` admits only `SystemUser` or `Developer` and refuses every `ScoreModelID` other than `RenewalLikelihood.ModelID` with `Record not found.`; `StartRun`/`EndRun` serialize across servers on the fixed `SweepRun` (`renewal-scores`, `running`) marker under `AuthoringLock.ForSweepSlot`; `Recompute` reads/publishes only the single fixed `RenewalLikelihood.ModelID`, leaves `Draft` (once published), `Paused`, and `Archived` untouched, refreshes and verifies Sonar's cache before scoring, verifies persisted `Scores` timestamps, and returns no record data to any caller | `RunMarker.test.ts`, `RenewalLikelihood.test.ts`, `ScoreRenewalsAction.test.ts` |
| `renewal/RenewalLikelihood.ts` (`For`), called by `GetPipeline` (`operations/GetPipelineServerOperation.ts`) | `Credentialing Staff` holds no permission on BizApps Sonar's `Scores` or `Score Bands` tables | `GetPipeline` authorizes `Credentialing Staff` and reads the organization's credentials, cycles and programs as the caller first; `For` receives only the IDs of `Open` cycles on the caller's admitted renewal rows (filtered by `ProgramID` when given), reads `Scores` (chunked at 200 IDs, scoped to `RenewalLikelihood.ModelID`) and `Score Bands` (`ID`, `Label` only) in one `RunViews` call, never exposes a cycle ID to the browser, and returns only `{ Score, Label, ScoredAt }` (rounded integer, stored band label, ISO timestamp). An empty list makes no read; a failed read leaves the Pipeline loaded with every `Likelihood` null and `LikelihoodUnavailable: true` | `RenewalLikelihood.test.ts`, `GetPipelineLikelihood.test.ts` |

