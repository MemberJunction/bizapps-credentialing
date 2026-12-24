import { Component } from '@angular/core';
import { mjBizAppsCredentialingvwCredentialRegistryEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Accredited Credentials') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingvwcredentialregistry-form',
    templateUrl: './mjbizappscredentialingvwcredentialregistry.form.component.html'
})
export class mjBizAppsCredentialingvwCredentialRegistryFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingvwCredentialRegistryEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'identification', sectionName: 'Identification', isExpanded: true },
            { sectionKey: 'credentialDetails', sectionName: 'Credential Details', isExpanded: true },
            { sectionKey: 'statusDates', sectionName: 'Status & Dates', isExpanded: true }
        ]);
    }
}

