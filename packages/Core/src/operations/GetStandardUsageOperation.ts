import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.GetStandardUsage`. */
export interface GetStandardUsageInput {
    StandardID: string;
}

/** Document citations grouped by requirement name for one standard. */
export interface CitedDocumentUsage {
    RequirementName: string | null;
    Count: number;
}

/** One version's standard sharing the same lineage key. */
export interface StandardLineageUsage {
    VersionLabel: string;
    Code: string;
    Observations: number;
}

/** Output of `Credentialing.GetStandardUsage`. */
export interface GetStandardUsageOutput {
    CitedDocuments: CitedDocumentUsage[];
    ConfirmedAnswers: number;
    Lineage: StandardLineageUsage[];
}

/**
 * Reads aggregate usage counts for a standard within the caller's organization: cited document
 * requirements, confirmed answers, and observation counts along its lineage across versions
 * (FRD FR-2.9).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetStandardUsage)
export class GetStandardUsageOperation extends BaseRemotableOperation<GetStandardUsageInput, GetStandardUsageOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetStandardUsage;
}
