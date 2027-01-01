import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { VisitInterviewPersonInput, VisitInterviewSendOutcome } from '../rules/VisitInterviewRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for requesting staff interviews on a site visit team. */
export interface RequestVisitInterviewsInput {
    ReviewTeamID: string;
    StandardID: string;
    DueAt: string;
    People: VisitInterviewPersonInput[];
}

/** One requested staff interview and what happened to its first email. */
export interface RequestedVisitInterviewResult {
    SiteVisitInterviewID: string;
    Outcome: VisitInterviewSendOutcome;
}

/** Output payload returned after requesting staff interviews. */
export interface RequestVisitInterviewsOutput {
    Interviews: RequestedVisitInterviewResult[];
}

/**
 * Creates `Open` staff interview records for one standard on an active `Site Visit` review team
 * and asks the registered interview provider to send each person's first link after commit.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RequestVisitInterviews)
export class RequestVisitInterviewsOperation extends BaseRemotableOperation<
    RequestVisitInterviewsInput,
    RequestVisitInterviewsOutput
> {
    public readonly OperationKey: string = CredentialingOperation.RequestVisitInterviews;
}
