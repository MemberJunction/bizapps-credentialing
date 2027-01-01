import { Component } from '@angular/core';
import { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Site Visit Interviews') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingsitevisitinterview-form',
    templateUrl: './mjbizappscredentialingsitevisitinterview.form.component.html'
})
export class mjBizAppsCredentialingSiteVisitInterviewFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingSiteVisitInterviewEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true }
        ]);
    }
}

