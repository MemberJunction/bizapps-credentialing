# Credentialing Caliber (optional)

Runs Credentialing's assessment standards and site-visit staff interviews as [BizApps Caliber](https://github.com/MemberJunction/bizapps-caliber)
interviews. It is a second Open App in this repository, installed only by hosts that have Caliber:

```sh
mj app install https://github.com/MemberJunction/bizapps-credentialing/caliber
```

Credentialing installs and runs without it. Caliber's packages are not on the public npm registry, so this folder is
outside the repository's pnpm workspace, lockfile, CI build and publish workflow: building it, testing it and publishing
its packages need an npm account that can read Caliber's.

**Not released yet.** The command above works once Credentialing is released and a release has published the
`@mj-biz-apps/credentialing-caliber-*` packages, added a `Metadata_Sync` migration for `metadata/` (an install runs migrations and never reads `metadata/`) and
tagged `caliber@<version>`. Until then, install it from a checkout: see [Develop](#develop).

## What it does

| Credentialing | This add-on | BizApps Caliber |
|---|---|---|
| A `During Review` Assessment standard, mapped to a Caliber Step; the application enters In Review and the `On Enter` hook runs as `Credentialing Automation` | `Credentialing Caliber: Send Interview Invite` reads `Credentialing: Get Hook Context`, mints an invite per mapped standard as the add-on's service user, mails the link to the subject's contacts through MJ Communication, records the invite scope in `InterviewInvite`, and records `Needs Review` "Interview invitation sent." on the hook's check | `Caliber: Mint Widget Invite` mints an invite scope whose subject is the application |
| A `Before Submission` Assessment standard; hooks never fire on a Draft | The scheduled job `Credentialing Caliber: Pre-Submission Invites` (every five minutes, owned by the service user) runs `Credentialing Caliber: Send Pre-Submission Invites`, which sends the same invitations to every live Draft that has none yet. After a failed send it waits 30 minutes before it tries that application again | — |
| `Assessments.RecordResult` records the standard's result; `During Review` results gate leaving In Review, `Before Submission` results gate submit | `CredentialingReviewAdvanceDriver` (`ReviewAdvanceDriverBase`, key `Credentialing`) maps the session's invite scope to its `InterviewInvite`, then records `Source: 'Interview'`, `Passed` from the disposition, the assessment's `RubricEvaluationID` and `OverallScore`, and the assessment ID as `ExternalReference` | The applicant interviews on the invite; Caliber evaluates; a reviewer decides through `Caliber.SubmitReviewDecision` |
| The applicant opens an invited Assessment standard and starts the interview in place; it runs in a panel under its own invitation | `InterviewSessionProvider` (`BaseAssessmentSessionProvider`) reports each invited standard as ready, in progress or awaiting review, and mints a new link for the panel. The browser tab that opened an interview returns to it while it is in progress, for ten minutes after leaving it; any other browser is told so, and gets a new link, and so a new interview. After ten minutes the interview is over: Caliber's next sweep scores it as it is, and staff can open it once no other one is in progress. No mail is sent and no `InterviewInvite` row is added | `Caliber: Mint Widget Invite` mints the link; the Step's attempt limit still counts every finished interview |
| Staff open **Review the interview** on the application, read it and record the decision there | `InterviewReviewPanelComponent` (`BaseAssessmentReviewPanel`, client package `@mj-biz-apps/credentialing-caliber-ng`) shows Caliber's review, without its outcome form and the interviewer's instructions. The full transcript shows only to staff who may read the interview's conversation | Caliber checks the reviewer's own access and records the decision, which the review driver sends back to the standard |
| Staff add staff interviews to a site visit (for non-Assessment standards), send links, resend or cancel; the visiting team reads answers grouped by standard and scoring point and marks each interview read | `VisitInterviewProvider` (`BaseVisitInterviewProvider`, key `Visit Interview`) lists eligible standards (`MaxAttempts = 1`), claims, mints, checks and mails one link per `VisitInterviewInvite` row (each link expires at `DueAt`), revokes cancelled or superseded links (a resend that fails also turns off the earlier link, so staff send again), and reads live states and rubric answers/quotes. The scheduled job `Credentialing Caliber: Turn Off Cancelled Visit Links` (every five minutes, owned by the service user) runs `Credentialing Caliber: Turn Off Cancelled Visit Links` to revoke any active link left on a cancelled interview | `Caliber: Mint Widget Invite` mints a scope whose subject is the `VisitInterviewInvite` row; revoking the scope (`Status = 'Revoked'`) stops the link; Caliber evaluates the completed interview against its core rubric and stores quotes in `Caliber: Assessments.Evidence` |

Disposition mapping (for Assessment standards): `Advance` records a passed result, `Reject` a failed one, `Hold` (or any
other rung) records nothing until the reviewer decides. The score never decides pass or fail. A refusal from
Credentialing (the application has left In Review or is historical) is reported to Caliber as `unchanged` and not
retried.

The invite token appears only in the emailed link and in the answer to the applicant who starts the interview. It is never written to a Credentialing row or to this add-on's
tables, the mint runs without an action execution log, and the Communication Log of the message shows
`[interview link withheld]` in its place.

## Schema

`__mj_BizAppsCredentialingCaliber` (entities `Credentialing Caliber: Interview Standards`, `Credentialing Caliber:
Interview Invites`, `Credentialing Caliber: Visit Interview Invites`):

- `InterviewStandard` (`StandardID` unique, `CaliberStepID`, `InviteTTLHours` null = the Step's own lifetime): which
  Caliber Step runs interviews for a Credentialing standard. Assessment standards use it for applicant interviews;
  non-Assessment standards (whose Step resolves `MaxAttempts = 1`) use it for site-visit staff interviews. Credentialing
  Admins maintain it.
- `InterviewInvite` (`ApplicationID`, `StandardID`, `InviteScopeID`, `CaliberStepID`, `SentAt`): which applicant
  assessment invite belongs to which standard.
- `VisitInterviewInvite` (`SiteVisitInterviewID`, `CaliberStepID`, `InviteScopeID`, `SentAt`): one row per link sent
  for a site-visit staff interview (asking again adds a row). The row itself is the invite's subject in Caliber so
  `MaxAttempts = 1` counts per link and the review driver ignores it; `InviteScopeID` is recorded before mailing so a
  failed or cancelled link can still be turned off.

The references into Credentialing and Caliber are loose `UNIQUEIDENTIFIER` columns, not foreign keys.

## Setup

1. **Install** Caliber (`>=7.1.0 <8.0.0`) and Credentialing, then this app with the command above. Its metadata adds the
   service user `credentialing.caliber@memberjunction.local` (roles `Credentialing Caliber Service` and
   `Caliber Operator`, including row-filtered `CanUpdate` on `Caliber: Invite Scopes` for `Credentialing Caliber: Visit
   Interview Invites`), the three Actions and the two scheduled jobs (`Credentialing Caliber: Pre-Submission Invites`
   and `Credentialing Caliber: Turn Off Cancelled Visit Links`). MJAPI's scheduler must be on (`scheduledJobs.enabled`,
   MemberJunction's default). Then run `mj rls reconcile`: Caliber and this app add grants on MemberJunction's own
   tables, and until the database's row security is rebuilt from them SQL Server refuses the invitation.
2. **The Caliber Step.**
   - **For Assessment standards (applicant interviews):** Author the interview as usual (persona, a Caliber-scoped core
     rubric, `DispositionPolicy` `RequireHumanReview`). Select this add-on's review driver in the Step's
     **`DriverOverrides`**:

     ```json
     [{ "key": "ReviewAdvance", "driver": "Credentialing" }]
     ```

     Without it, a reviewer's decision stays on the Caliber assessment and the Credentialing standard never receives a
     result. A Step that already overrides another seam keeps its entries:
     `[{"key":"EvalModel","driver":"AIPrompt"},{"key":"ReviewAdvance","driver":"Credentialing"}]`. Caliber refuses to
     start a session whose `DriverOverrides` name a driver this server does not register, so the add-on must be loaded
     on every MJAPI that serves the Step.
   - **For site-visit staff interviews (non-Assessment standards):** Do **not** select the `Credentialing` review driver
     in `DriverOverrides` — staff interviews never record an `AssessmentResult`, and the visiting team reads their
     answers directly in Credentialing's review workspace. Configure the Step with:
     - `MaxAttempts = 1` (set on the Step or inherited from a parent Step; Steps that do not resolve `MaxAttempts = 1`
       are omitted from interview topics and refused at send time),
     - one rubric criterion per question (each criterion is shown as a scoring point across interviewees), and
     - a consent notice saying `"Your answers are scored by AI and read by a person."` (Caliber's built-in notice only
       mentions AI).
3. **The mapping.** Add a `Credentialing Caliber: Interview Standards` row per Assessment standard or site-visit
   interview standard: `StandardID`, `CaliberStepID`, and (for Assessment standards) optional `InviteTTLHours`
   (site-visit interview links always expire at the interview's `DueAt`).
4. **The In Review hook** (for `During Review` standards). On the program version, bind
   `Credentialing Caliber: Send Interview Invite` as an **`On Enter`** hook on **`In Review`**. Not as a `Gate`: the
   check it writes stays `Needs Review` (the hook run ends when the invitation is sent), and the assessment result is
   already what gates leaving In Review.
5. **Reviewers.** Give the staff who decide interviews Caliber's role `CaliberCompanyUser` for the Step's company.
   Without it, opening an interview tells them to ask an administrator for access. Visiting-team reviewers who read
   site-visit staff interviews do **not** need a Caliber role: Credentialing serves those answers after checking their
   team assignment.
6. **Mail** (host environment): `CREDENTIALING_CALIBER_MAIL_FROM` (falls back to Caliber's
   `CALIBER_COMMS_DEFAULT_FROM`), `CREDENTIALING_CALIBER_MAIL_PROVIDER` (default `SendGrid`, whose package the host
   must import), `CREDENTIALING_CALIBER_MAIL_MESSAGE_TYPE` (default `Email`) and, on a development host without a mail
   service, `CREDENTIALING_CALIBER_MAIL_DRY_RUN=true` (MJ Communication's dry run: the Communication Log is written
   and the provider builds its payload, but nothing is sent). Links are composed on `MJAPI_PUBLIC_URL`; without it no
   invitation is sent.

## Develop

With npm access to Caliber's packages, build Credentialing at the repository root (`pnpm install`, then
`pnpm run build:packages`); this folder installs those packages from the checkout (`.pnpmfile.cjs`). Then, from this
folder:

```sh
pnpm install
pnpm run build:packages
pnpm run mj:migrate                          # on a database that has Credentialing and Caliber
pnpm mj sync push --dir=metadata --ci
pnpm mj sync push --dir=metadata-tests --ci
pnpm run metadata:strip-sync                 # removes the `sync` blocks the push wrote
pnpm mj rls reconcile
pnpm test                                    # unit tests
MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 pnpm mj test run --name "CRDC-01 - Caliber interview as an assessment"
```

Database settings come from the environment (`mj.config.cjs`); the integration check also needs `MJAPI_PUBLIC_URL`,
`CREDENTIALING_CALIBER_MAIL_FROM` and `CREDENTIALING_CALIBER_MAIL_DRY_RUN=true`. The integration bundle (`credcal-interview.1`–`.7`) runs in its own scratch
organization, Caliber company, personas, Steps and programs (`packages/IntegrationTests/src/scratch.ts`). It covers both
assessment interviews (`.1`–`.4`) and site-visit staff interviews (`.5` interviews-only end-to-end visit, `.6` real-database
resend/withdraw/sweep/two-standard/ask-again races, `.7` per-role operation and direct entity visibility). It drives
Caliber's real session start, close, evaluation and review operation; the one stubbed boundary is the LLM scorer, a
registered `EvalModelBase` the scratch Step selects through `DriverOverrides`.
