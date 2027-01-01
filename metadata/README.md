# metadata/

MJ metadata authored as files and pushed with `mj sync` — the dev-time source
of truth. Installs never read this folder: they receive the same records as
the one `V*__Metadata_Sync.sql` migration generated each release (see
[`docs/template-docs/codegen-and-metadata-migrations.md`](../docs/template-docs/codegen-and-metadata-migrations.md)).

## Layout

| Folder | Entity | What it holds |
|---|---|---|
| `schema-info/` | `MJ: Schema Info` | Registers `__mj_BizAppsCredentialing`: entity-name prefix `MJ_BizApps_Credentialing: `, entity ID range, pinned UUID. Pushed first. |
| `roles/` | `MJ: Roles` | The five credentialing roles: `Credentialing Admin`, `Credentialing Staff` (internal) and `Credentialing Committee`, `Credentialing Reviewer`, `Credentialing Applicant` (external). |
| `applications/` | `MJ: Applications` | The `Credentialing` application and its nav items (Explorer app switcher). |
| `application-roles/` | `MJ: Application Roles` | Which MJ roles can access the application: the five credentialing roles (access) and `Developer` (access + admin). `UI` has no grant. |
| `entities/` | `MJ: Entities` | Settings on entity rows CodeGen created, each keyed by an `@lookup` on the entity name: `AuditRecordAccess` on `Review Assignments` and `Observation Reactions` (NFR-2.1). |
| `row-level-security-filters/` | `MJ: Row Level Security Filters` | The organization-membership filters (`Credentialing: Staff …`), the own-workspace-items filter of the shell baseline, and the two catalog filters (resource types, committee types). |
| `entity-permissions/` | `MJ: Entity Permissions` | `.entity-permissions.json`: staff and admin grants on this app's entities, and staff's read-only grants on `Committees: Committees` (their organizations' committees) and `Committees: Types` (the catalog). `.core-entity-permissions.json`: the Explorer shell baseline every credentialing role holds, each row bound to an own-rows filter. No credentialing role holds `UI`. |

Folders push in the order listed in `.mj-sync.json` `directoryOrder`. Only
dot-prefixed `.json` files inside listed folders are records — do not park
drafts in this tree. Domain seed folders (credential types, statuses) are added
alongside the migrations that create their tables; see
[`plans/active/credentialing-frd.md`](../plans/active/credentialing-frd.md).

## Commands

```sh
pnpm exec mj-sync validate --dir=metadata            # validate before pushing
pnpm exec mj sync push --dir=metadata --format=json  # push to your dev database
```

`mj sync push` is a single-author, dev-time tool and performs a full reconcile
for each entity scope. Authoring rules, `@lookup:`/`@file:` syntax, and the
edit → push → commit loop:
[`docs/template-docs/metadata.md`](../docs/template-docs/metadata.md).
