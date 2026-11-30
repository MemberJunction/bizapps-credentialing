# `@mj-biz-apps/credentialing-ng`

Client bootstrap and Angular UI package for **BizApps Credentialing**, loaded by MJ Explorer via the `LoadBizAppsCredentialingClient` startup export declared in [`mj-app.json`](../../mj-app.json).

## Architecture

- **`src/public-api.ts`** — Client bootstrap and tree-shaking anchors (`LoadBizAppsCredentialingClient`) registering `CredentialingApplication`, generated entity forms (`GeneratedFormsModule`), and all Explorer resource components.
- **`src/lib/application/`** — `CredentialingApplication` and `AreaNav`, which resolve the signed-in user's area navigation items (`Staff`, `Review`, `Applicant`) from `Standing`.
- **`src/lib/resources/`** — Explorer `BaseResourceComponent` wrappers (all 7 registered resources directly extend `BaseResourceComponent`, wrap templates in `<mj-page-layout>`, invoke `NotifyLoadComplete()`, and compose `AreaResourceGuard` / `ApplicantSubjectController`):
  - `CredentialingApplicantHomeResource` (`applicant-home.resource.ts`)
  - `CredentialingReviewHomeResource` (`review-home.resource.ts`)
  - `CredentialingPipelineResource` (`staff-pipeline.resource.ts`)
  - `CredentialingApplicantStandardsResource`, `CredentialingApplicantDocumentsResource`, `CredentialingProgramStudioResource`, `CredentialingOrganizationSetupResource`
- **`src/lib/applicant/` & `src/lib/staff/`** — Feature pages and widgets for My Applications, Standards Runner, Document Library, Review & Submit, Program Studio, Organization Setup, and Staff Pipeline.
- **`src/lib/shared/`** — `StandingService` and `SubjectContext`.
- **`src/lib/generated/`** — CodeGen-generated entity form components (never hand-edited).

## MJ UI Primitives Adoption

The three top-level area home and pipeline resources (`CredentialingApplicantHomeResource`, `CredentialingReviewHomeResource`, and `CredentialingPipelineResource`) compose standalone primitives from `@memberjunction/ui-primitives-core/angular` inside MJ Explorer's `<mj-page-layout>`, `<mj-page-header>`, and `<mj-page-body>` chrome:

- **Primitives rendered**: `<mj-surface>`, `<mj-card>`, `<mj-stat-tile>`, `<mj-badge>`, `<mj-row>`, and `<mj-icon>` (with `[mjSurfaceBody]`, `[mjCardHeader]`, `[mjCardBody]`, `[mjRowLeading]`, `[mjRowContent]`, and `[mjRowTrailing]` directives).
- **Frameless page wrappers**: Page-level hero and KPI containers set `Level="bare" Frameless Padding="none"` so primitives integrate without extra outer boxes or duplicate borders.
- **Design tokens & icons**: All component styles use semantic `--mj-*` CSS design tokens with `ChangeDetectionStrategy.OnPush` and Font Awesome 6 Free Solid (`fa-solid fa-*`) icons alongside built-in primitive SVG icons.
- **Lifecycle & routing**: `@RegisterClass(BaseResourceComponent, ...)`, `NotifyLoadComplete()`, URL query-param synchronization, and `NavigationService.OpenNavItemByName(...)` routing remain intact.

## Dependencies & Pinning

`packages/Angular/package.json` declares `@memberjunction/ui-primitives-core` and `@memberjunction/ng-dashboard-viewer` as `^6.3.0-edge.1` in `peerDependencies` (matching the rest of `@memberjunction/*` peers and `.github/scripts/check-dependency-model.mjs`), with `6.3.0-edge.1` entries in `devDependencies` for local builds without modifying `pnpm-lock.yaml`.

## Build & Test

```sh
pnpm --filter @mj-biz-apps/credentialing-ng run build
pnpm --filter @mj-biz-apps/credentialing-ng run test
```
