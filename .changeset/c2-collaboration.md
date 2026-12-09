---
"@mj-biz-apps/credentialing-actions": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-ng": minor
---

Integrate BizApps Collaboration team spaces (`credential-application`, `review-panel`, `site-visit-team`, `oral-board`): ship the space types, `CredentialingSpaceServerDriver` (blocking manual space/seat changes, subject contacts, and Credentialing space items), desired-state roster reconciliation (`CollaborationSync`, `RosterRules`, durable Entity Action triggers, and the nightly `Credentialing: Repair Team Spaces` Record Process), row-filtered Collaboration grants for `Credentialing Staff` and `Credentialing Reviewer`, the `GetTeamSpaces` operation, **Open team space** navigation from Pipeline and Review Workspace into Credentialing's `Team spaces` view, and the `CredentialingSpaceUIDriver` **Application** tab.
