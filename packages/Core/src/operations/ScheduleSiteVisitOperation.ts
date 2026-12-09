import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { SiteVisitFormat } from '../rules/SiteVisitRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for scheduling a site visit on an application. */
export interface ScheduleSiteVisitInput {
    ApplicationID: string;
    ReviewTeamID: string;
    StartsAt: string;
    EndsAt: string;
    Format: SiteVisitFormat;
    Location: string | null;
    Agenda: string | null;
}

/** Output payload returned after scheduling a site visit. */
export interface ScheduleSiteVisitOutput {
    SiteVisitID: string;
}

/**
 * Schedules a new `Planned` site visit conducted by an active `Site Visit` review team, and queues
 * the `Site visit scheduled` notification for the subject's contacts and assigned team members.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ScheduleSiteVisit)
export class ScheduleSiteVisitOperation extends BaseRemotableOperation<
    ScheduleSiteVisitInput,
    ScheduleSiteVisitOutput
> {
    public readonly OperationKey: string = CredentialingOperation.ScheduleSiteVisit;
}
