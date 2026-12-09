#!/usr/bin/env node
/**
 * Scoped development wipe for Credentialing test data and its Collaboration space subtrees.
 *
 * Refuses to run unless `DB_HOST === 'localhost'` and `--confirm-database` matches `DB_DATABASE`
 * (both provided by `scripts/db/run.sh`).
 *
 * Usage:
 *   scripts/db/run.sh --cwd bizapps-credentialing pnpm run wipe:dev -- --confirm-database "$DB_DATABASE" --dry-run
 *   scripts/db/run.sh --cwd bizapps-credentialing pnpm run wipe:dev -- --confirm-database "$DB_DATABASE"
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BuildDryRunSql, BuildWipeSql } from './wipe-sql.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');

export const CREDENTIALING_SPACE_TYPE_CODES = [
  'credential-application',
  'review-panel',
  'desk-review-team',
  'site-visit-team',
  'oral-board',
];

// Explicit Collaboration child list read from sys.foreign_keys on 2026-12-04.
// Indirect children (`SpaceMemberPin`, `ItemUse`, `ShareNotice`, `SpaceAgentSourceReceipt`)
// are deleted both via their parent row (`via`) and directly by `SpaceID` before parent rows.
export const COLLABORATION_CHILDREN = [
  { table: 'SpaceMemberPin', column: 'GrantID', via: { table: 'SpaceGrant', column: 'SpaceID' } },
  { table: 'SpaceMemberPin', column: 'SpaceID' },
  { table: 'ItemUse', column: 'ItemID', via: { table: 'SpaceItem', column: 'SpaceID' } },
  { table: 'ItemUse', column: 'SpaceID' },
  { table: 'ShareNotice', column: 'ItemID', via: { table: 'SpaceItem', column: 'SpaceID' } },
  { table: 'ShareNotice', column: 'SpaceID' },
  { table: 'SpaceAgentSourceReceipt', column: 'SpaceChatID', via: { table: 'SpaceChat', column: 'SpaceID' } },
  { table: 'SpaceAgentSourceReceipt', column: 'SpaceItemID', via: { table: 'SpaceItem', column: 'SpaceID' } },
  { table: 'SpaceAgentSourceReceipt', column: 'SpaceID' },
  { table: 'SpaceMember', column: 'SpaceID' },
  { table: 'SpaceAnchor', column: 'SpaceID' },
  { table: 'SpaceNote', column: 'SpaceID' },
  { table: 'SpaceGrant', column: 'SpaceID' },
  { table: 'SpaceItem', column: 'SpaceID' },
  { table: 'SpaceChat', column: 'SpaceID' },
];

// Nullable foreign-key cycles broken before deleting Credentialing tables:
// - Application.CycleID <-> Cycle.CredentialID <-> Credential.IssuingApplicationID
// - ReviewRun.{TriggerMessageID,TriggerObservationID} <-> {ReviewMessage,ReviewObservation}.ReviewRunID
export const CREDENTIALING_CYCLE_BREAK_UPDATES = [
  { table: '[__mj_BizAppsCredentialing].[Application]', columns: ['CycleID'] },
  { table: '[__mj_BizAppsCredentialing].[ReviewRun]', columns: ['TriggerMessageID', 'TriggerObservationID'] },
];

// Rows the Credentialing migrations wrote (a release's data, which no reseed writes again), kept by the wipe:
// the five work-queue switch markers V202612090900 … V202612101100 insert into SweepRun (Slot 'SwitchedAt').
// Without its marker a drain-only sweep treats every row as its own (queue/SwitchMarker.ts) and works rows the
// queue also works. Check before adding a migration that inserts into a Credentialing table.
export const CREDENTIALING_MIGRATION_ROWS = [
  { table: '[__mj_BizAppsCredentialing].[SweepRun]', column: 'Slot', values: ['SwitchedAt'] },
];

// Reverse topological order computed from sys.foreign_keys on 2026-12-04 (children before parents).
export const CREDENTIALING_TABLES_IN_DELETE_ORDER = [
  '[__mj_BizAppsCredentialingCaliber].[InterviewInvite]',
  '[__mj_BizAppsCredentialingCaliber].[InterviewStandard]',
  '[__mj_BizAppsCredentialing].[AgreementStatistic]',
  '[__mj_BizAppsCredentialing].[ApplicationCheck]',
  '[__mj_BizAppsCredentialing].[ApplicationClockPause]',
  '[__mj_BizAppsCredentialing].[ApplicationDocument]',
  '[__mj_BizAppsCredentialing].[ApplicationStageChange]',
  '[__mj_BizAppsCredentialing].[ApplicationStandardScope]',
  '[__mj_BizAppsCredentialing].[AssessmentResult]',
  '[__mj_BizAppsCredentialing].[CommitteeObjection]',
  '[__mj_BizAppsCredentialing].[CredentialScope]',
  '[__mj_BizAppsCredentialing].[CredentialStatusChange]',
  '[__mj_BizAppsCredentialing].[DecisionConditionStandard]',
  '[__mj_BizAppsCredentialing].[DecisionScope]',
  '[__mj_BizAppsCredentialing].[EvaluationMatch]',
  '[__mj_BizAppsCredentialing].[MessageRelease]',
  '[__mj_BizAppsCredentialing].[ModeChange]',
  '[__mj_BizAppsCredentialing].[NotificationLog]',
  '[__mj_BizAppsCredentialing].[ObservationReaction]',
  '[__mj_BizAppsCredentialing].[OrganizationMembership]',
  '[__mj_BizAppsCredentialing].[OrganizationReviewer]',
  '[__mj_BizAppsCredentialing].[OrganizationSignatory]',
  '[__mj_BizAppsCredentialing].[OrganizationTemplate]',
  '[__mj_BizAppsCredentialing].[PanelVote]',
  '[__mj_BizAppsCredentialing].[ProgramVersionStage]',
  '[__mj_BizAppsCredentialing].[Recommendation]',
  '[__mj_BizAppsCredentialing].[ResponseCitation]',
  '[__mj_BizAppsCredentialing].[ResponseSource]',
  '[__mj_BizAppsCredentialing].[ReviewAssignmentSection]',
  '[__mj_BizAppsCredentialing].[ReviewRunStandard]',
  '[__mj_BizAppsCredentialing].[SiteVisit]',
  '[__mj_BizAppsCredentialing].[StaffTask]',
  '[__mj_BizAppsCredentialing].[SubjectContact]',
  '[__mj_BizAppsCredentialing].[SweepRun]',
  '[__mj_BizAppsCredentialing].[TeamReportFinding]',
  '[__mj_BizAppsCredentialing].[DecisionCondition]',
  '[__mj_BizAppsCredentialing].[DocumentAttestation]',
  '[__mj_BizAppsCredentialing].[Extraction]',
  '[__mj_BizAppsCredentialing].[HookRun]',
  '[__mj_BizAppsCredentialing].[ReportResponse]',
  '[__mj_BizAppsCredentialing].[ReviewAssignment]',
  '[__mj_BizAppsCredentialing].[ReviewMessage]',
  '[__mj_BizAppsCredentialing].[ReviewObservation]',
  '[__mj_BizAppsCredentialing].[StandardResponse]',
  '[__mj_BizAppsCredentialing].[Cycle]',
  '[__mj_BizAppsCredentialing].[Decision]',
  '[__mj_BizAppsCredentialing].[EvidenceDocument]',
  '[__mj_BizAppsCredentialing].[ProgramVersionHook]',
  '[__mj_BizAppsCredentialing].[ReviewRun]',
  '[__mj_BizAppsCredentialing].[Standard]',
  '[__mj_BizAppsCredentialing].[TeamReport]',
  '[__mj_BizAppsCredentialing].[Credential]',
  '[__mj_BizAppsCredentialing].[DocumentRequirement]',
  '[__mj_BizAppsCredentialing].[EvaluationRun]',
  '[__mj_BizAppsCredentialing].[ProgramOutcome]',
  '[__mj_BizAppsCredentialing].[ReviewTeam]',
  '[__mj_BizAppsCredentialing].[Section]',
  '[__mj_BizAppsCredentialing].[Application]',
  '[__mj_BizAppsCredentialing].[ProgramVersion]',
  '[__mj_BizAppsCredentialing].[Subject]',
  '[__mj_BizAppsCredentialing].[ImportBatch]',
  '[__mj_BizAppsCredentialing].[Program]',
  '[__mj_BizAppsCredentialing].[AccreditingOrganization]',
];

/**
 * Parses CLI flags (`--confirm-database <name>` and `--dry-run`), ignoring pnpm's `--` separator.
 * @param {readonly string[]} argv
 * @returns {{ confirmDatabase: string; dryRun: boolean }}
 */
function parseArgs(argv) {
  let confirmDatabase = '';
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--confirm-database' && argv[i + 1]) {
      confirmDatabase = argv[++i].trim();
    } else if (arg.startsWith('--confirm-database=')) {
      confirmDatabase = arg.slice('--confirm-database='.length).trim();
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }
  return { confirmDatabase, dryRun };
}

/**
 * Loads `mssql` from the repository or `@memberjunction/cli` dependency tree.
 * @returns {Promise<typeof import('mssql')>}
 */
async function loadMssql() {
  const repoRequire = createRequire(path.join(REPO_ROOT, 'package.json'));
  try {
    return repoRequire('mssql');
  } catch {
    const cliRequire = createRequire(repoRequire.resolve('@memberjunction/cli/package.json'));
    return cliRequire('mssql');
  }
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }

  const dbHost = process.env.DB_HOST ?? '';
  const dbDatabase = process.env.DB_DATABASE ?? '';
  const dbPort = Number(process.env.DB_PORT || 1433);
  const dbUsername = process.env.DB_USERNAME ?? '';
  const dbPassword = process.env.DB_PASSWORD ?? '';

  if (dbHost !== 'localhost') {
    console.error(`Refusing to wipe: DB_HOST must be 'localhost' (got '${dbHost || '<unset>'}'). Run via scripts/db/run.sh.`);
    process.exit(2);
  }
  if (!dbDatabase) {
    console.error('Refusing to wipe: DB_DATABASE is not set. Run via scripts/db/run.sh.');
    process.exit(2);
  }
  if (!parsed.confirmDatabase || parsed.confirmDatabase !== dbDatabase) {
    console.error(
      `Refusing to wipe: --confirm-database ('${parsed.confirmDatabase || '<missing>'}') must match DB_DATABASE ('${dbDatabase}').`,
    );
    process.exit(2);
  }
  if (!dbUsername || !dbPassword) {
    console.error('Refusing to wipe: DB_USERNAME or DB_PASSWORD is not set.');
    process.exit(2);
  }

  const sql = await loadMssql();
  const pool = await sql.connect({
    server: dbHost,
    port: dbPort,
    database: dbDatabase,
    user: dbUsername,
    password: dbPassword,
    requestTimeout: 300000,
    options: {
      encrypt: process.env.DB_ENCRYPT === 'true' || process.env.DB_ENCRYPT === '1',
      trustServerCertificate:
        process.env.DB_TRUST_SERVER_CERTIFICATE === '1' || process.env.DB_TRUST_SERVER_CERTIFICATE === 'true',
    },
  });

  try {
    if (parsed.dryRun) {
      const dryRunSql = BuildDryRunSql(
        CREDENTIALING_SPACE_TYPE_CODES,
        CREDENTIALING_TABLES_IN_DELETE_ORDER,
        COLLABORATION_CHILDREN,
        { keepRows: CREDENTIALING_MIGRATION_ROWS },
      );
      const result = await pool.request().query(dryRunSql);
      const targetCount = result.recordsets[0]?.[0]?.TargetSpaceCount ?? 0;
      const sampleIds = (result.recordsets[1] ?? []).map((row) => row.ID);
      const statementCounts = result.recordsets[2] ?? [];

      console.log(`Dry run for ${dbDatabase}@${dbHost} (no rows modified):`);
      console.log(`Target spaces (#TargetSpaces): ${targetCount}`);
      if (sampleIds.length > 0) {
        console.log(`First ${sampleIds.length} target space IDs:`);
        for (const id of sampleIds) {
          console.log(`  ${id}`);
        }
      } else {
        console.log('First 20 target space IDs: (none)');
      }
      console.log('Rows each statement would delete:');
      for (const row of statementCounts) {
        console.log(`  ${String(row.StatementOrder).padStart(2, ' ')}. ${row.StatementLabel}: ${row.RowCount}`);
      }
      return;
    }

    const wipeSql = BuildWipeSql(
      CREDENTIALING_SPACE_TYPE_CODES,
      CREDENTIALING_TABLES_IN_DELETE_ORDER,
      COLLABORATION_CHILDREN,
      { cycleBreakUpdates: CREDENTIALING_CYCLE_BREAK_UPDATES, keepRows: CREDENTIALING_MIGRATION_ROWS },
    );
    await pool.request().query(wipeSql);
    console.log(`Wiped Credentialing test data and target Collaboration spaces on ${dbDatabase}@${dbHost}.`);
  } finally {
    await pool.close();
  }
}

await main();
