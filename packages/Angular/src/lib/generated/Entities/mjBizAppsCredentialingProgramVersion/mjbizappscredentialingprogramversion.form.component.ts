import { Component } from '@angular/core';
import { mjBizAppsCredentialingProgramVersionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Program Versions') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingprogramversion-form',
    templateUrl: './mjbizappscredentialingprogramversion.form.component.html'
})
export class mjBizAppsCredentialingProgramVersionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingProgramVersionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'programVersionDetails', sectionName: 'Program Version Details', isExpanded: true },
            { sectionKey: 'lifecycleTimestamps', sectionName: 'Lifecycle Timestamps', isExpanded: true },
            { sectionKey: 'versionLineage', sectionName: 'Version Lineage', isExpanded: true },
            { sectionKey: 'reviewAndCommitteeSettings', sectionName: 'Review and Committee Settings', isExpanded: true },
            { sectionKey: 'applicationRequirements', sectionName: 'Application Requirements', isExpanded: true },
            { sectionKey: 'promotionAndAutomationThresholds', sectionName: 'Promotion and Automation Thresholds', isExpanded: true },
            { sectionKey: 'renewalSettings', sectionName: 'Renewal Settings', isExpanded: true },
            { sectionKey: 'workflowAndCommunication', sectionName: 'Workflow and Communication', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingStandards', sectionName: 'Standards', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDocumentRequirements', sectionName: 'Document Requirements', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingSections', sectionName: 'Sections', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingProgramVersions', sectionName: 'Program Versions', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplications', sectionName: 'Applications', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingResponseSources', sectionName: 'Response Sources', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingModeChanges', sectionName: 'Mode Changes', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingEvaluationRuns', sectionName: 'Evaluation Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingProgramVersionStages', sectionName: 'Program Version Stages', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingProgramVersionHooks', sectionName: 'Program Version Hooks', isExpanded: false }
        ]);
    }
}

