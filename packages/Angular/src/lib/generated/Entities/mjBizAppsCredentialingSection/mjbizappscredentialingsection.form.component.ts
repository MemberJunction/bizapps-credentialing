import { Component } from '@angular/core';
import { mjBizAppsCredentialingSectionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Sections') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingsection-form',
    templateUrl: './mjbizappscredentialingsection.form.component.html'
})
export class mjBizAppsCredentialingSectionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingSectionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'sectionDetails', sectionName: 'Section Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStandards', sectionName: 'Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewAssignmentSections', sectionName: 'Review Assignment Sections', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false }
        ]);
    }
}

