---
"@mj-biz-apps/credentialing-core": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
"@mj-biz-apps/credentialing-server": patch
"@mj-biz-apps/credentialing-integration-tests": patch
---

Review hardening.

- **Hooks are written only inside an operation.** `ProgramVersionHookEntityServer` refuses every save and delete that is not made through `OperationWrite`, for every caller, staff and the system user included. A generated GraphQL mutation used to skip what `Credentialing.SaveHook` checks (the internal Credentialing actions, `HookRules.ValidateBinding`, an Active target), and a hook decides what the shared Credentialing Automation account runs. `SaveHook`, `DeleteHook`, `CloneVersionToDraft` and the Draft version's own delete cascade write hooks through the operation scope. The integration checks write their scratch hooks the same way, and `cred-schema.6` and `cred-review-schema.9` assert the direct save is refused.
- **Oral board scores are written only by `SubmitOralBoardScore`.** `Credentialing Reviewer` keeps Read on `MJ: Rubric Evaluations` and `MJ: Rubric Evaluation Scores` (its own rows) and loses Create and Update. A direct save used to skip the operation's checks on the application's status, the standard's scope and the rubric. The operation now writes the evaluation as the system user, with the examiner recorded as `EvaluatorUserID`, after those checks.
- **The docket and `GetMyAssignments` apply the conflict-of-interest rule.** A committee member, signatory or reviewer with an Employee, Board Member, Consultant or Active relationship to the applicant's organization, its parent or its children no longer sees that application's row in either list. Opening it was already refused.
- **`RunStageHooks` requires the staff actor for the application's subject.** It checked only that the caller could reach the application, so a user who is staff of one organization and a contact of another could re-fire the other's stage hooks.
- **Verification links are composed by MJ's `ApiRoute`.** `GetMyCredentials` and the registry export return an absolute verification URL from a link resolver the server registers (`ApiRouteLinks`), so the link holds under `MJAPI_BASE_PATH` and `MJAPI_PUBLIC_URL`. `RegistryExportRow.VerificationPath` is renamed `VerificationURL`.
