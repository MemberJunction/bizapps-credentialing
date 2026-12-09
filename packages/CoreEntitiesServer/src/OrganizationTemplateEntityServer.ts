/**
 * Server-side subclass of OrganizationTemplate — an organization's letter or certificate text.
 * Its organization and kind never change.
 *
 * Written only inside one of the application's own operations (guards/OperationWrite.ts). Any other
 * save or delete is refused for every caller (guards/ReviewRow.ts), so the generated GraphQL mutations
 * are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingOrganizationTemplateEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** Every value of `Kind` (its CHECK constraint). */
const KINDS: readonly mjBizAppsCredentialingOrganizationTemplateEntity['Kind'][] = ['Decision Letter', 'Certificate'];

@RegisterClass(BaseEntity, CredentialingEntity.OrganizationTemplate)
export class OrganizationTemplateEntityServer extends mjBizAppsCredentialingOrganizationTemplateEntity {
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
        ReviewRow.KeepText(this, 'AccreditingOrganizationID', this.AccreditingOrganizationID, (v) => (this.AccreditingOrganizationID = v));
        ReviewRow.KeepChoice(this, 'Kind', this.Kind, KINDS, (v) => (this.Kind = v));
    }
}
