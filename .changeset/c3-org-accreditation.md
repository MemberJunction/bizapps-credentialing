---
"@mj-biz-apps/credentialing-actions": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
---

Support full organization accreditation lifecycles (Layering Phase 3):

- **Program outcomes & standing semantics (`Outcome`, `ProgramOutcome`)**: configurable program outcomes across Accreditation, Certification, and Recognition (`full`, `conditional`, `probation`, `deferred`, `denied`, etc.), credential standing badges (`Recognized`, `Conditional`, `Probation`), public verification standing display, and My Credentials standing history.
- **Structured decision conditions (`DecisionCondition`, `DecisionConditionStandard`)**: condition due dates, standard lineage links, freeze-on-submission enforcement, **Conditions due** staff ledger with filtering and waiving (`WaiveCondition`), and scheduled daily overdue-condition alerts (`Credentialing: Notify Overdue Condition` action and `Credentialing: Overdue Conditions` record process).
- **Review teams, Site Visits, Team Reports & Applicant Responses (`ReviewTeam`, `ReviewTeamMember`, `SiteVisit`, `TeamReport`, `ReportResponse`)**: multi-team desk review and site visit teams (`Chair` / `Member`), site visit scheduling/completion, chair-authored team reports compiled from observations, anonymized staff-released report projections to applicants (`AuthorLabel = 'Review team'`), and time-windowed applicant responses.
- **Follow-up applications (`Monitoring Report`, `Interim Report`, `Substantive Change`) & multi-site credential scope (`DecisionSiteScope`, `CredentialScope`)**: standard-scoped follow-up applications linked to open conditions with optional direct staff resolution (`ResolveFollowUp` when `FollowUpRequiresCommittee = 0`), parent/child site organization hierarchies (`SubjectHierarchy`), scoped site selection on decisions, and multi-site display across My Credentials and public verification.
- **Verification & seeding**: idempotent `"Sample Facility Accreditation"` world fixture in `packages/IntegrationTests/src/world/accreditation-world.ts`, `applicant-facility` dev persona, regression section `AP` (`Organization accreditation`), and full Phase 3 verification record.
