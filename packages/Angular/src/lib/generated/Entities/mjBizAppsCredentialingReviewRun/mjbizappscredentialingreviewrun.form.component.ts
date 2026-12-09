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
            { sectionKey: 'runConfigurationContext', sectionName: 'Run Configuration & Context', isExpanded: true },
            { sectionKey: 'executionStatusTimeline', sectionName: 'Execution Status & Timeline', isExpanded: true },
            { sectionKey: 'findingsMetrics', sectionName: 'Findings & Metrics', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRunStandards', sectionName: 'Review Run Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewMessages', sectionName: 'Review Messages', isExpanded: false }
        ]);
    }
}

