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
- `DissolveReviewTeam` also cancels the team's planned and confirmed site visits, with their meetings and notices, and its open staff interviews. Before, an open visit of a dissolved team kept the application in the Site Visit stage.
- `RequestVisitInterviews` and `ResendVisitInterview` answer an `Outcome` per person: `Sent`, `Failed`, or `Superseded` when someone else sent the interview again or cancelled it meanwhile.
- `GetApplicationDetail` returns `VisitInterviewTopicsUnavailable`, so a screen can tell questions that could not be read from none being set up.
- The AI review of a standard also reads its finished staff interviews and reports an answer that disagrees with the others or with the documents. The finding never says whose answer it was.
- The AI reviewer's own earlier discrepancies are no longer passed back to it as discrepancies recorded by staff.
- Reviewers on the visiting team read the interview answers in the review workspace and can note on the standards they cover.
