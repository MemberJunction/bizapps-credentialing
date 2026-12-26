const path = require('node:path');

/** @type {import('@memberjunction/config').MJConfig} */
//
// mj.config.cjs — MemberJunction configuration for the Credentialing Caliber add-on.
//
// Drives `mj codegen` for this add-on's one schema (__mj_BizAppsCredentialingCaliber) and `mj test` for its
// check bundles. Database settings come from environment variables; never put credentials here.
//
module.exports = {
  // The npm package that receives generated entity subclasses (packages/Entities/package.json "name").
  entityPackageName: '@mj-biz-apps/credentialing-caliber-entities',

  // `mj test` side-effect-imports these so the credcal-* check bundles register before it runs. A path, not the
  // package name: the CLI imports a bare specifier from its own location, where the package does not resolve.
  testing: {
    checkModules: [path.join(__dirname, 'packages/IntegrationTests/dist/index.js')],
  },

  // No Angular package: the two tables are administered from Explorer's generic entity views. No generated
  // actions: the add-on's two Actions are hand-written.
  output: [
    { type: 'SQL', directory: './SQL Scripts/generated', appendOutputCode: true },
    { type: 'GraphQLServer', directory: './packages/Server/src/generated' },
    { type: 'EntitySubclasses', directory: './packages/Entities/src/generated' },
    { type: 'DBSchemaJSON', directory: './Schema Files' },
  ],

  commands: [
    { workingDirectory: './packages/Entities', command: 'pnpm', args: ['run', 'build'], when: 'after' },
  ],

  newEntityDefaults: {
    PermissionDefaults: {
      AutoAddPermissionsForNewEntities: true,
      Permissions: [
        { RoleName: 'Developer', CanRead: true, CanCreate: true, CanUpdate: true, CanDelete: true },
        { RoleName: 'Integration', CanRead: true, CanCreate: true, CanUpdate: true, CanDelete: true },
      ],
    },
    NameRulesBySchema: [
      { SchemaName: '${mj_core_schema}', EntityNamePrefix: 'MJ: ' },
      { SchemaName: '__mj_BizAppsCredentialingCaliber', EntityNamePrefix: 'Credentialing Caliber: ', EntityNameSuffix: '' },
    ],
  },

  newSchemaDefaults: {
    CreateNewApplicationWithSchemaName: false,
  },

  // CodeGen for this add-on touches only its own schema (a positive opt-in; see bizapps-credentialing's
  // mj.config.cjs for why an exclude list alone is not enough).
  includeSchemas: ['__mj_BizAppsCredentialingCaliber'],
  excludeSchemas: [
    'sys', 'staging', 'dbo', '__mj', '__mj_BizAppsCommon', '__mj_BizAppsTasks', '__mj_BizAppsCommittees',
    '__mj_BizAppsCollaboration', '__mj_BizAppsForms', '__mj_BizAppsCredentialing', '__mj_BizAppsVoting', '__mj_BizAppsSonar', '__mj_BizAppsCaliber',
  ],

  SQLOutput: {
    enabled: true,
    folderPath: './migrations/codegen/',
    appendToFile: false,
    convertCoreSchemaToFlywayMigrationFile: true,
    // true: spDeleteUnneededEntityFields must never be captured into a versioned migration (the CI no-prune check).
    omitRecurringScriptsFromLog: true,
    schemaPlaceholders: [
      // More specific first (greedy sequential substitution).
      { schema: '__mj_BizAppsCredentialingCaliber', placeholder: '${flyway:defaultSchema}' },
      { schema: '__mj', placeholder: '${mjSchema}' },
    ],
  },

  dbHost: process.env.DB_HOST ?? 'localhost',
  dbPort: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 1433,
  dbDatabase: process.env.DB_DATABASE,
  dbUsername: process.env.DB_USERNAME,
  dbPassword: process.env.DB_PASSWORD,
  coreSchema: process.env.MJ_CORE_SCHEMA || '__mj',
};
