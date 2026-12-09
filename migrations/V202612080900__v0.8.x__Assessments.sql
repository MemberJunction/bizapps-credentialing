-- ============================================================
-- BizApps Credentialing: assessment standards and results schema (v0.8.x)
--
-- Expands Standard.ResponseType with 'Assessment', adds AssessmentTiming,
-- PassingScore, and RubricID to Standard (requiring AssessmentTiming when
-- ResponseType = 'Assessment'), and creates AssessmentResult with one current
-- result per (ApplicationID, StandardID).
-- System columns, foreign-key indexes, views and stored procedures are CodeGen's.
-- ============================================================

-- 1. Alters to Standard
ALTER TABLE ${flyway:defaultSchema}.[Standard]
    DROP CONSTRAINT [CK_Standard_ResponseType];
GO

ALTER TABLE ${flyway:defaultSchema}.[Standard] ADD
    [AssessmentTiming] NVARCHAR(20) NULL,
    [PassingScore] DECIMAL(5,4) NULL,
    [RubricID] UNIQUEIDENTIFIER NULL,
    CONSTRAINT [FK_Standard_Rubric] FOREIGN KEY ([RubricID]) REFERENCES [${mjSchema}].[Rubric]([ID]),
    CONSTRAINT [CK_Standard_ResponseType] CHECK ([ResponseType] IN (N'Attestation', N'Narrative', N'Evidence', N'Composite', N'Assessment')),
    CONSTRAINT [CK_Standard_AssessmentTiming] CHECK ([AssessmentTiming] IS NULL OR [AssessmentTiming] IN (N'Before Submission', N'During Review')),
    CONSTRAINT [CK_Standard_PassingScore] CHECK ([PassingScore] IS NULL OR ([PassingScore] >= 0 AND [PassingScore] <= 1)),
    CONSTRAINT [CK_Standard_AssessmentRequiresTiming] CHECK ([ResponseType] <> N'Assessment' OR [AssessmentTiming] IS NOT NULL);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'When an Assessment standard is satisfied: Before Submission (gates submit) or During Review (gates leaving In Review).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Standard',
    @level2type = N'COLUMN', @level2name = N'AssessmentTiming';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Normalized passing threshold from 0 to 1 for an Assessment standard, or NULL when pass/fail is determined externally.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Standard',
    @level2type = N'COLUMN', @level2name = N'PassingScore';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional MemberJunction Rubric used to score an oral board or rubric-backed assessment standard.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Standard',
    @level2type = N'COLUMN', @level2name = N'RubricID';
GO

-- 2. AssessmentResult
CREATE TABLE ${flyway:defaultSchema}.[AssessmentResult] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_AssessmentResult] PRIMARY KEY CONSTRAINT [DF_AssessmentResult_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [StandardID] UNIQUEIDENTIFIER NOT NULL,
    [Source] NVARCHAR(100) NOT NULL,
    [ExternalReference] NVARCHAR(255) NULL,
    [RubricEvaluationID] UNIQUEIDENTIFIER NULL,
    [Score] DECIMAL(5,4) NULL,
    [Passed] BIT NOT NULL,
    [RecordedAt] DATETIMEOFFSET NOT NULL CONSTRAINT [DF_AssessmentResult_RecordedAt] DEFAULT (SYSDATETIMEOFFSET()),
    [RecordedByUserID] UNIQUEIDENTIFIER NULL,
    [HookRunID] UNIQUEIDENTIFIER NULL,
    [IsCurrent] BIT NOT NULL CONSTRAINT [DF_AssessmentResult_IsCurrent] DEFAULT (1),
    CONSTRAINT [FK_AssessmentResult_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_AssessmentResult_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_AssessmentResult_Standard] FOREIGN KEY ([StandardID]) REFERENCES ${flyway:defaultSchema}.[Standard]([ID]),
    CONSTRAINT [FK_AssessmentResult_RubricEvaluation] FOREIGN KEY ([RubricEvaluationID]) REFERENCES [${mjSchema}].[RubricEvaluation]([ID]),
    CONSTRAINT [FK_AssessmentResult_RecordedByUser] FOREIGN KEY ([RecordedByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [FK_AssessmentResult_HookRun] FOREIGN KEY ([HookRunID]) REFERENCES ${flyway:defaultSchema}.[HookRun]([ID])
);
GO

CREATE UNIQUE INDEX [UQ_AssessmentResult_OneCurrent]
    ON ${flyway:defaultSchema}.[AssessmentResult]([ApplicationID], [StandardID])
    WHERE [IsCurrent] = 1;
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A vendor-neutral assessment result recorded against an application and an Assessment standard.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the assessment result.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application this assessment result belongs to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The credentialing subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Assessment standard that this result satisfies or fails.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'StandardID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Source that produced the result, such as Oral Board, Caliber, or an external assessment provider.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'Source';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional identifier in the external assessment system.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'ExternalReference';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional MemberJunction RubricEvaluation backing a rubric-scored assessment result.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'RubricEvaluationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional normalized score from 0 to 1 for the assessment.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'Score';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether the assessment result passed.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'Passed';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the assessment result was recorded.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'RecordedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'User who recorded the assessment result manually, or NULL when recorded by automation or an add-on.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'RecordedByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional HookRun that recorded this assessment result, or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'HookRunID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether this row is the current assessment result for its application and standard.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'AssessmentResult',
    @level2type = N'COLUMN', @level2name = N'IsCurrent';
GO



















































/* ============================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   Generated by MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialing']).
   Contains entity/field/relationship metadata, system columns, FK indexes, base views,
   and CRUD stored procedures.
   ============================================================================================ */

/* SQL generated to create new entity MJ_BizApps_Credentialing: Assessment Results */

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
         '7dc67697-29ee-41d7-81dd-ddad3cb9a3da',
         'MJ_BizApps_Credentialing: Assessment Results',
         'Assessment Results',
         'A vendor-neutral assessment result recorded against an application and an Assessment standard.',
         NULL,
         'AssessmentResult',
         'vwAssessmentResults',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Assessment Results to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '7dc67697-29ee-41d7-81dd-ddad3cb9a3da', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Assessment Results for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('7dc67697-29ee-41d7-81dd-ddad3cb9a3da' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('7dc67697-29ee-41d7-81dd-ddad3cb9a3da' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Assessment Results for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('7dc67697-29ee-41d7-81dd-ddad3cb9a3da' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('7dc67697-29ee-41d7-81dd-ddad3cb9a3da' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );


/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
ALTER TABLE [${flyway:defaultSchema}].[AssessmentResult] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
UPDATE [${flyway:defaultSchema}].[AssessmentResult] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
ALTER TABLE [${flyway:defaultSchema}].[AssessmentResult] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
ALTER TABLE [${flyway:defaultSchema}].[AssessmentResult] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_AssessmentResult___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
ALTER TABLE [${flyway:defaultSchema}].[AssessmentResult] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
UPDATE [${flyway:defaultSchema}].[AssessmentResult] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
ALTER TABLE [${flyway:defaultSchema}].[AssessmentResult] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.AssessmentResult */
ALTER TABLE [${flyway:defaultSchema}].[AssessmentResult] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_AssessmentResult___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to insert 18 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '121f0c2c-e147-473c-bf65-30b5ca5943e6' OR (EntityID = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND Name = 'AssessmentTiming')) BEGIN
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
            '121f0c2c-e147-473c-bf65-30b5ca5943e6',
            '82E1DFB0-3B46-4F20-A613-1CD624A71720', -- Entity: MJ_BizApps_Credentialing: Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720'),
            'AssessmentTiming',
            'Assessment Timing',
            'When an Assessment standard is satisfied: Before Submission (gates submit) or During Review (gates leaving In Review).',
            'nvarchar',
            40,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b173429b-a5a4-49f9-9f6b-b2e5b5aae94d' OR (EntityID = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND Name = 'PassingScore')) BEGIN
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
            'b173429b-a5a4-49f9-9f6b-b2e5b5aae94d',
            '82E1DFB0-3B46-4F20-A613-1CD624A71720', -- Entity: MJ_BizApps_Credentialing: Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720'),
            'PassingScore',
            'Passing Score',
            'Normalized passing threshold from 0 to 1 for an Assessment standard, or NULL when pass/fail is determined externally.',
            'decimal',
            5,
            5,
            4,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c1c75bf6-2dd2-4862-82a9-341d46fb5da9' OR (EntityID = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND Name = 'RubricID')) BEGIN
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
            'c1c75bf6-2dd2-4862-82a9-341d46fb5da9',
            '82E1DFB0-3B46-4F20-A613-1CD624A71720', -- Entity: MJ_BizApps_Credentialing: Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720'),
            'RubricID',
            'Rubric ID',
            'Optional MemberJunction Rubric used to score an oral board or rubric-backed assessment standard.',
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
            'B0DBCCF6-9C62-4205-9025-F421A6CBE6E2',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4f88ce95-9ece-4f32-a5f7-19441584d64d' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'ID')) BEGIN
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
            '4f88ce95-9ece-4f32-a5f7-19441584d64d',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'ID',
            'ID',
            'Unique identifier for the assessment result.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd3b46956-db2a-482f-898a-9d6873ecd69e' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'ApplicationID')) BEGIN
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
            'd3b46956-db2a-482f-898a-9d6873ecd69e',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'ApplicationID',
            'Application ID',
            'The application this assessment result belongs to.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '031469e7-92b3-4eab-b30d-cf6551cb2422' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'SubjectID')) BEGIN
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
            '031469e7-92b3-4eab-b30d-cf6551cb2422',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'SubjectID',
            'Subject ID',
            'The credentialing subject of the application, server-set.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '577ff69e-e1ef-4944-9c95-fd9b0e69c008' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'StandardID')) BEGIN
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
            '577ff69e-e1ef-4944-9c95-fd9b0e69c008',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'StandardID',
            'Standard ID',
            'The Assessment standard that this result satisfies or fails.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '17cfbff5-ccf4-4fa6-a530-57bc50ac3ed1' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'Source')) BEGIN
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
            '17cfbff5-ccf4-4fa6-a530-57bc50ac3ed1',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'Source',
            'Source',
            'Source that produced the result, such as Oral Board, Caliber, or an external assessment provider.',
            'nvarchar',
            200,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd02a5759-c85e-4592-a063-cafe5aebb810' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'ExternalReference')) BEGIN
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
            'd02a5759-c85e-4592-a063-cafe5aebb810',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'ExternalReference',
            'External Reference',
            'Optional identifier in the external assessment system.',
            'nvarchar',
            510,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9f296435-db20-4b24-b74d-ddf442d326f0' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'RubricEvaluationID')) BEGIN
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
            '9f296435-db20-4b24-b74d-ddf442d326f0',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'RubricEvaluationID',
            'Rubric Evaluation ID',
            'Optional MemberJunction RubricEvaluation backing a rubric-scored assessment result.',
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
            '7FAA091D-C1A3-48A7-82D2-3D17729470F9',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e4c3baaf-d690-4110-beab-8014c8c59271' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'Score')) BEGIN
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
            'e4c3baaf-d690-4110-beab-8014c8c59271',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'Score',
            'Score',
            'Optional normalized score from 0 to 1 for the assessment.',
            'decimal',
            5,
            5,
            4,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'edcce18d-ea0a-45fc-84f0-af2b04ec8db4' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'Passed')) BEGIN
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
            'edcce18d-ea0a-45fc-84f0-af2b04ec8db4',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'Passed',
            'Passed',
            'Whether the assessment result passed.',
            'bit',
            1,
            1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '34e1f9ec-011c-48b6-a9ed-1c82f9288ec0' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'RecordedAt')) BEGIN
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
            '34e1f9ec-011c-48b6-a9ed-1c82f9288ec0',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'RecordedAt',
            'Recorded At',
            'Timestamp when the assessment result was recorded.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'de404018-5f64-445b-9cea-5a498a15d026' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'RecordedByUserID')) BEGIN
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
            'de404018-5f64-445b-9cea-5a498a15d026',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'RecordedByUserID',
            'Recorded By User ID',
            'User who recorded the assessment result manually, or NULL when recorded by automation or an add-on.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '045730d8-a470-443f-941a-33d90ed85405' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'HookRunID')) BEGIN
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
            '045730d8-a470-443f-941a-33d90ed85405',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'HookRunID',
            'Hook Run ID',
            'Optional HookRun that recorded this assessment result, or NULL.',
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
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e894d5ea-5701-45c9-a1ee-a46e936d11e8' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'IsCurrent')) BEGIN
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
            'e894d5ea-5701-45c9-a1ee-a46e936d11e8',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'IsCurrent',
            'Is Current',
            'Whether this row is the current assessment result for its application and standard.',
            'bit',
            1,
            1,
            0,
            0,
            '(1)',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '172638f4-7a9b-4f82-a41f-fba7c6c40042' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = '__mj_CreatedAt')) BEGIN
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
            '172638f4-7a9b-4f82-a41f-fba7c6c40042',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ac3943f7-1325-410e-8965-f20ce7feaeba' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = '__mj_UpdatedAt')) BEGIN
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
            'ac3943f7-1325-410e-8965-f20ce7feaeba',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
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
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('43e6ddad-0e1c-4ba7-bd24-cede689d66a1', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'UQ_AssessmentResult_OneCurrent', 'ApplicationID,StandardID', '([IsCurrent]=(1))');


/* SQL text to sync 5 entity field value row(s) for entity field ID E8B4C1C7-E9D1-4863-98CF-B3268F08313C */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a3ddb523-0a87-4996-955c-8bcd54508ae0', 'E8B4C1C7-E9D1-4863-98CF-B3268F08313C', 1, 'Assessment', 'Assessment', 'Check', GETUTCDATE(), GETUTCDATE());
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=2 WHERE ID='F6ABE6F5-35FD-4A5D-978D-62A98CE536BA';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=3 WHERE ID='26C58183-F5BD-4BB4-9E33-96C34481CCA6';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=4 WHERE ID='4D7B5C21-BF85-47DB-A5A2-E5E410D3C42A';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=5 WHERE ID='F0186DC0-9945-45F3-B1A7-F37A924A44AD';

/* SQL text to sync 2 entity field value row(s) for entity field ID 121F0C2C-E147-473C-BF65-30B5CA5943E6 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('94b79e8e-be2e-4122-95bc-45a10baec54f', '121F0C2C-E147-473C-BF65-30B5CA5943E6', 1, 'Before Submission', 'Before Submission', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('5cb8c167-5d0a-43a7-b35f-3b6b28ae2813', '121F0C2C-E147-473C-BF65-30B5CA5943E6', 2, 'During Review', 'During Review', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 121F0C2C-E147-473C-BF65-30B5CA5943E6 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='121F0C2C-E147-473C-BF65-30B5CA5943E6';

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


/* Create Entity Relationship: MJ_BizApps_Credentialing: Standards -> MJ_BizApps_Credentialing: Assessment Results (One To Many via StandardID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '71c4ed79-3842-467d-8427-f48aafb76900' OR ([EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND [RelatedEntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND [RelatedEntityJoinField] = 'StandardID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('71c4ed79-3842-467d-8427-f48aafb76900', '82E1DFB0-3B46-4F20-A613-1CD624A71720', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'StandardID', 'One To Many', 1, 1, 9, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Rubric Evaluations -> MJ_BizApps_Credentialing: Assessment Results (One To Many via RubricEvaluationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'fc8cb6ae-cb2f-4377-a50d-4e2cefe351fa' OR ([EntityID] = '7FAA091D-C1A3-48A7-82D2-3D17729470F9' AND [RelatedEntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND [RelatedEntityJoinField] = 'RubricEvaluationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('fc8cb6ae-cb2f-4377-a50d-4e2cefe351fa', '7FAA091D-C1A3-48A7-82D2-3D17729470F9', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'RubricEvaluationID', 'One To Many', 1, 1, 3, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Hook Runs -> MJ_BizApps_Credentialing: Assessment Results (One To Many via HookRunID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '90b67918-efdb-40ed-b17b-eb9007cee3b9' OR ([EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND [RelatedEntityJoinField] = 'HookRunID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('90b67918-efdb-40ed-b17b-eb9007cee3b9', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'HookRunID', 'One To Many', 1, 1, 2, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Assessment Results (One To Many via RecordedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '9f90f996-2188-4c60-952f-873c2e55c12b' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND [RelatedEntityJoinField] = 'RecordedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('9f90f996-2188-4c60-952f-873c2e55c12b', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'RecordedByUserID', 'One To Many', 1, 1, 187, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Assessment Results (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '312c5fdd-dba4-4028-b80a-fd5f3302404b' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('312c5fdd-dba4-4028-b80a-fd5f3302404b', '32C23034-191B-412A-98DA-837F13525AAA', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'ApplicationID', 'One To Many', 1, 1, 22, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Assessment Results (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'e5d3aed2-b0d2-495d-b15f-e6e1143bb54d' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('e5d3aed2-b0d2-495d-b15f-e6e1143bb54d', '208290B3-A754-4C7A-94E7-E7279A8529F1', '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', 'SubjectID', 'One To Many', 1, 1, 39, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Rubrics -> MJ_BizApps_Credentialing: Standards (One To Many via RubricID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '632fdd16-b4b7-40f3-acd9-d9b176cd37fe' OR ([EntityID] = 'B0DBCCF6-9C62-4205-9025-F421A6CBE6E2' AND [RelatedEntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND [RelatedEntityJoinField] = 'RubricID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('632fdd16-b4b7-40f3-acd9-d9b176cd37fe', 'B0DBCCF6-9C62-4205-9025-F421A6CBE6E2', '82E1DFB0-3B46-4F20-A613-1CD624A71720', 'RubricID', 'One To Many', 1, 1, 5, GETUTCDATE(), GETUTCDATE())
   END;


/* SQL text to update entity field related entity name field map for entity field ID DE404018-5F64-445B-9CEA-5A498A15D026 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='DE404018-5F64-445B-9CEA-5A498A15D026', @RelatedEntityNameFieldMap='RecordedByUser';

/* Index for Foreign Keys for AssessmentResult */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Assessment Results
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table AssessmentResult
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_AssessmentResult_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_AssessmentResult_ApplicationID ON [${flyway:defaultSchema}].[AssessmentResult] ([ApplicationID]);

-- Index for foreign key SubjectID in table AssessmentResult
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_AssessmentResult_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_AssessmentResult_SubjectID ON [${flyway:defaultSchema}].[AssessmentResult] ([SubjectID]);

-- Index for foreign key StandardID in table AssessmentResult
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_AssessmentResult_StandardID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_AssessmentResult_StandardID ON [${flyway:defaultSchema}].[AssessmentResult] ([StandardID]);

-- Index for foreign key RubricEvaluationID in table AssessmentResult
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_AssessmentResult_RubricEvaluationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'RubricEvaluationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_AssessmentResult_RubricEvaluationID ON [${flyway:defaultSchema}].[AssessmentResult] ([RubricEvaluationID]);

-- Index for foreign key RecordedByUserID in table AssessmentResult
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_AssessmentResult_RecordedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'RecordedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_AssessmentResult_RecordedByUserID ON [${flyway:defaultSchema}].[AssessmentResult] ([RecordedByUserID]);

-- Index for foreign key HookRunID in table AssessmentResult
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_AssessmentResult_HookRunID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[AssessmentResult]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'HookRunID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_AssessmentResult_HookRunID ON [${flyway:defaultSchema}].[AssessmentResult] ([HookRunID]);

/* Base View SQL for MJ_BizApps_Credentialing: Assessment Results */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Assessment Results
-- Item: vwAssessmentResults
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Assessment Results
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  AssessmentResult
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwAssessmentResults]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwAssessmentResults];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwAssessmentResults]
AS
SELECT
    a.*,
    MJUser_RecordedByUserID.[Name] AS [RecordedByUser]
FROM
    [${flyway:defaultSchema}].[AssessmentResult] AS a
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_RecordedByUserID
  ON
    [a].[RecordedByUserID] = MJUser_RecordedByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwAssessmentResults] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Assessment Results */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Assessment Results
-- Item: Permissions for vwAssessmentResults
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwAssessmentResults] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Assessment Results */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Assessment Results
-- Item: spCreateAssessmentResult
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR AssessmentResult
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateAssessmentResult]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateAssessmentResult];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateAssessmentResult]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @StandardID uniqueidentifier,
    @Source nvarchar(100),
    @ExternalReference_Clear bit = 0,
    @ExternalReference nvarchar(255) = NULL,
    @RubricEvaluationID_Clear bit = 0,
    @RubricEvaluationID uniqueidentifier = NULL,
    @Score_Clear bit = 0,
    @Score decimal(5, 4) = NULL,
    @Passed bit,
    @RecordedAt datetimeoffset = NULL,
    @RecordedByUserID_Clear bit = 0,
    @RecordedByUserID uniqueidentifier = NULL,
    @HookRunID_Clear bit = 0,
    @HookRunID uniqueidentifier = NULL,
    @IsCurrent bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[AssessmentResult]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [StandardID],
                [Source],
                [ExternalReference],
                [RubricEvaluationID],
                [Score],
                [Passed],
                [RecordedAt],
                [RecordedByUserID],
                [HookRunID],
                [IsCurrent]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @StandardID,
                @Source,
                CASE WHEN @ExternalReference_Clear = 1 THEN NULL ELSE ISNULL(@ExternalReference, NULL) END,
                CASE WHEN @RubricEvaluationID_Clear = 1 THEN NULL ELSE ISNULL(@RubricEvaluationID, NULL) END,
                CASE WHEN @Score_Clear = 1 THEN NULL ELSE ISNULL(@Score, NULL) END,
                @Passed,
                ISNULL(@RecordedAt, sysdatetimeoffset()),
                CASE WHEN @RecordedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@RecordedByUserID, NULL) END,
                CASE WHEN @HookRunID_Clear = 1 THEN NULL ELSE ISNULL(@HookRunID, NULL) END,
                ISNULL(@IsCurrent, 1)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[AssessmentResult]
            (
                [ApplicationID],
                [SubjectID],
                [StandardID],
                [Source],
                [ExternalReference],
                [RubricEvaluationID],
                [Score],
                [Passed],
                [RecordedAt],
                [RecordedByUserID],
                [HookRunID],
                [IsCurrent]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @StandardID,
                @Source,
                CASE WHEN @ExternalReference_Clear = 1 THEN NULL ELSE ISNULL(@ExternalReference, NULL) END,
                CASE WHEN @RubricEvaluationID_Clear = 1 THEN NULL ELSE ISNULL(@RubricEvaluationID, NULL) END,
                CASE WHEN @Score_Clear = 1 THEN NULL ELSE ISNULL(@Score, NULL) END,
                @Passed,
                ISNULL(@RecordedAt, sysdatetimeoffset()),
                CASE WHEN @RecordedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@RecordedByUserID, NULL) END,
                CASE WHEN @HookRunID_Clear = 1 THEN NULL ELSE ISNULL(@HookRunID, NULL) END,
                ISNULL(@IsCurrent, 1)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwAssessmentResults] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateAssessmentResult] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Assessment Results */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateAssessmentResult] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Assessment Results */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Assessment Results
-- Item: spUpdateAssessmentResult
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR AssessmentResult
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateAssessmentResult]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateAssessmentResult];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateAssessmentResult]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL,
    @Source nvarchar(100) = NULL,
    @ExternalReference_Clear bit = 0,
    @ExternalReference nvarchar(255) = NULL,
    @RubricEvaluationID_Clear bit = 0,
    @RubricEvaluationID uniqueidentifier = NULL,
    @Score_Clear bit = 0,
    @Score decimal(5, 4) = NULL,
    @Passed bit = NULL,
    @RecordedAt datetimeoffset = NULL,
    @RecordedByUserID_Clear bit = 0,
    @RecordedByUserID uniqueidentifier = NULL,
    @HookRunID_Clear bit = 0,
    @HookRunID uniqueidentifier = NULL,
    @IsCurrent bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[AssessmentResult]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [Source] = ISNULL(@Source, [Source]),
        [ExternalReference] = CASE WHEN @ExternalReference_Clear = 1 THEN NULL ELSE ISNULL(@ExternalReference, [ExternalReference]) END,
        [RubricEvaluationID] = CASE WHEN @RubricEvaluationID_Clear = 1 THEN NULL ELSE ISNULL(@RubricEvaluationID, [RubricEvaluationID]) END,
        [Score] = CASE WHEN @Score_Clear = 1 THEN NULL ELSE ISNULL(@Score, [Score]) END,
        [Passed] = ISNULL(@Passed, [Passed]),
        [RecordedAt] = ISNULL(@RecordedAt, [RecordedAt]),
        [RecordedByUserID] = CASE WHEN @RecordedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@RecordedByUserID, [RecordedByUserID]) END,
        [HookRunID] = CASE WHEN @HookRunID_Clear = 1 THEN NULL ELSE ISNULL(@HookRunID, [HookRunID]) END,
        [IsCurrent] = ISNULL(@IsCurrent, [IsCurrent]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwAssessmentResults] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwAssessmentResults]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateAssessmentResult] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the AssessmentResult table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateAssessmentResult]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateAssessmentResult];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateAssessmentResult
ON [${flyway:defaultSchema}].[AssessmentResult]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[AssessmentResult]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[AssessmentResult] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Assessment Results */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateAssessmentResult] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Assessment Results */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Assessment Results
-- Item: spDeleteAssessmentResult
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR AssessmentResult
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteAssessmentResult]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteAssessmentResult];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteAssessmentResult]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[AssessmentResult]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteAssessmentResult] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Assessment Results */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteAssessmentResult] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID C1C75BF6-2DD2-4862-82A9-341D46FB5DA9 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='C1C75BF6-2DD2-4862-82A9-341D46FB5DA9', @RelatedEntityNameFieldMap='Rubric';

/* Index for Foreign Keys for Standard */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key SectionID in table Standard
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Standard_SectionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Standard]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Standard]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SectionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Standard_SectionID ON [${flyway:defaultSchema}].[Standard] ([SectionID]);

-- Index for foreign key ProgramVersionID in table Standard
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Standard_ProgramVersionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Standard]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Standard]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramVersionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Standard_ProgramVersionID ON [${flyway:defaultSchema}].[Standard] ([ProgramVersionID]);

-- Index for foreign key RubricID in table Standard
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Standard_RubricID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Standard]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Standard]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'RubricID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Standard_RubricID ON [${flyway:defaultSchema}].[Standard] ([RubricID]);

/* Base View SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: vwStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Standards
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Standard
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwStandards]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwStandards];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwStandards]
AS
SELECT
    s.*,
    mjBizAppsCredentialingSection_SectionID.[Name] AS [Section],
    MJRubric_RubricID.[Name] AS [Rubric]
FROM
    [${flyway:defaultSchema}].[Standard] AS s
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Section] AS mjBizAppsCredentialingSection_SectionID
  ON
    [s].[SectionID] = mjBizAppsCredentialingSection_SectionID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[Rubric] AS MJRubric_RubricID
  ON
    [s].[RubricID] = MJRubric_RubricID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwStandards] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: Permissions for vwStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwStandards] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: spCreateStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Standard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateStandard]
    @ID uniqueidentifier = NULL,
    @SectionID uniqueidentifier,
    @ProgramVersionID uniqueidentifier,
    @Code nvarchar(50),
    @Statement nvarchar(MAX),
    @Guidance_Clear bit = 0,
    @Guidance nvarchar(MAX) = NULL,
    @ResponseType nvarchar(20),
    @IntakeMode nvarchar(20) = NULL,
    @EvaluationMode nvarchar(20) = NULL,
    @IsInterpretive bit = NULL,
    @IsEligibility bit = NULL,
    @IsNewForVersion bit = NULL,
    @EvidenceHint_Clear bit = 0,
    @EvidenceHint nvarchar(MAX) = NULL,
    @LineageKey uniqueidentifier = NULL,
    @Sequence int = NULL,
    @AssessmentTiming_Clear bit = 0,
    @AssessmentTiming nvarchar(20) = NULL,
    @PassingScore_Clear bit = 0,
    @PassingScore decimal(5, 4) = NULL,
    @RubricID_Clear bit = 0,
    @RubricID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Standard]
            (
                [ID],
                [SectionID],
                [ProgramVersionID],
                [Code],
                [Statement],
                [Guidance],
                [ResponseType],
                [IntakeMode],
                [EvaluationMode],
                [IsInterpretive],
                [IsEligibility],
                [IsNewForVersion],
                [EvidenceHint],
                [LineageKey],
                [Sequence],
                [AssessmentTiming],
                [PassingScore],
                [RubricID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SectionID,
                @ProgramVersionID,
                @Code,
                @Statement,
                CASE WHEN @Guidance_Clear = 1 THEN NULL ELSE ISNULL(@Guidance, NULL) END,
                @ResponseType,
                ISNULL(@IntakeMode, 'Manual'),
                ISNULL(@EvaluationMode, 'Human Only'),
                ISNULL(@IsInterpretive, 0),
                ISNULL(@IsEligibility, 0),
                ISNULL(@IsNewForVersion, 0),
                CASE WHEN @EvidenceHint_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceHint, NULL) END,
                CASE WHEN @LineageKey = '00000000-0000-0000-0000-000000000000' THEN newid() ELSE ISNULL(@LineageKey, newid()) END,
                ISNULL(@Sequence, 0),
                CASE WHEN @AssessmentTiming_Clear = 1 THEN NULL ELSE ISNULL(@AssessmentTiming, NULL) END,
                CASE WHEN @PassingScore_Clear = 1 THEN NULL ELSE ISNULL(@PassingScore, NULL) END,
                CASE WHEN @RubricID_Clear = 1 THEN NULL ELSE ISNULL(@RubricID, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Standard]
            (
                [SectionID],
                [ProgramVersionID],
                [Code],
                [Statement],
                [Guidance],
                [ResponseType],
                [IntakeMode],
                [EvaluationMode],
                [IsInterpretive],
                [IsEligibility],
                [IsNewForVersion],
                [EvidenceHint],
                [LineageKey],
                [Sequence],
                [AssessmentTiming],
                [PassingScore],
                [RubricID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SectionID,
                @ProgramVersionID,
                @Code,
                @Statement,
                CASE WHEN @Guidance_Clear = 1 THEN NULL ELSE ISNULL(@Guidance, NULL) END,
                @ResponseType,
                ISNULL(@IntakeMode, 'Manual'),
                ISNULL(@EvaluationMode, 'Human Only'),
                ISNULL(@IsInterpretive, 0),
                ISNULL(@IsEligibility, 0),
                ISNULL(@IsNewForVersion, 0),
                CASE WHEN @EvidenceHint_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceHint, NULL) END,
                CASE WHEN @LineageKey = '00000000-0000-0000-0000-000000000000' THEN newid() ELSE ISNULL(@LineageKey, newid()) END,
                ISNULL(@Sequence, 0),
                CASE WHEN @AssessmentTiming_Clear = 1 THEN NULL ELSE ISNULL(@AssessmentTiming, NULL) END,
                CASE WHEN @PassingScore_Clear = 1 THEN NULL ELSE ISNULL(@PassingScore, NULL) END,
                CASE WHEN @RubricID_Clear = 1 THEN NULL ELSE ISNULL(@RubricID, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwStandards] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: spUpdateStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Standard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateStandard]
    @ID uniqueidentifier,
    @SectionID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier = NULL,
    @Code nvarchar(50) = NULL,
    @Statement nvarchar(MAX) = NULL,
    @Guidance_Clear bit = 0,
    @Guidance nvarchar(MAX) = NULL,
    @ResponseType nvarchar(20) = NULL,
    @IntakeMode nvarchar(20) = NULL,
    @EvaluationMode nvarchar(20) = NULL,
    @IsInterpretive bit = NULL,
    @IsEligibility bit = NULL,
    @IsNewForVersion bit = NULL,
    @EvidenceHint_Clear bit = 0,
    @EvidenceHint nvarchar(MAX) = NULL,
    @LineageKey uniqueidentifier = NULL,
    @Sequence int = NULL,
    @AssessmentTiming_Clear bit = 0,
    @AssessmentTiming nvarchar(20) = NULL,
    @PassingScore_Clear bit = 0,
    @PassingScore decimal(5, 4) = NULL,
    @RubricID_Clear bit = 0,
    @RubricID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Standard]
    SET
        [SectionID] = ISNULL(@SectionID, [SectionID]),
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [Code] = ISNULL(@Code, [Code]),
        [Statement] = ISNULL(@Statement, [Statement]),
        [Guidance] = CASE WHEN @Guidance_Clear = 1 THEN NULL ELSE ISNULL(@Guidance, [Guidance]) END,
        [ResponseType] = ISNULL(@ResponseType, [ResponseType]),
        [IntakeMode] = ISNULL(@IntakeMode, [IntakeMode]),
        [EvaluationMode] = ISNULL(@EvaluationMode, [EvaluationMode]),
        [IsInterpretive] = ISNULL(@IsInterpretive, [IsInterpretive]),
        [IsEligibility] = ISNULL(@IsEligibility, [IsEligibility]),
        [IsNewForVersion] = ISNULL(@IsNewForVersion, [IsNewForVersion]),
        [EvidenceHint] = CASE WHEN @EvidenceHint_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceHint, [EvidenceHint]) END,
        [LineageKey] = ISNULL(@LineageKey, [LineageKey]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [AssessmentTiming] = CASE WHEN @AssessmentTiming_Clear = 1 THEN NULL ELSE ISNULL(@AssessmentTiming, [AssessmentTiming]) END,
        [PassingScore] = CASE WHEN @PassingScore_Clear = 1 THEN NULL ELSE ISNULL(@PassingScore, [PassingScore]) END,
        [RubricID] = CASE WHEN @RubricID_Clear = 1 THEN NULL ELSE ISNULL(@RubricID, [RubricID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwStandards] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwStandards]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Standard table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateStandard]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateStandard];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateStandard
ON [${flyway:defaultSchema}].[Standard]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Standard]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Standard] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: spDeleteStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Standard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteStandard]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Standard]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] TO [cdp_Developer], [cdp_Integration];


/* SQL text to insert 2 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '980c9739-3ce7-4bbe-9237-51e38b277ac0' OR (EntityID = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND Name = 'Rubric')) BEGIN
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
            '980c9739-3ce7-4bbe-9237-51e38b277ac0',
            '82E1DFB0-3B46-4F20-A613-1CD624A71720', -- Entity: MJ_BizApps_Credentialing: Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720'),
            'Rubric',
            'Rubric',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '287acf1e-ba91-46cb-939a-652029f2ad95' OR (EntityID = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA' AND Name = 'RecordedByUser')) BEGIN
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
            '287acf1e-ba91-46cb-939a-652029f2ad95',
            '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA', -- Entity: MJ_BizApps_Credentialing: Assessment Results
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7DC67697-29EE-41D7-81DD-DDAD3CB9A3DA'),
            'RecordedByUser',
            'Recorded By User',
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



