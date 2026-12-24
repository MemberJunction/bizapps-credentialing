# MemberJunction BizApps Credentialing

> **Accreditation, certification, and licensure workflows with AI-assisted evidence extraction — built as a MemberJunction Open App.**
> Author versioned programs and standards as data, invite applicants to build reusable evidence libraries, prefill standard responses with verbatim document citations, and enforce strict multi-organization and per-subject Row-Level Security from day one.

![BizApps Credentialing Program Studio — International Cheese Federation Showcase](docs/images/readme/01-credentialing-program-studio.png)

> **Looking for the full functional & architectural walkthrough?** Read the public **[International Cheese Federation (More Cheese) Showcase Guide (`docs/SHOWCASE_GUIDE.md`)](docs/SHOWCASE_GUIDE.md)** — covering Program Studio authoring, applicant workspaces, AI evidence extraction with provenance citations, Chief of Staff prompts, multi-persona RLS isolation, and the live integration test matrix.

---

## Why BizApps Credentialing?

Associations, trade federations, and accrediting bodies spend thousands of staff hours each cycle chasing PDFs over email, re-keying compliance narratives into spreadsheets, and enforcing access boundaries by hand.

**BizApps Credentialing** ships a clean, composable accreditation and certification layer on [MemberJunction](https://github.com/MemberJunction/MJ):

- **Versioned programs & immutable active editions**: Author `Program`, `ProgramVersion` (`Draft`, `Active`, `Retired`), `Section`, `Standard` (`Attestation`, `Narrative`, `Evidence`, `Composite`), and `DocumentRequirement` trees in **Program Studio** — cloning active editions to draft without disturbing in-flight applications.
- **Evidence libraries & AI-assisted prefill with provenance**: Applicants upload supporting files (`EvidenceDocument`) or sign restricted `DocumentAttestation` statements. Automated reading extracts verbatim `Extraction` excerpts with character offsets, page references, and confidence scores, linking `ResponseCitation` rows directly to `StandardResponse` drafts — while preserving human-only confirmation.
- **Strict organization & subject Row-Level Security**: Accrediting staff see only their own `AccreditingOrganization` programs and applications (`OrganizationMembership`), applicants see strictly their own `Subject` (`SubjectContact`), and unaffiliated users see zero rows over GraphQL.
- **Open App composable**: Builds directly on `BizApps Common` (Organizations/People), `BizApps Tasks`, and `BizApps Committees` (deciding review boards).
- **Chief of Staff AI native**: Registers the active **`Credentialing & Accreditation`** skill on MemberJunction's Chief of Staff agent with RLS-enforced `Get Records` and `Get Record` actions.

---

## Visual Feature Tour (International Cheese Federation Showcase)

All screenshots below are rendered live from the MemberJunction host using our self-contained **International Cheese Federation (ICF)** showcase seed (`pnpm run seed:showcase`).

### 1. Staff Pipeline — Multi-Program Application Tracking
Monitor every live application across `Draft`, `Submitted`, `In Review`, and `Committee` stages for **Certified Master Cheesemaker (`ICF-CMC`)**, **Master Affineur & Cave Stewardship (`ICF-MACS`)**, and **International Sensory Judge (`ICF-ISJ`)**.

![BizApps Credentialing Staff Pipeline](docs/images/readme/02-credentialing-pipeline.png)

### 2. Applicant Portal & AI-Assisted Standards Workspace
Applicants track their active applications (**Val d'Isère Alpine Creamery — `ICF-MACS 2026 Cave Edition`**), review AI-prefilled narratives backed by verbatim PDF excerpts and page citations, and confirm each standard before submission.

![BizApps Credentialing Applicant Portal](docs/images/readme/03-credentialing-my-applications.png)

![BizApps Credentialing Standards and AI Prefill Workspace](docs/images/readme/04-credentialing-standards-responses.png)

### 3. Evidence Document Library & Restricted Attestations
Upload audit reports and ISO-17025 lab certificates with SHA-256 content hashing, automated text extraction, and AI reading telemetry — or record a formal `DocumentAttestation` for confidential protocols marked `Restricted Allowed`.

![BizApps Credentialing Evidence Library](docs/images/readme/05-credentialing-documents-evidence.png)

### 4. Draft Version Authoring & Chief of Staff AI Briefings
Clone any active program edition into an isolated Draft (**Certified Master Cheesemaker — `2027 Draft Revision`**) to revise standards and governance thresholds without disturbing in-flight applications, while executives ask `@Chief of Staff` for grounded pipeline summaries and AI-extracted evidence highlights with zero mutations.

![BizApps Credentialing Draft Authoring](docs/images/readme/06-credentialing-draft-authoring.png)

![BizApps Credentialing Chief of Staff AI Briefing](docs/images/readme/07-chief-of-staff-ai-credentialing.png)

---

## Architecture

```mermaid
flowchart LR
    subgraph Upstream["Foundation Open Apps"]
        COM["BizApps Common (Organizations & People)"]
        TSK["BizApps Tasks"]
        CMT["BizApps Committees (Deciding Boards)"]
    end

    subgraph App["BizApps Credentialing (__mj_BizAppsCredentialing)"]
        PS["Program Studio (Programs / Versions / Sections / Standards)"]
        AP["Applicant Workspace (Subjects / Applications / Responses)"]
        EV["Evidence & AI Reader (EvidenceDocument / Extraction / Citation)"]
        RLS["Org & Subject RLS Guards (OrganizationMembership / SubjectContact)"]
    end

    subgraph AI["AI & Copilot Layer"]
        COS["Chief of Staff Credentialing Skill (Get Records / Get Record)"]
    end

    Upstream --> App
    PS --> AP
    EV --> AP
    RLS --> AP
    COS --> RLS
```

---

## Quick Start & Installation

### Install as a MemberJunction Open App

```bash
mj app install https://github.com/MemberJunction/bizapps-credentialing
```

This resolves dependencies (`bizapps-common`, `bizapps-tasks`, `bizapps-committees`), creates `__mj_BizAppsCredentialing`, applies all Skyway migrations, syncs application/role/Chief of Staff metadata, and wires `@mj-biz-apps/credentialing-server` and `@mj-biz-apps/credentialing-ng`.

### Seed the More Cheese Showcase, Run Live Tests & Refresh Screenshots

```bash
# 1. Seed the idempotent International Cheese Federation (ICF) dataset
pnpm run seed:showcase

# 2. Run live CRUD + multi-persona GraphQL wire RLS + Chief of Staff LLM tests
pnpm run test:integration:live

# 3. Refresh all 7 HiDPI marketing screenshots against a running MJExplorer host
MJ_EXPLORER_URL=http://localhost:4207 pnpm run screenshots:refresh
```

---

## Development & Testing

```bash
pnpm install        # Install workspace dependencies
pnpm run build      # Build all @mj-biz-apps/credentialing-* packages (Turborepo)
pnpm test           # Run all package unit tests (Vitest)
```

### Repository Layout

| Path | Package / Purpose |
|---|---|
| `packages/Entities/` | `@mj-biz-apps/credentialing-entities` — CodeGen entity subclasses, Zod schemas, `CredentialingEngineBase` |
| `packages/Core/` | `@mj-biz-apps/credentialing-core` — Pure domain rules & shared services |
| `packages/CoreEntitiesServer/` | `@mj-biz-apps/credentialing-core-entities-server` — Server-side entity hooks, RLS & remotable operations |
| `packages/Actions/` | `@mj-biz-apps/credentialing-actions` — Credentialing actions |
| `packages/Server/` | `@mj-biz-apps/credentialing-server` — Evidence upload routes, text extraction worker & AI document reader |
| `packages/Angular/` | `@mj-biz-apps/credentialing-ng` — Role-scoped Angular workspace (`Program Studio`, `Pipeline`, `My Applications`, `Standards`, `Documents`, `Assignments`) |
| `migrations/` & `migrations-pg/` | Skyway SQL migrations for `__mj_BizAppsCredentialing` |
| `metadata/` | Declarative `mj-sync` metadata (application, roles, security, Chief of Staff skill) |
| `scripts/seed-more-cheese-credentialing.mjs` | Self-contained idempotent ICF showcase seeder (`pnpm run seed:showcase`) |
| `scripts/capture-readme-screenshots.mjs` | Automated Playwright HiDPI screenshot pipeline (`pnpm run screenshots:refresh`) |
| `test-harnesses/integration-live.mjs` | Live CRUD + multi-persona GraphQL wire RLS + Chief of Staff LLM suite (`pnpm run test:integration:live`) |
| `docs/SHOWCASE_GUIDE.md` | Complete ICF functional, AI, security, and architectural walkthrough |
| `docs/README_SCREENSHOTS_PLAYBOOK.md` | Reproducible playbook for refreshing screenshots |

## Further Reading

- **[Built-In Views Guide (`docs/BUILT_IN_VIEWS.md`)](docs/BUILT_IN_VIEWS.md)** — Layer 2 Data Explorer views catalog, deep links, and admin governance
- **[Showcase Guide (`docs/SHOWCASE_GUIDE.md`)](docs/SHOWCASE_GUIDE.md)** — Complete International Cheese Federation walkthrough
- **[README Screenshots Playbook (`docs/README_SCREENSHOTS_PLAYBOOK.md`)](docs/README_SCREENSHOTS_PLAYBOOK.md)** — Reproducible screenshot refresh guide
- **[Functional Requirements Document (`plans/active/credentialing-frd.md`)](plans/active/credentialing-frd.md)** — Full product roadmap and data model
- **[MemberJunction Platform](https://github.com/MemberJunction/MJ)** — Open App specification and CLI
