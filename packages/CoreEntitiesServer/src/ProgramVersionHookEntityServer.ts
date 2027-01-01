/**
 * Server-side subclass of ProgramVersionHook — an automation hook bound to a program version.
 * Edited only on a Draft version the caller can read, stays in its version, stores its name trimmed,
 * and writes run under the version's authoring lock (guards/AuthoringLock.ts).
 *
 * Written only inside one of the application's own operations (guards/OperationWrite.ts). A hook
 * decides what the shared Credentialing Automation account runs, and `Credentialing.SaveHook` is where
 * its binding is checked (the internal actions, `HookRules.ValidateBinding`, an Active target), so any
 * other save or delete is refused for every caller, staff and the system user included: the generated
 * GraphQL mutations are not a write path.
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
import { CredentialingEntity, OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingProgramVersionHookEntity } from '@mj-biz-apps/credentialing-entities';
import { LockedWrite } from './guards/LockedWrite.js';
import { OperationWrite } from './guards/OperationWrite.js';
import { VersionTree } from './guards/VersionTree.js';

const SOURCE = 'ProgramVersionHookEntityServer';

@RegisterClass(BaseEntity, CredentialingEntity.ProgramVersionHook)
export class ProgramVersionHookEntityServer extends mjBizAppsCredentialingProgramVersionHookEntity {
    /** Async validation carries the rules, so it must run on every save. */
    public override get DefaultSkipAsyncValidation(): boolean {
        return false;
    }

    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        if (!OperationWrite.IsAllowed(this)) {
            LockedWrite.Refuse(this, this.IsSaved ? 'update' : 'create', OPERATION_ONLY_REASON);
            return false;
        }
        if ((!this.IsSaved || LockedWrite.AnyChanged(this, ['Name'])) && this.Name !== LockedWrite.Trimmed(this.Name)) {
            this.Name = LockedWrite.Trimmed(this.Name);
        }
        return LockedWrite.Run(this, this.IsSaved ? 'update' : 'create', async () => {
            await this.AcquireAuthoringLocks();
            return super.Save(options);
        });
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        if (!OperationWrite.IsAllowed(this)) {
            LockedWrite.Refuse(this, 'delete', OPERATION_ONLY_REASON);
            return false;
        }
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
            LogError(`${SOURCE}: checking program version hook ${this.ID ?? '(new)'} failed: ${msg}`);
            LockedWrite.Fail(result, SOURCE, `The hook was not saved: its rules could not be checked (${msg}).`);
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
                CredentialingEntity.ProgramVersionHook,
                this.ID,
                this.__mj_UpdatedAt,
                this.ActiveUser,
                this.provider,
            );
            if (stale != null) return stale;
            if (LockedWrite.AnyChanged(this, ['ProgramVersionID'])) return 'A hook cannot be moved to another version.';
        }
        const edit = await VersionTree.EditRefusal(this.ProgramVersionID, this.ActiveUser, this.provider);
        if (edit != null) {
            return edit;
        }
        if ((!this.IsSaved || LockedWrite.AnyChanged(this, ['Name'])) && LockedWrite.Trimmed(this.Name).length === 0) {
            return 'Enter a name for this hook.';
        }
        return null;
    }

    private async deleteRefusal(): Promise<string | null> {
        const stale = await LockedWrite.StaleReason(
            CredentialingEntity.ProgramVersionHook,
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
