/**
 * Server-side subclass of Credential — an issued credential (BR-10). Its holder (`SubjectID`) and
 * program never change; its number and sequence number are fixed once written; `Revoked` is
 * terminal. A credential issued from an application takes that application's subject.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, CredentialRules } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingCredentialEntity } from '@mj-biz-apps/credentialing-entities';
import { MintVerificationToken } from './decisions/VerificationToken.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

/** What a writer is told when it changes an issued credential's number (BR-10). */
export const CREDENTIAL_NUMBER_FIXED_REASON = 'A credential number never changes.';

/** The columns that make up a credential's number. */
const NUMBER_FIELDS: readonly string[] = ['CredentialNumber', 'SequenceNumber'];

@RegisterClass(BaseEntity, CredentialingEntity.Credential)
export class CredentialEntityServer extends mjBizAppsCredentialingCredentialEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => {
            this.ensureVerificationToken();
            return super.Save(options);
        });
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => super.Delete(options));
    }

    private rules(): ReviewRowRules {
        const rules: ReviewRowRules = {
            Restore: () => this.restoreImmutables(),
            Check: async () => this.saveRefusal(),
        };
        if (this.IssuingApplicationID != null) {
            rules.Parent = { EntityName: CredentialingEntity.Application, ID: () => this.IssuingApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) };
        }
        return rules;
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'ProgramID', this.ProgramID, (v) => (this.ProgramID = v));
        ReviewRow.KeepText(this, 'IssuingApplicationID', this.IssuingApplicationID, (v) => (this.IssuingApplicationID = v));
    }

    /** Mints a verification token for any credential saved without one, preserving loaded tokens and explicit re-mints. */
    private ensureVerificationToken(): void {
        if (this.VerificationToken != null && this.VerificationToken.trim().length > 0) {
            return;
        }
        const kept = LockedWrite.LoadedString(this, 'VerificationToken');
        this.VerificationToken = kept != null && kept.trim().length > 0 ? kept : MintVerificationToken();
    }

    /** BR-10: the number is fixed once written, and a revoked credential's status never changes again. */
    private saveRefusal(): string | null {
        if (!this.IsSaved) {
            return null;
        }
        if (LockedWrite.AnyChanged(this, NUMBER_FIELDS)) {
            return CREDENTIAL_NUMBER_FIXED_REASON;
        }
        if (LockedWrite.LoadedString(this, 'Status') === 'Revoked' && LockedWrite.AnyChanged(this, ['Status'])) {
            return LockedWrite.ReasonOf(CredentialRules.CanChangeStatus('Revoked', this.Status, null));
        }
        return null;
    }
}
