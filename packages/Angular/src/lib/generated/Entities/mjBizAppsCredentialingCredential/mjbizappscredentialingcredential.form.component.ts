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
            { sectionKey: 'credentialInformation', sectionName: 'Credential Information', isExpanded: true },
            { sectionKey: 'issuingDetails', sectionName: 'Issuing Details', isExpanded: true },
            { sectionKey: 'statusAndStanding', sectionName: 'Status and Standing', isExpanded: true },
            { sectionKey: 'datesAndTimeline', sectionName: 'Dates and Timeline', isExpanded: true },
            { sectionKey: 'importInformation', sectionName: 'Import Information', isExpanded: true },
            { sectionKey: 'verificationAndSecurity', sectionName: 'Verification and Security', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCycles', sectionName: 'Cycles', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentialStatusChanges', sectionName: 'Credential Status Changes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingHookRuns', sectionName: 'Hook Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentialScopes', sectionName: 'Credential Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingAccreditedCredentials', sectionName: 'Accredited Credentials', isExpanded: false }
        ]);
    }
}

