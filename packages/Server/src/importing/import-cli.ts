/**
 * `import:bundle` — the operator command for historical import (review plan Task 18; format in
 * `docs/import-format.md`):
 *
 *     corepack pnpm run import:bundle <bundle folder> --organization "<name>" --by <administrator email>
 *
 * Run from the repository root: it reads the database settings and the evidence storage account from
 * the root `.env` (the same file `mj:migrate` and `mj test run` use). It boots a standalone MemberJunction
 * provider exactly as the server transport of `mj test run` does (an `mssql` connection handed to
 * `setupSQLServerClient`), loads this app's server package (entity subclasses and services), registers
 * the real evidence store, and calls `Importer.Run` once. An import is an instance administrator's act:
 * `--by` must name an active user of type `Owner`. Running the same bundle again resumes an
 * interrupted import, or reports that it is already imported.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import type { ConnectionPool } from 'mssql';
import type { ImportCounts } from '@mj-biz-apps/credentialing-core-entities-server';

// The platform modules read their configuration when they load (MJ's server configuration parses the
// environment at import), so they are imported only after the root .env has been loaded.

const USAGE = 'Usage: import:bundle <bundle folder> --organization "<name>" --by <administrator email>';
/** The bundle file inside the folder. */
const BUNDLE_FILE = 'bundle.json';

/** The command's arguments. */
interface ImportCliArgs {
    Folder: string;
    Organization: string;
    By: string;
}

/** Parses the command line (pnpm's literal `--` is ignored). Throws the usage sentence on anything else. */
function ParseImportArgs(argv: readonly string[], cwd: string): ImportCliArgs {
    const tokens = argv.filter((t) => t !== '--');
    let folder: string | null = null;
    let organization: string | null = null;
    let by: string | null = null;
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const value = (): string => {
            const next = tokens[i + 1];
            if (next == null || next.startsWith('--')) {
                throw new Error(`${token} needs a value. ${USAGE}`);
            }
            i++;
            return next;
        };
        if (token === '--organization') {
            organization = value();
        } else if (token === '--by') {
            by = value();
        } else if (token.startsWith('--')) {
            throw new Error(`Unknown option ${token}. ${USAGE}`);
        } else if (folder == null) {
            folder = token;
        } else {
            throw new Error(`Unexpected argument ${token}. ${USAGE}`);
        }
    }
    if (folder == null || organization == null || organization.trim() === '' || by == null || by.trim() === '') {
        throw new Error(USAGE);
    }
    return { Folder: path.resolve(cwd, folder), Organization: organization.trim(), By: by.trim() };
}

/** Reads `name` inside `folder`; a path that leaves the folder is refused. */
function BundleFileReader(folder: string): (name: string) => Promise<Buffer> {
    const root = path.resolve(folder) + path.sep;
    return async (name: string) => {
        const resolved = path.resolve(root, name);
        if (!resolved.startsWith(root)) {
            throw new Error(`The file ${name} is outside the bundle folder.`);
        }
        return readFile(resolved);
    };
}

function required(name: string): string {
    const value = process.env[name]?.trim();
    if (value == null || value === '') {
        throw new Error(`${name} is not set (the repository root .env holds the database settings).`);
    }
    return value;
}

async function connect(): Promise<ConnectionPool> {
    const { default: sql } = await import('mssql');
    const port = Number.parseInt(process.env.DB_PORT ?? '1433', 10);
    const connection = new sql.ConnectionPool({
        server: required('DB_HOST'),
        port: Number.isFinite(port) ? port : 1433,
        database: required('DB_DATABASE'),
        user: required('DB_USERNAME'),
        password: required('DB_PASSWORD'),
        options: { encrypt: (process.env.DB_ENCRYPT ?? 'false').toLowerCase() === 'true', trustServerCertificate: (process.env.DB_TRUST_SERVER_CERTIFICATE ?? 'true').toLowerCase() === 'true' },
    });
    return connection.connect();
}

function report(counts: ImportCounts): void {
    const lines = [
        counts.Outcome === 'Imported' ? `Imported (batch ${counts.BatchID}).` : `This bundle was already imported (batch ${counts.BatchID}); nothing was written.`,
        `Subjects: ${counts.SubjectsCreated} created, ${counts.SubjectsMatched} matched to existing subjects.`,
        `Applications: ${counts.ApplicationsCreated}; answers: ${counts.ResponsesCreated} (${counts.ResponsesSkipped} skipped); comments: ${counts.ObservationsCreated} (${counts.CommentarySkipped} skipped).`,
        `Decisions: ${counts.DecisionsCreated}; documents: ${counts.DocumentsCreated}; credentials: ${counts.CredentialsCreated}; renewal cycles: ${counts.CyclesCreated}.`,
    ];
    for (const skipped of counts.SkippedResponses) {
        lines.push(`  Skipped answer: application ${skipped.ApplicationKey}, lineage ${skipped.LineageKey} matches no standard of its version.`);
    }
    for (const skipped of counts.SkippedCommentary) {
        lines.push(`  Skipped comment: application ${skipped.ApplicationKey}, lineage ${skipped.LineageKey} matches no standard of its version.`);
    }
    console.log(lines.join('\n'));
}

async function main(): Promise<number> {
    const args = ParseImportArgs(process.argv.slice(2), process.cwd());
    const envFile = path.resolve(process.cwd(), '.env');
    if (existsSync(envFile)) {
        process.loadEnvFile(envFile);
    }
    const bytes = await readFile(path.join(args.Folder, BUNDLE_FILE));
    const hash = createHash('sha256').update(bytes).digest('hex');
    const raw: unknown = JSON.parse(bytes.toString('utf8'));
    const { DatabaseProviderBase, Metadata } = await import('@memberjunction/core');
    const { setupSQLServerClient, SQLServerProviderConfigData } = await import('@memberjunction/sqlserver-dataprovider');
    const { ImportBundle } = await import('@mj-biz-apps/credentialing-core');
    const { CredentialingServices, Importer, ImportRefusedError } = await import('@mj-biz-apps/credentialing-core-entities-server');
    const { LoadBizAppsCredentialingServer, ResolveEvidenceRouteSettings, STORAGE_SETUP_HINT, StorageEvidenceStore } = await import('../index.js');
    const validation = ImportBundle.Validate(raw);
    if ('Problems' in validation) {
        console.error(['The bundle was not imported:', ...validation.Problems.map((p) => `  - ${p}`)].join('\n'));
        return 1;
    }
    const store = ResolveEvidenceRouteSettings(undefined).EvidenceStorageAccountName;
    if (store == null) {
        throw new Error(STORAGE_SETUP_HINT);
    }

    const connection = await connect();
    try {
        await setupSQLServerClient(new SQLServerProviderConfigData(connection, process.env.MJ_CORE_SCHEMA ?? '__mj'), { mode: 'task' });
        LoadBizAppsCredentialingServer();
        const global = Metadata.Provider;
        if (!(global instanceof DatabaseProviderBase)) {
            throw new Error('The import needs a database provider.');
        }
        CredentialingServices.Register({
            Providers: {
                Create: () => global.CreateIndependentInstance(),
                Release: (provider) => (provider instanceof DatabaseProviderBase ? provider.ReleaseIndependentInstance() : Promise.resolve()),
            },
            Store: new StorageEvidenceStore(store),
        });
        const administrator = Importer.Administrator(args.By);
        const organizationID = await Importer.OrganizationID(args.Organization);
        if (organizationID == null) {
            console.error(`The bundle was not imported:\n  - No accrediting organization named ${args.Organization} exists.`);
            return 1;
        }
        try {
            report(await Importer.Run(validation.Bundle, BundleFileReader(args.Folder), organizationID, administrator, hash, {}, `${path.basename(args.Folder)}/${BUNDLE_FILE}`));
            return 0;
        } catch (err: unknown) {
            if (err instanceof ImportRefusedError) {
                console.error(['The bundle was not imported:', ...err.Problems.map((p) => `  - ${p}`)].join('\n'));
                return 1;
            }
            throw err;
        }
    } finally {
        await connection.close();
    }
}

main().then(
    (code) => process.exit(code),
    (err: unknown) => {
        console.error(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
    },
);
