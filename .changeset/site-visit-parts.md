---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-integration-tests": patch
---

A site visit is one visit made of optional parts: on-site sessions, virtual sessions and staff interviews.

- New entity `SiteVisitInterview` and operations `RequestVisitInterviews`, `ResendVisitInterview`, `CancelVisitInterview`, `MarkVisitInterviewRead` and `GetVisitInterviews`. Interviews need the optional add-on; without it the choice is not offered.
- `SiteVisit.Format` no longer allows `Hybrid`. Existing `Hybrid` visits are migrated to `On Site`; schedule the virtual part as its own session.
- An application leaves the Site Visit stage only when every part is completed or cancelled, every staff interview is read, cancelled or past its due date without the person taking part, and at least one part is completed or read.
- Reviewers on the visiting team read the interview answers in the review workspace and can note on the standards they cover.
