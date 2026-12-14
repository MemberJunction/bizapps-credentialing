import { Component } from '@angular/core';
import { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Site Visits') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingsitevisit-form',
    templateUrl: './mjbizappscredentialingsitevisit.form.component.html'
})
export class mjBizAppsCredentialingSiteVisitFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingSiteVisitEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relatedRecords', sectionName: 'Related Records', isExpanded: true },
            { sectionKey: 'scheduleTimeline', sectionName: 'Schedule & Timeline', isExpanded: true },
            { sectionKey: 'visitInformation', sectionName: 'Visit Information', isExpanded: true },
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

