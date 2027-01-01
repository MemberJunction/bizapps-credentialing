import { Component } from '@angular/core';
import { mjBizAppsCredentialingTeamReportEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Team Reports') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingteamreport-form',
    templateUrl: './mjbizappscredentialingteamreport.form.component.html'
})
export class mjBizAppsCredentialingTeamReportFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingTeamReportEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'reportDetails', sectionName: 'Report Details', isExpanded: true },
            { sectionKey: 'contentAndStatus', sectionName: 'Content and Status', isExpanded: true },
            { sectionKey: 'submissionAndRelease', sectionName: 'Submission and Release', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingTeamReportFindings', sectionName: 'Team Report Findings', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReportResponses', sectionName: 'Report Responses', isExpanded: false }
        ]);
    }
}

