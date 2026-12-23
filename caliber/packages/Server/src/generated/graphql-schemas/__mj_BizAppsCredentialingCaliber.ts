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


import { mjBizAppsCredentialingCaliberInterviewInviteEntity, mjBizAppsCredentialingCaliberInterviewStandardEntity } from '@mj-biz-apps/credentialing-caliber-entities';
    

//****************************************************************************
// ENTITY CLASS for Credentialing Caliber: Interview Invites
//****************************************************************************
@ObjectType({ description: "One Caliber interview invitation for one assessment standard of one application: pending (InviteScopeID and SentAt NULL) while it is minted and mailed, then sent. Holds the invite scope, never the invite token. At most one per application and standard." })
export class mjBizAppsCredentialingCaliberInterviewInvite_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The Credentialing application invited (MJ_BizApps_Credentialing: Applications.ID; a loose reference). Also the Caliber subject ID of the invite."}) 
    @MaxLength(36)
    ApplicationID?: string;
        
    @Field({nullable: true, description: "The Assessment standard the interview result is recorded on (MJ_BizApps_Credentialing: Standards.ID; a loose reference)."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference), or NULL while the invitation is pending. The review driver finds this row from the session's scope."}) 
    @MaxLength(36)
    InviteScopeID?: string;
        
    @Field({nullable: true, description: "The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference)."}) 
    @MaxLength(36)
    CaliberStepID?: string;
        
    @Field({nullable: true, description: "When the invitation was mailed, or NULL while it is pending (recorded, not yet minted and mailed)."}) 
    SentAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for Credentialing Caliber: Interview Invites
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCaliberInterviewInviteInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    InviteScopeID: string | null;

    @Field({ nullable: true })
    CaliberStepID?: string;

    @Field({ nullable: true })
    SentAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for Credentialing Caliber: Interview Invites
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCaliberInterviewInviteInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ApplicationID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    InviteScopeID?: string | null;

    @Field({ nullable: true })
    CaliberStepID?: string;

    @Field({ nullable: true })
    SentAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for Credentialing Caliber: Interview Invites
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCaliberInterviewInviteViewResult {
    @Field(() => [mjBizAppsCredentialingCaliberInterviewInvite_])
    Results: mjBizAppsCredentialingCaliberInterviewInvite_[];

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

@Resolver(mjBizAppsCredentialingCaliberInterviewInvite_)
export class mjBizAppsCredentialingCaliberInterviewInviteResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCaliberInterviewInviteViewResult)
    async RunmjBizAppsCredentialingCaliberInterviewInviteViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCaliberInterviewInviteViewResult)
    async RunmjBizAppsCredentialingCaliberInterviewInviteViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCaliberInterviewInviteViewResult)
    async RunmjBizAppsCredentialingCaliberInterviewInviteDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'Credentialing Caliber: Interview Invites';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCaliberInterviewInvite_, { nullable: true })
    async mjBizAppsCredentialingCaliberInterviewInvite(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCaliberInterviewInvite_ | null> {
        this.CheckUserReadPermissions('Credentialing Caliber: Interview Invites', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialingCaliber', 'vwInterviewInvites')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'Credentialing Caliber: Interview Invites', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('Credentialing Caliber: Interview Invites', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCaliberInterviewInvite_)
    async CreatemjBizAppsCredentialingCaliberInterviewInvite(
        @Arg('input', () => CreatemjBizAppsCredentialingCaliberInterviewInviteInput) input: CreatemjBizAppsCredentialingCaliberInterviewInviteInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('Credentialing Caliber: Interview Invites', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCaliberInterviewInvite_)
    async UpdatemjBizAppsCredentialingCaliberInterviewInvite(
        @Arg('input', () => UpdatemjBizAppsCredentialingCaliberInterviewInviteInput) input: UpdatemjBizAppsCredentialingCaliberInterviewInviteInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('Credentialing Caliber: Interview Invites', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCaliberInterviewInvite_)
    async DeletemjBizAppsCredentialingCaliberInterviewInvite(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('Credentialing Caliber: Interview Invites', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for Credentialing Caliber: Interview Standards
//****************************************************************************
@ObjectType({ description: "Maps a Credentialing Assessment standard to the Caliber Step whose interview satisfies it. One mapping per standard." })
export class mjBizAppsCredentialingCaliberInterviewStandard_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The Credentialing Assessment standard (MJ_BizApps_Credentialing: Standards.ID; a loose reference, not a foreign key)."}) 
    @MaxLength(36)
    StandardID?: string;
        
    @Field({nullable: true, description: "The Caliber Step whose interview the applicant is invited to (Caliber: Steps.ID; a loose reference, not a foreign key). The Step selects the Credentialing review driver in its DriverOverrides."}) 
    @MaxLength(36)
    CaliberStepID?: string;
        
    @Field(() => Int, {nullable: true, description: "Lifetime of the invite in hours, or NULL to use the Caliber Step's own invite lifetime."}) 
    InviteTTLHours?: number;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for Credentialing Caliber: Interview Standards
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCaliberInterviewStandardInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    CaliberStepID?: string;

    @Field(() => Int, { nullable: true })
    InviteTTLHours: number | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for Credentialing Caliber: Interview Standards
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCaliberInterviewStandardInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    StandardID?: string;

    @Field({ nullable: true })
    CaliberStepID?: string;

    @Field(() => Int, { nullable: true })
    InviteTTLHours?: number | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for Credentialing Caliber: Interview Standards
//****************************************************************************
@ObjectType()
export class RunmjBizAppsCredentialingCaliberInterviewStandardViewResult {
    @Field(() => [mjBizAppsCredentialingCaliberInterviewStandard_])
    Results: mjBizAppsCredentialingCaliberInterviewStandard_[];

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

@Resolver(mjBizAppsCredentialingCaliberInterviewStandard_)
export class mjBizAppsCredentialingCaliberInterviewStandardResolver extends ResolverBase {
    @Query(() => RunmjBizAppsCredentialingCaliberInterviewStandardViewResult)
    async RunmjBizAppsCredentialingCaliberInterviewStandardViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCaliberInterviewStandardViewResult)
    async RunmjBizAppsCredentialingCaliberInterviewStandardViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsCredentialingCaliberInterviewStandardViewResult)
    async RunmjBizAppsCredentialingCaliberInterviewStandardDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'Credentialing Caliber: Interview Standards';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsCredentialingCaliberInterviewStandard_, { nullable: true })
    async mjBizAppsCredentialingCaliberInterviewStandard(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsCredentialingCaliberInterviewStandard_ | null> {
        this.CheckUserReadPermissions('Credentialing Caliber: Interview Standards', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsCredentialingCaliber', 'vwInterviewStandards')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'Credentialing Caliber: Interview Standards', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('Credentialing Caliber: Interview Standards', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsCredentialingCaliberInterviewStandard_)
    async CreatemjBizAppsCredentialingCaliberInterviewStandard(
        @Arg('input', () => CreatemjBizAppsCredentialingCaliberInterviewStandardInput) input: CreatemjBizAppsCredentialingCaliberInterviewStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('Credentialing Caliber: Interview Standards', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCaliberInterviewStandard_)
    async UpdatemjBizAppsCredentialingCaliberInterviewStandard(
        @Arg('input', () => UpdatemjBizAppsCredentialingCaliberInterviewStandardInput) input: UpdatemjBizAppsCredentialingCaliberInterviewStandardInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('Credentialing Caliber: Interview Standards', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCaliberInterviewStandard_)
    async DeletemjBizAppsCredentialingCaliberInterviewStandard(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('Credentialing Caliber: Interview Standards', key, options, provider, userPayload, pubSub);
    }
    
}