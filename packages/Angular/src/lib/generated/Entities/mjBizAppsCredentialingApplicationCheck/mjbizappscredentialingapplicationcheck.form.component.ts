import { Component } from '@angular/core';
import { mjBizAppsCredentialingApplicationCheckEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Application Checks') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingapplicationcheck-form',
    templateUrl: './mjbizappscredentialingapplicationcheck.form.component.html'
})
export class mjBizAppsCredentialingApplicationCheckFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingApplicationCheckEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'applicationContext', sectionName: 'Application Context', isExpanded: true },
            { sectionKey: 'checkResults', sectionName: 'Check Results', isExpanded: true },
            { sectionKey: 'staffOverride', sectionName: 'Staff Override', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

