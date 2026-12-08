/**
 * Server-side subclass of ProgramVersionStage — an enabled optional stage of a version's stage plan.
 * Edited only on a Draft version the caller can read, stays in its version, and writes run under
 * the version's authoring lock (guards/AuthoringLock.ts).
 */
import {
    BaseEntity,
    LogError,
    ValidationResult,
    type EntityDeleteOptions,
    type EntitySaveOptions,
    type IMetadataProvider,
} from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingProgramVersionStageEntity } from '@mj-biz-apps/credentialing-entities';
import { LockedWrite } from './guards/LockedWrite.js';
import { VersionTree } from './guards/VersionTree.js';

const SOURCE = 'ProgramVersionStageEntityServer';

@RegisterClass(BaseEntity, CredentialingEntity.ProgramVersionStage)
export class ProgramVersionStageEntityServer extends mjBizAppsCredentialingProgramVersionStageEntity {
    /** Async validation carries the rules, so it must run on every save. */
    public override get DefaultSkipAsyncValidation(): boolean {
        return false;
    }

    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return LockedWrite.Run(this, this.IsSaved ? 'update' : 'create', async () => {
            await this.AcquireAuthoringLocks();
            return super.Save(options);
        });
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return LockedWrite.Run(this, 'delete', async () => {
            await this.AcquireAuthoringLocks();
            const refusal = await this.deleteRefusal();
            if (refusal != null) {
                LockedWrite.Refuse(this, 'delete', refusal);
                return false;
            }
            return super.Delete(options);
        });
    }

    public override async ValidateAsync(): Promise<ValidationResult> {
        const result = await super.ValidateAsync();
        try {
            const refusal = await this.saveRefusal();
            if (refusal != null) {
                LockedWrite.Fail(result, SOURCE, refusal);
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            LogError(`${SOURCE}: checking program version stage ${this.ID ?? '(new)'} failed: ${msg}`);
            LockedWrite.Fail(result, SOURCE, `The stage setting was not saved: its rules could not be checked (${msg}).`);
        }
        return result;
    }

    /** Takes the version lock, the version resolved as the caller (none when it is unreadable). */
    protected async AcquireAuthoringLocks(): Promise<void> {
        const versionID = this.IsSaved ? LockedWrite.LoadedString(this, 'ProgramVersionID') : this.ProgramVersionID;
        await VersionTree.LockVersion(versionID, this.ActiveUser, this.provider);
    }

    private get provider(): IMetadataProvider {
        return LockedWrite.ProviderOf(this);
    }

    private async saveRefusal(): Promise<string | null> {
        if (this.IsSaved) {
            const stale = await LockedWrite.StaleReason(
                CredentialingEntity.ProgramVersionStage,
                this.ID,
                this.__mj_UpdatedAt,
                this.ActiveUser,
                this.provider,
            );
            if (stale != null) return stale;
            if (LockedWrite.AnyChanged(this, ['ProgramVersionID'])) return 'A stage setting cannot be moved to another version.';
        }
        return VersionTree.EditRefusal(this.ProgramVersionID, this.ActiveUser, this.provider);
    }

    private async deleteRefusal(): Promise<string | null> {
        const stale = await LockedWrite.StaleReason(
            CredentialingEntity.ProgramVersionStage,
            this.ID,
            this.__mj_UpdatedAt,
            this.ActiveUser,
            this.provider,
        );
        if (stale != null) {
            return stale;
        }
        return VersionTree.EditRefusal(this.ProgramVersionID, this.ActiveUser, this.provider);
    }
}
