import { Component } from '@angular/core';
import { mjBizAppsCredentialingNotificationLogEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Notification Logs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingnotificationlog-form',
    templateUrl: './mjbizappscredentialingnotificationlog.form.component.html'
})
export class mjBizAppsCredentialingNotificationLogFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingNotificationLogEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'notificationDetails', sectionName: 'Notification Details', isExpanded: true },
            { sectionKey: 'recipientInformation', sectionName: 'Recipient Information', isExpanded: true },
            { sectionKey: 'notificationContent', sectionName: 'Notification Content', isExpanded: true },
            { sectionKey: 'deliveryStatus', sectionName: 'Delivery Status', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

