---
"@mj-biz-apps/credentialing-ng": minor
---

The `Team spaces` nav item opens `CredentialingTeamSpacesResource`, a Credentialing resource that hosts Collaboration's section as a child tied to its tab, instead of naming Collaboration's `CollaborationSectionResource` directly. MJ's application-wiring contract (`app-wiring.AW4`) allows each DriverClass in one application only. The application metadata changes (`metadata/applications`), and `credentialing-ng` gains the peer dependency `@mj-biz-apps/collaboration-ng`.
