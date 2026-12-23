-- ============================================================
-- BizApps Credentialing Caliber: add-on schema (v0.1.x)
--
-- InterviewStandard maps a Credentialing Assessment standard to the Caliber Step whose interview
-- satisfies it. InterviewInvite records which Caliber invite scope was sent for which standard of
-- which application, so a Caliber review decision can be recorded on the right standard. The invite
-- token is never stored here (nor anywhere in Credentialing): only the scope's ID.
--
-- References into Credentialing (__mj_BizAppsCredentialing) and Caliber (__mj_BizAppsCaliber) are
-- loose UNIQUEIDENTIFIER columns, documented below, not foreign keys: those schemas belong to their
-- apps, whose migrations this add-on never orders against.
-- System columns, views and stored procedures are CodeGen's.
-- ============================================================

CREATE TABLE ${flyway:defaultSchema}.[InterviewStandard] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_InterviewStandard] PRIMARY KEY CONSTRAINT [DF_InterviewStandard_ID] DEFAULT (NEWSEQUENTIALID()),
    [StandardID] UNIQUEIDENTIFIER NOT NULL,
    [CaliberStepID] UNIQUEIDENTIFIER NOT NULL,
    [InviteTTLHours] INT NULL,
    CONSTRAINT [UQ_InterviewStandard_StandardID] UNIQUE ([StandardID]),
    CONSTRAINT [CK_InterviewStandard_InviteTTLHours] CHECK ([InviteTTLHours] IS NULL OR [InviteTTLHours] > 0)
);
GO

CREATE TABLE ${flyway:defaultSchema}.[InterviewInvite] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_InterviewInvite] PRIMARY KEY CONSTRAINT [DF_InterviewInvite_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [StandardID] UNIQUEIDENTIFIER NOT NULL,
    [InviteScopeID] UNIQUEIDENTIFIER NOT NULL,
    [CaliberStepID] UNIQUEIDENTIFIER NOT NULL,
    [SentAt] DATETIMEOFFSET NOT NULL CONSTRAINT [DF_InterviewInvite_SentAt] DEFAULT (SYSDATETIMEOFFSET())
);
GO

-- Lookups by the loose references (not foreign keys, so CodeGen creates no index for them).
CREATE INDEX [IX_InterviewInvite_InviteScopeID] ON ${flyway:defaultSchema}.[InterviewInvite] ([InviteScopeID], [SentAt] DESC);
GO
CREATE INDEX [IX_InterviewInvite_ApplicationID_StandardID] ON ${flyway:defaultSchema}.[InterviewInvite] ([ApplicationID], [StandardID]);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Maps a Credentialing Assessment standard to the Caliber Step whose interview satisfies it. One mapping per standard.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewStandard';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Credentialing Assessment standard (MJ_BizApps_Credentialing: Standards.ID; a loose reference, not a foreign key).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewStandard', @level2type = N'COLUMN', @level2name = N'StandardID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Caliber Step whose interview the applicant is invited to (Caliber: Steps.ID; a loose reference, not a foreign key). The Step selects the Credentialing review driver in its DriverOverrides.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewStandard', @level2type = N'COLUMN', @level2name = N'CaliberStepID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Lifetime of the invite in hours, or NULL to use the Caliber Step''s own invite lifetime.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewStandard', @level2type = N'COLUMN', @level2name = N'InviteTTLHours';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'One Caliber interview invitation sent for one assessment standard of one application. Holds the invite scope, never the invite token.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Credentialing application invited (MJ_BizApps_Credentialing: Applications.ID; a loose reference). Also the Caliber subject ID of the invite.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Assessment standard the interview result is recorded on (MJ_BizApps_Credentialing: Standards.ID; a loose reference).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'StandardID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference). The review driver finds this row from the session''s scope.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'InviteScopeID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'CaliberStepID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the invitation was mailed.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'SentAt';
GO























































/* ============================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   Generated by MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialingCaliber']).
   Contains entity, field and permission metadata for Credentialing Caliber: Interview Standards and
   Credentialing Caliber: Interview Invites, system columns, base views, and CRUD stored procedures
   with their grants. Never edit by hand: if the DDL above changes, re-run `mj codegen` and replace
   this whole section.
   ============================================================================================ */

/* SQL generated to create new entity Credentialing Caliber: Interview Standards */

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
         'e2d25438-fabb-4ba6-b916-cf9e46364f70',
         'Credentialing Caliber: Interview Standards',
         'Interview Standards',
         'Maps a Credentialing Assessment standard to the Caliber Step whose interview satisfies it. One mapping per standard.',
         NULL,
         'InterviewStandard',
         'vwInterviewStandards',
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

/* SQL generated to add new permission for entity Credentialing Caliber: Interview Standards for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('e2d25438-fabb-4ba6-b916-cf9e46364f70' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('e2d25438-fabb-4ba6-b916-cf9e46364f70' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity Credentialing Caliber: Interview Standards for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('e2d25438-fabb-4ba6-b916-cf9e46364f70' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('e2d25438-fabb-4ba6-b916-cf9e46364f70' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity Credentialing Caliber: Interview Invites */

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
         'c88777bd-3e3e-4213-bfb6-2eb9f0dc45f5',
         'Credentialing Caliber: Interview Invites',
         'Interview Invites',
         'One Caliber interview invitation sent for one assessment standard of one application. Holds the invite scope, never the invite token.',
         NULL,
         'InterviewInvite',
         'vwInterviewInvites',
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

/* SQL generated to add new permission for entity Credentialing Caliber: Interview Invites for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('c88777bd-3e3e-4213-bfb6-2eb9f0dc45f5' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('c88777bd-3e3e-4213-bfb6-2eb9f0dc45f5' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity Credentialing Caliber: Interview Invites for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('c88777bd-3e3e-4213-bfb6-2eb9f0dc45f5' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('c88777bd-3e3e-4213-bfb6-2eb9f0dc45f5' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL text to update existing entities from schema */
EXEC [${mjSchema}].[spUpdateExistingEntitiesFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
ALTER TABLE [${flyway:defaultSchema}].[InterviewInvite] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
UPDATE [${flyway:defaultSchema}].[InterviewInvite] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
ALTER TABLE [${flyway:defaultSchema}].[InterviewInvite] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
ALTER TABLE [${flyway:defaultSchema}].[InterviewInvite] ADD CONSTRAINT [DF___mj_BizAppsCredentialingCaliber_InterviewInvite___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
ALTER TABLE [${flyway:defaultSchema}].[InterviewInvite] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
UPDATE [${flyway:defaultSchema}].[InterviewInvite] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
ALTER TABLE [${flyway:defaultSchema}].[InterviewInvite] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewInvite */
ALTER TABLE [${flyway:defaultSchema}].[InterviewInvite] ADD CONSTRAINT [DF___mj_BizAppsCredentialingCaliber_InterviewInvite___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
ALTER TABLE [${flyway:defaultSchema}].[InterviewStandard] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
UPDATE [${flyway:defaultSchema}].[InterviewStandard] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
ALTER TABLE [${flyway:defaultSchema}].[InterviewStandard] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
ALTER TABLE [${flyway:defaultSchema}].[InterviewStandard] ADD CONSTRAINT [DF___mj_BizAppsCredentialingCaliber_InterviewStandard___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
ALTER TABLE [${flyway:defaultSchema}].[InterviewStandard] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
UPDATE [${flyway:defaultSchema}].[InterviewStandard] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
ALTER TABLE [${flyway:defaultSchema}].[InterviewStandard] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.InterviewStandard */
ALTER TABLE [${flyway:defaultSchema}].[InterviewStandard] ADD CONSTRAINT [DF___mj_BizAppsCredentialingCaliber_InterviewStandard___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to insert 14 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3038e1bb-e3c8-41f5-8a2d-521a8935613c' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = 'ID')) BEGIN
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
            '3038e1bb-e3c8-41f5-8a2d-521a8935613c',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fb3531dc-5c7f-47c5-be35-5398b88f4815' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = 'ApplicationID')) BEGIN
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
            'fb3531dc-5c7f-47c5-be35-5398b88f4815',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
            'ApplicationID',
            'Application ID',
            'The Credentialing application invited (MJ_BizApps_Credentialing: Applications.ID; a loose reference). Also the Caliber subject ID of the invite.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '65509038-37fa-419f-a87d-bffd67d74a3e' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = 'StandardID')) BEGIN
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
            '65509038-37fa-419f-a87d-bffd67d74a3e',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
            'StandardID',
            'Standard ID',
            'The Assessment standard the interview result is recorded on (MJ_BizApps_Credentialing: Standards.ID; a loose reference).',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '24b178cc-9946-4041-80f5-ca81cab06415' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = 'InviteScopeID')) BEGIN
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
            '24b178cc-9946-4041-80f5-ca81cab06415',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
            'InviteScopeID',
            'Invite Scope ID',
            'The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference). The review driver finds this row from the session''s scope.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c430fbd1-cf8b-44f8-8711-92804da73244' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = 'CaliberStepID')) BEGIN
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
            'c430fbd1-cf8b-44f8-8711-92804da73244',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
            'CaliberStepID',
            'Caliber Step ID',
            'The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference).',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '39db3299-e798-4d2e-96d7-4b8b4be398b6' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = 'SentAt')) BEGIN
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
            '39db3299-e798-4d2e-96d7-4b8b4be398b6',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
            'SentAt',
            'Sent At',
            'When the invitation was mailed.',
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'sysdatetimeoffset()',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd4bcc5d5-2aa2-4019-b79a-de0e39fc51e9' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = '__mj_CreatedAt')) BEGIN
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
            'd4bcc5d5-2aa2-4019-b79a-de0e39fc51e9',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7517c3dd-47c7-4aac-a1a6-77174e931b89' OR (EntityID = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '7517c3dd-47c7-4aac-a1a6-77174e931b89',
            'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd32c4292-2185-4aac-8c3c-470cdc775d9d' OR (EntityID = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND Name = 'ID')) BEGIN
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
            'd32c4292-2185-4aac-8c3c-470cdc775d9d',
            'E2D25438-FABB-4BA6-B916-CF9E46364F70', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5ac17f8d-ea53-4ebc-836e-94ef6cb051fe' OR (EntityID = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND Name = 'StandardID')) BEGIN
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
            '5ac17f8d-ea53-4ebc-836e-94ef6cb051fe',
            'E2D25438-FABB-4BA6-B916-CF9E46364F70', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70'),
            'StandardID',
            'Standard ID',
            'The Credentialing Assessment standard (MJ_BizApps_Credentialing: Standards.ID; a loose reference, not a foreign key).',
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
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '438883f9-0da5-443a-954d-d84b67f2db9a' OR (EntityID = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND Name = 'CaliberStepID')) BEGIN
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
            '438883f9-0da5-443a-954d-d84b67f2db9a',
            'E2D25438-FABB-4BA6-B916-CF9E46364F70', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70'),
            'CaliberStepID',
            'Caliber Step ID',
            'The Caliber Step whose interview the applicant is invited to (Caliber: Steps.ID; a loose reference, not a foreign key). The Step selects the Credentialing review driver in its DriverOverrides.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '574db63b-421e-47a3-83ee-4e3de7816b60' OR (EntityID = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND Name = 'InviteTTLHours')) BEGIN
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
            '574db63b-421e-47a3-83ee-4e3de7816b60',
            'E2D25438-FABB-4BA6-B916-CF9E46364F70', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70'),
            'InviteTTLHours',
            'Invite TTL Hours',
            'Lifetime of the invite in hours, or NULL to use the Caliber Step''s own invite lifetime.',
            'int',
            4,
            10,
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b21a363a-70c4-4976-888e-e5559ef83703' OR (EntityID = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND Name = '__mj_CreatedAt')) BEGIN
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
            'b21a363a-70c4-4976-888e-e5559ef83703',
            'E2D25438-FABB-4BA6-B916-CF9E46364F70', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70'),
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '602d56da-9918-441a-a871-61514726e0a2' OR (EntityID = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '602d56da-9918-441a-a871-61514726e0a2',
            'E2D25438-FABB-4BA6-B916-CF9E46364F70', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70'),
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
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to sync entity unique keys (1 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('185553fb-65e5-44b7-98c9-f0f3d8d9e10d', 'E2D25438-FABB-4BA6-B916-CF9E46364F70', 'UQ_InterviewStandard_StandardID', 'StandardID', NULL);

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @IncludedSchemaNames='${flyway:defaultSchema}';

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
                 AND e.[SchemaName] NOT IN ('sys','staging','dbo','${mjSchema}','__mj_BizAppsCommon','__mj_BizAppsTasks','__mj_BizAppsCommittees','__mj_BizAppsCollaboration','__mj_BizAppsForms','__mj_BizAppsCredentialing','__mj_BizAppsVoting','__mj_BizAppsCaliber')
              AND NOT EXISTS (
               SELECT 1 FROM [${mjSchema}].[EntityField] f2
               WHERE f2.[EntityID] = e.[ID]
                 AND f2.[IncludeInUserSearchAPI] = 1
            )
         );

/* SQL text to sync schema info from database schemas */
EXEC [${mjSchema}].[spUpdateSchemaInfoFromDatabase] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @IncludedSchemaNames='${flyway:defaultSchema}';

/* Index for Foreign Keys for InterviewInvite */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Invites
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

/* Base View SQL for Credentialing Caliber: Interview Invites */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Invites
-- Item: vwInterviewInvites
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      Credentialing Caliber: Interview Invites
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  InterviewInvite
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwInterviewInvites]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwInterviewInvites];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwInterviewInvites]
AS
SELECT
    i.*
FROM
    [${flyway:defaultSchema}].[InterviewInvite] AS i
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwInterviewInvites] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for Credentialing Caliber: Interview Invites */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Invites
-- Item: Permissions for vwInterviewInvites
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwInterviewInvites] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for Credentialing Caliber: Interview Invites */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Invites
-- Item: spCreateInterviewInvite
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR InterviewInvite
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateInterviewInvite]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateInterviewInvite];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateInterviewInvite]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @StandardID uniqueidentifier,
    @InviteScopeID uniqueidentifier,
    @CaliberStepID uniqueidentifier,
    @SentAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[InterviewInvite]
            (
                [ID],
                [ApplicationID],
                [StandardID],
                [InviteScopeID],
                [CaliberStepID],
                [SentAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @StandardID,
                @InviteScopeID,
                @CaliberStepID,
                ISNULL(@SentAt, sysdatetimeoffset())
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[InterviewInvite]
            (
                [ApplicationID],
                [StandardID],
                [InviteScopeID],
                [CaliberStepID],
                [SentAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @StandardID,
                @InviteScopeID,
                @CaliberStepID,
                ISNULL(@SentAt, sysdatetimeoffset())
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwInterviewInvites] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateInterviewInvite] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for Credentialing Caliber: Interview Invites */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateInterviewInvite] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for Credentialing Caliber: Interview Invites */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Invites
-- Item: spUpdateInterviewInvite
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR InterviewInvite
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateInterviewInvite]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateInterviewInvite];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateInterviewInvite]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL,
    @InviteScopeID uniqueidentifier = NULL,
    @CaliberStepID uniqueidentifier = NULL,
    @SentAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[InterviewInvite]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [InviteScopeID] = ISNULL(@InviteScopeID, [InviteScopeID]),
        [CaliberStepID] = ISNULL(@CaliberStepID, [CaliberStepID]),
        [SentAt] = ISNULL(@SentAt, [SentAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwInterviewInvites] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwInterviewInvites]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateInterviewInvite] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the InterviewInvite table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateInterviewInvite]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateInterviewInvite];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateInterviewInvite
ON [${flyway:defaultSchema}].[InterviewInvite]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[InterviewInvite]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[InterviewInvite] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for Credentialing Caliber: Interview Invites */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateInterviewInvite] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for Credentialing Caliber: Interview Invites */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Invites
-- Item: spDeleteInterviewInvite
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR InterviewInvite
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteInterviewInvite]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteInterviewInvite];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteInterviewInvite]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[InterviewInvite]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteInterviewInvite] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for Credentialing Caliber: Interview Invites */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteInterviewInvite] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for InterviewStandard */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Standards
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

/* Base View SQL for Credentialing Caliber: Interview Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Standards
-- Item: vwInterviewStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      Credentialing Caliber: Interview Standards
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  InterviewStandard
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwInterviewStandards]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwInterviewStandards];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwInterviewStandards]
AS
SELECT
    i.*
FROM
    [${flyway:defaultSchema}].[InterviewStandard] AS i
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwInterviewStandards] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for Credentialing Caliber: Interview Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Standards
-- Item: Permissions for vwInterviewStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwInterviewStandards] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for Credentialing Caliber: Interview Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Standards
-- Item: spCreateInterviewStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR InterviewStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateInterviewStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateInterviewStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateInterviewStandard]
    @ID uniqueidentifier = NULL,
    @StandardID uniqueidentifier,
    @CaliberStepID uniqueidentifier,
    @InviteTTLHours_Clear bit = 0,
    @InviteTTLHours int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[InterviewStandard]
            (
                [ID],
                [StandardID],
                [CaliberStepID],
                [InviteTTLHours]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @StandardID,
                @CaliberStepID,
                CASE WHEN @InviteTTLHours_Clear = 1 THEN NULL ELSE ISNULL(@InviteTTLHours, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[InterviewStandard]
            (
                [StandardID],
                [CaliberStepID],
                [InviteTTLHours]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @StandardID,
                @CaliberStepID,
                CASE WHEN @InviteTTLHours_Clear = 1 THEN NULL ELSE ISNULL(@InviteTTLHours, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwInterviewStandards] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateInterviewStandard] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for Credentialing Caliber: Interview Standards */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateInterviewStandard] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for Credentialing Caliber: Interview Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Standards
-- Item: spUpdateInterviewStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR InterviewStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateInterviewStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateInterviewStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateInterviewStandard]
    @ID uniqueidentifier,
    @StandardID uniqueidentifier = NULL,
    @CaliberStepID uniqueidentifier = NULL,
    @InviteTTLHours_Clear bit = 0,
    @InviteTTLHours int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[InterviewStandard]
    SET
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [CaliberStepID] = ISNULL(@CaliberStepID, [CaliberStepID]),
        [InviteTTLHours] = CASE WHEN @InviteTTLHours_Clear = 1 THEN NULL ELSE ISNULL(@InviteTTLHours, [InviteTTLHours]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwInterviewStandards] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwInterviewStandards]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateInterviewStandard] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the InterviewStandard table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateInterviewStandard]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateInterviewStandard];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateInterviewStandard
ON [${flyway:defaultSchema}].[InterviewStandard]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[InterviewStandard]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[InterviewStandard] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for Credentialing Caliber: Interview Standards */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateInterviewStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for Credentialing Caliber: Interview Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: Credentialing Caliber: Interview Standards
-- Item: spDeleteInterviewStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR InterviewStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteInterviewStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteInterviewStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteInterviewStandard]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[InterviewStandard]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteInterviewStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for Credentialing Caliber: Interview Standards */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteInterviewStandard] TO [cdp_Developer], [cdp_Integration];

/* SQL text to delete unneeded entity fields */
EXEC [${mjSchema}].[spDeleteUnneededEntityFields] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to update existing entity fields from schema (2 scoped entities) */
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @EntityIDs='E2D25438-FABB-4BA6-B916-CF9E46364F70,C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms,__mj_BizAppsCredentialing,__mj_BizAppsVoting,__mj_BizAppsCaliber', @IncludedSchemaNames='${flyway:defaultSchema}';

/* Set field properties for entity */

               UPDATE [${mjSchema}].[EntityField]
               SET DefaultInView = 1
               WHERE ID = '3038E1BB-E3C8-41F5-8A2D-521A8935613C'
               AND AutoUpdateDefaultInView = 1;

               UPDATE [${mjSchema}].[EntityField]
               SET DefaultInView = 1
               WHERE ID = '39DB3299-E798-4D2E-96D7-4B8B4BE398B6'
               AND AutoUpdateDefaultInView = 1;

/* Set categories for 8 fields */

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.ID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '3038E1BB-E3C8-41F5-8A2D-521A8935613C';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.ApplicationID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Details',
   GeneratedFormSection = 'Category',
   DisplayName = 'Application'
WHERE 
   ID = 'FB3531DC-5C7F-47C5-BE35-5398B88F4815';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.StandardID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Details',
   GeneratedFormSection = 'Category',
   DisplayName = 'Standard'
WHERE 
   ID = '65509038-37FA-419F-A87D-BFFD67D74A3E';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.InviteScopeID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Details',
   GeneratedFormSection = 'Category',
   DisplayName = 'Invite Scope'
WHERE 
   ID = '24B178CC-9946-4041-80F5-CA81CAB06415';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.CaliberStepID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Details',
   GeneratedFormSection = 'Category',
   DisplayName = 'Caliber Step'
WHERE 
   ID = 'C430FBD1-CF8B-44F8-8711-92804DA73244';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.SentAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Details',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '39DB3299-E798-4D2E-96D7-4B8B4BE398B6';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.__mj_CreatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'D4BCC5D5-2AA2-4019-B79A-DE0E39FC51E9';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.__mj_UpdatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '7517C3DD-47C7-4AAC-A1A6-77174E931B89';

/* Set entity icon to fa fa-envelope-open-text */

               UPDATE [${mjSchema}].[Entity]
               SET [Icon] = 'fa fa-envelope-open-text', [__mj_UpdatedAt] = GETUTCDATE()
               WHERE [ID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5';

/* Insert FieldCategoryInfo setting for entity */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND [Name] = 'FieldCategoryInfo'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('30438c94-e646-5da6-b7f6-f42e0a568203', 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', 'FieldCategoryInfo', '{
  "Interview Details": {
    "description": "Details regarding the interview invitation, standard, and scope references",
    "icon": "fa fa-envelope"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  }
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Insert FieldCategoryIcons setting (legacy) */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5' AND [Name] = 'FieldCategoryIcons'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('5d75497c-81bc-5bde-8049-a85d323b8b26', 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5', 'FieldCategoryIcons', '{
  "Interview Details": "fa fa-envelope",
  "System Metadata": "fa fa-cog"
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Set DefaultForNewUser=false for NEW entity (category: supporting, confidence: high) */

         UPDATE [${mjSchema}].[ApplicationEntity]
         SET [DefaultForNewUser] = 0, [__mj_UpdatedAt] = GETUTCDATE()
         WHERE [EntityID] = 'C88777BD-3E3E-4213-BFB6-2EB9F0DC45F5';

/* Set categories for 6 fields */

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.ID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'D32C4292-2185-4AAC-8C3C-470CDC775D9D';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.StandardID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Mapping Configuration',
   GeneratedFormSection = 'Category',
   DisplayName = 'Standard'
WHERE 
   ID = '5AC17F8D-EA53-4EBC-836E-94EF6CB051FE';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.CaliberStepID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Mapping Configuration',
   GeneratedFormSection = 'Category',
   DisplayName = 'Caliber Step'
WHERE 
   ID = '438883F9-0DA5-443A-954D-D84B67F2DB9A';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.InviteTTLHours 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Mapping Configuration',
   GeneratedFormSection = 'Category',
   DisplayName = 'Invite TTL (Hours)'
WHERE 
   ID = '574DB63B-421E-47A3-83EE-4E3DE7816B60';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.__mj_CreatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'B21A363A-70C4-4976-888E-E5559EF83703';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.__mj_UpdatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '602D56DA-9918-441A-A871-61514726E0A2';

/* Set entity icon to fa fa-tasks */

               UPDATE [${mjSchema}].[Entity]
               SET [Icon] = 'fa fa-tasks', [__mj_UpdatedAt] = GETUTCDATE()
               WHERE [ID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70';

/* Insert FieldCategoryInfo setting for entity */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND [Name] = 'FieldCategoryInfo'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('d4c3ee34-5164-59e6-b111-a86b7b1a9ff8', 'E2D25438-FABB-4BA6-B916-CF9E46364F70', 'FieldCategoryInfo', '{
  "Mapping Configuration": {
    "description": "Links credentialing assessment standards to interview steps and configures invite parameters",
    "icon": "fa fa-link"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  }
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Insert FieldCategoryIcons setting (legacy) */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70' AND [Name] = 'FieldCategoryIcons'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('79abdded-32fa-568f-a618-dd65ebcb2f00', 'E2D25438-FABB-4BA6-B916-CF9E46364F70', 'FieldCategoryIcons', '{
  "Mapping Configuration": "fa fa-link",
  "System Metadata": "fa fa-cog"
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Set DefaultForNewUser=false for NEW entity (category: supporting, confidence: high) */

         UPDATE [${mjSchema}].[ApplicationEntity]
         SET [DefaultForNewUser] = 0, [__mj_UpdatedAt] = GETUTCDATE()
         WHERE [EntityID] = 'E2D25438-FABB-4BA6-B916-CF9E46364F70';

/* Generated Validation Functions for Credentialing Caliber: Interview Standards */
-- CHECK constraint for Credentialing Caliber: Interview Standards: Field: InviteTTLHours was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'DF238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = '574DB63B-421E-47A3-83EE-4E3DE7816B60'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('72471c95-ed60-4278-925f-23456517ff12', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([InviteTTLHours] IS NULL OR [InviteTTLHours]>(0))', 'public ValidateInviteTTLHoursPositive(result: ValidationResult) {
	if (this.InviteTTLHours != null && this.InviteTTLHours <= 0) {
		result.Errors.push(new ValidationErrorInfo(
			"InviteTTLHours",
			"Invite TTL hours must be greater than 0.",
			this.InviteTTLHours,
			ValidationErrorType.Failure
		));
	}
}', 'Invite TTL hours must be greater than zero when provided.', 'ValidateInviteTTLHoursPositive', 'DF238F34-2837-EF11-86D4-6045BDEE16E6', '574DB63B-421E-47A3-83EE-4E3DE7816B60')
   END;

