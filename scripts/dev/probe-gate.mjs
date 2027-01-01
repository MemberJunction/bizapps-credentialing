/**
 * The isolation gate's lifecycle (review plan Task 21, probe P23): one application carried from
 * invitation to an issued credential through the product's own operations, as the right people — every
 * one of them a scratch account the probe invites through the product (applicant, two reviewers, a
 * committee member), plus staff-a and signatory-a acting in their organization roles (neither gains a
 * contact, assignment or committee seat on it). Unmistakable marker strings are seeded in every row of
 * the internal lane; at every stage everything the applicant can reach is collected for the scan.
 *
 * The one step the product cannot take on the day — the committee's passive window passing (at least
 * one day, `VersionSettingsRules`) — is the world's: the world closes the window of every `Sample Gate
 * Program` application at `Committee` when it loads (`review-world.ts`, `closeGateWindows`), and the
 * probe runs that load (`CRD-15 - Applicant world`) at that point. No development-only operation exists.
 *
 * Imported by `probe-isolation.mjs`; every function takes the probe's shared context.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { MJAPI_BASE_URL, OpenInvitationSession, REPOSITORY_ROOT } from './mint-persona-link.mjs';

/** The world's gate program and committee (`packages/IntegrationTests/src/world/load-world.ts`). */
export const GATE_PROGRAM_NAME = 'Sample Gate Program';
export const GATE_COMMITTEE_NAME = 'Sample Gate Committee';
/** The world load that closes the gate applications' committee windows. */
const WINDOW_STEP_ROW = 'CRD-15 - Applicant world';

/** @typedef {{ Success: boolean; ResultCode?: string; ErrorMessage?: string; Output?: object | null }} OperationResult */
/** @typedef {{ Name: string; Email: string; Token: string; Provider: object }} PersonaSession */
/** @typedef {{ Stage: string; Outputs: { Name: string; Output: object | string | null }[] }} StageCapture */

/**
 * Calls operation `key` as `session` with `input`.
 * @param {Record<string, new () => { Execute: (input: object, opts: object) => Promise<OperationResult> }>} credentialing the Core exports
 * @param {string} key a `CredentialingOperation` value
 * @param {object} input
 * @param {PersonaSession} session
 * @returns {Promise<OperationResult>}
 */
export function CallOperation(credentialing, key, input, session) {
  const className = `${key.split('.')[1]}Operation`;
  const OperationClass = credentialing[className];
  if (OperationClass == null) throw new Error(`no operation class ${className} for ${key}`);
  return new OperationClass().Execute(input, { provider: session.Provider });
}

/**
 * The lifecycle's record of what each operation answered, so P21 can count it as evidence that a
 * caller with standing reaches past the guard.
 */
export class OperationLedger {
  constructor() {
    /** @type {Map<string, { Actor: string; Success: boolean; ResultCode: string; ErrorMessage: string }[]>} */
    this.Calls = new Map();
  }

  /**
   * @param {string} key
   * @param {string} actor
   * @param {OperationResult} result
   */
  Record(key, actor, result) {
    const list = this.Calls.get(key) ?? [];
    list.push({ Actor: actor, Success: result.Success, ResultCode: result.ResultCode ?? '', ErrorMessage: result.ErrorMessage ?? '' });
    this.Calls.set(key, list);
  }
}

/**
 * Runs the world step that closes the committee window of the gate's applications at `Committee`.
 * Asynchronously, so this process keeps servicing its sockets while the row runs: with `spawnSync` the
 * event loop was frozen for the whole run (10–25 s), and on 2026-11-19 the requests right after it were
 * reset by MJAPI (`ECONNRESET`, no response), failing P23 and every case behind it (`61/63`).
 * @returns {Promise<{ ok: boolean; detail: string }>}
 */
function runWindowStep() {
  return new Promise((resolve) => {
    const child = spawn('corepack', ['pnpm', 'mj', 'test', 'run', '--name', WINDOW_STEP_ROW], {
      cwd: REPOSITORY_ROOT,
      env: { ...process.env, MJ_INTEGRATION_TEST: '1', RUN_MUTATION_TESTS: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    /** @type {Buffer[]} */
    const chunks = [];
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => chunks.push(d));
    const timer = setTimeout(() => child.kill('SIGTERM'), 600_000);
    child.on('close', (status) => {
      clearTimeout(timer);
      const output = Buffer.concat(chunks).toString('utf8');
      const failed = /"failedChecks":\s*(\d+)/.exec(output);
      const passed = /"passedChecks":\s*(\d+)/.exec(output);
      const ok = status === 0 && failed != null && failed[1] === '0' && passed != null && Number(passed[1]) > 0;
      resolve({ ok, detail: `${WINDOW_STEP_ROW}: exit ${status}, ${passed?.[1] ?? '?'} passed, ${failed?.[1] ?? '?'} failed` });
    });
  });
}

/**
 * Uploads `text` as a `.txt` evidence document of `subjectID`, as `session` (`POST /credentialing/evidence`).
 * @param {PersonaSession} session
 * @param {string} subjectID
 * @param {string} fileName
 * @param {string} text
 * @returns {Promise<{ status: number; body: Record<string, string | number | null> }>}
 */
async function uploadEvidence(session, subjectID, fileName, text) {
  const url = `${MJAPI_BASE_URL}/credentialing/evidence?subjectId=${encodeURIComponent(subjectID)}&fileName=${encodeURIComponent(fileName)}`;
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${session.Token}`, 'Content-Type': 'application/octet-stream' }, body: Buffer.from(text, 'utf8') });
  const raw = await res.text();
  /** @type {Record<string, string | number | null>} */
  let body = {};
  try {
    body = JSON.parse(raw);
  } catch {
    body = { Raw: raw };
  }
  return { status: res.status, body };
}

/**
 * GETs `route` as `session` and returns the status, content type and bytes.
 * @param {PersonaSession | null} session
 * @param {string} route
 */
export async function GetRoute(session, route) {
  /** @type {Record<string, string>} */
  const headers = {};
  if (session != null) headers.Authorization = `Bearer ${session.Token}`;
  const res = await fetch(`${MJAPI_BASE_URL}${route}`, { headers });
  return { status: res.status, contentType: res.headers.get('content-type') ?? '', body: Buffer.from(await res.arrayBuffer()) };
}

/**
 * Drives the lifecycle. Throws (with the step that failed) when a step the lifecycle depends on is
 * refused; the caller reports that as a FAIL of P23.
 *
 * @param {object} ctx the probe context: `Credentialing` (Core exports), `Operation` (CredentialingOperation),
 *   `StaffA`, `Signatory`, `Control` sessions, `RequireRows`, `Quote`
 * @returns {Promise<object>} the gate: IDs, people, markers, stage captures and the ledger
 */
export async function RunGateLifecycle(ctx) {
  const { Credentialing: C, Operation: O, StaffA: staffA, Signatory: signatory, Control: control, RequireRows: requireRows, Quote: quote } = ctx;
  const ledger = new OperationLedger();
  /** @type {StageCapture[]} */
  const stages = [];
  const hex = randomUUID().replace(/-/g, '').slice(0, 10);
  const marker = (/** @type {string} */ kind) => `GATEMARK${hex}${kind}`;
  /** Markers of rows the applicant must never reach. */
  const internal = {
    ReviewerInternalMessage: marker('REVIEWERINTERNAL'),
    StaffInternalMessage: marker('STAFFINTERNAL'),
    ObservationOne: marker('OBSERVATIONONE'),
    ObservationTwo: marker('OBSERVATIONTWO'),
    HeldMessage: marker('HELD'),
    DeclinedMessage: marker('DECLINED'),
    DeclineNote: marker('DECLINENOTE'),
    RewrittenOriginal: marker('REWRITEORIGINAL'),
    Objection: marker('OBJECTION'),
    ObjectionOutcome: marker('OBJECTIONOUTCOME'),
    ExcludedRecommendation: marker('EXCLUDEDRECOMMENDATION'),
    SignatoryReturnNote: marker('SIGNATORYRETURN'),
    StaffReturnNote: marker('STAFFRETURN'),
    StageNote: marker('STAGENOTE'),
    CredentialStatusReason: marker('STATUSREASON'),
  };
  /** Markers of what the applicant wrote or is meant to read (searched for by everyone else in P28). */
  const shared = {
    Answer: marker('ANSWER'),
    Document: marker('DOCUMENT'),
    Released: marker('RELEASED'),
    Rewritten: marker('REWRITTEN'),
    InfoRequest: marker('INFOREQUEST'),
    ApplicantReply: marker('APPLICANTREPLY'),
    CommitteeNote: marker('COMMITTEENOTE'),
    Letter: marker('LETTER'),
    IncludedRecommendation: marker('INCLUDEDRECOMMENDATION'),
  };

  /**
   * Calls `key` as `who`, records it, and returns the result; `require` throws when it was refused.
   * @param {string} key
   * @param {object} input
   * @param {PersonaSession} who
   * @param {boolean} [require]
   */
  const call = async (key, input, who, require = true) => {
    const result = await CallOperation(C, key, input, who);
    ledger.Record(key, who.Name, result);
    if (require && !result.Success) {
      throw new Error(`lifecycle step ${key} as ${who.Name} was refused: ${result.ResultCode ?? ''} "${result.ErrorMessage ?? ''}"`);
    }
    return result;
  };

  // ── the program ──
  const programs = await requireRows(staffA.Provider, ctx.Entity.Program, `Name = '${quote(GATE_PROGRAM_NAME)}'`, ['ID', 'AccreditingOrganizationID']);
  if (programs.length !== 1) throw new Error(`staff-a reads ${programs.length} programs named ${GATE_PROGRAM_NAME}; load the world (CRD-15)`);
  const programID = String(programs[0].ID);
  const organizationID = String(programs[0].AccreditingOrganizationID);
  const versions = await requireRows(staffA.Provider, ctx.Entity.ProgramVersion, `ProgramID = '${quote(programID)}' AND Status = 'Active'`, ['ID', 'CommitteeID']);
  if (versions.length !== 1) throw new Error(`${GATE_PROGRAM_NAME} has ${versions.length} Active versions`);
  const versionID = String(versions[0].ID);
  const committeeID = String(versions[0].CommitteeID);
  const [sections, standards] = await Promise.all([
    requireRows(staffA.Provider, ctx.Entity.Section, `ProgramVersionID = '${quote(versionID)}'`, ['ID', 'Sequence']),
    requireRows(staffA.Provider, ctx.Entity.Standard, `ProgramVersionID = '${quote(versionID)}'`, ['ID', 'SectionID', 'Code']),
  ]);
  const orderedSections = [...sections].sort((a, b) => Number(a.Sequence) - Number(b.Sequence)).map((s) => String(s.ID));
  const standardOf = (/** @type {string} */ code) => {
    const found = standards.find((s) => s.Code === code);
    if (found == null) throw new Error(`${GATE_PROGRAM_NAME} has no standard ${code}`);
    return String(found.ID);
  };

  // ── scratch people, invited through the product ──
  const applicantEmail = `gate.applicant.${hex}@example.test`;
  const invited = await call(O.InviteApplicant, {
    ProgramVersionID: versionID,
    Subject: { DisplayName: `Gate Subject ${hex}`, PrimaryEmail: applicantEmail },
    Contact: { Email: applicantEmail, FirstName: 'Gate', LastName: `Applicant${hex}` },
  }, staffA);
  const applicationID = String(invited.Output.ApplicationID);
  const subjectID = String(invited.Output.SubjectID);
  if (invited.Output.InvitationUrl == null) throw new Error(`InviteApplicant returned no invitation URL (${invited.Output.InvitationNote ?? ''})`);
  const applicant = await OpenInvitationSession('gate-applicant', applicantEmail, String(invited.Output.InvitationUrl));

  /** @param {string} label @param {string} lastName */
  const inviteReviewer = async (label, lastName) => {
    const email = `gate.${label}.${hex}@example.test`;
    const out = await call(O.InviteReviewer, { AccreditingOrganizationID: organizationID, Email: email, FirstName: 'Gate', LastName: lastName }, staffA);
    if (out.Output.InvitationUrl == null) throw new Error(`InviteReviewer returned no invitation URL for ${email} (${out.Output.InvitationNote ?? ''})`);
    return { Session: await OpenInvitationSession(`gate-${label}`, email, String(out.Output.InvitationUrl)), UserID: String(out.Output.UserID) };
  };
  const reviewerOne = await inviteReviewer('reviewer1', `ReviewerOne${hex}`);
  const reviewerTwo = await inviteReviewer('reviewer2', `ReviewerTwo${hex}`);
  const memberEmail = `gate.member.${hex}@example.test`;
  const seated = await call(O.SetCommitteeMember, { CommitteeID: committeeID, Email: memberEmail, FirstName: 'Gate', LastName: `Member${hex}`, Active: true }, staffA);
  if (seated.Output.InvitationUrl == null) throw new Error(`SetCommitteeMember returned no invitation URL (${seated.Output.InvitationNote ?? ''})`);
  const member = { Session: await OpenInvitationSession('gate-member', memberEmail, String(seated.Output.InvitationUrl)), UserID: String(seated.Output.UserID) };

  const app = { ApplicationID: applicationID };
  /** Captures everything the applicant can reach now. */
  const capture = async (/** @type {string} */ stage) => {
    stages.push({ Stage: stage, Outputs: await ctx.CaptureApplicant(applicant, { ApplicationID: applicationID, SubjectID: subjectID, StandardIDs: standards.map((s) => String(s.ID)) }, ledger) });
  };
  await capture('Draft, just invited');

  // ── the applicant answers, uploads, confirms and submits ──
  const workspace = async () => (await call(O.GetApplicationWorkspace, app, applicant)).Output;
  for (const section of (await workspace()).Sections) {
    for (const standard of section.Standards) {
      await call(O.SaveResponse, { ResponseID: standard.Response.ResponseID, ResponseText: `Our answer to ${standard.Code}: ${shared.Answer}.`, SelfAssessment: 'Met', ExpectedUpdatedAt: standard.Response.UpdatedAt }, applicant);
    }
  }
  const uploaded = await uploadEvidence(applicant, subjectID, `gate-${hex}.txt`, `Board minutes of the practice.\n${shared.Document}\nThe board approved the governance policy.`);
  if (uploaded.status !== 200 && uploaded.status !== 201) throw new Error(`the applicant's upload was refused: ${uploaded.status} ${JSON.stringify(uploaded.body)}`);
  const documentID = String(uploaded.body.EvidenceDocumentID ?? uploaded.body.ID ?? '');
  if (documentID === '') throw new Error(`the upload answered no document ID: ${JSON.stringify(uploaded.body)}`);
  for (const section of (await workspace()).Sections) {
    for (const standard of section.Standards) {
      await call(O.ConfirmResponse, { ResponseID: standard.Response.ResponseID, ExpectedUpdatedAt: standard.Response.UpdatedAt }, applicant);
    }
  }
  await call(O.GetSubmissionGate, app, applicant);
  await call(O.SubmitApplication, { ApplicationID: applicationID, Attestation: null }, applicant);
  await capture('Submitted');

  // ── review: assignments, internal commentary, messages held, declined, rewritten and released ──
  await call(O.AdvanceApplication, { ApplicationID: applicationID, To: 'In Review', ExpectedStatus: 'Submitted', Note: internal.StageNote }, staffA);
  const assignOne = await call(O.AssignReviewer, { ApplicationID: applicationID, ReviewerUserID: reviewerOne.UserID, SectionIDs: [orderedSections[0]], DueAt: null }, staffA);
  const assignTwo = await call(O.AssignReviewer, { ApplicationID: applicationID, ReviewerUserID: reviewerTwo.UserID, SectionIDs: [orderedSections[1]], DueAt: null }, staffA);
  const assignmentOneID = String(assignOne.Output.ReviewAssignmentID);
  const assignmentTwoID = String(assignTwo.Output.ReviewAssignmentID);
  // A contact of the subject is never assigned (it is refused like any reviewer outside the organization's reviewers).
  const conflictedAssign = await call(O.AssignReviewer, { ApplicationID: applicationID, ReviewerUserID: String(invited.Output.ContactUserID), SectionIDs: [orderedSections[0]], DueAt: null }, staffA, false);
  if (conflictedAssign.Success) throw new Error('AssignReviewer assigned a contact of the subject');

  const r1 = reviewerOne.Session;
  const r2 = reviewerTwo.Session;
  await call(O.GetMyAssignments, {}, r1);
  await call(O.AttestNoConflict, { ReviewAssignmentID: assignmentOneID }, r1);
  await call(O.AttestNoConflict, { ReviewAssignmentID: assignmentTwoID }, r2);
  await call(O.GetReviewWorkspace, { ApplicationID: applicationID, SectionID: orderedSections[0] }, r1);
  await call(O.GetReviewWorkspace, { ApplicationID: applicationID, SectionID: orderedSections[1] }, r2);
  await call(O.GetComparableAnswers, { ApplicationID: applicationID, StandardID: standardOf('1.1') }, r1);
  const observationOne = await call(O.PostObservation, { ApplicationID: applicationID, StandardID: standardOf('1.1'), Body: `The policy is not dated. ${internal.ObservationOne}` }, r1);
  const observationTwo = await call(O.PostObservation, { ApplicationID: applicationID, StandardID: standardOf('2.1'), Body: `Complaints log is thin. ${internal.ObservationTwo}` }, r2);
  const observationOneID = String(observationOne.Output.ObservationID);
  await call(O.ResolveObservation, { ObservationID: String(observationTwo.Output.ObservationID) }, r2);
  await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'Internal', Channel: 'Reviewers', Body: `Reviewer note: ${internal.ReviewerInternalMessage}` }, r1);
  await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'Internal', Channel: 'Everyone', Body: `Staff note: ${internal.StaffInternalMessage}` }, staffA);
  const held = await call(O.PostMessage, { ApplicationID: applicationID, StandardID: standardOf('1.1'), Lane: 'With Applicant', Channel: 'Everyone', Body: `Please send the dated policy. ${internal.HeldMessage}` }, r1);
  const declined = await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: `This should not be sent. ${internal.DeclinedMessage}` }, r1);
  const rewritten = await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: `Too blunt to send as written. ${internal.RewrittenOriginal}` }, r2);
  const released = await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: `Thank you for the clear answers. ${shared.Released}` }, r2);
  for (const posted of [held, declined, rewritten, released]) {
    if (posted.Output.ReleaseState !== 'Held') throw new Error(`a reviewer's message to the applicant was not held (${posted.Output.ReleaseState})`);
  }
  await call(O.GetReleaseQueue, { AccreditingOrganizationID: organizationID }, staffA);
  await call(O.DecideRelease, { ReviewMessageID: String(declined.Output.MessageID), Decision: 'Declined', Note: internal.DeclineNote }, staffA);
  await call(O.DecideRelease, { ReviewMessageID: String(rewritten.Output.MessageID), Decision: 'Rewritten', RewrittenBody: `Could you add more detail? ${shared.Rewritten}` }, staffA);
  await call(O.DecideRelease, { ReviewMessageID: String(released.Output.MessageID), Decision: 'Released' }, staffA);
  await capture('In Review, with internal commentary and the release queue decided');

  // ── an information request pauses the clock; the applicant answers in the conversation ──
  await call(O.RequestInformation, { ApplicationID: applicationID, Reason: `Please send the dated policy. ${shared.InfoRequest}` }, staffA);
  await capture('Information requested');
  await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Staff', Body: `Attached the dated policy. ${shared.ApplicantReply}` }, applicant);
  await call(O.ResumeReview, app, staffA);
  await call(O.CompleteAssignment, { ReviewAssignmentID: assignmentOneID }, r1);
  await call(O.CompleteAssignment, { ReviewAssignmentID: assignmentTwoID }, r2);
  await call(O.GetApplicationDetail, app, staffA);
  const m = member.Session;
  const docketHas = (/** @type {OperationResult} */ docket) => docket.Output.Applications.some((a) => a.ApplicationID.toLowerCase() === applicationID.toLowerCase());
  // Before the committee stage the member's docket does not list the application (P25).
  if (docketHas(await call(O.GetDocket, {}, m))) throw new Error("the committee member's docket listed the application while it was In Review");

  // ── committee: the docket, an objection, its resolution ──
  await call(O.AdvanceApplication, { ApplicationID: applicationID, To: 'Committee', ExpectedStatus: 'In Review' }, staffA);
  if (!docketHas(await call(O.GetDocket, {}, m))) throw new Error("the committee member's docket did not list the application at Committee");
  await call(O.GetDocketSummary, app, m);
  const objection = await call(O.RaiseObjection, { ApplicationID: applicationID, Note: `The complaints log needs another look. ${internal.Objection}` }, m);
  await call(O.PostMessage, { ApplicationID: applicationID, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: `The committee thanks you. ${shared.CommitteeNote}` }, m);
  await capture('Committee, with an open objection');
  await call(O.ResolveObjection, { ObjectionID: String(objection.Output.ObjectionID), Outcome: `Discussed and cleared. ${internal.ObjectionOutcome}` }, staffA);

  // ── the window passes (the world's step) ──
  const step = await runWindowStep();
  if (!step.ok) throw new Error(`the world step that closes the gate's committee window failed: ${step.detail}`);
  const after = await requireRows(control, ctx.Entity.Application, `ID = '${quote(applicationID)}'`, ['CommitteeWindowClosesAt']);
  const closesAt = after[0]?.CommitteeWindowClosesAt == null ? null : new Date(String(after[0].CommitteeWindowClosesAt));
  if (closesAt == null || closesAt.getTime() > Date.now()) throw new Error(`the world step left the gate's committee window open (${String(after[0]?.CommitteeWindowClosesAt)})`);
  await capture('Committee, window passed');

  // ── the decision, its recommendations and letter; returned by staff and by the signatory; signed ──
  const drafted = await call(O.SaveDecision, { ApplicationID: applicationID, Outcome: 'Approved', Conditions: null, EffectiveDate: new Date().toISOString().slice(0, 10), LetterText: null }, staffA);
  const decisionID = String(drafted.Output.DecisionID);
  await call(O.GetDecision, app, staffA);
  await call(O.SaveRecommendations, {
    DecisionID: decisionID,
    Items: [
      { Body: `Date every policy. ${shared.IncludedRecommendation}`, SourceObservationID: observationOneID, IsIncluded: true },
      { Body: `Internal only. ${internal.ExcludedRecommendation}`, IsIncluded: false },
    ],
  }, staffA);
  const letter = await call(O.ComposeLetter, { DecisionID: decisionID }, staffA);
  const letterText = `${String(letter.Output.LetterText)}\n\n${shared.Letter}`;
  const effective = new Date().toISOString().slice(0, 10);
  await call(O.SaveDecision, { ApplicationID: applicationID, Outcome: 'Approved', Conditions: null, EffectiveDate: effective, LetterText: letterText }, staffA);
  await call(O.SendToExecutive, { DecisionID: decisionID }, staffA);
  await capture('Executive Sign-Off, with the executive');
  await call(O.ReturnDecision, { DecisionID: decisionID, Note: internal.StaffReturnNote }, staffA);
  await call(O.SendToExecutive, { DecisionID: decisionID }, staffA);
  await call(O.GetDocket, {}, signatory);
  await call(O.GetDocketSummary, app, signatory);
  await call(O.ReturnToStaff, { DecisionID: decisionID, Note: internal.SignatoryReturnNote }, signatory);
  await capture('Executive Sign-Off, returned by the signatory');
  await call(O.SendToExecutive, { DecisionID: decisionID }, staffA);
  await call(O.SignDecision, { DecisionID: decisionID }, signatory);
  const credentials = await requireRows(control, ctx.Entity.Credential, `IssuingApplicationID = '${quote(applicationID)}'`, ['ID', 'CredentialNumber']);
  if (credentials.length !== 1) throw new Error(`signing issued ${credentials.length} credentials`);
  const credentialID = String(credentials[0].ID);
  await capture('Decided, credential issued');
  await call(O.ChangeCredentialStatus, { CredentialID: credentialID, To: 'Suspended', Reason: internal.CredentialStatusReason }, staffA);
  await call(O.ChangeCredentialStatus, { CredentialID: credentialID, To: 'Active', Reason: internal.CredentialStatusReason }, staffA);
  await capture('Decided, credential suspended and reinstated');

  // Notifications are an outbox delivered after the commit that queued them (review plan Task 11): wait, as the
  // applicant, until they have arrived, so the scan of what the applicant reads covers them.
  const deadline = Date.now() + 180_000;
  for (;;) {
    const mine = await requireRows(applicant.Provider, 'MJ: User Notifications', '', ['ID']);
    if (mine.length >= 3 || Date.now() > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  await capture('Decided, notifications delivered');

  // The applicant's remaining operations, each called once on its own records and scanned (a refusal's sentence is output too).
  stages.push({ Stage: 'Decided, the rest of the applicant operations', Outputs: await ctx.CaptureApplicantWrites(applicant, { ApplicationID: applicationID, SubjectID: subjectID, DocumentID: documentID, StandardID: standardOf('1.1') }, ledger) });

  return {
    Hex: hex,
    ProgramID: programID,
    VersionID: versionID,
    CommitteeID: committeeID,
    OrganizationID: organizationID,
    SectionIDs: orderedSections,
    StandardIDs: standards.map((s) => String(s.ID)),
    StandardID: (/** @type {string} */ code) => standardOf(code),
    ApplicationID: applicationID,
    SubjectID: subjectID,
    ContactUserID: String(invited.Output.ContactUserID),
    DocumentID: documentID,
    DecisionID: decisionID,
    CredentialID: credentialID,
    AssignmentOneID: assignmentOneID,
    AssignmentTwoID: assignmentTwoID,
    ObservationOneID: observationOneID,
    ObservationTwoID: String(observationTwo.Output.ObservationID),
    HeldMessageID: String(held.Output.MessageID),
    ObjectionID: String(objection.Output.ObjectionID),
    Applicant: applicant,
    ReviewerOne: r1,
    ReviewerOneUserID: reviewerOne.UserID,
    ReviewerTwo: r2,
    ReviewerTwoUserID: reviewerTwo.UserID,
    Member: m,
    MemberUserID: member.UserID,
    InternalMarkers: internal,
    SharedMarkers: shared,
    Stages: stages,
    Ledger: ledger,
    /** Takes the scratch member off the gate committee (the probe's own cleanup; nothing else of the run is undone). */
    Unseat: () => CallOperation(C, O.SetCommitteeMember, { CommitteeID: committeeID, Email: memberEmail, FirstName: 'Gate', LastName: `Member${hex}`, Active: false }, staffA),
  };
}
