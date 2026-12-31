---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-server": minor
"@mj-biz-apps/credentialing-ng": minor
---

Add additive nullable `MeetingID` foreign keys on `OralBoardSession` and `SiteVisit` referencing `[__mj_BizAppsTasks].[Meeting]([ID])` (with filtered indexes, ownership-verified unambiguous backfill, `#FreshObjects`-guarded view/procedure updates without projecting private meeting titles in base views, and updated generated entities/schemas/GraphQL types/forms). Persist `MeetingID` inside the scheduling/update `OperationWriteScope` transaction in `OralBoardSessionMeetings.Sync` and `SiteVisitMeetings.Sync`, prefer direct `MeetingID` FK lookup in `DatabaseTeamMeetingsData.FindMeeting` with canonical `RecordUUID`/`ID|<uuid>` `MeetingLink` fallback and ambiguity refusal, and verify source + review-team ownership in `TeamMeetings.VerifyOwnership` before any privileged meeting mutation.
