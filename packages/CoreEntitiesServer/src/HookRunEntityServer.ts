/**
 * Server-side subclass of HookRun — one execution of a ProgramVersionHook. Its hook, subject,
 * trigger anchor (application, credential or cycle) and trigger key never change; the subject is
 * always its parent's.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingHookRunEntity } from '@mj-biz-apps/credentialing-entities';
import { ApplicantRow } from './guards/ApplicantRow.js';
import { ReviewRow, type ReviewRowRules, type SubjectParent } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.HookRun)
export class HookRunEntityServer extends mjBizAppsCredentialingHookRunEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        const parent = this.resolveParent();
        return {
            Restore: () => this.restoreImmutables(),
            ...(this.ApplicationID != null ? { ApplicationID: () => this.ApplicationID } : {}),
            ...(parent != null ? { Parent: parent } : { Check: async () => NOT_FOUND_REASON }),
        };
    }

    private resolveParent(): SubjectParent | null {
        if (this.ApplicationID != null) {
            return { EntityName: CredentialingEntity.Application, ID: () => this.ApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) };
        }
        if (this.CredentialID != null) {
            return { EntityName: CredentialingEntity.Credential, ID: () => this.CredentialID, Assign: (subjectID) => (this.SubjectID = subjectID) };
        }
        if (this.CycleID != null) {
            return { EntityName: CredentialingEntity.Cycle, ID: () => this.CycleID, Assign: (subjectID) => (this.SubjectID = subjectID) };
        }
        return null;
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ProgramVersionHookID', this.ProgramVersionHookID, (v) => (this.ProgramVersionHookID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'TriggerKey', this.TriggerKey, (v) => (this.TriggerKey = v));
        const keptApp = ApplicantRow.Kept(this, 'ApplicationID', this.ApplicationID);
        if (!UUIDsEqual(keptApp, this.ApplicationID)) this.ApplicationID = keptApp;
        const keptCred = ApplicantRow.Kept(this, 'CredentialID', this.CredentialID);
        if (!UUIDsEqual(keptCred, this.CredentialID)) this.CredentialID = keptCred;
        const keptCycle = ApplicantRow.Kept(this, 'CycleID', this.CycleID);
        if (!UUIDsEqual(keptCycle, this.CycleID)) this.CycleID = keptCycle;
    }
}
