import { Component } from '@angular/core';
import { mjBizAppsCredentialingDecisionConditionStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Decision Condition Standards') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingdecisionconditionstandard-form',
    templateUrl: './mjbizappscredentialingdecisionconditionstandard.form.component.html'
})
export class mjBizAppsCredentialingDecisionConditionStandardFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingDecisionConditionStandardEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true }
        ]);
    }
}

