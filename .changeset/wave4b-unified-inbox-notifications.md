---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
---

Wave 4B Unified Inbox integration for BizApps Credentialing:

- Upgraded all 23 existing `MJ: User Notification Types` metadata records with Edge 10 Unified Inbox fields (`DefaultPriority`, `DefaultNeedsAction`, `CardDriverClass`, `WrapInBrandKit`, `AutoExpireDays`) across 10 action-needed types and 13 informational types while preserving existing IDs, icons, colors, and `DefaultEmail: false`.
- Enriched `EngineNotifier.Send` to forward Edge 10 fields (`priority`, `needsAction`, `resourceEntityName`, `sourceApplicationId`), hardened `EngineNotifier.Release()` for Wave 1 `Inbox.ListFeed` safety, and added server-side `ActionCompletedAt` stamping (`NotificationActionCompletion`, `EngineNotifier.StampActionCompleted`, and `Credentialing.AcknowledgeNotification`) wired into all high-stakes domain resolution paths.
- Added the L0 `CredentialingActionNotificationCardDriver`, L1 `CredentialingActionNotificationCardController`, and Angular `CredentialingActionNotificationCardComponent` with validated `CredentialingTarget` direct deep-linking and server-backed completion.
- Added `docs/NOTIFICATIONS.md` documenting all 23 notification types, completion hooks, card architecture, and security invariants.
