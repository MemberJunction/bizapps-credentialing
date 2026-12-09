---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-integration-tests": minor
---

Phase 8 review fixes. Each drain-only sweep (submission dispatch, decision letters, notifications, AI review runs, evidence reading) now has a safety net. Besides the rows written before its switch marker, it takes a later row that is more than 10 minutes old, is still owed, and has no live durable step graph or Pending/InFlight work-queue message (`LiveWork`). That covers a step whose fast retries all failed within seconds, and a row that a server still on the old code wrote between the migration and its restart. The dispatch step retries twice, so the sweep has attempts left to spread out; the letter step retries four times. A dispatch step resumes its own claim only after the step's lease has expired, so a duplicate execution gets `Busy` and counts no attempt. The review-run and reading workers decide claim takeover and the final attempt from the row's own claim age and `Attempts`, not from the delivery count. The work-queue handlers are registered (`QueueHandlerGate`) only once the services they call exist, so a server that is not ready uses up no delivery attempts. `CredentialingCommitteeAccess` widens Committees' access rule only inside Credentialing's own in-process calls (`CredentialingCommitteeCalls`), and inside those calls it lets staff seat a person they invited from outside the organization (`MaySeatPerson`). Program Studio creates committees through `Credentialing.CreateCommittee` again. UUIDs are compared with `UUIDsEqual`.
