import { Component } from '@angular/core';
import { mjBizAppsCredentialingEvaluationRunEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Evaluation Runs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingevaluationrun-form',
    templateUrl: './mjbizappscredentialingevaluationrun.form.component.html'
})
export class mjBizAppsCredentialingEvaluationRunFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingEvaluationRunEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'evaluationSetup', sectionName: 'Evaluation Setup', isExpanded: true },
            { sectionKey: 'metricsAndStatus', sectionName: 'Metrics and Status', isExpanded: true },
            { sectionKey: 'timeline', sectionName: 'Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvaluationMatches', sectionName: 'Evaluation Matches', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false }
        ]);
    }
}

