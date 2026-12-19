import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';
import type { ProposedStandard } from './ProposeFromHandbookOperation.js';

/** One section in a staff-edited handbook proposal sent to `ApplyHandbookProposal`. */
export interface ApplyHandbookSection {
    Number: string;
    Name: string;
    Standards: Omit<ProposedStandard, 'AlreadyExists'>[];
}

/** Input of `Credentialing.ApplyHandbookProposal`. */
export interface ApplyHandbookProposalInput {
    ProgramVersionID: string;
    Sections: ApplyHandbookSection[];
}

/** Output of `Credentialing.ApplyHandbookProposal`. */
export interface ApplyHandbookProposalOutput {
    SectionsAdded: number;
    StandardsAdded: number;
    Skipped: string[];
}

/**
 * Applies selected sections and standards from a handbook proposal into a Draft program version in
 * one transaction, skipping codes that already exist and setting every new standard to `Human Only`
 * with a new lineage key (FRD FR-2.8, BR-1).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ApplyHandbookProposal)
export class ApplyHandbookProposalOperation extends BaseRemotableOperation<ApplyHandbookProposalInput, ApplyHandbookProposalOutput> {
    public readonly OperationKey: string = CredentialingOperation.ApplyHandbookProposal;
}
