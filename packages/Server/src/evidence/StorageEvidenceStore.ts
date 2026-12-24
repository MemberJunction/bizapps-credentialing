import { randomUUID } from 'node:crypto';
import { CompositeKey, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import type { MJFileEntity, MJFileStorageAccountEntity } from '@memberjunction/core-entities';
import { FileStorageEngine, StorageObjectKeyOf, type FileStorageBase } from '@memberjunction/storage';
import {
    CredentialingServices,
    EVIDENCE_OBJECT_PREFIX,
    LETTER_OBJECT_PREFIX,
    SystemUser,
    type EvidenceStore,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { UUIDsEqual } from '@memberjunction/global';

const FILES_ENTITY = 'MJ: Files';

/** The `MJ: Files` columns the store reads. */
type FileRow = Pick<MJFileEntity, 'ID' | 'Name' | 'ProviderID' | 'ProviderKey'>;

/** The two driver calls removal uses. */
export type EvidenceObjectDriver = Pick<FileStorageBase, 'DeleteObject' | 'ObjectExists'>;

/**
 * Deletes one stored object and then, only when the object is gone, its row (`deleteRow`). True when
 * both are gone. `FileStorageBase.DeleteObject` (MJ v6.2.2) returns false on a failure, and the drivers
 * differ on an object that is already absent: the S3, Google Cloud, Box, Dropbox, Google Drive,
 * SharePoint and local-disk drivers return true, but Azure's `deleteIfExists` returns false. So a
 * false answer is checked with `ObjectExists`: an object that no longer exists does not hold its row
 * back forever; one that still exists keeps its row, so a later sweep tries it again.
 */
export async function RemoveEvidenceFile(driver: EvidenceObjectDriver, objectKey: string, deleteRow: () => Promise<void>): Promise<boolean> {
    if (!(await driver.DeleteObject(objectKey)) && (await driver.ObjectExists(objectKey))) {
        LogError(`StorageEvidenceStore: the storage provider did not delete ${objectKey}; its MJ: Files row is kept for the next sweep.`);
        return false;
    }
    await deleteRow();
    return true;
}

/** Runs `remove` for each candidate, logging one that throws and going on; returns how many were removed. */
export async function RemoveEachCandidate<T extends { ID: string }>(candidates: readonly T[], remove: (candidate: T) => Promise<boolean>): Promise<number> {
    let removed = 0;
    for (const candidate of candidates) {
        try {
            if (await remove(candidate)) {
                removed++;
            }
        } catch (err: unknown) {
            LogError(`StorageEvidenceStore: removing the orphaned file ${candidate.ID} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    return removed;
}

/**
 * The server's {@link EvidenceStore}: evidence bytes kept through MJ Storage, on ONE storage account
 * named by configuration (`EvidenceStorageAccountName`), as the system user. The account is always
 * named explicitly — never MJ Storage's "first active account" fallback
 * (`FileStorageEngine.ResolveStorageAccount`) — and every object is written under
 * {@link EVIDENCE_OBJECT_PREFIX}; decision letters under {@link LETTER_OBJECT_PREFIX}, which the
 * evidence calls never list, read or remove. A file ID that is not an object of the called prefix on
 * that account is neither read nor removed.
 *
 * No credentialing role holds a permission on `MJ: Files` (plan Decision 5): applicants and staff
 * reach the bytes only through this app's authorizing route. Each call runs on a provider of its
 * own (`CredentialingServices.InBackground`), so a store call never joins a request's transaction.
 */
export class StorageEvidenceStore implements EvidenceStore {
    public constructor(private readonly accountName: string) {}

    public async Put(bytes: Buffer, fileName: string, contentType: string): Promise<{ FileID: string }> {
        return this.putUnder(EVIDENCE_OBJECT_PREFIX, bytes, fileName, contentType, 'Storing an evidence file');
    }

    public async Get(fileID: string): Promise<Buffer> {
        return this.getUnder(EVIDENCE_OBJECT_PREFIX, fileID, 'Reading an evidence file');
    }

    public async Remove(fileID: string): Promise<void> {
        await this.removeUnder(EVIDENCE_OBJECT_PREFIX, fileID, 'Removing an evidence file');
    }

    public async RemoveOrphans(olderThanMinutes: number, referencedFileIDs: (candidateIDs: string[]) => Promise<Set<string>>): Promise<number> {
        const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
        return this.removeOrphansUnder(EVIDENCE_OBJECT_PREFIX, cutoff, referencedFileIDs, 'Removing orphaned evidence files');
    }

    /** A signed decision's letter, under {@link LETTER_OBJECT_PREFIX} (review plan Task 14). */
    public async PutLetter(bytes: Buffer, fileName: string): Promise<{ FileID: string }> {
        return this.putUnder(LETTER_OBJECT_PREFIX, bytes, fileName, 'application/pdf', 'Storing a decision letter');
    }

    public async GetLetter(fileID: string): Promise<Buffer> {
        return this.getUnder(LETTER_OBJECT_PREFIX, fileID, 'Reading a decision letter');
    }

    public async RemoveLetter(fileID: string): Promise<void> {
        await this.removeUnder(LETTER_OBJECT_PREFIX, fileID, 'Removing a decision letter');
    }

    public async RemoveLetterOrphans(createdBefore: Date, referencedFileIDs: (candidateIDs: string[]) => Promise<Set<string>>): Promise<number> {
        return this.removeOrphansUnder(LETTER_OBJECT_PREFIX, createdBefore, referencedFileIDs, 'Removing orphaned decision letters');
    }

    private async putUnder(prefix: string, bytes: Buffer, fileName: string, contentType: string, purpose: string): Promise<{ FileID: string }> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = StorageEvidenceStore.system(purpose);
            const account = await this.account(provider, system);
            const result = await FileStorageEngine.Instance.UploadFile({
                content: bytes,
                fileName,
                mimeType: contentType,
                contextUser: system,
                storageAccountId: account.ID,
                pathPrefix: `${prefix}${new Date().toISOString().slice(0, 10)}/${randomUUID()}`,
                provider,
            });
            return { FileID: result.FileID };
        });
    }

    private async getUnder(prefix: string, fileID: string, purpose: string): Promise<Buffer> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = StorageEvidenceStore.system(purpose);
            const account = await this.account(provider, system);
            const file = await StorageEvidenceStore.fileRow(fileID, provider, system);
            if (file == null || !StorageEvidenceStore.isStoreObject(file, account, prefix)) {
                throw new Error(`File ${fileID} is not a ${prefix} file of the storage account "${this.accountName}".`);
            }
            const driver = await FileStorageEngine.Instance.GetDriver(account.ID, system);
            return driver.GetObject({ fullPath: StorageObjectKeyOf(file) });
        });
    }

    private async removeUnder(prefix: string, fileID: string, purpose: string): Promise<void> {
        try {
            await CredentialingServices.InBackground(async (provider) => {
                const system = StorageEvidenceStore.system(purpose);
                await this.removeOne(prefix, fileID, await this.account(provider, system), provider, system);
            });
        } catch (err: unknown) {
            LogError(`StorageEvidenceStore: removing file ${fileID} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    private async removeOrphansUnder(
        prefix: string,
        createdBefore: Date,
        referencedFileIDs: (candidateIDs: string[]) => Promise<Set<string>>,
        purpose: string,
    ): Promise<number> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = StorageEvidenceStore.system(purpose);
            const account = await this.account(provider, system);
            const candidates = await StorageEvidenceStore.orphanCandidates(account, prefix, createdBefore, provider, system);
            if (candidates.length === 0) {
                return 0;
            }
            const referenced = new Set([...(await referencedFileIDs(candidates.map((c) => c.ID)))].map((id) => id.toLowerCase()));
            const orphans = candidates.filter((file) => !referenced.has(file.ID.toLowerCase()));
            return RemoveEachCandidate(orphans, (file) => this.removeOne(prefix, file.ID, account, provider, system));
        });
    }

    /**
     * Deletes one evidence object and, once it is gone, its `MJ: Files` row ({@link RemoveEvidenceFile});
     * false when the ID names no evidence file of the account or the object is still stored.
     */
    private async removeOne(prefix: string, fileID: string, account: MJFileStorageAccountEntity, provider: IMetadataProvider, system: UserInfo): Promise<boolean> {
        const file = await provider.GetEntityObject<MJFileEntity>(FILES_ENTITY, system);
        if (!(await file.InnerLoad(CompositeKey.FromID(fileID))) || !StorageEvidenceStore.isStoreObject(file, account, prefix)) {
            return false;
        }
        const driver = await FileStorageEngine.Instance.GetDriver(account.ID, system);
        return RemoveEvidenceFile(driver, StorageObjectKeyOf(file), async () => {
            if (!(await file.Delete())) {
                throw new Error(`Deleting the MJ: Files row ${fileID} failed: ${file.LatestResult?.CompleteMessage ?? 'unknown error'}`);
            }
        });
    }

    /** The configured account, read as the system user; refreshed once when the cache does not hold it. */
    private async account(provider: IMetadataProvider, system: UserInfo): Promise<MJFileStorageAccountEntity> {
        const engine = FileStorageEngine.Instance;
        await engine.Config(false, system, provider);
        let account = engine.GetAccountByName(this.accountName);
        if (account == null) {
            await engine.RefreshAfterMiss(provider);
            account = engine.GetAccountByName(this.accountName);
        }
        if (account == null) {
            throw new Error(`The evidence storage account "${this.accountName}" does not exist (MJ: File Storage Accounts).`);
        }
        return account;
    }

    private static async fileRow(fileID: string, provider: IMetadataProvider, system: UserInfo): Promise<FileRow | null> {
        const result = await RunView.FromMetadataProvider(provider).RunView<FileRow>(
            { EntityName: FILES_ENTITY, ExtraFilter: `ID = '${fileID.replace(/'/g, "''")}'`, Fields: ['ID', 'Name', 'ProviderID', 'ProviderKey'], ResultType: 'simple', MaxRows: 1 },
            system,
        );
        if (!result.Success) {
            throw new Error(`Reading MJ: Files ${fileID} failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return result.Results[0] ?? null;
    }

    private static async orphanCandidates(account: MJFileStorageAccountEntity, prefix: string, createdBefore: Date, provider: IMetadataProvider, system: UserInfo): Promise<FileRow[]> {
        const cutoff = createdBefore.toISOString();
        const result = await RunView.FromMetadataProvider(provider).RunView<FileRow>(
            {
                EntityName: FILES_ENTITY,
                ExtraFilter: `ProviderID = '${account.ProviderID}' AND ProviderKey LIKE '${prefix}%' AND __mj_CreatedAt < '${cutoff}'`,
                Fields: ['ID', 'Name', 'ProviderID', 'ProviderKey'],
                ResultType: 'simple',
                IgnoreMaxRows: true,
            },
            system,
        );
        if (!result.Success) {
            throw new Error(`Listing ${prefix} files failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return result.Results ?? [];
    }

    /** Whether a file row is an object this store wrote under `prefix`: the account's provider and that prefix. */
    private static isStoreObject(file: FileRow, account: MJFileStorageAccountEntity, prefix: string): boolean {
        return UUIDsEqual(file.ProviderID, account.ProviderID) && (file.ProviderKey ?? '').startsWith(prefix);
    }

    private static system(purpose: string): UserInfo {
        return SystemUser.Get(purpose);
    }
}
