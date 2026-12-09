/**
 * Server-side subclass of DecisionScope — an organization site covered by a decision. Changed
 * only while its decision is a Draft (the decision content freeze); its decision, subject and
 * organization never change.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, DecisionRules, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingDecisionScopeEntity } from '@mj-biz-apps/credentialing-entities';
import { DecisionEntityServer } from './DecisionEntityServer.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.DecisionScope)
export class DecisionScopeEntityServer extends mjBizAppsCredentialingDecisionScopeEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            Parent: { EntityName: CredentialingEntity.Decision, ID: () => this.DecisionID, Assign: (subjectID) => (this.SubjectID = subjectID) },
            Check: () => this.decisionRefusal(),
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'DecisionID', this.DecisionID, (v) => (this.DecisionID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'OrganizationID', this.OrganizationID, (v) => (this.OrganizationID = v));
    }

    /** Follows the decision content freeze: only editable while the owning decision is a Draft. */
    private async decisionRefusal(): Promise<string | null> {
        const status = await DecisionEntityServer.StatusOf(this, this.ActiveUser, this.DecisionID);
        if (status == null) {
            return NOT_FOUND_REASON;
        }
        return LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: status }));
    }
}
