# BizApps Credentialing — Unified Inbox & Notifications (Wave 4B)

BizApps Credentialing integrates with the MemberJunction Edge 10 Unified Inbox (`NotificationEngine`) through a transactional outbox (`MJ_BizApps_Credentialing: Notification Logs`), an Edge 10-enriched server notifier (`EngineNotifier`), server-side `ActionCompletedAt` auto-completion hooks, and the `CredentialingActionNotificationCard` L0/L1/Angular custom card.

---

## Architecture Overview

1. **Transactional Outbox (`Notifications.Queue`)**:
   - Domain writes insert deduplicated outbox rows (`EventKey`) and publish a `credentialing.notifications` work-queue message in the **same database transaction**, guaranteeing notifications are owed if and only if the causing write commits.
   - See [NotificationCatalogue.ts](../packages/CoreEntitiesServer/src/notify/NotificationCatalogue.ts) and [Notifications.ts](../packages/CoreEntitiesServer/src/notify/Notifications.ts).
2. **Delivery & Edge 10 Forwarding (`EngineNotifier`)**:
   - `NotificationDeliveryHandler` (and the safety-net sweep `Notifications.Deliver`) claim each outbox row under an application lock and deliver through `EngineNotifier.Send(...)`, which routes exclusively through `NotificationEngine.Instance.SendNotification(...)`.
   - **Zero direct notification creation**: production code never creates `'MJ: User Notifications'` rows via `GetEntityObject` / `NewEntity` — all creation routes exclusively through `NotificationEngine.Instance.SendNotification(...)`. Server-side `ActionCompletedAt` updates query open rows via `RunView` (`ResultType: 'entity_object'`) and immediately invoke `Notifier.Release()` afterward to keep `UserInfoEngine` cache bounded.
   - `EngineNotifier.Send(...)` forwards Edge 10 Unified Inbox properties (`priority`, `needsAction`, `resourceEntityName`, `sourceApplicationId: "D72F9280-EAFE-4DB4-A80C-8E2092B89DD5"`) while preserving `CredentialingTarget` inside `resourceConfiguration`.
   - **Late-delivery race guard**: before delivering an action-needed outbox row, `Notifications.DeliverOne` checks `NotificationActionCompletion.IsCauseAlreadyResolved(...)`; if the underlying domain action already resolved before delivery, it delivers the record with `needsAction: false` so it never lands stuck in `Needs you`.
   - See [EngineNotifier.ts](../packages/Server/src/notifications/EngineNotifier.ts).
3. **Memory & Wave 1 `Inbox.ListFeed` Compatibility (`EngineNotifier.Release()`)**:
   - On server processes, `UserInfoEngine.Instance.AllNotifications` caches saved `MJ: User Notifications` rows in memory. `EngineNotifier.Release()` evicts only Credentialing rows (by `NotificationTypeID` under `Credentialing: `) from that in-memory array after each delivery page so backlog delivery stays bounded in memory.
   - **`Inbox.ListFeed` compatibility**: `Release()` never modifies database rows, never mutates `UserInfoEngine.Instance.NotificationTypes`, and never touches other applications' cached entries. Wave 1 `Inbox.ListFeed` queries `MJ: User Notifications` directly in SQL per user, so server-side cache eviction has zero impact on Unified Inbox feeds or real-time unread counts.

---

## Notification Types Catalog (All 23 Types)

All 23 `MJ: User Notification Types` records live in [`.credentialing-notification-types.json`](../metadata/user-notification-types/.credentialing-notification-types.json) (sync directory `user-notification-types` in [`metadata/.mj-sync.json`](../metadata/.mj-sync.json)) and are mirrored in TypeScript by [`CredentialingNotificationTypes.ts`](../packages/Core/src/notifications/CredentialingNotificationTypes.ts).

All 23 types keep `DefaultInApp: true`, `DefaultEmail: false` (host opt-in per Decision 7), `DefaultSMS: false`, `AllowUserPreference: true`, and `WrapInBrandKit: true`. Action-needed types use longer expiry windows (`AutoExpireDays: 180` for `Credential expiring`, `90` for the other 9 action-needed types) so unresolved items do not expire prematurely; the 13 informational types use `AutoExpireDays: 30`.

### 10 Action-Needed Types (`DefaultNeedsAction: true`, `CardDriverClass: "CredentialingActionNotificationCard"`)

| Type Name | Metadata ID | Trigger Event | Recipients | Default Priority | Channels (InApp / Email / SMS) | Icon & Color | Card Driver |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Credentialing: Agent run failed` | `E79E041E-68EE-406C-8EB4-FAA14B2E4E73` | AI review run fails or assistant reply cannot answer | Organization staff (review run) or requester (reply) | `High` | Yes / No / No | `fa-triangle-exclamation` `#B3261E` | `CredentialingActionNotificationCard` |
| `Credentialing: Condition overdue` | `EBE3ABDB-1F4B-463C-900B-AD14290794D3` | Daily sweep finds open decision condition past `DueOn` | Organization staff | `High` | Yes / No / No | `fa-calendar-xmark` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Condition not met` | `F2C81E49-9B31-4C4E-8F7A-6C4E120B79E2` | Follow-up resolution or denied committee monitoring decision marks condition `Not Met` | Organization staff | `High` | Yes / No / No | `fa-circle-exclamation` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Committee objection raised` | `290B5F60-A2B8-4579-9FBE-A50921C26DD0` | Committee member raises objection during passive approval window | Organization staff | `High` | Yes / No / No | `fa-gavel` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Panel vote` | `56131770-8431-4E91-9A48-71175ECF8B65` | Panel vote cannot open (empty roster) or certifies `Failed`/`Tied` | Organization staff | `High` | Yes / No / No | `fa-check-to-slot` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Info requested` | `BC4953AB-8BEA-418F-92B6-A70898C5A677` | Staff pause application clock to request additional information | Subject contacts | `Normal` | Yes / No / No | `fa-circle-question` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Review assigned` | `2A403A5B-21C6-4389-815B-A402DDB99E9E` | Staff assign reviewer to an application | Assigned reviewer | `Normal` | Yes / No / No | `fa-clipboard-check` `#264FAF` | `CredentialingActionNotificationCard` |
| `Credentialing: Message awaiting release` | `35B57506-1844-4779-BAF2-A94200AF6117` | Reviewer posts applicant-facing message held in release queue | Organization staff | `Normal` | Yes / No / No | `fa-hourglass-half` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Credential expiring` | `D78E429B-9848-40F6-9EA8-D8AD35B3C675` | Renewal sweep reaches configured lead time before credential expiry | Subject contacts | `Normal` | Yes / No / No | `fa-calendar-xmark` `#B26B00` | `CredentialingActionNotificationCard` |
| `Credentialing: Follow-up requested` | `D4B3B917-58E2-4A9E-9A4B-8D7612C1A3F1` | Staff start a Monitoring Report, Interim Report, or Substantive Change | Subject contacts | `Normal` | Yes / No / No | `fa-clipboard-list` `#264FAF` | `CredentialingActionNotificationCard` |

### 13 Informational Types (`DefaultNeedsAction: false`, Standard Card)

| Type Name | Metadata ID | Trigger Event | Recipients | Default Priority | Channels (InApp / Email / SMS) | Icon & Color | Card Driver |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Credentialing: Credential status changed` | `70E38C1A-1146-4DAE-8DA9-E737EA860045` | Credential suspended, revoked, or reinstated | Subject contacts & organization staff | `Normal` | Yes / No / No | `fa-id-badge` `#B3261E` | Standard |
| `Credentialing: Reviewer mentioned` | `87245181-4595-4A44-99D4-5A01069D0AEE` | Reviewer mentioned in internal discussion or observation | Mentioned reviewers | `Normal` | Yes / No / No | `fa-at` `#264FAF` | Standard |
| `Credentialing: Site visit changed` | `AA4F07B8-58C7-4273-8759-B0A413A2FA41` | Scheduled site visit updated or cancelled | Subject contacts & site-visit team | `Normal` | Yes / No / No | `fa-solid fa-calendar-day` `#B26B00` | Standard |
| `Credentialing: Application Submitted` | `1D92FBE7-822E-430E-BAFD-CB0B3CA80EFF` | Applicant submits an application | Organization staff | `Low` | Yes / No / No | `fa-file-circle-check` `#264FAF` | Standard |
| `Credentialing: Decision issued` | `82F1C596-6FED-4AB9-A539-1400E38A1AB7` | Decision signed or recorded | Subject contacts & organization staff | `Low` | Yes / No / No | `fa-gavel` `#264FAF` | Standard |
| `Credentialing: Cycle opened` | `7D48C679-B433-45B6-AE3E-BA5BA8DBF17D` | Credential renewal window opens | Subject contacts | `Low` | Yes / No / No | `fa-rotate` `#264FAF` | Standard |
| `Credentialing: Renewal created` | `9C7538D0-6ED6-468C-BA77-A685693167D1` | Renewal sweep creates renewal application | Organization staff | `Low` | Yes / No / No | `fa-file-circle-plus` `#264FAF` | Standard |
| `Credentialing: Applicant message posted` | `2E368D98-0225-4528-B8F9-AD0F6458C97B` | Applicant writes in conversation (`Staff` or `Everyone` channel) | Staff (+ assigned reviewers & committee on `Everyone`) | `Low` | Yes / No / No | `fa-comment` `#264FAF` | Standard |
| `Credentialing: Message for applicant` | `37C1EC17-F86C-47CD-B832-9488A31B4954` | Staff, committee, assistant, or released reviewer message posted to applicant | Subject contacts | `Low` | Yes / No / No | `fa-comment-dots` `#264FAF` | Standard |
| `Credentialing: Agent run completed` | `2FC3D92E-5445-4DC8-AE79-1539EC5D6CBD` | AI review run finishes | Organization staff | `Low` | Yes / No / No | `fa-robot` `#264FAF` | Standard |
| `Credentialing: Site visit scheduled` | `B3F74A3D-0A12-4B84-9FB3-CBFB8CDA60EF` | Site visit scheduled | Subject contacts & site-visit team | `Low` | Yes / No / No | `fa-calendar-check` `#264FAF` | Standard |
| `Credentialing: Team report released` | `EB706ECF-1183-4487-8B18-8359E13B1F64` | Review team report released to applicant | Subject contacts | `Low` | Yes / No / No | `fa-file-lines` `#264FAF` | Standard |
| `Credentialing: Response received` | `A055634D-E7B7-41CD-9E95-67D28BD99EAB` | Applicant submits response to team report | Organization staff | `Low` | Yes / No / No | `fa-reply` `#264FAF` | Standard |

---

## `ActionCompletedAt` Auto-Completion Hooks

Server-side completion is centralized in [`NotificationActionCompletion.ts`](../packages/CoreEntitiesServer/src/notify/NotificationActionCompletion.ts) and exposed via [`EngineNotifier.StampActionCompleted`](../packages/Server/src/notifications/EngineNotifier.ts). All completion calls run **post-commit** (outside the primary domain transaction), query `'MJ: User Notifications'` via `RunView` with `ResultType: 'entity_object'`, stamp `ActionCompletedAt`, and degrade gracefully on pre-Edge-10 schemas.

| Action-Needed Type | Server-Side Resolution Path(s) | Scope / Condition |
| :--- | :--- | :--- |
| `Credentialing: Review assigned` | [`CompleteAssignmentServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CompleteAssignmentServerOperation.ts), [`WithdrawAssignmentServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/WithdrawAssignmentServerOperation.ts), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Scoped to `ApplicationID` + reviewer `UserID` on assignment completion/withdrawal; all recipients on decision/close |
| `Credentialing: Info requested` | [`ResumeReviewServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ResumeReviewServerOperation.ts), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Scoped to `ApplicationID` |
| `Credentialing: Message awaiting release` | [`DecideReleaseServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/DecideReleaseServerOperation.ts), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Stamped on `DecideRelease` only when zero `ReleaseState = 'Held'` messages remain on the application |
| `Credentialing: Committee objection raised` | [`ResolveObjectionServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ResolveObjectionServerOperation.ts), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Stamped on `ResolveObjection` only when zero `Status = 'Open'` objections remain on the application |
| `Credentialing: Condition overdue` | [`WaiveConditionServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/WaiveConditionServerOperation.ts), [`ResolveFollowUpServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ResolveFollowUpServerOperation.ts) | Stamped on the issuing decision's `ApplicationID` only when zero overdue `Open` conditions remain on that decision |
| `Credentialing: Condition not met` | [`ChangeCredentialStandingServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ChangeCredentialStandingServerOperation.ts), [`ChangeCredentialStatusServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ChangeCredentialStatusServerOperation.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Stamps both the credential's `IssuingApplicationID` and every linked follow-up `MonitoringApplicationID` with `Not Met` conditions |
| `Credentialing: Follow-up requested` | [`SubmitApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/SubmitApplicationServerOperation.ts), [`ResolveFollowUpServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ResolveFollowUpServerOperation.ts), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Scoped to the follow-up `ApplicationID` |
| `Credentialing: Panel vote` | [`ClosePanelVoteServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ClosePanelVoteServerOperation.ts) (`Result === 'Passed'`), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts) (via `SignDecision` / `RecordDecision`), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Scoped to `ApplicationID` |
| `Credentialing: Agent run failed` | [`RequestReviewRunServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/RequestReviewRunServerOperation.ts), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts), [`CloseApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/CloseApplicationServerOperation.ts) | Scoped to `ApplicationID` |
| `Credentialing: Credential expiring` | [`SubmitApplicationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/SubmitApplicationServerOperation.ts) (renewal submission), [`SignAndIssue.ts`](../packages/CoreEntitiesServer/src/decisions/SignAndIssue.ts) (renewal/cycle close), [`ChangeCredentialStatusServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/ChangeCredentialStatusServerOperation.ts) (`Revoked`) | Scoped to `CredentialID` |
| Explicit user acknowledgement ("Mark done") | [`AcknowledgeNotificationServerOperation.ts`](../packages/CoreEntitiesServer/src/operations/AcknowledgeNotificationServerOperation.ts) (`Credentialing.AcknowledgeNotification`) | Strictly scoped to `ID = NotificationID AND UserID = currentUser.ID` and Credentialing notifications only |

---

## Custom Card: `CredentialingActionNotificationCard` (L0 / L1 / Angular)

- **L0 Driver (`@mj-biz-apps/credentialing-core`)**: [`CredentialingActionNotificationCardDriver.ts`](../packages/Core/src/notifications/CredentialingActionNotificationCardDriver.ts) implements the Edge 10 `BaseNotificationCardDriver` contract (`DriverKey = 'CredentialingActionNotificationCard'`, `CanRender`, `BuildCardModel`, `ResolveAction`, `RegisterCredentialingActionNotificationCardDriver`).
  - Parses `CredentialingTarget` via [`NotificationTarget.ts`](../packages/Core/src/notifications/NotificationTarget.ts), strictly validating `Screen` against the closed allowlist `NOTIFICATION_SCREENS` and every ID against UUID v4 format — eliminating open-redirect and injection vectors.
  - Emits a direct `NotificationNavigationIntent` (`Kind: 'app-nav'`, `ApplicationName: 'Credentialing'`, `NavItemLabel: target.Screen`, `QueryParams`) so Edge 10 Unified Inbox routes directly to the target screen with **zero redirect-tab flash** (while [`ApplicationRecordRedirectFormComponent`](../packages/Angular/src/lib/staff/pipeline/application-record-redirect.form.ts) remains registered as a fallback for Standard cards and pre-Edge-10 Explorer).
- **L1 DOM Controller (`@mj-biz-apps/credentialing-ng`)**: [`credentialing-action-notification-card.controller.ts`](../packages/Angular/src/lib/notifications/credentialing-action-notification-card.controller.ts) provides state management (`Busy`, `ErrorMessage`, `ResolvedBanner`), action execution, and an XSS-safe DOM renderer using strictly `document.createElement` and `textContent` (zero `innerHTML`).
- **Angular Card (`@mj-biz-apps/credentialing-ng`)**: [`credentialing-action-notification-card.component.ts`](../packages/Angular/src/lib/notifications/credentialing-action-notification-card.component.ts) implements the Edge 10 `BaseNotificationCardComponent` input/output contract (`Notification`, `ResolvedBanner`, `Busy`, `Navigate`, `MarkReadChange`, `MarkDone`, `ActionCompleted`), calls `AcknowledgeNotificationOperation` for server-side `ActionCompletedAt` stamping, and registers via `RegisterCredentialingActionNotificationCard()` during `LoadBizAppsCredentialingClient()`.

---

## Deduplication, Boundaries & Security Invariants

- **Outbox Deduplication**: Every catalogue event builds a deterministic `EventKey` containing the causing record ID and recipient user ID (e.g. `condition-overdue:<conditionId>:<utcDay>:<userId>`), preventing duplicate deliveries on retries while allowing legitimate recurrences.
- **No Actor Self-Notification & Conflict Filtering**: `Notifications.Queue` excludes `ActorUserID` from recipients and filters subject contacts out of `AssignedReviewers` and `CommitteeMembers` recipient sets.
- **Applicant Anonymity**: Applicant-facing titles and bodies name roles (`Staff`, `Committee`, `The assistant`), never individual reviewer or staff identities.
- **External vs. Internal Channel Boundary**: Magic-link invitations and external verification links remain outside `NotificationEngine`; `DefaultEmail: false` ensures hosts explicitly opt in before enabling notification emails (Decision 7).
- **Horizontal Authz on Card Acknowledgement**: `AcknowledgeNotificationServerOperation` enforces `UserID = currentUser.ID` in both SQL and in-memory checks and restricts mutations exclusively to Credentialing notifications.
