import { Component } from '@angular/core';
import { mjBizAppsCredentialingDecisionConditionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Decision Conditions') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingdecisioncondition-form',
    templateUrl: './mjbizappscredentialingdecisioncondition.form.component.html'
})
export class mjBizAppsCredentialingDecisionConditionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingDecisionConditionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'decisionInformation', sectionName: 'Decision Information', isExpanded: true },
            { sectionKey: 'conditionDetails', sectionName: 'Condition Details', isExpanded: true },
            { sectionKey: 'monitoringAndResolution', sectionName: 'Monitoring and Resolution', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionConditionStandards', sectionName: 'Decision Condition Standards', isExpanded: false }
        ]);
    }
}

