/**
 * Server-side subclass of DecisionCondition — a condition attached to a decision. Its decision
 * and subject never change; the subject is always the decision's. Create, delete and content
 * fields (`Sequence`, `Body`, `DueOn`) follow the decision content freeze (Draft only), while
 * tracking fields (`Status`, `MonitoringApplicationID`, `ResolvedByUserID`, `ResolvedAt`,
 * `ResolutionNote`) remain writable after signing.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, DecisionRules, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingDecisionConditionEntity } from '@mj-biz-apps/credentialing-entities';
import { DecisionEntityServer } from './DecisionEntityServer.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** Content fields that freeze once the decision leaves Draft; tracking fields stay writable after signing. */
const CONTENT_FIELDS: readonly string[] = ['Sequence', 'Body', 'DueOn'];

@RegisterClass(BaseEntity, CredentialingEntity.DecisionCondition)
export class DecisionConditionEntityServer extends mjBizAppsCredentialingDecisionConditionEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.saveRules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.deleteRules(), () => super.Delete(options));
    }

    private saveRules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            Parent: { EntityName: CredentialingEntity.Decision, ID: () => this.DecisionID, Assign: (subjectID) => (this.SubjectID = subjectID) },
            Check: () => this.saveRefusal(),
        };
    }

    private deleteRules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            Parent: { EntityName: CredentialingEntity.Decision, ID: () => this.DecisionID, Assign: (subjectID) => (this.SubjectID = subjectID) },
            Check: () => this.decisionFreezeRefusal(),
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'DecisionID', this.DecisionID, (v) => (this.DecisionID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
    }

    private async saveRefusal(): Promise<string | null> {
        const status = await DecisionEntityServer.StatusOf(this, this.ActiveUser, this.DecisionID);
        if (status == null) {
            return NOT_FOUND_REASON;
        }
        if (!this.IsSaved || LockedWrite.AnyChanged(this, CONTENT_FIELDS)) {
            return LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: status }));
        }
        return null;
    }

    private async decisionFreezeRefusal(): Promise<string | null> {
        const status = await DecisionEntityServer.StatusOf(this, this.ActiveUser, this.DecisionID);
        if (status == null) {
            return NOT_FOUND_REASON;
        }
        return LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: status }));
    }
}
