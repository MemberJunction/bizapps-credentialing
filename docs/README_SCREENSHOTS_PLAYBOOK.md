# README screenshots playbook

How Credentialing's README screenshots are made, and why they can be remade in minutes: one seeded
fictional world, one wire-level check of it, and one deterministic capture. The pattern is the one
BizApps Committees uses; this page is the Credentialing version.

## The pipeline

```mermaid
flowchart LR
    A["Own database + MJAPI + Explorer<br/>(dev login, local auth)"] --> B["pnpm run seed:showcase"]
    B --> C["pnpm run test:integration:live"]
    C --> D["pnpm run screenshots:refresh"]
    D --> E{"Visual QA<br/>(7 gates)"}
    E -- "a wart" --> F["Fix UI / seed / script"] --> D
    E -- "all 8 pass" --> G["Commit docs/images/readme/ + README.md"]
```

## 1. The world: `scripts/seed-showcase.mjs`

`Northfield Accreditation Council`, built on top of the integration world (`pnpm run seed:dev`):

- **Programs.** `Northfield Facility Accreditation` (organizations; a Site Visit stage; outcomes
  include *Accredited with conditions*) and `Northfield Board Certified Specialist` (people; an oral
  examination standard backed by a published rubric, so an Oral Board team can form).
- **Applications in every state.** Draft, Submitted, In Review (the applicant persona's
  `Harborview Community Clinic`, with a Desk Review team, a Site Visit team and a visit ten days out),
  In Review with an Oral Board, Decided with conditions, Closed (decided, then closed by staff) and
  Withdrawn (by the applicant).
- **History and credentials.** One imported historical application and two imported credentials that
  expire in 18 and 41 days (through the operator command `import:bundle`), the credentials the two
  decisions issued, and one recorded external credential.
- **Personas.** `staff.showcase@example.test` (the body's staff), `reviewer.showcase@example.test`
  (on every team), `applicant.showcase@example.test` (contact of Harborview) and
  `outsider.showcase@example.test` (an applicant account with no subject).

How it writes, and why:

- Every credentialing write is one of the product's operations, sent over MJAPI's GraphQL **as the
  person who would make it** (staff invites and decides, the applicant answers and submits, the
  reviewer attests and completes), each signed in through MJAPI's dev login. The application spaces, the
  sealed team spaces and their seats are therefore made by the server's own reconcile, as in production.
- Setup with no product screen (program trees, the rubric, activation, persona accounts) is written as
  the local dev Owner through the integration world's own builders and typed entity objects.
- The committee's passive window cannot pass on the day. The seed closes it with the same single
  direct write the integration world makes, in a server-transport child step
  (`--server-step close-windows`), through the operation-only writer as the system user.
- No raw SQL. Every free-text field carries the marker `CRED-SHOWCASE`; everything belongs to the
  showcase body. Each application is found by its subject's name and carried forward from wherever it
  stands, so the seed is idempotent and a run that stopped partway is finished by the next.

## 2. The check: `test-harnesses/integration-live.mjs`

Against the running MJAPI, signed in per persona:

| Check | What it proves |
|---|---|
| L1 | An invited application has its space, and the contact a `client-member` seat in the Shared band |
| L2 | Submit, assignment and team creation produce a sealed team space: reviewer seated, contact neither seated nor reading |
| L3 | A staff withdrawal closes the application space and the team space (a decided application keeps its signed decision for good, so the scratch subject could not be torn down) |
| L4 | The scratch subject and every row of it are removed (`--server-step teardown`) |
| R1 | Staff read the body's applications in every state and the Team-band note |
| R2 | The reviewer reads its assignments and team spaces, never the application's Team band |
| R3 | The applicant reads its own Shared band, no Team band, no sealed space, no other application |
| R4 | The outsider reads nothing of the body |
| AI1 | The Chief of Staff, as staff, names seeded applicants and changes no row (`--skip-llm` skips it) |

`--summary-dir <dir>` writes `integration-live-summary.json`.

## 3. The capture: `scripts/capture-readme-screenshots.mjs`

- Playwright (Chromium), `1440x900` at `deviceScaleFactor: 2`. Playwright is found in this repository
  or any sibling checkout of the workspace.
- Each persona gets its own browser context. Explorer's local auth mints its own token from `POST /auth/dev-login`
  on every start (for the email it was built with) and overwrites any stored token, so the script routes that
  request and names the persona's email in its body.
- **Wait strategy:** `domcontentloaded`, then an element wait (90 s: Explorer's first load as a
  curated role takes about 20 s) and a settle delay. Never `networkidle`: Explorer keeps a GraphQL
  websocket open, so the network never goes idle. A space shot waits for the space's tab strip
  (`mjc-space-tabs`), never for nothing, or it captures the loading splash.
- **Shot 8:** staff open Explorer's floating AI assistant on the Pipeline (the Chat app is not among
  their applications), address `@Chief of Staff` from the mention suggestions, and send the prompt.
  The wait reads only the assistant panel (the Pipeline behind it names the same applicants) and fails
  at once on "No agent is available". Each run leaves one conversation in the staff persona's own
  chat history.
- **Zero-error gate:** any console error or page error during a shot fails the run.
- **Size gate:** every PNG is brought under 500 KB (sharp's palette PNG when installed, macOS `sips`
  otherwise) or the run fails.
- `--url` (Explorer, default `http://localhost:4820`), `--api` (MJAPI, default `$MJAPI_URL` or
  `http://localhost:4810`), `--out` (default `docs/images/readme`), `--only 1,3,8`, `--skip-chat`.

## 4. Visual QA

| # | Gate | Reject |
|---|---|---|
| 1 | No errors | Error toasts, red banners, empty states, spinners |
| 2 | No raw values | IDs instead of names, `undefined`, `null`, `NaN` |
| 3 | No clipping | Buttons or tabs cut at 1440 wide, broken wrapping |
| 4 | Real density | Empty tables or one-row lists |
| 5 | Right semantics | The applicant seeing a Team band or a sealed space; wrong team or visit status |
| 6 | Crisp layout | Cramped panels, overlapping overlays |
| 7 | Fast pages | Any PNG over 500 KB |

A failed gate is fixed at its cause (the Angular surface, the seed or the script), never by
retouching an image.

## Rules

- Fictional data only: Northfield names and `@example.test` addresses. `pnpm run check:vocabulary`
  must pass.
- Use your own database; never seed a shared one.
- Stage explicitly: `git add docs/images/readme/*.png README.md`.
