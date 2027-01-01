---
name: refresh-readme-screenshots
description: Re-seed the Credentialing showcase world (Northfield Accreditation Council), verify it over the wire, capture the 8 README screenshots at 1440x900 @2x with zero console errors and every PNG under 500 KB, and run the visual QA checklist. Use after any UI change to the pipeline, application or team spaces, the applicant portal or the Chief of Staff credentialing skill.
---

# Refresh README screenshots (`bizapps-credentialing`)

The full pattern, and why it is built this way, is in
[`docs/README_SCREENSHOTS_PLAYBOOK.md`](../../../docs/README_SCREENSHOTS_PLAYBOOK.md).

## Prerequisites

1. A local database of your own (one database per agent) with every dependency app's migrations
   and metadata, and this app built: `pnpm run build:packages`.
2. The integration world: `pnpm run seed:dev`.
3. MJAPI running with dev login on (default `http://localhost:4810`; set `MJAPI_URL` otherwise) and
   an LLM key for shot 8 and AI1. MJExplorer running with local auth (default `http://localhost:4820`).
4. The repository `.env`: database settings (the seed's server step and the import) and
   `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT` (the import).
5. Playwright installed somewhere in the workspace (the capture script finds it in this repository or a
   sibling checkout's `node_modules`) with Chromium (`npx playwright install chromium`).

## Steps

### 1. Seed (idempotent, resumable)

```sh
pnpm run seed:showcase
```

Builds `Northfield Accreditation Council` with `Northfield Facility Accreditation` (Site Visit stage)
and `Northfield Board Certified Specialist` (oral board), applications in every state (Draft,
Submitted, In Review with Desk Review and Site Visit teams and a scheduled visit, In Review with an Oral
Board, Decided with conditions, Closed, Withdrawn), an imported historical application, imported
credentials expiring in 18 and 41 days, a recorded external credential, and a Team-band and a
Shared-band note in the applicant's application space. Personas: `staff.showcase@example.test`,
`reviewer.showcase@example.test`, `applicant.showcase@example.test`, `outsider.showcase@example.test`.

Every credentialing write is an operation over GraphQL as the right persona, so spaces and seats are
the server's own. Give MJAPI a minute after the seed for the space reconcile before capturing.

### 2. Verify over the wire

```sh
pnpm run test:integration:live            # add --skip-llm without an LLM key
```

L1-L4 (lifecycle with a scratch application, torn down), R1-R4 (reads per persona), AI1 (Chief of Staff).

### 3. Capture

```sh
pnpm run screenshots:refresh              # --url, --api, --out, --only 1,3, --skip-chat
```

| File | Persona | Surface |
|---|---|---|
| `01-staff-pipeline.png` | staff | Pipeline |
| `02-application-space-staff.png` | staff | Application space overview with the Team card |
| `03-application-space-applicant.png` | applicant | The same space, Shared band only |
| `04-standards-tab.png` | staff | Standards tab |
| `05-team-space-review-workspace.png` | reviewer | Desk review team space, review workspace |
| `06-team-meetings-tab.png` | staff | Site visit team space, Meetings tab |
| `07-portal-my-applications.png` | applicant | Portal home, My applications |
| `08-chief-of-staff-credentialing.png` | staff | Chief of Staff answering a credentialing question |

The script fails a shot on any console or page error, and fails if a PNG cannot be brought under 500 KB.

### 4. Visual QA (every PNG, every time)

Open each PNG and check:

1. No error toasts, red banners, empty states, spinners or skeletons.
2. No raw IDs, `undefined`, `null` or `NaN`; dates and counts formatted.
3. No clipping or overflow at 1440 wide.
4. Showcase data only (Northfield names, `@example.test`); no real names, no customer names.
5. State is right: the applicant's views show no Team band and no sealed space; teams and the visit show
   their real status.
6. Shot 8 names seeded applications (Harborview, Lakeside, Riverside, Summit Imaging).
7. Under 500 KB and sharp.

Fix the cause (UI, seed or script), re-run step 3 with `--only`, and re-inspect until all 8 pass.

### 5. Commit

Stage explicitly: `git add docs/images/readme/*.png README.md`. Then run `pnpm run check:vocabulary`.
