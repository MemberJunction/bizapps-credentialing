import { Component } from '@angular/core';
import { mjBizAppsCredentialingHookRunEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Hook Runs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialinghookrun-form',
    templateUrl: './mjbizappscredentialinghookrun.form.component.html'
})
export class mjBizAppsCredentialingHookRunFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingHookRunEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relatedRecords', sectionName: 'Related Records', isExpanded: true },
            { sectionKey: 'executionDetails', sectionName: 'Execution Details', isExpanded: true },
            { sectionKey: 'executionTimeline', sectionName: 'Execution Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingAssessmentResults', sectionName: 'Assessment Results', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationChecks', sectionName: 'Application Checks', isExpanded: false }
        ]);
    }
}

