import { Component } from '@angular/core';
import { mjBizAppsCredentialingAssessmentResultEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Assessment Results') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingassessmentresult-form',
    templateUrl: './mjbizappscredentialingassessmentresult.form.component.html'
})
export class mjBizAppsCredentialingAssessmentResultFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingAssessmentResultEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'assessmentContext', sectionName: 'Assessment Context', isExpanded: true },
            { sectionKey: 'assessmentDetails', sectionName: 'Assessment Details', isExpanded: true },
            { sectionKey: 'scoresAndOutcome', sectionName: 'Scores and Outcome', isExpanded: true },
            { sectionKey: 'trackingAndAudit', sectionName: 'Tracking and Audit', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

