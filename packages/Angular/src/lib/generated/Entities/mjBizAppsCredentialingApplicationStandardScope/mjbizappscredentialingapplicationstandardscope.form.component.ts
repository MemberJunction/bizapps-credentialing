import { Component } from '@angular/core';
import { mjBizAppsCredentialingApplicationStandardScopeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Application Standard Scopes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingapplicationstandardscope-form',
    templateUrl: './mjbizappscredentialingapplicationstandardscope.form.component.html'
})
export class mjBizAppsCredentialingApplicationStandardScopeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingApplicationStandardScopeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'applicationScope', sectionName: 'Application Scope', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

