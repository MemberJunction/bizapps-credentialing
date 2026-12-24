import { Component } from '@angular/core';
import { mjBizAppsCredentialingOrganizationSignatoryEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Organization Signatories') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingorganizationsignatory-form',
    templateUrl: './mjbizappscredentialingorganizationsignatory.form.component.html'
})
export class mjBizAppsCredentialingOrganizationSignatoryFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingOrganizationSignatoryEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relationships', sectionName: 'Relationships', isExpanded: true },
            { sectionKey: 'signatoryDetails', sectionName: 'Signatory Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

