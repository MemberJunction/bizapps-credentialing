import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { SiteVisitFormat, SiteVisitStatus } from '../rules/SiteVisitRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for rescheduling or editing a `Planned` or `Confirmed` site visit. */
export interface UpdateSiteVisitInput {
    SiteVisitID: string;
    StartsAt: string;
    EndsAt: string;
    Format: SiteVisitFormat;
    Location: string | null;
    Agenda: string | null;
    Status?: 'Planned' | 'Confirmed';
}

/** Output payload returned after updating a site visit. */
export interface UpdateSiteVisitOutput {
    SiteVisitID: string;
    Status: SiteVisitStatus;
    StartsAt: string;
    EndsAt: string;
    Format: SiteVisitFormat;
    Location: string | null;
    Agenda: string | null;
}

/**
 * Reschedules or updates a `Planned` or `Confirmed` site visit and queues the `Site visit changed`
 * notification once per changed update for the subject's contacts and assigned team members.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.UpdateSiteVisit)
export class UpdateSiteVisitOperation extends BaseRemotableOperation<
    UpdateSiteVisitInput,
    UpdateSiteVisitOutput
> {
    public readonly OperationKey: string = CredentialingOperation.UpdateSiteVisit;
}
