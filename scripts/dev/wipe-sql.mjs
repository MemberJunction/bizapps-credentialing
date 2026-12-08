const COLLABORATION_SCHEMA = '__mj_BizAppsCollaboration';

/**
 * Quotes a single SQL Server identifier, escaping any closing brackets.
 * @param {string} identifier
 * @returns {string}
 */
function quoteIdentifier(identifier) {
  const trimmed = identifier.trim();
  const unwrapped = trimmed.startsWith('[') && trimmed.endsWith(']')
    ? trimmed.slice(1, -1).replace(/\]\]/g, ']')
    : trimmed;
  if (!unwrapped) {
    throw new Error('SQL identifier must not be empty.');
  }
  return `[${unwrapped.replace(/\]/g, ']]')}]`;
}

/**
 * Normalizes a schema-qualified or bare table name into `[schema].[table]`.
 * @param {string} tableRef
 * @param {string} [defaultSchema]
 * @returns {string}
 */
function quoteTableRef(tableRef, defaultSchema) {
  const parts = [];
  let current = '';
  let inBrackets = false;
  for (let i = 0; i < tableRef.length; i++) {
    const ch = tableRef[i];
    if (ch === '[') {
      inBrackets = true;
      current += ch;
    } else if (ch === ']') {
      inBrackets = false;
      current += ch;
    } else if (ch === '.' && !inBrackets) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) {
    parts.push(current);
  }

  if (parts.length === 1) {
    if (!defaultSchema) {
      throw new Error(`Table reference "${tableRef}" must include a schema.`);
    }
    return `${quoteIdentifier(defaultSchema)}.${quoteIdentifier(parts[0])}`;
  }
  if (parts.length === 2) {
    return `${quoteIdentifier(parts[0])}.${quoteIdentifier(parts[1])}`;
  }
  throw new Error(`Invalid table reference: "${tableRef}".`);
}

/**
 * Formats a T-SQL Unicode string literal.
 * @param {string} value
 * @returns {string}
 */
function quoteStringLiteral(value) {
  return `N'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Rows of a Credentialing table that its migrations wrote (a release's data, which no reseed writes again), kept by
 * the wipe: the table is deleted only where `column` holds none of `values`.
 * @typedef {{ table: string; column: string; values: readonly string[] }} KeptRows
 */

/**
 * The WHERE clause (with its leading space) deleting the rows of `table` that `keepRows` does not keep, or '' when it
 * keeps none of them.
 * @param {string} tableSql the quoted `[schema].[table]`
 * @param {ReadonlyArray<KeptRows>} keepRows
 * @returns {string}
 */
function keptRowsWhere(tableSql, keepRows) {
  const kept = keepRows.filter((k) => quoteTableRef(k.table) === tableSql);
  if (kept.length === 0) {
    return '';
  }
  return ` WHERE ${kept.map((k) => `${quoteIdentifier(k.column)} NOT IN (${k.values.map(quoteStringLiteral).join(', ')})`).join(' AND ')}`;
}

/**
 * Throws when a kept-rows entry names a table the wipe does not delete (a typo would otherwise keep nothing).
 * @param {readonly string[]} credentialingTablesInDeleteOrder
 * @param {ReadonlyArray<KeptRows>} keepRows
 */
function assertKeptTablesListed(credentialingTablesInDeleteOrder, keepRows) {
  const listed = new Set(credentialingTablesInDeleteOrder.map((t) => quoteTableRef(t)));
  for (const k of keepRows) {
    if (!listed.has(quoteTableRef(k.table))) {
      throw new Error(`Kept rows name ${k.table}, which the wipe does not delete.`);
    }
  }
}

/**
 * Builds the WHERE clause scoping a Collaboration child table delete to `#TargetSpaces`.
 * @param {{ table: string; column: string; via?: { table: string; column: string } }} child
 * @returns {{ tableSql: string; whereSql: string; label: string }}
 */
function collaborationChildClause(child) {
  const tableSql = quoteTableRef(child.table, COLLABORATION_SCHEMA);
  const colSql = quoteIdentifier(child.column);
  if (child.via) {
    const viaTableSql = quoteTableRef(child.via.table, COLLABORATION_SCHEMA);
    const viaColSql = quoteIdentifier(child.via.column);
    return {
      tableSql,
      whereSql: `${colSql} IN (SELECT [ID] FROM ${viaTableSql} WHERE ${viaColSql} IN (SELECT ID FROM #TargetSpaces))`,
      label: `${tableSql} (via ${viaTableSql}.${viaColSql})`,
    };
  }
  return {
    tableSql,
    whereSql: `${colSql} IN (SELECT ID FROM #TargetSpaces)`,
    label: `${tableSql} (${colSql})`,
  };
}

/**
 * Builds the `#TargetSpaces` temp table setup SQL for the given space type codes.
 * @param {readonly string[]} spaceTypeCodes
 * @returns {string[]}
 */
function targetSpacesCteLines(spaceTypeCodes) {
  const typeListSql = spaceTypeCodes.map(quoteStringLiteral).join(', ');
  return [
    'CREATE TABLE #TargetSpaces ([ID] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);',
    ';WITH TargetCte AS (',
    `  SELECT s.[ID]`,
    `  FROM [${COLLABORATION_SCHEMA}].[Space] s`,
    `  INNER JOIN [${COLLABORATION_SCHEMA}].[SpaceType] st ON st.[ID] = s.[SpaceTypeID]`,
    `  WHERE st.[Code] IN (${typeListSql})`,
    '  UNION ALL',
    `  SELECT child.[ID]`,
    `  FROM [${COLLABORATION_SCHEMA}].[Space] child`,
    '  INNER JOIN TargetCte parent ON child.[ParentID] = parent.[ID]',
    ')',
    'INSERT INTO #TargetSpaces ([ID])',
    'SELECT DISTINCT [ID]',
    'FROM TargetCte',
    'OPTION (MAXRECURSION 100);',
  ];
}

/**
 * Builds a single transactional T-SQL batch that wipes:
 * 1. Collaboration child rows belonging to space subtrees rooted at `spaceTypeCodes`,
 * 2. All Credentialing tables in `credentialingTablesInDeleteOrder`,
 * 3. The target Collaboration spaces themselves.
 *
 * Returns only the transaction frame when `spaceTypeCodes` is empty.
 *
 * @param {readonly string[]} spaceTypeCodes
 * @param {readonly string[]} credentialingTablesInDeleteOrder
 * @param {ReadonlyArray<{ table: string; column: string; via?: { table: string; column: string } }>} collaborationChildren
 * @param {{ cycleBreakUpdates?: ReadonlyArray<{ table: string; columns: readonly string[] }>; keepRows?: ReadonlyArray<KeptRows> }} [options]
 * @returns {string}
 */
export function BuildWipeSql(
  spaceTypeCodes,
  credentialingTablesInDeleteOrder,
  collaborationChildren,
  options = {},
) {
  if (spaceTypeCodes.length === 0) {
    return ['SET XACT_ABORT ON;', 'BEGIN TRAN;', 'COMMIT TRAN;'].join('\n');
  }

  const cycleBreakUpdates = options.cycleBreakUpdates ?? [];
  const keepRows = options.keepRows ?? [];
  assertKeptTablesListed(credentialingTablesInDeleteOrder, keepRows);
  const lines = [
    'SET XACT_ABORT ON;',
    'BEGIN TRAN;',
    ...targetSpacesCteLines(spaceTypeCodes),
  ];

  for (const child of collaborationChildren) {
    const { tableSql, whereSql } = collaborationChildClause(child);
    lines.push(`DELETE FROM ${tableSql} WHERE ${whereSql};`);
  }

  for (const update of cycleBreakUpdates) {
    if (update.columns.length === 0) continue;
    const tableSql = quoteTableRef(update.table);
    const setSql = update.columns.map((c) => `${quoteIdentifier(c)} = NULL`).join(', ');
    const whereSql = update.columns.map((c) => `${quoteIdentifier(c)} IS NOT NULL`).join(' OR ');
    lines.push(`UPDATE ${tableSql} SET ${setSql} WHERE ${whereSql};`);
  }

  for (const table of credentialingTablesInDeleteOrder) {
    const tableSql = quoteTableRef(table);
    lines.push(`DELETE FROM ${tableSql}${keptRowsWhere(tableSql, keepRows)};`);
  }

  lines.push(
    `UPDATE [${COLLABORATION_SCHEMA}].[Space] SET [ParentID] = NULL WHERE [ID] IN (SELECT ID FROM #TargetSpaces) AND [ParentID] IS NOT NULL;`,
    `DELETE FROM [${COLLABORATION_SCHEMA}].[Space] WHERE [ID] IN (SELECT ID FROM #TargetSpaces);`,
    'DROP TABLE #TargetSpaces;',
    'COMMIT TRAN;',
  );

  return lines.join('\n');
}

/**
 * Builds a read-only T-SQL batch that counts the rows each wipe statement would delete,
 * plus the `#TargetSpaces` count and first 20 target space IDs.
 *
 * @param {readonly string[]} spaceTypeCodes
 * @param {readonly string[]} credentialingTablesInDeleteOrder
 * @param {ReadonlyArray<{ table: string; column: string; via?: { table: string; column: string } }>} collaborationChildren
 * @param {{ keepRows?: ReadonlyArray<KeptRows> }} [options]
 * @returns {string}
 */
export function BuildDryRunSql(
  spaceTypeCodes,
  credentialingTablesInDeleteOrder,
  collaborationChildren,
  options = {},
) {
  const keepRows = options.keepRows ?? [];
  assertKeptTablesListed(credentialingTablesInDeleteOrder, keepRows);
  if (spaceTypeCodes.length === 0) {
    return [
      'SELECT 0 AS TargetSpaceCount;',
      'SELECT TOP (0) CAST(NULL AS UNIQUEIDENTIFIER) AS [ID];',
      'SELECT TOP (0) 0 AS StatementOrder, CAST(N\'\' AS NVARCHAR(256)) AS StatementLabel, 0 AS RowCount;',
    ].join('\n');
  }

  const countSelects = [];
  let order = 1;

  for (const child of collaborationChildren) {
    const { tableSql, whereSql, label } = collaborationChildClause(child);
    countSelects.push(
      `SELECT ${order++} AS StatementOrder, ${quoteStringLiteral(label)} AS StatementLabel, COUNT(*) AS [RowCount] FROM ${tableSql} WHERE ${whereSql}`,
    );
  }

  for (const table of credentialingTablesInDeleteOrder) {
    const tableSql = quoteTableRef(table);
    countSelects.push(
      `SELECT ${order++} AS StatementOrder, ${quoteStringLiteral(tableSql)} AS StatementLabel, COUNT(*) AS [RowCount] FROM ${tableSql}${keptRowsWhere(tableSql, keepRows)}`,
    );
  }

  countSelects.push(
    `SELECT ${order++} AS StatementOrder, ${quoteStringLiteral(`[${COLLABORATION_SCHEMA}].[Space]`)} AS StatementLabel, COUNT(*) AS [RowCount] FROM [${COLLABORATION_SCHEMA}].[Space] WHERE [ID] IN (SELECT ID FROM #TargetSpaces)`,
  );

  return [
    ...targetSpacesCteLines(spaceTypeCodes),
    'SELECT COUNT(*) AS TargetSpaceCount FROM #TargetSpaces;',
    'SELECT TOP (20) [ID] FROM #TargetSpaces ORDER BY [ID];',
    `${countSelects.join('\nUNION ALL\n')};`,
    'DROP TABLE #TargetSpaces;',
  ].join('\n');
}
