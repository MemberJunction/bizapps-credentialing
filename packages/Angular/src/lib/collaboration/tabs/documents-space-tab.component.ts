import { Component } from '@angular/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import { GetDocumentLibraryOperation, type DocumentLedger, type LibraryDocument } from '@mj-biz-apps/credentialing-core';
import { DocumentLibraryPage } from '../../applicant/documents/document-library.page';
import { RequirementLedgerComponent } from '../../applicant/documents/requirement-ledger.component';
import { DocumentViewerComponent } from '../../shared/document-viewer.component';
import { EvidenceClient } from '../../shared/evidence-client';
import { CREDENTIALING_TAB_STYLES, CredentialingSpaceTabBase } from './credentialing-space-tab-base';

/**
 * Shared-band `Documents` tab of an application space. The applicant gets today's document library; staff get the
 * application's requirement ledger read-only, with view and download.
 */
@RegisterClass(BaseSpaceTab, 'credentialing:documents')
@Component({
    standalone: true,
    selector: 'bizapps-cred-documents-space-tab',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, DocumentLibraryPage, RequirementLedgerComponent, DocumentViewerComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading documents..."></mj-loading>
            } @else if (Bundle?.Applicant; as applicant) {
                <bizapps-cred-document-library [Provider]="ProviderToUse" [Subject]="applicant.Subject" [RefreshKey]="RefreshKey"></bizapps-cred-document-library>
            } @else if (Bundle?.Staff; as staff) {
                @if (Error) {
                    <mj-alert Variant="error" [Message]="Error"></mj-alert>
                }
                @if (StaffLedger; as ledger) {
                    <bizapps-cred-requirement-ledger
                        [Provider]="ProviderToUse"
                        [Ledger]="ledger"
                        [SubjectID]="staff.Detail.Application.SubjectID"
                        [IsApplicant]="false"
                        [DownloadingDocumentID]="DownloadingDocumentID"
                        (ViewDocument)="View($event)"
                        (DownloadDocument)="Download($event)">
                    </bizapps-cred-requirement-ledger>
                } @else if (!Error) {
                    <mj-loading Text="Loading the requirement ledger..."></mj-loading>
                }
                <bizapps-cred-document-viewer
                    [Provider]="ProviderToUse"
                    [DocumentID]="ViewerDocument?.EvidenceDocumentID ?? null"
                    [FileNameHint]="ViewerDocument?.FileName ?? ''"
                    [ContentTypeHint]="ViewerDocument?.ContentType ?? ''"
                    [Visible]="ViewerDocument !== null"
                    (Closed)="ViewerDocument = null">
                </bizapps-cred-document-viewer>
            } @else {
                <mj-empty-state Icon="fa-solid fa-folder-open" Message="The documents of this application are not available to you." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class DocumentsSpaceTabComponent extends CredentialingSpaceTabBase {
    public StaffLedger: DocumentLedger | null = null;
    public Error = '';
    public DownloadingDocumentID: string | null = null;
    public ViewerDocument: LibraryDocument | null = null;
    private ledgerFor: string | null = null;

    protected override OnBundleChanged(): void {
        const staff = this.Bundle?.Applicant == null ? this.Bundle?.Staff : null;
        if (staff && this.ledgerFor !== `${staff.Detail.Application.ApplicationID}:${this.RefreshKey}`) {
            this.ledgerFor = `${staff.Detail.Application.ApplicationID}:${this.RefreshKey}`;
            void this.loadStaffLedger(staff.Detail.Application.SubjectID, staff.Detail.Application.ApplicationID);
        }
    }

    public View(doc: LibraryDocument): void {
        this.ViewerDocument = doc;
        this.cdr.markForCheck();
    }

    public async Download(doc: LibraryDocument): Promise<void> {
        if (this.DownloadingDocumentID != null) {
            return;
        }
        this.DownloadingDocumentID = doc.EvidenceDocumentID;
        this.cdr.markForCheck();
        try {
            await new EvidenceClient(this.ProviderToUse).Download(doc.EvidenceDocumentID, doc.FileName);
        } catch (e: unknown) {
            this.Error = e instanceof Error ? e.message : String(e);
        } finally {
            this.DownloadingDocumentID = null;
            this.cdr.markForCheck();
        }
    }

    private async loadStaffLedger(subjectID: string, applicationID: string): Promise<void> {
        this.Error = '';
        try {
            const res = await new GetDocumentLibraryOperation().Execute({ SubjectID: subjectID }, { provider: this.ProviderToUse });
            if (!res.Success || !res.Output) {
                this.Error = res.ErrorMessage || 'Could not load the documents.';
                return;
            }
            this.StaffLedger = res.Output.Ledgers.find((l) => UUIDsEqual(l.ApplicationID, applicationID)) ?? null;
            if (!this.StaffLedger) {
                this.Error = 'This application has no document requirements.';
            }
        } catch (e: unknown) {
            this.Error = e instanceof Error ? e.message : String(e);
        } finally {
            this.cdr.markForCheck();
        }
    }
}
