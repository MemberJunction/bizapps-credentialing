import { Component } from '@angular/core';
import { mjBizAppsCredentialingEvidenceDocumentEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Evidence Documents') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingevidencedocument-form',
    templateUrl: './mjbizappscredentialingevidencedocument.form.component.html'
})
export class mjBizAppsCredentialingEvidenceDocumentFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingEvidenceDocumentEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'documentDetails', sectionName: 'Document Details', isExpanded: true },
            { sectionKey: 'fileInformation', sectionName: 'File Information', isExpanded: true },
            { sectionKey: 'processingAndExtraction', sectionName: 'Processing and Extraction', isExpanded: true },
            { sectionKey: 'uploadInformation', sectionName: 'Upload Information', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingResponseCitations', sectionName: 'Response Citations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationDocuments', sectionName: 'Application Documents', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvidenceDocuments', sectionName: 'Evidence Documents', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingExtractions', sectionName: 'Extractions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationChecks', sectionName: 'Application Checks', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false }
        ]);
    }
}

