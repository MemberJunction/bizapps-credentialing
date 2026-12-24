---
"@mj-biz-apps/credentialing-core-entities-server": patch
"@mj-biz-apps/credentialing-ng": patch
"@mj-biz-apps/credentialing-integration-tests": patch
---

Site visits are BizApps Tasks meetings of their review team. `ScheduleSiteVisit` creates a Private `MJ_BizApps_Tasks: Meetings` row (title, times, format as location type, location, agenda) in its own transaction, organized by the scheduling staff member, with the team's reviewers attending and Meeting Links to the review team (`EntityID` = Review Teams, `RecordID` = the team), its Collaboration space and the visit; `UpdateSiteVisit` moves it and re-rosters it, and `CancelSiteVisit` cancels it (`meetings/TeamMeetings.ts`, written as the system user). `@mj-biz-apps/credentialing-core-entities-server` gains the peer dependency `@mj-biz-apps/tasks-entities`. The new `credentialing:meetings` space tab (`CredentialingMeetingsTabComponent`, kept by `LoadCredentialingMeetingsTab`) wraps Collaboration's `<mjc-space-meetings-tab>` with a team's meetings. The integration process loads BizApps Tasks' entity server classes, and `cred-teams.11` proves the meeting, its move, its cancel and that the applicant cannot read it.
