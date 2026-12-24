/********************************************************************************
* ALL ENTITIES - TypeGraphQL Type Class Definition - AUTO GENERATED FILE
* Generated Entities and Resolvers for Server
*
*   >>> DO NOT MODIFY THIS FILE!!!!!!!!!!!!
*   >>> YOUR CHANGES WILL BE OVERWRITTEN
*   >>> THE NEXT TIME THIS FILE IS GENERATED
*
**********************************************************************************/
import { Arg, Ctx, Int, Resolver, Field, Float, ObjectType, InputType, Mutation,
            PubSub, PubSubEngine, ResolverBase,
            AppContext, KeyValuePairInput, DeleteOptionsInput, GraphQLTimestamp as Timestamp,
            GetReadWriteProvider, RestoreContextInput } from '@memberjunction/server';
import { CompositeKey } from '@memberjunction/core'

import { MaxLength } from 'class-validator';
import * as mj_core_schema_server_object_types from '@memberjunction/server'


import { mjBizAppsCredentialingCaliberInterviewInviteEntity, mjBizAppsCredentialingCaliberInterviewStandardEntity, mjBizAppsCredentialingCaliberVisitInterviewInviteEntity } from '@mj-biz-apps/credentialing-caliber-entities';
    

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
@Resolver(mjBizAppsCredentialingCaliberInterviewInvite_)
export class mjBizAppsCredentialingCaliberInterviewInviteResolver extends ResolverBase {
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
@Resolver(mjBizAppsCredentialingCaliberInterviewStandard_)
export class mjBizAppsCredentialingCaliberInterviewStandardResolver extends ResolverBase {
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

//****************************************************************************
// ENTITY CLASS for Credentialing Caliber: Visit Interview Invites
//****************************************************************************
@ObjectType({ description: "One row per link sent to a person interviewed for a site visit; asking again adds a row; the row is the interview's subject in Caliber, because Caliber's attempt limit counts per subject; never holds the invite token. The scope is recorded before the mail goes out, so InviteScopeID can be set while SentAt is NULL." })
export class mjBizAppsCredentialingCaliberVisitInterviewInvite_ {
    @Field({description: "Unique identifier for the visit interview invite. Also the Caliber subject ID of the invite."}) 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The Credentialing site visit interview this link is for (MJ_BizApps_Credentialing: Site Visit Interviews.ID; a loose reference, not a foreign key)."}) 
    @MaxLength(36)
    SiteVisitInterviewID?: string;
        
    @Field({nullable: true, description: "The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference, not a foreign key)."}) 
    @MaxLength(36)
    CaliberStepID?: string;
        
    @Field({nullable: true, description: "The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference, not a foreign key), or NULL before minting finishes. Recorded before mail is sent so a failed send can still be turned off."}) 
    @MaxLength(36)
    InviteScopeID?: string;
        
    @Field({nullable: true, description: "When the invitation was mailed, or NULL while it has not been sent yet."}) 
    SentAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for Credentialing Caliber: Visit Interview Invites
//****************************************************************************
@InputType()
export class CreatemjBizAppsCredentialingCaliberVisitInterviewInviteInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    SiteVisitInterviewID?: string;

    @Field({ nullable: true })
    CaliberStepID?: string;

    @Field({ nullable: true })
    InviteScopeID: string | null;

    @Field({ nullable: true })
    SentAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for Credentialing Caliber: Visit Interview Invites
//****************************************************************************
@InputType()
export class UpdatemjBizAppsCredentialingCaliberVisitInterviewInviteInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    SiteVisitInterviewID?: string;

    @Field({ nullable: true })
    CaliberStepID?: string;

    @Field({ nullable: true })
    InviteScopeID?: string | null;

    @Field({ nullable: true })
    SentAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for Credentialing Caliber: Visit Interview Invites
//****************************************************************************
@Resolver(mjBizAppsCredentialingCaliberVisitInterviewInvite_)
export class mjBizAppsCredentialingCaliberVisitInterviewInviteResolver extends ResolverBase {
    @Mutation(() => mjBizAppsCredentialingCaliberVisitInterviewInvite_)
    async CreatemjBizAppsCredentialingCaliberVisitInterviewInvite(
        @Arg('input', () => CreatemjBizAppsCredentialingCaliberVisitInterviewInviteInput) input: CreatemjBizAppsCredentialingCaliberVisitInterviewInviteInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('Credentialing Caliber: Visit Interview Invites', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsCredentialingCaliberVisitInterviewInvite_)
    async UpdatemjBizAppsCredentialingCaliberVisitInterviewInvite(
        @Arg('input', () => UpdatemjBizAppsCredentialingCaliberVisitInterviewInviteInput) input: UpdatemjBizAppsCredentialingCaliberVisitInterviewInviteInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('Credentialing Caliber: Visit Interview Invites', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsCredentialingCaliberVisitInterviewInvite_)
    async DeletemjBizAppsCredentialingCaliberVisitInterviewInvite(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('Credentialing Caliber: Visit Interview Invites', key, options, provider, userPayload, pubSub);
    }
    
}