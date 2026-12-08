/**
 * Server-side subclass of EvaluationMatch — one judged pair of a replay evaluation. Append-only:
 * never changed once written.
 *
 * Written only inside one of the application's own operations (guards/OperationWrite.ts). Any other
 * save or delete is refused for every caller (guards/ReviewRow.ts), so the generated GraphQL mutations
 * are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingEvaluationMatchEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** The state columns an append-only row may still change (plan Task 3); every other column is fixed once written. */
const MUTABLE_FIELDS: readonly string[] = [];

@RegisterClass(BaseEntity, CredentialingEntity.EvaluationMatch)
export class EvaluationMatchEntityServer extends mjBizAppsCredentialingEvaluationMatchEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            AppendOnlyMutable: MUTABLE_FIELDS,
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'EvaluationRunID', this.EvaluationRunID, (v) => (this.EvaluationRunID = v));
        ReviewRow.KeepText(this, 'LineageKey', this.LineageKey, (v) => (this.LineageKey = v));
    }
}
