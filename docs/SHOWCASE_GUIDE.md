# BizApps Credentialing — International Cheese Federation (ICF) Showcase Guide

This public walkthrough demonstrates **MemberJunction BizApps Credentialing** end-to-end through the **International Cheese Federation Accreditation Board** — accrediting artisan aging cellars, certifying Master Cheesemakers, and licensing International Sensory Judges with AI-assisted evidence extraction and strict multi-tenant Row-Level Security.

Reproduce everything locally against any MemberJunction host running BizApps Credentialing:

```bash
pnpm run seed:showcase
pnpm run test:integration:live
```

---

## 1. Executive Story & Multi-Persona Security Model

Accrediting bodies must cleanly separate **accrediting staff** from **applicants** so no creamery can ever inspect another creamery's confidential cave audits or starter-culture protocols.

| Persona | Email | Roles & Affiliations | Credentialing Visibility |
|---|---|---|---|
| **Claire Dubois** | `claire.dubois@morecheese.org` | `Owner`, `Credentialing Admin`, `Credentialing Reviewer`, `Credentialing Applicant`; `OrganizationMembership` (ICF Accreditation Board) + `SubjectContact` (*Val d'Isère Alpine Creamery*) | Full Program Studio authoring, Staff Pipeline (5/5 subjects), Applicant Portal (Val d'Isère), and Chief of Staff briefings |
| **Mateo Vargas** | `mateo.vargas@morecheese.org` | `UI`, `Credentialing Applicant`; `SubjectContact` (*Hokkaido Alpine Dairy*) | Strictly scoped to **1/5 subjects (*Hokkaido Alpine Dairy*)** — `0` cross-subject rows leaked over GraphQL |
| **Catarina Silva** | `catarina.silva@morecheese.org` | `Form Respondent`, `Space Participant` (unaffiliated) | Denied all Credentialing programs, subjects, and applications (`0` rows leaked) |

---

## 2. Program Studio — Versioned Programs & Standards

In **Credentialing → Program Studio**, ICF staff author three flagship programs under the **International Cheese Federation Accreditation Board**:

| Program | Prefix | Type | Subject | Active Version | Draft Version |
|---|---|---|---|---|---|
| **Certified Master Cheesemaker (CMC)** | `ICF-CMC` | `Certification` | `Person` (`cheesemaker`) | `2026 Standards` | `2027 Draft Revision` |
| **Master Affineur & Cave Stewardship** | `ICF-MACS` | `Accreditation` | `Organization` (`creamery`) | `2026 Cave Edition` | — |
| **International Sensory Judge (ISJ)** | `ICF-ISJ` | `License` | `Person` (`judge`) | `2026 Tasting Panel` | — |

Each version defines numbered sections, standards (`Attestation`, `Narrative`, `Evidence`, `Composite`), intake modes (`Manual`, `Locate`, `Prefill`), AI evaluation governance (`Human Only`, `AI Assisted`), and required documents (including `Restricted Allowed` policies).

![Program Studio](./images/readme/01-credentialing-program-studio.png)

---

## 3. Staff Pipeline — Multi-Stage Application Overview

**Credentialing → Pipeline** surfaces all 5 live ICF applications across the full review lifecycle:

- **Val d'Isère Alpine Creamery** — `ICF-MACS 2026 Cave Edition` (`Draft`, 4 responses with AI prefill + citations)
- **Hokkaido Alpine Dairy** — `ICF-MACS 2026 Cave Edition` (`In Review`, officer attestation recorded)
- **Marco Bellini** — `ICF-CMC 2026 Standards` (`In Review`, 14-year raw-milk vat portfolio)
- **Haruto Yamamoto** — `ICF-ISJ 2026 Tasting Panel` (`Submitted`, 95.8% blind sensory concordance)
- **Somerset Cheddar Guild** — `ICF-MACS 2026 Cave Edition` (`Committee`, ready for board disposition)

![Staff Pipeline](./images/readme/02-credentialing-pipeline.png)

---

## 4. Applicant Portal & AI-Prefilled Standards Workspace

**Credentialing → My Applications** and **Standards** guide applicants through each requirement. For *Val d'Isère Alpine Creamery*, standard `1.1` (*Cave Microclimate 88%–95% RH*) is `Prefilled` by the AI document reader (`91.4%` average RH across 8,640 sensor intervals, `0.96` confidence, verbatim excerpt from `valdisere-cave-telemetry-q4-2026.pdf`, p. 3), while standard `1.2` (*ISO-17025 Environmental Swabs*) is `Confirmed` by Claire Dubois with citation to `iso17025-swab-clearance-2026.pdf` (`0.98` confidence).

![My Applications](./images/readme/03-credentialing-my-applications.png)

![Standards Workspace](./images/readme/04-credentialing-standards-responses.png)

---

## 5. Evidence Document Library & Restricted Attestations

**Credentialing → Documents** centralizes uploaded files (`TextStatus = Extracted`, `ReadingStatus = Complete`, SHA-256 hashed) alongside signed `DocumentAttestation` records — such as *Val d'Isère Alpine Creamery*'s confidential attestation for `Proprietary Starter-Culture Vault Protocol` (`SensitivityPolicy = Restricted Allowed`).

![Evidence Library](./images/readme/05-credentialing-documents-evidence.png)

---

## 6. Draft Revision Authoring & Chief of Staff AI

Cloning an active program edition (**Certified Master Cheesemaker — `2026 Standards` → `2027 Draft Revision`**) lets staff refine standards, evaluation modes, and document requirements safely before activation, while `@Chief of Staff` activates the **`Credentialing & Accreditation`** skill (`Get Records` / `Get Record` bound with full RLS enforcement).

### Sample Executive Prompts

1. *"Give me a concise executive briefing in markdown bullets of our International Cheese Federation Accreditation Board credentialing programs and live applications: list our 3 programs with prefixes, summarize which subjects are in Draft, Submitted, In Review, or Committee stages, and highlight the AI-extracted cave humidity evidence for Val d'Isère Alpine Creamery. Do not modify any records."*
2. *"Which ICF-MACS applications have recorded governing-body officer attestations and are ready for committee disposition?"*
3. *"List all standards in ICF-MACS 2026 Cave Edition that use AI Assisted evaluation mode."*

![Draft Revision Authoring](./images/readme/06-credentialing-draft-authoring.png)

![Chief of Staff AI Briefing](./images/readme/07-chief-of-staff-ai-credentialing.png)

---

## 7. Live Integration Test Matrix

```bash
pnpm run test:integration:live
```

| Check | Pillar | Assertion |
|---|---|---|
| `L1` | Lifecycle CRUD | Creates temporary ICF `Subject` & `Draft` `Application`, verifies GraphQL readback |
| `L2` | Response CRUD | Saves `StandardResponse` with `SelfAssessment = Met`, verifies GraphQL readback |
| `L3` | Cleanup | Deletes all temporary Credentialing test records cleanly |
| `R1` | Staff/Owner RLS | Claire Dubois reads all 3 programs, 5 subjects, 5 applications, and 2 AI extractions |
| `R2` | Scoped Applicant RLS | Mateo Vargas sees strictly **1/5 subjects (*Hokkaido Alpine Dairy*)** with `0` cross-subject leaks |
| `R3` | External Denial | Catarina Silva sees `0` programs, `0` subjects, and `0` applications |
| `AI1` | Live-LLM Chief of Staff | Executes real LLM Chief of Staff briefing grounded in ICF Credentialing facts with `0` DB mutations |
