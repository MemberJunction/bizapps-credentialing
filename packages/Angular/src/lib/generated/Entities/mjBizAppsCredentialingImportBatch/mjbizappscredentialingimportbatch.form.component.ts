import { Component } from '@angular/core';
import { mjBizAppsCredentialingImportBatchEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Import Batches') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingimportbatch-form',
    templateUrl: './mjbizappscredentialingimportbatch.form.component.html'
})
export class mjBizAppsCredentialingImportBatchFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingImportBatchEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true },
            { sectionKey: 'mJBizAppsCredentialingCredentials', sectionName: 'Credentials', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplications', sectionName: 'Applications', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSubjects', sectionName: 'Subjects', isExpanded: false }
        ]);
    }
}

