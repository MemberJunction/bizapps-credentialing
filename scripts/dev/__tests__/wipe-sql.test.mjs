import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BuildDryRunSql, BuildWipeSql } from '../wipe-sql.mjs';

const SAMPLE_TYPES = [
  'credential-application',
  'review-panel',
  'desk-review-team',
  'site-visit-team',
  'oral-board',
];

const SAMPLE_CRED_TABLES = [
  '[__mj_BizAppsCredentialing].[ReviewAssignment]',
  '[__mj_BizAppsCredentialing].[ReviewTeam]',
  '[__mj_BizAppsCredentialing].[Application]',
  '[__mj_BizAppsCredentialing].[Subject]',
];

const SAMPLE_COLLAB_CHILDREN = [
  { table: 'SpaceMemberPin', column: 'GrantID', via: { table: 'SpaceGrant', column: 'SpaceID' } },
  { table: 'ItemUse', column: 'ItemID', via: { table: 'SpaceItem', column: 'SpaceID' } },
  { table: 'SpaceAgentSourceReceipt', column: 'SpaceChatID', via: { table: 'SpaceChat', column: 'SpaceID' } },
  { table: 'SpaceMember', column: 'SpaceID' },
  { table: 'SpaceAnchor', column: 'SpaceID' },
  { table: 'SpaceGrant', column: 'SpaceID' },
  { table: 'SpaceItem', column: 'SpaceID' },
  { table: 'SpaceChat', column: 'SpaceID' },
  { table: 'SpaceNote', column: 'SpaceID' },
  { table: 'ShareNotice', column: 'SpaceID' },
];

describe('BuildWipeSql', () => {
  it('deletes collaboration children only through #TargetSpaces', () => {
    const sql = BuildWipeSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN);
    const lines = sql
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('DELETE FROM [__mj_BizAppsCollaboration].'));

    // Every Collaboration child plus Space itself must be scoped to #TargetSpaces.
    assert.equal(lines.length, SAMPLE_COLLAB_CHILDREN.length + 1);
    for (const line of lines) {
      assert.match(
        line,
        /WHERE\s+\[[^\]]+\]\s+IN\s*\(\s*SELECT\s+ID\s+FROM\s+#TargetSpaces|WHERE\s+\[[^\]]+\]\s+IN\s*\(\s*SELECT\s+\[ID\]\s+FROM\s+\[__mj_BizAppsCollaboration\]\.\[[^\]]+\]\s+WHERE\s+\[[^\]]+\]\s+IN\s*\(\s*SELECT\s+ID\s+FROM\s+#TargetSpaces\s*\)\s*\)/i,
        `Collaboration DELETE must be scoped through #TargetSpaces: ${line}`,
      );
    }
  });

  it('deletes credentialing tables in the order given', () => {
    const sql = BuildWipeSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN);
    const positions = SAMPLE_CRED_TABLES.map((table) => {
      const idx = sql.indexOf(`DELETE FROM ${table};`);
      assert.notEqual(idx, -1, `Missing DELETE for ${table}`);
      return idx;
    });

    for (let i = 1; i < positions.length; i++) {
      assert.ok(
        positions[i - 1] < positions[i],
        `Expected ${SAMPLE_CRED_TABLES[i - 1]} before ${SAMPLE_CRED_TABLES[i]}`,
      );
    }
  });

  it('credentialing tables are deleted before the target spaces', () => {
    const sql = BuildWipeSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN);
    const lastCredDelete = sql.indexOf(`DELETE FROM ${SAMPLE_CRED_TABLES.at(-1)};`);
    const nullParent = sql.indexOf('UPDATE [__mj_BizAppsCollaboration].[Space]');
    const spaceDelete = sql.indexOf('DELETE FROM [__mj_BizAppsCollaboration].[Space]');

    assert.notEqual(lastCredDelete, -1);
    assert.notEqual(nullParent, -1);
    assert.notEqual(spaceDelete, -1);
    assert.ok(lastCredDelete < nullParent, 'Credentialing tables must be deleted before nulling Space.ParentID');
    assert.ok(nullParent < spaceDelete, 'Space.ParentID must be nulled before deleting Space');
  });

  it('wraps everything in one transaction with XACT_ABORT', () => {
    const sql = BuildWipeSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN);
    const xactIdx = sql.indexOf('SET XACT_ABORT ON;');
    const beginIdx = sql.indexOf('BEGIN TRAN;');
    const commitIdx = sql.indexOf('COMMIT TRAN;');

    assert.notEqual(xactIdx, -1);
    assert.notEqual(beginIdx, -1);
    assert.notEqual(commitIdx, -1);
    assert.ok(xactIdx < beginIdx);
    assert.ok(beginIdx < commitIdx);
    assert.equal(sql.indexOf('BEGIN TRAN;', beginIdx + 1), -1, 'Should be a single transaction');
    assert.equal(sql.indexOf('COMMIT TRAN;', commitIdx + 1), -1, 'Should be a single transaction');
    assert.doesNotMatch(sql, /^\s*GO\s*$/im, 'Should be a single T-SQL batch without GO');
  });

  it('builds no statements for an empty type list except the transaction frame', () => {
    const sql = BuildWipeSql([], SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN);
    assert.match(sql, /SET XACT_ABORT ON;/);
    assert.match(sql, /BEGIN TRAN;/);
    assert.match(sql, /COMMIT TRAN;/);
    assert.doesNotMatch(sql, /DELETE\s+FROM/i);
    assert.doesNotMatch(sql, /UPDATE\s+/i);
    assert.doesNotMatch(sql, /#TargetSpaces/);
  });

  it('supports optional cycle-breaking null updates before credentialing deletes', () => {
    const sql = BuildWipeSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN, {
      cycleBreakUpdates: [
        { table: '[__mj_BizAppsCredentialing].[Application]', columns: ['CycleID'] },
      ],
    });
    const updateIdx = sql.indexOf('UPDATE [__mj_BizAppsCredentialing].[Application] SET [CycleID] = NULL');
    const firstCredDeleteIdx = sql.indexOf(`DELETE FROM ${SAMPLE_CRED_TABLES[0]};`);
    const lastCollabDeleteIdx = sql.indexOf('DELETE FROM [__mj_BizAppsCollaboration].[ShareNotice]');

    assert.notEqual(updateIdx, -1);
    assert.ok(lastCollabDeleteIdx < updateIdx);
    assert.ok(updateIdx < firstCredDeleteIdx);
  });
});

describe('BuildDryRunSql', () => {
  it('runs only read queries and contains no DELETE or UPDATE statements', () => {
    const sql = BuildDryRunSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN);
    assert.doesNotMatch(sql, /\bDELETE\s+FROM\b/i);
    assert.doesNotMatch(sql, /\bUPDATE\s+\[/i);
    assert.match(sql, /SELECT COUNT\(\*\) AS TargetSpaceCount FROM #TargetSpaces;/);
    assert.match(sql, /SELECT TOP \(20\) \[ID\] FROM #TargetSpaces ORDER BY \[ID\];/);
    for (const table of SAMPLE_CRED_TABLES) {
      assert.ok(sql.includes(`FROM ${table}`), `Missing dry-run count for ${table}`);
    }
  });
});

describe('rows the migrations wrote', () => {
  const TABLES = [...SAMPLE_CRED_TABLES, '[__mj_BizAppsCredentialing].[SweepRun]'];
  const KEEP = [{ table: '[__mj_BizAppsCredentialing].[SweepRun]', column: 'Slot', values: ['SwitchedAt'] }];

  it('the wipe keeps them: the table is deleted only where the column holds none of the kept values', () => {
    const sql = BuildWipeSql(SAMPLE_TYPES, TABLES, SAMPLE_COLLAB_CHILDREN, { keepRows: KEEP });
    assert.ok(
      sql.includes("DELETE FROM [__mj_BizAppsCredentialing].[SweepRun] WHERE [Slot] NOT IN (N'SwitchedAt');"),
      'SweepRun delete keeps the switch markers',
    );
    assert.ok(!sql.includes('DELETE FROM [__mj_BizAppsCredentialing].[SweepRun];'), 'no unscoped SweepRun delete');
    for (const table of SAMPLE_CRED_TABLES) {
      assert.ok(sql.includes(`DELETE FROM ${table};`), `other tables are still emptied: ${table}`);
    }
  });

  it('the dry run counts only the rows the wipe deletes', () => {
    const sql = BuildDryRunSql(SAMPLE_TYPES, TABLES, SAMPLE_COLLAB_CHILDREN, { keepRows: KEEP });
    assert.ok(
      sql.includes("COUNT(*) AS [RowCount] FROM [__mj_BizAppsCredentialing].[SweepRun] WHERE [Slot] NOT IN (N'SwitchedAt')"),
      'dry-run SweepRun count excludes the switch markers',
    );
  });

  it('a kept-rows entry for a table the wipe does not delete is refused', () => {
    assert.throws(
      () => BuildWipeSql(SAMPLE_TYPES, SAMPLE_CRED_TABLES, SAMPLE_COLLAB_CHILDREN, { keepRows: KEEP }),
      /SweepRun/,
    );
  });
});
