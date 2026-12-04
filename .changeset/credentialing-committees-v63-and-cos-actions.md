---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-actions": minor
---

Fix `vwProgramVersions` in `migrations/V202611162007__v0.1.x__Programs_And_Standards.sql` to join `[__mj_BizAppsCommittees].[vwCommittees]` for BizApps Committees v6.3 C4 IsA compatibility (`Committee.Name` moved to `Collaboration.Space`), and bind `Get Records` and `Get Record` core read actions to the Chief of Staff `Credentialing & Accreditation` skill for RLS-enforced entity queries.
