# BizApps Credentialing — Built-In Views Guide

**BizApps Credentialing** ships **5 tenant-agnostic Layer 2 built-in views** (`metadata/user-views/.builtin-views.json`) with paired read-only `UI` role permissions (`metadata/resource-permissions/.builtin-views-permissions.json`), equipping accreditation staff, review committees, and program administrators with out-of-the-box Data Explorer operational consoles and AI evidence analytics.

> **Platform Architecture & Governance:** See MemberJunction's **[Built-In Views Architecture & Governance Guide](https://github.com/MemberJunction/MJ/blob/next/guides/BUILT_IN_VIEWS_GUIDE.md)** (`guides/BUILT_IN_VIEWS_GUIDE.md`) for how Layer 1 (MJ Core), Layer 2 (BizApps), and Layer 3 (Tenant/Domain) views compose, sync, and enforce security.

---

## Built-In Views Catalog

| # | Entity | View Name | Modality | Interactive Features Enabled | Business Workflow / Question Answered | Stable View ID |
|---|---|---|---|---|---|---|
| 1 | `MJ_BizApps_Credentialing: Applications` | **Applications — Credentialing Review Pipeline** | `Kanban` | Active-application filter (`IsHistorical = false`), stage-ordered Kanban (`Draft` → `Decided`, collapsed `Closed`/`Withdrawn`), plus 3-tier Master-Detail Grid (`Standard Responses` → nested `Response Citations`, and `Application Documents`) | Where does every active accreditation or certification application sit across review stages, and what confirmed responses and frozen evidence back it? | `77CCA8B9-21D2-4DD9-8B97-DEEF21848FE7` |
| 2 | `MJ_BizApps_Credentialing: Programs` | **Programs — Studio & Governance Console** | `Grid` | Program type & status badges, 3-tier Master-Detail (`Program Profile`, `Program Versions` → nested `Sections`, `Document Requirements`, and `Applications`) | Which accreditation, certification, and licensure programs are active, what editions are published or in draft, and what requirements govern each edition? | `61D2C2C9-9F04-4555-8AF6-E491DE266185` |
| 3 | `MJ_BizApps_Credentialing: Subjects` | **Subjects — Accredited Roster & Evidence Dossier** | `Grid` | Active subject filter, subject type badges, Tabbed Master-Detail (`Subject Profile`, `Applications`, `Evidence Documents`, `Document Attestations`, `Subject Contacts`) | Who are our active subjects (organizations and individuals), who are their authorized portal contacts, and what applications and evidence do they hold? | `E0272364-F68C-4F2E-A5C3-BA45099FEAF7` |
| 4 | `MJ_BizApps_Credentialing: Standard Responses` | **Standard Responses — Compliance & AI Prefill Matrix** | `Pivot` | `AuthorType` → `SelfAssessment` × `Status` Pivot heatmap (`warm-heat`, `check-warn-x` icons, `% of Row` share) with drill-down `GridState` | How many standard responses have been human-confirmed vs. AI-prefilled, flagged, or marked partially/not met? | `DC5361E2-8150-41C3-BEC5-E3D4B658C91C` |
| 5 | `MJ_BizApps_Credentialing: Evidence Documents` | **Evidence Documents — AI Reader Telemetry & Extraction Audit** | `Pivot` | Active-document filter (`Status != Superseded`), `DocumentRequirement` → `TextStatus` × `ReadingStatus` Pivot with `databars`, page totals, plus Master-Detail Grid (`Document Telemetry`, `AI Extractions`) | How healthy is the automated text extraction and AI document reader pipeline across requirements, and which files carry proposed or failed extractions? | `C1950C27-901D-4B3D-ADDB-CE16958FB201` |

---

## Stable Deep Links

Bookmark or embed links directly to any built-in Credentialing view inside Explorer dashboards, committee packets, or operational playbooks:

- **Credentialing Review Pipeline:** `/app/data-explorer/Data?entity=MJ_BizApps_Credentialing%3A%20Applications&viewId=77CCA8B9-21D2-4DD9-8B97-DEEF21848FE7`
- **Programs Studio & Governance Console:** `/app/data-explorer/Data?entity=MJ_BizApps_Credentialing%3A%20Programs&viewId=61D2C2C9-9F04-4555-8AF6-E491DE266185`
- **Subjects Accredited Roster & Dossier:** `/app/data-explorer/Data?entity=MJ_BizApps_Credentialing%3A%20Subjects&viewId=E0272364-F68C-4F2E-A5C3-BA45099FEAF7`
- **Standard Responses Compliance Matrix:** `/app/data-explorer/Data?entity=MJ_BizApps_Credentialing%3A%20Standard%20Responses&viewId=DC5361E2-8150-41C3-BEC5-E3D4B658C91C`
- **Evidence Documents AI Reader Telemetry:** `/app/data-explorer/Data?entity=MJ_BizApps_Credentialing%3A%20Evidence%20Documents&viewId=C1950C27-901D-4B3D-ADDB-CE16958FB201`

---

## Security & Administrator Governance

All 5 views are owned by the platform `System` user (`not.set@nowhere.com`), configured with `IsShared = true`, `IsDefault = false`, and `ApprovalStatus = Approved`, and shared read-only with the `UI` role via `MJ: Resource Permissions`.

- **Organization & Subject Row-Level Security Always Applies:** Sharing a view with the `UI` role never relaxes Credentialing's strict `OrganizationMembership` and `SubjectContact` RLS filters or entity/field permissions. Accrediting staff see only their organization's records, applicants see strictly their own subject's records, and unaffiliated users see zero rows.
- **Turn Off Globally:** Administrators (`User.Type = 'Owner'`) can hide any built-in view by opening **Data Explorer → Configure View → Properties** and setting **`IsShared = false`**.
- **Restrict to Specific Roles:** Open **Configure View → Sharing** (`MJ: Resource Permissions`), revoke the `UI` role `View` grant, and grant `View` only to accrediting staff or committee reviewer roles.
- **Customize Safely with `Save As`:** Open any built-in view, click **Save As** to create a team-owned copy with your own filters, columns, or Master-Detail layout, and optionally unshare the original built-in view so upgrades never overwrite your customizations.
