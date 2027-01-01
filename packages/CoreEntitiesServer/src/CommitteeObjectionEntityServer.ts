/**
 * Server-side subclass of CommitteeObjection — a committee member's objection to an application.
 * Append-only: only its resolution is recorded later; the note never changes.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingCommitteeObjectionEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** The state columns an append-only row may still change (plan Task 3); every other column is fixed once written. */
const MUTABLE_FIELDS: readonly string[] = ['Status', 'Outcome', 'ResolvedByUserID', 'ResolvedAt'];

@RegisterClass(BaseEntity, CredentialingEntity.CommitteeObjection)
export class CommitteeObjectionEntityServer extends mjBizAppsCredentialingCommitteeObjectionEntity {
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
            ApplicationID: () => this.ApplicationID,
            Parent: { EntityName: CredentialingEntity.Application, ID: () => this.ApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) },
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ApplicationID', this.ApplicationID, (v) => (this.ApplicationID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'RaisedByUserID', this.RaisedByUserID, (v) => (this.RaisedByUserID = v));
    }
}
