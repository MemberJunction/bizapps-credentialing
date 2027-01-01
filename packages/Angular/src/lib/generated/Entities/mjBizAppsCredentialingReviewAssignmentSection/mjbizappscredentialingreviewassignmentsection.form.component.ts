import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewAssignmentSectionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Assignment Sections') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewassignmentsection-form',
    templateUrl: './mjbizappscredentialingreviewassignmentsection.form.component.html'
})
export class mjBizAppsCredentialingReviewAssignmentSectionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewAssignmentSectionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'reviewSectionDetails', sectionName: 'Review Section Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

