import { Component } from '@angular/core';
import { mjBizAppsCredentialingCredentialScopeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Credential Scopes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingcredentialscope-form',
    templateUrl: './mjbizappscredentialingcredentialscope.form.component.html'
})
export class mjBizAppsCredentialingCredentialScopeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingCredentialScopeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'credentialScopeDetails', sectionName: 'Credential Scope Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

