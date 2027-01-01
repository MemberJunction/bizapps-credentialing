/**
 * Server-side subclass of AgreementStatistic — the agreement statistics of one lineage of a
 * program for one period. Written by the server only.
 *
 * Written only inside one of the application's own operations (guards/OperationWrite.ts). Any other
 * save or delete is refused for every caller (guards/ReviewRow.ts), so the generated GraphQL mutations
 * are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingAgreementStatisticEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.AgreementStatistic)
export class AgreementStatisticEntityServer extends mjBizAppsCredentialingAgreementStatisticEntity {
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
        ReviewRow.KeepText(this, 'ProgramID', this.ProgramID, (v) => (this.ProgramID = v));
        ReviewRow.KeepText(this, 'LineageKey', this.LineageKey, (v) => (this.LineageKey = v));
        ReviewRow.KeepText(this, 'Period', this.Period, (v) => (this.Period = v));
    }
}
