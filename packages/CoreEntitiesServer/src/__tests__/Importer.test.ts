import { randomUUID } from 'node:crypto';
import { UserInfo } from '@memberjunction/core';
import { describe, expect, it } from 'vitest';
import type { EvidenceFileKind, ImportBundleV1, ImportSubject } from '@mj-biz-apps/credentialing-core';
import {
    EmptyImportCounts,
    ImporterWorker,
    ImportRefusedError,
    type ImportApplicationWrite,
    type ImportBatchCounts,
    type ImportBatchState,
    type ImportCredentialWrite,
    type ImportData,
    type ImportExtractedText,
    type ImporterSeams,
    type ImportProgramContext,
    type ImportProgress,
    SaveImportedApplication,
} from '../importing/Importer.js';
import { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { MakeEntity } from './support/TestDoubles.js';
import { UUIDsEqual } from '@memberjunction/global';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const L1 = '22222222-2222-4222-8222-222222222221';
const L2 = '22222222-2222-4222-8222-222222222222';
const RETIRED = '22222222-2222-4222-8222-222222222299';
const ADMIN = new UserInfo(undefined, { ID: '33333333-3333-4333-8333-333333333333', Name: 'Instance Administrator' });

interface MemBatch extends ImportBatchState {
    OrganizationID: string;
    ContentHash: string;
    ImportedByUserID: string;
}

interface MemRow {
    ID: string;
    BatchID: string | null;
    Key: string | null;
}

/** An in-memory {@link ImportData}: each Save* applies all of its rows at its end, so a throw inside it writes nothing (a rollback). */
class MemoryImportData implements ImportData {
    public Batches: MemBatch[] = [];
    public Subjects: (MemRow & { DisplayName: string; Status: string })[] = [];
    public Applications: (MemRow & { SubjectID: string; Status: string })[] = [];
    public Responses: { ApplicationID: string; StandardID: string; Text: string }[] = [];
    public Observations: { ApplicationID: string; StandardID: string | null; Body: string }[] = [];
    public Decisions: { ApplicationID: string }[] = [];
    public Documents: { ApplicationID: string; FileID: string; Superseded: boolean }[] = [];
    public Credentials: (MemRow & { Number: string; SubjectID: string })[] = [];
    public Cycles: { CredentialID: string }[] = [];
    public StoredFiles = new Set<string>();
    public ExistingNumbers: string[] = [];

    public constructor(private readonly program: ImportProgramContext) {}

    public async FindOrganization(id: string): Promise<{ ID: string; Name: string } | null> {
        return UUIDsEqual(id, ORG_ID) ? { ID: ORG_ID, Name: 'Sample Body' } : null;
    }

    public async FindProgram(_org: string, name: string): Promise<ImportProgramContext | null> {
        return name === this.program.Name ? this.program : null;
    }

    public async FindBatch(org: string, hash: string): Promise<ImportBatchState | null> {
        return this.Batches.find((b) => UUIDsEqual(b.OrganizationID, org) && b.ContentHash === hash) ?? null;
    }

    public async FindCredentialNumberCollisions(numbers: readonly string[], excludeBatchID: string | null): Promise<string[]> {
        const taken = [...this.ExistingNumbers, ...this.Credentials.filter((c) => !UUIDsEqual(c.BatchID, excludeBatchID)).map((c) => c.Number)].map((n) => n.toLowerCase());
        return numbers.filter((n) => taken.includes(n.toLowerCase()));
    }

    public async StartOrResumeBatch(p: { OrganizationID: string; FileName: string; ContentHash: string; FormatVersion: string; ImportedByUserID: string }): Promise<ImportBatchState> {
        const found = await this.FindBatch(p.OrganizationID, p.ContentHash);
        if (found != null) {
            return found;
        }
        const batch: MemBatch = { ID: randomUUID(), Status: 'Running', Counts: EmptyImportCounts(), OrganizationID: p.OrganizationID, ContentHash: p.ContentHash, ImportedByUserID: p.ImportedByUserID };
        this.Batches.push(batch);
        return batch;
    }

    public async LoadBatchProgress(batch: ImportBatchState): Promise<ImportProgress> {
        const progress: ImportProgress = { SubjectIDsByKey: new Map(), ApplicationIDsByKey: new Map(), CredentialKeys: new Set() };
        for (const s of this.Subjects.filter((r) => UUIDsEqual(r.BatchID, batch.ID) && r.Key != null)) progress.SubjectIDsByKey.set(s.Key ?? '', s.ID);
        for (const m of this.batch(batch.ID).Counts.MatchedSubjects) progress.SubjectIDsByKey.set(m.Key, m.SubjectID);
        for (const a of this.Applications.filter((r) => UUIDsEqual(r.BatchID, batch.ID) && r.Key != null)) progress.ApplicationIDsByKey.set(a.Key ?? '', a.ID);
        for (const c of this.Credentials.filter((r) => UUIDsEqual(r.BatchID, batch.ID) && r.Key != null)) progress.CredentialKeys.add(c.Key ?? '');
        return progress;
    }

    public async SaveSubject(p: { OrganizationID: string; BatchID: string; Subject: ImportSubject; Status: 'Active' | 'Inactive' }): Promise<{ SubjectID: string }> {
        const counts = this.batch(p.BatchID).Counts;
        const mine = this.Subjects.find((s) => UUIDsEqual(s.BatchID, p.BatchID) && s.Key === p.Subject.key);
        if (mine != null) return { SubjectID: mine.ID };
        const matchedBefore = counts.MatchedSubjects.find((m) => m.Key === p.Subject.key);
        if (matchedBefore != null) return { SubjectID: matchedBefore.SubjectID };
        const existing = this.Subjects.find((s) => s.DisplayName.toLowerCase() === p.Subject.displayName.toLowerCase());
        if (existing != null) {
            counts.SubjectsMatched++;
            counts.MatchedSubjects.push({ Key: p.Subject.key, SubjectID: existing.ID });
            return { SubjectID: existing.ID };
        }
        const row = { ID: randomUUID(), BatchID: p.BatchID, Key: p.Subject.key, DisplayName: p.Subject.displayName, Status: p.Status };
        this.Subjects.push(row);
        counts.SubjectsCreated++;
        return { SubjectID: row.ID };
    }

    public async SubjectHasCurrentRequirement(): Promise<boolean> {
        return false;
    }

    public async PutFile(): Promise<{ FileID: string }> {
        const id = randomUUID();
        this.StoredFiles.add(id);
        return { FileID: id };
    }

    public async RemoveFile(fileID: string): Promise<void> {
        this.StoredFiles.delete(fileID);
    }

    public async ExtractText(_kind: EvidenceFileKind, bytes: Buffer): Promise<ImportExtractedText> {
        return { ExtractedText: bytes.toString('utf8'), TextStatus: 'Extracted', TextNote: null, PageCount: null };
    }

    public async SaveApplication(p: ImportApplicationWrite, seams: ImporterSeams): Promise<{ ApplicationID: string; Created: boolean }> {
        const existing = this.Applications.find((a) => UUIDsEqual(a.BatchID, p.BatchID) && a.Key === p.Application.key);
        if (existing != null) return { ApplicationID: existing.ID, Created: false };
        await seams.AfterApplicationFilesStored?.(p.Application.key);
        const id = randomUUID();
        this.Applications.push({ ID: id, BatchID: p.BatchID, Key: p.Application.key, SubjectID: p.SubjectID, Status: p.Application.outcome != null ? 'Decided' : 'Closed' });
        this.Responses.push(...p.Responses.map((r) => ({ ApplicationID: id, StandardID: r.StandardID, Text: r.ResponseText })));
        this.Observations.push(...p.Commentary.map((c) => ({ ApplicationID: id, StandardID: c.StandardID, Body: c.Body })));
        if (p.Application.outcome != null) this.Decisions.push({ ApplicationID: id });
        this.Documents.push(...p.Files.map((f) => ({ ApplicationID: id, FileID: f.FileID, Superseded: f.Superseded })));
        const c = this.batch(p.BatchID).Counts;
        c.ApplicationsCreated++;
        c.ResponsesCreated += p.Responses.length;
        c.ResponsesSkipped += p.SkippedResponses.length;
        c.SkippedResponses.push(...p.SkippedResponses);
        c.ObservationsCreated += p.Commentary.length;
        c.CommentarySkipped += p.SkippedCommentary.length;
        c.SkippedCommentary.push(...p.SkippedCommentary);
        c.DecisionsCreated += p.Application.outcome != null ? 1 : 0;
        c.DocumentsCreated += p.Files.length;
        c.CommentaryAuthors.push(...p.Commentary.map((x) => ({ ObservationID: randomUUID(), ApplicationKey: p.Application.key, Author: x.Author, WrittenOn: x.WrittenOn })));
        return { ApplicationID: id, Created: true };
    }

    public async SaveCredential(p: ImportCredentialWrite): Promise<{ Created: boolean }> {
        if (this.Credentials.some((c) => UUIDsEqual(c.BatchID, p.BatchID) && c.Key === p.Credential.key)) return { Created: false };
        const id = randomUUID();
        this.Credentials.push({ ID: id, BatchID: p.BatchID, Key: p.Credential.key, Number: p.Credential.credentialNumber, SubjectID: p.SubjectID });
        const c = this.batch(p.BatchID).Counts;
        c.CredentialsCreated++;
        if ((p.Credential.status ?? 'Active') !== 'Revoked') {
            this.Cycles.push({ CredentialID: id });
            c.CyclesCreated++;
        }
        return { Created: true };
    }

    public async CompleteBatch(batchID: string): Promise<ImportBatchCounts> {
        const batch = this.batch(batchID);
        batch.Status = 'Complete';
        return batch.Counts;
    }

    private batch(id: string): MemBatch {
        const found = this.Batches.find((b) => UUIDsEqual(b.ID, id));
        if (found == null) throw new Error(`no batch ${id}`);
        return found;
    }
}

function program(): ImportProgramContext {
    return {
        ID: randomUUID(),
        Name: 'Sample Program',
        CredentialPrefix: 'SMP',
        Versions: [
            {
                ID: randomUUID(),
                Label: '2026',
                RenewalLeadDays: 180,
                Standards: [
                    { ID: 'std-1', LineageKey: L1 },
                    { ID: 'std-2', LineageKey: L2 },
                ],
                Requirements: [{ ID: 'req-minutes', Name: 'Board Minutes' }],
            },
        ],
    };
}

function bundle(): ImportBundleV1 {
    return {
        formatVersion: '1',
        organization: 'Sample Body',
        program: 'Sample Program',
        subjects: [
            { key: 's-one', displayName: 'Avery Quinlan', subjectType: 'Person' },
            { key: 's-two', displayName: 'Rowan Ellery', subjectType: 'Person', primaryEmail: 'rowan@example.test' },
        ],
        applications: [
            {
                key: 'a-1',
                subjectKey: 's-one',
                versionLabel: '2026',
                submittedOn: '2022-02-01',
                decidedOn: '2022-05-01',
                outcome: 'Approved',
                responses: [
                    { lineageKey: L1, text: 'One answer one.', selfAssessment: 'Met' },
                    { lineageKey: L2, text: 'One answer two.' },
                    { lineageKey: RETIRED, text: 'A retired standard.' },
                ],
                commentary: [
                    { lineageKey: L1, author: 'Past Reviewer', writtenOn: '2022-03-01', text: 'Log confirmed.', type: 'Finding' },
                    { lineageKey: RETIRED, author: 'Past Reviewer', writtenOn: '2022-03-01', text: 'On a retired standard.' },
                    { lineageKey: null, author: 'Past Reviewer', writtenOn: '2022-03-02', text: 'Overall tidy.' },
                ],
                documents: [{ file: 'docs/minutes-2022.txt', requirement: 'Board Minutes' }],
            },
            {
                key: 'a-2',
                subjectKey: 's-two',
                versionLabel: '2026',
                submittedOn: '2023-02-01',
                decidedOn: null,
                outcome: null,
                responses: [{ lineageKey: L1, text: 'Two answer one.' }],
                commentary: [],
                documents: [],
            },
            {
                key: 'a-3',
                subjectKey: 's-one',
                versionLabel: '2026',
                submittedOn: '2025-02-01',
                decidedOn: '2025-05-01',
                outcome: 'Approved',
                responses: [{ lineageKey: L1, text: 'Three answer one.' }],
                commentary: [{ lineageKey: L2, author: 'Second Reviewer', writtenOn: '2025-03-01', text: 'Training current.' }],
                documents: [{ file: 'docs/minutes-2025.txt', requirement: 'Board Minutes' }],
            },
        ],
        credentials: [
            { key: 'c-1', subjectKey: 's-one', credentialNumber: 'SMP-2026-00002', versionLabel: '2026', issuedOn: '2025-05-01', expiresOn: '2028-05-01', status: 'Active', applicationKey: 'a-3' },
        ],
    };
}

const files = async (name: string): Promise<Buffer> => Buffer.from(`Contents of ${name}`);

function input(b: ImportBundleV1, hash = 'hash-1') {
    return { Bundle: b, Files: files, OrganizationID: ORG_ID, ImportedBy: ADMIN, ContentHash: hash };
}

async function refusal(run: () => Promise<unknown>): Promise<readonly string[]> {
    try {
        await run();
    } catch (err: unknown) {
        if (err instanceof ImportRefusedError) return err.Problems;
        throw err;
    }
    throw new Error('expected the import to be refused');
}

describe('ImporterWorker', () => {
    it('reports every shape problem together and writes nothing', async () => {
        const data = new MemoryImportData(program());
        const valid = bundle();
        const broken: ImportBundleV1 = {
            ...valid,
            program: '',
            subjects: [{ key: '', displayName: '' }],
            applications: [{ ...valid.applications[0], submittedOn: 'last spring', subjectKey: 'nobody' }],
        };
        const problems = await refusal(() => new ImporterWorker(data).Run(input(broken)));
        expect(problems.length).toBeGreaterThanOrEqual(3);
        expect(data.Batches).toHaveLength(0);
    });

    it('refuses an unknown version label, a number collision and an unreadable file together, writing nothing', async () => {
        const data = new MemoryImportData(program());
        data.ExistingNumbers = ['smp-2026-00002'];
        const b = bundle();
        b.applications[1].versionLabel = '1999';
        b.applications[2].documents.push({ file: 'docs/missing.txt' });
        const failing = async (name: string): Promise<Buffer> => {
            if (name === 'docs/missing.txt') throw new Error('ENOENT');
            return files(name);
        };
        const problems = await refusal(() => new ImporterWorker(data).Run({ ...input(b), Files: failing }));
        expect(problems).toContain('No version 1999 of Sample Program exists.');
        expect(problems).toContain('Credential number SMP-2026-00002 already exists.');
        expect(problems.some((p) => p.includes('docs/missing.txt could not be read'))).toBe(true);
        expect(data.Batches).toHaveLength(0);
        expect(data.Subjects).toHaveLength(0);
        expect(data.StoredFiles.size).toBe(0);
    });

    it('refuses a bundle for another organization and an unknown program', async () => {
        const data = new MemoryImportData(program());
        expect(await refusal(() => new ImporterWorker(data).Run(input({ ...bundle(), organization: 'Other Body' })))).toEqual(['This bundle is for "Other Body", not "Sample Body".']);
        expect(await refusal(() => new ImporterWorker(data).Run(input({ ...bundle(), program: 'Nope' })))).toEqual(['No program named Nope exists in Sample Body.']);
        expect(await refusal(() => new ImporterWorker(data).Run({ ...input(bundle()), OrganizationID: randomUUID() }))).toEqual(['The organization named for the import does not exist.']);
    });

    it('imports with counts, lists unmatched lineage, matches an existing subject and records the administrator', async () => {
        const data = new MemoryImportData(program());
        data.Subjects.push({ ID: 'live-subject', BatchID: null, Key: null, DisplayName: 'rowan ellery', Status: 'Active' });
        const counts = await new ImporterWorker(data).Run(input(bundle()));
        expect(counts.Outcome).toBe('Imported');
        expect(counts.SubjectsCreated).toBe(1);
        expect(counts.SubjectsMatched).toBe(1);
        expect(counts.MatchedSubjects).toEqual([{ Key: 's-two', SubjectID: 'live-subject' }]);
        expect(counts.ApplicationsCreated).toBe(3);
        expect(counts.ResponsesCreated).toBe(4);
        expect(counts.SkippedResponses).toEqual([{ ApplicationKey: 'a-1', LineageKey: RETIRED }]);
        expect(counts.ObservationsCreated).toBe(3);
        expect(counts.SkippedCommentary).toEqual([{ ApplicationKey: 'a-1', LineageKey: RETIRED }]);
        expect(counts.DecisionsCreated).toBe(2);
        expect(counts.DocumentsCreated).toBe(2);
        expect(counts.CredentialsCreated).toBe(1);
        expect(counts.CyclesCreated).toBe(1);
        expect(data.Subjects.find((s) => s.Key === 's-one')?.Status).toBe('Active');
        expect(data.Applications.find((a) => a.Key === 'a-2')).toMatchObject({ Status: 'Closed', SubjectID: 'live-subject' });
        expect(data.Observations.filter((o) => o.StandardID == null)).toHaveLength(1);
        // The earlier minutes are superseded by the later application's minutes for the same requirement.
        expect(data.Documents.map((d) => d.Superseded)).toEqual([true, false]);
        expect(data.Batches[0].ImportedByUserID).toBe(ADMIN.ID);
    });

    it('creates a subject with no current credential Inactive', async () => {
        const data = new MemoryImportData(program());
        await new ImporterWorker(data).Run(input(bundle()));
        expect(data.Subjects.find((s) => s.Key === 's-two')?.Status).toBe('Inactive');
    });

    it('imports the same bundle once', async () => {
        const data = new MemoryImportData(program());
        await new ImporterWorker(data).Run(input(bundle()));
        const again = await new ImporterWorker(data).Run(input(bundle()));
        expect(again.Outcome).toBe('Already Imported');
        expect(again.ApplicationsCreated).toBe(3);
        expect(data.Applications).toHaveLength(3);
        expect(data.Credentials).toHaveLength(1);
    });

    it('resumes after a stop following the second of three applications with no duplicate', async () => {
        const data = new MemoryImportData(program());
        data.Subjects.push({ ID: 'live-subject', BatchID: null, Key: null, DisplayName: 'Rowan Ellery', Status: 'Active' });
        let seen = 0;
        const stop = new Error('server stopped');
        await expect(
            new ImporterWorker(data, {
                AfterApplication: async () => {
                    seen++;
                    if (seen === 2) throw stop;
                },
            }).Run(input(bundle())),
        ).rejects.toBe(stop);
        expect(data.Applications).toHaveLength(2);
        expect(data.Batches[0].Status).toBe('Running');

        const counts = await new ImporterWorker(data).Run(input(bundle()));
        expect(counts.Outcome).toBe('Imported');
        expect(data.Batches).toHaveLength(1);
        expect(data.Subjects).toHaveLength(2);
        expect(data.Applications).toHaveLength(3);
        expect(data.Responses).toHaveLength(4);
        expect(data.Observations).toHaveLength(3);
        expect(data.Credentials).toHaveLength(1);
        expect(counts.SubjectsCreated).toBe(1);
        expect(counts.SubjectsMatched).toBe(1);
        expect(counts.ApplicationsCreated).toBe(3);
        expect(counts.ResponsesCreated).toBe(4);
    });

    it('removes the stored files of an application whose transaction failed, and resumes', async () => {
        const data = new MemoryImportData(program());
        const boom = new Error('stopped inside the transaction');
        let failed = false;
        await expect(
            new ImporterWorker(data, {
                AfterApplicationFilesStored: async (key) => {
                    if (key === 'a-3' && !failed) {
                        failed = true;
                        throw boom;
                    }
                },
            }).Run(input(bundle())),
        ).rejects.toBe(boom);
        expect(data.Applications).toHaveLength(2);
        expect(data.StoredFiles.size).toBe(1);
        await new ImporterWorker(data).Run(input(bundle()));
        expect(data.Applications).toHaveLength(3);
        expect(data.StoredFiles.size).toBe(2);
        expect(new Set(data.Documents.map((d) => d.FileID))).toEqual(data.StoredFiles);
    });

    it('refuses two current credentials for one subject', async () => {
        const data = new MemoryImportData(program());
        const b = bundle();
        b.credentials.push({ ...b.credentials[0], key: 'c-2', credentialNumber: 'SMP-2026-00009' });
        expect(await refusal(() => new ImporterWorker(data).Run(input(b)))).toEqual(['Subject s-one has more than one current credential.']);
    });

    it('importer creates the space open then closes it', async () => {
        const application = MakeEntity(mjBizAppsCredentialingApplicationEntity, 'MJ_BizApps_Credentialing: Applications', {
            Status: 'Closed',
            IsHistorical: true,
            ClosedAt: null,
        });
        const closedAt = new Date('2019-05-31T00:00:00Z');
        const seenAtSave: Array<Date | null> = [];

        await SaveImportedApplication(application, closedAt, async () => {
            seenAtSave.push(application.ClosedAt);
        });

        expect(seenAtSave).toEqual([null, closedAt]);
    });

    it('importer saves a decided application once, open', async () => {
        const application = MakeEntity(mjBizAppsCredentialingApplicationEntity, 'MJ_BizApps_Credentialing: Applications', {
            Status: 'Decided',
            IsHistorical: true,
            ClosedAt: null,
        });
        const seenAtSave: Array<Date | null> = [];

        await SaveImportedApplication(application, null, async () => {
            seenAtSave.push(application.ClosedAt);
        });

        expect(seenAtSave).toEqual([null]);
    });
});
