---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
---

Applications and review teams are Collaboration spaces. `MJ_BizApps_Credentialing: Applications` and `MJ_BizApps_Credentialing: Review Teams` are IS-A subtypes of `MJ_BizApps_Collaboration: Spaces` (`codegen-schema-info.json`): each row shares its ID with a `__mj_BizAppsCollaboration.Space` row (`FK_Application_Space`, `FK_ReviewTeam_Space`) and inherits the Space fields (`Name`, `ClosedAt`, `SpaceTypeID`, `OwnerID`, `ParentID`, `InheritsMembership`, `OrganizationID`, …). `Application.ClosedAt` and `ReviewTeam.Name` move to the Space row. Migration `V202612150900` requires empty `Application` and `ReviewTeam` tables (run the dev wipe tool first); `V202612150901` and `V202612150902` carry its CodeGen output, including the related-name fields every entity with a foreign key to an application or a review team now gets. `@mj-biz-apps/credentialing-entities` gains the peer dependency `@mj-biz-apps/collaboration-entities`.
