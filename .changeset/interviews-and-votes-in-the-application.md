---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-integration-tests": patch
---

Online assessments and panel votes are done inside Credentialing.

- **Assessments**: `Credentialing.StartAssessment` lets an invited applicant take an online assessment from the standard it belongs to; staff open and decide it from the application. Add-ons supply the assessment through `BaseAssessmentSessionProvider` (server) and `BaseAssessmentReviewPanel` (client). Without one, nothing changes on either screen.
- **Panel votes**: committee members vote on the docket, and `Credentialing.ClosePanelVote` lets staff who hold `Voting Administrator` close the vote and record the result from the application. `BasePanelVoteProvider` gains two abstract methods, `Turnout` and `CloseAndCertify`: a provider of your own must add both.
- `@mj-biz-apps/credentialing-ng` now requires `@mj-biz-apps/voting-ng` `>=7.0.0 <8.0.0`.
