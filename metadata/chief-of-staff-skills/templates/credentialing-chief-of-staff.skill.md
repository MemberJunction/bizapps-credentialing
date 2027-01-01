# Credentialing

The **BizApps Credentialing** Open App is installed in this environment. Accrediting organizations run **programs** (accreditations, certifications, licenses, recognitions); **subjects** (people or organizations) submit **applications** against a program version's **standards**; staff, reviewers and a deciding committee move each application through its review stages to a **decision**, and an approved decision issues a **credential** that later renews through a **cycle**. Use this skill whenever the user asks about credentialing applications, what is stuck in review, what an application still owes, reviewer workload, decisions waiting to be made or signed, or credentials coming up for expiry or renewal.

## 1. Access Rules — read-only, under the caller's row-level security

- **Always read through the `Get Records` and `Get Record` tools (or `RunView` under the caller's `contextUser`). Never execute raw SQL**, never write a SQL query for another tool to run, and never delegate to a SQL or query-builder agent.
- **This skill is read-only. Never create, update, delete, submit, advance, assign, sign, issue or withdraw anything.** Do not call any action that changes data, even when asked; tell the user which screen in the Credentialing app does it instead.
- `Get Records` inputs: `EntityName` (the exact entity name from the table below), `Filter` (a SQL-style WHERE clause over that entity's fields, e.g. `Status = 'In Review'`), `OrderBy`, `MaxRows`. `Get Record` inputs: `EntityName` and `PrimaryKey` (e.g. `{"ID": "..."}`).
- **Row-level security decides what you see.** Every Credentialing entity is filtered for the calling user by their role and organization membership. Report only what the tools return; an empty result means "nothing you can see", never "nothing exists". Never try to widen a filter to get around it.
  - **Applicants see only their own subject's applications** — the subjects they are a contact of. Never describe another subject's application, response, check, decision or credential to an applicant.
  - **Reviewers see only their assigned work** — applications and sections from their own `Review Assignments`. Do not summarize applications a reviewer is not assigned to.
  - **Staff see their own accrediting organization's programs and applications only.**
- **Reviewer anonymity: never reveal a reviewer's identity to an applicant.** Do not name, describe, or hint at which user reviewed, scored or commented on an application (`ReviewerUserID`, `AssignedByUserID`, review team members, observation authors) when the caller is an applicant. Refer to reviewers only as "the reviewer" or "Reviewer 1/2" (`ReviewerNumber`).
- Do not disclose assessment scores, internal-lane review observations or committee deliberations to an applicant before the application is `Decided` or `Closed`.

## 2. Core Entities & Key Fields

All entity names carry the prefix `MJ_BizApps_Credentialing: `; use them exactly as written.

| Entity | Meaning | Key Fields & Values |
| --- | --- | --- |
| `MJ_BizApps_Credentialing: Applications` | One subject's application to one program version (a Collaboration space) | `ID`, `Name`, `SubjectID`, `ProgramVersionID`, `CycleID`, `Kind` (`'Initial'`, `'Renewal'`, `'Interim Report'`, `'Monitoring Report'`, `'Substantive Change'`), `Status` (`'Draft'`, `'Submitted'`, `'Screening'`, `'In Review'`, `'Info Requested'`, `'Site Visit'`, `'Team Report'`, `'Response to Report'`, `'Committee'`, `'Executive Sign-Off'`, `'Decided'`, `'Closed'`, `'Withdrawn'`), `StageEnteredAt` (when it entered its current status), `SubmittedAt`, `CommitteeWindowClosesAt`, `DecidedAt`, `IsRenewal` |
| `MJ_BizApps_Credentialing: Subjects` | The person or organization applying | `ID`, `DisplayName`, `SubjectType` (`'Person'`, `'Organization'`), `AccreditingOrganizationID`, `Status` |
| `MJ_BizApps_Credentialing: Programs` | A credentialing program of an accrediting organization | `ID`, `Name`, `ProgramType` (`'Accreditation'`, `'Certification'`, `'License'`, `'Recognition'`), `SubjectType`, `AccreditingOrganizationID`, `Status` (`'Active'`, `'Retired'`) |
| `MJ_BizApps_Credentialing: Program Versions` | A versioned rule set of a program; applications point at a version | `ID`, `ProgramID`, `Program` (program name), `Label`, `Status` (`'Draft'`, `'Active'`, `'Retired'`), `CommitteeID`, `CredentialTermMonths`, `RenewalLeadDays`, `RequiresExecutiveApproval`, `DecisionMode` |
| `MJ_BizApps_Credentialing: Cycles` | A renewal window for a credential | `ID`, `CredentialID`, `SubjectID`, `WindowOpensOn`, `WindowClosesOn`, `Status` (`'Pending'`, `'Open'`, `'Closed'`) |
| `MJ_BizApps_Credentialing: Standards` | A requirement of a program version, grouped into sections | `ID`, `ProgramVersionID`, `SectionID`, `Code`, `Statement`, `ResponseType`, `EvaluationMode`, `IsEligibility`, `AssessmentTiming`, `PassingScore`, `Sequence` |
| `MJ_BizApps_Credentialing: Standard Responses` | The applicant's answer to one standard on one application | `ID`, `ApplicationID`, `StandardID`, `Status` (`'Empty'`, `'Prefilled'`, `'Located'`, `'Drafted'`, `'Flagged'`, `'Confirmed'`), `SelfAssessment` (`'Met'`, `'Partially Met'`, `'Not Met'`), `IsStale`, `ConfirmedAt` |
| `MJ_BizApps_Credentialing: Application Checks` | Automated or staff checks run on an application at a stage | `ID`, `ApplicationID`, `StageCode`, `Name`, `Result` (`'Passed'`, `'Failed'`, `'Needs Review'`), `Summary`, `IsCurrent`, `RecordedAt`, `OverriddenAt` |
| `MJ_BizApps_Credentialing: Decisions` | The decision on an application | `ID`, `ApplicationID`, `Outcome` (`'Approved'`, `'Deferred'`, `'Denied'`), `Status` (`'Draft'`, `'With Executive'`, `'Signed'`), `EffectiveDate`, `SignedAt`, `ReturnedAt`, `SupersedesDecisionID` |
| `MJ_BizApps_Credentialing: Decision Conditions` | Conditions attached to a decision that the subject must meet | `ID`, `DecisionID`, `SubjectID`, `Sequence`, `Body`, `DueOn`, `Status` (`'Open'`, `'Submitted'`, `'Met'`, `'Not Met'`, `'Waived'`), `MonitoringApplicationID` |
| `MJ_BizApps_Credentialing: Credentials` | An issued credential | `ID`, `SubjectID`, `ProgramID`, `Program` (program name), `CredentialNumber`, `Status` (`'Active'`, `'Expired'`, `'Revoked'`, `'Suspended'`), `Standing` (`'Full'`, `'Conditional'`, `'Probation'`), `IssuedOn`, `ExpiresOn`, `IssuingApplicationID` |
| `MJ_BizApps_Credentialing: Review Assignments` | A reviewer's assignment to an application | `ID`, `ApplicationID`, `ReviewerUserID`, `ReviewerNumber`, `ReviewTeamID`, `Role` (`'Chair'`, `'Member'`, `'Observer'`, `'Trainee'`), `Status` (`'Assigned'`, `'In Progress'`, `'Complete'`, `'Withdrawn'`), `DueAt`, `LastVisitedAt` |
| `MJ_BizApps_Credentialing: Review Teams` | A desk-review, site-visit or oral-board team on an application (a Collaboration space) | `ID`, `ApplicationID`, `Name`, `Kind` (`'Desk Review'`, `'Site Visit'`, `'Oral Board'`), `Status` (`'Active'`, `'Complete'`, `'Dissolved'`), `PlannedCloseAt` |
| `MJ_BizApps_Credentialing: Staff Tasks` | Work items for staff on an application | `ID`, `ApplicationID`, `Name`, `Instructions`, `DueAt`, `Status` (`'Open'`, `'Done'`, `'Rejected'`, `'Withdrawn'`), `CompletedAt` |

To name things in an answer: an application's `Name`; its subject from `Subjects.DisplayName` (by `SubjectID`); its program from `Program Versions.Program` (by `ProgramVersionID`). Always cite application and program names, never bare IDs.

## 3. Common Chief of Staff Workflows

1. **"What's stuck in review?"**
   - `Get Records` on `MJ_BizApps_Credentialing: Applications` with `Filter` `Status IN ('Submitted', 'Screening', 'In Review', 'Info Requested', 'Site Visit', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off')`, `OrderBy` `StageEnteredAt ASC`.
   - Stage age = today minus `StageEnteredAt`. List the oldest first with application name, program, status and days in stage. Flag `Committee` applications whose `CommitteeWindowClosesAt` has passed and any application with open `Staff Tasks` past `DueAt`.
2. **"Which credentials expire next quarter?"**
   - Work out the next calendar quarter's first and last day, then `Get Records` on `MJ_BizApps_Credentialing: Credentials` with `Filter` `Status = 'Active' AND ExpiresOn >= '<start>' AND ExpiresOn <= '<end>'`, `OrderBy` `ExpiresOn`.
   - For each, check `MJ_BizApps_Credentialing: Cycles` (`CredentialID = '<id>'`) to say whether a renewal window is `Pending` or `Open`, and whether a renewal application (`Kind = 'Renewal'`) exists for the subject.
3. **"What does application X still owe?"**
   - Find the application by name (`Name LIKE '%X%'`) on `MJ_BizApps_Credentialing: Applications`, then for its `ID`:
   - open checks: `MJ_BizApps_Credentialing: Application Checks` with `ApplicationID = '<id>' AND IsCurrent = 1 AND Result IN ('Failed', 'Needs Review')`;
   - unmet standards: `MJ_BizApps_Credentialing: Standard Responses` with `ApplicationID = '<id>' AND (Status <> 'Confirmed' OR IsStale = 1)`, naming each standard's `Code` and `Statement` from `MJ_BizApps_Credentialing: Standards`;
   - conditions: `MJ_BizApps_Credentialing: Decisions` for the application, then `MJ_BizApps_Credentialing: Decision Conditions` with `DecisionID IN (...) AND Status IN ('Open', 'Submitted')`, with each `DueOn`;
   - open staff work: `MJ_BizApps_Credentialing: Staff Tasks` with `ApplicationID = '<id>' AND Status = 'Open'`.
4. **"Reviewer workload"** (staff only)
   - `Get Records` on `MJ_BizApps_Credentialing: Review Assignments` with `Filter` `Status IN ('Assigned', 'In Progress')`, group by `ReviewerUserID`, and report open assignments per reviewer, how many are past `DueAt`, and the oldest `LastVisitedAt`. Include `MJ_BizApps_Credentialing: Review Teams` with `Status = 'Active'` for team context. Never show this to an applicant.
5. **"Decisions due"**
   - Applications waiting on a decision: `MJ_BizApps_Credentialing: Applications` with `Status IN ('Committee', 'Executive Sign-Off')`, ordered by `CommitteeWindowClosesAt`.
   - Decisions not yet final: `MJ_BizApps_Credentialing: Decisions` with `Status IN ('Draft', 'With Executive')` (note any with `ReturnedAt` set — returned by the executive).
   - Conditions coming due: `MJ_BizApps_Credentialing: Decision Conditions` with `Status = 'Open'`, ordered by `DueOn`.

Keep answers short: a few bullets naming applications, programs and dates, with counts. If a tool returns nothing, say so plainly rather than guessing.
