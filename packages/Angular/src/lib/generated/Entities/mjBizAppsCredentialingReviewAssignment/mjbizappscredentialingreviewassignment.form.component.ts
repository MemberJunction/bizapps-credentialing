import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewAssignmentEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Assignments') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewassignment-form',
    templateUrl: './mjbizappscredentialingreviewassignment.form.component.html'
})
export class mjBizAppsCredentialingReviewAssignmentFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewAssignmentEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'reviewAssignment', sectionName: 'Review Assignment', isExpanded: true },
            { sectionKey: 'reviewTimelineActivity', sectionName: 'Review Timeline & Activity', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewAssignmentSections', sectionName: 'Review Assignment Sections', isExpanded: false }
        ]);
    }
}

