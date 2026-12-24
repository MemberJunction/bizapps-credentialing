import { Component } from '@angular/core';
import { mjBizAppsCredentialingProgramOutcomeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Program Outcomes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingprogramoutcome-form',
    templateUrl: './mjbizappscredentialingprogramoutcome.form.component.html'
})
export class mjBizAppsCredentialingProgramOutcomeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingProgramOutcomeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'programDetails', sectionName: 'Program Details', isExpanded: true },
            { sectionKey: 'decisionConfiguration', sectionName: 'Decision Configuration', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingDecisions', sectionName: 'Decisions', isExpanded: false }
        ]);
    }
}

