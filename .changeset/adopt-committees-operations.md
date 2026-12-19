---
"@mj-biz-apps/credentialing-core": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
"@mj-biz-apps/credentialing-ng": patch
---

Credentialing uses BizApps Committees' own committee operations and dialog instead of writing Committees' entities itself. `Credentialing.CreateCommittee` and `Credentialing.SetCommitteeMember` keep their contracts and authorization, and call `Committees.CreateCommittee` / `Committees.SetCommitteeMember` in-process as the caller; Committees' `REFUSED` and `FORBIDDEN` results come back as Credentialing's. The server package registers `CredentialingCommitteeAccess`, a `CommitteeOrganizationAccess` subclass that lets staff of an accrediting organization act for its Common organization. A term Committees creates is named for the years it spans instead of `Current`. Program Studio's `New committee` embeds Committees' `committee-edit-dialog` fixed to the program's organization; the Credentialing new-committee form and `CommitteeRules` are removed. New peer dependencies: `@mj-biz-apps/committees-core` and `@mj-biz-apps/committees-core-entities-server` (server), `@mj-biz-apps/committees-ng` (Angular).
