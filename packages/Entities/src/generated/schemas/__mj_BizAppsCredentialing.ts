import { z } from "zod";

/**
 * Keep a regular ZodObject while deferring field construction. Memoize the
 * shape because Zod can invoke its factory again on every .shape access.
 */
function deferredEntitySchema<Fields extends z.ZodRawShape>(build: () => ReturnType<typeof z.object<Fields>>) {
  type Schema = ReturnType<typeof build>;
  // Hosts without Zod 3's late.object keep ordinary eager construction.
  const lazyCreate = (z.ZodObject as typeof z.ZodObject & { lazycreate?: (shape: () => Fields) => Schema }).lazycreate;
  let fields: Fields | undefined;
  return lazyCreate ? lazyCreate(() => fields ??= build().shape) : build();
}


/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Accredited Credentials
 */
export const mjBizAppsCredentialingvwCredentialRegistrySchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Description: Unique identifier of the credential record.`),
    PersonID: z.string().nullable().describe(`
        * * Field Name: PersonID
        * * Display Name: Person
        * * SQL Data Type: uniqueidentifier
        * * Description: Unique identifier of the person holding this credential.`),
    ProgramID: z.string().describe(`
        * * Field Name: ProgramID
        * * Display Name: Program
        * * SQL Data Type: uniqueidentifier
        * * Description: Unique identifier of the credentialing program under which this credential was issued.`),
    CredentialCode: z.string().describe(`
        * * Field Name: CredentialCode
        * * Display Name: Credential Code
        * * SQL Data Type: nvarchar(20)
        * * Description: Prefix code of the credential issued by the program.`),
    CredentialName: z.string().describe(`
        * * Field Name: CredentialName
        * * Display Name: Credential Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Name of the credentialing program.`),
    IssuerName: z.string().nullable().describe(`
        * * Field Name: IssuerName
        * * Display Name: Issuer Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Name of the external issuing body or the accrediting organization.`),
    Status: z.string().describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Description: Current lifecycle status of the credential.`),
    IssuedAt: z.date().describe(`
        * * Field Name: IssuedAt
        * * Display Name: Issued At
        * * SQL Data Type: date
        * * Description: Effective issue or latest renewal date of the credential.`),
    ExpiresAt: z.date().describe(`
        * * Field Name: ExpiresAt
        * * Display Name: Expires At
        * * SQL Data Type: date
        * * Description: Date on which the current credential term expires.`),
  });
});

export type mjBizAppsCredentialingvwCredentialRegistryEntityType = z.infer<typeof mjBizAppsCredentialingvwCredentialRegistrySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Accrediting Organizations
 */
export const mjBizAppsCredentialingAccreditingOrganizationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    OrganizationID: z.string().describe(`
        * * Field Name: OrganizationID
        * * Display Name: Organization ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
        * * Description: The BizApps Common organization record for this accrediting body.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: The name of the accrediting body as shown on letters and certificates.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What this accrediting body does and whom it accredits.`),
    Status: z.union([z.literal('Active'), z.literal('Inactive')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
        * * Description: Whether the accrediting body is in use. An inactive body keeps its history but takes no new work.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Organization: z.string().nullable().describe(`
        * * Field Name: Organization
        * * Display Name: Organization
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingAccreditingOrganizationEntityType = z.infer<typeof mjBizAppsCredentialingAccreditingOrganizationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Agreement Statistics
 */
export const mjBizAppsCredentialingAgreementStatisticSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ProgramID: z.string().describe(`
        * * Field Name: ProgramID
        * * Display Name: Program
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
        * * Description: The program this statistic summarizes.`),
    LineageKey: z.string().describe(`
        * * Field Name: LineageKey
        * * Display Name: Lineage Key
        * * SQL Data Type: uniqueidentifier
        * * Description: Lineage key identifying the standard across program versions.`),
    Period: z.string().describe(`
        * * Field Name: Period
        * * Display Name: Period
        * * SQL Data Type: char(7)
        * * Description: Aggregation period: 'ALL' (space-padded) for lifetime totals, or YYYY-MM.`),
    AgreeCount: z.number().describe(`
        * * Field Name: AgreeCount
        * * Display Name: Agree Count
        * * SQL Data Type: int
        * * Description: Count of current Agree and Agree With Changes reactions.`),
    DisagreeCount: z.number().describe(`
        * * Field Name: DisagreeCount
        * * Display Name: Disagree Count
        * * SQL Data Type: int
        * * Description: Count of current Disagree reactions.`),
    ObservationCount: z.number().describe(`
        * * Field Name: ObservationCount
        * * Display Name: Observation Count
        * * SQL Data Type: int
        * * Description: Count of distinct reacted observations included in this statistic.`),
    ReviewerCount: z.number().describe(`
        * * Field Name: ReviewerCount
        * * Display Name: Reviewer Count
        * * SQL Data Type: int
        * * Description: Count of distinct reviewers who reacted in this bucket.`),
    AgreeRate: z.number().nullable().describe(`
        * * Field Name: AgreeRate
        * * Display Name: Agree Rate
        * * SQL Data Type: decimal(5, 4)
        * * Description: Share of reactions agreeing with AI observations, or NULL when no reactions exist.`),
    ReplayFloor: z.number().nullable().describe(`
        * * Field Name: ReplayFloor
        * * Display Name: Replay Floor
        * * SQL Data Type: decimal(5, 4)
        * * Description: Historical replay agreement floor recorded by the latest completed evaluation run.`),
    ComputedAt: z.date().describe(`
        * * Field Name: ComputedAt
        * * Display Name: Computed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this statistic was last computed.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Program: z.string().nullable().describe(`
        * * Field Name: Program
        * * Display Name: Program Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingAgreementStatisticEntityType = z.infer<typeof mjBizAppsCredentialingAgreementStatisticSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Application Checks
 */
export const mjBizAppsCredentialingApplicationCheckSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the application check.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this check applies to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ProgramVersionHookID: z.string().nullable().describe(`
        * * Field Name: ProgramVersionHookID
        * * Display Name: Program Version Hook
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Version Hooks (vwProgramVersionHooks.ID)
        * * Description: The version hook that produced this check, or NULL for non-hook checks.`),
    HookRunID: z.string().nullable().describe(`
        * * Field Name: HookRunID
        * * Display Name: Hook Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Hook Runs (vwHookRuns.ID)
        * * Description: The hook run that recorded this check, or NULL.`),
    StageCode: z.string().describe(`
        * * Field Name: StageCode
        * * Display Name: Stage Code
        * * SQL Data Type: nvarchar(30)
        * * Description: Application stage at which this check was recorded.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Display name of the check.`),
    Result: z.union([z.literal('Failed'), z.literal('Needs Review'), z.literal('Passed')]).describe(`
        * * Field Name: Result
        * * Display Name: Result
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Needs Review
    *   * Passed
        * * Description: Outcome of the check: Passed, Failed, or Needs Review.`),
    Summary: z.string().nullable().describe(`
        * * Field Name: Summary
        * * Display Name: Summary
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Summary explanation of the check result.`),
    EvidenceDocumentID: z.string().nullable().describe(`
        * * Field Name: EvidenceDocumentID
        * * Display Name: Evidence Document
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
        * * Description: Optional evidence document supporting this check result.`),
    RecordedAt: z.date().describe(`
        * * Field Name: RecordedAt
        * * Display Name: Recorded At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: Timestamp when this check result was recorded.`),
    IsCurrent: z.boolean().describe(`
        * * Field Name: IsCurrent
        * * Display Name: Is Current
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this check is the current result for its application and hook.`),
    OverriddenByUserID: z.string().nullable().describe(`
        * * Field Name: OverriddenByUserID
        * * Display Name: Overridden By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Staff user who overrode this check, or NULL if not overridden.`),
    OverriddenAt: z.date().nullable().describe(`
        * * Field Name: OverriddenAt
        * * Display Name: Overridden At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when staff overrode this check, or NULL.`),
    OverrideReason: z.string().nullable().describe(`
        * * Field Name: OverrideReason
        * * Display Name: Override Reason
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Staff-entered reason when overriding a blocking check.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ProgramVersionHook: z.string().nullable().describe(`
        * * Field Name: ProgramVersionHook
        * * Display Name: Program Version Hook Name
        * * SQL Data Type: nvarchar(255)`),
    HookRun: z.string().nullable().describe(`
        * * Field Name: HookRun
        * * Display Name: Hook Run
        * * SQL Data Type: nvarchar(200)`),
    EvidenceDocument: z.string().nullable().describe(`
        * * Field Name: EvidenceDocument
        * * Display Name: Evidence Document
        * * SQL Data Type: nvarchar(255)`),
    OverriddenByUser: z.string().nullable().describe(`
        * * Field Name: OverriddenByUser
        * * Display Name: Overridden By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingApplicationCheckEntityType = z.infer<typeof mjBizAppsCredentialingApplicationCheckSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Application Clock Pauses
 */
export const mjBizAppsCredentialingApplicationClockPauseSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application whose clock was paused.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Reason: z.string().describe(`
        * * Field Name: Reason
        * * Display Name: Reason
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Description of the information requested from the applicant.`),
    PausedByUserID: z.string().describe(`
        * * Field Name: PausedByUserID
        * * Display Name: Paused By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who paused the clock.`),
    PausedAt: z.date().describe(`
        * * Field Name: PausedAt
        * * Display Name: Paused At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the review clock was paused.`),
    ResumedByUserID: z.string().nullable().describe(`
        * * Field Name: ResumedByUserID
        * * Display Name: Resumed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who resumed the review clock.`),
    ResumedAt: z.date().nullable().describe(`
        * * Field Name: ResumedAt
        * * Display Name: Resumed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the review clock resumed, or NULL while paused.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    PausedByUser: z.string().nullable().describe(`
        * * Field Name: PausedByUser
        * * Display Name: Paused By User
        * * SQL Data Type: nvarchar(100)`),
    ResumedByUser: z.string().nullable().describe(`
        * * Field Name: ResumedByUser
        * * Display Name: Resumed By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingApplicationClockPauseEntityType = z.infer<typeof mjBizAppsCredentialingApplicationClockPauseSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Application Documents
 */
export const mjBizAppsCredentialingApplicationDocumentSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The submitted application this frozen document link belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set to match Application.SubjectID.`),
    EvidenceDocumentID: z.string().nullable().describe(`
        * * Field Name: EvidenceDocumentID
        * * Display Name: Evidence Document ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
        * * Description: The evidence document frozen into the application, when this entry references a file.`),
    DocumentAttestationID: z.string().nullable().describe(`
        * * Field Name: DocumentAttestationID
        * * Display Name: Document Attestation ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Attestations (vwDocumentAttestations.ID)
        * * Description: The document attestation frozen into the application, when this entry references an attestation.`),
    FrozenAt: z.date().describe(`
        * * Field Name: FrozenAt
        * * Display Name: Frozen At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this document link was frozen on submission.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ReportResponseID: z.string().nullable().describe(`
        * * Field Name: ReportResponseID
        * * Display Name: Report Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Report Responses (vwReportResponses.ID)
        * * Description: The report response that froze this document link, or NULL when frozen at initial submission.`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Detail
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    EvidenceDocument: z.string().nullable().describe(`
        * * Field Name: EvidenceDocument
        * * Display Name: Evidence Document
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingApplicationDocumentEntityType = z.infer<typeof mjBizAppsCredentialingApplicationDocumentSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Application Stage Changes
 */
export const mjBizAppsCredentialingApplicationStageChangeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application whose stage changed.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    FromStatus: z.string().describe(`
        * * Field Name: FromStatus
        * * Display Name: From Status
        * * SQL Data Type: nvarchar(30)
        * * Description: Application status prior to this transition.`),
    ToStatus: z.string().describe(`
        * * Field Name: ToStatus
        * * Display Name: To Status
        * * SQL Data Type: nvarchar(30)
        * * Description: Application status after this transition.`),
    ChangedByUserID: z.string().nullable().describe(`
        * * Field Name: ChangedByUserID
        * * Display Name: Changed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who triggered the transition, or NULL when performed by the automated sweep.`),
    ChangedAt: z.date().describe(`
        * * Field Name: ChangedAt
        * * Display Name: Changed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the stage transition occurred.`),
    Note: z.string().nullable().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional note recorded with this transition.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ChangedByUser: z.string().nullable().describe(`
        * * Field Name: ChangedByUser
        * * Display Name: Changed By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingApplicationStageChangeEntityType = z.infer<typeof mjBizAppsCredentialingApplicationStageChangeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Application Standard Scopes
 */
export const mjBizAppsCredentialingApplicationStandardScopeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the application standard scope entry.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The follow-up application whose scope includes this standard.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The version standard included in this follow-up application.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
  });
});

export type mjBizAppsCredentialingApplicationStandardScopeEntityType = z.infer<typeof mjBizAppsCredentialingApplicationStandardScopeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Applications
 */
export const mjBizAppsCredentialingApplicationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)
        * * Default Value: newsequentialid()`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject applying for the credential. Cannot be changed after creation.`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version this application is judged against. Cannot be changed after creation.`),
    Status: z.union([z.literal('Closed'), z.literal('Committee'), z.literal('Decided'), z.literal('Draft'), z.literal('Executive Sign-Off'), z.literal('In Review'), z.literal('Info Requested'), z.literal('Response to Report'), z.literal('Screening'), z.literal('Site Visit'), z.literal('Submitted'), z.literal('Team Report'), z.literal('Withdrawn')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Closed
    *   * Committee
    *   * Decided
    *   * Draft
    *   * Executive Sign-Off
    *   * In Review
    *   * Info Requested
    *   * Response to Report
    *   * Screening
    *   * Site Visit
    *   * Submitted
    *   * Team Report
    *   * Withdrawn
        * * Description: Current workflow stage of the application.`),
    IsHistorical: z.boolean().describe(`
        * * Field Name: IsHistorical
        * * Display Name: Is Historical
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this row represents imported historical application data.`),
    SubmittedAt: z.date().nullable().describe(`
        * * Field Name: SubmittedAt
        * * Display Name: Submitted At
        * * SQL Data Type: datetimeoffset
        * * Description: Server-stamped timestamp when the application was submitted.`),
    SubmittedByUserID: z.string().nullable().describe(`
        * * Field Name: SubmittedByUserID
        * * Display Name: Submitted By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The contact user who submitted the application.`),
    SubmissionDispatchedAt: z.date().nullable().describe(`
        * * Field Name: SubmissionDispatchedAt
        * * Display Name: Submission Dispatched At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when all post-submission subscribers completed successfully.`),
    SubmissionDispatchClaimID: z.string().nullable().describe(`
        * * Field Name: SubmissionDispatchClaimID
        * * Display Name: Submission Dispatch Claim ID
        * * SQL Data Type: uniqueidentifier
        * * Description: Identifier of the submission-dispatch attempt currently holding the claim.`),
    SubmissionDispatchClaimedAt: z.date().nullable().describe(`
        * * Field Name: SubmissionDispatchClaimedAt
        * * Display Name: Submission Dispatch Claimed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the current submission-dispatch claim was taken.`),
    SubmissionDispatchAttempts: z.number().describe(`
        * * Field Name: SubmissionDispatchAttempts
        * * Display Name: Submission Dispatch Attempts
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Number of submission-dispatch attempts made so far. Dispatch stops after 5.`),
    SubmissionDispatchNote: z.string().nullable().describe(`
        * * Field Name: SubmissionDispatchNote
        * * Display Name: Submission Dispatch Note
        * * SQL Data Type: nvarchar(500)
        * * Description: Staff-facing explanation recorded when submission dispatch stops retrying.`),
    SubjectSnapshot: z.string().nullable().describe(`
        * * Field Name: SubjectSnapshot
        * * Display Name: Subject Snapshot
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON snapshot of the subject's display name, type, email and party reference captured at submission.`),
    AttestationOfficerName: z.string().nullable().describe(`
        * * Field Name: AttestationOfficerName
        * * Display Name: Attestation Officer Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Name of the officer who signed the governing-body attestation.`),
    AttestationOfficerRole: z.string().nullable().describe(`
        * * Field Name: AttestationOfficerRole
        * * Display Name: Attestation Officer Role
        * * SQL Data Type: nvarchar(255)
        * * Description: Title or role of the officer who signed the governing-body attestation.`),
    AttestationApprovalDate: z.date().nullable().describe(`
        * * Field Name: AttestationApprovalDate
        * * Display Name: Attestation Approval Date
        * * SQL Data Type: date
        * * Description: Date the governing body approved the application.`),
    AttestationStatement: z.string().nullable().describe(`
        * * Field Name: AttestationStatement
        * * Display Name: Attestation Statement
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Exact attestation statement presented to and signed by the contact.`),
    AttestedByUserID: z.string().nullable().describe(`
        * * Field Name: AttestedByUserID
        * * Display Name: Attested By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The contact user who recorded the attestation.`),
    AttestedAt: z.date().nullable().describe(`
        * * Field Name: AttestedAt
        * * Display Name: Attested At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the attestation was recorded.`),
    WithdrawnAt: z.date().nullable().describe(`
        * * Field Name: WithdrawnAt
        * * Display Name: Withdrawn At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the application was withdrawn.`),
    WithdrawnByUserID: z.string().nullable().describe(`
        * * Field Name: WithdrawnByUserID
        * * Display Name: Withdrawn By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who withdrew the application.`),
    WithdrawalReason: z.string().nullable().describe(`
        * * Field Name: WithdrawalReason
        * * Display Name: Withdrawal Reason
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Reason recorded when the application was withdrawn.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    CycleID: z.string().nullable().describe(`
        * * Field Name: CycleID
        * * Display Name: Cycle
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Cycles (vwCycles.ID)
        * * Description: The renewal cycle this application serves, or NULL for an initial application.`),
    IsRenewal: z.boolean().describe(`
        * * Field Name: IsRenewal
        * * Display Name: Is Renewal
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this application is a renewal of an existing credential.`),
    StageEnteredAt: z.date().nullable().describe(`
        * * Field Name: StageEnteredAt
        * * Display Name: Stage Entered At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the application entered its current review stage.`),
    CommitteeWindowClosesAt: z.date().nullable().describe(`
        * * Field Name: CommitteeWindowClosesAt
        * * Display Name: Committee Window Closes At
        * * SQL Data Type: datetimeoffset
        * * Description: UTC timestamp when the committee passive approval window closes.`),
    DecidedAt: z.date().nullable().describe(`
        * * Field Name: DecidedAt
        * * Display Name: Decided At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the decision on this application was signed or recorded.`),
    ClosedByUserID: z.string().nullable().describe(`
        * * Field Name: ClosedByUserID
        * * Display Name: Closed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who closed this application.`),
    ImportBatchID: z.string().nullable().describe(`
        * * Field Name: ImportBatchID
        * * Display Name: Import Batch ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Import Batches (vwImportBatches.ID)
        * * Description: Import batch that created this historical application, when imported.`),
    ImportKey: z.string().nullable().describe(`
        * * Field Name: ImportKey
        * * Display Name: Import Key
        * * SQL Data Type: nvarchar(200)
        * * Description: Source key within the import batch for resumable idempotency.`),
    Kind: z.union([z.literal('Initial'), z.literal('Interim Report'), z.literal('Monitoring Report'), z.literal('Renewal'), z.literal('Substantive Change')]).describe(`
        * * Field Name: Kind
        * * Display Name: Kind
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Initial
    * * Value List Type: List
    * * Possible Values 
    *   * Initial
    *   * Interim Report
    *   * Monitoring Report
    *   * Renewal
    *   * Substantive Change
        * * Description: Application kind: Initial, Renewal, Monitoring Report, Interim Report, or Substantive Change.`),
    IntakeFormResponseID: z.string().nullable().describe(`
        * * Field Name: IntakeFormResponseID
        * * Display Name: Intake Form Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
        * * Description: Optional BizApps Forms response from which this application was created; unique when present.`),
    SpaceTypeID: z.string().describe(`
        * * Field Name: SpaceTypeID
        * * Display Name: Space Type
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Types (vwSpaceTypes.ID)`),
    ParentID: z.string().nullable().describe(`
        * * Field Name: ParentID
        * * Display Name: Parent
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)`),
    OwnerID: z.string().describe(`
        * * Field Name: OwnerID
        * * Display Name: Owner
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)`),
    InheritsMembership: z.boolean().describe(`
        * * Field Name: InheritsMembership
        * * Display Name: Inherits Membership
        * * SQL Data Type: bit`),
    AgentRetrieval: z.string().describe(`
        * * Field Name: AgentRetrieval
        * * Display Name: Agent Retrieval
        * * SQL Data Type: nvarchar(30)`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset`),
    ClosedAt: z.date().nullable().describe(`
        * * Field Name: ClosedAt
        * * Display Name: Closed At
        * * SQL Data Type: datetimeoffset`),
    AllowParentAssignees: z.boolean().describe(`
        * * Field Name: AllowParentAssignees
        * * Display Name: Allow Parent Assignees
        * * SQL Data Type: bit`),
    PlannedCloseAt: z.date().nullable().describe(`
        * * Field Name: PlannedCloseAt
        * * Display Name: Planned Close At
        * * SQL Data Type: datetimeoffset`),
    IconClass: z.string().nullable().describe(`
        * * Field Name: IconClass
        * * Display Name: Icon Class
        * * SQL Data Type: nvarchar(100)`),
    Color: z.string().nullable().describe(`
        * * Field Name: Color
        * * Display Name: Color
        * * SQL Data Type: nvarchar(50)`),
    BackgroundImageURL: z.string().nullable().describe(`
        * * Field Name: BackgroundImageURL
        * * Display Name: Background Image URL
        * * SQL Data Type: nvarchar(1000)`),
    Configuration: z.string().nullable().describe(`
        * * Field Name: Configuration
        * * Display Name: Configuration
        * * SQL Data Type: nvarchar(MAX)`),
    StatusID: z.string().nullable().describe(`
        * * Field Name: StatusID
        * * Display Name: Status ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Type Status (vwSpaceTypeStatus.ID)`),
    ImageURL: z.string().nullable().describe(`
        * * Field Name: ImageURL
        * * Display Name: Image URL
        * * SQL Data Type: nvarchar(MAX)`),
    PriorityLevel: z.string().describe(`
        * * Field Name: PriorityLevel
        * * Display Name: Priority Level
        * * SQL Data Type: nvarchar(20)`),
    ObjectiveSummary: z.string().nullable().describe(`
        * * Field Name: ObjectiveSummary
        * * Display Name: Objective Summary
        * * SQL Data Type: nvarchar(500)`),
    KpiTargetSummary: z.string().nullable().describe(`
        * * Field Name: KpiTargetSummary
        * * Display Name: Kpi Target Summary
        * * SQL Data Type: nvarchar(500)`),
    CalendarSyncProvider: z.string().describe(`
        * * Field Name: CalendarSyncProvider
        * * Display Name: Calendar Sync Provider
        * * SQL Data Type: nvarchar(20)`),
    CalendarSyncBindingID: z.string().nullable().describe(`
        * * Field Name: CalendarSyncBindingID
        * * Display Name: Calendar Sync Binding
        * * SQL Data Type: nvarchar(450)`),
    AssistantIndexingPolicy: z.string().describe(`
        * * Field Name: AssistantIndexingPolicy
        * * Display Name: Assistant Indexing Policy
        * * SQL Data Type: nvarchar(20)`),
    ContactPrivacyLevel: z.string().describe(`
        * * Field Name: ContactPrivacyLevel
        * * Display Name: Contact Privacy Level
        * * SQL Data Type: nvarchar(20)`),
    OrganizationID: z.string().nullable().describe(`
        * * Field Name: OrganizationID
        * * Display Name: Organization
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
    SubmittedByUser: z.string().nullable().describe(`
        * * Field Name: SubmittedByUser
        * * Display Name: Submitted By User
        * * SQL Data Type: nvarchar(100)`),
    AttestedByUser: z.string().nullable().describe(`
        * * Field Name: AttestedByUser
        * * Display Name: Attested By User
        * * SQL Data Type: nvarchar(100)`),
    WithdrawnByUser: z.string().nullable().describe(`
        * * Field Name: WithdrawnByUser
        * * Display Name: Withdrawn By User
        * * SQL Data Type: nvarchar(100)`),
    ClosedByUser: z.string().nullable().describe(`
        * * Field Name: ClosedByUser
        * * Display Name: Closed By
        * * SQL Data Type: nvarchar(100)`),
    ImportBatch: z.string().nullable().describe(`
        * * Field Name: ImportBatch
        * * Display Name: Import Batch
        * * SQL Data Type: nvarchar(255)`),
    IntakeFormResponse: z.string().nullable().describe(`
        * * Field Name: IntakeFormResponse
        * * Display Name: Intake Form Response Details
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingApplicationEntityType = z.infer<typeof mjBizAppsCredentialingApplicationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Assessment Results
 */
export const mjBizAppsCredentialingAssessmentResultSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the assessment result.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this assessment result belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The credentialing subject of the application, server-set.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The Assessment standard that this result satisfies or fails.`),
    Source: z.string().describe(`
        * * Field Name: Source
        * * Display Name: Source
        * * SQL Data Type: nvarchar(100)
        * * Description: Source that produced the result, such as Oral Board, Caliber, or an external assessment provider.`),
    ExternalReference: z.string().nullable().describe(`
        * * Field Name: ExternalReference
        * * Display Name: External Reference
        * * SQL Data Type: nvarchar(255)
        * * Description: Optional identifier in the external assessment system.`),
    RubricEvaluationID: z.string().nullable().describe(`
        * * Field Name: RubricEvaluationID
        * * Display Name: Rubric Evaluation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Rubric Evaluations (vwRubricEvaluations.ID)
        * * Description: Optional MemberJunction RubricEvaluation backing a rubric-scored assessment result.`),
    Score: z.number().nullable().describe(`
        * * Field Name: Score
        * * Display Name: Score
        * * SQL Data Type: decimal(5, 4)
        * * Description: Optional normalized score from 0 to 1 for the assessment.`),
    Passed: z.boolean().describe(`
        * * Field Name: Passed
        * * Display Name: Passed
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether the assessment result passed.`),
    RecordedAt: z.date().describe(`
        * * Field Name: RecordedAt
        * * Display Name: Recorded At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: Timestamp when the assessment result was recorded.`),
    RecordedByUserID: z.string().nullable().describe(`
        * * Field Name: RecordedByUserID
        * * Display Name: Recorded By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: User who recorded the assessment result manually, or NULL when recorded by automation or an add-on.`),
    HookRunID: z.string().nullable().describe(`
        * * Field Name: HookRunID
        * * Display Name: Hook Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Hook Runs (vwHookRuns.ID)
        * * Description: Optional HookRun that recorded this assessment result, or NULL.`),
    IsCurrent: z.boolean().describe(`
        * * Field Name: IsCurrent
        * * Display Name: Is Current
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this row is the current assessment result for its application and standard.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    RecordedByUser: z.string().nullable().describe(`
        * * Field Name: RecordedByUser
        * * Display Name: Recorded By User Name
        * * SQL Data Type: nvarchar(100)`),
    HookRun: z.string().nullable().describe(`
        * * Field Name: HookRun
        * * Display Name: Hook Run
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsCredentialingAssessmentResultEntityType = z.infer<typeof mjBizAppsCredentialingAssessmentResultSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Committee Objections
 */
export const mjBizAppsCredentialingCommitteeObjectionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application against which the objection was raised.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    RaisedByUserID: z.string().describe(`
        * * Field Name: RaisedByUserID
        * * Display Name: Raised By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The committee member who raised this objection.`),
    Note: z.string().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Written reason for the committee objection.`),
    Status: z.union([z.literal('Open'), z.literal('Resolved')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Open
    *   * Resolved
        * * Description: Whether this objection is still open or has been resolved.`),
    Outcome: z.string().nullable().describe(`
        * * Field Name: Outcome
        * * Display Name: Outcome
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Staff-recorded resolution outcome.`),
    ResolvedByUserID: z.string().nullable().describe(`
        * * Field Name: ResolvedByUserID
        * * Display Name: Resolved By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who resolved this objection.`),
    ResolvedAt: z.date().nullable().describe(`
        * * Field Name: ResolvedAt
        * * Display Name: Resolved At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this objection was resolved.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    RaisedByUser: z.string().nullable().describe(`
        * * Field Name: RaisedByUser
        * * Display Name: Raised By User
        * * SQL Data Type: nvarchar(100)`),
    ResolvedByUser: z.string().nullable().describe(`
        * * Field Name: ResolvedByUser
        * * Display Name: Resolved By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingCommitteeObjectionEntityType = z.infer<typeof mjBizAppsCredentialingCommitteeObjectionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Credential Scopes
 */
export const mjBizAppsCredentialingCredentialScopeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the credential scope entry.`),
    CredentialID: z.string().describe(`
        * * Field Name: CredentialID
        * * Display Name: Credential
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
        * * Description: The credential covering this organization site.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject holding the credential, server-set.`),
    OrganizationID: z.string().describe(`
        * * Field Name: OrganizationID
        * * Display Name: Organization ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
        * * Description: The BizApps Common organization representing the covered site.`),
    Label: z.string().describe(`
        * * Field Name: Label
        * * Display Name: Label
        * * SQL Data Type: nvarchar(255)
        * * Description: Display label of the covered site copied at issuance.`),
    RemovedOn: z.date().nullable().describe(`
        * * Field Name: RemovedOn
        * * Display Name: Removed On
        * * SQL Data Type: date
        * * Description: Date the site was removed from credential scope, or NULL while covered.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Credential: z.string().nullable().describe(`
        * * Field Name: Credential
        * * Display Name: Credential
        * * SQL Data Type: nvarchar(100)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Organization: z.string().nullable().describe(`
        * * Field Name: Organization
        * * Display Name: Organization
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingCredentialScopeEntityType = z.infer<typeof mjBizAppsCredentialingCredentialScopeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Credential Status Changes
 */
export const mjBizAppsCredentialingCredentialStatusChangeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    CredentialID: z.string().describe(`
        * * Field Name: CredentialID
        * * Display Name: Credential
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
        * * Description: The credential whose status changed.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject holding the credential, server-set.`),
    FromStatus: z.string().describe(`
        * * Field Name: FromStatus
        * * Display Name: From Status
        * * SQL Data Type: nvarchar(20)
        * * Description: Credential status prior to this change.`),
    ToStatus: z.string().describe(`
        * * Field Name: ToStatus
        * * Display Name: To Status
        * * SQL Data Type: nvarchar(20)
        * * Description: Credential status after this change.`),
    Reason: z.string().describe(`
        * * Field Name: Reason
        * * Display Name: Reason
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Written reason for the status change.`),
    ChangedByUserID: z.string().nullable().describe(`
        * * Field Name: ChangedByUserID
        * * Display Name: Changed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who performed the status change, or NULL for automated expiry.`),
    ChangedAt: z.date().describe(`
        * * Field Name: ChangedAt
        * * Display Name: Changed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the status change occurred.`),
    ChangeKind: z.union([z.literal('Standing'), z.literal('Status')]).describe(`
        * * Field Name: ChangeKind
        * * Display Name: Change Kind
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Status
    * * Value List Type: List
    * * Possible Values 
    *   * Standing
    *   * Status
        * * Description: Whether this audit entry records a lifecycle Status change or a Standing change.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Credential: z.string().nullable().describe(`
        * * Field Name: Credential
        * * Display Name: Credential
        * * SQL Data Type: nvarchar(100)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ChangedByUser: z.string().nullable().describe(`
        * * Field Name: ChangedByUser
        * * Display Name: Changed By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingCredentialStatusChangeEntityType = z.infer<typeof mjBizAppsCredentialingCredentialStatusChangeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Credentials
 */
export const mjBizAppsCredentialingCredentialSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject holding this credential.`),
    ProgramID: z.string().describe(`
        * * Field Name: ProgramID
        * * Display Name: Program
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
        * * Description: The program under which this credential was issued.`),
    IssuingApplicationID: z.string().nullable().describe(`
        * * Field Name: IssuingApplicationID
        * * Display Name: Issuing Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application whose approval initially issued this credential, or NULL for imported credentials.`),
    CredentialNumber: z.string().describe(`
        * * Field Name: CredentialNumber
        * * Display Name: Credential Number
        * * SQL Data Type: nvarchar(100)
        * * Description: Globally unique formatted credential number.`),
    SequenceNumber: z.number().describe(`
        * * Field Name: SequenceNumber
        * * Display Name: Sequence Number
        * * SQL Data Type: int
        * * Description: Per-program sequential integer allocated when this credential was issued.`),
    VersionLabel: z.string().describe(`
        * * Field Name: VersionLabel
        * * Display Name: Version Label
        * * SQL Data Type: nvarchar(50)
        * * Description: Label of the program version under which the credential was most recently issued or renewed.`),
    Status: z.union([z.literal('Active'), z.literal('Expired'), z.literal('Revoked'), z.literal('Suspended')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Expired
    *   * Revoked
    *   * Suspended
        * * Description: Current lifecycle status of the credential.`),
    IssuedOn: z.date().describe(`
        * * Field Name: IssuedOn
        * * Display Name: Issued On
        * * SQL Data Type: date
        * * Description: Effective issue or latest renewal date.`),
    ExpiresOn: z.date().describe(`
        * * Field Name: ExpiresOn
        * * Display Name: Expires On
        * * SQL Data Type: date
        * * Description: Date on which the current credential term expires.`),
    IssuingSource: z.union([z.literal('Application'), z.literal('External Issuer'), z.literal('Import')]).describe(`
        * * Field Name: IssuingSource
        * * Display Name: Issuing Source
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Application
    * * Value List Type: List
    * * Possible Values 
    *   * Application
    *   * External Issuer
    *   * Import
        * * Description: Whether this credential was issued from an application or imported.`),
    ImportBatchID: z.string().nullable().describe(`
        * * Field Name: ImportBatchID
        * * Display Name: Import Batch
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Import Batches (vwImportBatches.ID)
        * * Description: Import batch that created this credential, when imported.`),
    ImportKey: z.string().nullable().describe(`
        * * Field Name: ImportKey
        * * Display Name: Import Key
        * * SQL Data Type: nvarchar(200)
        * * Description: Source key within the import batch for resumable idempotency.`),
    Standing: z.union([z.literal('Conditional'), z.literal('Full'), z.literal('Probation')]).describe(`
        * * Field Name: Standing
        * * Display Name: Standing
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Full
    * * Value List Type: List
    * * Possible Values 
    *   * Conditional
    *   * Full
    *   * Probation
        * * Description: Current accreditation standing of the credential: Full, Conditional, or Probation.`),
    VerificationToken: z.string().nullable().describe(`
        * * Field Name: VerificationToken
        * * Display Name: Verification Token
        * * SQL Data Type: nvarchar(64)
        * * Description: Opaque 64-character hex token for the public credential verification page, minted at issue and re-minted on signature.`),
    ExternalIssuerName: z.string().nullable().describe(`
        * * Field Name: ExternalIssuerName
        * * Display Name: External Issuer Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Name of the external issuing body when IssuingSource is External Issuer.`),
    ExternalReference: z.string().nullable().describe(`
        * * Field Name: ExternalReference
        * * Display Name: External Reference
        * * SQL Data Type: nvarchar(255)
        * * Description: External registry or certificate identifier when IssuingSource is External Issuer.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Program: z.string().nullable().describe(`
        * * Field Name: Program
        * * Display Name: Program Name
        * * SQL Data Type: nvarchar(255)`),
    IssuingApplication: z.string().nullable().describe(`
        * * Field Name: IssuingApplication
        * * Display Name: Issuing Application Name
        * * SQL Data Type: nvarchar(200)`),
    ImportBatch: z.string().nullable().describe(`
        * * Field Name: ImportBatch
        * * Display Name: Import Batch
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingCredentialEntityType = z.infer<typeof mjBizAppsCredentialingCredentialSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Cycles
 */
export const mjBizAppsCredentialingCycleSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    CredentialID: z.string().describe(`
        * * Field Name: CredentialID
        * * Display Name: Credential
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
        * * Description: The credential this renewal cycle belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject holding the credential, server-set.`),
    WindowOpensOn: z.date().describe(`
        * * Field Name: WindowOpensOn
        * * Display Name: Window Opens On
        * * SQL Data Type: date
        * * Description: Date on which the renewal window opens.`),
    WindowClosesOn: z.date().describe(`
        * * Field Name: WindowClosesOn
        * * Display Name: Window Closes On
        * * SQL Data Type: date
        * * Description: Date on which the renewal window closes (credential expiry date).`),
    Status: z.union([z.literal('Closed'), z.literal('Open'), z.literal('Pending')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Closed
    *   * Open
    *   * Pending
        * * Description: Lifecycle status of the renewal cycle: Pending, Open or Closed.`),
    OpenedAt: z.date().nullable().describe(`
        * * Field Name: OpenedAt
        * * Display Name: Opened At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the renewal cycle opened.`),
    ClosedAt: z.date().nullable().describe(`
        * * Field Name: ClosedAt
        * * Display Name: Closed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the renewal cycle closed.`),
    LastReminderLeadDays: z.number().nullable().describe(`
        * * Field Name: LastReminderLeadDays
        * * Display Name: Last Reminder Lead Days
        * * SQL Data Type: int
        * * Description: Smallest reminder lead days already sent for this cycle.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Credential: z.string().nullable().describe(`
        * * Field Name: Credential
        * * Display Name: Credential
        * * SQL Data Type: nvarchar(100)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingCycleEntityType = z.infer<typeof mjBizAppsCredentialingCycleSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Decision Condition Standards
 */
export const mjBizAppsCredentialingDecisionConditionStandardSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the condition standard link.`),
    DecisionConditionID: z.string().describe(`
        * * Field Name: DecisionConditionID
        * * Display Name: Decision Condition
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decision Conditions (vwDecisionConditions.ID)
        * * Description: The decision condition that references this standard lineage.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the decision condition, server-set.`),
    StandardLineageKey: z.string().describe(`
        * * Field Name: StandardLineageKey
        * * Display Name: Standard Lineage Key
        * * SQL Data Type: nvarchar(100)
        * * Description: Stable lineage key of the standard to include in a monitoring follow-up.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingDecisionConditionStandardEntityType = z.infer<typeof mjBizAppsCredentialingDecisionConditionStandardSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Decision Conditions
 */
export const mjBizAppsCredentialingDecisionConditionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the decision condition.`),
    DecisionID: z.string().describe(`
        * * Field Name: DecisionID
        * * Display Name: Decision
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
        * * Description: The decision this condition belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the decision, server-set.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Display ordering within the decision.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Text of the condition the subject must satisfy.`),
    DueOn: z.date().describe(`
        * * Field Name: DueOn
        * * Display Name: Due On
        * * SQL Data Type: date
        * * Description: Calendar date by which the condition is due.`),
    Status: z.union([z.literal('Met'), z.literal('Not Met'), z.literal('Open'), z.literal('Submitted'), z.literal('Waived')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Met
    *   * Not Met
    *   * Open
    *   * Submitted
    *   * Waived
        * * Description: Fulfillment status: Open, Submitted, Met, Not Met, or Waived.`),
    MonitoringApplicationID: z.string().nullable().describe(`
        * * Field Name: MonitoringApplicationID
        * * Display Name: Monitoring Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: Live or completed Monitoring Report follow-up application addressing this condition, or NULL.`),
    ResolvedByUserID: z.string().nullable().describe(`
        * * Field Name: ResolvedByUserID
        * * Display Name: Resolved By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Staff user who resolved or waived this condition, or NULL while unresolved.`),
    ResolvedAt: z.date().nullable().describe(`
        * * Field Name: ResolvedAt
        * * Display Name: Resolved At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the condition was resolved or waived.`),
    ResolutionNote: z.string().nullable().describe(`
        * * Field Name: ResolutionNote
        * * Display Name: Resolution Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional staff explanation recorded when resolving or waiving the condition.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Decision: z.string().nullable().describe(`
        * * Field Name: Decision
        * * Display Name: Decision
        * * SQL Data Type: nvarchar(20)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    MonitoringApplication: z.string().nullable().describe(`
        * * Field Name: MonitoringApplication
        * * Display Name: Monitoring Application
        * * SQL Data Type: nvarchar(200)`),
    ResolvedByUser: z.string().nullable().describe(`
        * * Field Name: ResolvedByUser
        * * Display Name: Resolved By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingDecisionConditionEntityType = z.infer<typeof mjBizAppsCredentialingDecisionConditionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Decision Scopes
 */
export const mjBizAppsCredentialingDecisionScopeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the decision scope entry.`),
    DecisionID: z.string().describe(`
        * * Field Name: DecisionID
        * * Display Name: Decision
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
        * * Description: The decision that covers this organization site.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the decision, server-set.`),
    OrganizationID: z.string().describe(`
        * * Field Name: OrganizationID
        * * Display Name: Organization ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
        * * Description: The BizApps Common organization representing the covered site.`),
    Label: z.string().describe(`
        * * Field Name: Label
        * * Display Name: Label
        * * SQL Data Type: nvarchar(255)
        * * Description: Snapshot display label of the covered site at decision time.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Decision: z.string().nullable().describe(`
        * * Field Name: Decision
        * * Display Name: Decision
        * * SQL Data Type: nvarchar(20)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Organization: z.string().nullable().describe(`
        * * Field Name: Organization
        * * Display Name: Organization
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingDecisionScopeEntityType = z.infer<typeof mjBizAppsCredentialingDecisionScopeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Decisions
 */
export const mjBizAppsCredentialingDecisionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The single application this decision belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Outcome: z.union([z.literal('Approved'), z.literal('Deferred'), z.literal('Denied')]).nullable().describe(`
        * * Field Name: Outcome
        * * Display Name: Outcome
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Approved
    *   * Deferred
    *   * Denied
        * * Description: Credentialing decision outcome: Approved, Deferred or Denied.`),
    Conditions: z.string().nullable().describe(`
        * * Field Name: Conditions
        * * Display Name: Conditions
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional conditions attached to the decision.`),
    EffectiveDate: z.date().nullable().describe(`
        * * Field Name: EffectiveDate
        * * Display Name: Effective Date
        * * SQL Data Type: date
        * * Description: Effective date of the decision and of any issued credential.`),
    LetterText: z.string().nullable().describe(`
        * * Field Name: LetterText
        * * Display Name: Letter Text
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Finalized decision letter body text rendered into the PDF upon signing.`),
    LetterFileID: z.string().nullable().describe(`
        * * Field Name: LetterFileID
        * * Display Name: Letter File
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
        * * Description: The MemberJunction File record holding the signed decision letter PDF.`),
    LetterHash: z.string().nullable().describe(`
        * * Field Name: LetterHash
        * * Display Name: Letter Hash
        * * SQL Data Type: char(64)
        * * Description: SHA-256 hex digest of the stored decision letter PDF.`),
    Status: z.union([z.literal('Draft'), z.literal('Signed'), z.literal('With Executive')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Draft
    *   * Signed
    *   * With Executive
        * * Description: Workflow state of the decision: Draft, With Executive or Signed.`),
    SignedByUserID: z.string().nullable().describe(`
        * * Field Name: SignedByUserID
        * * Display Name: Signed By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who signed or recorded this decision.`),
    SignedAt: z.date().nullable().describe(`
        * * Field Name: SignedAt
        * * Display Name: Signed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the decision was signed or recorded.`),
    SignerName: z.string().nullable().describe(`
        * * Field Name: SignerName
        * * Display Name: Signer Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Snapshot of the signer's name at signing time.`),
    SignerTitle: z.string().nullable().describe(`
        * * Field Name: SignerTitle
        * * Display Name: Signer Title
        * * SQL Data Type: nvarchar(255)
        * * Description: Snapshot of the signer's title at signing time.`),
    ReturnedAt: z.date().nullable().describe(`
        * * Field Name: ReturnedAt
        * * Display Name: Returned At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the decision was most recently returned from executive sign-off to draft.`),
    ReturnNote: z.string().nullable().describe(`
        * * Field Name: ReturnNote
        * * Display Name: Return Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Reason noted when returning the decision to draft.`),
    IsImported: z.boolean().describe(`
        * * Field Name: IsImported
        * * Display Name: Is Imported
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this decision was imported with historical application data.`),
    SupersedesDecisionID: z.string().nullable().describe(`
        * * Field Name: SupersedesDecisionID
        * * Display Name: Supersedes Decision
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
        * * Description: Earlier decision superseded by this decision, if any.`),
    ProgramOutcomeID: z.string().nullable().describe(`
        * * Field Name: ProgramOutcomeID
        * * Display Name: Program Outcome
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Outcomes (vwProgramOutcomes.ID)
        * * Description: Program outcome chosen for this decision, supplying its wording and credential standing.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    LetterFile: z.string().nullable().describe(`
        * * Field Name: LetterFile
        * * Display Name: Letter File Name
        * * SQL Data Type: nvarchar(500)`),
    SignedByUser: z.string().nullable().describe(`
        * * Field Name: SignedByUser
        * * Display Name: Signed By User Name
        * * SQL Data Type: nvarchar(100)`),
    SupersedesDecision: z.string().nullable().describe(`
        * * Field Name: SupersedesDecision
        * * Display Name: Supersedes Decision
        * * SQL Data Type: nvarchar(20)`),
    ProgramOutcome: z.string().nullable().describe(`
        * * Field Name: ProgramOutcome
        * * Display Name: Program Outcome
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingDecisionEntityType = z.infer<typeof mjBizAppsCredentialingDecisionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Document Attestations
 */
export const mjBizAppsCredentialingDocumentAttestationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject this attestation is recorded for.`),
    DocumentRequirementID: z.string().describe(`
        * * Field Name: DocumentRequirementID
        * * Display Name: Document Requirement ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Requirements (vwDocumentRequirements.ID)
        * * Description: The document requirement satisfied by this attestation.`),
    Statement: z.string().describe(`
        * * Field Name: Statement
        * * Display Name: Statement
        * * SQL Data Type: nvarchar(MAX)
        * * Description: The statement attested to by the contact.`),
    AttestedByUserID: z.string().describe(`
        * * Field Name: AttestedByUserID
        * * Display Name: Attested By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who recorded this attestation.`),
    AttestedAt: z.date().describe(`
        * * Field Name: AttestedAt
        * * Display Name: Attested At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this attestation was recorded.`),
    IsSuperseded: z.boolean().describe(`
        * * Field Name: IsSuperseded
        * * Display Name: Is Superseded
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether a later attestation or upload replaced this record.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject Name
        * * SQL Data Type: nvarchar(255)`),
    DocumentRequirement: z.string().nullable().describe(`
        * * Field Name: DocumentRequirement
        * * Display Name: Document Requirement
        * * SQL Data Type: nvarchar(255)`),
    AttestedByUser: z.string().nullable().describe(`
        * * Field Name: AttestedByUser
        * * Display Name: Attested By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingDocumentAttestationEntityType = z.infer<typeof mjBizAppsCredentialingDocumentAttestationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Document Requirements
 */
export const mjBizAppsCredentialingDocumentRequirementSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version this document requirement belongs to.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: The name of the document, for example "Bylaws", unique within its version.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What the document is and what it should contain.`),
    IsRequired: z.boolean().describe(`
        * * Field Name: IsRequired
        * * Display Name: Is Required
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether an application is incomplete without this document.`),
    SensitivityPolicy: z.union([z.literal('Normal'), z.literal('Restricted Allowed')]).describe(`
        * * Field Name: SensitivityPolicy
        * * Display Name: Sensitivity Policy
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Normal
    * * Value List Type: List
    * * Possible Values 
    *   * Normal
    *   * Restricted Allowed
        * * Description: Whether the applicant may mark this document restricted, so that it is handled outside the system.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: The position of the document in the list, lowest first.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version Name
        * * SQL Data Type: nvarchar(50)`),
  });
});

export type mjBizAppsCredentialingDocumentRequirementEntityType = z.infer<typeof mjBizAppsCredentialingDocumentRequirementSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Evaluation Matches
 */
export const mjBizAppsCredentialingEvaluationMatchSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    EvaluationRunID: z.string().describe(`
        * * Field Name: EvaluationRunID
        * * Display Name: Evaluation Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evaluation Runs (vwEvaluationRuns.ID)
        * * Description: The evaluation run this comparison belongs to.`),
    LineageKey: z.string().describe(`
        * * Field Name: LineageKey
        * * Display Name: Lineage Key
        * * SQL Data Type: uniqueidentifier
        * * Description: Lineage key of the standard compared.`),
    AgentObservationID: z.string().nullable().describe(`
        * * Field Name: AgentObservationID
        * * Display Name: Agent Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: The replay-lane agent observation compared, or NULL when unmatched.`),
    HumanObservationID: z.string().nullable().describe(`
        * * Field Name: HumanObservationID
        * * Display Name: Human Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: The imported human observation compared, or NULL when unmatched.`),
    Verdict: z.union([z.literal('No Match'), z.literal('Related Issue'), z.literal('Same Issue')]).describe(`
        * * Field Name: Verdict
        * * Display Name: Verdict
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * No Match
    *   * Related Issue
    *   * Same Issue
        * * Description: Equivalence verdict returned by the replay judge.`),
    JudgePromptRunID: z.string().nullable().describe(`
        * * Field Name: JudgePromptRunID
        * * Display Name: Judge Prompt Run ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
        * * Description: The MemberJunction AI prompt run for the replay judge call.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    EvaluationRun: z.string().nullable().describe(`
        * * Field Name: EvaluationRun
        * * Display Name: Evaluation Run
        * * SQL Data Type: char(64)`),
    AgentObservation: z.string().nullable().describe(`
        * * Field Name: AgentObservation
        * * Display Name: Agent Observation
        * * SQL Data Type: nvarchar(20)`),
    HumanObservation: z.string().nullable().describe(`
        * * Field Name: HumanObservation
        * * Display Name: Human Observation
        * * SQL Data Type: nvarchar(20)`),
    JudgePromptRun: z.string().nullable().describe(`
        * * Field Name: JudgePromptRun
        * * Display Name: Judge Prompt Run
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingEvaluationMatchEntityType = z.infer<typeof mjBizAppsCredentialingEvaluationMatchSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Evaluation Runs
 */
export const mjBizAppsCredentialingEvaluationRunSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version evaluated in this replay run.`),
    StartedByUserID: z.string().describe(`
        * * Field Name: StartedByUserID
        * * Display Name: Started By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who initiated this evaluation run.`),
    Status: z.union([z.literal('Complete'), z.literal('Could Not Run'), z.literal('Failed'), z.literal('Pending'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Could Not Run
    *   * Failed
    *   * Pending
    *   * Running
        * * Description: Current lifecycle state of the evaluation run.`),
    ConfigurationHash: z.string().describe(`
        * * Field Name: ConfigurationHash
        * * Display Name: Configuration Hash
        * * SQL Data Type: char(64)
        * * Description: SHA-256 hash pinning the prompt template, model configuration and program version.`),
    ApplicationsPlanned: z.number().describe(`
        * * Field Name: ApplicationsPlanned
        * * Display Name: Applications Planned
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Total historical applications planned for replay in this run.`),
    ApplicationsDone: z.number().describe(`
        * * Field Name: ApplicationsDone
        * * Display Name: Applications Done
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Number of historical applications whose replay runs have finished.`),
    PairsJudged: z.number().describe(`
        * * Field Name: PairsJudged
        * * Display Name: Pairs Judged
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Number of observation pairs compared by the equivalence judge.`),
    Agreement: z.number().nullable().describe(`
        * * Field Name: Agreement
        * * Display Name: Agreement
        * * SQL Data Type: decimal(5, 4)
        * * Description: Overall agreement rate measured across judged pairs in this evaluation.`),
    Note: z.string().nullable().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(500)
        * * Description: User-facing status note or failure reason for the evaluation run.`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when evaluation processing began.`),
    FinishedAt: z.date().nullable().describe(`
        * * Field Name: FinishedAt
        * * Display Name: Finished At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when evaluation processing completed or stopped.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
    StartedByUser: z.string().nullable().describe(`
        * * Field Name: StartedByUser
        * * Display Name: Started By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingEvaluationRunEntityType = z.infer<typeof mjBizAppsCredentialingEvaluationRunSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Evidence Documents
 */
export const mjBizAppsCredentialingEvidenceDocumentSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject that owns this document. Cannot be changed after creation.`),
    DocumentRequirementID: z.string().nullable().describe(`
        * * Field Name: DocumentRequirementID
        * * Display Name: Document Requirement ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Requirements (vwDocumentRequirements.ID)
        * * Description: The document requirement this upload fulfills, or NULL for a general upload.`),
    FileID: z.string().describe(`
        * * Field Name: FileID
        * * Display Name: File ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
        * * Description: The underlying MemberJunction File record storing the uploaded bytes.`),
    FileName: z.string().describe(`
        * * Field Name: FileName
        * * Display Name: File Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Sanitized original file name as uploaded.`),
    ContentType: z.string().describe(`
        * * Field Name: ContentType
        * * Display Name: Content Type
        * * SQL Data Type: nvarchar(150)
        * * Description: MIME content type of the uploaded file.`),
    SizeBytes: z.number().describe(`
        * * Field Name: SizeBytes
        * * Display Name: Size Bytes
        * * SQL Data Type: bigint
        * * Description: Size of the uploaded file in bytes.`),
    ContentHash: z.string().describe(`
        * * Field Name: ContentHash
        * * Display Name: Content Hash
        * * SQL Data Type: char(64)
        * * Description: Lowercase hex SHA-256 digest of the uploaded file bytes.`),
    ExtractedText: z.string().nullable().describe(`
        * * Field Name: ExtractedText
        * * Display Name: Extracted Text
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Plain text extracted or recognized from the file. Written once and never modified afterward.`),
    TextStatus: z.union([z.literal('Awaiting Recognition'), z.literal('Could Not Read'), z.literal('Extracted'), z.literal('No Text Found'), z.literal('Recognized'), z.literal('Truncated')]).describe(`
        * * Field Name: TextStatus
        * * Display Name: Text Status
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Awaiting Recognition
    *   * Could Not Read
    *   * Extracted
    *   * No Text Found
    *   * Recognized
    *   * Truncated
        * * Description: Outcome of text extraction or recognition for this document.`),
    TextNote: z.string().nullable().describe(`
        * * Field Name: TextNote
        * * Display Name: Text Note
        * * SQL Data Type: nvarchar(500)
        * * Description: User-facing sentence explaining any text status other than Extracted.`),
    PageCount: z.number().nullable().describe(`
        * * Field Name: PageCount
        * * Display Name: Page Count
        * * SQL Data Type: int
        * * Description: Page count of the document when known.`),
    ReadingStatus: z.union([z.literal('Complete'), z.literal('Could Not Run'), z.literal('Failed'), z.literal('Not Applicable'), z.literal('Pending'), z.literal('Running')]).describe(`
        * * Field Name: ReadingStatus
        * * Display Name: Reading Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Could Not Run
    *   * Failed
    *   * Not Applicable
    *   * Pending
    *   * Running
        * * Description: Current state of background evidence reading for this document.`),
    ReadingNote: z.string().nullable().describe(`
        * * Field Name: ReadingNote
        * * Display Name: Reading Note
        * * SQL Data Type: nvarchar(500)
        * * Description: User-facing note describing the outcome or failure of evidence reading.`),
    ReadingClaimID: z.string().nullable().describe(`
        * * Field Name: ReadingClaimID
        * * Display Name: Reading Claim ID
        * * SQL Data Type: uniqueidentifier
        * * Description: Identifier of the background worker claim currently processing this document.`),
    ReadingClaimedAt: z.date().nullable().describe(`
        * * Field Name: ReadingClaimedAt
        * * Display Name: Reading Claimed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the active reading claim was taken or last renewed.`),
    ReadingAttempts: z.number().describe(`
        * * Field Name: ReadingAttempts
        * * Display Name: Reading Attempts
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Number of failed or attempted reading runs. Failed reads retry up to 3 attempts.`),
    Status: z.union([z.literal('Confirm Current'), z.literal('Current'), z.literal('Superseded')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Current
    * * Value List Type: List
    * * Possible Values 
    *   * Confirm Current
    *   * Current
    *   * Superseded
        * * Description: Currency status of this document in the subject's library.`),
    SupersedesDocumentID: z.string().nullable().describe(`
        * * Field Name: SupersedesDocumentID
        * * Display Name: Supersedes Document ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
        * * Description: The prior document version that this upload replaced.`),
    ConfirmedCurrentAt: z.date().nullable().describe(`
        * * Field Name: ConfirmedCurrentAt
        * * Display Name: Confirmed Current At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when a contact most recently confirmed this document is still current.`),
    UploadedByUserID: z.string().describe(`
        * * Field Name: UploadedByUserID
        * * Display Name: Uploaded By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who uploaded this document.`),
    UploadedAt: z.date().describe(`
        * * Field Name: UploadedAt
        * * Display Name: Uploaded At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this document was uploaded.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    DocumentRequirement: z.string().nullable().describe(`
        * * Field Name: DocumentRequirement
        * * Display Name: Document Requirement
        * * SQL Data Type: nvarchar(255)`),
    File: z.string().nullable().describe(`
        * * Field Name: File
        * * Display Name: File
        * * SQL Data Type: nvarchar(500)`),
    SupersedesDocument: z.string().nullable().describe(`
        * * Field Name: SupersedesDocument
        * * Display Name: Supersedes Document
        * * SQL Data Type: nvarchar(255)`),
    UploadedByUser: z.string().nullable().describe(`
        * * Field Name: UploadedByUser
        * * Display Name: Uploaded By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingEvidenceDocumentEntityType = z.infer<typeof mjBizAppsCredentialingEvidenceDocumentSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Extractions
 */
export const mjBizAppsCredentialingExtractionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    EvidenceDocumentID: z.string().describe(`
        * * Field Name: EvidenceDocumentID
        * * Display Name: Evidence Document ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
        * * Description: The evidence document this extraction was read from.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard this extraction addresses.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the evidence document, server-set.`),
    Value: z.string().describe(`
        * * Field Name: Value
        * * Display Name: Value
        * * SQL Data Type: nvarchar(MAX)
        * * Description: The drafted answer extracted for the standard.`),
    Excerpt: z.string().describe(`
        * * Field Name: Excerpt
        * * Display Name: Excerpt
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Verbatim quote from the document's ExtractedText supporting this extraction.`),
    StartOffset: z.number().describe(`
        * * Field Name: StartOffset
        * * Display Name: Start Offset
        * * SQL Data Type: int
        * * Description: Zero-based character start offset of Excerpt within ExtractedText.`),
    EndOffset: z.number().describe(`
        * * Field Name: EndOffset
        * * Display Name: End Offset
        * * SQL Data Type: int
        * * Description: Exclusive character end offset of Excerpt within ExtractedText.`),
    PageReference: z.string().nullable().describe(`
        * * Field Name: PageReference
        * * Display Name: Page Reference
        * * SQL Data Type: nvarchar(50)
        * * Description: Page number or label where the excerpt appears, when known.`),
    HeadingPath: z.string().nullable().describe(`
        * * Field Name: HeadingPath
        * * Display Name: Heading Path
        * * SQL Data Type: nvarchar(1000)
        * * Description: Section heading path enclosing the excerpt, when known.`),
    Confidence: z.number().describe(`
        * * Field Name: Confidence
        * * Display Name: Confidence
        * * SQL Data Type: decimal(5, 4)
        * * Description: Reader confidence score between 0 and 1.`),
    Reasoning: z.string().nullable().describe(`
        * * Field Name: Reasoning
        * * Display Name: Reasoning
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Explanation of how the excerpt supports the extracted value.`),
    Status: z.union([z.literal('Accepted'), z.literal('Proposed'), z.literal('Rejected')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Proposed
    * * Value List Type: List
    * * Possible Values 
    *   * Accepted
    *   * Proposed
    *   * Rejected
        * * Description: Review state of this extraction.`),
    IsSuperseded: z.boolean().describe(`
        * * Field Name: IsSuperseded
        * * Display Name: Is Superseded
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether a newer reading superseded this extraction.`),
    AIPromptRunID: z.string().nullable().describe(`
        * * Field Name: AIPromptRunID
        * * Display Name: AI Prompt Run ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
        * * Description: The MemberJunction AI prompt run that produced this extraction, or NULL for test readers.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    EvidenceDocument: z.string().nullable().describe(`
        * * Field Name: EvidenceDocument
        * * Display Name: Evidence Document Details
        * * SQL Data Type: nvarchar(255)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard Details
        * * SQL Data Type: nvarchar(50)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject Details
        * * SQL Data Type: nvarchar(255)`),
    AIPromptRun: z.string().nullable().describe(`
        * * Field Name: AIPromptRun
        * * Display Name: AI Prompt Run
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingExtractionEntityType = z.infer<typeof mjBizAppsCredentialingExtractionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Hook Runs
 */
export const mjBizAppsCredentialingHookRunSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the hook run.`),
    ProgramVersionHookID: z.string().describe(`
        * * Field Name: ProgramVersionHookID
        * * Display Name: Program Version Hook
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Version Hooks (vwProgramVersionHooks.ID)
        * * Description: The version hook definition that was triggered.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The credentialing subject this hook run concerns, server-set.`),
    ApplicationID: z.string().nullable().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application that triggered this run, or NULL for credential/cycle-only triggers.`),
    CredentialID: z.string().nullable().describe(`
        * * Field Name: CredentialID
        * * Display Name: Credential
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
        * * Description: The credential that triggered this run for On Issued hooks, or NULL.`),
    CycleID: z.string().nullable().describe(`
        * * Field Name: CycleID
        * * Display Name: Cycle
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Cycles (vwCycles.ID)
        * * Description: The renewal cycle that triggered this run for On Cycle Opened hooks, or NULL.`),
    TriggerKey: z.string().describe(`
        * * Field Name: TriggerKey
        * * Display Name: Trigger Key
        * * SQL Data Type: nvarchar(200)
        * * Description: Idempotency key identifying the triggering event (for example stage-change:<id>).`),
    Status: z.union([z.literal('Complete'), z.literal('Failed'), z.literal('Running'), z.literal('Superseded')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Running
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Failed
    *   * Running
    *   * Superseded
        * * Description: Current status of the hook run: Running, Complete, Failed, or Superseded.`),
    StartedAt: z.date().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: Timestamp when the hook run was started.`),
    FinishedAt: z.date().nullable().describe(`
        * * Field Name: FinishedAt
        * * Display Name: Finished At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the hook run reached a final status, or NULL while Running.`),
    ParentTaskID: z.string().nullable().describe(`
        * * Field Name: ParentTaskID
        * * Display Name: Parent Task ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Tasks (vwTasks.ID)
        * * Description: Parent MJ Task ID of the submitted task graph, or NULL before submission.`),
    Note: z.string().nullable().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(500)
        * * Description: Short note describing completion, supersession, or failure reason.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ProgramVersionHook: z.string().nullable().describe(`
        * * Field Name: ProgramVersionHook
        * * Display Name: Program Version Hook Name
        * * SQL Data Type: nvarchar(255)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Credential: z.string().nullable().describe(`
        * * Field Name: Credential
        * * Display Name: Credential
        * * SQL Data Type: nvarchar(100)`),
    ParentTask: z.string().nullable().describe(`
        * * Field Name: ParentTask
        * * Display Name: Parent Task Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingHookRunEntityType = z.infer<typeof mjBizAppsCredentialingHookRunSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Import Batches
 */
export const mjBizAppsCredentialingImportBatchSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization into which the historical bundle is imported.`),
    FileName: z.string().describe(`
        * * Field Name: FileName
        * * Display Name: File Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Name of the imported bundle manifest file or folder.`),
    ContentHash: z.string().describe(`
        * * Field Name: ContentHash
        * * Display Name: Content Hash
        * * SQL Data Type: char(64)
        * * Description: SHA-256 digest of the normalized import bundle.`),
    FormatVersion: z.string().describe(`
        * * Field Name: FormatVersion
        * * Display Name: Format Version
        * * SQL Data Type: nvarchar(20)
        * * Description: Bundle schema format version declared in the import manifest.`),
    Status: z.union([z.literal('Complete'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Running
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Running
        * * Description: Whether this import batch is still running or has completed.`),
    ImportedByUserID: z.string().describe(`
        * * Field Name: ImportedByUserID
        * * Display Name: Imported By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who executed the import.`),
    StartedAt: z.date().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the import batch started.`),
    FinishedAt: z.date().nullable().describe(`
        * * Field Name: FinishedAt
        * * Display Name: Finished At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the import batch finished.`),
    Counts: z.string().nullable().describe(`
        * * Field Name: Counts
        * * Display Name: Counts
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON summary of imported, skipped and existing record counts.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization Name
        * * SQL Data Type: nvarchar(255)`),
    ImportedByUser: z.string().nullable().describe(`
        * * Field Name: ImportedByUser
        * * Display Name: Imported By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingImportBatchEntityType = z.infer<typeof mjBizAppsCredentialingImportBatchSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Message Releases
 */
export const mjBizAppsCredentialingMessageReleaseSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ReviewMessageID: z.string().describe(`
        * * Field Name: ReviewMessageID
        * * Display Name: Held Message
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Messages (vwReviewMessages.ID)
        * * Description: The held message this decision acts upon.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Decision: z.union([z.literal('Declined'), z.literal('Released'), z.literal('Rewritten')]).describe(`
        * * Field Name: Decision
        * * Display Name: Decision
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Declined
    *   * Released
    *   * Rewritten
        * * Description: Outcome of staff review: Released, Rewritten or Declined.`),
    DecidedByUserID: z.string().describe(`
        * * Field Name: DecidedByUserID
        * * Display Name: Decided By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who decided the release.`),
    DecidedAt: z.date().describe(`
        * * Field Name: DecidedAt
        * * Display Name: Decided At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the release decision was recorded.`),
    Note: z.string().nullable().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional staff note explaining the release or decline decision.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    DecidedByUser: z.string().nullable().describe(`
        * * Field Name: DecidedByUser
        * * Display Name: Decided By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingMessageReleaseEntityType = z.infer<typeof mjBizAppsCredentialingMessageReleaseSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Mode Changes
 */
export const mjBizAppsCredentialingModeChangeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard whose evaluation mode changed.`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version containing the standard.`),
    FromMode: z.string().describe(`
        * * Field Name: FromMode
        * * Display Name: From Mode
        * * SQL Data Type: nvarchar(20)
        * * Description: Evaluation mode prior to the change.`),
    ToMode: z.string().describe(`
        * * Field Name: ToMode
        * * Display Name: To Mode
        * * SQL Data Type: nvarchar(20)
        * * Description: Evaluation mode after the change.`),
    ChangedByUserID: z.string().describe(`
        * * Field Name: ChangedByUserID
        * * Display Name: Changed By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who performed the mode change.`),
    ChangedAt: z.date().describe(`
        * * Field Name: ChangedAt
        * * Display Name: Changed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the mode change occurred.`),
    Evidence: z.string().describe(`
        * * Field Name: Evidence
        * * Display Name: Evidence Snapshot
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON snapshot of the program version thresholds and measured statistics at the moment of change.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
    ChangedByUser: z.string().nullable().describe(`
        * * Field Name: ChangedByUser
        * * Display Name: Changed By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingModeChangeEntityType = z.infer<typeof mjBizAppsCredentialingModeChangeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Notification Logs
 */
export const mjBizAppsCredentialingNotificationLogSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    EventKey: z.string().describe(`
        * * Field Name: EventKey
        * * Display Name: Event Key
        * * SQL Data Type: nvarchar(200)
        * * Description: Idempotency key derived from the causing record and recipient user.`),
    UserID: z.string().describe(`
        * * Field Name: UserID
        * * Display Name: User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The recipient user account.`),
    TypeName: z.string().describe(`
        * * Field Name: TypeName
        * * Display Name: Type Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Name of the MemberJunction User Notification Type.`),
    Title: z.string().describe(`
        * * Field Name: Title
        * * Display Name: Title
        * * SQL Data Type: nvarchar(255)
        * * Description: Notification heading.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Notification body text, containing only role-safe wording for external recipients.`),
    Target: z.string().describe(`
        * * Field Name: Target
        * * Display Name: Target
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON target describing the Credentialing screen and parameters to open on click.`),
    DeliveredAt: z.date().nullable().describe(`
        * * Field Name: DeliveredAt
        * * Display Name: Delivered At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the platform notifier delivered this notification, or NULL while pending.`),
    Attempts: z.number().describe(`
        * * Field Name: Attempts
        * * Display Name: Attempts
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Number of delivery attempts made so far.`),
    LastError: z.string().nullable().describe(`
        * * Field Name: LastError
        * * Display Name: Last Error
        * * SQL Data Type: nvarchar(500)
        * * Description: Last delivery error recorded when delivery failed.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    User: z.string().nullable().describe(`
        * * Field Name: User
        * * Display Name: User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingNotificationLogEntityType = z.infer<typeof mjBizAppsCredentialingNotificationLogSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Observation Reactions
 */
export const mjBizAppsCredentialingObservationReactionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ReviewObservationID: z.string().describe(`
        * * Field Name: ReviewObservationID
        * * Display Name: Review Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: The observation being reacted to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ReviewerUserID: z.string().describe(`
        * * Field Name: ReviewerUserID
        * * Display Name: Reviewer User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The reviewer who recorded this reaction.`),
    Reaction: z.union([z.literal('Agree'), z.literal('Agree With Changes'), z.literal('Disagree')]).describe(`
        * * Field Name: Reaction
        * * Display Name: Reaction
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Agree
    *   * Agree With Changes
    *   * Disagree
        * * Description: Reviewer's judgment on the AI observation.`),
    Rationale: z.string().nullable().describe(`
        * * Field Name: Rationale
        * * Display Name: Rationale
        * * SQL Data Type: nvarchar(MAX)
        * * Description: One-line explanation, required when Reaction is Disagree.`),
    IsCurrent: z.boolean().describe(`
        * * Field Name: IsCurrent
        * * Display Name: Is Current
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this row is the reviewer's current reaction for this observation.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ReviewObservation: z.string().nullable().describe(`
        * * Field Name: ReviewObservation
        * * Display Name: Review Observation
        * * SQL Data Type: nvarchar(20)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewerUser: z.string().nullable().describe(`
        * * Field Name: ReviewerUser
        * * Display Name: Reviewer User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingObservationReactionEntityType = z.infer<typeof mjBizAppsCredentialingObservationReactionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Oral Board Sessions
 */
export const mjBizAppsCredentialingOralBoardSessionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application the oral board examines.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ReviewTeamID: z.string().describe(`
        * * Field Name: ReviewTeamID
        * * Display Name: Review Team
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
        * * Description: The Oral Board review team that sits this session.`),
    StartsAt: z.date().describe(`
        * * Field Name: StartsAt
        * * Display Name: Starts At
        * * SQL Data Type: datetimeoffset
        * * Description: When the session starts.`),
    EndsAt: z.date().describe(`
        * * Field Name: EndsAt
        * * Display Name: Ends At
        * * SQL Data Type: datetimeoffset
        * * Description: When the session ends.`),
    Format: z.union([z.literal('Hybrid'), z.literal('On Site'), z.literal('Virtual')]).describe(`
        * * Field Name: Format
        * * Display Name: Format
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Hybrid
    *   * On Site
    *   * Virtual
        * * Description: How the board meets: On Site, Virtual, or Hybrid.`),
    Location: z.string().nullable().describe(`
        * * Field Name: Location
        * * Display Name: Location
        * * SQL Data Type: nvarchar(500)
        * * Description: Where the board meets: an address, a room, or a meeting link.`),
    Agenda: z.string().nullable().describe(`
        * * Field Name: Agenda
        * * Display Name: Agenda
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional agenda for the session.`),
    Status: z.union([z.literal('Cancelled'), z.literal('Completed'), z.literal('Scheduled')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Scheduled
    * * Value List Type: List
    * * Possible Values 
    *   * Cancelled
    *   * Completed
    *   * Scheduled
        * * Description: Where the session stands: Scheduled, Completed, or Cancelled.`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset
        * * Description: When the session was marked Completed.`),
    MeetingID: z.string().nullable().describe(`
        * * Field Name: MeetingID
        * * Display Name: Meeting
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Meetings (vwMeetings.ID)
        * * Description: Canonical BizApps Tasks meeting scheduled for this oral board session, when one exists.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewTeam: z.string().nullable().describe(`
        * * Field Name: ReviewTeam
        * * Display Name: Review Team Details
        * * SQL Data Type: nvarchar(200)`),
    __mj_Latitude: z.number().nullable().describe(`
        * * Field Name: __mj_Latitude
        * * Display Name: Mj Latitude
        * * SQL Data Type: decimal(10, 6)`),
    __mj_Longitude: z.number().nullable().describe(`
        * * Field Name: __mj_Longitude
        * * Display Name: Mj Longitude
        * * SQL Data Type: decimal(10, 6)`),
  });
});

export type mjBizAppsCredentialingOralBoardSessionEntityType = z.infer<typeof mjBizAppsCredentialingOralBoardSessionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Organization Memberships
 */
export const mjBizAppsCredentialingOrganizationMembershipSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization the person belongs to.`),
    UserID: z.string().describe(`
        * * Field Name: UserID
        * * Display Name: User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who is a staff member of the organization.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization
        * * SQL Data Type: nvarchar(255)`),
    User: z.string().nullable().describe(`
        * * Field Name: User
        * * Display Name: User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingOrganizationMembershipEntityType = z.infer<typeof mjBizAppsCredentialingOrganizationMembershipSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Organization Reviewers
 */
export const mjBizAppsCredentialingOrganizationReviewerSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization this reviewer may be assigned for.`),
    UserID: z.string().describe(`
        * * Field Name: UserID
        * * Display Name: User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The MemberJunction user account of the reviewer.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this reviewer is active and eligible for new assignments.`),
    InvitedByUserID: z.string().describe(`
        * * Field Name: InvitedByUserID
        * * Display Name: Invited By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who invited or registered this reviewer.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization Name
        * * SQL Data Type: nvarchar(255)`),
    User: z.string().nullable().describe(`
        * * Field Name: User
        * * Display Name: User Name
        * * SQL Data Type: nvarchar(100)`),
    InvitedByUser: z.string().nullable().describe(`
        * * Field Name: InvitedByUser
        * * Display Name: Invited By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingOrganizationReviewerEntityType = z.infer<typeof mjBizAppsCredentialingOrganizationReviewerSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Organization Signatories
 */
export const mjBizAppsCredentialingOrganizationSignatorySchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization this signatory signs decisions for.`),
    UserID: z.string().describe(`
        * * Field Name: UserID
        * * Display Name: User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The MemberJunction user account authorized to sign.`),
    Title: z.string().describe(`
        * * Field Name: Title
        * * Display Name: Title
        * * SQL Data Type: nvarchar(255)
        * * Description: Official title printed under the signatory's name on decision letters.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this signatory is currently active and permitted to sign decisions.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization Name
        * * SQL Data Type: nvarchar(255)`),
    User: z.string().nullable().describe(`
        * * Field Name: User
        * * Display Name: User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingOrganizationSignatoryEntityType = z.infer<typeof mjBizAppsCredentialingOrganizationSignatorySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Organization Templates
 */
export const mjBizAppsCredentialingOrganizationTemplateSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization that owns this template.`),
    Kind: z.union([z.literal('Certificate'), z.literal('Decision Letter')]).describe(`
        * * Field Name: Kind
        * * Display Name: Kind
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Certificate
    *   * Decision Letter
        * * Description: Whether this template renders decision letters or credential certificates.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Template Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Plain-text template body with named placeholders.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingOrganizationTemplateEntityType = z.infer<typeof mjBizAppsCredentialingOrganizationTemplateSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Panel Votes
 */
export const mjBizAppsCredentialingPanelVoteSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the panel vote record.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application being decided by this panel vote.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The credentialing subject of the application, server-set.`),
    ProviderName: z.string().describe(`
        * * Field Name: ProviderName
        * * Display Name: Provider Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Name of the registered BasePanelVoteProvider that opened the external election.`),
    ExternalElectionID: z.string().describe(`
        * * Field Name: ExternalElectionID
        * * Display Name: External Election ID
        * * SQL Data Type: nvarchar(100)
        * * Description: Identifier of the external election returned by the panel vote provider.`),
    Status: z.union([z.literal('Failed'), z.literal('Open'), z.literal('Passed'), z.literal('Tied'), z.literal('Void')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Open
    *   * Passed
    *   * Tied
    *   * Void
        * * Description: Current status of the panel vote: Open, Passed, Failed, Tied, or Void.`),
    OpenedAt: z.date().describe(`
        * * Field Name: OpenedAt
        * * Display Name: Opened At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: Timestamp when the panel vote was opened.`),
    RecordedAt: z.date().nullable().describe(`
        * * Field Name: RecordedAt
        * * Display Name: Recorded At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the panel vote result or voiding was recorded, or NULL while Open.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingPanelVoteEntityType = z.infer<typeof mjBizAppsCredentialingPanelVoteSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Program Outcomes
 */
export const mjBizAppsCredentialingProgramOutcomeSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the program outcome.`),
    ProgramID: z.string().describe(`
        * * Field Name: ProgramID
        * * Display Name: Program
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
        * * Description: The program that defines this outcome option.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(50)
        * * Description: Stable program-unique outcome code.`),
    Label: z.string().describe(`
        * * Field Name: Label
        * * Display Name: Label
        * * SQL Data Type: nvarchar(100)
        * * Description: Human-readable label shown to staff, committees, and applicants.`),
    Disposition: z.union([z.literal('Approved'), z.literal('Deferred'), z.literal('Denied')]).describe(`
        * * Field Name: Disposition
        * * Display Name: Disposition
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Approved
    *   * Deferred
    *   * Denied
        * * Description: Underlying decision disposition: Approved, Deferred, or Denied.`),
    Standing: z.union([z.literal('Conditional'), z.literal('Full'), z.literal('Probation')]).nullable().describe(`
        * * Field Name: Standing
        * * Display Name: Standing
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Conditional
    *   * Full
    *   * Probation
        * * Description: Credential standing conferred when Approved (Full, Conditional, or Probation), or NULL.`),
    RequiresConditions: z.boolean().describe(`
        * * Field Name: RequiresConditions
        * * Display Name: Requires Conditions
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether a decision using this outcome must specify at least one condition before leaving Draft.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Display ordering within the program's outcome list.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this outcome option is active for new decisions.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Program: z.string().nullable().describe(`
        * * Field Name: Program
        * * Display Name: Program Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingProgramOutcomeEntityType = z.infer<typeof mjBizAppsCredentialingProgramOutcomeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Program Version Hooks
 */
export const mjBizAppsCredentialingProgramVersionHookSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the program version hook.`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version that owns this hook binding.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Human-readable name of the hook shown on checks and automation settings.`),
    StageCode: z.union([z.literal('Committee'), z.literal('Executive Sign-Off'), z.literal('In Review'), z.literal('Response to Report'), z.literal('Screening'), z.literal('Site Visit'), z.literal('Submitted'), z.literal('Team Report')]).nullable().describe(`
        * * Field Name: StageCode
        * * Display Name: Stage Code
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Committee
    *   * Executive Sign-Off
    *   * In Review
    *   * Response to Report
    *   * Screening
    *   * Site Visit
    *   * Submitted
    *   * Team Report
        * * Description: Application stage at which On Enter and Gate hooks fire; NULL for non-stage hook points.`),
    HookPoint: z.union([z.literal('Gate'), z.literal('On Cycle Opened'), z.literal('On Enter'), z.literal('On Issued'), z.literal('On Signed')]).describe(`
        * * Field Name: HookPoint
        * * Display Name: Hook Point
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Gate
    *   * On Cycle Opened
    *   * On Enter
    *   * On Issued
    *   * On Signed
        * * Description: Lifecycle boundary at which the hook executes: On Enter, Gate, On Signed, On Issued, or On Cycle Opened.`),
    TargetKind: z.union([z.literal('Action'), z.literal('Agent')]).describe(`
        * * Field Name: TargetKind
        * * Display Name: Target Kind
        * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * Action
    *   * Agent
        * * Description: Whether the hook invokes a MemberJunction Action or AIAgent.`),
    ActionID: z.string().nullable().describe(`
        * * Field Name: ActionID
        * * Display Name: Action
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Actions (vwActions.ID)
        * * Description: MemberJunction Action invoked when TargetKind is Action; NULL otherwise.`),
    AgentID: z.string().nullable().describe(`
        * * Field Name: AgentID
        * * Display Name: Agent
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Agents (vwAIAgents.ID)
        * * Description: MemberJunction AI Agent invoked when TargetKind is Agent; NULL otherwise.`),
    IsBlocking: z.boolean().describe(`
        * * Field Name: IsBlocking
        * * Display Name: Is Blocking
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this Gate hook must pass (or be overridden) before leaving its stage.`),
    TimeoutHours: z.number().nullable().describe(`
        * * Field Name: TimeoutHours
        * * Display Name: Timeout Hours
        * * SQL Data Type: int
        * * Description: Maximum hours before the hook target times out; required for Gate hooks.`),
    OnFailure: z.union([z.literal('Fail'), z.literal('Hold'), z.literal('Pass With Flag')]).describe(`
        * * Field Name: OnFailure
        * * Display Name: On Failure
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Hold
    * * Value List Type: List
    * * Possible Values 
    *   * Fail
    *   * Hold
    *   * Pass With Flag
        * * Description: Check outcome recorded when the hook fails or times out: Hold, Pass With Flag, or Fail.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Display and firing order among hooks on the same version.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
    Action: z.string().nullable().describe(`
        * * Field Name: Action
        * * Display Name: Action Name
        * * SQL Data Type: nvarchar(425)`),
    Agent: z.string().nullable().describe(`
        * * Field Name: Agent
        * * Display Name: Agent Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingProgramVersionHookEntityType = z.infer<typeof mjBizAppsCredentialingProgramVersionHookSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Program Version Stages
 */
export const mjBizAppsCredentialingProgramVersionStageSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the program version stage record.`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version whose stage plan enables this optional stage.`),
    StageCode: z.union([z.literal('Executive Sign-Off'), z.literal('Response to Report'), z.literal('Screening'), z.literal('Site Visit'), z.literal('Team Report')]).describe(`
        * * Field Name: StageCode
        * * Display Name: Stage Code
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Executive Sign-Off
    *   * Response to Report
    *   * Screening
    *   * Site Visit
    *   * Team Report
        * * Description: Catalogue code of the enabled optional stage.`),
    WindowDays: z.number().nullable().describe(`
        * * Field Name: WindowDays
        * * Display Name: Window Days
        * * SQL Data Type: int
        * * Description: Optional window in days for the stage, such as the applicant response window for Response to Report.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
  });
});

export type mjBizAppsCredentialingProgramVersionStageEntityType = z.infer<typeof mjBizAppsCredentialingProgramVersionStageSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Program Versions
 */
export const mjBizAppsCredentialingProgramVersionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ProgramID: z.string().describe(`
        * * Field Name: ProgramID
        * * Display Name: Program ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
        * * Description: The program this version belongs to.`),
    Label: z.string().describe(`
        * * Field Name: Label
        * * Display Name: Label
        * * SQL Data Type: nvarchar(50)
        * * Description: The name of the version, for example "2027", unique within its program.`),
    Status: z.union([z.literal('Active'), z.literal('Draft'), z.literal('Retired')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Draft
    *   * Retired
        * * Description: Where the version is in its life. A Draft can be edited, an Active version is frozen and accepts applications, a Retired version accepts none.`),
    ActivatedAt: z.date().nullable().describe(`
        * * Field Name: ActivatedAt
        * * Display Name: Activated At
        * * SQL Data Type: datetimeoffset
        * * Description: When the version was activated.`),
    RetiredAt: z.date().nullable().describe(`
        * * Field Name: RetiredAt
        * * Display Name: Retired At
        * * SQL Data Type: datetimeoffset
        * * Description: When the version was retired.`),
    ClonedFromVersionID: z.string().nullable().describe(`
        * * Field Name: ClonedFromVersionID
        * * Display Name: Cloned From Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The version this one was copied from, when it was started with "Edit in draft".`),
    CommitteeID: z.string().nullable().describe(`
        * * Field Name: CommitteeID
        * * Display Name: Committee ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: Committees: Committees (vwCommittees.ID)
        * * Description: The committee that decides applications to this version. Required before the version can be activated.`),
    PeerReviewerCount: z.number().describe(`
        * * Field Name: PeerReviewerCount
        * * Display Name: Peer Reviewer Count
        * * SQL Data Type: int
        * * Default Value: 2
        * * Description: How many peer reviewers are assigned to each application. Fixed once the version is active.`),
    PassiveApprovalWindowDays: z.number().describe(`
        * * Field Name: PassiveApprovalWindowDays
        * * Display Name: Passive Approval Window Days
        * * SQL Data Type: int
        * * Default Value: 14
        * * Description: How many days committee members have to object before a recommendation stands. Fixed once the version is active.`),
    RequiresScreening: z.boolean().describe(`
        * * Field Name: RequiresScreening
        * * Display Name: Requires Screening
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether staff screen an application for completeness before review begins. Fixed once the version is active.`),
    RequiresExecutiveApproval: z.boolean().describe(`
        * * Field Name: RequiresExecutiveApproval
        * * Display Name: Requires Executive Approval
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether an executive must approve the decision before it is issued. Fixed once the version is active.`),
    RequiresGoverningBodyAttestation: z.boolean().describe(`
        * * Field Name: RequiresGoverningBodyAttestation
        * * Display Name: Requires Governing Body Attestation
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether the applicant's governing body must attest to the application. Fixed once the version is active.`),
    MinimumAgreeRate: z.number().describe(`
        * * Field Name: MinimumAgreeRate
        * * Display Name: Minimum Agree Rate
        * * SQL Data Type: decimal(5, 4)
        * * Default Value: 0.9000
        * * Description: The share of reviewer reactions that must agree with AI findings before a standard may be promoted to a more automated evaluation mode, from 0 to 1. Fixed once the version is active.`),
    MinimumObservations: z.number().describe(`
        * * Field Name: MinimumObservations
        * * Display Name: Minimum Observations
        * * SQL Data Type: int
        * * Default Value: 30
        * * Description: How many reviewed findings a standard needs before it may be promoted. Fixed once the version is active.`),
    MinimumReviewers: z.number().describe(`
        * * Field Name: MinimumReviewers
        * * Display Name: Minimum Reviewers
        * * SQL Data Type: int
        * * Default Value: 3
        * * Description: How many different reviewers must have reacted to a standard's findings before it may be promoted. Fixed once the version is active.`),
    MinimumReplayFloor: z.number().describe(`
        * * Field Name: MinimumReplayFloor
        * * Display Name: Minimum Replay Floor
        * * SQL Data Type: decimal(5, 4)
        * * Default Value: 0.8500
        * * Description: The lowest agreement rate on replayed past decisions that still allows promotion, from 0 to 1. Fixed once the version is active.`),
    AgentObservationsVisibleToReviewers: z.boolean().describe(`
        * * Field Name: AgentObservationsVisibleToReviewers
        * * Display Name: Agent Observations Visible To Reviewers
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether reviewers see AI observations. Can be changed while the version is active.`),
    PromotionEnabled: z.boolean().describe(`
        * * Field Name: PromotionEnabled
        * * Display Name: Promotion Enabled
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether standards in this version may be promoted to more automated evaluation modes. Can be changed while the version is active.`),
    AutoCarryForwardOnRenewal: z.boolean().describe(`
        * * Field Name: AutoCarryForwardOnRenewal
        * * Display Name: Auto Carry Forward On Renewal
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether a renewal application starts with the answers from the previous one. Can be changed while the version is active.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    CredentialTermMonths: z.number().describe(`
        * * Field Name: CredentialTermMonths
        * * Display Name: Credential Term (Months)
        * * SQL Data Type: int
        * * Default Value: 36
        * * Description: Length of an issued credential term in months (Draft-only setting).`),
    RenewalLeadDays: z.number().describe(`
        * * Field Name: RenewalLeadDays
        * * Display Name: Renewal Lead Days
        * * SQL Data Type: int
        * * Default Value: 180
        * * Description: Days before expiry when the renewal cycle opens (Draft-only setting).`),
    ExpiryReminderLeadDays: z.string().describe(`
        * * Field Name: ExpiryReminderLeadDays
        * * Display Name: Expiry Reminder Lead Days
        * * SQL Data Type: nvarchar(100)
        * * Default Value: 90,30
        * * Description: Comma-separated list of days before expiry when reminder notifications are queued (Draft-only setting).`),
    CommunicationMode: z.literal('Staff Mediated').describe(`
        * * Field Name: CommunicationMode
        * * Display Name: Communication Mode
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Staff Mediated
    * * Value List Type: List
    * * Possible Values 
    *   * Staff Mediated
        * * Description: How reviewer messages reach applicants (Draft-only setting; Staff Mediated in v1).`),
    DecisionMode: z.union([z.literal('Panel Vote'), z.literal('Passive Window')]).describe(`
        * * Field Name: DecisionMode
        * * Display Name: Decision Mode
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Passive Window
    * * Value List Type: List
    * * Possible Values 
    *   * Panel Vote
    *   * Passive Window
        * * Description: How the Committee stage reaches a decision: Passive Window or Panel Vote.`),
    AIPreReviewOnSubmit: z.boolean().describe(`
        * * Field Name: AIPreReviewOnSubmit
        * * Display Name: AI Pre-Review On Submit
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether the built-in AI pre-review runs automatically when an application is submitted.`),
    FollowUpRequiresCommittee: z.boolean().describe(`
        * * Field Name: FollowUpRequiresCommittee
        * * Display Name: Follow-Up Requires Committee
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether follow-up applications on this version route through Committee instead of direct staff resolution.`),
    IntakeFormID: z.string().nullable().describe(`
        * * Field Name: IntakeFormID
        * * Display Name: Intake Form
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
        * * Description: Optional BizApps Forms form used as the anonymous eligibility and intake entry point for this program version.`),
    PanelVoteThreshold: z.union([z.literal('Majority'), z.literal('Two Thirds'), z.literal('Unanimous')]).describe(`
        * * Field Name: PanelVoteThreshold
        * * Display Name: Panel Vote Threshold
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Majority
    * * Value List Type: List
    * * Possible Values 
    *   * Majority
    *   * Two Thirds
    *   * Unanimous
        * * Description: Approval threshold required when DecisionMode is Panel Vote: Majority, Two Thirds, or Unanimous.`),
    Program: z.string().nullable().describe(`
        * * Field Name: Program
        * * Display Name: Program
        * * SQL Data Type: nvarchar(255)`),
    ClonedFromVersion: z.string().nullable().describe(`
        * * Field Name: ClonedFromVersion
        * * Display Name: Cloned From Version
        * * SQL Data Type: nvarchar(50)`),
    Committee: z.string().nullable().describe(`
        * * Field Name: Committee
        * * Display Name: Committee
        * * SQL Data Type: nvarchar(200)`),
    IntakeForm: z.string().nullable().describe(`
        * * Field Name: IntakeForm
        * * Display Name: Intake Form Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingProgramVersionEntityType = z.infer<typeof mjBizAppsCredentialingProgramVersionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Programs
 */
export const mjBizAppsCredentialingProgramSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization that owns this program. It cannot be changed after the program is created.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: The name of the program, unique within its organization.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What the program recognizes and who it is for.`),
    ProgramType: z.union([z.literal('Accreditation'), z.literal('Certification'), z.literal('License'), z.literal('Recognition')]).describe(`
        * * Field Name: ProgramType
        * * Display Name: Program Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Accreditation
    *   * Certification
    *   * License
    *   * Recognition
        * * Description: The kind of credential the program awards.`),
    SubjectType: z.union([z.literal('Organization'), z.literal('Person')]).describe(`
        * * Field Name: SubjectType
        * * Display Name: Subject Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Organization
    *   * Person
        * * Description: Whether the program credentials people or organizations.`),
    SubjectNoun: z.string().describe(`
        * * Field Name: SubjectNoun
        * * Display Name: Subject Noun
        * * SQL Data Type: nvarchar(100)
        * * Description: The word used on screen for what is credentialed, for example "facility" or "professional".`),
    CredentialPrefix: z.string().describe(`
        * * Field Name: CredentialPrefix
        * * Display Name: Credential Prefix
        * * SQL Data Type: nvarchar(20)
        * * Description: The prefix of credential numbers issued by this program, unique within its organization.`),
    HostEntityID: z.string().nullable().describe(`
        * * Field Name: HostEntityID
        * * Display Name: Host Entity ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
        * * Description: The host system entity whose records are the subjects of this program, when subjects come from the host.`),
    Status: z.union([z.literal('Active'), z.literal('Retired')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Retired
        * * Description: Whether the program is offered. A retired program keeps its history but accepts no new applications.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization
        * * SQL Data Type: nvarchar(255)`),
    HostEntity: z.string().nullable().describe(`
        * * Field Name: HostEntity
        * * Display Name: Host Entity
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingProgramEntityType = z.infer<typeof mjBizAppsCredentialingProgramSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Recommendations
 */
export const mjBizAppsCredentialingRecommendationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    DecisionID: z.string().describe(`
        * * Field Name: DecisionID
        * * Display Name: Decision
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
        * * Description: The decision this recommendation belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Applicant-facing text of the recommendation.`),
    SourceObservationID: z.string().nullable().describe(`
        * * Field Name: SourceObservationID
        * * Display Name: Source Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: Internal review observation from which this recommendation originated, if any.`),
    IsIncluded: z.boolean().describe(`
        * * Field Name: IsIncluded
        * * Display Name: Is Included
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this recommendation is included in the decision letter and applicant view.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Display ordering within the decision.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Decision: z.string().nullable().describe(`
        * * Field Name: Decision
        * * Display Name: Decision
        * * SQL Data Type: nvarchar(20)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    SourceObservation: z.string().nullable().describe(`
        * * Field Name: SourceObservation
        * * Display Name: Source Observation
        * * SQL Data Type: nvarchar(20)`),
  });
});

export type mjBizAppsCredentialingRecommendationEntityType = z.infer<typeof mjBizAppsCredentialingRecommendationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Report Responses
 */
export const mjBizAppsCredentialingReportResponseSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the report response.`),
    TeamReportID: z.string().describe(`
        * * Field Name: TeamReportID
        * * Display Name: Team Report
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Team Reports (vwTeamReports.ID)
        * * Description: The released team report this response answers.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application the report and response belong to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Response Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Text of the applicant's response to the team report.`),
    SubmittedByUserID: z.string().describe(`
        * * Field Name: SubmittedByUserID
        * * Display Name: Submitted By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Applicant user who submitted this response.`),
    SubmittedAt: z.date().describe(`
        * * Field Name: SubmittedAt
        * * Display Name: Submitted At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the response was submitted.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    SubmittedByUser: z.string().nullable().describe(`
        * * Field Name: SubmittedByUser
        * * Display Name: Submitted By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingReportResponseEntityType = z.infer<typeof mjBizAppsCredentialingReportResponseSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Response Citations
 */
export const mjBizAppsCredentialingResponseCitationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    StandardResponseID: z.string().describe(`
        * * Field Name: StandardResponseID
        * * Display Name: Standard Response ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standard Responses (vwStandardResponses.ID)
        * * Description: The standard response supported by this citation.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    EvidenceDocumentID: z.string().describe(`
        * * Field Name: EvidenceDocumentID
        * * Display Name: Evidence Document ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
        * * Description: The evidence document cited.`),
    ExtractionID: z.string().nullable().describe(`
        * * Field Name: ExtractionID
        * * Display Name: Extraction ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Extractions (vwExtractions.ID)
        * * Description: The extraction that supplied this citation, when created by document reading.`),
    SourceLabel: z.string().describe(`
        * * Field Name: SourceLabel
        * * Display Name: Source Label
        * * SQL Data Type: nvarchar(500)
        * * Description: Display label of the cited source, such as the document file name.`),
    PageReference: z.string().nullable().describe(`
        * * Field Name: PageReference
        * * Display Name: Page Reference
        * * SQL Data Type: nvarchar(50)
        * * Description: Page number or label where the cited excerpt appears, when known.`),
    Excerpt: z.string().describe(`
        * * Field Name: Excerpt
        * * Display Name: Excerpt
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Verbatim excerpt cited from the document.`),
    StartOffset: z.number().describe(`
        * * Field Name: StartOffset
        * * Display Name: Start Offset
        * * SQL Data Type: int
        * * Description: Zero-based character start offset of Excerpt within ExtractedText.`),
    EndOffset: z.number().describe(`
        * * Field Name: EndOffset
        * * Display Name: End Offset
        * * SQL Data Type: int
        * * Description: Exclusive character end offset of Excerpt within ExtractedText.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    EvidenceDocument: z.string().nullable().describe(`
        * * Field Name: EvidenceDocument
        * * Display Name: Evidence Document Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingResponseCitationEntityType = z.infer<typeof mjBizAppsCredentialingResponseCitationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Response Sources
 */
export const mjBizAppsCredentialingResponseSourceSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard this response source serves.`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version of the standard, server-set to match Standard.ProgramVersionID.`),
    SourceType: z.union([z.literal('Document Extraction'), z.literal('Host Query'), z.literal('Prior Response')]).describe(`
        * * Field Name: SourceType
        * * Display Name: Source Type
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Document Extraction
    *   * Host Query
    *   * Prior Response
        * * Description: Kind of source used to prefill or verify the standard.`),
    DocumentRequirementID: z.string().nullable().describe(`
        * * Field Name: DocumentRequirementID
        * * Display Name: Document Requirement ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Requirements (vwDocumentRequirements.ID)
        * * Description: The document requirement read when SourceType is Document Extraction. Must belong to the same version.`),
    Mode: z.union([z.literal('Both'), z.literal('Prefill Only'), z.literal('Verify Only')]).describe(`
        * * Field Name: Mode
        * * Display Name: Mode
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Prefill Only
    * * Value List Type: List
    * * Possible Values 
    *   * Both
    *   * Prefill Only
    *   * Verify Only
        * * Description: Whether this source is used for prefill, verification, or both.`),
    Rank: z.number().describe(`
        * * Field Name: Rank
        * * Display Name: Rank
        * * SQL Data Type: int
        * * Description: Priority rank of this source among sources for the same standard, starting at 1.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Declaration order of this source, used as tie-break within the same rank.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Status: z.union([z.literal('Active'), z.literal('Proposed'), z.literal('Retired')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Proposed
    *   * Retired
        * * Description: Lifecycle status of this response source or data binding: Proposed, Active or Retired.`),
    QueryID: z.string().nullable().describe(`
        * * Field Name: QueryID
        * * Display Name: Query
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Queries (vwQueries.ID)
        * * Description: The saved platform query evaluated when SourceType is Host Query.`),
    ResultField: z.string().nullable().describe(`
        * * Field Name: ResultField
        * * Display Name: Result Field
        * * SQL Data Type: nvarchar(128)
        * * Description: Column name read from the first row returned by the host query.`),
    PartyParameter: z.string().nullable().describe(`
        * * Field Name: PartyParameter
        * * Display Name: Party Parameter
        * * SQL Data Type: nvarchar(128)
        * * Description: Query parameter name receiving the subject's PartyRecordID.`),
    LastDryRunAt: z.date().nullable().describe(`
        * * Field Name: LastDryRunAt
        * * Display Name: Last Dry Run At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this binding was most recently dry-run.`),
    LastDryRunOutcome: z.union([z.literal('Failed'), z.literal('Nothing Found'), z.literal('Value Found')]).nullable().describe(`
        * * Field Name: LastDryRunOutcome
        * * Display Name: Last Dry Run Outcome
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Nothing Found
    *   * Value Found
        * * Description: Outcome recorded by the most recent dry run.`),
    LastDryRunNote: z.string().nullable().describe(`
        * * Field Name: LastDryRunNote
        * * Display Name: Last Dry Run Note
        * * SQL Data Type: nvarchar(500)
        * * Description: Diagnostic note recorded by the most recent dry run.`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
    DocumentRequirement: z.string().nullable().describe(`
        * * Field Name: DocumentRequirement
        * * Display Name: Document Requirement
        * * SQL Data Type: nvarchar(255)`),
    Query: z.string().nullable().describe(`
        * * Field Name: Query
        * * Display Name: Query Definition
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingResponseSourceEntityType = z.infer<typeof mjBizAppsCredentialingResponseSourceSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Assignment Sections
 */
export const mjBizAppsCredentialingReviewAssignmentSectionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ReviewAssignmentID: z.string().describe(`
        * * Field Name: ReviewAssignmentID
        * * Display Name: Review Assignment
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Assignments (vwReviewAssignments.ID)
        * * Description: The review assignment this section scope belongs to.`),
    SectionID: z.string().describe(`
        * * Field Name: SectionID
        * * Display Name: Section
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Sections (vwSections.ID)
        * * Description: The program version section assigned to the reviewer.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Section: z.string().nullable().describe(`
        * * Field Name: Section
        * * Display Name: Section Name
        * * SQL Data Type: nvarchar(255)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingReviewAssignmentSectionEntityType = z.infer<typeof mjBizAppsCredentialingReviewAssignmentSectionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Assignments
 */
export const mjBizAppsCredentialingReviewAssignmentSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application being reviewed.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ReviewerUserID: z.string().describe(`
        * * Field Name: ReviewerUserID
        * * Display Name: Reviewer User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user assigned to review this application.`),
    DueAt: z.date().nullable().describe(`
        * * Field Name: DueAt
        * * Display Name: Due At
        * * SQL Data Type: datetimeoffset
        * * Description: Optional target due date for completing this review.`),
    Status: z.union([z.literal('Assigned'), z.literal('Complete'), z.literal('In Progress'), z.literal('Withdrawn')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Assigned
    * * Value List Type: List
    * * Possible Values 
    *   * Assigned
    *   * Complete
    *   * In Progress
    *   * Withdrawn
        * * Description: Current state of the reviewer's assignment.`),
    ConflictAttestedAt: z.date().nullable().describe(`
        * * Field Name: ConflictAttestedAt
        * * Display Name: Conflict Attested At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the reviewer attested to having no conflict of interest with the subject.`),
    LastVisitedAt: z.date().nullable().describe(`
        * * Field Name: LastVisitedAt
        * * Display Name: Last Visited At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the reviewer last opened the review workspace for this application.`),
    AssignedByUserID: z.string().describe(`
        * * Field Name: AssignedByUserID
        * * Display Name: Assigned By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who created this assignment.`),
    ReviewerNumber: z.number().describe(`
        * * Field Name: ReviewerNumber
        * * Display Name: Reviewer Number
        * * SQL Data Type: int
        * * Description: Per-application sequential reviewer label number (e.g., Reviewer 2).`),
    ReviewTeamID: z.string().nullable().describe(`
        * * Field Name: ReviewTeamID
        * * Display Name: Review Team
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
        * * Description: Optional review team this assignment belongs to.`),
    Role: z.union([z.literal('Chair'), z.literal('Member'), z.literal('Observer'), z.literal('Trainee')]).describe(`
        * * Field Name: Role
        * * Display Name: Role
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Member
    * * Value List Type: List
    * * Possible Values 
    *   * Chair
    *   * Member
    *   * Observer
    *   * Trainee
        * * Description: Reviewer role within a team: Chair, Member, Observer, or Trainee.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewerUser: z.string().nullable().describe(`
        * * Field Name: ReviewerUser
        * * Display Name: Reviewer Name
        * * SQL Data Type: nvarchar(100)`),
    AssignedByUser: z.string().nullable().describe(`
        * * Field Name: AssignedByUser
        * * Display Name: Assigned By Name
        * * SQL Data Type: nvarchar(100)`),
    ReviewTeam: z.string().nullable().describe(`
        * * Field Name: ReviewTeam
        * * Display Name: Review Team Info
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsCredentialingReviewAssignmentEntityType = z.infer<typeof mjBizAppsCredentialingReviewAssignmentSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Messages
 */
export const mjBizAppsCredentialingReviewMessageSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this conversation message belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    StandardID: z.string().nullable().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard this message concerns, or NULL for the application-wide conversation.`),
    AuthorType: z.union([z.literal('Agent'), z.literal('Applicant'), z.literal('Committee'), z.literal('Reviewer'), z.literal('Staff')]).describe(`
        * * Field Name: AuthorType
        * * Display Name: Author Type
        * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * Agent
    *   * Applicant
    *   * Committee
    *   * Reviewer
    *   * Staff
        * * Description: Role-neutral standing category of the author.`),
    AuthorUserID: z.string().nullable().describe(`
        * * Field Name: AuthorUserID
        * * Display Name: Author User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The human author's user account, or NULL for agent and imported messages.`),
    Lane: z.union([z.literal('Internal'), z.literal('With Applicant')]).describe(`
        * * Field Name: Lane
        * * Display Name: Lane
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Internal
    *   * With Applicant
        * * Description: Visibility lane: Internal or With Applicant.`),
    Channel: z.union([z.literal('Committee'), z.literal('Everyone'), z.literal('Reviewers'), z.literal('Staff')]).describe(`
        * * Field Name: Channel
        * * Display Name: Channel
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Everyone
    * * Value List Type: List
    * * Possible Values 
    *   * Committee
    *   * Everyone
    *   * Reviewers
    *   * Staff
        * * Description: Notification target channel badge.`),
    IsForCommittee: z.boolean().describe(`
        * * Field Name: IsForCommittee
        * * Display Name: Is For Committee
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this applicant-lane message is flagged for inclusion on the committee docket.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Message text.`),
    ReleaseState: z.union([z.literal('Declined'), z.literal('Held'), z.literal('Not Required'), z.literal('Released'), z.literal('Rewritten')]).describe(`
        * * Field Name: ReleaseState
        * * Display Name: Release State
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Not Required
    * * Value List Type: List
    * * Possible Values 
    *   * Declined
    *   * Held
    *   * Not Required
    *   * Released
    *   * Rewritten
        * * Description: Staff mediation state for messages bound for the applicant.`),
    ReleasesMessageID: z.string().nullable().describe(`
        * * Field Name: ReleasesMessageID
        * * Display Name: Releases Message ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Messages (vwReviewMessages.ID)
        * * Description: The held reviewer message that this staff-authored message releases or rewrites.`),
    IsImported: z.boolean().describe(`
        * * Field Name: IsImported
        * * Display Name: Is Imported
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this message was imported as historical data.`),
    ReviewRunID: z.string().nullable().describe(`
        * * Field Name: ReviewRunID
        * * Display Name: Review Run ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Runs (vwReviewRuns.ID)
        * * Description: The Reply review run that wrote this agent message; null for a message a person wrote.`),
    AIPromptRunID: z.string().nullable().describe(`
        * * Field Name: AIPromptRunID
        * * Display Name: AI Prompt Run ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
        * * Description: The prompt run whose answer this agent message carries; null for a message a person wrote.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    AuthorUser: z.string().nullable().describe(`
        * * Field Name: AuthorUser
        * * Display Name: Author User
        * * SQL Data Type: nvarchar(100)`),
    ReviewRun: z.string().nullable().describe(`
        * * Field Name: ReviewRun
        * * Display Name: Review Run
        * * SQL Data Type: nvarchar(20)`),
    AIPromptRun: z.string().nullable().describe(`
        * * Field Name: AIPromptRun
        * * Display Name: AI Prompt Run
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingReviewMessageEntityType = z.infer<typeof mjBizAppsCredentialingReviewMessageSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Observations
 */
export const mjBizAppsCredentialingReviewObservationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this observation belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    StandardID: z.string().nullable().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard this observation concerns, or NULL when application-level.`),
    AuthorType: z.union([z.literal('Agent'), z.literal('Human')]).describe(`
        * * Field Name: AuthorType
        * * Display Name: Author Type
        * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * Agent
    *   * Human
        * * Description: Whether this observation was authored by a human or an AI agent.`),
    AuthorUserID: z.string().nullable().describe(`
        * * Field Name: AuthorUserID
        * * Display Name: Author User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The human author's user account, or NULL for agent-written and imported rows.`),
    AgentName: z.string().nullable().describe(`
        * * Field Name: AgentName
        * * Display Name: Agent Name
        * * SQL Data Type: nvarchar(50)
        * * Description: Name of the review agent that authored this row, when AuthorType is Agent.`),
    ObservationType: z.union([z.literal('Comment'), z.literal('Discrepancy'), z.literal('Finding'), z.literal('Flag'), z.literal('Recommendation')]).describe(`
        * * Field Name: ObservationType
        * * Display Name: Observation Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Comment
    *   * Discrepancy
    *   * Finding
    *   * Flag
    *   * Recommendation
        * * Description: Category of observation.`),
    Severity: z.union([z.literal('High'), z.literal('Low'), z.literal('Medium')]).describe(`
        * * Field Name: Severity
        * * Display Name: Severity
        * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * High
    *   * Low
    *   * Medium
        * * Description: Severity derived from program routing rules.`),
    Confidence: z.number().nullable().describe(`
        * * Field Name: Confidence
        * * Display Name: Confidence
        * * SQL Data Type: decimal(5, 4)
        * * Description: Model confidence score between 0 and 1, when supplied by an agent.`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Text of the observation.`),
    Reasoning: z.string().nullable().describe(`
        * * Field Name: Reasoning
        * * Display Name: Reasoning
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Detailed reasoning shown under Why in provenance panels.`),
    Lane: z.union([z.literal('Internal'), z.literal('With Applicant')]).describe(`
        * * Field Name: Lane
        * * Display Name: Lane
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Internal
    *   * With Applicant
        * * Description: Visibility lane: Internal or With Applicant.`),
    Status: z.union([z.literal('Open'), z.literal('Resolved')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Open
    *   * Resolved
        * * Description: Resolution state of the observation.`),
    ResolvedByUserID: z.string().nullable().describe(`
        * * Field Name: ResolvedByUserID
        * * Display Name: Resolved By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who resolved this observation.`),
    ResolvedAt: z.date().nullable().describe(`
        * * Field Name: ResolvedAt
        * * Display Name: Resolved At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this observation was resolved.`),
    ParentObservationID: z.string().nullable().describe(`
        * * Field Name: ParentObservationID
        * * Display Name: Parent Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: Root observation when this row is a one-level thread reply.`),
    IsBoardAction: z.boolean().describe(`
        * * Field Name: IsBoardAction
        * * Display Name: Is Board Action
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this row is an applicant-visible flag indicating governing-body attention.`),
    IsAutomatedResult: z.boolean().describe(`
        * * Field Name: IsAutomatedResult
        * * Display Name: Is Automated Result
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this row records the automated verdict for an AI Automated standard.`),
    Verdict: z.union([z.literal('Deficient'), z.literal('Discrepancy'), z.literal('Injection Attempt'), z.literal('Met'), z.literal('Unreadable')]).nullable().describe(`
        * * Field Name: Verdict
        * * Display Name: Verdict
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Deficient
    *   * Discrepancy
    *   * Injection Attempt
    *   * Met
    *   * Unreadable
        * * Description: Structured agent verdict associated with this observation.`),
    IsImported: z.boolean().describe(`
        * * Field Name: IsImported
        * * Display Name: Is Imported
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this observation was imported as historical commentary.`),
    IsSuperseded: z.boolean().describe(`
        * * Field Name: IsSuperseded
        * * Display Name: Is Superseded
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether a newer review run replaced this observation.`),
    ReviewRunID: z.string().nullable().describe(`
        * * Field Name: ReviewRunID
        * * Display Name: Review Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Runs (vwReviewRuns.ID)
        * * Description: The review run that created this observation, when authored by an agent.`),
    AIPromptRunID: z.string().nullable().describe(`
        * * Field Name: AIPromptRunID
        * * Display Name: AI Prompt Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
        * * Description: The MemberJunction AI prompt run that generated this observation.`),
    EvaluationRunID: z.string().nullable().describe(`
        * * Field Name: EvaluationRunID
        * * Display Name: Evaluation Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evaluation Runs (vwEvaluationRuns.ID)
        * * Description: The offline evaluation run when this observation belongs to the isolated replay lane.`),
    EvidenceDocumentID: z.string().nullable().describe(`
        * * Field Name: EvidenceDocumentID
        * * Display Name: Evidence Document
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
        * * Description: The evidence document cited by this observation, when applicable.`),
    Excerpt: z.string().nullable().describe(`
        * * Field Name: Excerpt
        * * Display Name: Excerpt
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Verbatim excerpt located in the cited document's extracted text.`),
    StartOffset: z.number().nullable().describe(`
        * * Field Name: StartOffset
        * * Display Name: Start Offset
        * * SQL Data Type: int
        * * Description: Zero-based character start offset of Excerpt within ExtractedText.`),
    EndOffset: z.number().nullable().describe(`
        * * Field Name: EndOffset
        * * Display Name: End Offset
        * * SQL Data Type: int
        * * Description: Exclusive character end offset of Excerpt within ExtractedText.`),
    ExpectedValue: z.string().nullable().describe(`
        * * Field Name: ExpectedValue
        * * Display Name: Expected Value
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Value returned by host instance data for a discrepancy observation.`),
    FoundValue: z.string().nullable().describe(`
        * * Field Name: FoundValue
        * * Display Name: Found Value
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Confirmed applicant response value compared against ExpectedValue for a discrepancy observation.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    AuthorUser: z.string().nullable().describe(`
        * * Field Name: AuthorUser
        * * Display Name: Author User Name
        * * SQL Data Type: nvarchar(100)`),
    ResolvedByUser: z.string().nullable().describe(`
        * * Field Name: ResolvedByUser
        * * Display Name: Resolved By User Name
        * * SQL Data Type: nvarchar(100)`),
    ParentObservation: z.string().nullable().describe(`
        * * Field Name: ParentObservation
        * * Display Name: Parent Observation
        * * SQL Data Type: nvarchar(20)`),
    ReviewRun: z.string().nullable().describe(`
        * * Field Name: ReviewRun
        * * Display Name: Review Run
        * * SQL Data Type: nvarchar(20)`),
    AIPromptRun: z.string().nullable().describe(`
        * * Field Name: AIPromptRun
        * * Display Name: AI Prompt Run Name
        * * SQL Data Type: nvarchar(255)`),
    EvaluationRun: z.string().nullable().describe(`
        * * Field Name: EvaluationRun
        * * Display Name: Evaluation Run
        * * SQL Data Type: char(64)`),
    EvidenceDocument: z.string().nullable().describe(`
        * * Field Name: EvidenceDocument
        * * Display Name: Evidence Document
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingReviewObservationEntityType = z.infer<typeof mjBizAppsCredentialingReviewObservationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Run Standards
 */
export const mjBizAppsCredentialingReviewRunStandardSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ReviewRunID: z.string().describe(`
        * * Field Name: ReviewRunID
        * * Display Name: Review Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Runs (vwReviewRuns.ID)
        * * Description: The review run this checkpoint belongs to.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard evaluated at this checkpoint.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Outcome: z.union([z.literal('Could Not Run'), z.literal('Refused'), z.literal('Written')]).describe(`
        * * Field Name: Outcome
        * * Display Name: Outcome
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Could Not Run
    *   * Refused
    *   * Written
        * * Description: Outcome of evaluating this standard in the run.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ReviewRun: z.string().nullable().describe(`
        * * Field Name: ReviewRun
        * * Display Name: Review Run
        * * SQL Data Type: nvarchar(20)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingReviewRunStandardEntityType = z.infer<typeof mjBizAppsCredentialingReviewRunStandardSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Runs
 */
export const mjBizAppsCredentialingReviewRunSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application processed by this run.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Kind: z.union([z.literal('Replay'), z.literal('Reply'), z.literal('Review'), z.literal('Verify')]).describe(`
        * * Field Name: Kind
        * * Display Name: Kind
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Replay
    *   * Reply
    *   * Review
    *   * Verify
        * * Description: Kind of automated run: Review, Verify, Reply or Replay.`),
    SectionID: z.string().nullable().describe(`
        * * Field Name: SectionID
        * * Display Name: Section
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Sections (vwSections.ID)
        * * Description: Optional program section when the run is scoped to a single section.`),
    TriggerObservationID: z.string().nullable().describe(`
        * * Field Name: TriggerObservationID
        * * Display Name: Trigger Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: The observation thread mention that triggered this Reply run, when applicable.`),
    TriggerMessageID: z.string().nullable().describe(`
        * * Field Name: TriggerMessageID
        * * Display Name: Trigger Message
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Messages (vwReviewMessages.ID)
        * * Description: The conversation message mention that triggered this Reply run, when applicable.`),
    IsSubmissionRun: z.boolean().describe(`
        * * Field Name: IsSubmissionRun
        * * Display Name: Is Submission Run
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this run was enqueued automatically when the application was submitted.`),
    EvaluationRunID: z.string().nullable().describe(`
        * * Field Name: EvaluationRunID
        * * Display Name: Evaluation Run
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evaluation Runs (vwEvaluationRuns.ID)
        * * Description: The offline evaluation run this Replay run belongs to, or NULL for production runs.`),
    RequestedByUserID: z.string().nullable().describe(`
        * * Field Name: RequestedByUserID
        * * Display Name: Requested By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who requested this run, or NULL when enqueued automatically.`),
    Status: z.union([z.literal('Complete'), z.literal('Could Not Run'), z.literal('Failed'), z.literal('Pending'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Could Not Run
    *   * Failed
    *   * Pending
    *   * Running
        * * Description: Current queue and execution status of the run.`),
    ClaimID: z.string().nullable().describe(`
        * * Field Name: ClaimID
        * * Display Name: Claim
        * * SQL Data Type: uniqueidentifier
        * * Description: Identifier of the background worker claim currently executing this run.`),
    ClaimedAt: z.date().nullable().describe(`
        * * Field Name: ClaimedAt
        * * Display Name: Claimed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the active claim was taken or last renewed.`),
    Attempts: z.number().describe(`
        * * Field Name: Attempts
        * * Display Name: Attempts
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Number of execution attempts made for this run.`),
    StandardsRead: z.number().describe(`
        * * Field Name: StandardsRead
        * * Display Name: Standards Read
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Count of standards checkpointed by this run.`),
    RowsWritten: z.number().describe(`
        * * Field Name: RowsWritten
        * * Display Name: Rows Written
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Count of observations successfully written by this run.`),
    RowsRefused: z.number().describe(`
        * * Field Name: RowsRefused
        * * Display Name: Rows Refused
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Count of model outputs refused because quoted evidence could not be located or validation failed.`),
    Note: z.string().nullable().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(500)
        * * Description: User-facing note describing partial failures, caps or inability to run.`),
    Summary: z.string().nullable().describe(`
        * * Field Name: Summary
        * * Display Name: Summary
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Application-level summary generated from this run's findings.`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when execution of this run began.`),
    FinishedAt: z.date().nullable().describe(`
        * * Field Name: FinishedAt
        * * Display Name: Finished At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when execution of this run completed or stopped.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    Section: z.string().nullable().describe(`
        * * Field Name: Section
        * * Display Name: Section Name
        * * SQL Data Type: nvarchar(255)`),
    TriggerObservation: z.string().nullable().describe(`
        * * Field Name: TriggerObservation
        * * Display Name: Trigger Observation
        * * SQL Data Type: nvarchar(20)`),
    EvaluationRun: z.string().nullable().describe(`
        * * Field Name: EvaluationRun
        * * Display Name: Evaluation Run
        * * SQL Data Type: char(64)`),
    RequestedByUser: z.string().nullable().describe(`
        * * Field Name: RequestedByUser
        * * Display Name: Requested By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingReviewRunEntityType = z.infer<typeof mjBizAppsCredentialingReviewRunSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Review Teams
 */
export const mjBizAppsCredentialingReviewTeamSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the review team.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this review team evaluates.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    Kind: z.union([z.literal('Desk Review'), z.literal('Oral Board'), z.literal('Site Visit')]).describe(`
        * * Field Name: Kind
        * * Display Name: Kind
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Desk Review
    *   * Oral Board
    *   * Site Visit
        * * Description: Kind of team: Desk Review, Site Visit, or Oral Board.`),
    Status: z.union([z.literal('Active'), z.literal('Complete'), z.literal('Dissolved')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Complete
    *   * Dissolved
        * * Description: Lifecycle state of the team: Active, Complete, or Dissolved.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    SpaceTypeID: z.string().describe(`
        * * Field Name: SpaceTypeID
        * * Display Name: Space Type
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Types (vwSpaceTypes.ID)`),
    ParentID: z.string().nullable().describe(`
        * * Field Name: ParentID
        * * Display Name: Parent Space
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)`),
    OwnerID: z.string().describe(`
        * * Field Name: OwnerID
        * * Display Name: Owner
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)`),
    InheritsMembership: z.boolean().describe(`
        * * Field Name: InheritsMembership
        * * Display Name: Inherits Membership
        * * SQL Data Type: bit`),
    AgentRetrieval: z.string().describe(`
        * * Field Name: AgentRetrieval
        * * Display Name: Agent Retrieval
        * * SQL Data Type: nvarchar(30)`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset`),
    ClosedAt: z.date().nullable().describe(`
        * * Field Name: ClosedAt
        * * Display Name: Closed At
        * * SQL Data Type: datetimeoffset`),
    AllowParentAssignees: z.boolean().describe(`
        * * Field Name: AllowParentAssignees
        * * Display Name: Allow Parent Assignees
        * * SQL Data Type: bit`),
    PlannedCloseAt: z.date().nullable().describe(`
        * * Field Name: PlannedCloseAt
        * * Display Name: Planned Close At
        * * SQL Data Type: datetimeoffset`),
    IconClass: z.string().nullable().describe(`
        * * Field Name: IconClass
        * * Display Name: Icon Class
        * * SQL Data Type: nvarchar(100)`),
    Color: z.string().nullable().describe(`
        * * Field Name: Color
        * * Display Name: Color
        * * SQL Data Type: nvarchar(50)`),
    BackgroundImageURL: z.string().nullable().describe(`
        * * Field Name: BackgroundImageURL
        * * Display Name: Background Image URL
        * * SQL Data Type: nvarchar(1000)`),
    Configuration: z.string().nullable().describe(`
        * * Field Name: Configuration
        * * Display Name: Configuration
        * * SQL Data Type: nvarchar(MAX)`),
    StatusID: z.string().nullable().describe(`
        * * Field Name: StatusID
        * * Display Name: Status ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Type Status (vwSpaceTypeStatus.ID)`),
    ImageURL: z.string().nullable().describe(`
        * * Field Name: ImageURL
        * * Display Name: Image URL
        * * SQL Data Type: nvarchar(MAX)`),
    PriorityLevel: z.string().describe(`
        * * Field Name: PriorityLevel
        * * Display Name: Priority Level
        * * SQL Data Type: nvarchar(20)`),
    ObjectiveSummary: z.string().nullable().describe(`
        * * Field Name: ObjectiveSummary
        * * Display Name: Objective Summary
        * * SQL Data Type: nvarchar(500)`),
    KpiTargetSummary: z.string().nullable().describe(`
        * * Field Name: KpiTargetSummary
        * * Display Name: Kpi Target Summary
        * * SQL Data Type: nvarchar(500)`),
    CalendarSyncProvider: z.string().describe(`
        * * Field Name: CalendarSyncProvider
        * * Display Name: Calendar Sync Provider
        * * SQL Data Type: nvarchar(20)`),
    CalendarSyncBindingID: z.string().nullable().describe(`
        * * Field Name: CalendarSyncBindingID
        * * Display Name: Calendar Sync Binding
        * * SQL Data Type: nvarchar(450)`),
    AssistantIndexingPolicy: z.string().describe(`
        * * Field Name: AssistantIndexingPolicy
        * * Display Name: Assistant Indexing Policy
        * * SQL Data Type: nvarchar(20)`),
    ContactPrivacyLevel: z.string().describe(`
        * * Field Name: ContactPrivacyLevel
        * * Display Name: Contact Privacy Level
        * * SQL Data Type: nvarchar(20)`),
    OrganizationID: z.string().nullable().describe(`
        * * Field Name: OrganizationID
        * * Display Name: Organization
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingReviewTeamEntityType = z.infer<typeof mjBizAppsCredentialingReviewTeamSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Sections
 */
export const mjBizAppsCredentialingSectionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version this section belongs to.`),
    Number: z.string().describe(`
        * * Field Name: Number
        * * Display Name: Number
        * * SQL Data Type: nvarchar(20)
        * * Description: The section number shown to applicants and reviewers, unique within its version.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: The title of the section.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What the standards in this section cover.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: The position of the section within its version, lowest first.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
  });
});

export type mjBizAppsCredentialingSectionEntityType = z.infer<typeof mjBizAppsCredentialingSectionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Site Visit Interviews
 */
export const mjBizAppsCredentialingSiteVisitInterviewSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the site visit interview.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application being visited, set from the review team.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ReviewTeamID: z.string().describe(`
        * * Field Name: ReviewTeamID
        * * Display Name: Review Team ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
        * * Description: The Site Visit review team that requested this interview.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard the interview is about.`),
    PersonName: z.string().describe(`
        * * Field Name: PersonName
        * * Display Name: Person Name
        * * SQL Data Type: nvarchar(200)
        * * Description: Full name of the person asked to be interviewed.`),
    PersonTitle: z.string().nullable().describe(`
        * * Field Name: PersonTitle
        * * Display Name: Person Title
        * * SQL Data Type: nvarchar(200)
        * * Description: Optional job title or role of the person interviewed.`),
    PersonEmail: z.string().describe(`
        * * Field Name: PersonEmail
        * * Display Name: Person Email
        * * SQL Data Type: nvarchar(255)
        * * Description: Email address where the interview invitation is sent.`),
    DueAt: z.date().describe(`
        * * Field Name: DueAt
        * * Display Name: Due At
        * * SQL Data Type: datetimeoffset
        * * Description: When the interview is due; the interview link stops working then.`),
    Status: z.union([z.literal('Cancelled'), z.literal('Open'), z.literal('Read')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Cancelled
    *   * Open
    *   * Read
        * * Description: Whether staff still wait for it (Open), a person has read it (Read), or it was cancelled; whether it was sent, is in progress or finished is read live from the interview system.`),
    ReadByUserID: z.string().nullable().describe(`
        * * Field Name: ReadByUserID
        * * Display Name: Read By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who marked this interview as read; set only when Status is Read.`),
    ReadAt: z.date().nullable().describe(`
        * * Field Name: ReadAt
        * * Display Name: Read At
        * * SQL Data Type: datetimeoffset
        * * Description: When this interview was marked as read; set only when Status is Read.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewTeam: z.string().nullable().describe(`
        * * Field Name: ReviewTeam
        * * Display Name: Review Team
        * * SQL Data Type: nvarchar(200)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    ReadByUser: z.string().nullable().describe(`
        * * Field Name: ReadByUser
        * * Display Name: Read By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingSiteVisitInterviewEntityType = z.infer<typeof mjBizAppsCredentialingSiteVisitInterviewSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Site Visits
 */
export const mjBizAppsCredentialingSiteVisitSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the site visit.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application being visited.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ReviewTeamID: z.string().describe(`
        * * Field Name: ReviewTeamID
        * * Display Name: Review Team ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
        * * Description: The Site Visit review team conducting this visit.`),
    StartsAt: z.date().describe(`
        * * Field Name: StartsAt
        * * Display Name: Starts At
        * * SQL Data Type: datetimeoffset
        * * Description: Scheduled start timestamp of the site visit.`),
    EndsAt: z.date().describe(`
        * * Field Name: EndsAt
        * * Display Name: Ends At
        * * SQL Data Type: datetimeoffset
        * * Description: Scheduled end timestamp of the site visit.`),
    Format: z.union([z.literal('On Site'), z.literal('Virtual')]).describe(`
        * * Field Name: Format
        * * Display Name: Format
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * On Site
    *   * Virtual
        * * Description: Visit format: On Site or Virtual.`),
    Location: z.string().nullable().describe(`
        * * Field Name: Location
        * * Display Name: Location
        * * SQL Data Type: nvarchar(500)
        * * Description: Physical address or meeting location details for the site visit.`),
    Agenda: z.string().nullable().describe(`
        * * Field Name: Agenda
        * * Display Name: Agenda
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional itinerary or agenda for the site visit.`),
    Status: z.union([z.literal('Cancelled'), z.literal('Completed'), z.literal('Confirmed'), z.literal('Planned')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Planned
    * * Value List Type: List
    * * Possible Values 
    *   * Cancelled
    *   * Completed
    *   * Confirmed
    *   * Planned
        * * Description: Lifecycle status of the site visit: Planned, Confirmed, Completed, or Cancelled.`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the site visit was marked Completed.`),
    MeetingID: z.string().nullable().describe(`
        * * Field Name: MeetingID
        * * Display Name: Meeting
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Meetings (vwMeetings.ID)
        * * Description: Canonical BizApps Tasks meeting scheduled for this site visit, when one exists.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewTeam: z.string().nullable().describe(`
        * * Field Name: ReviewTeam
        * * Display Name: Review Team
        * * SQL Data Type: nvarchar(200)`),
    __mj_Latitude: z.number().nullable().describe(`
        * * Field Name: __mj_Latitude
        * * Display Name: Mj Latitude
        * * SQL Data Type: decimal(10, 6)`),
    __mj_Longitude: z.number().nullable().describe(`
        * * Field Name: __mj_Longitude
        * * Display Name: Mj Longitude
        * * SQL Data Type: decimal(10, 6)`),
  });
});

export type mjBizAppsCredentialingSiteVisitEntityType = z.infer<typeof mjBizAppsCredentialingSiteVisitSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Staff Tasks
 */
export const mjBizAppsCredentialingStaffTaskSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the staff task.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this staff task belongs to.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    TaskGraphTaskID: z.string().describe(`
        * * Field Name: TaskGraphTaskID
        * * Display Name: Task Graph Task ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Tasks (vwTasks.ID)
        * * Description: The waiting MJ Task ID in the task graph engine that this staff task corresponds to.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Title of the staff task.`),
    Instructions: z.string().nullable().describe(`
        * * Field Name: Instructions
        * * Display Name: Instructions
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional instructions shown to staff completing the task.`),
    DueAt: z.date().nullable().describe(`
        * * Field Name: DueAt
        * * Display Name: Due At
        * * SQL Data Type: datetimeoffset
        * * Description: Optional due date for the staff task.`),
    Status: z.union([z.literal('Done'), z.literal('Open'), z.literal('Rejected'), z.literal('Withdrawn')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Done
    *   * Open
    *   * Rejected
    *   * Withdrawn
        * * Description: Current status of the staff task: Open, Done, Rejected, or Withdrawn.`),
    CompletedByUserID: z.string().nullable().describe(`
        * * Field Name: CompletedByUserID
        * * Display Name: Completed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Staff user who completed or rejected this task, or NULL while Open.`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the task was completed, rejected, or withdrawn.`),
    Note: z.string().nullable().describe(`
        * * Field Name: Note
        * * Display Name: Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional staff note recorded when completing or rejecting the task.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    TaskGraphTask: z.string().nullable().describe(`
        * * Field Name: TaskGraphTask
        * * Display Name: Task Graph Task
        * * SQL Data Type: nvarchar(255)`),
    CompletedByUser: z.string().nullable().describe(`
        * * Field Name: CompletedByUser
        * * Display Name: Completed By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingStaffTaskEntityType = z.infer<typeof mjBizAppsCredentialingStaffTaskSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Standard Responses
 */
export const mjBizAppsCredentialingStandardResponseSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this response belongs to.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
        * * Description: The standard being answered.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set to match Application.SubjectID.`),
    ResponseText: z.string().nullable().describe(`
        * * Field Name: ResponseText
        * * Display Name: Response Text
        * * SQL Data Type: nvarchar(MAX)
        * * Description: The current narrative or drafted answer text.`),
    SelfAssessment: z.union([z.literal('Met'), z.literal('Not Met'), z.literal('Partially Met')]).nullable().describe(`
        * * Field Name: SelfAssessment
        * * Display Name: Self Assessment
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Met
    *   * Not Met
    *   * Partially Met
        * * Description: The applicant's self-assessment of whether the standard is met.`),
    Status: z.union([z.literal('Confirmed'), z.literal('Drafted'), z.literal('Empty'), z.literal('Flagged'), z.literal('Located'), z.literal('Prefilled')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Empty
    * * Value List Type: List
    * * Possible Values 
    *   * Confirmed
    *   * Drafted
    *   * Empty
    *   * Flagged
    *   * Located
    *   * Prefilled
        * * Description: Workflow status of this response.`),
    AuthorType: z.union([z.literal('Agent'), z.literal('Human')]).describe(`
        * * Field Name: AuthorType
        * * Display Name: Author Type
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Agent
    *   * Human
        * * Description: Whether the current response text was written by a human or an automated reader.`),
    LastEditedByUserID: z.string().nullable().describe(`
        * * Field Name: LastEditedByUserID
        * * Display Name: Last Edited By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who most recently edited this response.`),
    ConfirmedByUserID: z.string().nullable().describe(`
        * * Field Name: ConfirmedByUserID
        * * Display Name: Confirmed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The subject contact who confirmed this response.`),
    ConfirmedAt: z.date().nullable().describe(`
        * * Field Name: ConfirmedAt
        * * Display Name: Confirmed At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when this response was confirmed.`),
    SourceType: z.union([z.literal('Document Extraction'), z.literal('Host Query'), z.literal('Prior Response')]).nullable().describe(`
        * * Field Name: SourceType
        * * Display Name: Source Type
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Document Extraction
    *   * Host Query
    *   * Prior Response
        * * Description: Kind of source that supplied a prefilled or located response.`),
    SourceLabel: z.string().nullable().describe(`
        * * Field Name: SourceLabel
        * * Display Name: Source Label
        * * SQL Data Type: nvarchar(500)
        * * Description: Human-readable label of the source shown in provenance, such as the document file name.`),
    SourceReference: z.string().nullable().describe(`
        * * Field Name: SourceReference
        * * Display Name: Source Reference
        * * SQL Data Type: nvarchar(100)
        * * Description: Identifier of the source record, such as the extraction ID.`),
    SourceRetrievedAt: z.date().nullable().describe(`
        * * Field Name: SourceRetrievedAt
        * * Display Name: Source Retrieved At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the prefill or located value was retrieved from its source.`),
    SourceRawValue: z.string().nullable().describe(`
        * * Field Name: SourceRawValue
        * * Display Name: Source Raw Value
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Original value resolved from the source, preserved if the applicant edits the text.`),
    IsStale: z.boolean().describe(`
        * * Field Name: IsStale
        * * Display Name: Is Stale
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether the underlying source changed after this response was drafted.`),
    ReopenReason: z.string().nullable().describe(`
        * * Field Name: ReopenReason
        * * Display Name: Reopen Reason
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Staff explanation recorded when a confirmed response was reopened.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application
        * * SQL Data Type: nvarchar(200)`),
    Standard: z.string().nullable().describe(`
        * * Field Name: Standard
        * * Display Name: Standard
        * * SQL Data Type: nvarchar(50)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    LastEditedByUser: z.string().nullable().describe(`
        * * Field Name: LastEditedByUser
        * * Display Name: Last Edited By User
        * * SQL Data Type: nvarchar(100)`),
    ConfirmedByUser: z.string().nullable().describe(`
        * * Field Name: ConfirmedByUser
        * * Display Name: Confirmed By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingStandardResponseEntityType = z.infer<typeof mjBizAppsCredentialingStandardResponseSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Standards
 */
export const mjBizAppsCredentialingStandardSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    SectionID: z.string().describe(`
        * * Field Name: SectionID
        * * Display Name: Section ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Sections (vwSections.ID)
        * * Description: The section this standard belongs to. It cannot be changed after the standard is created.`),
    ProgramVersionID: z.string().describe(`
        * * Field Name: ProgramVersionID
        * * Display Name: Program Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
        * * Description: The program version this standard belongs to. Always the version of its section.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(50)
        * * Description: The standard's code, for example "1.2", unique within its version and stored without surrounding spaces.`),
    Statement: z.string().describe(`
        * * Field Name: Statement
        * * Display Name: Statement
        * * SQL Data Type: nvarchar(MAX)
        * * Description: The text of the requirement.`),
    Guidance: z.string().nullable().describe(`
        * * Field Name: Guidance
        * * Display Name: Guidance
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Advice to applicants and reviewers on how the requirement is met and judged.`),
    ResponseType: z.union([z.literal('Assessment'), z.literal('Attestation'), z.literal('Composite'), z.literal('Evidence'), z.literal('Narrative')]).describe(`
        * * Field Name: ResponseType
        * * Display Name: Response Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Assessment
    *   * Attestation
    *   * Composite
    *   * Evidence
    *   * Narrative
        * * Description: What an applicant gives in answer: a yes or no attestation, a written narrative, supporting evidence, or a combination.`),
    IntakeMode: z.union([z.literal('Locate'), z.literal('Manual'), z.literal('Prefill')]).describe(`
        * * Field Name: IntakeMode
        * * Display Name: Intake Mode
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Manual
    * * Value List Type: List
    * * Possible Values 
    *   * Locate
    *   * Manual
    *   * Prefill
        * * Description: How the answer is gathered: typed by the applicant, located in their uploaded documents, or drafted for them to confirm.`),
    EvaluationMode: z.union([z.literal('AI Assisted'), z.literal('AI Automated'), z.literal('Human Only')]).describe(`
        * * Field Name: EvaluationMode
        * * Display Name: Evaluation Mode
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Human Only
    * * Value List Type: List
    * * Possible Values 
    *   * AI Assisted
    *   * AI Automated
    *   * Human Only
        * * Description: How far AI takes part in judging the answer. It is never edited directly; it changes only through evidence-gated promotion.`),
    IsInterpretive: z.boolean().describe(`
        * * Field Name: IsInterpretive
        * * Display Name: Is Interpretive
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether meeting the standard is a matter of judgment. An interpretive standard is always reviewed by people.`),
    IsEligibility: z.boolean().describe(`
        * * Field Name: IsEligibility
        * * Display Name: Is Eligibility
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether the standard decides if an applicant may apply at all.`),
    IsNewForVersion: z.boolean().describe(`
        * * Field Name: IsNewForVersion
        * * Display Name: Is New For Version
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether the standard was added in this version and so has no answer to carry forward from an earlier one.`),
    EvidenceHint: z.string().nullable().describe(`
        * * Field Name: EvidenceHint
        * * Display Name: Evidence Hint
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Where the supporting evidence is usually found, for example the name of a document.`),
    LineageKey: z.string().describe(`
        * * Field Name: LineageKey
        * * Display Name: Lineage Key
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newid()
        * * Description: Identifies the same requirement across versions of a program. A copy of a standard in a later version keeps this value.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: The position of the standard within its section, lowest first.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    AssessmentTiming: z.union([z.literal('Before Submission'), z.literal('During Review')]).nullable().describe(`
        * * Field Name: AssessmentTiming
        * * Display Name: Assessment Timing
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Before Submission
    *   * During Review
        * * Description: When an Assessment standard is satisfied: Before Submission (gates submit) or During Review (gates leaving In Review).`),
    PassingScore: z.number().nullable().describe(`
        * * Field Name: PassingScore
        * * Display Name: Passing Score
        * * SQL Data Type: decimal(5, 4)
        * * Description: Normalized passing threshold from 0 to 1 for an Assessment standard, or NULL when pass/fail is determined externally.`),
    RubricID: z.string().nullable().describe(`
        * * Field Name: RubricID
        * * Display Name: Rubric
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Rubrics (vwRubrics.ID)
        * * Description: Optional MemberJunction Rubric used to score an oral board or rubric-backed assessment standard.`),
    Section: z.string().nullable().describe(`
        * * Field Name: Section
        * * Display Name: Section
        * * SQL Data Type: nvarchar(255)`),
    ProgramVersion: z.string().nullable().describe(`
        * * Field Name: ProgramVersion
        * * Display Name: Program Version
        * * SQL Data Type: nvarchar(50)`),
    Rubric: z.string().nullable().describe(`
        * * Field Name: Rubric
        * * Display Name: Rubric Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingStandardEntityType = z.infer<typeof mjBizAppsCredentialingStandardSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Subject Contacts
 */
export const mjBizAppsCredentialingSubjectContactSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The credentialing subject this contact acts for.`),
    UserID: z.string().describe(`
        * * Field Name: UserID
        * * Display Name: User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The MemberJunction user account of this contact.`),
    ContactRole: z.union([z.literal('Primary'), z.literal('Staff')]).describe(`
        * * Field Name: ContactRole
        * * Display Name: Contact Role
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Primary
    * * Value List Type: List
    * * Possible Values 
    *   * Primary
    *   * Staff
        * * Description: Whether this contact is the primary applicant contact or supporting staff.`),
    InvitedByUserID: z.string().describe(`
        * * Field Name: InvitedByUserID
        * * Display Name: Invited By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The staff user who most recently invited this contact.`),
    LastInvitedAt: z.date().describe(`
        * * Field Name: LastInvitedAt
        * * Display Name: Last Invited At
        * * SQL Data Type: datetimeoffset
        * * Description: When this contact was most recently invited.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    User: z.string().nullable().describe(`
        * * Field Name: User
        * * Display Name: User
        * * SQL Data Type: nvarchar(100)`),
    InvitedByUser: z.string().nullable().describe(`
        * * Field Name: InvitedByUser
        * * Display Name: Invited By User
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingSubjectContactEntityType = z.infer<typeof mjBizAppsCredentialingSubjectContactSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Subjects
 */
export const mjBizAppsCredentialingSubjectSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    AccreditingOrganizationID: z.string().describe(`
        * * Field Name: AccreditingOrganizationID
        * * Display Name: Accrediting Organization ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
        * * Description: The accrediting organization that owns this subject record. Cannot be changed after creation.`),
    SubjectType: z.union([z.literal('Organization'), z.literal('Person')]).describe(`
        * * Field Name: SubjectType
        * * Display Name: Subject Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Organization
    *   * Person
        * * Description: Whether this subject is a person or an organization.`),
    DisplayName: z.string().describe(`
        * * Field Name: DisplayName
        * * Display Name: Display Name
        * * SQL Data Type: nvarchar(255)
        * * Description: The subject's name shown on applications and certificates, unique within its accrediting organization.`),
    PrimaryEmail: z.string().describe(`
        * * Field Name: PrimaryEmail
        * * Display Name: Primary Email
        * * SQL Data Type: nvarchar(255)
        * * Description: The primary contact email address for this subject.`),
    Status: z.union([z.literal('Active'), z.literal('Inactive')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
        * * Description: Whether this subject is active or inactive.`),
    PartyEntityID: z.string().nullable().describe(`
        * * Field Name: PartyEntityID
        * * Display Name: Party Entity ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
        * * Description: The host system entity whose record represents this subject, when linked to a host record.`),
    PartyRecordID: z.string().nullable().describe(`
        * * Field Name: PartyRecordID
        * * Display Name: Party Record ID
        * * SQL Data Type: nvarchar(450)
        * * Description: The primary key value of the host system party record referenced by PartyEntityID.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ImportBatchID: z.string().nullable().describe(`
        * * Field Name: ImportBatchID
        * * Display Name: Import Batch ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Import Batches (vwImportBatches.ID)
        * * Description: Import batch that created this subject, when imported.`),
    ImportKey: z.string().nullable().describe(`
        * * Field Name: ImportKey
        * * Display Name: Import Key
        * * SQL Data Type: nvarchar(200)
        * * Description: Source key within the import batch for resumable idempotency.`),
    AccreditingOrganization: z.string().nullable().describe(`
        * * Field Name: AccreditingOrganization
        * * Display Name: Accrediting Organization
        * * SQL Data Type: nvarchar(255)`),
    PartyEntity: z.string().nullable().describe(`
        * * Field Name: PartyEntity
        * * Display Name: Party Entity
        * * SQL Data Type: nvarchar(255)`),
    ImportBatch: z.string().nullable().describe(`
        * * Field Name: ImportBatch
        * * Display Name: Import Batch
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsCredentialingSubjectEntityType = z.infer<typeof mjBizAppsCredentialingSubjectSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Sweep Runs
 */
export const mjBizAppsCredentialingSweepRunSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    StepName: z.string().describe(`
        * * Field Name: StepName
        * * Display Name: Step Name
        * * SQL Data Type: nvarchar(50)
        * * Description: Name of the periodic sweep step.`),
    Slot: z.string().describe(`
        * * Field Name: Slot
        * * Display Name: Slot
        * * SQL Data Type: nvarchar(20)
        * * Description: UTC time slot identifier (e.g., YYYY-MM-DDTHH) arbitraged by this row.`),
    ClaimID: z.string().describe(`
        * * Field Name: ClaimID
        * * Display Name: Claim ID
        * * SQL Data Type: uniqueidentifier
        * * Description: Unique identifier of the worker claim executing this slot.`),
    StartedAt: z.date().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the sweep slot claim started.`),
    FinishedAt: z.date().nullable().describe(`
        * * Field Name: FinishedAt
        * * Display Name: Finished At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the sweep slot finished, or NULL while running.`),
    Outcome: z.string().nullable().describe(`
        * * Field Name: Outcome
        * * Display Name: Outcome
        * * SQL Data Type: nvarchar(500)
        * * Description: Summary outcome or error recorded for this sweep slot.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
  });
});

export type mjBizAppsCredentialingSweepRunEntityType = z.infer<typeof mjBizAppsCredentialingSweepRunSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Team Report Findings
 */
export const mjBizAppsCredentialingTeamReportFindingSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the team report finding link.`),
    TeamReportID: z.string().describe(`
        * * Field Name: TeamReportID
        * * Display Name: Team Report
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Team Reports (vwTeamReports.ID)
        * * Description: The team report that includes this observation.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the team report, server-set.`),
    ReviewObservationID: z.string().describe(`
        * * Field Name: ReviewObservationID
        * * Display Name: Review Observation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
        * * Description: The review observation included in the report.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Display order of this finding within the report.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewObservation: z.string().nullable().describe(`
        * * Field Name: ReviewObservation
        * * Display Name: Review Observation
        * * SQL Data Type: nvarchar(20)`),
  });
});

export type mjBizAppsCredentialingTeamReportFindingEntityType = z.infer<typeof mjBizAppsCredentialingTeamReportFindingSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Credentialing: Team Reports
 */
export const mjBizAppsCredentialingTeamReportSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the team report.`),
    ApplicationID: z.string().describe(`
        * * Field Name: ApplicationID
        * * Display Name: Application
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
        * * Description: The application this team report covers.`),
    SubjectID: z.string().describe(`
        * * Field Name: SubjectID
        * * Display Name: Subject
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
        * * Description: The subject of the application, server-set.`),
    ReviewTeamID: z.string().describe(`
        * * Field Name: ReviewTeamID
        * * Display Name: Review Team
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
        * * Description: The review team that authored this report (at most one report per team).`),
    Body: z.string().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Narrative body of the team report.`),
    Status: z.union([z.literal('Draft'), z.literal('Released'), z.literal('Submitted')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Draft
    *   * Released
    *   * Submitted
        * * Description: Workflow state of the report: Draft, Submitted, or Released.`),
    SubmittedByUserID: z.string().nullable().describe(`
        * * Field Name: SubmittedByUserID
        * * Display Name: Submitted By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Team chair user who submitted the report, or NULL while Draft.`),
    SubmittedAt: z.date().nullable().describe(`
        * * Field Name: SubmittedAt
        * * Display Name: Submitted At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the chair submitted the report.`),
    ReleasedByUserID: z.string().nullable().describe(`
        * * Field Name: ReleasedByUserID
        * * Display Name: Released By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Staff user who released the report to the applicant, or NULL before release.`),
    ReleasedAt: z.date().nullable().describe(`
        * * Field Name: ReleasedAt
        * * Display Name: Released At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when staff released the report to the applicant.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Application: z.string().nullable().describe(`
        * * Field Name: Application
        * * Display Name: Application Name
        * * SQL Data Type: nvarchar(200)`),
    Subject: z.string().nullable().describe(`
        * * Field Name: Subject
        * * Display Name: Subject
        * * SQL Data Type: nvarchar(255)`),
    ReviewTeam: z.string().nullable().describe(`
        * * Field Name: ReviewTeam
        * * Display Name: Review Team Name
        * * SQL Data Type: nvarchar(200)`),
    SubmittedByUser: z.string().nullable().describe(`
        * * Field Name: SubmittedByUser
        * * Display Name: Submitted By User Name
        * * SQL Data Type: nvarchar(100)`),
    ReleasedByUser: z.string().nullable().describe(`
        * * Field Name: ReleasedByUser
        * * Display Name: Released By User Name
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsCredentialingTeamReportEntityType = z.infer<typeof mjBizAppsCredentialingTeamReportSchema>;
