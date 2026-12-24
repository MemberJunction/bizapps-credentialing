import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewTeamEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Teams') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewteam-form',
    templateUrl: './mjbizappscredentialingreviewteam.form.component.html'
})
export class mjBizAppsCredentialingReviewTeamFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewTeamEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'reviewTeamDetails', sectionName: 'Review Team Details', isExpanded: true },
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true },
            { sectionKey: 'spacesDetails', sectionName: 'Spaces Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisits', sectionName: 'Site Visits', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReports', sectionName: 'Team Reports', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewAssignments', sectionName: 'Review Assignments', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingOralBoardSessions', sectionName: 'Oral Board Sessions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSiteVisitInterviews', sectionName: 'Site Visit Interviews', isExpanded: false }
        ]);
    }
}

