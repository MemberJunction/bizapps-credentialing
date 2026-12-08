/**
 * Server-side subclass of ProgramOutcome — a program's decision outcome vocabulary entry.
 * Its program never changes. Once any decision references the row, its definition fields
 * (`Code`, `Disposition`, `Standing`, `RequiresConditions`) are frozen and delete is refused,
 * allowing only `Label`, `Sequence` and `IsActive` changes.
 *
 * Written only inside one of the application's own operations (guards/OperationWrite.ts). Any
 * other save or delete is refused for every caller (guards/ReviewRow.ts), so the generated
 * GraphQL mutations are not a write path.
 */
import { BaseEntity, LogError, RunView, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingProgramOutcomeEntity } from '@mj-biz-apps/credentialing-entities';
import { LockedWrite } from './guards/LockedWrite.js';
import { ParentVersionLoader } from './guards/ParentVersionLoader.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';
import { SystemUser } from './guards/SystemUser.js';

/** What a writer is told when changing definition fields or deleting an outcome referenced by a decision. */
export const PROGRAM_OUTCOME_USED_REASON = 'This outcome is used by a decision. Turn it off instead.';

/** Fields that freeze once any Decision references this ProgramOutcome; Label, Sequence and IsActive remain editable. */
const DEFINITION_FIELDS: readonly string[] = ['Code', 'Disposition', 'Standing', 'RequiresConditions'];

const USAGE_CHECK_PURPOSE = 'Checking whether a decision uses this program outcome';

@RegisterClass(BaseEntity, CredentialingEntity.ProgramOutcome)
export class ProgramOutcomeEntityServer extends mjBizAppsCredentialingProgramOutcomeEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.saveRules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.deleteRules(), () => super.Delete(options));
    }

    private saveRules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            Check: () => this.saveRefusal(),
        };
    }

    private deleteRules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            Check: () => this.deleteRefusal(),
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ProgramID', this.ProgramID, (v) => (this.ProgramID = v));
    }

    private async saveRefusal(): Promise<string | null> {
        const program = await ParentVersionLoader.LoadProgram(this.ProgramID, this.ActiveUser, LockedWrite.ProviderOf(this));
        if (program == null) {
            return NOT_FOUND_REASON;
        }
        if (this.IsSaved && LockedWrite.AnyChanged(this, DEFINITION_FIELDS)) {
            if (await this.isUsedByDecision()) {
                return PROGRAM_OUTCOME_USED_REASON;
            }
        }
        return null;
    }

    private async deleteRefusal(): Promise<string | null> {
        const program = await ParentVersionLoader.LoadProgram(this.ProgramID, this.ActiveUser, LockedWrite.ProviderOf(this));
        if (program == null) {
            return NOT_FOUND_REASON;
        }
        if (await this.isUsedByDecision()) {
            return PROGRAM_OUTCOME_USED_REASON;
        }
        return null;
    }

    private async isUsedByDecision(): Promise<boolean> {
        if (!IsValidUUID(this.ID)) {
            return false;
        }
        const res = await RunView.FromMetadataProvider(LockedWrite.ProviderOf(this)).RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter: `ProgramOutcomeID = '${EscapeSQLString(this.ID)}'`,
                Fields: ['ID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            SystemUser.Get(USAGE_CHECK_PURPOSE),
        );
        if (!res.Success) {
            LogError(`Checking decisions referencing program outcome ${this.ID} failed: ${res.ErrorMessage}`);
            return true;
        }
        return res.Results.length > 0;
    }
}
