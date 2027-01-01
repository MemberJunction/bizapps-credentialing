import { BaseEntity, EntitySaveOptions, EntityDeleteOptions, CompositeKey, ValidationResult, ValidationErrorInfo, ValidationErrorType, Metadata, ProviderType, DatabaseProviderBase, RunView } from "@memberjunction/core";
import { RegisterClass } from "@memberjunction/global";
export * from '../schemas/__mj_BizAppsCredentialingCaliber.js';
import type {
  mjBizAppsCredentialingCaliberInterviewInviteEntityType,
  mjBizAppsCredentialingCaliberInterviewStandardEntityType,
  mjBizAppsCredentialingCaliberVisitInterviewInviteEntityType
} from '../schemas/__mj_BizAppsCredentialingCaliber.js';

/**
 * Credentialing Caliber: Interview Invites - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialingCaliber
 * * Base Table: InterviewInvite
 * * Base View: vwInterviewInvites
 * * @description One Caliber interview invitation for one assessment standard of one application: pending (InviteScopeID and SentAt NULL) while it is minted and mailed, then sent. Holds the invite scope, never the invite token. At most one per application and standard.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'Credentialing Caliber: Interview Invites')
export class mjBizAppsCredentialingCaliberInterviewInviteEntity extends BaseEntity<mjBizAppsCredentialingCaliberInterviewInviteEntityType> {
    /**
    * Loads the Credentialing Caliber: Interview Invites record from the database
    * @param ID: string - primary key value to load the Credentialing Caliber: Interview Invites record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCaliberInterviewInviteEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for Credentialing Caliber: Interview Invites entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: SentAt and InviteScopeID must either both be provided or both be empty, ensuring that a sent timestamp is always paired with an invite scope
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateSentAtAndInviteScopeIDPresence(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * SentAt and InviteScopeID must either both be provided or both be empty, ensuring that a sent timestamp is always paired with an invite scope
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateSentAtAndInviteScopeIDPresence(result: ValidationResult) {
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
    * * Description: The Credentialing application invited (MJ_BizApps_Credentialing: Applications.ID; a loose reference). Also the Caliber subject ID of the invite.
    */
    get ApplicationID(): string {
        return this.Get('ApplicationID');
    }
    set ApplicationID(value: string) {
        this.Set('ApplicationID', value);
    }

    /**
    * * Field Name: StandardID
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Description: The Assessment standard the interview result is recorded on (MJ_BizApps_Credentialing: Standards.ID; a loose reference).
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: InviteScopeID
    * * Display Name: Invite Scope
    * * SQL Data Type: uniqueidentifier
    * * Description: The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference), or NULL while the invitation is pending. The review driver finds this row from the session's scope.
    */
    get InviteScopeID(): string | null {
        return this.Get('InviteScopeID');
    }
    set InviteScopeID(value: string | null) {
        this.Set('InviteScopeID', value);
    }

    /**
    * * Field Name: CaliberStepID
    * * Display Name: Caliber Step
    * * SQL Data Type: uniqueidentifier
    * * Description: The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference).
    */
    get CaliberStepID(): string {
        return this.Get('CaliberStepID');
    }
    set CaliberStepID(value: string) {
        this.Set('CaliberStepID', value);
    }

    /**
    * * Field Name: SentAt
    * * Display Name: Sent At
    * * SQL Data Type: datetimeoffset
    * * Description: When the invitation was mailed, or NULL while it is pending (recorded, not yet minted and mailed).
    */
    get SentAt(): Date | null {
        return this.Get('SentAt');
    }
    set SentAt(value: Date | null) {
        this.Set('SentAt', value);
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
 * Credentialing Caliber: Interview Standards - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialingCaliber
 * * Base Table: InterviewStandard
 * * Base View: vwInterviewStandards
 * * @description Maps a Credentialing Assessment standard to the Caliber Step whose interview satisfies it. One mapping per standard.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'Credentialing Caliber: Interview Standards')
export class mjBizAppsCredentialingCaliberInterviewStandardEntity extends BaseEntity<mjBizAppsCredentialingCaliberInterviewStandardEntityType> {
    /**
    * Loads the Credentialing Caliber: Interview Standards record from the database
    * @param ID: string - primary key value to load the Credentialing Caliber: Interview Standards record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCaliberInterviewStandardEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for Credentialing Caliber: Interview Standards entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * InviteTTLHours: Invite TTL hours must be greater than 0 when specified
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateInviteTTLHoursPositive(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Invite TTL hours must be greater than 0 when specified
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateInviteTTLHoursPositive(result: ValidationResult) {
    	if (this.InviteTTLHours != null && this.InviteTTLHours <= 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"InviteTTLHours",
    			"Invite TTL hours must be greater than 0.",
    			this.InviteTTLHours,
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
    * * Display Name: Standard
    * * SQL Data Type: uniqueidentifier
    * * Description: The Credentialing Assessment standard (MJ_BizApps_Credentialing: Standards.ID; a loose reference, not a foreign key).
    */
    get StandardID(): string {
        return this.Get('StandardID');
    }
    set StandardID(value: string) {
        this.Set('StandardID', value);
    }

    /**
    * * Field Name: CaliberStepID
    * * Display Name: Caliber Step
    * * SQL Data Type: uniqueidentifier
    * * Description: The Caliber Step whose interview the applicant is invited to (Caliber: Steps.ID; a loose reference, not a foreign key). The Step selects the Credentialing review driver in its DriverOverrides.
    */
    get CaliberStepID(): string {
        return this.Get('CaliberStepID');
    }
    set CaliberStepID(value: string) {
        this.Set('CaliberStepID', value);
    }

    /**
    * * Field Name: InviteTTLHours
    * * Display Name: Invite TTL Hours
    * * SQL Data Type: int
    * * Description: Lifetime of the invite in hours, or NULL to use the Caliber Step's own invite lifetime.
    */
    get InviteTTLHours(): number | null {
        return this.Get('InviteTTLHours');
    }
    set InviteTTLHours(value: number | null) {
        this.Set('InviteTTLHours', value);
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
 * Credentialing Caliber: Visit Interview Invites - strongly typed entity sub-class
 * * Schema: __mj_BizAppsCredentialingCaliber
 * * Base Table: VisitInterviewInvite
 * * Base View: vwVisitInterviewInvites
 * * @description One row per link sent to a person interviewed for a site visit; asking again adds a row; the row is the interview's subject in Caliber, because Caliber's attempt limit counts per subject; never holds the invite token. The scope is recorded before the mail goes out, so InviteScopeID can be set while SentAt is NULL.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'Credentialing Caliber: Visit Interview Invites')
export class mjBizAppsCredentialingCaliberVisitInterviewInviteEntity extends BaseEntity<mjBizAppsCredentialingCaliberVisitInterviewInviteEntityType> {
    /**
    * Loads the Credentialing Caliber: Visit Interview Invites record from the database
    * @param ID: string - primary key value to load the Credentialing Caliber: Visit Interview Invites record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsCredentialingCaliberVisitInterviewInviteEntity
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
    * * Description: Unique identifier for the visit interview invite. Also the Caliber subject ID of the invite.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SiteVisitInterviewID
    * * Display Name: Site Visit Interview ID
    * * SQL Data Type: uniqueidentifier
    * * Description: The Credentialing site visit interview this link is for (MJ_BizApps_Credentialing: Site Visit Interviews.ID; a loose reference, not a foreign key).
    */
    get SiteVisitInterviewID(): string {
        return this.Get('SiteVisitInterviewID');
    }
    set SiteVisitInterviewID(value: string) {
        this.Set('SiteVisitInterviewID', value);
    }

    /**
    * * Field Name: CaliberStepID
    * * Display Name: Caliber Step ID
    * * SQL Data Type: uniqueidentifier
    * * Description: The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference, not a foreign key).
    */
    get CaliberStepID(): string {
        return this.Get('CaliberStepID');
    }
    set CaliberStepID(value: string) {
        this.Set('CaliberStepID', value);
    }

    /**
    * * Field Name: InviteScopeID
    * * Display Name: Invite Scope ID
    * * SQL Data Type: uniqueidentifier
    * * Description: The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference, not a foreign key), or NULL before minting finishes. Recorded before mail is sent so a failed send can still be turned off.
    */
    get InviteScopeID(): string | null {
        return this.Get('InviteScopeID');
    }
    set InviteScopeID(value: string | null) {
        this.Set('InviteScopeID', value);
    }

    /**
    * * Field Name: SentAt
    * * Display Name: Sent At
    * * SQL Data Type: datetimeoffset
    * * Description: When the invitation was mailed, or NULL while it has not been sent yet.
    */
    get SentAt(): Date | null {
        return this.Get('SentAt');
    }
    set SentAt(value: Date | null) {
        this.Set('SentAt', value);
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
