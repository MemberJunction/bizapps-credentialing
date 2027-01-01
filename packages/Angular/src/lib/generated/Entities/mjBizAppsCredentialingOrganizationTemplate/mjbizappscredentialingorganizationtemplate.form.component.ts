import { Component } from '@angular/core';
import { mjBizAppsCredentialingOrganizationTemplateEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Organization Templates') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingorganizationtemplate-form',
    templateUrl: './mjbizappscredentialingorganizationtemplate.form.component.html'
})
export class mjBizAppsCredentialingOrganizationTemplateFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingOrganizationTemplateEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'templateInformation', sectionName: 'Template Information', isExpanded: true },
            { sectionKey: 'templateContent', sectionName: 'Template Content', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

