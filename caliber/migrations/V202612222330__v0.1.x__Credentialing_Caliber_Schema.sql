-- ============================================================
-- BizApps Credentialing Caliber: add-on schema (v0.1.x)
--
-- InterviewStandard maps a Credentialing Assessment standard to the Caliber Step whose interview
-- satisfies it. InterviewInvite records which Caliber invite scope was sent for which standard of
-- which application, so a Caliber review decision can be recorded on the right standard. The invite
-- token is never stored here (nor anywhere in Credentialing): only the scope's ID.
--
-- An invitation is recorded before it is minted and mailed: a run inserts a pending row per standard (InviteScopeID and
-- SentAt NULL) under the application's lock, then mints, mails and marks the row sent. A standard with any row is not
-- invited again; UQ_InterviewInvite_ApplicationID_StandardID makes that hold even without the lock.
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
    [InviteScopeID] UNIQUEIDENTIFIER NULL,
    [CaliberStepID] UNIQUEIDENTIFIER NOT NULL,
    [SentAt] DATETIMEOFFSET NULL,
    CONSTRAINT [UQ_InterviewInvite_ApplicationID_StandardID] UNIQUE ([ApplicationID], [StandardID]),
    CONSTRAINT [CK_InterviewInvite_Sent] CHECK (([SentAt] IS NULL AND [InviteScopeID] IS NULL) OR ([SentAt] IS NOT NULL AND [InviteScopeID] IS NOT NULL))
);
GO

-- Lookup by a loose reference (not a foreign key, so CodeGen creates no index for it).
CREATE INDEX [IX_InterviewInvite_InviteScopeID] ON ${flyway:defaultSchema}.[InterviewInvite] ([InviteScopeID], [SentAt] DESC);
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
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'One Caliber interview invitation for one assessment standard of one application: pending (InviteScopeID and SentAt NULL) while it is minted and mailed, then sent. Holds the invite scope, never the invite token. At most one per application and standard.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Credentialing application invited (MJ_BizApps_Credentialing: Applications.ID; a loose reference). Also the Caliber subject ID of the invite.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Assessment standard the interview result is recorded on (MJ_BizApps_Credentialing: Standards.ID; a loose reference).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'StandardID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference), or NULL while the invitation is pending. The review driver finds this row from the session''s scope.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'InviteScopeID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'CaliberStepID';
GO
EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When the invitation was mailed, or NULL while it is pending (recorded, not yet minted and mailed).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'InterviewInvite', @level2type = N'COLUMN', @level2name = N'SentAt';
GO






















































/* ============================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   Generated by MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialingCaliber']).
   Never edit by hand: if the DDL above changes, re-run `mj codegen` and replace this whole section.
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
         'b47c1a30-d914-4e19-82ba-d4b272f501c1',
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
              SELECT CAST('b47c1a30-d914-4e19-82ba-d4b272f501c1' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('b47c1a30-d914-4e19-82ba-d4b272f501c1' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity Credentialing Caliber: Interview Standards for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('b47c1a30-d914-4e19-82ba-d4b272f501c1' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('b47c1a30-d914-4e19-82ba-d4b272f501c1' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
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
         'ac3f52f5-4739-4033-92c7-010216d2897d',
         'Credentialing Caliber: Interview Invites',
         'Interview Invites',
         'One Caliber interview invitation for one assessment standard of one application: pending (InviteScopeID and SentAt NULL) while it is minted and mailed, then sent. Holds the invite scope, never the invite token. At most one per application and standard.',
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
              SELECT CAST('ac3f52f5-4739-4033-92c7-010216d2897d' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('ac3f52f5-4739-4033-92c7-010216d2897d' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity Credentialing Caliber: Interview Invites for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('ac3f52f5-4739-4033-92c7-010216d2897d' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('ac3f52f5-4739-4033-92c7-010216d2897d' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a9886107-ee2a-4eb7-9c06-f2c12a4dc297' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = 'ID')) BEGIN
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
            'a9886107-ee2a-4eb7-9c06-f2c12a4dc297',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a18b6148-5a62-4f93-9d58-0abb49a063d3' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = 'ApplicationID')) BEGIN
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
            'a18b6148-5a62-4f93-9d58-0abb49a063d3',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '6ce35490-2742-4cd0-b082-ff87eeae4c19' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = 'StandardID')) BEGIN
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
            '6ce35490-2742-4cd0-b082-ff87eeae4c19',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a944d08e-6832-409b-9c74-de64c8579ec4' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = 'InviteScopeID')) BEGIN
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
            'a944d08e-6832-409b-9c74-de64c8579ec4',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
            'InviteScopeID',
            'Invite Scope ID',
            'The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference), or NULL while the invitation is pending. The review driver finds this row from the session''s scope.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '64655ade-86a2-46c4-841f-ab4e092db1a0' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = 'CaliberStepID')) BEGIN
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
            '64655ade-86a2-46c4-841f-ab4e092db1a0',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9e7e9320-cfdf-4a66-97b0-7428b093039b' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = 'SentAt')) BEGIN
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
            '9e7e9320-cfdf-4a66-97b0-7428b093039b',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
            'SentAt',
            'Sent At',
            'When the invitation was mailed, or NULL while it is pending (recorded, not yet minted and mailed).',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4cc285a9-deac-48a0-a2fc-c6e274dd84cc' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = '__mj_CreatedAt')) BEGIN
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
            '4cc285a9-deac-48a0-a2fc-c6e274dd84cc',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '569886ca-500d-45f1-938f-df057c08c7de' OR (EntityID = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '569886ca-500d-45f1-938f-df057c08c7de',
            'AC3F52F5-4739-4033-92C7-010216D2897D', -- Entity: Credentialing Caliber: Interview Invites
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2cb8aa7e-7530-45ad-a7ed-b5a959c5c7a8' OR (EntityID = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND Name = 'ID')) BEGIN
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
            '2cb8aa7e-7530-45ad-a7ed-b5a959c5c7a8',
            'B47C1A30-D914-4E19-82BA-D4B272F501C1', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '63298f01-9e87-4681-af06-feb0dc9b55b7' OR (EntityID = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND Name = 'StandardID')) BEGIN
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
            '63298f01-9e87-4681-af06-feb0dc9b55b7',
            'B47C1A30-D914-4E19-82BA-D4B272F501C1', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '692de099-7cef-4300-8ddf-45697b0dd155' OR (EntityID = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND Name = 'CaliberStepID')) BEGIN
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
            '692de099-7cef-4300-8ddf-45697b0dd155',
            'B47C1A30-D914-4E19-82BA-D4B272F501C1', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '65f9bd05-3d10-4680-bc91-10c1a392ce6e' OR (EntityID = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND Name = 'InviteTTLHours')) BEGIN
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
            '65f9bd05-3d10-4680-bc91-10c1a392ce6e',
            'B47C1A30-D914-4E19-82BA-D4B272F501C1', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'bdb47db7-91df-48dc-8b70-aca685c543c8' OR (EntityID = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND Name = '__mj_CreatedAt')) BEGIN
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
            'bdb47db7-91df-48dc-8b70-aca685c543c8',
            'B47C1A30-D914-4E19-82BA-D4B272F501C1', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '865ada25-aed6-4288-a959-6fc1fc1c9823' OR (EntityID = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '865ada25-aed6-4288-a959-6fc1fc1c9823',
            'B47C1A30-D914-4E19-82BA-D4B272F501C1', -- Entity: Credentialing Caliber: Interview Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1'),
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

/* SQL text to sync entity unique keys (2 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('07167d67-fb3f-4daa-9f80-6bf959ffe0b9', 'AC3F52F5-4739-4033-92C7-010216D2897D', 'UQ_InterviewInvite_ApplicationID_StandardID', 'ApplicationID,StandardID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('44758952-ee43-44c8-bc96-f1be859f5458', 'B47C1A30-D914-4E19-82BA-D4B272F501C1', 'UQ_InterviewStandard_StandardID', 'StandardID', NULL);

/* SQL text to sync entity indexes (5 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '2f0eb179-c52d-464b-9b13-955d9e3b8c4b', 'AC3F52F5-4739-4033-92C7-010216D2897D', 'IX_InterviewInvite_InviteScopeID', 'BTree', 'NONCLUSTERED', 0, 0, 0, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND existing.[Name] = 'IX_InterviewInvite_InviteScopeID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'c334dcdd-1ca8-4f93-a8e4-1485947008ce', ei.[ID], 'A944D08E-6832-409B-9C74-DE64C8579EC4', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND ei.[Name] = 'IX_InterviewInvite_InviteScopeID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'bcba2b28-561c-4f64-b08f-86df424e9f1c', ei.[ID], '9E7E9320-CFDF-4A66-97B0-7428B093039B', NULL, 2, 'Key', 'DESC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND ei.[Name] = 'IX_InterviewInvite_InviteScopeID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 2);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT 'd2827f20-9af7-4653-9aa1-2d12e94999e4', 'AC3F52F5-4739-4033-92C7-010216D2897D', 'PK_InterviewInvite', 'BTree', 'CLUSTERED', 1, 1, 1, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND existing.[Name] = 'PK_InterviewInvite');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '0839c744-22db-44b8-bd2f-befb3513d340', ei.[ID], 'A9886107-EE2A-4EB7-9C06-F2C12A4DC297', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND ei.[Name] = 'PK_InterviewInvite' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '543f8576-378c-4db0-a745-1dff9be68196', 'AC3F52F5-4739-4033-92C7-010216D2897D', 'UQ_InterviewInvite_ApplicationID_StandardID', 'BTree', 'NONCLUSTERED', 1, 0, 0, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND existing.[Name] = 'UQ_InterviewInvite_ApplicationID_StandardID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'e522dbcd-1712-4350-ae5a-5dca3385ff87', ei.[ID], 'A18B6148-5A62-4F93-9D58-0ABB49A063D3', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND ei.[Name] = 'UQ_InterviewInvite_ApplicationID_StandardID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '27fd75ed-4aea-49d6-b6f9-13adfe57167e', ei.[ID], '6CE35490-2742-4CD0-B082-FF87EEAE4C19', NULL, 2, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND ei.[Name] = 'UQ_InterviewInvite_ApplicationID_StandardID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 2);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '1741e6c4-d169-4c75-8372-373d7bffa316', 'B47C1A30-D914-4E19-82BA-D4B272F501C1', 'PK_InterviewStandard', 'BTree', 'CLUSTERED', 1, 1, 1, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND existing.[Name] = 'PK_InterviewStandard');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT '9e2c5ba0-2649-414c-9167-28ccf9540700', ei.[ID], '2CB8AA7E-7530-45AD-A7ED-B5A959C5C7A8', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND ei.[Name] = 'PK_InterviewStandard' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);
INSERT INTO [${mjSchema}].[EntityIndex] ([ID], [EntityID], [Name], [IndexType], [NativeType], [IsUnique], [IsPrimaryKey], [IsClustered], [FilterDefinition], [HasExpressions], [Source], [Status], [Description]) SELECT '52aa05a7-3b17-4246-859e-5adf7886c5a9', 'B47C1A30-D914-4E19-82BA-D4B272F501C1', 'UQ_InterviewStandard_StandardID', 'BTree', 'NONCLUSTERED', 1, 0, 0, NULL, 0, 'Database', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndex] existing WHERE existing.[EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND existing.[Name] = 'UQ_InterviewStandard_StandardID');
INSERT INTO [${mjSchema}].[EntityIndexField] ([ID], [EntityIndexID], [EntityFieldID], [Expression], [Sequence], [Role], [SortDirection]) SELECT 'f909262b-da55-4297-9228-40d2d55d1d70', ei.[ID], '63298F01-9E87-4681-AF06-FEB0DC9B55B7', NULL, 1, 'Key', 'ASC' FROM [${mjSchema}].[EntityIndex] ei WHERE ei.[EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND ei.[Name] = 'UQ_InterviewStandard_StandardID' AND ei.[Status] = 'Active' AND NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityIndexField] existingField WHERE existingField.[EntityIndexID] = ei.[ID] AND existingField.[Sequence] = 1);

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
    @InviteScopeID_Clear bit = 0,
    @InviteScopeID uniqueidentifier = NULL,
    @CaliberStepID uniqueidentifier,
    @SentAt_Clear bit = 0,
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
                CASE WHEN @InviteScopeID_Clear = 1 THEN NULL ELSE ISNULL(@InviteScopeID, NULL) END,
                @CaliberStepID,
                CASE WHEN @SentAt_Clear = 1 THEN NULL ELSE ISNULL(@SentAt, NULL) END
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
                CASE WHEN @InviteScopeID_Clear = 1 THEN NULL ELSE ISNULL(@InviteScopeID, NULL) END,
                @CaliberStepID,
                CASE WHEN @SentAt_Clear = 1 THEN NULL ELSE ISNULL(@SentAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    DECLARE @__mj_InsertedID UNIQUEIDENTIFIER = (SELECT TOP (1) [ID] FROM @InsertedRow);
    SELECT * FROM [${flyway:defaultSchema}].[vwInterviewInvites] WHERE [ID] = @__mj_InsertedID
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
    @InviteScopeID_Clear bit = 0,
    @InviteScopeID uniqueidentifier = NULL,
    @CaliberStepID uniqueidentifier = NULL,
    @SentAt_Clear bit = 0,
    @SentAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[InterviewInvite]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [InviteScopeID] = CASE WHEN @InviteScopeID_Clear = 1 THEN NULL ELSE ISNULL(@InviteScopeID, [InviteScopeID]) END,
        [CaliberStepID] = ISNULL(@CaliberStepID, [CaliberStepID]),
        [SentAt] = CASE WHEN @SentAt_Clear = 1 THEN NULL ELSE ISNULL(@SentAt, [SentAt]) END,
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
    DECLARE @__mj_InsertedID UNIQUEIDENTIFIER = (SELECT TOP (1) [ID] FROM @InsertedRow);
    SELECT * FROM [${flyway:defaultSchema}].[vwInterviewStandards] WHERE [ID] = @__mj_InsertedID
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

/* Set field properties for entity */

               UPDATE [${mjSchema}].[EntityField]
               SET DefaultInView = 1
               WHERE ID = 'A9886107-EE2A-4EB7-9C06-F2C12A4DC297'
               AND AutoUpdateDefaultInView = 1;

               UPDATE [${mjSchema}].[EntityField]
               SET DefaultInView = 1
               WHERE ID = '9E7E9320-CFDF-4A66-97B0-7428B093039B'
               AND AutoUpdateDefaultInView = 1;

/* Set categories for 6 fields */

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.ID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '2CB8AA7E-7530-45AD-A7ED-B5A959C5C7A8';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.StandardID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Mapping Configuration',
   GeneratedFormSection = 'Category',
   DisplayName = 'Standard'
WHERE 
   ID = '63298F01-9E87-4681-AF06-FEB0DC9B55B7';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.CaliberStepID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Mapping Configuration',
   GeneratedFormSection = 'Category',
   DisplayName = 'Caliber Step'
WHERE 
   ID = '692DE099-7CEF-4300-8DDF-45697B0DD155';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.InviteTTLHours 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Mapping Configuration',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '65F9BD05-3D10-4680-BC91-10C1A392CE6E';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.__mj_CreatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'BDB47DB7-91DF-48DC-8B70-ACA685C543C8';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Standards.__mj_UpdatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '865ADA25-AED6-4288-A959-6FC1FC1C9823';

/* Set entity icon to fa fa-tasks */

               UPDATE [${mjSchema}].[Entity]
               SET [Icon] = 'fa fa-tasks', [__mj_UpdatedAt] = GETUTCDATE()
               WHERE [ID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1';

/* Insert FieldCategoryInfo setting for entity */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND [Name] = 'FieldCategoryInfo'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('5a86844e-abc5-5489-838b-7d6146cc9b8b', 'B47C1A30-D914-4E19-82BA-D4B272F501C1', 'FieldCategoryInfo', '{
  "Mapping Configuration": {
    "description": "Configuration mapping credentialing standards to interview steps and settings",
    "icon": "fa fa-sliders-h"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  }
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Insert FieldCategoryIcons setting (legacy) */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1' AND [Name] = 'FieldCategoryIcons'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('7258485f-9f12-59f7-8c9a-6c814fc34c24', 'B47C1A30-D914-4E19-82BA-D4B272F501C1', 'FieldCategoryIcons', '{
  "Mapping Configuration": "fa fa-sliders-h",
  "System Metadata": "fa fa-cog"
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Set DefaultForNewUser=false for NEW entity (category: supporting, confidence: high) */

         UPDATE [${mjSchema}].[ApplicationEntity]
         SET [DefaultForNewUser] = 0, [__mj_UpdatedAt] = GETUTCDATE()
         WHERE [EntityID] = 'B47C1A30-D914-4E19-82BA-D4B272F501C1';

/* Set categories for 8 fields */

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.ID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'A9886107-EE2A-4EB7-9C06-F2C12A4DC297';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.ApplicationID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Context',
   GeneratedFormSection = 'Category',
   DisplayName = 'Application'
WHERE 
   ID = 'A18B6148-5A62-4F93-9D58-0ABB49A063D3';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.StandardID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Context',
   GeneratedFormSection = 'Category',
   DisplayName = 'Standard'
WHERE 
   ID = '6CE35490-2742-4CD0-B082-FF87EEAE4C19';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.InviteScopeID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Invitation Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Invite Scope'
WHERE 
   ID = 'A944D08E-6832-409B-9C74-DE64C8579EC4';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.CaliberStepID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Interview Context',
   GeneratedFormSection = 'Category',
   DisplayName = 'Caliber Step'
WHERE 
   ID = '64655ADE-86A2-46C4-841F-AB4E092DB1A0';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.SentAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Invitation Tracking',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '9E7E9320-CFDF-4A66-97B0-7428B093039B';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.__mj_CreatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '4CC285A9-DEAC-48A0-A2FC-C6E274DD84CC';

-- UPDATE Entity Field Category Info Credentialing Caliber: Interview Invites.__mj_UpdatedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'System Metadata',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '569886CA-500D-45F1-938F-DF057C08C7DE';

/* Set entity icon to fa fa-envelope-open-text */

               UPDATE [${mjSchema}].[Entity]
               SET [Icon] = 'fa fa-envelope-open-text', [__mj_UpdatedAt] = GETUTCDATE()
               WHERE [ID] = 'AC3F52F5-4739-4033-92C7-010216D2897D';

/* Insert FieldCategoryInfo setting for entity */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND [Name] = 'FieldCategoryInfo'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('11e34561-f775-5d84-a777-65d00906882c', 'AC3F52F5-4739-4033-92C7-010216D2897D', 'FieldCategoryInfo', '{
  "Interview Context": {
    "description": "Core context associating the invite with applications, standards, and steps",
    "icon": "fa fa-clipboard-list"
  },
  "Invitation Tracking": {
    "description": "Tracking details regarding scopes, minting status, and delivery timestamps",
    "icon": "fa fa-paper-plane"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  }
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Insert FieldCategoryIcons setting (legacy) */
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntitySetting] WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND [Name] = 'FieldCategoryIcons'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntitySetting] ([ID], [EntityID], [Name], [Value], [__mj_CreatedAt], [__mj_UpdatedAt])
               VALUES ('46b6f14f-c95c-509d-af6d-844e5aadb2a3', 'AC3F52F5-4739-4033-92C7-010216D2897D', 'FieldCategoryIcons', '{
  "Interview Context": "fa fa-clipboard-list",
  "Invitation Tracking": "fa fa-paper-plane",
  "System Metadata": "fa fa-cog"
}', GETUTCDATE(), GETUTCDATE())
   END;

/* Set DefaultForNewUser=false for NEW entity (category: supporting, confidence: high) */

         UPDATE [${mjSchema}].[ApplicationEntity]
         SET [DefaultForNewUser] = 0, [__mj_UpdatedAt] = GETUTCDATE()
         WHERE [EntityID] = 'AC3F52F5-4739-4033-92C7-010216D2897D';

/* Generated Validation Functions for Credentialing Caliber: Interview Invites */
-- CHECK constraint for Credentialing Caliber: Interview Invites @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'AC3F52F5-4739-4033-92C7-010216D2897D' AND [Name] = 'ValidateSentAtAndInviteScopeIDPresence'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('dffb1dc6-c921-4d7e-aeb9-c37d4cc96920', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '18A12ED9-DABD-4432-85DC-08FEFD58B917', GETUTCDATE(), 'TypeScript', 'Approved', '([SentAt] IS NULL AND [InviteScopeID] IS NULL OR [SentAt] IS NOT NULL AND [InviteScopeID] IS NOT NULL)', 'public ValidateSentAtAndInviteScopeIDPresence(result: ValidationResult) {
	const hasSentAt = this.SentAt != null;
	const hasInviteScope = this.InviteScopeID != null;
	if (hasSentAt !== hasInviteScope) {
		result.Errors.push(new ValidationErrorInfo(
			"SentAt",
			"SentAt and InviteScopeID must either both be provided or both be empty.",
			this.SentAt,
			ValidationErrorType.Failure
		));
	}
}', 'SentAt and InviteScopeID must either both be provided or both be empty, ensuring that a sent timestamp is always paired with an invite scope', 'ValidateSentAtAndInviteScopeIDPresence', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'AC3F52F5-4739-4033-92C7-010216D2897D')
   END;

/* Generated Validation Functions for Credentialing Caliber: Interview Standards */
-- CHECK constraint for Credentialing Caliber: Interview Standards: Field: InviteTTLHours was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'DF238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = '65F9BD05-3D10-4680-BC91-10C1A392CE6E'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('0e4a86fe-36c2-4f65-866a-03d1c24f60c9', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '18A12ED9-DABD-4432-85DC-08FEFD58B917', GETUTCDATE(), 'TypeScript', 'Approved', '([InviteTTLHours] IS NULL OR [InviteTTLHours]>(0))', 'public ValidateInviteTTLHoursPositive(result: ValidationResult) {
	if (this.InviteTTLHours != null && this.InviteTTLHours <= 0) {
		result.Errors.push(new ValidationErrorInfo(
			"InviteTTLHours",
			"Invite TTL hours must be greater than 0.",
			this.InviteTTLHours,
			ValidationErrorType.Failure
		));
	}
}', 'Invite TTL hours must be greater than 0 when specified', 'ValidateInviteTTLHoursPositive', 'DF238F34-2837-EF11-86D4-6045BDEE16E6', '65F9BD05-3D10-4680-BC91-10C1A392CE6E')
   END;
