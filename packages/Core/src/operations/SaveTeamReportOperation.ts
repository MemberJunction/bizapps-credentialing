import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamReportStatus } from '../rules/TeamReportRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for saving a draft team report and its selected findings. */
export interface SaveTeamReportInput {
    ApplicationID: string;
    ReviewTeamID: string;
    Body: string;
    ObservationIDs: string[];
}

/** Output payload returned after saving a draft team report. */
export interface SaveTeamReportOutput {
    TeamReportID: string;
    Status: TeamReportStatus;
    FindingCount: number;
}

/**
 * Saves or updates a review team's draft report and ordered finding selections. Restricted to the
 * team's active Chair while the report is in `Draft`.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveTeamReport)
export class SaveTeamReportOperation extends BaseRemotableOperation<SaveTeamReportInput, SaveTeamReportOutput> {
    public readonly OperationKey: string = CredentialingOperation.SaveTeamReport;
}
