/**
 * Server-side subclass of SweepRun — the claim of one step of the hourly sweep for one slot, or the
 * marker of a renewal scoring run in progress (step `renewal-scores`, slot `running`), which is
 * deleted when the run ends. Its step and slot never change.
 *
 * Written only inside one of the application's own operations (guards/OperationWrite.ts). Any other
 * save or delete is refused for every caller (guards/ReviewRow.ts), so the generated GraphQL mutations
 * are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingSweepRunEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.SweepRun)
export class SweepRunEntityServer extends mjBizAppsCredentialingSweepRunEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'StepName', this.StepName, (v) => (this.StepName = v));
        ReviewRow.KeepText(this, 'Slot', this.Slot, (v) => (this.Slot = v));
        ReviewRow.KeepText(this, 'ClaimID', this.ClaimID, (v) => (this.ClaimID = v));
    }
}
