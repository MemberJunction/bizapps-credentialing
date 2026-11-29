---
name: refresh-readme-screenshots
description: Re-seed the public-safe International Cheese Federation (ICF) More Cheese showcase dataset for BizApps Credentialing, run live integration verification, and recapture all 7 HiDPI marketing screenshots for README.md and docs/SHOWCASE_GUIDE.md.
---

# Refresh README Screenshots — BizApps Credentialing

Use this skill whenever Credentialing's Program Studio, Pipeline, Applicant Portal, Standards Workspace, Evidence Library, Reviewer Assignments, or Chief of Staff skill changes and `docs/images/readme/` needs refreshing.

## Mandatory Guardrails

1. **Public-Safe Persona Only**: Authenticate `MJExplorer` as **Claire Dubois** (`claire.dubois@morecheese.org`, avatar `CD`). Never include personal or proprietary names, emails, or data in any seed record, prompt, or screenshot.
2. **Idempotent Seeding First**: Always run `pnpm run seed:showcase` before capturing so deterministic ICF programs (`ICF-CMC`, `ICF-MACS`, `ICF-ISJ`), standards, subjects, applications, responses, attestations, evidence documents, and AI extractions are present.
3. **Zero Console Errors & Visual Verification**: Visually inspect every generated PNG (`01-*.png`..`07-*.png`), confirming 0 console errors, crisp `1440×900 @2x` layout, and `< 500 KB` file size.

## Workflow

```bash
# 1. Seed idempotent ICF Credentialing showcase data
pnpm run seed:showcase

# 2. Verify live CRUD, multi-persona GraphQL wire RLS & Chief of Staff skill
pnpm run test:integration:live

# 3. Capture all 7 HiDPI screenshots (or subset via --only)
MJ_EXPLORER_URL=http://localhost:4207 pnpm run screenshots:refresh
```

See [`docs/README_SCREENSHOTS_PLAYBOOK.md`](../../../docs/README_SCREENSHOTS_PLAYBOOK.md) for the complete shot manifest.
