/**
 * The sample historical import bundle (review plan Task 18): `sample-import/bundle.json` and its
 * `docs/` folder — two invented parties, three historical applications with past reviewers' comments
 * and documents, one current credential — written for the world's replay program (`docs/import-format.md`
 * documents the format). The operator command imports it as is; checks retarget a copy of it to a
 * scratch program with tagged keys and names, so every run imports fresh rows.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImportBundle, type ImportBundleV1 } from '@mj-biz-apps/credentialing-core';

/** The bundle folder (the source tree: `dist/world/` → `src/world/sample-import/`). */
export const SAMPLE_IMPORT_FOLDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'world', 'sample-import');

/** The lineage keys of the world's replay program standards, by code; the sample bundle answers them. */
export const SAMPLE_LINEAGE = {
    'R.1': '44f6a14a-6f62-4e0d-9748-fbe4a3d46fea',
    'R.2': 'f08bf312-cbd7-4f01-bb1d-7a657c6c6dc7',
    'R.3': 'b648cdf5-083f-4362-92d5-e3764a7afa1f',
} as const;

/** The standard code a sample lineage key answers. */
export type SampleCode = keyof typeof SAMPLE_LINEAGE;

/** Reads a file of the sample bundle's folder. */
export function ReadSampleFile(name: string): Promise<Buffer> {
    return readFile(path.join(SAMPLE_IMPORT_FOLDER, name));
}

/** The sample bundle, validated. */
export async function SampleImportBundle(): Promise<ImportBundleV1> {
    const raw: unknown = JSON.parse((await ReadSampleFile('bundle.json')).toString('utf8'));
    const validation = ImportBundle.Validate(raw);
    if ('Problems' in validation) {
        throw new Error(`The sample import bundle is not valid: ${validation.Problems.join(' ')}`);
    }
    return validation.Bundle;
}

/** Where a retargeted copy goes. */
export interface SampleTarget {
    Tag: string;
    Organization: string;
    Program: string;
    /** The target version's lineage key for each sample standard code. */
    Lineage: Readonly<Record<SampleCode, string>>;
    CredentialPrefix: string;
}

/**
 * A copy of the sample bundle for `target`: keys, display names and emails tagged; lineage keys mapped
 * to the target's standards (an unknown sample lineage is kept, so it is skipped as in the sample);
 * the credential numbered `{prefix}-{label}-00002`.
 */
export function RetargetSample(sample: ImportBundleV1, target: SampleTarget): ImportBundleV1 {
    const byKey = new Map<string, string>(
        (Object.keys(SAMPLE_LINEAGE) as SampleCode[]).map((code) => [SAMPLE_LINEAGE[code], target.Lineage[code]]),
    );
    const lineage = (key: string): string => byKey.get(key) ?? key;
    const tagged = (key: string): string => `${key}-${target.Tag}`;
    return {
        formatVersion: '1',
        organization: target.Organization,
        program: target.Program,
        subjects: sample.subjects.map((s) => ({
            ...s,
            key: tagged(s.key),
            displayName: `${s.displayName} ${target.Tag}`,
            primaryEmail: s.primaryEmail != null ? s.primaryEmail.replace('@', `.${target.Tag}@`) : null,
        })),
        applications: sample.applications.map((a) => ({
            ...a,
            key: tagged(a.key),
            subjectKey: tagged(a.subjectKey),
            responses: a.responses.map((r) => ({ ...r, lineageKey: lineage(r.lineageKey) })),
            commentary: a.commentary.map((c) => ({ ...c, lineageKey: c.lineageKey != null ? lineage(c.lineageKey) : null })),
        })),
        credentials: sample.credentials.map((c) => ({
            ...c,
            key: tagged(c.key),
            subjectKey: tagged(c.subjectKey),
            applicationKey: c.applicationKey != null ? tagged(c.applicationKey) : null,
            credentialNumber: `${target.CredentialPrefix}-${c.versionLabel}-00002`,
        })),
    };
}
