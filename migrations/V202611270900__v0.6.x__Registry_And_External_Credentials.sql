-- ============================================================
-- BizApps Credentialing: active credential registry view and external issuers (v0.6.x)
--
-- Adds Credential.ExternalIssuerName and Credential.ExternalReference, expands
-- CK_Credential_IssuingSource with 'External Issuer' (requiring ExternalIssuerName),
-- creates vwActiveCredentialRegistry exposing FR-12.6 public fields for Common People
-- subjects (without OrganizationID), and registers the read-only virtual entity
-- 'MJ_BizApps_Credentialing: Accredited Credentials' (sorting first among
-- MJ_BizApps_Credentialing entities for Referrals' BizAppsCredentialingBridge).
-- ============================================================

ALTER TABLE ${flyway:defaultSchema}.[Credential] ADD
    [ExternalIssuerName] NVARCHAR(255) NULL,
    [ExternalReference] NVARCHAR(255) NULL;
GO

ALTER TABLE ${flyway:defaultSchema}.[Credential]
    DROP CONSTRAINT [CK_Credential_IssuingSource];
GO

ALTER TABLE ${flyway:defaultSchema}.[Credential]
    ADD CONSTRAINT [CK_Credential_IssuingSource] CHECK ([IssuingSource] IN (N'Application', N'Import', N'External Issuer')),
        CONSTRAINT [CK_Credential_ExternalIssuerName] CHECK ([IssuingSource] <> N'External Issuer' OR [ExternalIssuerName] IS NOT NULL);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Name of the external issuing body when IssuingSource is External Issuer.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Credential',
    @level2type = N'COLUMN', @level2name = N'ExternalIssuerName';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'External registry or certificate identifier when IssuingSource is External Issuer.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Credential',
    @level2type = N'COLUMN', @level2name = N'ExternalReference';
GO

CREATE VIEW ${flyway:defaultSchema}.[vwActiveCredentialRegistry]
AS
SELECT
    c.[ID],
    TRY_CAST(s.[PartyRecordID] AS UNIQUEIDENTIFIER) AS [PersonID],
    c.[ProgramID],
    p.[CredentialPrefix] AS [CredentialCode],
    p.[Name] AS [CredentialName],
    COALESCE(NULLIF(LTRIM(RTRIM(c.[ExternalIssuerName])), N''), ao.[Name]) AS [IssuerName],
    CASE c.[Status]
        WHEN N'Suspended' THEN N'Pending'
        ELSE c.[Status]
    END AS [Status],
    c.[IssuedOn] AS [IssuedAt],
    c.[ExpiresOn] AS [ExpiresAt],
    CASE
        WHEN c.[VerificationToken] IS NOT NULL AND LEN(LTRIM(RTRIM(c.[VerificationToken]))) > 0
            THEN N'/credentialing/verify/' + LTRIM(RTRIM(c.[VerificationToken]))
        ELSE NULL
    END AS [EvidenceURL]
FROM
    ${flyway:defaultSchema}.[Credential] c
    INNER JOIN ${flyway:defaultSchema}.[Subject] s ON s.[ID] = c.[SubjectID]
    INNER JOIN [${mjSchema}].[Entity] pe ON pe.[ID] = s.[PartyEntityID] AND pe.[Name] = N'MJ_BizApps_Common: People'
    INNER JOIN ${flyway:defaultSchema}.[Program] p ON p.[ID] = c.[ProgramID]
    INNER JOIN ${flyway:defaultSchema}.[AccreditingOrganization] ao ON ao.[ID] = p.[AccreditingOrganizationID]
WHERE
    s.[SubjectType] = N'Person'
    AND TRY_CAST(s.[PartyRecordID] AS UNIQUEIDENTIFIER) IS NOT NULL;
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Public registry view of person-subject credentials exposing FR-12.6 fields without OrganizationID.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'VIEW',   @level1name = N'vwActiveCredentialRegistry';
GO

IF NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[Entity]
    WHERE [ID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'
       OR ([SchemaName] = N'${flyway:defaultSchema}' AND [BaseView] = N'vwActiveCredentialRegistry')
)
BEGIN
    INSERT INTO [${mjSchema}].[Entity] (
        [ID],
        [Name],
        [DisplayName],
        [Description],
        [AutoUpdateDescription],
        [NameSuffix],
        [BaseTable],
        [BaseView],
        [SchemaName],
        [VirtualEntity],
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
        [AllowRecordMerge],
        [UserViewMaxRows],
        [Status],
        [__mj_CreatedAt],
        [__mj_UpdatedAt]
    )
    VALUES (
        '600451BF-66CC-424D-B0ED-3D88261E60C4',
        N'MJ_BizApps_Credentialing: Accredited Credentials',
        N'Accredited Credentials',
        N'Public registry view of person-subject credentials for cross-app verification (FR-12.6).',
        0,
        NULL,
        N'vwActiveCredentialRegistry',
        N'vwActiveCredentialRegistry',
        N'${flyway:defaultSchema}',
        1,
        1,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        1000,
        N'Active',
        GETUTCDATE(),
        GETUTCDATE()
    );
END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM [${mjSchema}].[EntityField]
    WHERE [ID] = '4AE587C0-F57F-44F3-9B44-092009EDFD3B'
       OR ([EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND [Name] = N'ID')
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityField] (
        [ID],
        [EntityID],
        [Sequence],
        [Name],
        [IsPrimaryKey],
        [IsUnique],
        [Type],
        [__mj_CreatedAt],
        [__mj_UpdatedAt]
    )
    VALUES (
        '4AE587C0-F57F-44F3-9B44-092009EDFD3B',
        '600451BF-66CC-424D-B0ED-3D88261E60C4',
        (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
        N'ID',
        1,
        1,
        N'uniqueidentifier',
        GETUTCDATE(),
        GETUTCDATE()
    );
END;
GO

IF EXISTS (SELECT 1 FROM [${mjSchema}].[Application] WHERE [ID] = '033b686a-9c78-434b-9be9-8cc7798ad299')
AND NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[ApplicationEntity]
    WHERE [ApplicationID] = '033b686a-9c78-434b-9be9-8cc7798ad299'
      AND [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'
)
BEGIN
    INSERT INTO [${mjSchema}].[ApplicationEntity] ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES (
        '033b686a-9c78-434b-9be9-8cc7798ad299',
        '600451BF-66CC-424D-B0ED-3D88261E60C4',
        (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033b686a-9c78-434b-9be9-8cc7798ad299'),
        GETUTCDATE(),
        GETUTCDATE()
    );
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityPermission]
    WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'
      AND [RoleID] = 'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E'
      AND [Type] = N'Allow'
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('600451BF-66CC-424D-B0ED-3D88261E60C4', 'DEAFCCEC-6A37-EF11-86D4-000D3A4E707E', N'Allow', 1, 0, 0, 0, GETUTCDATE(), GETUTCDATE());
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityPermission]
    WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'
      AND [RoleID] = 'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E'
      AND [Type] = N'Allow'
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES ('600451BF-66CC-424D-B0ED-3D88261E60C4', 'DFAFCCEC-6A37-EF11-86D4-000D3A4E707E', N'Allow', 1, 0, 0, 0, GETUTCDATE(), GETUTCDATE());
END;
GO


















































/* ============================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   Generated by MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialing']).
   Contains entity/field/relationship metadata, system columns, FK indexes, base views,
   and CRUD stored procedures.
   ============================================================================================ */
/* SQL text to update existing entities from schema */
EXEC [${mjSchema}].[spUpdateExistingEntitiesFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to insert 11 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '685a5fd5-8c25-4fa5-896a-6a23a27cbb23' OR (EntityID = '02F0D154-9852-4DB0-82C5-18820344019C' AND Name = 'ExternalIssuerName')) BEGIN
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
            '685a5fd5-8c25-4fa5-896a-6a23a27cbb23',
            '02F0D154-9852-4DB0-82C5-18820344019C', -- Entity: MJ_BizApps_Credentialing: Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '02F0D154-9852-4DB0-82C5-18820344019C'),
            'ExternalIssuerName',
            'External Issuer Name',
            'Name of the external issuing body when IssuingSource is External Issuer.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5ebc4947-2171-43e3-a9ef-d87acfa3dc32' OR (EntityID = '02F0D154-9852-4DB0-82C5-18820344019C' AND Name = 'ExternalReference')) BEGIN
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
            '5ebc4947-2171-43e3-a9ef-d87acfa3dc32',
            '02F0D154-9852-4DB0-82C5-18820344019C', -- Entity: MJ_BizApps_Credentialing: Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '02F0D154-9852-4DB0-82C5-18820344019C'),
            'ExternalReference',
            'External Reference',
            'External registry or certificate identifier when IssuingSource is External Issuer.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '484927b4-f6d7-4e3f-8730-30f4e44d3b21' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'PersonID')) BEGIN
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
            '484927b4-f6d7-4e3f-8730-30f4e44d3b21',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'PersonID',
            'Person ID',
            NULL,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4806fe47-aa0e-499d-a9a7-cef7e03e9a4a' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'ProgramID')) BEGIN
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
            '4806fe47-aa0e-499d-a9a7-cef7e03e9a4a',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'ProgramID',
            'Program ID',
            NULL,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '52e45ec8-9d1f-4230-82a9-b1c5d2f71626' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'CredentialCode')) BEGIN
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
            '52e45ec8-9d1f-4230-82a9-b1c5d2f71626',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'CredentialCode',
            'Credential Code',
            NULL,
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'bc459317-6ceb-4e0f-be1d-40b1403e6153' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'CredentialName')) BEGIN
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
            'bc459317-6ceb-4e0f-be1d-40b1403e6153',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'CredentialName',
            'Credential Name',
            NULL,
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd209a6ed-bf89-4264-9b88-8fe23348c376' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'IssuerName')) BEGIN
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
            'd209a6ed-bf89-4264-9b88-8fe23348c376',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'IssuerName',
            'Issuer Name',
            NULL,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1b4e43c7-b58f-41e9-a8d5-43ce0f68c565' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'Status')) BEGIN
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
            '1b4e43c7-b58f-41e9-a8d5-43ce0f68c565',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'Status',
            'Status',
            NULL,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8829b24d-a05b-4dfb-a935-b4c02f08ff65' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'IssuedAt')) BEGIN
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
            '8829b24d-a05b-4dfb-a935-b4c02f08ff65',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'IssuedAt',
            'Issued At',
            NULL,
            'date',
            3,
            10,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a89d401e-3744-4f0d-9699-5d6c4a345095' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'ExpiresAt')) BEGIN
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
            'a89d401e-3744-4f0d-9699-5d6c4a345095',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'ExpiresAt',
            'Expires At',
            NULL,
            'date',
            3,
            10,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b255c91c-640f-4b82-b640-61c66fbacce7' OR (EntityID = '600451BF-66CC-424D-B0ED-3D88261E60C4' AND Name = 'EvidenceURL')) BEGIN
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
            'b255c91c-640f-4b82-b640-61c66fbacce7',
            '600451BF-66CC-424D-B0ED-3D88261E60C4', -- Entity: MJ_BizApps_Credentialing: Accredited Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '600451BF-66CC-424D-B0ED-3D88261E60C4'),
            'EvidenceURL',
            'Evidence URL',
            NULL,
            'nvarchar',
            172,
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

/* SQL text to update existing entity fields from schema */
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to sync 2 entity field value row(s) for entity field ID 266E8DE6-2633-47CF-A9AA-334DF0E60E12 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('aae27b37-4971-41a2-aef1-e0b1b83d6e1c', '266E8DE6-2633-47CF-A9AA-334DF0E60E12', 2, 'External Issuer', 'External Issuer', 'Check', GETUTCDATE(), GETUTCDATE());
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=3 WHERE ID='7A82FF11-EAA5-4241-9BB8-163716755296';

/* SQL text to update virtual entity field ID for entity MJ_BizApps_Credentialing: Accredited Credentials */
UPDATE
                                    [${mjSchema}].[EntityField]
                                  SET
                                    
                                    Sequence=1,
                                    Type='uniqueidentifier',
                                    AllowsNull=0,
                                    
                                    Length=16,
                                    Precision=0,
                                    Scale=0
                                  WHERE
                                    ID = '4AE587C0-F57F-44F3-9B44-092009EDFD3B';

/* SQL text to sync schema info from database schemas */
EXEC [${mjSchema}].[spUpdateSchemaInfoFromDatabase] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Accredited Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Accredited Credentials
-- Item: Permissions for vwActiveCredentialRegistry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwActiveCredentialRegistry] TO [cdp_Developer], [cdp_Integration], [cdp_UI];

/* Index for Foreign Keys for Credential */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key SubjectID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_SubjectID ON [${flyway:defaultSchema}].[Credential] ([SubjectID]);

-- Index for foreign key ProgramID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_ProgramID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_ProgramID ON [${flyway:defaultSchema}].[Credential] ([ProgramID]);

-- Index for foreign key IssuingApplicationID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_IssuingApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'IssuingApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_IssuingApplicationID ON [${flyway:defaultSchema}].[Credential] ([IssuingApplicationID]);

-- Index for foreign key ImportBatchID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_ImportBatchID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ImportBatchID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_ImportBatchID ON [${flyway:defaultSchema}].[Credential] ([ImportBatchID]);

/* Base View SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: vwCredentials
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Credentials
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Credential
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwCredentials]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwCredentials];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwCredentials]
AS
SELECT
    c.*,
    mjBizAppsCredentialingProgram_ProgramID.[Name] AS [Program]
FROM
    [${flyway:defaultSchema}].[Credential] AS c
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Program] AS mjBizAppsCredentialingProgram_ProgramID
  ON
    [c].[ProgramID] = mjBizAppsCredentialingProgram_ProgramID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentials] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: Permissions for vwCredentials
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentials] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: spCreateCredential
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Credential
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateCredential]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateCredential];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateCredential]
    @ID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier,
    @ProgramID uniqueidentifier,
    @IssuingApplicationID_Clear bit = 0,
    @IssuingApplicationID uniqueidentifier = NULL,
    @CredentialNumber nvarchar(100),
    @SequenceNumber int,
    @VersionLabel nvarchar(50),
    @Status nvarchar(20) = NULL,
    @IssuedOn date,
    @ExpiresOn date,
    @IssuingSource nvarchar(20) = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL,
    @Standing nvarchar(20) = NULL,
    @VerificationToken_Clear bit = 0,
    @VerificationToken nvarchar(64) = NULL,
    @ExternalIssuerName_Clear bit = 0,
    @ExternalIssuerName nvarchar(255) = NULL,
    @ExternalReference_Clear bit = 0,
    @ExternalReference nvarchar(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Credential]
            (
                [ID],
                [SubjectID],
                [ProgramID],
                [IssuingApplicationID],
                [CredentialNumber],
                [SequenceNumber],
                [VersionLabel],
                [Status],
                [IssuedOn],
                [ExpiresOn],
                [IssuingSource],
                [ImportBatchID],
                [ImportKey],
                [Standing],
                [VerificationToken],
                [ExternalIssuerName],
                [ExternalReference]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SubjectID,
                @ProgramID,
                CASE WHEN @IssuingApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@IssuingApplicationID, NULL) END,
                @CredentialNumber,
                @SequenceNumber,
                @VersionLabel,
                ISNULL(@Status, 'Active'),
                @IssuedOn,
                @ExpiresOn,
                ISNULL(@IssuingSource, 'Application'),
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END,
                ISNULL(@Standing, 'Full'),
                CASE WHEN @VerificationToken_Clear = 1 THEN NULL ELSE ISNULL(@VerificationToken, NULL) END,
                CASE WHEN @ExternalIssuerName_Clear = 1 THEN NULL ELSE ISNULL(@ExternalIssuerName, NULL) END,
                CASE WHEN @ExternalReference_Clear = 1 THEN NULL ELSE ISNULL(@ExternalReference, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Credential]
            (
                [SubjectID],
                [ProgramID],
                [IssuingApplicationID],
                [CredentialNumber],
                [SequenceNumber],
                [VersionLabel],
                [Status],
                [IssuedOn],
                [ExpiresOn],
                [IssuingSource],
                [ImportBatchID],
                [ImportKey],
                [Standing],
                [VerificationToken],
                [ExternalIssuerName],
                [ExternalReference]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SubjectID,
                @ProgramID,
                CASE WHEN @IssuingApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@IssuingApplicationID, NULL) END,
                @CredentialNumber,
                @SequenceNumber,
                @VersionLabel,
                ISNULL(@Status, 'Active'),
                @IssuedOn,
                @ExpiresOn,
                ISNULL(@IssuingSource, 'Application'),
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END,
                ISNULL(@Standing, 'Full'),
                CASE WHEN @VerificationToken_Clear = 1 THEN NULL ELSE ISNULL(@VerificationToken, NULL) END,
                CASE WHEN @ExternalIssuerName_Clear = 1 THEN NULL ELSE ISNULL(@ExternalIssuerName, NULL) END,
                CASE WHEN @ExternalReference_Clear = 1 THEN NULL ELSE ISNULL(@ExternalReference, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwCredentials] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Credentials */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: spUpdateCredential
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Credential
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateCredential]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateCredential];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateCredential]
    @ID uniqueidentifier,
    @SubjectID uniqueidentifier = NULL,
    @ProgramID uniqueidentifier = NULL,
    @IssuingApplicationID_Clear bit = 0,
    @IssuingApplicationID uniqueidentifier = NULL,
    @CredentialNumber nvarchar(100) = NULL,
    @SequenceNumber int = NULL,
    @VersionLabel nvarchar(50) = NULL,
    @Status nvarchar(20) = NULL,
    @IssuedOn date = NULL,
    @ExpiresOn date = NULL,
    @IssuingSource nvarchar(20) = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL,
    @Standing nvarchar(20) = NULL,
    @VerificationToken_Clear bit = 0,
    @VerificationToken nvarchar(64) = NULL,
    @ExternalIssuerName_Clear bit = 0,
    @ExternalIssuerName nvarchar(255) = NULL,
    @ExternalReference_Clear bit = 0,
    @ExternalReference nvarchar(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Credential]
    SET
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ProgramID] = ISNULL(@ProgramID, [ProgramID]),
        [IssuingApplicationID] = CASE WHEN @IssuingApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@IssuingApplicationID, [IssuingApplicationID]) END,
        [CredentialNumber] = ISNULL(@CredentialNumber, [CredentialNumber]),
        [SequenceNumber] = ISNULL(@SequenceNumber, [SequenceNumber]),
        [VersionLabel] = ISNULL(@VersionLabel, [VersionLabel]),
        [Status] = ISNULL(@Status, [Status]),
        [IssuedOn] = ISNULL(@IssuedOn, [IssuedOn]),
        [ExpiresOn] = ISNULL(@ExpiresOn, [ExpiresOn]),
        [IssuingSource] = ISNULL(@IssuingSource, [IssuingSource]),
        [ImportBatchID] = CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, [ImportBatchID]) END,
        [ImportKey] = CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, [ImportKey]) END,
        [Standing] = ISNULL(@Standing, [Standing]),
        [VerificationToken] = CASE WHEN @VerificationToken_Clear = 1 THEN NULL ELSE ISNULL(@VerificationToken, [VerificationToken]) END,
        [ExternalIssuerName] = CASE WHEN @ExternalIssuerName_Clear = 1 THEN NULL ELSE ISNULL(@ExternalIssuerName, [ExternalIssuerName]) END,
        [ExternalReference] = CASE WHEN @ExternalReference_Clear = 1 THEN NULL ELSE ISNULL(@ExternalReference, [ExternalReference]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwCredentials] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwCredentials]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Credential table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateCredential]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateCredential];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateCredential
ON [${flyway:defaultSchema}].[Credential]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Credential]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Credential] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Credentials */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: spDeleteCredential
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Credential
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteCredential]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteCredential];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteCredential]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Credential]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Credentials */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] TO [cdp_Developer], [cdp_Integration];

/* SQL text to delete unneeded entity fields */
EXEC [${mjSchema}].[spDeleteUnneededEntityFields] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to update existing entity fields from schema (2 scoped entities) */
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @EntityIDs='02F0D154-9852-4DB0-82C5-18820344019C,600451BF-66CC-424D-B0ED-3D88261E60C4', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='sys,staging,dbo,${mjSchema},__mj_BizAppsCommon,__mj_BizAppsTasks,__mj_BizAppsCommittees,__mj_BizAppsCollaboration,__mj_BizAppsForms', @IncludedSchemaNames='${flyway:defaultSchema}';

