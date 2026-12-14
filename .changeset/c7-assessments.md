---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-actions": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-integration-tests": patch
---

Phase 7: assessment standards, oral boards, and the extension points the assessment add-ons use (layering plan Tasks 35–38).

- **Schema (section 9 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: `Standard.ResponseType` gains `'Assessment'`, with `AssessmentTiming` (`Before Submission` / `During Review`), `PassingScore` (0–1) and an optional MJ `RubricID`; `AssessmentResult` keeps one current result per application and standard (`Source`, `ExternalReference`, `RubricEvaluationID`, `Score`, `Passed`, `HookRunID`).
- **Rules and gates**: `AssessmentRules`; `Before Submission` results gate submit, `During Review` results gate leaving In Review ("Assessment <code> has no passing result yet."); Program Studio authors assessment standards; the applicant sees an assessment's state, never its score, until the application is decided.
- **Recording results**: `Credentialing.RecordAssessmentResult` (staff, with a reason), the hook-run-bound Action `Credentialing: Record Assessment Result` for customer workflows, and `Assessments.RecordResult`, a server-side helper for add-ons (no hook run; refuses an application that is historical or past In Review).
- **Oral boards**: `SubmitOralBoardScore` / `CloseOralBoard` score a `During Review` standard on its core rubric through `Submit Human Rubric`, recording the mean consensus as the standard's result once two examiners have scored.
- **Add-ons**: the two optional add-on repositories plug into these points without Credentialing referencing them — `bizapps-credentialing-voting` (panel votes on BizApps Voting) and `bizapps-credentialing-caliber` (Caliber interviews as assessment results). See "Optional add-ons" in `docs/automation.md`.
