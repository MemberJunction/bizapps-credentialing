-- =====================================================================================================
-- Applications and review teams become Collaboration spaces (IsA, Table-Per-Type).
--
-- Application and ReviewTeam become IsA subtypes of MJ_BizApps_Collaboration: Spaces: each row shares
-- its primary key with a __mj_BizAppsCollaboration.Space row (FK_Application_Space, FK_ReviewTeam_Space),
-- and codegen-schema-info.json declares the relationship so CodeGen sets Entity.ParentID and joins the
-- Space columns into vwApplications / vwReviewTeams. The two columns that duplicate a Space column are
-- dropped: Application.ClosedAt (Space.ClosedAt) and ReviewTeam.Name (Space.Name). No default, check or
-- index sits on either column; only CodeGen's views, procedures and triggers reference them, and the
-- CodeGen output regenerates those.
--
-- Existing rows have no Space, so the foreign keys cannot be added over them: the tables must be empty
-- (run the dev wipe tool, scripts/dev/wipe-credentialing-data.mjs, first).
--
-- Hand DDL only. Its CodeGen output ships in V202612150901__v0.10.x__Application_And_ReviewTeam_Are_Spaces_CodeGen.sql,
-- because CodeGen can only produce it after this migration is applied.
-- =====================================================================================================

IF EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[Application]) OR EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[ReviewTeam]) THROW 50001, 'Requires empty Application and ReviewTeam tables: run the wipe tool first.', 1;
GO

ALTER TABLE [${flyway:defaultSchema}].[Application] DROP COLUMN [ClosedAt];
GO

ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] DROP COLUMN [Name];
GO

ALTER TABLE [${flyway:defaultSchema}].[Application] ADD CONSTRAINT [FK_Application_Space] FOREIGN KEY ([ID]) REFERENCES [__mj_BizAppsCollaboration].[Space] ([ID]);
GO

ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ADD CONSTRAINT [FK_ReviewTeam_Space] FOREIGN KEY ([ID]) REFERENCES [__mj_BizAppsCollaboration].[Space] ([ID]);
GO
