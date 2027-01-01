/**
 * Pure view-model logic for the Applicant `My Applications` screen and subject picker.
 *
 * Separates URL/context resolution, empty-state copy, progress formatting, and action-label choice
 * from Angular templates so every rule is unit-tested without a DOM.
 */
import { UUIDsEqual } from '@memberjunction/global';
import type { ApplicantSiteVisitView, ApplicantVisitInterviewView, ApplicationStatus, DocumentLedger, MyApplication, MyCredential, MySubject } from '@mj-biz-apps/credentialing-core';
import { ApplicantCredentialFor, BuildNeedsYou, type NeedsYouItem } from '../../collaboration/credentialing-space.model';
import { SUBJECT_ID_PARAM, SUBJECT_NOT_AVAILABLE_MESSAGE, SubjectContext } from '../../shared/subject-context.service';

export const NO_SUBJECT_MESSAGE = "Your account is not linked to an applicant record. Ask the program's staff to invite you.";
export const NO_APPLICATIONS_MESSAGE = 'You have no applications yet.';
export const PICKER_HEADING = 'Choose who you are working for';
export const APPLICANT_NOT_AVAILABLE_MESSAGE = SUBJECT_NOT_AVAILABLE_MESSAGE;

/** Discriminated state of the My Applications view once subjects have loaded. */
export type ApplicantViewResolution =
    | { Kind: 'NotAvailable' }
    | { Kind: 'NoSubjects' }
    | { Kind: 'PickSubject'; Subjects: readonly MySubject[] }
    | { Kind: 'Applications'; Subject: MySubject; NeedsUrlSync: boolean; CanSwitch: boolean };

/**
 * The subject owning the application URL `params` name when they name no subject, or null. A person
 * can act for several subjects, and a link to an application carries only the application.
 */
export function SubjectOwningApplication(
    params: Readonly<Record<string, string | undefined>>,
    subjects: readonly MySubject[],
): MySubject | null {
    const applicationID = (params['applicationId'] ?? '').trim();
    if (applicationID.length === 0 || (params[SUBJECT_ID_PARAM] ?? '').trim().length > 0) {
        return null;
    }
    return subjects.find((s) => s.Applications.some((a) => UUIDsEqual(a.ApplicationID, applicationID))) ?? null;
}

/**
 * Resolves which state the Applicant area shows given URL `params`, the caller's `subjects`, and
 * any previously chosen `contextSubjectID` from {@link SubjectContext}. A subject the URL names wins,
 * then the owner of the application the URL names, then the earlier choice.
 */
export function ResolveApplicantView(
    params: Readonly<Record<string, string | undefined>>,
    subjects: readonly MySubject[],
    contextSubjectID: string | null,
): ApplicantViewResolution {
    if (SubjectContext.HasDeniedSubject(params, subjects)) {
        return { Kind: 'NotAvailable' };
    }
    if (subjects.length === 0) {
        return { Kind: 'NoSubjects' };
    }

    const urlRaw = (params[SUBJECT_ID_PARAM] ?? '').trim();
    const fromUrl = SubjectContext.FromUrl(params, subjects);
    if (fromUrl != null) {
        const subject = subjects.find((s) => UUIDsEqual(s.SubjectID, fromUrl))!;
        const needsUrlSync = urlRaw.length === 0 || !UUIDsEqual(urlRaw, subject.SubjectID);
        return {
            Kind: 'Applications',
            Subject: subject,
            NeedsUrlSync: needsUrlSync,
            CanSwitch: subjects.length > 1,
        };
    }

    const owner = SubjectOwningApplication(params, subjects);
    if (owner != null) {
        return { Kind: 'Applications', Subject: owner, NeedsUrlSync: true, CanSwitch: subjects.length > 1 };
    }

    if (contextSubjectID != null) {
        const fromContext = subjects.find((s) => UUIDsEqual(s.SubjectID, contextSubjectID));
        if (fromContext != null) {
            return {
                Kind: 'Applications',
                Subject: fromContext,
                NeedsUrlSync: true,
                CanSwitch: subjects.length > 1,
            };
        }
    }

    return { Kind: 'PickSubject', Subjects: subjects };
}

/** Button label for one application row: `Continue` while Draft, `View` once submitted or closed. */
export function FormatApplicationAction(status: ApplicationStatus): 'Continue' | 'View' {
    return status === 'Draft' ? 'Continue' : 'View';
}

/** Progress line for one application row. */
export function FormatApplicationProgress(app: Pick<MyApplication, 'ConfirmedCount' | 'StandardCount'>): string {
    return `${app.ConfirmedCount} of ${app.StandardCount} confirmed`;
}

const VISIT_DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
});

/** Non-cancelled site visits on an applicant's application, ordered by start time. */
export function VisibleSiteVisits(
    visits: readonly ApplicantSiteVisitView[] | undefined,
): ApplicantSiteVisitView[] {
    if (visits == null || visits.length === 0) {
        return [];
    }
    return [...visits]
        .filter((v) => v.Status !== 'Cancelled')
        .sort((a, b) => a.StartsAt.localeCompare(b.StartsAt));
}

/** Formats one applicant-facing site visit line (dates, format, status — never team names). */
export function FormatSiteVisitSummary(
    visit: Pick<ApplicantSiteVisitView, 'StartsAt' | 'EndsAt' | 'Format' | 'Status'>,
): string {
    const start = new Date(visit.StartsAt);
    const end = new Date(visit.EndsAt);
    const when =
        Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())
            ? `${visit.StartsAt} – ${visit.EndsAt}`
            : `${VISIT_DATE_TIME_FORMAT.format(start)} – ${VISIT_DATE_TIME_FORMAT.format(end)}`;
    return `Site visit (${visit.Status}): ${when} · ${visit.Format}`;
}

/** Formats the applicant-facing staff interviews summary line, or null when missing or empty. */
export function FormatVisitInterviewsSummary(
    interviews: readonly ApplicantVisitInterviewView[] | undefined,
): string | null {
    if (interviews == null || interviews.length === 0) {
        return null;
    }
    const parts = interviews.map((interview) => {
        const status =
            interview.Finished === true
                ? 'finished'
                : interview.Finished === false
                  ? 'not finished'
                  : 'status unavailable';
        return `${interview.PersonName} (${status})`;
    });
    return `Staff interviews: ${parts.join(', ')}`;
}

/**
 * The "needs you" list of each of a subject's applications, keyed by lower-cased application ID: standards and the
 * submission on a Draft, the information request, the team report response, required documents still missing (from
 * the subject's document ledgers) and open conditions (from the credential each decided application produced).
 */
export function NeedsYouBySubject(
    subject: Pick<MySubject, 'Applications'>,
    ledgers: readonly DocumentLedger[],
    credentials: readonly MyCredential[],
): Map<string, NeedsYouItem[]> {
    const out = new Map<string, NeedsYouItem[]>();
    for (const app of subject.Applications) {
        const ledger = ledgers.find((l) => UUIDsEqual(l.ApplicationID, app.ApplicationID)) ?? null;
        const credential = ApplicantCredentialFor(credentials, app);
        out.set(app.ApplicationID.toLowerCase(), BuildNeedsYou({ Application: app, Ledger: ledger, Conditions: credential?.Conditions ?? [] }));
    }
    return out;
}
