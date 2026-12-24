#!/usr/bin/env node
/**
 * Live integration suite for BizApps Credentialing (`pnpm run test:integration:live`).
 *
 * Runs against a running MJAPI (`MJAPI_URL`, default http://localhost:4810) and the showcase world
 * (`pnpm run seed:showcase`), signed in per persona through MJAPI's dev login, the way a browser is:
 *
 *   L1  an application created by invitation has its space, with the contact's `client-member` seat (Shared band)
 *   L2  submit, assignment and team creation produce a sealed team space (reviewer seated, contact not)
 *   L3  a staff withdrawal closes the application space and its team space
 *   L4  teardown removes the scratch subject and every row of it
 *   R1  staff read their organization's applications and the Team-band note of an application space
 *   R2  the reviewer reads its assigned work and its team spaces, never the application space's Team band
 *   R3  the applicant reads its own application space's Shared band, and no Team band and no sealed space
 *   R4  the outsider reads nothing of the showcase body
 *   AI1 the Chief of Staff agent, run as staff, names seeded applications and mutates nothing (`--skip-llm` skips it)
 *
 * L1–L4 write one scratch subject on the showcase facility program through the product's operations, as
 * the people who make each change; the steps the product cannot take on the day (the committee window, the
 * teardown) are the showcase seed's server-transport steps (`scripts/seed-showcase.mjs --server-step`).
 *
 * Usage:
 *   pnpm run test:integration:live
 *   node test-harnesses/integration-live.mjs [--url http://localhost:4810] [--skip-llm] [--summary-dir <dir>]
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const HELP = `integration-live: the Credentialing live suite (L1-L4, R1-R4, AI1) against a running MJAPI.

Usage:
  node test-harnesses/integration-live.mjs [--url <MJAPI base URL>] [--skip-llm] [--summary-dir <dir>]

Options:
  --url <url>          MJAPI base URL (default: $MJAPI_URL, else http://localhost:4810)
  --skip-llm           skip AI1 (the Chief of Staff run)
  --summary-dir <dir>  write integration-live-summary.json there
  --help               print this text

Preconditions: build:packages, seed:dev, seed:showcase, MJAPI running with dev login, the repository .env.`;

const ARGS = process.argv.slice(2).filter((a) => a !== '--');
if (ARGS.includes('--help') || ARGS.includes('-h')) {
  console.log(HELP);
  process.exit(0);
}
/** @param {string} flag @returns {string | null} */
const argValue = (flag) => {
  const i = ARGS.indexOf(flag);
  return i >= 0 && i + 1 < ARGS.length ? ARGS[i + 1] : null;
};
const skipLlm = ARGS.includes('--skip-llm');
const summaryDir = argValue('--summary-dir');

/** The Chief of Staff agent (MJ metadata `agents/.chief-of-staff-agent.json`). */
const CHIEF_OF_STAFF_AGENT_ID = process.env.CHIEF_OF_STAFF_AGENT_ID ?? 'C05A8E01-4C11-4E8A-9B01-1A2B3C4D5E00';
const SPACES = 'MJ_BizApps_Collaboration: Spaces';
const SPACE_TYPES = 'MJ_BizApps_Collaboration: Space Types';
const SPACE_MEMBERS = 'MJ_BizApps_Collaboration: Space Members';
const SPACE_ROLE_TYPES = 'MJ_BizApps_Collaboration: Space Role Types';
const SPACE_NOTES = 'MJ_BizApps_Collaboration: Space Notes';

const seed = await import('../scripts/seed-showcase.mjs');
const { PERSONAS, SHOWCASE, Quote, DayOffset, Rows, Op, RunServerStep } = seed;
const MJAPI_URL = seed.PrepareEnvironment(argValue('--url'));
const rt = await seed.LoadRuntime();
rt.link.RouteConsoleToStderr();
const say = (/** @param {string} line */ line) => process.stdout.write(`${line}\n`);

/** @typedef {{ id: string; name: string; passed: boolean; durationMs: number; detail?: string | null; error?: string }} CheckResult */
/** @type {CheckResult[]} */
const results = [];

/** @param {boolean} cond @param {string} message */
function assert(cond, message) {
  if (!cond) throw new Error(message);
}

/**
 * Runs one check and records it.
 * @param {string} id @param {string} name @param {() => Promise<string | void>} fn
 */
async function runCheck(id, name, fn) {
  const started = Date.now();
  try {
    const detail = (await fn()) ?? null;
    results.push({ id, name, passed: true, durationMs: Date.now() - started, detail });
    say(`  ok   [${id}] ${name} (${Date.now() - started}ms)${detail ? ` - ${detail}` : ''}`);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    results.push({ id, name, passed: false, durationMs: Date.now() - started, error: message });
    say(`  FAIL [${id}] ${name} (${Date.now() - started}ms)\n       ${message}`);
  }
}

/**
 * Rows the session reads; a read the platform refuses counts as reading nothing (an external persona).
 * @param {import('../scripts/seed-showcase.mjs').PersonaSession} session @param {string} entityName @param {string} filter @param {string[]} fields
 */
async function readOrNothing(session, entityName, filter, fields) {
  const res = await rt.MJ.RunView.FromMetadataProvider(session.Provider).RunView(
    { EntityName: entityName, ExtraFilter: filter, Fields: fields, IgnoreMaxRows: true, ResultType: 'simple' },
    session.Provider.CurrentUser,
  );
  return res.Success ? res.Results ?? [] : [];
}

/**
 * Polls `probe` until it returns a non-null value: the space reconcile is a durable task MJAPI's host runs after the commit.
 * @template T
 * @param {string} what @param {() => Promise<T | null>} probe @param {number} [timeoutMs]
 * @returns {Promise<T>}
 */
async function eventually(what, probe, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value != null) return value;
    if (Date.now() > deadline) throw new Error(`timed out after ${timeoutMs / 1000}s waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/** @param {string} a @param {string} b */
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/**
 * Sends a GraphQL request with a bearer token.
 * @param {string} token @param {string} query @param {Record<string, string>} variables
 */
async function graphql(token, query, variables) {
  const res = await fetch(`${MJAPI_URL}/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) });
  /** @type {{ data?: Record<string, Record<string, unknown> | null>; errors?: { message: string }[] }} */
  const json = await res.json();
  if (json.errors?.length) throw new Error(`GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
  return json.data ?? {};
}

async function main() {
  say(`\n=== Credentialing live integration (${MJAPI_URL}) ===\n`);
  const owner = await rt.link.OpenDevLoginSession(rt.link.LoadPersonas().issuer.email);
  const staff = await rt.link.OpenDevLoginSession(PERSONAS.Staff);
  const reviewer = await rt.link.OpenDevLoginSession(PERSONAS.Reviewer);
  const applicant = await rt.link.OpenDevLoginSession(PERSONAS.Applicant);
  const outsider = await rt.link.OpenDevLoginSession(PERSONAS.Outsider);

  // The showcase world, as the Owner reads it.
  const orgs = await Rows(rt.MJ, owner, rt.E.AccreditingOrganization, `Name = '${Quote(SHOWCASE.Organization)}'`, ['ID']);
  assert(orgs.length === 1, `${SHOWCASE.Organization} not found: run pnpm run seed:showcase first`);
  const orgID = String(orgs[0].ID);
  const programs = await Rows(rt.MJ, owner, rt.E.Program, `AccreditingOrganizationID = '${Quote(orgID)}'`, ['ID', 'Name']);
  const facilityProgram = programs.find((p) => p.Name === SHOWCASE.FacilityProgram);
  assert(facilityProgram != null, `${SHOWCASE.FacilityProgram} not found`);
  const facilityVersions = await Rows(rt.MJ, owner, rt.E.ProgramVersion, `ProgramID = '${Quote(String(facilityProgram.ID))}' AND Status = 'Active'`, ['ID']);
  const facilityVersionID = String(facilityVersions[0].ID);
  const facilitySections = await Rows(rt.MJ, owner, rt.E.Section, `ProgramVersionID = '${Quote(facilityVersionID)}'`, ['ID']);
  // The body's subjects, read once by the Owner and named by ID: Subjects is row-level-security filtered, so a persona's
  // filter may not read its base view in a subquery (MJAPI refuses such a clause).
  const orgSubjectRows = await Rows(rt.MJ, owner, rt.E.Subject, `AccreditingOrganizationID = '${Quote(orgID)}'`, ['ID', 'DisplayName']);
  const orgSubjects = `SubjectID IN (${orgSubjectRows.map((r) => `'${Quote(String(r.ID))}'`).join(',') || "''"})`;
  const subjectApp = async (/** @type {string} */ displayName) => {
    const subjectIDs = orgSubjectRows.filter((r) => r.DisplayName === displayName).map((r) => `'${Quote(String(r.ID))}'`);
    assert(subjectIDs.length > 0, `the showcase subject ${displayName} is missing: run pnpm run seed:showcase`);
    const rows = await Rows(rt.MJ, owner, rt.E.Application, `IsHistorical = 0 AND SubjectID IN (${subjectIDs.join(',')})`, ['ID', 'Status']);
    assert(rows.length > 0, `the showcase application of ${displayName} is missing: run pnpm run seed:showcase`);
    return String(rows[0].ID);
  };
  const applicantAppID = await subjectApp(SHOWCASE.ApplicantSubject);
  const spaceTypes = await Rows(rt.MJ, owner, SPACE_TYPES, `Code IN ('credential-application','review-panel','desk-review-team','site-visit-team','oral-board')`, ['ID', 'Code']);
  const typeID = (/** @type {string} */ code) => String(spaceTypes.find((t) => t.Code === code)?.ID ?? '');
  const sealedTypeIDs = ['review-panel', 'desk-review-team', 'site-visit-team', 'oral-board'].map(typeID).filter((id) => id !== '');
  const roleTypes = await Rows(rt.MJ, owner, SPACE_ROLE_TYPES, '', ['ID', 'Code']);
  const roleCode = (/** @type {string} */ id) => String(roleTypes.find((r) => same(String(r.ID), id))?.Code ?? '');

  // ── L1–L4: one scratch application through the product ──
  say('--- Lifecycle (scratch application) ---');
  const hex = randomUUID().replace(/-/g, '').slice(0, 8);
  const scratchEmail = `scratch.${hex}.showcase@example.test`;
  /** @type {{ ApplicationID: string | null; SubjectID: string | null; ContactUserID: string | null; TeamID: string | null; TeamSpaceID: string | null }} */
  const scratch = { ApplicationID: null, SubjectID: null, ContactUserID: null, TeamID: null, TeamSpaceID: null };
  try {
    await runCheck('L1', 'an application created by invitation has its space with the contact\'s client-member seat', async () => {
      const out = await Op(rt, rt.O.InviteApplicant, {
        ProgramVersionID: facilityVersionID,
        Subject: { DisplayName: `Scratch Clinic ${hex}`, PrimaryEmail: scratchEmail },
        Contact: { Email: scratchEmail, FirstName: 'Scratch', LastName: `Contact${hex}` },
      }, staff, 'L1');
      scratch.ApplicationID = String(out.ApplicationID);
      scratch.SubjectID = String(out.SubjectID);
      scratch.ContactUserID = String(out.ContactUserID);
      const spaces = await Rows(rt.MJ, owner, SPACES, `ID = '${Quote(scratch.ApplicationID)}'`, ['ID', 'SpaceTypeID']);
      assert(spaces.length === 1 && same(String(spaces[0].SpaceTypeID), typeID('credential-application')), 'the application space (IsA, same ID) is missing or of the wrong type');
      const seat = await eventually('the contact\'s seat', async () => {
        const seats = await Rows(rt.MJ, owner, SPACE_MEMBERS, `SpaceID = '${Quote(String(scratch.ApplicationID))}' AND UserID = '${Quote(String(scratch.ContactUserID))}' AND Status = 'Active'`, ['SpaceRoleTypeID', 'Band']);
        return seats[0] ?? null;
      });
      assert(roleCode(String(seat.SpaceRoleTypeID)) === 'client-member', `contact seat role is ${roleCode(String(seat.SpaceRoleTypeID))}, expected client-member`);
      assert(seat.Band === 'Shared', `contact seat band is ${seat.Band}, expected Shared`);
      return `space ${scratch.ApplicationID.slice(0, 8)}, contact seat client-member/Shared`;
    });

    await runCheck('L2', 'submit, assignment and team creation produce a sealed team space', async () => {
      assert(scratch.ApplicationID != null, 'L1 did not create the application');
      const id = scratch.ApplicationID;
      const contact = await rt.link.OpenDevLoginSession(scratchEmail);
      const workspace = async () => /** @type {{ Sections: { Standards: { Code: string; Response: { ResponseID: string; UpdatedAt: string } }[] }[] }} */ (await Op(rt, rt.O.GetApplicationWorkspace, { ApplicationID: id }, contact, 'L2 workspace'));
      for (const section of (await workspace()).Sections) {
        for (const standard of section.Standards) {
          await Op(rt, rt.O.SaveResponse, { ResponseID: standard.Response.ResponseID, ResponseText: `Scratch answer to ${standard.Code}.`, SelfAssessment: 'Met', ExpectedUpdatedAt: standard.Response.UpdatedAt }, contact, 'L2 answer');
        }
      }
      for (const section of (await workspace()).Sections) {
        for (const standard of section.Standards) {
          await Op(rt, rt.O.ConfirmResponse, { ResponseID: standard.Response.ResponseID, ExpectedUpdatedAt: standard.Response.UpdatedAt }, contact, 'L2 confirm');
        }
      }
      await Op(rt, rt.O.SubmitApplication, { ApplicationID: id, Attestation: null }, contact, 'L2 submit');
      await Op(rt, rt.O.AdvanceApplication, { ApplicationID: id, To: 'In Review', ExpectedStatus: 'Submitted' }, staff, 'L2 into review');
      const team = await Op(rt, rt.O.CreateReviewTeam, { ApplicationID: id, Kind: 'Site Visit', Name: `Scratch survey ${hex}` }, staff, 'L2 team');
      scratch.TeamID = String(team.ReviewTeamID);
      await Op(rt, rt.O.AssignReviewer, { ApplicationID: id, ReviewerUserID: reviewer.Provider.CurrentUser.ID, SectionIDs: facilitySections.map((s) => String(s.ID)), DueAt: null, ReviewTeamID: scratch.TeamID, Role: 'Chair' }, staff, 'L2 assign');
      const teamSpace = await eventually('the site visit team space with the reviewer\'s seat', async () => {
        // A team is an IS-A space with its ReviewTeam's ID, nested under the application's review panel.
        const spaces = await Rows(rt.MJ, owner, SPACES, `ID = '${Quote(String(scratch.TeamID))}' AND SpaceTypeID = '${Quote(typeID('site-visit-team'))}'`, ['ID', 'ParentID']);
        if (spaces.length === 0) return null;
        const panels = await Rows(rt.MJ, owner, SPACES, `ID = '${Quote(String(spaces[0].ParentID))}' AND ParentID = '${Quote(id)}' AND SpaceTypeID = '${Quote(typeID('review-panel'))}'`, ['ID']);
        if (panels.length === 0) return null;
        const seats = await Rows(rt.MJ, owner, SPACE_MEMBERS, `SpaceID = '${Quote(String(spaces[0].ID))}' AND UserID = '${Quote(reviewer.Provider.CurrentUser.ID)}' AND Status = 'Active'`, ['Band']);
        return seats.length > 0 ? String(spaces[0].ID) : null;
      });
      scratch.TeamSpaceID = teamSpace;
      const contactSeats = await Rows(rt.MJ, owner, SPACE_MEMBERS, `SpaceID = '${Quote(teamSpace)}' AND UserID = '${Quote(String(scratch.ContactUserID))}' AND Status = 'Active'`, ['ID']);
      assert(contactSeats.length === 0, 'the contact holds a seat in the sealed team space');
      const contactReads = await readOrNothing(contact, SPACES, `ID = '${Quote(teamSpace)}'`, ['ID']);
      assert(contactReads.length === 0, 'the contact reads the sealed team space');
      return `team space ${teamSpace.slice(0, 8)}: reviewer seated, contact neither seated nor reading`;
    });

    // A staff withdrawal, not a decision: a recorded decision is signed and is never deleted (DecisionEntityServer), so a decided
    // scratch application could not be torn down in L4. Withdrawn closes the application's spaces just as Closed does
    // (CollaborationSync); the Decided -> Closed path is covered by the CRD integration bundles.
    await runCheck('L3', 'a staff withdrawal closes the application space and its team space', async () => {
      assert(scratch.ApplicationID != null && scratch.TeamID != null, 'L2 did not form the team');
      const id = scratch.ApplicationID;
      await Op(rt, rt.O.ScheduleSiteVisit, { ApplicationID: id, ReviewTeamID: scratch.TeamID, StartsAt: `${DayOffset(7)}T14:00:00.000Z`, EndsAt: `${DayOffset(7)}T20:00:00.000Z`, Format: 'Virtual', Location: null, Agenda: null }, staff, 'L3 visit');
      await Op(rt, rt.O.WithdrawApplication, { ApplicationID: id, Reason: 'Live suite withdrawal.' }, staff, 'L3 withdraw');
      const closed = await eventually('the application and team spaces closed', async () => {
        const spaces = await Rows(rt.MJ, owner, SPACES, `ID IN ('${Quote(id)}', '${Quote(String(scratch.TeamSpaceID))}')`, ['ID', 'ClosedAt']);
        return spaces.length === 2 && spaces.every((s) => s.ClosedAt != null) ? spaces.length : null;
      });
      return `${closed} spaces closed after a staff withdrawal`;
    });
  } finally {
    await runCheck('L4', 'teardown removes the scratch rows', async () => {
      if (scratch.SubjectID == null) return 'nothing to remove';
      const out = await RunServerStep('teardown', [scratch.SubjectID]);
      const apps = await Rows(rt.MJ, owner, rt.E.Application, `SubjectID = '${Quote(scratch.SubjectID)}'`, ['ID']);
      const subjects = await Rows(rt.MJ, owner, rt.E.Subject, `ID = '${Quote(scratch.SubjectID)}'`, ['ID']);
      const spaces = scratch.ApplicationID == null ? [] : await Rows(rt.MJ, owner, SPACES, `ID = '${Quote(scratch.ApplicationID)}' OR ParentID = '${Quote(scratch.ApplicationID)}'`, ['ID']);
      assert(apps.length === 0 && subjects.length === 0 && spaces.length === 0, `left behind: ${apps.length} applications, ${subjects.length} subjects, ${spaces.length} spaces`);
      return out.trim().split('\n').pop() ?? '';
    });
  }

  // ── R1–R4: what each persona reads of the showcase world ──
  say('\n--- Row-level reads per persona ---');
  const teamNote = await Rows(rt.MJ, owner, SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}' AND Band = 'Team'`, ['ID']);
  const sharedNote = await Rows(rt.MJ, owner, SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}' AND Band = 'Shared'`, ['ID']);
  // The sealed spaces of the showcase application: its review panel and the team spaces nested under that panel.
  const panelRows = await Rows(rt.MJ, owner, SPACES, `ParentID = '${Quote(applicantAppID)}' AND SpaceTypeID = '${Quote(typeID('review-panel'))}'`, ['ID']);
  const panelList = panelRows.map((r) => `'${Quote(String(r.ID))}'`).join(',') || "''";
  const sealedFilter = `(ID IN (${panelList}) OR ParentID IN (${panelList})) AND SpaceTypeID IN (${sealedTypeIDs.map((id) => `'${Quote(id)}'`).join(',')})`;
  const sealedSpaces = await Rows(rt.MJ, owner, SPACES, sealedFilter, ['ID']);
  const teamFilter = `ParentID IN (${panelList}) AND SpaceTypeID IN (${sealedTypeIDs.map((id) => `'${Quote(id)}'`).join(',')})`;

  await runCheck('R1', 'staff read their organization\'s applications and Team-band items', async () => {
    const apps = await Rows(rt.MJ, staff, rt.E.Application, `IsHistorical = 0 AND ${orgSubjects}`, ['ID', 'Status']);
    const statuses = new Set(apps.map((a) => String(a.Status)));
    for (const s of ['Draft', 'Submitted', 'In Review', 'Decided', 'Closed', 'Withdrawn']) assert(statuses.has(s), `staff read no ${s} application`);
    assert(teamNote.length > 0, 'the showcase Team-band note is missing: run pnpm run seed:showcase');
    const notes = await Rows(rt.MJ, staff, SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}'`, ['ID', 'Band']);
    assert(notes.some((n) => n.Band === 'Team'), 'staff do not read the Team-band note');
    return `${apps.length} applications (${[...statuses].join(', ')}); ${notes.length} notes incl. Team band`;
  });

  await runCheck('R2', 'the reviewer reads assigned work and the team space, not the application\'s Team band', async () => {
    const mine = /** @type {{ Assignments: { ApplicationID: string }[] }} */ (await Op(rt, rt.O.GetMyAssignments, {}, reviewer, 'R2'));
    assert(mine.Assignments.some((a) => same(a.ApplicationID, applicantAppID)), 'the reviewer\'s assignments omit the showcase application');
    assert(sealedSpaces.length > 0, 'the showcase application has no team space');
    const teamSpaces = await readOrNothing(reviewer, SPACES, teamFilter, ['ID']);
    assert(teamSpaces.length > 0, 'the reviewer reads none of its team spaces');
    const notes = await readOrNothing(reviewer, SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}' AND Band = 'Team'`, ['ID']);
    assert(notes.length === 0, `the reviewer reads ${notes.length} Team-band notes of the application space`);
    return `${mine.Assignments.length} assignments, ${teamSpaces.length} team spaces, 0 application Team-band notes`;
  });

  await runCheck('R3', 'the applicant reads its own Shared band and no sealed space', async () => {
    const own = await readOrNothing(applicant, rt.E.Application, `ID = '${Quote(applicantAppID)}'`, ['ID']);
    assert(own.length === 1, 'the applicant does not read its own application');
    assert(sharedNote.length > 0, 'the showcase Shared-band note is missing: run pnpm run seed:showcase');
    const notes = await readOrNothing(applicant, SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}'`, ['ID', 'Band']);
    assert(notes.some((n) => n.Band === 'Shared'), 'the applicant does not read the Shared-band note');
    assert(!notes.some((n) => n.Band === 'Team'), 'the applicant reads a Team-band note');
    const sealed = await readOrNothing(applicant, SPACES, sealedFilter, ['ID']);
    assert(sealed.length === 0, `the applicant reads ${sealed.length} sealed spaces`);
    const others = await readOrNothing(applicant, rt.E.Application, `${orgSubjects} AND ID <> '${Quote(applicantAppID)}'`, ['ID']);
    assert(others.length === 0, `the applicant reads ${others.length} other applications`);
    return `own application, ${notes.length} Shared notes, 0 Team notes, 0 sealed spaces`;
  });

  await runCheck('R4', 'the outsider reads nothing', async () => {
    const leaks = [];
    for (const [entityName, filter] of [
      [rt.E.Application, orgSubjects],
      [rt.E.Subject, `AccreditingOrganizationID = '${Quote(orgID)}'`],
      [rt.E.Credential, orgSubjects],
      [rt.E.Program, `AccreditingOrganizationID = '${Quote(orgID)}'`],
      [SPACES, `ID = '${Quote(applicantAppID)}' OR ParentID = '${Quote(applicantAppID)}'`],
      [SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}'`],
    ]) {
      const rows = await readOrNothing(outsider, entityName, filter, ['ID']);
      if (rows.length > 0) leaks.push(`${entityName}: ${rows.length}`);
    }
    const subjects = await rt.CallOperation(rt.C, rt.O.GetMySubjects, {}, outsider);
    const subjectCount = subjects.Success ? (subjects.Output?.Subjects ?? []).length : 0;
    if (subjectCount > 0) leaks.push(`GetMySubjects: ${subjectCount}`);
    assert(leaks.length === 0, `the outsider reads ${leaks.join(', ')}`);
    return '0 rows across applications, subjects, credentials, programs, spaces, notes';
  });

  // ── AI1: the Chief of Staff, as staff ──
  say('\n--- Chief of Staff ---');
  if (skipLlm) {
    say('  skip [AI1] --skip-llm');
  } else {
    await runCheck('AI1', 'the Chief of Staff names seeded applications and mutates nothing', async () => {
      const counts = async () => {
        const out = [];
        for (const [entityName, filter] of [[rt.E.Application, orgSubjects], [rt.E.Decision, orgSubjects], [rt.E.Credential, orgSubjects], [SPACE_NOTES, `SpaceID = '${Quote(applicantAppID)}'`]]) {
          out.push((await Rows(rt.MJ, owner, entityName, filter, ['ID'])).length);
        }
        return out.join('/');
      };
      const before = await counts();
      // Staff reach the Chief of Staff in an Explorer assistant chat, as BizApps Committees' users do: RunAIAgent creates the
      // conversation as the staff member (their own, outside any space) and answers in it with the Credentialing skill.
      const prompt = `Using the Credentialing skill, give me a short briefing on ${SHOWCASE.Organization}: which applications are in review, which were decided, and which credentials expire in the next 60 days. Name the applicants.`;
      const mutation = `mutation RunCoS($agentId: String!, $messages: String!, $sessionId: String!) {
        RunAIAgent(agentId: $agentId, messages: $messages, sessionId: $sessionId) { success errorMessage result }
      }`;
      const data = await graphql(staff.Token, mutation, { agentId: CHIEF_OF_STAFF_AGENT_ID, messages: JSON.stringify([{ role: 'user', content: prompt }]), sessionId: `cred-live-${hex}` });
      const run = /** @type {{ success: boolean; errorMessage?: string | null; result: string } | null | undefined} */ (data.RunAIAgent);
      assert(run != null && run.success, `RunAIAgent failed: ${run?.errorMessage ?? 'no result (MJ returns none for a paused run; see the agent run\'s Message for a runaway-checkpoint pause)'}`);
      /** @type {{ payload?: { message?: string }; message?: string; agentRun?: { Message?: string; FinalStep?: string } }} */
      const parsed = JSON.parse(run.result);
      const answer = String(parsed.payload?.message ?? parsed.message ?? parsed.agentRun?.Message ?? run.result);
      const named = [SHOWCASE.ApplicantSubject, SHOWCASE.DecidedSubject, SHOWCASE.ClosedSubject, SHOWCASE.OralBoardSubject, SHOWCASE.SubmittedSubject, SHOWCASE.DraftSubject, SHOWCASE.WithdrawnSubject, SHOWCASE.ImportedSubject, SHOWCASE.ImportedSubjectTwo]
        .filter((name) => answer.toLowerCase().includes(name.toLowerCase().replace(/^dr\.\s*/, '')));
      assert(named.length >= 2, `the answer names ${named.length} seeded applicants (want >= 2):\n${answer.slice(0, 800)}`);
      const after = await counts();
      assert(before === after, `the run changed showcase rows (applications/decisions/credentials/notes ${before} -> ${after})`);
      return `named ${named.join(', ')}; counts unchanged (${after})`;
    });
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  say(`\n${failed === 0 ? 'PASS' : 'FAIL'} - ${passed} passed, ${failed} failed\n`);
  if (summaryDir) {
    mkdirSync(summaryDir, { recursive: true });
    writeFileSync(path.join(summaryDir, 'integration-live-summary.json'), JSON.stringify({ mjapiUrl: MJAPI_URL, passed, failed, checks: results }, null, 2));
  }
  return failed === 0 ? 0 : 1;
}

main().then(
  (code) => {
    rt.link.CloseSessions();
    process.exit(code);
  },
  (err) => {
    console.error(`[integration-live] FATAL: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
    rt.link.CloseSessions();
    process.exit(1);
  },
);
