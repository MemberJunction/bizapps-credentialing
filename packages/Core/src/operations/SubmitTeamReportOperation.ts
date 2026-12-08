import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamReportStatus } from '../rules/TeamReportRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for submitting a draft team report to organization staff. */
export interface SubmitTeamReportInput {
    TeamReportID: string;
}

/** Output payload returned after submitting a team report. */
export interface SubmitTeamReportOutput {
    TeamReportID: string;
    Status: TeamReportStatus;
    SubmittedAt: string;
}

/**
 * Submits a review team's draft report so staff may review and release it. Restricted to the team's
 * Chair (`TeamReportRules.CanSubmit`).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitTeamReport)
export class SubmitTeamReportOperation extends BaseRemotableOperation<SubmitTeamReportInput, SubmitTeamReportOutput> {
    public readonly OperationKey: string = CredentialingOperation.SubmitTeamReport;
}
