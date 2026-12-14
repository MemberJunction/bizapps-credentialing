import { Component } from '@angular/core';
import { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Oral Board Sessions') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingoralboardsession-form',
    templateUrl: './mjbizappscredentialingoralboardsession.form.component.html'
})
export class mjBizAppsCredentialingOralBoardSessionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingOralBoardSessionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'sessionDetails', sectionName: 'Session Details', isExpanded: true },
            { sectionKey: 'scheduleAndTiming', sectionName: 'Schedule and Timing', isExpanded: true },
            { sectionKey: 'logisticsAndLocation', sectionName: 'Logistics and Location', isExpanded: true },
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

