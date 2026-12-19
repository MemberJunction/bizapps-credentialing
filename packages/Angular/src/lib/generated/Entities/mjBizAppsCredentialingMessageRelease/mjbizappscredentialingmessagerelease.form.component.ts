import { Component } from '@angular/core';
import { mjBizAppsCredentialingMessageReleaseEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Message Releases') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingmessagerelease-form',
    templateUrl: './mjbizappscredentialingmessagerelease.form.component.html'
})
export class mjBizAppsCredentialingMessageReleaseFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingMessageReleaseEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'releaseDetails', sectionName: 'Release Details', isExpanded: true },
            { sectionKey: 'staffAndTimeline', sectionName: 'Staff and Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

