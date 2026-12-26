const path = require('node:path');

/** @type {import('@memberjunction/config').MJConfig} */
//
// mj.config.cjs — MemberJunction configuration for the BizApps Credentialing repository.
//
// Drives `mj codegen` (and, when developing standalone, `mj migrate`). Database
// connection settings come from environment variables / .env — never put
// credentials here. Only what is specific to this app's layout is declared.
//
module.exports = {
  // ==========================================================================
  // CodeGen output — REQUIRED
  // ==========================================================================

  // The npm package that receives generated entity subclasses. Must match
  // packages/Entities/package.json "name".
  entityPackageName: '@mj-biz-apps/credentialing-entities',

  // `mj test` side-effect-imports these so the cred-* check bundles register before it runs.
  // A path, not the package name: the CLI imports a bare specifier from its own location, where
  // @mj-biz-apps/credentialing-integration-tests does not resolve (see docs/dev-instance.md).
  testing: {
    checkModules: [path.join(__dirname, 'packages/IntegrationTests/dist/index.js')],
  },

  // Where each kind of generated artifact is written. These paths match this
  // template's packages/ layout — keep them in sync if you rename packages.
  output: [
    { type: 'SQL', directory: './SQL Scripts/generated', appendOutputCode: true },
    {
      type: 'Angular',
      directory: './packages/Angular/src/lib/generated',
      options: [{ name: 'maxComponentsPerModule', value: 20 }],
    },
    { type: 'GraphQLServer', directory: './packages/Server/src/generated' },
    { type: 'ActionSubclasses', directory: './packages/Actions/src/generated' },
    { type: 'EntitySubclasses', directory: './packages/Entities/src/generated' },
    { type: 'DBSchemaJSON', directory: './Schema Files' },
  ],

  // Commands CodeGen runs after generating — build the packages it wrote into
  // so the generated TypeScript is compiled and committed alongside its source.
  commands: [
    { workingDirectory: './packages/Entities', command: 'pnpm', args: ['run', 'build'], when: 'after' },
    { workingDirectory: './packages/Actions', command: 'pnpm', args: ['run', 'build'], when: 'after' },
    { workingDirectory: './packages/Core', command: 'pnpm', args: ['run', 'build'], when: 'after' },
    { workingDirectory: './packages/CoreEntitiesServer', command: 'pnpm', args: ['run', 'build'], when: 'after' },
    { workingDirectory: './packages/Server', command: 'pnpm', args: ['run', 'build'], when: 'after' },
    { workingDirectory: './packages/Angular', command: 'pnpm', args: ['run', 'build'], when: 'after' },
  ],

  // ==========================================================================
  // New-entity naming — RECOMMENDED
  // ==========================================================================
  // Prefix generated entity names so they can never collide with MJ core
  // ("MJ: ...") or other apps. CodeGen reads NameRulesBySchema first and only
  // falls back to __mj.SchemaInfo.EntityNamePrefix when unset. The prefix
  // lives here only (and is omitted from metadata/schema-info/.schema-info.json)
  // because __mj.SchemaInfo.EntityNamePrefix holds at most 25 characters, while
  // 'MJ_BizApps_Credentialing: ' is 26 characters.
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
      { SchemaName: '__mj_BizAppsCredentialing', EntityNamePrefix: 'MJ_BizApps_Credentialing: ', EntityNameSuffix: '' },
    ],
  },

  // Generate the schema application without a UI-role grant (Developer and Integration only).
  // Organization isolation relies on row filters, so unfiltered UI grants are never emitted.
  newSchemaDefaults: {
    CreateNewApplicationWithSchemaName: true,
    ApplicationRoleDefaults: {
      AutoAddRolesForNewApplications: true,
      Roles: [
        { RoleName: 'Developer', CanAccess: true, CanAdmin: true },
        { RoleName: 'Integration', CanAccess: true, CanAdmin: false },
      ],
    },
  },

  // ==========================================================================
  // Schema scope — REQUIRED
  // ==========================================================================
  // CodeGen for THIS app must only touch THIS app's schema, and `includeSchemas`
  // is what actually enforces that. `excludeSchemas` alone does NOT: it names the
  // schemas to skip, so any schema you did not think to name is in scope. That is
  // not theoretical — when this app is developed inside an MJ checkout that has
  // other apps linked, an exclude-only config happily generates against their
  // schemas too, and the run dies applying permissions for another app's stored
  // procedures (those procs only exist where that app's own CodeGen has run). The
  // error names the other app while the cause is this file.
  //
  // `includeSchemas` is a positive opt-in: a schema is in scope iff it is named
  // here AND absent from excludeSchemas (MJ's CodeGenLib/src/Database/schema-scope.ts
  // resolves the include list INTO excludeSchemas, so one name pins the blast radius
  // to exactly this app). Leave it empty/absent and you get classic exclude-only
  // behaviour — which is why this template ships it filled in.
  //
  includeSchemas: ['__mj_BizAppsCredentialing'],

  // Belt and braces: MJ core and the system schemas are never generated from an app
  // repo, regardless of the include list. Add a dependency app's schema here too if
  // you consume one — its entities ship in ITS published packages, so regenerating
  // them locally would produce a duplicate set. See
  // docs/template-docs/codegen-and-metadata-migrations.md.
  excludeSchemas: ['sys', 'staging', 'dbo', '__mj', '__mj_BizAppsCommon', '__mj_BizAppsTasks', '__mj_BizAppsCommittees', '__mj_BizAppsCollaboration', '__mj_BizAppsForms', '__mj_BizAppsVoting', '__mj_BizAppsSonar'],

  // Schema → npm package for peer entity classes this app's CodeGen does NOT
  // generate (embeds + related-record collections). Distinct from:
  //   includeSchemas     — what this run generates
  //   entityPackageName  — the npm package this run writes
  // Core (__mj) always comes from @memberjunction/core-entities; do not list it.
  // Never map a foreign schema to this app's own package.
  // IsA (Table-Per-Type) relationships CodeGen applies: Application and ReviewTeam are subtypes of
  // Collaboration's Space (Entity.ParentID, the child views joined to Space's, typed accessors).
  additionalSchemaInfo: './codegen-schema-info.json',

  entityImportPackages: {
    '__mj_BizAppsCommon': '@mj-biz-apps/common-entities',
    '__mj_BizAppsTasks': '@mj-biz-apps/tasks-entities',
    '__mj_BizAppsCommittees': '@mj-biz-apps/committees-entities',
    '__mj_BizAppsCollaboration': '@mj-biz-apps/collaboration-entities',
    '__mj_BizAppsForms': '@mj-biz-apps/forms-entities',
    '__mj_BizAppsVoting': '@mj-biz-apps/voting-entities',
    '__mj_BizAppsSonar': '@mj-biz-apps/sonar-entities',
  },

  // ==========================================================================
  // SQL output for migrations — RECOMMENDED
  // ==========================================================================
  // CodeGen writes the SQL it executed into ./migrations/codegen/. After a
  // schema/metadata change you fold that SQL into a proper V*__ migration file
  // and commit it TOGETHER with the regenerated code — that is the convention
  // that keeps clean installs reproducible. See
  // docs/codegen-and-metadata-migrations.md.
  SQLOutput: {
    enabled: true,
    folderPath: './migrations/codegen/',
    appendToFile: false,
    convertCoreSchemaToFlywayMigrationFile: true,
    // true: spDeleteUnneededEntityFields is a live reconciler and must never be captured into a versioned migration,
    // where a clean replay would delete fields (the CI migration-no-prune check refuses it).
    omitRecurringScriptsFromLog: true,
    schemaPlaceholders: [
      // Order matters: more-specific schema names must come first (greedy
      // sequential substitution).
      { schema: '__mj_BizAppsCredentialing', placeholder: '${flyway:defaultSchema}' },
      { schema: '__mj', placeholder: '${mjSchema}' },
    ],
  },

  // ==========================================================================
  // Database connection, from .env (never hardcode). `mj test` reads these keys from the raw
  // config without applying defaults, so they must be present here; the other commands
  // resolve the same values from the environment.
  // ==========================================================================
  dbHost: process.env.DB_HOST ?? 'localhost',
  dbPort: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 1433,
  dbDatabase: process.env.DB_DATABASE,
  dbUsername: process.env.DB_USERNAME,
  dbPassword: process.env.DB_PASSWORD,
  coreSchema: process.env.MJ_CORE_SCHEMA || '__mj',

  // ==========================================================================
  // Everything else is OPTIONAL and defaults sensibly:
  //   - settings / logging / advancedGeneration / forceRegeneration
  //   - other connection settings (trust-certificate, codegen login) come from environment variables
  //   - graphqlPort etc. come from DEFAULT_SERVER_CONFIG
  // See the fully-commented example in the bizapps-common repository, or the
  // @memberjunction/config package, for the complete list.
  // ==========================================================================
};
