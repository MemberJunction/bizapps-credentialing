---
"@mj-biz-apps/credentialing-actions": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
---

Add standing-based access and append-only guards for review data: `ReviewAccess` derives staff, applicant, reviewer, committee and signatory standing on an application from rows that name the caller; every review, decision, credential, trust and import table is written only inside the app's own operations; observations, messages, reactions, releases, clock pauses, stage and status changes, objections, mode changes, evaluation matches and the notification outbox are append-only; signed decisions, credential numbers and imported history are immutable; staff permissions on the new tables follow who writes each one; the external roles hold none. Import bundles are now built as typed objects after validation, and a subject type outside Person and Organization is reported.
