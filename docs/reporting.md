# Host Reporting & Queryable Record Guide

This guide is for **host (instance) administrators** writing saved platform queries (`MJ: Queries`) and reports over BizApps Credentialing data (FR-16.1, FR-16.4).

## Access and Row-Level Security Warning

- **Saved platform queries are NOT row-filtered by accrediting organization.** MemberJunction authorizes saved queries at the query level (`MJ: Query Permissions`) rather than applying entity row-level security filters to arbitrary joined SQL. A user who can run a saved query can read every organization's rows returned by that query.
- **No credentialing role (`Credentialing Staff`, `Credentialing Admin`, `Credentialing Reviewer`, `Credentialing Committee`, `Credentialing Applicant`) is granted permission to read, create, or run `MJ: Queries`.**
- Saved cross-subject queries over the base views belong exclusively to **host administrators** (for example, `Owner` / `Developer` / `UI` operators who manage the instance across organizations, or host reports explicitly scoped to a single organization in SQL).
- **Replay isolation:** Always filter `ReviewObservation.EvaluationRunID IS NULL` when querying live or historical review findings so offline replay evaluation runs do not mix into reporting counts.
- **Historical records (`IsHistorical`):** Imported historical applications carry `Application.IsHistorical = 1` (FR-16.4, BR-16). Every live operational surface (`GetDashboard`, `GetPipeline`, reviewer workspaces, comparable answers) excludes `IsHistorical = 1`. Host reporting queries should explicitly filter on `a.IsHistorical` and label historical rows (`CASE WHEN a.IsHistorical = 1 THEN 'Historical' ELSE 'Live' END`) whenever historical records are included.

---

## Entities, Base Views, and Join Keys

All credentialing entities live in schema `__mj_BizAppsCredentialing`.

### Program Authoring Entities

| Entity Name | Base View | Key Join Columns |
|---|---|---|
| `MJ_BizApps_Credentialing: Accrediting Organizations` | `vwAccreditingOrganizations` | `ID`, `OrganizationID` (Common Organization) |
| `MJ_BizApps_Credentialing: Programs` | `vwPrograms` | `ID`, `AccreditingOrganizationID -> AccreditingOrganization.ID` |
| `MJ_BizApps_Credentialing: Program Versions` | `vwProgramVersions` | `ID`, `ProgramID -> Program.ID`, `CommitteeID` |
| `MJ_BizApps_Credentialing: Sections` | `vwSections` | `ID`, `ProgramVersionID -> ProgramVersion.ID`, `Number`, `Sequence` |
| `MJ_BizApps_Credentialing: Standards` | `vwStandards` | `ID`, `SectionID -> Section.ID`, `ProgramVersionID -> ProgramVersion.ID`, `LineageKey` |
| `MJ_BizApps_Credentialing: Document Requirements` | `vwDocumentRequirements` | `ID`, `ProgramVersionID -> ProgramVersion.ID` |

### Application, Response, and Evidence Entities

| Entity Name | Base View | Key Join Columns |
|---|---|---|
| `MJ_BizApps_Credentialing: Subjects` | `vwSubjects` | `ID`, `AccreditingOrganizationID -> AccreditingOrganization.ID` |
| `MJ_BizApps_Credentialing: Applications` | `vwApplications` | `ID`, `SubjectID -> Subject.ID`, `ProgramVersionID -> ProgramVersion.ID`, `CycleID -> Cycle.ID`, `IsHistorical` |
| `MJ_BizApps_Credentialing: Standard Responses` | `vwStandardResponses` | `ID`, `ApplicationID -> Application.ID`, `StandardID -> Standard.ID`, `SubjectID -> Subject.ID` |
| `MJ_BizApps_Credentialing: Response Citations` | `vwResponseCitations` | `ID`, `StandardResponseID -> StandardResponse.ID`, `EvidenceDocumentID -> EvidenceDocument.ID`, `ExtractionID -> Extraction.ID` |
| `MJ_BizApps_Credentialing: Evidence Documents` | `vwEvidenceDocuments` | `ID`, `SubjectID -> Subject.ID`, `DocumentRequirementID -> DocumentRequirement.ID`, `FileID` |
| `MJ_BizApps_Credentialing: Application Documents` | `vwApplicationDocuments` | `ID`, `ApplicationID -> Application.ID`, `EvidenceDocumentID -> EvidenceDocument.ID`, `DocumentAttestationID -> DocumentAttestation.ID` |
| `MJ_BizApps_Credentialing: Application Clock Pauses` | `vwApplicationClockPauses` | `ID`, `ApplicationID -> Application.ID`, `PausedAt`, `ResumedAt` |

### Review, Decision, Credential, and Trust Entities

| Entity Name | Base View | Key Join Columns |
|---|---|---|
| `MJ_BizApps_Credentialing: Review Observations` | `vwReviewObservations` | `ID`, `ApplicationID -> Application.ID`, `StandardID -> Standard.ID`, `ReviewRunID -> ReviewRun.ID`, `EvaluationRunID`, `AIPromptRunID` |
| `MJ_BizApps_Credentialing: Observation Reactions` | `vwObservationReactions` | `ID`, `ReviewObservationID -> ReviewObservation.ID`, `ReviewerUserID`, `IsCurrent` |
| `MJ_BizApps_Credentialing: Decisions` | `vwDecisions` | `ID`, `ApplicationID -> Application.ID` (unique), `SubjectID -> Subject.ID`, `Outcome`, `Status`, `SignedAt`, `IsImported` |
| `MJ_BizApps_Credentialing: Recommendations` | `vwRecommendations` | `ID`, `DecisionID -> Decision.ID`, `SourceObservationID -> ReviewObservation.ID` |
| `MJ_BizApps_Credentialing: Credentials` | `vwCredentials` | `ID`, `SubjectID -> Subject.ID`, `ProgramID -> Program.ID`, `IssuingApplicationID -> Application.ID` |
| `MJ_BizApps_Credentialing: Cycles` | `vwCycles` | `ID`, `CredentialID -> Credential.ID`, `SubjectID -> Subject.ID` |
| `MJ_BizApps_Credentialing: Agreement Statistics` | `vwAgreementStatistics` | `ID`, `ProgramID -> Program.ID`, `LineageKey`, `Period` (`'ALL'` or `'YYYY-MM'`) |

### Core Join Paths

```text
AccreditingOrganization (o)
  ├──< Program (p) ──< ProgramVersion (v) ──< Section (sec) ──< Standard (st)
  │                                  │
  └──< Subject (s) ──< Application (a) [ProgramVersionID = v.ID, IsHistorical = 0|1]
                         ├──< StandardResponse (sr) [StandardID = st.ID] ──< ResponseCitation (rc)
                         ├──< ApplicationDocument (ad) ──> EvidenceDocument (ed)
                         ├──< ApplicationClockPause (cp)
                         ├──< ReviewObservation (obs) [StandardID = st.ID, EvaluationRunID IS NULL]
                         │      └──< ObservationReaction (rx) [IsCurrent = 1]
                         └─── Decision (d) ──< Recommendation (rec)
```

> **Note on cross-version standards:** Use `Standard.LineageKey` to track the same standard across multiple `ProgramVersion` rows (for example, `2025` and `2026` of `Certified Compliance Officer` at `Northwind Quality Council`).

---

## Worked Example Saved Queries

Each example below is valid SQL Server syntax for `MJ: Queries` (`Status = 'Approved'`). Each shows how to **exclude** historical applications (`a.IsHistorical = 0`) and how to **include** historical applications (`a.IsHistorical IN (0, 1)`) while labelling every row `Live` or `Historical`.

### 1. Strong Answers to a Standard Across Subjects

Finds confirmed `Met` answers to a standard lineage across subjects, ordered by citation grounding and confirmation date.

**Live applications only (`IsHistorical = 0`):**

```sql
SELECT
    o.Name AS OrganizationName,
    p.Name AS ProgramName,
    v.Label AS VersionLabel,
    st.Code AS StandardCode,
    st.LineageKey,
    s.DisplayName AS SubjectName,
    'Live' AS ApplicationRecordType,
    sr.SelfAssessment,
    sr.ConfirmedAt,
    COUNT(rc.ID) AS CitationCount,
    sr.ResponseText
FROM [__mj_BizAppsCredentialing].[vwStandardResponses] sr
INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = sr.ApplicationID
INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
INNER JOIN [__mj_BizAppsCredentialing].[vwAccreditingOrganizations] o ON o.ID = s.AccreditingOrganizationID
INNER JOIN [__mj_BizAppsCredentialing].[vwStandards] st ON st.ID = sr.StandardID
INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] v ON v.ID = a.ProgramVersionID
INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = v.ProgramID
LEFT JOIN [__mj_BizAppsCredentialing].[vwResponseCitations] rc ON rc.StandardResponseID = sr.ID
WHERE sr.Status = 'Confirmed'
  AND sr.SelfAssessment = 'Met'
  AND a.IsHistorical = 0
GROUP BY
    o.Name,
    p.Name,
    v.Label,
    st.Code,
    st.LineageKey,
    s.DisplayName,
    sr.SelfAssessment,
    sr.ConfirmedAt,
    sr.ResponseText
ORDER BY CitationCount DESC, sr.ConfirmedAt DESC;
```

**Including historical applications (`IsHistorical IN (0, 1)`), labelled:**

Change the `ApplicationRecordType` projection and the `IsHistorical` predicate (and group by `a.IsHistorical`), optionally narrowing to a specific `st.LineageKey`:

```sql
SELECT
    o.Name AS OrganizationName,
    p.Name AS ProgramName,
    v.Label AS VersionLabel,
    st.Code AS StandardCode,
    st.LineageKey,
    s.DisplayName AS SubjectName,
    CASE WHEN a.IsHistorical = 1 THEN 'Historical' ELSE 'Live' END AS ApplicationRecordType,
    sr.SelfAssessment,
    sr.ConfirmedAt,
    COUNT(rc.ID) AS CitationCount,
    sr.ResponseText
FROM [__mj_BizAppsCredentialing].[vwStandardResponses] sr
INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = sr.ApplicationID
INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
INNER JOIN [__mj_BizAppsCredentialing].[vwAccreditingOrganizations] o ON o.ID = s.AccreditingOrganizationID
INNER JOIN [__mj_BizAppsCredentialing].[vwStandards] st ON st.ID = sr.StandardID
INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] v ON v.ID = a.ProgramVersionID
INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = v.ProgramID
LEFT JOIN [__mj_BizAppsCredentialing].[vwResponseCitations] rc ON rc.StandardResponseID = sr.ID
WHERE sr.Status = 'Confirmed'
  AND sr.SelfAssessment = 'Met'
  AND a.IsHistorical IN (0, 1)
GROUP BY
    o.Name,
    p.Name,
    v.Label,
    st.Code,
    st.LineageKey,
    s.DisplayName,
    a.IsHistorical,
    sr.SelfAssessment,
    sr.ConfirmedAt,
    sr.ResponseText
ORDER BY CitationCount DESC, sr.ConfirmedAt DESC;
```

---

### 2. Most Common Gaps by Section

Aggregates non-superseded production findings, discrepancies, and flags (`EvaluationRunID IS NULL`) by program and section to identify where applicants most often fall short.

**Live applications only (`IsHistorical = 0`):**

```sql
SELECT
    o.Name AS OrganizationName,
    p.Name AS ProgramName,
    sec.Number AS SectionNumber,
    sec.Name AS SectionName,
    'Live' AS ApplicationRecordType,
    COUNT(DISTINCT obs.ID) AS GapObservations,
    COUNT(DISTINCT a.ID) AS ApplicationsAffected
FROM [__mj_BizAppsCredentialing].[vwReviewObservations] obs
INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = obs.ApplicationID
INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
INNER JOIN [__mj_BizAppsCredentialing].[vwAccreditingOrganizations] o ON o.ID = s.AccreditingOrganizationID
INNER JOIN [__mj_BizAppsCredentialing].[vwStandards] st ON st.ID = obs.StandardID
INNER JOIN [__mj_BizAppsCredentialing].[vwSections] sec ON sec.ID = st.SectionID
INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] v ON v.ID = a.ProgramVersionID
INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = v.ProgramID
WHERE obs.EvaluationRunID IS NULL
  AND obs.IsSuperseded = 0
  AND obs.ObservationType IN ('Finding', 'Discrepancy', 'Flag')
  AND a.IsHistorical = 0
GROUP BY o.Name, p.Name, sec.Number, sec.Name
ORDER BY GapObservations DESC, p.Name, sec.Number;
```

**Including historical applications (`IsHistorical IN (0, 1)`), labelled:**

```sql
SELECT
    o.Name AS OrganizationName,
    p.Name AS ProgramName,
    sec.Number AS SectionNumber,
    sec.Name AS SectionName,
    CASE WHEN a.IsHistorical = 1 THEN 'Historical' ELSE 'Live' END AS ApplicationRecordType,
    COUNT(DISTINCT obs.ID) AS GapObservations,
    COUNT(DISTINCT a.ID) AS ApplicationsAffected
FROM [__mj_BizAppsCredentialing].[vwReviewObservations] obs
INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = obs.ApplicationID
INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
INNER JOIN [__mj_BizAppsCredentialing].[vwAccreditingOrganizations] o ON o.ID = s.AccreditingOrganizationID
INNER JOIN [__mj_BizAppsCredentialing].[vwStandards] st ON st.ID = obs.StandardID
INNER JOIN [__mj_BizAppsCredentialing].[vwSections] sec ON sec.ID = st.SectionID
INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] v ON v.ID = a.ProgramVersionID
INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = v.ProgramID
WHERE obs.EvaluationRunID IS NULL
  AND obs.IsSuperseded = 0
  AND obs.ObservationType IN ('Finding', 'Discrepancy', 'Flag')
  AND a.IsHistorical IN (0, 1)
GROUP BY o.Name, p.Name, sec.Number, sec.Name, a.IsHistorical
ORDER BY GapObservations DESC, p.Name, sec.Number;
```

---

### 3. Cycle Time by Month

Computes monthly decided application volume and mean running cycle days (elapsed time from `SubmittedAt` to `DecidedAt` minus any `ApplicationClockPause` intervals), grouped by UTC decision month.

**Live applications only (`IsHistorical = 0`):**

```sql
WITH PausesPerApp AS (
    SELECT
        cp.ApplicationID,
        SUM(DATEDIFF(SECOND, cp.PausedAt, COALESCE(cp.ResumedAt, a.DecidedAt))) AS PausedSeconds
    FROM [__mj_BizAppsCredentialing].[vwApplicationClockPauses] cp
    INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = cp.ApplicationID
    WHERE a.SubmittedAt IS NOT NULL
      AND a.DecidedAt IS NOT NULL
    GROUP BY cp.ApplicationID
)
SELECT
    o.Name AS OrganizationName,
    FORMAT(CAST(a.DecidedAt AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM') AS DecidedMonth,
    'Live' AS ApplicationRecordType,
    COUNT(*) AS DecidedApplications,
    ROUND(
        AVG(
            CASE
                WHEN DATEDIFF(SECOND, a.SubmittedAt, a.DecidedAt) - ISNULL(pp.PausedSeconds, 0) < 0 THEN 0.0
                ELSE (DATEDIFF(SECOND, a.SubmittedAt, a.DecidedAt) - ISNULL(pp.PausedSeconds, 0)) / 86400.0
            END
        ),
        1
    ) AS MeanRunningDays
FROM [__mj_BizAppsCredentialing].[vwApplications] a
INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
INNER JOIN [__mj_BizAppsCredentialing].[vwAccreditingOrganizations] o ON o.ID = s.AccreditingOrganizationID
LEFT JOIN PausesPerApp pp ON pp.ApplicationID = a.ID
WHERE a.SubmittedAt IS NOT NULL
  AND a.DecidedAt IS NOT NULL
  AND a.Status IN ('Decided', 'Closed')
  AND a.IsHistorical = 0
GROUP BY o.Name, FORMAT(CAST(a.DecidedAt AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM')
ORDER BY DecidedMonth, o.Name;
```

**Including historical applications (`IsHistorical IN (0, 1)`), labelled:**

```sql
WITH PausesPerApp AS (
    SELECT
        cp.ApplicationID,
        SUM(DATEDIFF(SECOND, cp.PausedAt, COALESCE(cp.ResumedAt, a.DecidedAt))) AS PausedSeconds
    FROM [__mj_BizAppsCredentialing].[vwApplicationClockPauses] cp
    INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = cp.ApplicationID
    WHERE a.SubmittedAt IS NOT NULL
      AND a.DecidedAt IS NOT NULL
    GROUP BY cp.ApplicationID
)
SELECT
    o.Name AS OrganizationName,
    FORMAT(CAST(a.DecidedAt AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM') AS DecidedMonth,
    CASE WHEN a.IsHistorical = 1 THEN 'Historical' ELSE 'Live' END AS ApplicationRecordType,
    COUNT(*) AS DecidedApplications,
    ROUND(
        AVG(
            CASE
                WHEN DATEDIFF(SECOND, a.SubmittedAt, a.DecidedAt) - ISNULL(pp.PausedSeconds, 0) < 0 THEN 0.0
                ELSE (DATEDIFF(SECOND, a.SubmittedAt, a.DecidedAt) - ISNULL(pp.PausedSeconds, 0)) / 86400.0
            END
        ),
        1
    ) AS MeanRunningDays
FROM [__mj_BizAppsCredentialing].[vwApplications] a
INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID
INNER JOIN [__mj_BizAppsCredentialing].[vwAccreditingOrganizations] o ON o.ID = s.AccreditingOrganizationID
LEFT JOIN PausesPerApp pp ON pp.ApplicationID = a.ID
WHERE a.SubmittedAt IS NOT NULL
  AND a.DecidedAt IS NOT NULL
  AND a.Status IN ('Decided', 'Closed')
  AND a.IsHistorical IN (0, 1)
GROUP BY o.Name, FORMAT(CAST(a.DecidedAt AS DATETIMEOFFSET) AT TIME ZONE 'UTC', 'yyyy-MM'), a.IsHistorical
ORDER BY DecidedMonth, o.Name, ApplicationRecordType;
```
