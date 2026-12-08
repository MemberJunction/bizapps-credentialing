import { Component } from '@angular/core';
import { mjBizAppsCredentialingCycleEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Cycles') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingcycle-form',
    templateUrl: './mjbizappscredentialingcycle.form.component.html'
})
export class mjBizAppsCredentialingCycleFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingCycleEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'renewalDetails', sectionName: 'Renewal Details', isExpanded: true },
            { sectionKey: 'renewalTimeline', sectionName: 'Renewal Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingApplications', sectionName: 'Applications', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingHookRuns', sectionName: 'Hook Runs', isExpanded: false }
        ]);
    }
}

