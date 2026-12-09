---
"@mj-biz-apps/credentialing-ng": minor
---

Ship the panel vote schema's CodeGen output (`V202612081000__v0.8.x__Panel_Vote_CodeGen.sql`). `V202612010900__v0.7.x__Panel_Vote.sql` created `PanelVote` and `ProgramVersion.PanelVoteThreshold` without it, so a fresh install never registered the `MJ_BizApps_Credentialing: Panel Votes` entity (the app's metadata then failed to push) and kept `ProgramVersion` procedures that ignore the new column. The new migration registers the entity with its fields, value lists, relationships, system columns, indexes, view and procedures, and regenerates the `ProgramVersion` view and procedures. The generated Application and Subject forms list Panel Votes after Assessment Results, matching the order a fresh install registers them in.
