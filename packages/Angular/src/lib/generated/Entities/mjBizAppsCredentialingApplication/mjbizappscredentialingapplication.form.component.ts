import { Component } from '@angular/core';
import { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Applications') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingapplication-form',
    templateUrl: './mjbizappscredentialingapplication.form.component.html'
})
export class mjBizAppsCredentialingApplicationFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingApplicationEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'applicationDetails', sectionName: 'Application Details', isExpanded: true },
            { sectionKey: 'submissionAndIntake', sectionName: 'Submission and Intake', isExpanded: true },
            { sectionKey: 'attestationAndReview', sectionName: 'Attestation and Review', isExpanded: true },
            { sectionKey: 'withdrawalAndClosing', sectionName: 'Withdrawal and Closing', isExpanded: true },
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true },
            { sectionKey: 'spaceDetails', sectionName: 'Space Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStandardResponses', sectionName: 'Standard Responses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationDocuments', sectionName: 'Application Documents', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingAssessmentResults', sectionName: 'Assessment Results', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationStageChanges', sectionName: 'Application Stage Changes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewTeams', sectionName: 'Review Teams', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationStandardScopes', sectionName: 'Application Standard Scopes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisits', sectionName: 'Site Visits', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReports', sectionName: 'Team Reports', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationClockPauses', sectionName: 'Application Clock Pauses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingHookRuns', sectionName: 'Hook Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationChecks', sectionName: 'Application Checks', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewMessages', sectionName: 'Review Messages', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewObservations', sectionName: 'Review Observations', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisionConditions', sectionName: 'Decision Conditions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisions', sectionName: 'Decisions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewAssignments', sectionName: 'Review Assignments', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCredentials', sectionName: 'Credentials', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStaffTasks', sectionName: 'Staff Tasks', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingOralBoardSessions', sectionName: 'Oral Board Sessions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingCommitteeObjections', sectionName: 'Committee Objections', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingPanelVotes', sectionName: 'Panel Votes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReportResponses', sectionName: 'Report Responses', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisitInterviews', sectionName: 'Site Visit Interviews', isExpanded: false }
        ]);
    }
}

