---
"@mj-biz-apps/credentialing-actions": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
---

A team-space reconcile also skips itself when a newer identical reconcile is already running and was claimed no earlier than it (`DurableSteps.IsSuperseded`, formerly `HasQueuedDuplicate`), and an organization walk asks again every 25 applications and stops once a newer walk has started. The dispatcher claims every ready step that fits in one pass, so identical reconciles enqueued together all started together: six membership saves on a large organization started twenty organization-wide walks that held every task slot for fourteen minutes.
