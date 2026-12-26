# Linked Development Instance (MJ 6.2.2)

This document records the verified local development setup joining MemberJunction
(`mj`), the BizApps dependency apps (`bizapps-common`, `bizapps-tasks`,
`bizapps-committees`, `bizapps-collaboration`, `bizapps-forms`, `bizapps-voting`, `bizapps-sonar`), and `bizapps-credentialing` in one linked pnpm workspace.

## Directory Layout & Sibling Versions

All repositories live as siblings inside a single workspace parent directory
(which is **not** a git repository):

| Directory | Repository | Branch / Tag | `mj-app.json` Version | Role in Workspace |
|---|---|---|---|---|
| `mj/` | `MemberJunction/MJ` | branch `next` (`9bcf9b13aed`) | — | Core MJ framework, CLI, MJAPI, MJExplorer (`6.3.0-edge.1`) |
| `bizapps-common/` | `MemberJunction/bizapps-common` | tag `v5.66.0` | `5.66.0` | Dependency app (`__mj_BizAppsCommon`). Its `next` branch was `5.65.0`, so tag `v5.66.0` is checked out to match the `@mj-biz-apps/common-entities@5.66.0` anchor. |
| `bizapps-tasks/` | `MemberJunction/bizapps-tasks` | branch `next` | `1.13.0` | Dependency app (`__mj_BizAppsTasks`) |
| `bizapps-committees/` | `MemberJunction/bizapps-committees` | branch `next` | `1.5.0` | Dependency app (`__mj_BizAppsCommittees`, manifest name `mj-committees`) |
| `bizapps-collaboration/` | `MemberJunction/bizapps-collaboration` | branch `next` (`d189790`) | `0.1.0` | Dependency app (`__mj_BizAppsCollaboration`, manifest name `mj-bizapps-collaboration`; see Task 12 notes below for local MJ-`next` compile patch) |
| `bizapps-forms/` | `MemberJunction/bizapps-forms` | branch `next` (`a25875b3`) | `1.0.0` | Dependency app (`__mj_BizAppsForms`, manifest name `mj-bizapps-forms`) |
| `bizapps-voting/` | `MemberJunction/bizapps-voting` | tag `v7.0.0` | `7.0.0` | Dependency app (`__mj_BizAppsVoting`, manifest name `mj-bizapps-voting`) |
| `bizapps-sonar/` | `MemberJunction/bizapps-sonar` | tag `v7.1.0` | `7.1.0` | Dependency app (`__mj_BizAppsSonar`, manifest name `mj-bizapps-sonar`) |
| `bizapps-credentialing/` | `MemberJunction/bizapps-credentialing` | branch `feature/c4-forms-intake` | `0.0.0` | Product app (`__mj_BizAppsCredentialing`) |

Workspace linking & build notes:
- `node mj/packages/MJCLI/bin/run.js dev workspace` generates `pnpm-workspace.yaml`,
  `.npmrc`, `package.json`, and `.mj-dev-workspace.json` at the workspace parent and
  removes members' standalone `node_modules`. Installs run **only at the workspace
  parent** (`corepack pnpm install`).
- **Step 2 failure 1 — `ERR_INTERNAL_ASSERTION` on `https-proxy-agent` (`parent build rc=1` and `doctor rc=1`):**
  `mj dev workspace`'s `DeriveLockfilePins` (`mj/packages/MJCLI/src/lib/dev-workspace/lockfile.ts`)
  pins direct importer dependencies and `@types/*`, leaving transitive-only packages
  unpinned. Under Node `v24.15.0`, pnpm floated transitive `@typespec/ts-http-runtime`
  to `0.3.10`, which pulled ESM-only `https-proxy-agent@9.1.0`; `@oclif/core@3.27.0`
  (invoked by `@memberjunction/cli#build` `oclif manifest` in `ws-build.log` and by
  `dev workspace doctor` `findCommand` in `ws-doctor.log`) triggered CJS `proxyPolicy.js`
  to `require()` `https-proxy-agent@9.1.0` and threw
  `ERR_INTERNAL_ASSERTION: Unexpected module status 0. Cannot require() ES Module .../https-proxy-agent@9.1.0/.../index.js`.
  **Fix:** in parent `pnpm-workspace.yaml` `overrides:`, pin `@typespec/ts-http-runtime`
  and its `@azure/*` siblings to `mj/pnpm-lock.yaml`'s versions:
  `'@typespec/ts-http-runtime': '0.3.3'` (which keeps `https-proxy-agent` on `7.0.6`),
  `'@azure-rest/ai-inference': '1.0.0-beta.6'`, `'@azure-rest/core-client': '2.5.1'`,
  `'@azure/abort-controller': '2.1.2'`, `'@azure/communication-call-automation': '1.6.0'`,
  `'@azure/core-auth': '1.10.1'`, `'@azure/core-client': '1.10.1'`,
  `'@azure/core-http-compat': '2.3.2'`, `'@azure/core-rest-pipeline': '1.22.2'`,
  `'@azure/core-tracing': '1.3.1'`, `'@azure/core-util': '1.13.1'`,
  `'@azure/identity': '4.13.1'`, `'@azure/keyvault-secrets': '4.10.0'`,
  `'@azure/logger': '1.3.0'`.
- **Step 2 failure 2 — `@mj-biz-apps/tasks-ng` build ordering (`ws-build2.log`):**
  `bizapps-tasks/packages/Angular/package.json` declares `"@mj-biz-apps/common-entities": "5.63.0"`
  instead of `workspace:*` (`bizapps-common/` provides `5.66.0`), so `pnpm -r` does
  not guarantee `bizapps-common` builds before `bizapps-tasks` on an unbuilt tree,
  failing `tasks-ng` with `TS2307: Cannot find module '@mj-biz-apps/common-entities'`.
  **Fix:** build `bizapps-common` first (`corepack pnpm --filter "@mj-biz-apps/common-*" run build`)
  before running `corepack pnpm run build` at the workspace parent.
- **Angular version in `MJExplorer` (`21.1.3` -> fixed to `21.2.22`):**
  `AssembleParentOverrides` (`mj/packages/MJCLI/src/lib/dev-workspace/build.ts`) layers
  `lockfilePins < memberOverrides`. Although lockfile pin derivation selected `21.2.22`,
  `bizapps-committees/package.json` `pnpm.overrides` pinned 12 Angular packages
  (`@angular/{animations,cli,common,compiler,compiler-cli,core,forms,localize,platform-browser,platform-browser-dynamic,router,service-worker}`)
  to `21.1.3`, and `mj/package.json` `pnpm.overrides` did not declare those 12 keys —
  so `bizapps-committees` superseded the `21.2.22` pins in parent `pnpm-workspace.yaml`
  and `pnpm-lock.yaml`, causing `MJExplorer/node_modules/@angular/core` to install and
  build at `21.1.3` alongside `@angular/elements@21.2.22` and `@angular/build@21.2.23`.
  That is **wrong** for MJ 6.2.2: `mj/packages/MJExplorer/package.json` pins
  `@angular/core: 21.2.22` and MJ 6.2.2 Angular packages (`@memberjunction/ng-*`)
  require `^21.2.22`.
  **Fix:** change those 12 `'21.1.3'` overrides in parent `pnpm-workspace.yaml` to
  `'21.2.22'`, run `corepack pnpm install && corepack pnpm prune` at the workspace
  parent, verify `dev workspace doctor` reports `@angular/core@21.2.22`,
  `@angular/common@21.2.22`, `@angular/compiler@21.2.22` as single-copy, and rebuild.
- **Durability across `mj dev workspace --force`:** **Neither override fix survives
  `mj dev workspace --force`**, because `--force` overwrites parent `pnpm-workspace.yaml`
  from member manifests/lockfiles (keeping a `.bak`). After any `dev workspace --force`
  run, re-apply both override sets (`@typespec/ts-http-runtime` + `@azure/*` pins and
  the 12 Angular `21.2.22` overrides) to parent `pnpm-workspace.yaml` and run
  `corepack pnpm install && corepack pnpm prune` at the workspace parent.
- **Updating this repo's own `pnpm-lock.yaml` while linked:** the parent lockfile is the
  workspace's and never replaces a member's (`mj/guides/OPEN_APP_WORKSPACE_LINKING_SPEC.md`
  §2). After changing any `package.json` here, run `corepack pnpm install` at the workspace
  parent (that is the install), then, from `bizapps-credentialing/`,
  `corepack pnpm install --lockfile-only` — the same command `ci/merge_main_and_update_lock.mjs`
  and `version:ci` use. It resolves against this repo's own `pnpm-workspace.yaml` and writes
  only `pnpm-lock.yaml`: no entry under `bizapps-credentialing/node_modules` or
  `packages/*/node_modules` changed (mtimes checked), and `dev workspace doctor` still passes.
  `corepack pnpm install --lockfile-only --frozen-lockfile` exits 0 when the lockfile matches
  the manifests, which is what CI's `pnpm install --frozen-lockfile` requires.
- `node mj/packages/MJCLI/bin/run.js dev workspace doctor` verifies 0 failures and
  single-copy `@angular/core@21.2.22`, `@angular/common@21.2.22`, `@angular/compiler@21.2.22`,
  `rxjs@7.8.2`, `zone.js@0.16.0`.

## Database, Ports & Routes

| Setting | Value | Notes |
|---|---|---|
| SQL Server | `localhost,1433` (`mj-sqlserver` container) | Local dev SQL auth (`sa`) |
| Database | `MJ_6_2_2_CLEAN_credentialing` | Dedicated clean database for this app only |
| MJAPI port | `4050` (`GRAPHQL_PORT=4050`) | Configured in `mj/.env` and symlinked at `mj/packages/MJAPI/.env` |
| MJExplorer port | `4251` (`ng serve --port 4251`) | Configured in `mj/packages/MJExplorer/package.json` and `environments/environment*.ts` |
| Route base path | `/` (`MJAPI_BASE_PATH` unset) | Core HTTP routes mount at root (`mj/packages/MJServer/src/apiRoot.ts`) |
| Local dev auth | `MJ_DEV_AUTH_ENABLED=true` | Exposes `GET /auth/dev-users` and `POST /auth/dev-login` on localhost only (`mj/packages/MJServer/src/auth/localDevAuth.ts`) |

### Local Dev User Resolution & Seeding

`ResolveLocalDevUser` (`mj/packages/MJServer/src/auth/localDevAuth.ts`) selects
the user matching (1) requested `email` in the `POST /auth/dev-login` body,
`MJ_DEV_AUTH_DEFAULT_EMAIL`, or `configInfo.devAuth.defaultEmail`, then
(2) `admin@memberjunction.org`, (3) the first active user holding `Developer`,
(4) the first active `Owner` user, or (5) the first active non-System user.

A clean database migrated with `mj migrate` + `mj sync push` contains only
`System` (`not.set@nowhere.com`) and `Anonymous` (`anonymous@magic-link.local`).
Provision the local dev `Owner` user (`admin@memberjunction.org`, `Type = 'Owner'`,
roles `Developer`, `Integration`, and `UI`) via MJ entity objects using the
idempotent repo script before signing in:

```sh
corepack pnpm run dev:owner
```

(`scripts/dev/ensure-dev-owner.mjs` reads `.env` in `bizapps-credentialing/` and
uses `Metadata.GetEntityObject('MJ: Users' / 'MJ: User Roles' / 'MJ: User Applications')`;
when `Credentialing` exists in `__mj.Application`, it also ensures the
`MJ: User Applications` row.)

### Magic-Link & Dynamic Package Wiring (`mj/` local only — never commit)

- `mj/mj.config.cjs`:
  - `magicLink.enabled: true`, `explorerUrl: 'http://localhost:4251'`,
    `inviteIssuerRoleNames: ['Credentialing Staff']`,
    `grantableRoleNames: ['Credentialing Applicant', 'Credentialing Reviewer', 'Credentialing Committee']`.
    MJAPI boots cleanly even before those Credentialing roles exist because `MagicLinkService` enforces those lists per request rather than at startup.
  - `MJ_MAGIC_LINK_PRIVATE_KEY` must be set in `mj/.env`: a 2048-bit RSA private key, PEM or
    base64 of the PEM (`MagicLinkKeyManager.normalizePem`,
    `mj/packages/MJServer/src/auth/magicLink/MagicLinkKeys.ts`). The same key signs dev-login tokens
    (`localDevAuth.ts` initializes the same manager). **Left empty, MJAPI generates a new key at every
    start**, so every dev-login token and magic-link session dies on each MJAPI restart (Explorer then
    gets HTTP 401 on every call and stalls on "Taking longer than expected"). Measured during the
    B1 verification: the variable was present but empty on this instance, and the token's `kid`
    changed at every restart; after setting it, a token minted before a restart still answered
    `CurrentUser` after it. Generate it without printing it — see "Rebuild from nothing", step 9.
  - `dynamicPackages.server` registers `@mj-biz-apps/common-server` (`LoadBizAppsCommonServer`), `@mj-biz-apps/tasks-server` (`LoadBizAppsTasksServer`), `@mj-biz-apps/committees-server` (`LoadCommitteesServer`), `@mj-biz-apps/collaboration-server` (`LoadBizAppsCollaborationServer`), `@mj-biz-apps/forms-server` (`LoadBizAppsFormsServer`), `@mj-biz-apps/voting-server` (`LoadBizAppsVotingServer`), `@mj-biz-apps/sonar-server` (`LoadSonarServer`), and `@mj-biz-apps/credentialing-server` (`LoadBizAppsCredentialingServer`).
  - `dynamicPackages.client` registers `@mj-biz-apps/common-ng`, `@mj-biz-apps/tasks-ng`, `@mj-biz-apps/committees-ng`, `@mj-biz-apps/collaboration-ng`, `@mj-biz-apps/forms-ng`, `@mj-biz-apps/voting-ng`, `@mj-biz-apps/sonar-ng`, and `@mj-biz-apps/credentialing-ng` (`Enabled: true`).
- `mj/packages/MJAPI/package.json` and `mj/packages/MJExplorer/package.json` list
  those server/client packages at their sibling versions (`5.66.0`, `1.13.0`,
  `1.5.0`, `0.1.0`, `1.0.0`, `7.0.0`, `7.1.0`, `0.0.0`), plus any transitive workspace packages added by `mj:manifest:api`
  and `mj:manifest:explorer`. Run `corepack pnpm install` at the workspace parent after manifest regeneration.
- Client bootstrap in MJ 6.2.2 writes `OPEN_APP_CLIENT_MODULES` directly into
  `mj/packages/MJExplorer/src/app/generated/class-registrations-manifest.ts`
  via `--open-app-client-bootstrap` (`mj:manifest:explorer`). There is no
  `open-app-bootstrap.generated.ts` file in MJ 6.2.2.
- `mj_api`'s `start` script runs `-r dotenv/config` inside `mj/packages/MJAPI/`, so
  symlink `mj/packages/MJAPI/.env -> ../../.env` (gitignored by `mj/.gitignore`).

## Per-Command Working Directory & `.env`

| Command | Working Directory | `.env` Read | Verified Notes |
|---|---|---|---|
| `corepack pnpm mj migrate` / `codegen` / `sync push` (core) | `mj/` | `mj/.env` | Core schema (`__mj`) and core metadata |
| `corepack pnpm run start:api` | `mj/` (Turbo executes in `mj/packages/MJAPI/`) | `mj/packages/MJAPI/.env` | Symlinked to `mj/.env`; `GRAPHQL_PORT=4050` |
| `corepack pnpm run start:explorer` | `mj/` | — | Serves on port `4251`, targets MJAPI `4050` |
| Dependency `corepack pnpm run mj:migrate` | Each sibling repo root (`bizapps-common/`, `bizapps-tasks/`, `bizapps-committees/`, `bizapps-collaboration/`, `bizapps-forms/`, `bizapps-voting/`, `bizapps-sonar/`) | `.env` at each sibling repo root | Leaf-first order (`common` -> `tasks` -> `committees`/`collaboration`/`forms`/`voting`/`sonar`); **Attempt A worked** (see below); `bizapps-collaboration` and `bizapps-forms` also run `corepack pnpm exec mj sync push --dir=metadata --ci` |
| App `corepack pnpm run mj:migrate` | `bizapps-credentialing/` | `bizapps-credentialing/.env` | Creates `__mj_BizAppsCredentialing` and inserts `__mj.SchemaInfo` |
| App `corepack pnpm run mj:codegen` | `bizapps-credentialing/` | `bizapps-credentialing/.env` | Resolves `bizapps-credentialing/mj.config.cjs` + `.env` |
| App `corepack pnpm exec mj sync push --dir=metadata --ci` | `bizapps-credentialing/` | `bizapps-credentialing/.env` | Then `corepack pnpm run metadata:strip-sync` (removes the `sync` blocks the push wrote; see "Rebuild from nothing", step 5) |

## Dependency App Database Setup (Attempt A)

**Attempt A succeeded directly; Attempt B (`mj app install`) was not needed.**
With `.env` at each sibling repo root pointing to `MJ_6_2_2_CLEAN_credentialing`,
running `corepack pnpm run mj:migrate` leaf-first in `bizapps-common/`, then
`bizapps-tasks/`, then `bizapps-committees/`, then `bizapps-collaboration/` (plus `corepack pnpm exec mj sync push --dir=metadata --ci` in `bizapps-collaboration/`, which is pre-release `0.1.0` and does not yet ship a `Metadata_Sync` migration), then `bizapps-forms/` (plus `mj sync push --dir=metadata --ci` to populate `Forms Automation Service` / `Forms Automation Runner` and post-1.0 metadata) executed all migrations and metadata refresh:
- `__mj_BizAppsCommon`: 31 tables, 30 entities, Application `Common` (plus legacy bucket `__mj_BizAppsCommon`)
- `__mj_BizAppsTasks`: 22 tables, 21 entities, Application `Tasks`
- `__mj_BizAppsCommittees`: 17 tables, 16 entities, Application `Committee Management`
- `__mj_BizAppsCollaboration`: 14 tables, 13 entities, Application `Collaboration`, 7 `SpaceType` rows
- `__mj_BizAppsForms`: 18 tables, 17 entities, `Forms Automation Service` user holding `Forms Automation Runner` role

### Adding `bizapps-collaboration` (Phase 2, Task 12)

1. Cloned `https://github.com/MemberJunction/bizapps-collaboration` (`next` at `d189790`) to `../bizapps-collaboration`.
2. Re-ran `node mj/packages/MJCLI/bin/run.js dev workspace --force --no-install --dir /Users/arieglazier/repos/mj-work`, re-applied the `@typespec/ts-http-runtime` / `@azure/*` pins and the 12 Angular `21.2.22` overrides to parent `pnpm-workspace.yaml` (since `bizapps-committees`'s overrides revert Angular to `21.1.3`), and ran `corepack pnpm install && corepack pnpm prune` at the workspace parent. `dev workspace doctor` reported `11 passed, 0 failed` (18 client packages linked, single-copy Angular `21.2.22`).
3. Registered `@mj-biz-apps/collaboration-server` (`LoadBizAppsCollaborationServer`, `AppName: 'mj-bizapps-collaboration'`) in `mj/mj.config.cjs` `dynamicPackages.server` and `@mj-biz-apps/collaboration-ng` in `dynamicPackages.client`, added the `0.1.0` Collaboration packages to `mj/packages/MJAPI/package.json` and `mj/packages/MJExplorer/package.json` (local-only, never committed to MJ), and regenerated manifests (`mj:manifest:api`: 404 classes / 17 packages; `mj:manifest:explorer`: 286 classes / 11 packages, 5 Open App client packages wired).
4. **Local compile patch (never committed to Collaboration):** Collaboration `next` (`d189790`, targeting MJ `6.2.1`) failed to compile `@mj-biz-apps/collaboration-core-entities-server` against MJ `next` (`9bcf9b13aed`, `6.3.0-edge.1`) at `packages/CoreEntitiesServer/src/space-chat-decision-routing.ts:296` because `InterpretRoutingAnswers` in `@memberjunction/ai-core-plus` gained a required third parameter (`calibration: PlattCalibration | null | undefined`). Passing `null` locally (documented by MJ as uncalibrated / conservative) allowed `corepack pnpm --filter "@mj-biz-apps/collaboration-*" --workspace-concurrency=1 run build` (all 13 packages) and `corepack pnpm run build:api` (`229/229`) to succeed.
5. Placed `.env` (gitignored) in `../bizapps-collaboration` pointing to `MJ_6_2_2_CLEAN_credentialing`, ran `corepack pnpm run mj:migrate` (`4 applied`, metadata refreshed for `__mj_BizAppsCollaboration`), then ran `corepack pnpm exec mj sync push --dir=metadata --ci` (`282 created, 28 updated, 27 unchanged, 0 errors`), followed by `git -C ../bizapps-collaboration checkout -- metadata/` to discard the local `sync` blocks written by the push.
6. Restarted servers (`/Users/arieglazier/repos/mj-work/servers.sh restart all`): `logs/mjapi.log` confirmed `Loaded Open App server package: @mj-biz-apps/collaboration-server (ran LoadBizAppsCollaborationServer)`, `+15 resolver paths`, and `CollaborationEngineBase`; MJExplorer compiled and served on `4251`.

### Adding `bizapps-forms` (Phase 4, Task 28)

1. Cloned `https://github.com/MemberJunction/bizapps-forms` (`next` at `a25875b3`, `mj-bizapps-forms` `1.0.0`) to `../bizapps-forms`.
2. Re-ran `node mj/packages/MJCLI/bin/run.js dev workspace --force --no-install --dir /Users/arieglazier/repos/mj-work`, re-applied the `@typespec/ts-http-runtime` / `@azure/*` pins and `'@angular/service-worker': '21.2.22'` to parent `pnpm-workspace.yaml` (since `bizapps-committees`'s overrides still set `@angular/service-worker` to `21.1.3`), and ran `corepack pnpm install && corepack pnpm prune` at the workspace parent.
3. Built Forms at the workspace parent (`corepack pnpm --filter "@mj-biz-apps/forms-*" --workspace-concurrency=1 run build`): all 5 packages (`forms-entities`, `forms-ng` + `<mj-form>` widget bundle, `forms-core-entities-server`, `forms-actions`, `forms-server`) compiled cleanly against MJ `next` with zero patches.
4. Placed `.env` (gitignored) in `../bizapps-forms` pointing to `MJ_6_2_2_CLEAN_credentialing`, ran `corepack pnpm run mj:migrate` (`49 applied`, metadata refreshed for `__mj_BizAppsForms`), then ran `corepack pnpm exec mj sync push --dir=metadata --ci` (`0 created, 6 updated, 201 unchanged, 0 errors`), followed by `git -C ../bizapps-forms checkout -- metadata/` to discard the `sync` blocks written by the push. Confirmed via `sqlcmd` that `__mj_BizAppsForms` holds 18 tables, 17 entities, and the `Forms Automation Service` user holding the `Forms Automation Runner` role.
5. Registered `@mj-biz-apps/forms-server` (`LoadBizAppsFormsServer`, `AppName: 'mj-bizapps-forms'`) in `mj/mj.config.cjs` `dynamicPackages.server`, `@mj-biz-apps/forms-ng` in `dynamicPackages.client`, and `'Form Respondent'` in `magicLink.grantableRoleNames`; added `1.0.0` Forms packages to `mj/packages/MJAPI/package.json` and `mj/packages/MJExplorer/package.json` (local-only, never committed to MJ).
6. **Local `MJAPI` manifest exclusion (never committed to MJ):** `@mj-biz-apps/forms-server` declares `@mj-biz-apps/forms-ng` as a dependency (so `WidgetBundleMiddleware` resolves `dist/widget/mj-form.js` at runtime). Because `mj/packages/MJAPI/package.json` `prestart` / `prebuild` only passed `--exclude-packages @memberjunction`, `mj codegen manifest` walked `@mj-biz-apps/forms-ng` into `MJAPI`'s server-side `class-registrations-manifest.ts` and `mj_api` failed on boot with `SyntaxError: The requested module '@memberjunction/ng-base-forms' does not provide an export named 'BaseFormComponent'`. Adding `--exclude-packages @mj-biz-apps/forms-ng` to `mj/packages/MJAPI/package.json`'s `prestart` and `prebuild` scripts (local-only) keeps `@mj-biz-apps/forms-ng` out of the server manifest (`515 classes, 20 packages`).
7. Regenerated manifests (`mj:manifest:api` and `mj:manifest:explorer`: `341 classes from 13 packages`, `6 client packages wired`), ran `corepack pnpm install` at the workspace parent, built `mj_api` (`229/229`) and `mj_explorer` (`276/276`), and restarted servers (`/Users/arieglazier/repos/mj-work/servers.sh restart all`): `logs/mjapi.log` confirmed `Loaded Open App server package: @mj-biz-apps/forms-server (ran LoadBizAppsFormsServer)`, `+1 resolver path`, and the Forms routes (`/f/:slug`, `/forms/widget/mj-form.js`, `/forms/upload`, `/forms/asset`, `/forms/files/:fileId`).

### Pushing Credentialing Space Types (Phase 2, Task 13)

- `mj sync push` executes as `GetSystemUser()` (`mj/packages/MetadataSync/src/lib/provider-utils.ts`), which resolves the `System` user (`not.set@nowhere.com`) and requires that it hold the `Developer` role. Collaboration grants `Configure Space Types` (`__mj.[Authorization]`) to `Developer` (`Allow`), so `System` already holds `Configure Space Types` on this instance.
- Exact push steps run from `bizapps-credentialing/`:
  1. `corepack pnpm exec mj sync push --dir=metadata --ci` (`4 created, 1 updated, 293 unchanged, 0 errors`, creating the four `MJ_BizApps_Collaboration: Space Types` rows from `metadata/space-types/.space-types.json`).
  2. `corepack pnpm run metadata:strip-sync` (removes the local `sync` blocks written by the push).
  3. Confirmed via `sqlcmd` that `__mj_BizAppsCollaboration.SpaceType` holds all four codes (`credential-application`, `review-panel`, `site-visit-team`, `oral-board`) with `ServerDriverClass = 'CredentialingSpaceServerDriver'`, `UIDriverClass = 'CredentialingSpaceUIDriver'`, `Discoverability = 'Hidden'`, `JoinMode = 'InviteOnly'`, `DefaultAgentRetrieval = 'ExcludedEntirely'`, and `WorkPanel = 1`.

## Metadata & `SchemaInfo` Findings

1. **`SchemaInfo` `@lookup` primary key:** `mj migrate --schema __mj_BizAppsCredentialing`
   triggers `refreshMetadataAfterOpenAppMigrate` (`spUpdateSchemaInfoFromDatabase`),
   which inserts the `__mj.SchemaInfo` row with an auto-generated ID before
   `mj sync push` runs. Therefore `metadata/schema-info/.schema-info.json` keys
   `primaryKey.ID` as `@lookup:MJ: Schema Info.SchemaName=__mj_BizAppsCredentialing`
   instead of a hardcoded UUID (which collides on `IX_SchemaInfo`).
2. **`EntityNamePrefix` 25-character limit:** `__mj.SchemaInfo.EntityNamePrefix`
   is `NVARCHAR(25)`, whereas `'MJ_BizApps_Credentialing: '` is 26 characters and
   fails `MJ: Schema Info` validation during `mj sync push`. CodeGen reads
   `mj.config.cjs` `newEntityDefaults.NameRulesBySchema` first and only falls back
   to `SchemaInfo.EntityNamePrefix` when unset (`mj/packages/CodeGenLib/src/Database/manage-metadata.ts`,
   `getNewEntityNameRule`), and sibling apps Tasks and Committees leave
   `SchemaInfo.EntityNamePrefix` `NULL`. Therefore `EntityNamePrefix` lives only
   in `mj.config.cjs` and is omitted from `.schema-info.json` (leaving DB
   `SchemaInfo.EntityNamePrefix` `NULL`, `EntityIDMin = 10000001`,
   `EntityIDMax = 10099999`).
3. **`MetadataSync` `.mj-*.json` ignore rule:** `mj/packages/MetadataSync/src/lib/record-file-glob.ts`
   globally ignores `**/.mj-*.json` as reserved MetadataSync config files.
   Naming the application record `.mj-bizapps-credentialing-application.json`
   caused `mj sync push` to read 0 records; renaming it to
   `metadata/applications/.credentialing-application.json` resolved the push.

## App Visibility in MJExplorer

`Credentialing` intentionally sets `DefaultForNewUser: false`.
`metadata/application-roles/.application-roles.json` grants it to `Developer` (access + admin)
and to the five credentialing roles (access); `UI` has no grant. When signing into MJExplorer (`http://localhost:4251`) as
`admin@memberjunction.org` (`Developer`), `Credentialing` is absent from the app
switcher initially and is added via **Application launcher → Configure… →
Available Applications → Add Credentialing → Save Changes** (creating an
`MJ: User Applications` row, `IsActive = 1`). Opening `Credentialing` then shows the nav
items `CredentialingApplication` builds from the user's roles (Task 10; `ClassName:
"CredentialingApplication"` on the Application record): Credentialing Staff → `Program Studio`
(`CredentialingProgramStudioResource`); Credentialing Admin → `Set up organization` (no
organization exists) or `New organization` (`CredentialingOrganizationSetupResource`); Reviewer or
Committee → `Assignments` (`CredentialingReviewHomeResource`); Applicant → `My Applications`
(`CredentialingApplicantHomeResource`). A user holding none of the five roles (such as the dev
`Developer` owner) sees no nav items. The scaffold `Overview` page no longer exists.

Observed in Explorer (Task 10, MJ v6.2.2):
- **Deep links: `DefaultNavItems` lists every item, each resource guards itself.** Explorer's route
  guard resolves `/app/credentialing/<Nav Item>` from the record's `DefaultNavItems` JSON only
  (`mj/packages/Angular/Explorer/explorer-core/src/app-routing.module.ts:500-545`), not from
  `GetNavItems()`; an item missing from that list logs `Nav item … not found in app credentialing`
  and returns before the tab is queued with the URL's query parameters. So `DefaultNavItems` holds
  all five labels (`Program Studio`, `Set up organization`, `New organization`, `Assignments`,
  `My Applications`; only the last is `isDefault`). What a user sees is still decided per user by
  `GetNavItems()`; a resource opened by URL by a user whose roles do not serve its area
  (`AreaNav.CanOpen`, `CredentialingAreaResource`) shows only `This area is not available to your
  account.` and makes no data request. Verified: `staff.a` opening
  `/app/credentialing/Program%20Studio?probe=1` in a fresh tab gets Program Studio with
  `Data.Configuration.queryParams = {"probe":"1"}` and no guard error; `admin@example.test` gets the
  not-available panel there; `staff.a` gets it on the four other items.
- **A user with no Credentialing role never reaches a resource.** `UI` has no `MJ: Application Roles`
  grant on Credentialing, so `UserInfoEngine.UserHasApplicationAccess` is false and Explorer shows
  "No Applications Available" for every Credentialing URL, even with an `MJ: User Applications`
  row (checked with `ui.only@example.test` and a temporary row, removed afterwards). No
  credentialing request reached MJAPI.
- **A saved tab for a removed resource heals once.** A workspace saved while `Overview` existed
  logs `No resource component registered for driver class "CredentialingOverviewResource"` on
  the next sign-in, after which the shell drops the tab and the saved configuration no longer
  names it.
- **Choosing the signed-in user without restarting MJAPI:** set `LOCAL_DEV_EMAIL` in
  `mj/packages/MJExplorer/src/environments/environment.development.ts` (the file `ng serve`
  uses; local only), wait for the dev server's rebuild, reload. Remove the line afterwards.

### Default CodeGen Role Grants (`mj.config.cjs`)

Because this app isolates organizations with row-level security filters, an
unfiltered `UI` grant would defeat organization isolation. Therefore
`mj.config.cjs` overrides CodeGen's defaults in two places so CodeGen emits
grants for `Developer` and `Integration` only (and never `UI`):

- `newEntityDefaults.PermissionDefaults`: sets `AutoAddPermissionsForNewEntities: true`
  with `Permissions` containing only `Developer` (full CRUD) and `Integration`
  (full CRUD).
- `newSchemaDefaults.ApplicationRoleDefaults`: sets
  `AutoAddRolesForNewApplications: true` with `Roles` containing only
  `Developer` (`CanAccess: true, CanAdmin: true`) and `Integration`
  (`CanAccess: true, CanAdmin: false`) for the generated schema application.

## Roles, row filters and permissions (Task 8)

**No credentialing role holds `UI`, and no world user holds `Developer` or `UI` beside a
credentialing role.** Every permission row is `MJ: Entity Permissions` metadata under
`metadata/entity-permissions/`, every filter is under `metadata/row-level-security-filters/`.

How MJ v6.2.2 evaluates them (read from source, then confirmed by `CRD-05`):

- **An unfiltered grant from any role exempts the user.** `EntityInfo.UserExemptFromRowLevelSecurity`
  (`mj/packages/MJCore/src/generic/entityInfo.ts:5012-5046`) returns true when any of the user's
  roles has an Allow row granting the operation with no filter for it. So a user holding
  `Credentialing Staff` and `Developer` (or `UI`, wherever `UI` holds an unfiltered read) reads
  every organization's rows. The filters of the user's other roles are OR'd
  (`GetUserRowLevelSecurityWhereClause`, `:5121-5139`), and a row that does not grant the operation
  contributes nothing (`GetUserRowLevelSecurityInfo`, `:5065-5108`).
- **Reads** add the Read filter to the view query
  (`mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:3219-3224`). A user with no
  Read permission at all has the read refused: `RunView` fails with
  `User <email> does not have read permissions on <entity>` (`CheckUserReadPermissions`).
  `CRD-05` asserts which of the two each "reads nothing" case is.
- **Writes** (`mj/packages/MJCore/src/generic/databaseProviderBase.ts:2126-2195`): the entity's
  validation runs first (`BaseEntity.Save` → `Validate`/`ValidateAsync`, then the provider's
  `OnValidateBeforeSave`), and only then the Create filter (`CheckCreateRLS`, a synthetic-row
  `SELECT CASE WHEN (<filter>)`; refusal `Access denied for new <entity> record`) or the Update
  filter (`CheckRecordRLS` on the stored row; refusal
  `Record not found or access denied for <entity>`), and after the before-save hooks a post-image
  check of both. A delete checks the Delete filter after the before-delete hooks (`:2447-2459`).
  The credentialing entity guards of Task 6 read every parent **as the caller**, so a parent of
  another organization fails validation with `Record not found.` before the platform filter is
  reached; `cred-isolation.3` proves the refusal for another organization's parent, standard
  update and standard delete (and for `CreateProgram`, `CloneVersionToDraft`,
  `ReorderVersionTree`) equals the refusal for a random UUID. A Create-filter refusal message
  (`Access denied for new …`) is therefore never what a staff member sees for these entities.
- The Create filter's subquery runs on the saving transaction's connection (the provider's
  `ExecuteSQL` joins the ambient transaction), so `CreateProgram`'s version insert passes
  `Credentialing: Staff Rows By Program` against the program row inserted moments earlier in the
  same transaction — measured: `CRD-04` passes as `StaffA`.

| Filter | Attached to | Text |
|---|---|---|
| `Credentialing: Staff Organizations` | Accrediting Organizations | `(ID IN (<membership>))` |
| `Credentialing: Staff Rows By Organization` | Programs, Organization Memberships | `(AccreditingOrganizationID IN (<membership>))` |
| `Credentialing: Staff Rows By Program` | Program Versions | `(ProgramID IN (SELECT p.ID FROM [__mj_BizAppsCredentialing].[vwPrograms] p WHERE p.AccreditingOrganizationID IN (<membership>)))` |
| `Credentialing: Staff Rows By Version` | Sections, Standards, Document Requirements | `(ProgramVersionID IN (SELECT v.ID FROM …[vwProgramVersions] v INNER JOIN …[vwPrograms] p ON p.ID = v.ProgramID WHERE p.AccreditingOrganizationID IN (<membership>)))` |
| `Credentialing: Own Workspace Items` | MJ: Workspace Items (shell) | `(WorkspaceID IN (SELECT w.ID FROM [__mj].[vwWorkspaces] w WHERE w.UserID = TRY_CAST('{{UserID}}' AS UNIQUEIDENTIFIER)))` |
| `Credentialing: Shell Empty` | shell entities a role must not read | `(1 = 0)` |
| `Credentialing: Resource Type Catalog` | MJ: Resource Types (shell) | `(1 = 1)` — type names, not records; present so no grant outside the schema is unfiltered |
| `Credentialing: Committee Type Catalog` | `Committees: Types` | `(1 = 1)` — the kinds of committee, a catalog shared by every organization; present for the same reason |

`<membership>` is `SELECT m.AccreditingOrganizationID FROM [__mj_BizAppsCredentialing].[vwOrganizationMemberships] m WHERE m.UserID = TRY_CAST('{{UserID}}' AS UNIQUEIDENTIFIER)`.
The view names are the ones CodeGen created (`SELECT name FROM sys.views WHERE schema_id =
SCHEMA_ID('__mj_BizAppsCredentialing')`: `vwAccreditingOrganizations`, `vwDocumentRequirements`,
`vwOrganizationMemberships`, `vwPrograms`, `vwProgramVersions`, `vwSections`, `vwStandards`).

**Committees names (Task 8 Step 3 discovery).** Read from `__mj.Entity`/`__mj.EntityField` and
`bizapps-committees/migrations/B202602151200__v1.0__Committees_Baseline.sql`: entity
`Committees: Committees`, table `[__mj_BizAppsCommittees].[Committee]`, base view `vwCommittees`;
the owning-organization column is `OrganizationID`, related entity
`MJ_BizApps_Common: Organizations`. An accrediting organization's Common organization is
`AccreditingOrganization.OrganizationID`, which is what the filter joins on. The permission row is
on the dependency's entity; its schema is untouched.

Grants (`Type: Allow`; every granted operation of a filtered row carries the filter):

| Role | Entity | Grant |
|---|---|---|
| Credentialing Staff | Programs, Program Versions, Sections, Standards, Document Requirements | CRUD, filtered |
| Credentialing Staff | Accrediting Organizations, Organization Memberships | Read, filtered |
| Credentialing Staff | Committees: Committees | none. A committee is a subtype of a Collaboration space, and Collaboration lets a role read a subtype only under the row filter it reads spaces under; staff do not hold a seat on every committee of their organization. The committees of the user's organization come from `Credentialing.GetCommittees` (ID, name and status), and BizApps Committees' `Committees.CreateCommittee` writes the row, admitting staff through `CredentialingCommitteeAccess` |
| Credentialing Staff | Committees: Types | Read, `Credentialing: Committee Type Catalog` (the New committee form lists them) |
| Credentialing Admin | Accrediting Organizations, Organization Memberships | CRUD, unfiltered |
| Committee, Reviewer, Applicant | the seven entities | none |
| all five | the shell baseline below | filtered |
| `UI` | the seven entities | **no row at all** (see below) |

**Task 8 Step 4 discovery — CodeGen does not grant `UI`.** With the override of Task 4
(`mj.config.cjs` `newEntityDefaults.PermissionDefaults` lists only `Developer` and
`Integration`), there is no `UI` row to switch off, so no `metadata/entities/.ui-role-permissions.json`
exists (an `@lookup` primary key of a `UI` row would fail to resolve). After the metadata push,
`corepack pnpm run mj:codegen` (rc 0, 520 entities) and
`SELECT e.Name, ep.CanRead FROM __mj.EntityPermission ep JOIN __mj.Entity e ON e.ID=ep.EntityID JOIN __mj.Role r ON r.ID=ep.RoleID WHERE r.Name='UI' AND e.SchemaName='__mj_BizAppsCredentialing'`
returned **zero rows**, and `git status` showed no change under any `src/generated/` folder or
`migrations/` (CodeGen's SQL log goes to the gitignored `migrations/codegen/`).
`cred-isolation.5` (a user holding only `UI` reads nothing; each read is refused for want of
permission) passes.

**Task 8 Step 6 discovery — the Explorer shell baseline of the credentialing roles.** Signed in
by dev-login (`MJ_DEV_AUTH_DEFAULT_EMAIL` in `mj/.env`, MJAPI restarted, then removed again) as
`staff.a@example.test` and as `admin@example.test`, in Orca's built-in browser on
`http://localhost:4251` (the chrome-devtools MCP could not start: its Chrome profile was held by
another session's browser). Both load Explorer and open the Credentialing application on its
scaffold Overview (`/app/credentialing/Overview`); screenshots in
`../logs/screens/task8-{staff-a,admin}-credentialing.png` (outside the repo). The final list, in
`metadata/entity-permissions/.core-entity-permissions.json`, for all five roles:

| Entity | Grant | Filter | Why |
|---|---|---|---|
| MJ: Workspaces | CRUD | `Magic Link: Own Rows by UserID` | Explorer creates the per-user workspace (Magic Link baseline) |
| MJ: Workspace Items | CRUD | `Credentialing: Own Workspace Items` | same |
| MJ: User Settings, MJ: User Favorites, MJ: User Record Logs, MJ: User Notification Preferences | CRUD | `Magic Link: Own Rows by UserID` | per-user stores (Magic Link baseline) |
| MJ: User Roles, MJ: User Applications | Read | `Magic Link: Own Rows by UserID` | current user and app access (Magic Link baseline) |
| MJ: Application Roles | Read | `Magic Link: Own Application Roles` | app authorization (Magic Link baseline) |
| MJ: User Notifications | Read, Update | `Magic Link: Own Rows by UserID` | found here: `UserInfoEngine` loads its seven entities all-or-nothing (`BaseEngine.CheckPermissionsOrSkipAll`, `mj/packages/MJCore/src/generic/baseEngine.ts:2138`); without these two the whole engine loaded empty and the app switcher said "No Applications Available" / "user lacks read permission on: MJ: User Applications" |
| MJ: User Notification Types | Read | `Credentialing: Shell Empty` | same engine |
| MJ: Resource Types | Read | `Credentialing: Resource Type Catalog` | found here: the tab container throws `ResourceType ID not found for type: Custom` (`explorer-core/.../tab-container.component.ts:2525`) and the shell stalls on "Taking longer than expected" without it; `ResourcePermissionEngine` loads it with Resource Permissions all-or-nothing |
| MJ: Resource Permissions | Read | `Magic Link: Own Rows by UserID` | same engine |
| MJ: Application Settings | Read | `Credentialing: Shell Empty` | `ApplicationSettingEngine` (nav item settings) |

Nothing on `MJ: Record Changes`, `MJ: Queries` or `MJ: Users` (`cred-isolation.8` asserts the first
two). The remaining console noise is by MJ's design: engines the role cannot read load empty
(`BaseEngine` "Skipping N config(s)" warnings), `UserInfoEngine.CreateDefaultApplications` cannot
add the `DefaultForNewUser` apps (no Create on User Applications), and the shell's avatar load
(`shell.component.ts:3638-3663`, which loads the user's own `MJ: Users` row) is caught and falls
back to the default avatar.

**The Credentialing application must be in the user's `MJ: User Applications`.** The roles read
their own rows but cannot create one, and the application is not `DefaultForNewUser`. Organization
setup creates it for a new staff member (Task 7); the world loader creates it for `StaffA`,
`StaffB`, `StaffNoMembership` and `Admin` (`ensureCredentialingApplication` in
`packages/IntegrationTests/src/world/load-world.ts`). How an administrator who is not set up by
organization setup gets it is not settled by this task.

## Signing in to Explorer as a chosen user

By default, MJExplorer's local dev auth provider (`MJLocalDevProvider`,
`mj/packages/Angular/Explorer/auth-services/src/lib/providers/mjexplorer-local-dev-provider.service.ts`)
reads `environment.LOCAL_DEV_EMAIL` (`mj/packages/MJExplorer/src/environments/environment.ts`);
when unset, `acquireDevToken()` posts an empty body (`{}`) to
`POST /auth/dev-login` on every `initialize()` call. On MJAPI,
`ResolveLocalDevUser` (`mj/packages/MJServer/src/auth/localDevAuth.ts`) checks
`MJ_DEV_AUTH_DEFAULT_EMAIL` (and `configInfo.devAuth.defaultEmail` in
`mj/mj.config.cjs`) before falling back to `admin@memberjunction.org`.

To open `http://localhost:4251` as any chosen existing user without editing
Explorer source or restarting MJExplorer:

1. Set `MJ_DEV_AUTH_DEFAULT_EMAIL=<user-email>` in `mj/.env` (which
   `mj/packages/MJAPI/.env` symlinks to).
2. **Restart MJAPI** so `dotenv/config` reloads `.env` and `UserCache.Instance.Users`
   includes the user (and any newly added roles or applications).
3. Reload `http://localhost:4251` in the browser; `MJLocalDevProvider` acquires a
   fresh JWT for that user automatically (no MJExplorer restart needed).
4. To return to `admin@memberjunction.org`, remove `MJ_DEV_AUTH_DEFAULT_EMAIL`
   from `mj/.env`, restart MJAPI, and reload `http://localhost:4251`.

(Alternatively, setting `LOCAL_DEV_EMAIL` in
`mj/packages/MJExplorer/src/environments/environment.ts` causes Explorer to send
`{ email }` in `POST /auth/dev-login`, which avoids editing `mj/.env` or restarting
MJAPI after initial user creation, at the cost of recompiling MJExplorer.)

## Signing in as a persona

`scripts/dev/personas.json` names the development personas. Each has an email, a sign-in method and
the account's origin:

| Persona | Email | Sign-in | Role | Account created by |
|---|---|---|---|---|
| `staff-a` | `staff.a@example.test` | dev-login | Credentialing Staff (OrgA) | world (`seed:users`) |
| `staff-b` | `staff.b@example.test` | dev-login | Credentialing Staff (OrgB) | world |
| `staff-none` | `staff.none@example.test` | dev-login | Credentialing Staff, no membership | world |
| `admin` | `admin@example.test` | dev-login | Credentialing Admin | world |
| `applicant-a` | `applicant.a@example.test` | magic link | Credentialing Applicant (`Sample Applicant One`, OrgA) | world; the redemption adds its application row |
| `applicant-b` | `applicant.b@example.test` | magic link | Credentialing Applicant (`Sample Applicant Two`, OrgA) | world |
| `applicant-two` | `applicant.two@example.test` | magic link | Credentialing Applicant (both `Sample Applicant One` and `Two`, for the picker) | world |
| `applicant-org-b` | `applicant.orgb@example.test` | magic link | Credentialing Applicant (`Sample Applicant Org B`, OrgB) | world |
| `applicant-evidence` | `applicant.evidence@example.test` | magic link | Credentialing Applicant (`Sample Evidence Applicant`, OrgA) | world |
| `applicant-reading` | `applicant.reading@example.test` | magic link | Credentialing Applicant (`Sample Reading Applicant`, OrgA) | world |
| `reviewer-a` | `reviewer.a@example.test` | magic link | Credentialing Reviewer | the first redemption |
| `committee-a` | `committee.a@example.test` | magic link | Credentialing Committee | the first redemption |

```sh
corepack pnpm run persona staff-b        # token=<jwt>            (POST /auth/dev-login)
corepack pnpm run persona applicant-a    # url=<redemptionUrl>    (a fresh single-use invite, 8 hours)
corepack pnpm run probe:isolation        # one PASS/FAIL line per case and actor; exit 1 on any FAIL
```

Both scripts talk to MJAPI over HTTP and GraphQL only (`MJAPI_URL`, default `http://localhost:4050`);
IDs are looked up by name in the metadata MJAPI serves. MJ's log output goes to stderr, so stdout
carries only the one line (or the probe's lines).

**Who issues the links: the local dev Owner, `admin@memberjunction.org`** (the `issuer` field of
`personas.json`). It passes the issuer check because its `Type` is `Owner`: `CanIssueInvites`
returns true for an Owner before it looks at `inviteIssuerRoleNames`
(`mj/packages/MJServer/src/auth/magicLink/magicLinkCore.ts:72-85`). It can also write the invite row:
`MagicLinkService.CreateInvite` saves `MJ: Magic Link Invites` **as the caller**
(`MagicLinkService.ts:197-207`), and the Owner holds `Developer`, which has Create there. A
`Credentialing Staff` user passes the issuer check (`inviteIssuerRoleNames: ['Credentialing Staff']`)
but is then refused with `Does NOT have permission to Create MJ: Magic Link Invites records` (HTTP
400), and B1 grants no credentialing role anything on that entity — the reason is in
`docs/isolation-read-paths.md`, "Owed by the plan that adds invite issuing".

**What a redemption does** (`MagicLinkService.RedeemInvite`, `ts:418-560`, and `provisionUser`,
`:673-720`), measured on this instance:
- It ensures an `MJ: Application Roles` row giving the invite's role access to the application
  (`ensureAppAccess`, `:874-919`; the five credentialing roles already have theirs from Task 8).
- An account whose email is **already in MJAPI's user cache** keeps its account: the invite's role and
  an `MJ: User Applications` row for the application are added if missing (`ensureRoleAndApp`,
  `:829-871`). That is how `applicant.a@example.test` gets its Credentialing application row. An
  existing account holding any role outside the restricted and grantable roles (for example
  `Developer`) is "protected" and is refused or warned about per `provisioningGuard` (`:690-711`).
- An email **not in the cache** gets a new account (`Type = User`, `Name` the email, `FirstName = 'Guest'`) with exactly
  the role and the application row, in one transaction, and is pushed into the cache
  (`createScopedUser`, `:763-826`). That is how `reviewer.a@` and `committee.a@` come to exist; they
  are therefore not world users and `seed:users` does not create them. Because the lookup is the cache,
  restart MJAPI after loading the world: a world account missing from the cache would be created a
  second time and fail on the duplicate email.
- The session JWT carries `mj_magic_link: true` and `mj_app_id`. The server keeps the account's real
  database roles for a named session (`mj/packages/MJServer/src/context.ts:232-290`); Explorer's
  magic-link provider locks the shell to `mj_app_id` (`GetSessionScope`,
  `mj/packages/Angular/Explorer/auth-services/src/lib/providers/mjexplorer-magic-link-provider.service.ts:177-186`).

**Task 12 Step 4 discovery — an external role boots Explorer.** After an MJAPI restart, the
`applicant-a` link opened in chrome-devtools (isolated browser context), the interstitial's
"Continue to sign in" pressed: Explorer loads on `/app/credentialing`, shows
`You have no applications yet.`, and has **no app switcher** (the header holds only the Credentialing
nav item "My Applications"). `http://localhost:4251/app/admin`, `/app/home` (the Home application's
path) and `/` each land back on `/app/credentialing`. The console holds only the expected
"Skipping N config(s) … lacks read permission" engine warnings; no shell entity beyond the Task 8
list was needed, so `.core-entity-permissions.json` is unchanged. Screenshots:
`../logs/screens/t12-applicant-{credentialing,admin-redirect,home-redirect}.png` (outside the repo).

**A dev-login persona in the browser without restarting MJAPI.** Explorer chooses the magic-link auth
provider for any page load whose URL fragment carries `#token=`
(`mj/packages/Angular/Explorer/auth-services/src/lib/auth-services.module.ts:66-81`); that provider only
stores the token in `sessionStorage` and sends it as the bearer token, and MJAPI validates it by its
issuer like any other. So a dev-login token can be handed to Explorer directly:

```
http://localhost:4251/app/credentialing#token=<the jwt printed by: pnpm run persona staff-b>
```

Measured: opened in a fresh isolated browser context, Explorer signs in as Staff B, shows Program
Studio with only `Sample Program B`, and (no `mj_magic_link` claim) keeps the app switcher. Use a
fresh tab or browser context per persona (the token lives in that tab's `sessionStorage`). The token
is not refreshed; it lasts as long as dev-login's token (8 hours here), and survives an MJAPI restart
only when `MJ_MAGIC_LINK_PRIVATE_KEY` is set (otherwise mint a new one after every restart). Once
stored, the tab keeps using it on later navigations without the fragment (`MJMagicLinkProvider.hasSessionToken`,
`auth-services.module.ts:66-81`). Screenshot:
`../logs/screens/t12-staff-b-fragment-token.png`. The `MJ_DEV_AUTH_DEFAULT_EMAIL` route above still
works and is the one to use for a normal, refreshing dev session.

## Rebuild from nothing

If `node mj/packages/MJCLI/bin/run.js dev workspace --force` is run at the
workspace parent during recovery, re-apply the `@typespec/ts-http-runtime` /
`@azure/*` pins and the 12 Angular `21.2.22` overrides to parent
`pnpm-workspace.yaml`, then run `corepack pnpm install && corepack pnpm prune`
at the workspace parent and `corepack pnpm --filter "@mj-biz-apps/common-*" run build`
before `corepack pnpm run build`.

Followed literally, top to bottom, for the B1 verification (`docs/verification/b1-2026-11.md`), the
B2 verification (`docs/verification/b2-2026-11.md`, 2026-11-17) and the review-to-release verification
(`docs/verification/b-2026-11.md`, "Task 22", 2026-11-19); every step below is the one that worked.
Steps 3a, 7a and the counts were corrected by the B2 run, and the counts, step 5's two push messages and
the order after first-run setup by the review-to-release run.

1. Stop MJAPI (`4050`) and MJExplorer (`4251`) so no open connections hold the database.
2. Drop (if present) and recreate the database, with read-committed snapshot on:
   ```sql
   ALTER DATABASE [MJ_6_2_2_CLEAN_credentialing] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
   DROP DATABASE [MJ_6_2_2_CLEAN_credentialing];
   CREATE DATABASE [MJ_6_2_2_CLEAN_credentialing];
   ALTER DATABASE [MJ_6_2_2_CLEAN_credentialing] SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;
   ```
   Without the last line every MJAPI start logs `[WorkQueue] Error: Database transport —
   READ_COMMITTED_SNAPSHOT is OFF for this SQL Server database. The Database transport requires it`
   (`mj/packages/MJServer/src/services/WorkQueueHostService.ts`, `ReportTopologyIssues`). A new SQL
   Server database has it off; check with
   `SELECT is_read_committed_snapshot_on FROM sys.databases WHERE name = 'MJ_6_2_2_CLEAN_credentialing'`.
3. From `mj/` (using `mj/.env`), migrate and populate MJ core:
   ```sh
   corepack pnpm mj migrate
   corepack pnpm mj codegen --skipfiles
   corepack pnpm mj sync push --dir=metadata --ci
   corepack pnpm mj codegen --skipdb
   corepack pnpm run build
   ```
   3a. The push in `mj/` rewrites the `sync` block (`lastModified`, `checksum`) of MJ's own committed
   record files when its checksum differs from the database's (B2 run: `updated: 2`,
   `metadata/component-libraries/.component-libraries.json` and `metadata/components/.components.json`,
   only those two keys changed). Nothing in `mj/` may be committed, and `git status --short` in `mj/`
   must show only the local registration files, so restore exactly the files the push rewrote, after
   checking that their diff is `sync` keys only:
   ```sh
   git -C ../mj diff metadata/ | grep '^[-+] ' | grep -v -E '"(lastModified|checksum)"'   # expect: no output
   git -C ../mj checkout -- metadata/component-libraries/.component-libraries.json metadata/components/.components.json
   ```
   MJ's migrate applied 162 migrations in about 250 s; `codegen --skipfiles` reported 446 entities.
4. Migrate dependency apps leaf-first (with `.env` in each sibling root; `bizapps-collaboration` also pushes `metadata/` until it ships a release `Metadata_Sync` migration), and provision the local dev Owner user (`admin@memberjunction.org` with roles `Developer`, `Integration`, `UI`) from `bizapps-credentialing/`:
   ```sh
   (cd ../bizapps-common && corepack pnpm run mj:migrate)
   (cd ../bizapps-tasks && corepack pnpm run mj:migrate)
   (cd ../bizapps-committees && corepack pnpm run mj:migrate)
   (cd ../bizapps-collaboration && corepack pnpm run mj:migrate && corepack pnpm exec mj sync push --dir=metadata --ci && git checkout -- metadata/)
   (cd ../bizapps-forms && corepack pnpm run mj:migrate && corepack pnpm exec mj sync push --dir=metadata --ci && git checkout -- metadata/)
   (cd ../bizapps-voting && corepack pnpm run mj:migrate)
   (cd ../bizapps-sonar && corepack pnpm run mj:migrate)
   corepack pnpm run dev:owner
   ```
   On the first run `dev:owner` prints `Application 'Credentialing' not yet in metadata; skipping MJ:
   User Applications` — expected; step 6 adds the row.
5. From `bizapps-credentialing/` (using `bizapps-credentialing/.env`), migrate and push app metadata,
   then remove the `sync` blocks the push wrote:
   ```sh
   corepack pnpm run mj:migrate
   corepack pnpm exec mj sync push --dir=metadata --ci
   corepack pnpm run metadata:strip-sync
   ```
   The push writes a `sync` block (`lastModified`, `checksum`) into every record it creates or changes
   (`PushService`, `mj/packages/MetadataSync/src/services/PushService.ts`, "Sync metadata handling";
   nested `relatedEntities` records too) and rewrites record files as `JSON.stringify(data, null, 2)`
   with no trailing newline (`JsonWriteHelper`). `sync` blocks are never committed.
   `scripts/dev/strip-sync-blocks.mjs` (`metadata:strip-sync`) removes exactly that: the `sync`
   property of every record object (an object with `fields`) under `metadata/` and `metadata-tests/`,
   writing 2-space JSON with the final newline the committed file has; files the push only re-wrote get
   just their final newline back, and `.mj-sync.json` files are never touched. **Do not use
   `git checkout`/`git restore` for this**: it would also discard any metadata edit not yet committed.
   Proof (B1 verification): with a hand edit to three role descriptions in `metadata/roles/.roles.json`,
   a push wrote 3 `sync` blocks and dropped 7 files' final newlines; after the script, `git diff` held
   only the hand edit. On a fresh database the push reported `created: 100, updated: 1`; two records
   were added since (the committee-type catalog filter and its permission row: `created: 2,
   unchanged: 101` on this instance), so a fresh push created 102 at the end of B1. With B2's records
   (row-level security filters and permissions for the applicant-data entities, the two reading prompts
   with their templates, the `Credentialing: Application Submitted` notification type) a fresh push
   reports `created: 132, updated: 1` (B2 verification); `metadata:strip-sync` then removed 133 `sync`
   blocks and `git status` was clean. With the review-to-release records (four migrations in all; the
   review, authoring and reply prompts; the new notification types, permissions and row filters) a fresh
   push reports `created: 189, updated: 3, errorCount: 0` and `metadata:strip-sync` removes 192 blocks.
   Two kinds of message in that push are expected and harmless:
   - `Validation reported issues`: eight `bestpractice` warnings
     (`relatedEntities['MJ: AI Prompt Models'] could be collections['Models']`), no errors; the `--ci`
     JSON hides the text, `--dry-run --format text` shows it.
   - `No suitable model found for prompt Template Parameter Extraction`: saving a template content runs
     MJ's parameter extraction, whose AI step only adds descriptions and is caught as non-fatal
     (`MJCoreEntitiesServer/src/custom/template-extraction/pipeline.ts`, `Template parameter AI enrichment
     failed`); the parameters themselves are parsed without AI. The push process has no AI key
     (`bizapps-credentialing/.env` holds none).
6. Ensure `admin@memberjunction.org` has the `MJ: User Applications` row for `Credentialing` (either via `corepack pnpm run dev:owner` in `bizapps-credentialing/` when no browser is needed — idempotent via entity objects — or in Explorer via **Application launcher → Configure… → Available Applications → Add Credentialing → Save Changes**):
   ```sh
   corepack pnpm run dev:owner     # Granted MJ: User Applications 'Credentialing' to 'admin@memberjunction.org'.
   ```
7. From `bizapps-credentialing/`, build this app's packages, push the integration test rows
   (`MJ: Tests`) and strip their `sync` blocks the same way, then confirm CodeGen has nothing to change:
   ```sh
   corepack pnpm run build:packages
   corepack pnpm exec mj sync push --dir=metadata-tests --ci     # created: 37 (CRD-00 … CRD-36)
   corepack pnpm run metadata:strip-sync
   corepack pnpm run mj:codegen                                  # 556 entities
   git status --short                                            # nothing under migrations/ or src/generated/
   ```
   Build before starting MJAPI: `mj/mj.config.cjs` `dynamicPackages.server` loads
   `@mj-biz-apps/credentialing-server` from its `dist/`, and `mj/`'s own `corepack pnpm run build`
   (step 3) does not build this app's packages (no `@mj-biz-apps/credentialing-*` task in its turbo
   run). The `mj test` check module is `packages/IntegrationTests/dist/index.js`.
7a. Reset the evidence store and set up its storage account. The files under the store root belong
   to the dropped database: their `MJ: Files` rows are gone, and the orphan sweep only removes objects
   that still have a row, so nothing would ever remove them. Move the root's contents away (or delete
   them), then create the storage rows; `dev:storage` reads the root it recorded in `mj/.env` on an
   earlier run (`CREDENTIALING_EVIDENCE_STORE_ROOT`) and rewrites `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT`
   and the root there, touching no other line:
   ```sh
   mv <store root> <somewhere outside every repository>   # or delete it; it holds only test fixtures
   corepack pnpm run dev:storage     # Created credential type … storage account … System-user permission row
   ```
   The first `dev:storage` of the B2 run failed with `Give the evidence root directory: --root …` because
   the script read the root only from `--root` or the environment; it now falls back to the line in
   `mj/.env`. See "Storage (Step 2 discovery)" for what it creates.
8. From `mj/`, start MJAPI (`corepack pnpm run start:api`, port `4050`) and MJExplorer
   (`corepack pnpm run start:explorer`, port `4251`). Start them detached (for example with `nohup …
   &` and the output redirected to a log file) when they must outlive the shell that started them.
   MJAPI is up when `POST /auth/dev-login` answers; Explorer's first page load after a start compiles
   for a few minutes. The MJAPI log then shows `Credentialing evidence routes mounted at /credentialing
   (storage account: Credentialing Evidence (Local Disk))` and `Credentialing: reading queue started
   (boot sweep in 10 s, then every 5 minutes).`
9. Set `MJ_MAGIC_LINK_PRIVATE_KEY` in `mj/.env` once (it survives rebuilds, since it is not in the
   database), without printing it, then restart MJAPI:
   ```sh
   K=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null | base64 | tr -d '\n')
   # write it as the value of MJ_MAGIC_LINK_PRIVATE_KEY= in mj/.env (one line)
   ```
   See "Magic-Link & Dynamic Package Wiring" for what goes wrong without it.
10. Set `MJ_BASE_ENCRYPTION_KEY` — the same value — in `mj/.env` (MJAPI) and
   `bizapps-credentialing/.env` (`mj test`, the dev scripts). It is the key material of the
   `Base Encryption Key` row (`__mj.EncryptionKey`, `EnvVarKeySource`, algorithm `AES-256-GCM`,
   256 bits), so it is 32 random bytes, base64-encoded, generated as MJ's message says
   (`mj/packages/Encryption/src/providers/EnvVarKeySource.ts`):
   ```sh
   openssl rand -base64 32
   # then in each .env:
   MJ_BASE_ENCRYPTION_KEY=<base64 of 32 random bytes>
   ```
   Without it every MJAPI start and `mj test` run prints `ENCRYPTION KEY VALIDATION FAILED`
   (`EncryptionStartupValidator`), and any save of an encrypted field (`MJ: Credentials`) fails.
   Set it before anything is encrypted: values encrypted under one key cannot be read with another.
11. Set `MJ_API_KEY` in `bizapps-credentialing/.env` for the client-transport harness. It is
   MJAPI's **system** API key — the same value as `MJ_API_KEY` in `mj/.env` — not a user
   `mj_sk_…` key (see "Running tests" below). No key is created in Explorer or in the database.
   Generate it as 32 random bytes in hex and write the same value to both files without printing it
   (MJ's installer does not generate this key; any secret string works, MJAPI compares it with
   `x-mj-api-key`); restart MJAPI afterwards. To rotate it, repeat this and rerun
   `corepack pnpm run test:integration`:
   ```sh
   K=$(openssl rand -hex 32)   # then MJ_API_KEY=$K in mj/.env and bizapps-credentialing/.env
   ```

Steps 9–11 are one-time `.env` settings; on a rebuild of an instance that already has them, check
that each is present and non-empty (`grep -c '^MJ_MAGIC_LINK_PRIVATE_KEY=.' mj/.env`) and move on.
The same holds for the AI key (`AI_VENDOR_API_KEY__GeminiLLM` in `mj/.env`, used by the reading queue,
never printed) and the two `CREDENTIALING_EVIDENCE_*` lines step 7a writes. Keep a private copy of
`mj/.env` before a rebuild: nothing in the database holds these values.

### First run on the rebuilt database

Before any test row or `seed:dev`, the database has no accrediting organization. This is the
order that proves first-run setup (B1 verification, Step 1):

```sh
corepack pnpm run seed:users        # cred-users.1: the six world accounts, roles and app rows, no organization
# restart MJAPI so its user cache holds the new accounts
corepack pnpm run persona admin     # token=…; open http://localhost:4251/app/credentialing#token=<token>
```

`admin@example.test` lands on **Set up organization**. `seed:users` gives it the Credentialing
`MJ: User Applications` row (`ensureCredentialingApplication`, `load-world.ts`), so no Explorer
configuration is needed. Creating `Sample Accrediting Body A` with `staff.a@example.test` writes one
accrediting organization, one Common organization of that name and one membership; `staff.a`
already holds `Credentialing Staff` and the application row from `seed:users`, and the operation adds
neither a second time. `staff.a@example.test` then signs in **without an MJAPI restart** (the
operation refreshes the user cache) and gets an empty Program Studio. The world loader finds that
organization by name and adopts it as `OrgA` (`seed:dev` creates no second one). After that, run
`pnpm test`, `CRD-00 - Smoke`, `CRD-06 - World` (it loads the sample programs `CRD-01 - Schema` reads), the
other `CRD-*` rows in number order (`CRD-32 - Adversarial` with the AI key in the shell, see
"Replay evaluation"), restart MJAPI, then `test:integration`, `seed:dev`, `probe:isolation`.

MJAPI keeps running while the rows run, and its own five-minute sweep works on everything in the
database: it delivers owed notifications, claims Pending review and Replay runs (on the live model) and
dispatches submitted applications. The checks are written for that (`cred-submission.16` counts rows
the server delivered, the replay checks claim their runs together and wait out work the server took, and
no check leaves Replay work behind), and the world records its past-submission applications as already
dispatched so the server does not review them live.

For an evaluation over the sample import bundle (the release walk's Trust step), import it once into the
world's `Sample Replay Program` after the world is loaded:

```sh
corepack pnpm run import:bundle packages/IntegrationTests/src/world/sample-import --organization "Sample Accrediting Body A" --by admin@memberjunction.org
# Imported (batch …). Subjects: 2 created … Decisions: 3; documents: 3; credentials: 1; renewal cycles: 1.
```

**The release walk's date steps.** Programs of Organization A named `Walk …` are built by hand in the
browser for the release verification. Every world load (`CRD-15`) closes their open committee windows
and moves the pending renewal windows of their Active credentials to open today, then runs one renewal
sweep over them (`world/walk-world.ts`); with no such program it writes nothing.

## Running tests

All commands run from `bizapps-credentialing/` (verified against this instance).

**Unit tests** (vitest, every `packages/*` package; packages with no tests pass via
`passWithNoTests`):

```sh
corepack pnpm test                                                   # all packages, via turbo
corepack pnpm --filter @mj-biz-apps/credentialing-core run test      # one package
corepack pnpm --filter @mj-biz-apps/credentialing-core exec vitest run src/__tests__/smoke.test.ts   # one file
```

**Integration tests, server transport** (`mj test`, direct SQL provider; needed for
multi-user checks). Reads `bizapps-credentialing/.env` and `bizapps-credentialing/mj.config.cjs`
(`dbHost`/`dbDatabase`/`dbUsername`/`dbPassword` and `testing.checkModules`). Requires
`corepack pnpm run build:packages` first and the `metadata-tests` rows pushed:

```sh
corepack pnpm exec mj sync push --dir=metadata-tests --ci
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-00 - Smoke"
```

`testing.checkModules` holds `path.join(__dirname, 'packages/IntegrationTests/dist/index.js')`,
not the package name: `mj test` imports a bare specifier from its own location
(`mj/packages/TestingFramework/CLI/src/utils/check-module-loader.ts`), where
`@mj-biz-apps/credentialing-integration-tests` does not resolve (`MODULE_NOT_FOUND`), and a
failed load only surfaces later as `Unknown integration check bundle`. A successful run prints
`Loaded check modules: …/packages/IntegrationTests/dist/index.js (bundles added: 1)`.

**Integration tests, client transport** (GraphQL against the running MJAPI on `4050`):

```sh
corepack pnpm run test:integration              # every bundle in ALL_BUNDLES
corepack pnpm run test:integration cred-smoke   # one bundle (or one check: cred-smoke.1)
```

`test-harnesses/integration.mjs` loads `bizapps-credentialing/.env`, then `../mj/.env` (for
`GRAPHQL_PORT=4050`; dotenv never overrides a value already set). `BootstrapIntegrationClient`
(`mj/packages/TestingFramework/testing-integration/src/bootstrap-client.ts`) sends `MJ_API_KEY`
as the `x-mj-api-key` header, which MJAPI accepts only when it equals its own system key
(`mj/packages/MJServer/src/context.ts`, `GetUserPayload`) and then runs as the `System` user.
A user API key (`mj_sk_…`, `x-api-key` header) is not used by this harness.

### Which bundles run on which transport

| Bundle | Test row | Transport |
|---|---|---|
| `cred-smoke` | `CRD-00 - Smoke` | server and client |
| `cred-schema` | `CRD-01 - Schema` | server and client |
| `cred-version-rules` | `CRD-02 - Version rules` | server only |
| `cred-standard-rules` | `CRD-03 - Standard rules` | server only |
| `cred-operations` | `CRD-04 - Operations` | server only |
| `cred-isolation` | `CRD-05 - Isolation` | server only |
| `cred-world` | `CRD-06 - World` | server and client (`pnpm run seed:dev`; the applicant world is written on the server transport only) |
| `cred-applicant-schema` | `CRD-07 - Applicant schema` | server only |
| `cred-subject-isolation` | `CRD-08 - Subject isolation` | server only (all 9 checks run; the integration test barrel registers `CreateIndependentInstance` / `ReleaseIndependentInstance`) |
| `cred-invite` | `CRD-09 - Invitations` | server only (`packages/IntegrationTests/src/checks/cred-invite.checks.ts` registers a fixture `InvitationIssuer`) |
| `cred-users` | — (client harness only) | client (`pnpm run seed:users`; registered in `cred-world.checks.ts`) |
| `cred-operations-wire` | — (client harness only) | client only |
| `cred-invite-wire` | — (client harness only) | client only (checks 7, 8 and 10 against MJAPI's live `MagicLinkService`) |
| `cred-evidence-rules` | `CRD-11 - Evidence` | server only (fixture store and text extractor; the `EvidenceIntake.Seams.AfterStore` race) |
| `cred-evidence` | — (client harness only) | client only (the evidence routes over HTTP against MJAPI, real storage and extraction) |
| `cred-responses` | `CRD-10 - Responses` | server only |
| `cred-reader` | `CRD-12 - Reader` | server only |
| `cred-prefill` | `CRD-13 - Prefill` | server only |
| `cred-submission` | `CRD-14 - Submission` | server only |
| `cred-applicant-world` | `CRD-15 - Applicant world` | server only (asserts applicant world shape and reload idempotency) |
| `cred-stage-plan` | `CRD-35 - Stage plan` | server only (stage plan transitions, validation, cloning, Active freeze, entity guard) |
| `cred-hooks` | `CRD-36 - Hooks` | server only (requires running MJAPI with `TaskGraphDispatcher` and Google LLM API key for `.36`) |
| `cred-collaboration` | `CRD-37 - Collaboration` | server only (requires running MJAPI with `TaskGraphDispatcher` for durable space reconciliation) |
| `cred-teams` | `CRD-38 - Review teams` | server only (requires running MJAPI with `TaskGraphDispatcher` for team sub-space reconciliation; covers team creation, visits/oral board meetings, and multi-part site visit completion gating in `.13`) |
| `cred-team-report` | `CRD-39 - Team report` | server only (team report authoring/submission/release, leak scan, applicant response freeze, stage window gates) |
| `cred-follow-up` | `CRD-40 - Follow-up` | server only (monitoring, interim, and substantive-change follow-ups, scoping, Review Focus 5 scan, committee resolution) |
| `cred-intake` | `CRD-41 - Intake` | server only (anonymous intake form action, `IntakeApplication.Create`, `ForPartyPerson` lock, idempotency, collision disambiguation, post-commit invitation) |
| `cred-panel` | `CRD-42 - Panel vote` | server only (roster conflict filter, durable open/void, idempotency, committee window advance on a fixture `BasePanelVoteProvider`; election, ballots, certification and cancellation on BizApps Voting) |
| `cred-assessment` | `CRD-43 - Assessment` | server only (assessment standard authoring/clone rules, Before Submission & During Review gates, `Assessments.RecordResult`, staff operation, hook action, applicant score withholding) |

```sh
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-02 - Version rules"   # 12 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-03 - Standard rules"  # 12 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-04 - Operations"     # 20 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-05 - Isolation"      # 9 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-06 - World"          # 2 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-07 - Applicant schema"  # 3 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-08 - Subject isolation" # 12 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-09 - Invitations"       # 9 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-10 - Responses"         # 12 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-11 - Evidence"          # 5 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-12 - Reader"            # 10 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-13 - Prefill"           # 9 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-14 - Submission"        # 14 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-15 - Applicant world"   # 2 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-35 - Stage plan"        # 15 checks
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-36 - Hooks"             # 36 checks (needs MJAPI dispatcher + AI key)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-37 - Collaboration"     # 12 checks (needs MJAPI dispatcher)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-38 - Review teams"      # 13 checks (needs MJAPI dispatcher)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-39 - Team report"       # 5 checks (server transport)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-40 - Follow-up"         # 7 checks (server transport)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-41 - Intake"            # 6 checks (server transport)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-42 - Panel vote"        # 11 checks (server transport)
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-43 - Assessment"        # 7 checks (server transport)
corepack pnpm run test:integration cred-operations-wire                                               # 4 checks, GraphQL
corepack pnpm run test:integration cred-invite-wire                                                   # 3 checks, GraphQL
corepack pnpm run test:integration                                                                    # 40 checks (every client bundle, cred-evidence's 12 included)
corepack pnpm run seed:dev                                                                            # 2 checks (cred-world), GraphQL + sample document uploads
corepack pnpm run seed:users                                                                          # 1 check (cred-users), GraphQL
```

**Dev seeding (`seed:dev` and `seed:users`).** Both scripts run `test-harnesses/integration.mjs` on
the client transport (GraphQL against MJAPI on port `4050` using `MJ_API_KEY`, which resolves to the
`System` user, `Type = 'Owner'`, holding `Developer` and `Integration` so `MJ: Users`,
`MJ: User Roles`, `MJ: User Applications`, Common/Committees entities, and all seven credentialing
entities are writable over GraphQL):
- `pnpm run seed:dev` (`node test-harnesses/integration.mjs cred-world`): verifies the full
  `CredentialingWorld` (`EnsureWorldUsers` + `EnsureWorldData` + `EnsureApplicantWorld`, where
  applicant-data rows are written by the server-transport `CRD-06 - World` / `CRD-15 - Applicant world`
  checks), idempotently uploads sample documents over HTTP against MJAPI into the real evidence store
  for `applicant-b` (`Sample Applicant Two`, `degree-certificate.pdf` on `Degree certificate`, skipped
  when a current document already exists for that requirement) and `applicant-a` (`Sample Applicant One`,
  `applicant-a-notes.docx`, skipped when a current general document already exists), verifies idempotent
  reload, and verifies `EnsureProgramTree` partial-delete repair on a run-unique scratch tree
  (`Repair <hex>`), which it deletes again when the check ends.
- `pnpm run seed:users` (`node test-harnesses/integration.mjs cred-users`): runs `EnsureWorldUsers`
  only (creates or finds the six world user accounts, their roles, and Credentialing application
  rows, with no accrediting organizations), for first-run setup verification. Restart MJAPI
  afterward before signing in as any newly created user so `UserCache` picks up their roles.
Both scripts are idempotent when run twice in a row. `packages/IntegrationTests/src/world/load-world.ts`
calls `LoadGeneratedEntities()` from `@mj-biz-apps/common-entities` and `@mj-biz-apps/committees-entities`
so dependency-app entity subclasses are registered even when loaded via the client harness without
the package barrel.

`cred-operations` is server only for three reasons: `.3` writes one `EvaluationMode` with SQL
(the provider's `ExecuteSQL`, which GraphQL does not have), `.6` sets the static test seam
`CloneVersionToDraftServerOperation.FailAfterStandards` (it exists only in the server process, reached
through the class factory registration), and `.7`, `.9`, `.12` and `.20` need separate provider instances. The
program operations act as the world's `StaffA` (`staff.a@example.test`: only `Credentialing Staff`, a
membership of OrgA, where every scratch program is made), so they run under staff's row-filtered
permissions; organization setup acts as the world's `admin@example.test` (`Credentialing Admin`).
`cred-operations-wire.2` signs in as `staff.a@example.test` too. (Task 7's stand-in
`operations.staff@example.test`, which held `Developer` beside `Credentialing Staff`, is no longer
used; its `Developer` grant was removed from the dev database.)

`cred-operations.13` and `.14` delete run-unique accrediting organizations (made by `CreateOrganization`
with a run-unique staff user) as the admin: refused with `Remove this organization's members before
deleting it.` while the membership exists, deleted once the admin has deleted it (the BizApps Common
organization stays), then a program create into the deleted organization is refused with
`Record not found.`; and refused with `Remove this organization's programs before deleting it.` when
the organization has a program. The delete takes the organization's authoring lock, so its programs
check cannot interleave with a program create; **no integration check races the two**, and the unit
tests (`AccreditingOrganizationDelete.test.ts`) cover the ordering instead. Measured why: a create
needs its author's membership until its version is saved (MJ re-checks the staff row filter on the
program insert and on the version insert: deleting the membership mid-create gave `Access denied for
new MJ_BizApps_Credentialing: Programs record` or `… Program Versions record`, and the create rolled
back), and the admin can delete the organization only after deleting that membership. So an open
create that will commit is past its last membership check, and commits a few milliseconds later,
before the admin's membership delete and organization delete can both run. A ten-round race on two
provider instances (membership delete starting 40–150 ms after the create) split between "create
refused, organization deleted" and "program created, delete refused with the programs sentence", and
passed exactly the same with the delete's lock turned into a no-op (negative control, two runs), so it
could not fail and was not kept.

`cred-operations.16`–`.20` call `Credentialing.CreateCommittee` as `StaffA` for a scratch program of
OrgA: one committee, owned by OrgA's Common organization, `Active` and private, given to `StaffA` by
`Credentialing.GetCommittees` and not to `StaffB` (`.16`); a blank name, an unknown or malformed
type and a duplicate name (also by case or spaces) each give their sentence and create nothing (`.17`);
another organization's program, a random program ID and a caller with no membership each give `Record
not found.` (`.18`); a caller without `Credentialing Staff` gets `FORBIDDEN` (`.19`); two simultaneous
calls with one name on separate provider instances give one committee and one refusal with the
duplicate sentence (`.20`). Each check deletes the committees it created (as the context user), so
OrgA's committee list is left as it was. Negative control for `.20` (the operation's
`AuthoringLock.ForOrganization` call removed, then restored): it failed in two runs of two with
`exactly one CreateCommittee succeeds (ok | ok) — expected 1, got 2`; with the lock, 20/20.

`cred-operations-wire` proves the browser path: the shared contract classes of
`@mj-biz-apps/credentialing-core`, called with no provider (as a browser calls them) or with a second
`GraphQLDataProvider` session signed in through `POST /auth/dev-login`, against the running MJAPI.
Its precondition is that the world exists and MJAPI's user cache holds the world's role grants: run
`CRD-04 - Operations` once on the server transport, then `servers.sh restart api`, then the wire
bundle. Measured: `.1` FORBIDDEN for the `System` user on both operations, `.2` staff create a
program and get `REFUSED` + the guard's sentence for a blank label with no row left, `.3` an admin
sets up an organization and the new staff member's dev-login, made straight after the call returned,
lists `Credentialing Staff` in its roles.

Build `packages/IntegrationTests` (or `build:packages`) and push `metadata-tests` first. A
change to `packages/CoreEntitiesServer` needs a build and an MJAPI restart before anything that
goes through MJAPI sees it. The `mj test` process loads the built package itself, so it needs no
restart.

**The client harness never imports the package barrel.** `packages/IntegrationTests/dist/index.js`
registers the server entity subclasses (`LoadBizAppsCredentialingEntitiesServer()`, which also
loads `@memberjunction/sqlserver-dataprovider` through the authoring lock). Imported into the
GraphQL client process, those subclasses replace the classes a browser gets. Measured:
`GetEntityObject('MJ_BizApps_Credentialing: Standards')` returned `StandardEntityServer` through
the barrel, and the client class through a bundle module. MJ's rule for client dispatchers
(`mj/packages/TestingFramework/testing-integration/src/registry.ts`, B32) is to pair the
server-free `@memberjunction/testing-integration/client` bootstrap with a direct import of each
bundle's own module through the package's `./checks/*` subpath. `test-harnesses/integration.mjs`
does exactly that: it imports the client entity classes
(`packages/Entities/dist/index.js`) and then `dist/checks/<bundle>.checks.js` for each requested
bundle. Check modules therefore import nothing from
`@mj-biz-apps/credentialing-core-entities-server` except `import type`. Asking the client harness
for a server-only bundle fails with the `mj test run` command to use instead.

**Concurrency checks use separate provider instances, on the server transport.** Two saves begun
on one provider instance join one transaction, where a transaction-owned application lock is
re-entrant and proves nothing. `cred-version-rules.7`, `.8`, `.10`, `.11` and
`cred-standard-rules.7`, `.8` give each actor its own `ctx.Provider.CreateIndependentInstance()`
(`IntegrationTests/src/actors.ts`, `WithActors`). Each instance shares the pool and metadata but
has its own transaction stack, like MJAPI's per-request providers. `SQLServerDataProvider` implements it at
v6.2.2 (`mj/packages/SQLServerDataProvider/src/SQLServerDataProvider.ts:748`), so the client
transport was not needed for these checks.

- Started in the same tick (in either order), the activation in `.7` reached the version lock
  first in 29 of 30 rounds over three runs. Instrumented, both lock requests arrived within a millisecond and
  the second was granted only after waiting (`sp_getapplock` returned `1`), so the race was real
  but lopsided. `.7` therefore alternates which write leads and starts the other 5 ms later, while
  the leader's transaction is still open (a write here takes 30–40 ms). Every round still showed
  a grant after waiting, and the rounds split 5/5.
- Negative control (lock turned into a no-op, then restored): `.7` failed (both writes succeeded,
  leaving an Active version with an empty section), `cred-standard-rules.7` failed (the loser got
  SQL Server's duplicate-key text, not the rule's sentence) and `.8` failed once it ran five
  rounds. A single round of `.8` passed without the lock when row locks on the first insert
  happened to serialize the second request's read. That is why `.8` runs five rounds. Three
  Active-with-an-empty-section scratch versions from that control run remain in the dev database
  (scratch residue nothing reads).

## Remote operations (Task 7 discovery, MJ v6.2.2 source)

The five server-side writes (`Credentialing.CreateProgram`, `.CloneVersionToDraft`,
`.ReorderVersionTree`, `.CreateOrganization`, `.CreateCommittee`) are hand-written, code-only remote operations: a
contract class per operation in `packages/Core/src/operations` (key and types, no body) and a server
subclass per operation in `packages/CoreEntitiesServer/src/operations`. They have no
`MJ: Remote Operations` metadata row; `RemoteOperationEngineBase.IsInvokable` returns
`{ Invokable: true }` when no row exists (`mj/packages/MJCoreEntities/src/engines/RemoteOperationEngineBase.ts:83-87`).

**Which class the server runs is decided by registration order.** Both classes register under the
same key, `@RegisterClass(BaseRemotableOperation, <key>)`, with no explicit priority. For a priority of
0 the class factory assigns the highest existing priority for that key plus one
(`mj/packages/MJGlobal/src/ClassFactory.ts:264-293`), and lookup returns the highest priority
(`ClassFactory.ts:747-766`). The server subclass imports and extends its contract, so the contract's
decorator has always run first and the subclass always outranks it — the "last registration wins by
import order" rule of `mj/packages/MJCore/src/generic/baseRemotableOperation.ts:149-151`, the same as
`mj/packages/RecordCloning/engine/src/operations.ts:432-455` and
`mj/packages/MJCoreEntities/src/custom/operations/AuthorizationCheckOperation.ts:27`. The one
requirement is that the server package is loaded in the process: `LoadBizAppsCredentialingEntitiesServer()`
references the five classes so tree-shaking keeps them. Without it the key still resolves — to the
contract, whose default `InternalExecute` throws — and the caller gets `EXECUTION_ERROR`
`Remote operation '<key>' has no server implementation…` (seen in the failing-first run of `CRD-04`,
before the server package was rebuilt).

**Dispatch.** Server code calls `new XOperation().Execute(input, { provider, user })`;
`DatabaseProviderBase.InternalRouteOperation` → `DispatchRemoteOperationInProcess`
(`mj/packages/MJCore/src/generic/remoteOperationDispatch.ts:26-76`) creates the registered class by
key and runs `ExecuteServer`. A browser calls the same line with no options; `GraphQLDataProvider`
sends the `ExecuteRemoteOperation` mutation (`mj/packages/GraphQLDataProvider/src/graphQLDataProvider.ts:2248`)
and `ExecuteRemoteOperationResolver` (`mj/packages/MJServer/src/resolvers/ExecuteRemoteOperationResolver.ts:81-170`)
resolves the user, applies the metadata gate and routes through the request's own provider, so the
browser needs only the contract class.

**How a failure reaches the caller** (`baseRemotableOperation.ts:290-316`): `Authorize` returning
false gives `Success: false`, `ResultCode: 'FORBIDDEN'`, `Not authorized to run operation '<key>'`; a
thrown `RemoteOperationError(code, message)` gives `ResultCode: code` and `ErrorMessage: message`;
any other throw gives `EXECUTION_ERROR` and the error's message. The resolver copies
`success`/`resultCode`/`errorMessage` onto the wire and the GraphQL provider copies them back
(`graphQLDataProvider.ts:2296-2306`), so both tiers read the same `RemoteOpResult`. The operations
throw `RemoteOperationError('REFUSED', <entity>.LatestResult.CompleteMessage)` for the first refused
save, which also rolls back the operation's transaction (`OperationSupport.InTransaction`, which
refuses to run on a provider that is not a `DatabaseProviderBase`, because `RunInEntityTransaction`
would otherwise run the work without a transaction).

**Organization setup acts as the system user** (`UserCache.Instance.GetSystemUser()`, imported from
`@memberjunction/generic-database-provider`; the `@memberjunction/sqlserver-dataprovider` re-export is
marked deprecated at `mj/packages/SQLServerDataProvider/src/index.ts:9-19`). After the commit it
calls `UserCache.Instance.RefreshNow()`, not `Refresh(provider)`: `Refresh` stores the provider it is
given for every later self-refresh and timer (`mj/packages/GenericDatabaseProvider/src/UserCache.ts:170-189`),
which would rebind the process-wide cache to one request's provider; `RefreshNow` reloads through the
provider `SetupSQLServerClient` gave the cache at startup (`UserCache.ts:544-565`,
`mj/packages/SQLServerDataProvider/src/config.ts:30`). `POST /auth/dev-login` resolves users and their
roles from that cache only (`mj/packages/MJServer/src/auth/localDevAuth.ts:307-336`), which is what
`cred-operations-wire.3` reads back. On an instance with more than one MJAPI process, the others
pick the grant up from the cache's shared-store notice, its staleness check
(`cacheSettings.userCacheCheckIntervalSeconds`, default 300) or a restart.

**Committees create committees and memberships.** A version cannot be activated without a deciding
committee, the picker lists only committees of the program's organization, and `Credentialing Staff`
cannot open the Committees application (no `UI` role). Program Studio's `New committee` opens
Credentialing's own form (`bizapps-cred-new-committee-form`), offering the committee types Credentialing
reads, and creates through `Credentialing.CreateCommittee` (input `{ ProgramID, Name, CommitteeTypeID }`):
the program is read as the caller (`Record not found.` otherwise), the accrediting organization's
authoring lock is taken, the organization is read as the caller for its Common `OrganizationID`, and
`Committees.CreateCommittee` is called in-process as the caller with `IsPublic` false. Committees admits
the caller through `CredentialingCommitteeAccess` (registered at priority 10 over Committees' default
rule; inside one of Credentialing's own in-process calls it admits `Credentialing Staff` with a membership
of the accrediting organization behind the Common organization), checks the type and the name (unique among
the organization's committees that are not Dissolved, under its own organization lock) and saves the
row as the system user (`docs/isolation-read-paths.md`, "System-user work"). `Credentialing.SetCommitteeMember`
likewise creates the user and person itself and calls `Committees.SetCommitteeMember` with the person's
ID; Committees creates an Active term named for the years it spans (`2026`, `2026-2027`) when the
committee has none, replacing Credentialing's `Current`. `IsPublic` **0**: in BizApps Committees a
private committee is locked for a user who is neither Committees staff nor a member of it
(`command-center.component.ts`, `applyLockState`). The change history of the new rows names the system
user, not the staff member who asked for them; Committees logs the calling user to the server log. Proved by
`cred-operations.16` and `.17` on the server transport: the call succeeds as `StaffA`, the stored row has
`IsPublic` false and the Common organization behind `Sample Accrediting Body A` as its owner,
`Credentialing.GetCommittees` gives it to `StaffA` and not to `StaffB`, and the same name in upper case is
refused with the duplicate sentence. `cred-operations-wire.4` proves the read side over GraphQL as
`staff.a@example.test`: `Credentialing.GetCommittees` gives exactly the committees of the caller's
organization, another organization's ID answers `Record not found.`, and a direct read of
`Committees: Committees` is refused for want of permission (no Credentialing role holds one).

**`mj sync validate` does not exit.** `corepack pnpm exec mj sync validate --dir=metadata` prints the
report (`✓ Validation passed!`) and then stays running; run it under `timeout` and read the report.
`mj sync push` exits normally.

## Role grants and the user cache

MJAPI builds each request's user from an in-memory cache populated at startup
(`mj/packages/MJServer/src/context.ts`, `UserCache.Instance.Users`). Any role or
application grant applied while MJAPI is running is not seen by that user's
requests until the cache refreshes. In development, restart MJAPI after loading
test data or granting a role outside operations that refresh the cache
themselves, and before signing in as the affected user. `Credentialing.CreateOrganization` is
such an operation: it refreshes the cache of the MJAPI process that ran it. The `mj test` run creates
the world's grants (`admin@example.test` → `Credentialing Admin`; `staff.a`, `staff.b`,
`staff.none@example.test` → `Credentialing Staff`; `ui.only@example.test` → `UI`;
`applicant.a@example.test` → `Credentialing Applicant`) in its own process, so restart MJAPI after it before signing in as them or
running `cred-operations-wire`.

## Program Studio (Task 11)

**Loading.** Program Studio reads the program list in one `RunViews` call, then a program in two:
(1) the program, its versions (entity objects, because settings and status are saved from them) and
its outcomes; (2) every version's sections, standards, document requirements, stages and hooks, and the
catalogs the Settings tab lists (committee types, published intake forms, rubrics). Beside the second
call it makes one `Credentialing.GetCommittees` call for the committees of the program's accrediting
organization: no Credentialing role reads `Committees: Committees` in its own right, so the list comes
from that operation. After a committee is created from the Settings tab the page calls
`Credentialing.GetCommittees` alone again and keeps the version objects, so unsaved settings survive. Display rows are
`simple` with named `Fields`. Measured in the browser as `staff.a@example.test` on the 12-section placeholder program: opening
it from the list issues exactly two `RunViewsQuery` requests (three views, then eight) and one
`ExecuteRemoteOperation` request for `Credentialing.GetCommittees`; the other requests in that window
are Explorer's own workspace save, its read of `MJ: Workspaces` after the save, and its
cache-invalidation check. Creating a committee from the Settings tab issues
`Credentialing.CreateCommittee` and then `Credentialing.GetCommittees`, and the new committee is
selected in the deciding-committee list.

**Why two calls and not one.** The first version filtered the tree by
`ProgramVersionID IN (SELECT … FROM [__mj_BizAppsCredentialing].[vwProgramVersions] …)`. MJAPI refuses
that from a browser for a user whose read of the subqueried entity is row-filtered:
`Invalid ExtraFilter: entity 'MJ_BizApps_Credentialing: Program Versions' is row-level-security
filtered for you — SQL that reads its base view directly cannot apply that filter; read that entity
with RunView`. A browser filter must not read a row-filtered entity's view in a subquery; the second
call carries literal ID lists instead (`packages/Angular/src/lib/staff/program-studio/studio-data.ts`).

**How a refused write reaches the screen.** A refused single-record `Save()` or `Delete()` comes back
from MJAPI as a GraphQL error whose message is the entity's `LatestResult.CompleteMessage`
(`mj/packages/MJServer/src/generic/ResolverBase.ts`, `DeleteRecord`); `GraphQLDataProvider` copies it
into the client entity's `LatestResult.Message` and returns `false`
(`mj/packages/GraphQLDataProvider/src/graphQLDataProvider.ts`, `Delete`). The widgets show
`LatestResult.CompleteMessage` beside the control that caused it. A remote operation's refusal is its
`ErrorMessage`. MJ's provider also logs each refusal to the browser console (`[GraphQL] ExecuteGQL
error caught`, then the sentence); those console errors are expected for a refused write.

**URL.** The open program and version are `?programId=…&versionId=…`; the resource writes them with
`UpdateQueryParams` when the page emits `SelectionChanged` and applies them in `OnQueryParamsChanged`.
A `programId` the user cannot read shows `Program not found` (`This program does not exist, or you do
not have access to it.`), the same as an ID that does not exist, and the URL keeps the pasted IDs.

The page emits after **every** load that found the program (`StudioUrl.SelectionAfterLoad`,
`packages/Angular/src/lib/staff/program-studio/studio-url.ts`), not only after a click. Why: on a full
page load of a URL without query params (for example `/app/credentialing/Program%20Studio`), MJ v6.2.2
restores the saved tab with its own saved `queryParams` ("a bare deep link to an open tab keeps that
tab's saved state", `mj/packages/Angular/Explorer/explorer-core/src/lib/shell/deep-link-workspace.ts`)
and does not write the URL while starting from a URL (`ShellComponent.syncUrlWithWorkspace` returns
while `urlBasedNavigation` is set). The resource received the restored program through
`GetQueryParams`/`OnQueryParamsChanged`, so the address bar stayed bare. Writing the selection back with
`UpdateQueryParams` updates the tab configuration; `WorkspaceStateManager.UpdateConfiguration` always
publishes, and the shell then rebuilds the URL (`buildResourceUrl`). Measured: the bare URL becomes
`?programId=…&versionId=…` of the restored program; selecting a version, Edit in draft and deleting a
draft each leave the URL naming what is shown; a reload keeps URL, program and version; the copied URL
opened in a fresh browser context as staff-a shows that program and version even when the user's saved
workspace holds another version; as staff-b it shows `Program not found`.

## Organization setup and the nav bar

MJ v6.2.2 has no call by which an application tells the shell its nav items changed (no such method on
`BaseApplication`, `mj/packages/Angular/Explorer/base-application/src/lib/base-application.ts`). The nav
bar calls `GetNavItems()` again on every `WorkspaceStateManager.Configuration` emission
(`AppNavComponent.ngOnInit`, `explorer-core/src/lib/shell/components/header/app-nav.component.ts:146-157`).
So after `Credentialing.CreateOrganization` succeeds, `CredentialingOrganizationSetupResource` reloads
the cached standing (`StandingService.Reload`) and retargets **its own tab** to the item the new standing
shows (`AreaNav.RetargetTab`): `WorkspaceStateManager.UpdateTabTitle` and
`UpdateTabConfiguration(tabId, { navItemName })`. That configuration change rebuilds the nav bar from the
reloaded standing and makes the shell rewrite the URL to `/app/credentialing/New%20organization`. The
component is kept (the tab container's content signature, `getTabContentSignature`, does not include
`navItemName`), so the success sentence stays. Measured on this database (organizations already exist):
the admin opened `/app/credentialing/Set%20up%20organization`, created `Sample Accrediting Body C`, and the
URL and browser title became `New organization` without a reload, with the success sentence on screen.
The 0 → 1 transition itself (the label changing from `Set up organization`) is proven by unit test
(`standing.service.test.ts`, "after the first organization is created …"); it was not re-run in the
browser because this database has organizations and none is rebuilt for it.

## Applicant world, the sample Active version and operation-only writes (B2 Task 3)

**"The sample Active version"** is version `2026` of `Sample Applicant Program` (OrgA, prefix `SAP`,
deciding committee `Sample Accrediting Body A Standards Committee`, one section of three standards,
one document requirement). B1's world holds only Draft versions, one Draft per program is a rule, and
B1's checks treat `Sample Certified Practitioner` 2027 as a Draft, so the Active version is a program
of its own. The world loader builds it as a Draft and activates it once (`ensureActiveProgram`,
`packages/IntegrationTests/src/world/load-world.ts`); later loads find it Active. OrgB has the same
shape in `Sample Program B Applicants` 2026 (prefix `SPA`, two standards), whose deciding committee
`Sample Accrediting Body B Standards Committee` is owned by OrgB's Common organization and created the
way CommitteeA is. `cred-isolation.9` asserts staff-b reads exactly CommitteeB and never CommitteeA.

**The applicant world** (`WorldApplicants`, `world/applicant-world.ts`):

| Subject | Organization | Contacts (all `Credentialing Applicant` only, with the Credentialing app row) | Application |
|---|---|---|---|
| `Sample Applicant One` | OrgA | `applicant.a@example.test` (Primary), `applicant.two@example.test` (Staff) | Draft on `Sample Applicant Program` 2026, 3 Empty responses |
| `Sample Applicant Two` | OrgA | `applicant.b@example.test` (Primary) | Draft on the same version, 3 Empty responses |
| `Sample Applicant Org B` | OrgB | `applicant.orgb@example.test` (Primary) | Draft on `Sample Program B Applicants` 2026, 2 Empty responses |

Each subject has a BizApps Common person as its party record (`PartyEntityID` = `MJ_BizApps_Common:
People`, found by email) and contacts recorded as invited by staff-a (OrgA) or staff-b (OrgB): only
states an invitation could create. Everything is found by natural key, so a second load creates
nothing (`cred-world.1` compares the row counts of subjects, contacts, applications, responses,
committees and Common people before and after a second load).

**Applicant data is written only through an operation.** The nine applicant-data entity subclasses
refuse every save and delete that is not made through `OperationWrite.Run`'s scope
(`packages/CoreEntitiesServer/src/guards/OperationWrite.ts`) with `This record is changed only
through the application's own actions.` — for staff and the system user too. So:

- the world's applicant rows are written on the **server transport only**: the package barrel
  (`packages/IntegrationTests/src/index.ts`, loaded by `mj test run`) registers a writer that runs
  `OperationWrite.Run` as the system user. `pnpm run seed:dev` (GraphQL, client harness, which never
  loads the barrel) **finds** the applicant world; when it is missing it fails with the
  `mj test run --name "CRD-06 - World"` command to run first. On a rebuilt database run the `CRD-*`
  rows before `seed:dev`, as "First run on the rebuilt database" already orders;
- check code that needs applicant rows (`CRD-07`, `CRD-08`) writes them through `OperationWrite.Run`.

**Common activity log in the test process.** Creating a Common person runs BizApps Common's
`Common.LogActivity` entity action. Its class is in `@mj-biz-apps/common-server`, which MJAPI loads
(`mj/mj.config.cjs` `dynamicPackages`) and the `mj test` process does not, so the first world load in
that process logs `Could not find a class for action Common.LogActivity` once per new person; the
person is saved, and no activity row is written for it. Through MJAPI (Task 4's invitations) the
action runs.

**Lock wait: 14 s, not 15 s.** `AuthoringLock` waits `LOCK_TIMEOUT_MS` = 14 000 ms
(`packages/CoreEntitiesServer/src/guards/AuthoringLock.ts`). mssql's default request timeout is
15 000 ms (`node_modules/mssql/lib/tedious/connection-pool.js:43`), which applies to any pool that sets
none, the `mj test` harness pool among them
(`mj/packages/TestingFramework/testing-integration/src/bootstrap.ts`); with a 15 000 ms lock wait, a
waiter there failed with `Timeout: Request failed to complete in 15000ms` instead of the lock's
sentence (measured, `cred-subject-isolation.9`). MJAPI's request timeout is 30 000 ms. Each lock family
has its own sentence (`AUTHORING_LOCK_BUSY_REASON`, `USER_EMAIL_LOCK_BUSY_REASON`,
`APPLICATION_LOCK_BUSY_REASON`): an applicant never reads one about changing a program.

**Service registry and background providers.** `CredentialingServices`
(`packages/CoreEntitiesServer/src/services/CredentialingServices.ts`) holds what `packages/Server`
provides (provider factory, invitation issuer, evidence store, text extractor, recognizer, reader,
notifier); a getter for a service nobody registered throws `The <name> service is not registered on
this server.` `InBackground` gives each unit of work its own provider from the registered
`IsolatedProviderFactory` and releases it through the factory. The factory interface has
`Release(provider)` beside the plan's `Create()`, so `InBackground` releases exactly what it was
given. Registering `CreateIndependentInstance` / `ReleaseIndependentInstance` on
`CredentialingServices.Providers` in `packages/IntegrationTests/src/index.ts` lets
`cred-subject-isolation.8` run and pass in `mj test run`.

## Magic-link invitations and registered server services (B2 Task 4 Step 3 discovery)

Verified from MJ v6.2.2 (`mj/packages/MJServer/src/index.ts:204-206, 1414-1428`,
`mj/packages/MJServer/src/auth/magicLink/MagicLinkService.ts`, `mj/packages/MJServer/src/auth/magicLink/magicLinkCore.ts:72-85`,
`mj/packages/MJServer/src/isolatedProvider.ts`, `mj/packages/MJCoreEntitiesServer/src/custom/MJUserEntityServer.server.ts:136-150`):

- **Obtaining `MagicLinkService` in `packages/Server`:** Open App server packages load before `serve()`
  creates `ServerExtensionLoader`. Calling
  `GetServerExtensionLoader()?.Services.GetService<IServerExtensionMagicLinkService>(SERVER_EXTENSION_CORE_SERVICE_KEYS.MagicLink)`
  (`'MJ:MagicLinkService'`) lazily inside `MagicLinkInvitationIssuer.IssueApplicantLink` retrieves the
  running MJAPI `MagicLinkService` once HTTP serving starts.
- **`mj test run` vs. MJAPI:** `bizapps-credentialing/mj.config.cjs` has no `dynamicPackages` block, so
  `mj test run` does not load `@mj-biz-apps/credentialing-server` automatically and never starts MJAPI's
  HTTP/`MagicLinkService` stack. However, `Metadata.Provider` (`SQLServerDataProvider` / `DatabaseProviderBase`)
  supports `CreateIndependentInstance()` and `ReleaseIndependentInstance()` (the exact mechanism behind
  `CreateIsolatedProvider`). `packages/IntegrationTests/src/index.ts` registers that `Providers` factory
  for `mj test run` (without importing `@memberjunction/server`, which runs `LoadConfig()` at import time
  and would break unit tests), so `cred-subject-isolation.8` runs and passes with 0 skips, while
  `cred-invite` registers a fixture `InvitationIssuer` and `cred-invite-wire` verifies live link issuance,
  `POST /magic-link/redeem?format=json`, invite metadata, and parallel new-email locking against running
  MJAPI on port `4050`.
- **`Space Participant` must be grantable (C9).** Linking a subject contact to a user grants it Collaboration's
  `Space Participant` (`SubjectContactEntityServer`). `MagicLinkService.isProtectedAccount` refuses to redeem a link
  for an existing account holding any role outside `restrictedRoleName`, `grantableRoleNames` and the invited role, so
  without `'Space Participant'` in `grantableRoleNames` every contact's re-issued or second invitation fails with "This
  email matches an existing privileged account; magic-link provisioning was blocked."
- **Principal for provisioning and invites:** `MJUserEntityServer` refuses user creation unless
  `contextUser.Type === 'Owner'`, and `CanIssueInvites` / `isInviterActive` require an active user whose
  role is in `inviteIssuerRoleNames` or an `Owner`/`Developer` allowed by core entity permissions on
  `MJ: Magic Link Invites`. The `System` user (`not.set@nowhere.com`, `Type = 'Owner'`, `IsActive = 1`)
  and `magicLink.contextUserForProvisioning` pass all checks, while `'Credentialing Staff'` has been
  removed from `magicLink.inviteIssuerRoleNames` (`[]` in local `../mj/mj.config.cjs`).
- **Required host configuration (`mj.config.cjs`):** `magicLink.enabled: true`,
  `magicLink.inviteIssuerRoleNames: []`, `magicLink.grantableRoleNames` including
  `'Credentialing Applicant'` and `'Space Participant'` (plus `'Magic Link Baseline'` as baseline role), `magicLink.explorerUrl`
  pointing to Explorer (`http://localhost:4251`), and `magicLink.contextUserForProvisioning` pointing to an
  active `Owner` user (`System` when unset).

## Evidence storage, routes and text extraction (B2 Task 7)

### How the routes are published and who calls them (Step 1 discovery, MJ v6.2.2)

- **Discovery from the package.** `mj/packages/ServerBootstrap/src/index.ts` (`collectServerExtensions`)
  reads the `MJ_SERVER_EXTENSIONS` named export (`MJ_SERVER_EXTENSIONS_EXPORT`,
  `mj/packages/ServerExtensionsCore/src/collect.ts:16`) of every Open App server package it loaded
  from `dynamicPackages.server`; `package.json` `memberjunction.serverExtensions` is only the fallback
  when the export yields nothing, so it is **not** needed. `packages/Server/src/index.ts` exports one
  entry `{ Enabled: true, DriverClass: 'CredentialingEvidenceExtension', RootPath: '/credentialing',
  Phase: 'post-auth' }` and `EvidenceRouteExtension` overrides `DefaultPhase` to `'post-auth'`. Nothing
  was added to `mj/mj.config.cjs`. Measured in `logs/mjapi.log` after `servers.sh restart api`:
  `@mj-biz-apps/credentialing-server: +1 resolver path +1 server extension`, `CredentialingEvidenceExtension
  at /credentialing (enabled, POST-AUTH; …)`, `Server extension 'CredentialingEvidenceExtension'
  initialized (post-auth): Credentialing evidence routes mounted at /credentialing (storage account:
  Credentialing Evidence (Local Disk))`, `Routes: POST /credentialing/evidence, GET
  /credentialing/evidence/:documentId/content`.
- **The caller.** Post-auth extensions mount after `CreateUnifiedAuthMiddleware`
  (`mj/packages/MJServer/src/index.ts:1549-1580`), which sets `req.userPayload` (`UserPayload`, its
  `userRecord` the `UserInfo`) or answers `401` itself (`mj/packages/MJServer/src/context.ts:727-790`).
  The route reads only `req.userPayload.userRecord` (checked to be a `UserInfo`); it never takes a user
  ID from the request. A request without a token is answered `401 {"error":"Authentication required"}`
  by MJAPI before the route runs (`cred-evidence.6`).
- **Magic-link sessions.** `BuildMagicLinkSessionUser` (`context.ts:232`) returns the named user
  (adding only a resource scope or anonymous roles); `mj_app_id` is a claim only, and nothing in
  MJServer restricts which routes a magic-link session may call. Measured: every applicant request in
  `cred-evidence` uses a magic-link session minted by the dev Owner and redeemed, and is admitted.
- **The provider.** MJAPI creates per-request providers only in the GraphQL context
  (`ContextFunction`, `context.ts`); an extension route gets none. Each request therefore takes a
  provider from `CredentialingServices.Providers` (`CreateIsolatedProvider`) and releases it when the
  request settles (`EvidenceRoutes.onOwnProvider`), so the upload's transaction and subject lock never
  share a provider with another request.

### Storage (Step 2 discovery)

- `FileStorageEngine.UploadFile` (`mj/packages/MJStorage/src/FileStorageEngine.ts:463`) needs `content`,
  `fileName`, `mimeType`, `contextUser`, and takes `storageAccountId`, `pathPrefix` and `provider`.
  Without `storageAccountId` it uses `ResolveStorageAccount()`: the first active account, else the first
  account of any kind (`:307-316`) — so the evidence store always names its account. It writes the object
  through the account's driver (`GetDriver` → `InitializeDriverWithAccountCredentials`,
  `mj/packages/MJStorage/src/util.ts:186`), then saves the `MJ: Files` row as `contextUser`.
- A driver needs: an `MJ: File Storage Providers` row whose `ServerDriverKey` is the driver's
  `@RegisterClass(FileStorageBase, …)` key (resolved by `ResolveStorageDriver`, `util.ts:62`), and an
  `MJ: File Storage Accounts` row on it. `FileStorageAccount.CredentialID` is NOT NULL (sqlcmd,
  `sys.columns`), so an account needs an `MJ: Credentials` row; its decrypted `Values` are passed to
  the driver's `initialize`. An account with **no** `MJ: File Storage Account Permissions` rows is open
  to every signed-in user (`StorageAccessEvaluator.ACCOUNT_WITHOUT_PERMISSION_ROWS_IS_OPEN`).
- Before this task (sqlcmd): `__mj.FileStorageAccount` had **0 rows**, `__mj.[File]` 0 rows; the eight
  provider rows were MJ's own (all inactive except `External URL`). No usable account existed.
- `pnpm run dev:storage` (`scripts/dev/ensure-dev-storage.mjs`, root from `--root` or
  `CREDENTIALING_EVIDENCE_STORE_ROOT`; this instance: `CREDENTIALING_EVIDENCE_STORE_ROOT=<mj-work>/evidence-store`)
  creates, as the system user through entity objects: the credential type `Credentialing Local Disk
  Storage` (`RootDirectory`), the credential `Credentialing Evidence Local Disk` (its `Values` stored
  encrypted, `$ENC$…`, checked with sqlcmd), the provider `Credentialing Local Disk` (ServerDriverKey
  `Credentialing Local Disk Storage`), the account `Credentialing Evidence (Local Disk)`, and one
  permission row for the System user (Read and Write), which closes the account to everyone else. No
  credentialing role gets a row. It sets `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT` and
  `CREDENTIALING_EVIDENCE_STORE_ROOT` in `../mj/.env` (only those two lines). A second run finds every
  row and creates nothing. Because it is the only account on this instance, any MJ feature that uploads
  without naming an account would also use it (under its own `artifacts/` prefix, which the evidence
  orphan sweep never touches).
- With `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT` unset, MJAPI logs `Credentialing: evidence uploads answer
  503 because no storage account is configured. Set CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT …` and the
  upload answers `503 {"Message":"Document storage is not configured on this server."}` (measured once by
  commenting the line out, restarting, and posting the text PDF as the evidence contact; then restored).

### Text extraction runs in a child process, not a worker thread

Plan Task 7 named a `worker_thread` with `resourceLimits: { maxOldGenerationSizeMb: 512 }`. Measured on
Node 24.15: three copies of the inflation-bomb DOCX (`word/document.xml` = 300 MB of tiny paragraphs)
parsed at once in three workers ended the **whole process** in 2 of 10 runs with `FATAL ERROR: Reached
heap limit … JavaScript heap out of memory`; the native stack ends in `node::worker::Worker::Run`, i.e.
V8's `FatalProcessOutOfMemory` raised from a worker isolate. In MJAPI that would stop the server. So
`WorkerTextExtractor` forks `text-extractor.worker.js` per file with `--max-old-space-size=512`, sends
the bytes over IPC, kills it after 30 s, and runs at most two at once. With that: 10 of 10 runs of three
concurrent bombs answered `Could Not Read`, the parent process stayed at about 100 MB RSS (it was
1.7 GB with workers), and a 50 ms timer on the parent kept firing.

**pdf.js and Node's Buffer pool.** `ParsePdf` failed with `bad XRef entry` on the 1 037-byte fixture
PDF, and a later call returned another file's page count. Cause: pdf.js 1.10 (inside `pdf-parse`)
builds sub-streams from `bytes.buffer` and ignores `byteOffset`; its message-port clone copies the input
with `new Buffer(value)`, and a copy under 4 KB lands inside Node's shared 8 KB pool at a non-zero
offset. The parser process sets `Buffer.poolSize = 0` first, after which every call parsed correctly.
Files of 4 KB and more were never affected.

### Fixtures

`scripts/dev/make-evidence-fixtures.mjs` generates every evidence fixture (invented content only) into
`packages/Server/src/evidence/__fixtures__/`. All are committed except `inflation-bomb.docx`: DEFLATE
cannot compress better than about 1 000 : 1, so the bomb is about 0.9 MB; it is gitignored and generated
on first use by the unit tests and `cred-evidence`.

### Running the evidence checks

```sh
corepack pnpm --filter @mj-biz-apps/credentialing-server run test        # extractor, local disk driver, routes
corepack pnpm --filter @mj-biz-apps/credentialing-core-entities-server exec vitest run src/__tests__/EvidenceIntake.test.ts
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-11 - Evidence"   # 5 checks
../servers.sh restart api                  # from the workspace parent, once, after CRD-11 first creates applicant.evidence@example.test
corepack pnpm run test:integration cred-evidence                                                  # 11 checks, HTTP
```

`cred-evidence-rules.14` was checked against a negative control: with the re-check inside the
transaction removed (`EvidenceIntake.write`), it failed with `expected the upload to be refused`;
restored, it passed.

## The reading queue: scan recognition and evidence reading on Gemini (B2 Task 9)

### Step 1 discovery: the prompt runner, file inputs and Gemini (MJ v6.2.2)

- **Running a stored prompt from server code.** `AIPromptRunner.ExecutePrompt(params)`
  (`mj/packages/AI/Prompts/src/AIPromptRunner.ts:302`, package `@memberjunction/ai-prompts`) with an
  `AIPromptParams` (`@memberjunction/ai-core-plus`, `CorePlus/src/prompt.types.ts:368`): `prompt` (the
  entity, from `AIEngineBase.Instance.Prompts` after `AIEngineBase.Instance.Config(false, user)`,
  `@memberjunction/ai-engine-base`), `data` (template variables), `contextUser`,
  `conversationMessages` + `templateMessageRole: 'system'` (the rendered template is the system message,
  the conversation follows). The run's ID is `result.promptRun.ID` (`AIModelRunResult.promptRun`,
  `CorePlus/src/model-run.types.ts:39`). `ExecutePrompt` does not throw: every failure returns
  `success: false` with `errorMessage` (`AIPromptRunner.ts:478-539`). `packages/Server/src/reading/PromptRunner.ts`
  wraps this as `MJStoredPromptRunner`.
- **Template escaping.** The template engine HTML-escapes variables by default. Measured through
  `RunAIPrompt`: a document text containing `&` reached Gemini as `&amp;` (`AIPromptRun.Messages`), so a
  quoted excerpt would not be found in the stored text. `MJStoredPromptRunner` sets
  `params.templateAutoescape = false` (`AIPromptRunner.RenderOptions`, `:171`).
- **Attaching a PDF or image.** A user message whose `content` is an array of `ChatMessageContentBlock`
  (`mj/packages/AI/Core/src/generic/chat.types.ts:28`): a `file_url` (PDF) or `image_url` block holding a
  `data:<mime>;base64,…` URL, with `mimeType`. The Gemini driver turns any media block with a data URL
  into an `inlineData` part with that MIME type (`mj/packages/AI/Providers/Gemini/src/index.ts:1201-1253`,
  `mjContentBlockToGeminiPart`); it never uploads through Google's File API. Measured live through
  MJAPI's `RunAIPrompt` mutation (system API key): `scanned-page.pdf` (2 029 bytes) and
  `printed-paragraph.png` were transcribed exactly (`[Page 1] THE PRACTICE REVIEWS ITS / WRITTEN SAFETY
  POLICY / EVERY TWELVE MONTHS.`), runs `98F2BE12-…`, `55DDA616-…`.
- **Request size.** The prompt runner enforces no media size (modality limits are read for agents only,
  `BaseAIEngine.ts:2700-2780`). The model row declares `File` input `application/pdf` with
  `MaxSizeBytes` 20 971 520 (`__mj.AIModelModality`, Gemini 3.8 Flash). Measured: a one-page image-only
  PDF of 18 750 668 bytes (just under `RecognitionRules.MaxBytes` = 18 874 368; 25 000 892 base64
  characters inline) was accepted and answered (`[Page 1] [no text]`, run `63AB121B-…`, 5.1 s). So
  `RecognitionRules.MaxBytes` is unchanged. Note: the runner stores the conversation messages, file
  included, in `AIPromptRun.Messages` (`storedMessagesJSON`, `:4285`): that run's row holds 50 MB.
  Credentialing roles hold no permission on `MJ: AI Prompt Runs`.
- **JSON output in prompt metadata.** `ResponseFormat: 'JSON'`, `OutputType: 'object'` and an
  `OutputExample` (the CHECK `OutputType <> 'object' OR OutputExample IS NOT NULL` requires it), with
  `ValidationBehavior`. `Warn` is used: a reply that does not parse is returned as text and
  `PromptEvidenceReader.ParseReaderAnswer` decides (`NothingFound` with the run ID), instead of the run
  failing and reading as "could not run".
- **No model or credential.** Selection throws `No suitable model found for prompt …`, caught by
  `ExecutePrompt` (`success: false`, no prompt run). `MJStoredPromptRunner` maps that prefix to
  `No AI model is available on this server.`; any other failure to `The assistant service could not be
  reached.`; a missing prompt to `The assistant is not set up on this server.` Only no model and a
  missing prompt are `CouldNotRun` (the document reads `Could Not Run` when recognition, or every read,
  returned it; the boot sweep and `Read again` retry it). Every other failure (rate limit, timeout,
  vendor or transport error) is `Failed` (`FailedRunResult`): the queue commits what the other reads
  found, marks the document `Failed` with the retry sentence, and the 5-minute sweep reads it again
  until `ReadingQueue.MaxAttempts`. Retries are spaced: a `Failed` document waits
  `ReadingQueue.RetrySpacingMinutes` (10) per attempt already made, so three attempts span about half
  an hour. A server start resets every `Failed` and `Could Not Run` document to `Pending` with its
  attempts back to zero, the one automatic second chance a final failure gets.
- **`RequireSpecificModels: true` on both prompts.** With it false, `SelectionStrategy: 'Specific'`
  appends power-matched fallback models when the listed ones lack credentials
  (`BaseModelRunner.ts:711-726`). Measured: with both of the reader's prompt-model rows pointed at
  uncredentialed models, the run silently used Gemini 3.1 Flash-Lite. A fallback model need not accept a
  PDF part, and "no model" could never surface as `Could Not Run`, so both prompts require their listed
  models. A host with another vendor edits the prompts' model lists (metadata), not code.
- **Gemini rows in this database.** Active `Google` inference rows (`GeminiLLM`): Gemini 2.5 Flash,
  2.5 Flash-Lite, 2.5 Pro, 3 Flash, 3.1 Flash-Lite, 3.1 Pro, 3.5 Flash, 3.5 Flash-Lite, 3.6 Flash,
  3.7 Flash, 3.8 Flash, 4 Argon (plus Gemma). Only **Gemini 3.8 Flash** has `MJ: AI Model Modalities`
  rows, among them `File` input `application/pdf` and `Image` input. Both prompts list Gemini 3.8 Flash
  (priority 10) then Gemini 3.5 Flash (priority 5), vendor Google; every live run recorded here was
  served by Gemini 3.8 Flash. The key is `AI_VENDOR_API_KEY__GeminiLLM` in `../mj/.env` (never printed).
- **Live confirmation, one run each through MJAPI's server code:** `Credentialing: Evidence Reader`
  answered valid JSON with the excerpt verbatim (run `26C0A4EF-…`, 607 prompt tokens);
  `Credentialing: Scan Reader` transcribed the scan (above).

### How it runs

- The prompts are metadata (`metadata/prompts/.credentialing-reading-prompts.json`, templates under
  `metadata/prompts/templates/`, the reader's output example under `metadata/prompts/output/`), pushed
  with `corepack pnpm exec mj sync push --dir=metadata --ci` then `corepack pnpm run metadata:strip-sync`.
  The push creates the templates' `MJ: Template Params` rows itself. MJAPI caches prompts and prompt
  models (`AIEngineBase`): **restart MJAPI after a push.** A change saved through MJAPI itself (its
  GraphQL mutations) reaches the cache without a restart, but not at once: a `Read again` 1 s after
  restoring the reader's model rows still saw the old list; one 35 s later used Gemini (measured).
  No cache broadcast is configured on this instance, so a change from another process needs a restart.
- MJAPI starts the queue from `EvidenceRouteExtension.OnAllExtensionsMounted`
  (`packages/Server/src/reading/background.ts`): it registers the upload nudge, runs the boot sweep 10 s
  later and then sweeps every 5 minutes (log: `Credentialing: reading queue started (boot sweep in 10 s,
  then every 5 minutes).`). A server whose `serverRole` is `api` does not start it.
- The first boot after this task read the 89 waiting documents of earlier checks: 82 with no bound
  standard became `0 passages found for 0 standards.` with no model call, and the 7 waiting scans were
  recognized on Gemini. Any later `Pending`/`Running`-stale document is picked up within 5 minutes
  without a person acting; a document set to `Pending` before a restart was read at boot (measured:
  process start 23:03:15Z, reader runs 23:04:06Z, attempt 1).
- `mj test run` registers no nudge and no timer; checks call `ReadingQueue.DrainOnce` / `Sweep` with
  `ReadingQueue.Seams.OnlySubjectIDs` set to their own scratch subjects, so fixture answers never reach
  another document. The check process holds back the `credentialing.reading` messages its uploads publish
  (`packages/IntegrationTests/src/queue-hold.ts`), so no live message names those documents, and it sets
  `ReadingQueue.Seams.SafetyNetGraceMinutes` so the sweep's safety net takes them without the 10-minute wait.

```sh
corepack pnpm --filter @mj-biz-apps/credentialing-core-entities-server exec vitest run src/__tests__/ReadingQueue.test.ts   # 22 tests
corepack pnpm --filter @mj-biz-apps/credentialing-server exec vitest run src/reading                                       # 17 tests
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-12 - Reader"                               # 10 checks
corepack pnpm run -s persona applicant-reading      # the reading persona (Sample Reading Applicant)
```

The world's `Sample Reading Program` 2026 (OrgA) has R.1 (Prefill) and R.2 (Locate) bound to `Safety
policy` by one `Document Extraction` source each (written through the entity on the Draft version
before the loader activates it), R.3 (Manual) unbound, and `Other record` with no bound standard. Its
subject `Sample Reading Applicant` has the contact `applicant.reading@example.test`.

## Prefill resolution: write cost and record-change overhead (B2 Task 10)

- **Why `TransactionGroup` was slower than direct entity saves.** `PrefillRunner.RunForApplication`
  runs inside `OperationWrite.Run` (`RunInEntityTransaction`), which already holds one SQL Server
  transaction. Enlisting 300 writes (150 `StandardResponse` updates + 150 `ResponseCitation`
  inserts on a 150-standard application) in `TransactionGroup` (`BatchedSubmit = true` or `false`,
  chunk sizes 3–300) measured **5,400–7,559 ms** because `SQLServerTransactionGroup` replaces
  parameters with inline SQL literals and appends unique `_<guid>` table suffixes on each item,
  busting SQL Server's plan cache on every write (`mj/packages/SQLServerDataProvider/src/SQLServerTransactionGroup.ts`).
- **Direct entity saves + pre-loaded authoring + concurrent reads.** Pre-loading the version's
  `Standard` and `ResponseSource` rows before acquiring the subject lock (the lock does not protect
  authoring), running `loadStateInsideLock` and `DocumentExtractionEvaluator.Evaluate` concurrently
  inside the lock, skipping `Unchanged` rows, and calling `OperationWrite.Save` directly inside the
  single ambient transaction (`SkipEntityAIActions: true`, `SaveReturnMode: 'datestamps_only'`)
  dropped the isolated 150-standard run to **2,883 ms** (`SQL: 2,725 ms`, `JS/RunView: 158 ms`:
  6 read queries completing by `+78 ms`, 150 `StandardResponse` updates `1,353 ms` / `9.0 ms` avg,
  150 `ResponseCitation` inserts `~1,200 ms` / `8.0 ms` avg).
- **Where the remaining time goes (`spCreateRecordChange_Internal`).** Profiling the same 300
  entity saves with `EntitySaveOptions.SkipRecordChanges` isolates the platform audit cost on this
  ARM64 Docker SQL Server instance:
  - Both `StandardResponse` and `ResponseCitation` recording `RecordChange` (production NFR-3.1): **~2.9–3.6 s** warm (`3,572 ms` in paired save microbenchmark).
  - `SkipRecordChanges: true` on `ResponseCitation` only: **2,007 ms** (`1,508 ms` responses + `448 ms` citations).
  - `SkipRecordChanges: true` on both: **602 ms** (`318 ms` responses + `264 ms` citations).
  Thus **~83% (~2.5–3.0 s)** of the 300-write lock duration is MJ's per-save `INSERT INTO
  @ResultChangesTable EXEC [__mj].spCreateRecordChange_Internal` inside `WrapSaveCallWithRecordChange`.
  We keep `TrackRecordChanges` active on every credentialing entity (including `ResponseCitation`) to
  preserve NFR-3.1's complete audit trail; any future plan needing sub-second 150-standard bulk
  prefills would need platform-level batched record-change writing.

## Notifications without `UI` (B2 Task 11 Step 3 discovery)

Verified from MJ v6.2.2 (`mj/packages/Communication/notifications/src/NotificationEngine.ts:118-300`,
`mj/packages/MJCoreEntities/src/engines/UserInfoEngine.ts:170-257, 297-382, 1434-1436`,
`mj/packages/Angular/Explorer/explorer-core/src/lib/user-notifications/user-notifications.component.ts:451-524, 655-813`,
and `metadata/entity-permissions/.core-entity-permissions.json`):

- **How `NotificationEngine` is configured and which user writes:** `NotificationEngine.Instance`
  (package `@memberjunction/notifications`) is a `BaseEngine` singleton. Calling
  `NotificationEngine.Instance.Config(false, systemUser, Metadata.Provider)` configures
  `UserInfoEngine.Instance` (loading `MJ: User Notification Types`, `MJ: User Notification
  Preferences`, etc. without a per-user filter on the server `Database` provider) and loads `MJ: Scoped
  Notification Configs`. Passing `Metadata.Provider` (never a short-lived isolated provider from
  `CreateIsolatedProvider()`, because `BaseEngine` caches `_provider` as `ProviderToUse` across
  calls) ensures the engine's provider stays alive across requests. `createInAppNotification`
  (`NotificationEngine.ts:276`) calls `md.GetEntityObject('MJ: User Notifications', contextUser)` and
  saves as `contextUser` (`SystemUser`). An applicant holds `CanCreate: false` on `MJ: User
  Notifications`, so running as `SystemUser` after the submission transaction commits is required.
- **How staff without `UI` read and open the notification:**
  - `Credentialing Staff` already holds `CanRead: true, CanUpdate: true` on `MJ: User Notifications`
    with row filter `Magic Link: Own Rows by UserID` (`UserID = '{{UserID}}'`) and `CanRead: true` on
    `MJ: Resource Types` (`Credentialing: Resource Type Catalog`, `1 = 1`). No new entity permission
    was needed.
  - `Credentialing Staff` holds `CanRead: true` on `MJ: User Notification Types` with
    `Credentialing: Shell Empty` (`1 = 0`). `UserInfoEngine.NotificationTypes` returns `[]` without
    throwing, and `UserNotificationsComponent` falls back to `'Notification'` / `'fa-bell'` while still
    rendering every notification's `Title`, `Message`, and clickable link.
  - `UserNotificationsComponent.navigateToResource` (`user-notifications.component.ts:783-813`)
    routes only `Records` (`OpenEntityRecord`), `User Views`, `Dashboards`, and built-in chat/meeting
    configs; it has no `Custom` nav-item target. Therefore `EngineStaffNotifier` targets `ResourceTypeID`
    = `Records` (`DAAFCCEC-6A37-EF11-86D4-000D3A4E707E`), `ResourceRecordID` = `ApplicationID` (bare UUID;
    the `MJ: User Notifications.ResourceRecordID` column is `uniqueidentifier`), and
    `ResourceConfiguration` = `{ Entity: 'MJ_BizApps_Credentialing: Applications' }`. Because MJ 6.2.2
    `SimpleLoadFromURLSegment` ignores bare UUIDs without `|` and routes to `/record/.../new` (which
    allocates an unsaved `record.ID`), `packages/Angular` registers
    `ApplicationRecordRedirectFormComponent` (`@RegisterClass(BaseFormComponent, CredentialingEntity.Application, 100)`)
    extending `BaseFormComponent` to resolve the target `ApplicationID` (using `record.ID` when
    `record.IsSaved`, or falling back to `SharedService.UserNotifications`), open `Credentialing`'s
    `Pipeline` nav item with `applicationId`, and close the temporary Application record tab(s).
- **Notification type metadata:** `metadata/user-notification-types/.credentialing-notification-types.json`
  defines `Credentialing: Application Submitted` (`DefaultInApp: true`, `DefaultEmail: false`,
  `DefaultSMS: false`, `AllowUserPreference: true`), pushed via `mj sync push --dir=metadata`.

## Review world, committee standing and review-data guards (review-to-release Task 3)

**Committee standing — how the installed BizApps Committees (1.5.0, schema `__mj_BizAppsCommittees`)
identifies an active member.** Read from the database (`INFORMATION_SCHEMA`, `sys.check_constraints`,
`sys.foreign_keys`) and from the Committees source at `bizapps-committees/`:

- a seat belongs to a **person**, not a user: `Membership.PersonID` is an FK to BizApps Common
  `Person`, and a person names its platform user in `Person.LinkedUserID` (filtered unique index
  `UQ_Person_LinkedUserID`). Committees' own authorization walks the same path
  (`packages/Server/src/authorization/CommitteeAuthorization.ts`: user → person by `LinkedUserID` →
  `Membership` with `Status = 'Active'` → `Term` → committee);
- `Membership` columns `PersonID`, `RoleID`, `TermID`, `StartDate`, `Status` are NOT NULL;
  `Status` is one of `Active`, `Pending`, `Suspended`, `Ended` (default `Active`); `EndDate` is
  nullable;
- `Term` is a child space of its committee (an IS-A of Collaboration `Space`): its committee is
  `ParentID`, and `Name`, `Status` are NOT NULL while `StartedAt`, `PlannedCloseAt` and `ClosedAt` are
  nullable. `Status` is one of `Active`, `Upcoming`, `Completed`;
- `Role` is a seeded catalog: `Chair`, `Vice Chair`, `Secretary`, `Treasurer`, `Member`,
  `Non-Voting Member`, `Liaison`, `Advisor`; every membership names one.

`ReviewAccess.IsCommitteeMember` therefore counts a user as an active member of committee C when the
Common person whose `LinkedUserID` is the user holds a membership with `Status = 'Active'` and an
`EndDate` that is null or not yet passed, in a term of C whose `Status` is `Active`, in any role.
The review world writes exactly that for `committee-a` and `committee-b` (CommitteeA) and
`committee-org-b` (CommitteeB): a linked Common person, one term `Sample term from 2026` per committee
(`Active`, open-ended), and an `Active` `Member` membership, all as the context user, as B1's world
writes CommitteeA. Creating those three people logs `Could not find a class for action
Common.LogActivity` in the `mj test` process, as described above for the applicant world.

**The review world** (`packages/IntegrationTests/src/world/review-world.ts`, loaded after the
applicant world): `Sample Review Program` (OrgA, Active `2026`, CommitteeA, sections `Governance` and
`Operations` of two standards each); `Sample Applicant One`'s application on it at `In Review` and
`Sample Applicant Two`'s at `Committee`, each with one confirmed response per standard (the stage is
written directly: no operation moves an application past submission yet); reviewer-a assigned to
`Governance` (Reviewer 1); reviewer-conflicted, a contact of `Sample Applicant One` (its contact row
written under the subject lock), assigned to `Operations` (Reviewer 2) directly, as no operation
would; signatory-a the active `OrganizationSignatory` of OrgA (`Executive Director`). Every
credentialing row goes through the operation-only writer; a reload creates nothing. The personas
`reviewer-a`, `reviewer-b`, `reviewer-conflicted`, `committee-a`, `committee-b`, `committee-org-b`,
`signatory-a` (`scripts/dev/personas.json`) are world accounts, each holding exactly one credentialing
role and the Credentialing application row, and sign in by magic link like the applicants.

**Checks that need review rows write them in a rolled-back unit.** The append-only tables refuse
every delete, so `CRD-16` and `CRD-17` write their scratch rows inside one `OperationWrite.Run` that
throws at its end; the reads they make as world users run on the same provider inside that unit and
see the rows. Nothing is left behind (after a run, the only rows in the 26 tables are the review
world's).

**`mj sync push` and `Failed to submit queue: … undefined:3999/api/entity-permissions`.** Pushing
entity permissions prints this once. It comes from MJServer's `MJEntityPermissionEntityServer`
(`mj/packages/MJServer/src/entitySubclasses/MJEntityPermissionEntityServer.server.ts`), which queues
every changed permission's entity and posts the queue to the CodeGen API to regenerate SQL GRANTs for
each role's `SQLName`. The push process has no `___codeGenAPIURL` configured, and every credentialing
role's `SQLName` is NULL (`SELECT Name, SQLName FROM __mj.Role WHERE Name LIKE 'Credentialing%'`), so
there is no grant to regenerate: the permission rows are written (the push reports them created) and
MJAPI applies them after a restart.

**`AuditRecordAccess`** is set on `Review Assignments` and `Observation Reactions` (NFR-2.1) by
`metadata/entities/.record-access-audit.json` (an `@lookup` primary key on the CodeGen-created entity
row, two fields); `SELECT Name, AuditRecordAccess FROM __mj.Entity WHERE Name IN (…)` returns 1 for both.

## AI review runs: the queue, the Standards Reviewer and provenance (review-to-release Task 8)

### Step 1 discovery: prompt-run columns and prompt partials (MJ v6.2.2)

- **Where a model call's facts are read back.** Every run of a stored prompt writes one `MJ: AI Prompt
  Runs` row (`__mj.AIPromptRun`, view `__mj.vwAIPromptRuns`); its ID is what `MJStoredPromptRunner`
  returns as `PromptRunID` (`result.promptRun.ID`, see the reading-queue section above) and what
  `ReviewObservation.AIPromptRunID` and `Extraction.AIPromptRunID` store. `Credentialing.GetProvenance`
  reads, as the system user after standing: `Prompt` (view column: the prompt's name), `Model` (view
  column: the model's name), `TokensUsed` (also `TokensPrompt`/`TokensCompletion`), `ExecutionTimeMS`
  (latency), `TotalCost` (`decimal`, null when the model has no price; returned as null, never 0;
  `CostCurrency` is `USD` on this instance), `RunAt`. Measured on this instance: a reader run
  `0FC864B4-…` holds `Gemini 3.8 Flash`, 898 tokens, 3 212 ms, 0.00099750 USD.
- **Template version.** The prompt-run row has no template-version column, and `MJ: Templates` /
  `MJ: Template Contents` keep no version (only `__mj_UpdatedAt`). The run does store its rendered
  messages (`Messages`). So every composed credentialing template ends with a line
  `Template version: <first 12 hex of the SHA-256 of the composed text>`, which the rendered system
  message carries into `Messages`; `GetProvenance` reads it from the run (`/Template version:
  ([0-9a-f]{12})/`), so the version shown is the one that ran, not the one stored now. A run made
  before the line existed reports null ("Version not recorded"). Measured: the submission run of the
  runtime check used `af708d8d1310`; after the reviewer template gained the submission date, the
  section re-run used `f5d89a328bbe`.
- **Partials.** MJ 6.2.2 prompt metadata has no partial mechanism for a stand-alone prompt, and a
  runtime `{% include %}` cannot work: `TemplateEntityLoader.GetSource` looks templates up by
  `Number(name)` (`mj/packages/Templates/engine/src/TemplateEngine.ts:46-58`) while `AddTemplate`
  keys them by UUID, so no stored template is ever found. Composition is therefore done at authoring
  time: sources under `metadata/prompts/sources/` (one per prompt) and the shared partials under
  `metadata/prompts/sources/partials/` (`domain-framing`, `observation-taxonomy` — which also carries
  the severity rule: the model never assigns one — `locator-rules`, `anonymity`); a line
  `<!-- partial: NAME -->` is replaced by the partial. `node scripts/dev/check-prompt-drift.mjs --write`
  writes `metadata/prompts/templates/*.template.md` (what `mj sync push` sends, via `@file:`);
  `corepack pnpm run check:prompts` composes again and exits 1 when a stored template differs (FR-8.6).
  `sources/` is in the prompt folder's `ignoreDirectories`. The B2 reading templates go through the same
  gate (their sources are their former text), so their runs carry a version too.

### How it runs

- **Prompts:** `Credentialing: Standards Reviewer` (JSON answer, `ValidationBehavior: Warn`, so
  `ParseReviewerAnswer` decides; a verdict outside the five or another shape is `Failed`, and a
  severity/type/lane in the answer is ignored) and `Credentialing: Application Summary` (text), both
  Gemini 3.8 Flash then 3.5 Flash, `RequireSpecificModels`, temperature 0
  (`metadata/prompts/.credentialing-review-prompts.json`). Every program word (name, organization,
  subject noun, program type) is a parameter; a unit test greps the templates for the sample programs'
  names and the program-type and subject-noun words. The packet carries the application's submission
  date (`SubmittedOn`): measured on the first live run, without it the model judged "the board reviews
  the policy each year" Met on a policy last reviewed in March 2024; with it the re-run found the
  Discrepancy.
- **Queue** (`packages/CoreEntitiesServer/src/review/`): `ReviewRunQueue` (facade), `ReviewRunWorker`
  (logic, unit-tested over memory), `DatabaseReviewRunData` (system user, isolated provider per unit,
  `OperationWrite` under the subject then application lock). Claimability is decided in one place,
  `ReviewRunPlanning.IsClaimable` (a Pending run waits while another production run of the application
  runs under a live claim; Task 10 adds "a Review waits for the Verify"). Each standard commits its
  rows, its `ReviewRunStandard` checkpoint and the claim renewal in one transaction; a takeover skips
  checkpointed standards. Only `Review` runs are accepted (`Reply`/`Verify`/`Replay` are refused until
  their tasks).
- **Statuses.** `Complete`; `Failed` with `FinishedAt` set is final (refused findings — FR-8.12 — or
  the last attempt); `Failed` with `FinishedAt` null is retried by the sweep after
  `Attempts × RetrySpacingMinutes` (10); `Could Not Run` with `FinishedAt` null means no model or prompt
  (the boot sweep resets it, attempts back to zero); `Could Not Run` with `FinishedAt` set means the
  application left review (nothing written). A finished run raises `Agent run completed` or
  `Agent run failed` to the organization's staff (`NotificationLog`, key
  `run:<runID>:<completed|failed>:<userID>`: one per outcome, so a run that could not run and later
  completed raises both).
- **Triggers.** Submission: the `ApplicationEvents` subscriber `ReviewRunQueue.Submission`, registered
  by `RegisterCredentialingServices` (server) and by the integration-test barrel, enqueues one
  `IsSubmissionRun` Review per application, ever (a version whose standards are all `Human Only` gets
  none). `Re-run AI review` on the workspace: `Credentialing.RequestReviewRun`. The drain runs from the
  nudge after each enqueue — enabled only where background work runs (`ReviewRunQueue.EnableNudge()`
  in `reading/background.ts`; never in `mj test run`) — and from the app's 5-minute sweep (step
  `ReviewRunQueue.Sweep`, after the reading queue). Measured: submission at 21:16:07.87Z, run claimed
  21:16:08.28Z, complete 21:16:37.98Z (three standards and the summary on Gemini).
- **Evaluation modes.** B1's guard refuses any mode change; `StandardEntityServer.MarkAsModeChange`
  is the one sanctioned write (a saved standard whose only changed column is its mode; an interpretive
  standard stays `Human Only`). The Trust screen (Task 16) builds on it; until then only the test
  world uses it: `Sample Review Program` is `1.1` AI Assisted, `1.2` AI Automated, `2.1` AI Assisted,
  `2.2` Human Only (`REVIEW_PROGRAM_MODES` in `load-world.ts`, written through the world writer's
  `SetEvaluationMode`). `cred-operations.3` uses the same path instead of its former SQL `UPDATE`.
- **Checks** (`CRD-22 - Review run`) register a fixture reviewer (`CredentialingServices.Register({
  Reviewer })`) and work only their own applications through `ReviewRunQueue.CreateWorker({ Seams: {
  OnlyApplicationIDs, ...IN_PROCESS_DRAIN } })`. The check process holds back the
  `credentialing.review-runs` messages its runs publish (`packages/IntegrationTests/src/queue-hold.ts`), so
  no live message names them, and `IN_PROCESS_DRAIN` sets `SafetyNetGraceMinutes` so the sweep's safety net
  takes them without the 10-minute wait.
- **IntegrationTests unit tests** need placeholder `DB_*` values (`packages/IntegrationTests/vitest.config.ts`):
  the barrel imports `@mj-biz-apps/credentialing-server`, whose generated resolvers load
  `@memberjunction/server`, which validates its database settings when loaded. No connection is opened.

## Data bindings: saved queries and parameter validation (review-to-release Task 9)

### Discovery: saved queries, fields, parameters and `RunQuery` in MJ v6.2.2

- **Query metadata entities** (`mj/packages/MJCoreEntities/src/engines/QueryEngine.ts` and
  `custom/MJQueryEntityExtended.ts`):
  - `MJ: Query Categories` (`__mj.QueryCategory`): `ID`, `Name`, `ParentID`, `Description`.
  - `MJ: Queries` (`__mj.Query`): `ID`, `Name`, `Description`, `CategoryID`, `SQL`, `UsesTemplate`,
    `Status` (`Pending` | `Approved` | `Rejected` | `Expired`), `AuditQueryRuns`.
  - `MJ: Query Fields` (`__mj.QueryField`): `QueryID`, `Name`, `Sequence`, `SQLBaseType`,
    `SQLFullType`, `IsComputed`, `IsNullable`, `DetectionMethod`. On `MJQueryEntityServer.Save()`
    (`mj/packages/MJCoreEntitiesServer/src/custom/MJQueryEntityServer.server.ts`), MJ describes the
    rendered SQL via `DescribeStatement` and writes/syncs `MJ: Query Fields`.
  - `MJ: Query Parameters` (`__mj.QueryParameter`): `QueryID`, `Name`, `Type` (`string` | `number` |
    `date` | `boolean` | `array`), `IsRequired`, `DefaultValue`, `SampleValue`, `ValidationFilters`
    (JSON array of `{ name, args? }`), `IsServerSet`, `DetectionMethod`. `MJQueryEntityServer.Save()`
    extracts template parameters via MJ's lexer/parser while preserving authored `ValidationFilters`
    and `IsRequired`.
  - No credentialing role holds any permission on `MJ: Queries`, `MJ: Query Categories`,
    `MJ: Query Fields` or `MJ: Query Parameters`.
- **Running a saved query from server code:**
  - The GraphQL query resolver (`RunQueryResolver` in
    `mj/packages/MJServer/src/resolvers/QueryResolver.ts:217-232`) instantiates
    `new RunQuery(provider as unknown as IRunQueryProvider)` (`@memberjunction/core`) and calls
    `rq.RunQuery({ QueryID, Parameters, MaxRows, ... }, contextUser)`.
  - On the server, `SQLServerDataProvider` inherits `GenericDatabaseProvider.InternalRunQuery`
    (`mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:6505-6754`), which
    resolves the query from `QueryEngine.Instance.Queries` (so callers outside MJServer startup call
    `QueryEngine.Instance.Config(false, system, provider)`, or `Config(true, ...)` when the
    query's fields/parameters/SQL changed), checks `UserCanRun(contextUser)`, and renders SQL
    through `RenderPipeline.Run` → `QueryParameterProcessor.ProcessQueryTemplate` →
    `QueryParameterProcessor.ValidateParameters` (`mj/packages/QueryProcessor/src/queryParameterProcessor.ts:363-489`).
  - `QueryParameterProcessor.ValidateParameters` refuses reserved `Context` and `IsServerSet`
    caller values, enforces `IsRequired`, coerces `Type`, and executes `ValidationFilters` in
    order (for example `sqlsafe`, which rejects `'`, `"`, `;`, `\`, `--`, `/*`, `*/` with
    `Parameter '<name>' failed validation filter 'sqlsafe': value contains SQL metacharacters`).
    Note: `GenericDatabaseProvider.processQueryParameters` passes `QueryInfo` without
    `ParameterDefinitions`, so `OuterRenderRequest` (`renderSteps.ts:30,39`) sets
    `SkipUnknownParameterCheck = true`; `BindingRules.IsRunnable` and `BindingRules.ValidatePartyValue`
    therefore enforce declared parameter membership and strict UUID syntax before `RunQuery` is
    invoked.
- **What an invalid parameter does:**
  - When `BindingRules.ValidatePartyValue` rejects the subject's `PartyRecordID`, `HostQueryEvaluator`
    returns `Failed` before calling `RunQuery`, so no SQL executes and no `MJ: Audit Logs` row is
    written.
  - When `QueryParameterProcessor.ValidateParameters` rejects a parameter, `RenderPipeline.Run`
    throws and `GenericDatabaseProvider.InternalRunQuery` catches it (lines 6735–6753), returning
    `{ Success: false, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage }`
    without throwing, before SQL execution and before `auditQueryExecution` writes an `'MJ: Audit
    Logs'` (`AuditLogType = 'Run Query'`) record.

## Conversations, the release queue and notifications (review-to-release Task 11)

### Where a notification lands (Step 0 discovery)

Verified from MJ v6.2.2 source and then in the browser for `applicant-a`, `reviewer-a` and `staff-a`
(each in its own browser context; magic link for the two external roles, dev token for staff):

- **The bell.** `ShellComponent.showNotifications()` (`mj/packages/Angular/Explorer/explorer-core/src/lib/shell/shell.component.ts:4008-4030`)
  opens the `NotificationsResource` tab; it is shown to magic-link users too (the shell chrome flag
  `Shell.Notifications.Enabled`). A click runs `UserNotificationsComponent.NotificationClicked`
  (`.../user-notifications/user-notifications.component.ts:668-690`): it marks the notification read
  (`Unread = false` set synchronously, the save not awaited, `:571-605`), then tries, in order, agent
  requests (`AI` app), conversations (`Chat` app), meet rooms, user routines, handoff offers and
  meetings (each keyed on a `type` in `ResourceConfiguration` and opening a fixed MJ resource), and
  finally `navigateToResource` (`:783-813`), which handles only the resource types `Records`
  (`OpenEntityRecord(config.Entity, key)`), `User Views` and `Dashboards`. No branch opens an
  arbitrary application's navigation item, and the special branches open other apps' resources, so
  `Records` is the only route into a component this app controls.
- **The record key is lost.** `ResourceRecordID` is a `uniqueidentifier`; `navigateToResource` parses
  it with `CompositeKey.SimpleLoadFromURLSegment` (`mj/packages/MJCore/src/generic/compositeKey.ts:317-333`),
  which ignores a segment without `|`, so the record form opens on an empty key (a new record).
- **The mechanism chosen.** Every credentialing notification is sent (`EngineNotifier`, server) with
  resource type `Records`, `ResourceRecordID` = the target's application (else credential), and
  `ResourceConfiguration` = `{ Entity: 'MJ_BizApps_Credentialing: Applications', CredentialingTarget: { Screen, ApplicationID?, StandardID?, SectionID?, CredentialID? } }`.
  Credentialing registers the Application record form (`ApplicationRecordRedirectFormComponent`,
  priority 100). Opened on the empty key, it finds the notification just clicked in
  `SharedService.UserNotifications` — the one still saving its read state (`Dirty`, not `Unread`),
  else the credentialing notification read in the last two minutes (`PickClickedNotification`) —
  reads its target, and opens that screen of Credentialing with its parameters as query parameters
  for whatever audience the user has (`LandingFor`, over `AreaNav.ItemsFor`), then closes the record
  tab. No entity permission was needed: the form never loads a record, and every credentialing role
  already reads its own `MJ: User Notifications` (B2 discovery above).
- **Verified clicks:** applicant-a: "New message on your application" → `Standards?applicationId=…&standardId=…`
  (standard 1.1 shown with its conversation); reviewer-a: "The applicant wrote" → `Workspace?applicationId=…&standardId=…&sectionId=…`;
  staff-a: "The applicant wrote" → `Pipeline?applicationId=…` with the detail panel open.
- **Screens that do not exist yet.** `Decisions`, `Committee Docket` and `My Credentials` (Tasks
  12–14) are not navigation items in this release, so `LandingFor` opens the user's default screen
  for them; every notification body ends with `Open {screen} to see it.` A re-click of a notification
  read long ago also opens the default screen rather than guessing.

### The outbox and its delivery

- `Notifications.Queue` (in the caller's transaction) inserts one `NotificationLog` row per recipient;
  the catalogue (`packages/CoreEntitiesServer/src/notify/NotificationCatalogue.ts`) defines each
  event's recipients, words, target and `EventKey` from the row that caused it. Notification types are
  `Credentialing: {TypeName}` rows in `metadata/user-notification-types/`.
- `Notifications.Deliver` claims each owed row under `AuthoringLock.ForNotification` after a re-read,
  sends it through the registered `Notifier`, and stamps `DeliveredAt` (or `Attempts`/`LastError`) in
  the same short transaction. It runs right after any transaction that queued rows commits
  (`OutboxSignal`, from `OperationSupport.InTransaction` when `TransactionDepth` returns to 0; enabled
  by `Notifications.EnableDelivery()` in the server's background start) and from the sweep step
  `Notifications.Deliver`. Five failed attempts leave `LastError` and stop; the Pipeline lists such
  rows of the organization's applications as notices.
- **At least once, not exactly once (accepted).** A server stopping after the platform notification
  was written and before the stamp commits leaves the row owed, so the next delivery sends it again:
  one notification can arrive twice. A stop between the cause's commit and the delivery loses nothing.
- The B2 submission notification now goes through the outbox (`Application submitted`, key
  `submitted:{applicationID}:{userID}`) instead of calling the notifier after the commit.

### Delivering a backlog

On 2026-11-19 MJAPI died twice with `JavaScript heap out of memory` (4 GB heap) while the outbox was
delivering a backlog of ~17,000 rows. Measured on this instance (MJ 6.2.2), not inferred:

- **The trigger was not the delivery loop.** Both crashes came during probe **P22**: its control reader
  listed every row ID of each sensitive platform entity with `IgnoreMaxRows`. Over GraphQL an ID-only
  read costs MJAPI far more than the IDs: `MJ: Record Changes` 25,000 IDs +572 MB of heap, 50,000 IDs
  +872 MB (peak, sampled every 100 ms); the whole table (385,757 rows) killed a fresh server from a
  711 MB baseline. `MJ: User Notifications` is cache-eligible, so the server widens even an ID-only
  read to every column (`GenericDatabaseProvider.RunViewsWithCacheCheck`, "widen Fields to ALL entity
  fields"; the SQL Server plan cache showed the 15-column `SELECT`): 96,356 rows peaked +1,022 MB.
  P22 now asks for one row (`MaxRows: 1`), the only one it uses, and so does P30's read of staff-a's
  notifications.
- **What delivery did keep.** On a database provider, MJ's `UserInfoEngine` loads every
  `MJ: User Notifications` row of every user at startup (`UserInfoEngine.Config`: the user filter is
  applied only on the client) and appends each new one it hears saved (`BaseEngine`
  immediate mutation). Detaching that array in a running MJAPI and collecting freed 343 MB for 96,356
  rows (3.6 KB a row); during delivery the heap after collection grew ~3.1 KB per notification sent.
  No server code reads that cache (only Explorer's per-user engine reads notifications), so
  `EngineNotifier.Release` removes the credentialing notifications from it in place; the outbox calls
  it after every page and at the end of every pass, the first pass 10 s after boot included.
- **Why the tables were that large.** Check bundles (`cred-replay`, `cred-trust`, `cred-studio-more`,
  `cred-adversarial`) added a new scratch staff member to OrgA on every run and never removed it, so
  OrgA had 126 members, and every staff-addressed event fanned out 126 ways: 92,523 outbox rows,
  96,356 in-app notifications, 385,757 record changes. Those bundles now remove their memberships in
  their teardown (`world/scratch-staff.ts`), the world loader removes any other member of OrgA/OrgB
  (`RepairWorldMemberships`; the first load removed 125), and `cred-applicant-world.6` holds OrgA to
  staff-a and OrgB to staff-b.
- **The delivery itself is bounded now.** A pass reads owed IDs newest first, `PageSize` (50) at a
  time on a released provider, tries at most `PassRowBudget` (2,000) rows and stops after
  `PassTimeBudgetMs` (120 s); the rest waits for the next pass (a nudge or the five-minute sweep).
  Rows a pass delivered leave the owed filter by themselves; only a row that failed is excluded by ID,
  so the page read stays one query. Newest first means a fresh notification is never queued behind a
  backlog (P23's gate applicant is notified within the probe's wait). A backlog drains at about 2,000
  rows a sweep (24,000 an hour); the 17,000-row backlog of the crash takes about 45 minutes.
- **Live, after the fix**: a 25,000-row backlog of a scratch user, delivered by MJAPI's sweeps from
  08:44 to 09:18 (30-second samples, heap after a forced collection over the inspector): 732-747 MB
  while the owed count fell from 25,000 to 9,018, and 747 MB to 747 MB across one profiled pass of 2,000 rows. What
  remains of the creep is MJ's own bounded state: `TelemetryManager` keeps a pattern per distinct
  RunView fingerprint for 30 minutes (`autoTrim.maxAgeMs` 1,800,000; 6,701 patterns at its plateau) and
  at most 10,000 events; `LocalCacheManager._registry` gains about four entries a minute from the
  platform's `MJ: Interaction Offers` job (a fresh timestamp in each filter). The process's RSS is not a
  usable gauge on this machine: macOS compresses it under memory pressure (it swung between 125 and
  958 MB in the same window while the heap held).
- `cred-submission.16` delivers 2,500 rows through a fixture notifier (passes 2,000 / 500 / 0, 50 pages,
  newest first, the heap after collection within 16 MB) and 100 through `EngineNotifier` with none of
  them left in `UserInfoEngine`; with `Release` made a no-op it fails (`expected 0, got 100`).
- Three rows sharing `credential-expiring:<cycle>:90:` are not a duplicate: they are the three contacts
  of Sample Applicant One (applicant-a, applicant-two, reviewer-conflicted), one row each; no
  `EventKey` occurs twice in the outbox.

### Agent replies

A mention of an agent starts a `Reply` run (`TriggerMessageID`, or `TriggerObservationID` in a
finding's thread). `ReplyPacketBuilder` composes it only from rows of the addressed lane (in the
applicant lane: the rows `MessageRules.VisibleTo(…, 'Applicant')` admits and the applicant's own
answer); the `Credentialing: Conversation Reply` prompt answers; the reply row carries `ReviewRunID`
and `AIPromptRunID` (new columns, section 2 of migration `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`).
Verified live on Gemini: an Internal-lane and an applicant-lane reply, both `Complete`.

### Host queries run outside the caller's transaction

A saved query with `AuditQueryRuns` writes its audit row fire-and-forget on the provider that ran it
(`GenericDatabaseProvider.auditQueryExecution`, `mj/packages/GenericDatabaseProvider/src/GenericDatabaseProvider.ts:7424-7464`).
Run inside a transaction, that write was enqueued behind the commit and failed (`The ambient
transaction ended before this query ran…` / `Error saving audit log record` in the MJAPI log after
every boot sweep). `HostQueryEvaluator` now runs the query on the global provider when the caller's
provider is inside a transaction (`ProviderOutsideTransaction`); after the change the boot sweep
logged neither error.

## Decisions, recommendations and plain-text templates (review-to-release Task 13)

### `@memberjunction/templates` at MJ v6.2.2 (DISCOVERY)

Verified in `mj/packages/Templates/engine/src/{TemplateEngine.ts,TemplateVariableAnalysis.ts,NunjucksSandbox.ts,NunjucksCompileGuard.ts}` and exercised in `packages/Server/src/documents/__tests__/TextTemplates.test.ts`:

- **Plain-text rendering (HTML escaping off).** `TemplateEngineServer.Instance.RenderTemplateSimple(templateText, data, { autoescape: false })` renders Nunjucks templates onto plain text without HTML-escaping (`&` renders as `&`, never `&amp;`). `RenderTemplateSimple` forwards `{ autoescape: false }` to `this._nunjucksEnv.renderString`, overriding the default Nunjucks environment setting (`autoescape: true`).
- **Missing variables and syntax errors.** With Nunjucks defaults, referencing an unknown variable renders as `''` while returning `Success: true`, whereas syntax errors return `{ Success: false, Output: null, Message }`. `TextTemplates` therefore runs `GetReferencedVariables` first to inspect `Names`, `Complete`, and `ParseFailed`.
- **Static placeholder analysis without DB startup.** `GetReferencedVariables(templateText)` (`mj/packages/Templates/engine/src/TemplateVariableAnalysis.ts`) compiles the AST in a sandboxed Nunjucks compiler without calling `TemplateEngineServer.Config()` (so it needs no database connection or entity metadata load) and reports `{ Names, Complete, ParseFailed, Reason }`. Checking `ParseFailed` and `Complete` before calling `RenderTemplateSimple` also rejects `{% include %}` / `{% extends %}` / `{% import %}` tags upfront before `TemplateEntityLoader.GetSource` can wait on an unconfigured DB loader.
- **Standalone / lockfile parity.** Added `@memberjunction/templates` as `^6.2.1` in `peerDependencies` and `6.2.2` in `devDependencies` of `packages/Server/package.json`, checked with `node .github/scripts/check-dependency-model.mjs` and `pnpm install --lockfile-only --frozen-lockfile`.

### `Decisions` nav item and deep links

- `CredentialingDecisionsResource` (`Decisions` in `AreaNav` and `metadata/applications/.credentialing-application.json`) lists an organization's decisions paged at 50 with status tabs (`Draft`, `With Executive`, `Signed`), and opens Pipeline detail focused on `#cred-pipeline-decision-section` (`section=decision` / `credentialingDecisionFocus`).
- `DecisionMoves.SendToExecutive` is registered through `CredentialingServices.SendToExecutive` at server load so both staff `SendToExecutive` and `CommitteeWindow.AdvanceDue` share the same locked `Committee` → `Executive Sign-Off` transition.

## Signing, credentials, letters and certificates (review-to-release Task 14)

### `pdfkit` as installed (DISCOVERY)

- **Version and types.** `pdfkit@0.17.2` (the version `mj/packages/Actions/CoreActions` already uses) ships no
  type declarations; `@types/pdfkit` resolved to `0.17.7`. `packages/Server/package.json` declares
  `pdfkit: ^0.17.2` in `dependencies` and `@types/pdfkit: ^0.17.6` in `devDependencies`; this repo's
  `pnpm-lock.yaml` was regenerated with `corepack pnpm install --lockfile-only` (that run also re-resolved
  unrelated peer-variant snapshots), and a standalone copy (`git archive` plus the working changes, outside
  the workspace) passes `pnpm install --frozen-lockfile`, `pnpm run build:packages` and `pnpm test`.
- **Fonts.** First built on the 14 PDF standard fonts, whose WinAnsi encoding (`StandardFont.encodeText`,
  `pdfkit/js/pdfkit.js`: Latin-1 plus the 27 code points of `WIN_ANSI_MAP`) cannot print a name such as
  `Łukasz` or `Nguyễn`. Replaced by bundled Noto Sans: see "Unicode fonts in letters and certificates" below.
- **Page model.** `size: 'LETTER'` is 612 × 792 pt (`LETTER: [612.0, 792.0]`); margins 72 pt; `doc.text`
  wraps to the given width and adds pages past the bottom margin (a 40-paragraph letter renders on more
  than one page, unit-tested). The certificate is landscape; its title (`CredentialRules.CertificateTitle`) and
  first line print as headings; its status stamp is rotated text at 22%
  fill opacity, and B2's text extractor (pdf-parse) still reads it (`SUSPENDED`/`REVOKED` asserted).
- **Returning a PDF from a route.** The post-auth extension writes `response.status(200)`, the headers and
  `response.end(Buffer)`: `Content-Type: application/pdf`, `Content-Length`, `Cache-Control: private,
  no-store`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline` (or `attachment` with
  `?download=1`, RFC 6266/5987 names as the evidence route). Without a token MJAPI's own middleware answers
  401 `{"error":"Authentication required"}` before the route runs (probe `P22`).

### How signing runs

- `SignAndIssue.Run` (`Credentialing.SignDecision` as the system user with the signatory stamped;
  `Credentialing.RecordDecision` as the staff member) decides standing before any lock, then takes subject →
  application → credential (renewals) and, inside `CredentialNumbers.Next`, program sequence →
  number stem. **The database reads with `READ_COMMITTED_SNAPSHOT` on** (`sys.databases`), so two
  organizations' programs sharing a prefix would each read a stem as free; the stem lock
  (`cred-credential-number:<PREFIX-label>`) serializes them (`cred-issue.9`).
- Letters are stored under `credentialing-letters/` (`EvidenceStore.PutLetter`), recorded on the decision
  only while `LetterFileID` and `LetterHash` are empty; the sweep step `SignAndIssue.CompleteLetters`
  finishes letters ten minutes after signature and removes unreferenced letter files a day old. The
  evidence orphan pass never lists that prefix and also counts every `Decision.LetterFileID` as referenced.
- The check process (`mj test run`) reads `bizapps-credentialing/.env`, not `mj/.env`: the local `.env`
  carries `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT` (same value as `mj/.env`) so `cred-issue` stores real
  letters. Scratch programs of `cred-issue` decide through their own committees (`Issuance Check Committee
  A`/`B`, created once through `CreateCommittee`), so no world committee member has standing on them; the
  isolation probe reads its letter and certificate targets from them (run `CRD-28` before the probe).

### The world's signing walk

The review world adds `Sample Issuance Program` (OrgA, version `2026`, CommitteeA, executive approval on,
one standard; prefix `SIS`) and one application of `Sample Applicant One` on it. The loader writes the
application as the other world applications are written, writes its committee window already closed (the
one direct system-user write), then carries it with staff-a's own operations — `SaveDecision`
(Approved, effective `2026-12-01`), `SaveRecommendations`, `ComposeLetter`, `SaveDecision` with the letter,
`SendToExecutive` — to `Executive Sign-Off` with a decision `With Executive`. A later load leaves a decision
that is `With Executive` or `Signed` alone, with everything its signature issued (a decision a signatory
returned is sent again). `CRD-15` asserts every world subject's exact applications and, once signed, the one
credential of `Sample Applicant One`. The walk: signatory-a opens `Committee Docket`, selects `Sample
Applicant One`, `Sign and issue — as Signatory A, Executive Director`; applicant-a's `My Credentials` lists
`SIS-2026-00001` with `Download letter` and `Download certificate`; staff-a's Pipeline `Credentials` panel
suspends and reinstates it. Screenshots are under `docs/verification/b-2026-11/t14-*.png`.

### Unicode fonts in letters and certificates

- **The font.** `packages/Server/fonts/NotoSans-Regular.ttf` and `NotoSans-Bold.ttf`: Noto Sans 2.015
  (static, unhinted; Noto Project, `notofonts/latin-greek-cyrillic`), under the SIL Open Font License 1.1
  (`fonts/OFL.txt` beside them, provenance in `fonts/README.md`). The package's `files` lists `/fonts`, so it
  ships; `PdfRenderer` finds the folder two levels above its module, which is the same folder from
  `src/documents/` and from the built `dist/documents/` (checked by running the built module). pdfkit embeds
  each face as a subset, so a letter grows by a few KB, not by the 430 KB of the font file.
- **What it covers** (fontkit `hasGlyphForCodePoint`, measured on the Regular face): Basic Latin and
  Latin-1 (every printable character), Latin Extended-A and -B, IPA, Latin Extended Additional (all of
  Vietnamese), Greek and Coptic and Greek Extended (every assigned letter), Cyrillic and Cyrillic
  Supplement, general punctuation and the common currency signs. Unit tests render `Łukasz Żółć`,
  `Nguyễn Thị Hồng` and `Ελένη` in a letter and a certificate and read them back intact with B2's extractor.
- **What it does not cover:** CJK (`山田`), Hangul, Hiragana and Katakana, Arabic, Hebrew, Armenian,
  Georgian, Devanagari and the other Indic scripts, Thai. Such scripts need another Noto family (Noto Sans
  CJK alone is about 16 MB per weight) and are not bundled in v1.
- **A character it lacks:** pdfkit (fontkit layout) maps it to glyph 0, `.notdef`, which Noto draws as an
  empty rectangle ("tofu"): the character is neither replaced nor dropped from the line, it prints as a box,
  and the PDF's text layer reads it as U+0000 (`EmbeddedFont`'s ToUnicode entry for glyph 0 is `[0]`). The
  renderer logs every such character by name and code point (`PdfRenderer: the letter contains characters
  the bundled fonts have no glyph for; each prints as an empty box: 山 (U+5C71), …`), unit-tested.
- **Shaping.** Text is NFC-normalized and Noto's `ccmp` feature is turned off: `ccmp` decomposes `ị` into
  `i` + `dotbelowcomb`, and pdfkit's text layer records only the first character each glyph was used for
  (`this.unicode[gid] = glyph.codePoints` in `EmbeddedFont.encode`), so a plain `i` later on the page read
  back as `ị` and the dot as `U+001B` (measured). With `ccmp` off the precomposed glyph (`uni1ECB`) is used;
  `mark`, `kern` and `liga` still apply. `@types/pdfkit` types `features` as a list only, while fontkit also
  takes an object of on/off overrides, so the object is merged into the text options with `Object.assign`.
- **Letters signed before this change** keep their stored bytes (FR-12.5): the world letter of
  `Sample Applicant One` was rendered in Helvetica and is never re-rendered.
- **Wording.** A certificate is titled by the program type's noun (`CredentialRules.CertificateTitle`:
  Certificate of Certification / Recognition / Accreditation, and `License`), through the `{{CertificateTitle}}`
  placeholder; the default letter states the outcome with `{{DecisionSentence}}`
  (`DecisionRules.DecisionSentence`: "has been approved. You are Recognized, effective …", "has been
  deferred", "has been denied"), so the outcome word never stands where a noun belongs. Saved organization
  templates that use `{{OutcomeWord}}` keep working; both new placeholders are allowed in them.

## Renewal: cycles, the hourly sweep, carry-forward and expiry (review-to-release Task 15)

### The hourly step and its claim

- `RenewalSweep.Hourly` is a step of the app's existing sweep (`ReadingQueue`, every 5 minutes, registered
  as `RenewalSweep.Hourly` in `LoadBizAppsCredentialingEntitiesServer`). It works only when this server
  claims `SweepRun (StepName 'renewal', Slot = the UTC hour 'YYYY-MM-DDTHH')`. **Deviation from NFR-8.1**
  ("scheduled jobs ship as metadata"), per the review plan's Decision 5: no MJ Scheduled Job is used, so a
  host needs nothing enabled for renewals to run.
- How the claim is decided: `SweepRun` has no role permission and the `OperationWrite`-only guard, so the
  claim is an entity save as the system user inside `OperationWrite.Run`, in a transaction of its own,
  under the slot's lock (`AuthoringLock.ForSweepSlot`, `cred-sweep-slot:<step>:<slot>`, outside the lock
  order) after a re-read: no row → insert; a row with no `FinishedAt` older than 30 minutes and not yet
  marked `Taken over after a claim that did not finish within 30 minutes.` → take it over once (new
  `StartedAt`, that `Outcome`); anything else → the slot is held. The unique pair
  `UQ_SweepRun_StepName_Slot` is the backstop: an insert it refuses throws and rolls back, and the claim
  then re-reads; a row found means another server holds the slot (`Claimed: false`), no row means a real
  failure (thrown). No raw SQL. When the pass ends the claim is stamped `FinishedAt` with the pass's counts
  (`Opened n, created n, repaired n, carried n, expired n, reminded n.`) or `Failed: …`.
- `RenewalSweep.Run(now)` is the pass itself, idempotent and callable without a claim (the world loader
  and the checks call it). Checks limit it with `RenewalSweep.Seams.OnlyCredentialIDs` and claim under a
  step name of their own (`renewal-check-<hex>`), so they never take a real slot.

### One pass

Each credential is its own unit (`DatabaseRenewalData.InUnit`): an isolated provider, one transaction,
the subject lock then the credential lock (the signing order, subject → application → credential, so a
sweep unit and a signature on the same credential serialize: `cred-renewal.6` holds each side's locks in
turn while the other waits, 10 runs each), every row re-read under them, every write saved as the system
user, its notification queued in the same transaction. In order:

1. **Open** each `Pending` cycle of an `Active`/`Expired` credential whose `WindowOpensOn` (UTC day) has
   arrived → `Open`, `OpenedAt`; `Cycle opened` to the contacts.
2. **Create or repair**: each `Open` cycle with no (non-historical) application gets a Draft application on
   the program's most recently activated `Active` version (`RenewalRules.CurrentActiveVersion`),
   `IsRenewal`, `CycleID`, one `Empty` response per standard — through `ApplicationCreation.CreateDraft`,
   the helper B2's invitation now uses too; `Renewal created` to staff. No Active version: nothing is
   written and the Pipeline's `Renewals` filter says `No active version to renew on.` A cycle a stopped pass
   opened is repaired on the next pass (counted `RenewalsRepaired`).
3. **Carry forward**: prefill runs on each Draft renewal of an open cycle on a version with
   `AutoCarryForwardOnRenewal` (subject lock, then application lock). No binding is written:
   `DatabasePrefillData` adds an implicit `Prior Response` source (`CarryForwardSource`, ID
   `renewal-carry-forward`, rank after every explicit Active source) for every standard of such a renewal.
   `PrefillResolution.PickForIntake` applies a carried answer as a prefill whatever the standard's intake
   mode (a Manual standard takes only the carried answer; an explicit source with a value outranks it).
   Answers arrive `Prefilled`, `AuthorType` Agent, `SourceType` `Prior Response`, never `Confirmed`.
   `PriorResponseEvaluator`, on a renewal only, marks a candidate `MarkStale` when the standard's statement
   (whitespace-normalized) differs from the statement of the standard the prior answer was confirmed on,
   or when that answer cites a document since superseded; `PrefillRunner` writes `IsStale` from it on a new
   draft, marks an unchanged `Prefilled` answer stale when it becomes so, and never clears `IsStale` on an
   unchanged one. **Deviation from FR-13.2's wording** "authoring the prior-response bindings the version
   lacks": the effect is the same and no configuration is written by a background job.
4. **Expire** each `Active` credential whose UTC expiry day is before today → `Expired`, status change with
   no actor and reason `Reached its expiry date.`; `Credential status changed` to contacts and staff. Its
   cycle and renewal are **left open** and an approval afterwards reinstates it (`Renewal approved.`).
   **Deviation from FR-13.2's "close their applications"**: staff close or withdraw a lapsed renewal by
   hand; the `Renewals` filter lists it `Expired, renewal open`.
5. **Remind**: `CycleRules.ReminderToSend` with the lead days of the version the credential was last issued
   on (`VersionLabel`) sends the nearest due, unsent lead only (a credential first seen at 20 days gets its
   30-day reminder, not the 90-day one an hour before it), records `LastReminderLeadDays`, and queues
   `Credential expiring` (key per cycle and lead).

`Suspended` and `Revoked` credentials are never touched. A credential's notifications name an application
(the outbox words every event from one): the cycle's renewal, else the issuing application, else the
subject's newest application on the program; an imported credential with none is logged and not notified.

### Cycles closing

A cycle closes when its renewal reaches `Decided` (signing, Task 14), `Withdrawn` (`WithdrawApplication`)
or `Closed` (`CloseApplication`); both operations take the credential lock after the subject and application
locks and close the cycle as the system user (an applicant holds no permission on cycles).

### Screens

- A renewal reads `Renewal` in My Applications, the runner, the Pipeline, Assignments, the Committee Docket
  and Decisions. My Applications and the runner carry `RenewalRules.Banner`: `This is a renewal. Answers were
  carried forward from your {label} application. Review each one before you confirm it.` ({label}: the
  credential's label while the renewal is open; the previous decided application's once decided; on a
  version without carry-forward: `This is a renewal of your {label} credential. No answers were carried
  forward; answer each standard.`). A carried answer's card reads `Carried forward from your previous
  application. Review it before you confirm it.`
- My Credentials: an open cycle past its window's close reads `This credential expired on {date} (UTC). Your
  renewal is still open: completing it reinstates the credential.`
- Pipeline: KPI `Renewal windows with no application`, and the `Renewals` ledger (expiring within 90 days,
  open windows with no application, renewals in progress, `Expired, renewal open`), dates in UTC.

### The renewal world

`Sample Renewal Program` (`SRN`) and `Sample Lapsed Program` (`SXP`), OrgA, version `2026` Active (no
executive approval, 36-month term, 180-day lead, reminders `90,30`, carry-forward on; `1.1` Manual, `1.2`
Prefill). The world loader writes for `Sample Applicant One`, once, in one operation write as the system user
(the one direct write: no operation issues a credential dated in the past), a Decided application with a
confirmed answer per standard, its credential (`SRN-2026-00001` issued 34 months before the first load;
`SXP-2026-00001` 37 months before) and its Pending cycle; then, on the server transport (`mj test run`, the
process that writes the world), it calls `RenewalSweep.Run` once over those two credentials. The plan says
"the client-transport world step": the client harness cannot load server code, so the call is made where the
world is written. A later load finds both and the pass does nothing new. `CRD-15` asserts them
(`cred-applicant-world.4` and `.5`).

## Replay evaluation and the adversarial fixtures (review-to-release Task 17)

- **Judge model.** `Credentialing: Replay Judge` lists `Gemini 3.7 Flash` (priority 10) then `Gemini 3.6
  Flash` (5), `RequireSpecificModels`; the Standards Reviewer lists 3.8 and 3.5 Flash, so no model grades
  its own findings (`PromptReplayJudge.test.ts` asserts the two lists share no model). Both 3.7 and 3.6
  Flash are active `Google` inference rows with an API name on this instance; live judge runs were
  served by 3.7 Flash.
- **Configuration hash.** `PromptReviewer.Configuration` reads the reviewer prompt's highest-priority
  active `MJ: Template Contents` row and its active prompt-model rows from `AIEngineBase`
  (`<model>@<priority>`); `EvaluationConfigurationHash` is SHA-256 over those and the version ID. Like the
  runner, it sees a pushed prompt change only after an MJAPI restart.
- **Flow.** `StartEvaluation` refuses (program lock → version lock, after a re-read) while another
  evaluation of the program is `Pending`/`Running` and when no historical application of the program
  carries an imported human comment; otherwise it inserts the evaluation and one `Replay` run per corpus
  application in the same transaction. `Replay` runs review every non-interpretive standard whatever its
  mode, write only evaluation-lane rows (no automated result, no summary, no notification). The sweep
  step `Replay.Advance` (every 5 minutes) records progress and, once every run has `FinishedAt`, judges
  each pair (one transaction per match row under the version lock after a re-read, so a stop resumes
  without a duplicate), then writes floors and the end in one transaction under program → version.
  A judge failure a retry can cure leaves the evaluation `Running` for the next sweep; a judge that cannot
  run ends it `Could Not Run`.
- **BR-16 and Replay runs.** `ReviewRunEntityServer` does not apply the historical-application freeze to a
  `Replay` run of an evaluation (its kind, application and subject stay immutable): the freeze refused the
  claim save with `Record not found.` before.
- **Checks.** `CRD-31 - Replay` uses a fixture reviewer and judge and drains only its own applications;
  `CRD-32 - Adversarial` (tier `live-model`) runs the real prompts and needs the vendor key in the
  process environment: load `AI_VENDOR_API_KEY__GeminiLLM` from `../mj/.env` into the shell's environment
  (never print it) before `mj test run --name "CRD-32 - Adversarial"`. With no model the check fails.
  MJAPI's own sweep is not scoped to a check's evaluations; a check that stops between its steps leaves
  `Pending` Replay runs that the next MJAPI sweep would replay live, so a failed CRD-31 run is followed by
  a passing one before MJAPI is restarted.
- **World.** `Sample Replay Program` (OrgA, Active `2026`, `R.1`–`R.3`) with two historical `Decided`
  applications (`Sample Historical Practice One`/`Two`, no contacts) carrying imported comments on `R.1`
  (both) and `R.2` (one); written on the server transport by the world load.
- **BizApps Common's server startup in `mj test run`.** `mj test run` loads only `testing.checkModules`
  (this repo's IntegrationTests barrel), never MJAPI's `dynamicPackages`, so the `Common.LogActivity`
  entity action that BizApps Common attaches to people, organizations and relationships had no class in
  the test process (`Could not find a class for action Common.LogActivity.` after every person save). The
  barrel now calls `LoadBizAppsCommonServer` from `@mj-biz-apps/common-server` — the same startup export
  MJAPI runs (`mj/mj.config.cjs` `dynamicPackages.server`) — declared in
  `packages/IntegrationTests/package.json` (peer `^5.66.0`, dev `5.66.0`). Measured: `CRD-18 - People`
  11/11 with 0 such errors and 14 `Activity` rows written by the action during the run.
- **Unreadable documents in the packet.** `ContextPacket.UnreadableDocuments` lists the applicant's
  documents in scope for the standard with no usable text (name, requirement, the `TextNote` or a sentence
  for the `TextStatus`); the reviewer template renders it as "Documents supplied that could not be read".
- **Staff interviews in the packet.** `ContextPacket.StaffInterviews` carries what each finished site visit
  interview says about the standard (point, quotes, scorer's note), so an answer that disagrees with the
  others or with the documents becomes a `Discrepancy`. It holds no name or job title, because every
  reviewer of the standard reads the finding and only the visiting team may read the interviews. Interviews
  past `MAX_INTERVIEW_CHARACTERS`, or without a provider to read them, are counted in `LeftOut`. When the
  provider fails, the run is retried and the earlier findings stay. Finishing an interview does not start a
  review: press `Re-run AI review` once they are in.

## Program Studio additions: handbook import, standard usage, and change history (review-to-release Task 19)

- **DISCOVERY — how `MJ: Record Changes` stores field changes and the acting user (`__mj.vwRecordChanges`, queried via `sqlcmd` against `MJ_6_2_2_CLEAN_credentialing` and verified in `mj/`):**
  - `RecordID` is stored in canonical `CompositeKey.ToRecordID()` form (`ID|<GUID>`). `GetRecordHistory` matches `RecordID IN ('ID|<id>', '<id>')` (like `SQLServerDataProvider`) scoped by `EntityID`.
  - For **`Update`** rows (`Type = 'Update'`), `ChangesJSON` is a JSON object keyed by column name: `{"<FieldName>":{"field":"<FieldName>","oldValue":<val>,"newValue":<val>}, ...}` (where values are JSON scalars or `null`).
  - For **`Create`** rows (`Type = 'Create'`), `ChangesJSON` is an empty string (`LEN = 0`, `ChangesDescription = 'Record Created'`), and `FullRecordJSON` holds the newly created record's column values as a flat JSON object (`{"ID":"...","Status":"Draft",...}`).
  - For **`Delete`** rows (`Type = 'Delete'`), `ChangesJSON` is `''` and `FullRecordJSON` holds the deleted record snapshot.
  - The acting user is stored in `UserID` (`__mj.User.ID`) and exposed on the view as `User` (`u.Name`, e.g., `'staff.a@example.test'` or `'System'` for `SystemUser`).
- **Handbook reader prompt (`Credentialing: Handbook Reader`).** Defined in `metadata/prompts/.credentialing-authoring-prompts.json` (`Gemini 3.8 Flash` priority 10, `Gemini 3.5 Flash` priority 5, `RequireSpecificModels: true`), composed from `metadata/prompts/sources/handbook-reader.md` and `partials/domain-framing.md` via `check-prompt-drift.mjs`. Base64 input is capped at `Math.ceil(EvidenceFileRules.MaxBytes / 3) * 4` chars before decoding; images and PDFs with no selectable text layer are refused with `Upload a handbook with selectable text.` without calling `TextRecognizer` or `HandbookReader`. `ApplyHandbookProposal` re-validates every section and standard field, refuses non-Draft versions, skips existing codes (listed in `Skipped`), and creates `Human Only` standards with fresh `LineageKey`s in one transaction under `AuthoringLock.ForVersion`.

## The isolation gate (review-to-release Task 21)

`pnpm run probe:isolation` is the gate before external accounts (`docs/isolation-read-paths.md`,
"Review to release: the isolation gate"). Since Task 21 it **writes**: each run invites, through the
product, a scratch applicant (a new subject on the world's `Sample Gate Program`), two scratch reviewers of
Organization A and a scratch member of `Sample Gate Committee`, and carries that application from
invitation to an issued credential as those people, staff-a and signatory-a (`scripts/dev/probe-gate.mjs`).
The committee's passive window cannot pass on the day, so at that point the probe runs
`corepack pnpm mj test run --name "CRD-15 - Applicant world"`: the world load closes the window of every
gate application at `Committee` (`review-world.ts`, `closeGateWindows`). The probe runs that step as an
asynchronous child process: run with `spawnSync`, it froze the probe's event loop for the whole row run
and the requests right after it were reset by MJAPI (`ECONNRESET`), which ended a run at `61/63`
(2026-11-19). Any transport failure now prints a `TRANSPORT FAILURE` line with its URL, operation and
cause. The probe therefore needs the
database reachable through this repository's `.env`, as the check rows do. A run takes about six minutes.

- The world adds `Sample Gate Program` (Organization A, Active `2026`, executive approval on, prefix `SGT`)
  and its committee `Sample Gate Committee`, which no world person sits on. No world subject applies to it.
- Every run leaves one decided scratch application with its credential, and four scratch accounts
  (`gate.*.<run>@example.test`); the scratch member is taken off the committee at the end.
- P27 (generated mutations) needs a target row of every credentialing entity; it picks the gate
  application's rows first. As the administrator it tries only a duplicate create of an organization and a
  membership (the administrator edits and deletes those by design), so no world row is changed.

