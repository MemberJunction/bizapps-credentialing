import { Component } from '@angular/core';
import { mjBizAppsCredentialingCredentialStatusChangeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Credential Status Changes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingcredentialstatuschange-form',
    templateUrl: './mjbizappscredentialingcredentialstatuschange.form.component.html'
})
export class mjBizAppsCredentialingCredentialStatusChangeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingCredentialStatusChangeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'statusChangeDetails', sectionName: 'Status Change Details', isExpanded: true },
            { sectionKey: 'auditAndTimeline', sectionName: 'Audit and Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

