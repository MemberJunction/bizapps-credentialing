import { Component } from '@angular/core';
import { mjBizAppsCredentialingSubjectEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Subjects') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingsubject-form',
    templateUrl: './mjbizappscredentialingsubject.form.component.html'
})
export class mjBizAppsCredentialingSubjectFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingSubjectEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'organizationIntegration', sectionName: 'Organization & Integration', isExpanded: true },
            { sectionKey: 'subjectDetails', sectionName: 'Subject Details', isExpanded: true },
            { sectionKey: 'importDetails', sectionName: 'Import Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDocumentAttestations', sectionName: 'Document Attestations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStandardResponses', sectionName: 'Standard Responses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSubjectContacts', sectionName: 'Subject Contacts', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplications', sectionName: 'Applications', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingResponseCitations', sectionName: 'Response Citations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationDocuments', sectionName: 'Application Documents', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvidenceDocuments', sectionName: 'Evidence Documents', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingExtractions', sectionName: 'Extractions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionConditionStandards', sectionName: 'Decision Condition Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRunStandards', sectionName: 'Review Run Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingAssessmentResults', sectionName: 'Assessment Results', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationStageChanges', sectionName: 'Application Stage Changes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewTeams', sectionName: 'Review Teams', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationStandardScopes', sectionName: 'Application Standard Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisits', sectionName: 'Site Visits', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReports', sectionName: 'Team Reports', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingMessageReleases', sectionName: 'Message Releases', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationClockPauses', sectionName: 'Application Clock Pauses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingRecommendations', sectionName: 'Recommendations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingHookRuns', sectionName: 'Hook Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationChecks', sectionName: 'Application Checks', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewMessages', sectionName: 'Review Messages', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionScopes', sectionName: 'Decision Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionConditions', sectionName: 'Decision Conditions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingObservationReactions', sectionName: 'Observation Reactions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisions', sectionName: 'Decisions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCycles', sectionName: 'Cycles', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewAssignments', sectionName: 'Review Assignments', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentialScopes', sectionName: 'Credential Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentials', sectionName: 'Credentials', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStaffTasks', sectionName: 'Staff Tasks', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewAssignmentSections', sectionName: 'Review Assignment Sections', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentialStatusChanges', sectionName: 'Credential Status Changes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingOralBoardSessions', sectionName: 'Oral Board Sessions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCommitteeObjections', sectionName: 'Committee Objections', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReportFindings', sectionName: 'Team Report Findings', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingPanelVotes', sectionName: 'Panel Votes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReportResponses', sectionName: 'Report Responses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisitInterviews', sectionName: 'Site Visit Interviews', isExpanded: false }
        ]);
    }
}

