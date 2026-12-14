---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-integration-tests": minor
---

Oral board sessions. Section 11 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` adds `OralBoardSession` (`MJ_BizApps_Credentialing: Oral Board Sessions`): the scheduled sitting of an Oral Board review team, mirroring `SiteVisit` (times, On Site / Virtual / Hybrid format, location, agenda; Scheduled, Completed or Cancelled). `ScheduleOralBoardSession`, `UpdateOralBoardSession` and `CancelOralBoardSession` (staff only, `OralBoardSessionRules`) create, move and cancel the team's Private BizApps Tasks meeting through `TeamMeetings`, as the site-visit operations do (`OralBoardSessionMeetings`). `OralBoardSessionEntityServer` makes the table operation-only with an immutable application, subject and review team. Credentialing Staff gain a permission on the new entity (`Staff Rows By Subject`), and Credentialing Staff and Credentialing Reviewer gain Read on `MJ_BizApps_Tasks: Meetings`, `Meeting Links` and `Meeting Attendees` with the `Space Participant` role's row filters, so a team's Meetings tab shows its meetings to its seated reviewers and staff. `cred-teams.12` proves the session's meeting, who reads it, its move and its cancel.
