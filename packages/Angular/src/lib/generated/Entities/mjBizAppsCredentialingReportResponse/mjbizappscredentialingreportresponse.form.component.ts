import { Component } from '@angular/core';
import { mjBizAppsCredentialingReportResponseEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Report Responses') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreportresponse-form',
    templateUrl: './mjbizappscredentialingreportresponse.form.component.html'
})
export class mjBizAppsCredentialingReportResponseFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReportResponseEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'responseDetails', sectionName: 'Response Details', isExpanded: true },
            { sectionKey: 'submissionInformation', sectionName: 'Submission Information', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationDocuments', sectionName: 'Application Documents', isExpanded: false }
        ]);
    }
}

