/**
 * Stable keys of the credentialing remote operations — the registry key of each operation class and
 * the token sent on the wire. A key never changes once shipped: a browser bundle built against it
 * calls the server by it.
 *
 * Every write that spans more than one record is one of these operations. The browser cannot hold a
 * database transaction, so it asks the server to run the whole unit of work in one.
 */
export const CredentialingOperation = {
    CreateProgram: 'Credentialing.CreateProgram',
    SaveProgramOutcomes: 'Credentialing.SaveProgramOutcomes',
    CloneVersionToDraft: 'Credentialing.CloneVersionToDraft',
    ReorderVersionTree: 'Credentialing.ReorderVersionTree',
    SaveStagePlan: 'Credentialing.SaveStagePlan',
    GetDecisionModes: 'Credentialing.GetDecisionModes',
    GetPanelRoster: 'Credentialing.GetPanelRoster',
    SaveHook: 'Credentialing.SaveHook',
    DeleteHook: 'Credentialing.DeleteHook',
    ListHookTargets: 'Credentialing.ListHookTargets',
    RunStageHooks: 'Credentialing.RunStageHooks',
    EndHookRun: 'Credentialing.EndHookRun',
    OverrideCheck: 'Credentialing.OverrideCheck',
    CompleteStaffTask: 'Credentialing.CompleteStaffTask',
    CreateOrganization: 'Credentialing.CreateOrganization',
    CreateCommittee: 'Credentialing.CreateCommittee',
    InviteApplicant: 'Credentialing.InviteApplicant',
    ReissueInvitation: 'Credentialing.ReissueInvitation',
    GetMySubjects: 'Credentialing.GetMySubjects',
    GetApplicationWorkspace: 'Credentialing.GetApplicationWorkspace',
    SaveResponse: 'Credentialing.SaveResponse',
    ConfirmResponse: 'Credentialing.ConfirmResponse',
    ReopenResponse: 'Credentialing.ReopenResponse',
    WithdrawApplication: 'Credentialing.WithdrawApplication',
    AttestInLieu: 'Credentialing.AttestInLieu',
    ConfirmDocumentCurrent: 'Credentialing.ConfirmDocumentCurrent',
    GetDocumentLibrary: 'Credentialing.GetDocumentLibrary',
    RequeueReading: 'Credentialing.RequeueReading',
    SaveResponseSources: 'Credentialing.SaveResponseSources',
    RefreshPrefills: 'Credentialing.RefreshPrefills',
    GetSubmissionGate: 'Credentialing.GetSubmissionGate',
    SubmitApplication: 'Credentialing.SubmitApplication',
    InviteReviewer: 'Credentialing.InviteReviewer',
    SetCommitteeMember: 'Credentialing.SetCommitteeMember',
    SetSignatory: 'Credentialing.SetSignatory',
    SendReviewLink: 'Credentialing.SendReviewLink',
    GetPeople: 'Credentialing.GetPeople',
    GetCommittees: 'Credentialing.GetCommittees',
    AdvanceApplication: 'Credentialing.AdvanceApplication',
    RequestInformation: 'Credentialing.RequestInformation',
    ResumeReview: 'Credentialing.ResumeReview',
    CloseApplication: 'Credentialing.CloseApplication',
    GetPipeline: 'Credentialing.GetPipeline',
    GetApplicationDetail: 'Credentialing.GetApplicationDetail',
    AssignReviewer: 'Credentialing.AssignReviewer',
    WithdrawAssignment: 'Credentialing.WithdrawAssignment',
    CreateReviewTeam: 'Credentialing.CreateReviewTeam',
    SetAssignmentRole: 'Credentialing.SetAssignmentRole',
    DissolveReviewTeam: 'Credentialing.DissolveReviewTeam',
    ScheduleSiteVisit: 'Credentialing.ScheduleSiteVisit',
    UpdateSiteVisit: 'Credentialing.UpdateSiteVisit',
    CompleteSiteVisit: 'Credentialing.CompleteSiteVisit',
    CancelSiteVisit: 'Credentialing.CancelSiteVisit',
    RequestVisitInterviews: 'Credentialing.RequestVisitInterviews',
    ResendVisitInterview: 'Credentialing.ResendVisitInterview',
    CancelVisitInterview: 'Credentialing.CancelVisitInterview',
    MarkVisitInterviewRead: 'Credentialing.MarkVisitInterviewRead',
    GetVisitInterviews: 'Credentialing.GetVisitInterviews',
    ScheduleOralBoardSession: 'Credentialing.ScheduleOralBoardSession',
    UpdateOralBoardSession: 'Credentialing.UpdateOralBoardSession',
    CancelOralBoardSession: 'Credentialing.CancelOralBoardSession',
    SaveTeamReport: 'Credentialing.SaveTeamReport',
    SubmitTeamReport: 'Credentialing.SubmitTeamReport',
    ReleaseTeamReport: 'Credentialing.ReleaseTeamReport',
    GetTeamReport: 'Credentialing.GetTeamReport',
    SubmitReportResponse: 'Credentialing.SubmitReportResponse',
    GetMyAssignments: 'Credentialing.GetMyAssignments',
    AttestNoConflict: 'Credentialing.AttestNoConflict',
    CompleteAssignment: 'Credentialing.CompleteAssignment',
    GetReviewWorkspace: 'Credentialing.GetReviewWorkspace',
    PostObservation: 'Credentialing.PostObservation',
    ResolveObservation: 'Credentialing.ResolveObservation',
    ReactToObservation: 'Credentialing.ReactToObservation',
    GetComparableAnswers: 'Credentialing.GetComparableAnswers',
    RequestReviewRun: 'Credentialing.RequestReviewRun',
    GetProvenance: 'Credentialing.GetProvenance',
    ListBindableQueries: 'Credentialing.ListBindableQueries',
    GetBindings: 'Credentialing.GetBindings',
    SaveBinding: 'Credentialing.SaveBinding',
    SetBindingStatus: 'Credentialing.SetBindingStatus',
    ReorderBindings: 'Credentialing.ReorderBindings',
    DryRunBinding: 'Credentialing.DryRunBinding',
    GetConversation: 'Credentialing.GetConversation',
    PostMessage: 'Credentialing.PostMessage',
    GetReleaseQueue: 'Credentialing.GetReleaseQueue',
    DecideRelease: 'Credentialing.DecideRelease',
    GetDocket: 'Credentialing.GetDocket',
    GetDocketSummary: 'Credentialing.GetDocketSummary',
    RaiseObjection: 'Credentialing.RaiseObjection',
    ResolveObjection: 'Credentialing.ResolveObjection',
    GetDecision: 'Credentialing.GetDecision',
    SaveDecision: 'Credentialing.SaveDecision',
    GetScopeCandidates: 'Credentialing.GetScopeCandidates',
    SaveDecisionScope: 'Credentialing.SaveDecisionScope',
    SaveRecommendations: 'Credentialing.SaveRecommendations',
    SaveConditions: 'Credentialing.SaveConditions',
    WaiveCondition: 'Credentialing.WaiveCondition',
    GetConditions: 'Credentialing.GetConditions',
    ComposeLetter: 'Credentialing.ComposeLetter',
    SendToExecutive: 'Credentialing.SendToExecutive',
    ReturnDecision: 'Credentialing.ReturnDecision',
    GetDecisions: 'Credentialing.GetDecisions',
    GetOrganizationTemplates: 'Credentialing.GetOrganizationTemplates',
    SaveOrganizationTemplate: 'Credentialing.SaveOrganizationTemplate',
    SignDecision: 'Credentialing.SignDecision',
    RecordDecision: 'Credentialing.RecordDecision',
    ReturnToStaff: 'Credentialing.ReturnToStaff',
    ChangeCredentialStatus: 'Credentialing.ChangeCredentialStatus',
    ChangeCredentialStanding: 'Credentialing.ChangeCredentialStanding',
    RecordExternalCredential: 'Credentialing.RecordExternalCredential',
    GetMyCredentials: 'Credentialing.GetMyCredentials',
    GetCredentials: 'Credentialing.GetCredentials',
    GetTrust: 'Credentialing.GetTrust',
    ChangeEvaluationMode: 'Credentialing.ChangeEvaluationMode',
    StartEvaluation: 'Credentialing.StartEvaluation',
    GetEvaluation: 'Credentialing.GetEvaluation',
    ProposeFromHandbook: 'Credentialing.ProposeFromHandbook',
    ApplyHandbookProposal: 'Credentialing.ApplyHandbookProposal',
    GetStandardUsage: 'Credentialing.GetStandardUsage',
    GetRecordHistory: 'Credentialing.GetRecordHistory',
    GetDashboard: 'Credentialing.GetDashboard',
    GetTeamSpaces: 'Credentialing.GetTeamSpaces',
    StartFollowUpApplication: 'Credentialing.StartFollowUpApplication',
    ResolveFollowUp: 'Credentialing.ResolveFollowUp',
    RecordAssessmentResult: 'Credentialing.RecordAssessmentResult',
    StartAssessment: 'Credentialing.StartAssessment',
    SubmitOralBoardScore: 'Credentialing.SubmitOralBoardScore',
    CloseOralBoard: 'Credentialing.CloseOralBoard',
    ClosePanelVote: 'Credentialing.ClosePanelVote',
    AcknowledgeNotification: 'Credentialing.AcknowledgeNotification',
} as const;

/** One of the {@link CredentialingOperation} keys. */
export type CredentialingOperationKey = (typeof CredentialingOperation)[keyof typeof CredentialingOperation];

/** `ResultCode` of an operation refused by a rule; `ErrorMessage` carries the rule's sentence. */
export const OPERATION_REFUSED = 'REFUSED';

/** The role an operation that changes programs requires of its caller. */
export const CREDENTIALING_STAFF_ROLE = 'Credentialing Staff';

/** The external role of a subject's contact. */
export const CREDENTIALING_APPLICANT_ROLE = 'Credentialing Applicant';

/** The external role of a peer reviewer. */
export const CREDENTIALING_REVIEWER_ROLE = 'Credentialing Reviewer';

/** The external role of a committee member. */
export const CREDENTIALING_COMMITTEE_ROLE = 'Credentialing Committee';

/** The platform's restricted baseline role for magic-link accounts. */
export const MAGIC_LINK_BASELINE_ROLE = 'Magic Link Baseline';

/** The role organization setup requires of its caller. */
export const CREDENTIALING_ADMIN_ROLE = 'Credentialing Admin';

/** The narrow automation role held only by the credentialing hook automation principal. */
export const CREDENTIALING_AUTOMATION_ROLE = 'Credentialing Automation';

/** Email of the narrow automation user that executes credentialing stage/lifecycle hooks. */
export const CREDENTIALING_AUTOMATION_USER_EMAIL = 'credentialing.automation@memberjunction.local';

/** Narrow role granted to the Forms automation runner for anonymous intake hand-off. */
export const FORMS_AUTOMATION_RUNNER_ROLE = 'Forms Automation Runner';

/** Email of the Forms automation service user that invokes `Credentialing: Create Application From Intake`. */
export const FORMS_AUTOMATION_USER_EMAIL = 'forms-automation@localhost.invalid';

/** Shown when issuing the magic-link invite throws after committing the application. */
export const INVITATION_FAILED_NOTE = 'The applicant was added, but the invitation link could not be created. Use Send a new link.';

/** Fixed final sentence of `Explanation.How` on every AI-assisted standard response. */
export const APPLICANT_RESPONSIBILITY_SENTENCE = 'You are responsible for this answer once you confirm it.';

/** Refusal when a non-applicant tries to confirm an answer. */
export const ONLY_APPLICANT_CONFIRM_REASON = 'Only the applicant can confirm an answer.';

/** Refusal when a non-applicant tries to save an applicant's answer. */
export const ONLY_APPLICANT_EDIT_REASON = 'Only the applicant can edit an answer.';

/** Refusal when an invalid self-assessment value is supplied. */
export const INVALID_SELF_ASSESSMENT_REASON = 'Choose Met, Partially met or Not met.';

/** Refusal when attestation in lieu is asked for a requirement that does not allow restricted material. */
export const DOCUMENT_MUST_BE_UPLOADED_REASON = 'This document must be uploaded.';

/** Refusal when an attestation in lieu is sent with no statement. */
export const ATTESTATION_STATEMENT_REQUIRED_REASON = 'Write what you are attesting to.';

/** Refusal when "Still current" is asked for a document that a newer upload replaced. */
export const DOCUMENT_REPLACED_REASON = 'This document was replaced by a newer upload.';

/** Refusal when "Read again" is asked for a document the assistant has read, or cannot read. */
export const READING_NOT_REQUEUEABLE_REASON = 'Only a document the assistant could not read can be read again.';

/** Refusal when a non-applicant tries to submit an application. */
export const ONLY_APPLICANT_SUBMIT_REASON = 'Only the applicant can submit an application.';

/** Staff-facing note recorded when post-submission dispatch stops after MaxAttempts failures. */
export const SUBMISSION_DISPATCH_GAVE_UP_NOTE = 'Follow-up work for this submission could not be started. Tell your administrator.';

/** Shown when a reviewer, committee member or signatory already holds an internal account. */
export const INTERNAL_SIGN_IN_NOTE = 'This person signs in with their usual account.';

/** Shown when issuing a review magic-link invitation throws after committing the person's record. */
export const REVIEW_INVITATION_FAILED_NOTE = 'This person was added, but the invitation link could not be created. Use Send a new link.';

/** Prompt shown before a reviewer attests to having no conflict of interest with the applicant (FR-9.2). */
export const CONFLICT_ATTESTATION_PROMPT = 'Confirm you have no connection to this applicant before you begin.';

/** Empty-state message shown when a reviewer has no active assignments (FR-9.1). */
export const NO_REVIEW_ASSIGNMENTS_MESSAGE = 'You have no review assignments.';

/** Empty-state message shown when a user has no review standing on an application (FR-9.8). */
export const NO_REVIEW_STANDING_MESSAGE = 'You have no assignment on this application.';

/** Confirmation message shown after recording a reaction on an AI finding (FR-9.4). */
export const REACTION_CALIBRATION_CONFIRMATION = 'Recorded. Your judgment calibrates automation for this standard.';

/** Note shown on the comparable answers strip when one or more comparable answers exist (Decision 8). */
export const COMPARABLE_ANSWERS_NOTE = 'Most recent confirmed answers from other applicants.';

/** Note shown on the comparable answers strip when no comparable answers exist (Decision 8). */
export const NO_COMPARABLE_ANSWERS_NOTE = 'No other applicant has a confirmed answer to this standard yet.';

/** Workspace line while the AI review of the application (or of the section) has not finished (plan Task 8). */
export const AI_REVIEW_NOT_FINISHED_MESSAGE = 'The AI review has not finished yet.';

/** Workspace line when the latest AI review could not run or failed, with the run's note (plan Task 8). */
export function AiReviewCouldNotRunMessage(note: string): string {
    return `The AI review could not run: ${note}`;
}

/** The note of a run that refused findings whose quoted evidence was not in the applicant's documents (FR-8.12). */
export function RefusedFindingsNote(count: number): string {
    return `${count} findings were not stored because their quoted evidence was not in the applicant's documents.`;
}

/** The note of a run that read only the first `cap` standards of its scope. */
export function StandardsCapNote(cap: number, total: number): string {
    return `Only the first ${cap} of ${total} standards were reviewed in this run.`;
}

/** The note of a run on an application that is not in review: it wrote nothing. */
export const RUN_APPLICATION_NOT_IN_REVIEW_NOTE = 'The application is not in review, so the AI review wrote nothing.';

/** The note of a run that failed in a way the queue retries. */
export const RUN_FAILED_RETRY_NOTE = 'The AI review could not finish. It will try again.';

/** The note of a run that stopped on its last attempt. */
export const RUN_FAILED_FINAL_NOTE = 'The AI review stopped before it finished and was not tried again.';

/** Refusal when a review run is asked for on an application that is not in review. */
export const REVIEW_RUN_NOT_IN_REVIEW_REASON = 'An AI review can run only on a submitted application that is in review.';

/** Refusal when a run kind is asked for that this release does not run yet. */
export const REVIEW_RUN_KIND_NOT_AVAILABLE_REASON = 'This kind of AI run is not available.';

/** Refusal when an evaluation is asked for on a program with no historical application carrying human commentary (FR-15.6). */
export const NO_HISTORICAL_REVIEW_REASON = 'There is no historical review to compare against for this program.';

/** Refusal when an evaluation is asked for while another evaluation of the same program is still running. */
export const EVALUATION_ALREADY_RUNNING_REASON = 'An evaluation of this program is already running.';

/** Refusal when an evaluation is asked for on a server where the AI reviewer or the replay judge is not set up. */
export const EVALUATION_NOT_SET_UP_REASON = 'The AI reviewer or the replay judge is not set up on this server, so an evaluation cannot start.';

/** What every evaluation result says about itself (FR-15.6): agreement with past reviewers, never accuracy. */
export const REPLAY_AGREEMENT_SENTENCE =
    'This shows how often the assistant raised the issues past reviewers raised on historical applications. It measures agreement with past reviewers, not accuracy.';

/** The note of an evaluation none of whose historical applications could be replayed. */
export function EvaluationAllRunsFailedNote(total: number): string {
    return total === 1 ? 'The historical application could not be replayed.' : `None of the ${total} historical applications could be replayed.`;
}

/** The note of an evaluation some of whose historical applications could not be replayed (they are left out of the floors). */
export function EvaluationSomeRunsFailedNote(failed: number, total: number): string {
    return `${failed} of ${total} historical applications could not be replayed and are not counted.`;
}

/** The agent name every Standards Reviewer row carries. */
export const STANDARDS_REVIEWER_AGENT = 'Standards Reviewer';

/** The agent name every Response Verifier discrepancy row carries. */
export const RESPONSE_VERIFIER_AGENT = 'Response Verifier';

/** The note on a `Verify` run whose equivalence judge could not run for one or more answers. */
export function VerifyCouldNotJudgeNote(count: number, reason: string | null): string {
    const noun = count === 1 ? 'answer' : 'answers';
    const detail = reason != null && reason.trim().length > 0 ? `: ${reason.trim()}` : '.';
    return `${count} ${noun} could not be judged because the equivalence assistant could not run${detail}`;
}

/** Refusal when a handbook upload has no selectable text layer (a scan or image). */
/** The refusal given for an accrediting organization named like another one (the name is unique). */
export function OrganizationNameTakenReason(name: string): string {
    return `An accrediting organization named "${name.trim()}" already exists.`;
}

/** The refusal given for a second membership of the same person in the same accrediting organization. */
export const ALREADY_MEMBER_REASON = 'This person is already a member of this organization.';

export const HANDBOOK_SELECTABLE_TEXT_REASON = 'Upload a handbook with selectable text.';
