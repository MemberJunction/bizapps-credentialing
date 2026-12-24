/**
 * Loads what Credentialing's tabs, cards, chips and actions read for one space: the viewer's band, the application,
 * and either the applicant's view of it (Shared) or the staff detail (Team). The reads go through a
 * {@link CredentialingSpaceDataSource} so the band and redaction rules are unit-tested without a server.
 */
import { UUIDsEqual } from '@memberjunction/global';
import type {
    ApplicantConditionView,
    ApplicationDetail,
    ApplicationStatus,
    DecisionConditionView,
    DocumentLedger,
    MyApplication,
    MyCredential,
    MySubject,
} from '@mj-biz-apps/credentialing-core';
import { CanAssignRow } from '../staff/pipeline/pipeline-data';
import {
    ApplicantCredentialFor,
    BuildNeedsYou,
    BuildRiskSignals,
    IsApplicationSpace,
    ResolveViewerBand,
    type NeedsYouItem,
    type RiskSignals,
    type SpaceViewerBand,
} from './credentialing-space.model';
import { ApplicationIDForSpace, type SpaceRootRow } from './application-space-tab.model';

/** The reads a bundle needs. Each returns null (or an empty list) when the caller may not read it. */
export interface CredentialingSpaceDataSource {
    ReadSpace(spaceID: string): Promise<SpaceRootRow | null>;
    /** The band of the viewer's active seat on the space, or null when the viewer holds none. */
    ReadSeatBand(spaceID: string): Promise<SpaceViewerBand | null>;
    RoleNames(): readonly string[];
    GetMySubjects(): Promise<MySubject[]>;
    GetDocumentLedger(subjectID: string, applicationID: string): Promise<DocumentLedger | null>;
    GetMyCredentials(subjectID: string): Promise<MyCredential[]>;
    GetReportResponseDueOn(applicationID: string): Promise<string | null>;
    GetApplicationDetail(applicationID: string): Promise<ApplicationDetail | null>;
    GetConditions(applicationID: string): Promise<DecisionConditionView[]>;
}

/** The applicant's view of the application (their own data only). */
export interface ApplicantSpaceData {
    Subject: MySubject;
    Application: MyApplication;
    Ledger: DocumentLedger | null;
    Credential: MyCredential | null;
    Conditions: ApplicantConditionView[];
    ReportResponseDueOn: string | null;
}

/** The staff view of the application (Team band only). */
export interface StaffSpaceData {
    Detail: ApplicationDetail;
    Conditions: DecisionConditionView[];
}

/** Everything Credentialing draws in a space, for one viewer. */
export interface CredentialingSpaceBundle {
    SpaceID: string;
    SpaceTypeCode: string;
    ApplicationID: string | null;
    ViewerBand: SpaceViewerBand;
    CanSeeTeamSide: boolean;
    IsApplicantContact: boolean;
    Status: ApplicationStatus | null;
    StageEnteredAt: string | null;
    ProgramName: string | null;
    VersionLabel: string | null;
    KindLabel: string | null;
    SubjectName: string | null;
    CanAssign: boolean;
    Applicant: ApplicantSpaceData | null;
    Staff: StaffSpaceData | null;
    NeedsYou: NeedsYouItem[];
    Risk: RiskSignals | null;
    LoadError: string | null;
}

/** A bundle with nothing in it: the safe default (Shared, nothing to show). */
export function EmptyCredentialingSpaceBundle(spaceID: string, spaceTypeCode: string, band: SpaceViewerBand = 'Shared'): CredentialingSpaceBundle {
    return {
        SpaceID: spaceID,
        SpaceTypeCode: spaceTypeCode,
        ApplicationID: null,
        ViewerBand: band,
        CanSeeTeamSide: band === 'Team',
        IsApplicantContact: false,
        Status: null,
        StageEnteredAt: null,
        ProgramName: null,
        VersionLabel: null,
        KindLabel: null,
        SubjectName: null,
        CanAssign: false,
        Applicant: null,
        Staff: null,
        NeedsYou: [],
        Risk: null,
        LoadError: null,
    };
}

function kindLabel(kind: string | undefined, isRenewal: boolean): string {
    if (isRenewal) {
        return 'Renewal';
    }
    return kind && kind.length > 0 ? kind : 'Initial';
}

async function loadApplicant(source: CredentialingSpaceDataSource, applicationID: string): Promise<ApplicantSpaceData | null> {
    const subjects = await source.GetMySubjects();
    for (const subject of subjects) {
        const application = subject.Applications.find((a) => UUIDsEqual(a.ApplicationID, applicationID));
        if (!application) {
            continue;
        }
        const owesReport = application.Status === 'Response to Report' || application.HasReleasedTeamReport === true;
        const [ledger, credentials, reportDue] = await Promise.all([
            source.GetDocumentLedger(subject.SubjectID, applicationID),
            source.GetMyCredentials(subject.SubjectID),
            owesReport ? source.GetReportResponseDueOn(applicationID) : Promise.resolve(null),
        ]);
        const credential = ApplicantCredentialFor(credentials, application);
        return {
            Subject: subject,
            Application: application,
            Ledger: ledger,
            Credential: credential,
            Conditions: credential?.Conditions ?? [],
            ReportResponseDueOn: reportDue,
        };
    }
    return null;
}

/**
 * Builds the bundle for the viewer: the band from the seat (or the roles), the applicant's own view when the viewer
 * is a contact of the subject, and the staff detail only for a Team viewer. A Shared viewer's bundle never holds staff
 * data, whatever the reads would allow.
 */
export async function LoadCredentialingSpaceBundle(
    source: CredentialingSpaceDataSource,
    spaceID: string,
    spaceTypeCode: string,
    now: Date,
): Promise<CredentialingSpaceBundle> {
    const [space, seatBand] = await Promise.all([source.ReadSpace(spaceID), source.ReadSeatBand(spaceID)]);
    const band = ResolveViewerBand(seatBand, source.RoleNames());
    const bundle = EmptyCredentialingSpaceBundle(spaceID, spaceTypeCode, band);
    const applicationID = space ? ApplicationIDForSpace(space) : null;
    bundle.ApplicationID = applicationID;
    if (!applicationID) {
        return bundle;
    }

    const errors: string[] = [];
    const applicant = IsApplicationSpace(spaceTypeCode)
        ? await loadApplicant(source, applicationID).catch((e: unknown) => {
              errors.push(e instanceof Error ? e.message : String(e));
              return null;
          })
        : null;
    if (applicant) {
        bundle.Applicant = applicant;
        bundle.IsApplicantContact = true;
        bundle.Status = applicant.Application.Status;
        bundle.ProgramName = applicant.Application.ProgramName;
        bundle.VersionLabel = applicant.Application.VersionLabel;
        bundle.KindLabel = kindLabel(applicant.Application.Kind, applicant.Application.IsRenewal);
        bundle.SubjectName = applicant.Subject.DisplayName;
        bundle.NeedsYou = BuildNeedsYou({
            Application: applicant.Application,
            Ledger: applicant.Ledger,
            Conditions: applicant.Conditions,
            ReportResponseDueOn: applicant.ReportResponseDueOn,
        });
    }

    if (band === 'Team') {
        try {
            const [detail, conditions] = await Promise.all([source.GetApplicationDetail(applicationID), source.GetConditions(applicationID)]);
            if (detail) {
                const app = detail.Application;
                bundle.Staff = { Detail: detail, Conditions: conditions };
                bundle.Status = app.Status;
                bundle.StageEnteredAt = app.StageEnteredAt;
                bundle.ProgramName = app.ProgramName;
                bundle.VersionLabel = app.VersionLabel;
                bundle.KindLabel = kindLabel(app.Kind, app.IsRenewal);
                bundle.SubjectName = app.SubjectName;
                bundle.CanAssign = CanAssignRow(app.Status);
                bundle.Risk = BuildRiskSignals(detail, conditions, now);
            }
        } catch (e: unknown) {
            errors.push(e instanceof Error ? e.message : String(e));
        }
    }
    bundle.LoadError = errors.length > 0 ? errors.join(' ') : null;
    return bundle;
}
