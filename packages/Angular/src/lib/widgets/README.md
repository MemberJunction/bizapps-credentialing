# Credentialing Compiled Dashboard Widgets

Standalone, `ChangeDetectionStrategy.OnPush` compiled Angular widgets registered under `BaseDashboardPart` for MemberJunction Explorer Home, Dashboards, Tray, Desktop Widget, and Companion surfaces.

## Module Layout

- `credentialing-widget-types.ts` — Strongly typed widget discovery metadata, settings, span, and bounded program context contracts.
- `credentialing-widget-schemas.ts` — JSON schemas for per-placement widget configuration (`programId`, `includeHistorical`, `maxItems`).
- `credentialing-widget-styles.ts` — Shared `--mj-*` token-only stylesheet ruleset.
- `credentialing-widget-helpers.ts` — Pure settings parsing and SQL-escaped `IN` filter helpers.
- `credentialing-widget-base.ts` — `BaseCredentialingWidgetComponent` (`BaseDashboardPart` + `CompiledWidgetComponentInstance`) handling batched `RunViews` simple projections, `CredentialingEngineBase.Instance` bounded reference context, stale-load sequence cancellation, and upward navigation/record-open intents.
- `credentialing-pipeline-summary-helpers.ts` & `credentialing-pipeline-summary-widget.component.ts` — `CredentialingPipelineSummaryWidgetComponent` (`mj-surface`, `mj-card`, `mj-metric`, `mj-stat-tile`, `mj-badge`).
- `credentialing-pending-reviews-helpers.ts` & `credentialing-pending-reviews-widget.component.ts` — `CredentialingPendingReviewsWidgetComponent` (`mj-surface`, `mj-card`, `mj-row`, `mj-badge`, `mj-icon`).
- `credentialing-my-applications-helpers.ts` & `credentialing-my-applications-widget.component.ts` — `CredentialingMyApplicationsWidgetComponent` (applicant application progress via `GetMySubjectsOperation`).
- `credentialing-active-programs-helpers.ts` & `credentialing-active-programs-widget.component.ts` — `CredentialingActiveProgramsWidgetComponent` (active programs, versions, and accrediting organizations via `CredentialingEngineBase`).
- `credentialing-missing-documents-helpers.ts` & `credentialing-missing-documents-widget.component.ts` — `CredentialingMissingDocumentsWidgetComponent` (missing and confirm-current required documents; batched `RunViews` for Staff and `GetMySubjectsOperation` + `GetDocumentLibraryOperation` fallback for Applicants).
