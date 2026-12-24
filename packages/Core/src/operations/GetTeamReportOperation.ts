import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { ObservationLane, ObservationSeverity, ObservationType } from '../rules/ObservationRules.js';
import type { TeamKind, TeamRole } from '../rules/ReviewTeamRules.js';
import type { TeamReportStatus } from '../rules/TeamReportRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for loading the team report projection appropriate to the caller's standing. */
export interface GetTeamReportInput {
    ApplicationID: string;
}

/** One finding included in the released team report as seen by the applicant. */
export interface TeamReportFindingForApplicant {
    StandardCode: string;
    Body: string;
    Severity: string;
}

/** Applicant-submitted response to the released team report. */
export interface TeamReportResponseForApplicant {
    Body: string;
    SubmittedAt: string;
    DocumentNames: string[];
}

/** Applicant-safe projection of a released team report (no reviewer/chair/staff identities or unincluded observations). */
export interface TeamReportForApplicant {
    Body: string;
    ReleasedAt: string;
    Findings: TeamReportFindingForApplicant[];
    AuthorLabel: 'Review team';
    ResponseDueOn: string;
    Response: TeamReportResponseForApplicant | null;
}

/** Staff-facing finding detail for one team report. */
export interface TeamReportFindingForStaff {
    ObservationID: string;
    StandardCode: string;
    Body: string;
    Severity: string;
    Lane: ObservationLane;
    Sequence: number;
}

/** Staff-facing view of a team report, its findings, and any applicant response. */
export interface TeamReportForStaff {
    TeamReportID: string;
    ReviewTeamID: string;
    ReviewTeamName: string;
    TeamKind: TeamKind;
    Status: TeamReportStatus;
    Body: string;
    SubmittedByName: string | null;
    SubmittedAt: string | null;
    ReleasedByName: string | null;
    ReleasedAt: string | null;
    ResponseDueOn: string | null;
    Findings: TeamReportFindingForStaff[];
    Response: {
        Body: string;
        SubmittedAt: string;
        SubmittedByName: string;
        DocumentNames: string[];
    } | null;
}

/** Team observation eligible to be picked as a finding in the chair's report editor. */
export interface TeamReportAvailableObservation {
    ObservationID: string;
    StandardCode: string;
    AuthorLabel: string;
    ObservationType: ObservationType;
    Severity: ObservationSeverity;
    Body: string;
    Lane: ObservationLane;
    CreatedAt: string;
}

/** Reviewer/chair-facing view of their team's report and selectable observations (anonymized peer labels). */
export interface TeamReportForReviewer {
    TeamReportID: string | null;
    ReviewTeamID: string;
    ReviewTeamName: string;
    TeamKind: TeamKind;
    MyRole: TeamRole;
    CanEdit: boolean;
    CanSubmit: boolean;
    Status: TeamReportStatus | null;
    Body: string;
    SubmittedAt: string | null;
    ReleasedAt: string | null;
    SelectedObservationIDs: string[];
    AvailableObservations: TeamReportAvailableObservation[];
    Response: TeamReportResponseForApplicant | null;
}

/** Audience-scoped output returned by `Credentialing.GetTeamReport`. */
export type GetTeamReportOutput =
    | {
          Audience: 'Applicant';
          ApplicationStatus: ApplicationStatus;
          CanRespond: boolean;
          Report: TeamReportForApplicant | null;
      }
    | {
          Audience: 'Staff';
          ApplicationStatus: ApplicationStatus;
          Reports: TeamReportForStaff[];
      }
    | {
          Audience: 'Reviewer';
          ApplicationStatus: ApplicationStatus;
          TeamReport: TeamReportForReviewer | null;
      };

/**
 * Loads the team report projection for the caller's standing on `ApplicationID` (applicant, staff,
 * or assigned team reviewer).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetTeamReport)
export class GetTeamReportOperation extends BaseRemotableOperation<GetTeamReportInput, GetTeamReportOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetTeamReport;
}
