import { Component } from '@angular/core';
import { mjBizAppsCredentialingApplicationStageChangeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Application Stage Changes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingapplicationstagechange-form',
    templateUrl: './mjbizappscredentialingapplicationstagechange.form.component.html'
})
export class mjBizAppsCredentialingApplicationStageChangeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingApplicationStageChangeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'stageTransitionDetails', sectionName: 'Stage Transition Details', isExpanded: true },
            { sectionKey: 'transitionAudit', sectionName: 'Transition Audit', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

