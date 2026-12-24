import { Component } from '@angular/core';
import { mjBizAppsCredentialingCredentialEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Credentials') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingcredential-form',
    templateUrl: './mjbizappscredentialingcredential.form.component.html'
})
export class mjBizAppsCredentialingCredentialFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingCredentialEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relationshipsAndIssuance', sectionName: 'Relationships and Issuance', isExpanded: true },
            { sectionKey: 'credentialInformation', sectionName: 'Credential Information', isExpanded: true },
            { sectionKey: 'validityAndTimeline', sectionName: 'Validity and Timeline', isExpanded: true },
            { sectionKey: 'importAndExternalData', sectionName: 'Import and External Data', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingHookRuns', sectionName: 'Hook Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCycles', sectionName: 'Cycles', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentialScopes', sectionName: 'Credential Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentialStatusChanges', sectionName: 'Credential Status Changes', isExpanded: false }
        ]);
    }
}

