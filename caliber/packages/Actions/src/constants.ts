/** Names and fixed identities shared by the add-on's Actions, driver and metadata. */

/** The Credentialing entity a Caliber invite's subject is: the application being assessed. */
export const APPLICATIONS_ENTITY = 'MJ_BizApps_Credentialing: Applications';

/** The add-on's own entities (schema `__mj_BizAppsCredentialingCaliber`). */
export const INTERVIEW_STANDARD_ENTITY = 'Credentialing Caliber: Interview Standards';
export const INTERVIEW_INVITE_ENTITY = 'Credentialing Caliber: Interview Invites';
export const VISIT_INTERVIEW_INVITE_ENTITY = 'Credentialing Caliber: Visit Interview Invites';

/** Caliber's entities this add-on reads. */
export const CALIBER_INVITE_SCOPE_ENTITY = 'Caliber: Invite Scopes';
export const CALIBER_ASSESSMENT_ENTITY = 'Caliber: Assessments';
export const CALIBER_ASSESSMENT_SESSION_ENTITY = 'Caliber: Assessment Sessions';

/** Core MemberJunction rubric entities this add-on reads for site visit interview answers. */
export const RUBRIC_EVALUATION_ENTITY = 'MJ: Rubric Evaluations';
export const RUBRIC_EVALUATION_SCORE_ENTITY = 'MJ: Rubric Evaluation Scores';
export const RUBRIC_CRITERION_ENTITY = 'MJ: Rubric Criteria';
export const RUBRIC_SCALE_LEVEL_ENTITY = 'MJ: Rubric Scale Levels';

/** The add-on's Actions (their `DriverClass` equals their name). */
export const SEND_INTERVIEW_INVITE_ACTION = 'Credentialing Caliber: Send Interview Invite';
export const SEND_PRE_SUBMISSION_INVITES_ACTION = 'Credentialing Caliber: Send Pre-Submission Invites';
export const TURN_OFF_CANCELLED_VISIT_LINKS_ACTION = 'Credentialing Caliber: Turn Off Cancelled Visit Links';

/** The Credentialing and Caliber Actions this add-on calls. */
export const GET_HOOK_CONTEXT_ACTION = 'Credentialing: Get Hook Context';
export const RECORD_CHECK_RESULT_ACTION = 'Credentialing: Record Check Result';
export const MINT_WIDGET_INVITE_ACTION = 'Caliber: Mint Widget Invite';

/**
 * The add-on's service principal (`metadata/users`). It mints Caliber invites (it holds `Caliber Operator`),
 * writes `InterviewInvite` rows, and owns the scheduled job, so pre-submission invitations run as this user.
 */
export const SERVICE_USER_ID = 'BC14E836-589C-4434-AE6D-39885DF956B5';
export const SERVICE_USER_EMAIL = 'credentialing.caliber@memberjunction.local';

/** `AssessmentResult.Source` for a result recorded from a Caliber review. People read it, so it says what the assessment was. */
export const ASSESSMENT_SOURCE = 'Interview';

/** The gate summary the hook target records while the interview is outstanding. */
export const INVITATION_SENT_SUMMARY = 'Interview invitation sent.';
