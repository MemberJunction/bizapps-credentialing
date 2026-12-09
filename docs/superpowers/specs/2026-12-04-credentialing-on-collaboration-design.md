# Credentialing on Collaboration — design

Date: 2026-12-04. Status: agreed in conversation; this document records it.

## Why

The CEO named BizApps Committees (`next`, v6.3 "C4") as the template for how a BizApp sits on the platform, and asked
that Credentialing study how Committees uses Collaboration, how it uses agents, and how it added to the Chief of Staff
agent's skills, and do the same. The decision was to do all of it: Credentialing rebuilt this way for real use, and the
showcase and proof that Committees ships.

## The programme (five projects, in this order)

1. **Credentialing on Collaboration (IsA)** — this document's detailed part, and the first plan.
2. **Inside the space** — Credentialing tabs, overview cards (including a staff-only Team-band card), header chips and
   actions, in-space assistant context (`BuildAgentContext`, space-type `PromptParts`).
3. **Chief of Staff "Credentialing" skill** — read-only (`Get Records` / `Get Record` only), so Sage sees exactly what
   the asking user can see; modelled on Committees' "Committees & Governance" skill.
4. **Cross-app pieces** — oral boards and site visits as `MJ_BizApps_Tasks: Meetings` (Meeting Links), as Committees
   does meetings. Voting stays through the existing voting add-on.
5. **Showcase and proof** — a showcase seed, live persona tests (staff, reviewer, applicant, outsider), a live AI test of
   the skill, a screenshot skill. The persona tests grow with each project.

Order rationale: everything sits on (1) — the skill's instructions name entities and fields, and the tabs read from the
space. The reseed (1) needs is built as the start of (5)'s seed.

## Decisions (the human partner's)

- **IsA, with a wipe.** An application *is* a Collaboration space (shared primary key), as Committees' Committee and
  Term are. All data in this database is test data, so it is wiped and re-seeded; there is no data migration.
- **Two bands (option B).** The applicant's contacts are in the application space's Shared band; staff work in the
  Team band.
- **The portal becomes a home (option B).** The applicant portal keeps a home ("My applications" with a "needs you"
  list, like Committees' Member Home) and Credentials; the applicant's per-application work moves into the space's
  Shared-band tabs (Standards — today's Submit, Documents, Report response, Decision, Chat). Moving those pages is
  project (2).

## Space model

| Space | Backing record | Type code | Members |
|---|---|---|---|
| Application space (root) | `Credentialing: Applications` row **is** the space | `credential-application` | staff (Team band); the subject's contacts (Shared band, `client-member`) |
| Review panel (sealed child) | none — derived, one per application, as today | `review-panel` | staff; every reviewer assigned to the application |
| Review team (sealed child of the panel) | `Credentialing: Review Teams` row **is** the space | `desk-review-team` (new), `site-visit-team`, `oral-board` by `Kind` | staff; the team's reviewers |

- The applicant never sees the panel or any team space: blind review holds. The subject's contacts stay refused in
  sealed spaces, as today.
- Desk Review teams (none of which has a space today) get one, nested under the panel — consistent with "each review
  team is a sealed child space".
- Staff's cross-application screens (Pipeline, Dashboard, Decisions, Program Studio) stay as they are — Credentialing's
  Command Center. Programs and Cycles do not become spaces.

## Project 1 in detail

### Goals

- `Application` and `ReviewTeam` become IsA subtypes of `MJ_BizApps_Collaboration: Spaces`; saving one creates or
  updates its space in the same save.
- Seats come from Credentialing's roster as today (`SyncSource = 'credentialing'`), plus Shared-band seats for the
  subject's contacts on the application space.
- The space anchors (`Space Anchors` rows tying spaces to applications and teams) go away for these two; the review
  panel stays a derived child space.
- A dev wipe tool and a reseed (`seed:dev`, `seed:users`) rebuild the world; CRD-00 … CRD-43 pass on it.

### Non-goals (later projects)

Tabs, cards, the portal move (2); the skill (3); meetings (4); showcase seed content, persona tests, screenshots (5).

### Anti-goals

- The applicant (or any subject contact) able to see a review panel, a team space, a Team-band item or a reviewer's
  identity.
- A Credentialing write that leaves an application without its space, or a space whose type disagrees with the record.
- Any change to dependency schemas (Collaboration, Tasks, Committees, Common) — Credentialing ships rows and code only.

### Constraints

- Columns that collide with Space are dropped and served by the parent: `Application.ClosedAt` → `Space.ClosedAt`;
  `ReviewTeam.Name` → `Space.Name`. The generated `ClosedAt` / `Name` properties keep their names through IsA.
- Space requires `Name` (from subject and program, as `spaceNameFor` builds it today), `SpaceTypeID`, `OwnerID` (the
  system user), `InheritsMembership = 0`.
- Migration layout and rules per MJ `migrations/CLAUDE.md`: hand DDL, 50 blank lines, CodeGen banner, appended CodeGen
  output; the migration refuses to run while `Application` or `ReviewTeam` has rows (as Committees' does).
- IsA is declared in `codegen-schema-info.json` and wired with `additionalSchemaInfo` in `mj.config.cjs`.

### Write boundary (from plan review, council mgbyij r1)

Collaboration treats a save of an IsA subtype as a space write: `SpaceEntityServer` asks for an owner seat and 'Configure
Spaces' even when only subtype columns change, 'Close and Reopen Spaces' for a status or `ClosedAt` change, 'Administer
Spaces' and caller ownership for a root, and refuses a space created closed. Applicants and staff hold none of these on
an application. So:

- **The Space row of an Application or Review Team is saved as the system user.** Credentialing already allows these
  writes only inside its own operations (`OperationWrite`), which authorize the caller; row permissions are not the gate.
  The system user owns the spaces (`OwnerID`), holds an owner seat on each, and holds Developer, which carries all four
  authorizations. `SpaceParentAsSystem` swaps only the Space parent's user: the Application or Review Team row itself
  still saves as the acting user, through its own validation, permissions and row filters. So MJ Record Changes on
  Applications and Review Teams keep the acting user, and Record Changes on `MJ_BizApps_Collaboration: Spaces` show the
  system user. Who acted also stays in Credentialing's own actor columns (`SubmittedByUserID`, `WithdrawnByUserID`,
  `ClosedByUserID`, stage changes). *(Builder's call, for the human partner to check.)*
- **A space is created open and closed in a second save** (the importer's historical, already-closed applications).
- **Credentialing's space types name their subtype** (`SpaceExtensionEntity`: Applications on `credential-application`,
  Review Teams on the three team types). Collaboration requires it: a subtype saved under a type that names none is
  refused (`refuseSubtypePairing`).
- **Seat-based reads (the human partner's decision, plan review round 2: "the CEO said IsA").** Collaboration requires
  every role that reads a subtype to read it through the same row filter as Spaces, `Collaboration: Visible Spaces`
  (`subtype-rules.ts:33-42`). So Credentialing Applicant and Credentialing Staff read Applications, and Staff read
  Review Teams, through `Visible Spaces`, replacing `Applicant Rows By Subject` / `Staff Rows By Subject` on those two
  entities (child entities keep their subject filters). Access therefore follows seats: staff of the accrediting
  organization hold a Team-band seat on every application of it from creation (Draft included) and after it closes;
  the subject's contacts hold `client-member`; Credentialing Applicant also reads Spaces through `Visible Spaces`, and
  a contact's user holds `Space Participant` for the other Collaboration entities.
- **Accepted cost — access follows the reconcile.** Today staff and applicant access changes the moment the membership or
  contact row changes. Under IsA it changes when the reconcile writes the seat: per application within seconds (a durable
  step enqueued on creation, contact and assignment changes), and for a staff membership change across a whole
  organization by the organization walk (measured 13–14 minutes over ~3,900 applications in CRD-37; it starts the
  moment the membership changes). A removed staff member keeps read access to that organization's applications until
  the walk finishes. The human partner chose IsA knowing this. Two things bound it: the first reader seats (organization
  staff and the subject's contacts) are written in the record's creating transaction, so a new application is readable
  at commit; and the nightly `Credentialing: Repair Team Spaces` walk covers every application (historical, Draft, closed
  and withdrawn included), so a failed reconcile is repaired within a day. Seat changes apply to closed applications
  too, since reads follow seats.
- **Collaboration-originated edits of these spaces are refused.** A save of an application or team space from
  Collaboration's own UI is handed by MJ to the Application / Review Team record, which only Credentialing's operations
  write; Credentialing changes its own spaces (name, close) through its records, as the system user.

### Approaches considered

- **IsA (chosen).** The Committees template; one record is both the application and its space; no anchor lookups.
- **Keep anchors, add the second band.** Smaller, no wipe, but it is not the template and keeps two records per
  application in step forever.
- **IsA for Application only, teams stay anchored.** Halves the schema work but leaves two space models side by side.

### Left to the builder

Exact role for the subject's lead contact (proposed: all contacts `client-member`); whether seat writes move onto
Collaboration's `SyncSeats` helper or stay on Credentialing's writer (proposed: stay — it already carries the locking,
supersession and roster rules; only the role set widens).
