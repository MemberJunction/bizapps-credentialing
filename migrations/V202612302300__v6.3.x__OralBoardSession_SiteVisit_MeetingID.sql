-- =====================================================================================================
-- BizApps Credentialing: Canonical Meeting FK on OralBoardSession and SiteVisit (v6.3.x)
--
-- Strictly additive migration (PUBLISH_NO_BREAK_POLICY.md):
--   - Adds nullable [MeetingID] UNIQUEIDENTIFIER FK to [__mj_BizAppsTasks].[Meeting]([ID]) on
--     ${flyway:defaultSchema}.[OralBoardSession] and ${flyway:defaultSchema}.[SiteVisit].
--   - Adds filtered non-clustered indexes WHERE [MeetingID] IS NOT NULL on both tables.
--   - Backfills pre-migration rows from [__mj_BizAppsTasks].[MeetingLink] ONLY when an
--     unambiguous (COUNT(DISTINCT MeetingID) = 1), team-owned meeting matches canonical UUID
--     (raw UUID or ID|<uuid>) with no conflicting team/space/source links.
--   - Updates [vwOralBoardSessions], [vwSiteVisits], [spCreateOralBoardSession],
--     [spUpdateOralBoardSession], [spCreateSiteVisit], and [spUpdateSiteVisit] in place via
--     CREATE OR ALTER with #FreshObjects-guarded default GRANTs so existing DENY/REVOKE/GRANT
--     permissions are never overwritten.
--   - Intentionally does NOT join [__mj_BizAppsTasks].[Meeting] or project [Meeting] title in
--     [vwOralBoardSessions] / [vwSiteVisits] so private Tasks meeting titles are never exposed
--     outside Tasks' Visible Meetings row-level security filter.
--   - Registers EntityField, EntityRelationship, EntityIndex, and EntityIndexField metadata using
--     apply-time MAX(Sequence)+1 expressions (zero literal Sequence values).
-- =====================================================================================================

-- 1. OralBoardSession.MeetingID
IF COL_LENGTH(N'[${flyway:defaultSchema}].[OralBoardSession]', N'MeetingID') IS NULL
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession]
        ADD [MeetingID] UNIQUEIDENTIFIER NULL;
END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.foreign_keys
    WHERE name = N'FK_OralBoardSession_MeetingID'
      AND parent_object_id = OBJECT_ID(N'[${flyway:defaultSchema}].[OralBoardSession]')
)
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession]
        WITH CHECK ADD CONSTRAINT [FK_OralBoardSession_MeetingID]
        FOREIGN KEY ([MeetingID]) REFERENCES [__mj_BizAppsTasks].[Meeting]([ID]);
END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_OralBoardSession_MeetingID'
      AND object_id = OBJECT_ID(N'[${flyway:defaultSchema}].[OralBoardSession]')
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_OralBoardSession_MeetingID]
        ON [${flyway:defaultSchema}].[OralBoardSession]([MeetingID])
        WHERE [MeetingID] IS NOT NULL;
END;
GO

IF EXISTS (
    SELECT 1
    FROM sys.extended_properties ep
    INNER JOIN sys.columns c ON ep.major_id = c.object_id AND ep.minor_id = c.column_id
    WHERE ep.class = 1
      AND ep.name = N'MS_Description'
      AND ep.major_id = OBJECT_ID(N'[${flyway:defaultSchema}].[OralBoardSession]')
      AND c.name = N'MeetingID'
)
BEGIN
    EXEC sp_updateextendedproperty
        @name = N'MS_Description',
        @value = N'Canonical BizApps Tasks meeting scheduled for this oral board session, when one exists.',
        @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
        @level1type = N'TABLE',  @level1name = N'OralBoardSession',
        @level2type = N'COLUMN', @level2name = N'MeetingID';
END
ELSE
BEGIN
    EXEC sp_addextendedproperty
        @name = N'MS_Description',
        @value = N'Canonical BizApps Tasks meeting scheduled for this oral board session, when one exists.',
        @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
        @level1type = N'TABLE',  @level1name = N'OralBoardSession',
        @level2type = N'COLUMN', @level2name = N'MeetingID';
END;
GO

-- 2. SiteVisit.MeetingID
IF COL_LENGTH(N'[${flyway:defaultSchema}].[SiteVisit]', N'MeetingID') IS NULL
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[SiteVisit]
        ADD [MeetingID] UNIQUEIDENTIFIER NULL;
END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.foreign_keys
    WHERE name = N'FK_SiteVisit_MeetingID'
      AND parent_object_id = OBJECT_ID(N'[${flyway:defaultSchema}].[SiteVisit]')
)
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[SiteVisit]
        WITH CHECK ADD CONSTRAINT [FK_SiteVisit_MeetingID]
        FOREIGN KEY ([MeetingID]) REFERENCES [__mj_BizAppsTasks].[Meeting]([ID]);
END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_SiteVisit_MeetingID'
      AND object_id = OBJECT_ID(N'[${flyway:defaultSchema}].[SiteVisit]')
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_SiteVisit_MeetingID]
        ON [${flyway:defaultSchema}].[SiteVisit]([MeetingID])
        WHERE [MeetingID] IS NOT NULL;
END;
GO

IF EXISTS (
    SELECT 1
    FROM sys.extended_properties ep
    INNER JOIN sys.columns c ON ep.major_id = c.object_id AND ep.minor_id = c.column_id
    WHERE ep.class = 1
      AND ep.name = N'MS_Description'
      AND ep.major_id = OBJECT_ID(N'[${flyway:defaultSchema}].[SiteVisit]')
      AND c.name = N'MeetingID'
)
BEGIN
    EXEC sp_updateextendedproperty
        @name = N'MS_Description',
        @value = N'Canonical BizApps Tasks meeting scheduled for this site visit, when one exists.',
        @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
        @level1type = N'TABLE',  @level1name = N'SiteVisit',
        @level2type = N'COLUMN', @level2name = N'MeetingID';
END
ELSE
BEGIN
    EXEC sp_addextendedproperty
        @name = N'MS_Description',
        @value = N'Canonical BizApps Tasks meeting scheduled for this site visit, when one exists.',
        @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
        @level1type = N'TABLE',  @level1name = N'SiteVisit',
        @level2type = N'COLUMN', @level2name = N'MeetingID';
END;
GO

-- 3. Additive, provenance- and ownership-verified, ambiguity-safe backfill for pre-migration rows linked via [__mj_BizAppsTasks].[MeetingLink]
--    Only backfills a row when:
--      (a) the Meeting is standalone (SeriesID IS NULL AND OccurrenceStartsAt IS NULL) and has independent
--          Credentialing-specific provenance in [${mjSchema}].[RecordChange]:
--          - Type = 'Create', UserID = canonical MJ System User ECAFCCEC-6A37-EF11-86D4-000D3A4E707E,
--          - valid JSON FullRecordJSON with SeriesID NULL, OccurrenceStartsAt NULL, Visibility = 'Private',
--            and Credentialing's creation title prefix ('Oral board' / 'Oral board: %' or 'Site visit' / 'Site visit: %'),
--            excluding MeetingSeriesMaterializationJob occurrences and other system workflows;
--          - BOTH the source MeetingLink AND the ReviewTeam/Space MeetingLink have system-authored 'Create'
--            RecordChanges and NO non-system 'Update' RecordChanges,
--      (b) across ALL provenance-verified meetings linked to the row via canonical UUID (exact 36-char UUID or exact
--          39-char binary 'ID|'<uuid>), there is EXACTLY ONE distinct MeetingID (ambiguity is counted BEFORE ownership filtering),
--      (c) that meeting has Visibility = 'Private', SeriesID IS NULL, OccurrenceStartsAt IS NULL,
--      (d) active records (OralBoardSession.Status = 'Scheduled'; SiteVisit.Status IN ('Planned', 'Confirmed'))
--          never receive a terminal (Completed/Cancelled) meeting,
--      (e) that meeting has a system-created, untampered link to the row's own ReviewTeam (or Collaboration Space), and
--      (f) that meeting has NO conflicting link to another ReviewTeam, Space, OralBoardSession, or SiteVisit.
IF OBJECT_ID(N'[__mj_BizAppsTasks].[MeetingLink]', N'U') IS NOT NULL
   AND OBJECT_ID(N'[__mj_BizAppsTasks].[Meeting]', N'U') IS NOT NULL
   AND OBJECT_ID(N'[${mjSchema}].[RecordChange]', N'U') IS NOT NULL
BEGIN
    DECLARE @SystemUserID UNIQUEIDENTIFIER = 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
    DECLARE @MeetingEntityID UNIQUEIDENTIFIER = (
        SELECT TOP (1) [ID]
        FROM [${mjSchema}].[Entity]
        WHERE [SchemaName] = '__mj_BizAppsTasks'
          AND [BaseTable] = 'Meeting'
    );
    DECLARE @MeetingLinkEntityID UNIQUEIDENTIFIER = (
        SELECT TOP (1) [ID]
        FROM [${mjSchema}].[Entity]
        WHERE [SchemaName] = '__mj_BizAppsTasks'
          AND [BaseTable] = 'MeetingLink'
    );
    DECLARE @OralBoardEntityID UNIQUEIDENTIFIER = (
        SELECT TOP (1) [ID]
        FROM [${mjSchema}].[Entity]
        WHERE [SchemaName] = '${flyway:defaultSchema}'
          AND [BaseTable] = 'OralBoardSession'
    );
    DECLARE @SiteVisitEntityID UNIQUEIDENTIFIER = (
        SELECT TOP (1) [ID]
        FROM [${mjSchema}].[Entity]
        WHERE [SchemaName] = '${flyway:defaultSchema}'
          AND [BaseTable] = 'SiteVisit'
    );
    DECLARE @ReviewTeamEntityID UNIQUEIDENTIFIER = (
        SELECT TOP (1) [ID]
        FROM [${mjSchema}].[Entity]
        WHERE [SchemaName] = '${flyway:defaultSchema}'
          AND [BaseTable] = 'ReviewTeam'
    );
    DECLARE @SpaceEntityID UNIQUEIDENTIFIER = (
        SELECT TOP (1) [ID]
        FROM [${mjSchema}].[Entity]
        WHERE [SchemaName] = '__mj_BizAppsCollaboration'
          AND [BaseTable] = 'Space'
    );

    IF @MeetingEntityID IS NOT NULL
       AND @MeetingLinkEntityID IS NOT NULL
       AND @OralBoardEntityID IS NOT NULL
       AND (@ReviewTeamEntityID IS NOT NULL OR @SpaceEntityID IS NOT NULL)
    BEGIN
        ;WITH CanonicalLinks AS (
            SELECT
                ml.[ID] AS [LinkID],
                ml.[MeetingID],
                ml.[EntityID],
                m.[Visibility],
                m.[Status] AS [MeetingStatus],
                m.[SeriesID],
                m.[OccurrenceStartsAt],
                CASE
                    WHEN DATALENGTH(ml.[RecordID]) = 72
                         AND ml.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                        THEN TRY_CONVERT(UNIQUEIDENTIFIER, ml.[RecordID])
                    WHEN DATALENGTH(ml.[RecordID]) = 78
                         AND CAST(LEFT(ml.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                         AND SUBSTRING(ml.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                        THEN TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(ml.[RecordID], 4, 36))
                    ELSE NULL
                END AS [CanonicalRecordUUID]
            FROM [__mj_BizAppsTasks].[MeetingLink] AS ml
            INNER JOIN [__mj_BizAppsTasks].[Meeting] AS m
                ON m.[ID] = ml.[MeetingID]
            WHERE ml.[MeetingID] IS NOT NULL
        ),
        AllSourceLinks AS (
            SELECT
                o.[ID] AS [SessionID],
                cl.[MeetingID]
            FROM [${flyway:defaultSchema}].[OralBoardSession] AS o
            INNER JOIN CanonicalLinks AS cl
                ON cl.[EntityID] = @OralBoardEntityID
               AND cl.[CanonicalRecordUUID] = o.[ID]
            WHERE o.[MeetingID] IS NULL
              -- Exclude series-owned or materialized occurrences
              AND cl.[SeriesID] IS NULL
              AND cl.[OccurrenceStartsAt] IS NULL
              -- Require independent Credentialing-specific system-authored provenance on the Meeting
              AND EXISTS (
                  SELECT 1
                  FROM [${mjSchema}].[RecordChange] AS rc_m
                  WHERE rc_m.[EntityID] = @MeetingEntityID
                    AND rc_m.[Type] = N'Create'
                    AND rc_m.[UserID] = @SystemUserID
                    AND ISJSON(rc_m.[FullRecordJSON]) = 1
                    -- Require exact single occurrence of binary key 'SeriesID' with explicit JSON null (type = 0)
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_s_cnt
                        WHERE DATALENGTH(j_s_cnt.[key]) = 16
                          AND CAST(j_s_cnt.[key] AS VARBINARY(16)) = CAST(N'SeriesID' AS VARBINARY(16))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_s
                        WHERE DATALENGTH(j_s.[key]) = 16
                          AND CAST(j_s.[key] AS VARBINARY(16)) = CAST(N'SeriesID' AS VARBINARY(16))
                          AND j_s.[type] = 0
                    )
                    -- Require exact single occurrence of binary key 'OccurrenceStartsAt' with explicit JSON null (type = 0)
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_o_cnt
                        WHERE DATALENGTH(j_o_cnt.[key]) = 36
                          AND CAST(j_o_cnt.[key] AS VARBINARY(36)) = CAST(N'OccurrenceStartsAt' AS VARBINARY(36))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_o
                        WHERE DATALENGTH(j_o.[key]) = 36
                          AND CAST(j_o.[key] AS VARBINARY(36)) = CAST(N'OccurrenceStartsAt' AS VARBINARY(36))
                          AND j_o.[type] = 0
                    )
                    -- Require exact single occurrence of binary key 'Visibility' with exact binary string 'Private'
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_v_cnt
                        WHERE DATALENGTH(j_v_cnt.[key]) = 20
                          AND CAST(j_v_cnt.[key] AS VARBINARY(20)) = CAST(N'Visibility' AS VARBINARY(20))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_v
                        WHERE DATALENGTH(j_v.[key]) = 20
                          AND CAST(j_v.[key] AS VARBINARY(20)) = CAST(N'Visibility' AS VARBINARY(20))
                          AND j_v.[type] = 1
                          AND DATALENGTH(j_v.[value]) = 14
                          AND CAST(j_v.[value] AS VARBINARY(14)) = CAST(N'Private' AS VARBINARY(14))
                    )
                    -- Require exact single occurrence of binary key 'Name' with exact binary Credentialing creation prefix
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_n_cnt
                        WHERE DATALENGTH(j_n_cnt.[key]) = 8
                          AND CAST(j_n_cnt.[key] AS VARBINARY(8)) = CAST(N'Name' AS VARBINARY(8))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_n
                        WHERE DATALENGTH(j_n.[key]) = 8
                          AND CAST(j_n.[key] AS VARBINARY(8)) = CAST(N'Name' AS VARBINARY(8))
                          AND j_n.[type] = 1
                          AND (
                              (
                                  DATALENGTH(j_n.[value]) = 20
                                  AND CAST(j_n.[value] AS VARBINARY(20)) = CAST(N'Oral board' AS VARBINARY(20))
                              )
                              OR (
                                  DATALENGTH(j_n.[value]) >= 24
                                  AND CAST(LEFT(j_n.[value], 12) AS VARBINARY(24)) = CAST(N'Oral board: ' AS VARBINARY(24))
                              )
                          )
                    )
                    AND (
                        (
                            DATALENGTH(rc_m.[RecordID]) = 72
                            AND rc_m.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_m.[RecordID]) = cl.[MeetingID]
                        )
                        OR (
                            DATALENGTH(rc_m.[RecordID]) = 78
                            AND CAST(LEFT(rc_m.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                            AND SUBSTRING(rc_m.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_m.[RecordID], 4, 36)) = cl.[MeetingID]
                        )
                    )
              )
              -- Require independent system-authored provenance on the source MeetingLink
              AND EXISTS (
                  SELECT 1
                  FROM [${mjSchema}].[RecordChange] AS rc_l
                  WHERE rc_l.[EntityID] = @MeetingLinkEntityID
                    AND rc_l.[Type] = N'Create'
                    AND rc_l.[UserID] = @SystemUserID
                    AND (
                        (
                            DATALENGTH(rc_l.[RecordID]) = 72
                            AND rc_l.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_l.[RecordID]) = cl.[LinkID]
                        )
                        OR (
                            DATALENGTH(rc_l.[RecordID]) = 78
                            AND CAST(LEFT(rc_l.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                            AND SUBSTRING(rc_l.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_l.[RecordID], 4, 36)) = cl.[LinkID]
                        )
                    )
              )
              -- Refuse source MeetingLinks retargeted by any non-system user after creation
              AND NOT EXISTS (
                  SELECT 1
                  FROM [${mjSchema}].[RecordChange] AS rc_lu
                  WHERE rc_lu.[EntityID] = @MeetingLinkEntityID
                    AND rc_lu.[Type] = N'Update'
                    AND rc_lu.[UserID] <> @SystemUserID
                    AND (
                        (
                            DATALENGTH(rc_lu.[RecordID]) = 72
                            AND rc_lu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_lu.[RecordID]) = cl.[LinkID]
                        )
                        OR (
                            DATALENGTH(rc_lu.[RecordID]) = 78
                            AND CAST(LEFT(rc_lu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                            AND SUBSTRING(rc_lu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_lu.[RecordID], 4, 36)) = cl.[LinkID]
                        )
                    )
              )
        ),
        UnambiguousSourceLinks AS (
            SELECT
                [SessionID],
                CAST(MIN(CAST([MeetingID] AS CHAR(36))) AS UNIQUEIDENTIFIER) AS [MeetingID]
            FROM AllSourceLinks
            GROUP BY [SessionID]
            HAVING COUNT(DISTINCT [MeetingID]) = 1
        ),
        EligibleSessions AS (
            SELECT
                u.[SessionID],
                u.[MeetingID]
            FROM UnambiguousSourceLinks AS u
            INNER JOIN [${flyway:defaultSchema}].[OralBoardSession] AS o
                ON o.[ID] = u.[SessionID]
            INNER JOIN [__mj_BizAppsTasks].[Meeting] AS m
                ON m.[ID] = u.[MeetingID]
            WHERE o.[MeetingID] IS NULL
              -- Must be a standalone Private meeting (never bind a Standard/shared or series meeting)
              AND m.[Visibility] = N'Private'
              AND m.[SeriesID] IS NULL
              AND m.[OccurrenceStartsAt] IS NULL
              -- Active sessions must not be bound to terminal meetings
              AND (o.[Status] <> N'Scheduled' OR m.[Status] NOT IN (N'Completed', N'Cancelled'))
              -- Must have a system-created, untampered link to the session's own ReviewTeam or its Collaboration Space
              AND EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS teamLink
                  WHERE teamLink.[MeetingID] = u.[MeetingID]
                    AND (
                        (@ReviewTeamEntityID IS NOT NULL AND teamLink.[EntityID] = @ReviewTeamEntityID)
                        OR (@SpaceEntityID IS NOT NULL AND teamLink.[EntityID] = @SpaceEntityID)
                    )
                    AND teamLink.[CanonicalRecordUUID] = o.[ReviewTeamID]
                    AND EXISTS (
                        SELECT 1
                        FROM [${mjSchema}].[RecordChange] AS rc_t
                        WHERE rc_t.[EntityID] = @MeetingLinkEntityID
                          AND rc_t.[Type] = N'Create'
                          AND rc_t.[UserID] = @SystemUserID
                          AND (
                              (
                                  DATALENGTH(rc_t.[RecordID]) = 72
                                  AND rc_t.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_t.[RecordID]) = teamLink.[LinkID]
                              )
                              OR (
                                  DATALENGTH(rc_t.[RecordID]) = 78
                                  AND CAST(LEFT(rc_t.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                  AND SUBSTRING(rc_t.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_t.[RecordID], 4, 36)) = teamLink.[LinkID]
                              )
                          )
                    )
                    AND NOT EXISTS (
                        SELECT 1
                        FROM [${mjSchema}].[RecordChange] AS rc_tu
                        WHERE rc_tu.[EntityID] = @MeetingLinkEntityID
                          AND rc_tu.[Type] = N'Update'
                          AND rc_tu.[UserID] <> @SystemUserID
                          AND (
                              (
                                  DATALENGTH(rc_tu.[RecordID]) = 72
                                  AND rc_tu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_tu.[RecordID]) = teamLink.[LinkID]
                              )
                              OR (
                                  DATALENGTH(rc_tu.[RecordID]) = 78
                                  AND CAST(LEFT(rc_tu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                  AND SUBSTRING(rc_tu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_tu.[RecordID], 4, 36)) = teamLink.[LinkID]
                              )
                          )
                    )
              )
              -- EVERY matching ReviewTeam/Space link on the meeting must be system-created and untampered
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS untrustedTeamLink
                  WHERE untrustedTeamLink.[MeetingID] = u.[MeetingID]
                    AND (
                        (@ReviewTeamEntityID IS NOT NULL AND untrustedTeamLink.[EntityID] = @ReviewTeamEntityID)
                        OR (@SpaceEntityID IS NOT NULL AND untrustedTeamLink.[EntityID] = @SpaceEntityID)
                    )
                    AND untrustedTeamLink.[CanonicalRecordUUID] = o.[ReviewTeamID]
                    AND (
                        NOT EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_ut
                            WHERE rc_ut.[EntityID] = @MeetingLinkEntityID
                              AND rc_ut.[Type] = N'Create'
                              AND rc_ut.[UserID] = @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_ut.[RecordID]) = 72
                                      AND rc_ut.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_ut.[RecordID]) = untrustedTeamLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_ut.[RecordID]) = 78
                                      AND CAST(LEFT(rc_ut.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_ut.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_ut.[RecordID], 4, 36)) = untrustedTeamLink.[LinkID]
                                  )
                              )
                        )
                        OR EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_utu
                            WHERE rc_utu.[EntityID] = @MeetingLinkEntityID
                              AND rc_utu.[Type] = N'Update'
                              AND rc_utu.[UserID] <> @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_utu.[RecordID]) = 72
                                      AND rc_utu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_utu.[RecordID]) = untrustedTeamLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_utu.[RecordID]) = 78
                                      AND CAST(LEFT(rc_utu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_utu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_utu.[RecordID], 4, 36)) = untrustedTeamLink.[LinkID]
                                  )
                              )
                        )
                    )
              )
              -- Must not link to any other ReviewTeam or Collaboration Space
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS foreignTeam
                  WHERE foreignTeam.[MeetingID] = u.[MeetingID]
                    AND (
                        (@ReviewTeamEntityID IS NOT NULL AND foreignTeam.[EntityID] = @ReviewTeamEntityID)
                        OR (@SpaceEntityID IS NOT NULL AND foreignTeam.[EntityID] = @SpaceEntityID)
                    )
                    AND (foreignTeam.[CanonicalRecordUUID] IS NULL OR foreignTeam.[CanonicalRecordUUID] <> o.[ReviewTeamID])
              )
              -- EVERY matching source link on the meeting (raw UUID or composite ID|<uuid>) must be system-created and untampered
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS untrustedSourceLink
                  WHERE untrustedSourceLink.[MeetingID] = u.[MeetingID]
                    AND untrustedSourceLink.[EntityID] = @OralBoardEntityID
                    AND untrustedSourceLink.[CanonicalRecordUUID] = o.[ID]
                    AND (
                        NOT EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_us
                            WHERE rc_us.[EntityID] = @MeetingLinkEntityID
                              AND rc_us.[Type] = N'Create'
                              AND rc_us.[UserID] = @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_us.[RecordID]) = 72
                                      AND rc_us.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_us.[RecordID]) = untrustedSourceLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_us.[RecordID]) = 78
                                      AND CAST(LEFT(rc_us.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_us.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_us.[RecordID], 4, 36)) = untrustedSourceLink.[LinkID]
                                  )
                              )
                        )
                        OR EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_usu
                            WHERE rc_usu.[EntityID] = @MeetingLinkEntityID
                              AND rc_usu.[Type] = N'Update'
                              AND rc_usu.[UserID] <> @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_usu.[RecordID]) = 72
                                      AND rc_usu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_usu.[RecordID]) = untrustedSourceLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_usu.[RecordID]) = 78
                                      AND CAST(LEFT(rc_usu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_usu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_usu.[RecordID], 4, 36)) = untrustedSourceLink.[LinkID]
                                  )
                              )
                        )
                    )
              )
              -- Must not link to any other OralBoardSession or SiteVisit
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS foreignSource
                  WHERE foreignSource.[MeetingID] = u.[MeetingID]
                    AND (
                        (foreignSource.[EntityID] = @OralBoardEntityID
                            AND (foreignSource.[CanonicalRecordUUID] IS NULL OR foreignSource.[CanonicalRecordUUID] <> o.[ID]))
                        OR (@SiteVisitEntityID IS NOT NULL AND foreignSource.[EntityID] = @SiteVisitEntityID)
                    )
              )
        )
        UPDATE o
        SET o.[MeetingID] = e.[MeetingID]
        FROM [${flyway:defaultSchema}].[OralBoardSession] AS o
        INNER JOIN EligibleSessions AS e
            ON e.[SessionID] = o.[ID]
        WHERE o.[MeetingID] IS NULL;
    END;

    IF @MeetingEntityID IS NOT NULL
       AND @MeetingLinkEntityID IS NOT NULL
       AND @SiteVisitEntityID IS NOT NULL
       AND (@ReviewTeamEntityID IS NOT NULL OR @SpaceEntityID IS NOT NULL)
    BEGIN
        ;WITH CanonicalLinks AS (
            SELECT
                ml.[ID] AS [LinkID],
                ml.[MeetingID],
                ml.[EntityID],
                m.[Visibility],
                m.[Status] AS [MeetingStatus],
                m.[SeriesID],
                m.[OccurrenceStartsAt],
                CASE
                    WHEN DATALENGTH(ml.[RecordID]) = 72
                         AND ml.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                        THEN TRY_CONVERT(UNIQUEIDENTIFIER, ml.[RecordID])
                    WHEN DATALENGTH(ml.[RecordID]) = 78
                         AND CAST(LEFT(ml.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                         AND SUBSTRING(ml.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                        THEN TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(ml.[RecordID], 4, 36))
                    ELSE NULL
                END AS [CanonicalRecordUUID]
            FROM [__mj_BizAppsTasks].[MeetingLink] AS ml
            INNER JOIN [__mj_BizAppsTasks].[Meeting] AS m
                ON m.[ID] = ml.[MeetingID]
            WHERE ml.[MeetingID] IS NOT NULL
        ),
        AllSourceLinks AS (
            SELECT
                s.[ID] AS [VisitID],
                cl.[MeetingID]
            FROM [${flyway:defaultSchema}].[SiteVisit] AS s
            INNER JOIN CanonicalLinks AS cl
                ON cl.[EntityID] = @SiteVisitEntityID
               AND cl.[CanonicalRecordUUID] = s.[ID]
            WHERE s.[MeetingID] IS NULL
              -- Exclude series-owned or materialized occurrences
              AND cl.[SeriesID] IS NULL
              AND cl.[OccurrenceStartsAt] IS NULL
              -- Require independent Credentialing-specific system-authored provenance on the Meeting
              AND EXISTS (
                  SELECT 1
                  FROM [${mjSchema}].[RecordChange] AS rc_m
                  WHERE rc_m.[EntityID] = @MeetingEntityID
                    AND rc_m.[Type] = N'Create'
                    AND rc_m.[UserID] = @SystemUserID
                    AND ISJSON(rc_m.[FullRecordJSON]) = 1
                    -- Require exact single occurrence of binary key 'SeriesID' with explicit JSON null (type = 0)
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_s_cnt
                        WHERE DATALENGTH(j_s_cnt.[key]) = 16
                          AND CAST(j_s_cnt.[key] AS VARBINARY(16)) = CAST(N'SeriesID' AS VARBINARY(16))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_s
                        WHERE DATALENGTH(j_s.[key]) = 16
                          AND CAST(j_s.[key] AS VARBINARY(16)) = CAST(N'SeriesID' AS VARBINARY(16))
                          AND j_s.[type] = 0
                    )
                    -- Require exact single occurrence of binary key 'OccurrenceStartsAt' with explicit JSON null (type = 0)
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_o_cnt
                        WHERE DATALENGTH(j_o_cnt.[key]) = 36
                          AND CAST(j_o_cnt.[key] AS VARBINARY(36)) = CAST(N'OccurrenceStartsAt' AS VARBINARY(36))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_o
                        WHERE DATALENGTH(j_o.[key]) = 36
                          AND CAST(j_o.[key] AS VARBINARY(36)) = CAST(N'OccurrenceStartsAt' AS VARBINARY(36))
                          AND j_o.[type] = 0
                    )
                    -- Require exact single occurrence of binary key 'Visibility' with exact binary string 'Private'
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_v_cnt
                        WHERE DATALENGTH(j_v_cnt.[key]) = 20
                          AND CAST(j_v_cnt.[key] AS VARBINARY(20)) = CAST(N'Visibility' AS VARBINARY(20))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_v
                        WHERE DATALENGTH(j_v.[key]) = 20
                          AND CAST(j_v.[key] AS VARBINARY(20)) = CAST(N'Visibility' AS VARBINARY(20))
                          AND j_v.[type] = 1
                          AND DATALENGTH(j_v.[value]) = 14
                          AND CAST(j_v.[value] AS VARBINARY(14)) = CAST(N'Private' AS VARBINARY(14))
                    )
                    -- Require exact single occurrence of binary key 'Name' with exact binary Credentialing creation prefix
                    AND (
                        SELECT COUNT(*)
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_n_cnt
                        WHERE DATALENGTH(j_n_cnt.[key]) = 8
                          AND CAST(j_n_cnt.[key] AS VARBINARY(8)) = CAST(N'Name' AS VARBINARY(8))
                    ) = 1
                    AND EXISTS (
                        SELECT 1
                        FROM OPENJSON(rc_m.[FullRecordJSON]) AS j_n
                        WHERE DATALENGTH(j_n.[key]) = 8
                          AND CAST(j_n.[key] AS VARBINARY(8)) = CAST(N'Name' AS VARBINARY(8))
                          AND j_n.[type] = 1
                          AND (
                              (
                                  DATALENGTH(j_n.[value]) = 20
                                  AND CAST(j_n.[value] AS VARBINARY(20)) = CAST(N'Site visit' AS VARBINARY(20))
                              )
                              OR (
                                  DATALENGTH(j_n.[value]) >= 24
                                  AND CAST(LEFT(j_n.[value], 12) AS VARBINARY(24)) = CAST(N'Site visit: ' AS VARBINARY(24))
                              )
                          )
                    )
                    AND (
                        (
                            DATALENGTH(rc_m.[RecordID]) = 72
                            AND rc_m.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_m.[RecordID]) = cl.[MeetingID]
                        )
                        OR (
                            DATALENGTH(rc_m.[RecordID]) = 78
                            AND CAST(LEFT(rc_m.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                            AND SUBSTRING(rc_m.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_m.[RecordID], 4, 36)) = cl.[MeetingID]
                        )
                    )
              )
              -- Require independent system-authored provenance on the source MeetingLink
              AND EXISTS (
                  SELECT 1
                  FROM [${mjSchema}].[RecordChange] AS rc_l
                  WHERE rc_l.[EntityID] = @MeetingLinkEntityID
                    AND rc_l.[Type] = N'Create'
                    AND rc_l.[UserID] = @SystemUserID
                    AND (
                        (
                            DATALENGTH(rc_l.[RecordID]) = 72
                            AND rc_l.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_l.[RecordID]) = cl.[LinkID]
                        )
                        OR (
                            DATALENGTH(rc_l.[RecordID]) = 78
                            AND CAST(LEFT(rc_l.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                            AND SUBSTRING(rc_l.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_l.[RecordID], 4, 36)) = cl.[LinkID]
                        )
                    )
              )
              -- Refuse source MeetingLinks retargeted by any non-system user after creation
              AND NOT EXISTS (
                  SELECT 1
                  FROM [${mjSchema}].[RecordChange] AS rc_lu
                  WHERE rc_lu.[EntityID] = @MeetingLinkEntityID
                    AND rc_lu.[Type] = N'Update'
                    AND rc_lu.[UserID] <> @SystemUserID
                    AND (
                        (
                            DATALENGTH(rc_lu.[RecordID]) = 72
                            AND rc_lu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_lu.[RecordID]) = cl.[LinkID]
                        )
                        OR (
                            DATALENGTH(rc_lu.[RecordID]) = 78
                            AND CAST(LEFT(rc_lu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                            AND SUBSTRING(rc_lu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                            AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_lu.[RecordID], 4, 36)) = cl.[LinkID]
                        )
                    )
              )
        ),
        UnambiguousSourceLinks AS (
            SELECT
                [VisitID],
                CAST(MIN(CAST([MeetingID] AS CHAR(36))) AS UNIQUEIDENTIFIER) AS [MeetingID]
            FROM AllSourceLinks
            GROUP BY [VisitID]
            HAVING COUNT(DISTINCT [MeetingID]) = 1
        ),
        EligibleVisits AS (
            SELECT
                u.[VisitID],
                u.[MeetingID]
            FROM UnambiguousSourceLinks AS u
            INNER JOIN [${flyway:defaultSchema}].[SiteVisit] AS s
                ON s.[ID] = u.[VisitID]
            INNER JOIN [__mj_BizAppsTasks].[Meeting] AS m
                ON m.[ID] = u.[MeetingID]
            WHERE s.[MeetingID] IS NULL
              -- Must be a standalone Private meeting (never bind a Standard/shared or series meeting)
              AND m.[Visibility] = N'Private'
              AND m.[SeriesID] IS NULL
              AND m.[OccurrenceStartsAt] IS NULL
              -- Active visits must not be bound to terminal meetings
              AND (s.[Status] NOT IN (N'Planned', N'Confirmed') OR m.[Status] NOT IN (N'Completed', N'Cancelled'))
              -- Must have a system-created, untampered link to the visit's own ReviewTeam or its Collaboration Space
              AND EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS teamLink
                  WHERE teamLink.[MeetingID] = u.[MeetingID]
                    AND (
                        (@ReviewTeamEntityID IS NOT NULL AND teamLink.[EntityID] = @ReviewTeamEntityID)
                        OR (@SpaceEntityID IS NOT NULL AND teamLink.[EntityID] = @SpaceEntityID)
                    )
                    AND teamLink.[CanonicalRecordUUID] = s.[ReviewTeamID]
                    AND EXISTS (
                        SELECT 1
                        FROM [${mjSchema}].[RecordChange] AS rc_t
                        WHERE rc_t.[EntityID] = @MeetingLinkEntityID
                          AND rc_t.[Type] = N'Create'
                          AND rc_t.[UserID] = @SystemUserID
                          AND (
                              (
                                  DATALENGTH(rc_t.[RecordID]) = 72
                                  AND rc_t.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_t.[RecordID]) = teamLink.[LinkID]
                              )
                              OR (
                                  DATALENGTH(rc_t.[RecordID]) = 78
                                  AND CAST(LEFT(rc_t.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                  AND SUBSTRING(rc_t.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_t.[RecordID], 4, 36)) = teamLink.[LinkID]
                              )
                          )
                    )
                    AND NOT EXISTS (
                        SELECT 1
                        FROM [${mjSchema}].[RecordChange] AS rc_tu
                        WHERE rc_tu.[EntityID] = @MeetingLinkEntityID
                          AND rc_tu.[Type] = N'Update'
                          AND rc_tu.[UserID] <> @SystemUserID
                          AND (
                              (
                                  DATALENGTH(rc_tu.[RecordID]) = 72
                                  AND rc_tu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_tu.[RecordID]) = teamLink.[LinkID]
                              )
                              OR (
                                  DATALENGTH(rc_tu.[RecordID]) = 78
                                  AND CAST(LEFT(rc_tu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                  AND SUBSTRING(rc_tu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                  AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_tu.[RecordID], 4, 36)) = teamLink.[LinkID]
                              )
                          )
                    )
              )
              -- EVERY matching ReviewTeam/Space link on the meeting must be system-created and untampered
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS untrustedTeamLink
                  WHERE untrustedTeamLink.[MeetingID] = u.[MeetingID]
                    AND (
                        (@ReviewTeamEntityID IS NOT NULL AND untrustedTeamLink.[EntityID] = @ReviewTeamEntityID)
                        OR (@SpaceEntityID IS NOT NULL AND untrustedTeamLink.[EntityID] = @SpaceEntityID)
                    )
                    AND untrustedTeamLink.[CanonicalRecordUUID] = s.[ReviewTeamID]
                    AND (
                        NOT EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_ut
                            WHERE rc_ut.[EntityID] = @MeetingLinkEntityID
                              AND rc_ut.[Type] = N'Create'
                              AND rc_ut.[UserID] = @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_ut.[RecordID]) = 72
                                      AND rc_ut.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_ut.[RecordID]) = untrustedTeamLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_ut.[RecordID]) = 78
                                      AND CAST(LEFT(rc_ut.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_ut.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_ut.[RecordID], 4, 36)) = untrustedTeamLink.[LinkID]
                                  )
                              )
                        )
                        OR EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_utu
                            WHERE rc_utu.[EntityID] = @MeetingLinkEntityID
                              AND rc_utu.[Type] = N'Update'
                              AND rc_utu.[UserID] <> @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_utu.[RecordID]) = 72
                                      AND rc_utu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_utu.[RecordID]) = untrustedTeamLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_utu.[RecordID]) = 78
                                      AND CAST(LEFT(rc_utu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_utu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_utu.[RecordID], 4, 36)) = untrustedTeamLink.[LinkID]
                                  )
                              )
                        )
                    )
              )
              -- Must not link to any other ReviewTeam or Collaboration Space
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS foreignTeam
                  WHERE foreignTeam.[MeetingID] = u.[MeetingID]
                    AND (
                        (@ReviewTeamEntityID IS NOT NULL AND foreignTeam.[EntityID] = @ReviewTeamEntityID)
                        OR (@SpaceEntityID IS NOT NULL AND foreignTeam.[EntityID] = @SpaceEntityID)
                    )
                    AND (foreignTeam.[CanonicalRecordUUID] IS NULL OR foreignTeam.[CanonicalRecordUUID] <> s.[ReviewTeamID])
              )
              -- EVERY matching source link on the meeting (raw UUID or composite ID|<uuid>) must be system-created and untampered
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS untrustedSourceLink
                  WHERE untrustedSourceLink.[MeetingID] = u.[MeetingID]
                    AND untrustedSourceLink.[EntityID] = @SiteVisitEntityID
                    AND untrustedSourceLink.[CanonicalRecordUUID] = s.[ID]
                    AND (
                        NOT EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_us
                            WHERE rc_us.[EntityID] = @MeetingLinkEntityID
                              AND rc_us.[Type] = N'Create'
                              AND rc_us.[UserID] = @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_us.[RecordID]) = 72
                                      AND rc_us.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_us.[RecordID]) = untrustedSourceLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_us.[RecordID]) = 78
                                      AND CAST(LEFT(rc_us.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_us.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_us.[RecordID], 4, 36)) = untrustedSourceLink.[LinkID]
                                  )
                              )
                        )
                        OR EXISTS (
                            SELECT 1
                            FROM [${mjSchema}].[RecordChange] AS rc_usu
                            WHERE rc_usu.[EntityID] = @MeetingLinkEntityID
                              AND rc_usu.[Type] = N'Update'
                              AND rc_usu.[UserID] <> @SystemUserID
                              AND (
                                  (
                                      DATALENGTH(rc_usu.[RecordID]) = 72
                                      AND rc_usu.[RecordID] NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, rc_usu.[RecordID]) = untrustedSourceLink.[LinkID]
                                  )
                                  OR (
                                      DATALENGTH(rc_usu.[RecordID]) = 78
                                      AND CAST(LEFT(rc_usu.[RecordID], 3) AS VARBINARY(6)) = CAST(N'ID|' AS VARBINARY(6))
                                      AND SUBSTRING(rc_usu.[RecordID], 4, 36) NOT LIKE N'%[^0-9A-Fa-f-]%'
                                      AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(rc_usu.[RecordID], 4, 36)) = untrustedSourceLink.[LinkID]
                                  )
                              )
                        )
                    )
              )
              -- Must not link to any other SiteVisit or OralBoardSession
              AND NOT EXISTS (
                  SELECT 1
                  FROM CanonicalLinks AS foreignSource
                  WHERE foreignSource.[MeetingID] = u.[MeetingID]
                    AND (
                        (foreignSource.[EntityID] = @SiteVisitEntityID
                            AND (foreignSource.[CanonicalRecordUUID] IS NULL OR foreignSource.[CanonicalRecordUUID] <> s.[ID]))
                        OR (@OralBoardEntityID IS NOT NULL AND foreignSource.[EntityID] = @OralBoardEntityID)
                    )
              )
        )
        UPDATE s
        SET s.[MeetingID] = e.[MeetingID]
        FROM [${flyway:defaultSchema}].[SiteVisit] AS s
        INNER JOIN EligibleVisits AS e
            ON e.[VisitID] = s.[ID]
        WHERE s.[MeetingID] IS NULL;
    END;
END;
GO






















































-- =====================================================================================================
-- CodeGen Metadata, Views, and Stored Procedures
-- =====================================================================================================

-- 1. EntityField metadata (apply-time MAX(Sequence)+1 expressions — never literal Sequence values)
--    IncludeRelatedEntityNameFieldInBaseView = 0 deliberately prevents joining [__mj_BizAppsTasks].[Meeting]
--    in vwOralBoardSessions / vwSiteVisits so private meeting titles stay behind Tasks' Visible Meetings RLS.
DECLARE @MeetingsEntityID UNIQUEIDENTIFIER = (
    SELECT TOP (1) [ID]
    FROM [${mjSchema}].[Entity]
    WHERE [SchemaName] = '__mj_BizAppsTasks'
      AND [BaseTable] = 'Meeting'
);

IF NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[EntityField]
    WHERE [ID] = '65F5EB9D-F1EB-49C1-AB0E-FCDBEC349A85'
       OR ([EntityID] = 'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557' AND [Name] = 'MeetingID')
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    (
        [ID],
        [EntityID],
        [Sequence],
        [Name],
        [DisplayName],
        [Description],
        [Type],
        [Length],
        [Precision],
        [Scale],
        [AllowsNull],
        [DefaultValue],
        [AutoIncrement],
        [AllowUpdateAPI],
        [IsVirtual],
        [IsComputed],
        [RelatedEntityID],
        [RelatedEntityFieldName],
        [IsNameField],
        [IncludeInUserSearchAPI],
        [IncludeRelatedEntityNameFieldInBaseView],
        [RelatedEntityNameFieldMap],
        [DefaultInView],
        [IsPrimaryKey],
        [IsUnique],
        [RelatedEntityDisplayType],
        [__mj_CreatedAt],
        [__mj_UpdatedAt]
    )
    VALUES
    (
        '65F5EB9D-F1EB-49C1-AB0E-FCDBEC349A85',
        'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
        (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557'),
        'MeetingID',
        'Meeting',
        'Canonical BizApps Tasks meeting scheduled for this oral board session, when one exists.',
        'uniqueidentifier',
        16,
        0,
        0,
        1,
        NULL,
        0,
        1,
        0,
        0,
        @MeetingsEntityID,
        CASE WHEN @MeetingsEntityID IS NOT NULL THEN 'ID' ELSE NULL END,
        0,
        0,
        0,
        NULL,
        0,
        0,
        0,
        'Search',
        GETUTCDATE(),
        GETUTCDATE()
    );
END;

IF NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[EntityField]
    WHERE [ID] = '6836F97D-1F53-4265-8968-53286DF8B179'
       OR ([EntityID] = 'EF604ADA-C49F-4F68-8292-267C14674AD3' AND [Name] = 'MeetingID')
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    (
        [ID],
        [EntityID],
        [Sequence],
        [Name],
        [DisplayName],
        [Description],
        [Type],
        [Length],
        [Precision],
        [Scale],
        [AllowsNull],
        [DefaultValue],
        [AutoIncrement],
        [AllowUpdateAPI],
        [IsVirtual],
        [IsComputed],
        [RelatedEntityID],
        [RelatedEntityFieldName],
        [IsNameField],
        [IncludeInUserSearchAPI],
        [IncludeRelatedEntityNameFieldInBaseView],
        [RelatedEntityNameFieldMap],
        [DefaultInView],
        [IsPrimaryKey],
        [IsUnique],
        [RelatedEntityDisplayType],
        [__mj_CreatedAt],
        [__mj_UpdatedAt]
    )
    VALUES
    (
        '6836F97D-1F53-4265-8968-53286DF8B179',
        'EF604ADA-C49F-4F68-8292-267C14674AD3', -- Entity: MJ_BizApps_Credentialing: Site Visits
        (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'EF604ADA-C49F-4F68-8292-267C14674AD3'),
        'MeetingID',
        'Meeting',
        'Canonical BizApps Tasks meeting scheduled for this site visit, when one exists.',
        'uniqueidentifier',
        16,
        0,
        0,
        1,
        NULL,
        0,
        1,
        0,
        0,
        @MeetingsEntityID,
        CASE WHEN @MeetingsEntityID IS NOT NULL THEN 'ID' ELSE NULL END,
        0,
        0,
        0,
        NULL,
        0,
        0,
        0,
        'Search',
        GETUTCDATE(),
        GETUTCDATE()
    );
END;

-- 2. EntityRelationship metadata (One To Many from MJ_BizApps_Tasks: Meetings)
IF @MeetingsEntityID IS NOT NULL
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM [${mjSchema}].[EntityRelationship]
        WHERE [ID] = '7F86EBC1-0643-4D46-B5CB-38594C063E4F'
           OR ([EntityID] = @MeetingsEntityID
               AND [RelatedEntityID] = 'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557'
               AND [RelatedEntityJoinField] = 'MeetingID')
    )
    BEGIN
        INSERT INTO [${mjSchema}].[EntityRelationship]
        (
            [ID],
            [EntityID],
            [RelatedEntityID],
            [RelatedEntityJoinField],
            [Type],
            [BundleInAPI],
            [DisplayInForm],
            [Sequence],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
        )
        VALUES
        (
            '7F86EBC1-0643-4D46-B5CB-38594C063E4F',
            @MeetingsEntityID,
            'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557',
            'MeetingID',
            'One To Many',
            1,
            1,
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityRelationship] WHERE [EntityID] = @MeetingsEntityID),
            GETUTCDATE(),
            GETUTCDATE()
        );
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM [${mjSchema}].[EntityRelationship]
        WHERE [ID] = '319246D8-04B2-4063-9340-688476AB7787'
           OR ([EntityID] = @MeetingsEntityID
               AND [RelatedEntityID] = 'EF604ADA-C49F-4F68-8292-267C14674AD3'
               AND [RelatedEntityJoinField] = 'MeetingID')
    )
    BEGIN
        INSERT INTO [${mjSchema}].[EntityRelationship]
        (
            [ID],
            [EntityID],
            [RelatedEntityID],
            [RelatedEntityJoinField],
            [Type],
            [BundleInAPI],
            [DisplayInForm],
            [Sequence],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
        )
        VALUES
        (
            '319246D8-04B2-4063-9340-688476AB7787',
            @MeetingsEntityID,
            'EF604ADA-C49F-4F68-8292-267C14674AD3',
            'MeetingID',
            'One To Many',
            1,
            1,
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityRelationship] WHERE [EntityID] = @MeetingsEntityID),
            GETUTCDATE(),
            GETUTCDATE()
        );
    END;
END;

-- 3. EntityIndex & EntityIndexField metadata for filtered MeetingID indexes
INSERT INTO [${mjSchema}].[EntityIndex]
    ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description])
SELECT
    'B15B383C-7972-41D1-8B07-2500C7F36A5B',
    'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557',
    'IX_OralBoardSession_MeetingID',
    'BTree',
    'NONCLUSTERED',
    0,
    0,
    0,
    '([MeetingID] IS NOT NULL)',
    0,
    'Database',
    'Active',
    NULL
WHERE NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[EntityIndex] AS existing
    WHERE existing.[EntityID] = 'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557'
      AND existing.[Name] = 'IX_OralBoardSession_MeetingID'
);

INSERT INTO [${mjSchema}].[EntityIndexField]
    ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection])
SELECT
    '98A791AA-3714-47F1-AF30-BF656B5A83CC',
    ei.[ID],
    ef.[ID],
    NULL,
    1,
    'Key',
    'ASC'
FROM [${mjSchema}].[EntityIndex] AS ei
INNER JOIN [${mjSchema}].[EntityField] AS ef
    ON ef.[EntityID] = ei.[EntityID]
   AND ef.[Name] = 'MeetingID'
WHERE ei.[EntityID] = 'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557'
  AND ei.[Name] = 'IX_OralBoardSession_MeetingID'
  AND ei.[Status] = 'Active'
  AND NOT EXISTS (
      SELECT 1
      FROM [${mjSchema}].[EntityIndexField] AS existingField
      WHERE existingField.[EntityIndexID] = ei.[ID]
        AND existingField.[Sequence] = 1
  );

INSERT INTO [${mjSchema}].[EntityIndex]
    ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description])
SELECT
    'BE7EC4E1-D209-4AA3-9EDC-BE15B05D2A81',
    'EF604ADA-C49F-4F68-8292-267C14674AD3',
    'IX_SiteVisit_MeetingID',
    'BTree',
    'NONCLUSTERED',
    0,
    0,
    0,
    '([MeetingID] IS NOT NULL)',
    0,
    'Database',
    'Active',
    NULL
WHERE NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[EntityIndex] AS existing
    WHERE existing.[EntityID] = 'EF604ADA-C49F-4F68-8292-267C14674AD3'
      AND existing.[Name] = 'IX_SiteVisit_MeetingID'
);

INSERT INTO [${mjSchema}].[EntityIndexField]
    ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection])
SELECT
    '89CF3432-C7ED-4754-A435-D38EABDFFE72',
    ei.[ID],
    ef.[ID],
    NULL,
    1,
    'Key',
    'ASC'
FROM [${mjSchema}].[EntityIndex] AS ei
INNER JOIN [${mjSchema}].[EntityField] AS ef
    ON ef.[EntityID] = ei.[EntityID]
   AND ef.[Name] = 'MeetingID'
WHERE ei.[EntityID] = 'EF604ADA-C49F-4F68-8292-267C14674AD3'
  AND ei.[Name] = 'IX_SiteVisit_MeetingID'
  AND ei.[Status] = 'Active'
  AND NOT EXISTS (
      SELECT 1
      FROM [${mjSchema}].[EntityIndexField] AS existingField
      WHERE existingField.[EntityIndexID] = ei.[ID]
        AND existingField.[Sequence] = 1
  );
GO

-- 4. Track truly fresh objects so CREATE OR ALTER never overwrites existing DENY/REVOKE/GRANT states
IF OBJECT_ID('tempdb..#FreshObjects') IS NOT NULL
    DROP TABLE #FreshObjects;
CREATE TABLE #FreshObjects (
    [ObjectName] NVARCHAR(260) NOT NULL PRIMARY KEY
);

IF OBJECT_ID(N'[${flyway:defaultSchema}].[vwOralBoardSessions]', N'V') IS NULL
    INSERT INTO #FreshObjects ([ObjectName]) VALUES (N'vwOralBoardSessions');
IF OBJECT_ID(N'[${flyway:defaultSchema}].[spCreateOralBoardSession]', N'P') IS NULL
    INSERT INTO #FreshObjects ([ObjectName]) VALUES (N'spCreateOralBoardSession');
IF OBJECT_ID(N'[${flyway:defaultSchema}].[spUpdateOralBoardSession]', N'P') IS NULL
    INSERT INTO #FreshObjects ([ObjectName]) VALUES (N'spUpdateOralBoardSession');
IF OBJECT_ID(N'[${flyway:defaultSchema}].[vwSiteVisits]', N'V') IS NULL
    INSERT INTO #FreshObjects ([ObjectName]) VALUES (N'vwSiteVisits');
IF OBJECT_ID(N'[${flyway:defaultSchema}].[spCreateSiteVisit]', N'P') IS NULL
    INSERT INTO #FreshObjects ([ObjectName]) VALUES (N'spCreateSiteVisit');
IF OBJECT_ID(N'[${flyway:defaultSchema}].[spUpdateSiteVisit]', N'P') IS NULL
    INSERT INTO #FreshObjects ([ObjectName]) VALUES (N'spUpdateSiteVisit');
GO

-- 5. Base View: vwOralBoardSessions (recompiled to expose o.[MeetingID]; does NOT join Tasks.Meeting to preserve private meeting RLS)
CREATE OR ALTER VIEW [${flyway:defaultSchema}].[vwOralBoardSessions]
AS
SELECT
    o.*,
    mjBizAppsCredentialingApplication_ApplicationID.[Name] AS [Application],
    mjBizAppsCredentialingSubject_SubjectID.[DisplayName] AS [Subject],
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam],
    __mj_rgc.[Latitude] AS [__mj_Latitude],
    __mj_rgc.[Longitude] AS [__mj_Longitude]
FROM
    [${flyway:defaultSchema}].[OralBoardSession] AS o
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[vwApplications] AS mjBizAppsCredentialingApplication_ApplicationID
  ON
    [o].[ApplicationID] = mjBizAppsCredentialingApplication_ApplicationID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Subject] AS mjBizAppsCredentialingSubject_SubjectID
  ON
    [o].[SubjectID] = mjBizAppsCredentialingSubject_SubjectID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[vwReviewTeams] AS mjBizAppsCredentialingReviewTeam_ReviewTeamID
  ON
    [o].[ReviewTeamID] = mjBizAppsCredentialingReviewTeam_ReviewTeamID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[RecordGeoCode] AS __mj_rgc
  ON
    __mj_rgc.[EntityID] = 'D7EDF5B0-DF89-4164-9C38-E3AEBC6CC557'
    AND __mj_rgc.[RecordID] = CAST([o].[ID] AS NVARCHAR(450))
    AND __mj_rgc.[LocationType] = 'Primary';
GO

IF EXISTS (SELECT 1 FROM #FreshObjects WHERE [ObjectName] = N'vwOralBoardSessions')
BEGIN
    IF DATABASE_PRINCIPAL_ID(N'cdp_Developer') IS NOT NULL
        GRANT SELECT ON [${flyway:defaultSchema}].[vwOralBoardSessions] TO [cdp_Developer];
    IF DATABASE_PRINCIPAL_ID(N'cdp_Integration') IS NOT NULL
        GRANT SELECT ON [${flyway:defaultSchema}].[vwOralBoardSessions] TO [cdp_Integration];
END;
GO

-- 6. Stored Procedures: spCreateOralBoardSession, spUpdateOralBoardSession
CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spCreateOralBoardSession]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewTeamID uniqueidentifier,
    @StartsAt datetimeoffset,
    @EndsAt datetimeoffset,
    @Format nvarchar(20),
    @Location_Clear bit = 0,
    @Location nvarchar(500) = NULL,
    @Agenda_Clear bit = 0,
    @Agenda nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @MeetingID_Clear bit = 0,
    @MeetingID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER);

    IF @ID IS NOT NULL
    BEGIN
        INSERT INTO [${flyway:defaultSchema}].[OralBoardSession]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StartsAt],
                [EndsAt],
                [Format],
                [Location],
                [Agenda],
                [Status],
                [CompletedAt],
                [MeetingID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StartsAt,
                @EndsAt,
                @Format,
                CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, NULL) END,
                CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, NULL) END,
                ISNULL(@Status, 'Scheduled'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                CASE WHEN @MeetingID_Clear = 1 THEN NULL ELSE ISNULL(@MeetingID, NULL) END
            );
    END
    ELSE
    BEGIN
        INSERT INTO [${flyway:defaultSchema}].[OralBoardSession]
            (
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StartsAt],
                [EndsAt],
                [Format],
                [Location],
                [Agenda],
                [Status],
                [CompletedAt],
                [MeetingID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StartsAt,
                @EndsAt,
                @Format,
                CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, NULL) END,
                CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, NULL) END,
                ISNULL(@Status, 'Scheduled'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                CASE WHEN @MeetingID_Clear = 1 THEN NULL ELSE ISNULL(@MeetingID, NULL) END
            );
    END;

    DECLARE @__mj_InsertedID UNIQUEIDENTIFIER = (SELECT TOP (1) [ID] FROM @InsertedRow);
    SELECT * FROM [${flyway:defaultSchema}].[vwOralBoardSessions] WHERE [ID] = @__mj_InsertedID;
END;
GO

IF EXISTS (SELECT 1 FROM #FreshObjects WHERE [ObjectName] = N'spCreateOralBoardSession')
BEGIN
    IF DATABASE_PRINCIPAL_ID(N'cdp_Developer') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOralBoardSession] TO [cdp_Developer];
    IF DATABASE_PRINCIPAL_ID(N'cdp_Integration') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOralBoardSession] TO [cdp_Integration];
END;
GO

CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spUpdateOralBoardSession]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewTeamID uniqueidentifier = NULL,
    @StartsAt datetimeoffset = NULL,
    @EndsAt datetimeoffset = NULL,
    @Format nvarchar(20) = NULL,
    @Location_Clear bit = 0,
    @Location nvarchar(500) = NULL,
    @Agenda_Clear bit = 0,
    @Agenda nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @MeetingID_Clear bit = 0,
    @MeetingID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[OralBoardSession]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewTeamID] = ISNULL(@ReviewTeamID, [ReviewTeamID]),
        [StartsAt] = ISNULL(@StartsAt, [StartsAt]),
        [EndsAt] = ISNULL(@EndsAt, [EndsAt]),
        [Format] = ISNULL(@Format, [Format]),
        [Location] = CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, [Location]) END,
        [Agenda] = CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, [Agenda]) END,
        [Status] = ISNULL(@Status, [Status]),
        [CompletedAt] = CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, [CompletedAt]) END,
        [MeetingID] = CASE WHEN @MeetingID_Clear = 1 THEN NULL ELSE ISNULL(@MeetingID, [MeetingID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID;

    IF @@ROWCOUNT = 0
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwOralBoardSessions] WHERE 1=0;
    ELSE
        SELECT * FROM [${flyway:defaultSchema}].[vwOralBoardSessions] WHERE [ID] = @ID;
END;
GO

IF EXISTS (SELECT 1 FROM #FreshObjects WHERE [ObjectName] = N'spUpdateOralBoardSession')
BEGIN
    IF DATABASE_PRINCIPAL_ID(N'cdp_Developer') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOralBoardSession] TO [cdp_Developer];
    IF DATABASE_PRINCIPAL_ID(N'cdp_Integration') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOralBoardSession] TO [cdp_Integration];
END;
GO

-- 7. Base View: vwSiteVisits (recompiled to expose s.[MeetingID]; does NOT join Tasks.Meeting to preserve private meeting RLS)
CREATE OR ALTER VIEW [${flyway:defaultSchema}].[vwSiteVisits]
AS
SELECT
    s.*,
    mjBizAppsCredentialingApplication_ApplicationID.[Name] AS [Application],
    mjBizAppsCredentialingSubject_SubjectID.[DisplayName] AS [Subject],
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam],
    __mj_rgc.[Latitude] AS [__mj_Latitude],
    __mj_rgc.[Longitude] AS [__mj_Longitude]
FROM
    [${flyway:defaultSchema}].[SiteVisit] AS s
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[vwApplications] AS mjBizAppsCredentialingApplication_ApplicationID
  ON
    [s].[ApplicationID] = mjBizAppsCredentialingApplication_ApplicationID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Subject] AS mjBizAppsCredentialingSubject_SubjectID
  ON
    [s].[SubjectID] = mjBizAppsCredentialingSubject_SubjectID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[vwReviewTeams] AS mjBizAppsCredentialingReviewTeam_ReviewTeamID
  ON
    [s].[ReviewTeamID] = mjBizAppsCredentialingReviewTeam_ReviewTeamID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[RecordGeoCode] AS __mj_rgc
  ON
    __mj_rgc.[EntityID] = 'EF604ADA-C49F-4F68-8292-267C14674AD3'
    AND __mj_rgc.[RecordID] = CAST([s].[ID] AS NVARCHAR(450))
    AND __mj_rgc.[LocationType] = 'Primary';
GO

IF EXISTS (SELECT 1 FROM #FreshObjects WHERE [ObjectName] = N'vwSiteVisits')
BEGIN
    IF DATABASE_PRINCIPAL_ID(N'cdp_Developer') IS NOT NULL
        GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] TO [cdp_Developer];
    IF DATABASE_PRINCIPAL_ID(N'cdp_Integration') IS NOT NULL
        GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] TO [cdp_Integration];
END;
GO

-- 8. Stored Procedures: spCreateSiteVisit, spUpdateSiteVisit
CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisit]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewTeamID uniqueidentifier,
    @StartsAt datetimeoffset,
    @EndsAt datetimeoffset,
    @Format nvarchar(20),
    @Location_Clear bit = 0,
    @Location nvarchar(500) = NULL,
    @Agenda_Clear bit = 0,
    @Agenda nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @MeetingID_Clear bit = 0,
    @MeetingID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER);

    IF @ID IS NOT NULL
    BEGIN
        INSERT INTO [${flyway:defaultSchema}].[SiteVisit]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StartsAt],
                [EndsAt],
                [Format],
                [Location],
                [Agenda],
                [Status],
                [CompletedAt],
                [MeetingID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StartsAt,
                @EndsAt,
                @Format,
                CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, NULL) END,
                CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, NULL) END,
                ISNULL(@Status, 'Planned'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                CASE WHEN @MeetingID_Clear = 1 THEN NULL ELSE ISNULL(@MeetingID, NULL) END
            );
    END
    ELSE
    BEGIN
        INSERT INTO [${flyway:defaultSchema}].[SiteVisit]
            (
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StartsAt],
                [EndsAt],
                [Format],
                [Location],
                [Agenda],
                [Status],
                [CompletedAt],
                [MeetingID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StartsAt,
                @EndsAt,
                @Format,
                CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, NULL) END,
                CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, NULL) END,
                ISNULL(@Status, 'Planned'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                CASE WHEN @MeetingID_Clear = 1 THEN NULL ELSE ISNULL(@MeetingID, NULL) END
            );
    END;

    DECLARE @__mj_InsertedID UNIQUEIDENTIFIER = (SELECT TOP (1) [ID] FROM @InsertedRow);
    SELECT * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE [ID] = @__mj_InsertedID;
END;
GO

IF EXISTS (SELECT 1 FROM #FreshObjects WHERE [ObjectName] = N'spCreateSiteVisit')
BEGIN
    IF DATABASE_PRINCIPAL_ID(N'cdp_Developer') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] TO [cdp_Developer];
    IF DATABASE_PRINCIPAL_ID(N'cdp_Integration') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] TO [cdp_Integration];
END;
GO

CREATE OR ALTER PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisit]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewTeamID uniqueidentifier = NULL,
    @StartsAt datetimeoffset = NULL,
    @EndsAt datetimeoffset = NULL,
    @Format nvarchar(20) = NULL,
    @Location_Clear bit = 0,
    @Location nvarchar(500) = NULL,
    @Agenda_Clear bit = 0,
    @Agenda nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @MeetingID_Clear bit = 0,
    @MeetingID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[SiteVisit]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewTeamID] = ISNULL(@ReviewTeamID, [ReviewTeamID]),
        [StartsAt] = ISNULL(@StartsAt, [StartsAt]),
        [EndsAt] = ISNULL(@EndsAt, [EndsAt]),
        [Format] = ISNULL(@Format, [Format]),
        [Location] = CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, [Location]) END,
        [Agenda] = CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, [Agenda]) END,
        [Status] = ISNULL(@Status, [Status]),
        [CompletedAt] = CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, [CompletedAt]) END,
        [MeetingID] = CASE WHEN @MeetingID_Clear = 1 THEN NULL ELSE ISNULL(@MeetingID, [MeetingID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID;

    IF @@ROWCOUNT = 0
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE 1=0;
    ELSE
        SELECT * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE [ID] = @ID;
END;
GO

IF EXISTS (SELECT 1 FROM #FreshObjects WHERE [ObjectName] = N'spUpdateSiteVisit')
BEGIN
    IF DATABASE_PRINCIPAL_ID(N'cdp_Developer') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] TO [cdp_Developer];
    IF DATABASE_PRINCIPAL_ID(N'cdp_Integration') IS NOT NULL
        GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] TO [cdp_Integration];
END;
GO

IF OBJECT_ID('tempdb..#FreshObjects') IS NOT NULL
    DROP TABLE #FreshObjects;
GO
