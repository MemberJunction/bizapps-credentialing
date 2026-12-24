/**
 * Server-side subclass of ReportResponse — an applicant's response to a released team report.
 * Its team report, application, subject and submitter never change; the subject is always the
 * application's.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingReportResponseEntity } from '@mj-biz-apps/credentialing-entities';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

@RegisterClass(BaseEntity, CredentialingEntity.ReportResponse)
export class ReportResponseEntityServer extends mjBizAppsCredentialingReportResponseEntity {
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
            Parent: { EntityName: CredentialingEntity.Application, ID: () => this.ApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) },
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'TeamReportID', this.TeamReportID, (v) => (this.TeamReportID = v));
        ReviewRow.KeepText(this, 'ApplicationID', this.ApplicationID, (v) => (this.ApplicationID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepText(this, 'SubmittedByUserID', this.SubmittedByUserID, (v) => (this.SubmittedByUserID = v));
    }
}
