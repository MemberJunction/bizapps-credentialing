import { Component } from '@angular/core';
import { mjBizAppsCredentialingOrganizationReviewerEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Organization Reviewers') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingorganizationreviewer-form',
    templateUrl: './mjbizappscredentialingorganizationreviewer.form.component.html'
})
export class mjBizAppsCredentialingOrganizationReviewerFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingOrganizationReviewerEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'reviewerDetails', sectionName: 'Reviewer Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

