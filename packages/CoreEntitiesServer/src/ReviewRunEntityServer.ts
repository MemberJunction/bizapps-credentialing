/**
 * Server-side subclass of ReviewRun — one queued run of the AI review of an application. Its
 * application, subject and kind never change; the subject is always the application's.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingReviewRunEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** Every value of `Kind` (its CHECK constraint). */
const KINDS: readonly mjBizAppsCredentialingReviewRunEntity['Kind'][] = ['Review', 'Verify', 'Reply', 'Replay'];

@RegisterClass(BaseEntity, CredentialingEntity.ReviewRun)
export class ReviewRunEntityServer extends mjBizAppsCredentialingReviewRunEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        const rules: ReviewRowRules = {
            Restore: () => this.restoreImmutables(),
            Parent: { EntityName: CredentialingEntity.Application, ID: () => this.ApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) },
        };
        // BR-16 freezes the rows of a historical application, but a `Replay` run of an evaluation is not
        // imported history: it is the evaluation lane's own bookkeeping, claimed and finished like any
        // run (review plan Task 17). Its application, subject and kind stay fixed (restored above).
        if (this.isEvaluationRun()) {
            return rules;
        }
        return { ...rules, ApplicationID: () => this.ApplicationID };
    }

    /** A `Replay` run of an evaluation, as loaded (its kind is immutable, so the loaded kind is checked too). */
    private isEvaluationRun(): boolean {
        const loadedKind = this.IsSaved ? this.GetFieldByName('Kind')?.OldValue : this.Kind;
        return this.Kind === 'Replay' && loadedKind === 'Replay' && this.EvaluationRunID != null;
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ApplicationID', this.ApplicationID, (v) => (this.ApplicationID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepChoice(this, 'Kind', this.Kind, KINDS, (v) => (this.Kind = v));
    }
}
