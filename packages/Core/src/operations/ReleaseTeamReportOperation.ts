import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamReportStatus } from '../rules/TeamReportRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for releasing a submitted team report to the applicant. */
export interface ReleaseTeamReportInput {
    TeamReportID: string;
}

/** Output payload returned after releasing a team report. */
export interface ReleaseTeamReportOutput {
    TeamReportID: string;
    Status: TeamReportStatus;
    ReleasedAt: string;
    ResponseDueOn: string | null;
}

/**
 * Releases a submitted team report to the applicant's contacts and queues the `Team report released`
 * notification. Requires organization staff standing and a previously submitted report.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReleaseTeamReport)
export class ReleaseTeamReportOperation extends BaseRemotableOperation<ReleaseTeamReportInput, ReleaseTeamReportOutput> {
    public readonly OperationKey: string = CredentialingOperation.ReleaseTeamReport;
}
