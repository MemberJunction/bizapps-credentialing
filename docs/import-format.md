# Historical import — bundle format v1

An instance administrator moves an organization's past records into Credentialing with one
command. The importer knows nothing of any earlier system: its input is a **bundle**, a folder
holding `bundle.json` and the files that JSON names. Whatever converts an older export into this
format lives outside this repository.

What an import produces (FR-18, BR-16):

- **subjects** — one per party, matched to an existing subject of the organization by display
  name, otherwise created `Active` when the party has a current credential in the bundle and
  `Inactive` otherwise;
- **historical applications** — `IsHistorical`, `Decided` when they have an outcome (with a signed,
  imported `Decision`: no signer, no letter, `SignedAt` = the decided date) and `Closed` otherwise;
- **answers** — `Confirmed`, dated with the application's submitted date;
- **commentary** — internal, human-authored observations marked `IsImported`, with **no author on
  the row**; who wrote each comment and when is kept only on the import batch's own record;
- **documents** — stored and text-extracted, linked to their application, never sent to the
  reading queue (`ReadingStatus` `Not Applicable`);
- **credentials** — `IssuingSource` `Import`, keeping their own number, each with a `Pending`
  renewal cycle so the first renewal opens like any other (FR-18.3).

Everything imported to an application is immutable afterwards, and historical applications never
appear on a live surface (pipeline, assignments, committee docket, comparable answers, agreement
statistics, dashboards). They are the corpus replay evaluation runs against.

## Running an import

From the repository root, after `corepack pnpm run build:packages`:

```sh
corepack pnpm run import:bundle <bundle folder> --organization "<organization name>" --by <administrator email>
```

| Argument | Meaning |
|---|---|
| `<bundle folder>` | The folder holding `bundle.json`; document `file` paths are relative to it and may not leave it. |
| `--organization` | The accrediting organization to import into, by its exact name. The bundle's own `organization` must name the same organization. |
| `--by` | The instance administrator running the import: an active user of type `Owner`. Anyone else is refused with `Only an instance administrator (an active user of type Owner) may import historical records.` The batch records this user. |

The command reads the database settings (`DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`,
`DB_PASSWORD`, optional `DB_TRUST_SERVER_CERTIFICATE`, `DB_ENCRYPT`, `MJ_CORE_SCHEMA`) and the evidence
storage account (`CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT`) from the repository root `.env`, the same
file `mj:migrate` and `mj test run` use.

**Why a command and not a screen.** An import writes every kind of record at once, as the system
user, under the same locks and guards as the application's own operations. The command boots a
standalone MemberJunction provider the way the server transport of `mj test run` does (a SQL Server
connection handed to `setupSQLServerClient`), loads this app's server package, registers the real evidence
store and text extractor, and calls `Importer.Run`
(`packages/CoreEntitiesServer/src/importing/Importer.ts`). Only someone holding the instance's
database settings can run it, and `--by` must still name an instance administrator: an import is an
instance administrator's act, never a credentialing role's. No GraphQL operation exposes it.

On success the command prints the counts and the skipped list, and exits 0:

```text
Imported (batch FA2046B7-CDFC-4225-A347-602357A05985).
Subjects: 2 created, 0 matched to existing subjects.
Applications: 3; answers: 8 (1 skipped); comments: 6 (0 skipped).
Decisions: 3; documents: 3; credentials: 1; renewal cycles: 1.
  Skipped answer: application app-riverstone-2023, lineage aaaaaaaa-1111-4111-8111-111111111111 matches no standard of its version.
```

A refused bundle prints `The bundle was not imported:` followed by every problem, writes nothing,
and exits 1.

## Validation — before anything is written

Every problem is reported together; one problem refuses the whole bundle.

**1. Shape** (`ImportBundle.Validate`, `packages/Core/src/rules/ImportBundle.ts`). The messages:

| Problem | Message |
|---|---|
| not a JSON object | `Import bundle must be a JSON object.` |
| an unexpected top-level key | `Unknown top-level key "<key>".` |
| `formatVersion` missing / other than `"1"` | `Missing formatVersion.` / `Unsupported formatVersion "<v>". Expected "1".` |
| `organization` / `program` missing or blank | `Missing organization.` / `Missing program.` |
| `subjects`, `applications`, `credentials` not arrays | `subjects must be an array.` (and so on) |
| an entry not an object | `subjects[<i>] must be an object.` (and so on) |
| a required text missing or blank | `subjects[<i>].key is required.`, `subjects[<i>].displayName is required.`, `applications[<i>].key is required.`, `applications[<i>].subjectKey is required.`, `applications[<i>].versionLabel is required.`, `applications[<i>].commentary[<j>].author is required.`, `applications[<i>].commentary[<j>].text is required.`, `applications[<i>].documents[<j>].file is required.`, `credentials[<i>].key is required.`, `credentials[<i>].subjectKey is required.`, `credentials[<i>].credentialNumber is required.`, `credentials[<i>].versionLabel is required.` |
| a duplicate key or number | `Duplicate subject key "<k>".`, `Duplicate application key "<k>".`, `Duplicate credential key "<k>".`, `Duplicate credentialNumber "<n>".` (numbers compared ignoring case) |
| an unknown value | `subjects[<i>].subjectType must be Person or Organization.`, `applications[<i>].outcome must be Approved, Deferred, Denied, or null.`, `applications[<i>].responses[<j>].selfAssessment must be Met, Partially Met, or Not Met.`, `applications[<i>].commentary[<j>].type must be Finding, Discrepancy, Comment, Flag, or Recommendation.`, `credentials[<i>].status must be Active, Expired, Suspended, or Revoked.` |
| a bad date | `applications[<i>].submittedOn must be a valid date string.`, `applications[<i>].decidedOn must be null or a valid date string.`, `applications[<i>].commentary[<j>].writtenOn must be a valid date string.`, `credentials[<i>].issuedOn must be a valid date string.`, `credentials[<i>].expiresOn must be a valid date string.` |
| an outcome with no date | `applications[<i>].decidedOn is required when outcome is set.` |
| a bad lineage key | `applications[<i>].responses[<j>].lineageKey must be a valid UUID.`, `applications[<i>].commentary[<j>].lineageKey must be null or a valid UUID.` |
| a non-text answer | `applications[<i>].responses[<j>].text must be a string.` |
| a key naming nothing | `applications[<i>].subjectKey "<k>" names no subject of the bundle.`, `credentials[<i>].subjectKey "<k>" names no subject of the bundle.`, `credentials[<i>].applicationKey names no application of the bundle.`, `credentials[<i>].applicationKey names an application of another subject.` |

**2. Against the organization** (`ImporterWorker`). Checked in this order; the first three stop at once,
the rest are collected together:

| Problem | Message |
|---|---|
| `--organization` names no organization | `No accrediting organization named <name> exists.` (from the command) |
| the bundle names another organization | `This bundle is for "<bundle organization>", not "<organization>".` |
| no program of that name in the organization | `No program named <program> exists in <organization>.` |
| a `versionLabel` (of an application or a credential) names no version of the program | `No version <label> of <program> exists.` |
| two current (`Active` or `Suspended`) credentials for one subject | `Subject <key> has more than one current credential.` |
| a credential number already exists on any credential, in any organization | `Credential number <number> already exists.` |
| a document file cannot be read | `Application <key>: the file <file> could not be read.` |
| a document file is refused by the evidence rules (empty, over 25 MB, a type that cannot be read, contents not matching the extension) | `Application <key>: <file>: <the evidence rule's sentence>` |
| a document names a requirement the version does not have | `Application <key>: no document requirement named <requirement> exists in version <label>.` |

**Answers and comments are matched, never guessed.** Each answer's `lineageKey` is matched to the
standard with that lineage key in the application's version. An answer whose lineage matches no
standard is **skipped** and listed (`SkippedResponses`). A comment whose `lineageKey` matches no
standard is skipped and listed the same way (`SkippedCommentary`); a comment with a `null`
`lineageKey` is recorded on the application as a whole.

## Resuming

An import is not one giant transaction. The run inserts or finds the `ImportBatch` for
(organization, SHA-256 of `bundle.json`):

- `Complete` → nothing to do: `This bundle was already imported (batch …); nothing was written.`;
- `Running` → the earlier run stopped; this run resumes it.

Then, in order — each subject, each application (oldest `submittedOn` first) and each credential is
**its own transaction**, keyed by (`ImportBatchID`, `ImportKey` = the bundle's `key`) and recording
its counts on the batch row in the same transaction. An item already present is skipped, so a stop
anywhere — a crash, a killed process, a lost connection — continues where it left off when the
**same command** is run again on the **same, unchanged** bundle; nothing is duplicated. (A changed
`bundle.json` has a different hash and is a different batch.) A subject matched to an existing one
is remembered on the batch (`MatchedSubjects`), so a resume does not match it twice.

An application's files are stored and text-extracted **before** its transaction. When that
transaction fails, the importer removes the files it stored; if the process dies first, the evidence
orphan sweep removes the stored objects no document references. The batch is marked `Complete` last.

Credential numbers: a credential takes the program's next sequence number (under the program's
sequence lock) and keeps the bundle's own number string. Live issuing afterwards steps past every
number string that exists, so an imported `…-00002` and later live issues never collide.

## The batch record

`ImportBatch` (`MJ_BizApps_Credentialing: Import Batches`): `AccreditingOrganizationID`, `FileName`
(`<folder name>/bundle.json`), `ContentHash`, `FormatVersion`, `Status` (`Running`, `Complete`),
`ImportedByUserID` (the administrator named by `--by`), `StartedAt`, `FinishedAt`, and `Counts`, a
JSON object:

| Field | Meaning |
|---|---|
| `SubjectsCreated`, `SubjectsMatched` | subjects created; bundle subjects matched to existing ones |
| `ApplicationsCreated` | historical applications |
| `ResponsesCreated`, `ResponsesSkipped` | answers written; answers whose lineage matched nothing |
| `ObservationsCreated`, `CommentarySkipped` | comments written; comments whose lineage matched nothing |
| `DecisionsCreated` | imported signed decisions |
| `DocumentsCreated` | documents stored and linked |
| `CredentialsCreated`, `CyclesCreated` | credentials; their renewal cycles |
| `MatchedSubjects` | `[{ Key, SubjectID }]` |
| `SkippedResponses`, `SkippedCommentary` | `[{ ApplicationKey, LineageKey }]` |
| `CommentaryAuthors` | `[{ ObservationID, ApplicationKey, Author, WrittenOn }]` — the only place an imported comment's author is kept |

Credentialing Staff of the organization may read its batches; nobody else may.

## Format v1

`bundle.json` is one JSON object. Unknown top-level keys are refused. Dates are `YYYY-MM-DD` (read
as midnight UTC) or a full ISO 8601 timestamp.

### Top level

| Field | Type | Required | Meaning |
|---|---|---|---|
| `formatVersion` | `"1"` | yes | This format. |
| `organization` | string | yes | The accrediting organization's exact name. |
| `program` | string | yes | The program's exact name in that organization. |
| `subjects` | array | yes (may be empty) | The parties. |
| `applications` | array | yes (may be empty) | Their historical applications. |
| `credentials` | array | yes (may be empty) | Their credentials. |

### `subjects[]`

| Field | Type | Required | Meaning |
|---|---|---|---|
| `key` | string | yes | Unique within the bundle; other entries refer to it. |
| `displayName` | string | yes | Matched (ignoring case) to an existing subject of the organization; otherwise the new subject's name. |
| `subjectType` | `"Person"` or `"Organization"` | no | For a created subject; default `Organization`. Use the program's subject type. |
| `primaryEmail` | string or null | no | For a created subject. When absent, an undeliverable `imported.<key>@example.invalid` is recorded. |

### `applications[]`

| Field | Type | Required | Meaning |
|---|---|---|---|
| `key` | string | yes | Unique within the bundle. |
| `subjectKey` | string | yes | A `subjects[].key`. |
| `versionLabel` | string | yes | A version label of the program. |
| `submittedOn` | date | yes | When it was submitted; also the answers' and documents' date. |
| `decidedOn` | date or null | yes when `outcome` is set | The decision date (`SignedAt`, `EffectiveDate`, `DecidedAt`). |
| `outcome` | `"Approved"`, `"Deferred"`, `"Denied"` or null | yes (may be null) | With an outcome the application is `Decided` with an imported signed decision; without one it is `Closed`. |
| `responses` | array | yes (may be empty) | `{ lineageKey: UUID, text: string, selfAssessment?: "Met" \| "Partially Met" \| "Not Met" }` |
| `commentary` | array | yes (may be empty) | `{ lineageKey: UUID \| null, author: string, writtenOn: date, text: string, type?: "Finding" \| "Discrepancy" \| "Comment" \| "Flag" \| "Recommendation" }` (default type `Comment`) |
| `documents` | array | yes (may be empty) | `{ file: string, requirement?: string }` — `file` relative to the bundle folder; `requirement` the exact name (ignoring case) of a document requirement of the version. Of several documents of one subject for one requirement, the latest application's is `Current` and the earlier ones `Superseded`. |

### `credentials[]`

| Field | Type | Required | Meaning |
|---|---|---|---|
| `key` | string | yes | Unique within the bundle. |
| `subjectKey` | string | yes | A `subjects[].key`. |
| `credentialNumber` | string | yes | Kept as is; must not exist anywhere. |
| `versionLabel` | string | yes | A version label of the program (its renewal lead time sets the cycle window). |
| `issuedOn`, `expiresOn` | date | yes | The credential's dates. |
| `status` | `"Active"`, `"Expired"`, `"Suspended"`, `"Revoked"` | no | Default `Active`. Every credential but a revoked one gets a `Pending` cycle opening the version's renewal lead time before expiry. |
| `applicationKey` | string or null | no | An application of the same subject in the bundle: the issuing application, whose answers a renewal carries forward. |

## Example

The sample bundle in this repository (`packages/IntegrationTests/src/world/sample-import/`) is what
`CRD-33 - Import` imports, retargeted per run. Abridged:

```json
{
  "formatVersion": "1",
  "organization": "Sample Accrediting Body A",
  "program": "Sample Replay Program",
  "subjects": [
    { "key": "sub-riverstone", "displayName": "Dana Riverstone", "subjectType": "Person", "primaryEmail": null },
    { "key": "sub-crestview", "displayName": "Lee Crestview", "subjectType": "Person", "primaryEmail": "lee.crestview@example.com" }
  ],
  "applications": [
    {
      "key": "app-riverstone-2023",
      "subjectKey": "sub-riverstone",
      "versionLabel": "2026",
      "submittedOn": "2023-03-10",
      "decidedOn": "2023-06-01",
      "outcome": "Approved",
      "responses": [
        { "lineageKey": "44f6a14a-6f62-4e0d-9748-fbe4a3d46fea", "text": "Riverstone maintains an incident log reviewed quarterly by the safety committee.", "selfAssessment": "Met" },
        { "lineageKey": "aaaaaaaa-1111-4111-8111-111111111111", "text": "Legacy standard retired prior to the 2026 version.", "selfAssessment": "Met" }
      ],
      "commentary": [
        { "lineageKey": "44f6a14a-6f62-4e0d-9748-fbe4a3d46fea", "author": "Morgan Vance", "writtenOn": "2023-04-12", "text": "Quarterly review minutes confirm four sign-offs across the calendar year.", "type": "Finding" }
      ],
      "documents": [ { "file": "docs/riverstone-incident-log.txt" } ]
    }
  ],
  "credentials": [
    {
      "key": "cred-riverstone-2025",
      "subjectKey": "sub-riverstone",
      "credentialNumber": "SRX-2026-00002",
      "versionLabel": "2026",
      "issuedOn": "2025-05-05",
      "expiresOn": "2028-05-05",
      "status": "Active",
      "applicationKey": "app-riverstone-2025"
    }
  ]
}
```

(The full sample also holds `app-crestview-2024` and `app-riverstone-2025`, which the credential's
`applicationKey` names.) The second answer above names a lineage the program never had, so it is
skipped and listed.
