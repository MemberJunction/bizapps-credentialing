---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
---

Applications and review teams are Collaboration spaces. `MJ_BizApps_Credentialing: Applications` and `MJ_BizApps_Credentialing: Review Teams` are IS-A subtypes of `MJ_BizApps_Collaboration: Spaces` (`codegen-schema-info.json`): each row shares its ID with a `__mj_BizAppsCollaboration.Space` row (`FK_Application_Space`, `FK_ReviewTeam_Space`) and inherits the Space fields (`Name`, `ClosedAt`, `SpaceTypeID`, `OwnerID`, `ParentID`, `InheritsMembership`, `OrganizationID`, …). `Application.ClosedAt` and `ReviewTeam.Name` move to the Space row. Section 10 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` gives every existing application its Space row before it adds `FK_Application_Space`, so a host that already holds applications upgrades in place; at its next start the server enqueues the roster reconcile for each application space nobody is seated on (`ApplicationSpaceSeats`). Every entity with a foreign key to an application or a review team gets the related-name field CodeGen generates. `@mj-biz-apps/credentialing-entities` gains the peer dependency `@mj-biz-apps/collaboration-entities`.
