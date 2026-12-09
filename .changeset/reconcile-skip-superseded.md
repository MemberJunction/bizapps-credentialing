---
"@mj-biz-apps/credentialing-actions": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
---

Team-space reconciliation (`Credentialing: Reconcile Team Spaces`, `Credentialing: Reconcile Organization Team Spaces`) skips itself when a newer identical reconciliation is queued and not yet started. Every roster change enqueues one, and an organization reconcile walks every live application under its lock, so a busy organization queued hundreds of redundant runs that starved hook runs on the same dispatcher.
