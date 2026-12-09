import { Component } from '@angular/core';
import { mjBizAppsCredentialingStaffTaskEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Staff Tasks') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingstafftask-form',
    templateUrl: './mjbizappscredentialingstafftask.form.component.html'
})
export class mjBizAppsCredentialingStaffTaskFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingStaffTaskEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relationships', sectionName: 'Relationships', isExpanded: true },
            { sectionKey: 'taskDetails', sectionName: 'Task Details', isExpanded: true },
            { sectionKey: 'timelineAndNotes', sectionName: 'Timeline and Notes', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

