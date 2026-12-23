-- =====================================================================================================
-- BizApps Credentialing: site visit interviews (v6.3.x)
--
-- Adds SiteVisitInterview for people asked to take an AI interview about one standard as part of a
-- site visit, and narrows SiteVisit.Format to On Site and Virtual (existing Hybrid visits become
-- On Site). OralBoardSession is unchanged.
--
-- The hand-written DDL comes first. System columns, foreign key indexes, views, stored procedures and
-- entity metadata are CodeGen's, in the generated block after the separator.
-- =====================================================================================================

-- 1. SiteVisitInterview
CREATE TABLE ${flyway:defaultSchema}.[SiteVisitInterview] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_SiteVisitInterview] PRIMARY KEY CONSTRAINT [DF_SiteVisitInterview_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ReviewTeamID] UNIQUEIDENTIFIER NOT NULL,
    [StandardID] UNIQUEIDENTIFIER NOT NULL,
    [PersonName] NVARCHAR(200) NOT NULL,
    [PersonTitle] NVARCHAR(200) NULL,
    [PersonEmail] NVARCHAR(255) NOT NULL,
    [DueAt] DATETIMEOFFSET NOT NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_SiteVisitInterview_Status] DEFAULT (N'Open'),
    [ReadByUserID] UNIQUEIDENTIFIER NULL,
    [ReadAt] DATETIMEOFFSET NULL,
    CONSTRAINT [FK_SiteVisitInterview_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]) ON DELETE NO ACTION,
    CONSTRAINT [FK_SiteVisitInterview_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]) ON DELETE NO ACTION,
    CONSTRAINT [FK_SiteVisitInterview_ReviewTeam] FOREIGN KEY ([ReviewTeamID]) REFERENCES ${flyway:defaultSchema}.[ReviewTeam]([ID]) ON DELETE NO ACTION,
    CONSTRAINT [FK_SiteVisitInterview_Standard] FOREIGN KEY ([StandardID]) REFERENCES ${flyway:defaultSchema}.[Standard]([ID]) ON DELETE NO ACTION,
    CONSTRAINT [FK_SiteVisitInterview_ReadByUser] FOREIGN KEY ([ReadByUserID]) REFERENCES [${mjSchema}].[User]([ID]) ON DELETE NO ACTION,
    CONSTRAINT [UQ_SiteVisitInterview_Team_Standard_Email] UNIQUE ([ReviewTeamID], [StandardID], [PersonEmail]),
    CONSTRAINT [CK_SiteVisitInterview_Status] CHECK ([Status] IN (N'Open', N'Read', N'Cancelled')),
    CONSTRAINT [CK_SiteVisitInterview_Read] CHECK (([Status] = N'Read' AND [ReadByUserID] IS NOT NULL AND [ReadAt] IS NOT NULL) OR ([Status] <> N'Read' AND [ReadByUserID] IS NULL AND [ReadAt] IS NULL))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'One person asked to take an AI interview about one standard as part of a site visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the site visit interview.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application being visited, set from the review team.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Site Visit review team that requested this interview.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'ReviewTeamID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The standard the interview is about.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'StandardID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Full name of the person asked to be interviewed.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'PersonName';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional job title or role of the person interviewed.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'PersonTitle';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Email address where the interview invitation is sent.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'PersonEmail';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the interview is due; the interview link stops working then.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'DueAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether staff still wait for it (Open), a person has read it (Read), or it was cancelled; whether it was sent, is in progress or finished is read live from the interview system.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The user who marked this interview as read; set only when Status is Read.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'ReadByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When this interview was marked as read; set only when Status is Read.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisitInterview',
    @level2type = N'COLUMN', @level2name = N'ReadAt';
GO

-- 2. Narrow SiteVisit.Format to On Site and Virtual
UPDATE ${flyway:defaultSchema}.[SiteVisit]
SET [Format] = N'On Site'
WHERE [Format] = N'Hybrid';
GO

ALTER TABLE ${flyway:defaultSchema}.[SiteVisit]
    DROP CONSTRAINT [CK_SiteVisit_Format];
GO

ALTER TABLE ${flyway:defaultSchema}.[SiteVisit]
    WITH CHECK ADD CONSTRAINT [CK_SiteVisit_Format] CHECK ([Format] IN (N'On Site', N'Virtual'));
GO

EXEC sp_updateextendedproperty @name = N'MS_Description', @value = N'Visit format: On Site or Virtual.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'Format';
GO























































/* =====================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   GENERATED BY MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialing']) on a clean
   database holding MemberJunction, the dependency apps and the DDL above.
   1 run, unedited.
   ===================================================================================== */

/* SQL generated to create new entity MJ_BizApps_Credentialing: Site Visit Interviews */

      INSERT INTO [${mjSchema}].[Entity] (
         [ID],
         [Name],
         [DisplayName],
         [Description],
         [NameSuffix],
         [BaseTable],
         [BaseView],
         [SchemaName],
         [IncludeInAPI],
         [AllowUserSearchAPI],
         [AllowCaching],
         [TrackRecordChanges],
         [AuditRecordAccess],
         [AuditViewRuns],
         [AllowAllRowsAPI],
         [AllowCreateAPI],
         [AllowUpdateAPI],
         [AllowDeleteAPI],
         [UserViewMaxRows]
         , [__mj_CreatedAt]
         , [__mj_UpdatedAt]
      )
      VALUES (
         '57962e08-81da-4301-b1cf-633a058cc97f',
         'MJ_BizApps_Credentialing: Site Visit Interviews',
         'Site Visit Interviews',
         'One person asked to take an AI interview about one standard as part of a site visit.',
         NULL,
         'SiteVisitInterview',
         'vwSiteVisitInterviews',
         '${flyway:defaultSchema}',
         1,
         1,
         0,
         1,
         0,
         0,
         0,
         1,
         1,
         1,
         1000
         , GETUTCDATE()
         , GETUTCDATE()
      );

/* SQL generated to add entity MJ_BizApps_Credentialing: Site Visit Interviews to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '57962e08-81da-4301-b1cf-633a058cc97f', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Site Visit Interviews for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('57962e08-81da-4301-b1cf-633a058cc97f' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('57962e08-81da-4301-b1cf-633a058cc97f' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Site Visit Interviews for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('57962e08-81da-4301-b1cf-633a058cc97f' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('57962e08-81da-4301-b1cf-633a058cc97f' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisitInterview] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
UPDATE [${flyway:defaultSchema}].[SiteVisitInterview] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisitInterview] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisitInterview] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_SiteVisitInterview___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisitInterview] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
UPDATE [${flyway:defaultSchema}].[SiteVisitInterview] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisitInterview] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisitInterview */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisitInterview] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_SiteVisitInterview___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to insert 14 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '32512ed6-247f-4cef-8957-32bc9700916c' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ID')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '32512ed6-247f-4cef-8957-32bc9700916c',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ID',
            'ID',
            'Unique identifier for the site visit interview.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '20adf81f-7bc4-4a0a-be78-161d81261652' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ApplicationID')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '20adf81f-7bc4-4a0a-be78-161d81261652',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ApplicationID',
            'Application ID',
            'The application being visited, set from the review team.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '32C23034-191B-412A-98DA-837F13525AAA',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd2b90cda-d752-4c77-a078-75054c6cb75d' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'SubjectID')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd2b90cda-d752-4c77-a078-75054c6cb75d',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'SubjectID',
            'Subject ID',
            'The subject of the application, server-set.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '208290B3-A754-4C7A-94E7-E7279A8529F1',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8d38a07d-9da2-4cab-84eb-2e9257fe4e3c' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ReviewTeamID')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '8d38a07d-9da2-4cab-84eb-2e9257fe4e3c',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ReviewTeamID',
            'Review Team ID',
            'The Site Visit review team that requested this interview.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '4E273598-8209-4D2C-839E-16A9906CC847',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ae0e3bef-2488-4c0f-9c7a-2c6321a61ad0' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'StandardID')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ae0e3bef-2488-4c0f-9c7a-2c6321a61ad0',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'StandardID',
            'Standard ID',
            'The standard the interview is about.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '82E1DFB0-3B46-4F20-A613-1CD624A71720',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ed0b27fa-3f53-490d-991c-90a7d44dfefa' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'PersonName')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ed0b27fa-3f53-490d-991c-90a7d44dfefa',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'PersonName',
            'Person Name',
            'Full name of the person asked to be interviewed.',
            'nvarchar',
            400,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd5a5b34b-d6c2-4eff-b02b-70390af063ab' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'PersonTitle')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd5a5b34b-d6c2-4eff-b02b-70390af063ab',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'PersonTitle',
            'Person Title',
            'Optional job title or role of the person interviewed.',
            'nvarchar',
            400,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c3be06fd-2cd1-4f68-8748-6d3843c342c3' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'PersonEmail')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'c3be06fd-2cd1-4f68-8748-6d3843c342c3',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'PersonEmail',
            'Person Email',
            'Email address where the interview invitation is sent.',
            'nvarchar',
            510,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '276c73f7-7851-4cf2-983e-89c2b8ef5496' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'DueAt')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '276c73f7-7851-4cf2-983e-89c2b8ef5496',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'DueAt',
            'Due At',
            'When the interview is due; the interview link stops working then.',
            'datetimeoffset',
            10,
            34,
            7,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ba71df20-86c0-4e8f-a41c-ac1a85840e54' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'Status')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ba71df20-86c0-4e8f-a41c-ac1a85840e54',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'Status',
            'Status',
            'Whether staff still wait for it (Open), a person has read it (Read), or it was cancelled; whether it was sent, is in progress or finished is read live from the interview system.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Open',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1b982ddd-4d09-4777-b3bd-dae52c2f2291' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ReadByUserID')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '1b982ddd-4d09-4777-b3bd-dae52c2f2291',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ReadByUserID',
            'Read By User ID',
            'The user who marked this interview as read; set only when Status is Read.',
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
            'E1238F34-2837-EF11-86D4-6045BDEE16E6',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'f7001245-25cf-49f1-b5ac-e62d9d584c77' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ReadAt')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'f7001245-25cf-49f1-b5ac-e62d9d584c77',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ReadAt',
            'Read At',
            'When this interview was marked as read; set only when Status is Read.',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3ecf74c5-3698-4d6d-b0ad-89392cb281d8' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = '__mj_CreatedAt')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3ecf74c5-3698-4d6d-b0ad-89392cb281d8',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1edc67fa-747f-40ef-aab5-f1f7a7ae203f' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = '__mj_UpdatedAt')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '1edc67fa-747f-40ef-aab5-f1f7a7ae203f',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to sync entity unique keys (1 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('f6634db5-acc2-48dc-9dab-2b596e48d132', '57962E08-81DA-4301-B1CF-633A058CC97F', 'UQ_SiteVisitInterview_Team_Standard_Email', 'ReviewTeamID,StandardID,PersonEmail', NULL);

/* SQL text to sync entity indexes (2 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT 'cefa8476-77e8-4024-b4ec-3f307fbdf6dc', '57962E08-81DA-4301-B1CF-633A058CC97F', 'PK_SiteVisitInterview', 'BTree', 'CLUSTERED', 1, 1, 1, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND existing.[Name] = 'PK_SiteVisitInterview');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'f3e4181b-cfee-454f-a75f-e59b69ffcfa0', ei.[ID], '32512ED6-247F-4CEF-8957-32BC9700916C', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'PK_SiteVisitInterview' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT 'e4cbcea3-33c7-4f17-9a53-38365ac84d42', '57962E08-81DA-4301-B1CF-633A058CC97F', 'UQ_SiteVisitInterview_Team_Standard_Email', 'BTree', 'NONCLUSTERED', 1, 0, 0, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND existing.[Name] = 'UQ_SiteVisitInterview_Team_Standard_Email');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '9ef88b66-9e4a-4b26-8b4d-67a4bf3660b2', ei.[ID], '8D38A07D-9DA2-4CAB-84EB-2E9257FE4E3C', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'UQ_SiteVisitInterview_Team_Standard_Email' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '480f1b6b-9712-4a99-b2a2-26c2bc20cce1', ei.[ID], 'AE0E3BEF-2488-4C0F-9C7A-2C6321A61AD0', NULL, 2, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'UQ_SiteVisitInterview_Team_Standard_Email' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 2);
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '23b0d0b6-735e-496a-b29f-0301e4605bc2', ei.[ID], 'C3BE06FD-2CD1-4F68-8748-6D3843C342C3', NULL, 3, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'UQ_SiteVisitInterview_Team_Standard_Email' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 3);

/* SQL text to sync 3 entity field value row(s) for entity field ID 1938E802-73F1-4BE7-BED4-BA7E163B22D6 */
DELETE FROM [${mjSchema}].[EntityFieldValue] WHERE ID='876C01A6-FAC3-409D-92C4-A597A133D1B5';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=1 WHERE ID='B27A56A7-8295-46ED-A133-27D67B2F8516';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=2 WHERE ID='4BA863B5-BC80-475D-A56E-2ED69EA8ABEC';

/* SQL text to sync 3 entity field value row(s) for entity field ID BA71DF20-86C0-4E8F-A41C-AC1A85840E54 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('dcfb46b5-adac-46df-ac73-e5daf25b8884', 'BA71DF20-86C0-4E8F-A41C-AC1A85840E54', 1, 'Cancelled', 'Cancelled', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('421b19c7-829f-4da9-8557-f8de245c5782', 'BA71DF20-86C0-4E8F-A41C-AC1A85840E54', 2, 'Open', 'Open', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('1129f562-e855-43ec-b68b-a1e378282e73', 'BA71DF20-86C0-4E8F-A41C-AC1A85840E54', 3, 'Read', 'Read', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID BA71DF20-86C0-4E8F-A41C-AC1A85840E54 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='BA71DF20-86C0-4E8F-A41C-AC1A85840E54';

/* Deterministic search-flag hygiene — clear AllowUserSearchAPI */

         UPDATE [${mjSchema}].[Entity]
         SET [AllowUserSearchAPI] = 0
         WHERE [ID] IN (
            SELECT e.[ID]
            FROM [${mjSchema}].[Entity] e
            WHERE e.[AllowUserSearchAPI] = 1
              AND e.[AutoUpdateAllowUserSearchAPI] = 1
              AND e.[VirtualEntity] = 0
              AND ISNULL(e.[FullTextSearchEnabled], 0) = 0
              AND e.[SchemaName] IN ('${flyway:defaultSchema}')
                 AND e.[SchemaName] NOT IN ('sys','staging','dbo','${mjSchema}','__mj_BizAppsCommon','__mj_BizAppsTasks','__mj_BizAppsCommittees','__mj_BizAppsCollaboration','__mj_BizAppsForms','__mj_BizAppsVoting')
              AND NOT EXISTS (
               SELECT 1 FROM [${mjSchema}].[EntityField] f2
               WHERE f2.[EntityID] = e.[ID]
                 AND f2.[IncludeInUserSearchAPI] = 1
            )
         );


/* Create Entity Relationship: MJ_BizApps_Credentialing: Review Teams -> MJ_BizApps_Credentialing: Site Visit Interviews (One To Many via ReviewTeamID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'eb2dc047-a356-4911-b642-b8337893e1b2' OR ([EntityID] = '4E273598-8209-4D2C-839E-16A9906CC847' AND [RelatedEntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND [RelatedEntityJoinField] = 'ReviewTeamID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('eb2dc047-a356-4911-b642-b8337893e1b2', '4E273598-8209-4D2C-839E-16A9906CC847', '57962E08-81DA-4301-B1CF-633A058CC97F', 'ReviewTeamID', 'One To Many', 1, 1, 5, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Standards -> MJ_BizApps_Credentialing: Site Visit Interviews (One To Many via StandardID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '059076a9-f774-4ab1-bf1f-0e426d869c65' OR ([EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND [RelatedEntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND [RelatedEntityJoinField] = 'StandardID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('059076a9-f774-4ab1-bf1f-0e426d869c65', '82E1DFB0-3B46-4F20-A613-1CD624A71720', '57962E08-81DA-4301-B1CF-633A058CC97F', 'StandardID', 'One To Many', 1, 1, 10, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Site Visit Interviews (One To Many via ReadByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'c3b697bd-7c3e-46ac-a433-1cac1e2c2a82' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND [RelatedEntityJoinField] = 'ReadByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('c3b697bd-7c3e-46ac-a433-1cac1e2c2a82', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '57962E08-81DA-4301-B1CF-633A058CC97F', 'ReadByUserID', 'One To Many', 1, 1, 247, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Site Visit Interviews (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'efc2c84c-96fb-4332-ae15-283c0723140a' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('efc2c84c-96fb-4332-ae15-283c0723140a', '32C23034-191B-412A-98DA-837F13525AAA', '57962E08-81DA-4301-B1CF-633A058CC97F', 'ApplicationID', 'One To Many', 1, 1, 24, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Site Visit Interviews (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '2e552d34-3404-4f80-905d-b406231696a8' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('2e552d34-3404-4f80-905d-b406231696a8', '208290B3-A754-4C7A-94E7-E7279A8529F1', '57962E08-81DA-4301-B1CF-633A058CC97F', 'SubjectID', 'One To Many', 1, 1, 41, GETUTCDATE(), GETUTCDATE())
   END;

/* SQL text to update entity field related entity name field map for entity field ID 20ADF81F-7BC4-4A0A-BE78-161D81261652 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='20ADF81F-7BC4-4A0A-BE78-161D81261652', @RelatedEntityNameFieldMap='Application';

/* SQL text to update entity field related entity name field map for entity field ID D2B90CDA-D752-4C77-A078-75054C6CB75D */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='D2B90CDA-D752-4C77-A078-75054C6CB75D', @RelatedEntityNameFieldMap='Subject';

/* SQL text to update entity field related entity name field map for entity field ID 8D38A07D-9DA2-4CAB-84EB-2E9257FE4E3C */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='8D38A07D-9DA2-4CAB-84EB-2E9257FE4E3C', @RelatedEntityNameFieldMap='ReviewTeam';

/* SQL text to update entity field related entity name field map for entity field ID AE0E3BEF-2488-4C0F-9C7A-2C6321A61AD0 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='AE0E3BEF-2488-4C0F-9C7A-2C6321A61AD0', @RelatedEntityNameFieldMap='Standard';

/* SQL text to update entity field related entity name field map for entity field ID 1B982DDD-4D09-4777-B3BD-DAE52C2F2291 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='1B982DDD-4D09-4777-B3BD-DAE52C2F2291', @RelatedEntityNameFieldMap='ReadByUser';

/* Index for Foreign Keys for SiteVisitInterview */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table SiteVisitInterview
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisitInterview_ApplicationID ON [${flyway:defaultSchema}].[SiteVisitInterview] ([ApplicationID]);

-- Index for foreign key SubjectID in table SiteVisitInterview
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubjectID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisitInterview_SubjectID ON [${flyway:defaultSchema}].[SiteVisitInterview] ([SubjectID]);

-- Index for foreign key ReviewTeamID in table SiteVisitInterview
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReviewTeamID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewTeamID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReviewTeamID ON [${flyway:defaultSchema}].[SiteVisitInterview] ([ReviewTeamID]);

-- Index for foreign key StandardID in table SiteVisitInterview
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_StandardID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'StandardID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisitInterview_StandardID ON [${flyway:defaultSchema}].[SiteVisitInterview] ([StandardID]);

-- Index for foreign key ReadByUserID in table SiteVisitInterview
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReadByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisitInterview]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReadByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReadByUserID ON [${flyway:defaultSchema}].[SiteVisitInterview] ([ReadByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Site Visit Interviews */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
-- Item: vwSiteVisitInterviews
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Site Visit Interviews
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  SiteVisitInterview
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwSiteVisitInterviews]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwSiteVisitInterviews];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwSiteVisitInterviews]
AS
SELECT
    s.*,
    mjBizAppsCredentialingApplication_ApplicationID.[Name] AS [Application],
    mjBizAppsCredentialingSubject_SubjectID.[DisplayName] AS [Subject],
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam],
    mjBizAppsCredentialingStandard_StandardID.[Code] AS [Standard],
    MJUser_ReadByUserID.[Name] AS [ReadByUser]
FROM
    [${flyway:defaultSchema}].[SiteVisitInterview] AS s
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
    [${flyway:defaultSchema}].[Standard] AS mjBizAppsCredentialingStandard_StandardID
  ON
    [s].[StandardID] = mjBizAppsCredentialingStandard_StandardID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ReadByUserID
  ON
    [s].[ReadByUserID] = MJUser_ReadByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisitInterviews] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Site Visit Interviews */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
-- Item: Permissions for vwSiteVisitInterviews
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisitInterviews] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Site Visit Interviews */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
-- Item: spCreateSiteVisitInterview
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR SiteVisitInterview
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateSiteVisitInterview]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisitInterview];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisitInterview]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewTeamID uniqueidentifier,
    @StandardID uniqueidentifier,
    @PersonName nvarchar(200),
    @PersonTitle_Clear bit = 0,
    @PersonTitle nvarchar(200) = NULL,
    @PersonEmail nvarchar(255),
    @DueAt datetimeoffset,
    @Status nvarchar(20) = NULL,
    @ReadByUserID_Clear bit = 0,
    @ReadByUserID uniqueidentifier = NULL,
    @ReadAt_Clear bit = 0,
    @ReadAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[SiteVisitInterview]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StandardID],
                [PersonName],
                [PersonTitle],
                [PersonEmail],
                [DueAt],
                [Status],
                [ReadByUserID],
                [ReadAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StandardID,
                @PersonName,
                CASE WHEN @PersonTitle_Clear = 1 THEN NULL ELSE ISNULL(@PersonTitle, NULL) END,
                @PersonEmail,
                @DueAt,
                ISNULL(@Status, 'Open'),
                CASE WHEN @ReadByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ReadByUserID, NULL) END,
                CASE WHEN @ReadAt_Clear = 1 THEN NULL ELSE ISNULL(@ReadAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[SiteVisitInterview]
            (
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StandardID],
                [PersonName],
                [PersonTitle],
                [PersonEmail],
                [DueAt],
                [Status],
                [ReadByUserID],
                [ReadAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StandardID,
                @PersonName,
                CASE WHEN @PersonTitle_Clear = 1 THEN NULL ELSE ISNULL(@PersonTitle, NULL) END,
                @PersonEmail,
                @DueAt,
                ISNULL(@Status, 'Open'),
                CASE WHEN @ReadByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ReadByUserID, NULL) END,
                CASE WHEN @ReadAt_Clear = 1 THEN NULL ELSE ISNULL(@ReadAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    DECLARE @__mj_InsertedID UNIQUEIDENTIFIER = (SELECT TOP (1) [ID] FROM @InsertedRow);
    SELECT * FROM [${flyway:defaultSchema}].[vwSiteVisitInterviews] WHERE [ID] = @__mj_InsertedID
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisitInterview] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Site Visit Interviews */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisitInterview] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Site Visit Interviews */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
-- Item: spUpdateSiteVisitInterview
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR SiteVisitInterview
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSiteVisitInterview]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisitInterview];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisitInterview]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewTeamID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL,
    @PersonName nvarchar(200) = NULL,
    @PersonTitle_Clear bit = 0,
    @PersonTitle nvarchar(200) = NULL,
    @PersonEmail nvarchar(255) = NULL,
    @DueAt datetimeoffset = NULL,
    @Status nvarchar(20) = NULL,
    @ReadByUserID_Clear bit = 0,
    @ReadByUserID uniqueidentifier = NULL,
    @ReadAt_Clear bit = 0,
    @ReadAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[SiteVisitInterview]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewTeamID] = ISNULL(@ReviewTeamID, [ReviewTeamID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [PersonName] = ISNULL(@PersonName, [PersonName]),
        [PersonTitle] = CASE WHEN @PersonTitle_Clear = 1 THEN NULL ELSE ISNULL(@PersonTitle, [PersonTitle]) END,
        [PersonEmail] = ISNULL(@PersonEmail, [PersonEmail]),
        [DueAt] = ISNULL(@DueAt, [DueAt]),
        [Status] = ISNULL(@Status, [Status]),
        [ReadByUserID] = CASE WHEN @ReadByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ReadByUserID, [ReadByUserID]) END,
        [ReadAt] = CASE WHEN @ReadAt_Clear = 1 THEN NULL ELSE ISNULL(@ReadAt, [ReadAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSiteVisitInterviews] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSiteVisitInterviews]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisitInterview] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the SiteVisitInterview table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSiteVisitInterview]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSiteVisitInterview];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSiteVisitInterview
ON [${flyway:defaultSchema}].[SiteVisitInterview]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[SiteVisitInterview]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[SiteVisitInterview] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Site Visit Interviews */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisitInterview] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Site Visit Interviews */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
-- Item: spDeleteSiteVisitInterview
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR SiteVisitInterview
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteSiteVisitInterview]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteSiteVisitInterview];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteSiteVisitInterview]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[SiteVisitInterview]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisitInterview] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Site Visit Interviews */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisitInterview] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for SiteVisit */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table SiteVisit
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisit_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisit_ApplicationID ON [${flyway:defaultSchema}].[SiteVisit] ([ApplicationID]);

-- Index for foreign key SubjectID in table SiteVisit
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisit_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubjectID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisit_SubjectID ON [${flyway:defaultSchema}].[SiteVisit] ([SubjectID]);

-- Index for foreign key ReviewTeamID in table SiteVisit
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisit_ReviewTeamID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewTeamID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisit_ReviewTeamID ON [${flyway:defaultSchema}].[SiteVisit] ([ReviewTeamID]);

/* Base View SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: vwSiteVisits
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Site Visits
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  SiteVisit
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwSiteVisits]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwSiteVisits];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwSiteVisits]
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
    AND __mj_rgc.[LocationType] = 'Primary'
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: Permissions for vwSiteVisits
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: spCreateSiteVisit
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR SiteVisit
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateSiteVisit]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisit];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisit]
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
    @CompletedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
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
                [CompletedAt]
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
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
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
                [CompletedAt]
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
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    DECLARE @__mj_InsertedID UNIQUEIDENTIFIER = (SELECT TOP (1) [ID] FROM @InsertedRow);
    SELECT * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE [ID] = @__mj_InsertedID
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Site Visits */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: spUpdateSiteVisit
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR SiteVisit
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSiteVisit]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisit];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisit]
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
    @CompletedAt datetimeoffset = NULL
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
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSiteVisits]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the SiteVisit table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSiteVisit]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSiteVisit];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSiteVisit
ON [${flyway:defaultSchema}].[SiteVisit]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[SiteVisit]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[SiteVisit] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Site Visits */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: spDeleteSiteVisit
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR SiteVisit
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteSiteVisit]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteSiteVisit];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteSiteVisit]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[SiteVisit]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Site Visits */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* SQL text to insert 5 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '987d7a17-e00b-4b02-9703-692cbc05e870' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'Application')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '987d7a17-e00b-4b02-9703-692cbc05e870',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'Application',
            'Application',
            NULL,
            'nvarchar',
            400,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8777281a-dfb6-4f5c-9dd6-22ef561534b4' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'Subject')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '8777281a-dfb6-4f5c-9dd6-22ef561534b4',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'Subject',
            'Subject',
            NULL,
            'nvarchar',
            510,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ae01d1b9-eab4-4e5f-852c-c998c2e2b4a2' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ReviewTeam')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ae01d1b9-eab4-4e5f-852c-c998c2e2b4a2',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ReviewTeam',
            'Review Team',
            NULL,
            'nvarchar',
            400,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '44f74b9e-7638-424b-ad7d-922167586fd6' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'Standard')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '44f74b9e-7638-424b-ad7d-922167586fd6',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'Standard',
            'Standard',
            NULL,
            'nvarchar',
            100,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a229b31c-9eab-4144-98e2-d373044f8774' OR (EntityID = '57962E08-81DA-4301-B1CF-633A058CC97F' AND Name = 'ReadByUser')) BEGIN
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
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'a229b31c-9eab-4144-98e2-d373044f8774',
            '57962E08-81DA-4301-B1CF-633A058CC97F', -- Entity: MJ_BizApps_Credentialing: Site Visit Interviews
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F'),
            'ReadByUser',
            'Read By User',
            NULL,
            'nvarchar',
            200,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to sync entity indexes (4 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '9013afcf-d452-46ad-bb83-4adbe1f0f710', '57962E08-81DA-4301-B1CF-633A058CC97F', 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ApplicationID', 'BTree', 'NONCLUSTERED', 0, 0, 0, NULL, 0, 'CodeGen', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND existing.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ApplicationID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'f13b7266-0546-4d28-831b-aba1abd247ef', ei.[ID], '20ADF81F-7BC4-4A0A-BE78-161D81261652', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ApplicationID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '77f2e300-620f-4127-8fe0-89ac76ff00c7', '57962E08-81DA-4301-B1CF-633A058CC97F', 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReadByUserID', 'BTree', 'NONCLUSTERED', 0, 0, 0, NULL, 0, 'CodeGen', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND existing.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReadByUserID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '732d44bb-c678-47ea-a67b-1f1b313de040', ei.[ID], '1B982DDD-4D09-4777-B3BD-DAE52C2F2291', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_ReadByUserID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT 'd12e2763-b905-4d8f-8d1a-7dabd9c2d4da', '57962E08-81DA-4301-B1CF-633A058CC97F', 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_StandardID', 'BTree', 'NONCLUSTERED', 0, 0, 0, NULL, 0, 'CodeGen', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND existing.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_StandardID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'c42162ff-246e-44de-b091-e48436e3eac3', ei.[ID], 'AE0E3BEF-2488-4C0F-9C7A-2C6321A61AD0', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_StandardID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '3d199b22-f156-4d55-9a16-4e3fb451b9dc', '57962E08-81DA-4301-B1CF-633A058CC97F', 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_SubjectID', 'BTree', 'NONCLUSTERED', 0, 0, 0, NULL, 0, 'CodeGen', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND existing.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_SubjectID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'b1531456-3590-46a8-8096-8107e614a938', ei.[ID], 'D2B90CDA-D752-4C77-A078-75054C6CB75D', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = '57962E08-81DA-4301-B1CF-633A058CC97F' AND ei.[Name] = 'IDX_AUTO_MJ_FKEY_SiteVisitInterview_SubjectID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);

