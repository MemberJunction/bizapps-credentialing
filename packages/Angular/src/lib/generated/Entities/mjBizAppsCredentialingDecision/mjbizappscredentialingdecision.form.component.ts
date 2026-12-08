import { Component } from '@angular/core';
import { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Decisions') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingdecision-form',
    templateUrl: './mjbizappscredentialingdecision.form.component.html'
})
export class mjBizAppsCredentialingDecisionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingDecisionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'decisionDetails', sectionName: 'Decision Details', isExpanded: true },
            { sectionKey: 'decisionLetter', sectionName: 'Decision Letter', isExpanded: true },
            { sectionKey: 'workflowAndSignOff', sectionName: 'Workflow and Sign-off', isExpanded: true },
            { sectionKey: 'decisionHistoryAndLineage', sectionName: 'Decision History and Lineage', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisions', sectionName: 'Decisions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingRecommendations', sectionName: 'Recommendations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionScopes', sectionName: 'Decision Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionConditions', sectionName: 'Decision Conditions', isExpanded: false }
        ]);
    }
}

