-- =====================================================================================================
-- Oral board sessions.
--
-- An OralBoardSession is the scheduled sitting of an Oral Board review team for an application, as a
-- SiteVisit is for a Site Visit team, and mirrors SiteVisit's columns and constraints. Scheduling,
-- moving and cancelling one (ScheduleOralBoardSession, UpdateOralBoardSession, CancelOralBoardSession)
-- creates, moves and cancels the team's BizApps Tasks meeting. That the team is of Kind 'Oral Board' is
-- a rule of ScheduleOralBoardSession (OralBoardSessionRules.CanSchedule), and the review team never
-- changes after the row is made (OralBoardSessionEntityServer).
--
-- Hand DDL only. CodeGen adds the timestamp columns, the foreign key indexes, the entity and its
-- generated code once this migration is applied.
-- =====================================================================================================

CREATE TABLE ${flyway:defaultSchema}.[OralBoardSession] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_OralBoardSession] PRIMARY KEY CONSTRAINT [DF_OralBoardSession_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ReviewTeamID] UNIQUEIDENTIFIER NOT NULL,
    [StartsAt] DATETIMEOFFSET NOT NULL,
    [EndsAt] DATETIMEOFFSET NOT NULL,
    [Format] NVARCHAR(20) COLLATE SQL_Latin1_General_CP1_CI_AS NOT NULL,
    [Location] NVARCHAR(500) COLLATE SQL_Latin1_General_CP1_CI_AS NULL,
    [Agenda] NVARCHAR(MAX) COLLATE SQL_Latin1_General_CP1_CI_AS NULL,
    [Status] NVARCHAR(20) COLLATE SQL_Latin1_General_CP1_CI_AS NOT NULL CONSTRAINT [DF_OralBoardSession_Status] DEFAULT (N'Scheduled'),
    [CompletedAt] DATETIMEOFFSET NULL,
    CONSTRAINT [FK_OralBoardSession_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_OralBoardSession_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_OralBoardSession_ReviewTeam] FOREIGN KEY ([ReviewTeamID]) REFERENCES ${flyway:defaultSchema}.[ReviewTeam]([ID]),
    CONSTRAINT [CK_OralBoardSession_Format] CHECK ([Format] IN (N'On Site', N'Virtual', N'Hybrid')),
    CONSTRAINT [CK_OralBoardSession_Status] CHECK ([Status] IN (N'Scheduled', N'Completed', N'Cancelled')),
    CONSTRAINT [CK_OralBoardSession_EndsAfterStarts] CHECK ([EndsAt] >= [StartsAt])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A scheduled sitting of an Oral Board review team for an application.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application the oral board examines.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Oral Board review team that sits this session.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'ReviewTeamID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the session starts.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'StartsAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the session ends.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'EndsAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'How the board meets: On Site, Virtual, or Hybrid.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'Format';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Where the board meets: an address, a room, or a meeting link.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'Location';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional agenda for the session.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'Agenda';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Where the session stands: Scheduled, Completed, or Cancelled.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the session was marked Completed.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'OralBoardSession',
    @level2type = N'COLUMN', @level2name = N'CompletedAt';
GO




















































/**************************************************************************************************************
 *  EVERYTHING BELOW THIS LINE WAS GENERATED BY THE MEMBERJUNCTION CODEGEN TOOL — DO NOT EDIT BY HAND.
 *
 *  MJ_BizApps_Credentialing: Oral Board Sessions — the entity and its application link, entity permissions,
 *  EntityField rows (apply-time Sequence), vwOralBoardSessions, spCreate/spUpdate/spDeleteOralBoardSession with
 *  their grants, and the related-entity refresh of the entities that point at it. Generated with --no-ai.
 *
 *  If the hand-written DDL above changes, re-run CodeGen and replace this entire section.
 **************************************************************************************************************/

/* SQL generated to create new entity MJ_BizApps_Credentialing: Oral Board Sessions */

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
         '8a5c692e-333a-43cd-bf6f-48fc8ba5538b',
         'MJ_BizApps_Credentialing: Oral Board Sessions',
         'Oral Board Sessions',
         'A scheduled sitting of an Oral Board review team for an application.',
         NULL,
         'OralBoardSession',
         'vwOralBoardSessions',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Oral Board Sessions to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '8a5c692e-333a-43cd-bf6f-48fc8ba5538b', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Oral Board Sessions for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('8a5c692e-333a-43cd-bf6f-48fc8ba5538b' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('8a5c692e-333a-43cd-bf6f-48fc8ba5538b' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Oral Board Sessions for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('8a5c692e-333a-43cd-bf6f-48fc8ba5538b' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('8a5c692e-333a-43cd-bf6f-48fc8ba5538b' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL text to update existing entities from schema */
EXEC [${mjSchema}].[spUpdateExistingEntitiesFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
UPDATE [${flyway:defaultSchema}].[OralBoardSession] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_OralBoardSession___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
UPDATE [${flyway:defaultSchema}].[OralBoardSession] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.OralBoardSession */
ALTER TABLE [${flyway:defaultSchema}].[OralBoardSession] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_OralBoardSession___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to insert 13 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7dc94801-d0ff-4329-8e97-ff60df4f47a2' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'ID')) BEGIN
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
            '7dc94801-d0ff-4329-8e97-ff60df4f47a2',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'ID',
            'ID',
            NULL,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '300e08d3-e050-4ae8-b94f-cacf2ee06f13' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'ApplicationID')) BEGIN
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
            '300e08d3-e050-4ae8-b94f-cacf2ee06f13',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'ApplicationID',
            'Application ID',
            'The application the oral board examines.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '84c02b89-a034-4291-b4c1-32f7f533555f' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'SubjectID')) BEGIN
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
            '84c02b89-a034-4291-b4c1-32f7f533555f',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ce706cc3-9ed2-4f31-9ebf-7323f4844091' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'ReviewTeamID')) BEGIN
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
            'ce706cc3-9ed2-4f31-9ebf-7323f4844091',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'ReviewTeamID',
            'Review Team ID',
            'The Oral Board review team that sits this session.',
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
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4627fdfe-805a-4859-af9e-fb4498c6d99e' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'StartsAt')) BEGIN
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
            '4627fdfe-805a-4859-af9e-fb4498c6d99e',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'StartsAt',
            'Starts At',
            'When the session starts.',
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e97d4ba0-922d-4863-a69e-937f3a8d6cf7' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'EndsAt')) BEGIN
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
            'e97d4ba0-922d-4863-a69e-937f3a8d6cf7',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'EndsAt',
            'Ends At',
            'When the session ends.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7c9d904f-91ee-4224-aea8-3b9c8f5e2c02' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'Format')) BEGIN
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
            '7c9d904f-91ee-4224-aea8-3b9c8f5e2c02',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'Format',
            'Format',
            'How the board meets: On Site, Virtual, or Hybrid.',
            'nvarchar',
            40,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cd3b2109-3d43-4222-bc5f-04916bedb16e' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'Location')) BEGIN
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
            'cd3b2109-3d43-4222-bc5f-04916bedb16e',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'Location',
            'Location',
            'Where the board meets: an address, a room, or a meeting link.',
            'nvarchar',
            1000,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e988b93a-b605-445a-af00-0cf014e099a4' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'Agenda')) BEGIN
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
            'e988b93a-b605-445a-af00-0cf014e099a4',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'Agenda',
            'Agenda',
            'Optional agenda for the session.',
            'nvarchar',
            -1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b837038d-f823-480e-b966-e8b2b44eaef5' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'Status')) BEGIN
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
            'b837038d-f823-480e-b966-e8b2b44eaef5',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'Status',
            'Status',
            'Where the session stands: Scheduled, Completed, or Cancelled.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Scheduled',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ebc823cc-c80e-46ae-98c9-3d4811fc0a19' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'CompletedAt')) BEGIN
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
            'ebc823cc-c80e-46ae-98c9-3d4811fc0a19',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
            'CompletedAt',
            'Completed At',
            'When the session was marked Completed.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2f2cc4c8-4924-495e-a24a-84a4d1f790d8' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = '__mj_CreatedAt')) BEGIN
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
            '2f2cc4c8-4924-495e-a24a-84a4d1f790d8',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2d9e5304-4930-4018-8ece-531e498af4ed' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '2d9e5304-4930-4018-8ece-531e498af4ed',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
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

/* SQL text to update existing entity fields from schema */
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to sync 3 entity field value row(s) for entity field ID 7C9D904F-91EE-4224-AEA8-3B9C8F5E2C02 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a476ffe0-5567-4300-85d1-5977d7ff486f', '7C9D904F-91EE-4224-AEA8-3B9C8F5E2C02', 1, 'Hybrid', 'Hybrid', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('189b474f-2d74-4db6-87d2-4510fd5216e3', '7C9D904F-91EE-4224-AEA8-3B9C8F5E2C02', 2, 'On Site', 'On Site', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d9d965f3-304f-432f-9375-b8f5948889e4', '7C9D904F-91EE-4224-AEA8-3B9C8F5E2C02', 3, 'Virtual', 'Virtual', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 7C9D904F-91EE-4224-AEA8-3B9C8F5E2C02 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='7C9D904F-91EE-4224-AEA8-3B9C8F5E2C02';

/* SQL text to sync 3 entity field value row(s) for entity field ID B837038D-F823-480E-B966-E8B2B44EAEF5 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('24ae9598-6680-4326-bfe4-b1058de5db80', 'B837038D-F823-480E-B966-E8B2B44EAEF5', 1, 'Cancelled', 'Cancelled', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('b3eaf675-4742-48be-ba2b-b41aadc4fde5', 'B837038D-F823-480E-B966-E8B2B44EAEF5', 2, 'Completed', 'Completed', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('20a35b83-dc90-4a6c-87c3-44e5b4da9147', 'B837038D-F823-480E-B966-E8B2B44EAEF5', 3, 'Scheduled', 'Scheduled', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID B837038D-F823-480E-B966-E8B2B44EAEF5 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='B837038D-F823-480E-B966-E8B2B44EAEF5';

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
                 AND e.[SchemaName] NOT IN ('sys','staging','dbo','${mjSchema}','__mj_BizAppsCommon','__mj_BizAppsTasks','__mj_BizAppsCommittees','__mj_BizAppsCollaboration','__mj_BizAppsForms')
              AND NOT EXISTS (
               SELECT 1 FROM [${mjSchema}].[EntityField] f2
               WHERE f2.[EntityID] = e.[ID]
                 AND f2.[IncludeInUserSearchAPI] = 1
            )
         );


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Oral Board Sessions (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'e03ec237-9b22-4f0b-8860-ad48a4cedfcc' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('e03ec237-9b22-4f0b-8860-ad48a4cedfcc', '32C23034-191B-412A-98DA-837F13525AAA', '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', 'ApplicationID', 'One To Many', 1, 1, 23, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Review Teams -> MJ_BizApps_Credentialing: Oral Board Sessions (One To Many via ReviewTeamID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '658f814a-5db7-403f-a90f-75fa4ffa5dac' OR ([EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND [RelatedEntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND [RelatedEntityJoinField] = 'ReviewTeamID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('658f814a-5db7-403f-a90f-75fa4ffa5dac', '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', 'ReviewTeamID', 'One To Many', 1, 1, 4, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Oral Board Sessions (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '3d9e22a3-cd51-41c1-a41f-522dd00cae99' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('3d9e22a3-cd51-41c1-a41f-522dd00cae99', '208290B3-A754-4C7A-94E7-E7279A8529F1', '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', 'SubjectID', 'One To Many', 1, 1, 40, GETUTCDATE(), GETUTCDATE())
   END;

/* SQL text to sync schema info from database schemas */
EXEC [${mjSchema}].[spUpdateSchemaInfoFromDatabase] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to update entity field related entity name field map for entity field ID 300E08D3-E050-4AE8-B94F-CACF2EE06F13 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='300E08D3-E050-4AE8-B94F-CACF2EE06F13', @RelatedEntityNameFieldMap='Application';

/* SQL text to update entity field related entity name field map for entity field ID CE706CC3-9ED2-4F31-9EBF-7323F4844091 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='CE706CC3-9ED2-4F31-9EBF-7323F4844091', @RelatedEntityNameFieldMap='ReviewTeam';

/* Index for Foreign Keys for OralBoardSession */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table OralBoardSession
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_OralBoardSession_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[OralBoardSession]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[OralBoardSession]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_OralBoardSession_ApplicationID ON [${flyway:defaultSchema}].[OralBoardSession] ([ApplicationID]);

-- Index for foreign key SubjectID in table OralBoardSession
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_OralBoardSession_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[OralBoardSession]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[OralBoardSession]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_OralBoardSession_SubjectID ON [${flyway:defaultSchema}].[OralBoardSession] ([SubjectID]);

-- Index for foreign key ReviewTeamID in table OralBoardSession
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_OralBoardSession_ReviewTeamID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[OralBoardSession]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[OralBoardSession]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_OralBoardSession_ReviewTeamID ON [${flyway:defaultSchema}].[OralBoardSession] ([ReviewTeamID]);

/* Base View SQL for MJ_BizApps_Credentialing: Oral Board Sessions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
-- Item: vwOralBoardSessions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Oral Board Sessions
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  OralBoardSession
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwOralBoardSessions]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwOralBoardSessions];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwOralBoardSessions]
AS
SELECT
    o.*,
    mjBizAppsCredentialingApplication_ApplicationID.[Name] AS [Application],
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam]
FROM
    [${flyway:defaultSchema}].[OralBoardSession] AS o
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[vwApplications] AS mjBizAppsCredentialingApplication_ApplicationID
  ON
    [o].[ApplicationID] = mjBizAppsCredentialingApplication_ApplicationID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[vwReviewTeams] AS mjBizAppsCredentialingReviewTeam_ReviewTeamID
  ON
    [o].[ReviewTeamID] = mjBizAppsCredentialingReviewTeam_ReviewTeamID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwOralBoardSessions] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Oral Board Sessions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
-- Item: Permissions for vwOralBoardSessions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwOralBoardSessions] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Oral Board Sessions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
-- Item: spCreateOralBoardSession
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR OralBoardSession
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateOralBoardSession]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateOralBoardSession];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateOralBoardSession]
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
                ISNULL(@Status, 'Scheduled'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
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
                ISNULL(@Status, 'Scheduled'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwOralBoardSessions] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOralBoardSession] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Oral Board Sessions */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOralBoardSession] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Oral Board Sessions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
-- Item: spUpdateOralBoardSession
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR OralBoardSession
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateOralBoardSession]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateOralBoardSession];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateOralBoardSession]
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
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwOralBoardSessions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwOralBoardSessions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOralBoardSession] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the OralBoardSession table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateOralBoardSession]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateOralBoardSession];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateOralBoardSession
ON [${flyway:defaultSchema}].[OralBoardSession]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[OralBoardSession]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[OralBoardSession] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Oral Board Sessions */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOralBoardSession] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Oral Board Sessions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
-- Item: spDeleteOralBoardSession
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR OralBoardSession
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteOralBoardSession]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteOralBoardSession];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteOralBoardSession]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[OralBoardSession]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOralBoardSession] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Oral Board Sessions */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOralBoardSession] TO [cdp_Developer], [cdp_Integration];

/* SQL text to delete unneeded entity fields */
EXEC [${mjSchema}].[spDeleteUnneededEntityFields] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to insert 2 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '03399ede-ceb2-414e-bd85-2de5f159dcf8' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'Application')) BEGIN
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
            '03399ede-ceb2-414e-bd85-2de5f159dcf8',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '262fe3b4-f0f8-4776-9194-e4fda603c92f' OR (EntityID = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B' AND Name = 'ReviewTeam')) BEGIN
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
            '262fe3b4-f0f8-4776-9194-e4fda603c92f',
            '8A5C692E-333A-43CD-BF6F-48FC8BA5538B', -- Entity: MJ_BizApps_Credentialing: Oral Board Sessions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '8A5C692E-333A-43CD-BF6F-48FC8BA5538B'),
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

/* SQL text to update existing entity fields from schema (1 scoped entities) */
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @EntityIDs='8A5C692E-333A-43CD-BF6F-48FC8BA5538B', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

