import { Component } from '@angular/core';
import { mjBizAppsCredentialingProgramVersionHookEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Program Version Hooks') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingprogramversionhook-form',
    templateUrl: './mjbizappscredentialingprogramversionhook.form.component.html'
})
export class mjBizAppsCredentialingProgramVersionHookFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingProgramVersionHookEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'hookConfiguration', sectionName: 'Hook Configuration', isExpanded: true },
            { sectionKey: 'lifecycleAndExecution', sectionName: 'Lifecycle and Execution', isExpanded: true },
            { sectionKey: 'targetConfiguration', sectionName: 'Target Configuration', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingHookRuns', sectionName: 'Hook Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplicationChecks', sectionName: 'Application Checks', isExpanded: false }
        ]);
    }
}

