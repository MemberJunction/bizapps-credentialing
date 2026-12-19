/********************************************************************************
* ALL ENTITIES - TypeGraphQL Type Class Definition - AUTO GENERATED FILE
* Generated Entities and Resolvers for Server
*
*   >>> DO NOT MODIFY THIS FILE!!!!!!!!!!!!
*   >>> YOUR CHANGES WILL BE OVERWRITTEN
*   >>> THE NEXT TIME THIS FILE IS GENERATED
*
**********************************************************************************/
import { Arg, Ctx, Int, Query, Resolver, Field, Float, ObjectType, InputType, Mutation,
            PubSub, PubSubEngine, ResolverBase, RunViewByIDInput, RunViewByNameInput, RunDynamicViewInput,
            AppContext, KeyValuePairInput, DeleteOptionsInput, GraphQLTimestamp as Timestamp,
            GetReadOnlyProvider, GetReadWriteProvider, RestoreContextInput } from '@memberjunction/server';
import { Metadata, EntityPermissionType, CompositeKey, UserInfo } from '@memberjunction/core'

import { MaxLength } from 'class-validator';
import * as mj_core_schema_server_object_types from '@memberjunction/server'


import { mjBizAppsCredentialingvwCredentialRegistryEntity, mjBizAppsCredentialingAccreditingOrganizationEntity, mjBizAppsCredentialingAgreementStatisticEntity, mjBizAppsCredentialingApplicationCheckEntity, mjBizAppsCredentialingApplicationClockPauseEntity, mjBizAppsCredentialingApplicationDocumentEntity, mjBizAppsCredentialingApplicationStageChangeEntity, mjBizAppsCredentialingApplicationStandardScopeEntity, mjBizAppsCredentialingApplicationEntity, mjBizAppsCredentialingAssessmentResultEntity, mjBizAppsCredentialingCommitteeObjectionEntity, mjBizAppsCredentialingCredentialScopeEntity, mjBizAppsCredentialingCredentialStatusChangeEntity, mjBizAppsCredentialingCredentialEntity, mjBizAppsCredentialingCycleEntity, mjBizAppsCredentialingDecisionConditionStandardEntity, mjBizAppsCredentialingDecisionConditionEntity, mjBizAppsCredentialingDecisionScopeEntity, mjBizAppsCredentialingDecisionEntity, mjBizAppsCredentialingDocumentAttestationEntity, mjBizAppsCredentialingDocumentRequirementEntity, mjBizAppsCredentialingEvaluationMatchEntity, mjBizAppsCredentialingEvaluationRunEntity, mjBizAppsCredentialingEvidenceDocumentEntity, mjBizAppsCredentialingExtractionEntity, mjBizAppsCredentialingHookRunEntity, mjBizAppsCredentialingImportBatchEntity, mjBizAppsCredentialingMessageReleaseEntity, mjBizAppsCredentialingModeChangeEntity, mjBizAppsCredentialingNotificationLogEntity, mjBizAppsCredentialingObservationReactionEntity, mjBizAppsCredentialingOralBoardSessionEntity, mjBizAppsCredentialingOrganizationMembershipEntity, mjBizAppsCredentialingOrganizationReviewerEntity, mjBizAppsCredentialingOrganizationSignatoryEntity, mjBizAppsCredentialingOrganizationTemplateEntity, mjBizAppsCredentialingPanelVoteEntity, mjBizAppsCredentialingProgramOutcomeEntity, mjBizAppsCredentialingProgramVersionHookEntity, mjBizAppsCredentialingProgramVersionStageEntity, mjBizAppsCredentialingProgramVersionEntity, mjBizAppsCredentialingProgramEntity, mjBizAppsCredentialingRecommendationEntity, mjBizAppsCredentialingReportResponseEntity, mjBizAppsCredentialingResponseCitationEntity, mjBizAppsCredentialingResponseSourceEntity, mjBizAppsCredentialingReviewAssignmentSectionEntity, mjBizAppsCredentialingReviewAssignmentEntity, mjBizAppsCredentialingReviewMessageEntity, mjBizAppsCredentialingReviewObservationEntity, mjBizAppsCredentialingReviewRunStandardEntity, mjBizAppsCredentialingReviewRunEntity, mjBizAppsCredentialingReviewTeamEntity, mjBizAppsCredentialingSectionEntity, mjBizAppsCredentialingSiteVisitEntity, mjBizAppsCredentialingStaffTaskEntity, mjBizAppsCredentialingStandardResponseEntity, mjBizAppsCredentialingStandardEntity, mjBizAppsCredentialingSubjectContactEntity, mjBizAppsCredentialingSubjectEntity, mjBizAppsCredentialingSweepRunEntity, mjBizAppsCredentialingTeamReportFindingEntity, mjBizAppsCredentialingTeamReportEntity } from '@mj-biz-apps/credentialing-entities';
    

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Accredited Credentials
//****************************************************************************
@ObjectType({ description: "Registry of the credentials held by person subjects, in every status, for verification by other apps." })
export class mjBizAppsCredentialingvwCredentialRegistry_ {
    @Field({description: "Unique identifier of the credential record."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "Unique identifier of the person holding this credential."}) 
    @MaxLength(36)
    PersonID?: string;
        
    @Field({nullable: true, description: "Unique identifier of the credentialing program under which this credential was issued."}) 
    @MaxLength(36)
    ProgramID?: string;
        
    @Field({nullable: true, description: "Prefix code of the credential issued by the program."}) 
    @MaxLength(20)
    CredentialCode?: string;
        
    @Field({nullable: true, description: "Name of the credentialing program."}) 
    @MaxLength(255)
    CredentialName?: string;
        
    @Field({nullable: true, description: "Name of the external issuing body or the accrediting organization."}) 
    @MaxLength(255)
    IssuerName?: string;
        
    @Field({nullable: true, description: "Current lifecycle status of the credential."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Effective issue or latest renewal date of the credential."}) 
    IssuedAt?: Date;
        
    @Field({nullable: true, description: "Date on which the current credential term expires."}) 
    ExpiresAt?: Date;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Accredited Credentials
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingvwCredentialRegistryViewResult {
    @Field(() => [mjBizAppsCredentialingvwCredentialRegistry_])
    Results: mjBizAppsCredentialingvwCredentialRegistry_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingvwCredentialRegistry_)
export class mjBizAppsCredentialingvwCredentialRegistryResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingvwCredentialRegistryViewResult)
    async RunmjBizAppsCredentialingvwCredentialRegistryViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingvwCredentialRegistryViewResult)
    async RunmjBizAppsCredentialingvwCredentialRegistryViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingvwCredentialRegistryViewResult)
    async RunmjBizAppsCredentialingvwCredentialRegistryDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Accredited Credentials';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingvwCredentialRegistry_, { nullable: true })
    async mjBizAppsCredentialingvwCredentialRegistry(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingvwCredentialRegistry_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Accredited Credentials', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwCredentialRegistry')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Accredited Credentials', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Accredited Credentials', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Accrediting Organizations
//****************************************************************************
@ObjectType({ description: "An accrediting body: the organization that owns credentialing programs and decides applications to them." })
export class mjBizAppsCredentialingAccreditingOrganization_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The BizApps Common organization record for this accrediting body."}) 
    @MaxLength(36)
    OrganizationID?: string;
        
    @Field({nullable: true, description: "The name of the accrediting body as shown on letters and certificates."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "What this accrediting body does and whom it accredits."}) 
    Description?: string;
        
    @Field({nullable: true, description: "Whether the accrediting body is in use. An inactive body keeps its history but takes no new work."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Organization?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Accrediting Organizations
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingAccreditingOrganizationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    OrganizationID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Accrediting Organizations
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingAccreditingOrganizationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    OrganizationID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Accrediting Organizations
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingAccreditingOrganizationViewResult {
    @Field(() => [mjBizAppsCredentialingAccreditingOrganization_])
    Results: mjBizAppsCredentialingAccreditingOrganization_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingAccreditingOrganization_)
export class mjBizAppsCredentialingAccreditingOrganizationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingAccreditingOrganizationViewResult)
    async RunmjBizAppsCredentialingAccreditingOrganizationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingAccreditingOrganizationViewResult)
    async RunmjBizAppsCredentialingAccreditingOrganizationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingAccreditingOrganizationViewResult)
    async RunmjBizAppsCredentialingAccreditingOrganizationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Accrediting Organizations';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingAccreditingOrganization_, { nullable: true })
    async mjBizAppsCredentialingAccreditingOrganization(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingAccreditingOrganization_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Accrediting Organizations', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwAccreditingOrganizations')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Accrediting Organizations', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Accrediting Organizations', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingAccreditingOrganization_)
    async CreatemjBizAppsCredentialingAccreditingOrganization(
        @Arg('input', () => CreatemjBizAppsCredentialingAccreditingOrganizationInput) input: CreatemjBizAppsCredentialingAccreditingOrganizationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Accrediting Organizations', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingAccreditingOrganization_)
    async UpdatemjBizAppsCredentialingAccreditingOrganization(
        @Arg('input', () => UpdatemjBizAppsCredentialingAccreditingOrganizationInput) input: UpdatemjBizAppsCredentialingAccreditingOrganizationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Accrediting Organizations', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingAccreditingOrganization_)
    async DeletemjBizAppsCredentialingAccreditingOrganization(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Accrediting Organizations', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Agreement Statistics
//****************************************************************************
@ObjectType({ description: "Aggregated reviewer agreement and replay floor statistics per program, standard lineage and period." })
export class mjBizAppsCredentialingAgreementStatistic_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program this statistic summarizes."}) 
    @MaxLength(36)
    ProgramID?: string;
        
    @Field({nullable: true, description: "Lineage key identifying the standard across program versions."}) 
    @MaxLength(36)
    LineageKey?: string;
        
    @Field({nullable: true, description: "Aggregation period: 'ALL' (space-padded) for lifetime totals, or YYYY-MM."}) 
    @MaxLength(7)
    Period?: string;
        
    @Field(() => Int, {nullable: true, description: "Count of current Agree and Agree With Changes reactions."}) 
    AgreeCount?: number;
        
    @Field(() => Int, {nullable: true, description: "Count of current Disagree reactions."}) 
    DisagreeCount?: number;
        
    @Field(() => Int, {nullable: true, description: "Count of distinct reacted observations included in this statistic."}) 
    ObservationCount?: number;
        
    @Field(() => Int, {nullable: true, description: "Count of distinct reviewers who reacted in this bucket."}) 
    ReviewerCount?: number;
        
    @Field(() => Float, {nullable: true, description: "Share of reactions agreeing with AI observations, or NULL when no reactions exist."}) 
    AgreeRate?: number;
        
    @Field(() => Float, {nullable: true, description: "Historical replay agreement floor recorded by the latest completed evaluation run."}) 
    ReplayFloor?: number;
        
    @Field({nullable: true, description: "Timestamp when this statistic was last computed."}) 
    ComputedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Program?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Agreement Statistics
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingAgreementStatisticInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    LineageKey?: string;

    @Field({ nullable: true })
    Period?: string;

    @Field(() => Int, { nullable: true })
    AgreeCount?: number;

    @Field(() => Int, { nullable: true })
    DisagreeCount?: number;

    @Field(() => Int, { nullable: true })
    ObservationCount?: number;

    @Field(() => Int, { nullable: true })
    ReviewerCount?: number;

    @Field(() => Float, { nullable: true })
    AgreeRate: number | null;

    @Field(() => Float, { nullable: true })
    ReplayFloor: number | null;

    @Field({ nullable: true })
    ComputedAt?: Date;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Agreement Statistics
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingAgreementStatisticInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    LineageKey?: string;

    @Field({ nullable: true })
    Period?: string;

    @Field(() => Int, { nullable: true })
    AgreeCount?: number;

    @Field(() => Int, { nullable: true })
    DisagreeCount?: number;

    @Field(() => Int, { nullable: true })
    ObservationCount?: number;

    @Field(() => Int, { nullable: true })
    ReviewerCount?: number;

    @Field(() => Float, { nullable: true })
    AgreeRate?: number | null;

    @Field(() => Float, { nullable: true })
    ReplayFloor?: number | null;

    @Field({ nullable: true })
    ComputedAt?: Date;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Agreement Statistics
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingAgreementStatisticViewResult {
    @Field(() => [mjBizAppsCredentialingAgreementStatistic_])
    Results: mjBizAppsCredentialingAgreementStatistic_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingAgreementStatistic_)
export class mjBizAppsCredentialingAgreementStatisticResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingAgreementStatisticViewResult)
    async RunmjBizAppsCredentialingAgreementStatisticViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingAgreementStatisticViewResult)
    async RunmjBizAppsCredentialingAgreementStatisticViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingAgreementStatisticViewResult)
    async RunmjBizAppsCredentialingAgreementStatisticDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Agreement Statistics';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingAgreementStatistic_, { nullable: true })
    async mjBizAppsCredentialingAgreementStatistic(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingAgreementStatistic_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Agreement Statistics', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwAgreementStatistics')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Agreement Statistics', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Agreement Statistics', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingAgreementStatistic_)
    async CreatemjBizAppsCredentialingAgreementStatistic(
        @Arg('input', () => CreatemjBizAppsCredentialingAgreementStatisticInput) input: CreatemjBizAppsCredentialingAgreementStatisticInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Agreement Statistics', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingAgreementStatistic_)
    async UpdatemjBizAppsCredentialingAgreementStatistic(
        @Arg('input', () => UpdatemjBizAppsCredentialingAgreementStatisticInput) input: UpdatemjBizAppsCredentialingAgreementStatisticInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Agreement Statistics', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingAgreementStatistic_)
    async DeletemjBizAppsCredentialingAgreementStatistic(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Agreement Statistics', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Application Checks
//****************************************************************************
@ObjectType({ description: "A check result recorded for an application at a stage, optionally tied to a ProgramVersionHook and overridden by staff." })
export class mjBizAppsCredentialingApplicationCheck_ {
    @Field({description: "Unique identifier for the application check."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this check applies to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The version hook that produced this check, or NULL for non-hook checks."}) 
    @MaxLength(36)
    ProgramVersionHookID?: string;
        
    @Field({nullable: true, description: "The hook run that recorded this check, or NULL."}) 
    @MaxLength(36)
    HookRunID?: string;
        
    @Field({nullable: true, description: "Application stage at which this check was recorded."}) 
    @MaxLength(30)
    StageCode?: string;
        
    @Field({nullable: true, description: "Display name of the check."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "Outcome of the check: Passed, Failed, or Needs Review."}) 
    @MaxLength(20)
    Result?: string;
        
    @Field({nullable: true, description: "Summary explanation of the check result."}) 
    Summary?: string;
        
    @Field({nullable: true, description: "Optional evidence document supporting this check result."}) 
    @MaxLength(36)
    EvidenceDocumentID?: string;
        
    @Field({nullable: true, description: "Timestamp when this check result was recorded."}) 
    RecordedAt?: Date;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this check is the current result for its application and hook."}) 
    IsCurrent?: boolean;
        
    @Field({nullable: true, description: "Staff user who overrode this check, or NULL if not overridden."}) 
    @MaxLength(36)
    OverriddenByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when staff overrode this check, or NULL."}) 
    OverriddenAt?: Date;
        
    @Field({nullable: true, description: "Staff-entered reason when overriding a blocking check."}) 
    OverrideReason?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ProgramVersionHook?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    HookRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    EvidenceDocument?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    OverriddenByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Checks
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingApplicationCheckInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProgramVersionHookID: string | null;

    @Field({ nullable: true })
    HookRunID: string | null;

    @Field({ nullable: true })
    StageCode?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Result?: string;

    @Field({ nullable: true })
    Summary: string | null;

    @Field({ nullable: true })
    EvidenceDocumentID: string | null;

    @Field({ nullable: true })
    RecordedAt?: Date;

    @Field(() => Boolean, { nullable: true })
    IsCurrent?: boolean;

    @Field({ nullable: true })
    OverriddenByUserID: string | null;

    @Field({ nullable: true })
    OverriddenAt: Date | null;

    @Field({ nullable: true })
    OverrideReason: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Checks
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingApplicationCheckInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProgramVersionHookID?: string | null;

    @Field({ nullable: true })
    HookRunID?: string | null;

    @Field({ nullable: true })
    StageCode?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Result?: string;

    @Field({ nullable: true })
    Summary?: string | null;

    @Field({ nullable: true })
    EvidenceDocumentID?: string | null;

    @Field({ nullable: true })
    RecordedAt?: Date;

    @Field(() => Boolean, { nullable: true })
    IsCurrent?: boolean;

    @Field({ nullable: true })
    OverriddenByUserID?: string | null;

    @Field({ nullable: true })
    OverriddenAt?: Date | null;

    @Field({ nullable: true })
    OverrideReason?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Application Checks
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingApplicationCheckViewResult {
    @Field(() => [mjBizAppsCredentialingApplicationCheck_])
    Results: mjBizAppsCredentialingApplicationCheck_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingApplicationCheck_)
export class mjBizAppsCredentialingApplicationCheckResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingApplicationCheckViewResult)
    async RunmjBizAppsCredentialingApplicationCheckViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationCheckViewResult)
    async RunmjBizAppsCredentialingApplicationCheckViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationCheckViewResult)
    async RunmjBizAppsCredentialingApplicationCheckDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Application Checks';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingApplicationCheck_, { nullable: true })
    async mjBizAppsCredentialingApplicationCheck(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingApplicationCheck_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Application Checks', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwApplicationChecks')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Application Checks', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Application Checks', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationCheck_)
    async CreatemjBizAppsCredentialingApplicationCheck(
        @Arg('input', () => CreatemjBizAppsCredentialingApplicationCheckInput) input: CreatemjBizAppsCredentialingApplicationCheckInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Application Checks', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingApplicationCheck_)
    async UpdatemjBizAppsCredentialingApplicationCheck(
        @Arg('input', () => UpdatemjBizAppsCredentialingApplicationCheckInput) input: UpdatemjBizAppsCredentialingApplicationCheckInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Application Checks', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationCheck_)
    async DeletemjBizAppsCredentialingApplicationCheck(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Application Checks', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Application Clock Pauses
//****************************************************************************
@ObjectType({ description: "A pause of the application review clock while information is requested from the applicant." })
export class mjBizAppsCredentialingApplicationClockPause_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application whose clock was paused."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Description of the information requested from the applicant."}) 
    Reason?: string;
        
    @Field({nullable: true, description: "The staff user who paused the clock."}) 
    @MaxLength(36)
    PausedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the review clock was paused."}) 
    PausedAt?: Date;
        
    @Field({nullable: true, description: "The staff user who resumed the review clock."}) 
    @MaxLength(36)
    ResumedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the review clock resumed, or NULL while paused."}) 
    ResumedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    PausedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ResumedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Clock Pauses
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingApplicationClockPauseInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Reason?: string;

    @Field({ nullable: true })
    PausedByUserID?: string;

    @Field({ nullable: true })
    PausedAt?: Date;

    @Field({ nullable: true })
    ResumedByUserID: string | null;

    @Field({ nullable: true })
    ResumedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Clock Pauses
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingApplicationClockPauseInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Reason?: string;

    @Field({ nullable: true })
    PausedByUserID?: string;

    @Field({ nullable: true })
    PausedAt?: Date;

    @Field({ nullable: true })
    ResumedByUserID?: string | null;

    @Field({ nullable: true })
    ResumedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Application Clock Pauses
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingApplicationClockPauseViewResult {
    @Field(() => [mjBizAppsCredentialingApplicationClockPause_])
    Results: mjBizAppsCredentialingApplicationClockPause_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingApplicationClockPause_)
export class mjBizAppsCredentialingApplicationClockPauseResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingApplicationClockPauseViewResult)
    async RunmjBizAppsCredentialingApplicationClockPauseViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationClockPauseViewResult)
    async RunmjBizAppsCredentialingApplicationClockPauseViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationClockPauseViewResult)
    async RunmjBizAppsCredentialingApplicationClockPauseDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Application Clock Pauses';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingApplicationClockPause_, { nullable: true })
    async mjBizAppsCredentialingApplicationClockPause(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingApplicationClockPause_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Application Clock Pauses', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwApplicationClockPauses')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Application Clock Pauses', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Application Clock Pauses', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationClockPause_)
    async CreatemjBizAppsCredentialingApplicationClockPause(
        @Arg('input', () => CreatemjBizAppsCredentialingApplicationClockPauseInput) input: CreatemjBizAppsCredentialingApplicationClockPauseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Application Clock Pauses', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingApplicationClockPause_)
    async UpdatemjBizAppsCredentialingApplicationClockPause(
        @Arg('input', () => UpdatemjBizAppsCredentialingApplicationClockPauseInput) input: UpdatemjBizAppsCredentialingApplicationClockPauseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Application Clock Pauses', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationClockPause_)
    async DeletemjBizAppsCredentialingApplicationClockPause(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Application Clock Pauses', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Application Documents
//****************************************************************************
@ObjectType({ description: "Frozen join linking a submitted application to the evidence documents and attestations in effect at submission." })
export class mjBizAppsCredentialingApplicationDocument_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The submitted application this frozen document link belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set to match Application.SubjectID."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The evidence document frozen into the application, when this entry references a file."}) 
    @MaxLength(36)
    EvidenceDocumentID?: string;
        
    @Field({nullable: true, description: "The document attestation frozen into the application, when this entry references an attestation."}) 
    @MaxLength(36)
    DocumentAttestationID?: string;
        
    @Field({nullable: true, description: "Timestamp when this document link was frozen on submission."}) 
    FrozenAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "The report response that froze this document link, or NULL when frozen at initial submission."}) 
    @MaxLength(36)
    ReportResponseID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    EvidenceDocument?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Documents
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingApplicationDocumentInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    EvidenceDocumentID: string | null;

    @Field({ nullable: true })
    DocumentAttestationID: string | null;

    @Field({ nullable: true })
    FrozenAt?: Date;

    @Field({ nullable: true })
    ReportResponseID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Documents
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingApplicationDocumentInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    EvidenceDocumentID?: string | null;

    @Field({ nullable: true })
    DocumentAttestationID?: string | null;

    @Field({ nullable: true })
    FrozenAt?: Date;

    @Field({ nullable: true })
    ReportResponseID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Application Documents
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingApplicationDocumentViewResult {
    @Field(() => [mjBizAppsCredentialingApplicationDocument_])
    Results: mjBizAppsCredentialingApplicationDocument_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingApplicationDocument_)
export class mjBizAppsCredentialingApplicationDocumentResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingApplicationDocumentViewResult)
    async RunmjBizAppsCredentialingApplicationDocumentViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationDocumentViewResult)
    async RunmjBizAppsCredentialingApplicationDocumentViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationDocumentViewResult)
    async RunmjBizAppsCredentialingApplicationDocumentDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Application Documents';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingApplicationDocument_, { nullable: true })
    async mjBizAppsCredentialingApplicationDocument(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingApplicationDocument_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Application Documents', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwApplicationDocuments')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Application Documents', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Application Documents', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationDocument_)
    async CreatemjBizAppsCredentialingApplicationDocument(
        @Arg('input', () => CreatemjBizAppsCredentialingApplicationDocumentInput) input: CreatemjBizAppsCredentialingApplicationDocumentInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Application Documents', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingApplicationDocument_)
    async UpdatemjBizAppsCredentialingApplicationDocument(
        @Arg('input', () => UpdatemjBizAppsCredentialingApplicationDocumentInput) input: UpdatemjBizAppsCredentialingApplicationDocumentInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Application Documents', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationDocument_)
    async DeletemjBizAppsCredentialingApplicationDocument(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Application Documents', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Application Stage Changes
//****************************************************************************
@ObjectType({ description: "Append-only history of workflow stage transitions on an application." })
export class mjBizAppsCredentialingApplicationStageChange_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application whose stage changed."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Application status prior to this transition."}) 
    @MaxLength(30)
    FromStatus?: string;
        
    @Field({nullable: true, description: "Application status after this transition."}) 
    @MaxLength(30)
    ToStatus?: string;
        
    @Field({nullable: true, description: "The user who triggered the transition, or NULL when performed by the automated sweep."}) 
    @MaxLength(36)
    ChangedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the stage transition occurred."}) 
    ChangedAt?: Date;
        
    @Field({nullable: true, description: "Optional note recorded with this transition."}) 
    Note?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ChangedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Stage Changes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingApplicationStageChangeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    FromStatus?: string;

    @Field({ nullable: true })
    ToStatus?: string;

    @Field({ nullable: true })
    ChangedByUserID: string | null;

    @Field({ nullable: true })
    ChangedAt?: Date;

    @Field({ nullable: true })
    Note: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Stage Changes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingApplicationStageChangeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    FromStatus?: string;

    @Field({ nullable: true })
    ToStatus?: string;

    @Field({ nullable: true })
    ChangedByUserID?: string | null;

    @Field({ nullable: true })
    ChangedAt?: Date;

    @Field({ nullable: true })
    Note?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Application Stage Changes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingApplicationStageChangeViewResult {
    @Field(() => [mjBizAppsCredentialingApplicationStageChange_])
    Results: mjBizAppsCredentialingApplicationStageChange_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingApplicationStageChange_)
export class mjBizAppsCredentialingApplicationStageChangeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingApplicationStageChangeViewResult)
    async RunmjBizAppsCredentialingApplicationStageChangeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationStageChangeViewResult)
    async RunmjBizAppsCredentialingApplicationStageChangeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationStageChangeViewResult)
    async RunmjBizAppsCredentialingApplicationStageChangeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Application Stage Changes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingApplicationStageChange_, { nullable: true })
    async mjBizAppsCredentialingApplicationStageChange(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingApplicationStageChange_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Application Stage Changes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwApplicationStageChanges')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Application Stage Changes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Application Stage Changes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationStageChange_)
    async CreatemjBizAppsCredentialingApplicationStageChange(
        @Arg('input', () => CreatemjBizAppsCredentialingApplicationStageChangeInput) input: CreatemjBizAppsCredentialingApplicationStageChangeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Application Stage Changes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingApplicationStageChange_)
    async UpdatemjBizAppsCredentialingApplicationStageChange(
        @Arg('input', () => UpdatemjBizAppsCredentialingApplicationStageChangeInput) input: UpdatemjBizAppsCredentialingApplicationStageChangeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Application Stage Changes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationStageChange_)
    async DeletemjBizAppsCredentialingApplicationStageChange(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Application Stage Changes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Application Standard Scopes
//****************************************************************************
@ObjectType({ description: "Subset of a version's standards included in a follow-up application." })
export class mjBizAppsCredentialingApplicationStandardScope_ {
    @Field({description: "Unique identifier for the application standard scope entry."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The follow-up application whose scope includes this standard."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The version standard included in this follow-up application."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Standard Scopes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingApplicationStandardScopeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Application Standard Scopes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingApplicationStandardScopeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Application Standard Scopes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingApplicationStandardScopeViewResult {
    @Field(() => [mjBizAppsCredentialingApplicationStandardScope_])
    Results: mjBizAppsCredentialingApplicationStandardScope_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingApplicationStandardScope_)
export class mjBizAppsCredentialingApplicationStandardScopeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingApplicationStandardScopeViewResult)
    async RunmjBizAppsCredentialingApplicationStandardScopeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationStandardScopeViewResult)
    async RunmjBizAppsCredentialingApplicationStandardScopeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationStandardScopeViewResult)
    async RunmjBizAppsCredentialingApplicationStandardScopeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Application Standard Scopes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingApplicationStandardScope_, { nullable: true })
    async mjBizAppsCredentialingApplicationStandardScope(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingApplicationStandardScope_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Application Standard Scopes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwApplicationStandardScopes')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Application Standard Scopes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Application Standard Scopes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationStandardScope_)
    async CreatemjBizAppsCredentialingApplicationStandardScope(
        @Arg('input', () => CreatemjBizAppsCredentialingApplicationStandardScopeInput) input: CreatemjBizAppsCredentialingApplicationStandardScopeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Application Standard Scopes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingApplicationStandardScope_)
    async UpdatemjBizAppsCredentialingApplicationStandardScope(
        @Arg('input', () => UpdatemjBizAppsCredentialingApplicationStandardScopeInput) input: UpdatemjBizAppsCredentialingApplicationStandardScopeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Application Standard Scopes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingApplicationStandardScope_)
    async DeletemjBizAppsCredentialingApplicationStandardScope(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Application Standard Scopes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Applications
//****************************************************************************
@ObjectType({ description: "A subject's application for a credential under a specific active program version." })
export class mjBizAppsCredentialingApplication_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The subject applying for the credential. Cannot be changed after creation."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The program version this application is judged against. Cannot be changed after creation."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "Current workflow stage of the application."}) 
    @MaxLength(30)
    Status?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this row represents imported historical application data."}) 
    IsHistorical?: boolean;
        
    @Field({nullable: true, description: "Server-stamped timestamp when the application was submitted."}) 
    SubmittedAt?: Date;
        
    @Field({nullable: true, description: "The contact user who submitted the application."}) 
    @MaxLength(36)
    SubmittedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when all post-submission subscribers completed successfully."}) 
    SubmissionDispatchedAt?: Date;
        
    @Field({nullable: true, description: "Identifier of the submission-dispatch attempt currently holding the claim."}) 
    @MaxLength(36)
    SubmissionDispatchClaimID?: string;
        
    @Field({nullable: true, description: "Timestamp when the current submission-dispatch claim was taken."}) 
    SubmissionDispatchClaimedAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "Number of submission-dispatch attempts made so far. Dispatch stops after 5."}) 
    SubmissionDispatchAttempts?: number;
        
    @Field({nullable: true, description: "Staff-facing explanation recorded when submission dispatch stops retrying."}) 
    @MaxLength(500)
    SubmissionDispatchNote?: string;
        
    @Field({nullable: true, description: "JSON snapshot of the subject's display name, type, email and party reference captured at submission."}) 
    SubjectSnapshot?: string;
        
    @Field({nullable: true, description: "Name of the officer who signed the governing-body attestation."}) 
    @MaxLength(255)
    AttestationOfficerName?: string;
        
    @Field({nullable: true, description: "Title or role of the officer who signed the governing-body attestation."}) 
    @MaxLength(255)
    AttestationOfficerRole?: string;
        
    @Field({nullable: true, description: "Date the governing body approved the application."}) 
    AttestationApprovalDate?: Date;
        
    @Field({nullable: true, description: "Exact attestation statement presented to and signed by the contact."}) 
    AttestationStatement?: string;
        
    @Field({nullable: true, description: "The contact user who recorded the attestation."}) 
    @MaxLength(36)
    AttestedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the attestation was recorded."}) 
    AttestedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the application was withdrawn."}) 
    WithdrawnAt?: Date;
        
    @Field({nullable: true, description: "The user who withdrew the application."}) 
    @MaxLength(36)
    WithdrawnByUserID?: string;
        
    @Field({nullable: true, description: "Reason recorded when the application was withdrawn."}) 
    WithdrawalReason?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "The renewal cycle this application serves, or NULL for an initial application."}) 
    @MaxLength(36)
    CycleID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this application is a renewal of an existing credential."}) 
    IsRenewal?: boolean;
        
    @Field({nullable: true, description: "Timestamp when the application entered its current review stage."}) 
    StageEnteredAt?: Date;
        
    @Field({nullable: true, description: "UTC timestamp when the committee passive approval window closes."}) 
    CommitteeWindowClosesAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the decision on this application was signed or recorded."}) 
    DecidedAt?: Date;
        
    @Field({nullable: true, description: "The staff user who closed this application."}) 
    @MaxLength(36)
    ClosedByUserID?: string;
        
    @Field({nullable: true, description: "Import batch that created this historical application, when imported."}) 
    @MaxLength(36)
    ImportBatchID?: string;
        
    @Field({nullable: true, description: "Source key within the import batch for resumable idempotency."}) 
    @MaxLength(200)
    ImportKey?: string;
        
    @Field({nullable: true, description: "Application kind: Initial, Renewal, Monitoring Report, Interim Report, or Substantive Change."}) 
    @MaxLength(30)
    Kind?: string;
        
    @Field({nullable: true, description: "Optional BizApps Forms response from which this application was created; unique when present."}) 
    @MaxLength(36)
    IntakeFormResponseID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    SpaceTypeID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    ParentID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Name?: string;
        
    @Field({nullable: true}) 
    Description?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    OwnerID?: string;
        
    @Field(() => Boolean, {nullable: true}) 
    InheritsMembership?: boolean;
        
    @Field({nullable: true}) 
    @MaxLength(30)
    AgentRetrieval?: string;
        
    @Field({nullable: true}) 
    StartedAt?: Date;
        
    @Field({nullable: true}) 
    ClosedAt?: Date;
        
    @Field(() => Boolean, {nullable: true}) 
    AllowParentAssignees?: boolean;
        
    @Field({nullable: true}) 
    PlannedCloseAt?: Date;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    IconClass?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Color?: string;
        
    @Field({nullable: true}) 
    @MaxLength(1000)
    BackgroundImageURL?: string;
        
    @Field({nullable: true}) 
    Configuration?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    StatusID?: string;
        
    @Field({nullable: true}) 
    ImageURL?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    OrganizationID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    SubmittedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    AttestedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    WithdrawnByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ClosedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ImportBatch?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    IntakeFormResponse?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Applications
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingApplicationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Boolean, { nullable: true })
    IsHistorical?: boolean;

    @Field({ nullable: true })
    SubmittedAt: Date | null;

    @Field({ nullable: true })
    SubmittedByUserID: string | null;

    @Field({ nullable: true })
    SubmissionDispatchedAt: Date | null;

    @Field({ nullable: true })
    SubmissionDispatchClaimID: string | null;

    @Field({ nullable: true })
    SubmissionDispatchClaimedAt: Date | null;

    @Field(() => Int, { nullable: true })
    SubmissionDispatchAttempts?: number;

    @Field({ nullable: true })
    SubmissionDispatchNote: string | null;

    @Field({ nullable: true })
    SubjectSnapshot: string | null;

    @Field({ nullable: true })
    AttestationOfficerName: string | null;

    @Field({ nullable: true })
    AttestationOfficerRole: string | null;

    @Field({ nullable: true })
    AttestationApprovalDate: Date | null;

    @Field({ nullable: true })
    AttestationStatement: string | null;

    @Field({ nullable: true })
    AttestedByUserID: string | null;

    @Field({ nullable: true })
    AttestedAt: Date | null;

    @Field({ nullable: true })
    WithdrawnAt: Date | null;

    @Field({ nullable: true })
    WithdrawnByUserID: string | null;

    @Field({ nullable: true })
    WithdrawalReason: string | null;

    @Field({ nullable: true })
    CycleID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsRenewal?: boolean;

    @Field({ nullable: true })
    StageEnteredAt: Date | null;

    @Field({ nullable: true })
    CommitteeWindowClosesAt: Date | null;

    @Field({ nullable: true })
    DecidedAt: Date | null;

    @Field({ nullable: true })
    ClosedByUserID: string | null;

    @Field({ nullable: true })
    ImportBatchID: string | null;

    @Field({ nullable: true })
    ImportKey: string | null;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    IntakeFormResponseID: string | null;

    @Field({ nullable: true })
    SpaceTypeID?: string;

    @Field({ nullable: true })
    ParentID: string | null;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    OwnerID?: string;

    @Field(() => Boolean, { nullable: true })
    InheritsMembership?: boolean;

    @Field({ nullable: true })
    AgentRetrieval?: string;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    ClosedAt: Date | null;

    @Field(() => Boolean, { nullable: true })
    AllowParentAssignees?: boolean;

    @Field({ nullable: true })
    PlannedCloseAt: Date | null;

    @Field({ nullable: true })
    IconClass: string | null;

    @Field({ nullable: true })
    Color: string | null;

    @Field({ nullable: true })
    BackgroundImageURL: string | null;

    @Field({ nullable: true })
    Configuration: string | null;

    @Field({ nullable: true })
    StatusID: string | null;

    @Field({ nullable: true })
    ImageURL: string | null;

    @Field({ nullable: true })
    OrganizationID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Applications
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingApplicationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Boolean, { nullable: true })
    IsHistorical?: boolean;

    @Field({ nullable: true })
    SubmittedAt?: Date | null;

    @Field({ nullable: true })
    SubmittedByUserID?: string | null;

    @Field({ nullable: true })
    SubmissionDispatchedAt?: Date | null;

    @Field({ nullable: true })
    SubmissionDispatchClaimID?: string | null;

    @Field({ nullable: true })
    SubmissionDispatchClaimedAt?: Date | null;

    @Field(() => Int, { nullable: true })
    SubmissionDispatchAttempts?: number;

    @Field({ nullable: true })
    SubmissionDispatchNote?: string | null;

    @Field({ nullable: true })
    SubjectSnapshot?: string | null;

    @Field({ nullable: true })
    AttestationOfficerName?: string | null;

    @Field({ nullable: true })
    AttestationOfficerRole?: string | null;

    @Field({ nullable: true })
    AttestationApprovalDate?: Date | null;

    @Field({ nullable: true })
    AttestationStatement?: string | null;

    @Field({ nullable: true })
    AttestedByUserID?: string | null;

    @Field({ nullable: true })
    AttestedAt?: Date | null;

    @Field({ nullable: true })
    WithdrawnAt?: Date | null;

    @Field({ nullable: true })
    WithdrawnByUserID?: string | null;

    @Field({ nullable: true })
    WithdrawalReason?: string | null;

    @Field({ nullable: true })
    CycleID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsRenewal?: boolean;

    @Field({ nullable: true })
    StageEnteredAt?: Date | null;

    @Field({ nullable: true })
    CommitteeWindowClosesAt?: Date | null;

    @Field({ nullable: true })
    DecidedAt?: Date | null;

    @Field({ nullable: true })
    ClosedByUserID?: string | null;

    @Field({ nullable: true })
    ImportBatchID?: string | null;

    @Field({ nullable: true })
    ImportKey?: string | null;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    IntakeFormResponseID?: string | null;

    @Field({ nullable: true })
    SpaceTypeID?: string;

    @Field({ nullable: true })
    ParentID?: string | null;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    OwnerID?: string;

    @Field(() => Boolean, { nullable: true })
    InheritsMembership?: boolean;

    @Field({ nullable: true })
    AgentRetrieval?: string;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    ClosedAt?: Date | null;

    @Field(() => Boolean, { nullable: true })
    AllowParentAssignees?: boolean;

    @Field({ nullable: true })
    PlannedCloseAt?: Date | null;

    @Field({ nullable: true })
    IconClass?: string | null;

    @Field({ nullable: true })
    Color?: string | null;

    @Field({ nullable: true })
    BackgroundImageURL?: string | null;

    @Field({ nullable: true })
    Configuration?: string | null;

    @Field({ nullable: true })
    StatusID?: string | null;

    @Field({ nullable: true })
    ImageURL?: string | null;

    @Field({ nullable: true })
    OrganizationID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Applications
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingApplicationViewResult {
    @Field(() => [mjBizAppsCredentialingApplication_])
    Results: mjBizAppsCredentialingApplication_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingApplication_)
export class mjBizAppsCredentialingApplicationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingApplicationViewResult)
    async RunmjBizAppsCredentialingApplicationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationViewResult)
    async RunmjBizAppsCredentialingApplicationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingApplicationViewResult)
    async RunmjBizAppsCredentialingApplicationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Applications';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingApplication_, { nullable: true })
    async mjBizAppsCredentialingApplication(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingApplication_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Applications', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwApplications')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Applications', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Applications', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingApplication_)
    async CreatemjBizAppsCredentialingApplication(
        @Arg('input', () => CreatemjBizAppsCredentialingApplicationInput) input: CreatemjBizAppsCredentialingApplicationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Applications', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingApplication_)
    async UpdatemjBizAppsCredentialingApplication(
        @Arg('input', () => UpdatemjBizAppsCredentialingApplicationInput) input: UpdatemjBizAppsCredentialingApplicationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Applications', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingApplication_)
    async DeletemjBizAppsCredentialingApplication(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Applications', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Assessment Results
//****************************************************************************
@ObjectType({ description: "A vendor-neutral assessment result recorded against an application and an Assessment standard." })
export class mjBizAppsCredentialingAssessmentResult_ {
    @Field({description: "Unique identifier for the assessment result."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this assessment result belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The credentialing subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The Assessment standard that this result satisfies or fails."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "Source that produced the result, such as Oral Board, Caliber, or an external assessment provider."}) 
    @MaxLength(100)
    Source?: string;
        
    @Field({nullable: true, description: "Optional identifier in the external assessment system."}) 
    @MaxLength(255)
    ExternalReference?: string;
        
    @Field({nullable: true, description: "Optional MemberJunction RubricEvaluation backing a rubric-scored assessment result."}) 
    @MaxLength(36)
    RubricEvaluationID?: string;
        
    @Field(() => Float, {nullable: true, description: "Optional normalized score from 0 to 1 for the assessment."}) 
    Score?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether the assessment result passed."}) 
    Passed?: boolean;
        
    @Field({nullable: true, description: "Timestamp when the assessment result was recorded."}) 
    RecordedAt?: Date;
        
    @Field({nullable: true, description: "User who recorded the assessment result manually, or NULL when recorded by automation or an add-on."}) 
    @MaxLength(36)
    RecordedByUserID?: string;
        
    @Field({nullable: true, description: "Optional HookRun that recorded this assessment result, or NULL."}) 
    @MaxLength(36)
    HookRunID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this row is the current assessment result for its application and standard."}) 
    IsCurrent?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    RecordedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    HookRun?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Assessment Results
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingAssessmentResultInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    Source?: string;

    @Field({ nullable: true })
    ExternalReference: string | null;

    @Field({ nullable: true })
    RubricEvaluationID: string | null;

    @Field(() => Float, { nullable: true })
    Score: number | null;

    @Field(() => Boolean, { nullable: true })
    Passed?: boolean;

    @Field({ nullable: true })
    RecordedAt?: Date;

    @Field({ nullable: true })
    RecordedByUserID: string | null;

    @Field({ nullable: true })
    HookRunID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsCurrent?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Assessment Results
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingAssessmentResultInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    Source?: string;

    @Field({ nullable: true })
    ExternalReference?: string | null;

    @Field({ nullable: true })
    RubricEvaluationID?: string | null;

    @Field(() => Float, { nullable: true })
    Score?: number | null;

    @Field(() => Boolean, { nullable: true })
    Passed?: boolean;

    @Field({ nullable: true })
    RecordedAt?: Date;

    @Field({ nullable: true })
    RecordedByUserID?: string | null;

    @Field({ nullable: true })
    HookRunID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsCurrent?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Assessment Results
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingAssessmentResultViewResult {
    @Field(() => [mjBizAppsCredentialingAssessmentResult_])
    Results: mjBizAppsCredentialingAssessmentResult_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingAssessmentResult_)
export class mjBizAppsCredentialingAssessmentResultResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingAssessmentResultViewResult)
    async RunmjBizAppsCredentialingAssessmentResultViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingAssessmentResultViewResult)
    async RunmjBizAppsCredentialingAssessmentResultViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingAssessmentResultViewResult)
    async RunmjBizAppsCredentialingAssessmentResultDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Assessment Results';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingAssessmentResult_, { nullable: true })
    async mjBizAppsCredentialingAssessmentResult(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingAssessmentResult_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Assessment Results', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwAssessmentResults')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Assessment Results', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Assessment Results', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingAssessmentResult_)
    async CreatemjBizAppsCredentialingAssessmentResult(
        @Arg('input', () => CreatemjBizAppsCredentialingAssessmentResultInput) input: CreatemjBizAppsCredentialingAssessmentResultInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Assessment Results', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingAssessmentResult_)
    async UpdatemjBizAppsCredentialingAssessmentResult(
        @Arg('input', () => UpdatemjBizAppsCredentialingAssessmentResultInput) input: UpdatemjBizAppsCredentialingAssessmentResultInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Assessment Results', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingAssessmentResult_)
    async DeletemjBizAppsCredentialingAssessmentResult(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Assessment Results', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Committee Objections
//****************************************************************************
@ObjectType({ description: "An objection raised by a committee member during the passive approval window, pausing advancement until resolved." })
export class mjBizAppsCredentialingCommitteeObjection_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application against which the objection was raised."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The committee member who raised this objection."}) 
    @MaxLength(36)
    RaisedByUserID?: string;
        
    @Field({nullable: true, description: "Written reason for the committee objection."}) 
    Note?: string;
        
    @Field({nullable: true, description: "Whether this objection is still open or has been resolved."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Staff-recorded resolution outcome."}) 
    Outcome?: string;
        
    @Field({nullable: true, description: "The staff user who resolved this objection."}) 
    @MaxLength(36)
    ResolvedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when this objection was resolved."}) 
    ResolvedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    RaisedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ResolvedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Committee Objections
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCommitteeObjectionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    RaisedByUserID?: string;

    @Field({ nullable: true })
    Note?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    Outcome: string | null;

    @Field({ nullable: true })
    ResolvedByUserID: string | null;

    @Field({ nullable: true })
    ResolvedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Committee Objections
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCommitteeObjectionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    RaisedByUserID?: string;

    @Field({ nullable: true })
    Note?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    Outcome?: string | null;

    @Field({ nullable: true })
    ResolvedByUserID?: string | null;

    @Field({ nullable: true })
    ResolvedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Committee Objections
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCommitteeObjectionViewResult {
    @Field(() => [mjBizAppsCredentialingCommitteeObjection_])
    Results: mjBizAppsCredentialingCommitteeObjection_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingCommitteeObjection_)
export class mjBizAppsCredentialingCommitteeObjectionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCommitteeObjectionViewResult)
    async RunmjBizAppsCredentialingCommitteeObjectionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCommitteeObjectionViewResult)
    async RunmjBizAppsCredentialingCommitteeObjectionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCommitteeObjectionViewResult)
    async RunmjBizAppsCredentialingCommitteeObjectionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Committee Objections';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCommitteeObjection_, { nullable: true })
    async mjBizAppsCredentialingCommitteeObjection(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCommitteeObjection_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Committee Objections', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwCommitteeObjections')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Committee Objections', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Committee Objections', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCommitteeObjection_)
    async CreatemjBizAppsCredentialingCommitteeObjection(
        @Arg('input', () => CreatemjBizAppsCredentialingCommitteeObjectionInput) input: CreatemjBizAppsCredentialingCommitteeObjectionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Committee Objections', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCommitteeObjection_)
    async UpdatemjBizAppsCredentialingCommitteeObjection(
        @Arg('input', () => UpdatemjBizAppsCredentialingCommitteeObjectionInput) input: UpdatemjBizAppsCredentialingCommitteeObjectionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Committee Objections', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCommitteeObjection_)
    async DeletemjBizAppsCredentialingCommitteeObjection(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Committee Objections', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Credential Scopes
//****************************************************************************
@ObjectType({ description: "A site or child organization covered by an issued credential." })
export class mjBizAppsCredentialingCredentialScope_ {
    @Field({description: "Unique identifier for the credential scope entry."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The credential covering this organization site."}) 
    @MaxLength(36)
    CredentialID?: string;
        
    @Field({nullable: true, description: "The subject holding the credential, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The BizApps Common organization representing the covered site."}) 
    @MaxLength(36)
    OrganizationID?: string;
        
    @Field({nullable: true, description: "Display label of the covered site copied at issuance."}) 
    @MaxLength(255)
    Label?: string;
        
    @Field({nullable: true, description: "Date the site was removed from credential scope, or NULL while covered."}) 
    RemovedOn?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    Credential?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Organization?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Credential Scopes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCredentialScopeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    CredentialID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    OrganizationID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    RemovedOn: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Credential Scopes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCredentialScopeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    CredentialID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    OrganizationID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    RemovedOn?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Credential Scopes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCredentialScopeViewResult {
    @Field(() => [mjBizAppsCredentialingCredentialScope_])
    Results: mjBizAppsCredentialingCredentialScope_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingCredentialScope_)
export class mjBizAppsCredentialingCredentialScopeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCredentialScopeViewResult)
    async RunmjBizAppsCredentialingCredentialScopeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCredentialScopeViewResult)
    async RunmjBizAppsCredentialingCredentialScopeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCredentialScopeViewResult)
    async RunmjBizAppsCredentialingCredentialScopeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Credential Scopes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCredentialScope_, { nullable: true })
    async mjBizAppsCredentialingCredentialScope(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCredentialScope_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Credential Scopes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwCredentialScopes')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Credential Scopes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Credential Scopes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCredentialScope_)
    async CreatemjBizAppsCredentialingCredentialScope(
        @Arg('input', () => CreatemjBizAppsCredentialingCredentialScopeInput) input: CreatemjBizAppsCredentialingCredentialScopeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Credential Scopes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCredentialScope_)
    async UpdatemjBizAppsCredentialingCredentialScope(
        @Arg('input', () => UpdatemjBizAppsCredentialingCredentialScopeInput) input: UpdatemjBizAppsCredentialingCredentialScopeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Credential Scopes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCredentialScope_)
    async DeletemjBizAppsCredentialingCredentialScope(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Credential Scopes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Credential Status Changes
//****************************************************************************
@ObjectType({ description: "Append-only history of status changes on a credential." })
export class mjBizAppsCredentialingCredentialStatusChange_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The credential whose status changed."}) 
    @MaxLength(36)
    CredentialID?: string;
        
    @Field({nullable: true, description: "The subject holding the credential, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Credential status prior to this change."}) 
    @MaxLength(20)
    FromStatus?: string;
        
    @Field({nullable: true, description: "Credential status after this change."}) 
    @MaxLength(20)
    ToStatus?: string;
        
    @Field({nullable: true, description: "Written reason for the status change."}) 
    Reason?: string;
        
    @Field({nullable: true, description: "The user who performed the status change, or NULL for automated expiry."}) 
    @MaxLength(36)
    ChangedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the status change occurred."}) 
    ChangedAt?: Date;
        
    @Field({nullable: true, description: "Whether this audit entry records a lifecycle Status change or a Standing change."}) 
    @MaxLength(20)
    ChangeKind?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    Credential?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ChangedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Credential Status Changes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCredentialStatusChangeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    CredentialID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    FromStatus?: string;

    @Field({ nullable: true })
    ToStatus?: string;

    @Field({ nullable: true })
    Reason?: string;

    @Field({ nullable: true })
    ChangedByUserID: string | null;

    @Field({ nullable: true })
    ChangedAt?: Date;

    @Field({ nullable: true })
    ChangeKind?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Credential Status Changes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCredentialStatusChangeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    CredentialID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    FromStatus?: string;

    @Field({ nullable: true })
    ToStatus?: string;

    @Field({ nullable: true })
    Reason?: string;

    @Field({ nullable: true })
    ChangedByUserID?: string | null;

    @Field({ nullable: true })
    ChangedAt?: Date;

    @Field({ nullable: true })
    ChangeKind?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Credential Status Changes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCredentialStatusChangeViewResult {
    @Field(() => [mjBizAppsCredentialingCredentialStatusChange_])
    Results: mjBizAppsCredentialingCredentialStatusChange_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingCredentialStatusChange_)
export class mjBizAppsCredentialingCredentialStatusChangeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCredentialStatusChangeViewResult)
    async RunmjBizAppsCredentialingCredentialStatusChangeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCredentialStatusChangeViewResult)
    async RunmjBizAppsCredentialingCredentialStatusChangeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCredentialStatusChangeViewResult)
    async RunmjBizAppsCredentialingCredentialStatusChangeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Credential Status Changes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCredentialStatusChange_, { nullable: true })
    async mjBizAppsCredentialingCredentialStatusChange(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCredentialStatusChange_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Credential Status Changes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwCredentialStatusChanges')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Credential Status Changes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Credential Status Changes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCredentialStatusChange_)
    async CreatemjBizAppsCredentialingCredentialStatusChange(
        @Arg('input', () => CreatemjBizAppsCredentialingCredentialStatusChangeInput) input: CreatemjBizAppsCredentialingCredentialStatusChangeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Credential Status Changes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCredentialStatusChange_)
    async UpdatemjBizAppsCredentialingCredentialStatusChange(
        @Arg('input', () => UpdatemjBizAppsCredentialingCredentialStatusChangeInput) input: UpdatemjBizAppsCredentialingCredentialStatusChangeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Credential Status Changes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCredentialStatusChange_)
    async DeletemjBizAppsCredentialingCredentialStatusChange(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Credential Status Changes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Credentials
//****************************************************************************
@ObjectType({ description: "A credential issued to a subject for a program, renewable across cycles." })
export class mjBizAppsCredentialingCredential_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The subject holding this credential."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The program under which this credential was issued."}) 
    @MaxLength(36)
    ProgramID?: string;
        
    @Field({nullable: true, description: "The application whose approval initially issued this credential, or NULL for imported credentials."}) 
    @MaxLength(36)
    IssuingApplicationID?: string;
        
    @Field({nullable: true, description: "Globally unique formatted credential number."}) 
    @MaxLength(100)
    CredentialNumber?: string;
        
    @Field(() => Int, {nullable: true, description: "Per-program sequential integer allocated when this credential was issued."}) 
    SequenceNumber?: number;
        
    @Field({nullable: true, description: "Label of the program version under which the credential was most recently issued or renewed."}) 
    @MaxLength(50)
    VersionLabel?: string;
        
    @Field({nullable: true, description: "Current lifecycle status of the credential."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Effective issue or latest renewal date."}) 
    IssuedOn?: Date;
        
    @Field({nullable: true, description: "Date on which the current credential term expires."}) 
    ExpiresOn?: Date;
        
    @Field({nullable: true, description: "Whether this credential was issued from an application or imported."}) 
    @MaxLength(20)
    IssuingSource?: string;
        
    @Field({nullable: true, description: "Import batch that created this credential, when imported."}) 
    @MaxLength(36)
    ImportBatchID?: string;
        
    @Field({nullable: true, description: "Source key within the import batch for resumable idempotency."}) 
    @MaxLength(200)
    ImportKey?: string;
        
    @Field({nullable: true, description: "Current accreditation standing of the credential: Full, Conditional, or Probation."}) 
    @MaxLength(20)
    Standing?: string;
        
    @Field({nullable: true, description: "Opaque 64-character hex token for the public credential verification page, minted at issue and re-minted on signature."}) 
    @MaxLength(64)
    VerificationToken?: string;
        
    @Field({nullable: true, description: "Name of the external issuing body when IssuingSource is External Issuer."}) 
    @MaxLength(255)
    ExternalIssuerName?: string;
        
    @Field({nullable: true, description: "External registry or certificate identifier when IssuingSource is External Issuer."}) 
    @MaxLength(255)
    ExternalReference?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Program?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    IssuingApplication?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ImportBatch?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Credentials
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCredentialInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    IssuingApplicationID: string | null;

    @Field({ nullable: true })
    CredentialNumber?: string;

    @Field(() => Int, { nullable: true })
    SequenceNumber?: number;

    @Field({ nullable: true })
    VersionLabel?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    IssuedOn?: Date;

    @Field({ nullable: true })
    ExpiresOn?: Date;

    @Field({ nullable: true })
    IssuingSource?: string;

    @Field({ nullable: true })
    ImportBatchID: string | null;

    @Field({ nullable: true })
    ImportKey: string | null;

    @Field({ nullable: true })
    Standing?: string;

    @Field({ nullable: true })
    VerificationToken: string | null;

    @Field({ nullable: true })
    ExternalIssuerName: string | null;

    @Field({ nullable: true })
    ExternalReference: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Credentials
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCredentialInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    IssuingApplicationID?: string | null;

    @Field({ nullable: true })
    CredentialNumber?: string;

    @Field(() => Int, { nullable: true })
    SequenceNumber?: number;

    @Field({ nullable: true })
    VersionLabel?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    IssuedOn?: Date;

    @Field({ nullable: true })
    ExpiresOn?: Date;

    @Field({ nullable: true })
    IssuingSource?: string;

    @Field({ nullable: true })
    ImportBatchID?: string | null;

    @Field({ nullable: true })
    ImportKey?: string | null;

    @Field({ nullable: true })
    Standing?: string;

    @Field({ nullable: true })
    VerificationToken?: string | null;

    @Field({ nullable: true })
    ExternalIssuerName?: string | null;

    @Field({ nullable: true })
    ExternalReference?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Credentials
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCredentialViewResult {
    @Field(() => [mjBizAppsCredentialingCredential_])
    Results: mjBizAppsCredentialingCredential_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingCredential_)
export class mjBizAppsCredentialingCredentialResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCredentialViewResult)
    async RunmjBizAppsCredentialingCredentialViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCredentialViewResult)
    async RunmjBizAppsCredentialingCredentialViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCredentialViewResult)
    async RunmjBizAppsCredentialingCredentialDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Credentials';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCredential_, { nullable: true })
    async mjBizAppsCredentialingCredential(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCredential_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Credentials', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwCredentials')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Credentials', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Credentials', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCredential_)
    async CreatemjBizAppsCredentialingCredential(
        @Arg('input', () => CreatemjBizAppsCredentialingCredentialInput) input: CreatemjBizAppsCredentialingCredentialInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Credentials', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCredential_)
    async UpdatemjBizAppsCredentialingCredential(
        @Arg('input', () => UpdatemjBizAppsCredentialingCredentialInput) input: UpdatemjBizAppsCredentialingCredentialInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Credentials', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCredential_)
    async DeletemjBizAppsCredentialingCredential(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Credentials', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Cycles
//****************************************************************************
@ObjectType({ description: "A scheduled renewal cycle for an issued credential." })
export class mjBizAppsCredentialingCycle_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The credential this renewal cycle belongs to."}) 
    @MaxLength(36)
    CredentialID?: string;
        
    @Field({nullable: true, description: "The subject holding the credential, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Date on which the renewal window opens."}) 
    WindowOpensOn?: Date;
        
    @Field({nullable: true, description: "Date on which the renewal window closes (credential expiry date)."}) 
    WindowClosesOn?: Date;
        
    @Field({nullable: true, description: "Lifecycle status of the renewal cycle: Pending, Open or Closed."}) 
    @MaxLength(10)
    Status?: string;
        
    @Field({nullable: true, description: "Timestamp when the renewal cycle opened."}) 
    OpenedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the renewal cycle closed."}) 
    ClosedAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "Smallest reminder lead days already sent for this cycle."}) 
    LastReminderLeadDays?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    Credential?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Cycles
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCycleInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    CredentialID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    WindowOpensOn?: Date;

    @Field({ nullable: true })
    WindowClosesOn?: Date;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OpenedAt: Date | null;

    @Field({ nullable: true })
    ClosedAt: Date | null;

    @Field(() => Int, { nullable: true })
    LastReminderLeadDays: number | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Cycles
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCycleInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    CredentialID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    WindowOpensOn?: Date;

    @Field({ nullable: true })
    WindowClosesOn?: Date;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OpenedAt?: Date | null;

    @Field({ nullable: true })
    ClosedAt?: Date | null;

    @Field(() => Int, { nullable: true })
    LastReminderLeadDays?: number | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Cycles
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCycleViewResult {
    @Field(() => [mjBizAppsCredentialingCycle_])
    Results: mjBizAppsCredentialingCycle_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingCycle_)
export class mjBizAppsCredentialingCycleResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCycleViewResult)
    async RunmjBizAppsCredentialingCycleViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCycleViewResult)
    async RunmjBizAppsCredentialingCycleViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCycleViewResult)
    async RunmjBizAppsCredentialingCycleDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Cycles';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCycle_, { nullable: true })
    async mjBizAppsCredentialingCycle(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCycle_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Cycles', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwCycles')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Cycles', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Cycles', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCycle_)
    async CreatemjBizAppsCredentialingCycle(
        @Arg('input', () => CreatemjBizAppsCredentialingCycleInput) input: CreatemjBizAppsCredentialingCycleInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Cycles', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCycle_)
    async UpdatemjBizAppsCredentialingCycle(
        @Arg('input', () => UpdatemjBizAppsCredentialingCycleInput) input: UpdatemjBizAppsCredentialingCycleInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Cycles', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCycle_)
    async DeletemjBizAppsCredentialingCycle(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Cycles', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Decision Condition Standards
//****************************************************************************
@ObjectType({ description: "Links a decision condition to a standard lineage key used to scope monitoring follow-up applications." })
export class mjBizAppsCredentialingDecisionConditionStandard_ {
    @Field({description: "Unique identifier for the condition standard link."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The decision condition that references this standard lineage."}) 
    @MaxLength(36)
    DecisionConditionID?: string;
        
    @Field({nullable: true, description: "The subject of the decision condition, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Stable lineage key of the standard to include in a monitoring follow-up."}) 
    @MaxLength(100)
    StandardLineageKey?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decision Condition Standards
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingDecisionConditionStandardInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    DecisionConditionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardLineageKey?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decision Condition Standards
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingDecisionConditionStandardInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    DecisionConditionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardLineageKey?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Decision Condition Standards
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingDecisionConditionStandardViewResult {
    @Field(() => [mjBizAppsCredentialingDecisionConditionStandard_])
    Results: mjBizAppsCredentialingDecisionConditionStandard_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingDecisionConditionStandard_)
export class mjBizAppsCredentialingDecisionConditionStandardResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingDecisionConditionStandardViewResult)
    async RunmjBizAppsCredentialingDecisionConditionStandardViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionConditionStandardViewResult)
    async RunmjBizAppsCredentialingDecisionConditionStandardViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionConditionStandardViewResult)
    async RunmjBizAppsCredentialingDecisionConditionStandardDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Decision Condition Standards';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingDecisionConditionStandard_, { nullable: true })
    async mjBizAppsCredentialingDecisionConditionStandard(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingDecisionConditionStandard_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Decision Condition Standards', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwDecisionConditionStandards')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Decision Condition Standards', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Decision Condition Standards', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingDecisionConditionStandard_)
    async CreatemjBizAppsCredentialingDecisionConditionStandard(
        @Arg('input', () => CreatemjBizAppsCredentialingDecisionConditionStandardInput) input: CreatemjBizAppsCredentialingDecisionConditionStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Decision Condition Standards', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingDecisionConditionStandard_)
    async UpdatemjBizAppsCredentialingDecisionConditionStandard(
        @Arg('input', () => UpdatemjBizAppsCredentialingDecisionConditionStandardInput) input: UpdatemjBizAppsCredentialingDecisionConditionStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Decision Condition Standards', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingDecisionConditionStandard_)
    async DeletemjBizAppsCredentialingDecisionConditionStandard(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Decision Condition Standards', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Decision Conditions
//****************************************************************************
@ObjectType({ description: "A structured condition attached to a decision, with due date and monitoring resolution state." })
export class mjBizAppsCredentialingDecisionCondition_ {
    @Field({description: "Unique identifier for the decision condition."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The decision this condition belongs to."}) 
    @MaxLength(36)
    DecisionID?: string;
        
    @Field({nullable: true, description: "The subject of the decision, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field(() => Int, {nullable: true, description: "Display ordering within the decision."}) 
    Sequence?: number;
        
    @Field({nullable: true, description: "Text of the condition the subject must satisfy."}) 
    Body?: string;
        
    @Field({nullable: true, description: "Calendar date by which the condition is due."}) 
    DueOn?: Date;
        
    @Field({nullable: true, description: "Fulfillment status: Open, Submitted, Met, Not Met, or Waived."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Live or completed Monitoring Report follow-up application addressing this condition, or NULL."}) 
    @MaxLength(36)
    MonitoringApplicationID?: string;
        
    @Field({nullable: true, description: "Staff user who resolved or waived this condition, or NULL while unresolved."}) 
    @MaxLength(36)
    ResolvedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the condition was resolved or waived."}) 
    ResolvedAt?: Date;
        
    @Field({nullable: true, description: "Optional staff explanation recorded when resolving or waiving the condition."}) 
    ResolutionNote?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    Decision?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    MonitoringApplication?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ResolvedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decision Conditions
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingDecisionConditionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    DecisionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    DueOn?: Date;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    MonitoringApplicationID: string | null;

    @Field({ nullable: true })
    ResolvedByUserID: string | null;

    @Field({ nullable: true })
    ResolvedAt: Date | null;

    @Field({ nullable: true })
    ResolutionNote: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decision Conditions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingDecisionConditionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    DecisionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    DueOn?: Date;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    MonitoringApplicationID?: string | null;

    @Field({ nullable: true })
    ResolvedByUserID?: string | null;

    @Field({ nullable: true })
    ResolvedAt?: Date | null;

    @Field({ nullable: true })
    ResolutionNote?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Decision Conditions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingDecisionConditionViewResult {
    @Field(() => [mjBizAppsCredentialingDecisionCondition_])
    Results: mjBizAppsCredentialingDecisionCondition_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingDecisionCondition_)
export class mjBizAppsCredentialingDecisionConditionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingDecisionConditionViewResult)
    async RunmjBizAppsCredentialingDecisionConditionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionConditionViewResult)
    async RunmjBizAppsCredentialingDecisionConditionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionConditionViewResult)
    async RunmjBizAppsCredentialingDecisionConditionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Decision Conditions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingDecisionCondition_, { nullable: true })
    async mjBizAppsCredentialingDecisionCondition(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingDecisionCondition_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Decision Conditions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwDecisionConditions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Decision Conditions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Decision Conditions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingDecisionCondition_)
    async CreatemjBizAppsCredentialingDecisionCondition(
        @Arg('input', () => CreatemjBizAppsCredentialingDecisionConditionInput) input: CreatemjBizAppsCredentialingDecisionConditionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Decision Conditions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingDecisionCondition_)
    async UpdatemjBizAppsCredentialingDecisionCondition(
        @Arg('input', () => UpdatemjBizAppsCredentialingDecisionConditionInput) input: UpdatemjBizAppsCredentialingDecisionConditionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Decision Conditions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingDecisionCondition_)
    async DeletemjBizAppsCredentialingDecisionCondition(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Decision Conditions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Decision Scopes
//****************************************************************************
@ObjectType({ description: "A site or child organization selected on a decision as covered by the accreditation." })
export class mjBizAppsCredentialingDecisionScope_ {
    @Field({description: "Unique identifier for the decision scope entry."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The decision that covers this organization site."}) 
    @MaxLength(36)
    DecisionID?: string;
        
    @Field({nullable: true, description: "The subject of the decision, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The BizApps Common organization representing the covered site."}) 
    @MaxLength(36)
    OrganizationID?: string;
        
    @Field({nullable: true, description: "Snapshot display label of the covered site at decision time."}) 
    @MaxLength(255)
    Label?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    Decision?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Organization?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decision Scopes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingDecisionScopeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    DecisionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    OrganizationID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decision Scopes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingDecisionScopeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    DecisionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    OrganizationID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Decision Scopes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingDecisionScopeViewResult {
    @Field(() => [mjBizAppsCredentialingDecisionScope_])
    Results: mjBizAppsCredentialingDecisionScope_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingDecisionScope_)
export class mjBizAppsCredentialingDecisionScopeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingDecisionScopeViewResult)
    async RunmjBizAppsCredentialingDecisionScopeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionScopeViewResult)
    async RunmjBizAppsCredentialingDecisionScopeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionScopeViewResult)
    async RunmjBizAppsCredentialingDecisionScopeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Decision Scopes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingDecisionScope_, { nullable: true })
    async mjBizAppsCredentialingDecisionScope(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingDecisionScope_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Decision Scopes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwDecisionScopes')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Decision Scopes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Decision Scopes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingDecisionScope_)
    async CreatemjBizAppsCredentialingDecisionScope(
        @Arg('input', () => CreatemjBizAppsCredentialingDecisionScopeInput) input: CreatemjBizAppsCredentialingDecisionScopeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Decision Scopes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingDecisionScope_)
    async UpdatemjBizAppsCredentialingDecisionScope(
        @Arg('input', () => UpdatemjBizAppsCredentialingDecisionScopeInput) input: UpdatemjBizAppsCredentialingDecisionScopeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Decision Scopes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingDecisionScope_)
    async DeletemjBizAppsCredentialingDecisionScope(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Decision Scopes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Decisions
//****************************************************************************
@ObjectType({ description: "The formal credentialing decision, letter text, stored letter PDF reference and signature record for one application." })
export class mjBizAppsCredentialingDecision_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The single application this decision belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Credentialing decision outcome: Approved, Deferred or Denied."}) 
    @MaxLength(20)
    Outcome?: string;
        
    @Field({nullable: true, description: "Optional conditions attached to the decision."}) 
    Conditions?: string;
        
    @Field({nullable: true, description: "Effective date of the decision and of any issued credential."}) 
    EffectiveDate?: Date;
        
    @Field({nullable: true, description: "Finalized decision letter body text rendered into the PDF upon signing."}) 
    LetterText?: string;
        
    @Field({nullable: true, description: "The MemberJunction File record holding the signed decision letter PDF."}) 
    @MaxLength(36)
    LetterFileID?: string;
        
    @Field({nullable: true, description: "SHA-256 hex digest of the stored decision letter PDF."}) 
    @MaxLength(64)
    LetterHash?: string;
        
    @Field({nullable: true, description: "Workflow state of the decision: Draft, With Executive or Signed."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "The user who signed or recorded this decision."}) 
    @MaxLength(36)
    SignedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the decision was signed or recorded."}) 
    SignedAt?: Date;
        
    @Field({nullable: true, description: "Snapshot of the signer's name at signing time."}) 
    @MaxLength(255)
    SignerName?: string;
        
    @Field({nullable: true, description: "Snapshot of the signer's title at signing time."}) 
    @MaxLength(255)
    SignerTitle?: string;
        
    @Field({nullable: true, description: "Timestamp when the decision was most recently returned from executive sign-off to draft."}) 
    ReturnedAt?: Date;
        
    @Field({nullable: true, description: "Reason noted when returning the decision to draft."}) 
    ReturnNote?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this decision was imported with historical application data."}) 
    IsImported?: boolean;
        
    @Field({nullable: true, description: "Earlier decision superseded by this decision, if any."}) 
    @MaxLength(36)
    SupersedesDecisionID?: string;
        
    @Field({nullable: true, description: "Program outcome chosen for this decision, supplying its wording and credential standing."}) 
    @MaxLength(36)
    ProgramOutcomeID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(500)
    LetterFile?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    SignedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    SupersedesDecision?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ProgramOutcome?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decisions
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingDecisionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Outcome: string | null;

    @Field({ nullable: true })
    Conditions: string | null;

    @Field({ nullable: true })
    EffectiveDate: Date | null;

    @Field({ nullable: true })
    LetterText: string | null;

    @Field({ nullable: true })
    LetterFileID: string | null;

    @Field({ nullable: true })
    LetterHash: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SignedByUserID: string | null;

    @Field({ nullable: true })
    SignedAt: Date | null;

    @Field({ nullable: true })
    SignerName: string | null;

    @Field({ nullable: true })
    SignerTitle: string | null;

    @Field({ nullable: true })
    ReturnedAt: Date | null;

    @Field({ nullable: true })
    ReturnNote: string | null;

    @Field(() => Boolean, { nullable: true })
    IsImported?: boolean;

    @Field({ nullable: true })
    SupersedesDecisionID: string | null;

    @Field({ nullable: true })
    ProgramOutcomeID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Decisions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingDecisionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Outcome?: string | null;

    @Field({ nullable: true })
    Conditions?: string | null;

    @Field({ nullable: true })
    EffectiveDate?: Date | null;

    @Field({ nullable: true })
    LetterText?: string | null;

    @Field({ nullable: true })
    LetterFileID?: string | null;

    @Field({ nullable: true })
    LetterHash?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SignedByUserID?: string | null;

    @Field({ nullable: true })
    SignedAt?: Date | null;

    @Field({ nullable: true })
    SignerName?: string | null;

    @Field({ nullable: true })
    SignerTitle?: string | null;

    @Field({ nullable: true })
    ReturnedAt?: Date | null;

    @Field({ nullable: true })
    ReturnNote?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsImported?: boolean;

    @Field({ nullable: true })
    SupersedesDecisionID?: string | null;

    @Field({ nullable: true })
    ProgramOutcomeID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Decisions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingDecisionViewResult {
    @Field(() => [mjBizAppsCredentialingDecision_])
    Results: mjBizAppsCredentialingDecision_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingDecision_)
export class mjBizAppsCredentialingDecisionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingDecisionViewResult)
    async RunmjBizAppsCredentialingDecisionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionViewResult)
    async RunmjBizAppsCredentialingDecisionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDecisionViewResult)
    async RunmjBizAppsCredentialingDecisionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Decisions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingDecision_, { nullable: true })
    async mjBizAppsCredentialingDecision(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingDecision_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Decisions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwDecisions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Decisions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Decisions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingDecision_)
    async CreatemjBizAppsCredentialingDecision(
        @Arg('input', () => CreatemjBizAppsCredentialingDecisionInput) input: CreatemjBizAppsCredentialingDecisionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Decisions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingDecision_)
    async UpdatemjBizAppsCredentialingDecision(
        @Arg('input', () => UpdatemjBizAppsCredentialingDecisionInput) input: UpdatemjBizAppsCredentialingDecisionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Decisions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingDecision_)
    async DeletemjBizAppsCredentialingDecision(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Decisions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Document Attestations
//****************************************************************************
@ObjectType({ description: "An attestation recorded by a subject contact in lieu of uploading a restricted document." })
export class mjBizAppsCredentialingDocumentAttestation_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The subject this attestation is recorded for."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The document requirement satisfied by this attestation."}) 
    @MaxLength(36)
    DocumentRequirementID?: string;
        
    @Field({nullable: true, description: "The statement attested to by the contact."}) 
    Statement?: string;
        
    @Field({nullable: true, description: "The user who recorded this attestation."}) 
    @MaxLength(36)
    AttestedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when this attestation was recorded."}) 
    AttestedAt?: Date;
        
    @Field(() => Boolean, {nullable: true, description: "Whether a later attestation or upload replaced this record."}) 
    IsSuperseded?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    DocumentRequirement?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    AttestedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Document Attestations
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingDocumentAttestationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    DocumentRequirementID?: string;

    @Field({ nullable: true })
    Statement?: string;

    @Field({ nullable: true })
    AttestedByUserID?: string;

    @Field({ nullable: true })
    AttestedAt?: Date;

    @Field(() => Boolean, { nullable: true })
    IsSuperseded?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Document Attestations
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingDocumentAttestationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    DocumentRequirementID?: string;

    @Field({ nullable: true })
    Statement?: string;

    @Field({ nullable: true })
    AttestedByUserID?: string;

    @Field({ nullable: true })
    AttestedAt?: Date;

    @Field(() => Boolean, { nullable: true })
    IsSuperseded?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Document Attestations
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingDocumentAttestationViewResult {
    @Field(() => [mjBizAppsCredentialingDocumentAttestation_])
    Results: mjBizAppsCredentialingDocumentAttestation_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingDocumentAttestation_)
export class mjBizAppsCredentialingDocumentAttestationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingDocumentAttestationViewResult)
    async RunmjBizAppsCredentialingDocumentAttestationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDocumentAttestationViewResult)
    async RunmjBizAppsCredentialingDocumentAttestationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDocumentAttestationViewResult)
    async RunmjBizAppsCredentialingDocumentAttestationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Document Attestations';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingDocumentAttestation_, { nullable: true })
    async mjBizAppsCredentialingDocumentAttestation(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingDocumentAttestation_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Document Attestations', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwDocumentAttestations')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Document Attestations', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Document Attestations', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingDocumentAttestation_)
    async CreatemjBizAppsCredentialingDocumentAttestation(
        @Arg('input', () => CreatemjBizAppsCredentialingDocumentAttestationInput) input: CreatemjBizAppsCredentialingDocumentAttestationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Document Attestations', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingDocumentAttestation_)
    async UpdatemjBizAppsCredentialingDocumentAttestation(
        @Arg('input', () => UpdatemjBizAppsCredentialingDocumentAttestationInput) input: UpdatemjBizAppsCredentialingDocumentAttestationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Document Attestations', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingDocumentAttestation_)
    async DeletemjBizAppsCredentialingDocumentAttestation(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Document Attestations', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Document Requirements
//****************************************************************************
@ObjectType({ description: "A document every applicant to a program version is asked to supply." })
export class mjBizAppsCredentialingDocumentRequirement_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program version this document requirement belongs to."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "The name of the document, for example \"Bylaws\", unique within its version."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "What the document is and what it should contain."}) 
    Description?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether an application is incomplete without this document."}) 
    IsRequired?: boolean;
        
    @Field({nullable: true, description: "Whether the applicant may mark this document restricted, so that it is handled outside the system."}) 
    @MaxLength(30)
    SensitivityPolicy?: string;
        
    @Field(() => Int, {nullable: true, description: "The position of the document in the list, lowest first."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Document Requirements
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingDocumentRequirementInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field(() => Boolean, { nullable: true })
    IsRequired?: boolean;

    @Field({ nullable: true })
    SensitivityPolicy?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Document Requirements
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingDocumentRequirementInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsRequired?: boolean;

    @Field({ nullable: true })
    SensitivityPolicy?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Document Requirements
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingDocumentRequirementViewResult {
    @Field(() => [mjBizAppsCredentialingDocumentRequirement_])
    Results: mjBizAppsCredentialingDocumentRequirement_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingDocumentRequirement_)
export class mjBizAppsCredentialingDocumentRequirementResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingDocumentRequirementViewResult)
    async RunmjBizAppsCredentialingDocumentRequirementViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDocumentRequirementViewResult)
    async RunmjBizAppsCredentialingDocumentRequirementViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingDocumentRequirementViewResult)
    async RunmjBizAppsCredentialingDocumentRequirementDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Document Requirements';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingDocumentRequirement_, { nullable: true })
    async mjBizAppsCredentialingDocumentRequirement(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingDocumentRequirement_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Document Requirements', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwDocumentRequirements')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Document Requirements', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Document Requirements', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingDocumentRequirement_)
    async CreatemjBizAppsCredentialingDocumentRequirement(
        @Arg('input', () => CreatemjBizAppsCredentialingDocumentRequirementInput) input: CreatemjBizAppsCredentialingDocumentRequirementInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Document Requirements', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingDocumentRequirement_)
    async UpdatemjBizAppsCredentialingDocumentRequirement(
        @Arg('input', () => UpdatemjBizAppsCredentialingDocumentRequirementInput) input: UpdatemjBizAppsCredentialingDocumentRequirementInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Document Requirements', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingDocumentRequirement_)
    async DeletemjBizAppsCredentialingDocumentRequirement(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Document Requirements', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Evaluation Matches
//****************************************************************************
@ObjectType({ description: "An equivalence-judge comparison between a replay agent observation and an imported human observation." })
export class mjBizAppsCredentialingEvaluationMatch_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The evaluation run this comparison belongs to."}) 
    @MaxLength(36)
    EvaluationRunID?: string;
        
    @Field({nullable: true, description: "Lineage key of the standard compared."}) 
    @MaxLength(36)
    LineageKey?: string;
        
    @Field({nullable: true, description: "The replay-lane agent observation compared, or NULL when unmatched."}) 
    @MaxLength(36)
    AgentObservationID?: string;
        
    @Field({nullable: true, description: "The imported human observation compared, or NULL when unmatched."}) 
    @MaxLength(36)
    HumanObservationID?: string;
        
    @Field({nullable: true, description: "Equivalence verdict returned by the replay judge."}) 
    @MaxLength(20)
    Verdict?: string;
        
    @Field({nullable: true, description: "The MemberJunction AI prompt run for the replay judge call."}) 
    @MaxLength(36)
    JudgePromptRunID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(64)
    EvaluationRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    AgentObservation?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    HumanObservation?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    JudgePromptRun?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Evaluation Matches
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingEvaluationMatchInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    EvaluationRunID?: string;

    @Field({ nullable: true })
    LineageKey?: string;

    @Field({ nullable: true })
    AgentObservationID: string | null;

    @Field({ nullable: true })
    HumanObservationID: string | null;

    @Field({ nullable: true })
    Verdict?: string;

    @Field({ nullable: true })
    JudgePromptRunID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Evaluation Matches
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingEvaluationMatchInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    EvaluationRunID?: string;

    @Field({ nullable: true })
    LineageKey?: string;

    @Field({ nullable: true })
    AgentObservationID?: string | null;

    @Field({ nullable: true })
    HumanObservationID?: string | null;

    @Field({ nullable: true })
    Verdict?: string;

    @Field({ nullable: true })
    JudgePromptRunID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Evaluation Matches
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingEvaluationMatchViewResult {
    @Field(() => [mjBizAppsCredentialingEvaluationMatch_])
    Results: mjBizAppsCredentialingEvaluationMatch_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingEvaluationMatch_)
export class mjBizAppsCredentialingEvaluationMatchResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingEvaluationMatchViewResult)
    async RunmjBizAppsCredentialingEvaluationMatchViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingEvaluationMatchViewResult)
    async RunmjBizAppsCredentialingEvaluationMatchViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingEvaluationMatchViewResult)
    async RunmjBizAppsCredentialingEvaluationMatchDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Evaluation Matches';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingEvaluationMatch_, { nullable: true })
    async mjBizAppsCredentialingEvaluationMatch(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingEvaluationMatch_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Evaluation Matches', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwEvaluationMatches')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Evaluation Matches', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Evaluation Matches', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingEvaluationMatch_)
    async CreatemjBizAppsCredentialingEvaluationMatch(
        @Arg('input', () => CreatemjBizAppsCredentialingEvaluationMatchInput) input: CreatemjBizAppsCredentialingEvaluationMatchInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Evaluation Matches', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingEvaluationMatch_)
    async UpdatemjBizAppsCredentialingEvaluationMatch(
        @Arg('input', () => UpdatemjBizAppsCredentialingEvaluationMatchInput) input: UpdatemjBizAppsCredentialingEvaluationMatchInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Evaluation Matches', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingEvaluationMatch_)
    async DeletemjBizAppsCredentialingEvaluationMatch(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Evaluation Matches', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Evaluation Runs
//****************************************************************************
@ObjectType({ description: "An offline replay evaluation run comparing AI review output against imported historical commentary." })
export class mjBizAppsCredentialingEvaluationRun_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program version evaluated in this replay run."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "The staff user who initiated this evaluation run."}) 
    @MaxLength(36)
    StartedByUserID?: string;
        
    @Field({nullable: true, description: "Current lifecycle state of the evaluation run."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "SHA-256 hash pinning the prompt template, model configuration and program version."}) 
    @MaxLength(64)
    ConfigurationHash?: string;
        
    @Field(() => Int, {nullable: true, description: "Total historical applications planned for replay in this run."}) 
    ApplicationsPlanned?: number;
        
    @Field(() => Int, {nullable: true, description: "Number of historical applications whose replay runs have finished."}) 
    ApplicationsDone?: number;
        
    @Field(() => Int, {nullable: true, description: "Number of observation pairs compared by the equivalence judge."}) 
    PairsJudged?: number;
        
    @Field(() => Float, {nullable: true, description: "Overall agreement rate measured across judged pairs in this evaluation."}) 
    Agreement?: number;
        
    @Field({nullable: true, description: "User-facing status note or failure reason for the evaluation run."}) 
    @MaxLength(500)
    Note?: string;
        
    @Field({nullable: true, description: "Timestamp when evaluation processing began."}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when evaluation processing completed or stopped."}) 
    FinishedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    StartedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Evaluation Runs
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingEvaluationRunInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    StartedByUserID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ConfigurationHash?: string;

    @Field(() => Int, { nullable: true })
    ApplicationsPlanned?: number;

    @Field(() => Int, { nullable: true })
    ApplicationsDone?: number;

    @Field(() => Int, { nullable: true })
    PairsJudged?: number;

    @Field(() => Float, { nullable: true })
    Agreement: number | null;

    @Field({ nullable: true })
    Note: string | null;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    FinishedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Evaluation Runs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingEvaluationRunInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    StartedByUserID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ConfigurationHash?: string;

    @Field(() => Int, { nullable: true })
    ApplicationsPlanned?: number;

    @Field(() => Int, { nullable: true })
    ApplicationsDone?: number;

    @Field(() => Int, { nullable: true })
    PairsJudged?: number;

    @Field(() => Float, { nullable: true })
    Agreement?: number | null;

    @Field({ nullable: true })
    Note?: string | null;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    FinishedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Evaluation Runs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingEvaluationRunViewResult {
    @Field(() => [mjBizAppsCredentialingEvaluationRun_])
    Results: mjBizAppsCredentialingEvaluationRun_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingEvaluationRun_)
export class mjBizAppsCredentialingEvaluationRunResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingEvaluationRunViewResult)
    async RunmjBizAppsCredentialingEvaluationRunViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingEvaluationRunViewResult)
    async RunmjBizAppsCredentialingEvaluationRunViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingEvaluationRunViewResult)
    async RunmjBizAppsCredentialingEvaluationRunDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Evaluation Runs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingEvaluationRun_, { nullable: true })
    async mjBizAppsCredentialingEvaluationRun(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingEvaluationRun_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Evaluation Runs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwEvaluationRuns')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Evaluation Runs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Evaluation Runs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingEvaluationRun_)
    async CreatemjBizAppsCredentialingEvaluationRun(
        @Arg('input', () => CreatemjBizAppsCredentialingEvaluationRunInput) input: CreatemjBizAppsCredentialingEvaluationRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Evaluation Runs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingEvaluationRun_)
    async UpdatemjBizAppsCredentialingEvaluationRun(
        @Arg('input', () => UpdatemjBizAppsCredentialingEvaluationRunInput) input: UpdatemjBizAppsCredentialingEvaluationRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Evaluation Runs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingEvaluationRun_)
    async DeletemjBizAppsCredentialingEvaluationRun(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Evaluation Runs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Evidence Documents
//****************************************************************************
@ObjectType({ description: "An evidence file uploaded to a subject's document library." })
export class mjBizAppsCredentialingEvidenceDocument_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The subject that owns this document. Cannot be changed after creation."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The document requirement this upload fulfills, or NULL for a general upload."}) 
    @MaxLength(36)
    DocumentRequirementID?: string;
        
    @Field({nullable: true, description: "The underlying MemberJunction File record storing the uploaded bytes."}) 
    @MaxLength(36)
    FileID?: string;
        
    @Field({nullable: true, description: "Sanitized original file name as uploaded."}) 
    @MaxLength(255)
    FileName?: string;
        
    @Field({nullable: true, description: "MIME content type of the uploaded file."}) 
    @MaxLength(150)
    ContentType?: string;
        
    @Field(() => Int, {nullable: true, description: "Size of the uploaded file in bytes."}) 
    SizeBytes?: number;
        
    @Field({nullable: true, description: "Lowercase hex SHA-256 digest of the uploaded file bytes."}) 
    @MaxLength(64)
    ContentHash?: string;
        
    @Field({nullable: true, description: "Plain text extracted or recognized from the file. Written once and never modified afterward."}) 
    ExtractedText?: string;
        
    @Field({nullable: true, description: "Outcome of text extraction or recognition for this document."}) 
    @MaxLength(30)
    TextStatus?: string;
        
    @Field({nullable: true, description: "User-facing sentence explaining any text status other than Extracted."}) 
    @MaxLength(500)
    TextNote?: string;
        
    @Field(() => Int, {nullable: true, description: "Page count of the document when known."}) 
    PageCount?: number;
        
    @Field({nullable: true, description: "Current state of background evidence reading for this document."}) 
    @MaxLength(30)
    ReadingStatus?: string;
        
    @Field({nullable: true, description: "User-facing note describing the outcome or failure of evidence reading."}) 
    @MaxLength(500)
    ReadingNote?: string;
        
    @Field({nullable: true, description: "Identifier of the background worker claim currently processing this document."}) 
    @MaxLength(36)
    ReadingClaimID?: string;
        
    @Field({nullable: true, description: "Timestamp when the active reading claim was taken or last renewed."}) 
    ReadingClaimedAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "Number of failed or attempted reading runs. Failed reads retry up to 3 attempts."}) 
    ReadingAttempts?: number;
        
    @Field({nullable: true, description: "Currency status of this document in the subject's library."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "The prior document version that this upload replaced."}) 
    @MaxLength(36)
    SupersedesDocumentID?: string;
        
    @Field({nullable: true, description: "Timestamp when a contact most recently confirmed this document is still current."}) 
    ConfirmedCurrentAt?: Date;
        
    @Field({nullable: true, description: "The user who uploaded this document."}) 
    @MaxLength(36)
    UploadedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when this document was uploaded."}) 
    UploadedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    DocumentRequirement?: string;
        
    @Field({nullable: true}) 
    @MaxLength(500)
    File?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    SupersedesDocument?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    UploadedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Evidence Documents
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingEvidenceDocumentInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    DocumentRequirementID: string | null;

    @Field({ nullable: true })
    FileID?: string;

    @Field({ nullable: true })
    FileName?: string;

    @Field({ nullable: true })
    ContentType?: string;

    @Field(() => Int, { nullable: true })
    SizeBytes?: number;

    @Field({ nullable: true })
    ContentHash?: string;

    @Field({ nullable: true })
    ExtractedText: string | null;

    @Field({ nullable: true })
    TextStatus?: string;

    @Field({ nullable: true })
    TextNote: string | null;

    @Field(() => Int, { nullable: true })
    PageCount: number | null;

    @Field({ nullable: true })
    ReadingStatus?: string;

    @Field({ nullable: true })
    ReadingNote: string | null;

    @Field({ nullable: true })
    ReadingClaimID: string | null;

    @Field({ nullable: true })
    ReadingClaimedAt: Date | null;

    @Field(() => Int, { nullable: true })
    ReadingAttempts?: number;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SupersedesDocumentID: string | null;

    @Field({ nullable: true })
    ConfirmedCurrentAt: Date | null;

    @Field({ nullable: true })
    UploadedByUserID?: string;

    @Field({ nullable: true })
    UploadedAt?: Date;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Evidence Documents
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingEvidenceDocumentInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    DocumentRequirementID?: string | null;

    @Field({ nullable: true })
    FileID?: string;

    @Field({ nullable: true })
    FileName?: string;

    @Field({ nullable: true })
    ContentType?: string;

    @Field(() => Int, { nullable: true })
    SizeBytes?: number;

    @Field({ nullable: true })
    ContentHash?: string;

    @Field({ nullable: true })
    ExtractedText?: string | null;

    @Field({ nullable: true })
    TextStatus?: string;

    @Field({ nullable: true })
    TextNote?: string | null;

    @Field(() => Int, { nullable: true })
    PageCount?: number | null;

    @Field({ nullable: true })
    ReadingStatus?: string;

    @Field({ nullable: true })
    ReadingNote?: string | null;

    @Field({ nullable: true })
    ReadingClaimID?: string | null;

    @Field({ nullable: true })
    ReadingClaimedAt?: Date | null;

    @Field(() => Int, { nullable: true })
    ReadingAttempts?: number;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SupersedesDocumentID?: string | null;

    @Field({ nullable: true })
    ConfirmedCurrentAt?: Date | null;

    @Field({ nullable: true })
    UploadedByUserID?: string;

    @Field({ nullable: true })
    UploadedAt?: Date;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Evidence Documents
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingEvidenceDocumentViewResult {
    @Field(() => [mjBizAppsCredentialingEvidenceDocument_])
    Results: mjBizAppsCredentialingEvidenceDocument_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingEvidenceDocument_)
export class mjBizAppsCredentialingEvidenceDocumentResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingEvidenceDocumentViewResult)
    async RunmjBizAppsCredentialingEvidenceDocumentViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingEvidenceDocumentViewResult)
    async RunmjBizAppsCredentialingEvidenceDocumentViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingEvidenceDocumentViewResult)
    async RunmjBizAppsCredentialingEvidenceDocumentDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Evidence Documents';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingEvidenceDocument_, { nullable: true })
    async mjBizAppsCredentialingEvidenceDocument(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingEvidenceDocument_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Evidence Documents', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwEvidenceDocuments')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Evidence Documents', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Evidence Documents', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingEvidenceDocument_)
    async CreatemjBizAppsCredentialingEvidenceDocument(
        @Arg('input', () => CreatemjBizAppsCredentialingEvidenceDocumentInput) input: CreatemjBizAppsCredentialingEvidenceDocumentInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Evidence Documents', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingEvidenceDocument_)
    async UpdatemjBizAppsCredentialingEvidenceDocument(
        @Arg('input', () => UpdatemjBizAppsCredentialingEvidenceDocumentInput) input: UpdatemjBizAppsCredentialingEvidenceDocumentInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Evidence Documents', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingEvidenceDocument_)
    async DeletemjBizAppsCredentialingEvidenceDocument(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Evidence Documents', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Extractions
//****************************************************************************
@ObjectType({ description: "An extracted answer and supporting excerpt read from one evidence document for one standard." })
export class mjBizAppsCredentialingExtraction_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The evidence document this extraction was read from."}) 
    @MaxLength(36)
    EvidenceDocumentID?: string;
        
    @Field({nullable: true, description: "The standard this extraction addresses."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The subject of the evidence document, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The drafted answer extracted for the standard."}) 
    Value?: string;
        
    @Field({nullable: true, description: "Verbatim quote from the document's ExtractedText supporting this extraction."}) 
    Excerpt?: string;
        
    @Field(() => Int, {nullable: true, description: "Zero-based character start offset of Excerpt within ExtractedText."}) 
    StartOffset?: number;
        
    @Field(() => Int, {nullable: true, description: "Exclusive character end offset of Excerpt within ExtractedText."}) 
    EndOffset?: number;
        
    @Field({nullable: true, description: "Page number or label where the excerpt appears, when known."}) 
    @MaxLength(50)
    PageReference?: string;
        
    @Field({nullable: true, description: "Section heading path enclosing the excerpt, when known."}) 
    @MaxLength(1000)
    HeadingPath?: string;
        
    @Field(() => Float, {nullable: true, description: "Reader confidence score between 0 and 1."}) 
    Confidence?: number;
        
    @Field({nullable: true, description: "Explanation of how the excerpt supports the extracted value."}) 
    Reasoning?: string;
        
    @Field({nullable: true, description: "Review state of this extraction."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether a newer reading superseded this extraction."}) 
    IsSuperseded?: boolean;
        
    @Field({nullable: true, description: "The MemberJunction AI prompt run that produced this extraction, or NULL for test readers."}) 
    @MaxLength(36)
    AIPromptRunID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    EvidenceDocument?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AIPromptRun?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Extractions
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingExtractionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    EvidenceDocumentID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Value?: string;

    @Field({ nullable: true })
    Excerpt?: string;

    @Field(() => Int, { nullable: true })
    StartOffset?: number;

    @Field(() => Int, { nullable: true })
    EndOffset?: number;

    @Field({ nullable: true })
    PageReference: string | null;

    @Field({ nullable: true })
    HeadingPath: string | null;

    @Field(() => Float, { nullable: true })
    Confidence?: number;

    @Field({ nullable: true })
    Reasoning: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Boolean, { nullable: true })
    IsSuperseded?: boolean;

    @Field({ nullable: true })
    AIPromptRunID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Extractions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingExtractionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    EvidenceDocumentID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Value?: string;

    @Field({ nullable: true })
    Excerpt?: string;

    @Field(() => Int, { nullable: true })
    StartOffset?: number;

    @Field(() => Int, { nullable: true })
    EndOffset?: number;

    @Field({ nullable: true })
    PageReference?: string | null;

    @Field({ nullable: true })
    HeadingPath?: string | null;

    @Field(() => Float, { nullable: true })
    Confidence?: number;

    @Field({ nullable: true })
    Reasoning?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Boolean, { nullable: true })
    IsSuperseded?: boolean;

    @Field({ nullable: true })
    AIPromptRunID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Extractions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingExtractionViewResult {
    @Field(() => [mjBizAppsCredentialingExtraction_])
    Results: mjBizAppsCredentialingExtraction_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingExtraction_)
export class mjBizAppsCredentialingExtractionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingExtractionViewResult)
    async RunmjBizAppsCredentialingExtractionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingExtractionViewResult)
    async RunmjBizAppsCredentialingExtractionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingExtractionViewResult)
    async RunmjBizAppsCredentialingExtractionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Extractions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingExtraction_, { nullable: true })
    async mjBizAppsCredentialingExtraction(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingExtraction_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Extractions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwExtractions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Extractions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Extractions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingExtraction_)
    async CreatemjBizAppsCredentialingExtraction(
        @Arg('input', () => CreatemjBizAppsCredentialingExtractionInput) input: CreatemjBizAppsCredentialingExtractionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Extractions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingExtraction_)
    async UpdatemjBizAppsCredentialingExtraction(
        @Arg('input', () => UpdatemjBizAppsCredentialingExtractionInput) input: UpdatemjBizAppsCredentialingExtractionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Extractions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingExtraction_)
    async DeletemjBizAppsCredentialingExtraction(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Extractions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Hook Runs
//****************************************************************************
@ObjectType({ description: "An execution record of a ProgramVersionHook triggered by a stage change, signature, issuance, or cycle opening." })
export class mjBizAppsCredentialingHookRun_ {
    @Field({description: "Unique identifier for the hook run."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The version hook definition that was triggered."}) 
    @MaxLength(36)
    ProgramVersionHookID?: string;
        
    @Field({nullable: true, description: "The credentialing subject this hook run concerns, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The application that triggered this run, or NULL for credential/cycle-only triggers."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The credential that triggered this run for On Issued hooks, or NULL."}) 
    @MaxLength(36)
    CredentialID?: string;
        
    @Field({nullable: true, description: "The renewal cycle that triggered this run for On Cycle Opened hooks, or NULL."}) 
    @MaxLength(36)
    CycleID?: string;
        
    @Field({nullable: true, description: "Idempotency key identifying the triggering event (for example stage-change:<id>)."}) 
    @MaxLength(200)
    TriggerKey?: string;
        
    @Field({nullable: true, description: "Current status of the hook run: Running, Complete, Failed, or Superseded."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Timestamp when the hook run was started."}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the hook run reached a final status, or NULL while Running."}) 
    FinishedAt?: Date;
        
    @Field({nullable: true, description: "Parent MJ Task ID of the submitted task graph, or NULL before submission."}) 
    @MaxLength(36)
    ParentTaskID?: string;
        
    @Field({nullable: true, description: "Short note describing completion, supersession, or failure reason."}) 
    @MaxLength(500)
    Note?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ProgramVersionHook?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    Credential?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ParentTask?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Hook Runs
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingHookRunInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramVersionHookID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ApplicationID: string | null;

    @Field({ nullable: true })
    CredentialID: string | null;

    @Field({ nullable: true })
    CycleID: string | null;

    @Field({ nullable: true })
    TriggerKey?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    StartedAt?: Date;

    @Field({ nullable: true })
    FinishedAt: Date | null;

    @Field({ nullable: true })
    ParentTaskID: string | null;

    @Field({ nullable: true })
    Note: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Hook Runs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingHookRunInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramVersionHookID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ApplicationID?: string | null;

    @Field({ nullable: true })
    CredentialID?: string | null;

    @Field({ nullable: true })
    CycleID?: string | null;

    @Field({ nullable: true })
    TriggerKey?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    StartedAt?: Date;

    @Field({ nullable: true })
    FinishedAt?: Date | null;

    @Field({ nullable: true })
    ParentTaskID?: string | null;

    @Field({ nullable: true })
    Note?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Hook Runs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingHookRunViewResult {
    @Field(() => [mjBizAppsCredentialingHookRun_])
    Results: mjBizAppsCredentialingHookRun_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingHookRun_)
export class mjBizAppsCredentialingHookRunResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingHookRunViewResult)
    async RunmjBizAppsCredentialingHookRunViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingHookRunViewResult)
    async RunmjBizAppsCredentialingHookRunViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingHookRunViewResult)
    async RunmjBizAppsCredentialingHookRunDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Hook Runs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingHookRun_, { nullable: true })
    async mjBizAppsCredentialingHookRun(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingHookRun_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Hook Runs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwHookRuns')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Hook Runs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Hook Runs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingHookRun_)
    async CreatemjBizAppsCredentialingHookRun(
        @Arg('input', () => CreatemjBizAppsCredentialingHookRunInput) input: CreatemjBizAppsCredentialingHookRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Hook Runs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingHookRun_)
    async UpdatemjBizAppsCredentialingHookRun(
        @Arg('input', () => UpdatemjBizAppsCredentialingHookRunInput) input: UpdatemjBizAppsCredentialingHookRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Hook Runs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingHookRun_)
    async DeletemjBizAppsCredentialingHookRun(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Hook Runs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Import Batches
//****************************************************************************
@ObjectType({ description: "A historical data import batch, keyed by organization and bundle hash for resumable execution." })
export class mjBizAppsCredentialingImportBatch_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization into which the historical bundle is imported."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "Name of the imported bundle manifest file or folder."}) 
    @MaxLength(255)
    FileName?: string;
        
    @Field({nullable: true, description: "SHA-256 digest of the normalized import bundle."}) 
    @MaxLength(64)
    ContentHash?: string;
        
    @Field({nullable: true, description: "Bundle schema format version declared in the import manifest."}) 
    @MaxLength(20)
    FormatVersion?: string;
        
    @Field({nullable: true, description: "Whether this import batch is still running or has completed."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "The user who executed the import."}) 
    @MaxLength(36)
    ImportedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the import batch started."}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the import batch finished."}) 
    FinishedAt?: Date;
        
    @Field({nullable: true, description: "JSON summary of imported, skipped and existing record counts."}) 
    Counts?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ImportedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Import Batches
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingImportBatchInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    FileName?: string;

    @Field({ nullable: true })
    ContentHash?: string;

    @Field({ nullable: true })
    FormatVersion?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ImportedByUserID?: string;

    @Field({ nullable: true })
    StartedAt?: Date;

    @Field({ nullable: true })
    FinishedAt: Date | null;

    @Field({ nullable: true })
    Counts: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Import Batches
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingImportBatchInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    FileName?: string;

    @Field({ nullable: true })
    ContentHash?: string;

    @Field({ nullable: true })
    FormatVersion?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ImportedByUserID?: string;

    @Field({ nullable: true })
    StartedAt?: Date;

    @Field({ nullable: true })
    FinishedAt?: Date | null;

    @Field({ nullable: true })
    Counts?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Import Batches
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingImportBatchViewResult {
    @Field(() => [mjBizAppsCredentialingImportBatch_])
    Results: mjBizAppsCredentialingImportBatch_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingImportBatch_)
export class mjBizAppsCredentialingImportBatchResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingImportBatchViewResult)
    async RunmjBizAppsCredentialingImportBatchViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingImportBatchViewResult)
    async RunmjBizAppsCredentialingImportBatchViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingImportBatchViewResult)
    async RunmjBizAppsCredentialingImportBatchDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Import Batches';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingImportBatch_, { nullable: true })
    async mjBizAppsCredentialingImportBatch(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingImportBatch_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Import Batches', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwImportBatches')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Import Batches', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Import Batches', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingImportBatch_)
    async CreatemjBizAppsCredentialingImportBatch(
        @Arg('input', () => CreatemjBizAppsCredentialingImportBatchInput) input: CreatemjBizAppsCredentialingImportBatchInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Import Batches', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingImportBatch_)
    async UpdatemjBizAppsCredentialingImportBatch(
        @Arg('input', () => UpdatemjBizAppsCredentialingImportBatchInput) input: UpdatemjBizAppsCredentialingImportBatchInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Import Batches', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingImportBatch_)
    async DeletemjBizAppsCredentialingImportBatch(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Import Batches', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Message Releases
//****************************************************************************
@ObjectType({ description: "Staff release decision recorded for a held reviewer message." })
export class mjBizAppsCredentialingMessageRelease_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The held message this decision acts upon."}) 
    @MaxLength(36)
    ReviewMessageID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Outcome of staff review: Released, Rewritten or Declined."}) 
    @MaxLength(20)
    Decision?: string;
        
    @Field({nullable: true, description: "The staff user who decided the release."}) 
    @MaxLength(36)
    DecidedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the release decision was recorded."}) 
    DecidedAt?: Date;
        
    @Field({nullable: true, description: "Optional staff note explaining the release or decline decision."}) 
    Note?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    DecidedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Message Releases
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingMessageReleaseInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ReviewMessageID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Decision?: string;

    @Field({ nullable: true })
    DecidedByUserID?: string;

    @Field({ nullable: true })
    DecidedAt?: Date;

    @Field({ nullable: true })
    Note: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Message Releases
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingMessageReleaseInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ReviewMessageID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Decision?: string;

    @Field({ nullable: true })
    DecidedByUserID?: string;

    @Field({ nullable: true })
    DecidedAt?: Date;

    @Field({ nullable: true })
    Note?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Message Releases
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingMessageReleaseViewResult {
    @Field(() => [mjBizAppsCredentialingMessageRelease_])
    Results: mjBizAppsCredentialingMessageRelease_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingMessageRelease_)
export class mjBizAppsCredentialingMessageReleaseResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingMessageReleaseViewResult)
    async RunmjBizAppsCredentialingMessageReleaseViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingMessageReleaseViewResult)
    async RunmjBizAppsCredentialingMessageReleaseViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingMessageReleaseViewResult)
    async RunmjBizAppsCredentialingMessageReleaseDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Message Releases';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingMessageRelease_, { nullable: true })
    async mjBizAppsCredentialingMessageRelease(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingMessageRelease_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Message Releases', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwMessageReleases')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Message Releases', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Message Releases', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingMessageRelease_)
    async CreatemjBizAppsCredentialingMessageRelease(
        @Arg('input', () => CreatemjBizAppsCredentialingMessageReleaseInput) input: CreatemjBizAppsCredentialingMessageReleaseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Message Releases', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingMessageRelease_)
    async UpdatemjBizAppsCredentialingMessageRelease(
        @Arg('input', () => UpdatemjBizAppsCredentialingMessageReleaseInput) input: UpdatemjBizAppsCredentialingMessageReleaseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Message Releases', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingMessageRelease_)
    async DeletemjBizAppsCredentialingMessageRelease(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Message Releases', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Mode Changes
//****************************************************************************
@ObjectType({ description: "Audit record of a human-approved promotion or demotion of a standard's evaluation mode." })
export class mjBizAppsCredentialingModeChange_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The standard whose evaluation mode changed."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The program version containing the standard."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "Evaluation mode prior to the change."}) 
    @MaxLength(20)
    FromMode?: string;
        
    @Field({nullable: true, description: "Evaluation mode after the change."}) 
    @MaxLength(20)
    ToMode?: string;
        
    @Field({nullable: true, description: "The staff user who performed the mode change."}) 
    @MaxLength(36)
    ChangedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the mode change occurred."}) 
    ChangedAt?: Date;
        
    @Field({nullable: true, description: "JSON snapshot of the program version thresholds and measured statistics at the moment of change."}) 
    Evidence?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ChangedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Mode Changes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingModeChangeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    FromMode?: string;

    @Field({ nullable: true })
    ToMode?: string;

    @Field({ nullable: true })
    ChangedByUserID?: string;

    @Field({ nullable: true })
    ChangedAt?: Date;

    @Field({ nullable: true })
    Evidence?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Mode Changes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingModeChangeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    FromMode?: string;

    @Field({ nullable: true })
    ToMode?: string;

    @Field({ nullable: true })
    ChangedByUserID?: string;

    @Field({ nullable: true })
    ChangedAt?: Date;

    @Field({ nullable: true })
    Evidence?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Mode Changes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingModeChangeViewResult {
    @Field(() => [mjBizAppsCredentialingModeChange_])
    Results: mjBizAppsCredentialingModeChange_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingModeChange_)
export class mjBizAppsCredentialingModeChangeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingModeChangeViewResult)
    async RunmjBizAppsCredentialingModeChangeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingModeChangeViewResult)
    async RunmjBizAppsCredentialingModeChangeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingModeChangeViewResult)
    async RunmjBizAppsCredentialingModeChangeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Mode Changes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingModeChange_, { nullable: true })
    async mjBizAppsCredentialingModeChange(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingModeChange_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Mode Changes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwModeChanges')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Mode Changes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Mode Changes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingModeChange_)
    async CreatemjBizAppsCredentialingModeChange(
        @Arg('input', () => CreatemjBizAppsCredentialingModeChangeInput) input: CreatemjBizAppsCredentialingModeChangeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Mode Changes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingModeChange_)
    async UpdatemjBizAppsCredentialingModeChange(
        @Arg('input', () => UpdatemjBizAppsCredentialingModeChangeInput) input: UpdatemjBizAppsCredentialingModeChangeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Mode Changes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingModeChange_)
    async DeletemjBizAppsCredentialingModeChange(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Mode Changes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Notification Logs
//****************************************************************************
@ObjectType({ description: "Transactional notification outbox ensuring every committed event queues its notification once." })
export class mjBizAppsCredentialingNotificationLog_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "Idempotency key derived from the causing record and recipient user."}) 
    @MaxLength(200)
    EventKey?: string;
        
    @Field({nullable: true, description: "The recipient user account."}) 
    @MaxLength(36)
    UserID?: string;
        
    @Field({nullable: true, description: "Name of the MemberJunction User Notification Type."}) 
    @MaxLength(100)
    TypeName?: string;
        
    @Field({nullable: true, description: "Notification heading."}) 
    @MaxLength(255)
    Title?: string;
        
    @Field({nullable: true, description: "Notification body text, containing only role-safe wording for external recipients."}) 
    Body?: string;
        
    @Field({nullable: true, description: "JSON target describing the Credentialing screen and parameters to open on click."}) 
    Target?: string;
        
    @Field({nullable: true, description: "Timestamp when the platform notifier delivered this notification, or NULL while pending."}) 
    DeliveredAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "Number of delivery attempts made so far."}) 
    Attempts?: number;
        
    @Field({nullable: true, description: "Last delivery error recorded when delivery failed."}) 
    @MaxLength(500)
    LastError?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    User?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Notification Logs
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingNotificationLogInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    EventKey?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field({ nullable: true })
    TypeName?: string;

    @Field({ nullable: true })
    Title?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    Target?: string;

    @Field({ nullable: true })
    DeliveredAt: Date | null;

    @Field(() => Int, { nullable: true })
    Attempts?: number;

    @Field({ nullable: true })
    LastError: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Notification Logs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingNotificationLogInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    EventKey?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field({ nullable: true })
    TypeName?: string;

    @Field({ nullable: true })
    Title?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    Target?: string;

    @Field({ nullable: true })
    DeliveredAt?: Date | null;

    @Field(() => Int, { nullable: true })
    Attempts?: number;

    @Field({ nullable: true })
    LastError?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Notification Logs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingNotificationLogViewResult {
    @Field(() => [mjBizAppsCredentialingNotificationLog_])
    Results: mjBizAppsCredentialingNotificationLog_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingNotificationLog_)
export class mjBizAppsCredentialingNotificationLogResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingNotificationLogViewResult)
    async RunmjBizAppsCredentialingNotificationLogViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingNotificationLogViewResult)
    async RunmjBizAppsCredentialingNotificationLogViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingNotificationLogViewResult)
    async RunmjBizAppsCredentialingNotificationLogDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Notification Logs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingNotificationLog_, { nullable: true })
    async mjBizAppsCredentialingNotificationLog(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingNotificationLog_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Notification Logs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwNotificationLogs')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Notification Logs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Notification Logs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingNotificationLog_)
    async CreatemjBizAppsCredentialingNotificationLog(
        @Arg('input', () => CreatemjBizAppsCredentialingNotificationLogInput) input: CreatemjBizAppsCredentialingNotificationLogInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Notification Logs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingNotificationLog_)
    async UpdatemjBizAppsCredentialingNotificationLog(
        @Arg('input', () => UpdatemjBizAppsCredentialingNotificationLogInput) input: UpdatemjBizAppsCredentialingNotificationLogInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Notification Logs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingNotificationLog_)
    async DeletemjBizAppsCredentialingNotificationLog(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Notification Logs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Observation Reactions
//****************************************************************************
@ObjectType({ description: "A reviewer's calibration reaction to an AI review observation, retaining change history via IsCurrent." })
export class mjBizAppsCredentialingObservationReaction_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The observation being reacted to."}) 
    @MaxLength(36)
    ReviewObservationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The reviewer who recorded this reaction."}) 
    @MaxLength(36)
    ReviewerUserID?: string;
        
    @Field({nullable: true, description: "Reviewer's judgment on the AI observation."}) 
    @MaxLength(20)
    Reaction?: string;
        
    @Field({nullable: true, description: "One-line explanation, required when Reaction is Disagree."}) 
    Rationale?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this row is the reviewer's current reaction for this observation."}) 
    IsCurrent?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    ReviewObservation?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ReviewerUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Observation Reactions
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingObservationReactionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ReviewObservationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewerUserID?: string;

    @Field({ nullable: true })
    Reaction?: string;

    @Field({ nullable: true })
    Rationale: string | null;

    @Field(() => Boolean, { nullable: true })
    IsCurrent?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Observation Reactions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingObservationReactionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ReviewObservationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewerUserID?: string;

    @Field({ nullable: true })
    Reaction?: string;

    @Field({ nullable: true })
    Rationale?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsCurrent?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Observation Reactions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingObservationReactionViewResult {
    @Field(() => [mjBizAppsCredentialingObservationReaction_])
    Results: mjBizAppsCredentialingObservationReaction_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingObservationReaction_)
export class mjBizAppsCredentialingObservationReactionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingObservationReactionViewResult)
    async RunmjBizAppsCredentialingObservationReactionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingObservationReactionViewResult)
    async RunmjBizAppsCredentialingObservationReactionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingObservationReactionViewResult)
    async RunmjBizAppsCredentialingObservationReactionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Observation Reactions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingObservationReaction_, { nullable: true })
    async mjBizAppsCredentialingObservationReaction(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingObservationReaction_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Observation Reactions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwObservationReactions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Observation Reactions', userPayload, EntityPermissionType.Read, 'AND');
        this.createRecordAccessAuditLogRecord(provider, userPayload, 'MJ_BizApps_Credentialing: Observation Reactions', ID)
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Observation Reactions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingObservationReaction_)
    async CreatemjBizAppsCredentialingObservationReaction(
        @Arg('input', () => CreatemjBizAppsCredentialingObservationReactionInput) input: CreatemjBizAppsCredentialingObservationReactionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Observation Reactions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingObservationReaction_)
    async UpdatemjBizAppsCredentialingObservationReaction(
        @Arg('input', () => UpdatemjBizAppsCredentialingObservationReactionInput) input: UpdatemjBizAppsCredentialingObservationReactionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Observation Reactions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingObservationReaction_)
    async DeletemjBizAppsCredentialingObservationReaction(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Observation Reactions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Oral Board Sessions
//****************************************************************************
@ObjectType({ description: "A scheduled sitting of an Oral Board review team for an application." })
export class mjBizAppsCredentialingOralBoardSession_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application the oral board examines."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The Oral Board review team that sits this session."}) 
    @MaxLength(36)
    ReviewTeamID?: string;
        
    @Field({nullable: true, description: "When the session starts."}) 
    StartsAt?: Date;
        
    @Field({nullable: true, description: "When the session ends."}) 
    EndsAt?: Date;
        
    @Field({nullable: true, description: "How the board meets: On Site, Virtual, or Hybrid."}) 
    @MaxLength(20)
    Format?: string;
        
    @Field({nullable: true, description: "Where the board meets: an address, a room, or a meeting link."}) 
    @MaxLength(500)
    Location?: string;
        
    @Field({nullable: true, description: "Optional agenda for the session."}) 
    Agenda?: string;
        
    @Field({nullable: true, description: "Where the session stands: Scheduled, Completed, or Cancelled."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "When the session was marked Completed."}) 
    CompletedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    ReviewTeam?: string;
        
    @Field(() => Float, {nullable: true}) 
    _mj__Latitude?: number;
        
    @Field(() => Float, {nullable: true}) 
    _mj__Longitude?: number;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Oral Board Sessions
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingOralBoardSessionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewTeamID?: string;

    @Field({ nullable: true })
    StartsAt?: Date;

    @Field({ nullable: true })
    EndsAt?: Date;

    @Field({ nullable: true })
    Format?: string;

    @Field({ nullable: true })
    Location: string | null;

    @Field({ nullable: true })
    Agenda: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    CompletedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Oral Board Sessions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingOralBoardSessionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewTeamID?: string;

    @Field({ nullable: true })
    StartsAt?: Date;

    @Field({ nullable: true })
    EndsAt?: Date;

    @Field({ nullable: true })
    Format?: string;

    @Field({ nullable: true })
    Location?: string | null;

    @Field({ nullable: true })
    Agenda?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    CompletedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Oral Board Sessions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingOralBoardSessionViewResult {
    @Field(() => [mjBizAppsCredentialingOralBoardSession_])
    Results: mjBizAppsCredentialingOralBoardSession_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingOralBoardSession_)
export class mjBizAppsCredentialingOralBoardSessionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingOralBoardSessionViewResult)
    async RunmjBizAppsCredentialingOralBoardSessionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOralBoardSessionViewResult)
    async RunmjBizAppsCredentialingOralBoardSessionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOralBoardSessionViewResult)
    async RunmjBizAppsCredentialingOralBoardSessionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Oral Board Sessions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingOralBoardSession_, { nullable: true })
    async mjBizAppsCredentialingOralBoardSession(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingOralBoardSession_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Oral Board Sessions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwOralBoardSessions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Oral Board Sessions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Oral Board Sessions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingOralBoardSession_)
    async CreatemjBizAppsCredentialingOralBoardSession(
        @Arg('input', () => CreatemjBizAppsCredentialingOralBoardSessionInput) input: CreatemjBizAppsCredentialingOralBoardSessionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Oral Board Sessions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingOralBoardSession_)
    async UpdatemjBizAppsCredentialingOralBoardSession(
        @Arg('input', () => UpdatemjBizAppsCredentialingOralBoardSessionInput) input: UpdatemjBizAppsCredentialingOralBoardSessionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Oral Board Sessions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingOralBoardSession_)
    async DeletemjBizAppsCredentialingOralBoardSession(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Oral Board Sessions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Organization Memberships
//****************************************************************************
@ObjectType({ description: "A staff member's membership of an accrediting organization. It is what lets that person see and author the organization's programs." })
export class mjBizAppsCredentialingOrganizationMembership_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization the person belongs to."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "The user who is a staff member of the organization."}) 
    @MaxLength(36)
    UserID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    User?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Memberships
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingOrganizationMembershipInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Memberships
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingOrganizationMembershipInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Organization Memberships
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingOrganizationMembershipViewResult {
    @Field(() => [mjBizAppsCredentialingOrganizationMembership_])
    Results: mjBizAppsCredentialingOrganizationMembership_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingOrganizationMembership_)
export class mjBizAppsCredentialingOrganizationMembershipResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingOrganizationMembershipViewResult)
    async RunmjBizAppsCredentialingOrganizationMembershipViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationMembershipViewResult)
    async RunmjBizAppsCredentialingOrganizationMembershipViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationMembershipViewResult)
    async RunmjBizAppsCredentialingOrganizationMembershipDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Organization Memberships';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingOrganizationMembership_, { nullable: true })
    async mjBizAppsCredentialingOrganizationMembership(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingOrganizationMembership_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Organization Memberships', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwOrganizationMemberships')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Organization Memberships', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Organization Memberships', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationMembership_)
    async CreatemjBizAppsCredentialingOrganizationMembership(
        @Arg('input', () => CreatemjBizAppsCredentialingOrganizationMembershipInput) input: CreatemjBizAppsCredentialingOrganizationMembershipInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Organization Memberships', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingOrganizationMembership_)
    async UpdatemjBizAppsCredentialingOrganizationMembership(
        @Arg('input', () => UpdatemjBizAppsCredentialingOrganizationMembershipInput) input: UpdatemjBizAppsCredentialingOrganizationMembershipInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Organization Memberships', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationMembership_)
    async DeletemjBizAppsCredentialingOrganizationMembership(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Organization Memberships', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Organization Reviewers
//****************************************************************************
@ObjectType({ description: "A peer reviewer registered with an accrediting organization for assignment to applications." })
export class mjBizAppsCredentialingOrganizationReviewer_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization this reviewer may be assigned for."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "The MemberJunction user account of the reviewer."}) 
    @MaxLength(36)
    UserID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this reviewer is active and eligible for new assignments."}) 
    IsActive?: boolean;
        
    @Field({nullable: true, description: "The staff user who invited or registered this reviewer."}) 
    @MaxLength(36)
    InvitedByUserID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    User?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    InvitedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Reviewers
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingOrganizationReviewerInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field({ nullable: true })
    InvitedByUserID?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Reviewers
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingOrganizationReviewerInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field({ nullable: true })
    InvitedByUserID?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Organization Reviewers
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingOrganizationReviewerViewResult {
    @Field(() => [mjBizAppsCredentialingOrganizationReviewer_])
    Results: mjBizAppsCredentialingOrganizationReviewer_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingOrganizationReviewer_)
export class mjBizAppsCredentialingOrganizationReviewerResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingOrganizationReviewerViewResult)
    async RunmjBizAppsCredentialingOrganizationReviewerViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationReviewerViewResult)
    async RunmjBizAppsCredentialingOrganizationReviewerViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationReviewerViewResult)
    async RunmjBizAppsCredentialingOrganizationReviewerDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Organization Reviewers';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingOrganizationReviewer_, { nullable: true })
    async mjBizAppsCredentialingOrganizationReviewer(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingOrganizationReviewer_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Organization Reviewers', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwOrganizationReviewers')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Organization Reviewers', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Organization Reviewers', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationReviewer_)
    async CreatemjBizAppsCredentialingOrganizationReviewer(
        @Arg('input', () => CreatemjBizAppsCredentialingOrganizationReviewerInput) input: CreatemjBizAppsCredentialingOrganizationReviewerInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Organization Reviewers', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingOrganizationReviewer_)
    async UpdatemjBizAppsCredentialingOrganizationReviewer(
        @Arg('input', () => UpdatemjBizAppsCredentialingOrganizationReviewerInput) input: UpdatemjBizAppsCredentialingOrganizationReviewerInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Organization Reviewers', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationReviewer_)
    async DeletemjBizAppsCredentialingOrganizationReviewer(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Organization Reviewers', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Organization Signatories
//****************************************************************************
@ObjectType({ description: "An authorized executive signatory named for an accrediting organization." })
export class mjBizAppsCredentialingOrganizationSignatory_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization this signatory signs decisions for."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "The MemberJunction user account authorized to sign."}) 
    @MaxLength(36)
    UserID?: string;
        
    @Field({nullable: true, description: "Official title printed under the signatory's name on decision letters."}) 
    @MaxLength(255)
    Title?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this signatory is currently active and permitted to sign decisions."}) 
    IsActive?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    User?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Signatories
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingOrganizationSignatoryInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field({ nullable: true })
    Title?: string;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Signatories
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingOrganizationSignatoryInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field({ nullable: true })
    Title?: string;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Organization Signatories
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingOrganizationSignatoryViewResult {
    @Field(() => [mjBizAppsCredentialingOrganizationSignatory_])
    Results: mjBizAppsCredentialingOrganizationSignatory_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingOrganizationSignatory_)
export class mjBizAppsCredentialingOrganizationSignatoryResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingOrganizationSignatoryViewResult)
    async RunmjBizAppsCredentialingOrganizationSignatoryViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationSignatoryViewResult)
    async RunmjBizAppsCredentialingOrganizationSignatoryViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationSignatoryViewResult)
    async RunmjBizAppsCredentialingOrganizationSignatoryDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Organization Signatories';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingOrganizationSignatory_, { nullable: true })
    async mjBizAppsCredentialingOrganizationSignatory(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingOrganizationSignatory_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Organization Signatories', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwOrganizationSignatories')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Organization Signatories', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Organization Signatories', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationSignatory_)
    async CreatemjBizAppsCredentialingOrganizationSignatory(
        @Arg('input', () => CreatemjBizAppsCredentialingOrganizationSignatoryInput) input: CreatemjBizAppsCredentialingOrganizationSignatoryInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Organization Signatories', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingOrganizationSignatory_)
    async UpdatemjBizAppsCredentialingOrganizationSignatory(
        @Arg('input', () => UpdatemjBizAppsCredentialingOrganizationSignatoryInput) input: UpdatemjBizAppsCredentialingOrganizationSignatoryInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Organization Signatories', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationSignatory_)
    async DeletemjBizAppsCredentialingOrganizationSignatory(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Organization Signatories', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Organization Templates
//****************************************************************************
@ObjectType({ description: "An organization-editable text template for decision letters or certificates." })
export class mjBizAppsCredentialingOrganizationTemplate_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization that owns this template."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "Whether this template renders decision letters or credential certificates."}) 
    @MaxLength(30)
    Kind?: string;
        
    @Field({nullable: true, description: "Plain-text template body with named placeholders."}) 
    Body?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Templates
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingOrganizationTemplateInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Organization Templates
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingOrganizationTemplateInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Organization Templates
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingOrganizationTemplateViewResult {
    @Field(() => [mjBizAppsCredentialingOrganizationTemplate_])
    Results: mjBizAppsCredentialingOrganizationTemplate_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingOrganizationTemplate_)
export class mjBizAppsCredentialingOrganizationTemplateResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingOrganizationTemplateViewResult)
    async RunmjBizAppsCredentialingOrganizationTemplateViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationTemplateViewResult)
    async RunmjBizAppsCredentialingOrganizationTemplateViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingOrganizationTemplateViewResult)
    async RunmjBizAppsCredentialingOrganizationTemplateDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Organization Templates';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingOrganizationTemplate_, { nullable: true })
    async mjBizAppsCredentialingOrganizationTemplate(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingOrganizationTemplate_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Organization Templates', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwOrganizationTemplates')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Organization Templates', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Organization Templates', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationTemplate_)
    async CreatemjBizAppsCredentialingOrganizationTemplate(
        @Arg('input', () => CreatemjBizAppsCredentialingOrganizationTemplateInput) input: CreatemjBizAppsCredentialingOrganizationTemplateInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Organization Templates', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingOrganizationTemplate_)
    async UpdatemjBizAppsCredentialingOrganizationTemplate(
        @Arg('input', () => UpdatemjBizAppsCredentialingOrganizationTemplateInput) input: UpdatemjBizAppsCredentialingOrganizationTemplateInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Organization Templates', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingOrganizationTemplate_)
    async DeletemjBizAppsCredentialingOrganizationTemplate(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Organization Templates', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Panel Votes
//****************************************************************************
@ObjectType({ description: "A panel vote opened through a registered BasePanelVoteProvider when an application enters Committee." })
export class mjBizAppsCredentialingPanelVote_ {
    @Field({description: "Unique identifier for the panel vote record."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application being decided by this panel vote."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The credentialing subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Name of the registered BasePanelVoteProvider that opened the external election."}) 
    @MaxLength(100)
    ProviderName?: string;
        
    @Field({nullable: true, description: "Identifier of the external election returned by the panel vote provider."}) 
    @MaxLength(100)
    ExternalElectionID?: string;
        
    @Field({nullable: true, description: "Current status of the panel vote: Open, Passed, Failed, Tied, or Void."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Timestamp when the panel vote was opened."}) 
    OpenedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the panel vote result or voiding was recorded, or NULL while Open."}) 
    RecordedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Panel Votes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingPanelVoteInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProviderName?: string;

    @Field({ nullable: true })
    ExternalElectionID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OpenedAt?: Date;

    @Field({ nullable: true })
    RecordedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Panel Votes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingPanelVoteInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ProviderName?: string;

    @Field({ nullable: true })
    ExternalElectionID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OpenedAt?: Date;

    @Field({ nullable: true })
    RecordedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Panel Votes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingPanelVoteViewResult {
    @Field(() => [mjBizAppsCredentialingPanelVote_])
    Results: mjBizAppsCredentialingPanelVote_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingPanelVote_)
export class mjBizAppsCredentialingPanelVoteResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingPanelVoteViewResult)
    async RunmjBizAppsCredentialingPanelVoteViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingPanelVoteViewResult)
    async RunmjBizAppsCredentialingPanelVoteViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingPanelVoteViewResult)
    async RunmjBizAppsCredentialingPanelVoteDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Panel Votes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingPanelVote_, { nullable: true })
    async mjBizAppsCredentialingPanelVote(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingPanelVote_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Panel Votes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwPanelVotes')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Panel Votes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Panel Votes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingPanelVote_)
    async CreatemjBizAppsCredentialingPanelVote(
        @Arg('input', () => CreatemjBizAppsCredentialingPanelVoteInput) input: CreatemjBizAppsCredentialingPanelVoteInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Panel Votes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingPanelVote_)
    async UpdatemjBizAppsCredentialingPanelVote(
        @Arg('input', () => UpdatemjBizAppsCredentialingPanelVoteInput) input: UpdatemjBizAppsCredentialingPanelVoteInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Panel Votes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingPanelVote_)
    async DeletemjBizAppsCredentialingPanelVote(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Panel Votes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Program Outcomes
//****************************************************************************
@ObjectType({ description: "A program-specific decision outcome vocabulary entry mapping display label to disposition and credential standing." })
export class mjBizAppsCredentialingProgramOutcome_ {
    @Field({description: "Unique identifier for the program outcome."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program that defines this outcome option."}) 
    @MaxLength(36)
    ProgramID?: string;
        
    @Field({nullable: true, description: "Stable program-unique outcome code."}) 
    @MaxLength(50)
    Code?: string;
        
    @Field({nullable: true, description: "Human-readable label shown to staff, committees, and applicants."}) 
    @MaxLength(100)
    Label?: string;
        
    @Field({nullable: true, description: "Underlying decision disposition: Approved, Deferred, or Denied."}) 
    @MaxLength(20)
    Disposition?: string;
        
    @Field({nullable: true, description: "Credential standing conferred when Approved (Full, Conditional, or Probation), or NULL."}) 
    @MaxLength(20)
    Standing?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether a decision using this outcome must specify at least one condition before leaving Draft."}) 
    RequiresConditions?: boolean;
        
    @Field(() => Int, {nullable: true, description: "Display ordering within the program's outcome list."}) 
    Sequence?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this outcome option is active for new decisions."}) 
    IsActive?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Program?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Outcomes
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingProgramOutcomeInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    Code?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    Disposition?: string;

    @Field({ nullable: true })
    Standing: string | null;

    @Field(() => Boolean, { nullable: true })
    RequiresConditions?: boolean;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Outcomes
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingProgramOutcomeInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    Code?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    Disposition?: string;

    @Field({ nullable: true })
    Standing?: string | null;

    @Field(() => Boolean, { nullable: true })
    RequiresConditions?: boolean;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Program Outcomes
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingProgramOutcomeViewResult {
    @Field(() => [mjBizAppsCredentialingProgramOutcome_])
    Results: mjBizAppsCredentialingProgramOutcome_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingProgramOutcome_)
export class mjBizAppsCredentialingProgramOutcomeResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingProgramOutcomeViewResult)
    async RunmjBizAppsCredentialingProgramOutcomeViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramOutcomeViewResult)
    async RunmjBizAppsCredentialingProgramOutcomeViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramOutcomeViewResult)
    async RunmjBizAppsCredentialingProgramOutcomeDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Program Outcomes';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingProgramOutcome_, { nullable: true })
    async mjBizAppsCredentialingProgramOutcome(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingProgramOutcome_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Program Outcomes', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwProgramOutcomes')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Program Outcomes', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Program Outcomes', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramOutcome_)
    async CreatemjBizAppsCredentialingProgramOutcome(
        @Arg('input', () => CreatemjBizAppsCredentialingProgramOutcomeInput) input: CreatemjBizAppsCredentialingProgramOutcomeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Program Outcomes', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingProgramOutcome_)
    async UpdatemjBizAppsCredentialingProgramOutcome(
        @Arg('input', () => UpdatemjBizAppsCredentialingProgramOutcomeInput) input: UpdatemjBizAppsCredentialingProgramOutcomeInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Program Outcomes', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramOutcome_)
    async DeletemjBizAppsCredentialingProgramOutcome(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Program Outcomes', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Program Version Hooks
//****************************************************************************
@ObjectType({ description: "An automation hook bound to a stage boundary or lifecycle event on a program version." })
export class mjBizAppsCredentialingProgramVersionHook_ {
    @Field({description: "Unique identifier for the program version hook."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program version that owns this hook binding."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "Human-readable name of the hook shown on checks and automation settings."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "Application stage at which On Enter and Gate hooks fire; NULL for non-stage hook points."}) 
    @MaxLength(30)
    StageCode?: string;
        
    @Field({nullable: true, description: "Lifecycle boundary at which the hook executes: On Enter, Gate, On Signed, On Issued, or On Cycle Opened."}) 
    @MaxLength(20)
    HookPoint?: string;
        
    @Field({nullable: true, description: "Whether the hook invokes a MemberJunction Action or AIAgent."}) 
    @MaxLength(10)
    TargetKind?: string;
        
    @Field({nullable: true, description: "MemberJunction Action invoked when TargetKind is Action; NULL otherwise."}) 
    @MaxLength(36)
    ActionID?: string;
        
    @Field({nullable: true, description: "MemberJunction AI Agent invoked when TargetKind is Agent; NULL otherwise."}) 
    @MaxLength(36)
    AgentID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this Gate hook must pass (or be overridden) before leaving its stage."}) 
    IsBlocking?: boolean;
        
    @Field(() => Int, {nullable: true, description: "Maximum hours before the hook target times out; required for Gate hooks."}) 
    TimeoutHours?: number;
        
    @Field({nullable: true, description: "Check outcome recorded when the hook fails or times out: Hold, Pass With Flag, or Fail."}) 
    @MaxLength(20)
    OnFailure?: string;
        
    @Field(() => Int, {nullable: true, description: "Display and firing order among hooks on the same version."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(425)
    Action?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Agent?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Version Hooks
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingProgramVersionHookInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    StageCode: string | null;

    @Field({ nullable: true })
    HookPoint?: string;

    @Field({ nullable: true })
    TargetKind?: string;

    @Field({ nullable: true })
    ActionID: string | null;

    @Field({ nullable: true })
    AgentID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsBlocking?: boolean;

    @Field(() => Int, { nullable: true })
    TimeoutHours: number | null;

    @Field({ nullable: true })
    OnFailure?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Version Hooks
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingProgramVersionHookInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    StageCode?: string | null;

    @Field({ nullable: true })
    HookPoint?: string;

    @Field({ nullable: true })
    TargetKind?: string;

    @Field({ nullable: true })
    ActionID?: string | null;

    @Field({ nullable: true })
    AgentID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsBlocking?: boolean;

    @Field(() => Int, { nullable: true })
    TimeoutHours?: number | null;

    @Field({ nullable: true })
    OnFailure?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Program Version Hooks
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingProgramVersionHookViewResult {
    @Field(() => [mjBizAppsCredentialingProgramVersionHook_])
    Results: mjBizAppsCredentialingProgramVersionHook_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingProgramVersionHook_)
export class mjBizAppsCredentialingProgramVersionHookResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingProgramVersionHookViewResult)
    async RunmjBizAppsCredentialingProgramVersionHookViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramVersionHookViewResult)
    async RunmjBizAppsCredentialingProgramVersionHookViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramVersionHookViewResult)
    async RunmjBizAppsCredentialingProgramVersionHookDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Program Version Hooks';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingProgramVersionHook_, { nullable: true })
    async mjBizAppsCredentialingProgramVersionHook(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingProgramVersionHook_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Program Version Hooks', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwProgramVersionHooks')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Program Version Hooks', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Program Version Hooks', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramVersionHook_)
    async CreatemjBizAppsCredentialingProgramVersionHook(
        @Arg('input', () => CreatemjBizAppsCredentialingProgramVersionHookInput) input: CreatemjBizAppsCredentialingProgramVersionHookInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Program Version Hooks', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingProgramVersionHook_)
    async UpdatemjBizAppsCredentialingProgramVersionHook(
        @Arg('input', () => UpdatemjBizAppsCredentialingProgramVersionHookInput) input: UpdatemjBizAppsCredentialingProgramVersionHookInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Program Version Hooks', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramVersionHook_)
    async DeletemjBizAppsCredentialingProgramVersionHook(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Program Version Hooks', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Program Version Stages
//****************************************************************************
@ObjectType({ description: "An optional workflow stage enabled by a program version's stage plan." })
export class mjBizAppsCredentialingProgramVersionStage_ {
    @Field({description: "Unique identifier for the program version stage record."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program version whose stage plan enables this optional stage."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "Catalogue code of the enabled optional stage."}) 
    @MaxLength(30)
    StageCode?: string;
        
    @Field(() => Int, {nullable: true, description: "Optional window in days for the stage, such as the applicant response window for Response to Report."}) 
    WindowDays?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Version Stages
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingProgramVersionStageInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    StageCode?: string;

    @Field(() => Int, { nullable: true })
    WindowDays: number | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Version Stages
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingProgramVersionStageInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    StageCode?: string;

    @Field(() => Int, { nullable: true })
    WindowDays?: number | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Program Version Stages
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingProgramVersionStageViewResult {
    @Field(() => [mjBizAppsCredentialingProgramVersionStage_])
    Results: mjBizAppsCredentialingProgramVersionStage_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingProgramVersionStage_)
export class mjBizAppsCredentialingProgramVersionStageResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingProgramVersionStageViewResult)
    async RunmjBizAppsCredentialingProgramVersionStageViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramVersionStageViewResult)
    async RunmjBizAppsCredentialingProgramVersionStageViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramVersionStageViewResult)
    async RunmjBizAppsCredentialingProgramVersionStageDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Program Version Stages';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingProgramVersionStage_, { nullable: true })
    async mjBizAppsCredentialingProgramVersionStage(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingProgramVersionStage_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Program Version Stages', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwProgramVersionStages')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Program Version Stages', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Program Version Stages', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramVersionStage_)
    async CreatemjBizAppsCredentialingProgramVersionStage(
        @Arg('input', () => CreatemjBizAppsCredentialingProgramVersionStageInput) input: CreatemjBizAppsCredentialingProgramVersionStageInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Program Version Stages', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingProgramVersionStage_)
    async UpdatemjBizAppsCredentialingProgramVersionStage(
        @Arg('input', () => UpdatemjBizAppsCredentialingProgramVersionStageInput) input: UpdatemjBizAppsCredentialingProgramVersionStageInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Program Version Stages', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramVersionStage_)
    async DeletemjBizAppsCredentialingProgramVersionStage(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Program Version Stages', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Program Versions
//****************************************************************************
@ObjectType({ description: "One edition of a program's standards and review settings. Applications are bound to the version that was active when they started." })
export class mjBizAppsCredentialingProgramVersion_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program this version belongs to."}) 
    @MaxLength(36)
    ProgramID?: string;
        
    @Field({nullable: true, description: "The name of the version, for example \"2027\", unique within its program."}) 
    @MaxLength(50)
    Label?: string;
        
    @Field({nullable: true, description: "Where the version is in its life. A Draft can be edited, an Active version is frozen and accepts applications, a Retired version accepts none."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "When the version was activated."}) 
    ActivatedAt?: Date;
        
    @Field({nullable: true, description: "When the version was retired."}) 
    RetiredAt?: Date;
        
    @Field({nullable: true, description: "The version this one was copied from, when it was started with \"Edit in draft\"."}) 
    @MaxLength(36)
    ClonedFromVersionID?: string;
        
    @Field({nullable: true, description: "The committee that decides applications to this version. Required before the version can be activated."}) 
    @MaxLength(36)
    CommitteeID?: string;
        
    @Field(() => Int, {nullable: true, description: "How many peer reviewers are assigned to each application. Fixed once the version is active."}) 
    PeerReviewerCount?: number;
        
    @Field(() => Int, {nullable: true, description: "How many days committee members have to object before a recommendation stands. Fixed once the version is active."}) 
    PassiveApprovalWindowDays?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether staff screen an application for completeness before review begins. Fixed once the version is active."}) 
    RequiresScreening?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether an executive must approve the decision before it is issued. Fixed once the version is active."}) 
    RequiresExecutiveApproval?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether the applicant's governing body must attest to the application. Fixed once the version is active."}) 
    RequiresGoverningBodyAttestation?: boolean;
        
    @Field(() => Float, {nullable: true, description: "The share of reviewer reactions that must agree with AI findings before a standard may be promoted to a more automated evaluation mode, from 0 to 1. Fixed once the version is active."}) 
    MinimumAgreeRate?: number;
        
    @Field(() => Int, {nullable: true, description: "How many reviewed findings a standard needs before it may be promoted. Fixed once the version is active."}) 
    MinimumObservations?: number;
        
    @Field(() => Int, {nullable: true, description: "How many different reviewers must have reacted to a standard's findings before it may be promoted. Fixed once the version is active."}) 
    MinimumReviewers?: number;
        
    @Field(() => Float, {nullable: true, description: "The lowest agreement rate on replayed past decisions that still allows promotion, from 0 to 1. Fixed once the version is active."}) 
    MinimumReplayFloor?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether reviewers see AI observations. Can be changed while the version is active."}) 
    AgentObservationsVisibleToReviewers?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether standards in this version may be promoted to more automated evaluation modes. Can be changed while the version is active."}) 
    PromotionEnabled?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether a renewal application starts with the answers from the previous one. Can be changed while the version is active."}) 
    AutoCarryForwardOnRenewal?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => Int, {nullable: true, description: "Length of an issued credential term in months (Draft-only setting)."}) 
    CredentialTermMonths?: number;
        
    @Field(() => Int, {nullable: true, description: "Days before expiry when the renewal cycle opens (Draft-only setting)."}) 
    RenewalLeadDays?: number;
        
    @Field({nullable: true, description: "Comma-separated list of days before expiry when reminder notifications are queued (Draft-only setting)."}) 
    @MaxLength(100)
    ExpiryReminderLeadDays?: string;
        
    @Field({nullable: true, description: "How reviewer messages reach applicants (Draft-only setting; Staff Mediated in v1)."}) 
    @MaxLength(20)
    CommunicationMode?: string;
        
    @Field({nullable: true, description: "How the Committee stage reaches a decision: Passive Window or Panel Vote."}) 
    @MaxLength(20)
    DecisionMode?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether the built-in AI pre-review runs automatically when an application is submitted."}) 
    AIPreReviewOnSubmit?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether follow-up applications on this version route through Committee instead of direct staff resolution."}) 
    FollowUpRequiresCommittee?: boolean;
        
    @Field({nullable: true, description: "Optional BizApps Forms form used as the anonymous eligibility and intake entry point for this program version."}) 
    @MaxLength(36)
    IntakeFormID?: string;
        
    @Field({nullable: true, description: "Approval threshold required when DecisionMode is Panel Vote: Majority, Two Thirds, or Unanimous."}) 
    @MaxLength(20)
    PanelVoteThreshold?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Program?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ClonedFromVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Committee?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    IntakeForm?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Versions
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingProgramVersionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ActivatedAt: Date | null;

    @Field({ nullable: true })
    RetiredAt: Date | null;

    @Field({ nullable: true })
    ClonedFromVersionID: string | null;

    @Field({ nullable: true })
    CommitteeID: string | null;

    @Field(() => Int, { nullable: true })
    PeerReviewerCount?: number;

    @Field(() => Int, { nullable: true })
    PassiveApprovalWindowDays?: number;

    @Field(() => Boolean, { nullable: true })
    RequiresScreening?: boolean;

    @Field(() => Boolean, { nullable: true })
    RequiresExecutiveApproval?: boolean;

    @Field(() => Boolean, { nullable: true })
    RequiresGoverningBodyAttestation?: boolean;

    @Field(() => Float, { nullable: true })
    MinimumAgreeRate?: number;

    @Field(() => Int, { nullable: true })
    MinimumObservations?: number;

    @Field(() => Int, { nullable: true })
    MinimumReviewers?: number;

    @Field(() => Float, { nullable: true })
    MinimumReplayFloor?: number;

    @Field(() => Boolean, { nullable: true })
    AgentObservationsVisibleToReviewers?: boolean;

    @Field(() => Boolean, { nullable: true })
    PromotionEnabled?: boolean;

    @Field(() => Boolean, { nullable: true })
    AutoCarryForwardOnRenewal?: boolean;

    @Field(() => Int, { nullable: true })
    CredentialTermMonths?: number;

    @Field(() => Int, { nullable: true })
    RenewalLeadDays?: number;

    @Field({ nullable: true })
    ExpiryReminderLeadDays?: string;

    @Field({ nullable: true })
    CommunicationMode?: string;

    @Field({ nullable: true })
    DecisionMode?: string;

    @Field(() => Boolean, { nullable: true })
    AIPreReviewOnSubmit?: boolean;

    @Field(() => Boolean, { nullable: true })
    FollowUpRequiresCommittee?: boolean;

    @Field({ nullable: true })
    IntakeFormID: string | null;

    @Field({ nullable: true })
    PanelVoteThreshold?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Program Versions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingProgramVersionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ActivatedAt?: Date | null;

    @Field({ nullable: true })
    RetiredAt?: Date | null;

    @Field({ nullable: true })
    ClonedFromVersionID?: string | null;

    @Field({ nullable: true })
    CommitteeID?: string | null;

    @Field(() => Int, { nullable: true })
    PeerReviewerCount?: number;

    @Field(() => Int, { nullable: true })
    PassiveApprovalWindowDays?: number;

    @Field(() => Boolean, { nullable: true })
    RequiresScreening?: boolean;

    @Field(() => Boolean, { nullable: true })
    RequiresExecutiveApproval?: boolean;

    @Field(() => Boolean, { nullable: true })
    RequiresGoverningBodyAttestation?: boolean;

    @Field(() => Float, { nullable: true })
    MinimumAgreeRate?: number;

    @Field(() => Int, { nullable: true })
    MinimumObservations?: number;

    @Field(() => Int, { nullable: true })
    MinimumReviewers?: number;

    @Field(() => Float, { nullable: true })
    MinimumReplayFloor?: number;

    @Field(() => Boolean, { nullable: true })
    AgentObservationsVisibleToReviewers?: boolean;

    @Field(() => Boolean, { nullable: true })
    PromotionEnabled?: boolean;

    @Field(() => Boolean, { nullable: true })
    AutoCarryForwardOnRenewal?: boolean;

    @Field(() => Int, { nullable: true })
    CredentialTermMonths?: number;

    @Field(() => Int, { nullable: true })
    RenewalLeadDays?: number;

    @Field({ nullable: true })
    ExpiryReminderLeadDays?: string;

    @Field({ nullable: true })
    CommunicationMode?: string;

    @Field({ nullable: true })
    DecisionMode?: string;

    @Field(() => Boolean, { nullable: true })
    AIPreReviewOnSubmit?: boolean;

    @Field(() => Boolean, { nullable: true })
    FollowUpRequiresCommittee?: boolean;

    @Field({ nullable: true })
    IntakeFormID?: string | null;

    @Field({ nullable: true })
    PanelVoteThreshold?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Program Versions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingProgramVersionViewResult {
    @Field(() => [mjBizAppsCredentialingProgramVersion_])
    Results: mjBizAppsCredentialingProgramVersion_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingProgramVersion_)
export class mjBizAppsCredentialingProgramVersionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingProgramVersionViewResult)
    async RunmjBizAppsCredentialingProgramVersionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramVersionViewResult)
    async RunmjBizAppsCredentialingProgramVersionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramVersionViewResult)
    async RunmjBizAppsCredentialingProgramVersionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Program Versions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingProgramVersion_, { nullable: true })
    async mjBizAppsCredentialingProgramVersion(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingProgramVersion_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Program Versions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwProgramVersions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Program Versions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Program Versions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramVersion_)
    async CreatemjBizAppsCredentialingProgramVersion(
        @Arg('input', () => CreatemjBizAppsCredentialingProgramVersionInput) input: CreatemjBizAppsCredentialingProgramVersionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Program Versions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingProgramVersion_)
    async UpdatemjBizAppsCredentialingProgramVersion(
        @Arg('input', () => UpdatemjBizAppsCredentialingProgramVersionInput) input: UpdatemjBizAppsCredentialingProgramVersionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Program Versions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingProgramVersion_)
    async DeletemjBizAppsCredentialingProgramVersion(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Program Versions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Programs
//****************************************************************************
@ObjectType({ description: "A credentialing program: one credential an accrediting organization offers, such as a certification or an accreditation." })
export class mjBizAppsCredentialingProgram_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization that owns this program. It cannot be changed after the program is created."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "The name of the program, unique within its organization."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "What the program recognizes and who it is for."}) 
    Description?: string;
        
    @Field({nullable: true, description: "The kind of credential the program awards."}) 
    @MaxLength(20)
    ProgramType?: string;
        
    @Field({nullable: true, description: "Whether the program credentials people or organizations."}) 
    @MaxLength(20)
    SubjectType?: string;
        
    @Field({nullable: true, description: "The word used on screen for what is credentialed, for example \"facility\" or \"professional\"."}) 
    @MaxLength(100)
    SubjectNoun?: string;
        
    @Field({nullable: true, description: "The prefix of credential numbers issued by this program, unique within its organization."}) 
    @MaxLength(20)
    CredentialPrefix?: string;
        
    @Field({nullable: true, description: "The host system entity whose records are the subjects of this program, when subjects come from the host."}) 
    @MaxLength(36)
    HostEntityID?: string;
        
    @Field({nullable: true, description: "Whether the program is offered. A retired program keeps its history but accepts no new applications."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    HostEntity?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Programs
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingProgramInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    ProgramType?: string;

    @Field({ nullable: true })
    SubjectType?: string;

    @Field({ nullable: true })
    SubjectNoun?: string;

    @Field({ nullable: true })
    CredentialPrefix?: string;

    @Field({ nullable: true })
    HostEntityID: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Programs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingProgramInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    ProgramType?: string;

    @Field({ nullable: true })
    SubjectType?: string;

    @Field({ nullable: true })
    SubjectNoun?: string;

    @Field({ nullable: true })
    CredentialPrefix?: string;

    @Field({ nullable: true })
    HostEntityID?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Programs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingProgramViewResult {
    @Field(() => [mjBizAppsCredentialingProgram_])
    Results: mjBizAppsCredentialingProgram_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingProgram_)
export class mjBizAppsCredentialingProgramResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingProgramViewResult)
    async RunmjBizAppsCredentialingProgramViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramViewResult)
    async RunmjBizAppsCredentialingProgramViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingProgramViewResult)
    async RunmjBizAppsCredentialingProgramDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Programs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingProgram_, { nullable: true })
    async mjBizAppsCredentialingProgram(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingProgram_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Programs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwPrograms')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Programs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Programs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingProgram_)
    async CreatemjBizAppsCredentialingProgram(
        @Arg('input', () => CreatemjBizAppsCredentialingProgramInput) input: CreatemjBizAppsCredentialingProgramInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Programs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingProgram_)
    async UpdatemjBizAppsCredentialingProgram(
        @Arg('input', () => UpdatemjBizAppsCredentialingProgramInput) input: UpdatemjBizAppsCredentialingProgramInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Programs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingProgram_)
    async DeletemjBizAppsCredentialingProgram(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Programs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Recommendations
//****************************************************************************
@ObjectType({ description: "An ordered recommendation item attached to a decision and optionally traced to a review observation." })
export class mjBizAppsCredentialingRecommendation_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The decision this recommendation belongs to."}) 
    @MaxLength(36)
    DecisionID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Applicant-facing text of the recommendation."}) 
    Body?: string;
        
    @Field({nullable: true, description: "Internal review observation from which this recommendation originated, if any."}) 
    @MaxLength(36)
    SourceObservationID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this recommendation is included in the decision letter and applicant view."}) 
    IsIncluded?: boolean;
        
    @Field(() => Int, {nullable: true, description: "Display ordering within the decision."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    Decision?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    SourceObservation?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Recommendations
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingRecommendationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    DecisionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    SourceObservationID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsIncluded?: boolean;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Recommendations
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingRecommendationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    DecisionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    SourceObservationID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsIncluded?: boolean;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Recommendations
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingRecommendationViewResult {
    @Field(() => [mjBizAppsCredentialingRecommendation_])
    Results: mjBizAppsCredentialingRecommendation_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingRecommendation_)
export class mjBizAppsCredentialingRecommendationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingRecommendationViewResult)
    async RunmjBizAppsCredentialingRecommendationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingRecommendationViewResult)
    async RunmjBizAppsCredentialingRecommendationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingRecommendationViewResult)
    async RunmjBizAppsCredentialingRecommendationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Recommendations';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingRecommendation_, { nullable: true })
    async mjBizAppsCredentialingRecommendation(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingRecommendation_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Recommendations', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwRecommendations')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Recommendations', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Recommendations', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingRecommendation_)
    async CreatemjBizAppsCredentialingRecommendation(
        @Arg('input', () => CreatemjBizAppsCredentialingRecommendationInput) input: CreatemjBizAppsCredentialingRecommendationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Recommendations', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingRecommendation_)
    async UpdatemjBizAppsCredentialingRecommendation(
        @Arg('input', () => UpdatemjBizAppsCredentialingRecommendationInput) input: UpdatemjBizAppsCredentialingRecommendationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Recommendations', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingRecommendation_)
    async DeletemjBizAppsCredentialingRecommendation(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Recommendations', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Report Responses
//****************************************************************************
@ObjectType({ description: "An applicant's written response to a released team report." })
export class mjBizAppsCredentialingReportResponse_ {
    @Field({description: "Unique identifier for the report response."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The released team report this response answers."}) 
    @MaxLength(36)
    TeamReportID?: string;
        
    @Field({nullable: true, description: "The application the report and response belong to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Text of the applicant's response to the team report."}) 
    Body?: string;
        
    @Field({nullable: true, description: "Applicant user who submitted this response."}) 
    @MaxLength(36)
    SubmittedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the response was submitted."}) 
    SubmittedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    SubmittedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Report Responses
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReportResponseInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    TeamReportID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    SubmittedByUserID?: string;

    @Field({ nullable: true })
    SubmittedAt?: Date;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Report Responses
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReportResponseInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    TeamReportID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    SubmittedByUserID?: string;

    @Field({ nullable: true })
    SubmittedAt?: Date;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Report Responses
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReportResponseViewResult {
    @Field(() => [mjBizAppsCredentialingReportResponse_])
    Results: mjBizAppsCredentialingReportResponse_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReportResponse_)
export class mjBizAppsCredentialingReportResponseResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReportResponseViewResult)
    async RunmjBizAppsCredentialingReportResponseViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReportResponseViewResult)
    async RunmjBizAppsCredentialingReportResponseViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReportResponseViewResult)
    async RunmjBizAppsCredentialingReportResponseDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Report Responses';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReportResponse_, { nullable: true })
    async mjBizAppsCredentialingReportResponse(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReportResponse_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Report Responses', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReportResponses')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Report Responses', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Report Responses', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReportResponse_)
    async CreatemjBizAppsCredentialingReportResponse(
        @Arg('input', () => CreatemjBizAppsCredentialingReportResponseInput) input: CreatemjBizAppsCredentialingReportResponseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Report Responses', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReportResponse_)
    async UpdatemjBizAppsCredentialingReportResponse(
        @Arg('input', () => UpdatemjBizAppsCredentialingReportResponseInput) input: UpdatemjBizAppsCredentialingReportResponseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Report Responses', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReportResponse_)
    async DeletemjBizAppsCredentialingReportResponse(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Report Responses', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Response Citations
//****************************************************************************
@ObjectType({ description: "A document citation attached to a standard response." })
export class mjBizAppsCredentialingResponseCitation_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The standard response supported by this citation."}) 
    @MaxLength(36)
    StandardResponseID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The evidence document cited."}) 
    @MaxLength(36)
    EvidenceDocumentID?: string;
        
    @Field({nullable: true, description: "The extraction that supplied this citation, when created by document reading."}) 
    @MaxLength(36)
    ExtractionID?: string;
        
    @Field({nullable: true, description: "Display label of the cited source, such as the document file name."}) 
    @MaxLength(500)
    SourceLabel?: string;
        
    @Field({nullable: true, description: "Page number or label where the cited excerpt appears, when known."}) 
    @MaxLength(50)
    PageReference?: string;
        
    @Field({nullable: true, description: "Verbatim excerpt cited from the document."}) 
    Excerpt?: string;
        
    @Field(() => Int, {nullable: true, description: "Zero-based character start offset of Excerpt within ExtractedText."}) 
    StartOffset?: number;
        
    @Field(() => Int, {nullable: true, description: "Exclusive character end offset of Excerpt within ExtractedText."}) 
    EndOffset?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    EvidenceDocument?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Response Citations
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingResponseCitationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    StandardResponseID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    EvidenceDocumentID?: string;

    @Field({ nullable: true })
    ExtractionID: string | null;

    @Field({ nullable: true })
    SourceLabel?: string;

    @Field({ nullable: true })
    PageReference: string | null;

    @Field({ nullable: true })
    Excerpt?: string;

    @Field(() => Int, { nullable: true })
    StartOffset?: number;

    @Field(() => Int, { nullable: true })
    EndOffset?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Response Citations
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingResponseCitationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    StandardResponseID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    EvidenceDocumentID?: string;

    @Field({ nullable: true })
    ExtractionID?: string | null;

    @Field({ nullable: true })
    SourceLabel?: string;

    @Field({ nullable: true })
    PageReference?: string | null;

    @Field({ nullable: true })
    Excerpt?: string;

    @Field(() => Int, { nullable: true })
    StartOffset?: number;

    @Field(() => Int, { nullable: true })
    EndOffset?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Response Citations
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingResponseCitationViewResult {
    @Field(() => [mjBizAppsCredentialingResponseCitation_])
    Results: mjBizAppsCredentialingResponseCitation_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingResponseCitation_)
export class mjBizAppsCredentialingResponseCitationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingResponseCitationViewResult)
    async RunmjBizAppsCredentialingResponseCitationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingResponseCitationViewResult)
    async RunmjBizAppsCredentialingResponseCitationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingResponseCitationViewResult)
    async RunmjBizAppsCredentialingResponseCitationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Response Citations';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingResponseCitation_, { nullable: true })
    async mjBizAppsCredentialingResponseCitation(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingResponseCitation_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Response Citations', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwResponseCitations')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Response Citations', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Response Citations', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingResponseCitation_)
    async CreatemjBizAppsCredentialingResponseCitation(
        @Arg('input', () => CreatemjBizAppsCredentialingResponseCitationInput) input: CreatemjBizAppsCredentialingResponseCitationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Response Citations', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingResponseCitation_)
    async UpdatemjBizAppsCredentialingResponseCitation(
        @Arg('input', () => UpdatemjBizAppsCredentialingResponseCitationInput) input: UpdatemjBizAppsCredentialingResponseCitationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Response Citations', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingResponseCitation_)
    async DeletemjBizAppsCredentialingResponseCitation(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Response Citations', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Response Sources
//****************************************************************************
@ObjectType({ description: "An authoring-time source rule specifying where prefill or verification data for a standard comes from." })
export class mjBizAppsCredentialingResponseSource_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The standard this response source serves."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The program version of the standard, server-set to match Standard.ProgramVersionID."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "Kind of source used to prefill or verify the standard."}) 
    @MaxLength(30)
    SourceType?: string;
        
    @Field({nullable: true, description: "The document requirement read when SourceType is Document Extraction. Must belong to the same version."}) 
    @MaxLength(36)
    DocumentRequirementID?: string;
        
    @Field({nullable: true, description: "Whether this source is used for prefill, verification, or both."}) 
    @MaxLength(20)
    Mode?: string;
        
    @Field(() => Int, {nullable: true, description: "Priority rank of this source among sources for the same standard, starting at 1."}) 
    Rank?: number;
        
    @Field(() => Int, {nullable: true, description: "Declaration order of this source, used as tie-break within the same rank."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "Lifecycle status of this response source or data binding: Proposed, Active or Retired."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "The saved platform query evaluated when SourceType is Host Query."}) 
    @MaxLength(36)
    QueryID?: string;
        
    @Field({nullable: true, description: "Column name read from the first row returned by the host query."}) 
    @MaxLength(128)
    ResultField?: string;
        
    @Field({nullable: true, description: "Query parameter name receiving the subject's PartyRecordID."}) 
    @MaxLength(128)
    PartyParameter?: string;
        
    @Field({nullable: true, description: "Timestamp when this binding was most recently dry-run."}) 
    LastDryRunAt?: Date;
        
    @Field({nullable: true, description: "Outcome recorded by the most recent dry run."}) 
    @MaxLength(20)
    LastDryRunOutcome?: string;
        
    @Field({nullable: true, description: "Diagnostic note recorded by the most recent dry run."}) 
    @MaxLength(500)
    LastDryRunNote?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    DocumentRequirement?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Query?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Response Sources
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingResponseSourceInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    SourceType?: string;

    @Field({ nullable: true })
    DocumentRequirementID: string | null;

    @Field({ nullable: true })
    Mode?: string;

    @Field(() => Int, { nullable: true })
    Rank?: number;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    QueryID: string | null;

    @Field({ nullable: true })
    ResultField: string | null;

    @Field({ nullable: true })
    PartyParameter: string | null;

    @Field({ nullable: true })
    LastDryRunAt: Date | null;

    @Field({ nullable: true })
    LastDryRunOutcome: string | null;

    @Field({ nullable: true })
    LastDryRunNote: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Response Sources
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingResponseSourceInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    SourceType?: string;

    @Field({ nullable: true })
    DocumentRequirementID?: string | null;

    @Field({ nullable: true })
    Mode?: string;

    @Field(() => Int, { nullable: true })
    Rank?: number;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    QueryID?: string | null;

    @Field({ nullable: true })
    ResultField?: string | null;

    @Field({ nullable: true })
    PartyParameter?: string | null;

    @Field({ nullable: true })
    LastDryRunAt?: Date | null;

    @Field({ nullable: true })
    LastDryRunOutcome?: string | null;

    @Field({ nullable: true })
    LastDryRunNote?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Response Sources
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingResponseSourceViewResult {
    @Field(() => [mjBizAppsCredentialingResponseSource_])
    Results: mjBizAppsCredentialingResponseSource_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingResponseSource_)
export class mjBizAppsCredentialingResponseSourceResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingResponseSourceViewResult)
    async RunmjBizAppsCredentialingResponseSourceViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingResponseSourceViewResult)
    async RunmjBizAppsCredentialingResponseSourceViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingResponseSourceViewResult)
    async RunmjBizAppsCredentialingResponseSourceDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Response Sources';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingResponseSource_, { nullable: true })
    async mjBizAppsCredentialingResponseSource(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingResponseSource_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Response Sources', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwResponseSources')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Response Sources', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Response Sources', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingResponseSource_)
    async CreatemjBizAppsCredentialingResponseSource(
        @Arg('input', () => CreatemjBizAppsCredentialingResponseSourceInput) input: CreatemjBizAppsCredentialingResponseSourceInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Response Sources', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingResponseSource_)
    async UpdatemjBizAppsCredentialingResponseSource(
        @Arg('input', () => UpdatemjBizAppsCredentialingResponseSourceInput) input: UpdatemjBizAppsCredentialingResponseSourceInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Response Sources', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingResponseSource_)
    async DeletemjBizAppsCredentialingResponseSource(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Response Sources', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Assignment Sections
//****************************************************************************
@ObjectType({ description: "A program section included in the scope of a review assignment." })
export class mjBizAppsCredentialingReviewAssignmentSection_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The review assignment this section scope belongs to."}) 
    @MaxLength(36)
    ReviewAssignmentID?: string;
        
    @Field({nullable: true, description: "The program version section assigned to the reviewer."}) 
    @MaxLength(36)
    SectionID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Section?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Assignment Sections
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewAssignmentSectionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ReviewAssignmentID?: string;

    @Field({ nullable: true })
    SectionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Assignment Sections
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewAssignmentSectionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ReviewAssignmentID?: string;

    @Field({ nullable: true })
    SectionID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Assignment Sections
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewAssignmentSectionViewResult {
    @Field(() => [mjBizAppsCredentialingReviewAssignmentSection_])
    Results: mjBizAppsCredentialingReviewAssignmentSection_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewAssignmentSection_)
export class mjBizAppsCredentialingReviewAssignmentSectionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewAssignmentSectionViewResult)
    async RunmjBizAppsCredentialingReviewAssignmentSectionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewAssignmentSectionViewResult)
    async RunmjBizAppsCredentialingReviewAssignmentSectionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewAssignmentSectionViewResult)
    async RunmjBizAppsCredentialingReviewAssignmentSectionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Assignment Sections';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewAssignmentSection_, { nullable: true })
    async mjBizAppsCredentialingReviewAssignmentSection(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewAssignmentSection_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Assignment Sections', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewAssignmentSections')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Assignment Sections', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Assignment Sections', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewAssignmentSection_)
    async CreatemjBizAppsCredentialingReviewAssignmentSection(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewAssignmentSectionInput) input: CreatemjBizAppsCredentialingReviewAssignmentSectionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Assignment Sections', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewAssignmentSection_)
    async UpdatemjBizAppsCredentialingReviewAssignmentSection(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewAssignmentSectionInput) input: UpdatemjBizAppsCredentialingReviewAssignmentSectionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Assignment Sections', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewAssignmentSection_)
    async DeletemjBizAppsCredentialingReviewAssignmentSection(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Assignment Sections', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Assignments
//****************************************************************************
@ObjectType({ description: "Assignment of a peer reviewer to an application." })
export class mjBizAppsCredentialingReviewAssignment_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application being reviewed."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The user assigned to review this application."}) 
    @MaxLength(36)
    ReviewerUserID?: string;
        
    @Field({nullable: true, description: "Optional target due date for completing this review."}) 
    DueAt?: Date;
        
    @Field({nullable: true, description: "Current state of the reviewer's assignment."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Timestamp when the reviewer attested to having no conflict of interest with the subject."}) 
    ConflictAttestedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the reviewer last opened the review workspace for this application."}) 
    LastVisitedAt?: Date;
        
    @Field({nullable: true, description: "The staff user who created this assignment."}) 
    @MaxLength(36)
    AssignedByUserID?: string;
        
    @Field(() => Int, {nullable: true, description: "Per-application sequential reviewer label number (e.g., Reviewer 2)."}) 
    ReviewerNumber?: number;
        
    @Field({nullable: true, description: "Optional review team this assignment belongs to."}) 
    @MaxLength(36)
    ReviewTeamID?: string;
        
    @Field({nullable: true, description: "Reviewer role within a team: Chair, Member, Observer, or Trainee."}) 
    @MaxLength(20)
    Role?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ReviewerUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    AssignedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    ReviewTeam?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Assignments
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewAssignmentInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewerUserID?: string;

    @Field({ nullable: true })
    DueAt: Date | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ConflictAttestedAt: Date | null;

    @Field({ nullable: true })
    LastVisitedAt: Date | null;

    @Field({ nullable: true })
    AssignedByUserID?: string;

    @Field(() => Int, { nullable: true })
    ReviewerNumber?: number;

    @Field({ nullable: true })
    ReviewTeamID: string | null;

    @Field({ nullable: true })
    Role?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Assignments
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewAssignmentInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewerUserID?: string;

    @Field({ nullable: true })
    DueAt?: Date | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ConflictAttestedAt?: Date | null;

    @Field({ nullable: true })
    LastVisitedAt?: Date | null;

    @Field({ nullable: true })
    AssignedByUserID?: string;

    @Field(() => Int, { nullable: true })
    ReviewerNumber?: number;

    @Field({ nullable: true })
    ReviewTeamID?: string | null;

    @Field({ nullable: true })
    Role?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Assignments
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewAssignmentViewResult {
    @Field(() => [mjBizAppsCredentialingReviewAssignment_])
    Results: mjBizAppsCredentialingReviewAssignment_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewAssignment_)
export class mjBizAppsCredentialingReviewAssignmentResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewAssignmentViewResult)
    async RunmjBizAppsCredentialingReviewAssignmentViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewAssignmentViewResult)
    async RunmjBizAppsCredentialingReviewAssignmentViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewAssignmentViewResult)
    async RunmjBizAppsCredentialingReviewAssignmentDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Assignments';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewAssignment_, { nullable: true })
    async mjBizAppsCredentialingReviewAssignment(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewAssignment_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Assignments', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewAssignments')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Assignments', userPayload, EntityPermissionType.Read, 'AND');
        this.createRecordAccessAuditLogRecord(provider, userPayload, 'MJ_BizApps_Credentialing: Review Assignments', ID)
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Assignments', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewAssignment_)
    async CreatemjBizAppsCredentialingReviewAssignment(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewAssignmentInput) input: CreatemjBizAppsCredentialingReviewAssignmentInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Assignments', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewAssignment_)
    async UpdatemjBizAppsCredentialingReviewAssignment(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewAssignmentInput) input: UpdatemjBizAppsCredentialingReviewAssignmentInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Assignments', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewAssignment_)
    async DeletemjBizAppsCredentialingReviewAssignment(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Assignments', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Messages
//****************************************************************************
@ObjectType({ description: "An append-only conversation message on an application or standard, separated by visibility lane and staff release state." })
export class mjBizAppsCredentialingReviewMessage_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this conversation message belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The standard this message concerns, or NULL for the application-wide conversation."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "Role-neutral standing category of the author."}) 
    @MaxLength(10)
    AuthorType?: string;
        
    @Field({nullable: true, description: "The human author's user account, or NULL for agent and imported messages."}) 
    @MaxLength(36)
    AuthorUserID?: string;
        
    @Field({nullable: true, description: "Visibility lane: Internal or With Applicant."}) 
    @MaxLength(20)
    Lane?: string;
        
    @Field({nullable: true, description: "Notification target channel badge."}) 
    @MaxLength(20)
    Channel?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this applicant-lane message is flagged for inclusion on the committee docket."}) 
    IsForCommittee?: boolean;
        
    @Field({nullable: true, description: "Message text."}) 
    Body?: string;
        
    @Field({nullable: true, description: "Staff mediation state for messages bound for the applicant."}) 
    @MaxLength(20)
    ReleaseState?: string;
        
    @Field({nullable: true, description: "The held reviewer message that this staff-authored message releases or rewrites."}) 
    @MaxLength(36)
    ReleasesMessageID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this message was imported as historical data."}) 
    IsImported?: boolean;
        
    @Field({nullable: true, description: "The Reply review run that wrote this agent message; null for a message a person wrote."}) 
    @MaxLength(36)
    ReviewRunID?: string;
        
    @Field({nullable: true, description: "The prompt run whose answer this agent message carries; null for a message a person wrote."}) 
    @MaxLength(36)
    AIPromptRunID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    AuthorUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    ReviewRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AIPromptRun?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Messages
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewMessageInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID: string | null;

    @Field({ nullable: true })
    AuthorType?: string;

    @Field({ nullable: true })
    AuthorUserID: string | null;

    @Field({ nullable: true })
    Lane?: string;

    @Field({ nullable: true })
    Channel?: string;

    @Field(() => Boolean, { nullable: true })
    IsForCommittee?: boolean;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    ReleaseState?: string;

    @Field({ nullable: true })
    ReleasesMessageID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsImported?: boolean;

    @Field({ nullable: true })
    ReviewRunID: string | null;

    @Field({ nullable: true })
    AIPromptRunID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Messages
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewMessageInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID?: string | null;

    @Field({ nullable: true })
    AuthorType?: string;

    @Field({ nullable: true })
    AuthorUserID?: string | null;

    @Field({ nullable: true })
    Lane?: string;

    @Field({ nullable: true })
    Channel?: string;

    @Field(() => Boolean, { nullable: true })
    IsForCommittee?: boolean;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    ReleaseState?: string;

    @Field({ nullable: true })
    ReleasesMessageID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsImported?: boolean;

    @Field({ nullable: true })
    ReviewRunID?: string | null;

    @Field({ nullable: true })
    AIPromptRunID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Messages
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewMessageViewResult {
    @Field(() => [mjBizAppsCredentialingReviewMessage_])
    Results: mjBizAppsCredentialingReviewMessage_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewMessage_)
export class mjBizAppsCredentialingReviewMessageResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewMessageViewResult)
    async RunmjBizAppsCredentialingReviewMessageViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewMessageViewResult)
    async RunmjBizAppsCredentialingReviewMessageViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewMessageViewResult)
    async RunmjBizAppsCredentialingReviewMessageDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Messages';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewMessage_, { nullable: true })
    async mjBizAppsCredentialingReviewMessage(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewMessage_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Messages', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewMessages')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Messages', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Messages', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewMessage_)
    async CreatemjBizAppsCredentialingReviewMessage(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewMessageInput) input: CreatemjBizAppsCredentialingReviewMessageInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Messages', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewMessage_)
    async UpdatemjBizAppsCredentialingReviewMessage(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewMessageInput) input: UpdatemjBizAppsCredentialingReviewMessageInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Messages', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewMessage_)
    async DeletemjBizAppsCredentialingReviewMessage(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Messages', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Observations
//****************************************************************************
@ObjectType({ description: "A human or AI review finding, discrepancy, comment, flag, recommendation, or one-level thread reply." })
export class mjBizAppsCredentialingReviewObservation_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this observation belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The standard this observation concerns, or NULL when application-level."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "Whether this observation was authored by a human or an AI agent."}) 
    @MaxLength(10)
    AuthorType?: string;
        
    @Field({nullable: true, description: "The human author's user account, or NULL for agent-written and imported rows."}) 
    @MaxLength(36)
    AuthorUserID?: string;
        
    @Field({nullable: true, description: "Name of the review agent that authored this row, when AuthorType is Agent."}) 
    @MaxLength(50)
    AgentName?: string;
        
    @Field({nullable: true, description: "Category of observation."}) 
    @MaxLength(20)
    ObservationType?: string;
        
    @Field({nullable: true, description: "Severity derived from program routing rules."}) 
    @MaxLength(10)
    Severity?: string;
        
    @Field(() => Float, {nullable: true, description: "Model confidence score between 0 and 1, when supplied by an agent."}) 
    Confidence?: number;
        
    @Field({nullable: true, description: "Text of the observation."}) 
    Body?: string;
        
    @Field({nullable: true, description: "Detailed reasoning shown under Why in provenance panels."}) 
    Reasoning?: string;
        
    @Field({nullable: true, description: "Visibility lane: Internal or With Applicant."}) 
    @MaxLength(20)
    Lane?: string;
        
    @Field({nullable: true, description: "Resolution state of the observation."}) 
    @MaxLength(10)
    Status?: string;
        
    @Field({nullable: true, description: "The user who resolved this observation."}) 
    @MaxLength(36)
    ResolvedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when this observation was resolved."}) 
    ResolvedAt?: Date;
        
    @Field({nullable: true, description: "Root observation when this row is a one-level thread reply."}) 
    @MaxLength(36)
    ParentObservationID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this row is an applicant-visible flag indicating governing-body attention."}) 
    IsBoardAction?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this row records the automated verdict for an AI Automated standard."}) 
    IsAutomatedResult?: boolean;
        
    @Field({nullable: true, description: "Structured agent verdict associated with this observation."}) 
    @MaxLength(20)
    Verdict?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this observation was imported as historical commentary."}) 
    IsImported?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether a newer review run replaced this observation."}) 
    IsSuperseded?: boolean;
        
    @Field({nullable: true, description: "The review run that created this observation, when authored by an agent."}) 
    @MaxLength(36)
    ReviewRunID?: string;
        
    @Field({nullable: true, description: "The MemberJunction AI prompt run that generated this observation."}) 
    @MaxLength(36)
    AIPromptRunID?: string;
        
    @Field({nullable: true, description: "The offline evaluation run when this observation belongs to the isolated replay lane."}) 
    @MaxLength(36)
    EvaluationRunID?: string;
        
    @Field({nullable: true, description: "The evidence document cited by this observation, when applicable."}) 
    @MaxLength(36)
    EvidenceDocumentID?: string;
        
    @Field({nullable: true, description: "Verbatim excerpt located in the cited document's extracted text."}) 
    Excerpt?: string;
        
    @Field(() => Int, {nullable: true, description: "Zero-based character start offset of Excerpt within ExtractedText."}) 
    StartOffset?: number;
        
    @Field(() => Int, {nullable: true, description: "Exclusive character end offset of Excerpt within ExtractedText."}) 
    EndOffset?: number;
        
    @Field({nullable: true, description: "Value returned by host instance data for a discrepancy observation."}) 
    ExpectedValue?: string;
        
    @Field({nullable: true, description: "Confirmed applicant response value compared against ExpectedValue for a discrepancy observation."}) 
    FoundValue?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    AuthorUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ResolvedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    ParentObservation?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    ReviewRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AIPromptRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(64)
    EvaluationRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    EvidenceDocument?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Observations
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewObservationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID: string | null;

    @Field({ nullable: true })
    AuthorType?: string;

    @Field({ nullable: true })
    AuthorUserID: string | null;

    @Field({ nullable: true })
    AgentName: string | null;

    @Field({ nullable: true })
    ObservationType?: string;

    @Field({ nullable: true })
    Severity?: string;

    @Field(() => Float, { nullable: true })
    Confidence: number | null;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    Reasoning: string | null;

    @Field({ nullable: true })
    Lane?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ResolvedByUserID: string | null;

    @Field({ nullable: true })
    ResolvedAt: Date | null;

    @Field({ nullable: true })
    ParentObservationID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsBoardAction?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsAutomatedResult?: boolean;

    @Field({ nullable: true })
    Verdict: string | null;

    @Field(() => Boolean, { nullable: true })
    IsImported?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsSuperseded?: boolean;

    @Field({ nullable: true })
    ReviewRunID: string | null;

    @Field({ nullable: true })
    AIPromptRunID: string | null;

    @Field({ nullable: true })
    EvaluationRunID: string | null;

    @Field({ nullable: true })
    EvidenceDocumentID: string | null;

    @Field({ nullable: true })
    Excerpt: string | null;

    @Field(() => Int, { nullable: true })
    StartOffset: number | null;

    @Field(() => Int, { nullable: true })
    EndOffset: number | null;

    @Field({ nullable: true })
    ExpectedValue: string | null;

    @Field({ nullable: true })
    FoundValue: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Observations
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewObservationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    StandardID?: string | null;

    @Field({ nullable: true })
    AuthorType?: string;

    @Field({ nullable: true })
    AuthorUserID?: string | null;

    @Field({ nullable: true })
    AgentName?: string | null;

    @Field({ nullable: true })
    ObservationType?: string;

    @Field({ nullable: true })
    Severity?: string;

    @Field(() => Float, { nullable: true })
    Confidence?: number | null;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    Reasoning?: string | null;

    @Field({ nullable: true })
    Lane?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ResolvedByUserID?: string | null;

    @Field({ nullable: true })
    ResolvedAt?: Date | null;

    @Field({ nullable: true })
    ParentObservationID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsBoardAction?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsAutomatedResult?: boolean;

    @Field({ nullable: true })
    Verdict?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsImported?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsSuperseded?: boolean;

    @Field({ nullable: true })
    ReviewRunID?: string | null;

    @Field({ nullable: true })
    AIPromptRunID?: string | null;

    @Field({ nullable: true })
    EvaluationRunID?: string | null;

    @Field({ nullable: true })
    EvidenceDocumentID?: string | null;

    @Field({ nullable: true })
    Excerpt?: string | null;

    @Field(() => Int, { nullable: true })
    StartOffset?: number | null;

    @Field(() => Int, { nullable: true })
    EndOffset?: number | null;

    @Field({ nullable: true })
    ExpectedValue?: string | null;

    @Field({ nullable: true })
    FoundValue?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Observations
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewObservationViewResult {
    @Field(() => [mjBizAppsCredentialingReviewObservation_])
    Results: mjBizAppsCredentialingReviewObservation_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewObservation_)
export class mjBizAppsCredentialingReviewObservationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewObservationViewResult)
    async RunmjBizAppsCredentialingReviewObservationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewObservationViewResult)
    async RunmjBizAppsCredentialingReviewObservationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewObservationViewResult)
    async RunmjBizAppsCredentialingReviewObservationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Observations';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewObservation_, { nullable: true })
    async mjBizAppsCredentialingReviewObservation(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewObservation_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Observations', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewObservations')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Observations', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Observations', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewObservation_)
    async CreatemjBizAppsCredentialingReviewObservation(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewObservationInput) input: CreatemjBizAppsCredentialingReviewObservationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Observations', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewObservation_)
    async UpdatemjBizAppsCredentialingReviewObservation(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewObservationInput) input: UpdatemjBizAppsCredentialingReviewObservationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Observations', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewObservation_)
    async DeletemjBizAppsCredentialingReviewObservation(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Observations', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Run Standards
//****************************************************************************
@ObjectType({ description: "Per-standard execution checkpoint written in the same transaction as that standard's review rows." })
export class mjBizAppsCredentialingReviewRunStandard_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The review run this checkpoint belongs to."}) 
    @MaxLength(36)
    ReviewRunID?: string;
        
    @Field({nullable: true, description: "The standard evaluated at this checkpoint."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Outcome of evaluating this standard in the run."}) 
    @MaxLength(20)
    Outcome?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    ReviewRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Run Standards
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewRunStandardInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ReviewRunID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Outcome?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Run Standards
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewRunStandardInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ReviewRunID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Outcome?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Run Standards
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewRunStandardViewResult {
    @Field(() => [mjBizAppsCredentialingReviewRunStandard_])
    Results: mjBizAppsCredentialingReviewRunStandard_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewRunStandard_)
export class mjBizAppsCredentialingReviewRunStandardResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewRunStandardViewResult)
    async RunmjBizAppsCredentialingReviewRunStandardViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewRunStandardViewResult)
    async RunmjBizAppsCredentialingReviewRunStandardViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewRunStandardViewResult)
    async RunmjBizAppsCredentialingReviewRunStandardDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Run Standards';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewRunStandard_, { nullable: true })
    async mjBizAppsCredentialingReviewRunStandard(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewRunStandard_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Run Standards', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewRunStandards')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Run Standards', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Run Standards', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewRunStandard_)
    async CreatemjBizAppsCredentialingReviewRunStandard(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewRunStandardInput) input: CreatemjBizAppsCredentialingReviewRunStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Run Standards', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewRunStandard_)
    async UpdatemjBizAppsCredentialingReviewRunStandard(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewRunStandardInput) input: UpdatemjBizAppsCredentialingReviewRunStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Run Standards', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewRunStandard_)
    async DeletemjBizAppsCredentialingReviewRunStandard(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Run Standards', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Runs
//****************************************************************************
@ObjectType({ description: "A queued or completed AI review, verification, mention reply or replay evaluation run for an application." })
export class mjBizAppsCredentialingReviewRun_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application processed by this run."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Kind of automated run: Review, Verify, Reply or Replay."}) 
    @MaxLength(20)
    Kind?: string;
        
    @Field({nullable: true, description: "Optional program section when the run is scoped to a single section."}) 
    @MaxLength(36)
    SectionID?: string;
        
    @Field({nullable: true, description: "The observation thread mention that triggered this Reply run, when applicable."}) 
    @MaxLength(36)
    TriggerObservationID?: string;
        
    @Field({nullable: true, description: "The conversation message mention that triggered this Reply run, when applicable."}) 
    @MaxLength(36)
    TriggerMessageID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this run was enqueued automatically when the application was submitted."}) 
    IsSubmissionRun?: boolean;
        
    @Field({nullable: true, description: "The offline evaluation run this Replay run belongs to, or NULL for production runs."}) 
    @MaxLength(36)
    EvaluationRunID?: string;
        
    @Field({nullable: true, description: "The user who requested this run, or NULL when enqueued automatically."}) 
    @MaxLength(36)
    RequestedByUserID?: string;
        
    @Field({nullable: true, description: "Current queue and execution status of the run."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Identifier of the background worker claim currently executing this run."}) 
    @MaxLength(36)
    ClaimID?: string;
        
    @Field({nullable: true, description: "Timestamp when the active claim was taken or last renewed."}) 
    ClaimedAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "Number of execution attempts made for this run."}) 
    Attempts?: number;
        
    @Field(() => Int, {nullable: true, description: "Count of standards checkpointed by this run."}) 
    StandardsRead?: number;
        
    @Field(() => Int, {nullable: true, description: "Count of observations successfully written by this run."}) 
    RowsWritten?: number;
        
    @Field(() => Int, {nullable: true, description: "Count of model outputs refused because quoted evidence could not be located or validation failed."}) 
    RowsRefused?: number;
        
    @Field({nullable: true, description: "User-facing note describing partial failures, caps or inability to run."}) 
    @MaxLength(500)
    Note?: string;
        
    @Field({nullable: true, description: "Application-level summary generated from this run's findings."}) 
    Summary?: string;
        
    @Field({nullable: true, description: "Timestamp when execution of this run began."}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when execution of this run completed or stopped."}) 
    FinishedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Section?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    TriggerObservation?: string;
        
    @Field({nullable: true}) 
    @MaxLength(64)
    EvaluationRun?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    RequestedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Runs
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewRunInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    SectionID: string | null;

    @Field({ nullable: true })
    TriggerObservationID: string | null;

    @Field({ nullable: true })
    TriggerMessageID: string | null;

    @Field(() => Boolean, { nullable: true })
    IsSubmissionRun?: boolean;

    @Field({ nullable: true })
    EvaluationRunID: string | null;

    @Field({ nullable: true })
    RequestedByUserID: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ClaimID: string | null;

    @Field({ nullable: true })
    ClaimedAt: Date | null;

    @Field(() => Int, { nullable: true })
    Attempts?: number;

    @Field(() => Int, { nullable: true })
    StandardsRead?: number;

    @Field(() => Int, { nullable: true })
    RowsWritten?: number;

    @Field(() => Int, { nullable: true })
    RowsRefused?: number;

    @Field({ nullable: true })
    Note: string | null;

    @Field({ nullable: true })
    Summary: string | null;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    FinishedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Runs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewRunInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    SectionID?: string | null;

    @Field({ nullable: true })
    TriggerObservationID?: string | null;

    @Field({ nullable: true })
    TriggerMessageID?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsSubmissionRun?: boolean;

    @Field({ nullable: true })
    EvaluationRunID?: string | null;

    @Field({ nullable: true })
    RequestedByUserID?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    ClaimID?: string | null;

    @Field({ nullable: true })
    ClaimedAt?: Date | null;

    @Field(() => Int, { nullable: true })
    Attempts?: number;

    @Field(() => Int, { nullable: true })
    StandardsRead?: number;

    @Field(() => Int, { nullable: true })
    RowsWritten?: number;

    @Field(() => Int, { nullable: true })
    RowsRefused?: number;

    @Field({ nullable: true })
    Note?: string | null;

    @Field({ nullable: true })
    Summary?: string | null;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    FinishedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Runs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewRunViewResult {
    @Field(() => [mjBizAppsCredentialingReviewRun_])
    Results: mjBizAppsCredentialingReviewRun_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewRun_)
export class mjBizAppsCredentialingReviewRunResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewRunViewResult)
    async RunmjBizAppsCredentialingReviewRunViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewRunViewResult)
    async RunmjBizAppsCredentialingReviewRunViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewRunViewResult)
    async RunmjBizAppsCredentialingReviewRunDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Runs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewRun_, { nullable: true })
    async mjBizAppsCredentialingReviewRun(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewRun_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Runs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewRuns')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Runs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Runs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewRun_)
    async CreatemjBizAppsCredentialingReviewRun(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewRunInput) input: CreatemjBizAppsCredentialingReviewRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Runs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewRun_)
    async UpdatemjBizAppsCredentialingReviewRun(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewRunInput) input: UpdatemjBizAppsCredentialingReviewRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Runs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewRun_)
    async DeletemjBizAppsCredentialingReviewRun(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Runs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Review Teams
//****************************************************************************
@ObjectType({ description: "A named team of reviewers assigned to an application for a desk review, site visit, or oral board." })
export class mjBizAppsCredentialingReviewTeam_ {
    @Field({description: "Unique identifier for the review team."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this review team evaluates."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "Kind of team: Desk Review, Site Visit, or Oral Board."}) 
    @MaxLength(20)
    Kind?: string;
        
    @Field({nullable: true, description: "Lifecycle state of the team: Active, Complete, or Dissolved."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    SpaceTypeID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    ParentID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Name?: string;
        
    @Field({nullable: true}) 
    Description?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    OwnerID?: string;
        
    @Field(() => Boolean, {nullable: true}) 
    InheritsMembership?: boolean;
        
    @Field({nullable: true}) 
    @MaxLength(30)
    AgentRetrieval?: string;
        
    @Field({nullable: true}) 
    StartedAt?: Date;
        
    @Field({nullable: true}) 
    ClosedAt?: Date;
        
    @Field(() => Boolean, {nullable: true}) 
    AllowParentAssignees?: boolean;
        
    @Field({nullable: true}) 
    PlannedCloseAt?: Date;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    IconClass?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Color?: string;
        
    @Field({nullable: true}) 
    @MaxLength(1000)
    BackgroundImageURL?: string;
        
    @Field({nullable: true}) 
    Configuration?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    StatusID?: string;
        
    @Field({nullable: true}) 
    ImageURL?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    OrganizationID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Teams
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingReviewTeamInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SpaceTypeID?: string;

    @Field({ nullable: true })
    ParentID: string | null;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    OwnerID?: string;

    @Field(() => Boolean, { nullable: true })
    InheritsMembership?: boolean;

    @Field({ nullable: true })
    AgentRetrieval?: string;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    ClosedAt: Date | null;

    @Field(() => Boolean, { nullable: true })
    AllowParentAssignees?: boolean;

    @Field({ nullable: true })
    PlannedCloseAt: Date | null;

    @Field({ nullable: true })
    IconClass: string | null;

    @Field({ nullable: true })
    Color: string | null;

    @Field({ nullable: true })
    BackgroundImageURL: string | null;

    @Field({ nullable: true })
    Configuration: string | null;

    @Field({ nullable: true })
    StatusID: string | null;

    @Field({ nullable: true })
    ImageURL: string | null;

    @Field({ nullable: true })
    OrganizationID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Review Teams
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingReviewTeamInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    Kind?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SpaceTypeID?: string;

    @Field({ nullable: true })
    ParentID?: string | null;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    OwnerID?: string;

    @Field(() => Boolean, { nullable: true })
    InheritsMembership?: boolean;

    @Field({ nullable: true })
    AgentRetrieval?: string;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    ClosedAt?: Date | null;

    @Field(() => Boolean, { nullable: true })
    AllowParentAssignees?: boolean;

    @Field({ nullable: true })
    PlannedCloseAt?: Date | null;

    @Field({ nullable: true })
    IconClass?: string | null;

    @Field({ nullable: true })
    Color?: string | null;

    @Field({ nullable: true })
    BackgroundImageURL?: string | null;

    @Field({ nullable: true })
    Configuration?: string | null;

    @Field({ nullable: true })
    StatusID?: string | null;

    @Field({ nullable: true })
    ImageURL?: string | null;

    @Field({ nullable: true })
    OrganizationID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Review Teams
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingReviewTeamViewResult {
    @Field(() => [mjBizAppsCredentialingReviewTeam_])
    Results: mjBizAppsCredentialingReviewTeam_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingReviewTeam_)
export class mjBizAppsCredentialingReviewTeamResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingReviewTeamViewResult)
    async RunmjBizAppsCredentialingReviewTeamViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewTeamViewResult)
    async RunmjBizAppsCredentialingReviewTeamViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingReviewTeamViewResult)
    async RunmjBizAppsCredentialingReviewTeamDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Review Teams';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingReviewTeam_, { nullable: true })
    async mjBizAppsCredentialingReviewTeam(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingReviewTeam_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Review Teams', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwReviewTeams')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Review Teams', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Review Teams', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewTeam_)
    async CreatemjBizAppsCredentialingReviewTeam(
        @Arg('input', () => CreatemjBizAppsCredentialingReviewTeamInput) input: CreatemjBizAppsCredentialingReviewTeamInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Review Teams', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingReviewTeam_)
    async UpdatemjBizAppsCredentialingReviewTeam(
        @Arg('input', () => UpdatemjBizAppsCredentialingReviewTeamInput) input: UpdatemjBizAppsCredentialingReviewTeamInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Review Teams', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingReviewTeam_)
    async DeletemjBizAppsCredentialingReviewTeam(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Review Teams', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Sections
//****************************************************************************
@ObjectType({ description: "A numbered group of standards within a program version." })
export class mjBizAppsCredentialingSection_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The program version this section belongs to."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "The section number shown to applicants and reviewers, unique within its version."}) 
    @MaxLength(20)
    Number?: string;
        
    @Field({nullable: true, description: "The title of the section."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "What the standards in this section cover."}) 
    Description?: string;
        
    @Field(() => Int, {nullable: true, description: "The position of the section within its version, lowest first."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Sections
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingSectionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Number?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Sections
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingSectionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Number?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Sections
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingSectionViewResult {
    @Field(() => [mjBizAppsCredentialingSection_])
    Results: mjBizAppsCredentialingSection_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingSection_)
export class mjBizAppsCredentialingSectionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingSectionViewResult)
    async RunmjBizAppsCredentialingSectionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSectionViewResult)
    async RunmjBizAppsCredentialingSectionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSectionViewResult)
    async RunmjBizAppsCredentialingSectionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Sections';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingSection_, { nullable: true })
    async mjBizAppsCredentialingSection(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingSection_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Sections', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwSections')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Sections', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Sections', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingSection_)
    async CreatemjBizAppsCredentialingSection(
        @Arg('input', () => CreatemjBizAppsCredentialingSectionInput) input: CreatemjBizAppsCredentialingSectionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Sections', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingSection_)
    async UpdatemjBizAppsCredentialingSection(
        @Arg('input', () => UpdatemjBizAppsCredentialingSectionInput) input: UpdatemjBizAppsCredentialingSectionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Sections', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingSection_)
    async DeletemjBizAppsCredentialingSection(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Sections', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Site Visits
//****************************************************************************
@ObjectType({ description: "A scheduled site visit conducted by a Site Visit review team for an application." })
export class mjBizAppsCredentialingSiteVisit_ {
    @Field({description: "Unique identifier for the site visit."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application being visited."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The Site Visit review team conducting this visit."}) 
    @MaxLength(36)
    ReviewTeamID?: string;
        
    @Field({nullable: true, description: "Scheduled start timestamp of the site visit."}) 
    StartsAt?: Date;
        
    @Field({nullable: true, description: "Scheduled end timestamp of the site visit."}) 
    EndsAt?: Date;
        
    @Field({nullable: true, description: "Visit format: On Site, Virtual, or Hybrid."}) 
    @MaxLength(20)
    Format?: string;
        
    @Field({nullable: true, description: "Physical address or meeting location details for the site visit."}) 
    @MaxLength(500)
    Location?: string;
        
    @Field({nullable: true, description: "Optional itinerary or agenda for the site visit."}) 
    Agenda?: string;
        
    @Field({nullable: true, description: "Lifecycle status of the site visit: Planned, Confirmed, Completed, or Cancelled."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Timestamp when the site visit was marked Completed."}) 
    CompletedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    ReviewTeam?: string;
        
    @Field(() => Float, {nullable: true}) 
    _mj__Latitude?: number;
        
    @Field(() => Float, {nullable: true}) 
    _mj__Longitude?: number;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Site Visits
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingSiteVisitInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewTeamID?: string;

    @Field({ nullable: true })
    StartsAt?: Date;

    @Field({ nullable: true })
    EndsAt?: Date;

    @Field({ nullable: true })
    Format?: string;

    @Field({ nullable: true })
    Location: string | null;

    @Field({ nullable: true })
    Agenda: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    CompletedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Site Visits
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingSiteVisitInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewTeamID?: string;

    @Field({ nullable: true })
    StartsAt?: Date;

    @Field({ nullable: true })
    EndsAt?: Date;

    @Field({ nullable: true })
    Format?: string;

    @Field({ nullable: true })
    Location?: string | null;

    @Field({ nullable: true })
    Agenda?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    CompletedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Site Visits
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingSiteVisitViewResult {
    @Field(() => [mjBizAppsCredentialingSiteVisit_])
    Results: mjBizAppsCredentialingSiteVisit_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingSiteVisit_)
export class mjBizAppsCredentialingSiteVisitResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingSiteVisitViewResult)
    async RunmjBizAppsCredentialingSiteVisitViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSiteVisitViewResult)
    async RunmjBizAppsCredentialingSiteVisitViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSiteVisitViewResult)
    async RunmjBizAppsCredentialingSiteVisitDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Site Visits';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingSiteVisit_, { nullable: true })
    async mjBizAppsCredentialingSiteVisit(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingSiteVisit_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Site Visits', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwSiteVisits')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Site Visits', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Site Visits', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingSiteVisit_)
    async CreatemjBizAppsCredentialingSiteVisit(
        @Arg('input', () => CreatemjBizAppsCredentialingSiteVisitInput) input: CreatemjBizAppsCredentialingSiteVisitInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Site Visits', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingSiteVisit_)
    async UpdatemjBizAppsCredentialingSiteVisit(
        @Arg('input', () => UpdatemjBizAppsCredentialingSiteVisitInput) input: UpdatemjBizAppsCredentialingSiteVisitInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Site Visits', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingSiteVisit_)
    async DeletemjBizAppsCredentialingSiteVisit(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Site Visits', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Staff Tasks
//****************************************************************************
@ObjectType({ description: "A human task item created by the Credentialing human-task provider for an application." })
export class mjBizAppsCredentialingStaffTask_ {
    @Field({description: "Unique identifier for the staff task."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this staff task belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The waiting MJ Task ID in the task graph engine that this staff task corresponds to."}) 
    @MaxLength(36)
    TaskGraphTaskID?: string;
        
    @Field({nullable: true, description: "Title of the staff task."}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "Optional instructions shown to staff completing the task."}) 
    Instructions?: string;
        
    @Field({nullable: true, description: "Optional due date for the staff task."}) 
    DueAt?: Date;
        
    @Field({nullable: true, description: "Current status of the staff task: Open, Done, Rejected, or Withdrawn."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Staff user who completed or rejected this task, or NULL while Open."}) 
    @MaxLength(36)
    CompletedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the task was completed, rejected, or withdrawn."}) 
    CompletedAt?: Date;
        
    @Field({nullable: true, description: "Optional staff note recorded when completing or rejecting the task."}) 
    Note?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    TaskGraphTask?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    CompletedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Staff Tasks
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingStaffTaskInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    TaskGraphTaskID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Instructions: string | null;

    @Field({ nullable: true })
    DueAt: Date | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    CompletedByUserID: string | null;

    @Field({ nullable: true })
    CompletedAt: Date | null;

    @Field({ nullable: true })
    Note: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Staff Tasks
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingStaffTaskInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    TaskGraphTaskID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Instructions?: string | null;

    @Field({ nullable: true })
    DueAt?: Date | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    CompletedByUserID?: string | null;

    @Field({ nullable: true })
    CompletedAt?: Date | null;

    @Field({ nullable: true })
    Note?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Staff Tasks
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingStaffTaskViewResult {
    @Field(() => [mjBizAppsCredentialingStaffTask_])
    Results: mjBizAppsCredentialingStaffTask_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingStaffTask_)
export class mjBizAppsCredentialingStaffTaskResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingStaffTaskViewResult)
    async RunmjBizAppsCredentialingStaffTaskViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingStaffTaskViewResult)
    async RunmjBizAppsCredentialingStaffTaskViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingStaffTaskViewResult)
    async RunmjBizAppsCredentialingStaffTaskDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Staff Tasks';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingStaffTask_, { nullable: true })
    async mjBizAppsCredentialingStaffTask(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingStaffTask_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Staff Tasks', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwStaffTasks')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Staff Tasks', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Staff Tasks', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingStaffTask_)
    async CreatemjBizAppsCredentialingStaffTask(
        @Arg('input', () => CreatemjBizAppsCredentialingStaffTaskInput) input: CreatemjBizAppsCredentialingStaffTaskInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Staff Tasks', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingStaffTask_)
    async UpdatemjBizAppsCredentialingStaffTask(
        @Arg('input', () => UpdatemjBizAppsCredentialingStaffTaskInput) input: UpdatemjBizAppsCredentialingStaffTaskInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Staff Tasks', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingStaffTask_)
    async DeletemjBizAppsCredentialingStaffTask(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Staff Tasks', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Standard Responses
//****************************************************************************
@ObjectType({ description: "An applicant's response to one standard within an application." })
export class mjBizAppsCredentialingStandardResponse_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this response belongs to."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The standard being answered."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set to match Application.SubjectID."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The current narrative or drafted answer text."}) 
    ResponseText?: string;
        
    @Field({nullable: true, description: "The applicant's self-assessment of whether the standard is met."}) 
    @MaxLength(20)
    SelfAssessment?: string;
        
    @Field({nullable: true, description: "Workflow status of this response."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Whether the current response text was written by a human or an automated reader."}) 
    @MaxLength(10)
    AuthorType?: string;
        
    @Field({nullable: true, description: "The user who most recently edited this response."}) 
    @MaxLength(36)
    LastEditedByUserID?: string;
        
    @Field({nullable: true, description: "The subject contact who confirmed this response."}) 
    @MaxLength(36)
    ConfirmedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when this response was confirmed."}) 
    ConfirmedAt?: Date;
        
    @Field({nullable: true, description: "Kind of source that supplied a prefilled or located response."}) 
    @MaxLength(30)
    SourceType?: string;
        
    @Field({nullable: true, description: "Human-readable label of the source shown in provenance, such as the document file name."}) 
    @MaxLength(500)
    SourceLabel?: string;
        
    @Field({nullable: true, description: "Identifier of the source record, such as the extraction ID."}) 
    @MaxLength(100)
    SourceReference?: string;
        
    @Field({nullable: true, description: "Timestamp when the prefill or located value was retrieved from its source."}) 
    SourceRetrievedAt?: Date;
        
    @Field({nullable: true, description: "Original value resolved from the source, preserved if the applicant edits the text."}) 
    SourceRawValue?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether the underlying source changed after this response was drafted."}) 
    IsStale?: boolean;
        
    @Field({nullable: true, description: "Staff explanation recorded when a confirmed response was reopened."}) 
    ReopenReason?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    Standard?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    LastEditedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ConfirmedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Standard Responses
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingStandardResponseInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ResponseText: string | null;

    @Field({ nullable: true })
    SelfAssessment: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    AuthorType?: string;

    @Field({ nullable: true })
    LastEditedByUserID: string | null;

    @Field({ nullable: true })
    ConfirmedByUserID: string | null;

    @Field({ nullable: true })
    ConfirmedAt: Date | null;

    @Field({ nullable: true })
    SourceType: string | null;

    @Field({ nullable: true })
    SourceLabel: string | null;

    @Field({ nullable: true })
    SourceReference: string | null;

    @Field({ nullable: true })
    SourceRetrievedAt: Date | null;

    @Field({ nullable: true })
    SourceRawValue: string | null;

    @Field(() => Boolean, { nullable: true })
    IsStale?: boolean;

    @Field({ nullable: true })
    ReopenReason: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Standard Responses
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingStandardResponseInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ResponseText?: string | null;

    @Field({ nullable: true })
    SelfAssessment?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    AuthorType?: string;

    @Field({ nullable: true })
    LastEditedByUserID?: string | null;

    @Field({ nullable: true })
    ConfirmedByUserID?: string | null;

    @Field({ nullable: true })
    ConfirmedAt?: Date | null;

    @Field({ nullable: true })
    SourceType?: string | null;

    @Field({ nullable: true })
    SourceLabel?: string | null;

    @Field({ nullable: true })
    SourceReference?: string | null;

    @Field({ nullable: true })
    SourceRetrievedAt?: Date | null;

    @Field({ nullable: true })
    SourceRawValue?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsStale?: boolean;

    @Field({ nullable: true })
    ReopenReason?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Standard Responses
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingStandardResponseViewResult {
    @Field(() => [mjBizAppsCredentialingStandardResponse_])
    Results: mjBizAppsCredentialingStandardResponse_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingStandardResponse_)
export class mjBizAppsCredentialingStandardResponseResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingStandardResponseViewResult)
    async RunmjBizAppsCredentialingStandardResponseViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingStandardResponseViewResult)
    async RunmjBizAppsCredentialingStandardResponseViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingStandardResponseViewResult)
    async RunmjBizAppsCredentialingStandardResponseDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Standard Responses';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingStandardResponse_, { nullable: true })
    async mjBizAppsCredentialingStandardResponse(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingStandardResponse_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Standard Responses', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwStandardResponses')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Standard Responses', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Standard Responses', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingStandardResponse_)
    async CreatemjBizAppsCredentialingStandardResponse(
        @Arg('input', () => CreatemjBizAppsCredentialingStandardResponseInput) input: CreatemjBizAppsCredentialingStandardResponseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Standard Responses', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingStandardResponse_)
    async UpdatemjBizAppsCredentialingStandardResponse(
        @Arg('input', () => UpdatemjBizAppsCredentialingStandardResponseInput) input: UpdatemjBizAppsCredentialingStandardResponseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Standard Responses', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingStandardResponse_)
    async DeletemjBizAppsCredentialingStandardResponse(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Standard Responses', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Standards
//****************************************************************************
@ObjectType({ description: "One requirement an applicant must meet, within a section of a program version." })
export class mjBizAppsCredentialingStandard_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The section this standard belongs to. It cannot be changed after the standard is created."}) 
    @MaxLength(36)
    SectionID?: string;
        
    @Field({nullable: true, description: "The program version this standard belongs to. Always the version of its section."}) 
    @MaxLength(36)
    ProgramVersionID?: string;
        
    @Field({nullable: true, description: "The standard's code, for example \"1.2\", unique within its version and stored without surrounding spaces."}) 
    @MaxLength(50)
    Code?: string;
        
    @Field({nullable: true, description: "The text of the requirement."}) 
    Statement?: string;
        
    @Field({nullable: true, description: "Advice to applicants and reviewers on how the requirement is met and judged."}) 
    Guidance?: string;
        
    @Field({nullable: true, description: "What an applicant gives in answer: a yes or no attestation, a written narrative, supporting evidence, or a combination."}) 
    @MaxLength(20)
    ResponseType?: string;
        
    @Field({nullable: true, description: "How the answer is gathered: typed by the applicant, located in their uploaded documents, or drafted for them to confirm."}) 
    @MaxLength(20)
    IntakeMode?: string;
        
    @Field({nullable: true, description: "How far AI takes part in judging the answer. It is never edited directly; it changes only through evidence-gated promotion."}) 
    @MaxLength(20)
    EvaluationMode?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether meeting the standard is a matter of judgment. An interpretive standard is always reviewed by people."}) 
    IsInterpretive?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether the standard decides if an applicant may apply at all."}) 
    IsEligibility?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether the standard was added in this version and so has no answer to carry forward from an earlier one."}) 
    IsNewForVersion?: boolean;
        
    @Field({nullable: true, description: "Where the supporting evidence is usually found, for example the name of a document."}) 
    EvidenceHint?: string;
        
    @Field({nullable: true, description: "Identifies the same requirement across versions of a program. A copy of a standard in a later version keeps this value."}) 
    @MaxLength(36)
    LineageKey?: string;
        
    @Field(() => Int, {nullable: true, description: "The position of the standard within its section, lowest first."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "When an Assessment standard is satisfied: Before Submission (gates submit) or During Review (gates leaving In Review)."}) 
    @MaxLength(20)
    AssessmentTiming?: string;
        
    @Field(() => Float, {nullable: true, description: "Normalized passing threshold from 0 to 1 for an Assessment standard, or NULL when pass/fail is determined externally."}) 
    PassingScore?: number;
        
    @Field({nullable: true, description: "Optional MemberJunction Rubric used to score an oral board or rubric-backed assessment standard."}) 
    @MaxLength(36)
    RubricID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Section?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    ProgramVersion?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Rubric?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Standards
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingStandardInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SectionID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Code?: string;

    @Field({ nullable: true })
    Statement?: string;

    @Field({ nullable: true })
    Guidance: string | null;

    @Field({ nullable: true })
    ResponseType?: string;

    @Field({ nullable: true })
    IntakeMode?: string;

    @Field({ nullable: true })
    EvaluationMode?: string;

    @Field(() => Boolean, { nullable: true })
    IsInterpretive?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsEligibility?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsNewForVersion?: boolean;

    @Field({ nullable: true })
    EvidenceHint: string | null;

    @Field({ nullable: true })
    LineageKey?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field({ nullable: true })
    AssessmentTiming: string | null;

    @Field(() => Float, { nullable: true })
    PassingScore: number | null;

    @Field({ nullable: true })
    RubricID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Standards
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingStandardInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SectionID?: string;

    @Field({ nullable: true })
    ProgramVersionID?: string;

    @Field({ nullable: true })
    Code?: string;

    @Field({ nullable: true })
    Statement?: string;

    @Field({ nullable: true })
    Guidance?: string | null;

    @Field({ nullable: true })
    ResponseType?: string;

    @Field({ nullable: true })
    IntakeMode?: string;

    @Field({ nullable: true })
    EvaluationMode?: string;

    @Field(() => Boolean, { nullable: true })
    IsInterpretive?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsEligibility?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsNewForVersion?: boolean;

    @Field({ nullable: true })
    EvidenceHint?: string | null;

    @Field({ nullable: true })
    LineageKey?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field({ nullable: true })
    AssessmentTiming?: string | null;

    @Field(() => Float, { nullable: true })
    PassingScore?: number | null;

    @Field({ nullable: true })
    RubricID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Standards
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingStandardViewResult {
    @Field(() => [mjBizAppsCredentialingStandard_])
    Results: mjBizAppsCredentialingStandard_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingStandard_)
export class mjBizAppsCredentialingStandardResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingStandardViewResult)
    async RunmjBizAppsCredentialingStandardViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingStandardViewResult)
    async RunmjBizAppsCredentialingStandardViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingStandardViewResult)
    async RunmjBizAppsCredentialingStandardDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Standards';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingStandard_, { nullable: true })
    async mjBizAppsCredentialingStandard(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingStandard_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Standards', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwStandards')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Standards', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Standards', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingStandard_)
    async CreatemjBizAppsCredentialingStandard(
        @Arg('input', () => CreatemjBizAppsCredentialingStandardInput) input: CreatemjBizAppsCredentialingStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Standards', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingStandard_)
    async UpdatemjBizAppsCredentialingStandard(
        @Arg('input', () => UpdatemjBizAppsCredentialingStandardInput) input: UpdatemjBizAppsCredentialingStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Standards', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingStandard_)
    async DeletemjBizAppsCredentialingStandard(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Standards', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Subject Contacts
//****************************************************************************
@ObjectType({ description: "A user authorized to act for a credentialing subject on its applications and evidence." })
export class mjBizAppsCredentialingSubjectContact_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The credentialing subject this contact acts for."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The MemberJunction user account of this contact."}) 
    @MaxLength(36)
    UserID?: string;
        
    @Field({nullable: true, description: "Whether this contact is the primary applicant contact or supporting staff."}) 
    @MaxLength(20)
    ContactRole?: string;
        
    @Field({nullable: true, description: "The staff user who most recently invited this contact."}) 
    @MaxLength(36)
    InvitedByUserID?: string;
        
    @Field({nullable: true, description: "When this contact was most recently invited."}) 
    LastInvitedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    User?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    InvitedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Subject Contacts
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingSubjectContactInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field({ nullable: true })
    ContactRole?: string;

    @Field({ nullable: true })
    InvitedByUserID?: string;

    @Field({ nullable: true })
    LastInvitedAt?: Date;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Subject Contacts
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingSubjectContactInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    UserID?: string;

    @Field({ nullable: true })
    ContactRole?: string;

    @Field({ nullable: true })
    InvitedByUserID?: string;

    @Field({ nullable: true })
    LastInvitedAt?: Date;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Subject Contacts
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingSubjectContactViewResult {
    @Field(() => [mjBizAppsCredentialingSubjectContact_])
    Results: mjBizAppsCredentialingSubjectContact_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingSubjectContact_)
export class mjBizAppsCredentialingSubjectContactResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingSubjectContactViewResult)
    async RunmjBizAppsCredentialingSubjectContactViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSubjectContactViewResult)
    async RunmjBizAppsCredentialingSubjectContactViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSubjectContactViewResult)
    async RunmjBizAppsCredentialingSubjectContactDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Subject Contacts';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingSubjectContact_, { nullable: true })
    async mjBizAppsCredentialingSubjectContact(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingSubjectContact_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Subject Contacts', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwSubjectContacts')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Subject Contacts', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Subject Contacts', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingSubjectContact_)
    async CreatemjBizAppsCredentialingSubjectContact(
        @Arg('input', () => CreatemjBizAppsCredentialingSubjectContactInput) input: CreatemjBizAppsCredentialingSubjectContactInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Subject Contacts', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingSubjectContact_)
    async UpdatemjBizAppsCredentialingSubjectContact(
        @Arg('input', () => UpdatemjBizAppsCredentialingSubjectContactInput) input: UpdatemjBizAppsCredentialingSubjectContactInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Subject Contacts', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingSubjectContact_)
    async DeletemjBizAppsCredentialingSubjectContact(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Subject Contacts', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Subjects
//****************************************************************************
@ObjectType({ description: "A person or organization being credentialed by an accrediting organization." })
export class mjBizAppsCredentialingSubject_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The accrediting organization that owns this subject record. Cannot be changed after creation."}) 
    @MaxLength(36)
    AccreditingOrganizationID?: string;
        
    @Field({nullable: true, description: "Whether this subject is a person or an organization."}) 
    @MaxLength(20)
    SubjectType?: string;
        
    @Field({nullable: true, description: "The subject's name shown on applications and certificates, unique within its accrediting organization."}) 
    @MaxLength(255)
    DisplayName?: string;
        
    @Field({nullable: true, description: "The primary contact email address for this subject."}) 
    @MaxLength(255)
    PrimaryEmail?: string;
        
    @Field({nullable: true, description: "Whether this subject is active or inactive."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "The host system entity whose record represents this subject, when linked to a host record."}) 
    @MaxLength(36)
    PartyEntityID?: string;
        
    @Field({nullable: true, description: "The primary key value of the host system party record referenced by PartyEntityID."}) 
    @MaxLength(450)
    PartyRecordID?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "Import batch that created this subject, when imported."}) 
    @MaxLength(36)
    ImportBatchID?: string;
        
    @Field({nullable: true, description: "Source key within the import batch for resumable idempotency."}) 
    @MaxLength(200)
    ImportKey?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AccreditingOrganization?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    PartyEntity?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ImportBatch?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Subjects
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingSubjectInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    SubjectType?: string;

    @Field({ nullable: true })
    DisplayName?: string;

    @Field({ nullable: true })
    PrimaryEmail?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    PartyEntityID: string | null;

    @Field({ nullable: true })
    PartyRecordID: string | null;

    @Field({ nullable: true })
    ImportBatchID: string | null;

    @Field({ nullable: true })
    ImportKey: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Subjects
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingSubjectInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    AccreditingOrganizationID?: string;

    @Field({ nullable: true })
    SubjectType?: string;

    @Field({ nullable: true })
    DisplayName?: string;

    @Field({ nullable: true })
    PrimaryEmail?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    PartyEntityID?: string | null;

    @Field({ nullable: true })
    PartyRecordID?: string | null;

    @Field({ nullable: true })
    ImportBatchID?: string | null;

    @Field({ nullable: true })
    ImportKey?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Subjects
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingSubjectViewResult {
    @Field(() => [mjBizAppsCredentialingSubject_])
    Results: mjBizAppsCredentialingSubject_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingSubject_)
export class mjBizAppsCredentialingSubjectResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingSubjectViewResult)
    async RunmjBizAppsCredentialingSubjectViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSubjectViewResult)
    async RunmjBizAppsCredentialingSubjectViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSubjectViewResult)
    async RunmjBizAppsCredentialingSubjectDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Subjects';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingSubject_, { nullable: true })
    async mjBizAppsCredentialingSubject(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingSubject_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Subjects', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwSubjects')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Subjects', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Subjects', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingSubject_)
    async CreatemjBizAppsCredentialingSubject(
        @Arg('input', () => CreatemjBizAppsCredentialingSubjectInput) input: CreatemjBizAppsCredentialingSubjectInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Subjects', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingSubject_)
    async UpdatemjBizAppsCredentialingSubject(
        @Arg('input', () => UpdatemjBizAppsCredentialingSubjectInput) input: UpdatemjBizAppsCredentialingSubjectInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Subjects', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingSubject_)
    async DeletemjBizAppsCredentialingSubject(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Subjects', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Sweep Runs
//****************************************************************************
@ObjectType({ description: "Database arbitration record ensuring periodic sweep steps run once per UTC slot across servers." })
export class mjBizAppsCredentialingSweepRun_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "Name of the periodic sweep step."}) 
    @MaxLength(50)
    StepName?: string;
        
    @Field({nullable: true, description: "UTC time slot identifier (e.g., YYYY-MM-DDTHH) arbitraged by this row."}) 
    @MaxLength(20)
    Slot?: string;
        
    @Field({nullable: true, description: "Unique identifier of the worker claim executing this slot."}) 
    @MaxLength(36)
    ClaimID?: string;
        
    @Field({nullable: true, description: "Timestamp when the sweep slot claim started."}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp when the sweep slot finished, or NULL while running."}) 
    FinishedAt?: Date;
        
    @Field({nullable: true, description: "Summary outcome or error recorded for this sweep slot."}) 
    @MaxLength(500)
    Outcome?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Sweep Runs
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingSweepRunInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    StepName?: string;

    @Field({ nullable: true })
    Slot?: string;

    @Field({ nullable: true })
    ClaimID?: string;

    @Field({ nullable: true })
    StartedAt?: Date;

    @Field({ nullable: true })
    FinishedAt: Date | null;

    @Field({ nullable: true })
    Outcome: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Sweep Runs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingSweepRunInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    StepName?: string;

    @Field({ nullable: true })
    Slot?: string;

    @Field({ nullable: true })
    ClaimID?: string;

    @Field({ nullable: true })
    StartedAt?: Date;

    @Field({ nullable: true })
    FinishedAt?: Date | null;

    @Field({ nullable: true })
    Outcome?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Sweep Runs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingSweepRunViewResult {
    @Field(() => [mjBizAppsCredentialingSweepRun_])
    Results: mjBizAppsCredentialingSweepRun_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingSweepRun_)
export class mjBizAppsCredentialingSweepRunResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingSweepRunViewResult)
    async RunmjBizAppsCredentialingSweepRunViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSweepRunViewResult)
    async RunmjBizAppsCredentialingSweepRunViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingSweepRunViewResult)
    async RunmjBizAppsCredentialingSweepRunDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Sweep Runs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingSweepRun_, { nullable: true })
    async mjBizAppsCredentialingSweepRun(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingSweepRun_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Sweep Runs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwSweepRuns')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Sweep Runs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Sweep Runs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingSweepRun_)
    async CreatemjBizAppsCredentialingSweepRun(
        @Arg('input', () => CreatemjBizAppsCredentialingSweepRunInput) input: CreatemjBizAppsCredentialingSweepRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Sweep Runs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingSweepRun_)
    async UpdatemjBizAppsCredentialingSweepRun(
        @Arg('input', () => UpdatemjBizAppsCredentialingSweepRunInput) input: UpdatemjBizAppsCredentialingSweepRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Sweep Runs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingSweepRun_)
    async DeletemjBizAppsCredentialingSweepRun(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Sweep Runs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Team Report Findings
//****************************************************************************
@ObjectType({ description: "An ordered review observation selected for inclusion in a team report." })
export class mjBizAppsCredentialingTeamReportFinding_ {
    @Field({description: "Unique identifier for the team report finding link."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The team report that includes this observation."}) 
    @MaxLength(36)
    TeamReportID?: string;
        
    @Field({nullable: true, description: "The subject of the team report, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The review observation included in the report."}) 
    @MaxLength(36)
    ReviewObservationID?: string;
        
    @Field(() => Int, {nullable: true, description: "Display order of this finding within the report."}) 
    Sequence?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(20)
    ReviewObservation?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Team Report Findings
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingTeamReportFindingInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    TeamReportID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewObservationID?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Team Report Findings
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingTeamReportFindingInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    TeamReportID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewObservationID?: string;

    @Field(() => Int, { nullable: true })
    Sequence?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Team Report Findings
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingTeamReportFindingViewResult {
    @Field(() => [mjBizAppsCredentialingTeamReportFinding_])
    Results: mjBizAppsCredentialingTeamReportFinding_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingTeamReportFinding_)
export class mjBizAppsCredentialingTeamReportFindingResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingTeamReportFindingViewResult)
    async RunmjBizAppsCredentialingTeamReportFindingViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingTeamReportFindingViewResult)
    async RunmjBizAppsCredentialingTeamReportFindingViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingTeamReportFindingViewResult)
    async RunmjBizAppsCredentialingTeamReportFindingDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Team Report Findings';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingTeamReportFinding_, { nullable: true })
    async mjBizAppsCredentialingTeamReportFinding(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingTeamReportFinding_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Team Report Findings', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwTeamReportFindings')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Team Report Findings', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Team Report Findings', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingTeamReportFinding_)
    async CreatemjBizAppsCredentialingTeamReportFinding(
        @Arg('input', () => CreatemjBizAppsCredentialingTeamReportFindingInput) input: CreatemjBizAppsCredentialingTeamReportFindingInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Team Report Findings', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingTeamReportFinding_)
    async UpdatemjBizAppsCredentialingTeamReportFinding(
        @Arg('input', () => UpdatemjBizAppsCredentialingTeamReportFindingInput) input: UpdatemjBizAppsCredentialingTeamReportFindingInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Team Report Findings', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingTeamReportFinding_)
    async DeletemjBizAppsCredentialingTeamReportFinding(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Team Report Findings', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Credentialing: Team Reports
//****************************************************************************
@ObjectType({ description: "Formal report authored by a review team chair and released by staff to the applicant." })
export class mjBizAppsCredentialingTeamReport_ {
    @Field({description: "Unique identifier for the team report."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The application this team report covers."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The subject of the application, server-set."}) 
    @MaxLength(36)
    SubjectID?: string;
        
    @Field({nullable: true, description: "The review team that authored this report (at most one report per team)."}) 
    @MaxLength(36)
    ReviewTeamID?: string;
        
    @Field({nullable: true, description: "Narrative body of the team report."}) 
    Body?: string;
        
    @Field({nullable: true, description: "Workflow state of the report: Draft, Submitted, or Released."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Team chair user who submitted the report, or NULL while Draft."}) 
    @MaxLength(36)
    SubmittedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when the chair submitted the report."}) 
    SubmittedAt?: Date;
        
    @Field({nullable: true, description: "Staff user who released the report to the applicant, or NULL before release."}) 
    @MaxLength(36)
    ReleasedByUserID?: string;
        
    @Field({nullable: true, description: "Timestamp when staff released the report to the applicant."}) 
    ReleasedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    Application?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Subject?: string;
        
    @Field({nullable: true}) 
    @MaxLength(200)
    ReviewTeam?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    SubmittedByUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    ReleasedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Team Reports
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingTeamReportInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewTeamID?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SubmittedByUserID: string | null;

    @Field({ nullable: true })
    SubmittedAt: Date | null;

    @Field({ nullable: true })
    ReleasedByUserID: string | null;

    @Field({ nullable: true })
    ReleasedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Credentialing: Team Reports
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingTeamReportInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    SubjectID?: string;

    @Field({ nullable: true })
    ReviewTeamID?: string;

    @Field({ nullable: true })
    Body?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    SubmittedByUserID?: string | null;

    @Field({ nullable: true })
    SubmittedAt?: Date | null;

    @Field({ nullable: true })
    ReleasedByUserID?: string | null;

    @Field({ nullable: true })
    ReleasedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Credentialing: Team Reports
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingTeamReportViewResult {
    @Field(() => [mjBizAppsCredentialingTeamReport_])
    Results: mjBizAppsCredentialingTeamReport_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsCredentialingTeamReport_)
export class mjBizAppsCredentialingTeamReportResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingTeamReportViewResult)
    async RunmjBizAppsCredentialingTeamReportViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingTeamReportViewResult)
    async RunmjBizAppsCredentialingTeamReportViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingTeamReportViewResult)
    async RunmjBizAppsCredentialingTeamReportDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Credentialing: Team Reports';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingTeamReport_, { nullable: true })
    async mjBizAppsCredentialingTeamReport(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingTeamReport_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Credentialing: Team Reports', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialing', 'vwTeamReports')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Credentialing: Team Reports', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Credentialing: Team Reports', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingTeamReport_)
    async CreatemjBizAppsCredentialingTeamReport(
        @Arg('input', () => CreatemjBizAppsCredentialingTeamReportInput) input: CreatemjBizAppsCredentialingTeamReportInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Credentialing: Team Reports', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingTeamReport_)
    async UpdatemjBizAppsCredentialingTeamReport(
        @Arg('input', () => UpdatemjBizAppsCredentialingTeamReportInput) input: UpdatemjBizAppsCredentialingTeamReportInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Credentialing: Team Reports', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingTeamReport_)
    async DeletemjBizAppsCredentialingTeamReport(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Credentialing: Team Reports', key, options, provider, userPayload, pubSub);
    }
    
}