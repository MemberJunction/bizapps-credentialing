import { BaseEntity, EntitySaveOptions, EntityDeleteOptions, CompositeKey, ValidationResult, ValidationErrorInfo, ValidationErrorType, Metadata, ProviderType, DatabaseProviderBase, RunView } from "@memberjunction/core";
import { RegisterClass } from "@memberjunction/global";
export * from '../schemas/__mj_BizAppsCredentialing.js';
import type {
  mjBizAppsCredentialingvwCredentialRegistryEntityType,
  mjBizAppsCredentialingAccreditingOrganizationEntityType,
  mjBizAppsCredentialingAgreementStatisticEntityType,
  mjBizAppsCredentialingApplicationCheckEntityType,
  mjBizAppsCredentialingApplicationClockPauseEntityType,
  mjBizAppsCredentialingApplicationDocumentEntityType,
  mjBizAppsCredentialingApplicationStageChangeEntityType,
  mjBizAppsCredentialingApplicationStandardScopeEntityType,
  mjBizAppsCredentialingApplicationEntityType,
  mjBizAppsCredentialingAssessmentResultEntityType,
  mjBizAppsCredentialingCommitteeObjectionEntityType,
  mjBizAppsCredentialingCredentialScopeEntityType,
  mjBizAppsCredentialingCredentialStatusChangeEntityType,
  mjBizAppsCredentialingCredentialEntityType,
  mjBizAppsCredentialingCycleEntityType,
  mjBizAppsCredentialingDecisionConditionStandardEntityType,
  mjBizAppsCredentialingDecisionConditionEntityType,
  mjBizAppsCredentialingDecisionScopeEntityType,
  mjBizAppsCredentialingDecisionEntityType,
  mjBizAppsCredentialingDocumentAttestationEntityType,
  mjBizAppsCredentialingDocumentRequirementEntityType,
  mjBizAppsCredentialingEvaluationMatchEntityType,
  mjBizAppsCredentialingEvaluationRunEntityType,
  mjBizAppsCredentialingEvidenceDocumentEntityType,
  mjBizAppsCredentialingExtractionEntityType,
  mjBizAppsCredentialingHookRunEntityType,
  mjBizAppsCredentialingImportBatchEntityType,
  mjBizAppsCredentialingMessageReleaseEntityType,
  mjBizAppsCredentialingModeChangeEntityType,
  mjBizAppsCredentialingNotificationLogEntityType,
  mjBizAppsCredentialingObservationReactionEntityType,
  mjBizAppsCredentialingOralBoardSessionEntityType,
  mjBizAppsCredentialingOrganizationMembershipEntityType,
  mjBizAppsCredentialingOrganizationReviewerEntityType,
  mjBizAppsCredentialingOrganizationSignatoryEntityType,
  mjBizAppsCredentialingOrganizationTemplateEntityType,
  mjBizAppsCredentialingPanelVoteEntityType,
  mjBizAppsCredentialingProgramOutcomeEntityType,
  mjBizAppsCredentialingProgramVersionHookEntityType,
  mjBizAppsCredentialingProgramVersionStageEntityType,
  mjBizAppsCredentialingProgramVersionEntityType,
  mjBizAppsCredentialingProgramEntityType,
  mjBizAppsCredentialingRecommendationEntityType,
  mjBizAppsCredentialingReportResponseEntityType,
  mjBizAppsCredentialingResponseCitationEntityType,
  mjBizAppsCredentialingResponseSourceEntityType,
  mjBizAppsCredentialingReviewAssignmentSectionEntityType,
  mjBizAppsCredentialingReviewAssignmentEntityType,
  mjBizAppsCredentialingReviewMessageEntityType,
  mjBizAppsCredentialingReviewObservationEntityType,
  mjBizAppsCredentialingReviewRunStandardEntityType,
  mjBizAppsCredentialingReviewRunEntityType,
  mjBizAppsCredentialingReviewTeamEntityType,
  mjBizAppsCredentialingSectionEntityType,
  mjBizAppsCredentialingSiteVisitInterviewEntityType,
  mjBizAppsCredentialingSiteVisitEntityType,
  mjBizAppsCredentialingStaffTaskEntityType,
  mjBizAppsCredentialingStandardResponseEntityType,
  mjBizAppsCredentialingStandardEntityType,
  mjBizAppsCredentialingSubjectContactEntityType,
  mjBizAppsCredentialingSubjectEntityType,
  mjBizAppsCredentialingSweepRunEntityType,
  mjBizAppsCredentialingTeamReportFindingEntityType,
  mjBizAppsCredentialingTeamReportEntityType
} from '../schemas/__mj_BizAppsCredentialing.js';

/**
 * MJ_BizApps_Credentialing: Accredited Credentials - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: vwCredentialRegistry
 * * Base View: vwCredentialRegistry
 * * @description Registry of the credentials held by person subjects, in every status, for verification by other apps.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Accredited Credentials')
export class mjBizAppsCredentialingvwCredentialRegistryEntity extends BaseEntity<mjBizAppsCredentialingvwCredentialRegistryEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Accredited Credentials record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Accredited Credentials record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingvwCredentialRegistryEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * MJ_BizApps_Credentialing: Accredited Credentials - AllowCreateAPI and AllowUpdateAPI are both set to 0 in the database.  Save is not allowed, so this method is generated to override the base class method and throw an error. To enable save for this entity, set AllowCreateAPI and/or AllowUpdateAPI to 1 in the database.
    * @public
    * @method
    * @override
    * @memberof mjBizAppsCredentialingvwCredentialRegistryEntity
    * @throws {Error} - Save is not allowed for MJ_BizApps_Credentialing: Accredited Credentials, to enable it set AllowCreateAPI and/or AllowUpdateAPI to 1 in the database.
    */
    public override async Save(options?: EntitySaveOptions) : Promise<boolean> {
        throw new Error('Save is not allowed for MJ_BizApps_Credentialing: Accredited Credentials, to enable it set AllowCreateAPI and/or AllowUpdateAPI to 1 in the database.');
    }

    /**
    * MJ_BizApps_Credentialing: Accredited Credentials - AllowDeleteAPI is set to 0 in the database.  Delete is not allowed, so this method is generated to override the base class method and throw an error. To enable delete for this entity, set AllowDeleteAPI to 1 in the database.
    * @public
    * @method
    * @override
    * @memberof mjBizAppsCredentialingvwCredentialRegistryEntity
    * @throws {Error} - Delete is not allowed for MJ_BizApps_Credentialing: Accredited Credentials, to enable it set AllowDeleteAPI to 1 in the database.
    */
    public override async Delete(): Promise<boolean> {
        throw new Error('Delete is not allowed for MJ_BizApps_Credentialing: Accredited Credentials, to enable it set AllowDeleteAPI to 1 in the database.');
    }

    /**
    * * Field Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Description: Unique identifier of the credential record.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: PersonID
    * * Display Name: Person
    * * SQL Data Type: uniqueidentifier
    * * Description: Unique identifier of the person holding this credential.
    */
    get PersonID(): string | null {
        return this.Get('PersonID');
    }
    set PersonID(value: string | null) {
        this.Set('PersonID', value);
    }

    /**
    * * Field Name: ProgramID
    * * Display Name: Program
    * * SQL Data Type: uniqueidentifier
    * * Description: Unique identifier of the credentialing program under which this credential was issued.
    */
    get ProgramID(): string {
        return this.Get('ProgramID');
    }
    set ProgramID(value: string) {
        this.Set('ProgramID', value);
    }

    /**
    * * Field Name: CredentialCode
    * * Display Name: Credential Code
    * * SQL Data Type: nvarchar(20)
    * * Description: Prefix code of the credential issued by the program.
    */
    get CredentialCode(): string {
        return this.Get('CredentialCode');
    }
    set CredentialCode(value: string) {
        this.Set('CredentialCode', value);
    }

    /**
    * * Field Name: CredentialName
    * * Display Name: Credential Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Name of the credentialing program.
    */
    get CredentialName(): string {
        return this.Get('CredentialName');
    }
    set CredentialName(value: string) {
        this.Set('CredentialName', value);
    }

    /**
    * * Field Name: IssuerName
    * * Display Name: Issuer Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Name of the external issuing body or the accrediting organization.
    */
    get IssuerName(): string | null {
        return this.Get('IssuerName');
    }
    set IssuerName(value: string | null) {
        this.Set('IssuerName', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Description: Current lifecycle status of the credential.
    */
    get Status(): string {
        return this.Get('Status');
    }
    set Status(value: string) {
        this.Set('Status', value);
    }

    /**
    * * Field Name: IssuedAt
    * * Display Name: Issued At
    * * SQL Data Type: date
    * * Description: Effective issue or latest renewal date of the credential.
    */
    get IssuedAt(): Date {
        return this.Get('IssuedAt');
    }
    set IssuedAt(value: Date) {
        this.Set('IssuedAt', value);
    }

    /**
    * * Field Name: ExpiresAt
    * * Display Name: Expires At
    * * SQL Data Type: date
    * * Description: Date on which the current credential term expires.
    */
    get ExpiresAt(): Date {
        return this.Get('ExpiresAt');
    }
    set ExpiresAt(value: Date) {
        this.Set('ExpiresAt', value);
    }
}


/**
 * MJ_BizApps_Credentialing: Accrediting Organizations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: AccreditingOrganization
 * * Base View: vwAccreditingOrganizations
 * * @description An accrediting body: the organization that owns credentialing programs and decides applications to them.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Accrediting Organizations')
export class mjBizAppsCredentialingAccreditingOrganizationEntity extends BaseEntity<mjBizAppsCredentialingAccreditingOrganizationEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Accrediting Organizations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Accrediting Organizations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingAccreditingOrganizationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: OrganizationID
    * * Display Name: Organization ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
    * * Description: The BizApps Common organization record for this accrediting body.
    */
    get OrganizationID(): string {
        return this.Get('OrganizationID');
    }
    set OrganizationID(value: string) {
        this.Set('OrganizationID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: The name of the accrediting body as shown on letters and certificates.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What this accrediting body does and whom it accredits.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
    * * Description: Whether the accrediting body is in use. An inactive body keeps its history but takes no new work.
    */
    get Status(): 'Active' | 'Inactive' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Inactive') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Organization
    * * Display Name: Organization
    * * SQL Data Type: nvarchar(255)
    */
    get Organization(): string | null {
        return this.Get('Organization');
    }
}


/**
 * MJ_BizApps_Credentialing: Agreement Statistics - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: AgreementStatistic
 * * Base View: vwAgreementStatistics
 * * @description Aggregated reviewer agreement and replay floor statistics per program, standard lineage and period.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Agreement Statistics')
export class mjBizAppsCredentialingAgreementStatisticEntity extends BaseEntity<mjBizAppsCredentialingAgreementStatisticEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Agreement Statistics record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Agreement Statistics record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingAgreementStatisticEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Agreement Statistics entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * AgreeRate: Agree rate must be between 0 and 1 when specified
    * * ReplayFloor: Replay floor must be between 0 and 1
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateAgreeRateRange(result);
        this.ValidateReplayFloorRange(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Agree rate must be between 0 and 1 when specified
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateAgreeRateRange(result: ValidationResult) {
    	if (this.AgreeRate != null && (this.AgreeRate < 0 || this.AgreeRate > 1)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"AgreeRate",
    			"Agree rate must be between 0 and 1.",
    			this.AgreeRate,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Replay floor must be between 0 and 1
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateReplayFloorRange(result: ValidationResult) {
    	if (this.ReplayFloor != null && (this.ReplayFloor < 0 || this.ReplayFloor > 1)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ReplayFloor",
    			"Replay floor must be between 0 and 1.",
    			this.ReplayFloor,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramID
    * * Display Name: Program
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
    * * Description: The program this statistic summarizes.
    */
    get ProgramID(): string {
        return this.Get('ProgramID');
    }
    set ProgramID(value: string) {
        this.Set('ProgramID', value);
    }

    /**
    * * Field Name: LineageKey
    * * Display Name: Lineage Key
    * * SQL Data Type: uniqueidentifier
    * * Description: Lineage key identifying the standard across program versions.
    */
    get LineageKey(): string {
        return this.Get('LineageKey');
    }
    set LineageKey(value: string) {
        this.Set('LineageKey', value);
    }

    /**
    * * Field Name: Period
    * * Display Name: Period
    * * SQL Data Type: char(7)
    * * Description: Aggregation period: 'ALL' (space-padded) for lifetime totals, or YYYY-MM.
    */
    get Period(): string {
        return this.Get('Period');
    }
    set Period(value: string) {
        this.Set('Period', value);
    }

    /**
    * * Field Name: AgreeCount
    * * Display Name: Agree Count
    * * SQL Data Type: int
    * * Description: Count of current Agree and Agree With Changes reactions.
    */
    get AgreeCount(): number {
        return this.Get('AgreeCount');
    }
    set AgreeCount(value: number) {
        this.Set('AgreeCount', value);
    }

    /**
    * * Field Name: DisagreeCount
    * * Display Name: Disagree Count
    * * SQL Data Type: int
    * * Description: Count of current Disagree reactions.
    */
    get DisagreeCount(): number {
        return this.Get('DisagreeCount');
    }
    set DisagreeCount(value: number) {
        this.Set('DisagreeCount', value);
    }

    /**
    * * Field Name: ObservationCount
    * * Display Name: Observation Count
    * * SQL Data Type: int
    * * Description: Count of distinct reacted observations included in this statistic.
    */
    get ObservationCount(): number {
        return this.Get('ObservationCount');
    }
    set ObservationCount(value: number) {
        this.Set('ObservationCount', value);
    }

    /**
    * * Field Name: ReviewerCount
    * * Display Name: Reviewer Count
    * * SQL Data Type: int
    * * Description: Count of distinct reviewers who reacted in this bucket.
    */
    get ReviewerCount(): number {
        return this.Get('ReviewerCount');
    }
    set ReviewerCount(value: number) {
        this.Set('ReviewerCount', value);
    }

    /**
    * * Field Name: AgreeRate
    * * Display Name: Agree Rate
    * * SQL Data Type: decimal(5, 4)
    * * Description: Share of reactions agreeing with AI observations, or NULL when no reactions exist.
    */
    get AgreeRate(): number | null {
        return this.Get('AgreeRate');
    }
    set AgreeRate(value: number | null) {
        this.Set('AgreeRate', value);
    }

    /**
    * * Field Name: ReplayFloor
    * * Display Name: Replay Floor
    * * SQL Data Type: decimal(5, 4)
    * * Description: Historical replay agreement floor recorded by the latest completed evaluation run.
    */
    get ReplayFloor(): number | null {
        return this.Get('ReplayFloor');
    }
    set ReplayFloor(value: number | null) {
        this.Set('ReplayFloor', value);
    }

    /**
    * * Field Name: ComputedAt
    * * Display Name: Computed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this statistic was last computed.
    */
    get ComputedAt(): Date {
        return this.Get('ComputedAt');
    }
    set ComputedAt(value: Date) {
        this.Set('ComputedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Program
    * * Display Name: Program Name
    * * SQL Data Type: nvarchar(255)
    */
    get Program(): string | null {
        return this.Get('Program');
    }
}


/**
 * MJ_BizApps_Credentialing: Application Checks - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ApplicationCheck
 * * Base View: vwApplicationChecks
 * * @description A check result recorded for an application at a stage, optionally tied to a ProgramVersionHook and overridden by staff.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Application Checks')
export class mjBizAppsCredentialingApplicationCheckEntity extends BaseEntity<mjBizAppsCredentialingApplicationCheckEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Application Checks record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Application Checks record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingApplicationCheckEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the application check.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this check applies to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ProgramVersionHookID
    * * Display Name: Program Version Hook
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Version Hooks (vwProgramVersionHooks.ID)
    * * Description: The version hook that produced this check, or NULL for non-hook checks.
    */
    get ProgramVersionHookID(): string | null {
        return this.Get('ProgramVersionHookID');
    }
    set ProgramVersionHookID(value: string | null) {
        this.Set('ProgramVersionHookID', value);
    }

    /**
    * * Field Name: HookRunID
    * * Display Name: Hook Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Hook Runs (vwHookRuns.ID)
    * * Description: The hook run that recorded this check, or NULL.
    */
    get HookRunID(): string | null {
        return this.Get('HookRunID');
    }
    set HookRunID(value: string | null) {
        this.Set('HookRunID', value);
    }

    /**
    * * Field Name: StageCode
    * * Display Name: Stage Code
    * * SQL Data Type: nvarchar(30)
    * * Description: Application stage at which this check was recorded.
    */
    get StageCode(): string {
        return this.Get('StageCode');
    }
    set StageCode(value: string) {
        this.Set('StageCode', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Display name of the check.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Result
    * * Display Name: Result
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Needs Review
    *   * Passed
    * * Description: Outcome of the check: Passed, Failed, or Needs Review.
    */
    get Result(): 'Failed' | 'Needs Review' | 'Passed' {
        return this.Get('Result');
    }
    set Result(value: 'Failed' | 'Needs Review' | 'Passed') {
        this.Set('Result', value);
    }

    /**
    * * Field Name: Summary
    * * Display Name: Summary
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Summary explanation of the check result.
    */
    get Summary(): string | null {
        return this.Get('Summary');
    }
    set Summary(value: string | null) {
        this.Set('Summary', value);
    }

    /**
    * * Field Name: EvidenceDocumentID
    * * Display Name: Evidence Document
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
    * * Description: Optional evidence document supporting this check result.
    */
    get EvidenceDocumentID(): string | null {
        return this.Get('EvidenceDocumentID');
    }
    set EvidenceDocumentID(value: string | null) {
        this.Set('EvidenceDocumentID', value);
    }

    /**
    * * Field Name: RecordedAt
    * * Display Name: Recorded At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: Timestamp when this check result was recorded.
    */
    get RecordedAt(): Date {
        return this.Get('RecordedAt');
    }
    set RecordedAt(value: Date) {
        this.Set('RecordedAt', value);
    }

    /**
    * * Field Name: IsCurrent
    * * Display Name: Is Current
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this check is the current result for its application and hook.
    */
    get IsCurrent(): boolean {
        return this.Get('IsCurrent');
    }
    set IsCurrent(value: boolean) {
        this.Set('IsCurrent', value);
    }

    /**
    * * Field Name: OverriddenByUserID
    * * Display Name: Overridden By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Staff user who overrode this check, or NULL if not overridden.
    */
    get OverriddenByUserID(): string | null {
        return this.Get('OverriddenByUserID');
    }
    set OverriddenByUserID(value: string | null) {
        this.Set('OverriddenByUserID', value);
    }

    /**
    * * Field Name: OverriddenAt
    * * Display Name: Overridden At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when staff overrode this check, or NULL.
    */
    get OverriddenAt(): Date | null {
        return this.Get('OverriddenAt');
    }
    set OverriddenAt(value: Date | null) {
        this.Set('OverriddenAt', value);
    }

    /**
    * * Field Name: OverrideReason
    * * Display Name: Override Reason
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Staff-entered reason when overriding a blocking check.
    */
    get OverrideReason(): string | null {
        return this.Get('OverrideReason');
    }
    set OverrideReason(value: string | null) {
        this.Set('OverrideReason', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ProgramVersionHook
    * * Display Name: Program Version Hook Name
    * * SQL Data Type: nvarchar(255)
    */
    get ProgramVersionHook(): string | null {
        return this.Get('ProgramVersionHook');
    }

    /**
    * * Field Name: HookRun
    * * Display Name: Hook Run
    * * SQL Data Type: nvarchar(200)
    */
    get HookRun(): string | null {
        return this.Get('HookRun');
    }

    /**
    * * Field Name: EvidenceDocument
    * * Display Name: Evidence Document
    * * SQL Data Type: nvarchar(255)
    */
    get EvidenceDocument(): string | null {
        return this.Get('EvidenceDocument');
    }

    /**
    * * Field Name: OverriddenByUser
    * * Display Name: Overridden By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get OverriddenByUser(): string | null {
        return this.Get('OverriddenByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Application Clock Pauses - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ApplicationClockPause
 * * Base View: vwApplicationClockPauses
 * * @description A pause of the application review clock while information is requested from the applicant.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Application Clock Pauses')
export class mjBizAppsCredentialingApplicationClockPauseEntity extends BaseEntity<mjBizAppsCredentialingApplicationClockPauseEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Application Clock Pauses record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Application Clock Pauses record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingApplicationClockPauseEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application whose clock was paused.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Reason
    * * Display Name: Reason
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Description of the information requested from the applicant.
    */
    get Reason(): string {
        return this.Get('Reason');
    }
    set Reason(value: string) {
        this.Set('Reason', value);
    }

    /**
    * * Field Name: PausedByUserID
    * * Display Name: Paused By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who paused the clock.
    */
    get PausedByUserID(): string {
        return this.Get('PausedByUserID');
    }
    set PausedByUserID(value: string) {
        this.Set('PausedByUserID', value);
    }

    /**
    * * Field Name: PausedAt
    * * Display Name: Paused At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the review clock was paused.
    */
    get PausedAt(): Date {
        return this.Get('PausedAt');
    }
    set PausedAt(value: Date) {
        this.Set('PausedAt', value);
    }

    /**
    * * Field Name: ResumedByUserID
    * * Display Name: Resumed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who resumed the review clock.
    */
    get ResumedByUserID(): string | null {
        return this.Get('ResumedByUserID');
    }
    set ResumedByUserID(value: string | null) {
        this.Set('ResumedByUserID', value);
    }

    /**
    * * Field Name: ResumedAt
    * * Display Name: Resumed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the review clock resumed, or NULL while paused.
    */
    get ResumedAt(): Date | null {
        return this.Get('ResumedAt');
    }
    set ResumedAt(value: Date | null) {
        this.Set('ResumedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: PausedByUser
    * * Display Name: Paused By User
    * * SQL Data Type: nvarchar(100)
    */
    get PausedByUser(): string | null {
        return this.Get('PausedByUser');
    }

    /**
    * * Field Name: ResumedByUser
    * * Display Name: Resumed By User
    * * SQL Data Type: nvarchar(100)
    */
    get ResumedByUser(): string | null {
        return this.Get('ResumedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Application Documents - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ApplicationDocument
 * * Base View: vwApplicationDocuments
 * * @description Frozen join linking a submitted application to the evidence documents and attestations in effect at submission.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Application Documents')
export class mjBizAppsCredentialingApplicationDocumentEntity extends BaseEntity<mjBizAppsCredentialingApplicationDocumentEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Application Documents record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Application Documents record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingApplicationDocumentEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Application Documents entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: Either an evidence document or a document attestation must be specified, but not both.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateEvidenceDocumentOrAttestation(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Either an evidence document or a document attestation must be specified, but not both.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEvidenceDocumentOrAttestation(result: ValidationResult) {
    	const hasEvidenceDocument = this.EvidenceDocumentID != null;
    	const hasDocumentAttestation = this.DocumentAttestationID != null;
    	if (hasEvidenceDocument === hasDocumentAttestation) {
    		result.Errors.push(new ValidationErrorInfo(
    			"EvidenceDocumentID",
    			"Either an Evidence Document or a Document Attestation must be provided, but not both.",
    			this.EvidenceDocumentID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The submitted application this frozen document link belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set to match Application.SubjectID.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: EvidenceDocumentID
    * * Display Name: Evidence Document ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
    * * Description: The evidence document frozen into the application, when this entry references a file.
    */
    get EvidenceDocumentID(): string | null {
        return this.Get('EvidenceDocumentID');
    }
    set EvidenceDocumentID(value: string | null) {
        this.Set('EvidenceDocumentID', value);
    }

    /**
    * * Field Name: DocumentAttestationID
    * * Display Name: Document Attestation ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Attestations (vwDocumentAttestations.ID)
    * * Description: The document attestation frozen into the application, when this entry references an attestation.
    */
    get DocumentAttestationID(): string | null {
        return this.Get('DocumentAttestationID');
    }
    set DocumentAttestationID(value: string | null) {
        this.Set('DocumentAttestationID', value);
    }

    /**
    * * Field Name: FrozenAt
    * * Display Name: Frozen At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this document link was frozen on submission.
    */
    get FrozenAt(): Date {
        return this.Get('FrozenAt');
    }
    set FrozenAt(value: Date) {
        this.Set('FrozenAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ReportResponseID
    * * Display Name: Report Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Report Responses (vwReportResponses.ID)
    * * Description: The report response that froze this document link, or NULL when frozen at initial submission.
    */
    get ReportResponseID(): string | null {
        return this.Get('ReportResponseID');
    }
    set ReportResponseID(value: string | null) {
        this.Set('ReportResponseID', value);
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Detail
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: EvidenceDocument
    * * Display Name: Evidence Document
    * * SQL Data Type: nvarchar(255)
    */
    get EvidenceDocument(): string | null {
        return this.Get('EvidenceDocument');
    }
}


/**
 * MJ_BizApps_Credentialing: Application Stage Changes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ApplicationStageChange
 * * Base View: vwApplicationStageChanges
 * * @description Append-only history of workflow stage transitions on an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Application Stage Changes')
export class mjBizAppsCredentialingApplicationStageChangeEntity extends BaseEntity<mjBizAppsCredentialingApplicationStageChangeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Application Stage Changes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Application Stage Changes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingApplicationStageChangeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application whose stage changed.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: FromStatus
    * * Display Name: From Status
    * * SQL Data Type: nvarchar(30)
    * * Description: Application status prior to this transition.
    */
    get FromStatus(): string {
        return this.Get('FromStatus');
    }
    set FromStatus(value: string) {
        this.Set('FromStatus', value);
    }

    /**
    * * Field Name: ToStatus
    * * Display Name: To Status
    * * SQL Data Type: nvarchar(30)
    * * Description: Application status after this transition.
    */
    get ToStatus(): string {
        return this.Get('ToStatus');
    }
    set ToStatus(value: string) {
        this.Set('ToStatus', value);
    }

    /**
    * * Field Name: ChangedByUserID
    * * Display Name: Changed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who triggered the transition, or NULL when performed by the automated sweep.
    */
    get ChangedByUserID(): string | null {
        return this.Get('ChangedByUserID');
    }
    set ChangedByUserID(value: string | null) {
        this.Set('ChangedByUserID', value);
    }

    /**
    * * Field Name: ChangedAt
    * * Display Name: Changed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the stage transition occurred.
    */
    get ChangedAt(): Date {
        return this.Get('ChangedAt');
    }
    set ChangedAt(value: Date) {
        this.Set('ChangedAt', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional note recorded with this transition.
    */
    get Note(): string | null {
        return this.Get('Note');
    }
    set Note(value: string | null) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ChangedByUser
    * * Display Name: Changed By User
    * * SQL Data Type: nvarchar(100)
    */
    get ChangedByUser(): string | null {
        return this.Get('ChangedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Application Standard Scopes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ApplicationStandardScope
 * * Base View: vwApplicationStandardScopes
 * * @description Subset of a version's standards included in a follow-up application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Application Standard Scopes')
export class mjBizAppsCredentialingApplicationStandardScopeEntity extends BaseEntity<mjBizAppsCredentialingApplicationStandardScopeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Application Standard Scopes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Application Standard Scopes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingApplicationStandardScopeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the application standard scope entry.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The follow-up application whose scope includes this standard.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The version standard included in this follow-up application.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }
}


/**
 * MJ_BizApps_Credentialing: Applications - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Application
 * * Base View: vwApplications
 * * @description A subject's application for a credential under a specific active program version.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Applications')
export class mjBizAppsCredentialingApplicationEntity extends BaseEntity<mjBizAppsCredentialingApplicationEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Applications record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Applications record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingApplicationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject applying for the credential. Cannot be changed after creation.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version this application is judged against. Cannot be changed after creation.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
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
    * * Description: Current workflow stage of the application.
    */
    get Status(): 'Closed' | 'Committee' | 'Decided' | 'Draft' | 'Executive Sign-Off' | 'In Review' | 'Info Requested' | 'Response to Report' | 'Screening' | 'Site Visit' | 'Submitted' | 'Team Report' | 'Withdrawn' {
        return this.Get('Status');
    }
    set Status(value: 'Closed' | 'Committee' | 'Decided' | 'Draft' | 'Executive Sign-Off' | 'In Review' | 'Info Requested' | 'Response to Report' | 'Screening' | 'Site Visit' | 'Submitted' | 'Team Report' | 'Withdrawn') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: IsHistorical
    * * Display Name: Is Historical
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this row represents imported historical application data.
    */
    get IsHistorical(): boolean {
        return this.Get('IsHistorical');
    }
    set IsHistorical(value: boolean) {
        this.Set('IsHistorical', value);
    }

    /**
    * * Field Name: SubmittedAt
    * * Display Name: Submitted At
    * * SQL Data Type: datetimeoffset
    * * Description: Server-stamped timestamp when the application was submitted.
    */
    get SubmittedAt(): Date | null {
        return this.Get('SubmittedAt');
    }
    set SubmittedAt(value: Date | null) {
        this.Set('SubmittedAt', value);
    }

    /**
    * * Field Name: SubmittedByUserID
    * * Display Name: Submitted By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The contact user who submitted the application.
    */
    get SubmittedByUserID(): string | null {
        return this.Get('SubmittedByUserID');
    }
    set SubmittedByUserID(value: string | null) {
        this.Set('SubmittedByUserID', value);
    }

    /**
    * * Field Name: SubmissionDispatchedAt
    * * Display Name: Submission Dispatched At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when all post-submission subscribers completed successfully.
    */
    get SubmissionDispatchedAt(): Date | null {
        return this.Get('SubmissionDispatchedAt');
    }
    set SubmissionDispatchedAt(value: Date | null) {
        this.Set('SubmissionDispatchedAt', value);
    }

    /**
    * * Field Name: SubmissionDispatchClaimID
    * * Display Name: Submission Dispatch Claim ID
    * * SQL Data Type: uniqueidentifier
    * * Description: Identifier of the submission-dispatch attempt currently holding the claim.
    */
    get SubmissionDispatchClaimID(): string | null {
        return this.Get('SubmissionDispatchClaimID');
    }
    set SubmissionDispatchClaimID(value: string | null) {
        this.Set('SubmissionDispatchClaimID', value);
    }

    /**
    * * Field Name: SubmissionDispatchClaimedAt
    * * Display Name: Submission Dispatch Claimed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the current submission-dispatch claim was taken.
    */
    get SubmissionDispatchClaimedAt(): Date | null {
        return this.Get('SubmissionDispatchClaimedAt');
    }
    set SubmissionDispatchClaimedAt(value: Date | null) {
        this.Set('SubmissionDispatchClaimedAt', value);
    }

    /**
    * * Field Name: SubmissionDispatchAttempts
    * * Display Name: Submission Dispatch Attempts
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Number of submission-dispatch attempts made so far. Dispatch stops after 5.
    */
    get SubmissionDispatchAttempts(): number {
        return this.Get('SubmissionDispatchAttempts');
    }
    set SubmissionDispatchAttempts(value: number) {
        this.Set('SubmissionDispatchAttempts', value);
    }

    /**
    * * Field Name: SubmissionDispatchNote
    * * Display Name: Submission Dispatch Note
    * * SQL Data Type: nvarchar(500)
    * * Description: Staff-facing explanation recorded when submission dispatch stops retrying.
    */
    get SubmissionDispatchNote(): string | null {
        return this.Get('SubmissionDispatchNote');
    }
    set SubmissionDispatchNote(value: string | null) {
        this.Set('SubmissionDispatchNote', value);
    }

    /**
    * * Field Name: SubjectSnapshot
    * * Display Name: Subject Snapshot
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON snapshot of the subject's display name, type, email and party reference captured at submission.
    */
    get SubjectSnapshot(): string | null {
        return this.Get('SubjectSnapshot');
    }
    set SubjectSnapshot(value: string | null) {
        this.Set('SubjectSnapshot', value);
    }

    /**
    * * Field Name: AttestationOfficerName
    * * Display Name: Attestation Officer Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Name of the officer who signed the governing-body attestation.
    */
    get AttestationOfficerName(): string | null {
        return this.Get('AttestationOfficerName');
    }
    set AttestationOfficerName(value: string | null) {
        this.Set('AttestationOfficerName', value);
    }

    /**
    * * Field Name: AttestationOfficerRole
    * * Display Name: Attestation Officer Role
    * * SQL Data Type: nvarchar(255)
    * * Description: Title or role of the officer who signed the governing-body attestation.
    */
    get AttestationOfficerRole(): string | null {
        return this.Get('AttestationOfficerRole');
    }
    set AttestationOfficerRole(value: string | null) {
        this.Set('AttestationOfficerRole', value);
    }

    /**
    * * Field Name: AttestationApprovalDate
    * * Display Name: Attestation Approval Date
    * * SQL Data Type: date
    * * Description: Date the governing body approved the application.
    */
    get AttestationApprovalDate(): Date | null {
        return this.Get('AttestationApprovalDate');
    }
    set AttestationApprovalDate(value: Date | null) {
        this.Set('AttestationApprovalDate', value);
    }

    /**
    * * Field Name: AttestationStatement
    * * Display Name: Attestation Statement
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Exact attestation statement presented to and signed by the contact.
    */
    get AttestationStatement(): string | null {
        return this.Get('AttestationStatement');
    }
    set AttestationStatement(value: string | null) {
        this.Set('AttestationStatement', value);
    }

    /**
    * * Field Name: AttestedByUserID
    * * Display Name: Attested By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The contact user who recorded the attestation.
    */
    get AttestedByUserID(): string | null {
        return this.Get('AttestedByUserID');
    }
    set AttestedByUserID(value: string | null) {
        this.Set('AttestedByUserID', value);
    }

    /**
    * * Field Name: AttestedAt
    * * Display Name: Attested At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the attestation was recorded.
    */
    get AttestedAt(): Date | null {
        return this.Get('AttestedAt');
    }
    set AttestedAt(value: Date | null) {
        this.Set('AttestedAt', value);
    }

    /**
    * * Field Name: WithdrawnAt
    * * Display Name: Withdrawn At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the application was withdrawn.
    */
    get WithdrawnAt(): Date | null {
        return this.Get('WithdrawnAt');
    }
    set WithdrawnAt(value: Date | null) {
        this.Set('WithdrawnAt', value);
    }

    /**
    * * Field Name: WithdrawnByUserID
    * * Display Name: Withdrawn By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who withdrew the application.
    */
    get WithdrawnByUserID(): string | null {
        return this.Get('WithdrawnByUserID');
    }
    set WithdrawnByUserID(value: string | null) {
        this.Set('WithdrawnByUserID', value);
    }

    /**
    * * Field Name: WithdrawalReason
    * * Display Name: Withdrawal Reason
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Reason recorded when the application was withdrawn.
    */
    get WithdrawalReason(): string | null {
        return this.Get('WithdrawalReason');
    }
    set WithdrawalReason(value: string | null) {
        this.Set('WithdrawalReason', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: CycleID
    * * Display Name: Cycle
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Cycles (vwCycles.ID)
    * * Description: The renewal cycle this application serves, or NULL for an initial application.
    */
    get CycleID(): string | null {
        return this.Get('CycleID');
    }
    set CycleID(value: string | null) {
        this.Set('CycleID', value);
    }

    /**
    * * Field Name: IsRenewal
    * * Display Name: Is Renewal
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this application is a renewal of an existing credential.
    */
    get IsRenewal(): boolean {
        return this.Get('IsRenewal');
    }
    set IsRenewal(value: boolean) {
        this.Set('IsRenewal', value);
    }

    /**
    * * Field Name: StageEnteredAt
    * * Display Name: Stage Entered At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the application entered its current review stage.
    */
    get StageEnteredAt(): Date | null {
        return this.Get('StageEnteredAt');
    }
    set StageEnteredAt(value: Date | null) {
        this.Set('StageEnteredAt', value);
    }

    /**
    * * Field Name: CommitteeWindowClosesAt
    * * Display Name: Committee Window Closes At
    * * SQL Data Type: datetimeoffset
    * * Description: UTC timestamp when the committee passive approval window closes.
    */
    get CommitteeWindowClosesAt(): Date | null {
        return this.Get('CommitteeWindowClosesAt');
    }
    set CommitteeWindowClosesAt(value: Date | null) {
        this.Set('CommitteeWindowClosesAt', value);
    }

    /**
    * * Field Name: DecidedAt
    * * Display Name: Decided At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the decision on this application was signed or recorded.
    */
    get DecidedAt(): Date | null {
        return this.Get('DecidedAt');
    }
    set DecidedAt(value: Date | null) {
        this.Set('DecidedAt', value);
    }

    /**
    * * Field Name: ClosedByUserID
    * * Display Name: Closed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who closed this application.
    */
    get ClosedByUserID(): string | null {
        return this.Get('ClosedByUserID');
    }
    set ClosedByUserID(value: string | null) {
        this.Set('ClosedByUserID', value);
    }

    /**
    * * Field Name: ImportBatchID
    * * Display Name: Import Batch ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Import Batches (vwImportBatches.ID)
    * * Description: Import batch that created this historical application, when imported.
    */
    get ImportBatchID(): string | null {
        return this.Get('ImportBatchID');
    }
    set ImportBatchID(value: string | null) {
        this.Set('ImportBatchID', value);
    }

    /**
    * * Field Name: ImportKey
    * * Display Name: Import Key
    * * SQL Data Type: nvarchar(200)
    * * Description: Source key within the import batch for resumable idempotency.
    */
    get ImportKey(): string | null {
        return this.Get('ImportKey');
    }
    set ImportKey(value: string | null) {
        this.Set('ImportKey', value);
    }

    /**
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
    * * Description: Application kind: Initial, Renewal, Monitoring Report, Interim Report, or Substantive Change.
    */
    get Kind(): 'Initial' | 'Interim Report' | 'Monitoring Report' | 'Renewal' | 'Substantive Change' {
        return this.Get('Kind');
    }
    set Kind(value: 'Initial' | 'Interim Report' | 'Monitoring Report' | 'Renewal' | 'Substantive Change') {
        this.Set('Kind', value);
    }

    /**
    * * Field Name: IntakeFormResponseID
    * * Display Name: Intake Form Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    * * Description: Optional BizApps Forms response from which this application was created; unique when present.
    */
    get IntakeFormResponseID(): string | null {
        return this.Get('IntakeFormResponseID');
    }
    set IntakeFormResponseID(value: string | null) {
        this.Set('IntakeFormResponseID', value);
    }

    /**
    * * Field Name: SpaceTypeID
    * * Display Name: Space Type
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Types (vwSpaceTypes.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get SpaceTypeID(): string {
        return this.Get('SpaceTypeID');
    }
    set SpaceTypeID(value: string) {
        this.Set('SpaceTypeID', value);
    }

    /**
    * * Field Name: ParentID
    * * Display Name: Parent
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ParentID(): string | null {
        return this.Get('ParentID');
    }
    set ParentID(value: string | null) {
        this.Set('ParentID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: OwnerID
    * * Display Name: Owner
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get OwnerID(): string {
        return this.Get('OwnerID');
    }
    set OwnerID(value: string) {
        this.Set('OwnerID', value);
    }

    /**
    * * Field Name: InheritsMembership
    * * Display Name: Inherits Membership
    * * SQL Data Type: bit
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get InheritsMembership(): boolean {
        return this.Get('InheritsMembership');
    }
    set InheritsMembership(value: boolean) {
        this.Set('InheritsMembership', value);
    }

    /**
    * * Field Name: AgentRetrieval
    * * Display Name: Agent Retrieval
    * * SQL Data Type: nvarchar(30)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get AgentRetrieval(): string {
        return this.Get('AgentRetrieval');
    }
    set AgentRetrieval(value: string) {
        this.Set('AgentRetrieval', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: ClosedAt
    * * Display Name: Closed At
    * * SQL Data Type: datetimeoffset
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ClosedAt(): Date | null {
        return this.Get('ClosedAt');
    }
    set ClosedAt(value: Date | null) {
        this.Set('ClosedAt', value);
    }

    /**
    * * Field Name: AllowParentAssignees
    * * Display Name: Allow Parent Assignees
    * * SQL Data Type: bit
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get AllowParentAssignees(): boolean {
        return this.Get('AllowParentAssignees');
    }
    set AllowParentAssignees(value: boolean) {
        this.Set('AllowParentAssignees', value);
    }

    /**
    * * Field Name: PlannedCloseAt
    * * Display Name: Planned Close At
    * * SQL Data Type: datetimeoffset
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get PlannedCloseAt(): Date | null {
        return this.Get('PlannedCloseAt');
    }
    set PlannedCloseAt(value: Date | null) {
        this.Set('PlannedCloseAt', value);
    }

    /**
    * * Field Name: IconClass
    * * Display Name: Icon Class
    * * SQL Data Type: nvarchar(100)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get IconClass(): string | null {
        return this.Get('IconClass');
    }
    set IconClass(value: string | null) {
        this.Set('IconClass', value);
    }

    /**
    * * Field Name: Color
    * * Display Name: Color
    * * SQL Data Type: nvarchar(50)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Color(): string | null {
        return this.Get('Color');
    }
    set Color(value: string | null) {
        this.Set('Color', value);
    }

    /**
    * * Field Name: BackgroundImageURL
    * * Display Name: Background Image URL
    * * SQL Data Type: nvarchar(1000)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get BackgroundImageURL(): string | null {
        return this.Get('BackgroundImageURL');
    }
    set BackgroundImageURL(value: string | null) {
        this.Set('BackgroundImageURL', value);
    }

    /**
    * * Field Name: Configuration
    * * Display Name: Configuration
    * * SQL Data Type: nvarchar(MAX)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Configuration(): string | null {
        return this.Get('Configuration');
    }
    set Configuration(value: string | null) {
        this.Set('Configuration', value);
    }

    /**
    * * Field Name: StatusID
    * * Display Name: Status ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Type Status (vwSpaceTypeStatus.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get StatusID(): string | null {
        return this.Get('StatusID');
    }
    set StatusID(value: string | null) {
        this.Set('StatusID', value);
    }

    /**
    * * Field Name: ImageURL
    * * Display Name: Image URL
    * * SQL Data Type: nvarchar(MAX)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ImageURL(): string | null {
        return this.Get('ImageURL');
    }
    set ImageURL(value: string | null) {
        this.Set('ImageURL', value);
    }

    /**
    * * Field Name: PriorityLevel
    * * Display Name: Priority Level
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get PriorityLevel(): string {
        return this.Get('PriorityLevel');
    }
    set PriorityLevel(value: string) {
        this.Set('PriorityLevel', value);
    }

    /**
    * * Field Name: ObjectiveSummary
    * * Display Name: Objective Summary
    * * SQL Data Type: nvarchar(500)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ObjectiveSummary(): string | null {
        return this.Get('ObjectiveSummary');
    }
    set ObjectiveSummary(value: string | null) {
        this.Set('ObjectiveSummary', value);
    }

    /**
    * * Field Name: KpiTargetSummary
    * * Display Name: Kpi Target Summary
    * * SQL Data Type: nvarchar(500)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get KpiTargetSummary(): string | null {
        return this.Get('KpiTargetSummary');
    }
    set KpiTargetSummary(value: string | null) {
        this.Set('KpiTargetSummary', value);
    }

    /**
    * * Field Name: CalendarSyncProvider
    * * Display Name: Calendar Sync Provider
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get CalendarSyncProvider(): string {
        return this.Get('CalendarSyncProvider');
    }
    set CalendarSyncProvider(value: string) {
        this.Set('CalendarSyncProvider', value);
    }

    /**
    * * Field Name: CalendarSyncBindingID
    * * Display Name: Calendar Sync Binding
    * * SQL Data Type: nvarchar(450)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get CalendarSyncBindingID(): string | null {
        return this.Get('CalendarSyncBindingID');
    }
    set CalendarSyncBindingID(value: string | null) {
        this.Set('CalendarSyncBindingID', value);
    }

    /**
    * * Field Name: AssistantIndexingPolicy
    * * Display Name: Assistant Indexing Policy
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get AssistantIndexingPolicy(): string {
        return this.Get('AssistantIndexingPolicy');
    }
    set AssistantIndexingPolicy(value: string) {
        this.Set('AssistantIndexingPolicy', value);
    }

    /**
    * * Field Name: ContactPrivacyLevel
    * * Display Name: Contact Privacy Level
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ContactPrivacyLevel(): string {
        return this.Get('ContactPrivacyLevel');
    }
    set ContactPrivacyLevel(value: string) {
        this.Set('ContactPrivacyLevel', value);
    }

    /**
    * * Field Name: OrganizationID
    * * Display Name: Organization
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get OrganizationID(): string | null {
        return this.Get('OrganizationID');
    }
    set OrganizationID(value: string | null) {
        this.Set('OrganizationID', value);
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }

    /**
    * * Field Name: SubmittedByUser
    * * Display Name: Submitted By User
    * * SQL Data Type: nvarchar(100)
    */
    get SubmittedByUser(): string | null {
        return this.Get('SubmittedByUser');
    }

    /**
    * * Field Name: AttestedByUser
    * * Display Name: Attested By User
    * * SQL Data Type: nvarchar(100)
    */
    get AttestedByUser(): string | null {
        return this.Get('AttestedByUser');
    }

    /**
    * * Field Name: WithdrawnByUser
    * * Display Name: Withdrawn By User
    * * SQL Data Type: nvarchar(100)
    */
    get WithdrawnByUser(): string | null {
        return this.Get('WithdrawnByUser');
    }

    /**
    * * Field Name: ClosedByUser
    * * Display Name: Closed By
    * * SQL Data Type: nvarchar(100)
    */
    get ClosedByUser(): string | null {
        return this.Get('ClosedByUser');
    }

    /**
    * * Field Name: ImportBatch
    * * Display Name: Import Batch
    * * SQL Data Type: nvarchar(255)
    */
    get ImportBatch(): string | null {
        return this.Get('ImportBatch');
    }

    /**
    * * Field Name: IntakeFormResponse
    * * Display Name: Intake Form Response Details
    * * SQL Data Type: nvarchar(255)
    */
    get IntakeFormResponse(): string | null {
        return this.Get('IntakeFormResponse');
    }
}


/**
 * MJ_BizApps_Credentialing: Assessment Results - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: AssessmentResult
 * * Base View: vwAssessmentResults
 * * @description A vendor-neutral assessment result recorded against an application and an Assessment standard.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Assessment Results')
export class mjBizAppsCredentialingAssessmentResultEntity extends BaseEntity<mjBizAppsCredentialingAssessmentResultEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Assessment Results record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Assessment Results record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingAssessmentResultEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the assessment result.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this assessment result belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The credentialing subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The Assessment standard that this result satisfies or fails.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: Source
    * * Display Name: Source
    * * SQL Data Type: nvarchar(100)
    * * Description: Source that produced the result, such as Oral Board, Caliber, or an external assessment provider.
    */
    get Source(): string {
        return this.Get('Source');
    }
    set Source(value: string) {
        this.Set('Source', value);
    }

    /**
    * * Field Name: ExternalReference
    * * Display Name: External Reference
    * * SQL Data Type: nvarchar(255)
    * * Description: Optional identifier in the external assessment system.
    */
    get ExternalReference(): string | null {
        return this.Get('ExternalReference');
    }
    set ExternalReference(value: string | null) {
        this.Set('ExternalReference', value);
    }

    /**
    * * Field Name: RubricEvaluationID
    * * Display Name: Rubric Evaluation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Rubric Evaluations (vwRubricEvaluations.ID)
    * * Description: Optional MemberJunction RubricEvaluation backing a rubric-scored assessment result.
    */
    get RubricEvaluationID(): string | null {
        return this.Get('RubricEvaluationID');
    }
    set RubricEvaluationID(value: string | null) {
        this.Set('RubricEvaluationID', value);
    }

    /**
    * * Field Name: Score
    * * Display Name: Score
    * * SQL Data Type: decimal(5, 4)
    * * Description: Optional normalized score from 0 to 1 for the assessment.
    */
    get Score(): number | null {
        return this.Get('Score');
    }
    set Score(value: number | null) {
        this.Set('Score', value);
    }

    /**
    * * Field Name: Passed
    * * Display Name: Passed
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether the assessment result passed.
    */
    get Passed(): boolean {
        return this.Get('Passed');
    }
    set Passed(value: boolean) {
        this.Set('Passed', value);
    }

    /**
    * * Field Name: RecordedAt
    * * Display Name: Recorded At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: Timestamp when the assessment result was recorded.
    */
    get RecordedAt(): Date {
        return this.Get('RecordedAt');
    }
    set RecordedAt(value: Date) {
        this.Set('RecordedAt', value);
    }

    /**
    * * Field Name: RecordedByUserID
    * * Display Name: Recorded By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: User who recorded the assessment result manually, or NULL when recorded by automation or an add-on.
    */
    get RecordedByUserID(): string | null {
        return this.Get('RecordedByUserID');
    }
    set RecordedByUserID(value: string | null) {
        this.Set('RecordedByUserID', value);
    }

    /**
    * * Field Name: HookRunID
    * * Display Name: Hook Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Hook Runs (vwHookRuns.ID)
    * * Description: Optional HookRun that recorded this assessment result, or NULL.
    */
    get HookRunID(): string | null {
        return this.Get('HookRunID');
    }
    set HookRunID(value: string | null) {
        this.Set('HookRunID', value);
    }

    /**
    * * Field Name: IsCurrent
    * * Display Name: Is Current
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this row is the current assessment result for its application and standard.
    */
    get IsCurrent(): boolean {
        return this.Get('IsCurrent');
    }
    set IsCurrent(value: boolean) {
        this.Set('IsCurrent', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: RecordedByUser
    * * Display Name: Recorded By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get RecordedByUser(): string | null {
        return this.Get('RecordedByUser');
    }

    /**
    * * Field Name: HookRun
    * * Display Name: Hook Run
    * * SQL Data Type: nvarchar(200)
    */
    get HookRun(): string | null {
        return this.Get('HookRun');
    }
}


/**
 * MJ_BizApps_Credentialing: Committee Objections - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: CommitteeObjection
 * * Base View: vwCommitteeObjections
 * * @description An objection raised by a committee member during the passive approval window, pausing advancement until resolved.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Committee Objections')
export class mjBizAppsCredentialingCommitteeObjectionEntity extends BaseEntity<mjBizAppsCredentialingCommitteeObjectionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Committee Objections record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Committee Objections record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCommitteeObjectionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application against which the objection was raised.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: RaisedByUserID
    * * Display Name: Raised By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The committee member who raised this objection.
    */
    get RaisedByUserID(): string {
        return this.Get('RaisedByUserID');
    }
    set RaisedByUserID(value: string) {
        this.Set('RaisedByUserID', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Written reason for the committee objection.
    */
    get Note(): string {
        return this.Get('Note');
    }
    set Note(value: string) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Open
    *   * Resolved
    * * Description: Whether this objection is still open or has been resolved.
    */
    get Status(): 'Open' | 'Resolved' {
        return this.Get('Status');
    }
    set Status(value: 'Open' | 'Resolved') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: Outcome
    * * Display Name: Outcome
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Staff-recorded resolution outcome.
    */
    get Outcome(): string | null {
        return this.Get('Outcome');
    }
    set Outcome(value: string | null) {
        this.Set('Outcome', value);
    }

    /**
    * * Field Name: ResolvedByUserID
    * * Display Name: Resolved By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who resolved this objection.
    */
    get ResolvedByUserID(): string | null {
        return this.Get('ResolvedByUserID');
    }
    set ResolvedByUserID(value: string | null) {
        this.Set('ResolvedByUserID', value);
    }

    /**
    * * Field Name: ResolvedAt
    * * Display Name: Resolved At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this objection was resolved.
    */
    get ResolvedAt(): Date | null {
        return this.Get('ResolvedAt');
    }
    set ResolvedAt(value: Date | null) {
        this.Set('ResolvedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: RaisedByUser
    * * Display Name: Raised By User
    * * SQL Data Type: nvarchar(100)
    */
    get RaisedByUser(): string | null {
        return this.Get('RaisedByUser');
    }

    /**
    * * Field Name: ResolvedByUser
    * * Display Name: Resolved By User
    * * SQL Data Type: nvarchar(100)
    */
    get ResolvedByUser(): string | null {
        return this.Get('ResolvedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Credential Scopes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: CredentialScope
 * * Base View: vwCredentialScopes
 * * @description A site or child organization covered by an issued credential.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Credential Scopes')
export class mjBizAppsCredentialingCredentialScopeEntity extends BaseEntity<mjBizAppsCredentialingCredentialScopeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Credential Scopes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Credential Scopes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCredentialScopeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the credential scope entry.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: CredentialID
    * * Display Name: Credential
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
    * * Description: The credential covering this organization site.
    */
    get CredentialID(): string {
        return this.Get('CredentialID');
    }
    set CredentialID(value: string) {
        this.Set('CredentialID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject holding the credential, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: OrganizationID
    * * Display Name: Organization ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
    * * Description: The BizApps Common organization representing the covered site.
    */
    get OrganizationID(): string {
        return this.Get('OrganizationID');
    }
    set OrganizationID(value: string) {
        this.Set('OrganizationID', value);
    }

    /**
    * * Field Name: Label
    * * Display Name: Label
    * * SQL Data Type: nvarchar(255)
    * * Description: Display label of the covered site copied at issuance.
    */
    get Label(): string {
        return this.Get('Label');
    }
    set Label(value: string) {
        this.Set('Label', value);
    }

    /**
    * * Field Name: RemovedOn
    * * Display Name: Removed On
    * * SQL Data Type: date
    * * Description: Date the site was removed from credential scope, or NULL while covered.
    */
    get RemovedOn(): Date | null {
        return this.Get('RemovedOn');
    }
    set RemovedOn(value: Date | null) {
        this.Set('RemovedOn', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Credential
    * * Display Name: Credential
    * * SQL Data Type: nvarchar(100)
    */
    get Credential(): string | null {
        return this.Get('Credential');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Organization
    * * Display Name: Organization
    * * SQL Data Type: nvarchar(255)
    */
    get Organization(): string | null {
        return this.Get('Organization');
    }
}


/**
 * MJ_BizApps_Credentialing: Credential Status Changes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: CredentialStatusChange
 * * Base View: vwCredentialStatusChanges
 * * @description Append-only history of status changes on a credential.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Credential Status Changes')
export class mjBizAppsCredentialingCredentialStatusChangeEntity extends BaseEntity<mjBizAppsCredentialingCredentialStatusChangeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Credential Status Changes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Credential Status Changes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCredentialStatusChangeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: CredentialID
    * * Display Name: Credential
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
    * * Description: The credential whose status changed.
    */
    get CredentialID(): string {
        return this.Get('CredentialID');
    }
    set CredentialID(value: string) {
        this.Set('CredentialID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject holding the credential, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: FromStatus
    * * Display Name: From Status
    * * SQL Data Type: nvarchar(20)
    * * Description: Credential status prior to this change.
    */
    get FromStatus(): string {
        return this.Get('FromStatus');
    }
    set FromStatus(value: string) {
        this.Set('FromStatus', value);
    }

    /**
    * * Field Name: ToStatus
    * * Display Name: To Status
    * * SQL Data Type: nvarchar(20)
    * * Description: Credential status after this change.
    */
    get ToStatus(): string {
        return this.Get('ToStatus');
    }
    set ToStatus(value: string) {
        this.Set('ToStatus', value);
    }

    /**
    * * Field Name: Reason
    * * Display Name: Reason
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Written reason for the status change.
    */
    get Reason(): string {
        return this.Get('Reason');
    }
    set Reason(value: string) {
        this.Set('Reason', value);
    }

    /**
    * * Field Name: ChangedByUserID
    * * Display Name: Changed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who performed the status change, or NULL for automated expiry.
    */
    get ChangedByUserID(): string | null {
        return this.Get('ChangedByUserID');
    }
    set ChangedByUserID(value: string | null) {
        this.Set('ChangedByUserID', value);
    }

    /**
    * * Field Name: ChangedAt
    * * Display Name: Changed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the status change occurred.
    */
    get ChangedAt(): Date {
        return this.Get('ChangedAt');
    }
    set ChangedAt(value: Date) {
        this.Set('ChangedAt', value);
    }

    /**
    * * Field Name: ChangeKind
    * * Display Name: Change Kind
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Status
    * * Value List Type: List
    * * Possible Values 
    *   * Standing
    *   * Status
    * * Description: Whether this audit entry records a lifecycle Status change or a Standing change.
    */
    get ChangeKind(): 'Standing' | 'Status' {
        return this.Get('ChangeKind');
    }
    set ChangeKind(value: 'Standing' | 'Status') {
        this.Set('ChangeKind', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Credential
    * * Display Name: Credential
    * * SQL Data Type: nvarchar(100)
    */
    get Credential(): string | null {
        return this.Get('Credential');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ChangedByUser
    * * Display Name: Changed By User
    * * SQL Data Type: nvarchar(100)
    */
    get ChangedByUser(): string | null {
        return this.Get('ChangedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Credentials - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Credential
 * * Base View: vwCredentials
 * * @description A credential issued to a subject for a program, renewable across cycles.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Credentials')
export class mjBizAppsCredentialingCredentialEntity extends BaseEntity<mjBizAppsCredentialingCredentialEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Credentials record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Credentials record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCredentialEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Credentials entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: When the issuing source is External Issuer, an external issuer name must be provided to identify who issued the credential.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateExternalIssuerNameRequiredForExternalIssuer(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * When the issuing source is External Issuer, an external issuer name must be provided to identify who issued the credential.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateExternalIssuerNameRequiredForExternalIssuer(result: ValidationResult) {
    	if (this.IssuingSource === 'External Issuer' && this.ExternalIssuerName == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ExternalIssuerName",
    			"External issuer name is required when the issuing source is External Issuer.",
    			this.ExternalIssuerName,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject holding this credential.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ProgramID
    * * Display Name: Program
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
    * * Description: The program under which this credential was issued.
    */
    get ProgramID(): string {
        return this.Get('ProgramID');
    }
    set ProgramID(value: string) {
        this.Set('ProgramID', value);
    }

    /**
    * * Field Name: IssuingApplicationID
    * * Display Name: Issuing Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application whose approval initially issued this credential, or NULL for imported credentials.
    */
    get IssuingApplicationID(): string | null {
        return this.Get('IssuingApplicationID');
    }
    set IssuingApplicationID(value: string | null) {
        this.Set('IssuingApplicationID', value);
    }

    /**
    * * Field Name: CredentialNumber
    * * Display Name: Credential Number
    * * SQL Data Type: nvarchar(100)
    * * Description: Globally unique formatted credential number.
    */
    get CredentialNumber(): string {
        return this.Get('CredentialNumber');
    }
    set CredentialNumber(value: string) {
        this.Set('CredentialNumber', value);
    }

    /**
    * * Field Name: SequenceNumber
    * * Display Name: Sequence Number
    * * SQL Data Type: int
    * * Description: Per-program sequential integer allocated when this credential was issued.
    */
    get SequenceNumber(): number {
        return this.Get('SequenceNumber');
    }
    set SequenceNumber(value: number) {
        this.Set('SequenceNumber', value);
    }

    /**
    * * Field Name: VersionLabel
    * * Display Name: Version Label
    * * SQL Data Type: nvarchar(50)
    * * Description: Label of the program version under which the credential was most recently issued or renewed.
    */
    get VersionLabel(): string {
        return this.Get('VersionLabel');
    }
    set VersionLabel(value: string) {
        this.Set('VersionLabel', value);
    }

    /**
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
    * * Description: Current lifecycle status of the credential.
    */
    get Status(): 'Active' | 'Expired' | 'Revoked' | 'Suspended' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Expired' | 'Revoked' | 'Suspended') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: IssuedOn
    * * Display Name: Issued On
    * * SQL Data Type: date
    * * Description: Effective issue or latest renewal date.
    */
    get IssuedOn(): Date {
        return this.Get('IssuedOn');
    }
    set IssuedOn(value: Date) {
        this.Set('IssuedOn', value);
    }

    /**
    * * Field Name: ExpiresOn
    * * Display Name: Expires On
    * * SQL Data Type: date
    * * Description: Date on which the current credential term expires.
    */
    get ExpiresOn(): Date {
        return this.Get('ExpiresOn');
    }
    set ExpiresOn(value: Date) {
        this.Set('ExpiresOn', value);
    }

    /**
    * * Field Name: IssuingSource
    * * Display Name: Issuing Source
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Application
    * * Value List Type: List
    * * Possible Values 
    *   * Application
    *   * External Issuer
    *   * Import
    * * Description: Whether this credential was issued from an application or imported.
    */
    get IssuingSource(): 'Application' | 'External Issuer' | 'Import' {
        return this.Get('IssuingSource');
    }
    set IssuingSource(value: 'Application' | 'External Issuer' | 'Import') {
        this.Set('IssuingSource', value);
    }

    /**
    * * Field Name: ImportBatchID
    * * Display Name: Import Batch
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Import Batches (vwImportBatches.ID)
    * * Description: Import batch that created this credential, when imported.
    */
    get ImportBatchID(): string | null {
        return this.Get('ImportBatchID');
    }
    set ImportBatchID(value: string | null) {
        this.Set('ImportBatchID', value);
    }

    /**
    * * Field Name: ImportKey
    * * Display Name: Import Key
    * * SQL Data Type: nvarchar(200)
    * * Description: Source key within the import batch for resumable idempotency.
    */
    get ImportKey(): string | null {
        return this.Get('ImportKey');
    }
    set ImportKey(value: string | null) {
        this.Set('ImportKey', value);
    }

    /**
    * * Field Name: Standing
    * * Display Name: Standing
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Full
    * * Value List Type: List
    * * Possible Values 
    *   * Conditional
    *   * Full
    *   * Probation
    * * Description: Current accreditation standing of the credential: Full, Conditional, or Probation.
    */
    get Standing(): 'Conditional' | 'Full' | 'Probation' {
        return this.Get('Standing');
    }
    set Standing(value: 'Conditional' | 'Full' | 'Probation') {
        this.Set('Standing', value);
    }

    /**
    * * Field Name: VerificationToken
    * * Display Name: Verification Token
    * * SQL Data Type: nvarchar(64)
    * * Description: Opaque 64-character hex token for the public credential verification page, minted at issue and re-minted on signature.
    */
    get VerificationToken(): string | null {
        return this.Get('VerificationToken');
    }
    set VerificationToken(value: string | null) {
        this.Set('VerificationToken', value);
    }

    /**
    * * Field Name: ExternalIssuerName
    * * Display Name: External Issuer Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Name of the external issuing body when IssuingSource is External Issuer.
    */
    get ExternalIssuerName(): string | null {
        return this.Get('ExternalIssuerName');
    }
    set ExternalIssuerName(value: string | null) {
        this.Set('ExternalIssuerName', value);
    }

    /**
    * * Field Name: ExternalReference
    * * Display Name: External Reference
    * * SQL Data Type: nvarchar(255)
    * * Description: External registry or certificate identifier when IssuingSource is External Issuer.
    */
    get ExternalReference(): string | null {
        return this.Get('ExternalReference');
    }
    set ExternalReference(value: string | null) {
        this.Set('ExternalReference', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Program
    * * Display Name: Program Name
    * * SQL Data Type: nvarchar(255)
    */
    get Program(): string | null {
        return this.Get('Program');
    }

    /**
    * * Field Name: IssuingApplication
    * * Display Name: Issuing Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get IssuingApplication(): string | null {
        return this.Get('IssuingApplication');
    }

    /**
    * * Field Name: ImportBatch
    * * Display Name: Import Batch
    * * SQL Data Type: nvarchar(255)
    */
    get ImportBatch(): string | null {
        return this.Get('ImportBatch');
    }
}


/**
 * MJ_BizApps_Credentialing: Cycles - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Cycle
 * * Base View: vwCycles
 * * @description A scheduled renewal cycle for an issued credential.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Cycles')
export class mjBizAppsCredentialingCycleEntity extends BaseEntity<mjBizAppsCredentialingCycleEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Cycles record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Cycles record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCycleEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: CredentialID
    * * Display Name: Credential
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
    * * Description: The credential this renewal cycle belongs to.
    */
    get CredentialID(): string {
        return this.Get('CredentialID');
    }
    set CredentialID(value: string) {
        this.Set('CredentialID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject holding the credential, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: WindowOpensOn
    * * Display Name: Window Opens On
    * * SQL Data Type: date
    * * Description: Date on which the renewal window opens.
    */
    get WindowOpensOn(): Date {
        return this.Get('WindowOpensOn');
    }
    set WindowOpensOn(value: Date) {
        this.Set('WindowOpensOn', value);
    }

    /**
    * * Field Name: WindowClosesOn
    * * Display Name: Window Closes On
    * * SQL Data Type: date
    * * Description: Date on which the renewal window closes (credential expiry date).
    */
    get WindowClosesOn(): Date {
        return this.Get('WindowClosesOn');
    }
    set WindowClosesOn(value: Date) {
        this.Set('WindowClosesOn', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Closed
    *   * Open
    *   * Pending
    * * Description: Lifecycle status of the renewal cycle: Pending, Open or Closed.
    */
    get Status(): 'Closed' | 'Open' | 'Pending' {
        return this.Get('Status');
    }
    set Status(value: 'Closed' | 'Open' | 'Pending') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: OpenedAt
    * * Display Name: Opened At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the renewal cycle opened.
    */
    get OpenedAt(): Date | null {
        return this.Get('OpenedAt');
    }
    set OpenedAt(value: Date | null) {
        this.Set('OpenedAt', value);
    }

    /**
    * * Field Name: ClosedAt
    * * Display Name: Closed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the renewal cycle closed.
    */
    get ClosedAt(): Date | null {
        return this.Get('ClosedAt');
    }
    set ClosedAt(value: Date | null) {
        this.Set('ClosedAt', value);
    }

    /**
    * * Field Name: LastReminderLeadDays
    * * Display Name: Last Reminder Lead Days
    * * SQL Data Type: int
    * * Description: Smallest reminder lead days already sent for this cycle.
    */
    get LastReminderLeadDays(): number | null {
        return this.Get('LastReminderLeadDays');
    }
    set LastReminderLeadDays(value: number | null) {
        this.Set('LastReminderLeadDays', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Credential
    * * Display Name: Credential
    * * SQL Data Type: nvarchar(100)
    */
    get Credential(): string | null {
        return this.Get('Credential');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }
}


/**
 * MJ_BizApps_Credentialing: Decision Condition Standards - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: DecisionConditionStandard
 * * Base View: vwDecisionConditionStandards
 * * @description Links a decision condition to a standard lineage key used to scope monitoring follow-up applications.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Decision Condition Standards')
export class mjBizAppsCredentialingDecisionConditionStandardEntity extends BaseEntity<mjBizAppsCredentialingDecisionConditionStandardEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Decision Condition Standards record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Decision Condition Standards record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingDecisionConditionStandardEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the condition standard link.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: DecisionConditionID
    * * Display Name: Decision Condition
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decision Conditions (vwDecisionConditions.ID)
    * * Description: The decision condition that references this standard lineage.
    */
    get DecisionConditionID(): string {
        return this.Get('DecisionConditionID');
    }
    set DecisionConditionID(value: string) {
        this.Set('DecisionConditionID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the decision condition, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: StandardLineageKey
    * * Display Name: Standard Lineage Key
    * * SQL Data Type: nvarchar(100)
    * * Description: Stable lineage key of the standard to include in a monitoring follow-up.
    */
    get StandardLineageKey(): string {
        return this.Get('StandardLineageKey');
    }
    set StandardLineageKey(value: string) {
        this.Set('StandardLineageKey', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }
}


/**
 * MJ_BizApps_Credentialing: Decision Conditions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: DecisionCondition
 * * Base View: vwDecisionConditions
 * * @description A structured condition attached to a decision, with due date and monitoring resolution state.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Decision Conditions')
export class mjBizAppsCredentialingDecisionConditionEntity extends BaseEntity<mjBizAppsCredentialingDecisionConditionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Decision Conditions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Decision Conditions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingDecisionConditionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the decision condition.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: DecisionID
    * * Display Name: Decision
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
    * * Description: The decision this condition belongs to.
    */
    get DecisionID(): string {
        return this.Get('DecisionID');
    }
    set DecisionID(value: string) {
        this.Set('DecisionID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the decision, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Display ordering within the decision.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Text of the condition the subject must satisfy.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: DueOn
    * * Display Name: Due On
    * * SQL Data Type: date
    * * Description: Calendar date by which the condition is due.
    */
    get DueOn(): Date {
        return this.Get('DueOn');
    }
    set DueOn(value: Date) {
        this.Set('DueOn', value);
    }

    /**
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
    * * Description: Fulfillment status: Open, Submitted, Met, Not Met, or Waived.
    */
    get Status(): 'Met' | 'Not Met' | 'Open' | 'Submitted' | 'Waived' {
        return this.Get('Status');
    }
    set Status(value: 'Met' | 'Not Met' | 'Open' | 'Submitted' | 'Waived') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: MonitoringApplicationID
    * * Display Name: Monitoring Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: Live or completed Monitoring Report follow-up application addressing this condition, or NULL.
    */
    get MonitoringApplicationID(): string | null {
        return this.Get('MonitoringApplicationID');
    }
    set MonitoringApplicationID(value: string | null) {
        this.Set('MonitoringApplicationID', value);
    }

    /**
    * * Field Name: ResolvedByUserID
    * * Display Name: Resolved By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Staff user who resolved or waived this condition, or NULL while unresolved.
    */
    get ResolvedByUserID(): string | null {
        return this.Get('ResolvedByUserID');
    }
    set ResolvedByUserID(value: string | null) {
        this.Set('ResolvedByUserID', value);
    }

    /**
    * * Field Name: ResolvedAt
    * * Display Name: Resolved At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the condition was resolved or waived.
    */
    get ResolvedAt(): Date | null {
        return this.Get('ResolvedAt');
    }
    set ResolvedAt(value: Date | null) {
        this.Set('ResolvedAt', value);
    }

    /**
    * * Field Name: ResolutionNote
    * * Display Name: Resolution Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional staff explanation recorded when resolving or waiving the condition.
    */
    get ResolutionNote(): string | null {
        return this.Get('ResolutionNote');
    }
    set ResolutionNote(value: string | null) {
        this.Set('ResolutionNote', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Decision
    * * Display Name: Decision
    * * SQL Data Type: nvarchar(20)
    */
    get Decision(): string | null {
        return this.Get('Decision');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: MonitoringApplication
    * * Display Name: Monitoring Application
    * * SQL Data Type: nvarchar(200)
    */
    get MonitoringApplication(): string | null {
        return this.Get('MonitoringApplication');
    }

    /**
    * * Field Name: ResolvedByUser
    * * Display Name: Resolved By User
    * * SQL Data Type: nvarchar(100)
    */
    get ResolvedByUser(): string | null {
        return this.Get('ResolvedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Decision Scopes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: DecisionScope
 * * Base View: vwDecisionScopes
 * * @description A site or child organization selected on a decision as covered by the accreditation.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Decision Scopes')
export class mjBizAppsCredentialingDecisionScopeEntity extends BaseEntity<mjBizAppsCredentialingDecisionScopeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Decision Scopes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Decision Scopes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingDecisionScopeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the decision scope entry.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: DecisionID
    * * Display Name: Decision
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
    * * Description: The decision that covers this organization site.
    */
    get DecisionID(): string {
        return this.Get('DecisionID');
    }
    set DecisionID(value: string) {
        this.Set('DecisionID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the decision, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: OrganizationID
    * * Display Name: Organization ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
    * * Description: The BizApps Common organization representing the covered site.
    */
    get OrganizationID(): string {
        return this.Get('OrganizationID');
    }
    set OrganizationID(value: string) {
        this.Set('OrganizationID', value);
    }

    /**
    * * Field Name: Label
    * * Display Name: Label
    * * SQL Data Type: nvarchar(255)
    * * Description: Snapshot display label of the covered site at decision time.
    */
    get Label(): string {
        return this.Get('Label');
    }
    set Label(value: string) {
        this.Set('Label', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Decision
    * * Display Name: Decision
    * * SQL Data Type: nvarchar(20)
    */
    get Decision(): string | null {
        return this.Get('Decision');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Organization
    * * Display Name: Organization
    * * SQL Data Type: nvarchar(255)
    */
    get Organization(): string | null {
        return this.Get('Organization');
    }
}


/**
 * MJ_BizApps_Credentialing: Decisions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Decision
 * * Base View: vwDecisions
 * * @description The formal credentialing decision, letter text, stored letter PDF reference and signature record for one application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Decisions')
export class mjBizAppsCredentialingDecisionEntity extends BaseEntity<mjBizAppsCredentialingDecisionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Decisions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Decisions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingDecisionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The single application this decision belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Outcome
    * * Display Name: Outcome
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Approved
    *   * Deferred
    *   * Denied
    * * Description: Credentialing decision outcome: Approved, Deferred or Denied.
    */
    get Outcome(): 'Approved' | 'Deferred' | 'Denied' | null {
        return this.Get('Outcome');
    }
    set Outcome(value: 'Approved' | 'Deferred' | 'Denied' | null) {
        this.Set('Outcome', value);
    }

    /**
    * * Field Name: Conditions
    * * Display Name: Conditions
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional conditions attached to the decision.
    */
    get Conditions(): string | null {
        return this.Get('Conditions');
    }
    set Conditions(value: string | null) {
        this.Set('Conditions', value);
    }

    /**
    * * Field Name: EffectiveDate
    * * Display Name: Effective Date
    * * SQL Data Type: date
    * * Description: Effective date of the decision and of any issued credential.
    */
    get EffectiveDate(): Date | null {
        return this.Get('EffectiveDate');
    }
    set EffectiveDate(value: Date | null) {
        this.Set('EffectiveDate', value);
    }

    /**
    * * Field Name: LetterText
    * * Display Name: Letter Text
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Finalized decision letter body text rendered into the PDF upon signing.
    */
    get LetterText(): string | null {
        return this.Get('LetterText');
    }
    set LetterText(value: string | null) {
        this.Set('LetterText', value);
    }

    /**
    * * Field Name: LetterFileID
    * * Display Name: Letter File
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
    * * Description: The MemberJunction File record holding the signed decision letter PDF.
    */
    get LetterFileID(): string | null {
        return this.Get('LetterFileID');
    }
    set LetterFileID(value: string | null) {
        this.Set('LetterFileID', value);
    }

    /**
    * * Field Name: LetterHash
    * * Display Name: Letter Hash
    * * SQL Data Type: char(64)
    * * Description: SHA-256 hex digest of the stored decision letter PDF.
    */
    get LetterHash(): string | null {
        return this.Get('LetterHash');
    }
    set LetterHash(value: string | null) {
        this.Set('LetterHash', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Draft
    *   * Signed
    *   * With Executive
    * * Description: Workflow state of the decision: Draft, With Executive or Signed.
    */
    get Status(): 'Draft' | 'Signed' | 'With Executive' {
        return this.Get('Status');
    }
    set Status(value: 'Draft' | 'Signed' | 'With Executive') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: SignedByUserID
    * * Display Name: Signed By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who signed or recorded this decision.
    */
    get SignedByUserID(): string | null {
        return this.Get('SignedByUserID');
    }
    set SignedByUserID(value: string | null) {
        this.Set('SignedByUserID', value);
    }

    /**
    * * Field Name: SignedAt
    * * Display Name: Signed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the decision was signed or recorded.
    */
    get SignedAt(): Date | null {
        return this.Get('SignedAt');
    }
    set SignedAt(value: Date | null) {
        this.Set('SignedAt', value);
    }

    /**
    * * Field Name: SignerName
    * * Display Name: Signer Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Snapshot of the signer's name at signing time.
    */
    get SignerName(): string | null {
        return this.Get('SignerName');
    }
    set SignerName(value: string | null) {
        this.Set('SignerName', value);
    }

    /**
    * * Field Name: SignerTitle
    * * Display Name: Signer Title
    * * SQL Data Type: nvarchar(255)
    * * Description: Snapshot of the signer's title at signing time.
    */
    get SignerTitle(): string | null {
        return this.Get('SignerTitle');
    }
    set SignerTitle(value: string | null) {
        this.Set('SignerTitle', value);
    }

    /**
    * * Field Name: ReturnedAt
    * * Display Name: Returned At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the decision was most recently returned from executive sign-off to draft.
    */
    get ReturnedAt(): Date | null {
        return this.Get('ReturnedAt');
    }
    set ReturnedAt(value: Date | null) {
        this.Set('ReturnedAt', value);
    }

    /**
    * * Field Name: ReturnNote
    * * Display Name: Return Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Reason noted when returning the decision to draft.
    */
    get ReturnNote(): string | null {
        return this.Get('ReturnNote');
    }
    set ReturnNote(value: string | null) {
        this.Set('ReturnNote', value);
    }

    /**
    * * Field Name: IsImported
    * * Display Name: Is Imported
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this decision was imported with historical application data.
    */
    get IsImported(): boolean {
        return this.Get('IsImported');
    }
    set IsImported(value: boolean) {
        this.Set('IsImported', value);
    }

    /**
    * * Field Name: SupersedesDecisionID
    * * Display Name: Supersedes Decision
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
    * * Description: Earlier decision superseded by this decision, if any.
    */
    get SupersedesDecisionID(): string | null {
        return this.Get('SupersedesDecisionID');
    }
    set SupersedesDecisionID(value: string | null) {
        this.Set('SupersedesDecisionID', value);
    }

    /**
    * * Field Name: ProgramOutcomeID
    * * Display Name: Program Outcome
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Outcomes (vwProgramOutcomes.ID)
    * * Description: Program outcome chosen for this decision, supplying its wording and credential standing.
    */
    get ProgramOutcomeID(): string | null {
        return this.Get('ProgramOutcomeID');
    }
    set ProgramOutcomeID(value: string | null) {
        this.Set('ProgramOutcomeID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: LetterFile
    * * Display Name: Letter File Name
    * * SQL Data Type: nvarchar(500)
    */
    get LetterFile(): string | null {
        return this.Get('LetterFile');
    }

    /**
    * * Field Name: SignedByUser
    * * Display Name: Signed By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get SignedByUser(): string | null {
        return this.Get('SignedByUser');
    }

    /**
    * * Field Name: SupersedesDecision
    * * Display Name: Supersedes Decision
    * * SQL Data Type: nvarchar(20)
    */
    get SupersedesDecision(): string | null {
        return this.Get('SupersedesDecision');
    }

    /**
    * * Field Name: ProgramOutcome
    * * Display Name: Program Outcome
    * * SQL Data Type: nvarchar(100)
    */
    get ProgramOutcome(): string | null {
        return this.Get('ProgramOutcome');
    }
}


/**
 * MJ_BizApps_Credentialing: Document Attestations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: DocumentAttestation
 * * Base View: vwDocumentAttestations
 * * @description An attestation recorded by a subject contact in lieu of uploading a restricted document.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Document Attestations')
export class mjBizAppsCredentialingDocumentAttestationEntity extends BaseEntity<mjBizAppsCredentialingDocumentAttestationEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Document Attestations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Document Attestations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingDocumentAttestationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject this attestation is recorded for.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: DocumentRequirementID
    * * Display Name: Document Requirement ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Requirements (vwDocumentRequirements.ID)
    * * Description: The document requirement satisfied by this attestation.
    */
    get DocumentRequirementID(): string {
        return this.Get('DocumentRequirementID');
    }
    set DocumentRequirementID(value: string) {
        this.Set('DocumentRequirementID', value);
    }

    /**
    * * Field Name: Statement
    * * Display Name: Statement
    * * SQL Data Type: nvarchar(MAX)
    * * Description: The statement attested to by the contact.
    */
    get Statement(): string {
        return this.Get('Statement');
    }
    set Statement(value: string) {
        this.Set('Statement', value);
    }

    /**
    * * Field Name: AttestedByUserID
    * * Display Name: Attested By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who recorded this attestation.
    */
    get AttestedByUserID(): string {
        return this.Get('AttestedByUserID');
    }
    set AttestedByUserID(value: string) {
        this.Set('AttestedByUserID', value);
    }

    /**
    * * Field Name: AttestedAt
    * * Display Name: Attested At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this attestation was recorded.
    */
    get AttestedAt(): Date {
        return this.Get('AttestedAt');
    }
    set AttestedAt(value: Date) {
        this.Set('AttestedAt', value);
    }

    /**
    * * Field Name: IsSuperseded
    * * Display Name: Is Superseded
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether a later attestation or upload replaced this record.
    */
    get IsSuperseded(): boolean {
        return this.Get('IsSuperseded');
    }
    set IsSuperseded(value: boolean) {
        this.Set('IsSuperseded', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject Name
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: DocumentRequirement
    * * Display Name: Document Requirement
    * * SQL Data Type: nvarchar(255)
    */
    get DocumentRequirement(): string | null {
        return this.Get('DocumentRequirement');
    }

    /**
    * * Field Name: AttestedByUser
    * * Display Name: Attested By User
    * * SQL Data Type: nvarchar(100)
    */
    get AttestedByUser(): string | null {
        return this.Get('AttestedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Document Requirements - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: DocumentRequirement
 * * Base View: vwDocumentRequirements
 * * @description A document every applicant to a program version is asked to supply.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Document Requirements')
export class mjBizAppsCredentialingDocumentRequirementEntity extends BaseEntity<mjBizAppsCredentialingDocumentRequirementEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Document Requirements record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Document Requirements record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingDocumentRequirementEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version this document requirement belongs to.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: The name of the document, for example "Bylaws", unique within its version.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What the document is and what it should contain.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: IsRequired
    * * Display Name: Is Required
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether an application is incomplete without this document.
    */
    get IsRequired(): boolean {
        return this.Get('IsRequired');
    }
    set IsRequired(value: boolean) {
        this.Set('IsRequired', value);
    }

    /**
    * * Field Name: SensitivityPolicy
    * * Display Name: Sensitivity Policy
    * * SQL Data Type: nvarchar(30)
    * * Default Value: Normal
    * * Value List Type: List
    * * Possible Values 
    *   * Normal
    *   * Restricted Allowed
    * * Description: Whether the applicant may mark this document restricted, so that it is handled outside the system.
    */
    get SensitivityPolicy(): 'Normal' | 'Restricted Allowed' {
        return this.Get('SensitivityPolicy');
    }
    set SensitivityPolicy(value: 'Normal' | 'Restricted Allowed') {
        this.Set('SensitivityPolicy', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: The position of the document in the list, lowest first.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version Name
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }
}


/**
 * MJ_BizApps_Credentialing: Evaluation Matches - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: EvaluationMatch
 * * Base View: vwEvaluationMatches
 * * @description An equivalence-judge comparison between a replay agent observation and an imported human observation.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Evaluation Matches')
export class mjBizAppsCredentialingEvaluationMatchEntity extends BaseEntity<mjBizAppsCredentialingEvaluationMatchEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Evaluation Matches record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Evaluation Matches record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingEvaluationMatchEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: EvaluationRunID
    * * Display Name: Evaluation Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evaluation Runs (vwEvaluationRuns.ID)
    * * Description: The evaluation run this comparison belongs to.
    */
    get EvaluationRunID(): string {
        return this.Get('EvaluationRunID');
    }
    set EvaluationRunID(value: string) {
        this.Set('EvaluationRunID', value);
    }

    /**
    * * Field Name: LineageKey
    * * Display Name: Lineage Key
    * * SQL Data Type: uniqueidentifier
    * * Description: Lineage key of the standard compared.
    */
    get LineageKey(): string {
        return this.Get('LineageKey');
    }
    set LineageKey(value: string) {
        this.Set('LineageKey', value);
    }

    /**
    * * Field Name: AgentObservationID
    * * Display Name: Agent Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: The replay-lane agent observation compared, or NULL when unmatched.
    */
    get AgentObservationID(): string | null {
        return this.Get('AgentObservationID');
    }
    set AgentObservationID(value: string | null) {
        this.Set('AgentObservationID', value);
    }

    /**
    * * Field Name: HumanObservationID
    * * Display Name: Human Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: The imported human observation compared, or NULL when unmatched.
    */
    get HumanObservationID(): string | null {
        return this.Get('HumanObservationID');
    }
    set HumanObservationID(value: string | null) {
        this.Set('HumanObservationID', value);
    }

    /**
    * * Field Name: Verdict
    * * Display Name: Verdict
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * No Match
    *   * Related Issue
    *   * Same Issue
    * * Description: Equivalence verdict returned by the replay judge.
    */
    get Verdict(): 'No Match' | 'Related Issue' | 'Same Issue' {
        return this.Get('Verdict');
    }
    set Verdict(value: 'No Match' | 'Related Issue' | 'Same Issue') {
        this.Set('Verdict', value);
    }

    /**
    * * Field Name: JudgePromptRunID
    * * Display Name: Judge Prompt Run ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
    * * Description: The MemberJunction AI prompt run for the replay judge call.
    */
    get JudgePromptRunID(): string | null {
        return this.Get('JudgePromptRunID');
    }
    set JudgePromptRunID(value: string | null) {
        this.Set('JudgePromptRunID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: EvaluationRun
    * * Display Name: Evaluation Run
    * * SQL Data Type: char(64)
    */
    get EvaluationRun(): string | null {
        return this.Get('EvaluationRun');
    }

    /**
    * * Field Name: AgentObservation
    * * Display Name: Agent Observation
    * * SQL Data Type: nvarchar(20)
    */
    get AgentObservation(): string | null {
        return this.Get('AgentObservation');
    }

    /**
    * * Field Name: HumanObservation
    * * Display Name: Human Observation
    * * SQL Data Type: nvarchar(20)
    */
    get HumanObservation(): string | null {
        return this.Get('HumanObservation');
    }

    /**
    * * Field Name: JudgePromptRun
    * * Display Name: Judge Prompt Run
    * * SQL Data Type: nvarchar(255)
    */
    get JudgePromptRun(): string | null {
        return this.Get('JudgePromptRun');
    }
}


/**
 * MJ_BizApps_Credentialing: Evaluation Runs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: EvaluationRun
 * * Base View: vwEvaluationRuns
 * * @description An offline replay evaluation run comparing AI review output against imported historical commentary.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Evaluation Runs')
export class mjBizAppsCredentialingEvaluationRunEntity extends BaseEntity<mjBizAppsCredentialingEvaluationRunEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Evaluation Runs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Evaluation Runs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingEvaluationRunEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Evaluation Runs entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Agreement: Agreement must be between 0 and 1, inclusive, when provided
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateAgreementRange(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Agreement must be between 0 and 1, inclusive, when provided
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateAgreementRange(result: ValidationResult) {
    	if (this.Agreement != null && (this.Agreement < 0 || this.Agreement > 1)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Agreement",
    			"Agreement must be between 0 and 1.",
    			this.Agreement,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version evaluated in this replay run.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: StartedByUserID
    * * Display Name: Started By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who initiated this evaluation run.
    */
    get StartedByUserID(): string {
        return this.Get('StartedByUserID');
    }
    set StartedByUserID(value: string) {
        this.Set('StartedByUserID', value);
    }

    /**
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
    * * Description: Current lifecycle state of the evaluation run.
    */
    get Status(): 'Complete' | 'Could Not Run' | 'Failed' | 'Pending' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Complete' | 'Could Not Run' | 'Failed' | 'Pending' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ConfigurationHash
    * * Display Name: Configuration Hash
    * * SQL Data Type: char(64)
    * * Description: SHA-256 hash pinning the prompt template, model configuration and program version.
    */
    get ConfigurationHash(): string {
        return this.Get('ConfigurationHash');
    }
    set ConfigurationHash(value: string) {
        this.Set('ConfigurationHash', value);
    }

    /**
    * * Field Name: ApplicationsPlanned
    * * Display Name: Applications Planned
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Total historical applications planned for replay in this run.
    */
    get ApplicationsPlanned(): number {
        return this.Get('ApplicationsPlanned');
    }
    set ApplicationsPlanned(value: number) {
        this.Set('ApplicationsPlanned', value);
    }

    /**
    * * Field Name: ApplicationsDone
    * * Display Name: Applications Done
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Number of historical applications whose replay runs have finished.
    */
    get ApplicationsDone(): number {
        return this.Get('ApplicationsDone');
    }
    set ApplicationsDone(value: number) {
        this.Set('ApplicationsDone', value);
    }

    /**
    * * Field Name: PairsJudged
    * * Display Name: Pairs Judged
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Number of observation pairs compared by the equivalence judge.
    */
    get PairsJudged(): number {
        return this.Get('PairsJudged');
    }
    set PairsJudged(value: number) {
        this.Set('PairsJudged', value);
    }

    /**
    * * Field Name: Agreement
    * * Display Name: Agreement
    * * SQL Data Type: decimal(5, 4)
    * * Description: Overall agreement rate measured across judged pairs in this evaluation.
    */
    get Agreement(): number | null {
        return this.Get('Agreement');
    }
    set Agreement(value: number | null) {
        this.Set('Agreement', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(500)
    * * Description: User-facing status note or failure reason for the evaluation run.
    */
    get Note(): string | null {
        return this.Get('Note');
    }
    set Note(value: string | null) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when evaluation processing began.
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: FinishedAt
    * * Display Name: Finished At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when evaluation processing completed or stopped.
    */
    get FinishedAt(): Date | null {
        return this.Get('FinishedAt');
    }
    set FinishedAt(value: Date | null) {
        this.Set('FinishedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }

    /**
    * * Field Name: StartedByUser
    * * Display Name: Started By User
    * * SQL Data Type: nvarchar(100)
    */
    get StartedByUser(): string | null {
        return this.Get('StartedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Evidence Documents - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: EvidenceDocument
 * * Base View: vwEvidenceDocuments
 * * @description An evidence file uploaded to a subject's document library.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Evidence Documents')
export class mjBizAppsCredentialingEvidenceDocumentEntity extends BaseEntity<mjBizAppsCredentialingEvidenceDocumentEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Evidence Documents record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Evidence Documents record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingEvidenceDocumentEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject that owns this document. Cannot be changed after creation.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: DocumentRequirementID
    * * Display Name: Document Requirement ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Requirements (vwDocumentRequirements.ID)
    * * Description: The document requirement this upload fulfills, or NULL for a general upload.
    */
    get DocumentRequirementID(): string | null {
        return this.Get('DocumentRequirementID');
    }
    set DocumentRequirementID(value: string | null) {
        this.Set('DocumentRequirementID', value);
    }

    /**
    * * Field Name: FileID
    * * Display Name: File ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
    * * Description: The underlying MemberJunction File record storing the uploaded bytes.
    */
    get FileID(): string {
        return this.Get('FileID');
    }
    set FileID(value: string) {
        this.Set('FileID', value);
    }

    /**
    * * Field Name: FileName
    * * Display Name: File Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Sanitized original file name as uploaded.
    */
    get FileName(): string {
        return this.Get('FileName');
    }
    set FileName(value: string) {
        this.Set('FileName', value);
    }

    /**
    * * Field Name: ContentType
    * * Display Name: Content Type
    * * SQL Data Type: nvarchar(150)
    * * Description: MIME content type of the uploaded file.
    */
    get ContentType(): string {
        return this.Get('ContentType');
    }
    set ContentType(value: string) {
        this.Set('ContentType', value);
    }

    /**
    * * Field Name: SizeBytes
    * * Display Name: Size Bytes
    * * SQL Data Type: bigint
    * * Description: Size of the uploaded file in bytes.
    */
    get SizeBytes(): number {
        return this.Get('SizeBytes');
    }
    set SizeBytes(value: number) {
        this.Set('SizeBytes', value);
    }

    /**
    * * Field Name: ContentHash
    * * Display Name: Content Hash
    * * SQL Data Type: char(64)
    * * Description: Lowercase hex SHA-256 digest of the uploaded file bytes.
    */
    get ContentHash(): string {
        return this.Get('ContentHash');
    }
    set ContentHash(value: string) {
        this.Set('ContentHash', value);
    }

    /**
    * * Field Name: ExtractedText
    * * Display Name: Extracted Text
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Plain text extracted or recognized from the file. Written once and never modified afterward.
    */
    get ExtractedText(): string | null {
        return this.Get('ExtractedText');
    }
    set ExtractedText(value: string | null) {
        this.Set('ExtractedText', value);
    }

    /**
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
    * * Description: Outcome of text extraction or recognition for this document.
    */
    get TextStatus(): 'Awaiting Recognition' | 'Could Not Read' | 'Extracted' | 'No Text Found' | 'Recognized' | 'Truncated' {
        return this.Get('TextStatus');
    }
    set TextStatus(value: 'Awaiting Recognition' | 'Could Not Read' | 'Extracted' | 'No Text Found' | 'Recognized' | 'Truncated') {
        this.Set('TextStatus', value);
    }

    /**
    * * Field Name: TextNote
    * * Display Name: Text Note
    * * SQL Data Type: nvarchar(500)
    * * Description: User-facing sentence explaining any text status other than Extracted.
    */
    get TextNote(): string | null {
        return this.Get('TextNote');
    }
    set TextNote(value: string | null) {
        this.Set('TextNote', value);
    }

    /**
    * * Field Name: PageCount
    * * Display Name: Page Count
    * * SQL Data Type: int
    * * Description: Page count of the document when known.
    */
    get PageCount(): number | null {
        return this.Get('PageCount');
    }
    set PageCount(value: number | null) {
        this.Set('PageCount', value);
    }

    /**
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
    * * Description: Current state of background evidence reading for this document.
    */
    get ReadingStatus(): 'Complete' | 'Could Not Run' | 'Failed' | 'Not Applicable' | 'Pending' | 'Running' {
        return this.Get('ReadingStatus');
    }
    set ReadingStatus(value: 'Complete' | 'Could Not Run' | 'Failed' | 'Not Applicable' | 'Pending' | 'Running') {
        this.Set('ReadingStatus', value);
    }

    /**
    * * Field Name: ReadingNote
    * * Display Name: Reading Note
    * * SQL Data Type: nvarchar(500)
    * * Description: User-facing note describing the outcome or failure of evidence reading.
    */
    get ReadingNote(): string | null {
        return this.Get('ReadingNote');
    }
    set ReadingNote(value: string | null) {
        this.Set('ReadingNote', value);
    }

    /**
    * * Field Name: ReadingClaimID
    * * Display Name: Reading Claim ID
    * * SQL Data Type: uniqueidentifier
    * * Description: Identifier of the background worker claim currently processing this document.
    */
    get ReadingClaimID(): string | null {
        return this.Get('ReadingClaimID');
    }
    set ReadingClaimID(value: string | null) {
        this.Set('ReadingClaimID', value);
    }

    /**
    * * Field Name: ReadingClaimedAt
    * * Display Name: Reading Claimed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the active reading claim was taken or last renewed.
    */
    get ReadingClaimedAt(): Date | null {
        return this.Get('ReadingClaimedAt');
    }
    set ReadingClaimedAt(value: Date | null) {
        this.Set('ReadingClaimedAt', value);
    }

    /**
    * * Field Name: ReadingAttempts
    * * Display Name: Reading Attempts
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Number of failed or attempted reading runs. Failed reads retry up to 3 attempts.
    */
    get ReadingAttempts(): number {
        return this.Get('ReadingAttempts');
    }
    set ReadingAttempts(value: number) {
        this.Set('ReadingAttempts', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Current
    * * Value List Type: List
    * * Possible Values 
    *   * Confirm Current
    *   * Current
    *   * Superseded
    * * Description: Currency status of this document in the subject's library.
    */
    get Status(): 'Confirm Current' | 'Current' | 'Superseded' {
        return this.Get('Status');
    }
    set Status(value: 'Confirm Current' | 'Current' | 'Superseded') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: SupersedesDocumentID
    * * Display Name: Supersedes Document ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
    * * Description: The prior document version that this upload replaced.
    */
    get SupersedesDocumentID(): string | null {
        return this.Get('SupersedesDocumentID');
    }
    set SupersedesDocumentID(value: string | null) {
        this.Set('SupersedesDocumentID', value);
    }

    /**
    * * Field Name: ConfirmedCurrentAt
    * * Display Name: Confirmed Current At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when a contact most recently confirmed this document is still current.
    */
    get ConfirmedCurrentAt(): Date | null {
        return this.Get('ConfirmedCurrentAt');
    }
    set ConfirmedCurrentAt(value: Date | null) {
        this.Set('ConfirmedCurrentAt', value);
    }

    /**
    * * Field Name: UploadedByUserID
    * * Display Name: Uploaded By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who uploaded this document.
    */
    get UploadedByUserID(): string {
        return this.Get('UploadedByUserID');
    }
    set UploadedByUserID(value: string) {
        this.Set('UploadedByUserID', value);
    }

    /**
    * * Field Name: UploadedAt
    * * Display Name: Uploaded At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this document was uploaded.
    */
    get UploadedAt(): Date {
        return this.Get('UploadedAt');
    }
    set UploadedAt(value: Date) {
        this.Set('UploadedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: DocumentRequirement
    * * Display Name: Document Requirement
    * * SQL Data Type: nvarchar(255)
    */
    get DocumentRequirement(): string | null {
        return this.Get('DocumentRequirement');
    }

    /**
    * * Field Name: File
    * * Display Name: File
    * * SQL Data Type: nvarchar(500)
    */
    get File(): string | null {
        return this.Get('File');
    }

    /**
    * * Field Name: SupersedesDocument
    * * Display Name: Supersedes Document
    * * SQL Data Type: nvarchar(255)
    */
    get SupersedesDocument(): string | null {
        return this.Get('SupersedesDocument');
    }

    /**
    * * Field Name: UploadedByUser
    * * Display Name: Uploaded By User
    * * SQL Data Type: nvarchar(100)
    */
    get UploadedByUser(): string | null {
        return this.Get('UploadedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Extractions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Extraction
 * * Base View: vwExtractions
 * * @description An extracted answer and supporting excerpt read from one evidence document for one standard.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Extractions')
export class mjBizAppsCredentialingExtractionEntity extends BaseEntity<mjBizAppsCredentialingExtractionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Extractions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Extractions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingExtractionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Extractions entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Confidence: Confidence score must be between 0 and 1, inclusive
    * * Table-Level: End offset must be greater than start offset to ensure a valid text range
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateConfidenceRange(result);
        this.ValidateEndOffsetGreaterThanStartOffset(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Confidence score must be between 0 and 1, inclusive
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateConfidenceRange(result: ValidationResult) {
    	if (this.Confidence < 0 || this.Confidence > 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Confidence",
    			"Confidence must be between 0 and 1.",
    			this.Confidence,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * End offset must be greater than start offset to ensure a valid text range
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEndOffsetGreaterThanStartOffset(result: ValidationResult) {
    	if (this.EndOffset <= this.StartOffset) {
    		result.Errors.push(new ValidationErrorInfo(
    			"EndOffset",
    			"End offset must be greater than start offset.",
    			this.EndOffset,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: EvidenceDocumentID
    * * Display Name: Evidence Document ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
    * * Description: The evidence document this extraction was read from.
    */
    get EvidenceDocumentID(): string {
        return this.Get('EvidenceDocumentID');
    }
    set EvidenceDocumentID(value: string) {
        this.Set('EvidenceDocumentID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard this extraction addresses.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the evidence document, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Value
    * * Display Name: Value
    * * SQL Data Type: nvarchar(MAX)
    * * Description: The drafted answer extracted for the standard.
    */
    get Value(): string {
        return this.Get('Value');
    }
    set Value(value: string) {
        this.Set('Value', value);
    }

    /**
    * * Field Name: Excerpt
    * * Display Name: Excerpt
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Verbatim quote from the document's ExtractedText supporting this extraction.
    */
    get Excerpt(): string {
        return this.Get('Excerpt');
    }
    set Excerpt(value: string) {
        this.Set('Excerpt', value);
    }

    /**
    * * Field Name: StartOffset
    * * Display Name: Start Offset
    * * SQL Data Type: int
    * * Description: Zero-based character start offset of Excerpt within ExtractedText.
    */
    get StartOffset(): number {
        return this.Get('StartOffset');
    }
    set StartOffset(value: number) {
        this.Set('StartOffset', value);
    }

    /**
    * * Field Name: EndOffset
    * * Display Name: End Offset
    * * SQL Data Type: int
    * * Description: Exclusive character end offset of Excerpt within ExtractedText.
    */
    get EndOffset(): number {
        return this.Get('EndOffset');
    }
    set EndOffset(value: number) {
        this.Set('EndOffset', value);
    }

    /**
    * * Field Name: PageReference
    * * Display Name: Page Reference
    * * SQL Data Type: nvarchar(50)
    * * Description: Page number or label where the excerpt appears, when known.
    */
    get PageReference(): string | null {
        return this.Get('PageReference');
    }
    set PageReference(value: string | null) {
        this.Set('PageReference', value);
    }

    /**
    * * Field Name: HeadingPath
    * * Display Name: Heading Path
    * * SQL Data Type: nvarchar(1000)
    * * Description: Section heading path enclosing the excerpt, when known.
    */
    get HeadingPath(): string | null {
        return this.Get('HeadingPath');
    }
    set HeadingPath(value: string | null) {
        this.Set('HeadingPath', value);
    }

    /**
    * * Field Name: Confidence
    * * Display Name: Confidence
    * * SQL Data Type: decimal(5, 4)
    * * Description: Reader confidence score between 0 and 1.
    */
    get Confidence(): number {
        return this.Get('Confidence');
    }
    set Confidence(value: number) {
        this.Set('Confidence', value);
    }

    /**
    * * Field Name: Reasoning
    * * Display Name: Reasoning
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Explanation of how the excerpt supports the extracted value.
    */
    get Reasoning(): string | null {
        return this.Get('Reasoning');
    }
    set Reasoning(value: string | null) {
        this.Set('Reasoning', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Proposed
    * * Value List Type: List
    * * Possible Values 
    *   * Accepted
    *   * Proposed
    *   * Rejected
    * * Description: Review state of this extraction.
    */
    get Status(): 'Accepted' | 'Proposed' | 'Rejected' {
        return this.Get('Status');
    }
    set Status(value: 'Accepted' | 'Proposed' | 'Rejected') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: IsSuperseded
    * * Display Name: Is Superseded
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether a newer reading superseded this extraction.
    */
    get IsSuperseded(): boolean {
        return this.Get('IsSuperseded');
    }
    set IsSuperseded(value: boolean) {
        this.Set('IsSuperseded', value);
    }

    /**
    * * Field Name: AIPromptRunID
    * * Display Name: AI Prompt Run ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
    * * Description: The MemberJunction AI prompt run that produced this extraction, or NULL for test readers.
    */
    get AIPromptRunID(): string | null {
        return this.Get('AIPromptRunID');
    }
    set AIPromptRunID(value: string | null) {
        this.Set('AIPromptRunID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: EvidenceDocument
    * * Display Name: Evidence Document Details
    * * SQL Data Type: nvarchar(255)
    */
    get EvidenceDocument(): string | null {
        return this.Get('EvidenceDocument');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard Details
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject Details
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: AIPromptRun
    * * Display Name: AI Prompt Run
    * * SQL Data Type: nvarchar(255)
    */
    get AIPromptRun(): string | null {
        return this.Get('AIPromptRun');
    }
}


/**
 * MJ_BizApps_Credentialing: Hook Runs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: HookRun
 * * Base View: vwHookRuns
 * * @description An execution record of a ProgramVersionHook triggered by a stage change, signature, issuance, or cycle opening.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Hook Runs')
export class mjBizAppsCredentialingHookRunEntity extends BaseEntity<mjBizAppsCredentialingHookRunEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Hook Runs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Hook Runs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingHookRunEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the hook run.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramVersionHookID
    * * Display Name: Program Version Hook
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Version Hooks (vwProgramVersionHooks.ID)
    * * Description: The version hook definition that was triggered.
    */
    get ProgramVersionHookID(): string {
        return this.Get('ProgramVersionHookID');
    }
    set ProgramVersionHookID(value: string) {
        this.Set('ProgramVersionHookID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The credentialing subject this hook run concerns, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application that triggered this run, or NULL for credential/cycle-only triggers.
    */
    get ApplicationID(): string | null {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string | null) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: CredentialID
    * * Display Name: Credential
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Credentials (vwCredentials.ID)
    * * Description: The credential that triggered this run for On Issued hooks, or NULL.
    */
    get CredentialID(): string | null {
        return this.Get('CredentialID');
    }
    set CredentialID(value: string | null) {
        this.Set('CredentialID', value);
    }

    /**
    * * Field Name: CycleID
    * * Display Name: Cycle
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Cycles (vwCycles.ID)
    * * Description: The renewal cycle that triggered this run for On Cycle Opened hooks, or NULL.
    */
    get CycleID(): string | null {
        return this.Get('CycleID');
    }
    set CycleID(value: string | null) {
        this.Set('CycleID', value);
    }

    /**
    * * Field Name: TriggerKey
    * * Display Name: Trigger Key
    * * SQL Data Type: nvarchar(200)
    * * Description: Idempotency key identifying the triggering event (for example stage-change:<id>).
    */
    get TriggerKey(): string {
        return this.Get('TriggerKey');
    }
    set TriggerKey(value: string) {
        this.Set('TriggerKey', value);
    }

    /**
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
    * * Description: Current status of the hook run: Running, Complete, Failed, or Superseded.
    */
    get Status(): 'Complete' | 'Failed' | 'Running' | 'Superseded' {
        return this.Get('Status');
    }
    set Status(value: 'Complete' | 'Failed' | 'Running' | 'Superseded') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: Timestamp when the hook run was started.
    */
    get StartedAt(): Date {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: FinishedAt
    * * Display Name: Finished At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the hook run reached a final status, or NULL while Running.
    */
    get FinishedAt(): Date | null {
        return this.Get('FinishedAt');
    }
    set FinishedAt(value: Date | null) {
        this.Set('FinishedAt', value);
    }

    /**
    * * Field Name: ParentTaskID
    * * Display Name: Parent Task ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Tasks (vwTasks.ID)
    * * Description: Parent MJ Task ID of the submitted task graph, or NULL before submission.
    */
    get ParentTaskID(): string | null {
        return this.Get('ParentTaskID');
    }
    set ParentTaskID(value: string | null) {
        this.Set('ParentTaskID', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(500)
    * * Description: Short note describing completion, supersession, or failure reason.
    */
    get Note(): string | null {
        return this.Get('Note');
    }
    set Note(value: string | null) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ProgramVersionHook
    * * Display Name: Program Version Hook Name
    * * SQL Data Type: nvarchar(255)
    */
    get ProgramVersionHook(): string | null {
        return this.Get('ProgramVersionHook');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Credential
    * * Display Name: Credential
    * * SQL Data Type: nvarchar(100)
    */
    get Credential(): string | null {
        return this.Get('Credential');
    }

    /**
    * * Field Name: ParentTask
    * * Display Name: Parent Task Name
    * * SQL Data Type: nvarchar(255)
    */
    get ParentTask(): string | null {
        return this.Get('ParentTask');
    }
}


/**
 * MJ_BizApps_Credentialing: Import Batches - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ImportBatch
 * * Base View: vwImportBatches
 * * @description A historical data import batch, keyed by organization and bundle hash for resumable execution.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Import Batches')
export class mjBizAppsCredentialingImportBatchEntity extends BaseEntity<mjBizAppsCredentialingImportBatchEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Import Batches record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Import Batches record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingImportBatchEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization into which the historical bundle is imported.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: FileName
    * * Display Name: File Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Name of the imported bundle manifest file or folder.
    */
    get FileName(): string {
        return this.Get('FileName');
    }
    set FileName(value: string) {
        this.Set('FileName', value);
    }

    /**
    * * Field Name: ContentHash
    * * Display Name: Content Hash
    * * SQL Data Type: char(64)
    * * Description: SHA-256 digest of the normalized import bundle.
    */
    get ContentHash(): string {
        return this.Get('ContentHash');
    }
    set ContentHash(value: string) {
        this.Set('ContentHash', value);
    }

    /**
    * * Field Name: FormatVersion
    * * Display Name: Format Version
    * * SQL Data Type: nvarchar(20)
    * * Description: Bundle schema format version declared in the import manifest.
    */
    get FormatVersion(): string {
        return this.Get('FormatVersion');
    }
    set FormatVersion(value: string) {
        this.Set('FormatVersion', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Running
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Running
    * * Description: Whether this import batch is still running or has completed.
    */
    get Status(): 'Complete' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Complete' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ImportedByUserID
    * * Display Name: Imported By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who executed the import.
    */
    get ImportedByUserID(): string {
        return this.Get('ImportedByUserID');
    }
    set ImportedByUserID(value: string) {
        this.Set('ImportedByUserID', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the import batch started.
    */
    get StartedAt(): Date {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: FinishedAt
    * * Display Name: Finished At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the import batch finished.
    */
    get FinishedAt(): Date | null {
        return this.Get('FinishedAt');
    }
    set FinishedAt(value: Date | null) {
        this.Set('FinishedAt', value);
    }

    /**
    * * Field Name: Counts
    * * Display Name: Counts
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON summary of imported, skipped and existing record counts.
    */
    get Counts(): string | null {
        return this.Get('Counts');
    }
    set Counts(value: string | null) {
        this.Set('Counts', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization Name
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }

    /**
    * * Field Name: ImportedByUser
    * * Display Name: Imported By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get ImportedByUser(): string | null {
        return this.Get('ImportedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Message Releases - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: MessageRelease
 * * Base View: vwMessageReleases
 * * @description Staff release decision recorded for a held reviewer message.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Message Releases')
export class mjBizAppsCredentialingMessageReleaseEntity extends BaseEntity<mjBizAppsCredentialingMessageReleaseEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Message Releases record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Message Releases record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingMessageReleaseEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ReviewMessageID
    * * Display Name: Held Message
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Messages (vwReviewMessages.ID)
    * * Description: The held message this decision acts upon.
    */
    get ReviewMessageID(): string {
        return this.Get('ReviewMessageID');
    }
    set ReviewMessageID(value: string) {
        this.Set('ReviewMessageID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Decision
    * * Display Name: Decision
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Declined
    *   * Released
    *   * Rewritten
    * * Description: Outcome of staff review: Released, Rewritten or Declined.
    */
    get Decision(): 'Declined' | 'Released' | 'Rewritten' {
        return this.Get('Decision');
    }
    set Decision(value: 'Declined' | 'Released' | 'Rewritten') {
        this.Set('Decision', value);
    }

    /**
    * * Field Name: DecidedByUserID
    * * Display Name: Decided By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who decided the release.
    */
    get DecidedByUserID(): string {
        return this.Get('DecidedByUserID');
    }
    set DecidedByUserID(value: string) {
        this.Set('DecidedByUserID', value);
    }

    /**
    * * Field Name: DecidedAt
    * * Display Name: Decided At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the release decision was recorded.
    */
    get DecidedAt(): Date {
        return this.Get('DecidedAt');
    }
    set DecidedAt(value: Date) {
        this.Set('DecidedAt', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional staff note explaining the release or decline decision.
    */
    get Note(): string | null {
        return this.Get('Note');
    }
    set Note(value: string | null) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: DecidedByUser
    * * Display Name: Decided By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get DecidedByUser(): string | null {
        return this.Get('DecidedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Mode Changes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ModeChange
 * * Base View: vwModeChanges
 * * @description Audit record of a human-approved promotion or demotion of a standard's evaluation mode.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Mode Changes')
export class mjBizAppsCredentialingModeChangeEntity extends BaseEntity<mjBizAppsCredentialingModeChangeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Mode Changes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Mode Changes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingModeChangeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard whose evaluation mode changed.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version containing the standard.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: FromMode
    * * Display Name: From Mode
    * * SQL Data Type: nvarchar(20)
    * * Description: Evaluation mode prior to the change.
    */
    get FromMode(): string {
        return this.Get('FromMode');
    }
    set FromMode(value: string) {
        this.Set('FromMode', value);
    }

    /**
    * * Field Name: ToMode
    * * Display Name: To Mode
    * * SQL Data Type: nvarchar(20)
    * * Description: Evaluation mode after the change.
    */
    get ToMode(): string {
        return this.Get('ToMode');
    }
    set ToMode(value: string) {
        this.Set('ToMode', value);
    }

    /**
    * * Field Name: ChangedByUserID
    * * Display Name: Changed By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who performed the mode change.
    */
    get ChangedByUserID(): string {
        return this.Get('ChangedByUserID');
    }
    set ChangedByUserID(value: string) {
        this.Set('ChangedByUserID', value);
    }

    /**
    * * Field Name: ChangedAt
    * * Display Name: Changed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the mode change occurred.
    */
    get ChangedAt(): Date {
        return this.Get('ChangedAt');
    }
    set ChangedAt(value: Date) {
        this.Set('ChangedAt', value);
    }

    /**
    * * Field Name: Evidence
    * * Display Name: Evidence Snapshot
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON snapshot of the program version thresholds and measured statistics at the moment of change.
    */
    get Evidence(): string {
        return this.Get('Evidence');
    }
    set Evidence(value: string) {
        this.Set('Evidence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }

    /**
    * * Field Name: ChangedByUser
    * * Display Name: Changed By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get ChangedByUser(): string | null {
        return this.Get('ChangedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Notification Logs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: NotificationLog
 * * Base View: vwNotificationLogs
 * * @description Transactional notification outbox ensuring every committed event queues its notification once.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Notification Logs')
export class mjBizAppsCredentialingNotificationLogEntity extends BaseEntity<mjBizAppsCredentialingNotificationLogEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Notification Logs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Notification Logs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingNotificationLogEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: EventKey
    * * Display Name: Event Key
    * * SQL Data Type: nvarchar(200)
    * * Description: Idempotency key derived from the causing record and recipient user.
    */
    get EventKey(): string {
        return this.Get('EventKey');
    }
    set EventKey(value: string) {
        this.Set('EventKey', value);
    }

    /**
    * * Field Name: UserID
    * * Display Name: User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The recipient user account.
    */
    get UserID(): string {
        return this.Get('UserID');
    }
    set UserID(value: string) {
        this.Set('UserID', value);
    }

    /**
    * * Field Name: TypeName
    * * Display Name: Type Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Name of the MemberJunction User Notification Type.
    */
    get TypeName(): string {
        return this.Get('TypeName');
    }
    set TypeName(value: string) {
        this.Set('TypeName', value);
    }

    /**
    * * Field Name: Title
    * * Display Name: Title
    * * SQL Data Type: nvarchar(255)
    * * Description: Notification heading.
    */
    get Title(): string {
        return this.Get('Title');
    }
    set Title(value: string) {
        this.Set('Title', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Notification body text, containing only role-safe wording for external recipients.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: Target
    * * Display Name: Target
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON target describing the Credentialing screen and parameters to open on click.
    */
    get Target(): string {
        return this.Get('Target');
    }
    set Target(value: string) {
        this.Set('Target', value);
    }

    /**
    * * Field Name: DeliveredAt
    * * Display Name: Delivered At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the platform notifier delivered this notification, or NULL while pending.
    */
    get DeliveredAt(): Date | null {
        return this.Get('DeliveredAt');
    }
    set DeliveredAt(value: Date | null) {
        this.Set('DeliveredAt', value);
    }

    /**
    * * Field Name: Attempts
    * * Display Name: Attempts
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Number of delivery attempts made so far.
    */
    get Attempts(): number {
        return this.Get('Attempts');
    }
    set Attempts(value: number) {
        this.Set('Attempts', value);
    }

    /**
    * * Field Name: LastError
    * * Display Name: Last Error
    * * SQL Data Type: nvarchar(500)
    * * Description: Last delivery error recorded when delivery failed.
    */
    get LastError(): string | null {
        return this.Get('LastError');
    }
    set LastError(value: string | null) {
        this.Set('LastError', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: User
    * * Display Name: User Name
    * * SQL Data Type: nvarchar(100)
    */
    get User(): string | null {
        return this.Get('User');
    }
}


/**
 * MJ_BizApps_Credentialing: Observation Reactions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ObservationReaction
 * * Base View: vwObservationReactions
 * * @description A reviewer's calibration reaction to an AI review observation, retaining change history via IsCurrent.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Observation Reactions')
export class mjBizAppsCredentialingObservationReactionEntity extends BaseEntity<mjBizAppsCredentialingObservationReactionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Observation Reactions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Observation Reactions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingObservationReactionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ReviewObservationID
    * * Display Name: Review Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: The observation being reacted to.
    */
    get ReviewObservationID(): string {
        return this.Get('ReviewObservationID');
    }
    set ReviewObservationID(value: string) {
        this.Set('ReviewObservationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewerUserID
    * * Display Name: Reviewer User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The reviewer who recorded this reaction.
    */
    get ReviewerUserID(): string {
        return this.Get('ReviewerUserID');
    }
    set ReviewerUserID(value: string) {
        this.Set('ReviewerUserID', value);
    }

    /**
    * * Field Name: Reaction
    * * Display Name: Reaction
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Agree
    *   * Agree With Changes
    *   * Disagree
    * * Description: Reviewer's judgment on the AI observation.
    */
    get Reaction(): 'Agree' | 'Agree With Changes' | 'Disagree' {
        return this.Get('Reaction');
    }
    set Reaction(value: 'Agree' | 'Agree With Changes' | 'Disagree') {
        this.Set('Reaction', value);
    }

    /**
    * * Field Name: Rationale
    * * Display Name: Rationale
    * * SQL Data Type: nvarchar(MAX)
    * * Description: One-line explanation, required when Reaction is Disagree.
    */
    get Rationale(): string | null {
        return this.Get('Rationale');
    }
    set Rationale(value: string | null) {
        this.Set('Rationale', value);
    }

    /**
    * * Field Name: IsCurrent
    * * Display Name: Is Current
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this row is the reviewer's current reaction for this observation.
    */
    get IsCurrent(): boolean {
        return this.Get('IsCurrent');
    }
    set IsCurrent(value: boolean) {
        this.Set('IsCurrent', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ReviewObservation
    * * Display Name: Review Observation
    * * SQL Data Type: nvarchar(20)
    */
    get ReviewObservation(): string | null {
        return this.Get('ReviewObservation');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewerUser
    * * Display Name: Reviewer User
    * * SQL Data Type: nvarchar(100)
    */
    get ReviewerUser(): string | null {
        return this.Get('ReviewerUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Oral Board Sessions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: OralBoardSession
 * * Base View: vwOralBoardSessions
 * * @description A scheduled sitting of an Oral Board review team for an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Oral Board Sessions')
export class mjBizAppsCredentialingOralBoardSessionEntity extends BaseEntity<mjBizAppsCredentialingOralBoardSessionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Oral Board Sessions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Oral Board Sessions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingOralBoardSessionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Oral Board Sessions entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: The end time must be on or after the start time.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateEndsAtOnOrAfterStartsAt(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The end time must be on or after the start time.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEndsAtOnOrAfterStartsAt(result: ValidationResult) {
    	if (this.EndsAt != null && this.StartsAt != null && this.EndsAt < this.StartsAt) {
    		result.Errors.push(new ValidationErrorInfo(
    			"EndsAt",
    			"End time must be on or after the start time.",
    			this.EndsAt,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application the oral board examines.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewTeamID
    * * Display Name: Review Team
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
    * * Description: The Oral Board review team that sits this session.
    */
    get ReviewTeamID(): string {
        return this.Get('ReviewTeamID');
    }
    set ReviewTeamID(value: string) {
        this.Set('ReviewTeamID', value);
    }

    /**
    * * Field Name: StartsAt
    * * Display Name: Starts At
    * * SQL Data Type: datetimeoffset
    * * Description: When the session starts.
    */
    get StartsAt(): Date {
        return this.Get('StartsAt');
    }
    set StartsAt(value: Date) {
        this.Set('StartsAt', value);
    }

    /**
    * * Field Name: EndsAt
    * * Display Name: Ends At
    * * SQL Data Type: datetimeoffset
    * * Description: When the session ends.
    */
    get EndsAt(): Date {
        return this.Get('EndsAt');
    }
    set EndsAt(value: Date) {
        this.Set('EndsAt', value);
    }

    /**
    * * Field Name: Format
    * * Display Name: Format
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Hybrid
    *   * On Site
    *   * Virtual
    * * Description: How the board meets: On Site, Virtual, or Hybrid.
    */
    get Format(): 'Hybrid' | 'On Site' | 'Virtual' {
        return this.Get('Format');
    }
    set Format(value: 'Hybrid' | 'On Site' | 'Virtual') {
        this.Set('Format', value);
    }

    /**
    * * Field Name: Location
    * * Display Name: Location
    * * SQL Data Type: nvarchar(500)
    * * Description: Where the board meets: an address, a room, or a meeting link.
    */
    get Location(): string | null {
        return this.Get('Location');
    }
    set Location(value: string | null) {
        this.Set('Location', value);
    }

    /**
    * * Field Name: Agenda
    * * Display Name: Agenda
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional agenda for the session.
    */
    get Agenda(): string | null {
        return this.Get('Agenda');
    }
    set Agenda(value: string | null) {
        this.Set('Agenda', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Scheduled
    * * Value List Type: List
    * * Possible Values 
    *   * Cancelled
    *   * Completed
    *   * Scheduled
    * * Description: Where the session stands: Scheduled, Completed, or Cancelled.
    */
    get Status(): 'Cancelled' | 'Completed' | 'Scheduled' {
        return this.Get('Status');
    }
    set Status(value: 'Cancelled' | 'Completed' | 'Scheduled') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    * * Description: When the session was marked Completed.
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: MeetingID
    * * Display Name: Meeting
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Meetings (vwMeetings.ID)
    * * Description: Canonical BizApps Tasks meeting scheduled for this oral board session, when one exists.
    */
    get MeetingID(): string | null {
        return this.Get('MeetingID');
    }
    set MeetingID(value: string | null) {
        this.Set('MeetingID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewTeam
    * * Display Name: Review Team Details
    * * SQL Data Type: nvarchar(200)
    */
    get ReviewTeam(): string | null {
        return this.Get('ReviewTeam');
    }

    /**
    * * Field Name: __mj_Latitude
    * * Display Name: Mj Latitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Latitude(): number | null {
        return this.Get('__mj_Latitude');
    }

    /**
    * * Field Name: __mj_Longitude
    * * Display Name: Mj Longitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Longitude(): number | null {
        return this.Get('__mj_Longitude');
    }
}


/**
 * MJ_BizApps_Credentialing: Organization Memberships - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: OrganizationMembership
 * * Base View: vwOrganizationMemberships
 * * @description A staff member's membership of an accrediting organization. It is what lets that person see and author the organization's programs.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Organization Memberships')
export class mjBizAppsCredentialingOrganizationMembershipEntity extends BaseEntity<mjBizAppsCredentialingOrganizationMembershipEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Organization Memberships record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Organization Memberships record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingOrganizationMembershipEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization the person belongs to.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: UserID
    * * Display Name: User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who is a staff member of the organization.
    */
    get UserID(): string {
        return this.Get('UserID');
    }
    set UserID(value: string) {
        this.Set('UserID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }

    /**
    * * Field Name: User
    * * Display Name: User
    * * SQL Data Type: nvarchar(100)
    */
    get User(): string | null {
        return this.Get('User');
    }
}


/**
 * MJ_BizApps_Credentialing: Organization Reviewers - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: OrganizationReviewer
 * * Base View: vwOrganizationReviewers
 * * @description A peer reviewer registered with an accrediting organization for assignment to applications.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Organization Reviewers')
export class mjBizAppsCredentialingOrganizationReviewerEntity extends BaseEntity<mjBizAppsCredentialingOrganizationReviewerEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Organization Reviewers record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Organization Reviewers record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingOrganizationReviewerEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization this reviewer may be assigned for.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: UserID
    * * Display Name: User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The MemberJunction user account of the reviewer.
    */
    get UserID(): string {
        return this.Get('UserID');
    }
    set UserID(value: string) {
        this.Set('UserID', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this reviewer is active and eligible for new assignments.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: InvitedByUserID
    * * Display Name: Invited By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who invited or registered this reviewer.
    */
    get InvitedByUserID(): string {
        return this.Get('InvitedByUserID');
    }
    set InvitedByUserID(value: string) {
        this.Set('InvitedByUserID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization Name
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }

    /**
    * * Field Name: User
    * * Display Name: User Name
    * * SQL Data Type: nvarchar(100)
    */
    get User(): string | null {
        return this.Get('User');
    }

    /**
    * * Field Name: InvitedByUser
    * * Display Name: Invited By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get InvitedByUser(): string | null {
        return this.Get('InvitedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Organization Signatories - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: OrganizationSignatory
 * * Base View: vwOrganizationSignatories
 * * @description An authorized executive signatory named for an accrediting organization.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Organization Signatories')
export class mjBizAppsCredentialingOrganizationSignatoryEntity extends BaseEntity<mjBizAppsCredentialingOrganizationSignatoryEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Organization Signatories record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Organization Signatories record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingOrganizationSignatoryEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization this signatory signs decisions for.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: UserID
    * * Display Name: User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The MemberJunction user account authorized to sign.
    */
    get UserID(): string {
        return this.Get('UserID');
    }
    set UserID(value: string) {
        this.Set('UserID', value);
    }

    /**
    * * Field Name: Title
    * * Display Name: Title
    * * SQL Data Type: nvarchar(255)
    * * Description: Official title printed under the signatory's name on decision letters.
    */
    get Title(): string {
        return this.Get('Title');
    }
    set Title(value: string) {
        this.Set('Title', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this signatory is currently active and permitted to sign decisions.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization Name
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }

    /**
    * * Field Name: User
    * * Display Name: User Name
    * * SQL Data Type: nvarchar(100)
    */
    get User(): string | null {
        return this.Get('User');
    }
}


/**
 * MJ_BizApps_Credentialing: Organization Templates - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: OrganizationTemplate
 * * Base View: vwOrganizationTemplates
 * * @description An organization-editable text template for decision letters or certificates.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Organization Templates')
export class mjBizAppsCredentialingOrganizationTemplateEntity extends BaseEntity<mjBizAppsCredentialingOrganizationTemplateEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Organization Templates record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Organization Templates record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingOrganizationTemplateEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization that owns this template.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: Kind
    * * Display Name: Kind
    * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Certificate
    *   * Decision Letter
    * * Description: Whether this template renders decision letters or credential certificates.
    */
    get Kind(): 'Certificate' | 'Decision Letter' {
        return this.Get('Kind');
    }
    set Kind(value: 'Certificate' | 'Decision Letter') {
        this.Set('Kind', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Template Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Plain-text template body with named placeholders.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization Name
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }
}


/**
 * MJ_BizApps_Credentialing: Panel Votes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: PanelVote
 * * Base View: vwPanelVotes
 * * @description A panel vote opened through a registered BasePanelVoteProvider when an application enters Committee.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Panel Votes')
export class mjBizAppsCredentialingPanelVoteEntity extends BaseEntity<mjBizAppsCredentialingPanelVoteEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Panel Votes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Panel Votes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingPanelVoteEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the panel vote record.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application being decided by this panel vote.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The credentialing subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ProviderName
    * * Display Name: Provider Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Name of the registered BasePanelVoteProvider that opened the external election.
    */
    get ProviderName(): string {
        return this.Get('ProviderName');
    }
    set ProviderName(value: string) {
        this.Set('ProviderName', value);
    }

    /**
    * * Field Name: ExternalElectionID
    * * Display Name: External Election ID
    * * SQL Data Type: nvarchar(100)
    * * Description: Identifier of the external election returned by the panel vote provider.
    */
    get ExternalElectionID(): string {
        return this.Get('ExternalElectionID');
    }
    set ExternalElectionID(value: string) {
        this.Set('ExternalElectionID', value);
    }

    /**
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
    * * Description: Current status of the panel vote: Open, Passed, Failed, Tied, or Void.
    */
    get Status(): 'Failed' | 'Open' | 'Passed' | 'Tied' | 'Void' {
        return this.Get('Status');
    }
    set Status(value: 'Failed' | 'Open' | 'Passed' | 'Tied' | 'Void') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: OpenedAt
    * * Display Name: Opened At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: Timestamp when the panel vote was opened.
    */
    get OpenedAt(): Date {
        return this.Get('OpenedAt');
    }
    set OpenedAt(value: Date) {
        this.Set('OpenedAt', value);
    }

    /**
    * * Field Name: RecordedAt
    * * Display Name: Recorded At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the panel vote result or voiding was recorded, or NULL while Open.
    */
    get RecordedAt(): Date | null {
        return this.Get('RecordedAt');
    }
    set RecordedAt(value: Date | null) {
        this.Set('RecordedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }
}


/**
 * MJ_BizApps_Credentialing: Program Outcomes - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ProgramOutcome
 * * Base View: vwProgramOutcomes
 * * @description A program-specific decision outcome vocabulary entry mapping display label to disposition and credential standing.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Program Outcomes')
export class mjBizAppsCredentialingProgramOutcomeEntity extends BaseEntity<mjBizAppsCredentialingProgramOutcomeEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Program Outcomes record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Program Outcomes record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingProgramOutcomeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Program Outcomes entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: Standing can only be set when the disposition is Approved
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateStandingRequiresApprovedDisposition(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Standing can only be set when the disposition is Approved
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateStandingRequiresApprovedDisposition(result: ValidationResult) {
    	if (this.Standing != null && this.Disposition !== "Approved") {
    		result.Errors.push(new ValidationErrorInfo(
    			"Standing",
    			"Standing can only be set when Disposition is Approved.",
    			this.Standing,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the program outcome.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramID
    * * Display Name: Program
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
    * * Description: The program that defines this outcome option.
    */
    get ProgramID(): string {
        return this.Get('ProgramID');
    }
    set ProgramID(value: string) {
        this.Set('ProgramID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(50)
    * * Description: Stable program-unique outcome code.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Label
    * * Display Name: Label
    * * SQL Data Type: nvarchar(100)
    * * Description: Human-readable label shown to staff, committees, and applicants.
    */
    get Label(): string {
        return this.Get('Label');
    }
    set Label(value: string) {
        this.Set('Label', value);
    }

    /**
    * * Field Name: Disposition
    * * Display Name: Disposition
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Approved
    *   * Deferred
    *   * Denied
    * * Description: Underlying decision disposition: Approved, Deferred, or Denied.
    */
    get Disposition(): 'Approved' | 'Deferred' | 'Denied' {
        return this.Get('Disposition');
    }
    set Disposition(value: 'Approved' | 'Deferred' | 'Denied') {
        this.Set('Disposition', value);
    }

    /**
    * * Field Name: Standing
    * * Display Name: Standing
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Conditional
    *   * Full
    *   * Probation
    * * Description: Credential standing conferred when Approved (Full, Conditional, or Probation), or NULL.
    */
    get Standing(): 'Conditional' | 'Full' | 'Probation' | null {
        return this.Get('Standing');
    }
    set Standing(value: 'Conditional' | 'Full' | 'Probation' | null) {
        this.Set('Standing', value);
    }

    /**
    * * Field Name: RequiresConditions
    * * Display Name: Requires Conditions
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether a decision using this outcome must specify at least one condition before leaving Draft.
    */
    get RequiresConditions(): boolean {
        return this.Get('RequiresConditions');
    }
    set RequiresConditions(value: boolean) {
        this.Set('RequiresConditions', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Display ordering within the program's outcome list.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this outcome option is active for new decisions.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Program
    * * Display Name: Program Name
    * * SQL Data Type: nvarchar(255)
    */
    get Program(): string | null {
        return this.Get('Program');
    }
}


/**
 * MJ_BizApps_Credentialing: Program Version Hooks - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ProgramVersionHook
 * * Base View: vwProgramVersionHooks
 * * @description An automation hook bound to a stage boundary or lifecycle event on a program version.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Program Version Hooks')
export class mjBizAppsCredentialingProgramVersionHookEntity extends BaseEntity<mjBizAppsCredentialingProgramVersionHookEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Program Version Hooks record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Program Version Hooks record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingProgramVersionHookEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Program Version Hooks entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * TimeoutHours: Timeout hours must be at least 1 when specified.
    * * Table-Level: Blocking hooks are only allowed when the hook point is set to 'Gate', ensuring that non-gate hooks do not block execution.
    * * Table-Level: StageCode is required when HookPoint is Gate or On Enter, and must be empty for all other HookPoint values
    * * Table-Level: When TargetKind is 'Action', an ActionID must be specified and AgentID must be empty; when TargetKind is 'Agent', an AgentID must be specified and ActionID must be empty.
    * * Table-Level: When HookPoint is set to 'Gate', TimeoutHours must be specified to ensure the gate has a defined timeout
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateTimeoutHoursMinimum(result);
        this.ValidateIsBlockingComparedToHookPoint(result);
        this.ValidateStageCodeForHookPoint(result);
        this.ValidateTargetKindAndTargetIDs(result);
        this.ValidateTimeoutHoursForGateHookPoint(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Timeout hours must be at least 1 when specified.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateTimeoutHoursMinimum(result: ValidationResult) {
    	if (this.TimeoutHours != null && this.TimeoutHours < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"TimeoutHours",
    			"Timeout hours must be at least 1 when specified.",
    			this.TimeoutHours,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Blocking hooks are only allowed when the hook point is set to 'Gate', ensuring that non-gate hooks do not block execution.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateIsBlockingComparedToHookPoint(result: ValidationResult) {
    	if (this.IsBlocking && this.HookPoint !== 'Gate') {
    		result.Errors.push(new ValidationErrorInfo(
    			"IsBlocking",
    			"Blocking is only allowed when HookPoint is set to 'Gate'.",
    			this.IsBlocking,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * StageCode is required when HookPoint is Gate or On Enter, and must be empty for all other HookPoint values
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateStageCodeForHookPoint(result: ValidationResult) {
    	const isStageHookPoint = this.HookPoint === "Gate" || this.HookPoint === "On Enter";
    	if (isStageHookPoint && this.StageCode == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"StageCode",
    			"StageCode is required when HookPoint is Gate or On Enter.",
    			this.StageCode,
    			ValidationErrorType.Failure
    		));
    	}
    	else if (!isStageHookPoint && this.StageCode != null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"StageCode",
    			"StageCode must be empty unless HookPoint is Gate or On Enter.",
    			this.StageCode,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * When TargetKind is 'Action', an ActionID must be specified and AgentID must be empty; when TargetKind is 'Agent', an AgentID must be specified and ActionID must be empty.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateTargetKindAndTargetIDs(result: ValidationResult) {
    	if (this.TargetKind === 'Action') {
    		if (this.ActionID == null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"ActionID",
    				"ActionID is required when TargetKind is 'Action'.",
    				this.ActionID,
    				ValidationErrorType.Failure
    			));
    		}
    		if (this.AgentID != null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"AgentID",
    				"AgentID must be empty when TargetKind is 'Action'.",
    				this.AgentID,
    				ValidationErrorType.Failure
    			));
    		}
    	} else if (this.TargetKind === 'Agent') {
    		if (this.AgentID == null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"AgentID",
    				"AgentID is required when TargetKind is 'Agent'.",
    				this.AgentID,
    				ValidationErrorType.Failure
    			));
    		}
    		if (this.ActionID != null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"ActionID",
    				"ActionID must be empty when TargetKind is 'Agent'.",
    				this.ActionID,
    				ValidationErrorType.Failure
    			));
    		}
    	} else {
    		result.Errors.push(new ValidationErrorInfo(
    			"TargetKind",
    			"TargetKind must be either 'Action' or 'Agent'.",
    			this.TargetKind,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * When HookPoint is set to 'Gate', TimeoutHours must be specified to ensure the gate has a defined timeout
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateTimeoutHoursForGateHookPoint(result: ValidationResult) {
    	if (this.HookPoint === 'Gate' && this.TimeoutHours == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"TimeoutHours",
    			"TimeoutHours is required when HookPoint is set to 'Gate'.",
    			this.TimeoutHours,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the program version hook.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version that owns this hook binding.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Human-readable name of the hook shown on checks and automation settings.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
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
    * * Description: Application stage at which On Enter and Gate hooks fire; NULL for non-stage hook points.
    */
    get StageCode(): 'Committee' | 'Executive Sign-Off' | 'In Review' | 'Response to Report' | 'Screening' | 'Site Visit' | 'Submitted' | 'Team Report' | null {
        return this.Get('StageCode');
    }
    set StageCode(value: 'Committee' | 'Executive Sign-Off' | 'In Review' | 'Response to Report' | 'Screening' | 'Site Visit' | 'Submitted' | 'Team Report' | null) {
        this.Set('StageCode', value);
    }

    /**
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
    * * Description: Lifecycle boundary at which the hook executes: On Enter, Gate, On Signed, On Issued, or On Cycle Opened.
    */
    get HookPoint(): 'Gate' | 'On Cycle Opened' | 'On Enter' | 'On Issued' | 'On Signed' {
        return this.Get('HookPoint');
    }
    set HookPoint(value: 'Gate' | 'On Cycle Opened' | 'On Enter' | 'On Issued' | 'On Signed') {
        this.Set('HookPoint', value);
    }

    /**
    * * Field Name: TargetKind
    * * Display Name: Target Kind
    * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * Action
    *   * Agent
    * * Description: Whether the hook invokes a MemberJunction Action or AIAgent.
    */
    get TargetKind(): 'Action' | 'Agent' {
        return this.Get('TargetKind');
    }
    set TargetKind(value: 'Action' | 'Agent') {
        this.Set('TargetKind', value);
    }

    /**
    * * Field Name: ActionID
    * * Display Name: Action
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Actions (vwActions.ID)
    * * Description: MemberJunction Action invoked when TargetKind is Action; NULL otherwise.
    */
    get ActionID(): string | null {
        return this.Get('ActionID');
    }
    set ActionID(value: string | null) {
        this.Set('ActionID', value);
    }

    /**
    * * Field Name: AgentID
    * * Display Name: Agent
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Agents (vwAIAgents.ID)
    * * Description: MemberJunction AI Agent invoked when TargetKind is Agent; NULL otherwise.
    */
    get AgentID(): string | null {
        return this.Get('AgentID');
    }
    set AgentID(value: string | null) {
        this.Set('AgentID', value);
    }

    /**
    * * Field Name: IsBlocking
    * * Display Name: Is Blocking
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this Gate hook must pass (or be overridden) before leaving its stage.
    */
    get IsBlocking(): boolean {
        return this.Get('IsBlocking');
    }
    set IsBlocking(value: boolean) {
        this.Set('IsBlocking', value);
    }

    /**
    * * Field Name: TimeoutHours
    * * Display Name: Timeout Hours
    * * SQL Data Type: int
    * * Description: Maximum hours before the hook target times out; required for Gate hooks.
    */
    get TimeoutHours(): number | null {
        return this.Get('TimeoutHours');
    }
    set TimeoutHours(value: number | null) {
        this.Set('TimeoutHours', value);
    }

    /**
    * * Field Name: OnFailure
    * * Display Name: On Failure
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Hold
    * * Value List Type: List
    * * Possible Values 
    *   * Fail
    *   * Hold
    *   * Pass With Flag
    * * Description: Check outcome recorded when the hook fails or times out: Hold, Pass With Flag, or Fail.
    */
    get OnFailure(): 'Fail' | 'Hold' | 'Pass With Flag' {
        return this.Get('OnFailure');
    }
    set OnFailure(value: 'Fail' | 'Hold' | 'Pass With Flag') {
        this.Set('OnFailure', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Display and firing order among hooks on the same version.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }

    /**
    * * Field Name: Action
    * * Display Name: Action Name
    * * SQL Data Type: nvarchar(425)
    */
    get Action(): string | null {
        return this.Get('Action');
    }

    /**
    * * Field Name: Agent
    * * Display Name: Agent Name
    * * SQL Data Type: nvarchar(255)
    */
    get Agent(): string | null {
        return this.Get('Agent');
    }
}


/**
 * MJ_BizApps_Credentialing: Program Version Stages - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ProgramVersionStage
 * * Base View: vwProgramVersionStages
 * * @description An optional workflow stage enabled by a program version's stage plan.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Program Version Stages')
export class mjBizAppsCredentialingProgramVersionStageEntity extends BaseEntity<mjBizAppsCredentialingProgramVersionStageEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Program Version Stages record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Program Version Stages record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingProgramVersionStageEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Program Version Stages entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * WindowDays: Window days must be at least 1 when specified
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateWindowDaysMinimum(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Window days must be at least 1 when specified
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateWindowDaysMinimum(result: ValidationResult) {
    	if (this.WindowDays != null && this.WindowDays < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"WindowDays",
    			"Window days must be at least 1.",
    			this.WindowDays,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the program version stage record.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version whose stage plan enables this optional stage.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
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
    * * Description: Catalogue code of the enabled optional stage.
    */
    get StageCode(): 'Executive Sign-Off' | 'Response to Report' | 'Screening' | 'Site Visit' | 'Team Report' {
        return this.Get('StageCode');
    }
    set StageCode(value: 'Executive Sign-Off' | 'Response to Report' | 'Screening' | 'Site Visit' | 'Team Report') {
        this.Set('StageCode', value);
    }

    /**
    * * Field Name: WindowDays
    * * Display Name: Window Days
    * * SQL Data Type: int
    * * Description: Optional window in days for the stage, such as the applicant response window for Response to Report.
    */
    get WindowDays(): number | null {
        return this.Get('WindowDays');
    }
    set WindowDays(value: number | null) {
        this.Set('WindowDays', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }
}


/**
 * MJ_BizApps_Credentialing: Program Versions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ProgramVersion
 * * Base View: vwProgramVersions
 * * @description One edition of a program's standards and review settings. Applications are bound to the version that was active when they started.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Program Versions')
export class mjBizAppsCredentialingProgramVersionEntity extends BaseEntity<mjBizAppsCredentialingProgramVersionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Program Versions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Program Versions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingProgramVersionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Program Versions entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * CredentialTermMonths: Credential term in months must be at least 1 to ensure a valid credential duration.
    * * MinimumAgreeRate: Minimum agree rate must be between 0 and 1 (inclusive) to represent a valid proportion.
    * * MinimumObservations: Minimum observations must be at least 1 to ensure a valid observation threshold
    * * MinimumReplayFloor: Minimum replay floor must be between 0 and 1.
    * * MinimumReviewers: Minimum reviewers must be at least 1
    * * PassiveApprovalWindowDays: Passive approval window days must be at least 1 to ensure a valid approval timeframe
    * * PeerReviewerCount: Peer reviewer count must be zero or greater to ensure a valid non-negative number of reviewers.
    * * RenewalLeadDays: Renewal lead days must be at least 1
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateCredentialTermMonthsMinimum(result);
        this.ValidateMinimumAgreeRateRange(result);
        this.ValidateMinimumObservationsMinimum(result);
        this.ValidateMinimumReplayFloorRange(result);
        this.ValidateMinimumReviewersAtLeastOne(result);
        this.ValidatePassiveApprovalWindowDaysMinimum(result);
        this.ValidatePeerReviewerCountNonNegative(result);
        this.ValidateRenewalLeadDaysMinimum(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Credential term in months must be at least 1 to ensure a valid credential duration.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateCredentialTermMonthsMinimum(result: ValidationResult) {
    	if (this.CredentialTermMonths < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"CredentialTermMonths",
    			"Credential term months must be at least 1.",
    			this.CredentialTermMonths,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Minimum agree rate must be between 0 and 1 (inclusive) to represent a valid proportion.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateMinimumAgreeRateRange(result: ValidationResult) {
    	if (this.MinimumAgreeRate < 0 || this.MinimumAgreeRate > 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"MinimumAgreeRate",
    			"Minimum agree rate must be between 0 and 1.",
    			this.MinimumAgreeRate,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Minimum observations must be at least 1 to ensure a valid observation threshold
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateMinimumObservationsMinimum(result: ValidationResult) {
    	if (this.MinimumObservations < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"MinimumObservations",
    			"Minimum observations must be at least 1.",
    			this.MinimumObservations,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Minimum replay floor must be between 0 and 1.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateMinimumReplayFloorRange(result: ValidationResult) {
    	if (this.MinimumReplayFloor < 0 || this.MinimumReplayFloor > 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"MinimumReplayFloor",
    			"Minimum replay floor must be between 0 and 1.",
    			this.MinimumReplayFloor,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Minimum reviewers must be at least 1
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateMinimumReviewersAtLeastOne(result: ValidationResult) {
    	if (this.MinimumReviewers < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"MinimumReviewers",
    			"Minimum reviewers must be at least 1.",
    			this.MinimumReviewers,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Passive approval window days must be at least 1 to ensure a valid approval timeframe
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidatePassiveApprovalWindowDaysMinimum(result: ValidationResult) {
    	if (this.PassiveApprovalWindowDays < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"PassiveApprovalWindowDays",
    			"Passive approval window days must be at least 1.",
    			this.PassiveApprovalWindowDays,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Peer reviewer count must be zero or greater to ensure a valid non-negative number of reviewers.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidatePeerReviewerCountNonNegative(result: ValidationResult) {
    	if (this.PeerReviewerCount < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"PeerReviewerCount",
    			"Peer reviewer count must be zero or greater.",
    			this.PeerReviewerCount,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Renewal lead days must be at least 1
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateRenewalLeadDaysMinimum(result: ValidationResult) {
    	if (this.RenewalLeadDays < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"RenewalLeadDays",
    			"Renewal lead days must be at least 1.",
    			this.RenewalLeadDays,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramID
    * * Display Name: Program ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Programs (vwPrograms.ID)
    * * Description: The program this version belongs to.
    */
    get ProgramID(): string {
        return this.Get('ProgramID');
    }
    set ProgramID(value: string) {
        this.Set('ProgramID', value);
    }

    /**
    * * Field Name: Label
    * * Display Name: Label
    * * SQL Data Type: nvarchar(50)
    * * Description: The name of the version, for example "2027", unique within its program.
    */
    get Label(): string {
        return this.Get('Label');
    }
    set Label(value: string) {
        this.Set('Label', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Draft
    *   * Retired
    * * Description: Where the version is in its life. A Draft can be edited, an Active version is frozen and accepts applications, a Retired version accepts none.
    */
    get Status(): 'Active' | 'Draft' | 'Retired' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Draft' | 'Retired') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ActivatedAt
    * * Display Name: Activated At
    * * SQL Data Type: datetimeoffset
    * * Description: When the version was activated.
    */
    get ActivatedAt(): Date | null {
        return this.Get('ActivatedAt');
    }
    set ActivatedAt(value: Date | null) {
        this.Set('ActivatedAt', value);
    }

    /**
    * * Field Name: RetiredAt
    * * Display Name: Retired At
    * * SQL Data Type: datetimeoffset
    * * Description: When the version was retired.
    */
    get RetiredAt(): Date | null {
        return this.Get('RetiredAt');
    }
    set RetiredAt(value: Date | null) {
        this.Set('RetiredAt', value);
    }

    /**
    * * Field Name: ClonedFromVersionID
    * * Display Name: Cloned From Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The version this one was copied from, when it was started with "Edit in draft".
    */
    get ClonedFromVersionID(): string | null {
        return this.Get('ClonedFromVersionID');
    }
    set ClonedFromVersionID(value: string | null) {
        this.Set('ClonedFromVersionID', value);
    }

    /**
    * * Field Name: CommitteeID
    * * Display Name: Committee ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: Committees: Committees (vwCommittees.ID)
    * * Description: The committee that decides applications to this version. Required before the version can be activated.
    */
    get CommitteeID(): string | null {
        return this.Get('CommitteeID');
    }
    set CommitteeID(value: string | null) {
        this.Set('CommitteeID', value);
    }

    /**
    * * Field Name: PeerReviewerCount
    * * Display Name: Peer Reviewer Count
    * * SQL Data Type: int
    * * Default Value: 2
    * * Description: How many peer reviewers are assigned to each application. Fixed once the version is active.
    */
    get PeerReviewerCount(): number {
        return this.Get('PeerReviewerCount');
    }
    set PeerReviewerCount(value: number) {
        this.Set('PeerReviewerCount', value);
    }

    /**
    * * Field Name: PassiveApprovalWindowDays
    * * Display Name: Passive Approval Window Days
    * * SQL Data Type: int
    * * Default Value: 14
    * * Description: How many days committee members have to object before a recommendation stands. Fixed once the version is active.
    */
    get PassiveApprovalWindowDays(): number {
        return this.Get('PassiveApprovalWindowDays');
    }
    set PassiveApprovalWindowDays(value: number) {
        this.Set('PassiveApprovalWindowDays', value);
    }

    /**
    * * Field Name: RequiresScreening
    * * Display Name: Requires Screening
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether staff screen an application for completeness before review begins. Fixed once the version is active.
    */
    get RequiresScreening(): boolean {
        return this.Get('RequiresScreening');
    }
    set RequiresScreening(value: boolean) {
        this.Set('RequiresScreening', value);
    }

    /**
    * * Field Name: RequiresExecutiveApproval
    * * Display Name: Requires Executive Approval
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether an executive must approve the decision before it is issued. Fixed once the version is active.
    */
    get RequiresExecutiveApproval(): boolean {
        return this.Get('RequiresExecutiveApproval');
    }
    set RequiresExecutiveApproval(value: boolean) {
        this.Set('RequiresExecutiveApproval', value);
    }

    /**
    * * Field Name: RequiresGoverningBodyAttestation
    * * Display Name: Requires Governing Body Attestation
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether the applicant's governing body must attest to the application. Fixed once the version is active.
    */
    get RequiresGoverningBodyAttestation(): boolean {
        return this.Get('RequiresGoverningBodyAttestation');
    }
    set RequiresGoverningBodyAttestation(value: boolean) {
        this.Set('RequiresGoverningBodyAttestation', value);
    }

    /**
    * * Field Name: MinimumAgreeRate
    * * Display Name: Minimum Agree Rate
    * * SQL Data Type: decimal(5, 4)
    * * Default Value: 0.9000
    * * Description: The share of reviewer reactions that must agree with AI findings before a standard may be promoted to a more automated evaluation mode, from 0 to 1. Fixed once the version is active.
    */
    get MinimumAgreeRate(): number {
        return this.Get('MinimumAgreeRate');
    }
    set MinimumAgreeRate(value: number) {
        this.Set('MinimumAgreeRate', value);
    }

    /**
    * * Field Name: MinimumObservations
    * * Display Name: Minimum Observations
    * * SQL Data Type: int
    * * Default Value: 30
    * * Description: How many reviewed findings a standard needs before it may be promoted. Fixed once the version is active.
    */
    get MinimumObservations(): number {
        return this.Get('MinimumObservations');
    }
    set MinimumObservations(value: number) {
        this.Set('MinimumObservations', value);
    }

    /**
    * * Field Name: MinimumReviewers
    * * Display Name: Minimum Reviewers
    * * SQL Data Type: int
    * * Default Value: 3
    * * Description: How many different reviewers must have reacted to a standard's findings before it may be promoted. Fixed once the version is active.
    */
    get MinimumReviewers(): number {
        return this.Get('MinimumReviewers');
    }
    set MinimumReviewers(value: number) {
        this.Set('MinimumReviewers', value);
    }

    /**
    * * Field Name: MinimumReplayFloor
    * * Display Name: Minimum Replay Floor
    * * SQL Data Type: decimal(5, 4)
    * * Default Value: 0.8500
    * * Description: The lowest agreement rate on replayed past decisions that still allows promotion, from 0 to 1. Fixed once the version is active.
    */
    get MinimumReplayFloor(): number {
        return this.Get('MinimumReplayFloor');
    }
    set MinimumReplayFloor(value: number) {
        this.Set('MinimumReplayFloor', value);
    }

    /**
    * * Field Name: AgentObservationsVisibleToReviewers
    * * Display Name: Agent Observations Visible To Reviewers
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether reviewers see AI observations. Can be changed while the version is active.
    */
    get AgentObservationsVisibleToReviewers(): boolean {
        return this.Get('AgentObservationsVisibleToReviewers');
    }
    set AgentObservationsVisibleToReviewers(value: boolean) {
        this.Set('AgentObservationsVisibleToReviewers', value);
    }

    /**
    * * Field Name: PromotionEnabled
    * * Display Name: Promotion Enabled
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether standards in this version may be promoted to more automated evaluation modes. Can be changed while the version is active.
    */
    get PromotionEnabled(): boolean {
        return this.Get('PromotionEnabled');
    }
    set PromotionEnabled(value: boolean) {
        this.Set('PromotionEnabled', value);
    }

    /**
    * * Field Name: AutoCarryForwardOnRenewal
    * * Display Name: Auto Carry Forward On Renewal
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether a renewal application starts with the answers from the previous one. Can be changed while the version is active.
    */
    get AutoCarryForwardOnRenewal(): boolean {
        return this.Get('AutoCarryForwardOnRenewal');
    }
    set AutoCarryForwardOnRenewal(value: boolean) {
        this.Set('AutoCarryForwardOnRenewal', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: CredentialTermMonths
    * * Display Name: Credential Term (Months)
    * * SQL Data Type: int
    * * Default Value: 36
    * * Description: Length of an issued credential term in months (Draft-only setting).
    */
    get CredentialTermMonths(): number {
        return this.Get('CredentialTermMonths');
    }
    set CredentialTermMonths(value: number) {
        this.Set('CredentialTermMonths', value);
    }

    /**
    * * Field Name: RenewalLeadDays
    * * Display Name: Renewal Lead Days
    * * SQL Data Type: int
    * * Default Value: 180
    * * Description: Days before expiry when the renewal cycle opens (Draft-only setting).
    */
    get RenewalLeadDays(): number {
        return this.Get('RenewalLeadDays');
    }
    set RenewalLeadDays(value: number) {
        this.Set('RenewalLeadDays', value);
    }

    /**
    * * Field Name: ExpiryReminderLeadDays
    * * Display Name: Expiry Reminder Lead Days
    * * SQL Data Type: nvarchar(100)
    * * Default Value: 90,30
    * * Description: Comma-separated list of days before expiry when reminder notifications are queued (Draft-only setting).
    */
    get ExpiryReminderLeadDays(): string {
        return this.Get('ExpiryReminderLeadDays');
    }
    set ExpiryReminderLeadDays(value: string) {
        this.Set('ExpiryReminderLeadDays', value);
    }

    /**
    * * Field Name: CommunicationMode
    * * Display Name: Communication Mode
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Staff Mediated
    * * Value List Type: List
    * * Possible Values 
    *   * Staff Mediated
    * * Description: How reviewer messages reach applicants (Draft-only setting; Staff Mediated in v1).
    */
    get CommunicationMode(): 'Staff Mediated' {
        return this.Get('CommunicationMode');
    }
    set CommunicationMode(value: 'Staff Mediated') {
        this.Set('CommunicationMode', value);
    }

    /**
    * * Field Name: DecisionMode
    * * Display Name: Decision Mode
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Passive Window
    * * Value List Type: List
    * * Possible Values 
    *   * Panel Vote
    *   * Passive Window
    * * Description: How the Committee stage reaches a decision: Passive Window or Panel Vote.
    */
    get DecisionMode(): 'Panel Vote' | 'Passive Window' {
        return this.Get('DecisionMode');
    }
    set DecisionMode(value: 'Panel Vote' | 'Passive Window') {
        this.Set('DecisionMode', value);
    }

    /**
    * * Field Name: AIPreReviewOnSubmit
    * * Display Name: AI Pre-Review On Submit
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether the built-in AI pre-review runs automatically when an application is submitted.
    */
    get AIPreReviewOnSubmit(): boolean {
        return this.Get('AIPreReviewOnSubmit');
    }
    set AIPreReviewOnSubmit(value: boolean) {
        this.Set('AIPreReviewOnSubmit', value);
    }

    /**
    * * Field Name: FollowUpRequiresCommittee
    * * Display Name: Follow-Up Requires Committee
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether follow-up applications on this version route through Committee instead of direct staff resolution.
    */
    get FollowUpRequiresCommittee(): boolean {
        return this.Get('FollowUpRequiresCommittee');
    }
    set FollowUpRequiresCommittee(value: boolean) {
        this.Set('FollowUpRequiresCommittee', value);
    }

    /**
    * * Field Name: IntakeFormID
    * * Display Name: Intake Form
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    * * Description: Optional BizApps Forms form used as the anonymous eligibility and intake entry point for this program version.
    */
    get IntakeFormID(): string | null {
        return this.Get('IntakeFormID');
    }
    set IntakeFormID(value: string | null) {
        this.Set('IntakeFormID', value);
    }

    /**
    * * Field Name: PanelVoteThreshold
    * * Display Name: Panel Vote Threshold
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Majority
    * * Value List Type: List
    * * Possible Values 
    *   * Majority
    *   * Two Thirds
    *   * Unanimous
    * * Description: Approval threshold required when DecisionMode is Panel Vote: Majority, Two Thirds, or Unanimous.
    */
    get PanelVoteThreshold(): 'Majority' | 'Two Thirds' | 'Unanimous' {
        return this.Get('PanelVoteThreshold');
    }
    set PanelVoteThreshold(value: 'Majority' | 'Two Thirds' | 'Unanimous') {
        this.Set('PanelVoteThreshold', value);
    }

    /**
    * * Field Name: Program
    * * Display Name: Program
    * * SQL Data Type: nvarchar(255)
    */
    get Program(): string | null {
        return this.Get('Program');
    }

    /**
    * * Field Name: ClonedFromVersion
    * * Display Name: Cloned From Version
    * * SQL Data Type: nvarchar(50)
    */
    get ClonedFromVersion(): string | null {
        return this.Get('ClonedFromVersion');
    }

    /**
    * * Field Name: Committee
    * * Display Name: Committee
    * * SQL Data Type: nvarchar(200)
    */
    get Committee(): string | null {
        return this.Get('Committee');
    }

    /**
    * * Field Name: IntakeForm
    * * Display Name: Intake Form Name
    * * SQL Data Type: nvarchar(255)
    */
    get IntakeForm(): string | null {
        return this.Get('IntakeForm');
    }
}


/**
 * MJ_BizApps_Credentialing: Programs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Program
 * * Base View: vwPrograms
 * * @description A credentialing program: one credential an accrediting organization offers, such as a certification or an accreditation.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Programs')
export class mjBizAppsCredentialingProgramEntity extends BaseEntity<mjBizAppsCredentialingProgramEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Programs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Programs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingProgramEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization that owns this program. It cannot be changed after the program is created.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: The name of the program, unique within its organization.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What the program recognizes and who it is for.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: ProgramType
    * * Display Name: Program Type
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Accreditation
    *   * Certification
    *   * License
    *   * Recognition
    * * Description: The kind of credential the program awards.
    */
    get ProgramType(): 'Accreditation' | 'Certification' | 'License' | 'Recognition' {
        return this.Get('ProgramType');
    }
    set ProgramType(value: 'Accreditation' | 'Certification' | 'License' | 'Recognition') {
        this.Set('ProgramType', value);
    }

    /**
    * * Field Name: SubjectType
    * * Display Name: Subject Type
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Organization
    *   * Person
    * * Description: Whether the program credentials people or organizations.
    */
    get SubjectType(): 'Organization' | 'Person' {
        return this.Get('SubjectType');
    }
    set SubjectType(value: 'Organization' | 'Person') {
        this.Set('SubjectType', value);
    }

    /**
    * * Field Name: SubjectNoun
    * * Display Name: Subject Noun
    * * SQL Data Type: nvarchar(100)
    * * Description: The word used on screen for what is credentialed, for example "facility" or "professional".
    */
    get SubjectNoun(): string {
        return this.Get('SubjectNoun');
    }
    set SubjectNoun(value: string) {
        this.Set('SubjectNoun', value);
    }

    /**
    * * Field Name: CredentialPrefix
    * * Display Name: Credential Prefix
    * * SQL Data Type: nvarchar(20)
    * * Description: The prefix of credential numbers issued by this program, unique within its organization.
    */
    get CredentialPrefix(): string {
        return this.Get('CredentialPrefix');
    }
    set CredentialPrefix(value: string) {
        this.Set('CredentialPrefix', value);
    }

    /**
    * * Field Name: HostEntityID
    * * Display Name: Host Entity ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
    * * Description: The host system entity whose records are the subjects of this program, when subjects come from the host.
    */
    get HostEntityID(): string | null {
        return this.Get('HostEntityID');
    }
    set HostEntityID(value: string | null) {
        this.Set('HostEntityID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Retired
    * * Description: Whether the program is offered. A retired program keeps its history but accepts no new applications.
    */
    get Status(): 'Active' | 'Retired' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Retired') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }

    /**
    * * Field Name: HostEntity
    * * Display Name: Host Entity
    * * SQL Data Type: nvarchar(255)
    */
    get HostEntity(): string | null {
        return this.Get('HostEntity');
    }
}


/**
 * MJ_BizApps_Credentialing: Recommendations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Recommendation
 * * Base View: vwRecommendations
 * * @description An ordered recommendation item attached to a decision and optionally traced to a review observation.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Recommendations')
export class mjBizAppsCredentialingRecommendationEntity extends BaseEntity<mjBizAppsCredentialingRecommendationEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Recommendations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Recommendations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingRecommendationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: DecisionID
    * * Display Name: Decision
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Decisions (vwDecisions.ID)
    * * Description: The decision this recommendation belongs to.
    */
    get DecisionID(): string {
        return this.Get('DecisionID');
    }
    set DecisionID(value: string) {
        this.Set('DecisionID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Applicant-facing text of the recommendation.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: SourceObservationID
    * * Display Name: Source Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: Internal review observation from which this recommendation originated, if any.
    */
    get SourceObservationID(): string | null {
        return this.Get('SourceObservationID');
    }
    set SourceObservationID(value: string | null) {
        this.Set('SourceObservationID', value);
    }

    /**
    * * Field Name: IsIncluded
    * * Display Name: Is Included
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this recommendation is included in the decision letter and applicant view.
    */
    get IsIncluded(): boolean {
        return this.Get('IsIncluded');
    }
    set IsIncluded(value: boolean) {
        this.Set('IsIncluded', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Display ordering within the decision.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Decision
    * * Display Name: Decision
    * * SQL Data Type: nvarchar(20)
    */
    get Decision(): string | null {
        return this.Get('Decision');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: SourceObservation
    * * Display Name: Source Observation
    * * SQL Data Type: nvarchar(20)
    */
    get SourceObservation(): string | null {
        return this.Get('SourceObservation');
    }
}


/**
 * MJ_BizApps_Credentialing: Report Responses - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReportResponse
 * * Base View: vwReportResponses
 * * @description An applicant's written response to a released team report.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Report Responses')
export class mjBizAppsCredentialingReportResponseEntity extends BaseEntity<mjBizAppsCredentialingReportResponseEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Report Responses record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Report Responses record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReportResponseEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the report response.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: TeamReportID
    * * Display Name: Team Report
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Team Reports (vwTeamReports.ID)
    * * Description: The released team report this response answers.
    */
    get TeamReportID(): string {
        return this.Get('TeamReportID');
    }
    set TeamReportID(value: string) {
        this.Set('TeamReportID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application the report and response belong to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Response Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Text of the applicant's response to the team report.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: SubmittedByUserID
    * * Display Name: Submitted By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Applicant user who submitted this response.
    */
    get SubmittedByUserID(): string {
        return this.Get('SubmittedByUserID');
    }
    set SubmittedByUserID(value: string) {
        this.Set('SubmittedByUserID', value);
    }

    /**
    * * Field Name: SubmittedAt
    * * Display Name: Submitted At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the response was submitted.
    */
    get SubmittedAt(): Date {
        return this.Get('SubmittedAt');
    }
    set SubmittedAt(value: Date) {
        this.Set('SubmittedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: SubmittedByUser
    * * Display Name: Submitted By User
    * * SQL Data Type: nvarchar(100)
    */
    get SubmittedByUser(): string | null {
        return this.Get('SubmittedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Response Citations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ResponseCitation
 * * Base View: vwResponseCitations
 * * @description A document citation attached to a standard response.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Response Citations')
export class mjBizAppsCredentialingResponseCitationEntity extends BaseEntity<mjBizAppsCredentialingResponseCitationEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Response Citations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Response Citations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingResponseCitationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: StandardResponseID
    * * Display Name: Standard Response ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standard Responses (vwStandardResponses.ID)
    * * Description: The standard response supported by this citation.
    */
    get StandardResponseID(): string {
        return this.Get('StandardResponseID');
    }
    set StandardResponseID(value: string) {
        this.Set('StandardResponseID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: EvidenceDocumentID
    * * Display Name: Evidence Document ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
    * * Description: The evidence document cited.
    */
    get EvidenceDocumentID(): string {
        return this.Get('EvidenceDocumentID');
    }
    set EvidenceDocumentID(value: string) {
        this.Set('EvidenceDocumentID', value);
    }

    /**
    * * Field Name: ExtractionID
    * * Display Name: Extraction ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Extractions (vwExtractions.ID)
    * * Description: The extraction that supplied this citation, when created by document reading.
    */
    get ExtractionID(): string | null {
        return this.Get('ExtractionID');
    }
    set ExtractionID(value: string | null) {
        this.Set('ExtractionID', value);
    }

    /**
    * * Field Name: SourceLabel
    * * Display Name: Source Label
    * * SQL Data Type: nvarchar(500)
    * * Description: Display label of the cited source, such as the document file name.
    */
    get SourceLabel(): string {
        return this.Get('SourceLabel');
    }
    set SourceLabel(value: string) {
        this.Set('SourceLabel', value);
    }

    /**
    * * Field Name: PageReference
    * * Display Name: Page Reference
    * * SQL Data Type: nvarchar(50)
    * * Description: Page number or label where the cited excerpt appears, when known.
    */
    get PageReference(): string | null {
        return this.Get('PageReference');
    }
    set PageReference(value: string | null) {
        this.Set('PageReference', value);
    }

    /**
    * * Field Name: Excerpt
    * * Display Name: Excerpt
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Verbatim excerpt cited from the document.
    */
    get Excerpt(): string {
        return this.Get('Excerpt');
    }
    set Excerpt(value: string) {
        this.Set('Excerpt', value);
    }

    /**
    * * Field Name: StartOffset
    * * Display Name: Start Offset
    * * SQL Data Type: int
    * * Description: Zero-based character start offset of Excerpt within ExtractedText.
    */
    get StartOffset(): number {
        return this.Get('StartOffset');
    }
    set StartOffset(value: number) {
        this.Set('StartOffset', value);
    }

    /**
    * * Field Name: EndOffset
    * * Display Name: End Offset
    * * SQL Data Type: int
    * * Description: Exclusive character end offset of Excerpt within ExtractedText.
    */
    get EndOffset(): number {
        return this.Get('EndOffset');
    }
    set EndOffset(value: number) {
        this.Set('EndOffset', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: EvidenceDocument
    * * Display Name: Evidence Document Name
    * * SQL Data Type: nvarchar(255)
    */
    get EvidenceDocument(): string | null {
        return this.Get('EvidenceDocument');
    }
}


/**
 * MJ_BizApps_Credentialing: Response Sources - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ResponseSource
 * * Base View: vwResponseSources
 * * @description An authoring-time source rule specifying where prefill or verification data for a standard comes from.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Response Sources')
export class mjBizAppsCredentialingResponseSourceEntity extends BaseEntity<mjBizAppsCredentialingResponseSourceEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Response Sources record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Response Sources record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingResponseSourceEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Response Sources entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Rank: Rank must be at least 1
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateRankMinimum(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Rank must be at least 1
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateRankMinimum(result: ValidationResult) {
    	if (this.Rank < 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Rank",
    			"Rank must be at least 1.",
    			this.Rank,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard this response source serves.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version of the standard, server-set to match Standard.ProgramVersionID.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: SourceType
    * * Display Name: Source Type
    * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Document Extraction
    *   * Host Query
    *   * Prior Response
    * * Description: Kind of source used to prefill or verify the standard.
    */
    get SourceType(): 'Document Extraction' | 'Host Query' | 'Prior Response' {
        return this.Get('SourceType');
    }
    set SourceType(value: 'Document Extraction' | 'Host Query' | 'Prior Response') {
        this.Set('SourceType', value);
    }

    /**
    * * Field Name: DocumentRequirementID
    * * Display Name: Document Requirement ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Document Requirements (vwDocumentRequirements.ID)
    * * Description: The document requirement read when SourceType is Document Extraction. Must belong to the same version.
    */
    get DocumentRequirementID(): string | null {
        return this.Get('DocumentRequirementID');
    }
    set DocumentRequirementID(value: string | null) {
        this.Set('DocumentRequirementID', value);
    }

    /**
    * * Field Name: Mode
    * * Display Name: Mode
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Prefill Only
    * * Value List Type: List
    * * Possible Values 
    *   * Both
    *   * Prefill Only
    *   * Verify Only
    * * Description: Whether this source is used for prefill, verification, or both.
    */
    get Mode(): 'Both' | 'Prefill Only' | 'Verify Only' {
        return this.Get('Mode');
    }
    set Mode(value: 'Both' | 'Prefill Only' | 'Verify Only') {
        this.Set('Mode', value);
    }

    /**
    * * Field Name: Rank
    * * Display Name: Rank
    * * SQL Data Type: int
    * * Description: Priority rank of this source among sources for the same standard, starting at 1.
    */
    get Rank(): number {
        return this.Get('Rank');
    }
    set Rank(value: number) {
        this.Set('Rank', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Declaration order of this source, used as tie-break within the same rank.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Proposed
    *   * Retired
    * * Description: Lifecycle status of this response source or data binding: Proposed, Active or Retired.
    */
    get Status(): 'Active' | 'Proposed' | 'Retired' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Proposed' | 'Retired') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: QueryID
    * * Display Name: Query
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Queries (vwQueries.ID)
    * * Description: The saved platform query evaluated when SourceType is Host Query.
    */
    get QueryID(): string | null {
        return this.Get('QueryID');
    }
    set QueryID(value: string | null) {
        this.Set('QueryID', value);
    }

    /**
    * * Field Name: ResultField
    * * Display Name: Result Field
    * * SQL Data Type: nvarchar(128)
    * * Description: Column name read from the first row returned by the host query.
    */
    get ResultField(): string | null {
        return this.Get('ResultField');
    }
    set ResultField(value: string | null) {
        this.Set('ResultField', value);
    }

    /**
    * * Field Name: PartyParameter
    * * Display Name: Party Parameter
    * * SQL Data Type: nvarchar(128)
    * * Description: Query parameter name receiving the subject's PartyRecordID.
    */
    get PartyParameter(): string | null {
        return this.Get('PartyParameter');
    }
    set PartyParameter(value: string | null) {
        this.Set('PartyParameter', value);
    }

    /**
    * * Field Name: LastDryRunAt
    * * Display Name: Last Dry Run At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this binding was most recently dry-run.
    */
    get LastDryRunAt(): Date | null {
        return this.Get('LastDryRunAt');
    }
    set LastDryRunAt(value: Date | null) {
        this.Set('LastDryRunAt', value);
    }

    /**
    * * Field Name: LastDryRunOutcome
    * * Display Name: Last Dry Run Outcome
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Nothing Found
    *   * Value Found
    * * Description: Outcome recorded by the most recent dry run.
    */
    get LastDryRunOutcome(): 'Failed' | 'Nothing Found' | 'Value Found' | null {
        return this.Get('LastDryRunOutcome');
    }
    set LastDryRunOutcome(value: 'Failed' | 'Nothing Found' | 'Value Found' | null) {
        this.Set('LastDryRunOutcome', value);
    }

    /**
    * * Field Name: LastDryRunNote
    * * Display Name: Last Dry Run Note
    * * SQL Data Type: nvarchar(500)
    * * Description: Diagnostic note recorded by the most recent dry run.
    */
    get LastDryRunNote(): string | null {
        return this.Get('LastDryRunNote');
    }
    set LastDryRunNote(value: string | null) {
        this.Set('LastDryRunNote', value);
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }

    /**
    * * Field Name: DocumentRequirement
    * * Display Name: Document Requirement
    * * SQL Data Type: nvarchar(255)
    */
    get DocumentRequirement(): string | null {
        return this.Get('DocumentRequirement');
    }

    /**
    * * Field Name: Query
    * * Display Name: Query Definition
    * * SQL Data Type: nvarchar(255)
    */
    get Query(): string | null {
        return this.Get('Query');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Assignment Sections - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewAssignmentSection
 * * Base View: vwReviewAssignmentSections
 * * @description A program section included in the scope of a review assignment.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Assignment Sections')
export class mjBizAppsCredentialingReviewAssignmentSectionEntity extends BaseEntity<mjBizAppsCredentialingReviewAssignmentSectionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Assignment Sections record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Assignment Sections record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewAssignmentSectionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ReviewAssignmentID
    * * Display Name: Review Assignment
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Assignments (vwReviewAssignments.ID)
    * * Description: The review assignment this section scope belongs to.
    */
    get ReviewAssignmentID(): string {
        return this.Get('ReviewAssignmentID');
    }
    set ReviewAssignmentID(value: string) {
        this.Set('ReviewAssignmentID', value);
    }

    /**
    * * Field Name: SectionID
    * * Display Name: Section
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Sections (vwSections.ID)
    * * Description: The program version section assigned to the reviewer.
    */
    get SectionID(): string {
        return this.Get('SectionID');
    }
    set SectionID(value: string) {
        this.Set('SectionID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Section
    * * Display Name: Section Name
    * * SQL Data Type: nvarchar(255)
    */
    get Section(): string | null {
        return this.Get('Section');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Assignments - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewAssignment
 * * Base View: vwReviewAssignments
 * * @description Assignment of a peer reviewer to an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Assignments')
export class mjBizAppsCredentialingReviewAssignmentEntity extends BaseEntity<mjBizAppsCredentialingReviewAssignmentEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Assignments record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Assignments record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewAssignmentEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application being reviewed.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewerUserID
    * * Display Name: Reviewer User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user assigned to review this application.
    */
    get ReviewerUserID(): string {
        return this.Get('ReviewerUserID');
    }
    set ReviewerUserID(value: string) {
        this.Set('ReviewerUserID', value);
    }

    /**
    * * Field Name: DueAt
    * * Display Name: Due At
    * * SQL Data Type: datetimeoffset
    * * Description: Optional target due date for completing this review.
    */
    get DueAt(): Date | null {
        return this.Get('DueAt');
    }
    set DueAt(value: Date | null) {
        this.Set('DueAt', value);
    }

    /**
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
    * * Description: Current state of the reviewer's assignment.
    */
    get Status(): 'Assigned' | 'Complete' | 'In Progress' | 'Withdrawn' {
        return this.Get('Status');
    }
    set Status(value: 'Assigned' | 'Complete' | 'In Progress' | 'Withdrawn') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ConflictAttestedAt
    * * Display Name: Conflict Attested At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the reviewer attested to having no conflict of interest with the subject.
    */
    get ConflictAttestedAt(): Date | null {
        return this.Get('ConflictAttestedAt');
    }
    set ConflictAttestedAt(value: Date | null) {
        this.Set('ConflictAttestedAt', value);
    }

    /**
    * * Field Name: LastVisitedAt
    * * Display Name: Last Visited At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the reviewer last opened the review workspace for this application.
    */
    get LastVisitedAt(): Date | null {
        return this.Get('LastVisitedAt');
    }
    set LastVisitedAt(value: Date | null) {
        this.Set('LastVisitedAt', value);
    }

    /**
    * * Field Name: AssignedByUserID
    * * Display Name: Assigned By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who created this assignment.
    */
    get AssignedByUserID(): string {
        return this.Get('AssignedByUserID');
    }
    set AssignedByUserID(value: string) {
        this.Set('AssignedByUserID', value);
    }

    /**
    * * Field Name: ReviewerNumber
    * * Display Name: Reviewer Number
    * * SQL Data Type: int
    * * Description: Per-application sequential reviewer label number (e.g., Reviewer 2).
    */
    get ReviewerNumber(): number {
        return this.Get('ReviewerNumber');
    }
    set ReviewerNumber(value: number) {
        this.Set('ReviewerNumber', value);
    }

    /**
    * * Field Name: ReviewTeamID
    * * Display Name: Review Team
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
    * * Description: Optional review team this assignment belongs to.
    */
    get ReviewTeamID(): string | null {
        return this.Get('ReviewTeamID');
    }
    set ReviewTeamID(value: string | null) {
        this.Set('ReviewTeamID', value);
    }

    /**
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
    * * Description: Reviewer role within a team: Chair, Member, Observer, or Trainee.
    */
    get Role(): 'Chair' | 'Member' | 'Observer' | 'Trainee' {
        return this.Get('Role');
    }
    set Role(value: 'Chair' | 'Member' | 'Observer' | 'Trainee') {
        this.Set('Role', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewerUser
    * * Display Name: Reviewer Name
    * * SQL Data Type: nvarchar(100)
    */
    get ReviewerUser(): string | null {
        return this.Get('ReviewerUser');
    }

    /**
    * * Field Name: AssignedByUser
    * * Display Name: Assigned By Name
    * * SQL Data Type: nvarchar(100)
    */
    get AssignedByUser(): string | null {
        return this.Get('AssignedByUser');
    }

    /**
    * * Field Name: ReviewTeam
    * * Display Name: Review Team Info
    * * SQL Data Type: nvarchar(200)
    */
    get ReviewTeam(): string | null {
        return this.Get('ReviewTeam');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Messages - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewMessage
 * * Base View: vwReviewMessages
 * * @description An append-only conversation message on an application or standard, separated by visibility lane and staff release state.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Messages')
export class mjBizAppsCredentialingReviewMessageEntity extends BaseEntity<mjBizAppsCredentialingReviewMessageEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Messages record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Messages record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewMessageEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this conversation message belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard this message concerns, or NULL for the application-wide conversation.
    */
    get StandardID(): string | null {
        return this.Get('StandardID');
    }
    set StandardID(value: string | null) {
        this.Set('StandardID', value);
    }

    /**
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
    * * Description: Role-neutral standing category of the author.
    */
    get AuthorType(): 'Agent' | 'Applicant' | 'Committee' | 'Reviewer' | 'Staff' {
        return this.Get('AuthorType');
    }
    set AuthorType(value: 'Agent' | 'Applicant' | 'Committee' | 'Reviewer' | 'Staff') {
        this.Set('AuthorType', value);
    }

    /**
    * * Field Name: AuthorUserID
    * * Display Name: Author User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The human author's user account, or NULL for agent and imported messages.
    */
    get AuthorUserID(): string | null {
        return this.Get('AuthorUserID');
    }
    set AuthorUserID(value: string | null) {
        this.Set('AuthorUserID', value);
    }

    /**
    * * Field Name: Lane
    * * Display Name: Lane
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Internal
    *   * With Applicant
    * * Description: Visibility lane: Internal or With Applicant.
    */
    get Lane(): 'Internal' | 'With Applicant' {
        return this.Get('Lane');
    }
    set Lane(value: 'Internal' | 'With Applicant') {
        this.Set('Lane', value);
    }

    /**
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
    * * Description: Notification target channel badge.
    */
    get Channel(): 'Committee' | 'Everyone' | 'Reviewers' | 'Staff' {
        return this.Get('Channel');
    }
    set Channel(value: 'Committee' | 'Everyone' | 'Reviewers' | 'Staff') {
        this.Set('Channel', value);
    }

    /**
    * * Field Name: IsForCommittee
    * * Display Name: Is For Committee
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this applicant-lane message is flagged for inclusion on the committee docket.
    */
    get IsForCommittee(): boolean {
        return this.Get('IsForCommittee');
    }
    set IsForCommittee(value: boolean) {
        this.Set('IsForCommittee', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Message text.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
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
    * * Description: Staff mediation state for messages bound for the applicant.
    */
    get ReleaseState(): 'Declined' | 'Held' | 'Not Required' | 'Released' | 'Rewritten' {
        return this.Get('ReleaseState');
    }
    set ReleaseState(value: 'Declined' | 'Held' | 'Not Required' | 'Released' | 'Rewritten') {
        this.Set('ReleaseState', value);
    }

    /**
    * * Field Name: ReleasesMessageID
    * * Display Name: Releases Message ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Messages (vwReviewMessages.ID)
    * * Description: The held reviewer message that this staff-authored message releases or rewrites.
    */
    get ReleasesMessageID(): string | null {
        return this.Get('ReleasesMessageID');
    }
    set ReleasesMessageID(value: string | null) {
        this.Set('ReleasesMessageID', value);
    }

    /**
    * * Field Name: IsImported
    * * Display Name: Is Imported
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this message was imported as historical data.
    */
    get IsImported(): boolean {
        return this.Get('IsImported');
    }
    set IsImported(value: boolean) {
        this.Set('IsImported', value);
    }

    /**
    * * Field Name: ReviewRunID
    * * Display Name: Review Run ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Runs (vwReviewRuns.ID)
    * * Description: The Reply review run that wrote this agent message; null for a message a person wrote.
    */
    get ReviewRunID(): string | null {
        return this.Get('ReviewRunID');
    }
    set ReviewRunID(value: string | null) {
        this.Set('ReviewRunID', value);
    }

    /**
    * * Field Name: AIPromptRunID
    * * Display Name: AI Prompt Run ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
    * * Description: The prompt run whose answer this agent message carries; null for a message a person wrote.
    */
    get AIPromptRunID(): string | null {
        return this.Get('AIPromptRunID');
    }
    set AIPromptRunID(value: string | null) {
        this.Set('AIPromptRunID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: AuthorUser
    * * Display Name: Author User
    * * SQL Data Type: nvarchar(100)
    */
    get AuthorUser(): string | null {
        return this.Get('AuthorUser');
    }

    /**
    * * Field Name: ReviewRun
    * * Display Name: Review Run
    * * SQL Data Type: nvarchar(20)
    */
    get ReviewRun(): string | null {
        return this.Get('ReviewRun');
    }

    /**
    * * Field Name: AIPromptRun
    * * Display Name: AI Prompt Run
    * * SQL Data Type: nvarchar(255)
    */
    get AIPromptRun(): string | null {
        return this.Get('AIPromptRun');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Observations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewObservation
 * * Base View: vwReviewObservations
 * * @description A human or AI review finding, discrepancy, comment, flag, recommendation, or one-level thread reply.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Observations')
export class mjBizAppsCredentialingReviewObservationEntity extends BaseEntity<mjBizAppsCredentialingReviewObservationEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Observations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Observations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewObservationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Review Observations entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Confidence: Confidence score must be between 0 and 1 when provided
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateConfidenceRange(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Confidence score must be between 0 and 1 when provided
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateConfidenceRange(result: ValidationResult) {
    	if (this.Confidence != null && (this.Confidence < 0 || this.Confidence > 1)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Confidence",
    			"Confidence must be between 0 and 1.",
    			this.Confidence,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this observation belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard this observation concerns, or NULL when application-level.
    */
    get StandardID(): string | null {
        return this.Get('StandardID');
    }
    set StandardID(value: string | null) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: AuthorType
    * * Display Name: Author Type
    * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * Agent
    *   * Human
    * * Description: Whether this observation was authored by a human or an AI agent.
    */
    get AuthorType(): 'Agent' | 'Human' {
        return this.Get('AuthorType');
    }
    set AuthorType(value: 'Agent' | 'Human') {
        this.Set('AuthorType', value);
    }

    /**
    * * Field Name: AuthorUserID
    * * Display Name: Author User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The human author's user account, or NULL for agent-written and imported rows.
    */
    get AuthorUserID(): string | null {
        return this.Get('AuthorUserID');
    }
    set AuthorUserID(value: string | null) {
        this.Set('AuthorUserID', value);
    }

    /**
    * * Field Name: AgentName
    * * Display Name: Agent Name
    * * SQL Data Type: nvarchar(50)
    * * Description: Name of the review agent that authored this row, when AuthorType is Agent.
    */
    get AgentName(): string | null {
        return this.Get('AgentName');
    }
    set AgentName(value: string | null) {
        this.Set('AgentName', value);
    }

    /**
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
    * * Description: Category of observation.
    */
    get ObservationType(): 'Comment' | 'Discrepancy' | 'Finding' | 'Flag' | 'Recommendation' {
        return this.Get('ObservationType');
    }
    set ObservationType(value: 'Comment' | 'Discrepancy' | 'Finding' | 'Flag' | 'Recommendation') {
        this.Set('ObservationType', value);
    }

    /**
    * * Field Name: Severity
    * * Display Name: Severity
    * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * High
    *   * Low
    *   * Medium
    * * Description: Severity derived from program routing rules.
    */
    get Severity(): 'High' | 'Low' | 'Medium' {
        return this.Get('Severity');
    }
    set Severity(value: 'High' | 'Low' | 'Medium') {
        this.Set('Severity', value);
    }

    /**
    * * Field Name: Confidence
    * * Display Name: Confidence
    * * SQL Data Type: decimal(5, 4)
    * * Description: Model confidence score between 0 and 1, when supplied by an agent.
    */
    get Confidence(): number | null {
        return this.Get('Confidence');
    }
    set Confidence(value: number | null) {
        this.Set('Confidence', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Text of the observation.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: Reasoning
    * * Display Name: Reasoning
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Detailed reasoning shown under Why in provenance panels.
    */
    get Reasoning(): string | null {
        return this.Get('Reasoning');
    }
    set Reasoning(value: string | null) {
        this.Set('Reasoning', value);
    }

    /**
    * * Field Name: Lane
    * * Display Name: Lane
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Internal
    *   * With Applicant
    * * Description: Visibility lane: Internal or With Applicant.
    */
    get Lane(): 'Internal' | 'With Applicant' {
        return this.Get('Lane');
    }
    set Lane(value: 'Internal' | 'With Applicant') {
        this.Set('Lane', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Open
    *   * Resolved
    * * Description: Resolution state of the observation.
    */
    get Status(): 'Open' | 'Resolved' {
        return this.Get('Status');
    }
    set Status(value: 'Open' | 'Resolved') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ResolvedByUserID
    * * Display Name: Resolved By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who resolved this observation.
    */
    get ResolvedByUserID(): string | null {
        return this.Get('ResolvedByUserID');
    }
    set ResolvedByUserID(value: string | null) {
        this.Set('ResolvedByUserID', value);
    }

    /**
    * * Field Name: ResolvedAt
    * * Display Name: Resolved At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this observation was resolved.
    */
    get ResolvedAt(): Date | null {
        return this.Get('ResolvedAt');
    }
    set ResolvedAt(value: Date | null) {
        this.Set('ResolvedAt', value);
    }

    /**
    * * Field Name: ParentObservationID
    * * Display Name: Parent Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: Root observation when this row is a one-level thread reply.
    */
    get ParentObservationID(): string | null {
        return this.Get('ParentObservationID');
    }
    set ParentObservationID(value: string | null) {
        this.Set('ParentObservationID', value);
    }

    /**
    * * Field Name: IsBoardAction
    * * Display Name: Is Board Action
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this row is an applicant-visible flag indicating governing-body attention.
    */
    get IsBoardAction(): boolean {
        return this.Get('IsBoardAction');
    }
    set IsBoardAction(value: boolean) {
        this.Set('IsBoardAction', value);
    }

    /**
    * * Field Name: IsAutomatedResult
    * * Display Name: Is Automated Result
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this row records the automated verdict for an AI Automated standard.
    */
    get IsAutomatedResult(): boolean {
        return this.Get('IsAutomatedResult');
    }
    set IsAutomatedResult(value: boolean) {
        this.Set('IsAutomatedResult', value);
    }

    /**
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
    * * Description: Structured agent verdict associated with this observation.
    */
    get Verdict(): 'Deficient' | 'Discrepancy' | 'Injection Attempt' | 'Met' | 'Unreadable' | null {
        return this.Get('Verdict');
    }
    set Verdict(value: 'Deficient' | 'Discrepancy' | 'Injection Attempt' | 'Met' | 'Unreadable' | null) {
        this.Set('Verdict', value);
    }

    /**
    * * Field Name: IsImported
    * * Display Name: Is Imported
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this observation was imported as historical commentary.
    */
    get IsImported(): boolean {
        return this.Get('IsImported');
    }
    set IsImported(value: boolean) {
        this.Set('IsImported', value);
    }

    /**
    * * Field Name: IsSuperseded
    * * Display Name: Is Superseded
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether a newer review run replaced this observation.
    */
    get IsSuperseded(): boolean {
        return this.Get('IsSuperseded');
    }
    set IsSuperseded(value: boolean) {
        this.Set('IsSuperseded', value);
    }

    /**
    * * Field Name: ReviewRunID
    * * Display Name: Review Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Runs (vwReviewRuns.ID)
    * * Description: The review run that created this observation, when authored by an agent.
    */
    get ReviewRunID(): string | null {
        return this.Get('ReviewRunID');
    }
    set ReviewRunID(value: string | null) {
        this.Set('ReviewRunID', value);
    }

    /**
    * * Field Name: AIPromptRunID
    * * Display Name: AI Prompt Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Prompt Runs (vwAIPromptRuns.ID)
    * * Description: The MemberJunction AI prompt run that generated this observation.
    */
    get AIPromptRunID(): string | null {
        return this.Get('AIPromptRunID');
    }
    set AIPromptRunID(value: string | null) {
        this.Set('AIPromptRunID', value);
    }

    /**
    * * Field Name: EvaluationRunID
    * * Display Name: Evaluation Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evaluation Runs (vwEvaluationRuns.ID)
    * * Description: The offline evaluation run when this observation belongs to the isolated replay lane.
    */
    get EvaluationRunID(): string | null {
        return this.Get('EvaluationRunID');
    }
    set EvaluationRunID(value: string | null) {
        this.Set('EvaluationRunID', value);
    }

    /**
    * * Field Name: EvidenceDocumentID
    * * Display Name: Evidence Document
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evidence Documents (vwEvidenceDocuments.ID)
    * * Description: The evidence document cited by this observation, when applicable.
    */
    get EvidenceDocumentID(): string | null {
        return this.Get('EvidenceDocumentID');
    }
    set EvidenceDocumentID(value: string | null) {
        this.Set('EvidenceDocumentID', value);
    }

    /**
    * * Field Name: Excerpt
    * * Display Name: Excerpt
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Verbatim excerpt located in the cited document's extracted text.
    */
    get Excerpt(): string | null {
        return this.Get('Excerpt');
    }
    set Excerpt(value: string | null) {
        this.Set('Excerpt', value);
    }

    /**
    * * Field Name: StartOffset
    * * Display Name: Start Offset
    * * SQL Data Type: int
    * * Description: Zero-based character start offset of Excerpt within ExtractedText.
    */
    get StartOffset(): number | null {
        return this.Get('StartOffset');
    }
    set StartOffset(value: number | null) {
        this.Set('StartOffset', value);
    }

    /**
    * * Field Name: EndOffset
    * * Display Name: End Offset
    * * SQL Data Type: int
    * * Description: Exclusive character end offset of Excerpt within ExtractedText.
    */
    get EndOffset(): number | null {
        return this.Get('EndOffset');
    }
    set EndOffset(value: number | null) {
        this.Set('EndOffset', value);
    }

    /**
    * * Field Name: ExpectedValue
    * * Display Name: Expected Value
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Value returned by host instance data for a discrepancy observation.
    */
    get ExpectedValue(): string | null {
        return this.Get('ExpectedValue');
    }
    set ExpectedValue(value: string | null) {
        this.Set('ExpectedValue', value);
    }

    /**
    * * Field Name: FoundValue
    * * Display Name: Found Value
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Confirmed applicant response value compared against ExpectedValue for a discrepancy observation.
    */
    get FoundValue(): string | null {
        return this.Get('FoundValue');
    }
    set FoundValue(value: string | null) {
        this.Set('FoundValue', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: AuthorUser
    * * Display Name: Author User Name
    * * SQL Data Type: nvarchar(100)
    */
    get AuthorUser(): string | null {
        return this.Get('AuthorUser');
    }

    /**
    * * Field Name: ResolvedByUser
    * * Display Name: Resolved By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get ResolvedByUser(): string | null {
        return this.Get('ResolvedByUser');
    }

    /**
    * * Field Name: ParentObservation
    * * Display Name: Parent Observation
    * * SQL Data Type: nvarchar(20)
    */
    get ParentObservation(): string | null {
        return this.Get('ParentObservation');
    }

    /**
    * * Field Name: ReviewRun
    * * Display Name: Review Run
    * * SQL Data Type: nvarchar(20)
    */
    get ReviewRun(): string | null {
        return this.Get('ReviewRun');
    }

    /**
    * * Field Name: AIPromptRun
    * * Display Name: AI Prompt Run Name
    * * SQL Data Type: nvarchar(255)
    */
    get AIPromptRun(): string | null {
        return this.Get('AIPromptRun');
    }

    /**
    * * Field Name: EvaluationRun
    * * Display Name: Evaluation Run
    * * SQL Data Type: char(64)
    */
    get EvaluationRun(): string | null {
        return this.Get('EvaluationRun');
    }

    /**
    * * Field Name: EvidenceDocument
    * * Display Name: Evidence Document
    * * SQL Data Type: nvarchar(255)
    */
    get EvidenceDocument(): string | null {
        return this.Get('EvidenceDocument');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Run Standards - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewRunStandard
 * * Base View: vwReviewRunStandards
 * * @description Per-standard execution checkpoint written in the same transaction as that standard's review rows.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Run Standards')
export class mjBizAppsCredentialingReviewRunStandardEntity extends BaseEntity<mjBizAppsCredentialingReviewRunStandardEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Run Standards record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Run Standards record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewRunStandardEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ReviewRunID
    * * Display Name: Review Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Runs (vwReviewRuns.ID)
    * * Description: The review run this checkpoint belongs to.
    */
    get ReviewRunID(): string {
        return this.Get('ReviewRunID');
    }
    set ReviewRunID(value: string) {
        this.Set('ReviewRunID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard evaluated at this checkpoint.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Outcome
    * * Display Name: Outcome
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Could Not Run
    *   * Refused
    *   * Written
    * * Description: Outcome of evaluating this standard in the run.
    */
    get Outcome(): 'Could Not Run' | 'Refused' | 'Written' {
        return this.Get('Outcome');
    }
    set Outcome(value: 'Could Not Run' | 'Refused' | 'Written') {
        this.Set('Outcome', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ReviewRun
    * * Display Name: Review Run
    * * SQL Data Type: nvarchar(20)
    */
    get ReviewRun(): string | null {
        return this.Get('ReviewRun');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Runs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewRun
 * * Base View: vwReviewRuns
 * * @description A queued or completed AI review, verification, mention reply or replay evaluation run for an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Runs')
export class mjBizAppsCredentialingReviewRunEntity extends BaseEntity<mjBizAppsCredentialingReviewRunEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Runs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Runs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewRunEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application processed by this run.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Kind
    * * Display Name: Kind
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Replay
    *   * Reply
    *   * Review
    *   * Verify
    * * Description: Kind of automated run: Review, Verify, Reply or Replay.
    */
    get Kind(): 'Replay' | 'Reply' | 'Review' | 'Verify' {
        return this.Get('Kind');
    }
    set Kind(value: 'Replay' | 'Reply' | 'Review' | 'Verify') {
        this.Set('Kind', value);
    }

    /**
    * * Field Name: SectionID
    * * Display Name: Section
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Sections (vwSections.ID)
    * * Description: Optional program section when the run is scoped to a single section.
    */
    get SectionID(): string | null {
        return this.Get('SectionID');
    }
    set SectionID(value: string | null) {
        this.Set('SectionID', value);
    }

    /**
    * * Field Name: TriggerObservationID
    * * Display Name: Trigger Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: The observation thread mention that triggered this Reply run, when applicable.
    */
    get TriggerObservationID(): string | null {
        return this.Get('TriggerObservationID');
    }
    set TriggerObservationID(value: string | null) {
        this.Set('TriggerObservationID', value);
    }

    /**
    * * Field Name: TriggerMessageID
    * * Display Name: Trigger Message
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Messages (vwReviewMessages.ID)
    * * Description: The conversation message mention that triggered this Reply run, when applicable.
    */
    get TriggerMessageID(): string | null {
        return this.Get('TriggerMessageID');
    }
    set TriggerMessageID(value: string | null) {
        this.Set('TriggerMessageID', value);
    }

    /**
    * * Field Name: IsSubmissionRun
    * * Display Name: Is Submission Run
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this run was enqueued automatically when the application was submitted.
    */
    get IsSubmissionRun(): boolean {
        return this.Get('IsSubmissionRun');
    }
    set IsSubmissionRun(value: boolean) {
        this.Set('IsSubmissionRun', value);
    }

    /**
    * * Field Name: EvaluationRunID
    * * Display Name: Evaluation Run
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Evaluation Runs (vwEvaluationRuns.ID)
    * * Description: The offline evaluation run this Replay run belongs to, or NULL for production runs.
    */
    get EvaluationRunID(): string | null {
        return this.Get('EvaluationRunID');
    }
    set EvaluationRunID(value: string | null) {
        this.Set('EvaluationRunID', value);
    }

    /**
    * * Field Name: RequestedByUserID
    * * Display Name: Requested By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who requested this run, or NULL when enqueued automatically.
    */
    get RequestedByUserID(): string | null {
        return this.Get('RequestedByUserID');
    }
    set RequestedByUserID(value: string | null) {
        this.Set('RequestedByUserID', value);
    }

    /**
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
    * * Description: Current queue and execution status of the run.
    */
    get Status(): 'Complete' | 'Could Not Run' | 'Failed' | 'Pending' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Complete' | 'Could Not Run' | 'Failed' | 'Pending' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ClaimID
    * * Display Name: Claim
    * * SQL Data Type: uniqueidentifier
    * * Description: Identifier of the background worker claim currently executing this run.
    */
    get ClaimID(): string | null {
        return this.Get('ClaimID');
    }
    set ClaimID(value: string | null) {
        this.Set('ClaimID', value);
    }

    /**
    * * Field Name: ClaimedAt
    * * Display Name: Claimed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the active claim was taken or last renewed.
    */
    get ClaimedAt(): Date | null {
        return this.Get('ClaimedAt');
    }
    set ClaimedAt(value: Date | null) {
        this.Set('ClaimedAt', value);
    }

    /**
    * * Field Name: Attempts
    * * Display Name: Attempts
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Number of execution attempts made for this run.
    */
    get Attempts(): number {
        return this.Get('Attempts');
    }
    set Attempts(value: number) {
        this.Set('Attempts', value);
    }

    /**
    * * Field Name: StandardsRead
    * * Display Name: Standards Read
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Count of standards checkpointed by this run.
    */
    get StandardsRead(): number {
        return this.Get('StandardsRead');
    }
    set StandardsRead(value: number) {
        this.Set('StandardsRead', value);
    }

    /**
    * * Field Name: RowsWritten
    * * Display Name: Rows Written
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Count of observations successfully written by this run.
    */
    get RowsWritten(): number {
        return this.Get('RowsWritten');
    }
    set RowsWritten(value: number) {
        this.Set('RowsWritten', value);
    }

    /**
    * * Field Name: RowsRefused
    * * Display Name: Rows Refused
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Count of model outputs refused because quoted evidence could not be located or validation failed.
    */
    get RowsRefused(): number {
        return this.Get('RowsRefused');
    }
    set RowsRefused(value: number) {
        this.Set('RowsRefused', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(500)
    * * Description: User-facing note describing partial failures, caps or inability to run.
    */
    get Note(): string | null {
        return this.Get('Note');
    }
    set Note(value: string | null) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: Summary
    * * Display Name: Summary
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Application-level summary generated from this run's findings.
    */
    get Summary(): string | null {
        return this.Get('Summary');
    }
    set Summary(value: string | null) {
        this.Set('Summary', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when execution of this run began.
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: FinishedAt
    * * Display Name: Finished At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when execution of this run completed or stopped.
    */
    get FinishedAt(): Date | null {
        return this.Get('FinishedAt');
    }
    set FinishedAt(value: Date | null) {
        this.Set('FinishedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: Section
    * * Display Name: Section Name
    * * SQL Data Type: nvarchar(255)
    */
    get Section(): string | null {
        return this.Get('Section');
    }

    /**
    * * Field Name: TriggerObservation
    * * Display Name: Trigger Observation
    * * SQL Data Type: nvarchar(20)
    */
    get TriggerObservation(): string | null {
        return this.Get('TriggerObservation');
    }

    /**
    * * Field Name: EvaluationRun
    * * Display Name: Evaluation Run
    * * SQL Data Type: char(64)
    */
    get EvaluationRun(): string | null {
        return this.Get('EvaluationRun');
    }

    /**
    * * Field Name: RequestedByUser
    * * Display Name: Requested By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get RequestedByUser(): string | null {
        return this.Get('RequestedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Review Teams - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: ReviewTeam
 * * Base View: vwReviewTeams
 * * @description A named team of reviewers assigned to an application for a desk review, site visit, or oral board.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Review Teams')
export class mjBizAppsCredentialingReviewTeamEntity extends BaseEntity<mjBizAppsCredentialingReviewTeamEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Review Teams record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Review Teams record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingReviewTeamEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the review team.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this review team evaluates.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: Kind
    * * Display Name: Kind
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Desk Review
    *   * Oral Board
    *   * Site Visit
    * * Description: Kind of team: Desk Review, Site Visit, or Oral Board.
    */
    get Kind(): 'Desk Review' | 'Oral Board' | 'Site Visit' {
        return this.Get('Kind');
    }
    set Kind(value: 'Desk Review' | 'Oral Board' | 'Site Visit') {
        this.Set('Kind', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Complete
    *   * Dissolved
    * * Description: Lifecycle state of the team: Active, Complete, or Dissolved.
    */
    get Status(): 'Active' | 'Complete' | 'Dissolved' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Complete' | 'Dissolved') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: SpaceTypeID
    * * Display Name: Space Type
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Types (vwSpaceTypes.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get SpaceTypeID(): string {
        return this.Get('SpaceTypeID');
    }
    set SpaceTypeID(value: string) {
        this.Set('SpaceTypeID', value);
    }

    /**
    * * Field Name: ParentID
    * * Display Name: Parent Space
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Spaces (vwSpaces.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ParentID(): string | null {
        return this.Get('ParentID');
    }
    set ParentID(value: string | null) {
        this.Set('ParentID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: OwnerID
    * * Display Name: Owner
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get OwnerID(): string {
        return this.Get('OwnerID');
    }
    set OwnerID(value: string) {
        this.Set('OwnerID', value);
    }

    /**
    * * Field Name: InheritsMembership
    * * Display Name: Inherits Membership
    * * SQL Data Type: bit
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get InheritsMembership(): boolean {
        return this.Get('InheritsMembership');
    }
    set InheritsMembership(value: boolean) {
        this.Set('InheritsMembership', value);
    }

    /**
    * * Field Name: AgentRetrieval
    * * Display Name: Agent Retrieval
    * * SQL Data Type: nvarchar(30)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get AgentRetrieval(): string {
        return this.Get('AgentRetrieval');
    }
    set AgentRetrieval(value: string) {
        this.Set('AgentRetrieval', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: ClosedAt
    * * Display Name: Closed At
    * * SQL Data Type: datetimeoffset
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ClosedAt(): Date | null {
        return this.Get('ClosedAt');
    }
    set ClosedAt(value: Date | null) {
        this.Set('ClosedAt', value);
    }

    /**
    * * Field Name: AllowParentAssignees
    * * Display Name: Allow Parent Assignees
    * * SQL Data Type: bit
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get AllowParentAssignees(): boolean {
        return this.Get('AllowParentAssignees');
    }
    set AllowParentAssignees(value: boolean) {
        this.Set('AllowParentAssignees', value);
    }

    /**
    * * Field Name: PlannedCloseAt
    * * Display Name: Planned Close At
    * * SQL Data Type: datetimeoffset
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get PlannedCloseAt(): Date | null {
        return this.Get('PlannedCloseAt');
    }
    set PlannedCloseAt(value: Date | null) {
        this.Set('PlannedCloseAt', value);
    }

    /**
    * * Field Name: IconClass
    * * Display Name: Icon Class
    * * SQL Data Type: nvarchar(100)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get IconClass(): string | null {
        return this.Get('IconClass');
    }
    set IconClass(value: string | null) {
        this.Set('IconClass', value);
    }

    /**
    * * Field Name: Color
    * * Display Name: Color
    * * SQL Data Type: nvarchar(50)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Color(): string | null {
        return this.Get('Color');
    }
    set Color(value: string | null) {
        this.Set('Color', value);
    }

    /**
    * * Field Name: BackgroundImageURL
    * * Display Name: Background Image URL
    * * SQL Data Type: nvarchar(1000)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get BackgroundImageURL(): string | null {
        return this.Get('BackgroundImageURL');
    }
    set BackgroundImageURL(value: string | null) {
        this.Set('BackgroundImageURL', value);
    }

    /**
    * * Field Name: Configuration
    * * Display Name: Configuration
    * * SQL Data Type: nvarchar(MAX)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get Configuration(): string | null {
        return this.Get('Configuration');
    }
    set Configuration(value: string | null) {
        this.Set('Configuration', value);
    }

    /**
    * * Field Name: StatusID
    * * Display Name: Status ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Collaboration: Space Type Status (vwSpaceTypeStatus.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get StatusID(): string | null {
        return this.Get('StatusID');
    }
    set StatusID(value: string | null) {
        this.Set('StatusID', value);
    }

    /**
    * * Field Name: ImageURL
    * * Display Name: Image URL
    * * SQL Data Type: nvarchar(MAX)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ImageURL(): string | null {
        return this.Get('ImageURL');
    }
    set ImageURL(value: string | null) {
        this.Set('ImageURL', value);
    }

    /**
    * * Field Name: PriorityLevel
    * * Display Name: Priority Level
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get PriorityLevel(): string {
        return this.Get('PriorityLevel');
    }
    set PriorityLevel(value: string) {
        this.Set('PriorityLevel', value);
    }

    /**
    * * Field Name: ObjectiveSummary
    * * Display Name: Objective Summary
    * * SQL Data Type: nvarchar(500)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ObjectiveSummary(): string | null {
        return this.Get('ObjectiveSummary');
    }
    set ObjectiveSummary(value: string | null) {
        this.Set('ObjectiveSummary', value);
    }

    /**
    * * Field Name: KpiTargetSummary
    * * Display Name: Kpi Target Summary
    * * SQL Data Type: nvarchar(500)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get KpiTargetSummary(): string | null {
        return this.Get('KpiTargetSummary');
    }
    set KpiTargetSummary(value: string | null) {
        this.Set('KpiTargetSummary', value);
    }

    /**
    * * Field Name: CalendarSyncProvider
    * * Display Name: Calendar Sync Provider
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get CalendarSyncProvider(): string {
        return this.Get('CalendarSyncProvider');
    }
    set CalendarSyncProvider(value: string) {
        this.Set('CalendarSyncProvider', value);
    }

    /**
    * * Field Name: CalendarSyncBindingID
    * * Display Name: Calendar Sync Binding
    * * SQL Data Type: nvarchar(450)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get CalendarSyncBindingID(): string | null {
        return this.Get('CalendarSyncBindingID');
    }
    set CalendarSyncBindingID(value: string | null) {
        this.Set('CalendarSyncBindingID', value);
    }

    /**
    * * Field Name: AssistantIndexingPolicy
    * * Display Name: Assistant Indexing Policy
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get AssistantIndexingPolicy(): string {
        return this.Get('AssistantIndexingPolicy');
    }
    set AssistantIndexingPolicy(value: string) {
        this.Set('AssistantIndexingPolicy', value);
    }

    /**
    * * Field Name: ContactPrivacyLevel
    * * Display Name: Contact Privacy Level
    * * SQL Data Type: nvarchar(20)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get ContactPrivacyLevel(): string {
        return this.Get('ContactPrivacyLevel');
    }
    set ContactPrivacyLevel(value: string) {
        this.Set('ContactPrivacyLevel', value);
    }

    /**
    * * Field Name: OrganizationID
    * * Display Name: Organization
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: Organizations (vwOrganizations.ID)
    * * IS-A Source: Inherited from MJ_BizApps_Collaboration: Spaces
    */
    get OrganizationID(): string | null {
        return this.Get('OrganizationID');
    }
    set OrganizationID(value: string | null) {
        this.Set('OrganizationID', value);
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }
}


/**
 * MJ_BizApps_Credentialing: Sections - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Section
 * * Base View: vwSections
 * * @description A numbered group of standards within a program version.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Sections')
export class mjBizAppsCredentialingSectionEntity extends BaseEntity<mjBizAppsCredentialingSectionEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Sections record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Sections record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingSectionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version this section belongs to.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: Number
    * * Display Name: Number
    * * SQL Data Type: nvarchar(20)
    * * Description: The section number shown to applicants and reviewers, unique within its version.
    */
    get Number(): string {
        return this.Get('Number');
    }
    set Number(value: string) {
        this.Set('Number', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: The title of the section.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What the standards in this section cover.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: The position of the section within its version, lowest first.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }
}


/**
 * MJ_BizApps_Credentialing: Site Visit Interviews - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: SiteVisitInterview
 * * Base View: vwSiteVisitInterviews
 * * @description One person asked to take an AI interview about one standard as part of a site visit.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Site Visit Interviews')
export class mjBizAppsCredentialingSiteVisitInterviewEntity extends BaseEntity<mjBizAppsCredentialingSiteVisitInterviewEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Site Visit Interviews record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Site Visit Interviews record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingSiteVisitInterviewEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the site visit interview.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application being visited, set from the review team.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewTeamID
    * * Display Name: Review Team ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
    * * Description: The Site Visit review team that requested this interview.
    */
    get ReviewTeamID(): string {
        return this.Get('ReviewTeamID');
    }
    set ReviewTeamID(value: string) {
        this.Set('ReviewTeamID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard the interview is about.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: PersonName
    * * Display Name: Person Name
    * * SQL Data Type: nvarchar(200)
    * * Description: Full name of the person asked to be interviewed.
    */
    get PersonName(): string {
        return this.Get('PersonName');
    }
    set PersonName(value: string) {
        this.Set('PersonName', value);
    }

    /**
    * * Field Name: PersonTitle
    * * Display Name: Person Title
    * * SQL Data Type: nvarchar(200)
    * * Description: Optional job title or role of the person interviewed.
    */
    get PersonTitle(): string | null {
        return this.Get('PersonTitle');
    }
    set PersonTitle(value: string | null) {
        this.Set('PersonTitle', value);
    }

    /**
    * * Field Name: PersonEmail
    * * Display Name: Person Email
    * * SQL Data Type: nvarchar(255)
    * * Description: Email address where the interview invitation is sent.
    */
    get PersonEmail(): string {
        return this.Get('PersonEmail');
    }
    set PersonEmail(value: string) {
        this.Set('PersonEmail', value);
    }

    /**
    * * Field Name: DueAt
    * * Display Name: Due At
    * * SQL Data Type: datetimeoffset
    * * Description: When the interview is due; the interview link stops working then.
    */
    get DueAt(): Date {
        return this.Get('DueAt');
    }
    set DueAt(value: Date) {
        this.Set('DueAt', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Cancelled
    *   * Open
    *   * Read
    * * Description: Whether staff still wait for it (Open), a person has read it (Read), or it was cancelled; whether it was sent, is in progress or finished is read live from the interview system.
    */
    get Status(): 'Cancelled' | 'Open' | 'Read' {
        return this.Get('Status');
    }
    set Status(value: 'Cancelled' | 'Open' | 'Read') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ReadByUserID
    * * Display Name: Read By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who marked this interview as read; set only when Status is Read.
    */
    get ReadByUserID(): string | null {
        return this.Get('ReadByUserID');
    }
    set ReadByUserID(value: string | null) {
        this.Set('ReadByUserID', value);
    }

    /**
    * * Field Name: ReadAt
    * * Display Name: Read At
    * * SQL Data Type: datetimeoffset
    * * Description: When this interview was marked as read; set only when Status is Read.
    */
    get ReadAt(): Date | null {
        return this.Get('ReadAt');
    }
    set ReadAt(value: Date | null) {
        this.Set('ReadAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewTeam
    * * Display Name: Review Team
    * * SQL Data Type: nvarchar(200)
    */
    get ReviewTeam(): string | null {
        return this.Get('ReviewTeam');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: ReadByUser
    * * Display Name: Read By User
    * * SQL Data Type: nvarchar(100)
    */
    get ReadByUser(): string | null {
        return this.Get('ReadByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Site Visits - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: SiteVisit
 * * Base View: vwSiteVisits
 * * @description A scheduled site visit conducted by a Site Visit review team for an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Site Visits')
export class mjBizAppsCredentialingSiteVisitEntity extends BaseEntity<mjBizAppsCredentialingSiteVisitEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Site Visits record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Site Visits record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingSiteVisitEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Site Visits entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: The end date and time must be on or after the start date and time.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateEndsAtAfterOrEqualStartsAt(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The end date and time must be on or after the start date and time.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEndsAtAfterOrEqualStartsAt(result: ValidationResult) {
    	if (this.EndsAt != null && this.StartsAt != null && this.EndsAt < this.StartsAt) {
    		result.Errors.push(new ValidationErrorInfo(
    			"EndsAt",
    			"End date and time must be on or after the start date and time.",
    			this.EndsAt,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the site visit.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application being visited.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewTeamID
    * * Display Name: Review Team ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
    * * Description: The Site Visit review team conducting this visit.
    */
    get ReviewTeamID(): string {
        return this.Get('ReviewTeamID');
    }
    set ReviewTeamID(value: string) {
        this.Set('ReviewTeamID', value);
    }

    /**
    * * Field Name: StartsAt
    * * Display Name: Starts At
    * * SQL Data Type: datetimeoffset
    * * Description: Scheduled start timestamp of the site visit.
    */
    get StartsAt(): Date {
        return this.Get('StartsAt');
    }
    set StartsAt(value: Date) {
        this.Set('StartsAt', value);
    }

    /**
    * * Field Name: EndsAt
    * * Display Name: Ends At
    * * SQL Data Type: datetimeoffset
    * * Description: Scheduled end timestamp of the site visit.
    */
    get EndsAt(): Date {
        return this.Get('EndsAt');
    }
    set EndsAt(value: Date) {
        this.Set('EndsAt', value);
    }

    /**
    * * Field Name: Format
    * * Display Name: Format
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * On Site
    *   * Virtual
    * * Description: Visit format: On Site or Virtual.
    */
    get Format(): 'On Site' | 'Virtual' {
        return this.Get('Format');
    }
    set Format(value: 'On Site' | 'Virtual') {
        this.Set('Format', value);
    }

    /**
    * * Field Name: Location
    * * Display Name: Location
    * * SQL Data Type: nvarchar(500)
    * * Description: Physical address or meeting location details for the site visit.
    */
    get Location(): string | null {
        return this.Get('Location');
    }
    set Location(value: string | null) {
        this.Set('Location', value);
    }

    /**
    * * Field Name: Agenda
    * * Display Name: Agenda
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional itinerary or agenda for the site visit.
    */
    get Agenda(): string | null {
        return this.Get('Agenda');
    }
    set Agenda(value: string | null) {
        this.Set('Agenda', value);
    }

    /**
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
    * * Description: Lifecycle status of the site visit: Planned, Confirmed, Completed, or Cancelled.
    */
    get Status(): 'Cancelled' | 'Completed' | 'Confirmed' | 'Planned' {
        return this.Get('Status');
    }
    set Status(value: 'Cancelled' | 'Completed' | 'Confirmed' | 'Planned') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the site visit was marked Completed.
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: MeetingID
    * * Display Name: Meeting
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Meetings (vwMeetings.ID)
    * * Description: Canonical BizApps Tasks meeting scheduled for this site visit, when one exists.
    */
    get MeetingID(): string | null {
        return this.Get('MeetingID');
    }
    set MeetingID(value: string | null) {
        this.Set('MeetingID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewTeam
    * * Display Name: Review Team
    * * SQL Data Type: nvarchar(200)
    */
    get ReviewTeam(): string | null {
        return this.Get('ReviewTeam');
    }

    /**
    * * Field Name: __mj_Latitude
    * * Display Name: Mj Latitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Latitude(): number | null {
        return this.Get('__mj_Latitude');
    }

    /**
    * * Field Name: __mj_Longitude
    * * Display Name: Mj Longitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Longitude(): number | null {
        return this.Get('__mj_Longitude');
    }
}


/**
 * MJ_BizApps_Credentialing: Staff Tasks - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: StaffTask
 * * Base View: vwStaffTasks
 * * @description A human task item created by the Credentialing human-task provider for an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Staff Tasks')
export class mjBizAppsCredentialingStaffTaskEntity extends BaseEntity<mjBizAppsCredentialingStaffTaskEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Staff Tasks record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Staff Tasks record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingStaffTaskEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the staff task.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this staff task belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: TaskGraphTaskID
    * * Display Name: Task Graph Task ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Tasks (vwTasks.ID)
    * * Description: The waiting MJ Task ID in the task graph engine that this staff task corresponds to.
    */
    get TaskGraphTaskID(): string {
        return this.Get('TaskGraphTaskID');
    }
    set TaskGraphTaskID(value: string) {
        this.Set('TaskGraphTaskID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Title of the staff task.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Instructions
    * * Display Name: Instructions
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional instructions shown to staff completing the task.
    */
    get Instructions(): string | null {
        return this.Get('Instructions');
    }
    set Instructions(value: string | null) {
        this.Set('Instructions', value);
    }

    /**
    * * Field Name: DueAt
    * * Display Name: Due At
    * * SQL Data Type: datetimeoffset
    * * Description: Optional due date for the staff task.
    */
    get DueAt(): Date | null {
        return this.Get('DueAt');
    }
    set DueAt(value: Date | null) {
        this.Set('DueAt', value);
    }

    /**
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
    * * Description: Current status of the staff task: Open, Done, Rejected, or Withdrawn.
    */
    get Status(): 'Done' | 'Open' | 'Rejected' | 'Withdrawn' {
        return this.Get('Status');
    }
    set Status(value: 'Done' | 'Open' | 'Rejected' | 'Withdrawn') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: CompletedByUserID
    * * Display Name: Completed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Staff user who completed or rejected this task, or NULL while Open.
    */
    get CompletedByUserID(): string | null {
        return this.Get('CompletedByUserID');
    }
    set CompletedByUserID(value: string | null) {
        this.Set('CompletedByUserID', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the task was completed, rejected, or withdrawn.
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: Note
    * * Display Name: Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional staff note recorded when completing or rejecting the task.
    */
    get Note(): string | null {
        return this.Get('Note');
    }
    set Note(value: string | null) {
        this.Set('Note', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: TaskGraphTask
    * * Display Name: Task Graph Task
    * * SQL Data Type: nvarchar(255)
    */
    get TaskGraphTask(): string | null {
        return this.Get('TaskGraphTask');
    }

    /**
    * * Field Name: CompletedByUser
    * * Display Name: Completed By User
    * * SQL Data Type: nvarchar(100)
    */
    get CompletedByUser(): string | null {
        return this.Get('CompletedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Standard Responses - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: StandardResponse
 * * Base View: vwStandardResponses
 * * @description An applicant's response to one standard within an application.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Standard Responses')
export class mjBizAppsCredentialingStandardResponseEntity extends BaseEntity<mjBizAppsCredentialingStandardResponseEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Standard Responses record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Standard Responses record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingStandardResponseEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this response belongs to.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Standards (vwStandards.ID)
    * * Description: The standard being answered.
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set to match Application.SubjectID.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ResponseText
    * * Display Name: Response Text
    * * SQL Data Type: nvarchar(MAX)
    * * Description: The current narrative or drafted answer text.
    */
    get ResponseText(): string | null {
        return this.Get('ResponseText');
    }
    set ResponseText(value: string | null) {
        this.Set('ResponseText', value);
    }

    /**
    * * Field Name: SelfAssessment
    * * Display Name: Self Assessment
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Met
    *   * Not Met
    *   * Partially Met
    * * Description: The applicant's self-assessment of whether the standard is met.
    */
    get SelfAssessment(): 'Met' | 'Not Met' | 'Partially Met' | null {
        return this.Get('SelfAssessment');
    }
    set SelfAssessment(value: 'Met' | 'Not Met' | 'Partially Met' | null) {
        this.Set('SelfAssessment', value);
    }

    /**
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
    * * Description: Workflow status of this response.
    */
    get Status(): 'Confirmed' | 'Drafted' | 'Empty' | 'Flagged' | 'Located' | 'Prefilled' {
        return this.Get('Status');
    }
    set Status(value: 'Confirmed' | 'Drafted' | 'Empty' | 'Flagged' | 'Located' | 'Prefilled') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: AuthorType
    * * Display Name: Author Type
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Agent
    *   * Human
    * * Description: Whether the current response text was written by a human or an automated reader.
    */
    get AuthorType(): 'Agent' | 'Human' {
        return this.Get('AuthorType');
    }
    set AuthorType(value: 'Agent' | 'Human') {
        this.Set('AuthorType', value);
    }

    /**
    * * Field Name: LastEditedByUserID
    * * Display Name: Last Edited By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who most recently edited this response.
    */
    get LastEditedByUserID(): string | null {
        return this.Get('LastEditedByUserID');
    }
    set LastEditedByUserID(value: string | null) {
        this.Set('LastEditedByUserID', value);
    }

    /**
    * * Field Name: ConfirmedByUserID
    * * Display Name: Confirmed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The subject contact who confirmed this response.
    */
    get ConfirmedByUserID(): string | null {
        return this.Get('ConfirmedByUserID');
    }
    set ConfirmedByUserID(value: string | null) {
        this.Set('ConfirmedByUserID', value);
    }

    /**
    * * Field Name: ConfirmedAt
    * * Display Name: Confirmed At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when this response was confirmed.
    */
    get ConfirmedAt(): Date | null {
        return this.Get('ConfirmedAt');
    }
    set ConfirmedAt(value: Date | null) {
        this.Set('ConfirmedAt', value);
    }

    /**
    * * Field Name: SourceType
    * * Display Name: Source Type
    * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * Document Extraction
    *   * Host Query
    *   * Prior Response
    * * Description: Kind of source that supplied a prefilled or located response.
    */
    get SourceType(): 'Document Extraction' | 'Host Query' | 'Prior Response' | null {
        return this.Get('SourceType');
    }
    set SourceType(value: 'Document Extraction' | 'Host Query' | 'Prior Response' | null) {
        this.Set('SourceType', value);
    }

    /**
    * * Field Name: SourceLabel
    * * Display Name: Source Label
    * * SQL Data Type: nvarchar(500)
    * * Description: Human-readable label of the source shown in provenance, such as the document file name.
    */
    get SourceLabel(): string | null {
        return this.Get('SourceLabel');
    }
    set SourceLabel(value: string | null) {
        this.Set('SourceLabel', value);
    }

    /**
    * * Field Name: SourceReference
    * * Display Name: Source Reference
    * * SQL Data Type: nvarchar(100)
    * * Description: Identifier of the source record, such as the extraction ID.
    */
    get SourceReference(): string | null {
        return this.Get('SourceReference');
    }
    set SourceReference(value: string | null) {
        this.Set('SourceReference', value);
    }

    /**
    * * Field Name: SourceRetrievedAt
    * * Display Name: Source Retrieved At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the prefill or located value was retrieved from its source.
    */
    get SourceRetrievedAt(): Date | null {
        return this.Get('SourceRetrievedAt');
    }
    set SourceRetrievedAt(value: Date | null) {
        this.Set('SourceRetrievedAt', value);
    }

    /**
    * * Field Name: SourceRawValue
    * * Display Name: Source Raw Value
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Original value resolved from the source, preserved if the applicant edits the text.
    */
    get SourceRawValue(): string | null {
        return this.Get('SourceRawValue');
    }
    set SourceRawValue(value: string | null) {
        this.Set('SourceRawValue', value);
    }

    /**
    * * Field Name: IsStale
    * * Display Name: Is Stale
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether the underlying source changed after this response was drafted.
    */
    get IsStale(): boolean {
        return this.Get('IsStale');
    }
    set IsStale(value: boolean) {
        this.Set('IsStale', value);
    }

    /**
    * * Field Name: ReopenReason
    * * Display Name: Reopen Reason
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Staff explanation recorded when a confirmed response was reopened.
    */
    get ReopenReason(): string | null {
        return this.Get('ReopenReason');
    }
    set ReopenReason(value: string | null) {
        this.Set('ReopenReason', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Standard
    * * Display Name: Standard
    * * SQL Data Type: nvarchar(50)
    */
    get Standard(): string | null {
        return this.Get('Standard');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: LastEditedByUser
    * * Display Name: Last Edited By User
    * * SQL Data Type: nvarchar(100)
    */
    get LastEditedByUser(): string | null {
        return this.Get('LastEditedByUser');
    }

    /**
    * * Field Name: ConfirmedByUser
    * * Display Name: Confirmed By User
    * * SQL Data Type: nvarchar(100)
    */
    get ConfirmedByUser(): string | null {
        return this.Get('ConfirmedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Standards - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Standard
 * * Base View: vwStandards
 * * @description One requirement an applicant must meet, within a section of a program version.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Standards')
export class mjBizAppsCredentialingStandardEntity extends BaseEntity<mjBizAppsCredentialingStandardEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Standards record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Standards record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingStandardEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Credentialing: Standards entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * PassingScore: Passing score must be between 0 and 1 when specified
    * * Table-Level: Assessment timing must be provided when the response type is set to Assessment
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidatePassingScoreRange(result);
        this.ValidateAssessmentTimingForAssessmentResponseType(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Passing score must be between 0 and 1 when specified
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidatePassingScoreRange(result: ValidationResult) {
    	if (this.PassingScore != null && (this.PassingScore < 0 || this.PassingScore > 1)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"PassingScore",
    			"Passing score must be between 0 and 1.",
    			this.PassingScore,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Assessment timing must be provided when the response type is set to Assessment
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateAssessmentTimingForAssessmentResponseType(result: ValidationResult) {
    	if (this.ResponseType === "Assessment" && this.AssessmentTiming == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"AssessmentTiming",
    			"Assessment timing is required when the response type is Assessment.",
    			this.AssessmentTiming,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SectionID
    * * Display Name: Section ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Sections (vwSections.ID)
    * * Description: The section this standard belongs to. It cannot be changed after the standard is created.
    */
    get SectionID(): string {
        return this.Get('SectionID');
    }
    set SectionID(value: string) {
        this.Set('SectionID', value);
    }

    /**
    * * Field Name: ProgramVersionID
    * * Display Name: Program Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Program Versions (vwProgramVersions.ID)
    * * Description: The program version this standard belongs to. Always the version of its section.
    */
    get ProgramVersionID(): string {
        return this.Get('ProgramVersionID');
    }
    set ProgramVersionID(value: string) {
        this.Set('ProgramVersionID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(50)
    * * Description: The standard's code, for example "1.2", unique within its version and stored without surrounding spaces.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Statement
    * * Display Name: Statement
    * * SQL Data Type: nvarchar(MAX)
    * * Description: The text of the requirement.
    */
    get Statement(): string {
        return this.Get('Statement');
    }
    set Statement(value: string) {
        this.Set('Statement', value);
    }

    /**
    * * Field Name: Guidance
    * * Display Name: Guidance
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Advice to applicants and reviewers on how the requirement is met and judged.
    */
    get Guidance(): string | null {
        return this.Get('Guidance');
    }
    set Guidance(value: string | null) {
        this.Set('Guidance', value);
    }

    /**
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
    * * Description: What an applicant gives in answer: a yes or no attestation, a written narrative, supporting evidence, or a combination.
    */
    get ResponseType(): 'Assessment' | 'Attestation' | 'Composite' | 'Evidence' | 'Narrative' {
        return this.Get('ResponseType');
    }
    set ResponseType(value: 'Assessment' | 'Attestation' | 'Composite' | 'Evidence' | 'Narrative') {
        this.Set('ResponseType', value);
    }

    /**
    * * Field Name: IntakeMode
    * * Display Name: Intake Mode
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Manual
    * * Value List Type: List
    * * Possible Values 
    *   * Locate
    *   * Manual
    *   * Prefill
    * * Description: How the answer is gathered: typed by the applicant, located in their uploaded documents, or drafted for them to confirm.
    */
    get IntakeMode(): 'Locate' | 'Manual' | 'Prefill' {
        return this.Get('IntakeMode');
    }
    set IntakeMode(value: 'Locate' | 'Manual' | 'Prefill') {
        this.Set('IntakeMode', value);
    }

    /**
    * * Field Name: EvaluationMode
    * * Display Name: Evaluation Mode
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Human Only
    * * Value List Type: List
    * * Possible Values 
    *   * AI Assisted
    *   * AI Automated
    *   * Human Only
    * * Description: How far AI takes part in judging the answer. It is never edited directly; it changes only through evidence-gated promotion.
    */
    get EvaluationMode(): 'AI Assisted' | 'AI Automated' | 'Human Only' {
        return this.Get('EvaluationMode');
    }
    set EvaluationMode(value: 'AI Assisted' | 'AI Automated' | 'Human Only') {
        this.Set('EvaluationMode', value);
    }

    /**
    * * Field Name: IsInterpretive
    * * Display Name: Is Interpretive
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether meeting the standard is a matter of judgment. An interpretive standard is always reviewed by people.
    */
    get IsInterpretive(): boolean {
        return this.Get('IsInterpretive');
    }
    set IsInterpretive(value: boolean) {
        this.Set('IsInterpretive', value);
    }

    /**
    * * Field Name: IsEligibility
    * * Display Name: Is Eligibility
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether the standard decides if an applicant may apply at all.
    */
    get IsEligibility(): boolean {
        return this.Get('IsEligibility');
    }
    set IsEligibility(value: boolean) {
        this.Set('IsEligibility', value);
    }

    /**
    * * Field Name: IsNewForVersion
    * * Display Name: Is New For Version
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether the standard was added in this version and so has no answer to carry forward from an earlier one.
    */
    get IsNewForVersion(): boolean {
        return this.Get('IsNewForVersion');
    }
    set IsNewForVersion(value: boolean) {
        this.Set('IsNewForVersion', value);
    }

    /**
    * * Field Name: EvidenceHint
    * * Display Name: Evidence Hint
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Where the supporting evidence is usually found, for example the name of a document.
    */
    get EvidenceHint(): string | null {
        return this.Get('EvidenceHint');
    }
    set EvidenceHint(value: string | null) {
        this.Set('EvidenceHint', value);
    }

    /**
    * * Field Name: LineageKey
    * * Display Name: Lineage Key
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newid()
    * * Description: Identifies the same requirement across versions of a program. A copy of a standard in a later version keeps this value.
    */
    get LineageKey(): string {
        return this.Get('LineageKey');
    }
    set LineageKey(value: string) {
        this.Set('LineageKey', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: The position of the standard within its section, lowest first.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: AssessmentTiming
    * * Display Name: Assessment Timing
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Before Submission
    *   * During Review
    * * Description: When an Assessment standard is satisfied: Before Submission (gates submit) or During Review (gates leaving In Review).
    */
    get AssessmentTiming(): 'Before Submission' | 'During Review' | null {
        return this.Get('AssessmentTiming');
    }
    set AssessmentTiming(value: 'Before Submission' | 'During Review' | null) {
        this.Set('AssessmentTiming', value);
    }

    /**
    * * Field Name: PassingScore
    * * Display Name: Passing Score
    * * SQL Data Type: decimal(5, 4)
    * * Description: Normalized passing threshold from 0 to 1 for an Assessment standard, or NULL when pass/fail is determined externally.
    */
    get PassingScore(): number | null {
        return this.Get('PassingScore');
    }
    set PassingScore(value: number | null) {
        this.Set('PassingScore', value);
    }

    /**
    * * Field Name: RubricID
    * * Display Name: Rubric
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Rubrics (vwRubrics.ID)
    * * Description: Optional MemberJunction Rubric used to score an oral board or rubric-backed assessment standard.
    */
    get RubricID(): string | null {
        return this.Get('RubricID');
    }
    set RubricID(value: string | null) {
        this.Set('RubricID', value);
    }

    /**
    * * Field Name: Section
    * * Display Name: Section
    * * SQL Data Type: nvarchar(255)
    */
    get Section(): string | null {
        return this.Get('Section');
    }

    /**
    * * Field Name: ProgramVersion
    * * Display Name: Program Version
    * * SQL Data Type: nvarchar(50)
    */
    get ProgramVersion(): string | null {
        return this.Get('ProgramVersion');
    }

    /**
    * * Field Name: Rubric
    * * Display Name: Rubric Name
    * * SQL Data Type: nvarchar(255)
    */
    get Rubric(): string | null {
        return this.Get('Rubric');
    }
}


/**
 * MJ_BizApps_Credentialing: Subject Contacts - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: SubjectContact
 * * Base View: vwSubjectContacts
 * * @description A user authorized to act for a credentialing subject on its applications and evidence.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Subject Contacts')
export class mjBizAppsCredentialingSubjectContactEntity extends BaseEntity<mjBizAppsCredentialingSubjectContactEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Subject Contacts record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Subject Contacts record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingSubjectContactEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The credentialing subject this contact acts for.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: UserID
    * * Display Name: User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The MemberJunction user account of this contact.
    */
    get UserID(): string {
        return this.Get('UserID');
    }
    set UserID(value: string) {
        this.Set('UserID', value);
    }

    /**
    * * Field Name: ContactRole
    * * Display Name: Contact Role
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Primary
    * * Value List Type: List
    * * Possible Values 
    *   * Primary
    *   * Staff
    * * Description: Whether this contact is the primary applicant contact or supporting staff.
    */
    get ContactRole(): 'Primary' | 'Staff' {
        return this.Get('ContactRole');
    }
    set ContactRole(value: 'Primary' | 'Staff') {
        this.Set('ContactRole', value);
    }

    /**
    * * Field Name: InvitedByUserID
    * * Display Name: Invited By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The staff user who most recently invited this contact.
    */
    get InvitedByUserID(): string {
        return this.Get('InvitedByUserID');
    }
    set InvitedByUserID(value: string) {
        this.Set('InvitedByUserID', value);
    }

    /**
    * * Field Name: LastInvitedAt
    * * Display Name: Last Invited At
    * * SQL Data Type: datetimeoffset
    * * Description: When this contact was most recently invited.
    */
    get LastInvitedAt(): Date {
        return this.Get('LastInvitedAt');
    }
    set LastInvitedAt(value: Date) {
        this.Set('LastInvitedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: User
    * * Display Name: User
    * * SQL Data Type: nvarchar(100)
    */
    get User(): string | null {
        return this.Get('User');
    }

    /**
    * * Field Name: InvitedByUser
    * * Display Name: Invited By User
    * * SQL Data Type: nvarchar(100)
    */
    get InvitedByUser(): string | null {
        return this.Get('InvitedByUser');
    }
}


/**
 * MJ_BizApps_Credentialing: Subjects - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: Subject
 * * Base View: vwSubjects
 * * @description A person or organization being credentialed by an accrediting organization.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Subjects')
export class mjBizAppsCredentialingSubjectEntity extends BaseEntity<mjBizAppsCredentialingSubjectEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Subjects record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Subjects record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingSubjectEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: AccreditingOrganizationID
    * * Display Name: Accrediting Organization ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Accrediting Organizations (vwAccreditingOrganizations.ID)
    * * Description: The accrediting organization that owns this subject record. Cannot be changed after creation.
    */
    get AccreditingOrganizationID(): string {
        return this.Get('AccreditingOrganizationID');
    }
    set AccreditingOrganizationID(value: string) {
        this.Set('AccreditingOrganizationID', value);
    }

    /**
    * * Field Name: SubjectType
    * * Display Name: Subject Type
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Organization
    *   * Person
    * * Description: Whether this subject is a person or an organization.
    */
    get SubjectType(): 'Organization' | 'Person' {
        return this.Get('SubjectType');
    }
    set SubjectType(value: 'Organization' | 'Person') {
        this.Set('SubjectType', value);
    }

    /**
    * * Field Name: DisplayName
    * * Display Name: Display Name
    * * SQL Data Type: nvarchar(255)
    * * Description: The subject's name shown on applications and certificates, unique within its accrediting organization.
    */
    get DisplayName(): string {
        return this.Get('DisplayName');
    }
    set DisplayName(value: string) {
        this.Set('DisplayName', value);
    }

    /**
    * * Field Name: PrimaryEmail
    * * Display Name: Primary Email
    * * SQL Data Type: nvarchar(255)
    * * Description: The primary contact email address for this subject.
    */
    get PrimaryEmail(): string {
        return this.Get('PrimaryEmail');
    }
    set PrimaryEmail(value: string) {
        this.Set('PrimaryEmail', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
    * * Description: Whether this subject is active or inactive.
    */
    get Status(): 'Active' | 'Inactive' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Inactive') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: PartyEntityID
    * * Display Name: Party Entity ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
    * * Description: The host system entity whose record represents this subject, when linked to a host record.
    */
    get PartyEntityID(): string | null {
        return this.Get('PartyEntityID');
    }
    set PartyEntityID(value: string | null) {
        this.Set('PartyEntityID', value);
    }

    /**
    * * Field Name: PartyRecordID
    * * Display Name: Party Record ID
    * * SQL Data Type: nvarchar(450)
    * * Description: The primary key value of the host system party record referenced by PartyEntityID.
    */
    get PartyRecordID(): string | null {
        return this.Get('PartyRecordID');
    }
    set PartyRecordID(value: string | null) {
        this.Set('PartyRecordID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ImportBatchID
    * * Display Name: Import Batch ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Import Batches (vwImportBatches.ID)
    * * Description: Import batch that created this subject, when imported.
    */
    get ImportBatchID(): string | null {
        return this.Get('ImportBatchID');
    }
    set ImportBatchID(value: string | null) {
        this.Set('ImportBatchID', value);
    }

    /**
    * * Field Name: ImportKey
    * * Display Name: Import Key
    * * SQL Data Type: nvarchar(200)
    * * Description: Source key within the import batch for resumable idempotency.
    */
    get ImportKey(): string | null {
        return this.Get('ImportKey');
    }
    set ImportKey(value: string | null) {
        this.Set('ImportKey', value);
    }

    /**
    * * Field Name: AccreditingOrganization
    * * Display Name: Accrediting Organization
    * * SQL Data Type: nvarchar(255)
    */
    get AccreditingOrganization(): string | null {
        return this.Get('AccreditingOrganization');
    }

    /**
    * * Field Name: PartyEntity
    * * Display Name: Party Entity
    * * SQL Data Type: nvarchar(255)
    */
    get PartyEntity(): string | null {
        return this.Get('PartyEntity');
    }

    /**
    * * Field Name: ImportBatch
    * * Display Name: Import Batch
    * * SQL Data Type: nvarchar(255)
    */
    get ImportBatch(): string | null {
        return this.Get('ImportBatch');
    }
}


/**
 * MJ_BizApps_Credentialing: Sweep Runs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: SweepRun
 * * Base View: vwSweepRuns
 * * @description Database arbitration record ensuring periodic sweep steps run once per UTC slot across servers.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Sweep Runs')
export class mjBizAppsCredentialingSweepRunEntity extends BaseEntity<mjBizAppsCredentialingSweepRunEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Sweep Runs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Sweep Runs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingSweepRunEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: StepName
    * * Display Name: Step Name
    * * SQL Data Type: nvarchar(50)
    * * Description: Name of the periodic sweep step.
    */
    get StepName(): string {
        return this.Get('StepName');
    }
    set StepName(value: string) {
        this.Set('StepName', value);
    }

    /**
    * * Field Name: Slot
    * * Display Name: Slot
    * * SQL Data Type: nvarchar(20)
    * * Description: UTC time slot identifier (e.g., YYYY-MM-DDTHH) arbitraged by this row.
    */
    get Slot(): string {
        return this.Get('Slot');
    }
    set Slot(value: string) {
        this.Set('Slot', value);
    }

    /**
    * * Field Name: ClaimID
    * * Display Name: Claim ID
    * * SQL Data Type: uniqueidentifier
    * * Description: Unique identifier of the worker claim executing this slot.
    */
    get ClaimID(): string {
        return this.Get('ClaimID');
    }
    set ClaimID(value: string) {
        this.Set('ClaimID', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the sweep slot claim started.
    */
    get StartedAt(): Date {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: FinishedAt
    * * Display Name: Finished At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the sweep slot finished, or NULL while running.
    */
    get FinishedAt(): Date | null {
        return this.Get('FinishedAt');
    }
    set FinishedAt(value: Date | null) {
        this.Set('FinishedAt', value);
    }

    /**
    * * Field Name: Outcome
    * * Display Name: Outcome
    * * SQL Data Type: nvarchar(500)
    * * Description: Summary outcome or error recorded for this sweep slot.
    */
    get Outcome(): string | null {
        return this.Get('Outcome');
    }
    set Outcome(value: string | null) {
        this.Set('Outcome', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Credentialing: Team Report Findings - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: TeamReportFinding
 * * Base View: vwTeamReportFindings
 * * @description An ordered review observation selected for inclusion in a team report.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Team Report Findings')
export class mjBizAppsCredentialingTeamReportFindingEntity extends BaseEntity<mjBizAppsCredentialingTeamReportFindingEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Team Report Findings record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Team Report Findings record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingTeamReportFindingEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the team report finding link.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: TeamReportID
    * * Display Name: Team Report
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Team Reports (vwTeamReports.ID)
    * * Description: The team report that includes this observation.
    */
    get TeamReportID(): string {
        return this.Get('TeamReportID');
    }
    set TeamReportID(value: string) {
        this.Set('TeamReportID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the team report, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewObservationID
    * * Display Name: Review Observation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Observations (vwReviewObservations.ID)
    * * Description: The review observation included in the report.
    */
    get ReviewObservationID(): string {
        return this.Get('ReviewObservationID');
    }
    set ReviewObservationID(value: string) {
        this.Set('ReviewObservationID', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Display order of this finding within the report.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewObservation
    * * Display Name: Review Observation
    * * SQL Data Type: nvarchar(20)
    */
    get ReviewObservation(): string | null {
        return this.Get('ReviewObservation');
    }
}


/**
 * MJ_BizApps_Credentialing: Team Reports - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialing
 * * Base Table: TeamReport
 * * Base View: vwTeamReports
 * * @description Formal report authored by a review team chair and released by staff to the applicant.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Credentialing: Team Reports')
export class mjBizAppsCredentialingTeamReportEntity extends BaseEntity<mjBizAppsCredentialingTeamReportEntityType> {
    /**
    * Loads the MJ_BizApps_Credentialing: Team Reports record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Credentialing: Team Reports record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingTeamReportEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier for the team report.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ApplicationID
    * * Display Name: Application
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Applications (vwApplications.ID)
    * * Description: The application this team report covers.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: SubjectID
    * * Display Name: Subject
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Subjects (vwSubjects.ID)
    * * Description: The subject of the application, server-set.
    */
    get SubjectID(): string {
        return this.Get('SubjectID');
    }
    set SubjectID(value: string) {
        this.Set('SubjectID', value);
    }

    /**
    * * Field Name: ReviewTeamID
    * * Display Name: Review Team
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Credentialing: Review Teams (vwReviewTeams.ID)
    * * Description: The review team that authored this report (at most one report per team).
    */
    get ReviewTeamID(): string {
        return this.Get('ReviewTeamID');
    }
    set ReviewTeamID(value: string) {
        this.Set('ReviewTeamID', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Narrative body of the team report.
    */
    get Body(): string {
        return this.Get('Body');
    }
    set Body(value: string) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Draft
    *   * Released
    *   * Submitted
    * * Description: Workflow state of the report: Draft, Submitted, or Released.
    */
    get Status(): 'Draft' | 'Released' | 'Submitted' {
        return this.Get('Status');
    }
    set Status(value: 'Draft' | 'Released' | 'Submitted') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: SubmittedByUserID
    * * Display Name: Submitted By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Team chair user who submitted the report, or NULL while Draft.
    */
    get SubmittedByUserID(): string | null {
        return this.Get('SubmittedByUserID');
    }
    set SubmittedByUserID(value: string | null) {
        this.Set('SubmittedByUserID', value);
    }

    /**
    * * Field Name: SubmittedAt
    * * Display Name: Submitted At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the chair submitted the report.
    */
    get SubmittedAt(): Date | null {
        return this.Get('SubmittedAt');
    }
    set SubmittedAt(value: Date | null) {
        this.Set('SubmittedAt', value);
    }

    /**
    * * Field Name: ReleasedByUserID
    * * Display Name: Released By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Staff user who released the report to the applicant, or NULL before release.
    */
    get ReleasedByUserID(): string | null {
        return this.Get('ReleasedByUserID');
    }
    set ReleasedByUserID(value: string | null) {
        this.Set('ReleasedByUserID', value);
    }

    /**
    * * Field Name: ReleasedAt
    * * Display Name: Released At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when staff released the report to the applicant.
    */
    get ReleasedAt(): Date | null {
        return this.Get('ReleasedAt');
    }
    set ReleasedAt(value: Date | null) {
        this.Set('ReleasedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Application
    * * Display Name: Application Name
    * * SQL Data Type: nvarchar(200)
    */
    get Application(): string | null {
        return this.Get('Application');
    }

    /**
    * * Field Name: Subject
    * * Display Name: Subject
    * * SQL Data Type: nvarchar(255)
    */
    get Subject(): string | null {
        return this.Get('Subject');
    }

    /**
    * * Field Name: ReviewTeam
    * * Display Name: Review Team Name
    * * SQL Data Type: nvarchar(200)
    */
    get ReviewTeam(): string | null {
        return this.Get('ReviewTeam');
    }

    /**
    * * Field Name: SubmittedByUser
    * * Display Name: Submitted By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get SubmittedByUser(): string | null {
        return this.Get('SubmittedByUser');
    }

    /**
    * * Field Name: ReleasedByUser
    * * Display Name: Released By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get ReleasedByUser(): string | null {
        return this.Get('ReleasedByUser');
    }
}
