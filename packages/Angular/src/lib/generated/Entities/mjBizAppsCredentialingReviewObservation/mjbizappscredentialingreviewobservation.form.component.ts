import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewObservationEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Observations') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewobservation-form',
    templateUrl: './mjbizappscredentialingreviewobservation.form.component.html'
})
export class mjBizAppsCredentialingReviewObservationFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewObservationEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'observationContext', sectionName: 'Observation Context', isExpanded: true },
            { sectionKey: 'authorAndProvenance', sectionName: 'Author and Provenance', isExpanded: true },
            { sectionKey: 'observationDetails', sectionName: 'Observation Details', isExpanded: true },
            { sectionKey: 'resolutionAndState', sectionName: 'Resolution and State', isExpanded: true },
            { sectionKey: 'evidenceAndDiscrepancy', sectionName: 'Evidence and Discrepancy', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingRecommendations', sectionName: 'Recommendations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvaluationMatchesAgentObservationID', sectionName: 'Evaluation Matches (Agent Observation)', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvaluationMatchesHumanObservationID', sectionName: 'Evaluation Matches (Human Observation)', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingObservationReactions', sectionName: 'Observation Reactions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReportFindings', sectionName: 'Team Report Findings', isExpanded: false }
        ]);
    }
}

