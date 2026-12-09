/**
 * Server-side subclass of ReviewRunStandard — the checkpoint of one standard within a review
 * run. Append-only: written once, in the transaction of that standard's rows.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingReviewRunStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** The state columns an append-only row may still change (plan Task 3); every other column is fixed once written. */
const MUTABLE_FIELDS: readonly string[] = [];

@RegisterClass(BaseEntity, CredentialingEntity.ReviewRunStandard)
export class ReviewRunStandardEntityServer extends mjBizAppsCredentialingReviewRunStandardEntity {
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
            Parent: { EntityName: CredentialingEntity.ReviewRun, ID: () => this.ReviewRunID, Assign: (subjectID) => (this.SubjectID = subjectID) },
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ReviewRunID', this.ReviewRunID, (v) => (this.ReviewRunID = v));
        ReviewRow.KeepText(this, 'StandardID', this.StandardID, (v) => (this.StandardID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
    }
}
