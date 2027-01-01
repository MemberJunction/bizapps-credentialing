/**
 * Server-side subclass of DecisionConditionStandard — links a condition to a standard lineage key.
 * Its condition, subject and lineage key never change, and writes follow the decision content
 * freeze (Draft only).
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, LogError, RunView, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, DecisionRules, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingDecisionConditionStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { DecisionEntityServer } from './DecisionEntityServer.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.DecisionConditionStandard)
export class DecisionConditionStandardEntityServer extends mjBizAppsCredentialingDecisionConditionStandardEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            Parent: { EntityName: CredentialingEntity.DecisionCondition, ID: () => this.DecisionConditionID, Assign: (subjectID) => (this.SubjectID = subjectID) },
            Check: () => this.decisionRefusal(),
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'DecisionConditionID', this.DecisionConditionID, (v) => (this.DecisionConditionID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'StandardLineageKey', this.StandardLineageKey, (v) => (this.StandardLineageKey = v));
    }

    /** Follows the decision content freeze: only editable while the owning decision is a Draft. */
    private async decisionRefusal(): Promise<string | null> {
        if (!IsValidUUID(this.DecisionConditionID)) {
            return NOT_FOUND_REASON;
        }
        const condRes = await RunView.FromMetadataProvider(LockedWrite.ProviderOf(this)).RunView<{ DecisionID: string }>(
            {
                EntityName: CredentialingEntity.DecisionCondition,
                ExtraFilter: `ID = '${EscapeSQLString(this.DecisionConditionID)}'`,
                Fields: ['DecisionID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            this.ActiveUser,
        );
        if (!condRes.Success) {
            LogError(`Reading parent decision of condition ${this.DecisionConditionID} failed: ${condRes.ErrorMessage}`);
            return NOT_FOUND_REASON;
        }
        const decisionID = condRes.Results[0]?.DecisionID ?? null;
        const status = await DecisionEntityServer.StatusOf(this, this.ActiveUser, decisionID);
        if (status == null) {
            return NOT_FOUND_REASON;
        }
        return LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: status }));
    }
}
