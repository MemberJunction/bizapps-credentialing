import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { SiteVisitStatus } from '../rules/SiteVisitRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for marking a site visit `Completed`. */
export interface CompleteSiteVisitInput {
    SiteVisitID: string;
}

/** Output payload returned after completing a site visit. */
export interface CompleteSiteVisitOutput {
    SiteVisitID: string;
    Status: SiteVisitStatus;
    CompletedAt: string;
}

/**
 * Marks a `Planned` or `Confirmed` site visit as `Completed` so the application can advance out of
 * the `Site Visit` stage.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.CompleteSiteVisit)
export class CompleteSiteVisitOperation extends BaseRemotableOperation<
    CompleteSiteVisitInput,
    CompleteSiteVisitOutput
> {
    public readonly OperationKey: string = CredentialingOperation.CompleteSiteVisit;
}
