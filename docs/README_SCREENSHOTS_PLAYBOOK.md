# README Screenshots Playbook — BizApps Credentialing

Reproducible steps to seed the public-safe **International Cheese Federation (ICF / More Cheese)** credentialing dataset, run live CRUD / GraphQL wire RLS / Chief of Staff verification, and refresh all 7 HiDPI (`1440×900 @2x`) screenshots in [`README.md`](../README.md) and [`docs/SHOWCASE_GUIDE.md`](./SHOWCASE_GUIDE.md).

## Public-Cleanliness Rules

- Capture exclusively as **Claire Dubois** (`claire.dubois@morecheese.org`, avatar `CD`, Managing Director of the International Cheese Federation).
- Zero proprietary or personal emails, names, or data in any seed script, prompt, screenshot, or doc.
- Visually inspect every PNG for clipping, console errors (`0`), and file size (`< 500 KB`).

## Step 1 — Seed the Idempotent ICF Dataset

```bash
pnpm run seed:showcase
```

Seeds:
- **ICF Accreditation Board** (`AccreditingOrganization`) with staff memberships (**Claire Dubois**, **Bianca Fonseca**).
- **3 Credentialing Programs**: **Certified Master Cheesemaker (`ICF-CMC`)**, **Master Affineur & Cave Stewardship (`ICF-MACS`)**, and **International Sensory Judge (`ICF-ISJ`)** across 4 versions (3 Active 2026 + 1 Draft 2027), 5 sections, 7 standards (`Attestation`, `Narrative`, `Evidence`, `Composite`; `AI Assisted` & `Human Only`), and 5 document requirements (including 1 `Restricted Allowed`).
- **5 Subjects & Applications** across `Draft` (*Val d'Isère Alpine Creamery* — Claire Dubois contact), `In Review` (*Hokkaido Alpine Dairy* — Mateo Vargas contact; *Marco Bellini*), `Submitted` (*Haruto Yamamoto*), and `Committee` (*Somerset Cheddar Guild*).
- **8 Standard Responses**, **1 Restricted Document Attestation**, **2 Extracted Evidence PDFs**, **2 AI Extractions** (`0.96` & `0.98` confidence with verbatim offsets), and **2 Response Citations**.

## Step 2 — Run Live Integration Tests

```bash
pnpm run test:integration:live
```

Verifies live CRUD (`L1`–`L3`), strict multi-persona GraphQL wire RLS (`R1` Claire Admin sees 5/5 subjects; `R2` Mateo Applicant sees strictly 1/5 Hokkaido Alpine Dairy with 0 cross-subject leaks; `R3` Catarina External sees 0 rows), and live-LLM Chief of Staff grounding (`AI1`) with 0 mutations.

## Step 3 — Refresh Screenshots

```bash
MJ_EXPLORER_URL=http://localhost:4207 pnpm run screenshots:refresh
```

| # | Output File | Surface |
|---|---|---|
| 1 | `docs/images/readme/01-credentialing-program-studio.png` | **Program Studio** (ICF programs, versioned standards & doc requirements) |
| 2 | `docs/images/readme/02-credentialing-pipeline.png` | **Staff Pipeline** (5 applications across Draft, Submitted, In Review & Committee) |
| 3 | `docs/images/readme/03-credentialing-my-applications.png` | **My Applications** (Val d'Isère Alpine Creamery live applicant workspace) |
| 4 | `docs/images/readme/04-credentialing-standards-responses.png` | **Standards** (AI-prefilled answers, provenance citations & confirmations) |
| 5 | `docs/images/readme/05-credentialing-documents-evidence.png` | **Documents** (Extracted PDFs, reading status & restricted attestation) |
| 6 | `docs/images/readme/06-credentialing-draft-authoring.png` | **Draft Revision Authoring** (CMC 2027 Draft editor alongside active editions) |
| 7 | `docs/images/readme/07-chief-of-staff-ai-credentialing.png` | **Chief of Staff AI** (Grounded live ICF credentialing briefing) |
