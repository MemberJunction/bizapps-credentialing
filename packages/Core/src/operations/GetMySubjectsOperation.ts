import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { ApplicationKind } from '../rules/StagePlanRules.js';
import type { SiteVisitFormat, SiteVisitStatus } from '../rules/SiteVisitRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Empty input for `Credentialing.GetMySubjects`. */
export type GetMySubjectsInput = Record<string, never>;

/** Applicant-safe site visit summary (visit dates, format, location, and status — never team names or members). */
export interface ApplicantSiteVisitView {
    StartsAt: string;
    EndsAt: string;
    Format: SiteVisitFormat;
    Location: string | null;
    Status: SiteVisitStatus;
}

/** Applicant-safe staff interview summary (person name and completion state only; never email, answers, or standard). */
export interface ApplicantVisitInterviewView {
    PersonName: string;
    Finished: boolean | null;
}

/** One application summary shown on the applicant's My Applications screen. */
export interface MyApplication {
    ApplicationID: string;
    ProgramName: string;
    VersionLabel: string;
    OrganizationName: string;
    SubjectNoun: string;
    Status: ApplicationStatus;
    SubmittedAt: string | null;
    ConfirmedCount: number;
    StandardCount: number;
    /** A renewal application reads `Renewal` wherever it is listed (FR-13.3). */
    IsRenewal: boolean;
    /** Application kind (`Initial`, `Renewal`, `Monitoring Report`, `Interim Report`, `Substantive Change`). */
    Kind?: ApplicationKind;
    /** The renewal banner (`RenewalRules.Banner`) on a renewal application; null on a first application. */
    RenewalBanner: string | null;
    /** Banner shown on a follow-up application (`FollowUpRules.Banner`), or null. */
    FollowUpBanner?: string | null;
    /** Scheduled or completed site visits for this application (dates and format only; never team names or members). */
    SiteVisits?: ApplicantSiteVisitView[];
    /** Non-cancelled staff interviews for this application (person name and whether finished; null when unavailable). */
    VisitInterviews?: ApplicantVisitInterviewView[];
    /** True once a team report on this application has been released to the applicant. */
    HasReleasedTeamReport?: boolean;
}

/** One subject the signed-in user acts for, with its applications. */
export interface MySubject {
    SubjectID: string;
    DisplayName: string;
    SubjectType: string;
    Applications: MyApplication[];
}

/** Result of `Credentialing.GetMySubjects`. */
export interface GetMySubjectsOutput {
    Subjects: MySubject[];
}

/**
 * Returns the subjects for which the signed-in caller holds a contact row, along with their
 * applications and response progress counts. Authoring metadata (program names, version labels,
 * organization names) is joined on the server because applicants hold no permission on those
 * entities (Decision 3).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetMySubjects)
export class GetMySubjectsOperation extends BaseRemotableOperation<GetMySubjectsInput, GetMySubjectsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetMySubjects;
}
