/**
 * The anonymity scan, shared by every check and by the isolation probe (review plan Task 21).
 *
 * Two parts:
 *
 * - {@link OPERATION_CALLERS} — for every key of `CredentialingOperation`, the roles that pass the
 *   operation's `Authorize` and the audiences that can have standing on its output. It is a
 *   `Record<CredentialingOperationKey, …>`, so an operation added to `OperationKeys.ts` without a row
 *   here does not compile; the isolation probe (`scripts/dev/probe-isolation.mjs`, P21) checks each row
 *   against the server's real answers, and `cred-review-isolation.10` scans the output of every
 *   operation an applicant, reviewer, committee member or signatory can call.
 * - {@link IdentityNeedles} and {@link LeaksIn} — the strings that must never reach an audience (a
 *   person's user ID, email and name) and the scan of an output for them (`ReviewerLabels.Scan`).
 *
 * Pure: no data access, no dependency beyond `@mj-biz-apps/credentialing-core`, so the probe imports
 * the compiled module directly.
 */
import {
    CREDENTIALING_ADMIN_ROLE,
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    ReviewerLabels,
    type CredentialingOperationKey,
} from '@mj-biz-apps/credentialing-core';

/** Who an operation's output is for. `Admin` sets up organizations; the other five are `ReviewAccess`'s standings. */
export type OperationAudience = 'Admin' | 'Staff' | 'Applicant' | 'Reviewer' | 'Committee' | 'Signatory';

/** The audiences outside the accrediting organization's staff, whose outputs the anonymity scan covers. */
export const EXTERNAL_AUDIENCES: readonly OperationAudience[] = ['Applicant', 'Reviewer', 'Committee', 'Signatory'];

/** A role an operation's `Authorize` admits. */
export type OperationRole =
    | typeof CREDENTIALING_ADMIN_ROLE
    | typeof CREDENTIALING_STAFF_ROLE
    | typeof CREDENTIALING_APPLICANT_ROLE
    | typeof CREDENTIALING_REVIEWER_ROLE;

/** Who may call an operation. */
export interface OperationCallers {
    /**
     * The roles `Authorize` admits (anyone else is answered `FORBIDDEN`), or `Any` when every signed-in
     * user passes `Authorize` and the body decides standing (`ReviewAccess`), refusing everyone without
     * it exactly as a random ID.
     */
    Roles: 'Any' | readonly OperationRole[];
    /** The audiences that can have standing on the operation's output. */
    Audiences: readonly OperationAudience[];
}

const STAFF: OperationCallers = { Roles: [CREDENTIALING_STAFF_ROLE], Audiences: ['Staff'] };
const APPLICANT: OperationCallers = { Roles: [CREDENTIALING_APPLICANT_ROLE], Audiences: ['Applicant'] };
const APPLICANT_OR_STAFF: OperationCallers = { Roles: [CREDENTIALING_APPLICANT_ROLE, CREDENTIALING_STAFF_ROLE], Audiences: ['Applicant', 'Staff'] };
const REVIEWER: OperationCallers = { Roles: [CREDENTIALING_REVIEWER_ROLE], Audiences: ['Reviewer'] };
const REVIEW_READERS: OperationCallers = { Roles: 'Any', Audiences: ['Reviewer', 'Staff', 'Committee', 'Signatory'] };

/**
 * Every operation, with the roles its server `Authorize` admits and the audiences its body serves
 * (`packages/CoreEntitiesServer/src/operations/*ServerOperation.ts`). Keyed by operation key, so the
 * table is complete by construction.
 */
export const OPERATION_CALLERS: Readonly<Record<CredentialingOperationKey, OperationCallers>> = {
    [CredentialingOperation.CreateProgram]: STAFF,
    [CredentialingOperation.SaveProgramOutcomes]: STAFF,
    [CredentialingOperation.CloneVersionToDraft]: STAFF,
    [CredentialingOperation.ReorderVersionTree]: STAFF,
    [CredentialingOperation.SaveStagePlan]: STAFF,
    [CredentialingOperation.SaveHook]: STAFF,
    [CredentialingOperation.DeleteHook]: STAFF,
    [CredentialingOperation.ListHookTargets]: STAFF,
    [CredentialingOperation.RunStageHooks]: STAFF,
    [CredentialingOperation.EndHookRun]: STAFF,
    [CredentialingOperation.OverrideCheck]: STAFF,
    [CredentialingOperation.CompleteStaffTask]: STAFF,
    [CredentialingOperation.CreateOrganization]: { Roles: [CREDENTIALING_ADMIN_ROLE], Audiences: ['Admin'] },
    [CredentialingOperation.CreateCommittee]: STAFF,
    [CredentialingOperation.InviteApplicant]: STAFF,
    [CredentialingOperation.ReissueInvitation]: STAFF,
    [CredentialingOperation.GetMySubjects]: APPLICANT,
    [CredentialingOperation.GetApplicationWorkspace]: APPLICANT_OR_STAFF,
    [CredentialingOperation.SaveResponse]: APPLICANT_OR_STAFF,
    [CredentialingOperation.ConfirmResponse]: APPLICANT_OR_STAFF,
    [CredentialingOperation.ReopenResponse]: STAFF,
    [CredentialingOperation.WithdrawApplication]: APPLICANT_OR_STAFF,
    [CredentialingOperation.AttestInLieu]: APPLICANT,
    [CredentialingOperation.ConfirmDocumentCurrent]: APPLICANT,
    [CredentialingOperation.GetDocumentLibrary]: APPLICANT_OR_STAFF,
    [CredentialingOperation.RequeueReading]: APPLICANT_OR_STAFF,
    [CredentialingOperation.SaveResponseSources]: STAFF,
    [CredentialingOperation.RefreshPrefills]: APPLICANT_OR_STAFF,
    [CredentialingOperation.GetSubmissionGate]: APPLICANT_OR_STAFF,
    [CredentialingOperation.SubmitApplication]: APPLICANT_OR_STAFF,
    [CredentialingOperation.InviteReviewer]: STAFF,
    [CredentialingOperation.SetCommitteeMember]: STAFF,
    [CredentialingOperation.SetSignatory]: STAFF,
    [CredentialingOperation.SendReviewLink]: STAFF,
    [CredentialingOperation.GetPeople]: STAFF,
    [CredentialingOperation.GetCommittees]: STAFF,
    [CredentialingOperation.AdvanceApplication]: STAFF,
    [CredentialingOperation.RequestInformation]: STAFF,
    [CredentialingOperation.ResumeReview]: STAFF,
    [CredentialingOperation.CloseApplication]: STAFF,
    [CredentialingOperation.GetPipeline]: STAFF,
    [CredentialingOperation.GetApplicationDetail]: STAFF,
    [CredentialingOperation.AssignReviewer]: STAFF,
    [CredentialingOperation.WithdrawAssignment]: STAFF,
    [CredentialingOperation.CreateReviewTeam]: STAFF,
    [CredentialingOperation.SetAssignmentRole]: STAFF,
    [CredentialingOperation.DissolveReviewTeam]: STAFF,
    [CredentialingOperation.ScheduleSiteVisit]: STAFF,
    [CredentialingOperation.UpdateSiteVisit]: STAFF,
    [CredentialingOperation.CompleteSiteVisit]: STAFF,
    [CredentialingOperation.CancelSiteVisit]: STAFF,
    [CredentialingOperation.RequestVisitInterviews]: STAFF,
    [CredentialingOperation.ResendVisitInterview]: STAFF,
    [CredentialingOperation.CancelVisitInterview]: STAFF,
    [CredentialingOperation.MarkVisitInterviewRead]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer'] },
    [CredentialingOperation.GetVisitInterviews]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer'] },
    [CredentialingOperation.ScheduleOralBoardSession]: STAFF,
    [CredentialingOperation.UpdateOralBoardSession]: STAFF,
    [CredentialingOperation.CancelOralBoardSession]: STAFF,
    [CredentialingOperation.ReleaseTeamReport]: STAFF,
    [CredentialingOperation.GetMyAssignments]: REVIEWER,
    [CredentialingOperation.AttestNoConflict]: REVIEWER,
    [CredentialingOperation.CompleteAssignment]: REVIEWER,
    [CredentialingOperation.SaveTeamReport]: REVIEWER,
    [CredentialingOperation.SubmitTeamReport]: REVIEWER,
    [CredentialingOperation.GetTeamReport]: { Roles: 'Any', Audiences: ['Staff', 'Applicant', 'Reviewer'] },
    [CredentialingOperation.SubmitReportResponse]: APPLICANT,
    [CredentialingOperation.GetReviewWorkspace]: REVIEW_READERS,
    [CredentialingOperation.PostObservation]: { Roles: 'Any', Audiences: ['Reviewer', 'Staff'] },
    [CredentialingOperation.ResolveObservation]: { Roles: 'Any', Audiences: ['Reviewer', 'Staff'] },
    [CredentialingOperation.ReactToObservation]: { Roles: 'Any', Audiences: ['Reviewer'] },
    [CredentialingOperation.GetComparableAnswers]: REVIEW_READERS,
    [CredentialingOperation.RequestReviewRun]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer'] },
    [CredentialingOperation.GetProvenance]: REVIEW_READERS,
    [CredentialingOperation.ListBindableQueries]: STAFF,
    [CredentialingOperation.GetBindings]: STAFF,
    [CredentialingOperation.SaveBinding]: STAFF,
    [CredentialingOperation.SetBindingStatus]: STAFF,
    [CredentialingOperation.ReorderBindings]: STAFF,
    [CredentialingOperation.DryRunBinding]: STAFF,
    [CredentialingOperation.GetConversation]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer', 'Committee', 'Signatory', 'Applicant'] },
    [CredentialingOperation.PostMessage]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer', 'Committee', 'Applicant'] },
    [CredentialingOperation.GetReleaseQueue]: STAFF,
    [CredentialingOperation.DecideRelease]: STAFF,
    [CredentialingOperation.GetDocket]: { Roles: 'Any', Audiences: ['Committee', 'Signatory'] },
    [CredentialingOperation.GetDocketSummary]: { Roles: 'Any', Audiences: ['Committee', 'Signatory'] },
    [CredentialingOperation.RaiseObjection]: { Roles: 'Any', Audiences: ['Committee'] },
    [CredentialingOperation.ResolveObjection]: STAFF,
    [CredentialingOperation.GetDecision]: STAFF,
    [CredentialingOperation.SaveDecision]: STAFF,
    [CredentialingOperation.GetScopeCandidates]: STAFF,
    [CredentialingOperation.SaveDecisionScope]: STAFF,
    [CredentialingOperation.SaveRecommendations]: STAFF,
    [CredentialingOperation.SaveConditions]: STAFF,
    [CredentialingOperation.WaiveCondition]: STAFF,
    [CredentialingOperation.GetConditions]: STAFF,
    [CredentialingOperation.ComposeLetter]: STAFF,
    [CredentialingOperation.SendToExecutive]: STAFF,
    [CredentialingOperation.ReturnDecision]: STAFF,
    [CredentialingOperation.GetDecisions]: STAFF,
    [CredentialingOperation.GetOrganizationTemplates]: STAFF,
    [CredentialingOperation.SaveOrganizationTemplate]: STAFF,
    [CredentialingOperation.SignDecision]: { Roles: 'Any', Audiences: ['Signatory'] },
    [CredentialingOperation.RecordDecision]: STAFF,
    [CredentialingOperation.ReturnToStaff]: { Roles: 'Any', Audiences: ['Signatory'] },
    [CredentialingOperation.ChangeCredentialStatus]: STAFF,
    [CredentialingOperation.ChangeCredentialStanding]: STAFF,
    [CredentialingOperation.RecordExternalCredential]: STAFF,
    [CredentialingOperation.GetMyCredentials]: APPLICANT,
    [CredentialingOperation.GetCredentials]: STAFF,
    [CredentialingOperation.GetTrust]: STAFF,
    [CredentialingOperation.ChangeEvaluationMode]: STAFF,
    [CredentialingOperation.StartEvaluation]: STAFF,
    [CredentialingOperation.GetEvaluation]: STAFF,
    [CredentialingOperation.ProposeFromHandbook]: STAFF,
    [CredentialingOperation.ApplyHandbookProposal]: STAFF,
    [CredentialingOperation.GetStandardUsage]: STAFF,
    [CredentialingOperation.GetRecordHistory]: { Roles: 'Any', Audiences: ['Staff', 'Committee', 'Signatory'] },
    [CredentialingOperation.GetDashboard]: STAFF,
    [CredentialingOperation.GetTeamSpaces]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer', 'Applicant'] },
    [CredentialingOperation.StartFollowUpApplication]: STAFF,
    [CredentialingOperation.ResolveFollowUp]: STAFF,
    [CredentialingOperation.GetDecisionModes]: STAFF,
    [CredentialingOperation.GetPanelRoster]: STAFF,
    [CredentialingOperation.RecordAssessmentResult]: STAFF,
    [CredentialingOperation.SubmitOralBoardScore]: REVIEWER,
    [CredentialingOperation.StartAssessment]: APPLICANT,
    [CredentialingOperation.ClosePanelVote]: STAFF,
    [CredentialingOperation.CloseOralBoard]: { Roles: [CREDENTIALING_STAFF_ROLE, CREDENTIALING_REVIEWER_ROLE], Audiences: ['Staff', 'Reviewer'] },
    [CredentialingOperation.AcknowledgeNotification]: { Roles: 'Any', Audiences: ['Staff', 'Reviewer', 'Committee', 'Applicant', 'Signatory'] },
};

/** Every operation key, from `CredentialingOperation` (not from the table), so a missing row is visible at run time too. */
export function AllOperationKeys(): CredentialingOperationKey[] {
    return Object.values(CredentialingOperation);
}

/** The operations whose output `audience` can have standing on. */
export function OperationsServing(audience: OperationAudience): CredentialingOperationKey[] {
    return AllOperationKeys().filter((key) => OPERATION_CALLERS[key].Audiences.includes(audience));
}

/** Whether a user holding `roles` passes the `Authorize` of `key`. */
export function PassesAuthorize(key: CredentialingOperationKey, roles: readonly string[]): boolean {
    const gate = OPERATION_CALLERS[key].Roles;
    if (gate === 'Any') {
        return true;
    }
    const held = new Set(roles.map((r) => r.trim().toLowerCase()));
    return gate.some((role) => held.has(role.toLowerCase()));
}

/** A person whose identity must not reach an audience. */
export interface Identity {
    ID: string;
    Email: string;
    Name?: string | null;
    FirstName?: string | null;
    LastName?: string | null;
}

/**
 * Words an output may carry that happen to be part of a person's name: the role labels every audience
 * is shown instead of a person, and the guest first name a magic-link account is created with.
 */
const LABEL_WORDS: ReadonlySet<string> = new Set(['staff', 'reviewer', 'committee', 'assistant', 'applicant', 'signatory', 'you', 'guest', 'system']);

/**
 * The strings that identify `people`: user ID, email, the user's name and full name. A name that is
 * only a role label (or shorter than four characters) is left out, as it would match every label.
 */
export function IdentityNeedles(...people: readonly Identity[]): string[] {
    const needles = new Set<string>();
    const add = (value: string | null | undefined): void => {
        const trimmed = value?.trim() ?? '';
        if (trimmed.length < 4 || LABEL_WORDS.has(trimmed.toLowerCase())) {
            return;
        }
        needles.add(trimmed);
    };
    for (const person of people) {
        add(person.ID);
        add(person.Email);
        add(person.Name);
        const full = [person.FirstName, person.LastName].map((p) => p?.trim() ?? '').filter((p) => p.length > 0).join(' ');
        add(full);
        if (person.LastName != null && person.LastName.trim().length >= 6 && !LABEL_WORDS.has(person.LastName.trim().toLowerCase())) {
            add(person.LastName);
        }
    }
    return [...needles];
}

/** Anything an operation, route or read can hand an audience: an output object, a refusal sentence, nothing. */
export type ScannedOutput = object | string | number | boolean | null | undefined;

/** Every place in `output` that carries one of `needles` (case-insensitive), as `path: text`. */
export function LeaksIn(output: ScannedOutput, needles: readonly string[]): string[] {
    return ReviewerLabels.Scan(output, needles);
}

/** Throws, naming every leak, when `output` carries one of `needles`. */
export function AssertNoLeaks(output: ScannedOutput, needles: readonly string[], what: string): void {
    const leaks = LeaksIn(output, needles);
    if (leaks.length > 0) {
        throw new Error(`${what} leaks ${leaks.length} identifying or internal string(s): ${leaks.slice(0, 5).join('; ')}`);
    }
}
