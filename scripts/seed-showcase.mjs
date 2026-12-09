#!/usr/bin/env node
/**
 * Credentialing showcase seed (`pnpm run seed:showcase`): a believable credentialing world for the README
 * screenshots, the live integration suite (`pnpm run test:integration:live`) and Chief of Staff demos,
 * laid on top of the integration world (`pnpm run seed:dev`).
 *
 * What it builds, in one accrediting body (`Northfield Accreditation Council`, {@link SHOWCASE}):
 *   1. Four personas: staff, reviewer, applicant and an outsider, all `@example.test`.
 *   2. Two programs: `Northfield Facility Accreditation` (organizations, with a Site Visit stage) and
 *      `Northfield Board Certified Specialist` (people, with an oral board assessment backed by a rubric).
 *   3. Applications in every state: Draft, Submitted, In Review (the applicant persona's, with a Desk
 *      Review team, a Site Visit team and a scheduled site visit), In Review with an Oral Board, Decided
 *      with conditions, Closed and Withdrawn.
 *   4. One imported historical application and two imported credentials that expire within weeks,
 *      through the operator's import command (`import:bundle`).
 *   5. Credentials: the two decided applications' credentials, the two imported ones, and one recorded
 *      external credential.
 *   6. Space notes in the applicant persona's application space: one Team band, one Shared band.
 *
 * How it writes. Every credentialing write is one of the product's own operations, sent over MJAPI's
 * GraphQL as the person who would make it in production (staff, reviewer or applicant, each signed in by
 * MJAPI's dev login), so the application spaces, the sealed team spaces and their seats are made by the
 * server exactly as they are for real users. The setup the product has no screen for (the program trees,
 * the oral board rubric, activation, the personas' accounts) is written as the local dev Owner through the
 * integration world's own builders (`packages/IntegrationTests/dist/world/*`) and typed entity objects.
 * Two steps cannot happen on the day and are taken the way the world and the operator take them:
 *   - the committee's passive window (at least a day) is closed by a server-transport step of this script
 *     (`--server-step close-windows`), the same one direct write the integration world makes
 *     (`review-world.ts`, `closeCommitteeWindow`), through the operation-only writer as the system user;
 *   - the historical import runs the operator command `packages/Server/dist/importing/import-cli.js`.
 * No raw SQL, with one exception in the live suite's scratch teardown (`--server-step teardown`): the audit rows the
 * product refuses to delete for every caller (append-only rows such as stage changes, and signed decisions) are removed
 * by a parameterized DELETE of that one row, only after the product refused it and only for the scratch subject.
 *
 * Idempotent and resumable. Every row belongs to the showcase body, and every free-text field the seed
 * writes carries the marker {@link SHOWCASE_MARK}. Each application is found by its subject's display
 * name and carried forward from wherever it stands, so a run that stopped partway is finished by the next.
 *
 * Preconditions: `pnpm run build:packages`, the integration world loaded (`pnpm run seed:dev`), MJAPI
 * running with dev login enabled at `MJAPI_URL` (default http://localhost:4810), the repository `.env`
 * (database settings for the server step and the import, `CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT` for the
 * import).
 *
 * Usage:
 *   pnpm run seed:showcase
 *   node scripts/seed-showcase.mjs [--url http://localhost:4810] [--summary-dir <dir>]
 *   node scripts/seed-showcase.mjs --help
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');
const ENV_PATH = path.join(REPO_ROOT, '.env');

// ── 0. Names, personas and the marker ────────────────────────────────────────────────────────────────

/** The marker every free-text field this seed writes carries. */
export const SHOWCASE_MARK = 'CRED-SHOWCASE';

/** The showcase personas (dev-login accounts). */
export const PERSONAS = {
  Staff: 'staff.showcase@example.test',
  Reviewer: 'reviewer.showcase@example.test',
  /** The second reviewer: one reviewer holds one active assignment per application (UQ_ReviewAssignment_OneActiveReviewer), so an application's second team is staffed by this one. */
  SecondReviewer: 'reviewer2.showcase@example.test',
  Applicant: 'applicant.showcase@example.test',
  Outsider: 'outsider.showcase@example.test',
};

/** The showcase world's names. */
export const SHOWCASE = {
  Organization: 'Northfield Accreditation Council',
  FacilityProgram: 'Northfield Facility Accreditation',
  BoardProgram: 'Northfield Board Certified Specialist',
  FacilityCommittee: 'Northfield Accreditation Committee',
  BoardCommittee: 'Northfield Certification Board',
  Rubric: 'Northfield Oral Board Rubric',
  VersionLabel: '2026',
  /** The applicant persona's organization; its In Review application has every kind of team the program allows. */
  ApplicantSubject: 'Harborview Community Clinic',
  /** Decided, Accredited with conditions. */
  DecidedSubject: 'Lakeside Surgical Center',
  /** Decided, then closed by staff. */
  ClosedSubject: 'Pinecrest Rehabilitation Center',
  /** Board program, In Review with an oral board. */
  OralBoardSubject: 'Dr. Avery Lindqvist',
  /** Board program, Submitted. */
  SubmittedSubject: 'Dr. Priya Ramanathan',
  /** Board program, Draft. */
  DraftSubject: 'Dr. Mateo Delgado',
  /** Board program, withdrawn by the applicant; holds a recorded external credential. */
  WithdrawnSubject: 'Dr. Hannah Okafor',
  /** Imported history (facility program). */
  ImportedSubject: 'Riverside Ambulatory Center',
  ImportedSubjectTwo: 'Summit Imaging Partners',
};

const HELP = `seed-showcase: the Credentialing showcase world (idempotent).

Usage:
  node scripts/seed-showcase.mjs [--url <MJAPI base URL>] [--summary-dir <dir>]
  node scripts/seed-showcase.mjs --server-step close-windows <applicationID> [...]

Options:
  --url <url>          MJAPI base URL (default: $MJAPI_URL, else http://localhost:4810)
  --summary-dir <dir>  write showcase-seed-summary.json there
  --help               print this text

Preconditions: build:packages, seed:dev, MJAPI running with dev login, the repository .env.`;

// ── Argument parsing and environment ─────────────────────────────────────────────────────────────────

const ARGS = process.argv.slice(2).filter((a) => a !== '--');
/** @param {string} flag @returns {string | null} */
function argValue(flag) {
  const i = ARGS.indexOf(flag);
  return i >= 0 && i + 1 < ARGS.length ? ARGS[i + 1] : null;
}

/** Loads the repository `.env` (never overriding what the environment already holds) and settles MJAPI_URL. */
export function PrepareEnvironment(urlOverride) {
  if (existsSync(ENV_PATH) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(ENV_PATH);
  }
  const url = urlOverride ?? process.env.MJAPI_URL ?? 'http://localhost:4810';
  process.env.MJAPI_URL = url.replace(/\/+$/, '');
  return process.env.MJAPI_URL;
}

/** @param {string} value */
export function Quote(value) {
  return String(value).replace(/'/g, "''");
}

/** @param {number} days @returns {string} a UTC date (YYYY-MM-DD) `days` from today */
export function DayOffset(days) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** @param {number} days @param {number} hourUtc @returns {string} an ISO instant `days` from today at `hourUtc` */
function InstantOffset(days, hourUtc) {
  const d = new Date();
  d.setUTCHours(hourUtc, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

// ── Sessions, reads and operations (the persona helpers of scripts/dev/) ─────────────────────────────

/**
 * @typedef {{ Name: string; Email: string; Token: string; Provider: import('@memberjunction/graphql-dataprovider').GraphQLDataProvider }} PersonaSession
 * @typedef {{ Success: boolean; ResultCode?: string; ErrorMessage?: string; Output?: Record<string, unknown> | null }} OperationResult
 */

/**
 * The shared runtime: MJ core, the credentialing contracts, the session helpers and the world builders.
 * Imported after {@link PrepareEnvironment}, because the session helpers read MJAPI_URL when they load.
 */
export async function LoadRuntime() {
  const link = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts/dev/mint-persona-link.mjs')).href);
  const gate = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts/dev/probe-gate.mjs')).href);
  const MJ = await link.ImportMJ();
  const C = await link.ImportCredentialing();
  const loadWorld = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/IntegrationTests/dist/world/load-world.js')).href);
  const programTree = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/IntegrationTests/dist/world/program-tree.js')).href);
  return { link, MJ, C, O: C.CredentialingOperation, E: C.CredentialingEntity, CallOperation: gate.CallOperation, LoadWorld: loadWorld, ProgramTree: programTree };
}

/**
 * Reads rows as the session's user and throws when the read fails.
 * @param {object} MJ @param {PersonaSession} session @param {string} entityName @param {string} filter @param {string[]} fields
 * @returns {Promise<Record<string, string | number | boolean | null>[]>}
 */
export async function Rows(MJ, session, entityName, filter, fields) {
  const res = await MJ.RunView.FromMetadataProvider(session.Provider).RunView(
    { EntityName: entityName, ExtraFilter: filter, Fields: fields, IgnoreMaxRows: true, ResultType: 'simple' },
    session.Provider.CurrentUser,
  );
  if (!res.Success) throw new Error(`RunView ${entityName} as ${session.Email} failed: ${res.ErrorMessage ?? 'unknown'}`);
  return res.Results ?? [];
}

/**
 * Calls an operation as `session` and throws, naming the step, when it is refused.
 * @param {Awaited<ReturnType<typeof LoadRuntime>>} rt @param {string} key @param {object} input @param {PersonaSession} session @param {string} step
 * @returns {Promise<Record<string, unknown>>}
 */
export async function Op(rt, key, input, session, step) {
  /** @type {OperationResult} */
  const result = await rt.CallOperation(rt.C, key, input, session);
  if (!result.Success) {
    throw new Error(`${step}: ${key} as ${session.Email} was refused: ${result.ResultCode ?? ''} "${result.ErrorMessage ?? ''}"`);
  }
  return result.Output ?? {};
}

/**
 * Saves a typed entity and throws with its complete message when the save fails.
 * @param {import('@memberjunction/core').BaseEntity} entity @param {string} label
 */
async function RequireSave(entity, label) {
  if (!(await entity.Save())) throw new Error(`${label}: ${entity.LatestResult?.CompleteMessage ?? 'save failed'}`);
}

/**
 * A new typed entity object as the session's user.
 * @template {import('@memberjunction/core').BaseEntity} T
 * @param {PersonaSession} session @param {string} entityName @returns {Promise<T>}
 */
async function NewEntity(session, entityName) {
  const entity = await session.Provider.GetEntityObject(entityName, session.Provider.CurrentUser);
  entity.NewRecord();
  return entity;
}

/**
 * The integration-check context the world builders take, for a session.
 * @param {PersonaSession} session
 */
function WorldContext(session) {
  return { User: session.Provider.CurrentUser, Provider: session.Provider, Schema: process.env.MJ_CORE_SCHEMA || '__mj', Storage: undefined };
}

// ── The server-transport step and the operator import (child processes) ──────────────────────────────

/**
 * Runs this script's server-transport step in a child process (`--server-step <name> ...`), so the
 * GraphQL sessions of this process keep servicing their sockets while it runs.
 * @param {string} step @param {string[]} stepArgs @returns {Promise<string>} the step's output
 */
export function RunServerStep(step, stepArgs) {
  return runChild(process.execPath, [SCRIPT_PATH, '--server-step', step, ...stepArgs], `server step ${step}`);
}

/** @param {string} command @param {string[]} args @param {string} label @returns {Promise<string>} */
function runChild(command, args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: REPO_ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    /** @type {Buffer[]} */
    const chunks = [];
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => chunks.push(d));
    const timer = setTimeout(() => child.kill('SIGTERM'), 600_000);
    child.on('close', (status) => {
      clearTimeout(timer);
      const output = Buffer.concat(chunks).toString('utf8');
      if (status === 0) resolve(output);
      else reject(new Error(`${label} exited ${status}:\n${output.slice(-4000)}`));
    });
  });
}

/**
 * The server-transport step, in this (child) process: a standalone MJ provider booted as `import:bundle`
 * boots it, this app's server package loaded, and the named step run through the operation-only writer.
 *   close-windows <applicationID...>  closes each application's committee window a minute ago (Committee only)
 *   teardown <subjectID...>           deletes every credentialing and collaboration row of each scratch subject
 *   publish-rubric <versionID...>     publishes each Draft rubric version (MJ's server subclass computes the hashes)
 * @param {string} step @param {string[]} ids
 */
async function serverStep(step, ids) {
  PrepareEnvironment(null);
  const serverRequire = createRequire(path.join(REPO_ROOT, 'packages/Server/package.json'));
  const importServerDep = (/** @type {string} */ name) => import(pathToFileURL(serverRequire.resolve(name)).href);
  const MJ = await importServerDep('@memberjunction/core');
  const sql = serverRequire('mssql');
  const { setupSQLServerClient, SQLServerProviderConfigData } = await importServerDep('@memberjunction/sqlserver-dataprovider');
  const required = (/** @type {string} */ name) => {
    const value = process.env[name];
    if (value == null || value.trim() === '') throw new Error(`${name} is not set (repository .env)`);
    return value;
  };
  const pool = await new sql.ConnectionPool({
    server: required('DB_HOST'),
    port: Number(process.env.DB_PORT ?? 1433),
    database: required('DB_DATABASE'),
    user: required('DB_USERNAME'),
    password: required('DB_PASSWORD'),
    options: { encrypt: (process.env.DB_ENCRYPT ?? 'false').toLowerCase() === 'true', trustServerCertificate: (process.env.DB_TRUST_SERVER_CERTIFICATE ?? 'true').toLowerCase() === 'true' },
  }).connect();
  try {
    await setupSQLServerClient(new SQLServerProviderConfigData(pool, process.env.MJ_CORE_SCHEMA ?? '__mj'), { mode: 'task' });
    const server = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/Server/dist/index.js')).href);
    server.LoadBizAppsCredentialingServer();
    const { OperationWrite, SystemUser } = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/CoreEntitiesServer/dist/index.js')).href);
    const { CredentialingEntity } = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/Core/dist/index.js')).href);
    const provider = MJ.Metadata.Provider;
    const system = SystemUser.Get('Credentialing showcase seed');
    // MJAPI loads Collaboration's engine at startup; this standalone process loads it here. Its space-change
    // check reads the space role types from that engine to find the system user's owner seat, so an IsA save
    // (an Application's Space leg) is refused while the engine is empty.
    const coreEntitiesServerRequire = createRequire(path.join(REPO_ROOT, 'packages/CoreEntitiesServer/package.json'));
    const { CollaborationEngine } = await import(pathToFileURL(coreEntitiesServerRequire.resolve('@mj-biz-apps/collaboration-core-entities-server')).href);
    await CollaborationEngine.Instance.Config(false, system, provider);
    if (step === 'close-windows') {
      for (const id of ids) {
        await OperationWrite.Run(provider, async (scope) => {
          const app = await provider.GetEntityObject(CredentialingEntity.Application, system);
          if (!(await app.InnerLoad(MJ.CompositeKey.FromID(id)))) throw new Error(`application ${id} did not load`);
          if (app.Status !== 'Committee') throw new Error(`application ${id} is ${app.Status}, not Committee`);
          if (app.CommitteeWindowClosesAt == null || app.CommitteeWindowClosesAt.getTime() > Date.now()) {
            app.CommitteeWindowClosesAt = new Date(Date.now() - 60_000);
            await scope.Save(app);
          }
        });
        console.log(`closed the committee window of ${id}`);
      }
      return;
    }
    if (step === 'teardown') {
      for (const subjectID of ids) {
        console.log(await teardownSubject(MJ, provider, system, OperationWrite, CredentialingEntity, subjectID, pool, sql));
      }
      return;
    }
    if (step === 'publish-rubric') {
      // MJ's server entity subclasses (the Rubric Versions publish logic) reach this package through @memberjunction/server.
      const mjServerRequire = createRequire(serverRequire.resolve('@memberjunction/server'));
      await import(pathToFileURL(mjServerRequire.resolve('@memberjunction/core-entities-server')).href);
      for (const id of ids) {
        const version = await provider.GetEntityObject('MJ: Rubric Versions', system);
        if (!(await version.InnerLoad(MJ.CompositeKey.FromID(id)))) throw new Error(`rubric version ${id} did not load`);
        if (version.Status === 'Draft') {
          version.Status = 'Published';
          if (!(await version.Save())) throw new Error(`publishing rubric version ${id}: ${version.LatestResult?.CompleteMessage ?? 'save failed'}`);
        }
        console.log(`rubric version ${id} is ${version.Status}`);
      }
      return;
    }
    throw new Error(`unknown server step '${step}' (close-windows, teardown, publish-rubric)`);
  } finally {
    await pool.close();
  }
}

/**
 * Deletes a scratch subject and everything of it: every credentialing row carrying its `SubjectID`, its
 * applications' collaboration spaces (and their members, items, notes, anchors, chats), the subject, and
 * its contacts' accounts' credentialing grants. Rows are deleted in passes until a pass deletes nothing,
 * so foreign keys order themselves; each delete is its own operation write as the system user. A row the product
 * refuses because it is an audit record (an append-only row, a signed decision: refused for every caller, the system
 * user included) is removed by a parameterized DELETE of that row by its key, so a scratch subject that was submitted
 * or decided can still be torn down; any other refusal stops the teardown.
 * @returns {Promise<string>} a one-line count
 */
async function teardownSubject(MJ, provider, system, OperationWrite, CredentialingEntity, subjectID, pool, sql) {
  const { APPEND_ONLY_DELETE_REASON } = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/CoreEntitiesServer/dist/index.js')).href);
  const { DecisionRules } = await import(pathToFileURL(path.join(REPO_ROOT, 'packages/Core/dist/index.js')).href);
  const auditRefusals = [String(APPEND_ONLY_DELETE_REASON), String(DecisionRules.CanEdit({ Status: 'Signed' }).Reason)];
  const removeAuditRow = async (/** @type {string} */ entityName, /** @type {string} */ id) => {
    const info = provider.EntityByName(entityName);
    if (info == null) throw new Error(`entity ${entityName} is not in metadata`);
    await new sql.Request(pool).input('id', sql.UniqueIdentifier, id).query(`DELETE FROM [${info.SchemaName}].[${info.BaseTable}] WHERE [ID] = @id`);
  };
  const rv = MJ.RunView.FromMetadataProvider(provider);
  const read = async (/** @type {string} */ entityName, /** @type {string} */ filter) => {
    const res = await rv.RunView({ EntityName: entityName, ExtraFilter: filter, Fields: ['ID'], IgnoreMaxRows: true, ResultType: 'simple' }, system);
    if (!res.Success) throw new Error(`RunView ${entityName}: ${res.ErrorMessage}`);
    return (res.Results ?? []).map((r) => String(r.ID));
  };
  const q = Quote(subjectID);
  const appIDs = await read(CredentialingEntity.Application, `SubjectID = '${q}'`);
  const contactUserRows = await rv.RunView({ EntityName: CredentialingEntity.SubjectContact, ExtraFilter: `SubjectID = '${q}'`, Fields: ['UserID'], IgnoreMaxRows: true, ResultType: 'simple' }, system);
  const contactUserIDs = (contactUserRows.Results ?? []).map((r) => String(r.UserID));
  /** @type {{ Entity: string; ID: string }[]} */
  const targets = [];
  if (appIDs.length > 0) {
    const appList = appIDs.map((id) => `'${Quote(id)}'`).join(',');
    const spaceIDs = await read('MJ_BizApps_Collaboration: Spaces', `ID IN (${appList}) OR ParentID IN (${appList}) OR RootParentID IN (${appList})`);
    if (spaceIDs.length > 0) {
      const spaceList = spaceIDs.map((id) => `'${Quote(id)}'`).join(',');
      for (const child of ['Space Members', 'Space Items', 'Space Notes', 'Space Anchors', 'Space Chats']) {
        const entityName = `MJ_BizApps_Collaboration: ${child}`;
        if (provider.EntityByName(entityName) == null) continue;
        for (const id of await read(entityName, `SpaceID IN (${spaceList})`)) targets.push({ Entity: entityName, ID: id });
      }
      for (const id of spaceIDs) targets.push({ Entity: 'MJ_BizApps_Collaboration: Spaces', ID: id });
    }
  }
  for (const entity of provider.Entities.filter((e) => e.SchemaName === '__mj_BizAppsCredentialing')) {
    if (entity.Name === CredentialingEntity.Subject) continue;
    if (!entity.Fields.some((f) => f.Name === 'SubjectID')) continue;
    for (const id of await read(entity.Name, `SubjectID = '${q}'`)) targets.push({ Entity: entity.Name, ID: id });
  }
  targets.push({ Entity: CredentialingEntity.Subject, ID: subjectID });
  // A scheduled site visit is also a BizApps Tasks meeting, linked to the review team, its space and the visit.
  const linkedIDs = targets
    .filter((t) => t.Entity === CredentialingEntity.ReviewTeam || t.Entity === CredentialingEntity.SiteVisit || t.Entity === 'MJ_BizApps_Collaboration: Spaces')
    .map((t) => `'${Quote(t.ID)}'`);
  if (linkedIDs.length > 0 && provider.EntityByName('MJ_BizApps_Tasks: Meeting Links') != null) {
    const links = await rv.RunView({ EntityName: 'MJ_BizApps_Tasks: Meeting Links', ExtraFilter: `RecordID IN (${linkedIDs.join(',')})`, Fields: ['ID', 'MeetingID'], IgnoreMaxRows: true, ResultType: 'simple' }, system);
    const meetingIDs = [...new Set((links.Results ?? []).map((l) => String(l.MeetingID)))];
    if (meetingIDs.length > 0) {
      const meetingList = meetingIDs.map((id) => `'${Quote(id)}'`).join(',');
      for (const child of ['Meeting Links', 'Meeting Attendees', 'Meeting Agenda Items', 'Meeting Notes']) {
        const entityName = `MJ_BizApps_Tasks: ${child}`;
        if (provider.EntityByName(entityName) == null) continue;
        for (const id of await read(entityName, `MeetingID IN (${meetingList})`)) targets.push({ Entity: entityName, ID: id });
      }
      for (const id of meetingIDs) targets.push({ Entity: 'MJ_BizApps_Tasks: Meetings', ID: id });
    }
  }

  let remaining = targets;
  /** @type {string[]} */
  let lastErrors = [];
  while (remaining.length > 0) {
    /** @type {typeof targets} */
    const next = [];
    lastErrors = [];
    for (const target of remaining) {
      try {
        await OperationWrite.Run(provider, async (scope) => {
          const entity = await provider.GetEntityObject(target.Entity, system);
          if (await entity.InnerLoad(MJ.CompositeKey.FromID(target.ID))) await scope.Delete(entity);
        });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (auditRefusals.some((reason) => message.includes(reason))) {
          try {
            await removeAuditRow(target.Entity, target.ID);
            continue;
          } catch (sqlError) {
            next.push(target);
            lastErrors.push(`${target.Entity} ${target.ID}: ${sqlError instanceof Error ? sqlError.message : String(sqlError)}`);
            continue;
          }
        }
        next.push(target);
        lastErrors.push(`${target.Entity} ${target.ID}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (next.length === remaining.length) {
      throw new Error(`teardown of subject ${subjectID} stopped with ${next.length} rows left:\n${lastErrors.slice(0, 10).join('\n')}`);
    }
    remaining = next;
  }
  // The scratch contacts' accounts: deactivated (the change history keeps them referenced).
  for (const userID of contactUserIDs) {
    const user = await provider.GetEntityObject('MJ: Users', system);
    if (await user.InnerLoad(MJ.CompositeKey.FromID(userID))) {
      user.IsActive = false;
      if (!(await user.Save())) throw new Error(`deactivating scratch user ${userID}: ${user.LatestResult?.CompleteMessage}`);
    }
  }
  return `removed subject ${subjectID}: ${targets.length} rows, ${contactUserIDs.length} contact account(s) deactivated`;
}

// ── 1. Personas and the accrediting body ─────────────────────────────────────────────────────────────

/** Signs in the dev Owner (the issuer of scripts/dev/personas.json): the setup writer. */
async function ownerSession(rt) {
  const owner = rt.link.LoadPersonas().issuer.email;
  return rt.link.OpenDevLoginSession(owner);
}

/**
 * Finds or creates the showcase body (CreateOrganization as the world's credentialing admin, naming the
 * staff persona as its first staff member), and the four persona accounts.
 */
async function ensureOrganization(rt, owner) {
  const ctx = WorldContext(owner);
  // The staff persona's account exists before the body is created (CreateOrganization refuses an unknown email);
  // the operation grants it Credentialing Staff, the Credentialing application and the membership.
  await rt.LoadWorld.EnsureUser(ctx, PERSONAS.Staff, 'Showcase', [], 'Morgan');
  const existing = await Rows(rt.MJ, owner, rt.E.AccreditingOrganization, `Name = '${Quote(SHOWCASE.Organization)}'`, ['ID', 'OrganizationID']);
  if (existing.length > 0) return { ID: String(existing[0].ID), OrganizationID: String(existing[0].OrganizationID) };
  const admin = await rt.link.OpenDevLoginSession('admin@example.test');
  const out = await Op(rt, rt.O.CreateOrganization, { Name: SHOWCASE.Organization, FirstStaffEmail: PERSONAS.Staff }, admin, '1. accrediting body');
  const rows = await Rows(rt.MJ, owner, rt.E.AccreditingOrganization, `ID = '${Quote(String(out.AccreditingOrganizationID))}'`, ['ID', 'OrganizationID']);
  return { ID: String(rows[0].ID), OrganizationID: String(rows[0].OrganizationID) };
}

/** The outsider: holds Credentialing Applicant and the Credentialing application, and is a contact of nothing. */
async function ensureOutsider(rt, owner) {
  await rt.LoadWorld.EnsureUser(WorldContext(owner), PERSONAS.Outsider, 'Showcase', [rt.LoadWorld.APPLICANT_ROLE], 'Outside');
}

/** A reviewer persona, invited by staff into the body's reviewers (once). Returns its user ID. */
async function ensureReviewer(rt, owner, staff, org, email, firstName) {
  const users = await Rows(rt.MJ, owner, 'MJ: Users', `Email = '${Quote(email)}'`, ['ID']);
  if (users.length > 0) {
    const reviewerRows = await Rows(rt.MJ, owner, 'MJ_BizApps_Credentialing: Organization Reviewers', `AccreditingOrganizationID = '${Quote(org.ID)}' AND UserID = '${Quote(String(users[0].ID))}'`, ['ID']);
    if (reviewerRows.length > 0) return String(users[0].ID);
  }
  const out = await Op(rt, rt.O.InviteReviewer, { AccreditingOrganizationID: org.ID, Email: email, FirstName: firstName, LastName: 'Showcase' }, staff, `1. reviewer persona ${email}`);
  return String(out.UserID);
}

// ── 2. Programs ──────────────────────────────────────────────────────────────────────────────────────

/** @returns {import('../packages/IntegrationTests/dist/world/program-tree.js').ProgramTreeSpec} */
function facilitySpec(orgID) {
  return {
    AccreditingOrganizationID: orgID,
    Program: {
      Name: SHOWCASE.FacilityProgram,
      ProgramType: 'Accreditation',
      SubjectType: 'Organization',
      SubjectNoun: 'facility',
      CredentialPrefix: 'NFA',
      Description: `Accreditation of outpatient and surgical facilities, with an on-site survey. ${SHOWCASE_MARK}`,
    },
    Version: { Label: SHOWCASE.VersionLabel, CommitteeID: null },
    Sections: [
      {
        Number: '1',
        Name: 'Governance and Leadership',
        Sequence: 1,
        Standards: [
          { Code: '1.1', Statement: 'The facility has a governing body with a written charter that assigns responsibility for quality and safety.', ResponseType: 'Narrative', Sequence: 1 },
          { Code: '1.2', Statement: 'Leadership reviews quality and patient-safety indicators at least quarterly and records the actions taken.', ResponseType: 'Narrative', Sequence: 2 },
        ],
      },
      {
        Number: '2',
        Name: 'Patient Safety',
        Sequence: 2,
        Standards: [
          { Code: '2.1', Statement: 'The facility runs an infection-prevention program with surveillance, staff training and annual review.', ResponseType: 'Narrative', Sequence: 1 },
          { Code: '2.2', Statement: 'Adverse events are reported, investigated and closed with corrective actions within 30 days.', ResponseType: 'Narrative', Sequence: 2 },
        ],
      },
      {
        Number: '3',
        Name: 'Clinical Staff',
        Sequence: 3,
        Standards: [
          { Code: '3.1', Statement: 'Every licensed practitioner is credentialed and privileged before practicing, and re-appraised every two years.', ResponseType: 'Narrative', Sequence: 1 },
        ],
      },
    ],
    DocumentRequirements: [],
  };
}

/** @returns {import('../packages/IntegrationTests/dist/world/program-tree.js').ProgramTreeSpec} */
function boardSpec(orgID) {
  return {
    AccreditingOrganizationID: orgID,
    Program: {
      Name: SHOWCASE.BoardProgram,
      ProgramType: 'Certification',
      SubjectType: 'Person',
      SubjectNoun: 'specialist',
      CredentialPrefix: 'NBS',
      Description: `Board certification for clinical specialists: eligibility, practice portfolio and an oral examination. ${SHOWCASE_MARK}`,
    },
    Version: { Label: SHOWCASE.VersionLabel, CommitteeID: null },
    Sections: [
      {
        Number: '1',
        Name: 'Eligibility',
        Sequence: 1,
        Standards: [
          { Code: '1.1', Statement: 'The candidate completed an accredited residency and holds an unrestricted license.', ResponseType: 'Narrative', Sequence: 1 },
          { Code: '1.2', Statement: 'The candidate describes three years of supervised specialty practice.', ResponseType: 'Narrative', Sequence: 2 },
        ],
      },
      {
        Number: '2',
        Name: 'Practice Portfolio',
        Sequence: 2,
        Standards: [
          { Code: '2.1', Statement: 'The candidate presents two case reviews that show sound clinical judgement.', ResponseType: 'Narrative', Sequence: 1 },
        ],
      },
    ],
    DocumentRequirements: [],
  };
}

/**
 * Finds or creates a program: CreateProgram as staff (which seeds the program's outcome vocabulary and its
 * first Draft version), then its tree through the world's builder, its committee (CreateCommittee as
 * staff), its stage plan (SaveStagePlan as staff), and activation (as the Owner, as the world activates).
 * @param {(tree: object) => Promise<void>} [beforeActivation]
 */
async function ensureProgram(rt, owner, staff, org, spec, committeeName, stages, beforeActivation) {
  const ctx = WorldContext(owner);
  const found = await Rows(rt.MJ, owner, rt.E.Program, `AccreditingOrganizationID = '${Quote(org.ID)}' AND Name = '${Quote(spec.Program.Name)}'`, ['ID']);
  if (found.length === 0) {
    await Op(rt, rt.O.CreateProgram, {
      AccreditingOrganizationID: org.ID,
      Name: spec.Program.Name,
      ProgramType: spec.Program.ProgramType,
      SubjectType: spec.Program.SubjectType,
      SubjectNoun: spec.Program.SubjectNoun,
      CredentialPrefix: spec.Program.CredentialPrefix,
      Description: spec.Program.Description ?? null,
      FirstVersionLabel: spec.Version.Label,
    }, staff, `2. program ${spec.Program.Name}`);
  }
  const tree = await rt.ProgramTree.EnsureProgramTree(ctx, spec, owner.Provider.CurrentUser);
  if (tree.Version.Status === 'Draft') {
    if (tree.Version.CommitteeID == null) {
      const committees = await Rows(rt.MJ, owner, 'Committees: Committees', `Name = '${Quote(committeeName)}'`, ['ID']);
      let committeeID = committees.length > 0 ? String(committees[0].ID) : null;
      if (committeeID == null) {
        const types = await Rows(rt.MJ, owner, rt.LoadWorld.COMMITTEE_TYPES_ENTITY, `Name = '${Quote(rt.LoadWorld.COMMITTEE_TYPE_NAME)}'`, ['ID']);
        if (types.length !== 1) throw new Error(`expected the committee type ${rt.LoadWorld.COMMITTEE_TYPE_NAME}`);
        const made = await Op(rt, rt.O.CreateCommittee, { ProgramID: tree.Program.ID, Name: committeeName, CommitteeTypeID: String(types[0].ID) }, staff, `2. committee ${committeeName}`);
        committeeID = String(made.CommitteeID);
      }
      tree.Version.CommitteeID = committeeID;
      await RequireSave(tree.Version, `2. committee of ${spec.Program.Name}`);
    }
    await Op(rt, rt.O.SaveStagePlan, { ProgramVersionID: tree.Version.ID, Stages: stages, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: false }, staff, `2. stage plan of ${spec.Program.Name}`);
    await beforeActivation?.(tree);
    // Reload: the stage plan operation saved the version since the tree read it.
    const version = await owner.Provider.GetEntityObject(rt.E.ProgramVersion, owner.Provider.CurrentUser);
    if (!(await version.InnerLoad(rt.MJ.CompositeKey.FromID(tree.Version.ID)))) throw new Error(`2. version of ${spec.Program.Name} did not load`);
    version.RequiresExecutiveApproval = false;
    version.Status = 'Active';
    await RequireSave(version, `2. activating ${spec.Program.Name} ${spec.Version.Label}`);
    tree.Version = version;
  }
  return tree;
}

/**
 * The board program's oral board: a published rubric and a During Review assessment standard backed by it
 * (an Oral Board team needs one). Written as the Owner before activation; found by name on a re-run.
 */
async function ensureOralBoardStandard(rt, owner, tree) {
  const existing = await Rows(rt.MJ, owner, rt.E.Standard, `ProgramVersionID = '${Quote(tree.Version.ID)}' AND Code = '3.1'`, ['ID']);
  if (existing.length > 0) return;
  let rubricID = null;
  const rubrics = await Rows(rt.MJ, owner, 'MJ: Rubrics', `Name = '${Quote(SHOWCASE.Rubric)}'`, ['ID']);
  if (rubrics.length > 0) {
    rubricID = String(rubrics[0].ID);
  } else {
    const scale = await NewEntity(owner, 'MJ: Rubric Scales');
    scale.Name = `${SHOWCASE.Rubric} scale`;
    scale.ScaleType = 'Levels';
    scale.HigherIsBetter = true;
    scale.Status = 'Active';
    await RequireSave(scale, '2. rubric scale');
    for (const [label, value, sequence] of [['Not yet', 0.4, 1], ['Competent', 0.7, 2], ['Distinguished', 0.9, 3]]) {
      const level = await NewEntity(owner, 'MJ: Rubric Scale Levels');
      level.ScaleID = scale.ID;
      level.Label = label;
      level.Value = value;
      level.NormalizedValue = value;
      level.Sequence = sequence;
      await RequireSave(level, `2. rubric level ${label}`);
    }
    const rubric = await NewEntity(owner, 'MJ: Rubrics');
    rubric.Name = SHOWCASE.Rubric;
    rubric.Status = 'Active';
    await RequireSave(rubric, '2. rubric');
    const version = await NewEntity(owner, 'MJ: Rubric Versions');
    version.RubricID = rubric.ID;
    version.NotApplicablePolicy = 'ExcludeAndRedistribute';
    version.ScoreDisplayMin = 0;
    version.ScoreDisplayMax = 1;
    version.Status = 'Draft';
    await RequireSave(version, '2. rubric version');
    for (const [key, name, sequence] of [['case_defense', 'Case defense', 1], ['clinical_reasoning', 'Clinical reasoning', 2]]) {
      const criterion = await NewEntity(owner, 'MJ: Rubric Criteria');
      criterion.RubricVersionID = version.ID;
      criterion.Key = key;
      criterion.Name = name;
      criterion.NodeType = 'Criterion';
      criterion.ScaleID = scale.ID;
      criterion.Weight = 1;
      criterion.Sequence = sequence;
      await RequireSave(criterion, `2. rubric criterion ${name}`);
    }
    // Publishing computes the version numbers and hashes in MJ's server-side Rubric Versions subclass;
    // the client-side validator refuses a non-Draft row without them, so the publish is a server step.
    await RunServerStep('publish-rubric', [String(version.ID)]);
    rubricID = rubric.ID;
  }
  const sections = await Rows(rt.MJ, owner, rt.E.Section, `ProgramVersionID = '${Quote(tree.Version.ID)}' AND Number = '3'`, ['ID']);
  let sectionID = sections.length > 0 ? String(sections[0].ID) : null;
  if (sectionID == null) {
    const section = await NewEntity(owner, rt.E.Section);
    section.ProgramVersionID = tree.Version.ID;
    section.Number = '3';
    section.Name = 'Oral Examination';
    section.Sequence = 3;
    await RequireSave(section, '2. oral examination section');
    sectionID = section.ID;
  }
  const standard = await NewEntity(owner, rt.E.Standard);
  standard.SectionID = sectionID;
  standard.ProgramVersionID = tree.Version.ID;
  standard.Code = '3.1';
  standard.Statement = 'The candidate defends two cases before an oral board of three examiners.';
  standard.ResponseType = 'Assessment';
  standard.AssessmentTiming = 'During Review';
  standard.PassingScore = 0.7;
  standard.RubricID = rubricID;
  standard.Sequence = 1;
  await RequireSave(standard, '2. oral board standard');
}

/** The facility program's conditional outcome (seeded by CreateProgram for an Accreditation program). */
async function outcomeID(rt, owner, programID, code) {
  const rows = await Rows(rt.MJ, owner, rt.E.ProgramOutcome, `ProgramID = '${Quote(programID)}' AND Code = '${Quote(code)}'`, ['ID']);
  if (rows.length !== 1) throw new Error(`program ${programID} has no outcome '${code}'`);
  return String(rows[0].ID);
}

// ── 3. Applications, carried to their target state through the operations ────────────────────────────

/** The statuses in their forward order, for "already past this step". */
const ORDER = ['Draft', 'Submitted', 'Screening', 'In Review', 'Info Requested', 'Site Visit', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed'];
/** @param {string} status @param {string} target */
const reached = (status, target) => ORDER.indexOf(status) >= ORDER.indexOf(target);

/** A contact email for a showcase subject (the applicant persona for its own subject). */
function contactEmailOf(displayName) {
  if (displayName === SHOWCASE.ApplicantSubject) return PERSONAS.Applicant;
  const slug = displayName.toLowerCase().replace(/^dr\.\s*/, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
  return `contact.${slug}.showcase@example.test`;
}

/**
 * Finds the subject's application on the program, or invites it (InviteApplicant as staff), and returns
 * the application's ID, status and subject ID, with a session for its contact.
 */
async function ensureInvited(rt, owner, staff, org, tree, displayName, contact) {
  const subjects = await Rows(rt.MJ, owner, rt.E.Subject, `AccreditingOrganizationID = '${Quote(org.ID)}' AND DisplayName = '${Quote(displayName)}'`, ['ID']);
  let subjectID = subjects.length > 0 ? String(subjects[0].ID) : null;
  let applicationID = null;
  if (subjectID != null) {
    const apps = await Rows(rt.MJ, owner, rt.E.Application, `SubjectID = '${Quote(subjectID)}' AND ProgramVersionID = '${Quote(tree.Version.ID)}' AND IsHistorical = 0`, ['ID']);
    applicationID = apps.length > 0 ? String(apps[0].ID) : null;
  }
  if (applicationID == null) {
    const email = contactEmailOf(displayName);
    const subject = subjectID != null ? { ExistingSubjectID: subjectID } : { DisplayName: displayName, PrimaryEmail: email };
    const out = await Op(rt, rt.O.InviteApplicant, { ProgramVersionID: tree.Version.ID, Subject: subject, Contact: { Email: email, FirstName: contact.FirstName, LastName: contact.LastName } }, staff, `3. invite ${displayName}`);
    applicationID = String(out.ApplicationID);
    subjectID = String(out.SubjectID);
  }
  return { ApplicationID: applicationID, SubjectID: subjectID, Email: contactEmailOf(displayName) };
}

/** @returns {Promise<string>} the application's current status */
async function statusOf(rt, owner, applicationID) {
  const rows = await Rows(rt.MJ, owner, rt.E.Application, `ID = '${Quote(applicationID)}'`, ['Status']);
  return String(rows[0]?.Status ?? '');
}

/**
 * The applicant answers every standard it can answer (Narrative), confirms it and, unless `submit` is
 * false, submits. Answers already confirmed are left alone.
 */
async function answerAndSubmit(rt, applicant, applicationID, answers, submit) {
  const app = { ApplicationID: applicationID };
  const workspace = async () => /** @type {{ Sections: { Standards: { Code: string; ResponseType: string; Response: { ResponseID: string; Status: string; UpdatedAt: string } }[] }[] }} */ (
    await Op(rt, rt.O.GetApplicationWorkspace, app, applicant, '3. workspace')
  );
  for (const section of (await workspace()).Sections) {
    for (const standard of section.Standards) {
      if (standard.ResponseType === 'Assessment' || standard.Response.Status === 'Confirmed') continue;
      const text = answers[standard.Code] ?? `Our response to standard ${standard.Code} is documented in the attached policy set. ${SHOWCASE_MARK}`;
      await Op(rt, rt.O.SaveResponse, { ResponseID: standard.Response.ResponseID, ResponseText: text, SelfAssessment: 'Met', ExpectedUpdatedAt: standard.Response.UpdatedAt }, applicant, `3. answer ${standard.Code}`);
      if (!submit) return;
    }
  }
  for (const section of (await workspace()).Sections) {
    for (const standard of section.Standards) {
      if (standard.ResponseType === 'Assessment' || standard.Response.Status === 'Confirmed') continue;
      await Op(rt, rt.O.ConfirmResponse, { ResponseID: standard.Response.ResponseID, ExpectedUpdatedAt: standard.Response.UpdatedAt }, applicant, `3. confirm ${standard.Code}`);
    }
  }
  await Op(rt, rt.O.SubmitApplication, { ApplicationID: applicationID, Attestation: null }, applicant, '3. submit');
  await waitUntilSubmitted(rt, applicant, applicationID);
}

/** How long the seed waits for MJAPI's dispatcher to finish a submission. */
const SUBMISSION_DISPATCH_TIMEOUT_MS = 120_000;
/** How often the seed rereads the application's status while it waits. */
const SUBMISSION_POLL_INTERVAL_MS = 2_000;

/**
 * Waits until the application has left Draft. SubmitApplication hands the submission to a durable task
 * ("Credentialing dispatch submission") that MJAPI's dispatcher runs after the commit, so the application is still
 * Draft when the operation returns; reading the status at once would make every later step of the carry skip.
 */
async function waitUntilSubmitted(rt, session, applicationID) {
  const deadline = Date.now() + SUBMISSION_DISPATCH_TIMEOUT_MS;
  for (;;) {
    const status = await statusOf(rt, session, applicationID);
    if (status !== 'Draft') return status;
    if (Date.now() > deadline) throw new Error(`application ${applicationID} was still Draft ${SUBMISSION_DISPATCH_TIMEOUT_MS / 1000}s after it was submitted: is MJAPI's task dispatcher running?`);
    await new Promise((resolve) => setTimeout(resolve, SUBMISSION_POLL_INTERVAL_MS));
  }
}

/** Finds the application's team of `kind`, or creates it (CreateReviewTeam as staff). */
async function ensureTeam(rt, owner, staff, applicationID, kind, name) {
  const teams = await Rows(rt.MJ, owner, rt.E.ReviewTeam, `ApplicationID = '${Quote(applicationID)}' AND Kind = '${Quote(kind)}'`, ['ID']);
  if (teams.length > 0) return String(teams[0].ID);
  const out = await Op(rt, rt.O.CreateReviewTeam, { ApplicationID: applicationID, Kind: kind, Name: name }, staff, `3. ${kind} team`);
  return String(out.ReviewTeamID);
}

/** Finds the reviewer's assignment on the team, or assigns it (AssignReviewer as staff). */
async function ensureAssignment(rt, owner, staff, applicationID, reviewerUserID, teamID, role, sectionIDs) {
  const rows = await Rows(rt.MJ, owner, rt.E.ReviewAssignment, `ApplicationID = '${Quote(applicationID)}' AND ReviewerUserID = '${Quote(reviewerUserID)}' AND ReviewTeamID = '${Quote(teamID)}'`, ['ID', 'Status']);
  if (rows.length > 0) return { ID: String(rows[0].ID), Status: String(rows[0].Status) };
  const out = await Op(rt, rt.O.AssignReviewer, { ApplicationID: applicationID, ReviewerUserID: reviewerUserID, SectionIDs: sectionIDs, DueAt: InstantOffset(21, 17), ReviewTeamID: teamID, Role: role }, staff, '3. assign reviewer');
  return { ID: String(out.ReviewAssignmentID), Status: 'Assigned' };
}

/** Finds the team's site visit, or schedules it (ScheduleSiteVisit as staff). */
async function ensureSiteVisit(rt, owner, staff, applicationID, teamID, daysFromNow, location) {
  const rows = await Rows(rt.MJ, owner, rt.E.SiteVisit, `ApplicationID = '${Quote(applicationID)}' AND ReviewTeamID = '${Quote(teamID)}' AND Status <> 'Cancelled'`, ['ID', 'Status']);
  if (rows.length > 0) return { ID: String(rows[0].ID), Status: String(rows[0].Status) };
  const out = await Op(rt, rt.O.ScheduleSiteVisit, {
    ApplicationID: applicationID,
    ReviewTeamID: teamID,
    StartsAt: InstantOffset(daysFromNow, 14),
    EndsAt: InstantOffset(daysFromNow, 21),
    Format: 'On Site',
    Location: location,
    Agenda: `Opening conference; governance and safety walkthrough; clinical staff file review; exit conference. ${SHOWCASE_MARK}`,
  }, staff, '3. schedule site visit');
  return { ID: String(out.SiteVisitID), Status: 'Planned' };
}

/** The reviewer attests no conflict on the assignment (AttestNoConflict as the reviewer); a repeat is accepted. */
async function attestNoConflict(rt, reviewer, assignment) {
  const attested = await rt.CallOperation(rt.C, rt.O.AttestNoConflict, { ReviewAssignmentID: assignment.ID }, reviewer);
  if (!attested.Success && !/already/i.test(attested.ErrorMessage ?? '')) {
    throw new Error(`3. attest no conflict: ${attested.ErrorMessage ?? ''}`);
  }
}

/** The reviewer attests no conflict and completes the assignment, unless it is complete already. */
async function completeAssignment(rt, reviewer, assignment) {
  if (assignment.Status === 'Complete') return;
  await attestNoConflict(rt, reviewer, assignment);
  await Op(rt, rt.O.CompleteAssignment, { ReviewAssignmentID: assignment.ID }, reviewer, '3. complete assignment');
}

/**
 * Carries a facility application from Draft to Decided (and to Closed when `close`), as production does:
 * applicant answers and submits; staff moves it into review, forms the Site Visit team and assigns the
 * reviewer; the reviewer completes; the visit is held and recorded; the committee window passes (the
 * server step); staff drafts the decision with its outcome, conditions and letter and records it.
 */
async function carryFacilityToDecision(rt, ctx, displayName, contact, outcomeCode, conditions, close) {
  const { owner, staff, reviewer, reviewerUserID, org, facility } = ctx;
  const app = await ensureInvited(rt, owner, staff, org, facility, displayName, contact);
  const id = app.ApplicationID;
  let status = await statusOf(rt, owner, id);
  if (status === 'Draft') {
    const applicant = await rt.link.OpenDevLoginSession(app.Email);
    await answerAndSubmit(rt, applicant, id, {}, true);
    status = await statusOf(rt, owner, id);
  }
  if (status === 'Submitted') {
    await Op(rt, rt.O.AdvanceApplication, { ApplicationID: id, To: 'In Review', ExpectedStatus: 'Submitted', Note: `Moved into review. ${SHOWCASE_MARK}` }, staff, `3. ${displayName} into review`);
    status = 'In Review';
  }
  if (status === 'In Review') {
    const teamID = await ensureTeam(rt, owner, staff, id, 'Site Visit', `${displayName} survey team`);
    const assignment = await ensureAssignment(rt, owner, staff, id, reviewerUserID, teamID, 'Chair', facility.Sections.map((s) => s.Section.ID));
    await ensureSiteVisit(rt, owner, staff, id, teamID, -6, `${displayName}, main campus`);
    await completeAssignment(rt, reviewer, assignment);
    await Op(rt, rt.O.AdvanceApplication, { ApplicationID: id, To: 'Site Visit', ExpectedStatus: 'In Review' }, staff, `3. ${displayName} to site visit`);
    status = 'Site Visit';
  }
  if (status === 'Site Visit') {
    const visits = await Rows(rt.MJ, owner, rt.E.SiteVisit, `ApplicationID = '${Quote(id)}' AND Status <> 'Cancelled'`, ['ID', 'Status']);
    for (const visit of visits) {
      if (visit.Status !== 'Completed') await Op(rt, rt.O.CompleteSiteVisit, { SiteVisitID: String(visit.ID) }, staff, `3. ${displayName} visit completed`);
    }
    await Op(rt, rt.O.AdvanceApplication, { ApplicationID: id, To: 'Committee', ExpectedStatus: 'Site Visit' }, staff, `3. ${displayName} to committee`);
    status = 'Committee';
  }
  if (status === 'Committee') {
    await RunServerStep('close-windows', [id]);
    const outcome = await outcomeID(rt, owner, facility.Program.ID, outcomeCode);
    const effective = DayOffset(-2);
    const drafted = await Op(rt, rt.O.SaveDecision, { ApplicationID: id, ProgramOutcomeID: outcome, Conditions: conditions.length > 0 ? conditions.map((c) => c.Body).join(' ') : null, EffectiveDate: effective, LetterText: null }, staff, `3. ${displayName} decision`);
    const decisionID = String(drafted.DecisionID);
    if (conditions.length > 0) {
      await Op(rt, rt.O.SaveConditions, { DecisionID: decisionID, Conditions: conditions.map((c) => ({ ID: null, Body: c.Body, DueOn: c.DueOn, StandardLineageKeys: [] })) }, staff, `3. ${displayName} conditions`);
    }
    const letter = await Op(rt, rt.O.ComposeLetter, { DecisionID: decisionID }, staff, `3. ${displayName} letter`);
    await Op(rt, rt.O.SaveDecision, { ApplicationID: id, ProgramOutcomeID: outcome, Conditions: conditions.length > 0 ? conditions.map((c) => c.Body).join(' ') : null, EffectiveDate: effective, LetterText: String(letter.LetterText) }, staff, `3. ${displayName} letter saved`);
    await Op(rt, rt.O.RecordDecision, { DecisionID: decisionID }, staff, `3. ${displayName} decision recorded`);
    status = 'Decided';
  }
  if (close && status === 'Decided') {
    await Op(rt, rt.O.CloseApplication, { ApplicationID: id, Note: `File closed after the decision was issued. ${SHOWCASE_MARK}` }, staff, `3. ${displayName} closed`);
    status = 'Closed';
  }
  const target = close ? 'Closed' : 'Decided';
  if (status !== target) throw new Error(`${displayName} ended at ${status}, not ${target}`);
  return { ...app, Status: status };
}

/** A board application carried to Draft (partly answered), Submitted, Withdrawn or In Review with an oral board. */
async function carryBoardApplication(rt, ctx, displayName, contact, target) {
  const { owner, staff, reviewerUserID, secondReviewerUserID, org, board } = ctx;
  const app = await ensureInvited(rt, owner, staff, org, board, displayName, contact);
  const id = app.ApplicationID;
  let status = await statusOf(rt, owner, id);
  const applicant = await rt.link.OpenDevLoginSession(app.Email);
  if (status === 'Draft' && target === 'Draft') {
    await answerAndSubmit(rt, applicant, id, { '1.1': `Residency completed at a regional teaching hospital; license unrestricted in two states. ${SHOWCASE_MARK}` }, false);
    return { ...app, Status: status };
  }
  if (status === 'Draft') {
    await answerAndSubmit(rt, applicant, id, {}, true);
    status = 'Submitted';
  }
  if (target === 'Withdrawn' && status !== 'Withdrawn') {
    await Op(rt, rt.O.WithdrawApplication, { ApplicationID: id, Reason: `Relocating abroad this year; will reapply next cycle. ${SHOWCASE_MARK}` }, applicant, `3. ${displayName} withdrawn`);
    status = 'Withdrawn';
  }
  if (target === 'In Review') {
    if (status === 'Submitted') {
      await Op(rt, rt.O.AdvanceApplication, { ApplicationID: id, To: 'In Review', ExpectedStatus: 'Submitted' }, staff, `3. ${displayName} into review`);
      status = 'In Review';
    }
    const deskID = await ensureTeam(rt, owner, staff, id, 'Desk Review', `${displayName} portfolio review`);
    await ensureAssignment(rt, owner, staff, id, reviewerUserID, deskID, 'Chair', board.Sections.slice(0, 2).map((s) => s.Section.ID));
    const oralID = await ensureTeam(rt, owner, staff, id, 'Oral Board', `${displayName} oral board`);
    await ensureAssignment(rt, owner, staff, id, secondReviewerUserID, oralID, 'Member', board.Sections.slice(2).map((s) => s.Section.ID));
  }
  return { ...app, Status: status };
}

/**
 * The applicant persona's facility application: In Review, with a Desk Review team (reviewer chairs and has
 * attested no conflict), a
 * Site Visit team (reviewer chairs) and a site visit scheduled ten days out; plus one Team-band and one
 * Shared-band note in its application space, written by staff.
 */
async function carryApplicantPersonaApplication(rt, ctx) {
  const { owner, staff, reviewer, reviewerUserID, secondReviewerUserID, org, facility } = ctx;
  const app = await ensureInvited(rt, owner, staff, org, facility, SHOWCASE.ApplicantSubject, { FirstName: 'Riley', LastName: 'Showcase' });
  const id = app.ApplicationID;
  let status = await statusOf(rt, owner, id);
  if (status === 'Draft') {
    const applicant = await rt.link.OpenDevLoginSession(PERSONAS.Applicant);
    await answerAndSubmit(rt, applicant, id, {
      '1.1': `Our board of directors adopted a quality and safety charter in 2024; the medical director reports to it monthly. ${SHOWCASE_MARK}`,
      '2.1': `Infection prevention is led by a certified nurse; hand-hygiene audits run weekly and results are posted in each unit. ${SHOWCASE_MARK}`,
    }, true);
    status = 'Submitted';
  }
  if (status === 'Submitted') {
    await Op(rt, rt.O.AdvanceApplication, { ApplicationID: id, To: 'In Review', ExpectedStatus: 'Submitted', Note: `Complete file; moved into review. ${SHOWCASE_MARK}` }, staff, '3. applicant persona into review');
    status = 'In Review';
  }
  const sectionIDs = facility.Sections.map((s) => s.Section.ID);
  const deskID = await ensureTeam(rt, owner, staff, id, 'Desk Review', 'Harborview desk review');
  const deskAssignment = await ensureAssignment(rt, owner, staff, id, reviewerUserID, deskID, 'Chair', sectionIDs.slice(0, 2));
  // The reviewer has begun the desk review: the conflict attestation is behind them, the assignment still open.
  await attestNoConflict(rt, reviewer, deskAssignment);
  const siteID = await ensureTeam(rt, owner, staff, id, 'Site Visit', 'Harborview survey team');
  await ensureAssignment(rt, owner, staff, id, secondReviewerUserID, siteID, 'Chair', sectionIDs);
  await ensureSiteVisit(rt, owner, staff, id, siteID, 10, 'Harborview Community Clinic, 400 Harbor Road');
  await ensureNotes(rt, owner, staff, id);
  return { ...app, Status: status };
}

/** One Team-band and one Shared-band space note in the application space (written by staff, once). */
async function ensureNotes(rt, owner, staff, applicationID) {
  const notes = [
    { Title: 'Survey team briefing', Band: 'Team', Body: `Internal: the 2025 infection-control finding is the focus of the survey. Confirm the corrective-action log before the visit. ${SHOWCASE_MARK}` },
    { Title: 'What to expect on survey day', Band: 'Shared', Body: `The survey team arrives at 9:00 and needs a room for document review, a walkthrough guide and the medical staff files. ${SHOWCASE_MARK}` },
  ];
  for (const note of notes) {
    const rows = await Rows(rt.MJ, owner, 'MJ_BizApps_Collaboration: Space Notes', `SpaceID = '${Quote(applicationID)}' AND Title = '${Quote(note.Title)}'`, ['ID']);
    if (rows.length > 0) continue;
    const row = await NewEntity(staff, 'MJ_BizApps_Collaboration: Space Notes');
    row.SpaceID = applicationID;
    row.Title = note.Title;
    row.Body = note.Body;
    row.Band = note.Band;
    row.Visibility = 'Space';
    row.AuthorUserID = staff.Provider.CurrentUser.ID;
    await RequireSave(row, `6. space note ${note.Title}`);
  }
}

// ── 4. The imported history (the operator command) ───────────────────────────────────────────────────

/** Writes the showcase import bundle and runs `import:bundle` (a re-run reports it already imported). */
async function importHistory(rt, owner, facility) {
  const subjects = await Rows(rt.MJ, owner, rt.E.Subject, `DisplayName = '${Quote(SHOWCASE.ImportedSubject)}'`, ['ID']);
  if (subjects.length > 0) return 'already imported';
  const lineage = Object.fromEntries(facility.Sections.flatMap((s) => s.Standards).map((st) => [st.Code, st.LineageKey]));
  const bundle = {
    formatVersion: '1',
    organization: SHOWCASE.Organization,
    program: SHOWCASE.FacilityProgram,
    subjects: [
      { key: 'showcase-riverside', displayName: SHOWCASE.ImportedSubject, subjectType: 'Organization', primaryEmail: null },
      { key: 'showcase-summit', displayName: SHOWCASE.ImportedSubjectTwo, subjectType: 'Organization', primaryEmail: null },
    ],
    applications: [
      {
        key: 'showcase-riverside-2023',
        subjectKey: 'showcase-riverside',
        versionLabel: SHOWCASE.VersionLabel,
        submittedOn: '2023-02-14',
        decidedOn: '2023-05-30',
        outcome: 'Approved',
        responses: [
          { lineageKey: lineage['1.1'], text: `Governing board charter adopted 2019, reviewed annually. ${SHOWCASE_MARK}`, selfAssessment: 'Met' },
          { lineageKey: lineage['2.1'], text: `Infection-prevention plan with monthly surveillance reports. ${SHOWCASE_MARK}`, selfAssessment: 'Met' },
          { lineageKey: lineage['2.2'], text: `Adverse events tracked in a paper log; moving to electronic reporting. ${SHOWCASE_MARK}`, selfAssessment: 'Partially Met' },
        ],
        commentary: [
          { lineageKey: lineage['2.2'], author: 'Former surveyor', writtenOn: '2023-04-18', text: `Paper log complete, but two events closed after 45 days. ${SHOWCASE_MARK}`, type: 'Finding' },
          { lineageKey: null, author: 'Former surveyor', writtenOn: '2023-04-18', text: `Strong leadership engagement throughout the survey. ${SHOWCASE_MARK}`, type: 'Comment' },
        ],
        documents: [],
      },
    ],
    credentials: [
      { key: 'showcase-riverside-cred', subjectKey: 'showcase-riverside', applicationKey: 'showcase-riverside-2023', credentialNumber: 'NFA-2026-90001', versionLabel: SHOWCASE.VersionLabel, issuedOn: DayOffset(-3 * 365 + 18), expiresOn: DayOffset(18), status: 'Active' },
      { key: 'showcase-summit-cred', subjectKey: 'showcase-summit', applicationKey: null, credentialNumber: 'NFA-2026-90002', versionLabel: SHOWCASE.VersionLabel, issuedOn: DayOffset(-3 * 365 + 41), expiresOn: DayOffset(41), status: 'Active' },
    ],
  };
  const folder = mkdtempSync(path.join(tmpdir(), 'cred-showcase-import-'));
  writeFileSync(path.join(folder, 'bundle.json'), JSON.stringify(bundle, null, 2));
  const by = rt.link.LoadPersonas().issuer.email;
  return runChild(process.execPath, [path.join(REPO_ROOT, 'packages/Server/dist/importing/import-cli.js'), folder, '--organization', SHOWCASE.Organization, '--by', by], 'import:bundle');
}

// ── 5. A recorded external credential ────────────────────────────────────────────────────────────────

async function ensureExternalCredential(rt, owner, staff, board, subjectID) {
  const rows = await Rows(rt.MJ, owner, rt.E.Credential, `SubjectID = '${Quote(subjectID)}' AND ProgramID = '${Quote(board.Program.ID)}'`, ['ID']);
  if (rows.length > 0) return;
  await Op(rt, rt.O.RecordExternalCredential, {
    SubjectID: subjectID,
    ProgramID: board.Program.ID,
    IssuerName: 'Regional Specialty Board',
    Reference: `RSB-44817 ${SHOWCASE_MARK}`,
    IssuedOn: DayOffset(-3 * 365 + 60),
    ExpiresOn: DayOffset(60),
  }, staff, '5. external credential');
}

// ── main ─────────────────────────────────────────────────────────────────────────────────────────────

async function main() {
  const url = PrepareEnvironment(argValue('--url'));
  const summaryDir = argValue('--summary-dir');
  console.log(`\n=== Credentialing showcase seed (${url}) ===\n`);
  const rt = await LoadRuntime();
  rt.link.RouteConsoleToStderr();
  const say = (/** @type {string} */ line) => process.stdout.write(`${line}\n`);
  try {
    // 1. Personas and the body
    const owner = await ownerSession(rt);
    const org = await ensureOrganization(rt, owner);
    await ensureOutsider(rt, owner);
    const staff = await rt.link.OpenDevLoginSession(PERSONAS.Staff);
    const reviewerUserID = await ensureReviewer(rt, owner, staff, org, PERSONAS.Reviewer, 'Jordan');
    const secondReviewerUserID = await ensureReviewer(rt, owner, staff, org, PERSONAS.SecondReviewer, 'Avery');
    const reviewer = await rt.link.OpenDevLoginSession(PERSONAS.Reviewer);
    say(`  ok  1. personas and ${SHOWCASE.Organization}`);

    // 2. Programs
    const facility = await ensureProgram(rt, owner, staff, org, facilitySpec(org.ID), SHOWCASE.FacilityCommittee, [{ StageCode: 'Site Visit', WindowDays: null }]);
    const board = await ensureProgram(rt, owner, staff, org, boardSpec(org.ID), SHOWCASE.BoardCommittee, [], (tree) => ensureOralBoardStandard(rt, owner, tree));
    // The board tree gained its oral examination section after the builder read it.
    const boardTree = await rt.ProgramTree.EnsureProgramTree(WorldContext(owner), boardSpec(org.ID), owner.Provider.CurrentUser);
    const oralSections = await Rows(rt.MJ, owner, rt.E.Section, `ProgramVersionID = '${Quote(board.Version.ID)}' AND Number = '3'`, ['ID']);
    const boardSections = [...boardTree.Sections.map((s) => ({ Section: { ID: s.Section.ID } })), ...oralSections.map((s) => ({ Section: { ID: String(s.ID) } }))];
    say(`  ok  2. programs ${SHOWCASE.FacilityProgram}, ${SHOWCASE.BoardProgram}`);

    const ctx = { owner, staff, reviewer, reviewerUserID, secondReviewerUserID, org, facility, board: { ...board, Sections: boardSections } };
    // 3. Applications in every state
    /** @type {Record<string, { ApplicationID: string; SubjectID: string; Status: string }>} */
    const apps = {};
    apps.InReview = await carryApplicantPersonaApplication(rt, ctx);
    apps.Decided = await carryFacilityToDecision(rt, ctx, SHOWCASE.DecidedSubject, { FirstName: 'Elena', LastName: 'Marsh' }, 'accredited-with-conditions', [
      { Body: `Submit the revised adverse-event policy with 30-day closure targets. ${SHOWCASE_MARK}`, DueOn: DayOffset(60) },
      { Body: `Provide two quarters of hand-hygiene audit results. ${SHOWCASE_MARK}`, DueOn: DayOffset(120) },
    ], false);
    apps.Closed = await carryFacilityToDecision(rt, ctx, SHOWCASE.ClosedSubject, { FirstName: 'Grant', LastName: 'Holloway' }, 'accredited', [], true);
    apps.OralBoard = await carryBoardApplication(rt, ctx, SHOWCASE.OralBoardSubject, { FirstName: 'Avery', LastName: 'Lindqvist' }, 'In Review');
    apps.Submitted = await carryBoardApplication(rt, ctx, SHOWCASE.SubmittedSubject, { FirstName: 'Priya', LastName: 'Ramanathan' }, 'Submitted');
    apps.Draft = await carryBoardApplication(rt, ctx, SHOWCASE.DraftSubject, { FirstName: 'Mateo', LastName: 'Delgado' }, 'Draft');
    apps.Withdrawn = await carryBoardApplication(rt, ctx, SHOWCASE.WithdrawnSubject, { FirstName: 'Hannah', LastName: 'Okafor' }, 'Withdrawn');
    for (const [label, app] of Object.entries(apps)) say(`  ok  3. ${label.padEnd(10)} ${app.Status.padEnd(10)} ${app.ApplicationID}`);

    // 4. Imported history
    const imported = await importHistory(rt, owner, facility);
    say(`  ok  4. imported history: ${imported.trim().split('\n')[0]}`);

    // 5. Credentials
    await ensureExternalCredential(rt, owner, staff, board, apps.Withdrawn.SubjectID);
    const credentials = await Rows(rt.MJ, owner, rt.E.Credential, `SubjectID IN (SELECT ID FROM [__mj_BizAppsCredentialing].[vwSubjects] WHERE AccreditingOrganizationID = '${Quote(org.ID)}')`, ['CredentialNumber', 'ExpiresOn', 'Status']);
    say(`  ok  5. credentials: ${credentials.map((c) => `${c.CredentialNumber} (expires ${String(c.ExpiresOn).slice(0, 10)})`).join(', ')}`);
    say(`  ok  6. space notes in ${SHOWCASE.ApplicantSubject}'s application space`);

    if (summaryDir) {
      mkdirSync(summaryDir, { recursive: true });
      writeFileSync(path.join(summaryDir, 'showcase-seed-summary.json'), JSON.stringify({ mjapiUrl: url, organizationID: org.ID, programs: { facility: facility.Program.ID, board: board.Program.ID }, applications: apps, credentials, personas: PERSONAS }, null, 2));
    }
    say('\nPASS - showcase world is in place.\n');
  } finally {
    rt.link.CloseSessions();
  }
}

/** True when this file is the process's entry point (the live suite imports it for its names and steps). */
function isEntryPoint() {
  return process.argv[1] != null && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
}

if (isEntryPoint()) {
  if (ARGS.includes('--help') || ARGS.includes('-h')) {
    console.log(HELP);
    process.exit(0);
  }
  const stepIndex = ARGS.indexOf('--server-step');
  const run = stepIndex >= 0 ? serverStep(ARGS[stepIndex + 1] ?? '', ARGS.slice(stepIndex + 2)) : main();
  run.then(
    () => process.exit(0),
    (err) => {
      console.error(`\n[seed:showcase] FAILED: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      process.exit(1);
    },
  );
}
