# One-Contract Wave S6: Credentialing Pluggable Compiled Angular Dashboard Widgets

- **Task / LeafSlice**: `3CACF38E-DF0A-4AE5-AF14-23CF288DC5CF` (`Slice 1: Credentialing pluggable compiled Angular dashboard widgets`)
- **Approved FactoryPlan**: `76143D9A-651B-40F4-8369-E09DFACE4A27` (v2)
- **Package**: `@mj-biz-apps/credentialing-ng` (`packages/Angular`)

## Overview

Delivers two standalone, `OnPush`, pluggable compiled Angular dashboard widgets registered with `@RegisterClass(BaseDashboardPart, ...)` and exported from `packages/Angular/src/public-api.ts` (retained via `LoadBizAppsCredentialingClient()`):

1. **`CredentialingPipelineSummaryWidgetComponent`** (`packages/Angular/src/lib/widgets/credentialing-pipeline-summary-widget.component.ts`):
   - Composes `<mj-surface Level="bare" Frameless Padding="none">`, `<mj-card>`, `<mj-metric>`, `<mj-stat-tile>`, `<mj-badge>`, `<mj-row>`, and `<mj-icon>` from `@memberjunction/ui-primitives-core/angular`.
   - Aggregates Credentialing application stage counts (`Draft`, `Submitted & review`, `Committee & sign-off`, `Decided & closed`, `Withdrawn`) using `RunView.FromMetadataProvider(...)` with `ResultType: 'simple'`, `SkipTotalRowCount: true`, explicit `Fields`, and `CredentialingEngineBase.Instance` bounded reference lookups.
2. **`CredentialingPendingReviewsWidgetComponent`** (`packages/Angular/src/lib/widgets/credentialing-pending-reviews-widget.component.ts`):
   - Composes `<mj-surface>`, `<mj-card>`, `<mj-row>`, `<mj-badge>`, and `<mj-icon>` from `@memberjunction/ui-primitives-core/angular`.
   - Queries pending review applications (`Submitted`, `Screening`, `In Review`, `Info Requested`, `Committee`, `Executive Sign-Off`) and referenced subjects via batched `IN` filters (`ResultType: 'simple'`, `SkipTotalRowCount: true`) with zero N+1 queries and emits upward `recordOpenRequested` / `NavigationRequested` intents.

## Verification

- `pnpm --filter @mj-biz-apps/credentialing-ng run build` (`ngc`)
- `pnpm --filter @mj-biz-apps/credentialing-ng run test` (`vitest run`, including `credentialing-pipeline-summary-widget.component.spec.ts`, `credentialing-pending-reviews-widget.component.spec.ts`, and `widgets-hygiene.spec.ts`)
- `node ./.github/scripts/check-dependency-model.mjs`
- `node ./.github/scripts/check-caret-pins.mjs`
