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
 * zod schema definition for the entity Credentialing Caliber: Interview Invites
 */
export const mjBizAppsCredentialingCaliberInterviewInviteSchema = /* @__PURE__ */ deferredEntitySchema(() => {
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
        * * Description: The Credentialing application invited (MJ_BizApps_Credentialing: Applications.ID; a loose reference). Also the Caliber subject ID of the invite.`),
    StandardID: z.string().describe(`
        * * Field Name: StandardID
        * * Display Name: Standard
        * * SQL Data Type: uniqueidentifier
        * * Description: The Assessment standard the interview result is recorded on (MJ_BizApps_Credentialing: Standards.ID; a loose reference).`),
    InviteScopeID: z.string().nullable().describe(`
        * * Field Name: InviteScopeID
        * * Display Name: Invite Scope
        * * SQL Data Type: uniqueidentifier
        * * Description: The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference), or NULL while the invitation is pending. The review driver finds this row from the session's scope.`),
    CaliberStepID: z.string().describe(`
        * * Field Name: CaliberStepID
        * * Display Name: Caliber Step
        * * SQL Data Type: uniqueidentifier
        * * Description: The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference).`),
    SentAt: z.date().nullable().describe(`
        * * Field Name: SentAt
        * * Display Name: Sent At
        * * SQL Data Type: datetimeoffset
        * * Description: When the invitation was mailed, or NULL while it is pending (recorded, not yet minted and mailed).`),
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

export type mjBizAppsCredentialingCaliberInterviewInviteEntityType = z.infer<typeof mjBizAppsCredentialingCaliberInterviewInviteSchema>;

/**
 * zod schema definition for the entity Credentialing Caliber: Interview Standards
 */
export const mjBizAppsCredentialingCaliberInterviewStandardSchema = /* @__PURE__ */ deferredEntitySchema(() => {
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
        * * Description: The Credentialing Assessment standard (MJ_BizApps_Credentialing: Standards.ID; a loose reference, not a foreign key).`),
    CaliberStepID: z.string().describe(`
        * * Field Name: CaliberStepID
        * * Display Name: Caliber Step
        * * SQL Data Type: uniqueidentifier
        * * Description: The Caliber Step whose interview the applicant is invited to (Caliber: Steps.ID; a loose reference, not a foreign key). The Step selects the Credentialing review driver in its DriverOverrides.`),
    InviteTTLHours: z.number().nullable().describe(`
        * * Field Name: InviteTTLHours
        * * Display Name: Invite TTL Hours
        * * SQL Data Type: int
        * * Description: Lifetime of the invite in hours, or NULL to use the Caliber Step's own invite lifetime.`),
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

export type mjBizAppsCredentialingCaliberInterviewStandardEntityType = z.infer<typeof mjBizAppsCredentialingCaliberInterviewStandardSchema>;

/**
 * zod schema definition for the entity Credentialing Caliber: Visit Interview Invites
 */
export const mjBizAppsCredentialingCaliberVisitInterviewInviteSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier for the visit interview invite. Also the Caliber subject ID of the invite.`),
    SiteVisitInterviewID: z.string().describe(`
        * * Field Name: SiteVisitInterviewID
        * * Display Name: Site Visit Interview ID
        * * SQL Data Type: uniqueidentifier
        * * Description: The Credentialing site visit interview this link is for (MJ_BizApps_Credentialing: Site Visit Interviews.ID; a loose reference, not a foreign key).`),
    CaliberStepID: z.string().describe(`
        * * Field Name: CaliberStepID
        * * Display Name: Caliber Step ID
        * * SQL Data Type: uniqueidentifier
        * * Description: The Caliber Step the invitation is for (Caliber: Steps.ID; a loose reference, not a foreign key).`),
    InviteScopeID: z.string().nullable().describe(`
        * * Field Name: InviteScopeID
        * * Display Name: Invite Scope ID
        * * SQL Data Type: uniqueidentifier
        * * Description: The Caliber invite scope the invitation was minted on (Caliber: Invite Scopes.ID; a loose reference, not a foreign key), or NULL before minting finishes. Recorded before mail is sent so a failed send can still be turned off.`),
    SentAt: z.date().nullable().describe(`
        * * Field Name: SentAt
        * * Display Name: Sent At
        * * SQL Data Type: datetimeoffset
        * * Description: When the invitation was mailed, or NULL while it has not been sent yet.`),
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

export type mjBizAppsCredentialingCaliberVisitInterviewInviteEntityType = z.infer<typeof mjBizAppsCredentialingCaliberVisitInterviewInviteSchema>;
