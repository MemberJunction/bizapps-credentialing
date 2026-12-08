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
            { sectionKey: 'contextAndReferences', sectionName: 'Context and References', isExpanded: true },
            { sectionKey: 'authorshipAndProvenance', sectionName: 'Authorship and Provenance', isExpanded: true },
            { sectionKey: 'observationDetails', sectionName: 'Observation Details', isExpanded: true },
            { sectionKey: 'statusAndWorkflow', sectionName: 'Status and Workflow', isExpanded: true },
            { sectionKey: 'threadAndHierarchy', sectionName: 'Thread and Hierarchy', isExpanded: true },
            { sectionKey: 'flagsAndVerdicts', sectionName: 'Flags and Verdicts', isExpanded: true },
            { sectionKey: 'technicalMetadata', sectionName: 'Technical Metadata', isExpanded: false },
            { sectionKey: 'evidenceAndCitations', sectionName: 'Evidence and Citations', isExpanded: true },
            { sectionKey: 'discrepancyDetails', sectionName: 'Discrepancy Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingRecommendations', sectionName: 'Recommendations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvaluationMatchesAgentObservationID', sectionName: 'Evaluation Matches (Agent Observation ID)', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvaluationMatchesHumanObservationID', sectionName: 'Evaluation Matches (Human Observation ID)', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingObservationReactions', sectionName: 'Observation Reactions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReportFindings', sectionName: 'Team Report Findings', isExpanded: false }
        ]);
    }
}

