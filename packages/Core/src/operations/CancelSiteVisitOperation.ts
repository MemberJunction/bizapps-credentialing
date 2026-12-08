import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { SiteVisitStatus } from '../rules/SiteVisitRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for cancelling a `Planned` or `Confirmed` site visit. */
export interface CancelSiteVisitInput {
    SiteVisitID: string;
}

/** Output payload returned after cancelling a site visit. */
export interface CancelSiteVisitOutput {
    SiteVisitID: string;
    Status: SiteVisitStatus;
}

/**
 * Marks a `Planned` or `Confirmed` site visit as `Cancelled` and notifies the subject's contacts
 * and assigned team members via `Site visit changed`.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CancelSiteVisit)
export class CancelSiteVisitOperation extends BaseRemotableOperation<
    CancelSiteVisitInput,
    CancelSiteVisitOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CancelSiteVisit;
}
