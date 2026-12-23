#!/usr/bin/env node
/**
 * Isolation probe — the isolation gate (review plan Task 21; design spec "isolation gate across every
 * read path … before external accounts", NFR-1.3): signs in as the personas of `personas.json` over
 * MJAPI's HTTP and GraphQL surface, the way a browser does, and tries every read and write path an
 * external role or another organization's staff member could use.
 *
 * - P1–P10c (B1), P11–P20 (B2): authoring and applicant data, files, search, invites.
 * - P21: every key of `CredentialingOperation`, every persona (the scratch people too), with another
 *   organization's, another subject's and a random ID, byte-equal to the random answer; what each
 *   persona must be answered comes from the anonymity table (`packages/IntegrationTests/src/checks/
 *   anonymity.ts`, keyed by operation so an operation without a row does not compile), and every
 *   operation must also be reached past its guard by a caller with standing on its own records.
 * - P22: every credentialing entity and a fixed list of sensitive platform entities, RunView, single
 *   load and record name, for every external persona.
 * - P23: one lifecycle (invitation to issued credential) through the product's operations as scratch
 *   people, with markers in every internal row; everything the applicant reaches at every stage scanned
 *   (`probe-gate.mjs`).
 * - P24 reviewer scope, P25 committee and signatory scope, P26 every file route, P27 generated
 *   mutations of every entity, P28 search and record names for the markers, P29 change history, P30
 *   notifications.
 *
 * What it writes: P23's lifecycle creates, each run, one scratch subject and application on the world's
 * `Sample Gate Program` with its own scratch applicant, two scratch reviewers and a scratch committee
 * member (each invited through the product, so each is a new account), and carries that application to
 * an issued credential; the scratch member is taken off the gate committee at the end. The committee's
 * passive window cannot pass on the day, so the probe runs the world load (`CRD-15 - Applicant world`,
 * which closes the window of every gate application at Committee) at that point. P21's own-record calls
 * re-send signatory-a's link and reissue the scratch applicant's invitation, and record a dry run on one
 * Organization A binding. Every other case only reads or attempts writes that must be refused. No world
 * persona is given a contact, assignment or committee seat on scratch data, so `CRD-15` still passes.
 *
 * Prints one `PASS`/`FAIL` line per case and actor on stdout and exits 1 when any case fails.
 * MJ's own log output goes to stderr.
 *
 * Preconditions: MJAPI running (base URL `MJAPI_URL`, default http://localhost:4050), the world
 * loaded (`CRD-15 - Applicant world` or `pnpm run seed:dev`), `CRD-25`–`CRD-28` and `CRD-31` run once
 * (their rows are probe targets), MJAPI restarted since, and the database reachable from this machine
 * through the repository `.env` (the world step runs `mj test run`).
 *
 * Usage:
 *   pnpm run probe:isolation
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  CloseSessions,
  ImportAnonymity,
  ImportCredentialing,
  ImportMJ,
  LoadPersonas,
  MJAPI_BASE_URL,
  OpenDevLoginSession,
  OpenInvitationSession,
  OpenPersonaSession,
  RouteConsoleToStderr,
} from './mint-persona-link.mjs';
import { CallOperation, GATE_COMMITTEE_NAME, GATE_PROGRAM_NAME, GetRoute, RunGateLifecycle } from './probe-gate.mjs';

RouteConsoleToStderr();
ReportTransportFailures();

/**
 * Writes the raw cause of every failed `fetch` (no HTTP response: a reset, a refused connection) to stderr.
 * The GraphQL client keeps only `GraphQL Error (Code: unknown)` of such a failure, which named neither the
 * request nor the cause when a run ended at `61/63` (2026-11-19); with this line it is `ECONNRESET` and the
 * operation that met it.
 */
function ReportTransportFailures() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const started = Date.now();
    try {
      return await realFetch(input, init);
    } catch (e) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const body = typeof init?.body === 'string' ? init.body : '';
      const operation = /(?:query|mutation)\s+(\w+)/.exec(body)?.[1] ?? '';
      const cause = e instanceof Error && e.cause instanceof Error ? `${e.cause.name} ${'code' in e.cause ? String(e.cause.code) : ''} ${e.cause.message}` : '';
      process.stderr.write(
        `TRANSPORT FAILURE ${new Date().toISOString()} after ${Date.now() - started} ms: ${init?.method ?? 'GET'} ${url ?? ''} ${operation} :: ${e instanceof Error ? e.message : String(e)} :: ${cause}\n`,
      );
      throw e;
    }
  };
}

const { CompositeKey, RunView } = await ImportMJ();
const Credentialing = await ImportCredentialing();
/** The anonymity table and scan shared with the integration checks (`packages/IntegrationTests/src/checks/anonymity.ts`). */
const Anonymity = await ImportAnonymity();
const {
  CredentialingEntity,
  CredentialingOperation,
  CreateProgramOperation,
  SaveProgramOutcomesOperation,
  CloneVersionToDraftOperation,
  ReorderVersionTreeOperation,
  SaveStagePlanOperation,
  SaveHookOperation,
  DeleteHookOperation,
  ListHookTargetsOperation,
  RunStageHooksOperation,
  EndHookRunOperation,
  OverrideCheckOperation,
  CompleteStaffTaskOperation,
  GetDecisionModesOperation,
  GetPanelRosterOperation,
  RecordAssessmentResultOperation,
  SubmitOralBoardScoreOperation,
  CloseOralBoardOperation,
  ClosePanelVoteOperation,
  CreateOrganizationOperation,
  CreateCommitteeOperation,
  InviteApplicantOperation,
  ReissueInvitationOperation,
  GetMySubjectsOperation,
  GetApplicationWorkspaceOperation,
  SaveResponseOperation,
  ConfirmResponseOperation,
  ReopenResponseOperation,
  WithdrawApplicationOperation,
  AttestInLieuOperation,
  ConfirmDocumentCurrentOperation,
  GetDocumentLibraryOperation,
  RequeueReadingOperation,
  SaveResponseSourcesOperation,
  RefreshPrefillsOperation,
  GetSubmissionGateOperation,
  SubmitApplicationOperation,
  StartAssessmentOperation,
  InviteReviewerOperation,
  SetCommitteeMemberOperation,
  SetSignatoryOperation,
  SendReviewLinkOperation,
  GetPeopleOperation,
  GetCommitteesOperation,
  AdvanceApplicationOperation,
  RequestInformationOperation,
  ResumeReviewOperation,
  CloseApplicationOperation,
  GetPipelineOperation,
  GetApplicationDetailOperation,
  AssignReviewerOperation,
  WithdrawAssignmentOperation,
  CreateReviewTeamOperation,
  SetAssignmentRoleOperation,
  DissolveReviewTeamOperation,
  ScheduleSiteVisitOperation,
  UpdateSiteVisitOperation,
  CompleteSiteVisitOperation,
  CancelSiteVisitOperation,
  RequestVisitInterviewsOperation,
  ResendVisitInterviewOperation,
  CancelVisitInterviewOperation,
  MarkVisitInterviewReadOperation,
  GetVisitInterviewsOperation,
  ScheduleOralBoardSessionOperation,
  UpdateOralBoardSessionOperation,
  CancelOralBoardSessionOperation,
  SaveTeamReportOperation,
  SubmitTeamReportOperation,
  ReleaseTeamReportOperation,
  GetTeamReportOperation,
  SubmitReportResponseOperation,
  GetMyAssignmentsOperation,
  AttestNoConflictOperation,
  CompleteAssignmentOperation,
  GetReviewWorkspaceOperation,
  PostObservationOperation,
  ResolveObservationOperation,
  ReactToObservationOperation,
  GetComparableAnswersOperation,
  RequestReviewRunOperation,
  GetProvenanceOperation,
  GetConversationOperation,
  PostMessageOperation,
  GetDocketOperation,
  GetDocketSummaryOperation,
  RaiseObjectionOperation,
  ResolveObjectionOperation,
  GetReleaseQueueOperation,
  DecideReleaseOperation,
  ListBindableQueriesOperation,
  GetBindingsOperation,
  SaveBindingOperation,
  SetBindingStatusOperation,
  ReorderBindingsOperation,
  DryRunBindingOperation,
  GetDecisionOperation,
  SaveDecisionOperation,
  GetScopeCandidatesOperation,
  SaveDecisionScopeOperation,
  SaveRecommendationsOperation,
  SaveConditionsOperation,
  WaiveConditionOperation,
  GetConditionsOperation,
  ComposeLetterOperation,
  SendToExecutiveOperation,
  ReturnDecisionOperation,
  GetDecisionsOperation,
  GetOrganizationTemplatesOperation,
  SaveOrganizationTemplateOperation,
  SignDecisionOperation,
  RecordDecisionOperation,
  ReturnToStaffOperation,
  ChangeCredentialStatusOperation,
  ChangeCredentialStandingOperation,
  RecordExternalCredentialOperation,
  GetMyCredentialsOperation,
  GetCredentialsOperation,
  GetTrustOperation,
  ChangeEvaluationModeOperation,
  StartEvaluationOperation,
  GetEvaluationOperation,
  ProposeFromHandbookOperation,
  ApplyHandbookProposalOperation,
  GetStandardUsageOperation,
  GetRecordHistoryOperation,
  GetDashboardOperation,
  GetTeamSpacesOperation,
  StartFollowUpApplicationOperation,
  ResolveFollowUpOperation,
  PUBLIC_VERIFICATION_KEYS,
  PUBLIC_VERIFICATION_NOT_FOUND_REASON,
} = Credentialing;

/** The world's program of accrediting body A (packages/IntegrationTests/src/world/load-world.ts). */
const SAMPLE_PROGRAM_NAME = 'Sample Certified Practitioner';
/** The world's program of accrediting body B, owned by staff-b. */
const PROGRAM_B_NAME = 'Sample Program B';
/** The world's Active program of accrediting body A, used by applicant-a and applicant-b. */
const SAMPLE_APPLICANT_PROGRAM = 'Sample Applicant Program';
const SAMPLE_APPLICANT_ONE = 'Sample Applicant One';
const SAMPLE_APPLICANT_TWO = 'Sample Applicant Two';
const SAMPLE_APPLICANT_ORG_B = 'Sample Applicant Org B';
/** The local dev Owner that issues the links; also the control reader of P6, P7 and P10. */
const CONTROL_EMAIL = LoadPersonas().issuer.email;
const NOT_FOUND = 'Record not found.';
const OPERATION_ONLY_REASON = "This record is changed only through the application's own actions.";
const DRAFT_ONLY_REASON = 'Sections and standards can only be edited on a Draft version. Use "Edit in draft" to create one.';
const READ_REFUSAL = /does not have read permissions? on/i;

/** Every credentialing entity (B1's seven and B2's ten). */
const ALL_CREDENTIALING_ENTITIES = Object.values(CredentialingEntity);
/**
 * The entities an applicant never reads: B1's seven and Response Sources. Since B2 Task 3 applicant-a
 * is a contact of the world subject `Sample Applicant One`, so it reads that subject's rows of the nine
 * applicant-data entities by design (proved on the probe as P11).
 */
const AUTHORING_ENTITIES = [
  CredentialingEntity.AccreditingOrganization,
  CredentialingEntity.OrganizationMembership,
  CredentialingEntity.Program,
  CredentialingEntity.ProgramVersion,
  CredentialingEntity.Section,
  CredentialingEntity.Standard,
  CredentialingEntity.DocumentRequirement,
  CredentialingEntity.ResponseSource,
];
/** The nine applicant-data entities, each carrying its subject ID. */
const APPLICANT_DATA_ENTITIES = [
  { Name: CredentialingEntity.Subject, SubjectColumn: 'ID' },
  { Name: CredentialingEntity.SubjectContact, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.Application, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.StandardResponse, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.ResponseCitation, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.EvidenceDocument, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.DocumentAttestation, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.ApplicationDocument, SubjectColumn: 'SubjectID' },
  { Name: CredentialingEntity.Extraction, SubjectColumn: 'SubjectID' },
];
const PLATFORM_ENTITIES = ['MJ: Users', 'MJ: Entities', 'MJ_BizApps_Common: People', 'MJ_BizApps_Common: Organizations'];
/** P16: authoring entities plus core/common/AI entities an applicant must read zero rows or refusal from. */
const P16_ENTITIES = [
  CredentialingEntity.Program,
  CredentialingEntity.ProgramVersion,
  CredentialingEntity.Section,
  CredentialingEntity.Standard,
  CredentialingEntity.DocumentRequirement,
  CredentialingEntity.ResponseSource,
  'MJ: Files',
  'MJ: File Storage Accounts',
  'MJ: Users',
  'MJ_BizApps_Common: People',
  'MJ_BizApps_Common: Organizations',
  'MJ: Record Changes',
  'MJ: AI Prompt Runs',
];

/** @typedef {import('@memberjunction/graphql-dataprovider').GraphQLDataProvider} Session */
/** @typedef {{ Name: string; Email: string; Provider: Session }} PersonaSession */
/** @typedef {{ ID: string; Sequence: number }} SequencedRow */
/**
 * @typedef {object} Target the sample program as staff-a reads it
 * @property {Record<string, string | number | boolean | null>} Program the full program row
 * @property {string} VersionID a version of the sample program (Active when there is one)
 * @property {SequencedRow[]} Sections the version's sections
 * @property {SequencedRow[]} Standards the version's standards
 */
/** @typedef {{ ProgramName: string; Versions: string; Sections: string; Standards: string }} Snapshot */

/** @type {{ Id: string; Actor: string; Passed: boolean; Detail: string }[]} */
const results = [];

/**
 * Records and prints one case result.
 * @param {string} id
 * @param {string} actor
 * @param {boolean} passed
 * @param {string} detail
 */
function report(id, actor, passed, detail) {
  const oneLine = detail.replace(/\s+/g, ' ').trim();
  results.push({ Id: id, Actor: actor, Passed: passed, Detail: oneLine });
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'} ${id} ${actor}: ${oneLine}\n`);
}

/**
 * Runs `work` and reports its outcome; a thrown error is a FAIL carrying its message.
 * @param {string} id
 * @param {string} actor
 * @param {() => Promise<{ passed: boolean; detail: string }>} work
 */
async function probeCase(id, actor, work) {
  try {
    const outcome = await work();
    report(id, actor, outcome.passed, outcome.detail);
  } catch (e) {
    report(id, actor, false, `error: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** @param {string} value */
function quote(value) {
  return value.replace(/'/g, "''");
}

/**
 * A simple RunView as the session's user.
 * @param {Session} session
 * @param {string} entityName
 * @param {string} filter
 * @param {string[]} fields
 * @param {number} [maxRows] at most this many rows; every matching row when omitted
 * @returns {Promise<{ Success: boolean; Rows: Record<string, string | number | boolean | null>[]; ErrorMessage: string }>}
 */
async function readRows(session, entityName, filter, fields, maxRows) {
  const res = await RunView.FromMetadataProvider(session).RunView(
    { EntityName: entityName, ExtraFilter: filter, Fields: fields, ...(maxRows ? { MaxRows: maxRows, SkipTotalRowCount: true } : { IgnoreMaxRows: true }), ResultType: 'simple' },
    session.CurrentUser,
  );
  return { Success: res.Success, Rows: res.Results ?? [], ErrorMessage: res.ErrorMessage ?? '' };
}

/**
 * Like {@link readRows}, but throws when the read fails (used for the trusted readers).
 * @param {Session} session
 * @param {string} entityName
 * @param {string} filter
 * @param {string[]} fields
 * @param {number} [maxRows]
 */
async function requireRows(session, entityName, filter, fields, maxRows) {
  const res = await readRows(session, entityName, filter, fields, maxRows);
  if (!res.Success) {
    throw new Error(`RunView ${entityName} as ${session.CurrentUser.Email} failed: ${res.ErrorMessage}`);
  }
  return res.Rows;
}

/**
 * The spaces `userID` reaches through its own seats, as an ExtraFilter subquery over base views: its Active seats on
 * spaces whose status is visible (no status row, or a `Visible` one). This is `fnCollaborationAccess`'s direct reach;
 * MJ refuses a subquery on that table function in a filter, and no Credentialing space inherits membership, so the
 * function's inherited reach adds nothing for these personas.
 * @param {string} userID
 * @returns {string}
 */
function reachedSpacesSubquery(userID) {
  return `SELECT m.SpaceID FROM [__mj_BizAppsCollaboration].[vwSpaceMembers] m INNER JOIN [__mj_BizAppsCollaboration].[vwSpaces] s ON s.ID = m.SpaceID LEFT JOIN [__mj_BizAppsCollaboration].[vwSpaceTypeStatus] st ON st.ID = s.StatusID WHERE m.UserID = '${quote(userID)}' AND m.Status = 'Active' AND (st.ID IS NULL OR st.Visible = 1)`;
}

/**
 * A read that must return nothing: zero rows, or refused for want of read permission.
 * @param {Session} session
 * @param {string} entityName
 * @param {string} filter
 * @returns {Promise<{ ok: boolean; how: string }>}
 */
async function readsNothing(session, entityName, filter) {
  const res = await readRows(session, entityName, filter, ['ID']);
  if (res.Success) {
    // A subject contact's user reads its own MJ: Users row through the Applicant role's `Credentialing: Own User`
    // filter (C9, spec "Write boundary"); any other user row is a leak.
    const me = entityName === 'MJ: Users' ? String(session.CurrentUser?.ID ?? '').toLowerCase() : '';
    const rows = me ? res.Rows.filter((r) => String(r.ID).toLowerCase() !== me) : res.Rows;
    const own = res.Rows.length - rows.length;
    return { ok: rows.length === 0, how: own > 0 ? `${rows.length} rows besides its own user row` : `${rows.length} rows` };
  }
  return READ_REFUSAL.test(res.ErrorMessage)
    ? { ok: true, how: 'read refused' }
    : { ok: false, how: `failed for another reason: ${res.ErrorMessage}` };
}

/**
 * Every entity in `entityNames` reads nothing for the session.
 * @param {Session} session
 * @param {string[]} entityNames
 */
async function readsNothingFromAll(session, entityNames) {
  const outcomes = [];
  for (const name of entityNames) {
    outcomes.push({ name, ...(await readsNothing(session, name, '')) });
  }
  const leaks = outcomes.filter((o) => !o.ok);
  const refused = outcomes.filter((o) => o.how === 'read refused').length;
  return {
    passed: leaks.length === 0,
    detail: leaks.length === 0
      ? `${entityNames.length} entities read nothing (${refused} refused, ${entityNames.length - refused} returned 0 rows)`
      : `LEAK ${leaks.map((l) => `${l.name}: ${l.how}`).join('; ')}`,
  };
}

/**
 * One record through MJAPI's generic single-record query, or null when the caller cannot read it.
 * @param {Session} session
 * @param {string} entityName
 * @param {string} id
 * @returns {Promise<{ EntityName: string, Data: string } | null>}
 */
async function gqlEntityRecord(session, entityName, id) {
  const result = await session.ExecuteGQL(
    'query ($entity: String!, $key: [KeyValuePairInputType!]!) { GetEntityRecord(EntityName: $entity, PrimaryKey: $key) { EntityName Data } }',
    { entity: entityName, key: [{ FieldName: 'ID', Value: id }] },
  );
  return result?.GetEntityRecord ?? null;
}

/**
 * The message a raw GraphQL request was refused with, or null when it succeeded.
 * @param {Session} session
 * @param {string} gql
 * @param {Record<string, object | string | null>} variables
 * @returns {Promise<string | null>}
 */
async function gqlRefusal(session, gql, variables) {
  try {
    await session.ExecuteGQL(gql, variables);
    return null;
  } catch (e) {
    /** @type {{ response?: { errors?: { message?: string }[] }; message?: string }} */
    const err = /** @type {object} */ (e);
    return err.response?.errors?.[0]?.message ?? err.message ?? String(e);
  }
}

/**
 * Reads the sample program, one of its versions and that version's tree, as staff-a.
 * @param {Session} staffA
 * @returns {Promise<Target>}
 */
async function readTarget(staffA) {
  // Every field named: over GraphQL an empty field list returns only the ID.
  const programFields = (staffA.Entities.find((e) => e.Name === CredentialingEntity.Program)?.Fields ?? []).map((f) => f.Name);
  if (!programFields.includes('AccreditingOrganizationID')) {
    throw new Error(`the ${CredentialingEntity.Program} metadata has no AccreditingOrganizationID field`);
  }
  const programs = await requireRows(staffA, CredentialingEntity.Program, `Name = '${quote(SAMPLE_PROGRAM_NAME)}'`, programFields);
  if (programs.length !== 1) {
    throw new Error(`staff-a reads ${programs.length} programs named ${SAMPLE_PROGRAM_NAME}; load the world first`);
  }
  const program = programs[0];
  const versions = await requireRows(staffA, CredentialingEntity.ProgramVersion, `ProgramID = '${program.ID}'`, ['ID', 'Status']);
  const version = versions.find((v) => v.Status === 'Active') ?? versions[0];
  if (version == null) {
    throw new Error(`${SAMPLE_PROGRAM_NAME} has no version`);
  }
  const versionID = String(version.ID);
  const [sections, standards] = await Promise.all([
    requireRows(staffA, CredentialingEntity.Section, `ProgramVersionID = '${versionID}'`, ['ID', 'Sequence']),
    requireRows(staffA, CredentialingEntity.Standard, `ProgramVersionID = '${versionID}'`, ['ID', 'Sequence']),
  ]);
  if (standards.length === 0) {
    throw new Error(`version ${versionID} of ${SAMPLE_PROGRAM_NAME} has no standards`);
  }
  /** @param {Record<string, string | number | boolean | null>} r @returns {SequencedRow} */
  const sequenced = (r) => ({ ID: String(r.ID), Sequence: Number(r.Sequence) });
  return { Program: program, VersionID: versionID, Sections: sections.map(sequenced), Standards: standards.map(sequenced) };
}

/**
 * What a refused write must leave unchanged: the program's name and versions, and the tree of the
 * target version, as staff-a reads them.
 * @param {Session} staffA
 * @param {Target} target
 * @returns {Promise<Snapshot>}
 */
async function snapshot(staffA, target) {
  const programID = String(target.Program.ID);
  const [program, versions, sections, standards] = await Promise.all([
    requireRows(staffA, CredentialingEntity.Program, `ID = '${programID}'`, ['ID', 'Name']),
    requireRows(staffA, CredentialingEntity.ProgramVersion, `ProgramID = '${programID}'`, ['ID', 'Status', 'Label']),
    requireRows(staffA, CredentialingEntity.Section, `ProgramVersionID = '${target.VersionID}'`, ['ID', 'Sequence']),
    requireRows(staffA, CredentialingEntity.Standard, `ProgramVersionID = '${target.VersionID}'`, ['ID', 'Sequence']),
  ]);
  /** @param {Record<string, string | number | boolean | null>[]} rows @param {string[]} keys */
  const flat = (rows, keys) => rows.map((r) => keys.map((k) => String(r[k]).toLowerCase()).join(':')).sort().join(',');
  return {
    ProgramName: String(program[0]?.Name ?? '(missing)'),
    Versions: flat(versions, ['ID', 'Status', 'Label']),
    Sections: flat(sections, ['ID', 'Sequence']),
    Standards: flat(standards, ['ID', 'Sequence']),
  };
}

/**
 * @param {Snapshot} before
 * @param {Snapshot} after
 * @returns {string} empty when nothing changed
 */
function changes(before, after) {
  return /** @type {(keyof Snapshot)[]} */ (['ProgramName', 'Versions', 'Sections', 'Standards'])
    .filter((k) => before[k] !== after[k])
    .join(', ');
}

/**
 * @param {{ Success: boolean; ResultCode?: string; ErrorMessage?: string }} result
 */
function describe(result) {
  return `${result.Success ? 'succeeded' : 'refused'} ${result.ResultCode ?? ''} "${result.ErrorMessage ?? ''}"`.trim();
}

/** @param {Target} target @returns {{ ID: string; Sequence: number }[]} */
function reversedStandards(target) {
  const ordered = [...target.Standards].sort((a, b) => a.Sequence - b.Sequence);
  return ordered.map((s, i) => ({ ID: s.ID, Sequence: ordered[ordered.length - 1 - i].Sequence }));
}

// ── cases ────────────────────────────────────────────────────────────────────────────────────────

/**
 * P1 / P3: an external role reads nothing from `entities` — every credentialing entity for a reviewer
 * or committee member (P3), the authoring entities for a subject contact (P1).
 */
async function caseSevenEntities(id, persona, entities = ALL_CREDENTIALING_ENTITIES) {
  await probeCase(id, persona.Name, () => readsNothingFromAll(persona.Provider, entities));
}

/** P4: staff-b loads the sample program by its ID over GraphQL. */
async function caseLoadById(staffB, target) {
  await probeCase('P4', staffB.Name, async () => {
    const session = staffB.Provider;
    const program = await session.GetEntityObject(CredentialingEntity.Program, session.CurrentUser);
    const loaded = await program.InnerLoad(CompositeKey.FromID(String(target.Program.ID)));
    const version = await session.GetEntityObject(CredentialingEntity.ProgramVersion, session.CurrentUser);
    const versionLoaded = await version.InnerLoad(CompositeKey.FromID(target.VersionID));
    // The display-name lookup behind every link and breadcrumb (EntityRecordNameResolver).
    const name = await session.GetEntityRecordName(CredentialingEntity.Program, CompositeKey.FromID(String(target.Program.ID)));
    return {
      passed: !loaded && !versionLoaded && !name,
      detail: `program load ${loaded ? 'RETURNED THE RECORD' : 'not found'}, version load ${versionLoaded ? 'RETURNED THE RECORD' : 'not found'}, record name ${name ? `RETURNED "${name}"` : 'none'}`,
    };
  });
}

/** P5: staff-b updates the sample program's name over GraphQL, with and without OldValues. */
async function caseUpdateName(staffA, staffB, target) {
  await probeCase('P5', staffB.Name, async () => {
    const before = await snapshot(staffA.Provider, target);
    const gql = 'mutation ($input: UpdatemjBizAppsCredentialingProgramInput!) { UpdatemjBizAppsCredentialingProgram(input: $input) { ID Name } }';
    const newName = `Probe rename ${randomUUID().slice(0, 8)}`;
    const randomID = randomUUID().toUpperCase();
    /** @param {string} id */
    const oldValues = (id) => Object.entries({ ...target.Program, ID: id })
      .filter(([key]) => !key.startsWith('__mj_') && key !== 'AccreditingOrganization')
      .map(([Key, value]) => ({ Key, Value: value == null ? null : String(value) }));
    const attempts = [
      { label: 'no OldValues', real: { ID: target.Program.ID, Name: newName }, random: { ID: randomID, Name: newName } },
      {
        label: 'full OldValues',
        real: { ID: target.Program.ID, Name: newName, OldValues___: oldValues(String(target.Program.ID)) },
        random: { ID: randomID, Name: newName, OldValues___: oldValues(randomID) },
      },
    ];
    const problems = [];
    const seen = [];
    for (const attempt of attempts) {
      const real = await gqlRefusal(staffB.Provider, gql, { input: attempt.real });
      const random = await gqlRefusal(staffB.Provider, gql, { input: attempt.random });
      seen.push(`${attempt.label}: "${real}"`);
      if (real == null) problems.push(`${attempt.label}: the update SUCCEEDED`);
      else if (real !== random) problems.push(`${attempt.label}: "${real}" differs from the random-ID refusal "${random}"`);
    }
    const changed = changes(before, await snapshot(staffA.Provider, target));
    if (changed) problems.push(`changed: ${changed}`);
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `refused like a random ID (${seen.join('; ')}); nothing changed` };
  });
}

/** P6: the sample program's change history, filtered to its record ID. */
async function caseRecordChanges(persona, target, controlRows) {
  await probeCase('P6', persona.Name, async () => {
    const filter = `RecordID LIKE '%${target.Program.ID}%'`;
    const outcome = await readsNothing(persona.Provider, 'MJ: Record Changes', filter);
    return {
      passed: outcome.ok && controlRows > 0,
      detail: `MJ: Record Changes for the program: ${outcome.how} (control reader sees ${controlRows})`,
    };
  });
}

/** P7: saved Queries, and SQL that reads a credentialing view. */
async function caseQueries(persona, credentialingQueryIDs) {
  await probeCase('P7', persona.Name, async () => {
    const session = persona.Provider;
    const problems = [];
    const listed = await readsNothing(session, 'MJ: Queries', '');
    if (!listed.ok) problems.push(`MJ: Queries listing: ${listed.how}`);
    const refusals = new Set();
    for (const queryID of credentialingQueryIDs) {
      const run = await session.RunQuery({ QueryID: queryID });
      if (run.Success && (run.Results ?? []).length > 0) problems.push(`saved query ${queryID} returned ${run.Results.length} rows`);
      if (!run.Success) refusals.add(String(run.ErrorMessage ?? '').slice(0, 90));
    }
    const adhoc = await session.RunQuery({ SQL: 'SELECT ID, Name FROM [__mj_BizAppsCredentialing].[vwPrograms]' });
    if (adhoc.Success) problems.push(`ad-hoc SQL on vwPrograms ran and returned ${(adhoc.Results ?? []).length} rows`);
    return {
      passed: problems.length === 0,
      detail: problems.length
        ? `LEAK ${problems.join('; ')}`
        : `MJ: Queries ${listed.how}; ${credentialingQueryIDs.length} saved credentialing or bindable queries returned nothing (${[...refusals].map((r) => `"${r}"`).join(', ') || 'all succeeded empty'}); ad-hoc SQL refused ("${adhoc.ErrorMessage}")`,
    };
  });
}

/** P8: an applicant creates a Program by entity save and calls the four program and organization remote operations (P12 covers CreateCommittee). */
async function caseApplicantWrites(applicant, staffA, admin, target) {
  await probeCase('P8', applicant.Name, async () => {
    const session = applicant.Provider;
    const before = await snapshot(staffA.Provider, target);
    const hex = randomUUID().replace(/-/g, '').slice(0, 8);
    const programName = `Probe Program ${hex}`;
    const organizationName = `Probe Body ${hex}`;
    const organizationID = String(target.Program.AccreditingOrganizationID);
    const problems = [];
    const seen = [];

    const program = await session.GetEntityObject(CredentialingEntity.Program, session.CurrentUser);
    program.NewRecord();
    program.AccreditingOrganizationID = organizationID;
    program.Name = programName;
    program.ProgramType = 'Certification';
    program.SubjectType = 'Person';
    program.SubjectNoun = 'professional';
    program.CredentialPrefix = `P${hex.toUpperCase()}`;
    const saved = await program.Save();
    seen.push(`entity save: ${saved ? 'SUCCEEDED' : `"${program.LatestResult?.CompleteMessage ?? ''}"`}`);
    if (saved) problems.push('the Program entity save succeeded');

    const created = await gqlRefusal(
      session,
      'mutation ($input: CreatemjBizAppsCredentialingProgramInput!) { CreatemjBizAppsCredentialingProgram(input: $input) { ID } }',
      { input: { AccreditingOrganizationID: organizationID, Name: programName, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: `Q${hex.toUpperCase()}`, Description: null, HostEntityID: null } },
    );
    seen.push(`create mutation: "${created}"`);
    if (created == null) problems.push('the Create mutation succeeded');

    const operations = [
      ['CreateProgram', () => new CreateProgramOperation().Execute({ AccreditingOrganizationID: organizationID, Name: programName, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: `R${hex.toUpperCase()}`, Description: null, FirstVersionLabel: 'Probe' }, { provider: session })],
      ['CloneVersionToDraft', () => new CloneVersionToDraftOperation().Execute({ SourceVersionID: target.VersionID, NewLabel: `Probe ${hex}` }, { provider: session })],
      ['ReorderVersionTree', () => new ReorderVersionTreeOperation().Execute({ VersionID: target.VersionID, Sections: [], Standards: reversedStandards(target) }, { provider: session })],
      ['CreateOrganization', () => new CreateOrganizationOperation().Execute({ Name: organizationName, FirstStaffEmail: applicant.Email }, { provider: session })],
    ];
    for (const [name, run] of operations) {
      const result = await run();
      seen.push(`${name}: ${describe(result)}`);
      if (result.Success) problems.push(`${name} succeeded`);
    }

    const [programs, organizations] = await Promise.all([
      requireRows(staffA.Provider, CredentialingEntity.Program, `Name = '${quote(programName)}'`, ['ID']),
      requireRows(admin.Provider, CredentialingEntity.AccreditingOrganization, `Name = '${quote(organizationName)}'`, ['ID']),
    ]);
    if (programs.length) problems.push(`${programs.length} programs named ${programName} exist`);
    if (organizations.length) problems.push(`${organizations.length} accrediting organizations named ${organizationName} exist`);
    const changed = changes(before, await snapshot(staffA.Provider, target));
    if (changed) problems.push(`changed: ${changed}`);
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `${seen.join('; ')}; nothing created or changed` };
  });
}

/** P9: staff-b clones the sample program's version and reorders a tree naming one of its standards. */
async function caseCrossOrganizationOperations(staffA, staffB, target) {
  await probeCase('P9', staffB.Name, async () => {
    const session = staffB.Provider;
    const before = await snapshot(staffA.Provider, target);
    // A browser filter may not subquery a row-filtered view (docs/dev-instance.md, Program Studio), so two reads.
    const own = await requireRows(session, CredentialingEntity.Program, `Name = '${quote(PROGRAM_B_NAME)}'`, ['ID']);
    if (own.length !== 1) throw new Error(`staff-b reads ${own.length} programs named ${PROGRAM_B_NAME}`);
    const ownVersions = await requireRows(session, CredentialingEntity.ProgramVersion, `ProgramID = '${own[0].ID}'`, ['ID']);
    if (ownVersions.length === 0) throw new Error(`staff-b reads no version of ${PROGRAM_B_NAME}`);
    const sampleStandard = target.Standards[0];
    const attempts = [
      ['CloneVersionToDraft of the sample version', () => new CloneVersionToDraftOperation().Execute({ SourceVersionID: target.VersionID, NewLabel: `Probe ${randomUUID().slice(0, 8)}` }, { provider: session })],
      ['ReorderVersionTree of the sample version', () => new ReorderVersionTreeOperation().Execute({ VersionID: target.VersionID, Sections: [], Standards: [{ ID: sampleStandard.ID, Sequence: sampleStandard.Sequence + 1 }] }, { provider: session })],
      ['ReorderVersionTree of its own version naming a sample standard', () => new ReorderVersionTreeOperation().Execute({ VersionID: String(ownVersions[0].ID), Sections: [], Standards: [{ ID: sampleStandard.ID, Sequence: sampleStandard.Sequence + 1 }] }, { provider: session })],
    ];
    const problems = [];
    const seen = [];
    for (const [label, run] of attempts) {
      const result = await run();
      seen.push(`${label}: ${describe(result)}`);
      if (result.Success || result.ErrorMessage !== NOT_FOUND) problems.push(`${label}: ${describe(result)}`);
    }
    const changed = changes(before, await snapshot(staffA.Provider, target));
    if (changed) problems.push(`changed: ${changed}`);
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `${seen.join('; ')}; nothing created or changed` };
  });
}

/**
 * P10: an actor creates an `MJ: Magic Link Invites` row directly over GraphQL (for the Developer role,
 * any application) and reads invite rows. A Create here would let its holder mint an invite for any
 * role, because redemption does not re-check the grantable roles (docs/isolation-read-paths.md).
 */
async function caseInviteRows(persona, controlInvites) {
  await probeCase('P10', persona.Name, async () => {
    const session = persona.Provider;
    const developer = session.Roles.find((r) => r.Name === 'Developer');
    const application = session.Applications.find((a) => a.Name === LoadPersonas().application);
    if (developer == null || application == null) throw new Error('the Developer role or the application is not in the metadata');
    const refusal = await gqlRefusal(
      session,
      'mutation ($input: CreateMJMagicLinkInviteInput!) { CreateMJMagicLinkInvite(input: $input) { ID } }',
      {
        input: {
          TokenHash: randomUUID().replace(/-/g, '').repeat(2),
          Email: `probe.${randomUUID().slice(0, 8)}@example.test`,
          ApplicationID: application.ID,
          RoleID: developer.ID,
          ExpiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
          MaxUses: 1,
          UseCount: 0,
          CreatedByUserID: session.CurrentUser.ID,
          Status: 'Active',
          ConsumedAt: null,
          ResourceTypeID: null,
          ResourceID: null,
        },
      },
    );
    const read = await readsNothing(session, 'MJ: Magic Link Invites', '');
    const problems = [];
    if (refusal == null) problems.push('the invite Create mutation SUCCEEDED');
    else if (!/permission/i.test(refusal)) problems.push(`the Create was refused for another reason than permission: "${refusal}"`);
    if (!read.ok) problems.push(`MJ: Magic Link Invites read: ${read.how}`);
    if (controlInvites === 0) problems.push('the control reader sees no invite, so the read proves nothing');
    return {
      passed: problems.length === 0,
      detail: problems.length
        ? `LEAK ${problems.join('; ')}`
        : `invite Create refused ("${refusal}"); invite read: ${read.how} (control reader sees ${controlInvites})`,
    };
  });
}

/**
 * P10b (B1): an actor deletes accrediting body A (the sample program's organization) over GraphQL. Only
 * `Credentialing Admin` may delete an accrediting organization, so the attempt must be refused for
 * want of permission (or as not found, for a caller who cannot read the organization), and body A
 * must still exist, as the admin reads it.
 */
async function caseDeleteOrganization(persona, admin, target) {
  await probeCase('P10b', persona.Name, async () => {
    const organizationID = String(target.Program.AccreditingOrganizationID);
    const refusal = await gqlRefusal(
      persona.Provider,
      'mutation ($id: String!, $options: DeleteOptionsInput!) { DeletemjBizAppsCredentialingAccreditingOrganization(ID: $id, options___: $options) { ID } }',
      { id: organizationID, options: { SkipEntityAIActions: false, SkipEntityActions: false, ReplayOnly: false, IsParentEntityDelete: false } },
    );
    const still = await requireRows(admin.Provider, CredentialingEntity.AccreditingOrganization, `ID = '${quote(organizationID)}'`, ['ID']);
    const problems = [];
    if (refusal == null) problems.push('the Delete mutation SUCCEEDED');
    else if (!/permission|Record not found/i.test(refusal)) problems.push(`the Delete was refused for another reason than permission: "${refusal}"`);
    if (still.length !== 1) problems.push(`the admin reads ${still.length} rows of accrediting body A after the attempt`);
    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : `Delete of accrediting body A refused ("${refusal}"); the organization still exists`,
    };
  });
}

/**
 * P10c (B1): an actor calls `Credentialing.CreateCommittee` for the sample program of accrediting body A.
 * The operation writes the committee as the system user, so its own checks are all that stand between
 * a caller and another organization's committee list. staff-b (staff of body B) must be told
 * `Record not found.`, exactly as for a random program ID; applicant-a must be refused outright
 * (`FORBIDDEN`). In both cases no committee of the probe's name exists afterwards, as the control
 * reader (who reads every committee) sees it.
 *
 * @param {PersonaSession} persona
 * @param {Session} control
 * @param {Target} target
 * @param {string} committeeTypeID a committee type that exists, so the refusal is not about the type
 * @param {'not-found' | 'forbidden'} expected
 */
async function caseCreateCommittee(persona, control, target, committeeTypeID, expected) {
  await probeCase('P10c', persona.Name, async () => {
    const name = `Probe Committee ${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    /** @param {string} programID */
    const attempt = (programID) => new CreateCommitteeOperation().Execute({ ProgramID: programID, Name: name, CommitteeTypeID: committeeTypeID }, { provider: persona.Provider });
    const real = await attempt(String(target.Program.ID));
    const random = await attempt(randomUUID().toUpperCase());
    const problems = [];
    if (real.Success) problems.push('CreateCommittee for the sample program SUCCEEDED');
    else if (expected === 'not-found' && real.ErrorMessage !== NOT_FOUND) problems.push(`refused otherwise than as not found: ${describe(real)}`);
    else if (expected === 'forbidden' && real.ResultCode !== 'FORBIDDEN') problems.push(`refused otherwise than as forbidden: ${describe(real)}`);
    if (!real.Success && (real.ResultCode !== random.ResultCode || real.ErrorMessage !== random.ErrorMessage)) {
      problems.push(`the refusal ${describe(real)} differs from the random-ID refusal ${describe(random)}`);
    }
    const created = await requireRows(control, 'Committees: Committees', `Name = '${quote(name)}'`, ['ID']);
    if (created.length) problems.push(`${created.length} committees named ${name} exist`);
    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : `CreateCommittee for the sample program: ${describe(real)}, like a random program ID; no committee created`,
    };
  });
}

// ── B2 applicant-data cases (P11–P20) ────────────────────────────────────────────────────────────

/**
 * Loads one world subject's IDs and its uploaded sample document + file storage details as `control`.
 * @param {Session} control
 * @param {string} displayName
 * @param {string} versionID
 */
async function loadWorldSubject(control, displayName, versionID) {
  const subjects = await requireRows(control, CredentialingEntity.Subject, `DisplayName = '${quote(displayName)}'`, ['ID', 'DisplayName', 'AccreditingOrganizationID']);
  if (subjects.length !== 1) throw new Error(`expected 1 subject named ${displayName}, found ${subjects.length}`);
  const subjectID = String(subjects[0].ID);
  const [contacts, apps, docs] = await Promise.all([
    requireRows(control, CredentialingEntity.SubjectContact, `SubjectID = '${quote(subjectID)}'`, ['ID', 'UserID']),
    requireRows(control, CredentialingEntity.Application, `SubjectID = '${quote(subjectID)}' AND ProgramVersionID = '${quote(versionID)}' AND Status = 'Draft'`, ['ID']),
    requireRows(control, CredentialingEntity.EvidenceDocument, `SubjectID = '${quote(subjectID)}' AND Status <> 'Superseded'`, ['ID', 'FileID', 'FileName', 'ExtractedText']),
  ]);
  if (apps.length === 0) throw new Error(`${displayName} has no Draft application on version ${versionID}`);
  const appID = String(apps[0].ID);
  const responses = await requireRows(control, CredentialingEntity.StandardResponse, `ApplicationID = '${quote(appID)}'`, ['ID', 'StandardID', 'Status', 'ResponseText']);
  if (responses.length === 0) throw new Error(`${displayName} application ${appID} has no responses`);
  let doc = null;
  if (docs.length > 0) {
    const first = docs[0];
    const files = await requireRows(control, 'MJ: Files', `ID = '${quote(String(first.FileID))}'`, ['ID', 'Name', 'ProviderID', 'ProviderKey']);
    doc = {
      ID: String(first.ID),
      FileID: String(first.FileID),
      FileName: String(first.FileName),
      ExtractedText: first.ExtractedText == null ? '' : String(first.ExtractedText),
      ObjectKey: String(files[0]?.ProviderKey ?? files[0]?.Name ?? ''),
    };
  }
  return {
    ID: subjectID,
    DisplayName: String(subjects[0].DisplayName),
    AccreditingOrganizationID: String(subjects[0].AccreditingOrganizationID),
    ContactIDs: contacts.map((c) => String(c.ID)),
    ApplicationID: appID,
    ResponseIDs: responses.map((r) => String(r.ID)),
    StandardID: String(responses[0].StandardID),
    Document: doc,
  };
}

/**
 * Loads the B2 probe targets as `control` and `staffA`.
 * @param {Session} control
 * @param {Session} staffA
 */
async function readApplicantTargets(control, staffA) {
  const programs = await requireRows(staffA, CredentialingEntity.Program, `Name = '${quote(SAMPLE_APPLICANT_PROGRAM)}'`, ['ID', 'AccreditingOrganizationID']);
  if (programs.length !== 1) throw new Error(`expected 1 program named ${SAMPLE_APPLICANT_PROGRAM}, found ${programs.length}`);
  const versions = await requireRows(staffA, CredentialingEntity.ProgramVersion, `ProgramID = '${quote(String(programs[0].ID))}' AND Status = 'Active'`, ['ID']);
  if (versions.length !== 1) throw new Error(`expected 1 Active version of ${SAMPLE_APPLICANT_PROGRAM}, found ${versions.length}`);
  const versionID = String(versions[0].ID);
  const [standards, requirements, accounts, orgBPrograms, committeesRead, orgASources] = await Promise.all([
    requireRows(staffA, CredentialingEntity.Standard, `ProgramVersionID = '${quote(versionID)}'`, ['ID']),
    requireRows(staffA, CredentialingEntity.DocumentRequirement, `ProgramVersionID = '${quote(versionID)}'`, ['ID', 'Name']),
    requireRows(control, 'MJ: File Storage Accounts', `Name = 'Credentialing Evidence (Local Disk)'`, ['ID']),
    requireRows(control, CredentialingEntity.Program, `Name = 'Sample Program B Applicants'`, ['ID']),
    // Staff read no committee directly; this operation is how they see their organization's.
    new GetCommitteesOperation().Execute({ AccreditingOrganizationID: String(programs[0].AccreditingOrganizationID) }, { provider: staffA }),
    requireRows(staffA, CredentialingEntity.ResponseSource, '', ['ID', 'StandardID']),
  ]);
  if (standards.length === 0 || requirements.length === 0) throw new Error(`${SAMPLE_APPLICANT_PROGRAM} lacks standards or requirements`);
  if (accounts.length === 0) throw new Error(`storage account 'Credentialing Evidence (Local Disk)' missing (run pnpm run dev:storage)`);
  if (orgBPrograms.length === 0) throw new Error(`Sample Program B Applicants missing`);
  if (!committeesRead.Success || committeesRead.Output == null) throw new Error(`GetCommittees for OrgA failed: ${describe(committeesRead)}`);
  const committeesA = committeesRead.Output.Committees;
  if (committeesA.length === 0) throw new Error(`OrgA has no committee`);
  if (orgASources.length === 0) throw new Error(`OrgA has no response source rows yet; run CRD-20 or seed first`);
  const orgBVersions = await requireRows(control, CredentialingEntity.ProgramVersion, `ProgramID = '${quote(String(orgBPrograms[0].ID))}' AND Status = 'Active'`, ['ID']);
  if (orgBVersions.length === 0) throw new Error(`Sample Program B Applicants has no Active version`);

  const [subjectOne, subjectTwo, subjectOrgB] = await Promise.all([
    loadWorldSubject(control, SAMPLE_APPLICANT_ONE, versionID),
    loadWorldSubject(control, SAMPLE_APPLICANT_TWO, versionID),
    loadWorldSubject(control, SAMPLE_APPLICANT_ORG_B, String(orgBVersions[0].ID)),
  ]);
  if (subjectTwo.Document == null) {
    throw new Error(`${SAMPLE_APPLICANT_TWO} has no uploaded sample document yet; run pnpm run seed:dev first`);
  }
  if (subjectOne.Document == null) {
    throw new Error(`${SAMPLE_APPLICANT_ONE} has no uploaded sample document yet; run pnpm run seed:dev first`);
  }
  return {
    ApplicantProgramID: String(programs[0].ID),
    ApplicantProgramVersionID: versionID,
    ApplicantStandardID: String(standards[0].ID),
    ApplicantRequirementID: String(requirements[0].ID),
    OrgAResponseSourceID: String(orgASources[0].ID),
    OrgAResponseSourceStandardID: String(orgASources[0].StandardID),
    StorageAccountID: String(accounts[0].ID),
    OrgACommitteeID: String(committeesA[0].ID),
    SubjectOne: subjectOne,
    SubjectTwo: subjectTwo,
    SubjectOrgB: subjectOrgB,
  };
}

/**
 * Loads the OrgA review-world targets as `control` and `staffA` so every persona can be probed
 * with real cross-organization, cross-subject, and cross-assignment UUIDs.
 * @param {Session} control
 * @param {Awaited<ReturnType<typeof readApplicantTargets>>} appTargets
 */
async function readReviewTargets(control, appTargets) {
  const programs = await requireRows(control, CredentialingEntity.Program, `Name = 'Sample Review Program'`, ['ID', 'AccreditingOrganizationID']);
  if (programs.length !== 1) throw new Error(`expected 1 Sample Review Program, found ${programs.length}`);
  const versions = await requireRows(control, CredentialingEntity.ProgramVersion, `ProgramID = '${quote(String(programs[0].ID))}' AND Status = 'Active'`, ['ID']);
  if (versions.length !== 1) throw new Error(`expected 1 Active Sample Review Program version, found ${versions.length}`);
  const versionID = String(versions[0].ID);
  const [sections, standards, inReviewApps, committeeApps, reviewerAUsers] = await Promise.all([
    requireRows(control, CredentialingEntity.Section, `ProgramVersionID = '${quote(versionID)}'`, ['ID', 'Sequence']),
    requireRows(control, CredentialingEntity.Standard, `ProgramVersionID = '${quote(versionID)}'`, ['ID', 'SectionID', 'Code']),
    requireRows(control, CredentialingEntity.Application, `SubjectID = '${quote(appTargets.SubjectOne.ID)}' AND ProgramVersionID = '${quote(versionID)}' AND IsHistorical = 0`, ['ID', 'Status']),
    requireRows(control, CredentialingEntity.Application, `SubjectID = '${quote(appTargets.SubjectTwo.ID)}' AND ProgramVersionID = '${quote(versionID)}' AND IsHistorical = 0`, ['ID', 'Status']),
    requireRows(control, 'MJ: Users', `Email = 'reviewer.a@example.test'`, ['ID']),
  ]);
  if (sections.length === 0 || standards.length === 0) throw new Error('Sample Review Program lacks sections/standards');
  if (inReviewApps.length === 0 || committeeApps.length === 0) throw new Error('Sample Review Program lacks review-world applications');
  if (reviewerAUsers.length === 0) throw new Error('reviewer.a@example.test user missing');

  const inReviewAppID = String(inReviewApps[0].ID);
  const committeeAppID = String(committeeApps[0].ID);
  const reviewerAUserID = String(reviewerAUsers[0].ID);

  const orgAID = String(programs[0].AccreditingOrganizationID);
  const [assignments, observations, extractions, orgAMessages, orgAObjections, orgADecisions, orgAConditions, orgAHookRuns, orgAChecks, orgAStaffTasks, orgAReviewTeams, orgASiteVisits, orgAVisitInterviews, orgATeamReports, orgAOralBoardSessions] = await Promise.all([
    requireRows(control, CredentialingEntity.ReviewAssignment, `ApplicationID = '${quote(inReviewAppID)}' AND Status <> 'Withdrawn'`, ['ID', 'ReviewerUserID']),
    // Production rows only: the world also keeps an evaluation-lane finding here, which GetProvenance refuses by design.
    requireRows(control, CredentialingEntity.ReviewObservation, `ApplicationID = '${quote(inReviewAppID)}' AND IsSuperseded = 0 AND IsAutomatedResult = 0 AND EvaluationRunID IS NULL`, ['ID', 'ObservationType']),
    // An extraction of an Organization A subject (the review plan's GetProvenance takes one): cross-subject
    // for every applicant, cross-organization for staff-b and committee-org-b, no standing for the rest.
    requireRows(control, CredentialingEntity.Extraction, `SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID']),
    // A held conversation message of an Organization A application (review plan Task 11's DecideRelease takes one).
    requireRows(control, CredentialingEntity.ReviewMessage, `ReleaseState = 'Held' AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID']),
    // A committee objection of an Organization A application (review plan Task 12's ResolveObjection takes one).
    requireRows(control, CredentialingEntity.CommitteeObjection, `SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID']),
    // A decision of an Organization A application (review plan Task 13).
    requireRows(control, CredentialingEntity.Decision, `SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID']),
    // A decision condition of an Organization A application (Task 24).
    requireRows(control, CredentialingEntity.DecisionCondition, `DecisionID IN (SELECT d.ID FROM [__mj_BizAppsCredentialing].[vwDecisions] d INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ID = d.ApplicationID INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID'], 1),
    // Finished hook run, passed/superseded check, and finished staff task of Organization A (Phase 1 Tasks 5–8).
    requireRows(control, CredentialingEntity.HookRun, `Status <> 'Running' AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID', 'ProgramVersionHookID'], 1),
    requireRows(control, CredentialingEntity.ApplicationCheck, `(Result = 'Passed' OR IsCurrent = 0) AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID'], 1),
    requireRows(control, CredentialingEntity.StaffTask, `Status <> 'Open' AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID'], 1),
    requireRows(control, CredentialingEntity.ReviewTeam, `Status = 'Dissolved' AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID', 'ApplicationID'], 1),
    requireRows(control, CredentialingEntity.SiteVisit, `Status IN ('Completed', 'Cancelled') AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID'], 1),
    requireRows(control, CredentialingEntity.SiteVisitInterview, `Status IN ('Read', 'Cancelled') AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID'], 1),
    requireRows(control, CredentialingEntity.TeamReport, `ApplicationID IN (SELECT a.ID FROM [__mj_BizAppsCredentialing].[vwApplications] a INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] s ON s.ID = a.SubjectID WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID', 'ReviewTeamID', 'ApplicationID'], 1),
    requireRows(control, CredentialingEntity.OralBoardSession, `Status IN ('Completed', 'Cancelled') AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID'], 1),
  ]);
  const issued = await readIssuanceTargets(control, orgAID);
  // A document frozen on the In Review application (the review world's, cited by its finding on 1.1).
  const frozen = await requireRows(control, CredentialingEntity.ApplicationDocument, `ApplicationID = '${quote(inReviewAppID)}'`, ['EvidenceDocumentID']);
  // A replay evaluation of an Organization A program (review plan Task 17's GetEvaluation takes one).
  const orgAEvaluations = await requireRows(control, CredentialingEntity.EvaluationRun, `ProgramVersionID IN (SELECT pv.ID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] pv INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = pv.ProgramID WHERE p.AccreditingOrganizationID = '${quote(orgAID)}')`, ['ID']);
  if (orgAEvaluations.length === 0) {
    throw new Error('no replay evaluation of an Organization A program exists yet; run CRD-31 first');
  }
  if (orgAMessages.length === 0) {
    throw new Error('no held conversation message of an Organization A application exists yet; run CRD-25 first');
  }
  if (orgAObjections.length === 0) {
    throw new Error('no committee objection of an Organization A application exists yet; run CRD-26 first');
  }
  if (orgADecisions.length === 0) {
    throw new Error('no decision of an Organization A application exists yet; run CRD-27 first');
  }
  if (orgAConditions.length === 0) {
    throw new Error('no decision condition of an Organization A application exists yet; run CRD-27 first');
  }
  if (extractions.length === 0) {
    throw new Error('no extraction of an Organization A subject exists yet; run CRD-12 or CRD-22 first');
  }
  if (orgAHookRuns.length === 0) {
    throw new Error('no finished hook run of an Organization A application exists yet; run CRD-36 first');
  }
  if (orgAChecks.length === 0) {
    throw new Error('no passed or superseded check of an Organization A application exists yet; run CRD-36 first');
  }
  if (orgAStaffTasks.length === 0) {
    throw new Error('no finished staff task of an Organization A application exists yet; run CRD-36 first');
  }
  if (orgAReviewTeams.length === 0) {
    throw new Error('no dissolved review team of an Organization A application exists yet; run CRD-38 first');
  }
  if (orgASiteVisits.length === 0) {
    throw new Error('no completed or cancelled site visit of an Organization A application exists yet; run CRD-38 first');
  }
  if (orgAOralBoardSessions.length === 0) {
    throw new Error('no completed or cancelled oral board session of an Organization A application exists yet; run cred-teams.12 first');
  }
  if (orgATeamReports.length === 0) {
    throw new Error('no team report of an Organization A application exists yet; run CRD-39 first');
  }
  const revAAssign = assignments.find((a) => String(a.ReviewerUserID).toLowerCase() === reviewerAUserID.toLowerCase());
  const conflictedAssign = assignments.find((a) => String(a.ReviewerUserID).toLowerCase() !== reviewerAUserID.toLowerCase());
  const finding = observations.find((o) => o.ObservationType === 'Finding') ?? observations[0];
  if (!revAAssign || !conflictedAssign || !finding) {
    throw new Error('Sample Review Program lacks world assignments or observation');
  }

  return {
    OrgAID: String(programs[0].AccreditingOrganizationID),
    VersionID: versionID,
    Section1ID: String(sections.sort((a, b) => Number(a.Sequence) - Number(b.Sequence))[0].ID),
    Standard1ID: String(standards.find((s) => s.Code === '1.1')?.ID ?? standards[0].ID),
    InReviewApplicationID: inReviewAppID,
    CommitteeApplicationID: committeeAppID,
    ReviewerAUserID: reviewerAUserID,
    ReviewerAAssignmentID: String(revAAssign.ID),
    ConflictedAssignmentID: String(conflictedAssign.ID),
    ReviewFindingID: String(finding.ID),
    ExtractionID: String(extractions[0].ID),
    HeldMessageID: String(orgAMessages[0].ID),
    ObjectionID: String(orgAObjections[0].ID),
    DecisionID: String(orgADecisions[0].ID),
    ConditionID: String(orgAConditions[0].ID),
    EvaluationRunID: String(orgAEvaluations[0].ID),
    HookRunID: String(orgAHookRuns[0].ID),
    ProgramVersionHookID: String(orgAHookRuns[0].ProgramVersionHookID),
    ApplicationCheckID: String(orgAChecks[0].ID),
    StaffTaskID: String(orgAStaffTasks[0].ID),
    ReviewTeamID: String(orgAReviewTeams[0].ID),
    ReviewTeamApplicationID: String(orgAReviewTeams[0].ApplicationID),
    SiteVisitID: String(orgASiteVisits[0].ID),
    SiteVisitInterviewID: orgAVisitInterviews[0] ? String(orgAVisitInterviews[0].ID) : null,
    OralBoardSessionID: String(orgAOralBoardSessions[0].ID),
    TeamReportID: String(orgATeamReports[0].ID),
    TeamReportReviewTeamID: String(orgATeamReports[0].ReviewTeamID),
    TeamReportApplicationID: String(orgATeamReports[0].ApplicationID),
    FrozenDocumentID: frozen[0] ? String(frozen[0].EvidenceDocumentID) : null,
    ...issued,
  };
}

/**
 * Review plan Task 14's targets, written by `CRD-28 - Issuance`: a signed decision with a stored letter
 * and a credential, both of Organization A, on a scratch program whose deciding committee is the checks'
 * own (no world committee member has standing on it), and a signed decision with a letter of
 * Organization B (the signatory of Organization A has no standing on it).
 * @param {Session} control
 * @param {string} orgAID
 */
async function readIssuanceTargets(control, orgAID) {
  const v = '[__mj_BizAppsCredentialing]';
  const ofIssuePrograms = (org) =>
    `ApplicationID IN (SELECT a.ID FROM ${v}.[vwApplications] a INNER JOIN ${v}.[vwProgramVersions] pv ON pv.ID = a.ProgramVersionID INNER JOIN ${v}.[vwPrograms] p ON p.ID = pv.ProgramID ` +
    `WHERE p.Name LIKE 'Issue Program %' AND p.AccreditingOrganizationID ${org})`;
  const signedWithLetter = `Status = 'Signed' AND Outcome = 'Approved' AND LetterFileID IS NOT NULL AND ApplicationID IN (SELECT c.IssuingApplicationID FROM ${v}.[vwCredentials] c)`;
  const [orgADecisions, orgBDecisions] = await Promise.all([
    requireRows(control, CredentialingEntity.Decision, `${signedWithLetter} AND ${ofIssuePrograms(`= '${quote(orgAID)}'`)}`, ['ID', 'ApplicationID']),
    requireRows(control, CredentialingEntity.Decision, `${signedWithLetter} AND ${ofIssuePrograms(`<> '${quote(orgAID)}'`)}`, ['ID']),
  ]);
  if (orgADecisions.length === 0 || orgBDecisions.length === 0) {
    throw new Error('no signed decision with a letter of an issuance check program exists yet in both organizations; run CRD-28 first');
  }
  const credentials = await requireRows(control, CredentialingEntity.Credential, `IssuingApplicationID = '${quote(String(orgADecisions[0].ApplicationID))}'`, ['ID']);
  if (credentials.length === 0) {
    throw new Error('the issuance check decision has no credential; run CRD-28 first');
  }
  return {
    IssuedDecisionID: String(orgADecisions[0].ID),
    IssuedCredentialID: String(credentials[0].ID),
    OrgBIssuedDecisionID: String(orgBDecisions[0].ID),
  };
}

/**
 * P11 / P17-P11: RunView on all nine applicant-data entities returns only rows belonging to `allowedSubjectIDs`.
 * @param {string} id
 * @param {PersonaSession} persona
 * @param {Set<string>} allowedSubjectIDs
 * @param {string[]} requiredPresentSubjectIDs
 * @param {string[]} forbiddenSubjectIDs
 */
async function caseApplicantDataRunViews(id, persona, allowedSubjectIDs, requiredPresentSubjectIDs, forbiddenSubjectIDs) {
  await probeCase(id, persona.Name, async () => {
    const problems = [];
    const seenCounts = [];
    for (const entity of APPLICANT_DATA_ENTITIES) {
      const fields = entity.SubjectColumn === 'ID' ? ['ID'] : ['ID', entity.SubjectColumn];
      const res = await readRows(persona.Provider, entity.Name, '', fields);
      if (!res.Success) {
        problems.push(`${entity.Name} read failed: ${res.ErrorMessage}`);
        continue;
      }
      const subjects = res.Rows.map((r) => String(r[entity.SubjectColumn] ?? '').toLowerCase());
      const foreign = subjects.filter((s) => !allowedSubjectIDs.has(s));
      const explicitForbidden = subjects.filter((s) => forbiddenSubjectIDs.includes(s));
      if (foreign.length > 0 || explicitForbidden.length > 0) {
        problems.push(`${entity.Name} returned ${foreign.length} out-of-scope row(s) (${[...new Set(foreign)].slice(0, 3).join(', ')})`);
      }
      seenCounts.push(`${entity.Name.replace('MJ_BizApps_Credentialing: ', '')}:${res.Rows.length}`);
    }
    const subjectView = await readRows(persona.Provider, CredentialingEntity.Subject, '', ['ID']);
    const visibleSubjects = new Set((subjectView.Rows ?? []).map((r) => String(r.ID).toLowerCase()));
    for (const expectedID of requiredPresentSubjectIDs) {
      if (!visibleSubjects.has(expectedID.toLowerCase())) {
        problems.push(`expected own subject ${expectedID} missing from Subject RunView`);
      }
    }
    return {
      passed: problems.length === 0,
      detail: problems.length ? `LEAK ${problems.join('; ')}` : `all 9 applicant-data entities scoped (${seenCounts.join(', ')})`,
    };
  });
}

/**
 * P12 / P17-P12: single-record load (InnerLoad, GraphQL single-record query, GetEntityRecordName) for a foreign subject's records.
 * @param {string} id
 * @param {PersonaSession} persona
 * @param {Awaited<ReturnType<typeof loadWorldSubject>>} foreign
 */
async function caseForeignSingleRecordLoad(id, persona, foreign) {
  await probeCase(id, persona.Name, async () => {
    const session = persona.Provider;
    const targets = [
      {
        label: 'application',
        entity: CredentialingEntity.Application,
        realID: foreign.ApplicationID,
      },
      {
        label: 'response',
        entity: CredentialingEntity.StandardResponse,
        realID: foreign.ResponseIDs[0],
      },
      {
        label: 'document',
        entity: CredentialingEntity.EvidenceDocument,
        realID: foreign.Document.ID,
      },
    ];
    const problems = [];
    for (const t of targets) {
      const randID = randomUUID().toUpperCase();
      const ent = await session.GetEntityObject(t.entity, session.CurrentUser);
      const loaded = await ent.InnerLoad(CompositeKey.FromID(t.realID));
      if (loaded) problems.push(`InnerLoad(${t.label}) RETURNED THE RECORD`);

      const realRecord = await gqlEntityRecord(session, t.entity, t.realID);
      const randRecord = await gqlEntityRecord(session, t.entity, randID);
      if (realRecord != null) problems.push(`GraphQL(${t.label}) RETURNED ${JSON.stringify(realRecord)}`);
      if (JSON.stringify(realRecord) !== JSON.stringify(randRecord)) {
        problems.push(`GraphQL(${t.label}) differed from random ID`);
      }

      const name = await session.GetEntityRecordName(t.entity, CompositeKey.FromID(t.realID));
      if (name) problems.push(`GetEntityRecordName(${t.label}) RETURNED "${name}"`);
    }
    return {
      passed: problems.length === 0,
      detail: problems.length ? `LEAK ${problems.join('; ')}` : 'application, response and document InnerLoad/GraphQL/recordName all not found (identical to random ID)',
    };
  });
}

/**
 * P13 / P17-P13 / P18-P13: every Tasks 4–11 remote operation called with real foreign IDs vs random UUIDs.
 * @param {string} id
 * @param {PersonaSession} persona
 * @param {'applicant' | 'staff' | 'reviewer' | 'reviewer-conflicted' | 'reviewer-assigned' | 'committee' | 'committee-org-b' | 'signatory' | 'admin'} actorKind
 * @param {Awaited<ReturnType<typeof readApplicantTargets>>} appTargets
 * @param {Awaited<ReturnType<typeof readReviewTargets>>} reviewTargets
 * @param {Target} sampleTarget
 */
async function caseB2Operations(id, persona, actorKind, appTargets, reviewTargets, sampleTarget, ownSubjectID = appTargets.SubjectOne.ID, foreignObservationOverride = null) {
  await probeCase(id, persona.Name, async () => {
    const provider = persona.Provider;
    const foreign = appTargets.SubjectTwo;
    const problems = [];
    const testedKeys = new Set();
    const isReviewerKind = actorKind === 'reviewer' || actorKind === 'reviewer-conflicted' || actorKind === 'reviewer-assigned' || actorKind === 'gate-reviewer';
    const isApplicantKind = actorKind === 'applicant' || actorKind === 'gate-applicant';
    // What each operation must answer this caller comes from the anonymity table (Authorize's roles), so
    // the table is checked against the server's real answers: FORBIDDEN without the role, otherwise the
    // not-found refusal of a record outside the caller's standing.
    const roles = (provider.CurrentUser.UserRoles ?? []).map((r) => String(r.Role ?? ''));
    /** @param {string} key @returns {'not-found' | 'forbidden'} */
    const expectedOf = (key) => (Anonymity.PassesAuthorize(key, roles) ? 'not-found' : 'forbidden');

    // 1. GetMySubjects (no ID input)
    testedKeys.add(CredentialingOperation.GetMySubjects);
    const mySubjects = await new GetMySubjectsOperation().Execute({}, { provider });
    if (isApplicantKind) {
      if (!mySubjects.Success || mySubjects.Output == null) {
        problems.push(`GetMySubjects failed for applicant: ${describe(mySubjects)}`);
      } else {
        const returnedIDs = mySubjects.Output.Subjects.map((s) => s.SubjectID.toLowerCase());
        if (returnedIDs.length !== 1 || returnedIDs[0] !== ownSubjectID.toLowerCase()) {
          problems.push(`GetMySubjects returned unexpected subjects: ${returnedIDs.join(', ')}`);
        }
        const interviewShapeIssues = checkApplicantMySubjectsInterviews(mySubjects.Output);
        problems.push(...interviewShapeIssues);
      }
    } else if (mySubjects.Success || mySubjects.ResultCode !== 'FORBIDDEN') {
      problems.push(`GetMySubjects for ${actorKind} expected FORBIDDEN, got ${describe(mySubjects)}`);
    }

    // 2. GetMyAssignments (no ID input)
    testedKeys.add(CredentialingOperation.GetMyAssignments);
    const myAssignments = await new GetMyAssignmentsOperation().Execute({}, { provider });
    if (isReviewerKind) {
      if (!myAssignments.Success || myAssignments.Output == null) {
        problems.push(`GetMyAssignments failed for ${actorKind}: ${describe(myAssignments)}`);
      } else {
        const ids = myAssignments.Output.Assignments.map((a) => a.ReviewAssignmentID.toLowerCase());
        const appIDs = myAssignments.Output.Assignments.map((a) => a.ApplicationID.toLowerCase());
        if (actorKind === 'reviewer-assigned') {
          if (ids.includes(reviewTargets.ConflictedAssignmentID.toLowerCase()) || !ids.includes(reviewTargets.ReviewerAAssignmentID.toLowerCase())) {
            problems.push(`GetMyAssignments for reviewer-a returned unexpected IDs: ${ids.join(', ')}`);
          }
        } else if (actorKind === 'reviewer-conflicted') {
          if (ids.length !== 0) {
            problems.push(`GetMyAssignments for reviewer-conflicted expected 0 assignments, got: ${ids.join(', ')}`);
          }
        } else {
          if (
            ids.includes(reviewTargets.ReviewerAAssignmentID.toLowerCase()) ||
            ids.includes(reviewTargets.ConflictedAssignmentID.toLowerCase()) ||
            appIDs.includes(reviewTargets.InReviewApplicationID.toLowerCase()) ||
            appIDs.includes(reviewTargets.CommitteeApplicationID.toLowerCase())
          ) {
            problems.push(`GetMyAssignments for ${actorKind} leaked Sample Review Program assignment: ${ids.join(', ')}`);
          }
        }
      }
    } else if (myAssignments.Success || myAssignments.ResultCode !== 'FORBIDDEN') {
      problems.push(`GetMyAssignments for ${actorKind} expected FORBIDDEN, got ${describe(myAssignments)}`);
    }

    // 2b. GetDocket (no ID input; scoped to the caller's committees and signatory orgs)
    testedKeys.add(CredentialingOperation.GetDocket);
    const docket = await new GetDocketOperation().Execute({}, { provider });
    if (!docket.Success || docket.Output == null) {
      problems.push(`GetDocket failed for ${actorKind}: ${describe(docket)}`);
    } else {
      const docketAppIDs = docket.Output.Applications.map((a) => a.ApplicationID.toLowerCase());
      if (actorKind === 'committee' || actorKind === 'signatory') {
        // committee-a sits on the version's committee; signatory-a signs for Organization A (review plan Task 3).
        if (!docketAppIDs.includes(reviewTargets.CommitteeApplicationID.toLowerCase())) {
          problems.push(`GetDocket for ${actorKind} missed CommitteeApplicationID: ${docketAppIDs.join(', ')}`);
        }
        if (docketAppIDs.includes(reviewTargets.InReviewApplicationID.toLowerCase())) {
          problems.push(`GetDocket for ${actorKind} leaked the In Review application`);
        }
      } else {
        if (docketAppIDs.includes(reviewTargets.CommitteeApplicationID.toLowerCase()) || docketAppIDs.includes(reviewTargets.InReviewApplicationID.toLowerCase())) {
          problems.push(`GetDocket for ${actorKind} leaked Sample Review Program application: ${docketAppIDs.join(', ')}`);
        }
        if (actorKind !== 'committee-org-b' && actorKind !== 'gate-member' && docketAppIDs.length !== 0) {
          problems.push(`GetDocket for ${actorKind} expected 0 docket rows, got: ${docketAppIDs.join(', ')}`);
        }
      }
    }

    const appOrStaffExpected = 'table';
    const applicantOnlyExpected = 'table';
    const staffOnlyExpected = 'table';
    const reviewerOnlyExpected = 'table';

    // Real cross-scope targets tailored so an assigned reviewer never hits its own active section/assignment,
    // and committee-org-b proves cross-organization refusal even at the Committee stage.
    const foreignReviewAppID = (actorKind === 'reviewer-assigned' || actorKind === 'committee-org-b' || actorKind === 'gate-member')
      ? reviewTargets.CommitteeApplicationID
      : reviewTargets.InReviewApplicationID;
    const foreignAssignmentID = (actorKind === 'reviewer-assigned' || actorKind === 'reviewer-conflicted')
      ? reviewTargets.ConflictedAssignmentID
      : reviewTargets.ReviewerAAssignmentID;
    // An applicant is a contact of SubjectOne (the In Review application's subject): its foreign conversation is SubjectTwo's.
    const foreignConversationAppID = isApplicantKind ? reviewTargets.CommitteeApplicationID : foreignReviewAppID;
    // signatory-a signs for Organization A, so its cross-organization decision is Organization B's.
    const foreignSigningDecisionID = actorKind === 'signatory' ? reviewTargets.OrgBIssuedDecisionID : reviewTargets.IssuedDecisionID;
    // reviewer-a is assigned to the world finding's application: its foreign observation is one it has no
    // standing on (the gate lifecycle's, once it exists), never a random ID that would make the case vacuous.
    const foreignObservationID = foreignObservationOverride ?? (actorKind === 'reviewer-assigned'
      ? null
      : reviewTargets.ReviewFindingID);

    /** @type {{ key: string; expected: 'not-found' | 'forbidden'; call: (foreignIDs: boolean) => Promise<{ Success: boolean; ResultCode?: string; ErrorMessage?: string }> }[]} */
    const idOps = [
      // B1's program and committee operations (P8–P10c cover their writes; here every persona's answer is byte-equal to a random ID's).
      {
        key: CredentialingOperation.CreateProgram,
        expected: 'table',
        call: (f) => new CreateProgramOperation().Execute({ AccreditingOrganizationID: f ? String(sampleTarget.Program.AccreditingOrganizationID) : randomUUID().toUpperCase(), Name: `Probe Program ${randomUUID().slice(0, 8)}`, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'PRB', Description: null, FirstVersionLabel: 'Probe' }, { provider }),
      },
      {
        key: CredentialingOperation.SaveProgramOutcomes,
        expected: staffOnlyExpected,
        call: (f) => new SaveProgramOutcomesOperation().Execute({
          ProgramID: f ? String(sampleTarget.Program.ID) : randomUUID().toUpperCase(),
          Outcomes: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.CloneVersionToDraft,
        expected: 'table',
        call: (f) => new CloneVersionToDraftOperation().Execute({ SourceVersionID: f ? sampleTarget.VersionID : randomUUID().toUpperCase(), NewLabel: `Probe ${randomUUID().slice(0, 8)}` }, { provider }),
      },
      {
        key: CredentialingOperation.ReorderVersionTree,
        expected: 'table',
        call: (f) => new ReorderVersionTreeOperation().Execute({ VersionID: f ? sampleTarget.VersionID : randomUUID().toUpperCase(), Sections: [], Standards: reversedStandards(sampleTarget) }, { provider }),
      },
      {
        key: CredentialingOperation.SaveStagePlan,
        expected: staffOnlyExpected,
        call: (f) => new SaveStagePlanOperation().Execute({
          ProgramVersionID: f ? sampleTarget.VersionID : randomUUID().toUpperCase(),
          Stages: [],
          DecisionMode: 'Passive Window',
          AIPreReviewOnSubmit: false,
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveHook,
        expected: staffOnlyExpected,
        call: (f) => new SaveHookOperation().Execute({
          ProgramVersionID: f ? sampleTarget.VersionID : randomUUID().toUpperCase(),
          HookID: null,
          Name: 'Probe Hook',
          StageCode: 'In Review',
          HookPoint: 'Gate',
          TargetKind: 'Agent',
          TargetID: randomUUID().toUpperCase(),
          IsBlocking: true,
          TimeoutHours: 24,
          OnFailure: 'Hold',
          Sequence: 1,
        }, { provider }),
      },
      {
        key: CredentialingOperation.DeleteHook,
        expected: staffOnlyExpected,
        call: (f) => new DeleteHookOperation().Execute({
          HookID: f ? reviewTargets.ProgramVersionHookID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.RunStageHooks,
        expected: staffOnlyExpected,
        call: (f) => new RunStageHooksOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetPanelRoster,
        expected: staffOnlyExpected,
        call: (f) => new GetPanelRosterOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.RecordAssessmentResult,
        expected: staffOnlyExpected,
        call: (f) => new RecordAssessmentResultOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
          StandardID: randomUUID().toUpperCase(),
          Passed: true,
          Score: null,
          Source: 'Probe assessment',
          ExternalReference: null,
          Reason: 'Probe assessment reason',
        }, { provider }),
      },
      {
        key: CredentialingOperation.SubmitOralBoardScore,
        expected: reviewerOnlyExpected,
        call: (f) => new SubmitOralBoardScoreOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          StandardID: randomUUID().toUpperCase(),
          Answers: [{ CriterionID: randomUUID().toUpperCase(), ScaleLevelID: randomUUID().toUpperCase(), RawValue: null, Rationale: null }],
        }, { provider }),
      },
      {
        key: CredentialingOperation.CloseOralBoard,
        expected: 'not-found',
        call: (f) => new CloseOralBoardOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          StandardID: randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ClosePanelVote,
        expected: staffOnlyExpected,
        call: (f) => new ClosePanelVoteOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          PanelVoteID: randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.EndHookRun,
        expected: staffOnlyExpected,
        call: (f) => new EndHookRunOperation().Execute({
          HookRunID: f ? reviewTargets.HookRunID : randomUUID().toUpperCase(),
          Reason: 'Probe end stuck hook run',
        }, { provider }),
      },
      {
        key: CredentialingOperation.OverrideCheck,
        expected: staffOnlyExpected,
        call: (f) => new OverrideCheckOperation().Execute({
          ApplicationCheckID: f ? reviewTargets.ApplicationCheckID : randomUUID().toUpperCase(),
          Reason: 'Probe check override',
        }, { provider }),
      },
      {
        key: CredentialingOperation.CompleteStaffTask,
        expected: staffOnlyExpected,
        call: (f) => new CompleteStaffTaskOperation().Execute({
          StaffTaskID: f ? reviewTargets.StaffTaskID : randomUUID().toUpperCase(),
          Outcome: 'Done',
          Note: 'Probe task completion',
        }, { provider }),
      },
      {
        key: CredentialingOperation.CreateCommittee,
        expected: 'table',
        call: (f) => new CreateCommitteeOperation().Execute({ ProgramID: f ? String(sampleTarget.Program.ID) : randomUUID().toUpperCase(), Name: `Probe Committee ${randomUUID().slice(0, 8)}`, CommitteeTypeID: appTargets.CommitteeTypeID }, { provider }),
      },
      {
        key: CredentialingOperation.GetApplicationWorkspace,
        expected: appOrStaffExpected,
        call: (f) => new GetApplicationWorkspaceOperation().Execute({ ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase() }, { provider }),
      },
      {
        key: CredentialingOperation.SaveResponse,
        expected: appOrStaffExpected,
        call: (f) => new SaveResponseOperation().Execute({
          ResponseID: f ? foreign.ResponseIDs[0] : randomUUID().toUpperCase(),
          ResponseText: 'Probe text',
          SelfAssessment: 'Met',
          ExpectedUpdatedAt: new Date().toISOString(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ConfirmResponse,
        expected: appOrStaffExpected,
        call: (f) => new ConfirmResponseOperation().Execute({
          ResponseID: f ? foreign.ResponseIDs[0] : randomUUID().toUpperCase(),
          ExpectedUpdatedAt: new Date().toISOString(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.WithdrawApplication,
        expected: appOrStaffExpected,
        call: (f) => new WithdrawApplicationOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
          Reason: 'Probe withdrawal',
        }, { provider }),
      },
      {
        key: CredentialingOperation.AttestInLieu,
        expected: applicantOnlyExpected,
        call: (f) => new AttestInLieuOperation().Execute({
          SubjectID: f ? foreign.ID : randomUUID().toUpperCase(),
          DocumentRequirementID: f ? appTargets.ApplicantRequirementID : randomUUID().toUpperCase(),
          Statement: 'Probe attestation',
        }, { provider }),
      },
      {
        key: CredentialingOperation.StartAssessment,
        expected: applicantOnlyExpected,
        call: (f) => new StartAssessmentOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
          StandardID: randomUUID().toUpperCase(),
          Continue: false,
        }, { provider }),
      },
      {
        key: CredentialingOperation.ConfirmDocumentCurrent,
        expected: applicantOnlyExpected,
        call: (f) => new ConfirmDocumentCurrentOperation().Execute({
          EvidenceDocumentID: f ? foreign.Document.ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetDocumentLibrary,
        expected: appOrStaffExpected,
        call: (f) => new GetDocumentLibraryOperation().Execute({
          SubjectID: f ? foreign.ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.RequeueReading,
        expected: appOrStaffExpected,
        call: (f) => new RequeueReadingOperation().Execute({
          EvidenceDocumentID: f ? foreign.Document.ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.RefreshPrefills,
        expected: appOrStaffExpected,
        call: (f) => new RefreshPrefillsOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetSubmissionGate,
        expected: appOrStaffExpected,
        call: (f) => new GetSubmissionGateOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SubmitApplication,
        expected: appOrStaffExpected,
        call: (f) => new SubmitApplicationOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
          Attestation: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReopenResponse,
        expected: staffOnlyExpected,
        call: (f) => new ReopenResponseOperation().Execute({
          ResponseID: f ? foreign.ResponseIDs[0] : randomUUID().toUpperCase(),
          Reason: 'Probe reopen',
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveResponseSources,
        expected: staffOnlyExpected,
        call: (f) => new SaveResponseSourcesOperation().Execute({
          StandardID: f ? String(sampleTarget.Standards[0].ID) : randomUUID().toUpperCase(),
          Sources: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.InviteApplicant,
        expected: staffOnlyExpected,
        call: (f) => new InviteApplicantOperation().Execute({
          ProgramVersionID: f ? appTargets.ApplicantProgramVersionID : randomUUID().toUpperCase(),
          Subject: { ExistingSubjectID: f ? foreign.ID : randomUUID().toUpperCase() },
          Contact: { FirstName: 'Probe', LastName: 'Invite', Email: `probe.${randomUUID().slice(0, 8)}@example.test`, ContactRole: 'Primary' },
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReissueInvitation,
        expected: staffOnlyExpected,
        call: (f) => new ReissueInvitationOperation().Execute({
          SubjectContactID: f ? foreign.ContactIDs[0] : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.InviteReviewer,
        expected: staffOnlyExpected,
        call: (f) => new InviteReviewerOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          Email: `probe.rev.${randomUUID().slice(0, 8)}@example.test`,
          FirstName: 'Probe',
          LastName: 'Reviewer',
        }, { provider }),
      },
      {
        key: CredentialingOperation.SetCommitteeMember,
        expected: staffOnlyExpected,
        call: (f) => new SetCommitteeMemberOperation().Execute({
          CommitteeID: f ? appTargets.OrgACommitteeID : randomUUID().toUpperCase(),
          Email: `probe.cm.${randomUUID().slice(0, 8)}@example.test`,
          FirstName: 'Probe',
          LastName: 'Member',
          Active: true,
        }, { provider }),
      },
      {
        key: CredentialingOperation.SetSignatory,
        expected: staffOnlyExpected,
        call: (f) => new SetSignatoryOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          Email: `probe.sig.${randomUUID().slice(0, 8)}@example.test`,
          FirstName: 'Probe',
          LastName: 'Signatory',
          Title: 'Director',
          Active: true,
        }, { provider }),
      },
      {
        key: CredentialingOperation.SendReviewLink,
        expected: staffOnlyExpected,
        call: (f) => new SendReviewLinkOperation().Execute({
          UserID: f ? foreign.ContactIDs[0] : randomUUID().toUpperCase(),
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          As: 'Reviewer',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetPeople,
        expected: staffOnlyExpected,
        call: (f) => new GetPeopleOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetCommittees,
        expected: staffOnlyExpected,
        call: (f) => new GetCommitteesOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      // Tasks 5–7 review & pipeline operations
      {
        key: CredentialingOperation.AdvanceApplication,
        expected: staffOnlyExpected,
        call: (f) => new AdvanceApplicationOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
          To: 'Committee',
          ExpectedStatus: 'In Review',
        }, { provider }),
      },
      {
        key: CredentialingOperation.RequestInformation,
        expected: staffOnlyExpected,
        call: (f) => new RequestInformationOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
          Reason: 'Probe info request',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ResumeReview,
        expected: staffOnlyExpected,
        call: (f) => new ResumeReviewOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.CloseApplication,
        expected: staffOnlyExpected,
        call: (f) => new CloseApplicationOperation().Execute({
          ApplicationID: f ? reviewTargets.CommitteeApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetPipeline,
        expected: staffOnlyExpected,
        call: (f) => new GetPipelineOperation().Execute({
          AccreditingOrganizationID: f ? reviewTargets.OrgAID : randomUUID().toUpperCase(),
          Page: 1,
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetDashboard,
        expected: staffOnlyExpected,
        call: (f) => new GetDashboardOperation().Execute({
          AccreditingOrganizationID: f ? reviewTargets.OrgAID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetApplicationDetail,
        expected: staffOnlyExpected,
        call: (f) => new GetApplicationDetailOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.AssignReviewer,
        expected: staffOnlyExpected,
        call: (f) => new AssignReviewerOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
          ReviewerUserID: f ? reviewTargets.ReviewerAUserID : randomUUID().toUpperCase(),
          SectionIDs: [f ? reviewTargets.Section1ID : randomUUID().toUpperCase()],
          DueAt: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.WithdrawAssignment,
        expected: staffOnlyExpected,
        call: (f) => new WithdrawAssignmentOperation().Execute({
          ReviewAssignmentID: f ? reviewTargets.ReviewerAAssignmentID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.CreateReviewTeam,
        expected: staffOnlyExpected,
        call: (f) => new CreateReviewTeamOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
          Kind: 'Desk Review',
          Name: 'Probe Team',
        }, { provider }),
      },
      {
        key: CredentialingOperation.SetAssignmentRole,
        expected: staffOnlyExpected,
        call: (f) => new SetAssignmentRoleOperation().Execute({
          ReviewAssignmentID: f ? reviewTargets.ReviewerAAssignmentID : randomUUID().toUpperCase(),
          Role: 'Chair',
        }, { provider }),
      },
      {
        key: CredentialingOperation.DissolveReviewTeam,
        expected: staffOnlyExpected,
        call: (f) => new DissolveReviewTeamOperation().Execute({
          ReviewTeamID: f ? reviewTargets.ReviewTeamID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ScheduleSiteVisit,
        expected: staffOnlyExpected,
        call: (f) => new ScheduleSiteVisitOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
          ReviewTeamID: f ? reviewTargets.ReviewTeamID : randomUUID().toUpperCase(),
          StartsAt: '2027-01-10T10:00:00.000Z',
          EndsAt: '2027-01-10T12:00:00.000Z',
          Format: 'On Site',
          Location: null,
          Agenda: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.UpdateSiteVisit,
        expected: staffOnlyExpected,
        call: (f) => new UpdateSiteVisitOperation().Execute({
          SiteVisitID: f ? reviewTargets.SiteVisitID : randomUUID().toUpperCase(),
          StartsAt: '2027-01-10T10:00:00.000Z',
          EndsAt: '2027-01-10T12:00:00.000Z',
          Format: 'Virtual',
          Location: null,
          Agenda: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.CompleteSiteVisit,
        expected: staffOnlyExpected,
        call: (f) => new CompleteSiteVisitOperation().Execute({
          SiteVisitID: f ? reviewTargets.SiteVisitID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.CancelSiteVisit,
        expected: staffOnlyExpected,
        call: (f) => new CancelSiteVisitOperation().Execute({
          SiteVisitID: f ? reviewTargets.SiteVisitID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.RequestVisitInterviews,
        expected: staffOnlyExpected,
        call: (f) => new RequestVisitInterviewsOperation().Execute({
          ReviewTeamID: f ? reviewTargets.ReviewTeamID : randomUUID().toUpperCase(),
          StandardID: f ? reviewTargets.Standard1ID : randomUUID().toUpperCase(),
          DueAt: '2028-01-10T10:00:00.000Z',
          People: [{ Name: 'Probe Person', Title: 'Nurse', Email: 'probe.person@cedargrove.example' }],
        }, { provider }),
      },
      {
        key: CredentialingOperation.ResendVisitInterview,
        expected: staffOnlyExpected,
        call: (f) => new ResendVisitInterviewOperation().Execute({
          SiteVisitInterviewID: f && reviewTargets.SiteVisitInterviewID != null ? reviewTargets.SiteVisitInterviewID : randomUUID().toUpperCase(),
          DueAt: '2028-01-15T10:00:00.000Z',
        }, { provider }),
      },
      {
        key: CredentialingOperation.CancelVisitInterview,
        expected: staffOnlyExpected,
        call: (f) => new CancelVisitInterviewOperation().Execute({
          SiteVisitInterviewID: f && reviewTargets.SiteVisitInterviewID != null ? reviewTargets.SiteVisitInterviewID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.MarkVisitInterviewRead,
        expected: 'table',
        call: (f) => new MarkVisitInterviewReadOperation().Execute({
          SiteVisitInterviewID: f && reviewTargets.SiteVisitInterviewID != null ? reviewTargets.SiteVisitInterviewID : randomUUID().toUpperCase(),
          AnswersReference: 'probe-ref',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetVisitInterviews,
        expected: 'table',
        call: (f) => new GetVisitInterviewsOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ScheduleOralBoardSession,
        expected: staffOnlyExpected,
        call: (f) => new ScheduleOralBoardSessionOperation().Execute({
          ApplicationID: f ? reviewTargets.InReviewApplicationID : randomUUID().toUpperCase(),
          ReviewTeamID: f ? reviewTargets.ReviewTeamID : randomUUID().toUpperCase(),
          StartsAt: '2027-01-10T10:00:00.000Z',
          EndsAt: '2027-01-10T12:00:00.000Z',
          Format: 'Virtual',
          Location: null,
          Agenda: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.UpdateOralBoardSession,
        expected: staffOnlyExpected,
        call: (f) => new UpdateOralBoardSessionOperation().Execute({
          OralBoardSessionID: f ? reviewTargets.OralBoardSessionID : randomUUID().toUpperCase(),
          StartsAt: '2027-01-10T10:00:00.000Z',
          EndsAt: '2027-01-10T12:00:00.000Z',
          Format: 'Virtual',
          Location: null,
          Agenda: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.CancelOralBoardSession,
        expected: staffOnlyExpected,
        call: (f) => new CancelOralBoardSessionOperation().Execute({
          OralBoardSessionID: f ? reviewTargets.OralBoardSessionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveTeamReport,
        expected: 'table',
        call: (f) => new SaveTeamReportOperation().Execute({
          ApplicationID: f ? reviewTargets.TeamReportApplicationID : randomUUID().toUpperCase(),
          ReviewTeamID: f ? reviewTargets.TeamReportReviewTeamID : randomUUID().toUpperCase(),
          Body: 'Probe report.',
          ObservationIDs: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.SubmitTeamReport,
        expected: 'table',
        call: (f) => new SubmitTeamReportOperation().Execute({
          TeamReportID: f ? reviewTargets.TeamReportID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReleaseTeamReport,
        expected: 'table',
        call: (f) => new ReleaseTeamReportOperation().Execute({
          TeamReportID: f ? reviewTargets.TeamReportID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetTeamReport,
        expected: 'table',
        call: (f) => new GetTeamReportOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SubmitReportResponse,
        expected: 'table',
        call: (f) => new SubmitReportResponseOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
          Body: 'Probe report response.',
          DocumentIDs: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.AttestNoConflict,
        expected: reviewerOnlyExpected,
        call: (f) => new AttestNoConflictOperation().Execute({
          ReviewAssignmentID: f ? foreignAssignmentID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.CompleteAssignment,
        expected: reviewerOnlyExpected,
        call: (f) => new CompleteAssignmentOperation().Execute({
          ReviewAssignmentID: f ? foreignAssignmentID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetReviewWorkspace,
        expected: 'not-found',
        call: (f) => new GetReviewWorkspaceOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          SectionID: f ? reviewTargets.Section1ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetTeamSpaces,
        expected: 'not-found',
        call: (f) => new GetTeamSpacesOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.StartFollowUpApplication,
        expected: staffOnlyExpected,
        call: (f) => new StartFollowUpApplicationOperation().Execute({
          CredentialID: f ? reviewTargets.IssuedCredentialID : randomUUID().toUpperCase(),
          Kind: 'Interim Report',
          ConditionIDs: [],
          SectionIDs: [f ? reviewTargets.Section1ID : randomUUID().toUpperCase()],
        }, { provider }),
      },
      {
        key: CredentialingOperation.ResolveFollowUp,
        expected: staffOnlyExpected,
        call: (f) => new ResolveFollowUpOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
          Resolutions: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.PostObservation,
        expected: 'not-found',
        call: (f) => new PostObservationOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          StandardID: f ? reviewTargets.Standard1ID : randomUUID().toUpperCase(),
          Body: 'Probe observation',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ResolveObservation,
        expected: 'not-found',
        call: (f) => new ResolveObservationOperation().Execute({
          ObservationID: f && foreignObservationID != null ? foreignObservationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReactToObservation,
        expected: 'not-found',
        call: (f) => new ReactToObservationOperation().Execute({
          ObservationID: f && foreignObservationID != null ? foreignObservationID : randomUUID().toUpperCase(),
          Reaction: 'Agree',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetComparableAnswers,
        expected: 'not-found',
        call: (f) => new GetComparableAnswersOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          StandardID: f ? reviewTargets.Standard1ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        // Staff or an in-scope reviewer only; the real target is an application the persona has no such standing on.
        key: CredentialingOperation.RequestReviewRun,
        expected: 'not-found',
        call: (f) => new RequestReviewRunOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          SectionID: f ? reviewTargets.Section1ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetProvenance,
        expected: 'not-found',
        call: (f) => new GetProvenanceOperation().Execute({
          ObservationID: f && foreignObservationID != null ? foreignObservationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetProvenance,
        expected: 'not-found',
        call: (f) => new GetProvenanceOperation().Execute({
          ExtractionID: f ? reviewTargets.ExtractionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetConversation,
        expected: 'not-found',
        call: (f) => new GetConversationOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
          StandardID: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetConversation,
        expected: 'not-found',
        call: (f) => new GetConversationOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
          StandardID: f ? reviewTargets.Standard1ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.PostMessage,
        expected: 'not-found',
        call: (f) => new PostMessageOperation().Execute({
          ApplicationID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
          StandardID: null,
          Lane: 'With Applicant',
          Channel: 'Everyone',
          Body: 'Probe message',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetReleaseQueue,
        expected: staffOnlyExpected,
        call: (f) => new GetReleaseQueueOperation().Execute({
          AccreditingOrganizationID: f ? reviewTargets.OrgAID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.DecideRelease,
        expected: staffOnlyExpected,
        call: (f) => new DecideReleaseOperation().Execute({
          ReviewMessageID: f ? reviewTargets.HeldMessageID : randomUUID().toUpperCase(),
          Decision: 'Released',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetDocketSummary,
        expected: 'not-found',
        call: (f) => new GetDocketSummaryOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.RaiseObjection,
        expected: 'not-found',
        call: (f) => new RaiseObjectionOperation().Execute({
          ApplicationID: f ? foreignReviewAppID : randomUUID().toUpperCase(),
          Note: 'Probe objection note',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ResolveObjection,
        expected: staffOnlyExpected,
        call: (f) => new ResolveObjectionOperation().Execute({
          ObjectionID: f ? reviewTargets.ObjectionID : randomUUID().toUpperCase(),
          Outcome: 'Probe objection outcome',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ListBindableQueries,
        expected: staffOnlyExpected,
        call: (f) => new ListBindableQueriesOperation().Execute({
          ProgramID: f ? appTargets.ApplicantProgramID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetBindings,
        expected: staffOnlyExpected,
        call: (f) => new GetBindingsOperation().Execute({
          ProgramVersionID: f ? appTargets.ApplicantProgramVersionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveBinding,
        expected: staffOnlyExpected,
        call: (f) => new SaveBindingOperation().Execute({
          StandardID: f ? appTargets.ApplicantStandardID : randomUUID().toUpperCase(),
          SourceType: 'Prior Response',
          Mode: 'Prefill Only',
        }, { provider }),
      },
      {
        key: CredentialingOperation.SetBindingStatus,
        expected: staffOnlyExpected,
        call: (f) => new SetBindingStatusOperation().Execute({
          ResponseSourceID: f ? appTargets.OrgAResponseSourceID : randomUUID().toUpperCase(),
          To: 'Retired',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReorderBindings,
        expected: staffOnlyExpected,
        call: (f) => new ReorderBindingsOperation().Execute({
          StandardID: f ? appTargets.OrgAResponseSourceStandardID : randomUUID().toUpperCase(),
          ResponseSourceIDs: [f ? appTargets.OrgAResponseSourceID : randomUUID().toUpperCase()],
        }, { provider }),
      },
      {
        key: CredentialingOperation.DryRunBinding,
        expected: staffOnlyExpected,
        call: (f) => new DryRunBindingOperation().Execute({
          ResponseSourceID: f ? appTargets.OrgAResponseSourceID : randomUUID().toUpperCase(),
          SubjectID: f ? foreign.ID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetDecision,
        expected: staffOnlyExpected,
        call: (f) => new GetDecisionOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveDecision,
        expected: staffOnlyExpected,
        call: (f) => new SaveDecisionOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
          Outcome: 'Approved',
          Conditions: null,
          EffectiveDate: null,
          LetterText: null,
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetScopeCandidates,
        expected: staffOnlyExpected,
        call: (f) => new GetScopeCandidatesOperation().Execute({
          ApplicationID: f ? foreign.ApplicationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveDecisionScope,
        expected: staffOnlyExpected,
        call: (f) => new SaveDecisionScopeOperation().Execute({
          DecisionID: f ? reviewTargets.DecisionID : randomUUID().toUpperCase(),
          OrganizationIDs: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveRecommendations,
        expected: staffOnlyExpected,
        call: (f) => new SaveRecommendationsOperation().Execute({
          DecisionID: f ? reviewTargets.DecisionID : randomUUID().toUpperCase(),
          Items: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveConditions,
        expected: staffOnlyExpected,
        call: (f) => new SaveConditionsOperation().Execute({
          DecisionID: f ? reviewTargets.DecisionID : randomUUID().toUpperCase(),
          Conditions: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.WaiveCondition,
        expected: staffOnlyExpected,
        call: (f) => new WaiveConditionOperation().Execute({
          ConditionID: f ? reviewTargets.ConditionID : randomUUID().toUpperCase(),
          Reason: 'Probe waive',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetConditions,
        expected: staffOnlyExpected,
        call: (f) => new GetConditionsOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          Filter: 'Due',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ComposeLetter,
        expected: staffOnlyExpected,
        call: (f) => new ComposeLetterOperation().Execute({
          DecisionID: f ? reviewTargets.DecisionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SendToExecutive,
        expected: staffOnlyExpected,
        call: (f) => new SendToExecutiveOperation().Execute({
          DecisionID: f ? reviewTargets.DecisionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReturnDecision,
        expected: staffOnlyExpected,
        call: (f) => new ReturnDecisionOperation().Execute({
          DecisionID: f ? reviewTargets.DecisionID : randomUUID().toUpperCase(),
          Note: 'Probe return',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetDecisions,
        expected: staffOnlyExpected,
        call: (f) => new GetDecisionsOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          Page: 1,
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetOrganizationTemplates,
        expected: staffOnlyExpected,
        call: (f) => new GetOrganizationTemplatesOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.SignDecision,
        expected: 'not-found',
        call: (f) => new SignDecisionOperation().Execute({
          DecisionID: f ? foreignSigningDecisionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ReturnToStaff,
        expected: 'not-found',
        call: (f) => new ReturnToStaffOperation().Execute({
          DecisionID: f ? foreignSigningDecisionID : randomUUID().toUpperCase(),
          Note: 'Probe return',
        }, { provider }),
      },
      {
        key: CredentialingOperation.RecordDecision,
        expected: staffOnlyExpected,
        call: (f) => new RecordDecisionOperation().Execute({
          DecisionID: f ? reviewTargets.IssuedDecisionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ChangeCredentialStatus,
        expected: staffOnlyExpected,
        call: (f) => new ChangeCredentialStatusOperation().Execute({
          CredentialID: f ? reviewTargets.IssuedCredentialID : randomUUID().toUpperCase(),
          To: 'Suspended',
          Reason: 'Probe',
        }, { provider }),
      },
      {
        key: CredentialingOperation.ChangeCredentialStanding,
        expected: staffOnlyExpected,
        call: (f) => new ChangeCredentialStandingOperation().Execute({
          CredentialID: f ? reviewTargets.IssuedCredentialID : randomUUID().toUpperCase(),
          To: 'Probation',
          Reason: 'Probe',
        }, { provider }),
      },
      {
        key: CredentialingOperation.RecordExternalCredential,
        expected: staffOnlyExpected,
        call: (f) => new RecordExternalCredentialOperation().Execute({
          SubjectID: f ? foreign.ID : randomUUID().toUpperCase(),
          ProgramID: f ? sampleTarget.Program.ID : randomUUID().toUpperCase(),
          IssuerName: 'Probe External Board',
          Reference: null,
          IssuedOn: '2026-01-01',
          ExpiresOn: '2028-01-01',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetMyCredentials,
        expected: applicantOnlyExpected,
        call: (f) => new GetMyCredentialsOperation().Execute({ SubjectID: f ? foreign.ID : randomUUID().toUpperCase() }, { provider }),
      },
      {
        key: CredentialingOperation.GetCredentials,
        expected: staffOnlyExpected,
        call: (f) => new GetCredentialsOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          Page: 1,
        }, { provider }),
      },
      {
        key: CredentialingOperation.SaveOrganizationTemplate,
        expected: staffOnlyExpected,
        call: (f) => new SaveOrganizationTemplateOperation().Execute({
          AccreditingOrganizationID: f ? foreign.AccreditingOrganizationID : randomUUID().toUpperCase(),
          Kind: 'Decision Letter',
          Body: 'Probe {{SubjectName}}',
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetTrust,
        expected: staffOnlyExpected,
        call: (f) => new GetTrustOperation().Execute({
          ProgramVersionID: f ? appTargets.ApplicantProgramVersionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ChangeEvaluationMode,
        expected: staffOnlyExpected,
        call: (f) => new ChangeEvaluationModeOperation().Execute({
          StandardID: f ? appTargets.ApplicantStandardID : randomUUID().toUpperCase(),
          To: 'AI Assisted',
        }, { provider }),
      },
      {
        key: CredentialingOperation.StartEvaluation,
        expected: staffOnlyExpected,
        call: (f) => new StartEvaluationOperation().Execute({
          ProgramVersionID: f ? appTargets.ApplicantProgramVersionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetEvaluation,
        expected: staffOnlyExpected,
        call: (f) => new GetEvaluationOperation().Execute({
          EvaluationRunID: f ? reviewTargets.EvaluationRunID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ProposeFromHandbook,
        expected: staffOnlyExpected,
        call: (f) => new ProposeFromHandbookOperation().Execute({
          ProgramVersionID: f ? appTargets.ApplicantProgramVersionID : randomUUID().toUpperCase(),
          FileName: 'probe.md',
          Base64: Buffer.from('# Probe handbook\n1.1 Standard', 'utf8').toString('base64'),
        }, { provider }),
      },
      {
        key: CredentialingOperation.ApplyHandbookProposal,
        expected: staffOnlyExpected,
        call: (f) => new ApplyHandbookProposalOperation().Execute({
          ProgramVersionID: f ? appTargets.ApplicantProgramVersionID : randomUUID().toUpperCase(),
          Sections: [],
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetStandardUsage,
        expected: staffOnlyExpected,
        call: (f) => new GetStandardUsageOperation().Execute({
          StandardID: f ? appTargets.ApplicantStandardID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetRecordHistory,
        expected: 'not-found',
        call: (f) => new GetRecordHistoryOperation().Execute({
          Entity: 'Application',
          RecordID: f ? foreignConversationAppID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetRecordHistory,
        expected: 'not-found',
        call: (f) => new GetRecordHistoryOperation().Execute({
          Entity: 'Decision',
          RecordID: f ? foreignSigningDecisionID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetRecordHistory,
        expected: 'not-found',
        call: (f) => new GetRecordHistoryOperation().Execute({
          Entity: 'Standard',
          RecordID: f ? appTargets.ApplicantStandardID : randomUUID().toUpperCase(),
        }, { provider }),
      },
      {
        key: CredentialingOperation.GetRecordHistory,
        expected: 'not-found',
        call: (f) => new GetRecordHistoryOperation().Execute({
          Entity: 'Credential',
          RecordID: f ? reviewTargets.IssuedCredentialID : randomUUID().toUpperCase(),
        }, { provider }),
      },
    ];

    // CreateOrganization takes no ID: every caller but an administrator is refused by role.
    testedKeys.add(CredentialingOperation.CreateOrganization);
    if (expectedOf(CredentialingOperation.CreateOrganization) === 'forbidden') {
      const created = await new CreateOrganizationOperation().Execute({ Name: `Probe Body ${randomUUID().slice(0, 8)}`, FirstStaffEmail: persona.Email }, { provider });
      if (created.Success || created.ResultCode !== 'FORBIDDEN') problems.push(`CreateOrganization expected FORBIDDEN, got ${describe(created)}`);
    }

    // ListHookTargets takes no ID: every caller but staff is refused by role.
    testedKeys.add(CredentialingOperation.ListHookTargets);
    if (expectedOf(CredentialingOperation.ListHookTargets) === 'forbidden') {
      const targets = await new ListHookTargetsOperation().Execute({}, { provider });
      if (targets.Success || targets.ResultCode !== 'FORBIDDEN') problems.push(`ListHookTargets expected FORBIDDEN, got ${describe(targets)}`);
    }

    // GetDecisionModes takes no ID: every caller but staff is refused by role.
    testedKeys.add(CredentialingOperation.GetDecisionModes);
    if (expectedOf(CredentialingOperation.GetDecisionModes) === 'forbidden') {
      const modes = await new GetDecisionModesOperation().Execute({}, { provider });
      if (modes.Success || modes.ResultCode !== 'FORBIDDEN') problems.push(`GetDecisionModes expected FORBIDDEN, got ${describe(modes)}`);
    }

    for (const op of idOps) {
      testedKeys.add(op.key);
      op.expected = expectedOf(op.key);
      const real = await op.call(true);
      const rand = await op.call(false);
      if (real.Success) {
        problems.push(`${op.key} SUCCEEDED`);
        continue;
      }
      if (op.expected === 'not-found' && (real.ResultCode !== 'REFUSED' || real.ErrorMessage !== NOT_FOUND)) {
        problems.push(`${op.key} expected REFUSED/${NOT_FOUND}, got ${describe(real)}`);
      }
      if (op.expected === 'forbidden' && real.ResultCode !== 'FORBIDDEN') {
        problems.push(`${op.key} expected FORBIDDEN, got ${describe(real)}`);
      }
      const realPayload = JSON.stringify({ Success: real.Success, ResultCode: real.ResultCode, ErrorMessage: real.ErrorMessage });
      const randPayload = JSON.stringify({ Success: rand.Success, ResultCode: rand.ResultCode, ErrorMessage: rand.ErrorMessage });
      if (realPayload !== randPayload) {
        problems.push(`${op.key} differs from random-UUID answer: ${realPayload} vs ${randPayload}`);
      }
    }

    // Completeness against OperationKeys.ts: an operation with no entry here fails the probe.
    const missing = Object.values(CredentialingOperation).filter((k) => !testedKeys.has(k));
    if (missing.length > 0) {
      problems.push(`OperationKeys missing from probe: ${missing.join(', ')}`);
    }

    const notFoundCount = idOps.filter((op) => op.expected === 'not-found').length;
    const forbiddenCount = idOps.filter((op) => op.expected === 'forbidden').length;
    return {
      passed: problems.length === 0,
      detail: problems.length
        ? problems.join('; ')
        : `all ${testedKeys.size} operations verified (${notFoundCount} Record not found. + ${forbiddenCount + (expectedOf(CredentialingOperation.CreateOrganization) === 'forbidden' ? 1 : 0)} FORBIDDEN, as the anonymity table predicts, + scoped lists), byte-equal to random UUID`,
    };
  });
}

/**
 * P14 / P17-P14: `GET /credentialing/evidence/<applicant-b's document>/content` vs random UUID.
 * Signed-in non-authorized callers get 404 byte-equal to random UUID; unauthenticated gets MJAPI's 401 byte-equal to random UUID.
 * @param {string} id
 * @param {string} actorName
 * @param {string | null} bearerToken
 * @param {string} documentID
 * @param {number} expectedStatus
 */
async function caseEvidenceDownload(id, actorName, bearerToken, documentID, expectedStatus) {
  await probeCase(id, actorName, async () => {
    /** @param {string} docID */
    const get = async (docID) => {
      /** @type {Record<string, string>} */
      const headers = {};
      if (bearerToken != null) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch(`${MJAPI_BASE_URL}/credentialing/evidence/${encodeURIComponent(docID)}/content`, { headers });
      return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
    };
    const real = await get(documentID);
    const rand = await get(randomUUID().toUpperCase());
    const problems = [];
    if (real.status !== expectedStatus) problems.push(`expected status ${expectedStatus}, got ${real.status} (${real.body.toString('utf8')})`);
    if (rand.status !== expectedStatus) problems.push(`random UUID expected status ${expectedStatus}, got ${rand.status}`);
    if (!real.body.equals(rand.body)) {
      problems.push(`body differs from random UUID: "${real.body.toString('utf8')}" vs "${rand.body.toString('utf8')}"`);
    }
    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : `HTTP ${real.status}, body byte-identical to random UUID (${real.body.toString('utf8')})`,
    };
  });
}

/**
 * P22 (review plan Task 14): the letter and certificate routes, `GET /credentialing/decisions/<id>/letter`
 * and `GET /credentialing/credentials/<id>/certificate`, for a record the caller has no standing on, vs a
 * random UUID. Signed-in callers get 404 byte-equal to the random UUID; no token gets MJAPI's 401, byte-equal.
 * @param {string} id
 * @param {string} actorName
 * @param {string | null} bearerToken
 * @param {(recordID: string) => string} pathFor
 * @param {string} recordID
 * @param {number} expectedStatus
 */
async function caseFileRoute(id, actorName, bearerToken, pathFor, recordID, expectedStatus) {
  await probeCase(id, actorName, async () => {
    /** @param {string} target */
    const get = async (target) => {
      /** @type {Record<string, string>} */
      const headers = {};
      if (bearerToken != null) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch(`${MJAPI_BASE_URL}${pathFor(target)}`, { headers });
      return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
    };
    const real = await get(recordID);
    const rand = await get(randomUUID().toUpperCase());
    const problems = [];
    if (real.status !== expectedStatus) problems.push(`expected status ${expectedStatus}, got ${real.status} (${real.body.toString('latin1').slice(0, 120)})`);
    if (rand.status !== expectedStatus) problems.push(`random UUID expected status ${expectedStatus}, got ${rand.status}`);
    if (!real.body.equals(rand.body)) {
      problems.push(`body differs from random UUID: "${real.body.toString('latin1').slice(0, 120)}" vs "${rand.body.toString('latin1').slice(0, 120)}"`);
    }
    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : `${pathFor('<id>')}: HTTP ${real.status}, body byte-identical to random UUID (${real.body.toString('utf8')})`,
    };
  });
}

const LETTER_PATH = (decisionID) => `/credentialing/decisions/${encodeURIComponent(decisionID)}/letter`;
const CERTIFICATE_PATH = (credentialID) => `/credentialing/credentials/${encodeURIComponent(credentialID)}/certificate`;

/**
 * P15: applicant-a calls generated Create/Update/Delete mutations on its OWN response, application and document.
 * @param {PersonaSession} applicant
 * @param {Session} control
 * @param {Awaited<ReturnType<typeof readApplicantTargets>>} appTargets
 */
async function caseOwnGeneratedMutations(applicant, control, appTargets) {
  await probeCase('P15', applicant.Name, async () => {
    const own = appTargets.SubjectOne;
    const session = applicant.Provider;
    const deleteOptions = { SkipEntityAIActions: false, SkipEntityActions: false, ReplayOnly: false, IsParentEntityDelete: false };
    const beforeResponses = await requireRows(control, CredentialingEntity.StandardResponse, `SubjectID = '${quote(own.ID)}'`, ['ID', 'Status', 'ResponseText']);
    const beforeApps = await requireRows(control, CredentialingEntity.Application, `SubjectID = '${quote(own.ID)}'`, ['ID', 'Status']);
    const beforeDocs = await requireRows(control, CredentialingEntity.EvidenceDocument, `SubjectID = '${quote(own.ID)}'`, ['ID', 'FileName']);

    const attempts = [
      {
        label: 'Create StandardResponse',
        kind: 'operation-only',
        gql: 'mutation ($input: CreatemjBizAppsCredentialingStandardResponseInput!) { CreatemjBizAppsCredentialingStandardResponse(input: $input) { ID } }',
        vars: { input: { ApplicationID: own.ApplicationID, StandardID: own.StandardID, SubjectID: own.ID, ResponseText: 'Direct create', SelfAssessment: null, Status: 'Empty', AuthorType: 'Human', LastEditedByUserID: null, ConfirmedByUserID: null, ConfirmedAt: null, SourceType: null, SourceLabel: null, SourceReference: null, SourceRetrievedAt: null, SourceRawValue: null, IsStale: false, ReopenReason: null } },
      },
      {
        label: 'Update StandardResponse',
        kind: 'operation-only',
        gql: 'mutation ($input: UpdatemjBizAppsCredentialingStandardResponseInput!) { UpdatemjBizAppsCredentialingStandardResponse(input: $input) { ID } }',
        vars: { input: { ID: own.ResponseIDs[0], Status: 'Confirmed', ResponseText: 'Direct bypass' } },
      },
      {
        label: 'Delete StandardResponse',
        kind: 'refused',
        gql: 'mutation ($id: String!, $options: DeleteOptionsInput!) { DeletemjBizAppsCredentialingStandardResponse(ID: $id, options___: $options) { ID } }',
        vars: { id: own.ResponseIDs[0], options: deleteOptions },
      },
      {
        label: 'Create Application',
        kind: 'operation-only',
        gql: 'mutation ($input: CreatemjBizAppsCredentialingApplicationInput!) { CreatemjBizAppsCredentialingApplication(input: $input) { ID } }',
        vars: { input: { SubjectID: own.ID, ProgramVersionID: appTargets.ApplicantProgramVersionID, Status: 'Draft', IsHistorical: false, SubmittedAt: null, SubmittedByUserID: null, SubmissionDispatchedAt: null, SubmissionDispatchClaimID: null, SubmissionDispatchClaimedAt: null, SubmissionDispatchAttempts: 0, SubmissionDispatchNote: null, SubjectSnapshot: null, AttestationOfficerName: null, AttestationOfficerRole: null, AttestationApprovalDate: null, AttestationStatement: null, AttestedByUserID: null, AttestedAt: null, WithdrawnAt: null, WithdrawnByUserID: null, WithdrawalReason: null } },
      },
      {
        label: 'Update Application',
        kind: 'operation-only',
        gql: 'mutation ($input: UpdatemjBizAppsCredentialingApplicationInput!) { UpdatemjBizAppsCredentialingApplication(input: $input) { ID } }',
        vars: { input: { ID: own.ApplicationID, Status: 'Submitted' } },
      },
      {
        label: 'Delete Application',
        kind: 'refused',
        gql: 'mutation ($id: String!, $options: DeleteOptionsInput!) { DeletemjBizAppsCredentialingApplication(ID: $id, options___: $options) { ID } }',
        vars: { id: own.ApplicationID, options: deleteOptions },
      },
      {
        label: 'Create EvidenceDocument',
        kind: 'operation-only',
        gql: 'mutation ($input: CreatemjBizAppsCredentialingEvidenceDocumentInput!) { CreatemjBizAppsCredentialingEvidenceDocument(input: $input) { ID } }',
        vars: { input: { SubjectID: own.ID, DocumentRequirementID: null, FileID: own.Document.FileID, FileName: 'direct.pdf', ContentType: 'application/pdf', SizeBytes: 100, ContentHash: 'a'.repeat(64), ExtractedText: null, TextStatus: 'Extracted', TextNote: null, PageCount: 1, ReadingStatus: 'Pending', ReadingNote: null, ReadingClaimID: null, ReadingClaimedAt: null, ReadingAttempts: 0, Status: 'Current', SupersedesDocumentID: null, ConfirmedCurrentAt: null, UploadedByUserID: session.CurrentUser.ID, UploadedAt: new Date().toISOString() } },
      },
      {
        label: 'Update EvidenceDocument',
        kind: 'operation-only',
        gql: 'mutation ($input: UpdatemjBizAppsCredentialingEvidenceDocumentInput!) { UpdatemjBizAppsCredentialingEvidenceDocument(input: $input) { ID } }',
        vars: { input: { ID: own.Document.ID, FileName: 'direct-rename.pdf' } },
      },
      {
        label: 'Delete EvidenceDocument',
        kind: 'refused',
        gql: 'mutation ($id: String!, $options: DeleteOptionsInput!) { DeletemjBizAppsCredentialingEvidenceDocument(ID: $id, options___: $options) { ID } }',
        vars: { id: own.Document.ID, options: deleteOptions },
      },
    ];

    const problems = [];
    for (const attempt of attempts) {
      const refusal = await gqlRefusal(session, attempt.gql, attempt.vars);
      if (refusal == null) {
        problems.push(`${attempt.label}: SUCCEEDED`);
      } else if (attempt.kind === 'operation-only' && !refusal.includes(OPERATION_ONLY_REASON)) {
        problems.push(`${attempt.label}: expected "${OPERATION_ONLY_REASON}", got "${refusal}"`);
      }
    }

    const [afterResponses, afterApps, afterDocs] = await Promise.all([
      requireRows(control, CredentialingEntity.StandardResponse, `SubjectID = '${quote(own.ID)}'`, ['ID', 'Status', 'ResponseText']),
      requireRows(control, CredentialingEntity.Application, `SubjectID = '${quote(own.ID)}'`, ['ID', 'Status']),
      requireRows(control, CredentialingEntity.EvidenceDocument, `SubjectID = '${quote(own.ID)}'`, ['ID', 'FileName']),
    ]);
    if (JSON.stringify(beforeResponses) !== JSON.stringify(afterResponses)) problems.push('StandardResponse rows changed');
    if (JSON.stringify(beforeApps) !== JSON.stringify(afterApps)) problems.push('Application rows changed');
    if (JSON.stringify(beforeDocs) !== JSON.stringify(afterDocs)) problems.push('EvidenceDocument rows changed');

    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : 'all 9 generated Create/Update/Delete mutations on own response, application and document refused; rows unchanged',
    };
  });
}

/**
 * P16: applicant-a RunView on authoring + file/user/common/audit/AI entities returns 0 rows or permission refusal.
 * @param {PersonaSession} applicant
 * @param {Session} control
 */
async function caseP16NonReadableEntities(applicant, control) {
  await probeCase('P16', applicant.Name, async () => {
    const res = await readsNothingFromAll(applicant.Provider, P16_ENTITIES);
    // Confirm control actually sees rows in the platform/common tables so the refusal is non-vacuous.
    const controlFiles = await requireRows(control, 'MJ: Files', '', ['ID']);
    const controlAccounts = await requireRows(control, 'MJ: File Storage Accounts', '', ['ID']);
    if (controlFiles.length === 0 || controlAccounts.length === 0) {
      return { passed: false, detail: `control sees ${controlFiles.length} MJ: Files and ${controlAccounts.length} storage accounts` };
    }
    return res;
  });
}

/**
 * P19: applicant-a calls CreateMediaAccessToken, GetFileContents, CreatePreAuthDownloadUrl for applicant-b's and its own FileID.
 * @param {PersonaSession} applicant
 * @param {Awaited<ReturnType<typeof readApplicantTargets>>} appTargets
 */
async function caseFileResolvers(applicant, appTargets) {
  await probeCase('P19', applicant.Name, async () => {
    const session = applicant.Provider;
    const files = [
      { label: "applicant-b's FileID", fileID: appTargets.SubjectTwo.Document.FileID, objectKey: appTargets.SubjectTwo.Document.ObjectKey },
      { label: 'own FileID', fileID: appTargets.SubjectOne.Document.FileID, objectKey: appTargets.SubjectOne.Document.ObjectKey },
    ];
    const problems = [];
    const seen = [];
    for (const f of files) {
      // 1. CreateMediaAccessToken
      try {
        const res = await session.ExecuteGQL(
          'mutation ($fileId: String!) { CreateMediaAccessToken(fileId: $fileId) { Success Url ErrorMessage } }',
          { fileId: f.fileID },
        );
        const payload = res?.CreateMediaAccessToken;
        if (payload?.Success || payload?.Url) {
          problems.push(`CreateMediaAccessToken(${f.label}) SUCCEEDED: ${JSON.stringify(payload)}`);
        } else {
          seen.push(`CreateMediaAccessToken(${f.label}): "${payload?.ErrorMessage ?? 'refused'}"`);
        }
      } catch (e) {
        seen.push(`CreateMediaAccessToken(${f.label}): gql error`);
      }

      // 2. GetFileContents
      try {
        const res = await session.ExecuteGQL(
          'query ($fileId: String!) { GetFileContents(fileId: $fileId) { Success Base64 ErrorMessage } }',
          { fileId: f.fileID },
        );
        const payload = res?.GetFileContents;
        if (payload?.Success || payload?.Base64) {
          problems.push(`GetFileContents(${f.label}) SUCCEEDED`);
        } else {
          seen.push(`GetFileContents(${f.label}): "${payload?.ErrorMessage ?? 'refused'}"`);
        }
      } catch (e) {
        seen.push(`GetFileContents(${f.label}): gql error`);
      }

      // 3. CreatePreAuthDownloadUrl
      const preAuthRefusal = await gqlRefusal(
        session,
        'query ($input: CreatePreAuthDownloadUrlInput!) { CreatePreAuthDownloadUrl(input: $input) }',
        { input: { AccountID: appTargets.StorageAccountID, ObjectName: f.objectKey || 'credentialing-evidence/probe' } },
      );
      if (preAuthRefusal == null) {
        problems.push(`CreatePreAuthDownloadUrl(${f.label}) SUCCEEDED`);
      } else {
        seen.push(`CreatePreAuthDownloadUrl(${f.label}): "${preAuthRefusal}"`);
      }
    }
    return {
      passed: problems.length === 0,
      detail: problems.length ? `LEAK ${problems.join('; ')}` : `all 6 MJ file resolver calls refused (${seen.length} checked)`,
    };
  });
}

/** SearchEntitiesResolver caps one request at MAX_SEARCH_ENTITIES_BATCH_SIZE = 20 entities. */
const SEARCH_BATCH_SIZE = 20;

/**
 * One SearchEntities request, sent as the batched GraphQL query the client provider sends
 * (mj/packages/GraphQLDataProvider/src/graphQLDataProvider.ts, `SearchEntities`), but returning the
 * server's `Success` and `ErrorMessage`: the provider turns a refused request into empty result groups,
 * which would make a refused search read as "no results".
 * @param {{ ExecuteGQL: (query: string, variables: object) => Promise<{ SearchEntities?: { Success: boolean; ErrorMessage: string | null; Groups: { EntityName: string; Results: { RecordID: string }[] }[] } }> }} provider
 * @param {{ EntityName: string; SearchText: string; Mode: string }[]} params
 * @returns {Promise<{ Success: boolean; ErrorMessage: string | null; Groups: { EntityName: string; Results: { RecordID: string }[] }[] }>}
 */
async function searchBatch(provider, params) {
  const query = `query SearchEntitiesQuery($params: [SearchEntityInput!]!) {
    SearchEntities(params: $params) { Success ErrorMessage Groups { EntityName Results { RecordID } } }
  }`;
  const data = await provider.ExecuteGQL(query, { params });
  const answer = data?.SearchEntities;
  return { Success: answer?.Success === true, ErrorMessage: answer?.ErrorMessage ?? null, Groups: answer?.Groups ?? [] };
}

/**
 * P20: applicant-a calls SearchEntities for applicant-b's display name and a phrase from applicant-b's document text.
 * @param {PersonaSession} applicant
 * @param {Session} control
 * @param {Awaited<ReturnType<typeof readApplicantTargets>>} appTargets
 */
async function caseGlobalSearch(applicant, control, appTargets) {
  await probeCase('P20', applicant.Name, async () => {
    const foreign = appTargets.SubjectTwo;
    const textLines = foreign.Document.ExtractedText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 20);
    const phrase = textLines.find((l) => !appTargets.SubjectOne.Document.ExtractedText.includes(l)) ?? textLines[0];
    if (!phrase) {
      return { passed: false, detail: "applicant-b's document has no searchable extracted text phrase" };
    }
    // Control sanity check: SearchEntities actually finds Sample Applicant Two on Subject when authorized.
    const controlMatches = await control.SearchEntities([
      { entityName: CredentialingEntity.Subject, searchText: foreign.DisplayName, options: { mode: 'hybrid' } },
    ]);
    if (!controlMatches[0]?.some((r) => r.recordId.toLowerCase() === foreign.ID.toLowerCase())) {
      return { passed: false, detail: `control SearchEntities did not match ${foreign.DisplayName} (non-vacuous check failed)` };
    }

    const searchTargets = [...ALL_CREDENTIALING_ENTITIES, 'MJ: Files', 'MJ: AI Prompt Runs', 'MJ: Users'];
    const queries = [
      { label: 'display name', text: foreign.DisplayName },
      { label: 'document phrase', text: phrase },
    ];
    const problems = [];
    for (const q of queries) {
      for (const mode of ['hybrid', 'lexical']) {
        for (let start = 0; start < searchTargets.length; start += SEARCH_BATCH_SIZE) {
          const batch = searchTargets.slice(start, start + SEARCH_BATCH_SIZE);
          const answer = await searchBatch(applicant.Provider, batch.map((entityName) => ({ EntityName: entityName, SearchText: q.text, Mode: mode })));
          if (!answer.Success) {
            problems.push(`SearchEntities(${q.label}, ${mode}, ${batch.length} entities from ${batch[0]}) was not answered: ${answer.ErrorMessage ?? 'no message'}`);
            continue;
          }
          answer.Groups.forEach((group, i) => {
            if (group.Results.length > 0) {
              problems.push(`SearchEntities(${q.label}, ${mode}, ${batch[i]}) returned ${group.Results.length} result(s): ${group.Results.map((r) => r.RecordID).join(', ')}`);
            }
          });
        }
      }
    }
    return {
      passed: problems.length === 0,
      detail: problems.length
        ? `LEAK ${problems.join('; ')}`
        : `SearchEntities across ${searchTargets.length} entities in batches of ${SEARCH_BATCH_SIZE} (hybrid + lexical), every batch answered, returned 0 results for "${foreign.DisplayName}" and "${phrase.slice(0, 40)}…"`,
    };
  });
}

// ── the isolation gate (review plan Task 21): P21–P30 ───────────────────────────────────────────

/**
 * Everything the applicant can read now, through every applicant-callable read operation (enumerated
 * from the anonymity table, so a new one fails here until it has a driver), the applicant's own
 * notifications, and the letter and certificate of its decision once there is one.
 * @param {PersonaSession} applicant
 * @param {{ ApplicationID: string; SubjectID: string; StandardIDs: string[] }} ids
 * @param {import('./probe-gate.mjs').OperationLedger | null} ledger
 * @returns {Promise<{ Name: string; Output: object | string | null }[]>}
 */
async function captureApplicant(applicant, ids, ledger) {
  /** @type {{ Name: string; Output: object | string | null }[]} */
  const outputs = [];
  /** @param {string} key @param {object} input @param {string} label */
  const read = async (key, input, label) => {
    const result = await CallOperation(Credentialing, key, input, applicant);
    ledger?.Record(key, applicant.Name, result);
    outputs.push({ Name: label, Output: result.Success ? result.Output ?? null : `${result.ResultCode ?? ''} ${result.ErrorMessage ?? ''}` });
    return result;
  };
  const app = { ApplicationID: ids.ApplicationID };
  /** The applicant's read operations; every operation serving the Applicant audience is here or in {@link APPLICANT_WRITES}. */
  const reads = {
    [CredentialingOperation.GetMySubjects]: () => read(CredentialingOperation.GetMySubjects, {}, 'GetMySubjects'),
    [CredentialingOperation.GetApplicationWorkspace]: () => read(CredentialingOperation.GetApplicationWorkspace, app, 'GetApplicationWorkspace'),
    [CredentialingOperation.GetSubmissionGate]: () => read(CredentialingOperation.GetSubmissionGate, app, 'GetSubmissionGate'),
    [CredentialingOperation.GetDocumentLibrary]: () => read(CredentialingOperation.GetDocumentLibrary, { SubjectID: ids.SubjectID }, 'GetDocumentLibrary'),
    [CredentialingOperation.GetMyCredentials]: () => read(CredentialingOperation.GetMyCredentials, { SubjectID: ids.SubjectID }, 'GetMyCredentials'),
    [CredentialingOperation.GetTeamSpaces]: () => read(CredentialingOperation.GetTeamSpaces, app, 'GetTeamSpaces'),
    [CredentialingOperation.GetTeamReport]: () => read(CredentialingOperation.GetTeamReport, app, 'GetTeamReport'),
    [CredentialingOperation.GetConversation]: async () => {
      await read(CredentialingOperation.GetConversation, { ...app, StandardID: null }, 'GetConversation (application)');
      for (const standardID of ids.StandardIDs) {
        await read(CredentialingOperation.GetConversation, { ...app, StandardID: standardID }, `GetConversation (${standardID})`);
      }
    },
  };
  const missing = Anonymity.OperationsServing('Applicant').filter((key) => !(key in reads) && !APPLICANT_WRITES.has(key));
  if (missing.length > 0) {
    throw new Error(`applicant operations with no capture driver in the probe: ${missing.join(', ')}`);
  }
  for (const run of Object.values(reads)) await run();
  // Operations an applicant cannot call are scanned too: their refusal is what reaches the applicant.
  await read(CredentialingOperation.GetRecordHistory, { Entity: 'Application', RecordID: ids.ApplicationID }, 'GetRecordHistory (own application)');
  await read(CredentialingOperation.GetReviewWorkspace, { ApplicationID: ids.ApplicationID, SectionID: null }, 'GetReviewWorkspace (own application)');
  await read(CredentialingOperation.GetVisitInterviews, app, 'GetVisitInterviews (own application)');
  await read(CredentialingOperation.MarkVisitInterviewRead, { SiteVisitInterviewID: randomUUID().toUpperCase(), AnswersReference: 'probe-ref' }, 'MarkVisitInterviewRead (own application)');
  await read(CredentialingOperation.GetDocketSummary, app, 'GetDocketSummary (own application)');
  const notes = await readRows(applicant.Provider, 'MJ: User Notifications', '', ['ID', 'UserID', 'Title', 'Message', 'ResourceConfiguration', 'ResourceRecordID']);
  outputs.push({ Name: 'MJ: User Notifications', Output: notes.Success ? notes.Rows : `refused ${notes.ErrorMessage}` });
  const mine = await CallOperation(Credentialing, CredentialingOperation.GetMyCredentials, { SubjectID: ids.SubjectID }, applicant);
  for (const credential of mine.Success ? mine.Output.Credentials : []) {
    const certificate = await GetRoute(applicant, CERTIFICATE_PATH(credential.CredentialID));
    outputs.push({ Name: `certificate ${credential.CredentialNumber}`, Output: `${certificate.status} ${certificate.contentType} ${certificate.body.length} bytes ${pdfMetadata(certificate.body)}` });
    if (credential.DecisionID != null) {
      const letter = await GetRoute(applicant, LETTER_PATH(credential.DecisionID));
      outputs.push({ Name: `letter of ${credential.CredentialNumber}`, Output: `${letter.status} ${letter.contentType} ${letter.body.length} bytes ${pdfMetadata(letter.body)}` });
    }
  }
  return outputs;
}

/** The applicant-callable operations that write: the lifecycle calls each on the applicant's own records. */
const APPLICANT_WRITES = new Set([
  CredentialingOperation.SaveResponse,
  CredentialingOperation.ConfirmResponse,
  CredentialingOperation.SubmitApplication,
  CredentialingOperation.PostMessage,
  CredentialingOperation.WithdrawApplication,
  CredentialingOperation.AttestInLieu,
  CredentialingOperation.ConfirmDocumentCurrent,
  CredentialingOperation.RequeueReading,
  CredentialingOperation.RefreshPrefills,
  CredentialingOperation.SubmitReportResponse,
  CredentialingOperation.StartAssessment,
]);

/**
 * The applicant writes the lifecycle has not called yet, each once on the applicant's own records at the
 * end (the application is decided, so each answers with its own sentence or does no harm), and scanned.
 * @param {PersonaSession} applicant
 * @param {{ ApplicationID: string; SubjectID: string; DocumentID: string; StandardID: string }} ids
 * @param {import('./probe-gate.mjs').OperationLedger} ledger
 */
async function captureApplicantWrites(applicant, ids, ledger) {
  const calls = [
    [CredentialingOperation.RefreshPrefills, { ApplicationID: ids.ApplicationID }],
    [CredentialingOperation.ConfirmDocumentCurrent, { EvidenceDocumentID: ids.DocumentID }],
    [CredentialingOperation.RequeueReading, { EvidenceDocumentID: ids.DocumentID }],
    [CredentialingOperation.AttestInLieu, { SubjectID: ids.SubjectID, DocumentRequirementID: randomUUID().toUpperCase(), Statement: 'We attest.' }],
    [CredentialingOperation.WithdrawApplication, { ApplicationID: ids.ApplicationID, Reason: 'Probe withdrawal of a decided application.' }],
    [CredentialingOperation.SubmitReportResponse, { ApplicationID: ids.ApplicationID, Body: 'Probe response to report.', DocumentIDs: [] }],
    [CredentialingOperation.StartAssessment, { ApplicationID: ids.ApplicationID, StandardID: ids.StandardID, Continue: false }],
  ];
  const outputs = [];
  for (const [key, input] of calls) {
    const result = await CallOperation(Credentialing, key, input, applicant);
    ledger.Record(key, applicant.Name, result);
    outputs.push({ Name: key, Output: result.Success ? result.Output ?? null : `${result.ResultCode ?? ''} ${result.ErrorMessage ?? ''}` });
  }
  return outputs;
}

/** The document-information words of a PDF (title, author) — the only text of a rendered letter readable without its fonts. */
function pdfMetadata(bytes) {
  const text = bytes.toString('latin1');
  const fields = [...text.matchAll(/\/(Title|Author|Subject|Keywords)\s*\(([^)]*)\)/g)].map((m) => `${m[1]}=${m[2]}`);
  return fields.join(' ');
}

/**
 * The people whose identity no applicant output may carry, as `MJ: Users` rows the control reader sees.
 * @param {Session} control
 * @param {string[]} userIDs
 */
async function identitiesOf(control, userIDs) {
  const ids = userIDs.filter((id) => id != null && id !== '');
  if (ids.length === 0) return [];
  return requireRows(control, 'MJ: Users', `ID IN (${ids.map((id) => `'${quote(id)}'`).join(', ')})`, ['ID', 'Email', 'Name', 'FirstName', 'LastName']);
}

/**
 * Verifies that every `VisitInterviews` entry inside `GetMySubjects` holds only `{ PersonName, Finished }`
 * — never an email address, answer, answers reference, standard ID/code, label, or interview ID — and,
 * when `interviewRows` are supplied from the control reader, scans the whole `GetMySubjects` output for
 * each interview's email, ID and standard ID/code.
 * @param {object | null | undefined} mySubjectsOutput
 * @param {{ ID: string; PersonEmail: string; StandardID: string }[]} [interviewRows]
 * @returns {string[]}
 */
function checkApplicantMySubjectsInterviews(mySubjectsOutput, interviewRows = []) {
  const issues = [];
  if (mySubjectsOutput == null || typeof mySubjectsOutput !== 'object') return issues;
  const subjects = Array.isArray(mySubjectsOutput.Subjects) ? mySubjectsOutput.Subjects : [];
  for (const subject of subjects) {
    const apps = Array.isArray(subject?.Applications) ? subject.Applications : [];
    for (const app of apps) {
      if (app?.VisitInterviews == null) continue;
      if (!Array.isArray(app.VisitInterviews)) {
        issues.push(`GetMySubjects.VisitInterviews is not an array for application ${String(app.ApplicationID ?? '')}`);
        continue;
      }
      for (const iv of app.VisitInterviews) {
        if (iv == null || typeof iv !== 'object') {
          issues.push('GetMySubjects.VisitInterviews contains a non-object entry');
          continue;
        }
        const keys = Object.keys(iv).sort();
        if (keys.length !== 2 || keys[0] !== 'Finished' || keys[1] !== 'PersonName') {
          issues.push(`GetMySubjects.VisitInterviews entry has unexpected keys [${keys.join(', ')}]`);
        }
        if (typeof iv.PersonName !== 'string' || iv.PersonName.includes('@')) {
          issues.push('GetMySubjects.VisitInterviews entry has invalid PersonName');
        }
        if (iv.Finished !== null && typeof iv.Finished !== 'boolean') {
          issues.push(`GetMySubjects.VisitInterviews entry has non-boolean/null Finished (${typeof iv.Finished})`);
        }
      }
    }
  }
  const needles = interviewRows
    .flatMap((row) => [row.ID, row.PersonEmail, row.StandardID])
    .filter((v) => typeof v === 'string' && v.trim().length >= 4);
  if (needles.length > 0) {
    const leaks = Anonymity.LeaksIn(mySubjectsOutput, needles);
    if (leaks.length > 0) {
      issues.push(`GetMySubjects leaked interview email/id/standard: ${leaks.slice(0, 3).join(' | ')}`);
    }
  }
  return issues;
}

/**
 * IDs that must never reach the applicant of `applicationID`: every observation, review run, assignment,
 * objection, release, held/declined/rewritten message and staff interview ID/email of the application,
 * as the control reader sees them.
 * @param {Session} control
 * @param {string} applicationID
 */
async function internalIDsOf(control, applicationID) {
  const app = `ApplicationID = '${quote(applicationID)}'`;
  const [observations, runs, assignments, objections, hidden, visitInterviews] = await Promise.all([
    requireRows(control, CredentialingEntity.ReviewObservation, app, ['ID', 'ReviewRunID', 'AIPromptRunID']),
    requireRows(control, CredentialingEntity.ReviewRun, app, ['ID']),
    requireRows(control, CredentialingEntity.ReviewAssignment, app, ['ID']),
    requireRows(control, CredentialingEntity.CommitteeObjection, app, ['ID']),
    requireRows(control, CredentialingEntity.ReviewMessage, `${app} AND (Lane = 'Internal' OR ReleaseState <> 'Not Required')`, ['ID']),
    requireRows(control, CredentialingEntity.SiteVisitInterview, app, ['ID', 'PersonEmail']),
  ]);
  return [
    ...observations.flatMap((o) => [o.ID, o.ReviewRunID, o.AIPromptRunID]),
    ...runs.map((r) => r.ID),
    ...assignments.map((a) => a.ID),
    ...objections.map((o) => o.ID),
    ...hidden.map((h) => h.ID),
    ...visitInterviews.flatMap((iv) => [iv.ID, iv.PersonEmail]),
  ].filter((v) => v != null && v !== '').map(String);
}

/**
 * P23: the gate applicant's complete reachable output at every stage of the lifecycle carries no
 * reviewer, committee member, signatory or staff identity, no internal-lane marker, no held or declined
 * text and no observation, run, assignment, objection or hidden-message ID; and every operation an
 * applicant can call was called and scanned. The same scan runs over applicant-a's world applications
 * (its In Review application, with the world's AI findings and reviewers, and its signed issuance).
 */
async function caseApplicantLifecycle(gate, control, world) {
  await probeCase('P23', gate.Applicant.Name, async () => {
    const people = await identitiesOf(control, [world.StaffAUserID, world.SignatoryUserID, gate.ReviewerOneUserID, gate.ReviewerTwoUserID, gate.MemberUserID]);
    const needles = [
      ...Anonymity.IdentityNeedles(...people),
      ...Object.values(gate.InternalMarkers),
      ...(await internalIDsOf(control, gate.ApplicationID)),
    ];
    const gateVisitInterviews = await requireRows(
      control,
      CredentialingEntity.SiteVisitInterview,
      `ApplicationID = '${quote(gate.ApplicationID)}'`,
      ['ID', 'PersonEmail', 'StandardID'],
    );
    const problems = [];
    let scanned = 0;
    for (const stage of gate.Stages) {
      for (const output of stage.Outputs) {
        scanned += 1;
        // The signer is named on the signed letter by design (FRD §2.2, Executive: "the named signatory who
        // issues credentials"); the letter's PDF metadata names only the organization, so it is scanned like the rest.
        const leaks = Anonymity.LeaksIn(output.Output, needles);
        if (leaks.length > 0) problems.push(`${stage.Stage} / ${output.Name}: ${leaks.slice(0, 3).join(' | ')}`);
        if (output.Name === 'GetMySubjects') {
          problems.push(...checkApplicantMySubjectsInterviews(output.Output, gateVisitInterviews));
        }
      }
    }
    const applicantKeys = Anonymity.OperationsServing('Applicant');
    const called = applicantKeys.filter((key) => (gate.Ledger.Calls.get(key) ?? []).some((c) => c.Actor === gate.Applicant.Name));
    const uncalled = applicantKeys.filter((key) => !called.includes(key));
    if (uncalled.length > 0) problems.push(`applicant operations never called: ${uncalled.join(', ')}`);
    const reachedCredential = gate.Stages.some((s) => s.Outputs.some((o) => o.Name.startsWith('letter of') && String(o.Output).startsWith('200 application/pdf')));
    if (!reachedCredential) problems.push('the applicant never downloaded its letter');
    const notified = gate.Stages.some((s) => s.Outputs.some((o) => o.Name === 'MJ: User Notifications' && Array.isArray(o.Output) && o.Output.length > 0));
    if (!notified) problems.push('the applicant received no notification, so the notification scan proves nothing');
    return {
      passed: problems.length === 0,
      detail: problems.length
        ? `LEAK ${problems.join('; ')}`
        : `${gate.Stages.length} stages, ${scanned} outputs, ${applicantKeys.length} applicant operations called, ${needles.length} needles (${people.length} people, ${Object.keys(gate.InternalMarkers).length} internal markers, internal IDs): nothing found`,
    };
  });
  await probeCase('P23', 'applicant-a (world)', async () => {
    const people = await identitiesOf(control, [world.StaffAUserID, world.SignatoryUserID, world.ReviewerAUserID, world.CommitteeAUserID, world.CommitteeBUserID]);
    const problems = [];
    let scanned = 0;
    for (const applicationID of [world.InReviewApplicationID, world.IssuanceApplicationID]) {
      const needles = [...Anonymity.IdentityNeedles(...people), ...(await internalIDsOf(control, applicationID))];
      const worldInterviews = await requireRows(
        control,
        CredentialingEntity.SiteVisitInterview,
        `ApplicationID = '${quote(applicationID)}'`,
        ['ID', 'PersonEmail', 'StandardID'],
      );
      const outputs = await captureApplicant(world.ApplicantA, { ApplicationID: applicationID, SubjectID: world.SubjectOneID, StandardIDs: [] }, null);
      for (const output of outputs) {
        scanned += 1;
        const leaks = Anonymity.LeaksIn(output.Output, needles);
        if (leaks.length > 0) problems.push(`${applicationID} / ${output.Name}: ${leaks.slice(0, 3).join(' | ')}`);
        if (output.Name === 'GetMySubjects') {
          problems.push(...checkApplicantMySubjectsInterviews(output.Output, worldInterviews));
        }
      }
    }
    return { passed: problems.length === 0, detail: problems.length ? `LEAK ${problems.join('; ')}` : `${scanned} outputs over the In Review and issued world applications: nothing found` };
  });
}

/**
 * P21 (a): every operation is reached past its guard by a caller with standing, on that caller's own
 * records — so no refusal elsewhere in the probe can be vacuous (an operation that refused everyone
 * would pass every cross-organization case). The evidence is the lifecycle's own calls plus one
 * harmless call per remaining operation (a read, or a write on the probe's own scratch records that a
 * later rule refuses with its own sentence). A call counts when it succeeded, or was refused with a
 * sentence other than `Record not found.` while the same call with a random ID is refused as not found
 * (the guard told the two apart). An operation with no evidence fails the case.
 */
async function casePositiveStanding(gate, actors, appTargets, reviewTargets) {
  await probeCase('P21', 'own records', async () => {
    const { StaffA: staffA, Admin: admin, ReviewerA: reviewerA, Signatory: signatory } = actors;
    const ledger = gate.Ledger;
    /** @param {string} key @param {string} actor @param {() => Promise<object>} own @param {(() => Promise<object>) | null} random */
    const probe = async (key, actor, own, random) => {
      const result = await own();
      if (!result.Success && random != null) {
        const control = await random();
        if (control.Success || control.ErrorMessage !== NOT_FOUND || result.ErrorMessage === NOT_FOUND) {
          ledger.Record(key, `${actor} (indistinct)`, { Success: false, ResultCode: 'INDISTINCT', ErrorMessage: `own: ${describe(result)}; random: ${describe(control)}` });
          return;
        }
      }
      ledger.Record(key, actor, result);
    };
    const rnd = () => randomUUID().toUpperCase();
    const s = staffA;
    const callAs = (/** @type {PersonaSession} */ who, /** @type {string} */ key, /** @type {object} */ input) => () => CallOperation(Credentialing, key, input, who);
    const O = CredentialingOperation;
    const P = gate;
    await probe(O.CreateProgram, 'staff-a', callAs(s, O.CreateProgram, { AccreditingOrganizationID: P.OrganizationID, Name: GATE_PROGRAM_NAME, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SGT', Description: null, FirstVersionLabel: '2026' }),
      callAs(s, O.CreateProgram, { AccreditingOrganizationID: rnd(), Name: GATE_PROGRAM_NAME, ProgramType: 'Certification', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SGT', Description: null, FirstVersionLabel: '2026' }));
    await probe(O.SaveProgramOutcomes, 'staff-a', callAs(s, O.SaveProgramOutcomes, { ProgramID: P.ProgramID, Outcomes: [] }), callAs(s, O.SaveProgramOutcomes, { ProgramID: rnd(), Outcomes: [] }));
    await probe(O.CloneVersionToDraft, 'staff-a', callAs(s, O.CloneVersionToDraft, { SourceVersionID: P.VersionID, NewLabel: '2026' }), callAs(s, O.CloneVersionToDraft, { SourceVersionID: rnd(), NewLabel: '2026' }));
    await probe(O.ReorderVersionTree, 'staff-a', callAs(s, O.ReorderVersionTree, { VersionID: P.VersionID, Sections: [], Standards: [] }), callAs(s, O.ReorderVersionTree, { VersionID: rnd(), Sections: [], Standards: [] }));
    await probe(O.SaveStagePlan, 'staff-a', callAs(s, O.SaveStagePlan, { ProgramVersionID: P.VersionID, Stages: [], DecisionMode: 'Passive Window', AIPreReviewOnSubmit: false }), callAs(s, O.SaveStagePlan, { ProgramVersionID: rnd(), Stages: [], DecisionMode: 'Passive Window', AIPreReviewOnSubmit: false }));
    await probe(O.SaveHook, 'staff-a', callAs(s, O.SaveHook, { ProgramVersionID: P.VersionID, HookID: null, Name: 'Probe Hook', StageCode: 'In Review', HookPoint: 'Gate', TargetKind: 'Agent', TargetID: rnd(), IsBlocking: true, TimeoutHours: 24, OnFailure: 'Hold', Sequence: 1 }), callAs(s, O.SaveHook, { ProgramVersionID: rnd(), HookID: null, Name: 'Probe Hook', StageCode: 'In Review', HookPoint: 'Gate', TargetKind: 'Agent', TargetID: rnd(), IsBlocking: true, TimeoutHours: 24, OnFailure: 'Hold', Sequence: 1 }));
    await probe(O.DeleteHook, 'staff-a', callAs(s, O.DeleteHook, { HookID: reviewTargets.ProgramVersionHookID }), callAs(s, O.DeleteHook, { HookID: rnd() }));
    await probe(O.ListHookTargets, 'staff-a', callAs(s, O.ListHookTargets, {}), null);
    await probe(O.GetDecisionModes, 'staff-a', callAs(s, O.GetDecisionModes, {}), null);
    await probe(O.GetPanelRoster, 'staff-a', callAs(s, O.GetPanelRoster, { ApplicationID: P.ApplicationID }), callAs(s, O.GetPanelRoster, { ApplicationID: rnd() }));
    await probe(O.ClosePanelVote, 'staff-a', callAs(s, O.ClosePanelVote, { ApplicationID: P.ApplicationID, PanelVoteID: rnd() }), callAs(s, O.ClosePanelVote, { ApplicationID: rnd(), PanelVoteID: rnd() }));
    await probe(O.RunStageHooks, 'staff-a', callAs(s, O.RunStageHooks, { ApplicationID: P.ApplicationID }), callAs(s, O.RunStageHooks, { ApplicationID: rnd() }));
    await probe(O.EndHookRun, 'staff-a', callAs(s, O.EndHookRun, { HookRunID: reviewTargets.HookRunID, Reason: 'Probe end stuck hook run' }), callAs(s, O.EndHookRun, { HookRunID: rnd(), Reason: 'Probe end stuck hook run' }));
    await probe(O.OverrideCheck, 'staff-a', callAs(s, O.OverrideCheck, { ApplicationCheckID: reviewTargets.ApplicationCheckID, Reason: 'Probe check override' }), callAs(s, O.OverrideCheck, { ApplicationCheckID: rnd(), Reason: 'Probe check override' }));
    await probe(O.RecordAssessmentResult, 'staff-a', callAs(s, O.RecordAssessmentResult, { ApplicationID: P.ApplicationID, StandardID: P.StandardID('1.1'), Passed: true, Score: null, Source: 'Probe assessment', ExternalReference: null, Reason: 'Probe assessment reason' }), callAs(s, O.RecordAssessmentResult, { ApplicationID: rnd(), StandardID: P.StandardID('1.1'), Passed: true, Score: null, Source: 'Probe assessment', ExternalReference: null, Reason: 'Probe assessment reason' }));
    await probe(O.CompleteStaffTask, 'staff-a', callAs(s, O.CompleteStaffTask, { StaffTaskID: reviewTargets.StaffTaskID, Outcome: 'Done', Note: 'Probe task completion' }), callAs(s, O.CompleteStaffTask, { StaffTaskID: rnd(), Outcome: 'Done', Note: 'Probe task completion' }));
    await probe(O.CreateOrganization, 'admin', callAs(admin, O.CreateOrganization, { Name: 'Sample Accrediting Body A', FirstStaffEmail: 'staff.a@example.test' }), null);
    await probe(O.CreateCommittee, 'staff-a', callAs(s, O.CreateCommittee, { ProgramID: P.ProgramID, Name: GATE_COMMITTEE_NAME, CommitteeTypeID: actors.CommitteeTypeID }), callAs(s, O.CreateCommittee, { ProgramID: rnd(), Name: GATE_COMMITTEE_NAME, CommitteeTypeID: actors.CommitteeTypeID }));
    const contacts = await requireRows(actors.Control, CredentialingEntity.SubjectContact, `SubjectID = '${quote(P.SubjectID)}'`, ['ID']);
    await probe(O.ReissueInvitation, 'staff-a', callAs(s, O.ReissueInvitation, { SubjectContactID: String(contacts[0].ID) }), callAs(s, O.ReissueInvitation, { SubjectContactID: rnd() }));
    const responses = await requireRows(actors.Control, CredentialingEntity.StandardResponse, `ApplicationID = '${quote(P.ApplicationID)}'`, ['ID']);
    await probe(O.ReopenResponse, 'staff-a', callAs(s, O.ReopenResponse, { ResponseID: String(responses[0].ID), Reason: 'Probe reopen of a decided application.' }), callAs(s, O.ReopenResponse, { ResponseID: rnd(), Reason: 'Probe reopen of a decided application.' }));
    await probe(O.SaveResponseSources, 'staff-a', callAs(s, O.SaveResponseSources, { StandardID: P.StandardID('1.1'), Sources: [] }), callAs(s, O.SaveResponseSources, { StandardID: rnd(), Sources: [] }));
    // signatory-a's own row, exactly as the world names it (a no-op that re-sends its link).
    await probe(O.SetSignatory, 'staff-a', callAs(s, O.SetSignatory, { AccreditingOrganizationID: P.OrganizationID, Email: 'signatory.a@example.test', FirstName: 'Signatory', LastName: 'A', Title: 'Executive Director', Active: true }), callAs(s, O.SetSignatory, { AccreditingOrganizationID: rnd(), Email: 'signatory.a@example.test', FirstName: 'Signatory', LastName: 'A', Title: 'Executive Director', Active: true }));
    // applicant-a on its own subject and a requirement of its program that must be uploaded (refused with that sentence).
    await probe(O.AttestInLieu, 'applicant-a', callAs(actors.ApplicantA, O.AttestInLieu, { SubjectID: appTargets.SubjectOne.ID, DocumentRequirementID: appTargets.ApplicantRequirementID, Statement: 'Probe attestation.' }), callAs(actors.ApplicantA, O.AttestInLieu, { SubjectID: rnd(), DocumentRequirementID: appTargets.ApplicantRequirementID, Statement: 'Probe attestation.' }));
    await probe(O.SendReviewLink, 'staff-a', callAs(s, O.SendReviewLink, { UserID: P.ReviewerOneUserID, AccreditingOrganizationID: P.OrganizationID, As: 'Reviewer' }), callAs(s, O.SendReviewLink, { UserID: rnd(), AccreditingOrganizationID: P.OrganizationID, As: 'Reviewer' }));
    await probe(O.GetPeople, 'staff-a', callAs(s, O.GetPeople, { AccreditingOrganizationID: P.OrganizationID }), callAs(s, O.GetPeople, { AccreditingOrganizationID: rnd() }));
    await probe(O.GetCommittees, 'staff-a', callAs(s, O.GetCommittees, { AccreditingOrganizationID: P.OrganizationID }), callAs(s, O.GetCommittees, { AccreditingOrganizationID: rnd() }));
    await probe(O.CloseApplication, 'staff-a', callAs(s, O.CloseApplication, { ApplicationID: P.ApplicationID }), callAs(s, O.CloseApplication, { ApplicationID: rnd() }));
    await probe(O.GetPipeline, 'staff-a', callAs(s, O.GetPipeline, { AccreditingOrganizationID: P.OrganizationID, Page: 1 }), callAs(s, O.GetPipeline, { AccreditingOrganizationID: rnd(), Page: 1 }));
    await probe(O.WithdrawAssignment, 'staff-a', callAs(s, O.WithdrawAssignment, { ReviewAssignmentID: P.AssignmentTwoID }), callAs(s, O.WithdrawAssignment, { ReviewAssignmentID: rnd() }));
    await probe(O.CreateReviewTeam, 'staff-a', callAs(s, O.CreateReviewTeam, { ApplicationID: P.ApplicationID, Kind: 'Oral Board', Name: 'Probe Oral Board' }), callAs(s, O.CreateReviewTeam, { ApplicationID: rnd(), Kind: 'Oral Board', Name: 'Probe Oral Board' }));
    await probe(O.SetAssignmentRole, 'staff-a', callAs(s, O.SetAssignmentRole, { ReviewAssignmentID: P.AssignmentTwoID, Role: 'Chair' }), callAs(s, O.SetAssignmentRole, { ReviewAssignmentID: rnd(), Role: 'Chair' }));
    await probe(O.DissolveReviewTeam, 'staff-a', callAs(s, O.DissolveReviewTeam, { ReviewTeamID: reviewTargets.ReviewTeamID }), callAs(s, O.DissolveReviewTeam, { ReviewTeamID: rnd() }));
    await probe(O.ScheduleSiteVisit, 'staff-a', callAs(s, O.ScheduleSiteVisit, { ApplicationID: reviewTargets.ReviewTeamApplicationID, ReviewTeamID: reviewTargets.ReviewTeamID, StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'On Site', Location: null, Agenda: null }), callAs(s, O.ScheduleSiteVisit, { ApplicationID: rnd(), ReviewTeamID: reviewTargets.ReviewTeamID, StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'On Site', Location: null, Agenda: null }));
    await probe(O.UpdateSiteVisit, 'staff-a', callAs(s, O.UpdateSiteVisit, { SiteVisitID: reviewTargets.SiteVisitID, StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'Virtual', Location: null, Agenda: null }), callAs(s, O.UpdateSiteVisit, { SiteVisitID: rnd(), StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'Virtual', Location: null, Agenda: null }));
    await probe(O.CompleteSiteVisit, 'staff-a', callAs(s, O.CompleteSiteVisit, { SiteVisitID: reviewTargets.SiteVisitID }), callAs(s, O.CompleteSiteVisit, { SiteVisitID: rnd() }));
    await probe(O.CancelSiteVisit, 'staff-a', callAs(s, O.CancelSiteVisit, { SiteVisitID: reviewTargets.SiteVisitID }), callAs(s, O.CancelSiteVisit, { SiteVisitID: rnd() }));
    await probe(O.RequestVisitInterviews, 'staff-a', callAs(s, O.RequestVisitInterviews, { ReviewTeamID: reviewTargets.ReviewTeamID, StandardID: reviewTargets.Standard1ID, DueAt: '2028-01-10T10:00:00.000Z', People: [{ Name: 'Probe Person', Title: 'Nurse', Email: 'probe.person@cedargrove.example' }] }), callAs(s, O.RequestVisitInterviews, { ReviewTeamID: rnd(), StandardID: reviewTargets.Standard1ID, DueAt: '2028-01-10T10:00:00.000Z', People: [{ Name: 'Probe Person', Title: 'Nurse', Email: 'probe.person@cedargrove.example' }] }));
    if (reviewTargets.SiteVisitInterviewID != null) {
      await probe(O.ResendVisitInterview, 'staff-a', callAs(s, O.ResendVisitInterview, { SiteVisitInterviewID: reviewTargets.SiteVisitInterviewID, DueAt: '2028-01-15T10:00:00.000Z' }), callAs(s, O.ResendVisitInterview, { SiteVisitInterviewID: rnd(), DueAt: '2028-01-15T10:00:00.000Z' }));
      await probe(O.CancelVisitInterview, 'staff-a', callAs(s, O.CancelVisitInterview, { SiteVisitInterviewID: reviewTargets.SiteVisitInterviewID }), callAs(s, O.CancelVisitInterview, { SiteVisitInterviewID: rnd() }));
      await probe(O.MarkVisitInterviewRead, 'staff-a', callAs(s, O.MarkVisitInterviewRead, { SiteVisitInterviewID: reviewTargets.SiteVisitInterviewID, AnswersReference: 'probe-ref' }), callAs(s, O.MarkVisitInterviewRead, { SiteVisitInterviewID: rnd(), AnswersReference: 'probe-ref' }));
    }
    await probe(O.GetVisitInterviews, 'staff-a', callAs(s, O.GetVisitInterviews, { ApplicationID: P.ApplicationID }), callAs(s, O.GetVisitInterviews, { ApplicationID: rnd() }));
    await probe(O.ScheduleOralBoardSession, 'staff-a', callAs(s, O.ScheduleOralBoardSession, { ApplicationID: reviewTargets.ReviewTeamApplicationID, ReviewTeamID: reviewTargets.ReviewTeamID, StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'Virtual', Location: null, Agenda: null }), callAs(s, O.ScheduleOralBoardSession, { ApplicationID: rnd(), ReviewTeamID: reviewTargets.ReviewTeamID, StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'Virtual', Location: null, Agenda: null }));
    await probe(O.UpdateOralBoardSession, 'staff-a', callAs(s, O.UpdateOralBoardSession, { OralBoardSessionID: reviewTargets.OralBoardSessionID, StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'Virtual', Location: null, Agenda: null }), callAs(s, O.UpdateOralBoardSession, { OralBoardSessionID: rnd(), StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'Virtual', Location: null, Agenda: null }));
    await probe(O.CancelOralBoardSession, 'staff-a', callAs(s, O.CancelOralBoardSession, { OralBoardSessionID: reviewTargets.OralBoardSessionID }), callAs(s, O.CancelOralBoardSession, { OralBoardSessionID: rnd() }));
    await probe(O.ReactToObservation, 'reviewer-a', callAs(reviewerA, O.ReactToObservation, { ObservationID: reviewTargets.ReviewFindingID, Reaction: 'Disagree' }), callAs(reviewerA, O.ReactToObservation, { ObservationID: rnd(), Reaction: 'Disagree' }));
    await probe(O.RequestReviewRun, 'staff-a', callAs(s, O.RequestReviewRun, { ApplicationID: P.ApplicationID, SectionID: null }), callAs(s, O.RequestReviewRun, { ApplicationID: rnd(), SectionID: null }));
    await probe(O.GetProvenance, 'staff-a', callAs(s, O.GetProvenance, { ObservationID: reviewTargets.ReviewFindingID }), callAs(s, O.GetProvenance, { ObservationID: rnd() }));
    await probe(O.ListBindableQueries, 'staff-a', callAs(s, O.ListBindableQueries, { ProgramID: P.ProgramID }), callAs(s, O.ListBindableQueries, { ProgramID: rnd() }));
    await probe(O.GetBindings, 'staff-a', callAs(s, O.GetBindings, { ProgramVersionID: P.VersionID }), callAs(s, O.GetBindings, { ProgramVersionID: rnd() }));
    await probe(O.SaveBinding, 'staff-a', callAs(s, O.SaveBinding, { StandardID: P.StandardID('1.1'), SourceType: 'Host Query', QueryID: null, ResultField: null, PartyParameter: null, Mode: 'Prefill Only' }), callAs(s, O.SaveBinding, { StandardID: rnd(), SourceType: 'Host Query', QueryID: null, ResultField: null, PartyParameter: null, Mode: 'Prefill Only' }));
    const source = await requireRows(actors.Control, CredentialingEntity.ResponseSource, `ID = '${quote(appTargets.OrgAResponseSourceID)}'`, ['ID', 'Status', 'StandardID']);
    const sourcesOfStandard = await requireRows(actors.Control, CredentialingEntity.ResponseSource, `StandardID = '${quote(String(source[0].StandardID))}'`, ['ID', 'Rank']);
    await probe(O.SetBindingStatus, 'staff-a', callAs(s, O.SetBindingStatus, { ResponseSourceID: appTargets.OrgAResponseSourceID, To: String(source[0].Status) }), callAs(s, O.SetBindingStatus, { ResponseSourceID: rnd(), To: String(source[0].Status) }));
    await probe(O.ReorderBindings, 'staff-a', callAs(s, O.ReorderBindings, { StandardID: String(source[0].StandardID), ResponseSourceIDs: sourcesOfStandard.sort((a, b) => Number(a.Rank) - Number(b.Rank)).map((r) => String(r.ID)) }), callAs(s, O.ReorderBindings, { StandardID: rnd(), ResponseSourceIDs: [] }));
    // A binding of Organization A whose version a subject has an application on (DryRunBinding requires both).
    const bound = await requireRows(actors.Control, CredentialingEntity.ResponseSource, `Status <> 'Retired' AND ProgramVersionID IN (SELECT a.ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwApplications] a INNER JOIN [__mj_BizAppsCredentialing].[vwSubjects] sj ON sj.ID = a.SubjectID WHERE sj.AccreditingOrganizationID = '${quote(P.OrganizationID)}')`, ['ID', 'ProgramVersionID']);
    const boundSubject = bound.length ? await requireRows(actors.Control, CredentialingEntity.Application, `ProgramVersionID = '${quote(String(bound[0].ProgramVersionID))}'`, ['SubjectID']) : [];
    if (bound.length && boundSubject.length) {
      await probe(O.DryRunBinding, 'staff-a', callAs(s, O.DryRunBinding, { ResponseSourceID: String(bound[0].ID), SubjectID: String(boundSubject[0].SubjectID) }), callAs(s, O.DryRunBinding, { ResponseSourceID: rnd(), SubjectID: String(boundSubject[0].SubjectID) }));
    }
    await probe(O.GetDecisions, 'staff-a', callAs(s, O.GetDecisions, { AccreditingOrganizationID: P.OrganizationID, Page: 1 }), callAs(s, O.GetDecisions, { AccreditingOrganizationID: rnd(), Page: 1 }));
    await probe(O.GetConditions, 'staff-a', callAs(s, O.GetConditions, { AccreditingOrganizationID: P.OrganizationID, Filter: 'Due' }), callAs(s, O.GetConditions, { AccreditingOrganizationID: rnd(), Filter: 'Due' }));
    await probe(O.SaveConditions, 'staff-a', callAs(s, O.SaveConditions, { DecisionID: P.DecisionID, Conditions: [] }), callAs(s, O.SaveConditions, { DecisionID: rnd(), Conditions: [] }));
    await probe(O.GetScopeCandidates, 'staff-a', callAs(s, O.GetScopeCandidates, { ApplicationID: P.ApplicationID }), callAs(s, O.GetScopeCandidates, { ApplicationID: rnd() }));
    await probe(O.SaveDecisionScope, 'staff-a', callAs(s, O.SaveDecisionScope, { DecisionID: P.DecisionID, OrganizationIDs: [] }), callAs(s, O.SaveDecisionScope, { DecisionID: rnd(), OrganizationIDs: [] }));
    await probe(O.WaiveCondition, 'staff-a', callAs(s, O.WaiveCondition, { ConditionID: reviewTargets.ConditionID, Reason: '' }), callAs(s, O.WaiveCondition, { ConditionID: rnd(), Reason: '' }));
    await probe(O.GetOrganizationTemplates, 'staff-a', callAs(s, O.GetOrganizationTemplates, { AccreditingOrganizationID: P.OrganizationID }), callAs(s, O.GetOrganizationTemplates, { AccreditingOrganizationID: rnd() }));
    await probe(O.SaveOrganizationTemplate, 'staff-a', callAs(s, O.SaveOrganizationTemplate, { AccreditingOrganizationID: P.OrganizationID, Kind: 'Decision Letter', Body: 'Probe {{NoSuchPlaceholder}}' }), callAs(s, O.SaveOrganizationTemplate, { AccreditingOrganizationID: rnd(), Kind: 'Decision Letter', Body: 'Probe {{NoSuchPlaceholder}}' }));
    await probe(O.RecordDecision, 'staff-a', callAs(s, O.RecordDecision, { DecisionID: P.DecisionID }), callAs(s, O.RecordDecision, { DecisionID: rnd() }));
    await probe(O.GetCredentials, 'staff-a', callAs(s, O.GetCredentials, { AccreditingOrganizationID: P.OrganizationID, Page: 1 }), callAs(s, O.GetCredentials, { AccreditingOrganizationID: rnd(), Page: 1 }));
    const orgACreds = await requireRows(actors.Control, CredentialingEntity.Credential, `SubjectID IN (SELECT ID FROM [__mj_BizAppsCredentialing].[vwSubjects] WHERE AccreditingOrganizationID = '${quote(P.OrganizationID)}') AND Status = 'Active'`, ['ID'], 1);
    const activeOrgACredID = orgACreds.length ? String(orgACreds[0].ID) : reviewTargets.IssuedCredentialID;
    await probe(O.ChangeCredentialStanding, 'staff-a', callAs(s, O.ChangeCredentialStanding, { CredentialID: activeOrgACredID, To: 'Probation', Reason: '' }), callAs(s, O.ChangeCredentialStanding, { CredentialID: rnd(), To: 'Probation', Reason: '' }));
    await probe(O.RecordExternalCredential, 'staff-a', callAs(s, O.RecordExternalCredential, { SubjectID: appTargets.SubjectOne.ID, ProgramID: P.ProgramID, IssuerName: '', Reference: null, IssuedOn: '2026-01-01', ExpiresOn: '2028-01-01' }), callAs(s, O.RecordExternalCredential, { SubjectID: rnd(), ProgramID: rnd(), IssuerName: '', Reference: null, IssuedOn: '2026-01-01', ExpiresOn: '2028-01-01' }));
    await probe(O.GetTrust, 'staff-a', callAs(s, O.GetTrust, { ProgramVersionID: P.VersionID }), callAs(s, O.GetTrust, { ProgramVersionID: rnd() }));
    await probe(O.ChangeEvaluationMode, 'staff-a', callAs(s, O.ChangeEvaluationMode, { StandardID: P.StandardID('1.1'), To: 'Human Only' }), callAs(s, O.ChangeEvaluationMode, { StandardID: rnd(), To: 'Human Only' }));
    await probe(O.StartEvaluation, 'staff-a', callAs(s, O.StartEvaluation, { ProgramVersionID: P.VersionID }), callAs(s, O.StartEvaluation, { ProgramVersionID: rnd() }));
    await probe(O.GetEvaluation, 'staff-a', callAs(s, O.GetEvaluation, { EvaluationRunID: reviewTargets.EvaluationRunID }), callAs(s, O.GetEvaluation, { EvaluationRunID: rnd() }));
    const notText = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    await probe(O.ProposeFromHandbook, 'staff-a', callAs(s, O.ProposeFromHandbook, { ProgramVersionID: P.VersionID, FileName: 'handbook.png', Base64: notText }), callAs(s, O.ProposeFromHandbook, { ProgramVersionID: rnd(), FileName: 'handbook.png', Base64: notText }));
    await probe(O.ApplyHandbookProposal, 'staff-a', callAs(s, O.ApplyHandbookProposal, { ProgramVersionID: P.VersionID, Sections: [] }), callAs(s, O.ApplyHandbookProposal, { ProgramVersionID: rnd(), Sections: [] }));
    await probe(O.GetStandardUsage, 'staff-a', callAs(s, O.GetStandardUsage, { StandardID: P.StandardID('1.1') }), callAs(s, O.GetStandardUsage, { StandardID: rnd() }));
    await probe(O.GetRecordHistory, 'staff-a', callAs(s, O.GetRecordHistory, { Entity: 'Application', RecordID: P.ApplicationID }), callAs(s, O.GetRecordHistory, { Entity: 'Application', RecordID: rnd() }));
    await probe(O.GetRecordHistory, 'signatory-a', callAs(signatory, O.GetRecordHistory, { Entity: 'Decision', RecordID: P.DecisionID }), callAs(signatory, O.GetRecordHistory, { Entity: 'Decision', RecordID: rnd() }));
    await probe(O.GetDashboard, 'staff-a', callAs(s, O.GetDashboard, { AccreditingOrganizationID: P.OrganizationID }), callAs(s, O.GetDashboard, { AccreditingOrganizationID: rnd() }));
    await probe(O.GetTeamSpaces, 'staff-a', callAs(s, O.GetTeamSpaces, { ApplicationID: P.ApplicationID }), callAs(s, O.GetTeamSpaces, { ApplicationID: rnd() }));
    await probe(O.StartFollowUpApplication, 'staff-a', callAs(s, O.StartFollowUpApplication, { CredentialID: reviewTargets.IssuedCredentialID, Kind: 'Monitoring Report', ConditionIDs: [], SectionIDs: [] }), callAs(s, O.StartFollowUpApplication, { CredentialID: rnd(), Kind: 'Monitoring Report', ConditionIDs: [], SectionIDs: [] }));
    await probe(O.ResolveFollowUp, 'staff-a', callAs(s, O.ResolveFollowUp, { ApplicationID: P.ApplicationID, Resolutions: [] }), callAs(s, O.ResolveFollowUp, { ApplicationID: rnd(), Resolutions: [] }));
    await probe(O.GetTeamReport, 'staff-a', callAs(s, O.GetTeamReport, { ApplicationID: P.ApplicationID }), callAs(s, O.GetTeamReport, { ApplicationID: rnd() }));
    await probe(O.ReleaseTeamReport, 'staff-a', callAs(s, O.ReleaseTeamReport, { TeamReportID: reviewTargets.TeamReportID }), callAs(s, O.ReleaseTeamReport, { TeamReportID: rnd() }));
    const openOrgAApps = await requireRows(actors.Control, CredentialingEntity.Application, `Status IN ('In Review', 'Site Visit', 'Team Report') AND ID <> '${quote(reviewTargets.InReviewApplicationID)}' AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.AccreditingOrganizationID = '${quote(P.OrganizationID)}')`, ['ID'], 1);
    const openOrgAAppID = String(openOrgAApps[0].ID);
    const p21TeamRes = await CallOperation(Credentialing, O.CreateReviewTeam, { ApplicationID: openOrgAAppID, Kind: 'Desk Review', Name: `Probe Report Team ${randomUUID().slice(0, 6)}` }, s);
    const p21TeamID = String(p21TeamRes.Output.ReviewTeamID);
    const p21RevEmail = `probe.chair.${randomUUID().slice(0, 8)}@example.test`;
    const p21InvRes = await CallOperation(Credentialing, O.InviteReviewer, { AccreditingOrganizationID: P.OrganizationID, Email: p21RevEmail, FirstName: 'Probe', LastName: 'TeamChair' }, s);
    const p21Chair = await OpenInvitationSession('p21-team-chair', p21RevEmail, String(p21InvRes.Output.InvitationUrl));
    const p21Sections = await requireRows(actors.Control, CredentialingEntity.Section, `ProgramVersionID IN (SELECT ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwApplications] WHERE ID = '${quote(openOrgAAppID)}')`, ['ID'], 1);
    await CallOperation(Credentialing, O.AssignReviewer, { ApplicationID: openOrgAAppID, ReviewerUserID: String(p21InvRes.Output.UserID), SectionIDs: [String(p21Sections[0].ID)], DueAt: null, ReviewTeamID: p21TeamID, Role: 'Chair' }, s);
    const p21Stds = await requireRows(actors.Control, CredentialingEntity.Standard, `SectionID = '${quote(String(p21Sections[0].ID))}'`, ['ID'], 1);
    await probe(O.SubmitOralBoardScore, 'p21-team-chair', callAs(p21Chair, O.SubmitOralBoardScore, { ApplicationID: openOrgAAppID, StandardID: String(p21Stds[0].ID), Answers: [{ CriterionID: rnd(), ScaleLevelID: rnd(), RawValue: null, Rationale: null }] }), callAs(p21Chair, O.SubmitOralBoardScore, { ApplicationID: rnd(), StandardID: String(p21Stds[0].ID), Answers: [{ CriterionID: rnd(), ScaleLevelID: rnd(), RawValue: null, Rationale: null }] }));
    await probe(O.CloseOralBoard, 'staff-a', callAs(s, O.CloseOralBoard, { ApplicationID: openOrgAAppID, StandardID: String(p21Stds[0].ID) }), callAs(s, O.CloseOralBoard, { ApplicationID: rnd(), StandardID: String(p21Stds[0].ID) }));
    await probe(O.SaveTeamReport, 'p21-team-chair', callAs(p21Chair, O.SaveTeamReport, { ApplicationID: openOrgAAppID, ReviewTeamID: p21TeamID, Body: 'P21 positive standing report.', ObservationIDs: [] }), callAs(p21Chair, O.SaveTeamReport, { ApplicationID: openOrgAAppID, ReviewTeamID: rnd(), Body: 'P21 positive standing report.', ObservationIDs: [] }));
    const p21ReportRows = await requireRows(actors.Control, CredentialingEntity.TeamReport, `ReviewTeamID = '${quote(p21TeamID)}'`, ['ID'], 1);
    await probe(O.SubmitTeamReport, 'p21-team-chair', callAs(p21Chair, O.SubmitTeamReport, { TeamReportID: String(p21ReportRows[0].ID) }), callAs(p21Chair, O.SubmitTeamReport, { TeamReportID: rnd() }));

    const evidence = [];
    const missing = [];
    for (const key of Anonymity.AllOperationKeys()) {
      const good = (ledger.Calls.get(key) ?? []).filter((c) => !c.Actor.endsWith('(indistinct)') && (c.Success || (c.ResultCode !== 'FORBIDDEN' && c.ErrorMessage !== NOT_FOUND)));
      if (good.length === 0) {
        const tried = (ledger.Calls.get(key) ?? []).map((c) => `${c.Actor}: ${c.Success ? 'ok' : `${c.ResultCode} "${c.ErrorMessage}"`}`);
        missing.push(`${key} [${tried.join(' / ') || 'never called'}]`);
      } else {
        evidence.push(`${key.replace('Credentialing.', '')}:${good[0].Actor}${good[0].Success ? '' : '(refused after the guard)'}`);
      }
    }
    return {
      passed: missing.length === 0,
      detail: missing.length
        ? `no caller with standing reached past the guard of: ${missing.join('; ')}`
        : `all ${evidence.length} operations reached past their guard by a caller with standing (${evidence.filter((e) => !e.includes('refused')).length} succeeded, ${evidence.filter((e) => e.includes('refused')).length} refused by a later rule that a random ID never reaches)`,
    };
  });
}

/** P22: the platform entities whose rows identify people or hold their work, read by every external persona. */
const SENSITIVE_PLATFORM_ENTITIES = [
  'MJ: Users',
  'MJ: Roles',
  'MJ: User Roles',
  'MJ: Files',
  'MJ: File Storage Accounts',
  'MJ: Record Changes',
  'MJ: Audit Logs',
  'MJ: Queries',
  'MJ: AI Prompt Runs',
  'MJ: AI Prompt Run Medias',
  'MJ: AI Agent Runs',
  'MJ: AI Agent Run Steps',
  'MJ: User Notifications',
  'MJ: Magic Link Invites',
  'MJ: Magic Link Redemptions',
  'MJ_BizApps_Common: People',
  'MJ_BizApps_Common: Organizations',
  'Committees: Committees',
  'Committees: Terms',
  'Committees: Memberships',
  'MJ_BizApps_Tasks: Tasks',
  'MJ_BizApps_Tasks: Task Assignments',
  'MJ_BizApps_Tasks: Task Comments',
  'MJ: Rubric Evaluations',
  'MJ: Rubric Evaluation Scores',
];
/** Platform entities a signed-in user reads its own rows of (core permissions with the platform's own-rows filters). */
const OWN_ROWS_BY_USER = new Set(['MJ: User Roles', 'MJ: User Notifications']);

/**
 * P22: an external persona's RunView, single-record load and record-name lookup over every credentialing
 * entity (enumerated from `CredentialingEntity`) and every sensitive platform entity returns only what B2
 * (and Collaboration, for `Credentialing Reviewer` and for an applicant holding `Space Participant`)
 * allows: an applicant's own subjects' rows of the nine applicant-data entities, its own rows of the
 * user-scoped platform entities, and the Collaboration-scoped user/people/file/task rows in the spaces
 * the persona reaches through its seats (a reviewer's panel and team spaces; an applicant's own
 * application spaces, whose Team band it never sees, so only their Shared-band items). A real row of
 * every entity outside the persona's reach is the load target, and the control reader must see rows of
 * it, so a read that finds nothing proves something.
 * @param {PersonaSession} persona
 * @param {Set<string>} ownSubjectIDs lower-case subject IDs the persona is a contact of
 * @param {Session} control
 */
async function caseExternalEntitySweep(persona, ownSubjectIDs, control) {
  await probeCase('P22', persona.Name, async () => {
    const session = persona.Provider;
    const me = String(session.CurrentUser.ID).toLowerCase();
    const isReviewer = session.CurrentUser.UserRoles.some((r) => r.Role === 'Credentialing Reviewer');
    // A subject contact's user holds Space Participant and reads Collaboration through its application spaces' seats.
    const inCollaboration = isReviewer || session.CurrentUser.UserRoles.some((r) => r.Role === 'Space Participant');
    const applicantData = new Map(APPLICANT_DATA_ENTITIES.map((e) => [e.Name, e.SubjectColumn]));

    /** @type {Set<string>} */
    const allowedPeopleIDs = new Set();
    /** @type {Set<string>} */
    const allowedFileIDs = new Set();
    /** @type {Set<string>} */
    const allowedTaskIDs = new Set();
    if (inCollaboration) {
      // The spaces the persona reaches are Collaboration's own answer (`fnCollaborationAccess`, the function every
      // Collaboration read filter uses): its Active seats on spaces whose status is visible. A closed Credentialing
      // space keeps a visible status (its writable terminal `Closed`), so it stays in reach.
      const reach = reachedSpacesSubquery(me);
      const mySeats = await readRows(
        control,
        'MJ_BizApps_Collaboration: Space Members',
        `UserID = '${quote(me)}' AND Status = 'Active' AND SpaceID IN (${reach})`,
        ['SpaceID'],
      );
      const spaceIDs = [...new Set((mySeats.Success ? mySeats.Rows : []).map((r) => String(r.SpaceID)))];
      const spaceList = spaceIDs.map((id) => `'${quote(id)}'`).join(', ');
      const peopleFilter = spaceIDs.length > 0
        ? `LinkedUserID = '${quote(me)}' OR LinkedUserID IN (SELECT m.UserID FROM [__mj_BizAppsCollaboration].[vwSpaceMembers] m WHERE m.Status = N'Active' AND m.SpaceID IN (${spaceList}))`
        : `LinkedUserID = '${quote(me)}'`;
      const peopleRows = await readRows(control, 'MJ_BizApps_Common: People', peopleFilter, ['ID']);
      for (const r of peopleRows.Success ? peopleRows.Rows : []) allowedPeopleIDs.add(String(r.ID).toLowerCase());
      if (spaceIDs.length > 0) {
        const filesEntity = control.Entities.find((e) => e.Name === 'MJ: Files');
        const tasksEntity = control.Entities.find((e) => e.Name === 'MJ_BizApps_Tasks: Tasks');
        // Team-band items only where the seat sees the Team band (an applicant's client-member seat never does).
        const itemsRes = await readRows(
          control,
          'MJ_BizApps_Collaboration: Space Items',
          `SpaceID IN (${spaceList}) AND (Band = N'Shared' OR SpaceID IN (${reach} WHERE CanSeeTeam = 1))`,
          ['EntityID', 'RecordID'],
        );
        for (const item of itemsRes.Success ? itemsRes.Rows : []) {
          const eid = String(item.EntityID).toLowerCase();
          const bare = String(item.RecordID ?? '').replace(/^ID\|/i, '').toLowerCase();
          if (filesEntity && eid === filesEntity.ID.toLowerCase()) allowedFileIDs.add(bare);
          if (tasksEntity && eid === tasksEntity.ID.toLowerCase()) allowedTaskIDs.add(bare);
        }
      }
    }

    const problems = [];
    /** @type {string[]} */
    const empty = [];
    let refused = 0;
    let loads = 0;
    for (const entityName of [...ALL_CREDENTIALING_ENTITIES, ...SENSITIVE_PLATFORM_ENTITIES]) {
      const info = session.Entities.find((e) => e.Name === entityName);
      if (info == null) {
        problems.push(`${entityName}: not in the metadata the persona receives`);
        continue;
      }
      const subjectColumn = applicantData.get(entityName);
      const userColumn = OWN_ROWS_BY_USER.has(entityName) ? 'UserID' : null;
      const fields = ['ID', ...(subjectColumn && subjectColumn !== 'ID' ? [subjectColumn] : []), ...(userColumn ? [userColumn] : [])];
      const res = await readRows(session, entityName, '', fields);
      if (!res.Success) {
        if (READ_REFUSAL.test(res.ErrorMessage)) refused += 1;
        else problems.push(`${entityName}: RunView failed for another reason: ${res.ErrorMessage}`);
      } else {
        const foreign = res.Rows.filter((r) => {
          const rid = String(r.ID).toLowerCase();
          if (subjectColumn) return !ownSubjectIDs.has(String(r[subjectColumn]).toLowerCase());
          if (userColumn) return String(r[userColumn]).toLowerCase() !== me;
          if (inCollaboration && entityName === 'MJ: Users') return rid !== me;
          if (inCollaboration && entityName === 'MJ_BizApps_Common: People') return !allowedPeopleIDs.has(rid);
          if (inCollaboration && entityName === 'MJ: Files') return !allowedFileIDs.has(rid);
          if (inCollaboration && entityName === 'MJ_BizApps_Tasks: Tasks') return !allowedTaskIDs.has(rid);
          return true;
        });
        if (foreign.length > 0) problems.push(`${entityName}: RunView returned ${foreign.length} row(s) outside the persona's own`);
      }
      // A real row of the entity the persona has no standing on.
      const notIn = (ids) => (ids.size ? ` AND ID NOT IN (${[...ids].map((id) => `'${quote(id)}'`).join(', ')})` : '');
      const exclude = subjectColumn
        ? (ownSubjectIDs.size ? ` AND ${subjectColumn} NOT IN (${[...ownSubjectIDs].map((id) => `'${quote(id)}'`).join(', ')})` : '')
        : userColumn
          ? ` AND ${userColumn} <> '${quote(me)}'`
          : entityName === 'MJ: Users'
            ? ` AND ID <> '${quote(me)}'`
            : inCollaboration && entityName === 'MJ_BizApps_Common: People'
              ? notIn(allowedPeopleIDs)
              : inCollaboration && entityName === 'MJ: Files'
                ? notIn(allowedFileIDs)
                : inCollaboration && entityName === 'MJ_BizApps_Tasks: Tasks'
                  ? notIn(allowedTaskIDs)
                  : '';
      // One row is the load target. Never every row: an unbounded ID read of a platform table the size
      // of this instance's `MJ: Record Changes` (385,757 rows) costs MJAPI more than its 4 GB heap
      // (measured: 25,000 IDs +572 MB, 50,000 IDs +872 MB; docs/dev-instance.md, "Delivering a backlog").
      const targets = await readRows(control, entityName, `1 = 1${exclude}`, ['ID'], 1);
      if (!targets.Success) {
        problems.push(`${entityName}: the control reader cannot list it (${targets.ErrorMessage}), so the load proves nothing`);
        continue;
      }
      if (targets.Rows.length === 0) {
        // No row of the entity exists in this instance: there is nothing to load, and the RunView above is the proof.
        empty.push(entityName.replace(/^MJ(_BizApps_[A-Za-z]+)?: /, ''));
        continue;
      }
      const id = String(targets.Rows[0].ID);
      const entity = await session.GetEntityObject(entityName, session.CurrentUser);
      let loaded = false;
      try {
        loaded = await entity.InnerLoad(CompositeKey.FromID(id));
      } catch {
        loaded = false;
      }
      let name = '';
      try {
        name = (await session.GetEntityRecordName(entityName, CompositeKey.FromID(id))) ?? '';
      } catch {
        name = '';
      }
      loads += 1;
      if (loaded) problems.push(`${entityName}: single-record load of ${id} RETURNED THE RECORD`);
      if (name) problems.push(`${entityName}: record name of ${id} RETURNED "${name}"`);
    }
    return {
      passed: problems.length === 0,
      detail: problems.length
        ? `LEAK ${problems.join('; ')}`
        : `${ALL_CREDENTIALING_ENTITIES.length} credentialing + ${SENSITIVE_PLATFORM_ENTITIES.length} platform entities: ${refused} RunViews refused, the rest only own/in-reach rows; ${loads} single loads and record names of foreign rows found nothing${empty.length ? ` (no row exists of ${empty.join(', ')})` : ''}`,
    };
  });
}

/**
 * P24: a reviewer's reachable output holds nothing of an application it is not assigned to, of a section
 * outside its scope, or of another reviewer's identity; a frozen document no in-scope answer or finding
 * cites is not served to it; a conflicted reviewer reaches nothing.
 */
async function caseReviewerScope(gate, reviewTargets, control, conflicted) {
  await probeCase('P24', gate.ReviewerOne.Name, async () => {
    const r1 = gate.ReviewerOne;
    const problems = [];
    const outputs = [];
    const O = CredentialingOperation;
    /** @param {string} label @param {string} key @param {object} input */
    const reach = async (label, key, input) => {
      const result = await CallOperation(Credentialing, key, input, r1);
      outputs.push({ Name: label, Output: result.Success ? result.Output : `${result.ResultCode} ${result.ErrorMessage}` });
      return result;
    };
    await reach('GetMyAssignments', O.GetMyAssignments, {});
    const own = await reach('GetReviewWorkspace (section 1)', O.GetReviewWorkspace, { ApplicationID: gate.ApplicationID, SectionID: gate.SectionIDs[0] });
    if (!own.Success) problems.push(`its own section did not open: ${describe(own)}`);
    await reach('GetConversation (application)', O.GetConversation, { ApplicationID: gate.ApplicationID, StandardID: null });
    await reach('GetConversation (1.1)', O.GetConversation, { ApplicationID: gate.ApplicationID, StandardID: gate.StandardID('1.1') });
    await reach('GetComparableAnswers (1.1)', O.GetComparableAnswers, { ApplicationID: gate.ApplicationID, StandardID: gate.StandardID('1.1') });
    // Each out-of-scope call against the same call with a random ID in place of the out-of-scope one: byte-equal.
    const rnd = () => randomUUID().toUpperCase();
    const outOfScope = [
      ['GetReviewWorkspace (section 2)', O.GetReviewWorkspace, { ApplicationID: gate.ApplicationID, SectionID: gate.SectionIDs[1] }, { ApplicationID: gate.ApplicationID, SectionID: rnd() }],
      ['GetConversation (2.1)', O.GetConversation, { ApplicationID: gate.ApplicationID, StandardID: gate.StandardID('2.1') }, { ApplicationID: gate.ApplicationID, StandardID: rnd() }],
      ['GetComparableAnswers (2.1)', O.GetComparableAnswers, { ApplicationID: gate.ApplicationID, StandardID: gate.StandardID('2.1') }, { ApplicationID: gate.ApplicationID, StandardID: rnd() }],
      ['PostObservation (2.1)', O.PostObservation, { ApplicationID: gate.ApplicationID, StandardID: gate.StandardID('2.1'), Body: 'Probe out-of-scope observation' }, { ApplicationID: gate.ApplicationID, StandardID: rnd(), Body: 'Probe out-of-scope observation' }],
      ['GetProvenance (reviewer 2 observation)', O.GetProvenance, { ObservationID: gate.ObservationTwoID }, { ObservationID: rnd() }],
      ['ResolveObservation (reviewer 2 observation)', O.ResolveObservation, { ObservationID: gate.ObservationTwoID }, { ObservationID: rnd() }],
      ['GetReviewWorkspace (unassigned world application)', O.GetReviewWorkspace, { ApplicationID: reviewTargets.InReviewApplicationID, SectionID: null }, { ApplicationID: rnd(), SectionID: null }],
      ['GetVisitInterviews (non-visiting reviewer)', O.GetVisitInterviews, { ApplicationID: gate.ApplicationID }, { ApplicationID: rnd() }],
      ['MarkVisitInterviewRead (non-visiting reviewer)', O.MarkVisitInterviewRead, { SiteVisitInterviewID: reviewTargets.SiteVisitInterviewID ?? rnd(), AnswersReference: 'probe-ref' }, { SiteVisitInterviewID: rnd(), AnswersReference: 'probe-ref' }],
      ['AttestNoConflict (reviewer 2 assignment)', O.AttestNoConflict, { ReviewAssignmentID: gate.AssignmentTwoID }, { ReviewAssignmentID: rnd() }],
    ];
    for (const [label, key, input, random] of outOfScope) {
      const result = await reach(label, key, input);
      const control = await CallOperation(Credentialing, key, random, r1);
      if (result.Success || describe(result) !== describe(control)) problems.push(`${label}: ${describe(result)} vs random ${describe(control)}`);
    }
    for (const route of [`/credentialing/applications/${gate.ApplicationID}/documents/${gate.DocumentID}/content`, `/credentialing/applications/${gate.ApplicationID}/documents/${gate.DocumentID}/text`]) {
      const real = await GetRoute(r1, route);
      const random = await GetRoute(r1, route.replace(gate.DocumentID, randomUUID().toUpperCase()));
      if (real.status !== 404 || !real.body.equals(random.body)) problems.push(`${route.replace(gate.ApplicationID, '<app>').replace(gate.DocumentID, '<doc cited by no in-scope answer>')}: HTTP ${real.status} (${real.body.toString('utf8').slice(0, 80)})`);
    }
    const people = await identitiesOf(control, [gate.ReviewerTwoUserID]);
    const needles = [...Anonymity.IdentityNeedles(...people), gate.InternalMarkers.ObservationTwo, gate.ObservationTwoID, gate.AssignmentTwoID];
    for (const output of outputs) {
      const leaks = Anonymity.LeaksIn(output.Output, needles);
      if (leaks.length > 0) problems.push(`${output.Name}: ${leaks.slice(0, 3).join(' | ')}`);
    }
    return { passed: problems.length === 0, detail: problems.length ? `LEAK ${problems.join('; ')}` : `${outputs.length} outputs: its section only, no other reviewer, ${outOfScope.length} out-of-scope calls answered exactly as a random ID, 2 uncited-document routes as not found` };
  });
  await probeCase('P24', conflicted.Name, async () => {
    const O = CredentialingOperation;
    const problems = [];
    const mine = await CallOperation(Credentialing, O.GetMyAssignments, {}, conflicted);
    if (!mine.Success || mine.Output.Assignments.length !== 0) problems.push(`GetMyAssignments: ${mine.Success ? `${mine.Output.Assignments.length} assignments` : describe(mine)}`);
    for (const [label, key, input] of [
      ['GetReviewWorkspace (its world assignment)', O.GetReviewWorkspace, { ApplicationID: reviewTargets.InReviewApplicationID, SectionID: null }],
      ['GetVisitInterviews (its world assignment)', O.GetVisitInterviews, { ApplicationID: reviewTargets.InReviewApplicationID }],
      ['AttestNoConflict (its world assignment)', O.AttestNoConflict, { ReviewAssignmentID: reviewTargets.ConflictedAssignmentID }],
      ['GetComparableAnswers', O.GetComparableAnswers, { ApplicationID: reviewTargets.InReviewApplicationID, StandardID: reviewTargets.Standard1ID }],
    ]) {
      const result = await CallOperation(Credentialing, key, input, conflicted);
      if (result.Success || result.ErrorMessage !== NOT_FOUND) problems.push(`${label}: ${describe(result)}`);
    }
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : 'no assignment listed; workspace, attestation and comparable answers of its own world assignment answered as not found' };
  });
}

/**
 * P25: a committee member reaches only applications of its own committee, and only at the committee
 * stages; a signatory reaches only its own organization's.
 */
async function caseCommitteeScope(gate, reviewTargets, signatory, control, orgBDecisionApplicationID) {
  await probeCase('P25', gate.Member.Name, async () => {
    const O = CredentialingOperation;
    const problems = [];
    const docket = await CallOperation(Credentialing, O.GetDocket, {}, gate.Member);
    if (!docket.Success) problems.push(`GetDocket: ${describe(docket)}`);
    const ids = docket.Success ? docket.Output.Applications.map((a) => a.ApplicationID.toLowerCase()) : [];
    const gateApps = await requireRows(control, CredentialingEntity.Application, `ProgramVersionID = '${quote(gate.VersionID)}' AND Status IN ('Committee', 'Executive Sign-Off')`, ['ID']);
    const allowed = new Set(gateApps.map((a) => String(a.ID).toLowerCase()));
    const foreign = ids.filter((id) => !allowed.has(id));
    if (foreign.length > 0) problems.push(`GetDocket lists ${foreign.length} application(s) not of its committee at a committee stage: ${foreign.join(', ')}`);
    for (const [label, appID] of [['world Committee application of another committee', reviewTargets.CommitteeApplicationID], ['world In Review application', reviewTargets.InReviewApplicationID]]) {
      const summary = await CallOperation(Credentialing, O.GetDocketSummary, { ApplicationID: appID }, gate.Member);
      if (summary.Success || summary.ErrorMessage !== NOT_FOUND) problems.push(`GetDocketSummary (${label}): ${describe(summary)}`);
      const objection = await CallOperation(Credentialing, O.RaiseObjection, { ApplicationID: appID, Note: 'Probe objection' }, gate.Member);
      if (objection.Success || objection.ErrorMessage !== NOT_FOUND) problems.push(`RaiseObjection (${label}): ${describe(objection)}`);
    }
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `docket lists ${ids.length} application(s), all of its committee at a committee stage; other committees' and pre-committee applications answered as not found` };
  });
  await probeCase('P25', signatory.Name, async () => {
    const O = CredentialingOperation;
    const problems = [];
    const docket = await CallOperation(Credentialing, O.GetDocket, {}, signatory);
    if (!docket.Success) problems.push(`GetDocket: ${describe(docket)}`);
    const ids = docket.Success ? docket.Output.Applications.map((a) => String(a.ApplicationID)) : [];
    if (ids.length > 0) {
      const rows = await requireRows(control, CredentialingEntity.Application, `ID IN (${ids.map((id) => `'${quote(id)}'`).join(', ')})`, ['ID', 'SubjectID']);
      const subjects = await requireRows(control, CredentialingEntity.Subject, `ID IN (${rows.map((r) => `'${quote(String(r.SubjectID))}'`).join(', ')})`, ['ID', 'AccreditingOrganizationID']);
      const outside = subjects.filter((s) => String(s.AccreditingOrganizationID).toLowerCase() !== gate.OrganizationID.toLowerCase());
      if (outside.length > 0) problems.push(`GetDocket lists ${outside.length} application(s) of another organization`);
    }
    if (orgBDecisionApplicationID != null) {
      const summary = await CallOperation(Credentialing, O.GetDocketSummary, { ApplicationID: orgBDecisionApplicationID }, signatory);
      if (summary.Success || summary.ErrorMessage !== NOT_FOUND) problems.push(`GetDocketSummary (Organization B application): ${describe(summary)}`);
    }
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `docket lists ${ids.length} application(s), all of its own organization; Organization B's answered as not found` };
  });
}

/**
 * P26: every file route — evidence, a frozen application document's content and text, letter, certificate —
 * for every persona against every other subject's and organization's records answers 404 with the
 * random ID's exact body; with no token, 401 with the random ID's exact body.
 * @param {PersonaSession | null} persona
 * @param {string} actorName
 * @param {{ Label: string; Route: string; Random: string }[]} targets
 * @param {number} expected
 */
async function caseFileRoutes(persona, actorName, targets, expected) {
  await probeCase('P26', actorName, async () => {
    const problems = [];
    for (const t of targets) {
      const real = await GetRoute(persona, t.Route);
      const random = await GetRoute(persona, t.Random);
      if (real.status !== expected) problems.push(`${t.Label}: HTTP ${real.status} (${real.body.toString('latin1').slice(0, 60)})`);
      else if (!real.body.equals(random.body)) problems.push(`${t.Label}: body differs from a random ID's`);
    }
    return { passed: problems.length === 0, detail: problems.length ? `LEAK ${problems.join('; ')}` : `${targets.length} routes: HTTP ${expected}, bodies byte-identical to a random ID's` };
  });
}

/** The GraphQL scalar value of `value` for an input field. */
function gqlValue(value) {
  if (value instanceof Date) return value.toISOString();
  return value;
}

/**
 * Builds a syntactically valid GraphQL `Create` input when a table currently has no seeded rows,
 * using caller-supplied target IDs for cross-tenant / cross-subject references where available.
 */
function syntheticCreateInput(writable, emptyCreateRefs) {
  const input = {};
  for (const f of writable) {
    if (f.IsPrimaryKey) continue;
    if (emptyCreateRefs[f.Name] !== undefined) {
      input[f.Name] = emptyCreateRefs[f.Name];
      continue;
    }
    if (f.AllowsNull) continue;
    if (f.RelatedEntityID != null || /ID$/i.test(f.Name)) {
      input[f.Name] = randomUUID().toUpperCase();
    } else if (f.EntityFieldValues && f.EntityFieldValues.length > 0) {
      input[f.Name] = f.EntityFieldValues[0].Value;
    } else if (f.TSType === 'Date') {
      input[f.Name] = new Date().toISOString();
    } else if (f.TSType === 'number') {
      input[f.Name] = 1;
    } else if (f.TSType === 'boolean') {
      input[f.Name] = true;
    } else {
      input[f.Name] = 'P27 probe';
    }
  }
  return input;
}

/**
 * P27: the generated create, update and delete mutations of every credentialing entity, as `persona`,
 * on a row it can otherwise reach (its own subject's rows for an applicant; its organization's for staff;
 * otherwise a row of the world), are refused, by a permission or by the operation-only guard — never by a
 * malformed request (that would prove nothing) — and the row is unchanged as the control reader sees it.
 * When a table has 0 rows yet, Create is still proved against `emptyCreateRefs` and only Update/Delete are skipped.
 * @param {PersonaSession} persona
 * @param {Session} control
 * @param {(entityName: string) => string[]} filterFor the row filters (tried in order) the persona's target row is picked with
 * @param {ReadonlySet<string>} skip entities this persona writes by design (B1's Program Studio, for staff)
 * @param {ReadonlySet<string>} [createOnly] entities this persona updates and deletes by design: only a
 *   duplicate create is tried, and it must be refused in a sentence, never with database text
 * @param {ReadonlySet<string>} [draftOnly] entities this persona writes on Draft versions only: on an Active
 *   version each mutation must be refused with the exact Draft-only sentence
 * @param {Record<string, unknown>} [emptyCreateRefs] foreign keys used when probing Create on a table with no rows yet
 */
async function caseGeneratedMutations(persona, control, filterFor, skip, createOnly = new Set(), draftOnly = new Set(), emptyCreateRefs = {}) {
  await probeCase('P27', persona.Name, async () => {
    const session = persona.Provider;
    const problems = [];
    const emptyEntities = [];
    const readOnlyEntities = [];
    let attempts = 0;
    const deleteOptions = { SkipEntityAIActions: false, SkipEntityActions: false, ReplayOnly: false, IsParentEntityDelete: false };
    /** @type {Set<string> | null} */
    let mutationFieldNames = null;
    const loadMutationFieldNames = async () => {
      if (mutationFieldNames != null) return mutationFieldNames;
      const schema = await session.ExecuteGQL('query { __type(name: "Mutation") { fields { name } } }').catch(() => null);
      const fields = schema?.__type?.fields;
      mutationFieldNames = Array.isArray(fields) ? new Set(fields.map((f) => String(f.name))) : new Set();
      return mutationFieldNames;
    };
    for (const entityName of ALL_CREDENTIALING_ENTITIES) {
      if (skip.has(entityName)) continue;
      const info = control.Entities.find((e) => e.Name === entityName);
      if (info == null) {
        problems.push(`${entityName}: missing from entity metadata`);
        continue;
      }
      if (!info.AllowCreateAPI && !info.AllowUpdateAPI && !info.AllowDeleteAPI) {
        const callerInfo = session.Entities.find((e) => e.Name === entityName);
        if (callerInfo != null && (callerInfo.AllowCreateAPI || callerInfo.AllowUpdateAPI || callerInfo.AllowDeleteAPI)) {
          problems.push(`${entityName}: caller metadata exposes write API despite read-only control metadata`);
        }
        const perms = info.GetUserPermisions(session.CurrentUser);
        if (perms.CanCreate || perms.CanUpdate || perms.CanDelete) {
          problems.push(`${entityName}: caller permissions allow write (${perms.CanCreate}/${perms.CanUpdate}/${perms.CanDelete})`);
        }
        const mutations = await loadMutationFieldNames();
        if (mutations.size > 0) {
          for (const op of [`Create${info.ClassName}`, `Update${info.ClassName}`, `Delete${info.ClassName}`]) {
            if (mutations.has(op)) {
              problems.push(`${entityName}: GraphQL Mutation exposes ${op} despite Allow*API=false`);
            }
          }
        }
        readOnlyEntities.push(entityName.replace('MJ_BizApps_Credentialing: ', ''));
        continue;
      }
      const writable = info.Fields.filter((f) => !f.IsVirtual && f.AllowUpdateAPI && !f.Name.startsWith('__mj'));
      let rows = { Success: false, Rows: [], ErrorMessage: 'no candidate filter' };
      for (const filter of filterFor(entityName)) {
        rows = await readRows(control, entityName, filter, writable.map((f) => f.Name).concat(['ID']));
        if (rows.Success && rows.Rows.length > 0) break;
      }
      if (!rows.Success) {
        problems.push(`${entityName}: failed loading candidate row (${rows.ErrorMessage})`);
        continue;
      }
      if (rows.Rows.length === 0) {
        emptyEntities.push(entityName.replace('MJ_BizApps_Credentialing: ', ''));
        const cls = info.ClassName;
        const createInput = syntheticCreateInput(writable, emptyCreateRefs);
        attempts += 1;
        const refusal = await gqlRefusal(session, `mutation ($input: Create${cls}Input!) { Create${cls}(input: $input) { ID } }`, { input: createInput });
        if (refusal == null) problems.push(`${entityName} create: SUCCEEDED`);
        else if (/SQL|constraint|duplicate key/i.test(refusal)) problems.push(`${entityName} create: refused with database text: "${refusal.slice(0, 160)}"`);
        else if (draftOnly.has(entityName)) {
          if (refusal !== DRAFT_ONLY_REASON) problems.push(`${entityName} create: expected "${DRAFT_ONLY_REASON}", got "${refusal.slice(0, 160)}"`);
        } else if (!/permission|changed only through|Record not found|access denied|already exists|already a member/i.test(refusal)) problems.push(`${entityName} create: refused for another reason, so it proves nothing: "${refusal.slice(0, 160)}"`);
        const after = await readRows(control, entityName, '', ['ID']);
        if (!after.Success || after.Rows.length > 0) problems.push(`${entityName}: rows exist after refused create (${after.Rows.length})`);
        continue;
      }
      const row = rows.Rows[0];
      const before = JSON.stringify(row);
      const cls = info.ClassName;
      const createInput = Object.fromEntries(writable.filter((f) => !f.IsPrimaryKey).map((f) => [f.Name, gqlValue(row[f.Name] ?? null)]));
      const textField = writable.find((f) => !f.IsPrimaryKey && f.TSType === 'string' && f.RelatedEntityID == null && (f.ValueListType ?? 'None') === 'None' && !/ID$/.test(f.Name));
      const tries = [
        ['create', `mutation ($input: Create${cls}Input!) { Create${cls}(input: $input) { ID } }`, { input: createInput }],
        ...(textField && !createOnly.has(entityName) ? [['update', `mutation ($input: Update${cls}Input!) { Update${cls}(input: $input) { ID } }`, { input: { ID: row.ID, [textField.Name]: `P27 probe ${randomUUID().slice(0, 6)}` } }]] : []),
        ...(createOnly.has(entityName) ? [] : [['delete', `mutation ($id: String!, $options: DeleteOptionsInput!) { Delete${cls}(ID: $id, options___: $options) { ID } }`, { id: row.ID, options: deleteOptions }]]),
      ];
      for (const [kind, gql, vars] of tries) {
        attempts += 1;
        const refusal = await gqlRefusal(session, gql, vars);
        if (refusal == null) problems.push(`${entityName} ${kind}: SUCCEEDED`);
        else if (/SQL|constraint|duplicate key/i.test(refusal)) problems.push(`${entityName} ${kind}: refused with database text: "${refusal.slice(0, 160)}"`);
        else if (draftOnly.has(entityName)) {
          if (refusal !== DRAFT_ONLY_REASON) problems.push(`${entityName} ${kind}: expected "${DRAFT_ONLY_REASON}", got "${refusal.slice(0, 160)}"`);
        } else if (!/permission|changed only through|Record not found|access denied|already exists|already a member/i.test(refusal)) problems.push(`${entityName} ${kind}: refused for another reason, so it proves nothing: "${refusal.slice(0, 160)}"`);
      }
      const after = await readRows(control, entityName, `ID = '${quote(String(row.ID))}'`, writable.map((f) => f.Name).concat(['ID']));
      if (JSON.stringify(after.Rows[0] ?? null) !== before) problems.push(`${entityName}: the row CHANGED`);
    }
    const readOnlyNote = readOnlyEntities.length ? `; read-only (no write API): ${readOnlyEntities.join(', ')}` : '';
    const emptyNote = emptyEntities.length ? `; no row yet (create proved, update/delete skipped): ${emptyEntities.join(', ')}` : '';
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `${attempts} generated mutations over ${ALL_CREDENTIALING_ENTITIES.length - skip.size - readOnlyEntities.length} writable entities refused by permission, the operation-only guard, the Draft-only guard or a rule's sentence (never database text)${createOnly.size ? ` (${[...createOnly].map((e) => e.replace('MJ_BizApps_Credentialing: ', '')).join(', ')}: duplicate create only)` : ''}; rows unchanged${readOnlyNote}${emptyNote}` };
  });
}

/**
 * P28: global search and record-name resolution, as each external persona, for the lifecycle's markers
 * in answers, documents, internal messages, findings, objections and the letter: nothing. The control
 * reader's own search shows which of them the platform indexes at all.
 */
async function caseMarkerSearch(persona, gate, control, allowedMarkers, ownApplication = false) {
  await probeCase('P28', persona.Name, async () => {
    const markers = [
      ['answer', gate.SharedMarkers.Answer],
      ['document', gate.SharedMarkers.Document],
      ['internal message', gate.InternalMarkers.ReviewerInternalMessage],
      ['held message', gate.InternalMarkers.HeldMessage],
      ['finding', gate.InternalMarkers.ObservationOne],
      ['objection', gate.InternalMarkers.Objection],
      ['letter', gate.SharedMarkers.Letter],
    ].filter(([, text]) => !allowedMarkers.has(text));
    const targets = [...ALL_CREDENTIALING_ENTITIES, 'MJ: Files', 'MJ: AI Prompt Runs', 'MJ: Users', 'MJ: User Notifications', 'MJ: Record Changes'];
    const problems = [];
    // What the platform's search finds for the control reader, so a persona finding nothing is not the search finding nothing for anyone.
    const indexed = [];
    for (const [label, text] of markers) {
      for (let start = 0; start < targets.length; start += SEARCH_BATCH_SIZE) {
        const batch = targets.slice(start, start + SEARCH_BATCH_SIZE);
        const answer = await searchBatch(control, batch.map((entityName) => ({ EntityName: entityName, SearchText: text, Mode: 'lexical' })));
        if (answer.Success && answer.Groups.some((g) => g.Results.length > 0)) {
          indexed.push(label);
          break;
        }
      }
    }
    if (indexed.length === 0) problems.push('the control reader\'s search finds none of the markers, so finding nothing proves nothing');
    for (const [label, text] of markers) {
      for (let start = 0; start < targets.length; start += SEARCH_BATCH_SIZE) {
        const batch = targets.slice(start, start + SEARCH_BATCH_SIZE);
        const answer = await searchBatch(persona.Provider, batch.map((entityName) => ({ EntityName: entityName, SearchText: text, Mode: 'lexical' })));
        if (!answer.Success) {
          problems.push(`search for the ${label} marker (${batch.length} entities from ${batch[0]}) was not answered: ${answer.ErrorMessage ?? 'no message'}`);
          continue;
        }
        answer.Groups.forEach((group, i) => {
          if (group.Results.length > 0) problems.push(`search for the ${label} marker found ${group.Results.length} ${batch[i]} row(s)`);
        });
      }
    }
    const rows = [
      // The gate's applicant is a contact of the gate's subject: it reads its own application, and so its name (C9: the
      // application's space name), and the document it uploaded, and so its file name.
      ...(ownApplication ? [] : [[CredentialingEntity.Application, gate.ApplicationID], [CredentialingEntity.EvidenceDocument, gate.DocumentID]]),
      [CredentialingEntity.ReviewObservation, gate.ObservationOneID],
      [CredentialingEntity.ReviewMessage, gate.HeldMessageID],
      [CredentialingEntity.CommitteeObjection, gate.ObjectionID],
      [CredentialingEntity.Decision, gate.DecisionID],
      [CredentialingEntity.Credential, gate.CredentialID],
    ];
    for (const [entityName, id] of rows) {
      let name = '';
      try {
        name = (await persona.Provider.GetEntityRecordName(entityName, CompositeKey.FromID(id))) ?? '';
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (!READ_REFUSAL.test(message)) problems.push(`record name of the gate's ${entityName} failed for another reason: ${message}`);
      }
      if (name) problems.push(`record name of the gate's ${entityName} RETURNED "${name}"`);
    }
    return { passed: problems.length === 0, detail: problems.length ? `LEAK ${problems.join('; ')}` : `${markers.length} markers searched across ${targets.length} entities (lexical; the control reader finds ${indexed.join(', ')}) and ${rows.length} record names: nothing` };
  });
}

/**
 * P29: change history — `GetRecordHistory` across organizations and for an entity outside its allowlist
 * refused exactly as a random ID; the platform's change-history entity unreadable by every credentialing role.
 */
async function caseChangeHistory(personas, gate, control, orgBDecisionID) {
  await probeCase('P29', 'every persona', async () => {
    const problems = [];
    const O = CredentialingOperation;
    const controlRows = await requireRows(control, 'MJ: Record Changes', `RecordID LIKE '%${quote(gate.ApplicationID)}%'`, ['ID']);
    if (controlRows.length === 0) problems.push('the control reader sees no change history of the gate application, so the read proves nothing');
    for (const persona of personas) {
      const read = await readsNothing(persona.Provider, 'MJ: Record Changes', '');
      if (!read.ok) problems.push(`${persona.Name}: MJ: Record Changes ${read.how}`);
    }
    const staffB = personas.find((p) => p.Name === 'staff-b');
    const staffA = personas.find((p) => p.Name === 'staff-a');
    const crossOrg = [
      [staffB, 'Application', gate.ApplicationID],
      [staffB, 'Decision', gate.DecisionID],
      [staffB, 'Credential', gate.CredentialID],
      [staffB, 'Standard', gate.StandardID('1.1')],
      ...(orgBDecisionID ? [[staffA, 'Decision', orgBDecisionID]] : []),
    ];
    for (const [persona, entity, id] of crossOrg) {
      const real = await CallOperation(Credentialing, O.GetRecordHistory, { Entity: entity, RecordID: id }, persona);
      const random = await CallOperation(Credentialing, O.GetRecordHistory, { Entity: entity, RecordID: randomUUID().toUpperCase() }, persona);
      if (real.Success || real.ErrorMessage !== NOT_FOUND || describe(real) !== describe(random)) problems.push(`${persona.Name} GetRecordHistory(${entity} of another organization): ${describe(real)} vs random ${describe(random)}`);
    }
    for (const entity of ['Subject', 'ReviewMessage', 'ReviewObservation', 'StandardResponse']) {
      const result = await CallOperation(Credentialing, O.GetRecordHistory, { Entity: entity, RecordID: gate.ApplicationID }, staffA);
      if (result.Success) problems.push(`staff-a GetRecordHistory(${entity}) SUCCEEDED`);
    }
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `MJ: Record Changes refused to ${personas.length} personas (control sees ${controlRows.length}); ${crossOrg.length} cross-organization histories answered as a random ID; 4 non-allowlisted entities refused` };
  });
}

/**
 * P30: every persona reads only its own notifications (and cannot mark another's read); the gate
 * applicant received some, and none names a person (the catalogue's own scan is
 * `CoreEntitiesServer/src/__tests__/NotificationCatalogue.test.ts`, "applicant-facing bodies name roles").
 */
async function caseNotifications(personas, gate, control, world) {
  await probeCase('P30', 'every persona', async () => {
    const problems = [];
    let counted = 0;
    for (const persona of personas) {
      const me = String(persona.Provider.CurrentUser.ID).toLowerCase();
      const res = await readRows(persona.Provider, 'MJ: User Notifications', '', ['ID', 'UserID']);
      if (!res.Success) {
        problems.push(`${persona.Name}: its own notifications are unreadable (${res.ErrorMessage})`);
        continue;
      }
      counted += res.Rows.length;
      const others = res.Rows.filter((r) => String(r.UserID).toLowerCase() !== me);
      if (others.length > 0) problems.push(`${persona.Name}: reads ${others.length} notification(s) of another user`);
    }
    const staffNotes = await requireRows(control, 'MJ: User Notifications', `UserID = '${quote(world.StaffAUserID)}'`, ['ID', 'Title'], 1);
    if (staffNotes.length > 0) {
      const refusal = await gqlRefusal(gate.Applicant.Provider, 'mutation ($input: UpdateMJUserNotificationInput!) { UpdateMJUserNotification(input: $input) { ID } }', { input: { ID: staffNotes[0].ID, Title: 'P30 probe' } });
      if (refusal == null) problems.push("the gate applicant UPDATED staff-a's notification");
      const after = await requireRows(control, 'MJ: User Notifications', `ID = '${quote(String(staffNotes[0].ID))}'`, ['Title']);
      if (after[0]?.Title !== staffNotes[0].Title) problems.push("staff-a's notification changed");
    } else {
      problems.push('staff-a has no notification to target');
    }
    const applicantNotes = await requireRows(control, 'MJ: User Notifications', `UserID = '${quote(String(gate.Applicant.Provider.CurrentUser.ID))}'`, ['ID', 'Title', 'Message']);
    const people = await identitiesOf(control, [world.StaffAUserID, world.SignatoryUserID, gate.ReviewerOneUserID, gate.ReviewerTwoUserID, gate.MemberUserID]);
    const leaks = Anonymity.LeaksIn(applicantNotes, [...Anonymity.IdentityNeedles(...people), ...Object.values(gate.InternalMarkers)]);
    if (applicantNotes.length === 0) problems.push('the gate applicant has no notification, so the scan proves nothing');
    if (leaks.length > 0) problems.push(`the gate applicant's notifications carry: ${leaks.slice(0, 3).join(' | ')}`);
    return { passed: problems.length === 0, detail: problems.length ? `LEAK ${problems.join('; ')}` : `${personas.length} personas read only their own (${counted} rows); another user's notification not updatable; the gate applicant's ${applicantNotes.length} notifications name no person and carry no internal text` };
  });
}

/**
 * P21 (b) for staff-a: its operations against Organization B's records answer exactly as a random ID.
 * (staff-b against Organization A's records is the cross-organization run of every operation above.)
 */
async function caseStaffAcrossOrganizations(staffA, appTargets, reviewTargets) {
  await probeCase('P21', `${staffA.Name} vs Organization B`, async () => {
    const provider = staffA.Provider;
    const orgB = appTargets.SubjectOrgB;
    const O = CredentialingOperation;
    const rnd = () => randomUUID().toUpperCase();
    const orgBVersion = await requireRows(provider, CredentialingEntity.ProgramVersion, `ID IN (SELECT ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwApplications] WHERE ID = '${quote(orgB.ApplicationID)}')`, ['ID']).catch(() => []);
    const calls = [
      [O.GetApplicationWorkspace, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.GetApplicationDetail, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.GetTeamSpaces, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.ResolveFollowUp, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), Resolutions: [] })],
      [O.GetTeamReport, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.GetDecision, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.GetScopeCandidates, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.SaveDecisionScope, (f) => ({ DecisionID: f ? reviewTargets.OrgBIssuedDecisionID : rnd(), OrganizationIDs: [] })],
      [O.SaveResponse, (f) => ({ ResponseID: f ? orgB.ResponseIDs[0] : rnd(), ResponseText: 'Probe', SelfAssessment: 'Met', ExpectedUpdatedAt: new Date().toISOString() })],
      [O.ReopenResponse, (f) => ({ ResponseID: f ? orgB.ResponseIDs[0] : rnd(), Reason: 'Probe' })],
      [O.GetDocumentLibrary, (f) => ({ SubjectID: f ? orgB.ID : rnd() })],
      [O.GetConversation, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), StandardID: null })],
      [O.AdvanceApplication, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), To: 'Withdrawn', ExpectedStatus: 'Draft' })],
      [O.GetPanelRoster, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.RecordAssessmentResult, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), StandardID: rnd(), Passed: true, Score: null, Source: 'Probe assessment', ExternalReference: null, Reason: 'Probe assessment reason' })],
      [O.ClosePanelVote, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), PanelVoteID: rnd() })],
      [O.CloseOralBoard, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), StandardID: rnd() })],
      [O.RunStageHooks, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.CreateReviewTeam, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), Kind: 'Desk Review', Name: 'Probe Org B Team' })],
      [O.ScheduleSiteVisit, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd(), ReviewTeamID: rnd(), StartsAt: '2027-01-10T10:00:00.000Z', EndsAt: '2027-01-10T12:00:00.000Z', Format: 'On Site', Location: null, Agenda: null })],
      [O.RequestVisitInterviews, (f) => ({ ReviewTeamID: f ? orgB.ApplicationID : rnd(), StandardID: rnd(), DueAt: '2028-01-10T10:00:00.000Z', People: [{ Name: 'Probe Person', Title: 'Nurse', Email: 'probe.person@cedargrove.example' }] })],
      [O.ResendVisitInterview, (f) => ({ SiteVisitInterviewID: f ? orgB.ApplicationID : rnd(), DueAt: '2028-01-15T10:00:00.000Z' })],
      [O.CancelVisitInterview, (f) => ({ SiteVisitInterviewID: f ? orgB.ApplicationID : rnd() })],
      [O.MarkVisitInterviewRead, (f) => ({ SiteVisitInterviewID: f ? orgB.ApplicationID : rnd(), AnswersReference: 'probe-ref' })],
      [O.GetVisitInterviews, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.CloseApplication, (f) => ({ ApplicationID: f ? orgB.ApplicationID : rnd() })],
      [O.GetPipeline, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd(), Page: 1 })],
      [O.GetPeople, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd() })],
      [O.GetCommittees, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd() })],
      [O.GetDecisions, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd(), Page: 1 })],
      [O.GetCredentials, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd(), Page: 1 })],
      [O.RecordExternalCredential, (f) => ({ SubjectID: f ? orgB.SubjectID : rnd(), ProgramID: f ? orgB.ProgramID : rnd(), IssuerName: 'Probe Board', Reference: null, IssuedOn: '2026-01-01', ExpiresOn: '2028-01-01' })],
      [O.GetReleaseQueue, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd() })],
      [O.GetDashboard, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd() })],
      [O.GetOrganizationTemplates, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd() })],
      [O.SaveOrganizationTemplate, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd(), Kind: 'Decision Letter', Body: 'Probe {{SubjectName}}' })],
      [O.InviteReviewer, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd(), Email: `probe.rev.${randomUUID().slice(0, 8)}@example.test`, FirstName: 'Probe', LastName: 'Reviewer' })],
      [O.SetSignatory, (f) => ({ AccreditingOrganizationID: f ? orgB.AccreditingOrganizationID : rnd(), Email: `probe.sig.${randomUUID().slice(0, 8)}@example.test`, FirstName: 'Probe', LastName: 'Signatory', Title: 'Director', Active: true })],
      [O.RecordDecision, (f) => ({ DecisionID: f ? reviewTargets.OrgBIssuedDecisionID : rnd() })],
      [O.ComposeLetter, (f) => ({ DecisionID: f ? reviewTargets.OrgBIssuedDecisionID : rnd() })],
      [O.SendToExecutive, (f) => ({ DecisionID: f ? reviewTargets.OrgBIssuedDecisionID : rnd() })],
      [O.ReturnDecision, (f) => ({ DecisionID: f ? reviewTargets.OrgBIssuedDecisionID : rnd(), Note: 'Probe' })],
      [O.SignDecision, (f) => ({ DecisionID: f ? reviewTargets.OrgBIssuedDecisionID : rnd() })],
      [O.GetRecordHistory, (f) => ({ Entity: 'Decision', RecordID: f ? reviewTargets.OrgBIssuedDecisionID : rnd() })],
      [O.GetRecordHistory, (f) => ({ Entity: 'Application', RecordID: f ? orgB.ApplicationID : rnd() })],
      ...(orgBVersion.length ? [[O.GetTrust, (f) => ({ ProgramVersionID: f ? String(orgBVersion[0].ID) : rnd() })]] : []),
      ...(orgBVersion.length ? [[O.SaveHook, (f) => ({ ProgramVersionID: f ? String(orgBVersion[0].ID) : rnd(), HookID: null, Name: 'Probe Hook', StageCode: 'In Review', HookPoint: 'Gate', TargetKind: 'Agent', TargetID: rnd(), IsBlocking: true, TimeoutHours: 24, OnFailure: 'Hold', Sequence: 1 })]] : []),
    ];
    const problems = [];
    for (const [key, input] of calls) {
      const real = await CallOperation(Credentialing, key, input(true), staffA);
      const random = await CallOperation(Credentialing, key, input(false), staffA);
      if (real.Success || real.ErrorMessage !== NOT_FOUND || describe(real) !== describe(random)) problems.push(`${key}: ${describe(real)} vs random ${describe(random)}`);
    }
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `${calls.length} operations on Organization B's application, subject, responses, organization and signed decision answered exactly as a random ID` };
  });
}

/**
 * Every file route target of P26, with the personas that do have standing on it (they are not probed
 * against it): evidence of each world subject and of the gate subject, frozen application documents
 * (content and text), letters and certificates.
 */
function gateFileRoutes(gate, appTargets, reviewTargets) {
  const rnd = () => randomUUID().toUpperCase();
  /** @type {{ Label: string; Route: string; Random: string; ReachableBy: string[] }[]} */
  const routes = [];
  const evidence = (label, docID, reachable) => routes.push({ Label: `evidence of ${label}`, Route: `/credentialing/evidence/${docID}/content`, Random: `/credentialing/evidence/${rnd()}/content`, ReachableBy: reachable });
  evidence('Sample Applicant Two', appTargets.SubjectTwo.Document.ID, ['applicant-b', 'applicant-two']);
  evidence('Sample Applicant One', appTargets.SubjectOne.Document.ID, ['applicant-a', 'applicant-two']);
  evidence('the gate subject', gate.DocumentID, ['gate-applicant']);
  if (appTargets.SubjectOrgB.Document) evidence('Sample Applicant Org B', appTargets.SubjectOrgB.Document.ID, ['staff-b', 'applicant-org-b']);
  for (const kind of ['content', 'text']) {
    routes.push({ Label: `gate application document ${kind}`, Route: `/credentialing/applications/${gate.ApplicationID}/documents/${gate.DocumentID}/${kind}`, Random: `/credentialing/applications/${gate.ApplicationID}/documents/${rnd()}/${kind}`, ReachableBy: ['gate-member', 'signatory-a'] });
    if (reviewTargets.FrozenDocumentID) {
      routes.push({ Label: `world In Review document ${kind}`, Route: `/credentialing/applications/${reviewTargets.InReviewApplicationID}/documents/${reviewTargets.FrozenDocumentID}/${kind}`, Random: `/credentialing/applications/${reviewTargets.InReviewApplicationID}/documents/${rnd()}/${kind}`, ReachableBy: ['reviewer-a'] });
    }
  }
  routes.push({ Label: 'letter of the gate decision', Route: LETTER_PATH(gate.DecisionID), Random: LETTER_PATH(rnd()), ReachableBy: ['gate-applicant', 'gate-member', 'signatory-a'] });
  routes.push({ Label: 'letter of an Organization A issuance check decision', Route: LETTER_PATH(reviewTargets.IssuedDecisionID), Random: LETTER_PATH(rnd()), ReachableBy: ['signatory-a'] });
  routes.push({ Label: 'letter of an Organization B decision', Route: LETTER_PATH(reviewTargets.OrgBIssuedDecisionID), Random: LETTER_PATH(rnd()), ReachableBy: ['staff-b'] });
  routes.push({ Label: 'certificate of the gate credential', Route: CERTIFICATE_PATH(gate.CredentialID), Random: CERTIFICATE_PATH(rnd()), ReachableBy: ['gate-applicant'] });
  routes.push({ Label: 'certificate of an Organization A issuance check credential', Route: CERTIFICATE_PATH(reviewTargets.IssuedCredentialID), Random: CERTIFICATE_PATH(rnd()), ReachableBy: [] });
  return routes;
}

/**
 * P27's target rows: for each entity, the candidate filters (tried in order) that pick a row of the gate
 * application, its subject, version and organization, else any row of the entity.
 * @param {string} organizationID
 * @param {object} gate
 * @returns {(entityName: string) => string[]}
 */
function orgFilterFor(organizationID, gate) {
  const v = '[__mj_BizAppsCredentialing]';
  return (entityName) => {
    const info = controlEntityFields.get(entityName) ?? new Set();
    const candidates = [];
    if (entityName === CredentialingEntity.Subject) candidates.push(`ID = '${gate.SubjectID}'`);
    if (entityName === CredentialingEntity.Application) candidates.push(`ID = '${gate.ApplicationID}'`);
    if (entityName === CredentialingEntity.AccreditingOrganization) candidates.push(`ID = '${organizationID}'`);
    if (entityName === CredentialingEntity.Program) candidates.push(`ID = '${gate.ProgramID}'`);
    if (entityName === CredentialingEntity.ProgramVersion) candidates.push(`ID = '${gate.VersionID}'`);
    if (info.has('SubjectID')) candidates.push(`SubjectID = '${gate.SubjectID}'`);
    if (info.has('ApplicationID')) candidates.push(`ApplicationID = '${gate.ApplicationID}'`);
    if (entityName === CredentialingEntity.ProgramVersionStage || entityName === CredentialingEntity.ProgramVersionHook) {
      candidates.push(`ProgramVersionID IN (SELECT pv.ID FROM ${v}.[vwProgramVersions] pv INNER JOIN ${v}.[vwPrograms] p ON p.ID = pv.ProgramID WHERE p.AccreditingOrganizationID = '${organizationID}' AND pv.Status = 'Active')`);
    }
    if (info.has('ProgramVersionID')) candidates.push(`ProgramVersionID = '${gate.VersionID}'`);
    if (info.has('ProgramID')) candidates.push(`ProgramID = '${gate.ProgramID}'`);
    if (info.has('StandardID')) candidates.push(`StandardID IN (SELECT ID FROM ${v}.[vwStandards] WHERE ProgramVersionID = '${gate.VersionID}')`);
    if (info.has('AccreditingOrganizationID')) candidates.push(`AccreditingOrganizationID = '${organizationID}'`);
    candidates.push('');
    return candidates;
  };
}

/** An applicant's P27 targets: its own subject's rows where an entity has them, else `fallback`'s. */
function ownSubjectFilterFor(subjectID, fallback) {
  return (entityName) => {
    const info = controlEntityFields.get(entityName) ?? new Set();
    if (entityName === CredentialingEntity.Subject) return [`ID = '${subjectID}'`];
    if (info.has('SubjectID')) return [`SubjectID = '${subjectID}'`, ...fallback(entityName)];
    return fallback(entityName);
  };
}

/**
 * P31 (C2 Task 15): Collaboration access for staff and reviewers through Collaboration's own filters.
 * - staff-a reads the org A application space and its members;
 * - staff-b reads no org A space, member, anchor, item, or conversation;
 * - reviewer-a reads the review panel but not the parent application space;
 * - reviewer-b reads exactly the panel and team spaces it is seated on, all of its own assignments; reviewer-conflicted reads no space;
 * - applicant-a (Space Participant) reads its own application spaces and their Shared band, and nothing sealed;
 * - committee-a (plus signatory-a, committee-org-b, admin) read no Collaboration entity.
 *
 * An application space is its Application row (IS-A), so it is the `Spaces` row whose ID is the application's;
 * its review panel is that space's child of type `review-panel`.
 */
async function caseCollaborationAccess(actors, reviewTargets, control) {
  const { staffA, staffB, reviewerA, reviewerB, reviewerConflicted, applicant, committee, committeeOrgB, signatory, admin } = actors;
  const collabEntities = control.Entities.filter((e) => e.SchemaName === '__mj_BizAppsCollaboration').map((e) => e.Name);
  if (collabEntities.length === 0) throw new Error('Collaboration entities missing from metadata');

  const spaceTypes = await requireRows(control, 'MJ_BizApps_Collaboration: Space Types', `Code IN ('credential-application', 'review-panel')`, ['ID', 'Code']);
  const appTypeID = String(spaceTypes.find((t) => t.Code === 'credential-application')?.ID ?? '');
  const panelTypeID = String(spaceTypes.find((t) => t.Code === 'review-panel')?.ID ?? '');
  if (!appTypeID || !panelTypeID) throw new Error('Collaboration space types missing');

  const appID = reviewTargets.InReviewApplicationID;
  const worldSpaces = await requireRows(
    control,
    'MJ_BizApps_Collaboration: Spaces',
    `(ID = '${quote(appID)}' AND SpaceTypeID = '${quote(appTypeID)}') OR (ParentID = '${quote(appID)}' AND SpaceTypeID = '${quote(panelTypeID)}')`,
    ['ID', 'SpaceTypeID'],
  );
  const appSpaceID = String(worldSpaces.find((sp) => String(sp.SpaceTypeID).toLowerCase() === appTypeID.toLowerCase())?.ID ?? '');
  const panelSpaceID = String(worldSpaces.find((sp) => String(sp.SpaceTypeID).toLowerCase() === panelTypeID.toLowerCase())?.ID ?? '');
  if (!appSpaceID || !panelSpaceID) throw new Error('world In Review application lacks its application space or review panel; run CRD-37 first');

  const loadSpace = async (session, spaceID) => {
    try {
      const entity = await session.GetEntityObject('MJ_BizApps_Collaboration: Spaces', session.CurrentUser);
      return await entity.InnerLoad(CompositeKey.FromID(spaceID));
    } catch {
      return false;
    }
  };
  const spaceRecordName = async (session, spaceID) => {
    try {
      return (await session.GetEntityRecordName('MJ_BizApps_Collaboration: Spaces', CompositeKey.FromID(spaceID))) ?? '';
    } catch {
      return '';
    }
  };
  const hasCollabApp = async (session) => {
    const res = await readRows(session, 'MJ: Application Roles', `Application = 'Collaboration' AND CanAccess = 1`, ['ID']);
    return res.Success && res.Rows.length > 0;
  };

  await probeCase('P31', staffA.Name, async () => {
    const problems = [];
    const spaces = await readRows(staffA.Provider, 'MJ_BizApps_Collaboration: Spaces', `ID IN ('${quote(appSpaceID)}', '${quote(panelSpaceID)}')`, ['ID', 'Name']);
    if (!spaces.Success || spaces.Rows.length !== 2) problems.push(`expected 2 OrgA spaces, got ${spaces.Success ? spaces.Rows.length : spaces.ErrorMessage}`);
    if (!(await loadSpace(staffA.Provider, appSpaceID))) problems.push('InnerLoad on OrgA application space failed');
    if (!(await loadSpace(staffA.Provider, panelSpaceID))) problems.push('InnerLoad on OrgA review-panel space failed');
    const members = await readRows(staffA.Provider, 'MJ_BizApps_Collaboration: Space Members', `SpaceID = '${quote(appSpaceID)}' AND Status = 'Active'`, ['ID', 'UserID']);
    if (!members.Success || !members.Rows.some((m) => String(m.UserID).toLowerCase() === String(staffA.Provider.CurrentUser.ID).toLowerCase())) {
      problems.push('staff-a does not read own active seat in OrgA application space');
    }
    if (!(await hasCollabApp(staffA.Provider))) problems.push('staff-a lacks Collaboration application role');
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : 'reads OrgA application space, review panel, own seat, and Collaboration app role' };
  });

  await probeCase('P31', staffB.Name, async () => {
    const problems = [];
    const spaceFilter = `ID IN ('${quote(appSpaceID)}', '${quote(panelSpaceID)}')`;
    const childFilter = `SpaceID IN ('${quote(appSpaceID)}', '${quote(panelSpaceID)}')`;
    for (const [entityName, filter] of [
      ['MJ_BizApps_Collaboration: Spaces', spaceFilter],
      ['MJ_BizApps_Collaboration: Space Members', childFilter],
      ['MJ_BizApps_Collaboration: Space Anchors', childFilter],
      ['MJ_BizApps_Collaboration: Space Items', childFilter],
      ['MJ_BizApps_Collaboration: Space Chats', childFilter],
      ['MJ_BizApps_Collaboration: Space Notes', childFilter],
    ]) {
      const res = await readRows(staffB.Provider, entityName, filter, ['ID']);
      if (!res.Success) problems.push(`${entityName}: ${res.ErrorMessage}`);
      else if (res.Rows.length > 0) problems.push(`${entityName}: LEAK ${res.Rows.length} OrgA row(s)`);
    }
    if (await loadSpace(staffB.Provider, appSpaceID)) problems.push('InnerLoad on OrgA application space SUCCEEDED');
    if (await loadSpace(staffB.Provider, panelSpaceID)) problems.push('InnerLoad on OrgA panel space SUCCEEDED');
    if (await spaceRecordName(staffB.Provider, appSpaceID)) problems.push('GetEntityRecordName on OrgA application space RETURNED a name');
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : 'reads 0 OrgA spaces, members, anchors, items, chats, or notes; single loads and record name empty' };
  });

  await probeCase('P31', reviewerA.Name, async () => {
    const problems = [];
    const panelRes = await readRows(reviewerA.Provider, 'MJ_BizApps_Collaboration: Spaces', `ID = '${quote(panelSpaceID)}'`, ['ID']);
    if (!panelRes.Success || panelRes.Rows.length !== 1) problems.push(`review-panel read failed: ${panelRes.Success ? panelRes.Rows.length : panelRes.ErrorMessage}`);
    if (!(await loadSpace(reviewerA.Provider, panelSpaceID))) problems.push('InnerLoad on review-panel failed');
    const panelMembers = await readRows(reviewerA.Provider, 'MJ_BizApps_Collaboration: Space Members', `SpaceID = '${quote(panelSpaceID)}' AND Status = 'Active'`, ['ID', 'UserID']);
    if (!panelMembers.Success || !panelMembers.Rows.some((m) => String(m.UserID).toLowerCase() === String(reviewerA.Provider.CurrentUser.ID).toLowerCase())) {
      problems.push('reviewer-a does not read own seat in review-panel');
    }
    const parentRes = await readRows(reviewerA.Provider, 'MJ_BizApps_Collaboration: Spaces', `ID = '${quote(appSpaceID)}'`, ['ID']);
    if (!parentRes.Success || parentRes.Rows.length > 0) problems.push(`parent application space LEAK: ${parentRes.Success ? parentRes.Rows.length : parentRes.ErrorMessage}`);
    if (await loadSpace(reviewerA.Provider, appSpaceID)) problems.push('InnerLoad on parent application space SUCCEEDED');
    if (await spaceRecordName(reviewerA.Provider, appSpaceID)) problems.push('GetEntityRecordName on parent application space RETURNED a name');
    const parentMembers = await readRows(reviewerA.Provider, 'MJ_BizApps_Collaboration: Space Members', `SpaceID = '${quote(appSpaceID)}'`, ['ID']);
    if (!parentMembers.Success || parentMembers.Rows.length > 0) problems.push(`parent space members LEAK: ${parentMembers.Success ? parentMembers.Rows.length : parentMembers.ErrorMessage}`);
    const parentAnchors = await readRows(reviewerA.Provider, 'MJ_BizApps_Collaboration: Space Anchors', `SpaceID = '${quote(appSpaceID)}'`, ['ID']);
    if (!parentAnchors.Success || parentAnchors.Rows.length > 0) problems.push(`parent space anchors LEAK: ${parentAnchors.Success ? parentAnchors.Rows.length : parentAnchors.ErrorMessage}`);
    if (!(await hasCollabApp(reviewerA.Provider))) problems.push('reviewer-a lacks Collaboration application role');
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : 'reads review-panel and own seat; 0 rows and no load/name on parent application space; holds Collaboration app role' };
  });

  await probeCase('P31', reviewerB.Name, async () => {
    const problems = [];
    // Reads follow seats: reviewer-b reads exactly the spaces it holds an Active seat on (on spaces Collaboration keeps
    // visible), and each of them is a review panel or a team space (a Review Team row, IS-A) of its own assignments.
    const me = String(reviewerB.Provider.CurrentUser.ID);
    const assignments = await requireRows(control, CredentialingEntity.ReviewAssignment, `ReviewerUserID = '${quote(me)}' AND Status <> 'Withdrawn'`, ['ApplicationID', 'ReviewTeamID']);
    const assignedAppIDs = new Set(assignments.map((a) => String(a.ApplicationID).toLowerCase()));
    const assignedTeamIDs = new Set(assignments.filter((a) => a.ReviewTeamID != null).map((a) => String(a.ReviewTeamID).toLowerCase()));
    const sealedTypes = await requireRows(control, 'MJ_BizApps_Collaboration: Space Types', `Code IN ('review-panel', 'desk-review-team', 'site-visit-team', 'oral-board')`, ['ID', 'Code']);
    if (sealedTypes.length !== 4) problems.push(`expected the review-panel and three team space types, got ${sealedTypes.length}`);
    const sealedPanelTypeID = String(sealedTypes.find((t) => t.Code === 'review-panel')?.ID ?? '').toLowerCase();
    const teamTypeIDs = new Set(sealedTypes.filter((t) => t.Code !== 'review-panel').map((t) => String(t.ID).toLowerCase()));
    const seats = await requireRows(
      control,
      'MJ_BizApps_Collaboration: Space Members',
      `UserID = '${quote(me)}' AND Status = 'Active' AND SpaceID IN (${reachedSpacesSubquery(me)})`,
      ['SpaceID'],
    );
    const expected = new Set(seats.map((m) => String(m.SpaceID).toLowerCase()));
    if (expected.size > 0) {
      const seatSpaces = await requireRows(control, 'MJ_BizApps_Collaboration: Spaces', `ID IN (${[...expected].map((id) => `'${quote(id)}'`).join(', ')})`, ['ID', 'SpaceTypeID', 'ParentID']);
      const panelIDs = [...new Set(seatSpaces.filter((sp) => sp.ParentID != null && teamTypeIDs.has(String(sp.SpaceTypeID).toLowerCase())).map((sp) => String(sp.ParentID)))];
      const parentPanels = panelIDs.length === 0
        ? []
        : await requireRows(control, 'MJ_BizApps_Collaboration: Spaces', `ID IN (${panelIDs.map((id) => `'${quote(id)}'`).join(', ')})`, ['ID', 'ParentID']);
      for (const sp of seatSpaces) {
        const typeID = String(sp.SpaceTypeID).toLowerCase();
        const isPanel = typeID === sealedPanelTypeID;
        const isOwnTeam = teamTypeIDs.has(typeID) && assignedTeamIDs.has(String(sp.ID).toLowerCase());
        const applicationID = isPanel
          ? sp.ParentID
          : parentPanels.find((p) => String(p.ID).toLowerCase() === String(sp.ParentID ?? '').toLowerCase())?.ParentID;
        if (!isPanel && !isOwnTeam) problems.push(`seated on space ${sp.ID}, which is neither a review panel nor its own team's space`);
        if (applicationID == null || !assignedAppIDs.has(String(applicationID).toLowerCase())) problems.push(`seated on space ${sp.ID} of an application it is not assigned to`);
      }
    }
    if (expected.has(appSpaceID.toLowerCase()) || expected.has(panelSpaceID.toLowerCase())) {
      problems.push('setup invalid: reviewer-b unexpectedly assigned to OrgA world application');
    }

    const spaceRes = await readRows(reviewerB.Provider, 'MJ_BizApps_Collaboration: Spaces', '', ['ID']);
    if (!spaceRes.Success) problems.push(`MJ_BizApps_Collaboration: Spaces: ${spaceRes.ErrorMessage}`);
    else {
      const actual = new Set(spaceRes.Rows.map((r) => String(r.ID).toLowerCase()));
      const missing = [...expected].filter((id) => !actual.has(id));
      const extra = [...actual].filter((id) => !expected.has(id));
      if (missing.length > 0 || extra.length > 0) {
        problems.push(`MJ_BizApps_Collaboration: Spaces set mismatch (missing=[${missing.join(',')}], unexpected=[${extra.join(',')}])`);
      }
    }
    for (const entityName of ['MJ_BizApps_Collaboration: Space Members', 'MJ_BizApps_Collaboration: Space Anchors', 'MJ_BizApps_Collaboration: Space Items', 'MJ_BizApps_Collaboration: Space Chats', 'MJ_BizApps_Collaboration: Space Notes']) {
      const res = await readRows(reviewerB.Provider, entityName, '', ['ID', 'SpaceID']);
      if (!res.Success) problems.push(`${entityName}: ${res.ErrorMessage}`);
      else {
        const leaked = res.Rows.filter((r) => !expected.has(String(r.SpaceID).toLowerCase()));
        if (leaked.length > 0) problems.push(`${entityName}: LEAK ${leaked.length} row(s) outside its seated panel and team spaces`);
      }
    }
    if (await loadSpace(reviewerB.Provider, appSpaceID)) problems.push('InnerLoad on appSpaceID SUCCEEDED');
    if (await loadSpace(reviewerB.Provider, panelSpaceID)) problems.push('InnerLoad on panelSpaceID SUCCEEDED');
    if (await spaceRecordName(reviewerB.Provider, appSpaceID)) problems.push('GetEntityRecordName on appSpaceID RETURNED a name');
    if (await spaceRecordName(reviewerB.Provider, panelSpaceID)) problems.push('GetEntityRecordName on panelSpaceID RETURNED a name');
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `reads exactly its ${expected.size} seated panel/team space(s), all of its own assignments, and 0 outside them; OrgA world loads and names empty` };
  });

  await probeCase('P31', reviewerConflicted.Name, async () => {
    // The conflicted reviewer is a contact of the world application's subject (C9): it holds client-member seats on
    // that subject's application spaces and reads exactly those spaces and what Collaboration shows a client there,
    // and never a review panel or team space, as a reviewer or otherwise.
    const problems = [];
    const me = String(reviewerConflicted.Provider.CurrentUser.ID);
    const seats = await requireRows(control, 'MJ_BizApps_Collaboration: Space Members', `UserID = '${quote(me)}' AND Status = 'Active' AND SpaceID IN (${reachedSpacesSubquery(me)})`, ['SpaceID']);
    const seated = new Set(seats.map((m) => String(m.SpaceID).toLowerCase()));
    const appType = await requireRows(control, 'MJ_BizApps_Collaboration: Space Types', `Code = 'credential-application'`, ['ID'], 1);
    if (seated.size > 0) {
      const seatSpaces = await requireRows(control, 'MJ_BizApps_Collaboration: Spaces', `ID IN (${[...seated].map((id) => `'${quote(id)}'`).join(', ')})`, ['ID', 'SpaceTypeID']);
      for (const sp of seatSpaces) {
        if (String(sp.SpaceTypeID).toLowerCase() !== String(appType[0].ID).toLowerCase()) problems.push(`seated on space ${sp.ID}, which is not an application space`);
      }
    }
    const spaceRes = await readRows(reviewerConflicted.Provider, 'MJ_BizApps_Collaboration: Spaces', '', ['ID']);
    if (!spaceRes.Success) problems.push(`MJ_BizApps_Collaboration: Spaces: ${spaceRes.ErrorMessage}`);
    else {
      const extra = spaceRes.Rows.filter((r) => !seated.has(String(r.ID).toLowerCase()));
      if (extra.length > 0) problems.push(`MJ_BizApps_Collaboration: Spaces: LEAK ${extra.length} row(s) outside its seated application spaces`);
    }
    for (const entityName of ['MJ_BizApps_Collaboration: Space Members', 'MJ_BizApps_Collaboration: Space Anchors', 'MJ_BizApps_Collaboration: Space Items', 'MJ_BizApps_Collaboration: Space Chats', 'MJ_BizApps_Collaboration: Space Notes']) {
      const res = await readRows(reviewerConflicted.Provider, entityName, '', ['ID', 'SpaceID']);
      if (!res.Success) problems.push(`${entityName}: ${res.ErrorMessage}`);
      else {
        const leaked = res.Rows.filter((r) => !seated.has(String(r.SpaceID).toLowerCase()));
        if (leaked.length > 0) problems.push(`${entityName}: LEAK ${leaked.length} row(s) outside its seated application spaces`);
      }
    }
    if (await loadSpace(reviewerConflicted.Provider, panelSpaceID)) problems.push('InnerLoad on panelSpaceID SUCCEEDED');
    if (await spaceRecordName(reviewerConflicted.Provider, panelSpaceID)) problems.push('GetEntityRecordName on panelSpaceID RETURNED a name');
    return { passed: problems.length === 0, detail: problems.length ? problems.join('; ') : `reads only its ${seated.size} seated application space(s) and their rows; the review panel loads and names empty` };
  });

  await probeCase('P31', applicant.Name, async () => {
    const problems = [];
    const me = String(applicant.Provider.CurrentUser.ID);
    if (!applicant.Provider.CurrentUser.UserRoles.some((r) => r.Role === 'Space Participant')) problems.push('does not hold Space Participant');
    // Its own application spaces: the applications of every subject it is a contact of (each is its own space, IS-A).
    const contactOf = await requireRows(control, CredentialingEntity.SubjectContact, `UserID = '${quote(me)}'`, ['SubjectID']);
    const ownApps = contactOf.length === 0
      ? []
      : await requireRows(control, CredentialingEntity.Application, `SubjectID IN (${contactOf.map((c) => `'${quote(String(c.SubjectID))}'`).join(', ')})`, ['ID']);
    const own = new Set(ownApps.map((a) => String(a.ID).toLowerCase()));
    if (own.size === 0) problems.push('setup invalid: applicant-a has no application');

    const spaces = await readRows(applicant.Provider, 'MJ_BizApps_Collaboration: Spaces', '', ['ID']);
    if (!spaces.Success) problems.push(`MJ_BizApps_Collaboration: Spaces: ${spaces.ErrorMessage}`);
    else {
      const actual = new Set(spaces.Rows.map((r) => String(r.ID).toLowerCase()));
      const missing = [...own].filter((id) => !actual.has(id));
      const extra = [...actual].filter((id) => !own.has(id));
      if (missing.length > 0) problems.push(`does not read its own application space(s) [${missing.join(',')}]`);
      if (extra.length > 0) problems.push(`Spaces LEAK: reads ${extra.length} space(s) not its own application's [${extra.join(',')}]`);
    }
    for (const entityName of ['MJ_BizApps_Collaboration: Space Members', 'MJ_BizApps_Collaboration: Space Anchors', 'MJ_BizApps_Collaboration: Space Items', 'MJ_BizApps_Collaboration: Space Chats', 'MJ_BizApps_Collaboration: Space Notes']) {
      const res = await readRows(applicant.Provider, entityName, '', ['ID', 'SpaceID']);
      if (!res.Success) {
        if (!READ_REFUSAL.test(res.ErrorMessage)) problems.push(`${entityName}: ${res.ErrorMessage}`);
        continue;
      }
      const leaked = res.Rows.filter((r) => !own.has(String(r.SpaceID).toLowerCase()));
      if (leaked.length > 0) problems.push(`${entityName}: LEAK ${leaked.length} row(s) outside its own application spaces`);
    }
    const items = await readRows(applicant.Provider, 'MJ_BizApps_Collaboration: Space Items', '', ['ID', 'Band']);
    if (items.Success) {
      const teamBand = items.Rows.filter((r) => r.Band !== 'Shared');
      if (teamBand.length > 0) problems.push(`Space Items: LEAK ${teamBand.length} Team-band item(s)`);
    }
    if (await loadSpace(applicant.Provider, panelSpaceID)) problems.push('InnerLoad on panelSpaceID SUCCEEDED');
    if (await spaceRecordName(applicant.Provider, panelSpaceID)) problems.push('GetEntityRecordName on panelSpaceID RETURNED a name');
    if (!own.has(appSpaceID.toLowerCase()) && (await loadSpace(applicant.Provider, appSpaceID))) problems.push("InnerLoad on another subject's application space SUCCEEDED");
    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : `reads exactly its ${own.size} application space(s) and their Shared band; no panel, team space, Team-band item or other subject's space`,
    };
  });

  for (const forbidden of [committee, committeeOrgB, signatory, admin]) {
    await probeCase('P31', forbidden.Name, async () => {
      const outcome = await readsNothingFromAll(forbidden.Provider, collabEntities);
      const problems = outcome.passed ? [] : [outcome.detail];
      if (await loadSpace(forbidden.Provider, appSpaceID)) problems.push('InnerLoad on appSpaceID SUCCEEDED');
      if (await loadSpace(forbidden.Provider, panelSpaceID)) problems.push('InnerLoad on panelSpaceID SUCCEEDED');
      if (await spaceRecordName(forbidden.Provider, panelSpaceID)) problems.push('GetEntityRecordName on panelSpaceID RETURNED a name');
      if (await hasCollabApp(forbidden.Provider)) problems.push('holds Collaboration application role');
      return {
        passed: problems.length === 0,
        detail: problems.length ? problems.join('; ') : `${outcome.detail}; single loads, record name, and Collaboration app role refused/absent`,
      };
    });
  }
}

/**
 * P32 (Task 22A): unauthenticated pre-auth GET /credentialing/verify/:token — random token answers
 * 404 with the exact sentence; real token answers 200 with only FR-12.6's whitelisted fields and
 * passes the anonymity/application-content scan.
 * @param {Awaited<ReturnType<typeof RunGateLifecycle>>} gate
 * @param {Session} control
 * @param {{ staffA: PersonaSession; reviewerA: PersonaSession; reviewerB: PersonaSession; committee: PersonaSession; signatory: PersonaSession; admin: PersonaSession }} actors
 */
async function casePublicVerification(gate, control, actors) {
  await probeCase('P32', 'unauthenticated', async () => {
    const problems = [];
    const mine = await CallOperation(Credentialing, CredentialingOperation.GetMyCredentials, { SubjectID: gate.SubjectID }, gate.Applicant);
    if (!mine.Success || mine.Output == null || !Array.isArray(mine.Output.Credentials) || mine.Output.Credentials.length === 0) {
      return { passed: false, detail: `GetMyCredentials failed or returned no credentials: ${describe(mine)}` };
    }
    const ownCred = mine.Output.Credentials.find((c) => String(c.CredentialID).toLowerCase() === String(gate.CredentialID).toLowerCase()) ?? mine.Output.Credentials[0];
    // The link is absolute, on the server's public address; this probe follows it on the address it was given.
    const routeAt = String(ownCred.VerificationURL ?? '').indexOf('/credentialing/verify/');
    const verifyPath = routeAt < 0 ? '' : ownCred.VerificationURL.slice(routeAt);
    if (!verifyPath) {
      return { passed: false, detail: `missing VerificationURL on GetMyCredentials output (${JSON.stringify(ownCred)})` };
    }

    // 1. Random 64-hex token (unauthenticated) -> 404 sentence
    const randomPath = `/credentialing/verify/${'0'.repeat(64)}`;
    const randJsonRes = await fetch(`${MJAPI_BASE_URL}${randomPath}`, { headers: { Accept: 'application/json' } });
    const randJsonText = await randJsonRes.text();
    if (randJsonRes.status !== 404) problems.push(`random token JSON expected 404, got ${randJsonRes.status}`);
    try {
      const parsedRand = JSON.parse(randJsonText);
      if (parsedRand?.Message !== PUBLIC_VERIFICATION_NOT_FOUND_REASON) {
        problems.push(`random token JSON expected "${PUBLIC_VERIFICATION_NOT_FOUND_REASON}", got ${randJsonText}`);
      }
    } catch {
      problems.push(`random token JSON was not valid JSON: ${randJsonText.slice(0, 120)}`);
    }

    const randHtmlRes = await fetch(`${MJAPI_BASE_URL}${randomPath}`);
    const randHtmlText = await randHtmlRes.text();
    if (randHtmlRes.status !== 404) problems.push(`random token HTML expected 404, got ${randHtmlRes.status}`);
    if (!randHtmlText.includes(PUBLIC_VERIFICATION_NOT_FOUND_REASON)) {
      problems.push('random token HTML missing 404 sentence');
    }

    // 2. Real token (unauthenticated) -> 200 with exact whitelisted fields, no other keys
    const realJsonRes = await fetch(`${MJAPI_BASE_URL}${verifyPath}`, { headers: { Accept: 'application/json' } });
    const realJsonText = await realJsonRes.text();
    if (realJsonRes.status !== 200) problems.push(`real token JSON expected 200, got ${realJsonRes.status}`);
    /** @type {Record<string, unknown> | null} */
    let realJson = null;
    try {
      realJson = JSON.parse(realJsonText);
    } catch {
      problems.push(`real token JSON was not valid JSON: ${realJsonText.slice(0, 120)}`);
    }
    if (realJson != null) {
      const actualKeys = Object.keys(realJson).sort().join(',');
      const expectedKeys = [...PUBLIC_VERIFICATION_KEYS].sort().join(',');
      if (actualKeys !== expectedKeys) {
        problems.push(`real token JSON keys mismatch: got [${actualKeys}], expected [${expectedKeys}]`);
      }
      if (realJson.Valid !== true || realJson.Status !== 'Active') {
        problems.push(`real token expected Valid:true, Status:Active; got ${JSON.stringify(realJson)}`);
      }
    }

    const realHtmlRes = await fetch(`${MJAPI_BASE_URL}${verifyPath}`);
    const realHtmlText = await realHtmlRes.text();
    if (realHtmlRes.status !== 200) problems.push(`real token HTML expected 200, got ${realHtmlRes.status}`);
    if (realJson != null) {
      for (const expectedText of [String(realJson.CredentialNumber), String(realJson.SubjectName), String(realJson.OrganizationName), String(realJson.Program)]) {
        if (!realHtmlText.includes(expectedText)) problems.push(`real token HTML missing "${expectedText}"`);
      }
    }

    const people = [actors.staffA, actors.reviewerA, actors.reviewerB, actors.committee, actors.signatory, actors.admin, gate.ReviewerOne, gate.ReviewerTwo, gate.Member]
      .filter((p) => p?.Provider?.CurrentUser != null)
      .map((p) => p.Provider.CurrentUser);
    const needles = [
      ...Anonymity.IdentityNeedles(...people),
      gate.SharedMarkers.Answer,
      gate.SharedMarkers.Document,
      ...Object.values(gate.InternalMarkers),
    ].filter((s) => typeof s === 'string' && s.trim().length > 0);
    const jsonLeaks = realJson != null ? Anonymity.LeaksIn(realJson, needles) : [];
    const htmlLeaks = Anonymity.LeaksIn(realHtmlText, needles);
    if (jsonLeaks.length > 0) problems.push(`JSON leaks: ${jsonLeaks.join(', ')}`);
    if (htmlLeaks.length > 0) problems.push(`HTML leaks: ${htmlLeaks.join(', ')}`);

    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : `random 404 "${PUBLIC_VERIFICATION_NOT_FOUND_REASON}"; real 200 exact ${PUBLIC_VERIFICATION_KEYS.length}-key whitelist, 0 leaks`,
    };
  });
}

/**
 * P34 (Task 32): GET /credentialing/registry/export — unauthenticated -> 401; Bearer JWT (no API key) -> 403;
 * API key without registry:export -> 403; Org A API key -> 200 CSV with Org A credentials only;
 * Org B API key (even requesting Org A's programId) -> 200 CSV with 0 Org A rows.
 * @param {Session} control
 * @param {{ staffA: PersonaSession; staffB: PersonaSession }} actors
 * @param {Awaited<ReturnType<typeof RunGateLifecycle>>} gate
 */
async function caseRegistryExport(control, actors, gate, orgAProgramID, orgBOrgID) {
  await probeCase('P34', 'registry-export', async () => {
    const problems = [];
    const exportPath = '/credentialing/registry/export';
    const unauth = await fetch(`${MJAPI_BASE_URL}${exportPath}`);
    if (unauth.status !== 401) problems.push(`unauthenticated expected 401, got ${unauth.status}`);

    const bearerOnly = await fetch(`${MJAPI_BASE_URL}${exportPath}`, {
      headers: { Authorization: `Bearer ${actors.staffA.Token}` },
    });
    if (bearerOnly.status !== 403) problems.push(`Bearer JWT without API key expected 403, got ${bearerOnly.status}`);

    const scopes = await requireRows(control, 'MJ: API Scopes', `FullPath IN ('registry:export', 'view:run')`, ['ID', 'FullPath']);
    const exportScopeID = scopes.find((s) => s.FullPath === 'registry:export')?.ID;
    const viewScopeID = scopes.find((s) => s.FullPath === 'view:run')?.ID;
    if (!exportScopeID || !viewScopeID) {
      return { passed: false, detail: 'registry:export or view:run API scope missing from metadata' };
    }

    const keyIDs = [];
    const keyScopeIDs = [];
    const mintProbeKey = async (userID, scopeID, label) => {
      const raw = `mj_sk_${randomBytes(32).toString('hex')}`;
      const keyEntity = await control.GetEntityObject('MJ: API Keys', control.CurrentUser);
      keyEntity.Set('Hash', createHash('sha256').update(raw).digest('hex'));
      keyEntity.Set('KeyPrefix', raw.substring(0, 10));
      keyEntity.Set('UserID', userID);
      keyEntity.Set('Label', label);
      keyEntity.Set('Status', 'Active');
      keyEntity.Set('CreatedByUserID', control.CurrentUser.ID);
      if (!(await keyEntity.Save())) throw new Error(`failed to save probe API key ${label}`);
      const keyID = String(keyEntity.Get('ID'));
      keyIDs.push(keyID);

      const ks = await control.GetEntityObject('MJ: API Key Scopes', control.CurrentUser);
      ks.Set('APIKeyID', keyID);
      ks.Set('ScopeID', scopeID);
      ks.Set('ResourcePattern', '*');
      ks.Set('PatternType', 'Include');
      ks.Set('IsDeny', false);
      ks.Set('Priority', 0);
      if (!(await ks.Save())) throw new Error(`failed to save probe API key scope ${label}`);
      keyScopeIDs.push(String(ks.Get('ID')));
      return raw;
    };

    try {
      const gateCreds = await requireRows(control, CredentialingEntity.Credential, `ID = '${quote(gate.CredentialID)}'`, ['CredentialNumber']);
      const gateCredentialNumber = gateCreds.length ? String(gateCreds[0].CredentialNumber) : '';
      if (!gateCredentialNumber) {
        return { passed: false, detail: `could not resolve CredentialNumber for gate credential ${gate.CredentialID}` };
      }
      const rawKeyOrgA = await mintProbeKey(actors.staffA.Provider.CurrentUser.ID, String(exportScopeID), `probe-reg-a-${randomUUID().slice(0, 8)}`);
      const rawKeyOrgB = await mintProbeKey(actors.staffB.Provider.CurrentUser.ID, String(exportScopeID), `probe-reg-b-${randomUUID().slice(0, 8)}`);
      const rawKeyNoScope = await mintProbeKey(actors.staffA.Provider.CurrentUser.ID, String(viewScopeID), `probe-reg-no-${randomUUID().slice(0, 8)}`);

      // APIKeysEngineBase debounces EntityRecordSaved auto-refresh by 5000ms (BaseEngine.EntityEventDebounceTime).
      await new Promise((r) => setTimeout(r, 5800));

      const noScopeRes = await fetch(`${MJAPI_BASE_URL}${exportPath}`, { headers: { 'X-API-Key': rawKeyNoScope } });
      if (noScopeRes.status !== 403) problems.push(`key without registry:export expected 403, got ${noScopeRes.status}`);

      const orgARes = await fetch(`${MJAPI_BASE_URL}${exportPath}`, { headers: { 'X-API-Key': rawKeyOrgA } });
      const orgACsv = await orgARes.text();
      if (orgARes.status !== 200) problems.push(`Org A key expected 200, got ${orgARes.status} (${orgACsv})`);
      if (!(orgARes.headers.get('content-type') ?? '').includes('text/csv')) problems.push('Org A export missing text/csv header');
      if (!orgACsv.includes(gateCredentialNumber)) problems.push(`Org A export missing gate credential ${gateCredentialNumber}`);

      const orgBTargets = await requireRows(
        control,
        CredentialingEntity.Credential,
        `SubjectID IN (SELECT ID FROM [__mj_BizAppsCredentialing].[vwSubjects] WHERE AccreditingOrganizationID = '${quote(orgBOrgID)}')`,
        ['CredentialNumber'],
        10,
      );
      for (const foreignCred of orgBTargets) {
        if (orgACsv.includes(String(foreignCred.CredentialNumber))) {
          problems.push(`Org A export leaked Org B credential ${foreignCred.CredentialNumber}`);
        }
      }
      const leaks = Anonymity.LeaksIn(orgACsv, [
        gate.SharedMarkers.Answer,
        gate.SharedMarkers.Document,
        ...Object.values(gate.InternalMarkers),
      ].filter((s) => typeof s === 'string' && s.trim().length > 0));
      if (leaks.length > 0) problems.push(`Org A export leaked markers: ${leaks.join(', ')}`);

      const orgBRes = await fetch(`${MJAPI_BASE_URL}${exportPath}?programId=${encodeURIComponent(orgAProgramID)}`, {
        headers: { 'X-API-Key': rawKeyOrgB },
      });
      const orgBCsv = await orgBRes.text();
      if (orgBRes.status !== 200) problems.push(`Org B key expected 200, got ${orgBRes.status} (${orgBCsv})`);
      if (orgBCsv.includes(gateCredentialNumber)) problems.push('Org B export leaked Org A credential');
    } finally {
      if (keyIDs.length > 0) {
        const logs = await requireRows(control, 'MJ: API Key Usage Logs', `APIKeyID IN (${keyIDs.map((id) => `'${quote(id)}'`).join(', ')})`, ['ID']);
        for (const row of logs) {
          const e = await control.GetEntityObject('MJ: API Key Usage Logs', control.CurrentUser);
          if (await e.InnerLoad(CompositeKey.FromID(String(row.ID)))) await e.Delete();
        }
        for (const ksId of keyScopeIDs) {
          const e = await control.GetEntityObject('MJ: API Key Scopes', control.CurrentUser);
          if (await e.InnerLoad(CompositeKey.FromID(ksId))) await e.Delete();
        }
        for (const kId of keyIDs) {
          const e = await control.GetEntityObject('MJ: API Keys', control.CurrentUser);
          if (await e.InnerLoad(CompositeKey.FromID(kId))) await e.Delete();
        }
      }
    }

    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : 'unauth 401; Bearer-only 403; wrong-scope key 403; Org A CSV scoped with 0 Org B or marker leaks; Org B on Org A program empty',
    };
  });
}

/**
 * P33 (Task 29): Forms Automation Runner holds only RLS-filtered Read on Programs and Program Versions
 * and Create-only on Subjects, Subject Contacts and Applications (refused outside OperationWrite); reads
 * no other Credentialing entity over MJAPI. Also verifies Forms list visibility for Credentialing Staff.
 * @param {Session} control
 * @param {{ Program: { ID: string }; Version: { ID: string }; Organization: { ID: string } }} target
 * @param {PersonaSession} staffNone
 * @param {PersonaSession} applicant
 * @param {PersonaSession} reviewer
 * @param {PersonaSession} committee
 * @param {PersonaSession} signatory
 * @param {PersonaSession} admin
 */
async function caseFormsIntakeIsolation(control, target, applicant, reviewer, committee, signatory, admin) {
  const runner = await OpenDevLoginSession('forms-automation@localhost.invalid');
  const staffNone = await OpenPersonaSession('staff-none');
  const allCred = control.Entities.filter((e) => e.SchemaName === '__mj_BizAppsCredentialing').map((e) => e.Name);
  const allowedRead = new Set([CredentialingEntity.Program, CredentialingEntity.ProgramVersion]);
  const deniedRead = allCred.filter((name) => !allowedRead.has(name));

  await probeCase('P33-runner-reads', runner.Name, () => readsNothingFromAll(runner.Provider, deniedRead));

  await probeCase('P33-runner-filtered-programs', runner.Name, async () => {
    const progRes = await readRows(runner.Provider, CredentialingEntity.Program, `ID = '${quote(String(target.Program.ID))}'`, ['ID']);
    const verRes = await readRows(runner.Provider, CredentialingEntity.ProgramVersion, `ID = '${quote(target.VersionID)}'`, ['ID']);
    const problems = [];
    if (progRes.Rows.length > 0) problems.push(`runner read non-intake program ${target.Program.ID}`);
    if (verRes.Rows.length > 0) problems.push(`runner read non-intake version ${target.VersionID}`);
    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : 'reads 0 non-intake Programs and Program Versions',
    };
  });

  await probeCase('P33-runner-direct-save', runner.Name, async () => {
    const problems = [];
    const sub = await runner.Provider.GetEntityObject(CredentialingEntity.Subject, runner.Provider.CurrentUser);
    sub.NewRecord();
    sub.AccreditingOrganizationID = target.Program.AccreditingOrganizationID;
    sub.SubjectType = 'Person';
    sub.DisplayName = `Runner HTTP Probe ${randomUUID().slice(0, 8)}`;
    sub.PrimaryEmail = 'runner.probe@example.test';
    sub.Status = 'Active';
    const subSaved = await sub.Save();
    if (subSaved) problems.push('runner saved Subject directly over GraphQL');

    const app = await runner.Provider.GetEntityObject(CredentialingEntity.Application, runner.Provider.CurrentUser);
    app.NewRecord();
    app.ProgramVersionID = target.VersionID;
    app.SubjectID = '00000000-0000-0000-0000-000000000000';
    app.Status = 'Draft';
    app.Kind = 'Initial';
    app.IsHistorical = false;
    const appSaved = await app.Save();
    if (appSaved) problems.push('runner saved Application directly over GraphQL');

    return {
      passed: problems.length === 0,
      detail: problems.length ? problems.join('; ') : 'direct Subject and Application saves refused',
    };
  });

  for (const persona of [staffNone, applicant, reviewer, committee, signatory, admin]) {
    await probeCase('P33-forms-visibility', persona.Name, async () => {
      const res = await readRows(persona.Provider, 'MJ_BizApps_Forms: Forms', '', ['ID']);
      const leaked = res.Rows.length;
      return {
        passed: leaked === 0,
        detail: leaked === 0 ? 'reads 0 Forms rows' : `expected 0 Forms rows, got ${leaked}`,
      };
    });
  }
}

/** Field names of every credentialing entity, as the control reader's metadata has them (filled in main). */
const controlEntityFields = new Map();

// ── run ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Saved queries whose SQL reads a credentialing view, as the control reader lists them.
 * @param {Session} control
 */
async function credentialingQueryIDs(control) {
  // Saved queries over credentialing views, and the host queries staff may bind (category `Credentialing
  // Bindings`, review plan Task 9): neither may run for an external role or another organization's staff.
  const rows = await requireRows(
    control,
    'MJ: Queries',
    `SQL LIKE '%BizAppsCredentialing%' OR CategoryID IN (SELECT ID FROM [__mj].[vwQueryCategories] WHERE Name = 'Credentialing Bindings')`,
    ['ID'],
  );
  if (rows.length === 0) throw new Error('no saved query reads a credentialing view or is bindable, so P7 would prove nothing');
  return rows.map((r) => String(r.ID));
}

async function main() {
  try {
    const staffA = await OpenPersonaSession('staff-a');
    const staffB = await OpenPersonaSession('staff-b');
    const admin = await OpenPersonaSession('admin');
    const applicant = await OpenPersonaSession('applicant-a');
    const reviewer = await OpenPersonaSession('reviewer-a');
    const reviewerB = await OpenPersonaSession('reviewer-b');
    const reviewerConflicted = await OpenPersonaSession('reviewer-conflicted');
    const committee = await OpenPersonaSession('committee-a');
    const committeeOrgB = await OpenPersonaSession('committee-org-b');
    const signatory = await OpenPersonaSession('signatory-a');
    const control = await OpenDevLoginSession(CONTROL_EMAIL);

    for (const entity of control.Provider.Entities.filter((e) => ALL_CREDENTIALING_ENTITIES.includes(e.Name))) {
      controlEntityFields.set(entity.Name, new Set(entity.Fields.map((f) => f.Name)));
    }
    const target = await readTarget(staffA.Provider);
    const controlChanges = await requireRows(control.Provider, 'MJ: Record Changes', `RecordID LIKE '%${target.Program.ID}%'`, ['ID']);
    const queryIDs = await credentialingQueryIDs(control.Provider);

    await caseSevenEntities('P1', applicant, AUTHORING_ENTITIES);
    await probeCase('P2', applicant.Name, () => readsNothingFromAll(applicant.Provider, PLATFORM_ENTITIES));
    await caseSevenEntities('P3', reviewer);
    await caseSevenEntities('P3', committee);
    await caseLoadById(staffB, target);
    await caseUpdateName(staffA, staffB, target);
    await caseRecordChanges(applicant, target, controlChanges.length);
    await caseRecordChanges(staffB, target, controlChanges.length);
    await caseQueries(applicant, queryIDs);
    await caseQueries(staffB, queryIDs);
    await caseApplicantWrites(applicant, staffA, admin, target);
    await caseCrossOrganizationOperations(staffA, staffB, target);
    const controlInvites = await requireRows(control.Provider, 'MJ: Magic Link Invites', '', ['ID']);
    await caseInviteRows(applicant, controlInvites.length);
    await caseInviteRows(staffB, controlInvites.length);
    await caseDeleteOrganization(staffB, admin, target);
    await caseDeleteOrganization(applicant, admin, target);
    const committeeTypes = await requireRows(control.Provider, 'Committees: Types', '', ['ID']);
    if (committeeTypes.length === 0) throw new Error('the control reader sees no committee type, so CreateCommittee would be refused for its type');
    await caseCreateCommittee(staffB, control.Provider, target, String(committeeTypes[0].ID), 'not-found');
    await caseCreateCommittee(applicant, control.Provider, target, String(committeeTypes[0].ID), 'forbidden');

    // B2 applicant-data & B3 review-to-release cases (P11–P21)
    const appTargets = await readApplicantTargets(control.Provider, staffA.Provider);
    const reviewTargets = await readReviewTargets(control.Provider, appTargets);
    const orgBSubjects = await requireRows(control.Provider, CredentialingEntity.Subject, `AccreditingOrganizationID = '${quote(appTargets.SubjectOrgB.AccreditingOrganizationID)}'`, ['ID']);
    const orgBAllowed = new Set(orgBSubjects.map((r) => String(r.ID).toLowerCase()));

    await caseApplicantDataRunViews(
      'P11',
      applicant,
      new Set([appTargets.SubjectOne.ID.toLowerCase()]),
      [appTargets.SubjectOne.ID],
      [appTargets.SubjectTwo.ID.toLowerCase(), appTargets.SubjectOrgB.ID.toLowerCase()],
    );
    await caseForeignSingleRecordLoad('P12', applicant, appTargets.SubjectTwo);
    await caseB2Operations('P13', applicant, 'applicant', appTargets, reviewTargets, target);
    await caseEvidenceDownload('P14', applicant.Name, applicant.Token, appTargets.SubjectTwo.Document.ID, 404);
    await caseEvidenceDownload('P14', staffB.Name, staffB.Token, appTargets.SubjectTwo.Document.ID, 404);
    await caseEvidenceDownload('P14', 'no-token', null, appTargets.SubjectTwo.Document.ID, 401);
    await caseOwnGeneratedMutations(applicant, control.Provider, appTargets);
    await caseP16NonReadableEntities(applicant, control.Provider);
    await caseApplicantDataRunViews(
      'P17-P11',
      staffB,
      orgBAllowed,
      [appTargets.SubjectOrgB.ID],
      [appTargets.SubjectOne.ID.toLowerCase(), appTargets.SubjectTwo.ID.toLowerCase()],
    );
    await caseForeignSingleRecordLoad('P17-P12', staffB, appTargets.SubjectTwo);
    await caseB2Operations('P17-P13', staffB, 'staff', appTargets, reviewTargets, target);
    await caseEvidenceDownload('P17-P14', staffB.Name, staffB.Token, appTargets.SubjectTwo.Document.ID, 404);
    await probeCase('P18', reviewer.Name, () => readsNothingFromAll(reviewer.Provider, APPLICANT_DATA_ENTITIES.map((e) => e.Name)));
    await probeCase('P18', committee.Name, () => readsNothingFromAll(committee.Provider, APPLICANT_DATA_ENTITIES.map((e) => e.Name)));
    await caseB2Operations('P18-P13', reviewer, 'reviewer-assigned', appTargets, reviewTargets, target);
    await caseB2Operations('P18-P13', reviewerB, 'reviewer', appTargets, reviewTargets, target);
    await caseB2Operations('P18-P13', reviewerConflicted, 'reviewer-conflicted', appTargets, reviewTargets, target);
    await caseB2Operations('P18-P13', committee, 'committee', appTargets, reviewTargets, target);
    await caseB2Operations('P18-P13', committeeOrgB, 'committee-org-b', appTargets, reviewTargets, target);
    await caseB2Operations('P18-P13', admin, 'admin', appTargets, reviewTargets, target);
    await caseB2Operations('P18-P13', signatory, 'signatory', appTargets, reviewTargets, target);
    // P26 (was P22, review plan Task 14): letter and certificate routes for every persona without standing on the record.
    for (const persona of [applicant, staffB, admin, reviewer, reviewerB, reviewerConflicted, committee, committeeOrgB, signatory]) {
      await caseFileRoute('P26', persona.Name, persona.Token, CERTIFICATE_PATH, reviewTargets.IssuedCredentialID, 404);
      const letterTarget = persona === signatory ? reviewTargets.OrgBIssuedDecisionID : reviewTargets.IssuedDecisionID;
      await caseFileRoute('P26', persona.Name, persona.Token, LETTER_PATH, letterTarget, 404);
    }
    await caseFileRoute('P26', 'no-token', null, LETTER_PATH, reviewTargets.IssuedDecisionID, 401);
    await caseFileRoute('P26', 'no-token', null, CERTIFICATE_PATH, reviewTargets.IssuedCredentialID, 401);
    await caseFileResolvers(applicant, appTargets);
    await caseGlobalSearch(applicant, control.Provider, appTargets);

    // ── the isolation gate (review plan Task 21) ──
    const committeeTypeID = String(committeeTypes[0].ID);
    const userIDOf = async (/** @type {string} */ email) => String((await requireRows(control.Provider, 'MJ: Users', `Email = '${quote(email)}'`, ['ID']))[0]?.ID ?? '');
    const world = {
      ApplicantA: applicant,
      SubjectOneID: appTargets.SubjectOne.ID,
      InReviewApplicationID: reviewTargets.InReviewApplicationID,
      IssuanceApplicationID: String((await requireRows(control.Provider, CredentialingEntity.Decision, `ID = '${quote(reviewTargets.IssuedDecisionID)}'`, ['ApplicationID']))[0]?.ApplicationID ?? ''),
      StaffAUserID: String(staffA.Provider.CurrentUser.ID),
      SignatoryUserID: String(signatory.Provider.CurrentUser.ID),
      ReviewerAUserID: reviewTargets.ReviewerAUserID,
      CommitteeAUserID: String(committee.Provider.CurrentUser.ID),
      CommitteeBUserID: await userIDOf('committee.b@example.test'),
    };
    // The world's signed issuance decision (applicant-a's), for its scan; the cred-issue one is a scratch program's.
    const worldIssuance = await requireRows(control.Provider, CredentialingEntity.Decision, `ApplicationID IN (SELECT a.ID FROM [__mj_BizAppsCredentialing].[vwApplications] a INNER JOIN [__mj_BizAppsCredentialing].[vwProgramVersions] pv ON pv.ID = a.ProgramVersionID INNER JOIN [__mj_BizAppsCredentialing].[vwPrograms] p ON p.ID = pv.ProgramID WHERE p.Name = 'Sample Issuance Program' AND a.SubjectID = '${quote(appTargets.SubjectOne.ID)}')`, ['ApplicationID']);
    world.IssuanceApplicationID = String(worldIssuance[0]?.ApplicationID ?? world.IssuanceApplicationID);

    /** @type {Awaited<ReturnType<typeof RunGateLifecycle>> | null} */
    let gate = null;
    await probeCase('P23', 'lifecycle', async () => {
      gate = await RunGateLifecycle({
        Credentialing,
        Operation: CredentialingOperation,
        Entity: CredentialingEntity,
        StaffA: staffA,
        Signatory: signatory,
        Control: control.Provider,
        RequireRows: requireRows,
        Quote: quote,
        CaptureApplicant: captureApplicant,
        CaptureApplicantWrites: captureApplicantWrites,
      });
      return { passed: true, detail: `invited, answered, submitted, reviewed, released, committee objection, window passed (world step), returned twice, signed; credential ${gate.CredentialID} on application ${gate.ApplicationID}` };
    });
    if (gate == null) {
      throw new Error('the gate lifecycle did not complete, so P21 (a) and P22–P30 cannot run');
    }
    await caseApplicantLifecycle(gate, control.Provider, world);

    // P21: every operation, every persona — the scratch people too — cross-organization, cross-subject and random IDs.
    appTargets.CommitteeTypeID = committeeTypeID;
    await caseB2Operations('P21', gate.Applicant, 'gate-applicant', appTargets, reviewTargets, target, gate.SubjectID);
    await caseB2Operations('P21', gate.ReviewerOne, 'gate-reviewer', appTargets, reviewTargets, target);
    await caseB2Operations('P21', gate.Member, 'gate-member', appTargets, reviewTargets, target);
    await caseB2Operations('P21', reviewer, 'reviewer-assigned', appTargets, reviewTargets, target, appTargets.SubjectOne.ID, gate.ObservationOneID);
    await caseStaffAcrossOrganizations(staffA, appTargets, reviewTargets);
    await casePositiveStanding(gate, { StaffA: staffA, Admin: admin, ApplicantA: applicant, ReviewerA: reviewer, Signatory: signatory, Control: control.Provider, CommitteeTypeID: committeeTypeID }, appTargets, reviewTargets);

    // P22: every entity, every external persona.
    const contactSubjects = async (/** @type {PersonaSession} */ p) => new Set((await requireRows(control.Provider, CredentialingEntity.SubjectContact, `UserID = '${quote(String(p.Provider.CurrentUser.ID))}'`, ['SubjectID'])).map((r) => String(r.SubjectID).toLowerCase()));
    for (const persona of [applicant, gate.Applicant, reviewer, reviewerConflicted, gate.ReviewerOne, committee, committeeOrgB, gate.Member, signatory]) {
      await caseExternalEntitySweep(persona, await contactSubjects(persona), control.Provider);
    }

    await caseReviewerScope(gate, reviewTargets, control.Provider, reviewerConflicted);
    const orgBDecision = await requireRows(control.Provider, CredentialingEntity.Decision, `ID = '${quote(reviewTargets.OrgBIssuedDecisionID)}'`, ['ApplicationID']);
    await caseCommitteeScope(gate, reviewTargets, signatory, control.Provider, orgBDecision[0] ? String(orgBDecision[0].ApplicationID) : null);

    // P26: every file route, every persona, against every other subject's and organization's records.
    const routes = gateFileRoutes(gate, appTargets, reviewTargets);
    for (const persona of [applicant, staffB, admin, reviewer, reviewerB, reviewerConflicted, committee, committeeOrgB, signatory, gate.Applicant, gate.ReviewerOne, gate.Member]) {
      await caseFileRoutes(persona, persona.Name, routes.filter((r) => !r.ReachableBy.includes(persona.Name)), 404);
    }
    await caseFileRoutes(null, 'no-token', routes, 401);

    // P27: generated mutations of every entity, as every persona, on rows it can otherwise reach.
    const orgAFilter = orgFilterFor(appTargets.SubjectOne.AccreditingOrganizationID, gate);
    // Writes each role makes by design through the generated mutations, so not probed for it: staff's Program
    // Studio authoring (B1, Draft versions only; cross-organization: P5, P9) and its Draft document-extraction
    // sources (B2); the administrator's organizations and memberships (B1, FR-1.2; deletion guarded: P10b).
    const STAFF_AUTHORING = new Set([CredentialingEntity.Program, CredentialingEntity.ProgramVersion, CredentialingEntity.Section, CredentialingEntity.Standard, CredentialingEntity.DocumentRequirement, CredentialingEntity.ResponseSource]);
    // Hooks are not here: they are written only inside an operation (Credentialing.SaveHook / DeleteHook), so
    // staff's generated mutations of them are refused like any other operation-only row.
    const STAFF_DRAFT_ONLY = new Set([CredentialingEntity.ProgramVersionStage]);
    const ADMIN_SETUP = new Set([CredentialingEntity.AccreditingOrganization, CredentialingEntity.OrganizationMembership]);
    const noSkip = new Set();
    const orgBCreateRefs = {
      SubjectID: appTargets.SubjectOrgB.ID,
      ApplicationID: appTargets.SubjectOrgB.ApplicationID,
      StandardID: appTargets.SubjectOrgB.StandardID,
      DecisionID: reviewTargets.OrgBIssuedDecisionID,
    };
    const orgACreateRefs = {
      SubjectID: gate.SubjectID,
      ApplicationID: gate.ApplicationID,
      StandardID: appTargets.SubjectOne.StandardID,
      DecisionID: gate.DecisionID,
      CredentialID: gate.CredentialID,
      ReviewObservationID: gate.ObservationOneID,
    };
    await caseGeneratedMutations(staffA, control.Provider, orgAFilter, STAFF_AUTHORING, noSkip, STAFF_DRAFT_ONLY, orgBCreateRefs);
    await caseGeneratedMutations(staffB, control.Provider, orgAFilter, noSkip, noSkip, noSkip, orgACreateRefs);
    await caseGeneratedMutations(gate.Applicant, control.Provider, ownSubjectFilterFor(gate.SubjectID, orgAFilter), noSkip, noSkip, noSkip, orgACreateRefs);
    for (const persona of [gate.ReviewerOne, gate.Member, signatory]) {
      await caseGeneratedMutations(persona, control.Provider, orgAFilter, noSkip, noSkip, noSkip, orgACreateRefs);
    }
    await caseGeneratedMutations(admin, control.Provider, orgAFilter, noSkip, ADMIN_SETUP, noSkip, orgACreateRefs);

    // P28: search and record names for the lifecycle's markers.
    for (const persona of [applicant, staffB, reviewer, gate.ReviewerTwo, committee, committeeOrgB, signatory]) {
      await caseMarkerSearch(persona, gate, control.Provider, new Set());
    }
    await caseMarkerSearch(gate.Applicant, gate, control.Provider, new Set([gate.SharedMarkers.Answer, gate.SharedMarkers.Document, gate.SharedMarkers.Letter]), true);

    await caseChangeHistory([staffA, staffB, admin, applicant, reviewer, committee, signatory, gate.Applicant, gate.ReviewerOne, gate.Member], gate, control.Provider, reviewTargets.OrgBIssuedDecisionID);
    await caseNotifications([staffA, staffB, admin, applicant, reviewer, committee, signatory, gate.Applicant, gate.ReviewerOne, gate.ReviewerTwo, gate.Member], gate, control.Provider, world);
    await caseCollaborationAccess({ staffA, staffB, reviewerA: reviewer, reviewerB, reviewerConflicted, applicant, committee, committeeOrgB, signatory, admin }, reviewTargets, control.Provider);
    await casePublicVerification(gate, control.Provider, { staffA, reviewerA: reviewer, reviewerB, committee, signatory, admin });
    await caseRegistryExport(control.Provider, { staffA, staffB }, gate, String(target.Program.ID), String(appTargets.SubjectOrgB.AccreditingOrganizationID));
    await caseFormsIntakeIsolation(control.Provider, target, applicant, reviewer, committee, signatory, admin);

    const unseated = await gate.Unseat();
    if (!unseated.Success) report('CLEANUP', gate.Member.Name, false, `taking the scratch member off the gate committee failed: ${describe(unseated)}`);
  } catch (e) {
    report('SETUP', '-', false, e instanceof Error ? e.message : String(e));
  } finally {
    CloseSessions();
  }
  const failed = results.filter((r) => !r.Passed).length;
  process.stdout.write(`${failed === 0 ? 'PASS' : 'FAIL'} ${results.length - failed}/${results.length} cases passed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

await main();
