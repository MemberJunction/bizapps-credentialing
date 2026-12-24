---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-integration-tests": patch
---

One migration for everything after v0.1.x. The twenty unreleased migrations labelled `v0.2.x` to `v0.10.x`, nine of them dated in the future, are replaced by `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`: the hand-written DDL in eleven sections, then the SQL from four CodeGen runs on a clean database, unedited and in the order they ran, so the generated block sits in the migration that needs it. The fourth is on Collaboration 7.2.0, whose Space gained seven columns; the run after it emitted no SQL. A clean replay followed by CodeGen emits no SQL.

What changed in the DDL on the way:

- **Applications upgrade in place.** The migration no longer refuses a database that holds applications. It seeds the `credential-application` space type, writes a Space row for each existing application, and then adds `FK_Application_Space`. `ReviewTeam` is created as a space from the start. The server seats the backfilled spaces at its next start (`ApplicationSpaceSeats.SeatUnseated`, a boot step of the sweep).
- **Task foreign keys.** `HookRun.ParentTaskID` and `StaffTask.TaskGraphTaskID` are foreign keys to MJ's `Task`.
- **Credential registry.** The view is `vwCredentialRegistry`: it reports every status as it is (a suspended credential no longer reads `Pending`) and no longer returns `EvidenceURL`. `UI` no longer holds Read on `MJ_BizApps_Credentialing: Accredited Credentials`; `Credentialing Staff` reads it for its own organizations' programs. The entity's permissions are metadata, and the migration writes only the entity row its generated field rows reference.
- **Switch markers removed.** The five migrations that inserted a `SweepRun` marker are gone, with the code that read them.
- **Placeholder views for CodeGen's first pass.** CodeGen creates views in entity-name order, and seven views read `Name` from `vwApplications` or `vwReviewTeams` before CodeGen has rebuilt those two as Space subtypes. The DDL declares both with the columns the seven read, and CodeGen replaces them in the generated block, so one unedited run succeeds.
- **Regenerated code.** The entities, GraphQL types and forms are CodeGen's output on that database after this app's metadata is pushed. The validators CodeGen writes from CHECK constraints came out with new wording (for example `StageCode is required when HookPoint is Gate or On Enter.`), so those save refusals read differently; the rules are the same.
- **Small things.** `AssessmentResult.Passed` has a default; `OralBoardSession` carries no `COLLATE` clauses.
