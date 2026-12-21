# Notes for the BizApps dependency owners

What BizApps Credentialing needs from its BizApps dependency apps (**BizApps Committees**,
**BizApps Tasks**, **BizApps Collaboration**, and **BizApps Forms**), what it does in the meantime, and what we found while building against them.
Written so it can be handed to those owners as it stands.

- **From:** BizApps Credentialing (`MemberJunction/bizapps-credentialing`)
- **Against:**
  - BizApps Committees `1.5.0` (branch `next`, commit `25a7970`, 2026-11-08), on MemberJunction `6.2.2`; the Committees items marked **landed** below were checked against the local workspace branch `local/workspace` (`48afbf7`, 2026-11-23)
  - BizApps Tasks `1.13.0` (branch `next`), on MemberJunction `6.2.2`
  - BizApps Collaboration `0.1.0` (branch `next`, commit `d189790`), linked against MemberJunction `next` (`9bcf9b13aed`, `6.3.0-edge.1`)
  - BizApps Forms `1.0.0` (branch `next`, commit `a25875b3`, peer `@memberjunction/* ^6.2.0-edge.8`), linked against MemberJunction `next` (`6.3.0-edge.1`)
- **Updated:** 2026-11-23 (Collaboration, Forms and Referrals gaps fixed at their source in the local workspace; Committees items 1, 2, 3, 5 and 6 landed in the local workspace and Credentialing adopted 1, 2, 5 and 6; see each section)
- **Status:** nothing here is blocking Credentialing today. Items 7, 8 and 9 are open requests; items 1 to 3, 5, 6 and 10 have landed (item 3 is not adopted yet, see below); item 4, the Collaboration findings, and the Forms `ResourceTypeID` finding below are observations and upstream gaps worked around in Credentialing.

## The constraint that shapes everything below

Credentialing isolates accrediting organizations from one another, and hides peer-reviewer
identities from applicants (FRD FR-9.9, BR-13). A staff member of one organization must not read
another organization's programs, applications or committees, on any read path. To hold that
boundary, **no Credentialing role holds the `UI` role**: `UI` carries unfiltered read on most
entities, and one unfiltered grant exempts its holder from every row filter on that entity.
Credentialing roles get narrow grants, each with a row filter.

Both dependency apps assume the opposite: their permission metadata grants their tables to `UI`
with no row filter, and their screens are written for a user who can see every organization and
person in the host. So a Credentialing user cannot use those apps' components or unfiltered
records as they are, and giving them `UI` would remove the isolation boundaries.

---

## BizApps Committees

### How Credentialing uses Committees

Credentialing declares Committees as a dependency app (`mj-committees >=1.5.0 <2.0.0`). It never
migrates, generates or alters the Committees schema.

- A program version names the committee that will decide applications to it:
  `ProgramVersion.CommitteeID` is a foreign key to `[__mj_BizAppsCommittees].[Committee]`. A version
  cannot be activated until that committee is chosen.
- A committee belongs to an accrediting organization through `Committee.OrganizationID`, the
  BizApps Common organization of that accrediting body. Credentialing only ever offers staff the
  committees of their own organization.
- Committee standing in Credentialing (`ReviewAccess.IsCommitteeMember`) is read directly from
  BizApps Committees: an `Active` `Memberships` row (`EndDate IS NULL OR EndDate >= today UTC`) in
  an `Active` `Terms` row of the version's committee, resolving the user's Common person through
  `User.LinkedEntityID` / `LinkedEntityRecordID` first and `Person.LinkedUserID` as fallback.

### What Credentialing does today

1. **Lists committees through its own operation, with no grant on `Committees: Committees`.**
   `Credentialing.GetCommittees` gives a staff member the ID, name and status of the committees whose
   `OrganizationID` is the Common organization of an accrediting organization they are a member of. The
   caller reads the accrediting organization first (its row filter is their own membership; another
   organization answers `Record not found.`); the committees are then read as the system user. No
   Credentialing role holds a permission on `Committees: Committees`: a committee is a subtype of a
   Collaboration space, Collaboration lets a role read a subtype only under the row filter it reads
   spaces under, and staff do not hold a seat on every committee of their organization. The one grant
   on a Committees entity is read on the committee type catalog (below).
2. **Creates a committee with its own form and Committees' operation.** Program Studio's `New committee`
   opens Credentialing's own form, which calls `Credentialing.CreateCommittee`: it checks the caller's
   membership by reading the program as the caller, fixes the owning organization itself, and calls
   `Committees.CreateCommittee` in-process as the caller with `IsPublic` false. The page then asks
   `Credentialing.GetCommittees` for the organization's committees again and chooses the new one.
   (Committees' `committee-edit-dialog` calls `Committees.CreateCommittee` from the browser, where
   `CredentialingCommitteeAccess` does not admit staff, item 4.)
3. **Manages committee members through its own operation, with Committees writing the roster**
   (`Credentialing.SetCommitteeMember`). Staff manage committee rosters from the Credentialing `People`
   screen (`Active` true/false). The operation checks that the committee belongs to the caller's
   accrediting organization, takes `AuthoringLock.ForUserEmail` → `ForOrganization`, finds or creates
   the user and Common person of the email (and grants `Credentialing Committee` and the magic link, the
   `PeopleInvitationOutput` the screen reads), then calls `Committees.SetCommitteeMember` in-process as
   the caller with the person's ID. Committees adds the person to the Active term (creating one, named
   for the years it spans, when none is active) or ends the person's Active memberships. Ending the
   membership of a person who holds none on the committee changes nothing and succeeds; an email with no
   user or person is refused as `Record not found.`.
4. **Lets Committees decide that its staff may act for the organization.** Credentialing registers
   `CredentialingCommitteeAccess` (a `CommitteeOrganizationAccess` subclass, key
   `COMMITTEE_ORGANIZATION_ACCESS_KEY`, priority 10) in its server package. It admits a user who holds
   `Credentialing Staff` and an `Organization Memberships` row of the accrediting organization whose
   `OrganizationID` is the committee's Common organization, and defers to Committees' rule otherwise.
   Committees' `REFUSED` and `FORBIDDEN` results reach Credentialing's callers as Credentialing's own
   `REFUSED` and `FORBIDDEN`, with Committees' sentence.
5. **Keeps the review docket, passive window, objections and ballots in Credentialing.** Meetings and
   agenda items stay in the Committees application for a user who has access to it. Credentialing puts
   nothing on a committee agenda in v1: an objection a committee member raises is resolved by staff in
   Credentialing with a recorded outcome, and the docket is Credentialing's own screen. With item 6
   landed, an agenda item Credentialing creates later will carry the application as `EntityID` /
   `RecordID`.
6. **Reads committee standing, never writes it implicitly.** `ReviewAccess.IsCommitteeMember` reads
   `Persons`, `Terms` and `Memberships` as the system user, keyed by the one signed-in user and the one
   committee of the application's version, and only for a user holding `Credentialing Committee` on an
   application at a committee stage. Credentialing's roles hold no permission on `Terms` or
   `Memberships`, and its isolation gate (probe P22) proves its applicants, reviewers, committee members
   and signatories read nothing of `Committees: Committees`, `Terms` or `Memberships` through MJAPI.

**The system-user work, exactly.** `SetCommitteeMember` reads the committee's owning organization as the
system user, then acts only after the calling staff member has read the accrediting organization behind
it (a committee of another organization answers `Record not found.`, exactly as a random ID), under the
user-email → organization locks, and only for the Common person of that email (created and linked to the user when there is none),
the user, and its `Credentialing Committee` role and application grant. `CredentialingCommitteeAccess`
reads one row as the system user: whether the caller has a membership of the accrediting organization
behind the Common organization named. Credentialing no longer writes any Committees entity; the
committee, term and membership rows are written by Committees' operations (as Committees' system user,
after Committees' access rule admitted the caller).

### Requests (Committees)

#### 1. A create/edit committee component that can be embedded with the organization fixed

`committee-edit-dialog` (exported from `@mj-biz-apps/committees-ng`) is the natural thing to reuse,
but it cannot be used by a caller who is confined to one organization:

- It shows an organization picker and lets the user choose any organization.
- It loads its lookups as the signed-in user, who in our case can read neither organizations nor
  most Committees entities.

Requested: inputs that let a host application fix the organization (and hide the picker), limit or
preselect the committee type, and pass the data provider to use; and an output that returns the
created committee's ID. With that, Credentialing would drop its own form.

**Landed** (`ff75113`): `FixedOrganizationID`, `AllowedTypeIDs`, `DefaultTypeID`, `Provider`,
`DefaultIsPublic` and `CommitteeCreated`. As shipped, the dialog still saved the new committee as the
signed-in user, which Credentialing staff cannot do (no Create permission on `Committees: Committees`).
Fixed in Committees (`09ceb2a`): with a fixed organization, a new committee is created through
`Committees.CreateCommittee`, and Status and Charter Document URL are not shown on create. Credentialing
embeds the dialog and dropped its own form (above, item 2).

#### 2. Supported server operations for creating committees and managing memberships

Requested: server-side operations in Committees (remote operations, so the browser and server call
them the same way) that:
- create a committee for a given organization and apply Committees' own rules (`CreateCommittee`);
- add or end a committee member in an active term (`SetCommitteeMember`), including the rule for
  ensuring an active term when none exists.

Dependent apps would call them rather than saving `Committee`, `Term`, and `Membership` entities
themselves as the system user.

**Landed** (`9ef5f7b`): `Committees.CreateCommittee` and `Committees.SetCommitteeMember` in
`@mj-biz-apps/committees-core`, with the access rule `CommitteeOrganizationAccess` in
`@mj-biz-apps/committees-core-entities-server`. Credentialing calls both in-process and registers its own
access rule (above, items 2 to 4). The decisions below are now Committees' (`docs/committee-operations.md`
in that repository).

Things we had to decide alone and would rather Committees decided:

- **Name uniqueness.** `Committee` has no unique constraint on `Name`, alone or per organization.
  Credentialing refuses a duplicate name within one organization. Is that the rule Committees
  wants? *Decided by Committees:* unique among the organization's committees that are not
  `Dissolved`, trimmed, whitespace collapsed, ignoring case, under an organization lock.
  Credentialing's own `CommitteeRules` is removed.
- **`IsPublic`.** It defaults to 1. Credentialing creates its committees with `IsPublic = 0`,
  because in the Committees application a private committee is locked for anyone who is neither
  Committees staff nor a member. Is that the right reading of the flag, and what should a
  dependent app set? *Decided by Committees:* that reading is right; `CreateCommittee` makes a
  private committee unless asked otherwise. Credentialing still passes `IsPublic: false`
  (`DefaultIsPublic` false in the dialog).
- **Auto-created term name.** When a committee has no active term yet, `SetCommitteeMember`
  creates one named `Current` starting today. Is there a preferred default term convention?
  *Decided by Committees:* the term starts today, lasts the type's `DefaultTermMonths`, and is named
  for the years it spans (`2026`, `2026-2027`). Credentialing no longer creates terms.
- **Who created/updated it.** Because the records are written as the system user, change history
  names the system user, not the staff member who asked for it. *Still open:* Committees logs the
  calling user to the server log; naming them in Record Changes needs an "on behalf of" change
  context in MemberJunction.

#### 3. An organization-scoped permission model

Requested: Committees roles and row filters that confine a user to the committees of
organizations they belong to, on committees, memberships, terms, meetings, agenda items, motions,
ballots and documents. Without it, every dependent app that isolates by organization has to write
its own filters on Committees' entities, as Credentialing has started to do, and cannot use
Committees' screens for its users at all.

Related, for the roster screens: they pick people from BizApps Common, which is not scoped to an
organization either. A host that isolates organizations needs a way to limit that picker.

**Landed** (`6468040`), **not adopted:** the roles `Committees Organization Manager` and `Committees
Organization Viewer`, whose row filters admit the committees of organizations a user's Common person has
an Active `Member`, `Employee`, `Board Member` or `Volunteer` relationship to. Credentialing staff belong to
an accrediting organization through Credentialing's `Organization Memberships`, not through a Common
relationship, so these filters would show them nothing. Credentialing lists committees through its own
operation instead (`Credentialing.GetCommittees`, keyed on `Organization Memberships`).
Adopting the roles needs either a Common relationship for every staff member, kept in step with
`Organization Memberships`, or a way for a host to supply the membership test behind the row filters,
as `CommitteeOrganizationAccess` does for the operations. The Common people picker is still unscoped.

### Observations (Committees)

#### 4. Angular overrides in the Committees `package.json` pin 21.1.3

`package.json` `pnpm.overrides` pins every `@angular/*` package to `21.1.3`. MemberJunction 6.2.2's
Angular packages require `^21.2.22`. In a linked development workspace (`mj dev workspace`) those
member overrides won over the lockfile-derived pins and downgraded Angular for the whole workspace
to 21.1.3; the workspace doctor then reported a single copy at the wrong version. We corrected the
generated parent `pnpm-workspace.yaml` by hand, which does not survive `dev workspace --force`.

#### 5. Membership checks resolve a user through `Person.LinkedUserID`

Several places in Committees resolve "which person is this user" through `LinkedUserID` (for
example `shared/committee-permission-helper.ts`, `membership/membership-list.component.ts`,
`dashboard/committee-dashboard.component.ts`, `comments/comment-thread.component.ts`, and
`services/BallotReminderService.ts`). BizApps Common now binds a person to a user through
`User.LinkedEntityID` / `LinkedEntityRecordID` (`ResolvePersonIDForUser` / `ResolvePersonIDsForUsers`
in `@mj-biz-apps/common-entities`). Credentialing's `ReviewAccess.IsCommitteeMember` now resolves
both (`User.LinkedEntityID`/`LinkedEntityRecordID` first, then `Person.LinkedUserID` as fallback),
and `SetCommitteeMember` binds new users through `User.LinkedEntityID` / `LinkedEntityRecordID`
consistent with `InviteApplicant`. Committees' own UI/service membership checks will need to resolve
through Common's helper as well.

**Landed** (`17aeab5`): Committees resolves users and people through Common's resolver
(`User.LinkedEntityID` / `LinkedEntityRecordID` first, `Person.LinkedUserID` as fallback). No
Credentialing change was needed: the users `SetCommitteeMember` creates are bound through
`User.LinkedEntityID` / `LinkedEntityRecordID`, which Committees' screens and services now find.

#### 6. Agenda items cannot point at a record in another app

`AgendaItem` has no reference to an external record (an entity and a record ID). When a committee
decides credentialing applications, each application should appear as an agenda item that links
back to the application, and an objection a member raises in the passive window could be scheduled as
an agenda item of the committee's next meeting. Today that link lives in Credentialing's own docket and
objection records, and an objection is resolved in Credentialing with a recorded outcome (Credentialing
plan decision: no escalation to a meeting in v1).

Requested: an optional pair of columns on `AgendaItem` naming an outside record (`EntityID` and
`RecordID`, as MJ's own record links do), shown as a link by Committees' screens and filtered by
Committees' permissions like any agenda item.

**Landed** (`04a8c17`): optional `AgendaItem.EntityID` and `RecordID`, both or neither (`RecordID` a
bare ID or `Field|Value`), shown as a link by Committees' screens. Credentialing has no code that puts an
application on a committee agenda (it writes no `Committees: Agenda Items` row; the docket, objections and
panel votes are Credentialing's own records), so nothing changed. When it does, the item will carry
`EntityID` = the `MJ_BizApps_Credentialing: Applications` entity's ID (from metadata, `EntityByName`) and
`RecordID` = the application's ID, and no link in its text.

### Smaller notes (Committees)

- The manifest name is `mj-committees`, while the other BizApps manifests are `mj-bizapps-*`
  (`mj-bizapps-common`, `mj-bizapps-tasks`). Dependents have to remember the exception.
- Entity names use the prefix `Committees: `, while Common and Tasks use `MJ_BizApps_Common: ` and
  `MJ_BizApps_Tasks: `.

---

## BizApps Tasks

### Why Credentialing does not mirror work into BizApps Tasks in v1

Credentialing declares Tasks as a dependency (`mj-bizapps-tasks >=1.13.0 <2.0.0`), but
**assignments, information requests, and the release queue stay Credentialing's own records and are
not mirrored into BizApps Tasks in v1**:

1. **Unfiltered `UI` grants break reviewer anonymity (FRD FR-9.9).** Tasks `1.13.0` grants its tables
   to the `UI` role with no row filter, and its embeddable task lists read as the signed-in user. A
   mirrored review assignment or task would let any `UI` reader in the host see which reviewer is
   assigned to which applicant, violating structural reviewer anonymity.
2. **External credentialing roles cannot read Tasks (FRD BR-13).** Credentialing's roles (`Staff`,
   `Reviewer`, `Committee`, `Applicant`) never hold `UI`, so reviewers, committee members, and
   applicants could not read their own mirrored tasks through Tasks' permissions or components.

### 7. Requested (Tasks): Assignee- and organization-scoped permissions and privacy-safe tasks

Before Credentialing can mirror assignments, information requests, or release items into BizApps
Tasks:

- **Assignee/organization-scoped roles and row filters** that do not depend on an unfiltered `UI`
  grant, so a reviewer sees only tasks assigned to them, staff see only tasks belonging to their
  organization, and no host-wide `UI` reader sees another organization's or reviewer's assignments.
  Concretely, per Tasks entity (`Tasks`, `Task Assignments`, `Task Comments`, `Task Activities`,
  `Task Links`, `Task Check Ins`): a read filter "assigned to me" for an assignee role, and a read
  filter "of an organization I belong to" keyed by an organization column Tasks would carry (or by a
  link to the owning record), with Create/Update filtered the same way.
- **Privacy-safe assignees**: a task whose assignee must not be shown to some readers (a reviewer, to
  an applicant who can see the task's subject) needs an assignee label the reader sees instead of the
  person (`Reviewer 2`), or a rule that such readers never see the task at all.
- **Role-scoped read/embed components** that accept the host app's data provider and filter safely
  without exposing other assignees' identities to unauthorized readers.

Credentialing's isolation gate (probe P22) confirms today that none of its roles reads
`MJ_BizApps_Tasks: Tasks`, `Task Assignments` or `Task Comments`; mirroring would have to keep that true
for applicants while giving reviewers and staff their own.

---

## BizApps Collaboration

### `SyncSeats` is a stub

**Resolved upstream** (Collaboration `feat/sync-seats`, `04468c0` on the local workspace branch). `BaseSpaceTypeServerDriver.SyncSeats` now ships with a documented contract on Collaboration `next`, and `04468c0` makes it read the space's whole roster before reconciling. Credentialing still runs its own desired-state reconciler (`CollaborationSyncWorker` / `DatabaseCollaborationSyncData`, `RosterRules.DesiredSeats` / `RosterRules.Diff` under `AuthoringLock.ForApplication`, touching only `SyncSource = 'credentialing'` rows). Moving it onto `SyncSeats` is an open Credentialing decision, not a gap: the reconciler also creates, closes and nests the application, review-panel and team spaces, which `SyncSeats` does not do.

### `EnsureSpaceForRecord` seats no owner

**Resolved upstream** (Collaboration `fix/ensure-space-for-record-owner-seat`, `ac402b7`). `EnsureSpaceForRecord` now seats its caller as an `Active` owner, with the space, the seat and the primary anchor written in one transaction, as `createSpace` does. Credentialing's reconciler still checks the system user's owner seat before it creates a child space. On a new space that check is one read and no write (`upsertSeat` finds the seat unchanged); it remains so a seat removed later is restored as desired state.

### Owner seat required before child-space creation

`authorizeSpaceWrite` (`packages/Core/src/rules.ts:363-367`) refuses `kind === 'create-child'` unless the acting user holds an `Active` owner `SpaceMember` seat on the parent space (`Space change refused: only an owner of the parent may create a space under it.`). Having `Space.OwnerID` set on the parent space (which is all `EnsureSpaceForRecord` sets) is not sufficient. Credentialing therefore ensures the system user's `owner` `SpaceMember` seat on the parent `credential-application` space **before** calling `EnsureSpaceForRecord` to create the child `review-panel` space.

### No organization isolation

**Boundary added upstream** (Collaboration `fix/org-isolation-community-driver`: `99283c5`, `de3f37e`; wiring `aadebdc` on `local/workspace`; migration `V202611231240__v0.2.x__Space_OrganizationID`). `Space.OrganizationID` (nullable, to `MJ_BizApps_Common: Organizations`) puts a space tree in one organization:
- `fnCollaborationAccess` and its helpers stop a seat at a change of organization, as they stop at a sealed space, so every Collaboration row filter honours it;
- the write checks refuse a sub-space in another organization than its parent, a change of a saved space's organization, and an item moved across organizations; a new sub-space is stamped with its parent's organization.

Credentialing passes the accrediting organization's Common `OrganizationID` when it creates an application space (`b48d8b7`), and the review-panel, site-visit and oral-board sub-spaces inherit it. Spaces created before that keep no organization, because a saved space cannot change it.

What stays Credentialing's own policy, because Collaboration still knows no organization-scoped role for its participants:
- No Credentialing role holds `UI`. `Credentialing Staff` and `Credentialing Reviewer` receive only Collaboration's own row-filtered grants (`Visible Spaces`, `Visible Members`, `Visible Items`, and conversation/file filters), while `Credentialing Applicant` and `Credentialing Committee` hold zero grants in Collaboration.
- `RosterRules` never inputs applicant contacts, and `CredentialingSpaceServerDriver` refuses seating any subject contact and refuses adding Credentialing records as `SpaceItem`s.
- Sealed sub-spaces (`review-panel`, `site-visit-team`, `oral-board`) keep peer reviewers separated from the parent `credential-application` space.
- `DefaultAgentRetrieval` is set to `'ExcludedEntirely'` on all four Credentialing space types (`metadata/space-types/.space-types.json`) until Collaboration supports audience-bounded retrieval.

### Unregistered `Community` server driver (fail-closed `ServerDriverClass`)

**Resolved upstream** (Collaboration `cee13eb`). `CommunitySpaceServerDriver` is registered and the shipped `community` space type names it in `ServerDriverClass`, so a write to a community space no longer fails closed for want of a driver. The driver adds no rule of its own (a driver may only narrow; self-serve join and listed reads would widen access and stay deferred with the community surface). Credentialing had no workaround here.

### Compile break against MemberJunction `next` (`InterpretRoutingAnswers`)

**Resolved upstream.** Collaboration `next` (`99c98a8`, MJ `6.3.0-edge.1`) passes `calibration` as the third argument to `InterpretRoutingAnswers` (`space-chat-decision-routing.ts:312`). The uncommitted local workaround is gone.

### Pre-release metadata push

Collaboration `0.1.0` does not yet ship a `*__Metadata_Sync.sql` migration, so linked development setups run `mj sync push --dir=metadata --ci` after `mj:migrate` to populate `SpaceType` (7 rows), `SpaceRoleType` (6 rows), `RowLevelSecurityFilter` (53 rows), `EntityPermission` (72 rows), and the `Collaboration` application record.

### Unordered 100-row cap when loading spaces breaks deep links when a user holds more than 100 spaces

**Resolved upstream** (Collaboration `fix/space-deep-link-beyond-loaded-page`, `0f0f677`, `9fc866c`). `CollaborationSectionComponent` now loads a deep-linked space (`?view=space&space=<id>`) by ID when it is not in the loaded page of spaces, instead of falling back to the first space. A user who holds more than 100 spaces opens the linked one.

### Global 2,000-row `SpaceMember` ceiling in `loadWriteContext` blocks writes once `System` owns 1,000 application spaces

**Resolved upstream** (Collaboration `fix/write-context-chain-seats`, `037fd99`). `loadWriteContext` (`packages/CoreEntitiesServer/src/load-graph.ts`) now walks the target space's chain first and loads only the caller's seats on that chain (`UserID = caller AND SpaceID IN (chain)`), keeping the `MaxRows: 2000` completeness guard. A write check no longer scales with how many spaces the caller holds across the host, so the system user owning thousands of application spaces no longer refuses every `Space` / `SpaceMember` write. The uncommitted local patch this section used to describe is gone; the fix is that commit, with its test.

---

## BizApps Forms

### Every anonymous public form link (`/f/:slug`) fails redemption against MemberJunction `next` (`MagicLinkInvite.ResourceTypeID = NULL`)

**Resolved upstream** (Forms `fix/resource-share-invite-resource-type`, `a016b03`). Forms now registers `MJ: Resource Types` rows for `MJ_BizApps_Forms: Form Distributions` (`2FF92271-9CDD-44EC-AB7C-EB30DB1BC6BC`) and `MJ_BizApps_Forms: Form Responses` (`D92D0E40-C616-414D-A7DE-7DA1E9558AC8`) in migration `V202611231200`, and `MagicLinkInviteMinter` refuses to mint a `resource-share` invite without a resolved `ResourceTypeID`, matching MJ's `ValidateInviteShape`. On the workspace database both rows exist and no resource-share invite has a NULL type. `CRD-41 - Intake` (anonymous `/f/:slug` intake) passes against it.

What broke, for the record: every anonymous `/f/:slug` and draft-resume link failed redemption on MJ `6.3.0-edge.1`, because MJ `37685d414ab` made `MagicLinkService.RedeemInvite` fail closed on a `resource-share` invite with no `ResourceTypeID`, and Forms minted every invite with that column NULL (no Resource Type rows existed for its entities).

### Requests (Forms)

#### 8. Dynamic prefill for intake and applicant forms

Today BizApps Forms supports static `FormQuestion.DefaultValue` defaults and resuming a respondent's own partial answers (`prefillFromResume` in `packages/Angular/src/lib/widget/core/resume-prefill.ts`), but has no mechanism for a host application to prefill questions on initial form load from caller or domain-entity context (for example, pre-populating a known Common `Person`'s name, email, or prior credential context when launching an eligibility intake or renewal-check form).

Requested: a supported prefill input/mapping mechanism (host-supplied or signed/server-resolved by distribution or recipient context, keyed by question ID or code) that populates initial values on load without overwriting answers a respondent has already edited or resumed.

#### 9. Per-recipient links for third-party references

Credentialing keeps third-party reference forms (references requested from named referees on an applicant's behalf) out of scope until BizApps Forms supports per-recipient distribution links (`plans/active/bizapps-layering-design.md` §7). Forms `1.0.0` public links share one `FormDistribution.PublicLinkToken` across all respondents, while `packages/CoreEntitiesServer/src/submission/scoped-response.ts` and `migrations/V202609091600__v0.12.x__Resume_Own_Response.sql` note planned `#137` (`FormDistributionRecipient` / per-person invitations).

Requested: ship per-recipient distribution links (`FormDistributionRecipient`) so Credentialing can mint and send an individual, non-transferable form link per named referee, carry the recipient/context metadata into the submitted `FormResponse` and `OnComplete` automation, and seal the link once submitted without exposing the applicant's application or other referees' responses.

---

## BizApps Referrals

### 10. Requested (Referrals): Match Credentialing's registry entity by exact name instead of first-match

**Resolved upstream** (Referrals `fix/credentialing-bridge-exact-entity`, `034b97e`). `OptionalCredentialingBridgeProvider` now looks up `MJ_BizApps_Credentialing: Accredited Credentials` by exact name, with a test that a decoy entity sorting earlier is not chosen. It previously took the first entity whose name started with `MJ_BizApps_Credentialing:` and contained `Credential`, which every Credentialing entity matches, so the result depended on alphabetical order.

**Who can read the registry.** The bridge reads `MJ_BizApps_Credentialing: Accredited Credentials` as the calling user. Credentialing grants Read to `Credentialing Staff` only, limited to the credentials of the staff member's own organizations' programs; `UI` holds no grant, so a Referrals user without that role gets a refused read and the bridge reports the credential as `Pending`. A host that wants its Referrals coordinators to verify through the bridge grants their role Read on the entity. The view (`vwCredentialRegistry`) returns every status as it is (`Active`, `Expired`, `Suspended`, `Revoked`), which the bridge already maps, and no longer carries `EvidenceURL`.

---

## What we would change in Credentialing once these land

| When dependency owners ship | Credentialing would |
|---|---|
| Committees Request 1 — **landed** (`ff75113`, `09ceb2a`) | not adopted: the dialog calls `Committees.CreateCommittee` from the browser, where Committees' own rule decides and does not admit Credentialing staff; Program Studio keeps its own "New committee" form over `Credentialing.CreateCommittee` |
| Committees Request 2 — **landed** (`9ef5f7b`) | done: `CreateCommittee` and `SetCommitteeMember` call the Committees operations and no longer write `Committees: Committees`, `Terms`, or `Memberships`; `CredentialingCommitteeAccess` admits Credentialing staff |
| Committees Request 3 — **landed** (`6468040`), not adopted | keep `Credentialing.GetCommittees`: Committees' roles key on Common relationships, which Credentialing staff do not have; adopt once a host can supply the membership test, then offer Committees' roster/meeting screens to staff |
| Committees Observation 5 — **landed** (`17aeab5`) | nothing left: Committees finds users bound via `User.LinkedEntityID` / `LinkedEntityRecordID` |
| Committees Observation 6 — **landed** (`04a8c17`) | nothing to change today (Credentialing writes no agenda item); an agenda item it creates later carries the application as `EntityID` / `RecordID` |
| Tasks Request 7 | mirror review assignments, information requests, and release items into BizApps Tasks and embed Tasks' assignee views |
| Forms `ResourceType` fix — **landed** (`a016b03`) | nothing left: the dev-database workaround row is no longer needed |
| Forms Request 8 | pass known person/subject context to prefill eligibility intake forms |
| Forms Request 9 | add named-referee reference collection backed by per-recipient Forms links |
| Referrals Request 10 — **landed** (`034b97e`) | nothing left: the registry entity is matched by exact name |
