import { Component } from '@angular/core';
import { mjBizAppsCredentialingvwActiveCredentialRegistryEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Accredited Credentials') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingvwactivecredentialregistry-form',
    templateUrl: './mjbizappscredentialingvwactivecredentialregistry.form.component.html'
})
export class mjBizAppsCredentialingvwActiveCredentialRegistryFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingvwActiveCredentialRegistryEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'identification', sectionName: 'Identification', isExpanded: true },
            { sectionKey: 'programIssuer', sectionName: 'Program & Issuer', isExpanded: true },
            { sectionKey: 'statusValidity', sectionName: 'Status & Validity', isExpanded: true },
            { sectionKey: 'verification', sectionName: 'Verification', isExpanded: true }
        ]);
    }
}

