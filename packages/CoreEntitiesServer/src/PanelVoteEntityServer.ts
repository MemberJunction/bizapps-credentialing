/**
 * Server-side subclass of PanelVote — one external election opened for an application in Committee
 * when `DecisionMode` is `Panel Vote`. Its application, subject, provider name and external
 * election ID never change; the subject is always its application's.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingPanelVoteEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.PanelVote)
export class PanelVoteEntityServer extends mjBizAppsCredentialingPanelVoteEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            ApplicationID: () => this.ApplicationID,
            Parent: {
                EntityName: CredentialingEntity.Application,
                ID: () => this.ApplicationID,
                Assign: (subjectID) => (this.SubjectID = subjectID),
            },
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ApplicationID', this.ApplicationID, (v) => (this.ApplicationID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'ProviderName', this.ProviderName, (v) => (this.ProviderName = v));
        ReviewRow.KeepText(this, 'ExternalElectionID', this.ExternalElectionID, (v) => (this.ExternalElectionID = v));
    }
}
