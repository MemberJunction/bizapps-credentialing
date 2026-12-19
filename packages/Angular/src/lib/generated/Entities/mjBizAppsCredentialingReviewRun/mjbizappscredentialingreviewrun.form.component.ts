import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewRunEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Runs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewrun-form',
    templateUrl: './mjbizappscredentialingreviewrun.form.component.html'
})
export class mjBizAppsCredentialingReviewRunFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewRunEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'runDetails', sectionName: 'Run Details', isExpanded: true },
            { sectionKey: 'triggerAndUserContext', sectionName: 'Trigger and User Context', isExpanded: true },
            { sectionKey: 'executionStatusAndMetrics', sectionName: 'Execution Status and Metrics', isExpanded: true },
            { sectionKey: 'resultsAndSummary', sectionName: 'Results and Summary', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRunStandards', sectionName: 'Review Run Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewMessages', sectionName: 'Review Messages', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false }
        ]);
    }
}

