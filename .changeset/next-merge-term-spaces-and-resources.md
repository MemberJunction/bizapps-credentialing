---
"@mj-biz-apps/credentialing-actions": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-integration-tests": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
---

Run against the current `next` of MemberJunction and the BizApps it depends on.

- **Committee terms are spaces.** A Committees term is now a child Collaboration space of its committee, so its committee is `ParentID` (with `StartedAt` / `PlannedCloseAt` / `ClosedAt`) rather than `CommitteeID`. The review access guard, panel votes, notifications, the docket and people operations, and the review-link operation read a term's committee through `ParentID`.
- **Dependency ranges.** `mj-app.json` and the package manifests require the releases that carry what this app calls: BizApps Committees `>=7.3.0 <8.0.0`, Collaboration `>=7.2.0 <8.0.0`, Tasks `>=7.1.0 <8.0.0`, Common `>=7.1.0 <8.0.0` and Forms `>=7.1.0 <8.0.0`, on MemberJunction `6.3.0-edge.6` or later. `credentialing-core-entities-server` declares `@mj-biz-apps/collaboration-core`, which it imports. The integration tests declare `@mj-biz-apps/collaboration-entities`, which they now import.
- **Explorer resources.** The applicant home, applicant standards, review assignments and staff pipeline resources load through batched, provider-scoped reads, and the Pipeline shows organization-wide KPIs that the server reads instead of counting one page of rows.
- **Explorer reference reads.** The Credentialing Admin, Staff, Committee, Reviewer and Applicant roles get read-only access to `MJ: Search Scope Graphs`, `MJ: Conversation Types`, `MJ: Comment Types` and `MJ: Conversation Detail Source Types`, as MJ's own UI role has. Explorer's search and conversation engines read them for every signed-in user. Without them, search logged an error on every page and the assistant's composer offered no mentions.
- **Team meetings.** The site-visit and board team's Meetings tab passes `CanSeeTeamSide`, which Collaboration's meetings widget now requires before it shows a Private meeting. The tab is shown only to Team-band viewers, and its rows are read as the viewer.
- **Server.** `EngineNotifier` reads through the provider it configured the notification engine with, rather than a bare `RunView`.
- **Regenerated code.** Entity forms and validators were regenerated against the current CodeGen. `Application` and `Review Team` project the seven columns Collaboration 7.2 added to Space. The per-entity GraphQL read queries (`mjBizAppsCredentialing<Entity>` and `RunmjBizAppsCredentialing<Entity>…View`) are gone, as in MemberJunction's own schema: read through `GetEntityRecord` and `RunView`, which apply the same permissions, row filters and access audit.
- **Integration checks** follow the term-as-space schema (`cred-schema`, `cred-people`, the review world).
