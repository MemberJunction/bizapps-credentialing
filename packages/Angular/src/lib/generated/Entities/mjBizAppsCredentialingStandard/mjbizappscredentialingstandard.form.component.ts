import { Component } from '@angular/core';
import { mjBizAppsCredentialingStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Standards') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingstandard-form',
    templateUrl: './mjbizappscredentialingstandard.form.component.html'
})
export class mjBizAppsCredentialingStandardFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingStandardEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'standardHierarchy', sectionName: 'Standard Hierarchy', isExpanded: true },
            { sectionKey: 'standardInformation', sectionName: 'Standard Information', isExpanded: true },
            { sectionKey: 'evaluationConfiguration', sectionName: 'Evaluation Configuration', isExpanded: true },
            { sectionKey: 'standardConfiguration', sectionName: 'Standard Configuration', isExpanded: true },
            { sectionKey: 'evidenceAndScoring', sectionName: 'Evidence and Scoring', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStandardResponses', sectionName: 'Standard Responses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingExtractions', sectionName: 'Extractions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingResponseSources', sectionName: 'Response Sources', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRunStandards', sectionName: 'Review Run Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingAssessmentResults', sectionName: 'Assessment Results', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationStandardScopes', sectionName: 'Application Standard Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewMessages', sectionName: 'Review Messages', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingModeChanges', sectionName: 'Mode Changes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisitInterviews', sectionName: 'Site Visit Interviews', isExpanded: false }
        ]);
    }
}

