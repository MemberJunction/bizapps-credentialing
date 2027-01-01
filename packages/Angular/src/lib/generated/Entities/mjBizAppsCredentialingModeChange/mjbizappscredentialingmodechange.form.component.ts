import { Component } from '@angular/core';
import { mjBizAppsCredentialingModeChangeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Mode Changes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingmodechange-form',
    templateUrl: './mjbizappscredentialingmodechange.form.component.html'
})
export class mjBizAppsCredentialingModeChangeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingModeChangeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'modeChangeDetails', sectionName: 'Mode Change Details', isExpanded: true },
            { sectionKey: 'auditAndEvidence', sectionName: 'Audit and Evidence', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

